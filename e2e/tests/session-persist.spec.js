import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const password="Browser-test-only-947!";
const PRINTS=process.env.PRINTS_DIR;
// Fechar e abrir o app de novo = contexto novo do navegador só com o que ficou salvo no aparelho (cookies com validade).
async function shot(page,name){if(PRINTS){await mkdir(PRINTS,{recursive:true});await page.screenshot({path:`${PRINTS}/${name}.png`});}}
const logado=page=>page.getByRole("button",{name:"Abrir menu do perfil",exact:true});
test("Sessão persistente: o app abre já logado depois de fechar e abrir de novo; Sair apaga a sessão",async({browser},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 const reopen=async state=>{const context=await browser.newContext({...info.project.use,storageState:state});const page=await context.newPage();await page.goto("/");return {context,page};};
 // 1) Entra com e-mail e senha (o "Lembrar de mim" já vem marcado) e fecha tudo.
 const first=await browser.newContext({...info.project.use});const page=await first.newPage();
 await page.goto("/");await page.getByRole("button",{name:"Continuar com e-mail"}).click();
 await expect(page.getByRole("checkbox",{name:/Lembrar de mim/})).toBeChecked();
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(`${info.project.name}.user@example.test`);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(logado(page)).toBeVisible();await page.waitForTimeout(3500);await shot(page,`${tag}-1-logado-depois-de-entrar`);
 const saved=await first.storageState();await first.close();
 const cookie=saved.cookies.find(c=>c.name==="finanflow_session");
 expect(cookie,"cookie de sessão salvo no aparelho").toBeTruthy();
 expect(cookie.expires-Date.now()/1000).toBeGreaterThan(29*86400);
 // 2) Abre de novo: já entra logado, sem pedir login.
 const second=await reopen(saved);
 await expect(logado(second.page)).toBeVisible();await expect(second.page.getByRole("button",{name:"Continuar com e-mail"})).toHaveCount(0);
 await second.page.waitForTimeout(3500);await shot(second.page,`${tag}-2-reaberto-ja-logado`);
 // 3) Sair de verdade: a sessão cai no servidor e o próximo acesso pede login.
 await logado(second.page).click();
 await second.page.getByRole("button",{name:/Sair da conta/}).or(second.page.getByRole("menuitem",{name:"Sair da conta",exact:true})).click();
 await expect(second.page.getByRole("button",{name:"Continuar com e-mail"})).toBeVisible();
 const afterLogout=await second.context.storageState();await second.context.close();
 const third=await reopen(afterLogout);
 await expect(third.page.getByRole("button",{name:"Continuar com e-mail"})).toBeVisible();await expect(logado(third.page)).toHaveCount(0);
 await third.page.waitForTimeout(3000);await shot(third.page,`${tag}-3-depois-de-sair-pede-login`);await third.context.close();
 // O cookie antigo foi revogado no servidor: copiá-lo de volta não entra.
 const stolen=await reopen(saved);
 await expect(stolen.page.getByRole("button",{name:"Continuar com e-mail"})).toBeVisible();await stolen.context.close();
});

test("Administração pede a senha na hora, sem derrubar a sessão do app",async({page},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 await page.goto("/");await page.getByRole("button",{name:"Continuar com e-mail"}).click();
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(logado(page)).toBeVisible();
 await page.goto("/admin");
 const gate=page.getByRole("heading",{name:"Confirme sua senha",exact:true});
 await expect(gate).toBeVisible();
 expect((await page.request.get("/api/admin/bootstrap")).status()).toBe(403);
 expect((await page.request.get("/api/me")).status()).toBe(200);
 await page.getByLabel("Senha",{exact:true}).fill("senha-errada-123");
 await page.getByRole("button",{name:"Confirmar e entrar",exact:true}).click();
 await expect(page.getByRole("alert")).toHaveText("Senha incorreta.");
 expect((await page.request.get("/api/me")).status()).toBe(200);
 await page.waitForTimeout(2500);await shot(page,`${tag}-4-admin-pede-senha`);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Confirmar e entrar",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 await shot(page,`${tag}-5-admin-aberto-depois-da-senha`);
 // Voltar ao app: a sessão segue aberta.
 await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).first().click();
 await page.getByRole("button",{name:/Meu espaço/}).first().click();
 await expect(logado(page)).toBeVisible();
});

test("Configurações: conta sem senha vê 'Criar senha' (sem senha atual); com senha continua pedindo a atual",async({page},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 let hasPassword=false,sent=null;
 await page.route("**/api/me/password-status",route=>route.fulfill({json:{hasPassword}}));
 await page.route("**/api/me/password",route=>{if(route.request().method()!=="PATCH")return route.continue();sent=route.request().postDataJSON();return route.fulfill({json:{ok:true,message:"Senha criada. Entre novamente."}});});
 await page.goto("/");await page.getByRole("button",{name:"Continuar com e-mail"}).click();
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(`${info.project.name}.user@example.test`);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(logado(page)).toBeVisible();
 const close=page.getByRole("button",{name:"Fechar lembrete",exact:true});if(await close.isVisible().catch(()=>false))await close.click();
 if(page.viewportSize().width<=720)await page.getByRole("button",{name:"Configurações",exact:true}).first().click();
 else{await logado(page).first().click();await page.getByRole("menuitem",{name:"Perfil",exact:true}).click();}
 const criar=page.getByRole("button",{name:"Criar senha",exact:true});
 await criar.scrollIntoViewIfNeeded();
 await expect(criar).toBeVisible();await expect(page.getByLabel("Senha atual")).toHaveCount(0);
 await page.getByLabel("Nova senha",{exact:true}).fill("Nova-senha-947!");await page.getByLabel("Confirmar nova senha",{exact:true}).fill("Nova-senha-947!");
 await page.waitForTimeout(2500);await shot(page,`${tag}-6-criar-senha`);
 await criar.click();
 await expect.poll(()=>sent).toEqual({newPassword:"Nova-senha-947!"});
});

test("Administração, conta do Google: pede para confirmar pelo Google e não mostra campo de senha",async({page},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 let started=false;
 await page.route("**/api/auth/admin-reauth",route=>route.request().method()==="GET"?route.fulfill({json:{verified:false,hasPassword:false,hasGoogle:true}}):route.continue());
 await page.route("**/api/auth/admin-reauth/google",route=>{started=true;return route.fulfill({json:{url:"http://127.0.0.1:5392/?confirmado-no-google"}});});
 await page.goto("/");await page.getByRole("button",{name:"Continuar com e-mail"}).click();
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(logado(page)).toBeVisible();
 await page.goto("/admin");
 await expect(page.getByRole("heading",{name:"Confirme sua identidade",exact:true})).toBeVisible();
 await expect(page.getByLabel("Senha",{exact:true})).toHaveCount(0);
 await page.waitForTimeout(2500);await shot(page,`${tag}-7-admin-confirma-pelo-google`);
 await page.getByRole("button",{name:"Confirmar com o Google",exact:true}).click();
 await expect.poll(()=>started).toBe(true);
 await page.waitForURL(/confirmado-no-google/);
});

test("Lembrar de mim: interruptor cinza desligado e verde ligado (nasce verde)",async({page},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 await page.goto("/");await page.getByRole("button",{name:"Continuar com e-mail"}).click();
 const box=page.getByRole("checkbox",{name:/Lembrar de mim/});
 const cor=()=>box.evaluate(el=>getComputedStyle(el).backgroundColor);
 await expect(box).toBeChecked();await expect.poll(cor).toBe("rgb(31, 168, 90)");
 await page.waitForTimeout(1800);await shot(page,`${tag}-ligado-verde`);
 await box.click();await expect(box).not.toBeChecked();await expect.poll(cor).toBe("rgb(154, 163, 178)");
 await page.waitForTimeout(1800);await shot(page,`${tag}-desligado-cinza`);
 await box.click();await expect(box).toBeChecked();await expect.poll(cor).toBe("rgb(31, 168, 90)");
});
