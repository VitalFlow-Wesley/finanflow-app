import { writeFile, unlink } from "node:fs/promises";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { criarCorreio } from "../backend/test-apoio/correio.js";
const backendDir=fileURLToPath(new URL("../backend/", import.meta.url));
const frontendDir=fileURLToPath(new URL("../frontend/", import.meta.url));
const require=createRequire(new URL("../backend/package.json",import.meta.url));
const {MongoMemoryReplSet}=require("mongodb-memory-server"), mongoose=require("mongoose"), bcrypt=require("bcryptjs"), jwt=require("jsonwebtoken");
const fixtureFile=new URL("./.financial-fixtures.json",import.meta.url);
let mongo, backend, frontend, closing=false;
async function stop() {
 if(closing)return;closing=true;
 for(const child of [frontend,backend])if(child && child.exitCode===null){child.kill();await Promise.race([once(child,"exit"),new Promise(resolve=>setTimeout(resolve,5000))]);}
 await mongoose.disconnect(); await mongo?.stop(); await unlink(fixtureFile).catch(()=>undefined);
}
process.on("SIGTERM",()=>stop().finally(()=>process.exit(0)));
process.on("SIGINT",()=>stop().finally(()=>process.exit(0)));
try {
 mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
 const uri=mongo.getUri("finanflow_e2e");
 if(!/^mongodb:\/\/(127\.0\.0\.1|localhost):/.test(uri))throw Error("E2E requires a disposable loopback database");
 await mongoose.connect(uri);
 const passwordHash=await bcrypt.hash("Browser-test-only-947!",10);
 const users=[];
 for(const project of ["desktop","mobile"]){
  for(const kind of ["owner","mfa","user","courtesy","tour","tourskip","tourflow"]){
   users.push({name:`${project} ${kind}`,email:`${project}.${kind}@example.test`,passwordHash,role:"USER",...(kind.startsWith("tour")?{}:{tourSeenAt:new Date()}),emailVerified:true,accessStatus:kind==="courtesy"?"trial":"active",planCode:kind==="tourflow"?"PREMIUM":"FREE",trialStatus:kind==="courtesy"||kind==="tourflow"?"ACTIVE":"NOT_STARTED",...(kind==="courtesy"?{trialEndsAt:new Date(0)}:{}),createdAt:new Date(),updatedAt:new Date()});
  }
 }
 // Testes grátis só para os botões da Administração (+3, +7, +15, +30 e Encerrar): dois em andamento e um vencido.
 for(const project of ["desktop","mobile"])for(const [letra,dias] of [["a",5],["b",12],["c",-2]])
  users.push({name:`${project} teste ${letra}`,email:`${project}.teste-${letra}@example.test`,passwordHash,role:"USER",tourSeenAt:new Date(),emailVerified:true,accessStatus:"trial",accessOrigin:"TRIAL",planCode:"PREMIUM",trialStatus:"ACTIVE",trialStartedAt:new Date(Date.now()-20*86400000),trialEndsAt:new Date(Date.now()+dias*86400000),createdAt:new Date(),updatedAt:new Date()});
 // Clientes descartáveis da varredura de botões: um para bloquear, mudar plano e teste; outro para excluir.
 for(const project of ["desktop","mobile"])for(const kind of ["cliente","apagar"])
  users.push({name:`${project} ${kind}`,email:`${project}.botao-${kind}@example.test`,passwordHash,role:"USER",tourSeenAt:new Date(),emailVerified:true,accessStatus:"active",planCode:"FREE",trialStatus:"NOT_STARTED",createdAt:new Date(),updatedAt:new Date()});
 await mongoose.connection.collection("users").insertMany(users);
 // Planos com os preços antigos, como em produção: o servidor migra para 9,90 e 19,90 ao subir.
 await mongoose.connection.collection("plans").insertMany([["PLUS","Plus","Planejamento e relatórios ampliados.",29.9,["Lançamentos","Contas","Planejamento","Relatórios"]],["PREMIUM","Premium","Experiência completa do FinanFlow.",59.9,["Lançamentos","Contas","Planejamento","Modo casal","Relatórios","Exportação","Histórico completo"]]]
  .map(([code,name,description,referencePrice,features])=>({code,name,description,referencePrice,features,billingCycle:"MONTHLY",active:true,createdAt:new Date(),updatedAt:new Date()})));
 // Usuário "tourflow": conta nova de verdade (espaço individual, sem nenhuma conta), para o fluxo tour → primeira conta.
 for(const u of users.filter(x=>x.email.endsWith(".tourflow@example.test"))){
  const [{insertedId:uid}]=[await mongoose.connection.collection("users").findOne({email:u.email},{projection:{_id:1}}).then(d=>({insertedId:d._id}))];
  const sid=new mongoose.Types.ObjectId();
  await mongoose.connection.collection("spaces").insertOne({_id:sid,name:"Individual",type:"individual",ownerId:uid,reserve:0,reserveConfigured:false,createdAt:new Date()});
  await mongoose.connection.collection("members").insertOne({spaceId:sid,userId:uid,role:"owner"});
 }
 const financialFixtures={};
 for(const project of ["desktop","mobile"]){
  financialFixtures[project]={};
  for(const kind of ["finance","partnerA","partnerB","series","accounts","feedback","voice","reminders","vencido","botoes","botoesb","saldo","mesatual","propria","casala","casalb","busca","lotea","loteb","carteira","carteiraa","carteirab","gratis","plus","premium","emteste","evolucao","evolucaovazia","cartoes","cartoesvoz","cartoesgratis","cartoesa","cartoesb","olho","mentor","mentorverm","mentorvazio","mentormeta"]){
   const userId=new mongoose.Types.ObjectId(),spaceId=new mongoose.Types.ObjectId(),accountId=new mongoose.Types.ObjectId();
   const email=`${project}.${kind}@example.test`,name=`${project} ${kind}`;
   await mongoose.connection.collection("users").insertOne({_id:userId,name,email,passwordHash,role:"USER",...(kind.startsWith("tour")?{}:{tourSeenAt:new Date()}),emailVerified:true,accessStatus:"active",planCode:{gratis:"FREE",cartoesgratis:"FREE",emteste:"FREE",plus:"PLUS"}[kind]||"PREMIUM",trialStatus:["gratis","plus","premium","emteste","accounts","voice","botoes","botoesb","saldo","mesatual","propria","casala","casalb","busca","lotea","loteb","carteira","carteiraa","carteirab","cartoes","cartoesvoz","cartoesgratis","cartoesa","cartoesb","mentor","mentorverm","mentorvazio","mentormeta"].includes(kind)?"ACTIVE":"NOT_STARTED",createdAt:new Date(),updatedAt:new Date()});
   await mongoose.connection.collection("spaces").insertOne({_id:spaceId,name:"Individual",type:"individual",ownerId:userId,reserve:50,reserveConfigured:true,createdAt:new Date()});
   await mongoose.connection.collection("members").insertOne({spaceId,userId,role:"owner"});
   await mongoose.connection.collection("accounts").insertOne({_id:accountId,spaceId,name:"Conta principal",ownerName:name,balance:1000,createdAt:new Date()});
   const token=jwt.sign({userId:String(userId),email,passwordVersion:0,jti:crypto.randomUUID()},"disposable-browser-suite-root-key-947",{expiresIn:"8h",issuer:"finanflow"});
   await mongoose.connection.collection("sessions").insertOne({userId,tokenHash:crypto.createHash("sha256").update(token).digest("hex"),expiresAt:new Date(Date.now()+8*3600000),mfaVerified:false,mfaVersion:0,createdAt:new Date()});
   financialFixtures[project][kind]={userId:String(userId),spaceId:String(spaceId),accountId:String(accountId),cookie:token};
  }
 }
 // Travas por plano: "emteste" tem o plano gratuito gravado, mas o teste ainda vale; "gratis" tem uma meta de quando tinha plano pago.
 for(const project of ["desktop","mobile"]){
  await mongoose.connection.collection("users").updateOne({_id:new mongoose.Types.ObjectId(financialFixtures[project].emteste.userId)},{$set:{accessStatus:"trial",trialEndsAt:new Date(Date.now()+5*86400000)}});
  const f=financialFixtures[project].gratis,createdBy=new mongoose.Types.ObjectId(f.userId);
  await mongoose.connection.collection("transactions").insertOne({spaceId:new mongoose.Types.ObjectId(f.spaceId),accountId:new mongoose.Types.ObjectId(f.accountId),type:"meta",description:"Viagem guardada",amount:150,date:"2026-11-10",category:"Planejamento",status:"pago",recurrence:"none",createdBy,createdAt:new Date()});
 }
 // Multiconta só para o grupo de teste (usuário descartável "accounts"); os demais usuários seguem com a chave efetivamente desligada.
 await mongoose.connection.collection("featureflags").insertOne({key:"multiconta",name:"Multiconta",description:"e2e",audience:"TEST_GROUP",active:true,createdAt:new Date(),updatedAt:new Date()});
 // Lançamento por voz: só o grupo de teste (usuário descartável "voice").
 await mongoose.connection.collection("featureflags").insertOne({key:"lancamento_por_voz",name:"Lançamento por voz",description:"e2e",audience:"TEST_GROUP",active:true,createdAt:new Date(),updatedAt:new Date()});
 await mongoose.connection.collection("featureflags").insertOne({key:"acesso_do_assistente",name:"Acesso do assistente",description:"e2e",audience:"TEST_GROUP",active:true,createdAt:new Date(),updatedAt:new Date()});
 // Usuário "vencido": teste grátis que terminou ontem, com um lançamento para exportar.
 for(const project of ["desktop","mobile"]){
  const f=financialFixtures[project].vencido,userId=new mongoose.Types.ObjectId(f.userId);
  await mongoose.connection.collection("users").updateOne({_id:userId},{$set:{accessStatus:"trial",trialStatus:"ACTIVE",trialEndsAt:new Date(Date.now()-86400000)}});
  await mongoose.connection.collection("transactions").insertOne({spaceId:new mongoose.Types.ObjectId(f.spaceId),type:"despesa",description:"Mercado guardado",amount:80,date:"2026-11-10",category:"Alimentação",status:"pago",recurrence:"none",createdBy:userId,createdAt:new Date()});
 }
 await writeFile(fixtureFile,JSON.stringify(financialFixtures),{mode:0o600});
 await mongoose.disconnect();
 const admins=["desktop.owner","desktop.mfa","mobile.owner","mobile.mfa"].map(x=>x+"@example.test").join(",");
 const correio=await criarCorreio(4393); // provedor de e-mail local: nada sai da máquina
 backend=spawn(process.execPath,["src/server.js"],{cwd:backendDir,env:{...process.env,PORT:"4392",MONGODB_URI:uri,JWT_SECRET:"disposable-browser-suite-root-key-947",ADMIN_EMAILS:admins,CORS_ORIGIN:"http://127.0.0.1:5392,http://localhost:5392",WEBAUTHN_RP_ID:"localhost",FRONTEND_URL:"http://127.0.0.1:5392",NODE_ENV:"development",AUTH_RATE_LIMIT_MAX:"200",GOOGLE_CLIENT_ID:"",GOOGLE_CLIENT_SECRET:"",GOOGLE_REDIRECT_URI:"",...correio.env},stdio:["ignore","pipe","pipe"]});
 let logs="";backend.stdout.on("data",x=>logs=(logs+x).slice(-6000));backend.stderr.on("data",x=>logs=(logs+x).slice(-6000));
 let ready=false;
 for(let i=0;i<600;i++){if(backend.exitCode!==null)throw Error(logs);try{if((await fetch("http://127.0.0.1:4392/api/ready")).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 if(!ready)throw Error("E2E backend failed to become ready: "+logs);
 frontend=spawn(process.execPath,["node_modules/vite/bin/vite.js","preview","--host","127.0.0.1","--port","5392","--strictPort","--config",fileURLToPath(new URL("./preview.config.mjs",import.meta.url))],{cwd:frontendDir,stdio:"inherit"});
 frontend.on("exit",code=>{if(!closing)stop().finally(()=>process.exit(code||1));});
 backend.on("exit",code=>{if(!closing)stop().finally(()=>process.exit(code||1));});
 console.log("Disposable E2E application ready; no production services configured.");
}catch(error){console.error(error);await stop();process.exit(1);}
