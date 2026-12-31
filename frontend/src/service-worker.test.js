import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const code=readFileSync(new URL("../public/service-worker.js",import.meta.url),"utf8");
function worker(){
 const listeners={}, stored=new Map();let network=0, navigations=0, offline=false;
 const key=request=>typeof request==="string"?request:request.url;
 const caches={match:async request=>stored.get(key(request)),keys:async()=>["finanflow-pwa-v3"],delete:async()=>true,open:async()=>({put:async(request,response)=>stored.set(key(request),response),delete:async(request)=>stored.delete(key(request)),addAll:async()=>undefined})};
 const self={location:{origin:"https://app.example"},addEventListener:(name,handler)=>listeners[name]=handler,skipWaiting:()=>undefined,clients:{claim:async()=>undefined,matchAll:async()=>[{url:"https://app.example",navigate:()=>navigations++}]}};
 vm.runInNewContext(code,{self,caches,URL,fetch:async(request)=>{network++;if(offline)throw Error("offline");const url=typeof request==="string"?request:request.url;const tipo=url.endsWith(".js")?"text/javascript":/\.(png|webp)$/.test(url)?"image/webp":"text/html";return new Response("network",{headers:{"content-type":tipo}});}});
 function request(path,mode="cors",method="GET"){let response;listeners.fetch({request:{url:"https://app.example"+path,mode,method},respondWith:value=>response=value});return response;}
 return {listeners,stored,request,get network(){return network;},get navigations(){return navigations;},setOffline:()=>offline=true};
}
test("PWA serves immutable build assets from cache after the first request",async()=>{
 const w=worker();await w.request("/assets/index-abcdefgh.js");assert.equal(w.network,1);await w.request("/assets/index-abcdefgh.js");assert.equal(w.network,1);
 assert.equal(w.request("/api/me"),undefined);assert.equal(w.request("/api/auth/login","cors","POST"),undefined);
});
test("PWA refreshes navigation, supports offline shell and never substitutes HTML for a script",async()=>{
 const w=worker();w.stored.set("/",new Response("shell"));await w.request("/","navigate");assert.equal(w.network,1);
 w.setOffline();assert.equal(await(await w.request("/admin","navigate")).text(),"shell");
 await assert.rejects(w.request("/assets/missing-abcdefgh.js"));
});
test("PWA activation does not reload open forms",async()=>{
 const w=worker();let finished;w.listeners.activate({waitUntil:promise=>finished=promise});await finished;assert.equal(w.navigations,0);
});
function reports(windows=[]){
 const listeners={},shown=[],opened=[];
 const self={location:{origin:"https://app.example"},addEventListener:(name,handler)=>listeners[name]=handler,registration:{showNotification:async(title,options)=>shown.push({title,options})},clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(code,{self,caches:{},URL});
 const fire=async(name,event)=>{let done;listeners[name]({...event,waitUntil:promise=>done=promise});await done;};
 return {fire,shown,opened};
}
const reportId="a".repeat(24);
test("Push shows the report title and the short summary, and never trusts a malformed payload",async()=>{
 const w=reports();
 await w.fire("push",{data:{json:()=>({titulo:"Relatório diário",id:reportId,corpo:"Entrou: R$ 0,00\nSaiu: R$ 10,00"})}});
 await w.fire("push",{data:{json:()=>({titulo:"Você gastou R$ 10,00",id:"/evil",corpo:{a:1}})}});
 await w.fire("push",{data:{json:()=>{throw Error("bad");}}});
 assert.deepEqual(w.shown.map(x=>x.title),["Relatório diário","FinanFlow","FinanFlow"]);
 assert.equal(w.shown[0].options.body,"Entrou: R$ 0,00\nSaiu: R$ 10,00");assert.ok(w.shown.slice(1).every(x=>x.options.body===undefined));assert.equal(w.shown[0].options.tag,"relatorio-"+reportId);assert.equal(w.shown[0].options.renotify,true);assert.equal(w.shown[0].options.data.id,reportId);assert.equal(w.shown[1].options.data.id,"");
});
test("Tapping the push opens the report, reusing an open window without reloading it",async()=>{
 const notification={close:()=>undefined,data:{id:reportId}},closed=reports();
 await closed.fire("notificationclick",{notification});assert.deepEqual(closed.opened,["/?relatorio="+reportId]);
 const sent=[];let focused=0;const open=reports([{postMessage:message=>sent.push({...message}),focus:async()=>focused++}]);
 await open.fire("notificationclick",{notification});assert.deepEqual(sent,[{tipo:"abrir-relatorio",id:reportId}]);assert.equal(focused,1);assert.deepEqual(open.opened,[]);
});

test("PWA never caches HTML in place of the opening logo and discards a poisoned entry",async()=>{
 const w=worker();
 w.stored.set("https://app.example/abertura/logo-transparente-v2.webp",new Response("<html>shell</html>",{headers:{"content-type":"text/html"}}));
 const resposta=await w.request("/abertura/logo-transparente-v2.webp");
 assert.equal(w.network,1);
 assert.equal(resposta.headers.get("content-type"),"image/webp");
 await w.request("/abertura/logo-transparente-v2.webp");
 assert.equal(w.network,1);
});
