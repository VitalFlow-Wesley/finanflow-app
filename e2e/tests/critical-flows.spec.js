import { test, expect } from "@playwright/test";
import { totp } from "../../backend/src/mfa-crypto.js";
const api="http://127.0.0.1:5392", password="Browser-test-only-947!";
const email=(project,kind)=>`${project}.${kind}@example.test`;
// A Administração pede a senha de novo (confirmação de identidade); a sessão do app não cai. Dentro da janela de 15 min não pede.
async function confirmaSenha(page){
 const gate=page.getByRole("heading",{name:"Confirme sua senha",exact:true}),panel=page.getByRole("heading",{name:"Painel administrativo",exact:true});
 await gate.or(panel).first().waitFor();
 if(await gate.isVisible()){await page.getByLabel("Senha",{exact:true}).fill(password);await page.getByRole("button",{name:"Confirmar e entrar",exact:true}).click();}
}
// O segundo fator é da conta da pessoa: abre pelas Configurações (não pela Administração).
async function abreSegundoFator(page){
 await page.goto("/");
 await page.addLocatorHandler(page.getByRole("button",{name:"Pular",exact:true}),async x=>{await x.click();});
 await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).click();
 await page.getByRole("menuitem",{name:"Configurações",exact:true}).click();
 await page.getByRole("button",{name:/Segundo fator/}).click();
}
async function login(page,address,path="/admin"){
 await page.goto(path);
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill(address);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 const readyRequests=[];
 const track=request=>{if(new URL(request.url()).pathname==="/api/ready")readyRequests.push(request);};
 page.on("request",track);
 const response=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/auth/login" && response.request().method()==="POST");
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 expect((await response).status()).toBe(200);
 page.off("request",track);expect(readyRequests).toHaveLength(0);
}
async function logout(page){
 await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).click();
 const perfil=page.getByRole("menuitem",{name:"Perfil",exact:true}),sair=page.getByRole("button",{name:/Sair da conta/}); // no app o Sair mora no Perfil; na Administração, no menu dela
 await perfil.or(sair).first().waitFor();if(await perfil.isVisible())await perfil.click();
 await sair.click();
 await page.getByRole("alertdialog").getByRole("button",{name:"Sair",exact:true}).click();
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toBeVisible();
}
test.beforeEach(async({context})=>{
 // Fail closed: browser requests cannot reach production or external integrations.
 await context.route("**/*",route=>{
  const url=new URL(route.request().url());
  return ["127.0.0.1","localhost","[::1]"].includes(url.hostname)?route.continue():route.abort("blockedbyclient");
 });
});
test("usuário comum: permissão administrativa negada e logout revoga sessão",async({page},info)=>{
 await login(page,email(info.project.name,"user"));
 await expect(page.getByRole("heading",{name:"Acesso administrativo negado",exact:true})).toBeVisible();
 expect((await page.request.get(api+"/api/admin/bootstrap")).status()).toBe(403);
 const me=await page.request.get(api+"/api/me");expect(me.status()).toBe(200);expect((await me.json()).user.isAdmin).toBe(false);
 const cookies=await page.context().cookies();
 await page.goto("/planejamento/dividas");
 // Conta gratuita: o endereço direto do plano de dívidas mostra o bloqueio do plano, não a tela paga.
 await expect(page.getByRole("region",{name:"Planejamento: recurso dos planos Plus e Premium"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Plano mensal para quitar dívidas",exact:true})).toHaveCount(0);
 await page.goto("/");
 await expect(page.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
 await logout(page);
 expect((await page.request.get(api+"/api/me")).status()).toBe(401);
 const replay=await page.request.get(api+"/api/me",{headers:{Cookie:cookies.map(c=>`${c.name}=${c.value}`).join("; ")}});
 expect(replay.status()).toBe(401);
});
test("admin libera cortesia Premium sem prazo para cliente com teste expirado",async({page,browser},info)=>{
 const project=info.project.name;
 await login(page,email(project,"owner"));await confirmaSenha(page);
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Clientes",exact:true}).click();
 await page.getByPlaceholder("Buscar nome ou e-mail").fill(email(project,"courtesy"));
 await page.locator(".admin-client-list article").filter({hasText:email(project,"courtesy")}).getByRole("button",{name:"Ver cliente",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:`${project} courtesy`});
 await expect(dialog).toBeVisible();
 await dialog.getByRole("button",{name:"Premium",exact:true}).click();
 await expect(dialog.getByRole("status")).toHaveText("Acesso atualizado com sucesso.");
 await expect(dialog.getByText("Cortesia sem vencimento",{exact:true})).toBeVisible();
 await expect(dialog.getByText("Sem vencimento",{exact:true})).toBeVisible();
 await expect(dialog).toHaveAttribute("aria-busy","false");
 await page.keyboard.press("Escape");await expect(dialog).not.toBeVisible();
 // Separate browser session: the user's own login must reflect the admin action.
 const userContext=await browser.newContext({baseURL:"http://127.0.0.1:5392"});
 try{
  await userContext.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  const userPage=await userContext.newPage();await login(userPage,email(project,"courtesy"),"/");
  await expect(userPage.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
  const current=await userPage.request.get(api+"/api/me");expect(current.status()).toBe(200);
  expect((await current.json()).user).toMatchObject({role:"USER",isAdmin:false,planCode:"PREMIUM",accessOrigin:"COURTESY",trialStatus:"CONVERTED",trialEndsAt:null});
  expect((await userPage.request.get(api+"/api/admin/bootstrap")).status()).toBe(403);
 }finally{await userContext.close();}
});
test("MFA: configura, impede acesso sem código, rejeita repetição e permite recuperação",async({page},info)=>{
 const address=email(info.project.name,"mfa");
 await login(page,address);await confirmaSenha(page);await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:/segundo fator/i})).toHaveCount(0); // não existe mais no Painel administrativo
 await abreSegundoFator(page);
 await page.getByLabel("Senha atual",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Começar configuração",exact:true}).click();
 const secret=await page.locator(".mfa-secret").innerText();expect(secret).toMatch(/^[A-Z2-7]{32}$/);
 const code=totp(secret,Math.floor(Date.now()/30000));
 await page.getByLabel("Código de 6 dígitos",{exact:true}).fill(code);
 await page.getByRole("button",{name:"Ativar segundo fator",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Guarde seus códigos de recuperação",exact:true})).toBeVisible();
 const codes=await page.locator(".mfa-codes code").allTextContents();expect(codes).toHaveLength(10);
 await page.getByRole("button",{name:"Guardei os códigos, continuar",exact:true}).click();
 await expect(page.getByRole("button",{name:/Segundo fator/})).toContainText("Ativo"); // de volta às Configurações, já com o segundo fator ativo
 await page.goto("/admin");await confirmaSenha(page); // ativar o segundo fator abre uma sessão nova: a Administração pede a senha de novo
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 await logout(page);
 await login(page,address);
 await expect(page.getByRole("heading",{name:"Confirme seu acesso",exact:true})).toBeVisible();
 const before=await page.request.get(api+"/api/admin/bootstrap");expect(before.status()).toBe(403);expect((await before.json()).code).toBe("MFA_REQUIRED");
 expect((await page.request.get(api+"/api/spaces")).status()).toBe(403);
 await page.getByLabel("Código de 6 dígitos",{exact:true}).fill(code);
 await page.getByRole("button",{name:"Confirmar acesso",exact:true}).click();
 await expect(page.getByRole("alert")).toHaveText("Código inválido ou já utilizado.");
 await page.getByRole("button",{name:"Usar código de recuperação",exact:true}).click();
 await page.getByLabel("Código de recuperação",{exact:true}).fill(codes[0]);
 await page.getByRole("button",{name:"Confirmar acesso",exact:true}).click();await confirmaSenha(page);
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 expect((await page.request.get(api+"/api/admin/bootstrap")).status()).toBe(200);
 const reuse=await page.request.post(api+"/api/auth/mfa/verify",{headers:{Origin:"http://127.0.0.1:5392"},data:{recoveryCode:codes[0]}});expect(reuse.status()).toBe(400);
 await abreSegundoFator(page);
 await expect(page.getByText("Códigos de recuperação disponíveis: 9.",{exact:true})).toBeVisible();
});

// Relato de produção (07/12/2026): app -> Administração -> voltar derrubava a sessão. A navegação agora acontece dentro do app, sem recarregar a página.
test("app -> Administração -> voltar ao FinanFlow mantém a sessão: 2 idas e voltas e recarregamento no /admin",async({page},info)=>{
 await login(page,email(info.project.name,"owner"),"/");
 const profile=page.getByRole("button",{name:"Abrir menu do perfil",exact:true});
 await expect(profile).toBeVisible();
 await page.evaluate(()=>{window.__semRecarregar=true;});
 for(let volta=1;volta<=2;volta++){
  await profile.first().click();
  await page.getByRole("menuitem",{name:/Administração/}).click();await confirmaSenha(page);
  await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/admin");
  await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).first().click();
  await page.getByRole("button",{name:/Meu espaço/}).first().click();
  await expect(profile).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
 }
 expect(await page.evaluate(()=>window.__semRecarregar===true)).toBe(true);
 expect((await page.request.get(api+"/api/spaces")).status()).toBe(200);
 // Recarregar a página inteira já dentro do /admin também não pode derrubar a sessão.
 await profile.first().click();
 await page.getByRole("menuitem",{name:/Administração/}).click();await confirmaSenha(page);
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole("heading",{name:"Painel administrativo",exact:true})).toBeVisible();
 expect(new URL(page.url()).pathname).toBe("/admin");
});

// Login com Google: enquanto a configuração do Google carrega, o botão mostra "Aguarde, conectando..." (sem aviso de "sendo configurado").
test("Entrar com Google mostra estado de carregamento até a configuração chegar",async({page})=>{
 let liberar;const espera=new Promise(resolve=>{liberar=resolve;});
 await page.route("**/api/auth/providers",async route=>{await espera;await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({google:true})});});
 await page.goto("/");
 const carregando=page.getByRole("button",{name:"Aguarde, conectando..."});
 await expect(carregando).toBeVisible();
 await expect(carregando).toBeDisabled();
 await expect(page.getByText(/sendo configurado/)).toHaveCount(0);
 liberar();
 const pronto=page.getByRole("button",{name:"Continuar com Google"});
 await expect(pronto).toBeVisible();
 await expect(pronto).toBeEnabled();
});

// Tela de login limpa e aviso de sessão sem jargão (relato de 09/12/2026).
test("tela de login limpa: sem textos extras e sem '(Motivo: ...)'",async({page})=>{
 await page.goto("/");
 await expect(page.getByRole("button",{name:/Continuar com Google/})).toBeVisible();
 await expect(page.getByRole("textbox",{name:"E-mail",exact:true})).toBeVisible();
 await expect(page.getByText(/Com o Google, o FinanFlow recebe/)).toHaveCount(0);
 await expect(page.getByText(/Não vale para contas administrativas/)).toHaveCount(0);
 await expect(page.getByText(/Motivo:/)).toHaveCount(0);
});

// Nova tela de entrada: topo com benefícios, folha com os botões; e-mail e cadastro abrem na própria folha.
test("tela de entrada: benefícios, botões, formulário de e-mail e cadastro na folha, termos com links",async({page})=>{
 await page.route("**/api/auth/providers",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({google:true})}));
 await page.addInitScript(()=>{localStorage.setItem("finanflow_last_method","google");});
 await page.goto("/");
 for(const text of ["Fale o gasto, ele entra sozinho","Contas do casal no mesmo lugar","Veja pra onde seu dinheiro vai"])await expect(page.getByText(text,{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:/Continuar com Google/})).toContainText("Último usado");
 await expect(page.getByRole("textbox",{name:"E-mail",exact:true})).toBeVisible();
 await expect(page.getByLabel("Senha",{exact:true})).toBeVisible();
 await expect(page.getByRole("checkbox",{name:/Lembrar de mim/})).toBeChecked();
 await expect(page.getByRole("button",{name:"Esqueci minha senha"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Entrar",exact:true})).toBeVisible();
 await expect(page.getByText("ou continue com")).toBeVisible();
 await expect(page.getByText(/Bem-vindo/)).toHaveCount(0);
 await expect(page.getByRole("link",{name:"Termos de Uso"})).toHaveAttribute("href","/termos");
 await expect(page.getByRole("link",{name:"Política de Privacidade"})).toHaveAttribute("href","/privacidade");
 await page.getByRole("button",{name:"Criar conta",exact:true}).click();
 await expect(page.getByLabel("Senha",{exact:true})).toHaveCount(1);
 for(const name of ["Nome","E-mail"])await expect(page.getByRole("textbox",{name,exact:true})).toBeVisible();
 await expect(page.getByLabel("Senha",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Criar conta",exact:true})).toBeVisible();
 await expect(page.getByLabel("Nome",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Entrar",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(page.getByLabel("Nome",{exact:true})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toBeVisible();
});

test("Continuar com Google usa o fluxo que cria a conta na primeira vez e só entra nas seguintes",async({page})=>{
 await page.route("**/api/auth/providers",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({google:true})}));
 await page.route("https://finanflow-api.onrender.com/**",route=>route.fulfill({status:200,contentType:"text/html",body:"<p>google</p>"}));
 await page.goto("/");
 const pedido=page.waitForRequest(request=>request.url().includes("/api/auth/google?intent=register"));
 await page.getByRole("button",{name:/Continuar com Google/}).click();
 await pedido;
});

test("cadastro por e-mail abre sem caixa de aceite: o texto 'Ao continuar' vale como aceite e o formulário envia o aceite",async({page})=>{
 await page.goto("/");
 await page.getByRole("button",{name:"Criar conta",exact:true}).click();
 await expect(page.getByLabel("Senha",{exact:true})).toHaveCount(1);
 await expect(page.getByRole("checkbox")).toHaveCount(0);
 const envio=page.waitForRequest(request=>new URL(request.url()).pathname==="/api/auth/register"&&request.method()==="POST");
 await page.getByRole("textbox",{name:"Nome",exact:true}).fill("Pessoa Teste");
 await page.getByRole("textbox",{name:"E-mail",exact:true}).fill("nova.pessoa@example.test");
 await page.getByLabel("Senha",{exact:true}).fill("Senha-so-de-teste-947!");
 await page.getByRole("button",{name:"Criar conta",exact:true}).click();
 expect((await envio).postDataJSON().acceptLegal).toBe(true);
});
test("reabrir o app logado: carregamento neutro enquanto a sessão é conferida, sem piscar o login",async({page},info)=>{
 await login(page,email(info.project.name,"user"),"/");
 let liberar;const segura=new Promise(r=>{liberar=r;});
 await page.route(/\/api\/me$/,async route=>{await segura;await route.continue();});
 await page.reload();
 await expect(page.getByRole("status").filter({hasText:"Preparando suas finanças"})).toBeAttached();
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toHaveCount(0);
 liberar();
 await expect(page.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible({timeout:20000});
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toHaveCount(0);
});
test("sem cookie de sessão: volta ao login sem dizer que a sessão expirou",async({page})=>{
 // Usuário guardado no aparelho, mas nenhum cookie: a API responde 401 "Token não informado." (nunca havia sessão ativa).
 await page.addInitScript(()=>{localStorage.setItem("finanflow_user",JSON.stringify({id:"000000000000000000000001",name:"Teste Sem Sessao",email:"sem.sessao@example.test",role:"USER",emailVerified:true}));});
 await page.goto("/");
 await expect(page.getByRole("button",{name:"Continuar com Google"})).toBeVisible({timeout:30000});
 await expect(page.getByText(/expirou/)).toHaveCount(0);
 await expect(page.getByText(/Motivo:/)).toHaveCount(0);
});

// Sair por vontade própria nunca pode mostrar "Sua sessão expirou" nem "(Motivo: ...)".
test("sair da conta por vontade própria não mostra aviso de sessão expirada",async({page},info)=>{
 await login(page,email(info.project.name,"user"),"/");
 await expect(page.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
 await logout(page);
 await expect(page.getByText(/expirou/)).toHaveCount(0);
 await expect(page.getByText(/Motivo:/)).toHaveCount(0);
 await page.waitForTimeout(1500);
 await expect(page.getByText(/expirou/)).toHaveCount(0);
});

test("barra inferior (celular): Início, Lançamentos, Novo, Contas e Configurações; não existe aba Mais; o botão central abre o leque e a opção Lançamento abre o novo lançamento",async({page},info)=>{
 test.skip(info.project.name!=="mobile","a barra inferior só existe no celular");
 await login(page,email(info.project.name,"user"),"/");
 const bar=page.getByRole("navigation",{name:"Navegação principal"});
 await expect(bar).toBeVisible();
 await expect(bar.getByRole("button")).toHaveText(["Início","Lançamentos","Novo","Contas","Configurações"]);
 await expect(page.getByRole("button",{name:"Mais",exact:true})).toHaveCount(0);
 const box=await bar.boundingBox();const fim=box.y+box.height,altura=page.viewportSize().height;expect(fim).toBeGreaterThan(altura-24);expect(fim).toBeLessThanOrEqual(altura);
 await bar.getByRole("button",{name:"Novo: abrir atalhos"}).click();
 await page.getByRole("menu",{name:"Atalhos do botão Novo"}).getByRole("menuitem",{name:"Lançamento",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Como você quer registrar?"})).toBeVisible();
 // O formulário abre em tela individual, cobre a barra e trava a rolagem do fundo; fechar devolve a navegação.
 await expect(page.getByRole("dialog",{name:"Novo lançamento"})).toBeVisible();
 await page.getByRole("button",{name:"Fechar lançamento"}).click();
 await expect(page.getByRole("dialog",{name:"Novo lançamento"})).toHaveCount(0);
 await bar.getByRole("button",{name:"Configurações",exact:true}).click();
 await expect(bar.getByRole("button",{name:"Configurações",exact:true})).toHaveClass(/active/);
 await bar.getByRole("button",{name:"Início",exact:true}).click();
 await expect(bar.getByRole("button",{name:"Início",exact:true})).toHaveClass(/active/);
 for(const item of [/^Nova transação$/,/^Transferir/,/^Relatórios$/,/^Planejamento$/,/^Espaço do casal$/])await expect(page.locator(".home-actionrow").getByRole("button",{name:item})).toBeVisible();
 await expect(page.getByRole("button",{name:"Pessoal",exact:true})).toHaveCount(0);
});

test("cartão do Início: rótulo Saldo total, Receitas/Despesas, e o nome Saldo livre seguro não aparece em nenhuma aba",async({page},info)=>{
 await login(page,email(info.project.name,"user"),"/");
 const card=page.locator(".saldo-card");
 await expect(card).toBeVisible();await expect(card.getByText("Saldo total")).toBeVisible();
 await expect(card.getByText("Receitas")).toBeVisible();await expect(card.getByText("Despesas")).toBeVisible();
 await expect(page.getByRole("button",{name:/Ocultar valores/})).toBeVisible();
 for(const aba of ["Início","Lançamentos","Contas","Planejamento","Relatórios","Configurações"]){
  const alvo=page.getByRole("button",{name:aba,exact:true}).first();
  if(await alvo.count()){await alvo.click();await page.waitForTimeout(250);}
  await expect(page.getByText(/saldo livre seguro/i)).toHaveCount(0);
 }
});

// Tour do primeiro acesso: aparece uma vez, a marca fica na conta (vale em outro aparelho) e pode ser revisto nas Configurações.
test("tour do primeiro acesso: 4 telas, Voltar/Próximo/Começar, não repete em outro aparelho e reabre nas Configurações",async({page,browser},info)=>{
 const project=info.project.name;
 const tag=project==="mobile"?"celular":"pc";
 let esperou=false;const print=async nome=>{if(process.env.PRINTS_DIR){await page.waitForTimeout(esperou?600:1500);esperou=true;await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-${nome}.png`});}};
 await login(page,email(project,"tour"),"/");
 const tour=page.getByRole("dialog",{name:"Tour do FinanFlow"});
 await expect(tour).toBeVisible();
 await expect(tour.getByText("Suas finanças em fluxo")).toBeVisible();
 await expect(tour.getByRole("heading",{name:"Bem-vindo ao FinanFlow"})).toBeVisible();
 await expect(page.locator(".floating-message")).toBeHidden();
 const topo=await tour.getByRole("heading",{name:"Bem-vindo ao FinanFlow"}).boundingBox();
 expect(topo.y).toBeGreaterThanOrEqual(0);
 await expect(tour.getByText("Suas finanças organizadas, sem complicação.")).toBeVisible();
 await expect(tour.getByRole("progressbar")).toHaveAttribute("aria-valuenow","1");
 await expect(tour.getByRole("button",{name:"Voltar"})).toHaveCount(0);
 const posPular=await tour.getByRole("button",{name:"Pular"}).boundingBox();
 await expect(tour.getByRole("button",{name:"Pular"})).toBeVisible();
 await print("tour-1-bem-vindo");
 await tour.getByRole("button",{name:"Próximo"}).click();
 await expect(tour.getByRole("heading",{name:"Suas contas num lugar só"})).toBeVisible();
 await expect(tour.getByText("Banco, carteira, cofre e cartão com fatura. Arraste pra mudar a ordem.")).toBeVisible();
 await expect(tour.getByText("Carteira",{exact:true})).toBeVisible();
 await expect(tour.getByText("Cofre",{exact:true})).toBeVisible();
 await expect(tour.getByText("Suas finanças em fluxo")).toHaveCount(0);
 for(const marca of await tour.locator(".tour-bank:not(.tour-lugar)").all()){const caixa=await marca.boundingBox();expect(Math.abs(caixa.width-caixa.height)).toBeLessThan(1);expect(caixa.width).toBeGreaterThan(40);await expect(marca.locator("img")).toHaveJSProperty("complete",true);}
 expect(await tour.getByRole("button",{name:"Pular"}).boundingBox()).toEqual(posPular);
 await print("tour-2-contas");
 await tour.getByRole("button",{name:"Próximo"}).click();
 await expect(tour.getByRole("heading",{name:"Lance falando"})).toBeVisible();
 await expect(tour.getByText("Pão na padaria")).toBeVisible();
 await expect(tour.getByText("Montado para confirmar")).toBeVisible();
 await expect(tour.getByRole("button",{name:"Pular"})).toBeVisible();
 await print("tour-3-voz");
 await tour.getByRole("button",{name:"Voltar"}).click();
 await expect(tour.getByRole("heading",{name:"Suas contas num lugar só"})).toBeVisible();
 await tour.getByRole("button",{name:"Próximo"}).click();
 await tour.getByRole("button",{name:"Próximo"}).click();
 await expect(tour.getByRole("heading",{name:"Transfira sem complicação"})).toBeVisible();
 await expect(tour.getByRole("progressbar")).toHaveAttribute("aria-valuenow","4");
 await expect(tour.getByRole("button",{name:"Pular"})).toBeVisible();
 await expect(tour.getByRole("button",{name:"Próximo"})).toHaveCount(0);
 await print("tour-4-transferir");
 const marca=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/me/tour"&&response.request().method()==="PATCH");
 await tour.getByRole("button",{name:"Começar"}).click();
 expect((await marca).status()).toBe(200);
 await expect(tour).toHaveCount(0);
 // Outro aparelho (contexto novo, sem nada guardado): a marca está na conta, então o tour não volta.
 const outro=await browser.newContext();
 const segunda=await outro.newPage();
 await login(segunda,email(project,"tour"),"/");
 await expect(segunda.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
 await expect(segunda.getByRole("dialog",{name:"Tour do FinanFlow"})).toHaveCount(0);
 // Revisão pelas Configurações.
 await segunda.getByRole("button",{name:"Abrir menu do perfil",exact:true}).click();
 await segunda.getByRole("menuitem",{name:"Configurações"}).click();
 await segunda.getByRole("button",{name:/^Tour/}).click();
 await expect(segunda.getByRole("dialog",{name:"Tour do FinanFlow"})).toBeVisible();
 await segunda.getByRole("button",{name:"Pular"}).click();
 await expect(segunda.getByRole("dialog",{name:"Tour do FinanFlow"})).toHaveCount(0);
 await outro.close();
});

test("tour: Pular tour encerra e nunca mais aparece",async({page},info)=>{
 const project=info.project.name;
 await login(page,email(project,"tourskip"),"/");
 const tour=page.getByRole("dialog",{name:"Tour do FinanFlow"});
 await expect(tour).toBeVisible();
 const marca=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/me/tour"&&response.request().method()==="PATCH");
 await tour.getByRole("button",{name:"Pular"}).click();
 expect((await marca).status()).toBe(200);
 await expect(tour).toHaveCount(0);
 await page.reload();
 await expect(page.getByRole("button",{name:"Abrir menu do perfil",exact:true})).toBeVisible();
 await expect(page.getByRole("dialog",{name:"Tour do FinanFlow"})).toHaveCount(0);
});
