import { test, expect } from "@playwright/test";
const password="Browser-test-only-947!";
const email=(project,kind)=>`${project}.${kind}@example.test`;

// Detector de "piscada": a cada quadro anota se o Início (menu do perfil) aparece sem o tour ou o card de primeira conta por cima.
async function instalaDetector(page){
 await page.addInitScript(()=>{
  window.__quadros=[];
  const cobre=()=>{
   const tour=document.querySelector(".tour-overlay"),card=document.querySelector(".first-account-overlay")||document.querySelector(".boot-cover");
   const inicio=Boolean(document.querySelector('button[aria-label="Abrir menu do perfil"]'));
   window.__quadros.push({tour:Boolean(tour),card:Boolean(card),inicio,fase:window.__fase||""});
   requestAnimationFrame(cobre);
  };
  requestAnimationFrame(cobre);
 });
}
const piscadas=(page)=>page.evaluate(()=>window.__quadros.filter(q=>q.inicio&&!q.tour&&!q.card).length);
async function entrar(page,address){
 await page.goto("/");
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(address);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 const resposta=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/auth/login"&&r.request().method()==="POST");
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 expect((await resposta).status()).toBe(200);
}

test("tour sem piscar o Início: trocar de tela, pular, sair sem conta e entrar de novo; quem tem conta entra direto",async({page},info)=>{
 const project=info.project.name;
 const tag=project==="mobile"?"celular":"pc";
 await page.emulateMedia({reducedMotion:"reduce"});
 await instalaDetector(page);
 // Conta nova de verdade: sem nenhuma conta (o servidor de teste cria uma base; aqui ela não aparece), como o teste do card de primeira conta.
 let semConta=true;
 await page.route(/\/api\/spaces\/[^/]+\/accounts$/,route=>semConta&&route.request().method()==="GET"?route.fulfill({json:{accounts:[]}}):route.fallback());
 
 const tour=page.getByRole("dialog",{name:"Tour do FinanFlow"});
 const card=page.getByRole("heading",{name:"Crie sua primeira conta"});
 const print=async nome=>{if(process.env.PRINTS_DIR){await page.waitForTimeout(700);await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-${nome}.png`});}};

 // 1) Primeira entrada: o tour aparece direto e trocar de tela não mostra o Início.
 await entrar(page,email(project,"tourflow"));
 await expect(tour).toBeVisible();
 expect(await piscadas(page),"Início apareceu antes do tour").toBe(0);
 await expect(tour.getByRole("heading",{name:"Bem-vindo ao FinanFlow"})).toBeVisible();
 await print("1-tour-tela-1");
 for(const titulo of ["Seu dinheiro no Início","Tudo começa no Novo","Contas, cartões e casal","Um assistente do seu jeito"]){
  await tour.getByRole("button",{name:/^(Começar|Próximo)$/}).click();
  await expect(tour.getByRole("heading",{name:titulo})).toBeVisible();
 }
 await print("2-tour-tela-5");
 await expect(tour.getByRole("button",{name:"Criar minha primeira conta"})).toBeVisible();
 await tour.getByRole("button",{name:"Voltar"}).click();
 await expect(tour.getByRole("heading",{name:"Contas, cartões e casal"})).toBeVisible();
 expect(await piscadas(page),"Início apareceu entre as telas do tour").toBe(0);

 // 2) Pular: vai direto ao card da primeira conta, sem o Início no meio.
 const marca=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/me/tour"&&r.request().method()==="PATCH");
 await tour.getByRole("button",{name:"Pular"}).click();
 expect((await marca).status()).toBe(200);
 await expect(card).toBeVisible();
 expect(await piscadas(page),"Início apareceu ao pular o tour").toBe(0);
 await print("3-primeira-conta-apos-pular");

 // 3) Sai sem criar conta e entra de novo: card da primeira conta direto, sem tour e sem Início.
 await page.getByRole("button",{name:/Sair/}).first().click();
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toBeVisible();
 await page.evaluate(()=>{window.__quadros=[];});
 await entrar(page,email(project,"tourflow"));
 await expect(card).toBeVisible();
 await expect(tour).toHaveCount(0);
 expect(await piscadas(page),"Início apareceu ao reentrar sem conta").toBe(0);
 await print("4-reentrar-sem-conta");

 // 4) Quem já tem conta entra direto no Início, sem tour nem card.
 await page.getByRole("button",{name:/Sair/}).first().click();
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toBeVisible();
 await page.evaluate(()=>{window.__quadros=[];});
 semConta=false;
 await entrar(page,email(project,"accounts"));
 await expect(page.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
 
 await expect(tour).toHaveCount(0);
 await expect(card).toHaveCount(0);
 const quadros=await page.evaluate(()=>window.__quadros);
 expect(quadros.some(q=>q.tour||q.card),"tour ou card apareceu para quem já tem conta").toBe(false);
 await print("5-com-conta-inicio");
});
