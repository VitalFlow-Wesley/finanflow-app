import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { actor, useActor, call, transaction, month, base } from "../financial-fixtures.js";
const br=(iso)=>iso.split("-").reverse().join("/");
// Os campos de dinheiro são "de banco" (digitam-se os centavos): 60.03 vira 6003.
const cents=(valor)=>String(Math.round(Number(valor)*100));
// Campo "de banco": clica, apaga dígito a dígito (sem depender de seleção) e digita os centavos tecla a tecla (o cursor fica sempre no fim; fill() não serve aqui).
async function fillMoney(campo,valor){await campo.click();for(let i=0;i<20;i++)await campo.press("Backspace");await expect(campo).toHaveValue("");await campo.pressSequentially(cents(valor));}
async function nav(page,name){if(page.viewportSize().width<=720&&name==="Início"){await page.getByRole("button",{name:"Início",exact:true}).click();return;}if(page.viewportSize().width<=720&&!["Lançamentos","Contas","Configurações"].includes(name)){await page.getByRole("navigation",{name:"Navegação principal"}).getByRole("button",{name:"Início",exact:true}).click();await page.locator(".home-actionrow").getByRole("button",{name,exact:true}).click();return;}await page.getByRole("button",{name,exact:true}).first().click();}
// O lembrete de vencimentos abre sozinho depois que os lançamentos carregam (a fixture de série tem parcela atrasada) e, no celular,
// cobre botões do extrato. Um isVisible() pontual corre contra esse carregamento; o handler fecha o aviso sempre que ele aparecer
// e bloquear uma ação, independente de quando renderizar.
// Os testes de avisos (Fase 3) precisam ver o lembrete aberto, então ficam fora desse fechamento automático.
test.beforeEach(async({page},info)=>{
 if(/aviso/i.test(info.title))return;
 await page.addLocatorHandler(page.getByRole("button",{name:"Fechar lembrete",exact:true}),async button=>{await button.click();});
});
async function manual(page,{type,description,amount,status="pago",count="1"}){
 await nav(page,"Lançamentos");
 const fresh=page.getByRole("button",{name:"Novo lançamento",exact:true});if(await fresh.isVisible())await fresh.click();
 await page.getByRole("button",{name:/Lançamento manual/}).click();
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await form.getByRole("combobox",{name:"Tipo",exact:true}).selectOption(type);
 await form.getByLabel("Descrição",{exact:true}).fill(description);
 await form.getByRole("combobox",{name:"Parcelamento",exact:true}).selectOption(count);
 await fillMoney(form.getByLabel(count==="1"?"Valor":"Valor de cada parcela",{exact:true}),amount);
 await form.getByLabel("Data / vencimento",{exact:true}).fill(br(month()+"-10"));
 await form.getByRole("combobox",{name:"Categoria",exact:true}).selectOption(type==="receita"?"Salário":"Moradia");
 await form.getByRole("combobox",{name:"Status",exact:true}).selectOption(status);
 const saved=page.waitForResponse(r=>r.request().method()==="POST"&&/\/transactions$/.test(new URL(r.url()).pathname));
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 const response=await saved;expect(response.status()).toBe(201);await expect(form).not.toBeVisible();return response.json();
}
async function balance(page,value){await nav(page,"Contas");await expect(page.locator(".primary-balance strong")).toHaveText(value);}
test("lançamentos, parcelas, recorrência, saldo e exportações conferem com valores conhecidos",async({page,context},info)=>{
 test.setTimeout(90000);
 const fixture=await actor(info.project.name,"finance");await useActor(context,fixture);await page.goto("/");
 await balance(page,/1\.000,00/);
 await fillMoney(page.getByLabel("Saldo inicial",{exact:true}),"1000.01");
 const update=page.waitForResponse(r=>r.request().method()==="PUT"&&r.url().includes("/accounts/"));
 await page.getByRole("button",{name:"Salvar saldo inicial",exact:true}).click();expect((await update).status()).toBe(200);
 await manual(page,{type:"receita",description:"Salary fixture",amount:500.02});
 await manual(page,{type:"despesa",description:"Market fixture",amount:50.03});
 const installments=await manual(page,{type:"despesa",description:"Installment fixture",amount:33.33,status:"pendente",count:"3"});
 expect(installments.transactions).toHaveLength(3);expect(installments.transactions.map(t=>t.amount)).toEqual([33.33,33.33,33.33]);expect(installments.transactions[0].totalAmount).toBe(99.99);
 const fixed=await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({description:"Monthly fixture",amount:10,recurrence:"monthly"}));
 expect(fixed.status).toBe(201);expect(fixed.body.transactions).toHaveLength(24);
 const meal=await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({type:"receita",description:"Meal fixture",amount:200,status:"pago",fundingSource:"meal"}));expect(meal.status).toBe(201);
 const pending=await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({description:"=1+1",amount:100}));expect(pending.status).toBe(201);
 await page.reload();await balance(page,/1\.450,00/);
 await expect(page.locator(".saldo-value")).toHaveText(/1\.450,00/);
 // Persisted base balance must not be changed as paid transactions are accumulated in the UI.
 const accounts=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`);expect(accounts.body.accounts[0].balance).toBe(1000.01);
 await nav(page,"Lançamentos");const row=page.locator(".transaction-row").filter({hasText:"Market fixture"});await row.getByRole("button",{name:"Editar",exact:true}).click();
 await fillMoney(page.getByLabel("Valor",{exact:true}),"60.03");
 const edited=page.waitForResponse(r=>r.request().method()==="PUT"&&r.url().includes("/transactions/"));await page.getByRole("button",{name:"Salvar edição",exact:true}).click();expect((await edited).status()).toBe(200);
 await balance(page,/1\.440,00/);
 await nav(page,"Relatórios");
 await expect(page.locator(".report-kpi").filter({hasText:"Saldo inicial"}).locator("strong")).toHaveText(/1\.000,01/);
 await expect(page.locator(".report-kpi").filter({hasText:"Receitas recebidas"}).locator("strong")).toHaveText(/500,02/);
 await expect(page.locator(".report-kpi").filter({hasText:"Saldo final"}).locator("strong")).toHaveText(/1\.440,00/);
 const downloading=page.waitForEvent("download");await page.getByRole("button",{name:"Planilha",exact:true}).click();const download=await downloading;
 const csv=await readFile(await download.path(),"utf8");expect(csv).toContain('"\t=1+1"');expect(csv).toContain('"60,03"');expect(csv).toContain('"Salary fixture"');expect(csv).not.toContain('"=1+1"');
 // The PDF action uses browser printing; exercise it, then render the print document in Chromium.
 await page.evaluate(()=>{window.__printCalled=false;window.print=()=>window.__printCalled=true;});
 await expect(page.getByRole("button",{name:"PDF",exact:true})).toBeEnabled();
 await expect(page.locator(".dp-report [role=status]")).not.toBeVisible();
 await page.getByRole("button",{name:"PDF",exact:true}).click();expect(await page.evaluate(()=>window.__printCalled)).toBe(true);
 await page.emulateMedia({media:"print"});await expect(page.locator(".report-print-header")).toBeVisible();await expect(page.locator(".floating-message")).not.toBeVisible();await expect(page.locator(".due-reminder-fab")).not.toBeVisible();
 const pdf=await page.pdf({path:info.outputPath("financial-report.pdf"),format:"A4",printBackground:true});expect(pdf.subarray(0,4).toString()).toBe("%PDF");expect(pdf.length).toBeGreaterThan(5000);
 await page.screenshot({path:info.outputPath("financial-report-print.png"),fullPage:true});await page.emulateMedia({media:"screen"});
 await nav(page,"Lançamentos");await page.locator(".transaction-row").filter({hasText:"Installment fixture"}).getByRole("button",{name:"Excluir",exact:true}).click();
 const deleted=page.waitForResponse(r=>r.request().method()==="DELETE"&&r.url().includes("/transactions/"));await page.getByRole("button",{name:"Excluir lançamento",exact:true}).click();expect((await deleted).status()).toBe(200);
 const transactions=await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`);expect(transactions.body.transactions.some(t=>t.description==="Installment fixture")).toBe(false);
 await balance(page,/1\.440,00/);
});
test("casal compartilha o livro financeiro, protege espaços individuais e isola o plano de dívidas",async({page,context,browser},info)=>{
 test.setTimeout(90000);
 const a=await actor(info.project.name,"partnerA"),b=await actor(info.project.name,"partnerB");await useActor(context,a);
 const partnerContext=await browser.newContext({baseURL:base});await useActor(partnerContext,b);
 try{
  const shared=await call(page.request,"/api/spaces/couple",{partnerName:"Partner fixture"});expect(shared.status).toBe(201);const couple=shared.body.space._id;
  expect((await call(partnerContext.request,`/api/invites/${shared.body.invite.code}/accept`,{})).status).toBe(200);
  expect((await call(page.request,`/api/spaces/${a.spaceId}/transactions`,transaction({description:"Partner A expense",amount:50,status:"pago"}))).status).toBe(201);
  const btx=await call(partnerContext.request,`/api/spaces/${b.spaceId}/transactions`,transaction({description:"Partner B expense",amount:100,status:"pago"}));expect(btx.status).toBe(201);
  expect((await call(partnerContext.request,`/api/spaces/${a.spaceId}/transactions`)).status).toBe(403);
  expect((await call(page.request,`/api/spaces/${couple}/transactions/${btx.body.transaction._id}`,null,"DELETE")).status).toBe(403);
  expect((await call(page.request,`/api/spaces/${couple}/transactions/${btx.body.transaction._id}/pending-series`,{},"PATCH")).status).toBe(403);
  const privateDebt=await call(page.request,`/api/spaces/${a.spaceId}/debts`,{name:"Private individual plan",originalBalance:"300",currentBalance:"300",minimumPayment:"100",dueDate:month()+"-20",interestRateMonthly:"0",shared:false,revision:0});expect(privateDebt.status).toBe(200);
  expect((await call(partnerContext.request,`/api/spaces/${a.spaceId}/debt-plan`)).status).toBe(403);
  const initial=await call(page.request,`/api/spaces/${couple}/debt-plan`);expect(initial.body.debts).toHaveLength(0);
  const beforeAccounts=(await call(page.request,`/api/spaces/${couple}/accounts`)).body.accounts;
  const beforeTx=(await call(page.request,`/api/spaces/${couple}/transactions`)).body.transactions;
  const debt=await call(page.request,`/api/spaces/${couple}/debts`,{name:"Shared loan",originalBalance:"400",currentBalance:"400",minimumPayment:"100",dueDate:month()+"-20",interestRateMonthly:"0",shared:true,revision:initial.body.revision});expect(debt.status).toBe(200);
  const simulated=await call(page.request,`/api/spaces/${couple}/debt-plan`,{revision:debt.body.revision,strategy:"snowball",monthlyPaymentAmount:"100",generate:true},"PUT");expect(simulated.status).toBe(200);expect(simulated.body.simulation.monthsRemaining).toBe(4);
  const id=simulated.body.debts[0].id;const paid=await call(partnerContext.request,`/api/spaces/${couple}/debts/${id}/mark-paid`,{revision:simulated.body.revision});expect(paid.status).toBe(200);expect(paid.body.status).toBe("COMPLETED");
  expect((await call(page.request,`/api/spaces/${couple}/accounts`)).body.accounts).toEqual(beforeAccounts);
  expect((await call(page.request,`/api/spaces/${couple}/transactions`)).body.transactions).toEqual(beforeTx);
  expect((await call(partnerContext.request,`/api/spaces/${couple}/debt-plan`)).body.debts.some(d=>d.name==="Private individual plan")).toBe(false);
  await context.addInitScript(()=>localStorage.setItem("finanflow_active_mode","couple"));await page.goto("/");
  await balance(page,/1\.850,00/);await expect(page.getByRole("heading",{name:"Conta conjunta",exact:true})).toBeVisible();
  await nav(page,"Lançamentos");await expect(page.locator(".transaction-row").filter({hasText:"Partner A expense"})).toBeVisible();await expect(page.locator(".transaction-row").filter({hasText:"Partner B expense"})).toBeVisible();
 }finally{await partnerContext.close();}
});


test("edição da escolhida e pendentes seguintes preserva pagamentos e identificadores",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"series");await useActor(context,fixture);
 const now=new Date(),previousMonth=new Date(Date.UTC(now.getFullYear(),now.getMonth()-1,10)).toISOString().slice(0,10),basePath=`/api/spaces/${fixture.spaceId}/transactions`;
 const created=await call(page.request,basePath,transaction({description:"Series editing fixture",amount:10,date:previousMonth,status:"pago",installmentCount:4}));expect(created.status).toBe(201);
 expect((await call(page.request,basePath+"/"+created.body.transactions[2]._id+"/status",{status:"pago"},"PATCH")).status).toBe(200);
 const before=(await call(page.request,basePath)).body.transactions.sort((a,b)=>a.installmentNumber-b.installmentNumber);
 await page.goto("/");await nav(page,"Lançamentos");const selected=page.locator(".transaction-row").filter({hasText:"Series editing fixture"});await selected.getByRole("button",{name:"Editar",exact:true}).click();
 await expect(page.getByRole("note")).toContainText("Esta parcela e as pendentes seguintes");
 await expect(page.getByRole("checkbox",{name:"Repetir todo mês"})).toBeDisabled();await expect(page.getByRole("combobox",{name:"Parcelamento",exact:true})).toBeDisabled();
 await page.getByLabel("Descrição",{exact:true}).fill("Updated series fixture");await fillMoney(page.getByLabel("Valor por parcela pendente",{exact:true}),"20");await page.getByLabel("Data / vencimento",{exact:true}).fill(br(month()+"-20"));await page.getByRole("combobox",{name:"Status",exact:true}).selectOption("pago");
 const saving=page.waitForResponse(response=>response.request().method()==="PATCH"&&response.url().endsWith("/pending-series"));await page.getByRole("button",{name:"Salvar edição",exact:true}).click();expect((await saving).status()).toBe(200);
 const after=(await call(page.request,basePath)).body.transactions.sort((a,b)=>a.installmentNumber-b.installmentNumber);
 expect(after.map(row=>row._id)).toEqual(before.map(row=>row._id));expect(after[0]).toEqual(before[0]);expect(after[2]).toEqual(before[2]);expect(after.map(row=>row.amount)).toEqual([10,20,10,20]);expect(after.map(row=>row.status)).toEqual(["pago","pago","pago","pendente"]);expect(after[3].date).toMatch(/-20$/);
 await expect(page.locator(".transaction-row").filter({hasText:"Updated series fixture"}).locator(".transaction-value small")).toHaveText(/Total.*60,00/);
});

test("Multiconta (visual): lista compacta com saldos e detalhes da conta com ações",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 const nova=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`,{name:"Nubank",balance:200});expect(nova.status).toBe(201);
 const gasto=await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({description:"Mercado visual",amount:40,status:"pago",accountId:fixture.accountId}));expect(gasto.status).toBe(201);
 // O usuário descartável 'accounts' está no grupo de teste da Multiconta (e2e/server.mjs); nenhum outro usuário recebe a chave.
 await page.goto("/");await nav(page,"Contas");
 await expect(page.getByText("2 de 6 contas ativas. O total soma todas as contas, inclusive as arquivadas.")).toBeVisible();
 await expect(page.locator(".multi-accounts-total strong")).toHaveText(/1\.160,00/);
 const principal=page.locator(".multi-account-card").filter({hasText:"Principal"}),nubank=page.locator(".multi-account-card").filter({hasText:"Nubank"});
 // Modelo aprovado: sem "Contas e cartões", sem saldo duplicado, bolinha com a inicial e só o primeiro nome.
 await expect(page.getByText("Contas e cartões")).toHaveCount(0);await expect(page.getByText("Saldo total")).toHaveCount(1);
 await expect(principal.locator(".multi-account-icon")).toHaveText("C");await expect(principal.locator(".multi-account-title strong")).toContainText(/^Conta ★ Principal$/);
 await expect(principal).toContainText("960,00");await expect(nubank).toContainText("200,00");
 await expect(page.getByRole("button",{name:/^Editar /})).toHaveCount(0);await expect(page.getByRole("button",{name:/^Arquivar /})).toHaveCount(0);await expect(page.getByRole("button",{name:/^Excluir /})).toHaveCount(0);
 await page.getByRole("button",{name:"Ocultar valores"}).click();await expect(page.locator(".multi-accounts-total strong")).toHaveText("••••");await expect(principal.locator(".multi-account-amount")).toHaveText("••••");await page.getByRole("button",{name:"Mostrar valores"}).click();
 await principal.click();
 await expect(page.getByText("Saldo disponível")).toBeVisible();
 // Os detalhes abrem no próprio cartão, sem trocar de página: a lista, o total e o outro cartão continuam na tela.
 const cartao=page.locator(".multi-account-card").first();
 await expect(cartao).toHaveAttribute("aria-expanded","true");
 await expect(page.locator(".multi-accounts-total strong")).toBeVisible();
 await expect(page.locator(".multi-account-card").nth(1)).toContainText("Nubank");
 await expect(page.getByRole("heading",{name:/^Análise de /})).toBeVisible();
 await expect(page.locator(".multi-analysis strong")).toHaveText(/40,00/);
 await page.getByRole("button",{name:/Ver Extrato/}).click();await expect(page.getByRole("list",{name:"Extrato da conta"})).toContainText("Mercado visual");
 for(const name of [/^Novo lançamento$/,/^Editar Conta principal$/,/^Arquivar Conta principal$/,/^Excluir Conta principal$/])await expect(page.getByRole("button",{name})).toBeVisible();
 await cartao.click();
 await expect(cartao).toHaveAttribute("aria-expanded","false");
 await expect(page.getByText("Saldo disponível")).toHaveCount(0);
 await cartao.click();
 await page.getByRole("button",{name:/^Novo lançamento$/}).click();
 await expect(page.getByRole("heading",{name:"Como você quer registrar?"})).toBeVisible();
});

test("Lançamentos: botão Principal/Total no cartão de saldo, só com mais de uma conta e salvo por usuário",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 const toggle=page.locator(".balance-focus .balance-view-toggle"),saldo=page.locator(".balance-focus .saldo-value");
 const valor=async()=>Number((await saldo.innerText()).replace(/[^\d,-]/g,"").replace(",","."));
 // Este usuário é compartilhado entre testes: a conta única só existe se nenhum outro teste já criou a segunda.
 const lista=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`);
 if(lista.body.accounts.filter(c=>!c.archived).length<2){
  await page.goto("/");await nav(page,"Lançamentos");await expect(saldo).toBeVisible();await expect(toggle).toHaveCount(0);
  expect((await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`,{name:"Nubank Saldo",balance:200})).status).toBe(201);
 }
 await page.goto("/");await nav(page,"Lançamentos");
 // Abre em Principal: o botão mostra o destino ("Total") e o saldo é só o da conta principal.
 await expect(toggle).toHaveText("Total");const principal=await valor();
 await toggle.click();
 await expect(toggle).toHaveText("Principal");await expect.poll(valor).toBeGreaterThan(principal);
 // A escolha fica salva: continua em Total após recarregar.
 await page.reload();await nav(page,"Lançamentos");
 await expect(toggle).toHaveText("Principal");await expect.poll(valor).toBeGreaterThan(principal);
 await toggle.click();await expect(toggle).toHaveText("Total");await expect.poll(valor).toBe(principal);
});

test("Contas: criar só escolhendo o banco (sem campo de nome), aviso de banco repetido e volta à lista com a conta nova",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 // O usuário 'accounts' é compartilhado: abre vaga (limite de 6 ativas) arquivando as contas extras, nunca a principal.
 const lista=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`);
 const ativas=(lista.body.accounts||[]).filter((conta)=>!conta.archived&&!conta.isPrimary);
 for(const conta of ativas.slice(0,Math.max(0,ativas.length-2)))await call(page.request,`/api/spaces/${fixture.spaceId}/accounts/${conta._id}`,{archived:true},"PUT");
 await page.goto("/");await nav(page,"Contas");
 await page.getByRole("button",{name:/Nova conta/}).click();
 const dialogo=page.getByRole("dialog",{name:"Nova conta"});
 await expect(dialogo.getByLabel("Nome da conta")).toHaveCount(0);
 await dialogo.getByRole("button",{name:"Criar conta"}).click();
 await expect(dialogo.getByRole("alert")).toContainText("Escolha o banco da conta.");
 await dialogo.getByRole("button",{name:/Escolher banco/}).click();
 const busca=dialogo.getByRole("searchbox",{name:"Buscar banco"});
 await busca.fill("ston");
 const caixa=dialogo.getByRole("listbox",{name:"Bancos"});await expect(caixa.getByRole("option")).toHaveCount(1);
 await busca.fill("zzzz");await expect(dialogo.getByText(/Nenhum banco encontrado/)).toBeVisible();
 await busca.fill("ston");await caixa.getByRole("option",{name:"Stone"}).click();
 await dialogo.getByRole("button",{name:"Criar conta"}).click();
 // Terminou: o formulário fecha e a aba Contas mostra a conta nova, com o logo e o nome do banco.
 await expect(page.getByRole("dialog",{name:"Nova conta"})).toHaveCount(0);
 const stone=page.locator(".multi-account-card").filter({hasText:/^Stone/});
 await expect(stone).toHaveCount(1);
 await expect(stone.locator(".multi-account-icon img")).toHaveAttribute("src","/bancos/197.png");
 await expect.poll(()=>stone.locator("img").evaluate((img)=>img.complete&&img.naturalWidth>0)).toBe(true);
 // Conta sem banco continua com a bolinha da inicial.
 const semBanco=page.locator(".multi-account-card").filter({has:page.locator(".multi-account-icon:not(.has-logo)")}).first(); // a conta nova (Stone) nasce principal com o interruptor ligado
 await expect(semBanco.locator(".multi-account-icon img")).toHaveCount(0);await expect(semBanco.locator(".multi-account-icon")).toHaveText("C");
 // Outra conta do mesmo banco: pede confirmação e só cria depois (nome 'Stone 2', PF e CNPJ).
 await page.getByRole("button",{name:/Nova conta/}).click();
 const segundo=page.getByRole("dialog",{name:"Nova conta"});
 await segundo.getByRole("button",{name:/Escolher banco/}).click();await segundo.getByRole("option",{name:"Stone"}).click();
 await segundo.getByRole("button",{name:"Criar conta"}).click();
 await expect(segundo.getByRole("alertdialog",{name:"Conta repetida do mesmo banco"})).toContainText("Você já tem uma conta do Stone");
 await expect(page.locator(".multi-account-card").filter({hasText:/^Stone/})).toHaveCount(1);
 await segundo.getByRole("button",{name:"Sim, criar outra conta"}).click();
 await expect(page.getByRole("dialog",{name:"Nova conta"})).toHaveCount(0);
 await expect(page.locator(".multi-account-card").filter({hasText:/^Stone 2/})).toHaveCount(1);
 // Editar: sem campo de nome; trocar o banco troca nome e logo.
 await page.locator(".multi-account-card").filter({hasText:/^Stone 2/}).click();await page.getByRole("button",{name:"Editar Stone 2"}).click();
 const edicao=page.getByRole("dialog",{name:/^Editar /});
 await expect(edicao.getByLabel("Nome da conta")).toHaveCount(0);
 await edicao.getByRole("button",{name:/Stone/}).click();await edicao.getByRole("option",{name:"Cora"}).click();
 await edicao.getByRole("button",{name:"Salvar"}).click();
 await expect(page.locator(".multi-account-card").filter({hasText:/^Cora/}).locator("img")).toHaveAttribute("src","/bancos/403.png");
});

test("Contas: erro do servidor ao criar conta aparece dentro do formulário e na mensagem do app, que fica acima da tela do formulário",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 await page.route(new RegExp(`/api/spaces/${fixture.spaceId}/accounts$`),(route)=>route.request().method()==="POST"?route.fulfill({status:409,contentType:"application/json",body:JSON.stringify({message:"Limite de 6 contas atingido (teste)."})}):route.continue());
 await page.goto("/");await nav(page,"Contas");
 const lista=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`);
 test.skip((lista.body.accounts||[]).filter((conta)=>!conta.archived).length>=6,"sem vaga para abrir o formulário");
 await page.getByRole("button",{name:/Nova conta/}).click();
 const dialogo=page.getByRole("dialog",{name:"Nova conta"});
 await dialogo.getByRole("button",{name:/Escolher banco/}).click();await dialogo.getByRole("option",{name:"Inter"}).click();
 await dialogo.getByRole("button",{name:"Criar conta"}).click();
 await expect(dialogo.getByRole("alert")).toContainText("Limite de 6 contas atingido (teste).");
 const aviso=page.locator(".floating-message");await expect(aviso).toBeVisible();
 expect(await aviso.evaluate((el)=>Number(getComputedStyle(el).zIndex)>Number(getComputedStyle(document.querySelector(".form-screen")).zIndex))).toBe(true);
 await expect(dialogo).toBeVisible();
});

test("Contas: arrastar a alça reordena (mouse e teclado), mostra onde solta, salva por usuário e não atrapalha o toque no card",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 const lista=await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`);
 const ativas=(lista.body.accounts||[]).filter((conta)=>!conta.archived&&!conta.isPrimary);
 for(const conta of ativas.slice(0,Math.max(0,ativas.length-2)))await call(page.request,`/api/spaces/${fixture.spaceId}/accounts/${conta._id}`,{archived:true},"PUT");
 const atuais=(await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`)).body.accounts.filter((conta)=>!conta.archived);
 for(const nome of ["Reordena A","Reordena B"])if(atuais.length<4&&!atuais.some((conta)=>conta.name===nome)){await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`,{name:nome,balance:0});atuais.push({name:nome});}
 await page.goto("/");await nav(page,"Contas");
 const cards=page.locator(".multi-account-list[aria-label='Contas ativas'] > li");
 const nomes=async()=>cards.evaluateAll((els)=>els.map((el)=>el.querySelector(".multi-account-title strong").firstChild.textContent.trim()));
 await expect(cards.first()).toBeVisible();await expect(cards.nth(2)).toBeVisible();
 const antes=await nomes();expect(antes.length).toBeGreaterThanOrEqual(3);
 // Arrastar o primeiro card para depois do último com o mouse, pela alça.
 const alca=cards.first().locator(".multi-drag-handle");
 const origem=await alca.boundingBox();const ultimo=await cards.last().boundingBox();
 await page.mouse.move(origem.x+origem.width/2,origem.y+origem.height/2);await page.mouse.down();
 await page.mouse.move(origem.x+origem.width/2,origem.y+origem.height/2+40,{steps:4});
 await page.mouse.move(origem.x+origem.width/2,ultimo.y+ultimo.height-4,{steps:8});
 await expect(cards.first()).toHaveClass(/is-dragging/);
 await expect(page.locator(".multi-account-list li.drop-after, .multi-account-list li.drop-before")).toHaveCount(1);
 await page.mouse.up();
 const depois=await nomes();expect(depois).toEqual([...antes.slice(1),antes[0]]);
 // Fica salvo: fecha e abre de novo (nova página no mesmo aparelho/usuário).
 await page.reload();await nav(page,"Contas");await expect(cards.nth(2)).toBeVisible();
 expect(await nomes()).toEqual(depois);
 // O toque normal no card continua abrindo a conta e a alça não abre nem fecha o card.
 await cards.first().locator(".multi-account-card").click();
 await expect(cards.first().locator(".multi-account-card")).toHaveAttribute("aria-expanded","true");
 await cards.first().locator(".multi-drag-handle").click();
 await expect(cards.first().locator(".multi-account-card")).toHaveAttribute("aria-expanded","true");
 await expect(page.getByRole("button",{name:/^Editar /})).toBeVisible();
 await cards.first().locator(".multi-account-card").click();
 // Teclado: seta para cima na alça do último card sobe uma posição.
 await cards.last().locator(".multi-drag-handle").focus();await page.keyboard.press("ArrowUp");
 const teclado=await nomes();expect(teclado[teclado.length-2]).toBe(depois[depois.length-1]);
});

test("Contas: nova conta, editar, mesclar e excluir abrem em tela individual que trava o fundo",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 await call(page.request,`/api/spaces/${fixture.spaceId}/accounts`,{name:"Nubank Tela",balance:0});
 await page.goto("/");await nav(page,"Contas");
 const travado=()=>page.evaluate(()=>document.body.style.overflow);
 await page.getByRole("button",{name:/Nova conta/}).click();
 await expect(page.getByRole("dialog",{name:"Nova conta"})).toBeVisible();expect(await travado()).toBe("hidden");
 await page.getByRole("button",{name:"Fechar nova conta"}).click();
 await expect(page.getByRole("dialog",{name:"Nova conta"})).toHaveCount(0);expect(await travado()).not.toBe("hidden");
 await page.locator(".multi-account-card").first().click();
 for(const [acao,titulo,fechar] of [[/^Editar /,/^Editar /,"Fechar edição"],[/^Mesclar /,/^Mesclar /,"Fechar mesclagem"],[/^Excluir /,/^Excluir /,"Fechar exclusão"]]){
  await page.getByRole("button",{name:acao}).first().click();
  await expect(page.getByRole("dialog",{name:titulo})).toBeVisible();expect(await travado()).toBe("hidden");
  await page.getByRole("button",{name:fechar}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
 }
});

// Detalhes que confirmam: resposta imediata, "✓ Pronto", desfazer com erro claro e fundo escurecido.
async function preencherLancamento(page,description){
 await nav(page,"Lançamentos");
 const fresh=page.getByRole("button",{name:"Novo lançamento",exact:true});if(await fresh.isVisible())await fresh.click();
 await page.getByRole("button",{name:/Lançamento manual/}).click();
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await form.getByRole("combobox",{name:"Tipo",exact:true}).selectOption("despesa");
 await form.getByLabel("Descrição",{exact:true}).fill(description);
 await fillMoney(form.getByLabel("Valor",{exact:true}),"12.34");
 await form.getByLabel("Data / vencimento",{exact:true}).fill(br(month()+"-10"));
 await form.getByRole("combobox",{name:"Categoria",exact:true}).selectOption("Moradia");
 await form.getByRole("combobox",{name:"Status",exact:true}).selectOption("pago");
 return form;
}
test("salvar lançamento responde na hora: botão '✓ Pronto' e item na lista antes de o servidor responder",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"feedback");await useActor(context,fixture);
 await page.goto("/");
 const form=await preencherLancamento(page,"Padaria otimista");
 // O servidor "acorda devagar": 2 segundos para responder ao POST.
 await page.route(/\/transactions$/,async route=>{if(route.request().method()==="POST")await new Promise(resolve=>setTimeout(resolve,2000));await route.continue();});
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 await expect(form.getByRole("button",{name:"✓ Pronto"})).toBeVisible({timeout:400});
 await expect(page.locator(".transaction-row",{hasText:"Padaria otimista"})).toBeVisible({timeout:400});
 await expect(page.locator(".transaction-row.optimistic-item")).toHaveCount(1);
 // Depois da confirmação do servidor o item deixa de ser provisório e o formulário fecha.
 await expect(page.locator(".transaction-row.optimistic-item")).toHaveCount(0,{timeout:10000});
 await expect(form).not.toBeVisible();
 await expect(page.locator(".transaction-row",{hasText:"Padaria otimista"})).toHaveCount(1);
});
test("servidor recusa o lançamento: o item some, o erro aparece e o formulário volta com o que foi digitado",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"feedback");await useActor(context,fixture);
 await page.goto("/");
 const form=await preencherLancamento(page,"Lançamento recusado");
 await page.route(/\/transactions$/,async route=>{if(route.request().method()==="POST"){await new Promise(resolve=>setTimeout(resolve,1500));return route.fulfill({status:400,contentType:"application/json",body:JSON.stringify({message:"Valor recusado pelo servidor."})});}await route.continue();});
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 await expect(page.locator(".transaction-row",{hasText:"Lançamento recusado"})).toBeVisible({timeout:400});
 await expect(page.getByText(/Não foi possível salvar\. Valor recusado pelo servidor\./)).toBeVisible({timeout:10000});
 await expect(page.locator(".transaction-row",{hasText:"Lançamento recusado"})).toHaveCount(0);
 const volta=page.locator("form.transaction-form-panel");
 await expect(volta).toBeVisible();
 await expect(volta.getByLabel("Descrição",{exact:true})).toHaveValue("Lançamento recusado");
 await expect(volta.getByLabel("Valor",{exact:true})).toHaveValue("R$ 12,34");
});
test("configurações: salvar proteção vira '✓ Pronto' por cerca de 1 segundo e volta ao normal",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"feedback");await useActor(context,fixture);
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).click();
 await page.getByRole("menuitem",{name:"Configurações"}).click();
 await page.getByRole("button",{name:/^Proteção financeira/}).click();
 const botao=page.getByRole("button",{name:/Salvar proteção|✓ Pronto/});
 await page.getByRole("button",{name:"Salvar proteção"}).click();
 await expect(page.getByRole("button",{name:"✓ Pronto"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Salvar proteção"})).toBeVisible({timeout:3000});
 await expect(botao).toHaveCount(1);
});
test("sem animação na barra inferior (celular)",async({page,context},info)=>{
 test.skip(info.project.name!=="mobile","A barra inferior só existe no celular.");
 const fixture=await actor(info.project.name,"feedback");await useActor(context,fixture);
 await page.goto("/");
 const barra=await page.locator(".bottom-bar .bb").first().evaluate(node=>{const style=getComputedStyle(node);return {transition:style.transitionDuration,animation:style.animationName};});
 expect(barra).toEqual({transition:"0s",animation:"none"});
});

// Lançamento por voz (grátis, no navegador): nada é salvo sem o toque em Salvar.
async function abrirVoz(page){
 await nav(page,"Lançamentos");
 const fresh=page.getByRole("button",{name:"Novo lançamento",exact:true});if(await fresh.isVisible())await fresh.click();
 await page.getByRole("button",{name:/Falar gasto|Adicionar falando/}).first().click();
 const painel=page.getByRole("region",{name:"Lançamento por voz"});
 await expect(painel).toBeVisible();
 return painel;
}
function reconhecimentoFalso(frase,erro){
 return `(()=>{class R{start(){setTimeout(()=>{${erro?`this.onerror&&this.onerror({error:${JSON.stringify(erro)}});this.onend&&this.onend();`:`this.onresult&&this.onresult({resultIndex:0,results:[Object.assign([{transcript:${JSON.stringify(frase)}}],{isFinal:true})]});this.onend&&this.onend();`}},50)}stop(){}abort(){}}window.SpeechRecognition=R;window.webkitSpeechRecognition=R;window.__voiceStarted=0;})()`;
}
test("voz: falar 'gastei 30 reais na farmácia' monta sozinho valor, descrição e categoria e só salva no toque",async({page,context},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.addInitScript(reconhecimentoFalso("gastei 30 reais na farmácia"));
 await page.goto("/");
 const painel=await abrirVoz(page);
 await page.waitForTimeout(500);if(process.env.PRINTS_DIR)await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-1-falar.png`});
 await painel.getByRole("button",{name:/Falar gasto/}).click();
 // Terminou de falar: o lançamento é montado sem digitar nem tocar em "Montar".
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await expect(form.getByLabel("Valor",{exact:true})).toHaveValue("R$ 30,00");
 await expect(form.getByLabel("Descrição",{exact:true})).toHaveValue("Farmácia");
 await expect(form.getByRole("combobox",{name:"Categoria",exact:true})).toHaveValue("Saúde");
 await expect(form.getByRole("combobox",{name:"Tipo",exact:true})).toHaveValue("despesa");
 await expect(page.getByRole("note")).toContainText("Montei o lançamento");
 await page.waitForTimeout(500);if(process.env.PRINTS_DIR)await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-2-gasto-montado.png`});
 // Nada foi salvo ainda.
 await expect(page.locator(".transaction-row",{hasText:"Farmácia"})).toHaveCount(0);
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 await expect(form.getByRole("button",{name:"✓ Pronto"})).toBeVisible({timeout:1000});
 await expect(page.locator(".transaction-row",{hasText:"Farmácia"})).toHaveCount(1,{timeout:10000});
 await page.waitForTimeout(800);if(process.env.PRINTS_DIR)await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-3-lancamento-na-lista.png`});
});
test("voz: 'gastei cinco reais de pão na padaria no débito' monta Alimentação, forma Cartão de débito e descrição limpa",async({page,context},info)=>{
 const tag=info.project.name==="mobile"?"celular":"pc";
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.addInitScript(reconhecimentoFalso("gastei cinco reais de pão na padaria no débito"));
 await page.goto("/");
 const painel=await abrirVoz(page);
 await painel.getByRole("button",{name:/Falar gasto/}).click();
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await expect(form.getByLabel("Valor",{exact:true})).toHaveValue("R$ 5,00");
 await expect(form.getByLabel("Descrição",{exact:true})).toHaveValue("Pão na padaria");
 await expect(form.getByRole("combobox",{name:"Categoria",exact:true})).toHaveValue("Alimentação");
 await expect(form.getByRole("combobox",{name:"Forma de pagamento",exact:true})).toHaveValue("Cartão de débito");
 await expect(form.getByRole("combobox",{name:"Status",exact:true})).toHaveValue("pago");
 await expect(form.getByRole("combobox",{name:"Tipo",exact:true})).toHaveValue("despesa");
 await page.waitForTimeout(600);
 if(process.env.PRINTS_DIR){await form.getByLabel("Descrição",{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-1-topo-descricao-valor.png`});await form.getByRole("combobox",{name:"Forma de pagamento",exact:true}).scrollIntoViewIfNeeded();await page.waitForTimeout(300);await page.screenshot({path:`${process.env.PRINTS_DIR}/${tag}-2-categoria-e-forma-de-pagamento.png`});}
 await expect(page.locator(".transaction-row",{hasText:"Pão na padaria"})).toHaveCount(0);
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 await expect(page.locator(".transaction-row",{hasText:"Pão na padaria"})).toHaveCount(1,{timeout:10000});
});
test("voz: frase corrigida na caixa de texto ainda monta o lançamento no toque",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.addInitScript(reconhecimentoFalso("",  "no-speech"));
 await page.goto("/");
 const painel=await abrirVoz(page);
 await painel.getByLabel("Frase (pode corrigir)").fill("recebi 1200 de salário ontem");
 await painel.getByRole("button",{name:"Montar lançamento"}).click();
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await expect(form.getByRole("combobox",{name:"Tipo",exact:true})).toHaveValue("receita");
 await expect(form.getByLabel("Valor",{exact:true})).toHaveValue("R$ 1.200,00");
 await expect(form.getByRole("combobox",{name:"Categoria",exact:true})).toHaveValue("Salário");
});
test("voz: navegador sem reconhecimento de voz ou com o microfone bloqueado pela página esconde o botão",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.addInitScript(()=>{delete window.SpeechRecognition;delete window.webkitSpeechRecognition;});
 await page.goto("/");
 await nav(page,"Lançamentos");
 const fresh=page.getByRole("button",{name:"Novo lançamento",exact:true});if(await fresh.isVisible())await fresh.click();
 await expect(page.getByRole("button",{name:/Falar gasto|Adicionar falando/})).toHaveCount(0);
});
test("voz: microfone negado mostra aviso e mantém o campo de texto; lançamento manual segue livre",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.addInitScript(reconhecimentoFalso("",  "not-allowed"));
 await page.goto("/");
 const painel=await abrirVoz(page);
 await painel.getByRole("button",{name:/Falar gasto/}).click();
 await expect(painel.getByText(/microfone foi negado/)).toBeVisible();
 await expect(painel.getByLabel("Frase (pode corrigir)")).toBeVisible();
 // A ajuda continua clicável e ensina o caminho por aparelho, com "No navegador" e "No aplicativo".
 await painel.getByRole("button",{name:/Toque aqui para ver como liberar o microfone/}).click();
 const ajuda=page.getByRole("dialog",{name:"Como liberar o microfone"});
 await expect(ajuda.getByRole("tab",{name:/No navegador/})).toBeVisible();
 await ajuda.getByRole("tab",{name:/No aplicativo/}).click();
 await expect(ajuda.getByText(/Se você abre o FinanFlow pelo ícone/)).toBeVisible();
 await ajuda.getByRole("button",{name:"Fechar ajuda"}).click();
 await painel.getByLabel("Frase (pode corrigir)").fill("paguei 80 de luz");
 await painel.getByRole("button",{name:"Montar lançamento"}).click();
 await expect(page.locator("form.transaction-form-panel").getByLabel("Valor",{exact:true})).toHaveValue("R$ 80,00");
});
test("voz: sem a chave ligada o botão não aparece (usuário fora do grupo de teste)",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"feedback");await useActor(context,fixture);
 await page.goto("/");
 await nav(page,"Lançamentos");
 await expect(page.getByRole("button",{name:/Falar gasto|Adicionar falando/})).toHaveCount(0);
});

// Fase 2: Conectar meu assistente, pelas Configurações — gerar (chave aparece uma vez) e revogar.
test("acesso do assistente: gera chave mostrada uma vez e revoga",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"voice");await useActor(context,fixture);
 await page.goto("/");
 await page.getByRole("button",{name:"Abrir menu do perfil",exact:true}).click();
 await page.getByRole("menuitem",{name:"Configurações"}).click();
 await page.getByRole("button",{name:/^Conectar meu assistente/}).click();
 const painel=page.getByRole("region",{name:"Chaves do assistente"});
 await expect(painel).toBeVisible();
 await expect(painel.getByRole("button",{name:"Gerar chave"})).toBeDisabled();
 await painel.getByLabel(/Entendo que quem tiver esta chave/).check();
 await painel.getByRole("button",{name:"Gerar chave"}).click();
 await expect(painel.locator("code")).toHaveText(/^ffk_[0-9a-f]{48}$/);
 await painel.getByRole("button",{name:"Já guardei"}).click();
 await expect(painel.locator("code")).toHaveCount(0);
 await expect(painel.getByText(/Ainda não usada/)).toBeVisible();
 page.once("dialog",dialog=>dialog.accept());
 await painel.getByRole("button",{name:"Revogar"}).click();
 await expect(painel.getByText(/Ainda não usada/)).toHaveCount(0);
});

// Fase 3: avisos de vencimento.
async function lancarConta(page,description,{diasAteVencer=1,avisos}={}){
 await nav(page,"Lançamentos");
 const fresh=page.getByRole("button",{name:"Novo lançamento",exact:true});if(await fresh.isVisible())await fresh.click();
 await page.getByRole("button",{name:/Lançamento manual/}).click();
 const form=page.locator("form.transaction-form-panel");
 await form.getByRole("button", { name: /^Mais/ }).click();
 await form.getByRole("combobox",{name:"Tipo",exact:true}).selectOption("despesa");
 await form.getByLabel("Descrição",{exact:true}).fill(description);
 await fillMoney(form.getByLabel("Valor",{exact:true}),"80");
 const data=await page.evaluate(dias=>{const d=new Date();d.setDate(d.getDate()+dias);return d.toLocaleDateString("en-CA");},diasAteVencer);
 await form.getByLabel("Data / vencimento",{exact:true}).fill(br(data));
 await form.getByRole("combobox",{name:"Categoria",exact:true}).selectOption("Moradia");
 await form.getByRole("combobox",{name:"Status",exact:true}).selectOption("pendente");
 const grupo=form.getByRole("group",{name:"Avisar antes do vencimento"});
 await expect(grupo).toBeVisible();
 if(avisos){for(const rotulo of ["3 dias antes","1 dia antes","No dia"]){const caixa=grupo.getByLabel(rotulo);if((await caixa.isChecked())!==avisos.includes(rotulo))await caixa.setChecked(avisos.includes(rotulo));}}
 await form.getByRole("button",{name:"Salvar lançamento",exact:true}).click();
 await expect(form).not.toBeVisible({timeout:10000});
}
const aviso=page=>page.getByRole("complementary",{name:"Lembretes de vencimento"});
test("conta que vence amanhã: aviso na tela inicial, marcar como pago com confirmação e '✓ Salvo'",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"reminders");await useActor(context,fixture);
 await page.goto("/");
 await lancarConta(page,"Internet do aviso",{diasAteVencer:1});
 await nav(page,"Início");
 await expect(aviso(page)).toContainText("Internet do aviso");
 await expect(aviso(page)).toContainText("Vence amanhã");
 await aviso(page).locator("article",{hasText:"Internet do aviso"}).getByRole("button",{name:"Marcar pago"}).click();
 const dialogo=page.getByRole("alertdialog");
 await expect(dialogo).toContainText("Marcar “Internet do aviso” como pago?");
 await dialogo.getByRole("button",{name:"Marcar pago"}).click();
 await expect(aviso(page).getByText("✓ Salvo")).toBeVisible({timeout:5000});
 await expect(aviso(page).getByText("Internet do aviso")).toHaveCount(0,{timeout:8000});
});
test("aviso configurável por lançamento: só 'No dia' não avisa na véspera",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"reminders");await useActor(context,fixture);
 await page.goto("/");
 await lancarConta(page,"Seguro só no dia",{diasAteVencer:1,avisos:["No dia"]});
 await nav(page,"Início");
 await expect(aviso(page).getByText("Seguro só no dia")).toHaveCount(0);
});
test("aviso do aparelho: no máximo um por dia; se bloqueado, o aviso no app segue",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"reminders");await useActor(context,fixture);
 await page.addInitScript(()=>{class N{constructor(title,options){const list=JSON.parse(localStorage.getItem("__notes")||"[]");list.push({title,body:options?.body});localStorage.setItem("__notes",JSON.stringify(list));}static requestPermission(){return Promise.resolve("granted");}}N.permission="granted";window.Notification=N;try{navigator.serviceWorker.getRegistration=async()=>undefined;}catch{}});
 await page.goto("/");
 await lancarConta(page,"Água do aparelho",{diasAteVencer:0});
 await nav(page,"Início");
 await expect(aviso(page)).toContainText("Água do aparelho");
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("__notes")||"[]").length),{timeout:8000}).toBe(1);
 await page.reload();
 await expect(aviso(page)).toContainText("Água do aparelho");
 await page.waitForTimeout(800);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("__notes")||"[]").length)).toBe(1);
 await expect(aviso(page)).toContainText("não é push");
});
test("aparelho bloqueou notificações: mostra o aviso no app mesmo assim",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"reminders");await useActor(context,fixture);
 await page.addInitScript(()=>{class N{static requestPermission(){return Promise.resolve("denied");}}N.permission="denied";window.Notification=N;});
 await page.goto("/");
 await lancarConta(page,"Luz bloqueada",{diasAteVencer:0});
 await nav(page,"Início");
 await expect(aviso(page)).toContainText("Luz bloqueada");
 await expect(aviso(page)).toContainText("bloqueou notificações");
});

// Fase 4: "Posso comprar?" (regras locais, sem IA e sem rede).
test("posso comprar: analisa no aparelho, explica o impacto e não envia nem bloqueia nada",async({page,context},info)=>{
 const fixture=await actor(info.project.name,"finance");await useActor(context,fixture);
 // O veredito sai da sobra do mês: sem receita e despesa lançadas ele não responde.
 for(const extra of [{type:"receita",category:"Salário",description:"Compra: salário",amount:4000},{description:"Compra: aluguel",amount:1000}])expect((await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({status:"pago",date:`${month()}-01`,...extra}))).status).toBe(201);
 await page.goto("/");
 await nav(page,"Planejamento");
 const painel=page.locator("section.purchase-check");
 await expect(painel.getByRole("heading",{name:"Posso comprar?"})).toBeVisible();
 const escritas=[];
 page.on("request",request=>{if(new URL(request.url()).pathname.startsWith("/api/")&&request.method()!=="GET")escritas.push(request.method()+" "+request.url());});
 await painel.getByLabel("O que você quer comprar").fill("Geladeira");
 await fillMoney(painel.getByLabel("Valor do item"),"600");
 await painel.getByLabel("Em quantas parcelas").fill("3");
 await painel.getByRole("button",{name:"Analisar compra"}).click();
 const resultado=painel.getByRole("region",{name:"Resultado da análise de compra"});
 await expect(resultado).toContainText("3x de");
 await expect(resultado).toContainText(/Cabe no mês|Não cabe no mês/);
 await expect(resultado).toContainText("não impede a compra");
 await fillMoney(painel.getByLabel("Valor do item"),"9000000");
 await painel.getByLabel("Em quantas parcelas").fill("1");
 await painel.getByRole("button",{name:"Analisar compra"}).click();
 await expect(resultado).toContainText("Agora não");
 await expect(resultado).toContainText("a decisão é sua");
 await expect(painel.getByRole("button",{name:"Analisar compra"})).toBeEnabled();
 expect(escritas).toEqual([]);
});

test("olho de esconder valores: um estado só, vale para o cartão do Início e para a aba Contas (••••)",async({page,context},info)=>{
 test.setTimeout(90000);
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 expect((await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({type:"receita",description:"Olho fixture",amount:200,status:"pago"}))).status).toBe(201);
 await page.goto("/");
 const card=page.locator(".saldo-card");
 await expect(card.locator(".saldo-value")).toContainText("R$");
 await page.getByRole("button",{name:"Ocultar valores"}).click();
 for(const alvo of [card.locator(".saldo-value"),card.locator(".saldo-split strong").first(),card.locator(".saldo-split strong").last()])await expect(alvo).toHaveText("••••");
 await nav(page,"Contas");
 await expect(page.locator(".multi-accounts-total strong")).toHaveText("••••");
 await expect(page.locator(".multi-account-amount").first()).toHaveText("••••");
 await expect(page.locator(".multi-accounts")).not.toContainText("R$");
 await page.reload();
 await page.getByRole("button",{name:"Mostrar valores"}).click();
 await nav(page,"Contas");
 await expect(page.locator(".multi-accounts-total strong")).toContainText("R$");
 await expect(page.locator(".multi-account-amount").first()).toContainText("R$");
});

test("Lançamentos: sem o quadro Repetir último/Falar gasto; pendente a receber com aro verde e a pagar com aro vermelho (números na cor normal)",async({page,context},info)=>{
 test.setTimeout(90000);
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 const hoje=new Date().toLocaleDateString("en-CA");
 for(const [type,description] of [["receita","Aro receber"],["despesa","Aro pagar"]])expect((await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({type,description,amount:123,status:"pendente",date:hoje}))).status).toBe(201);
 await page.goto("/");await nav(page,"Lançamentos");
 await expect(page.getByRole("button",{name:/Falar gasto|Repetir último/})).toHaveCount(0);
 await expect(page.locator(".quick-entry")).toHaveCount(0);
 const cor=async(texto)=>page.locator(".transaction-row.pending-item",{hasText:texto}).evaluate(el=>({borda:getComputedStyle(el).borderTopColor,valor:getComputedStyle(el.querySelector(".transaction-value em")).color}));
 expect(await cor("Aro receber")).toEqual({borda:"rgb(31, 168, 90)",valor:"rgb(15, 27, 77)"});
 expect(await cor("Aro pagar")).toEqual({borda:"rgb(217, 59, 48)",valor:"rgb(15, 27, 77)"});
});

test("Lançamentos: Receber/Pagar no card do pendente confirmam em verde e movem para pagos e recebidos; lista de meses legível",async({page,context},info)=>{
 test.setTimeout(90000);
 const fixture=await actor(info.project.name,"accounts");await useActor(context,fixture);
 const hoje=new Date().toLocaleDateString("en-CA");
 for(const [type,description] of [["receita","Rapido receber"],["despesa","Rapido pagar"]])expect((await call(page.request,`/api/spaces/${fixture.spaceId}/transactions`,transaction({type,description,amount:77,status:"pendente",date:hoje}))).status).toBe(201);
 await page.goto("/");await nav(page,"Lançamentos");
 const card=(texto)=>page.locator(".transaction-row.pending-item",{hasText:texto});
 // O lembrete de vencimentos (itens que vencem hoje) abre sozinho: fecha antes de tocar nos botões do card.
 const lembrete=page.getByRole("button",{name:"Fechar lembrete",exact:true});
 await lembrete.waitFor({timeout:5000}).catch(()=>{});if(await lembrete.isVisible())await lembrete.click();
 await expect(card("Rapido pagar").getByRole("button",{name:"Pagar",exact:true})).toBeVisible();
 await expect(card("Rapido receber").getByRole("button",{name:"Pagar",exact:true})).toHaveCount(0);
 await card("Rapido receber").getByRole("button",{name:"Receber",exact:true}).click();
 const ok=page.getByRole("alertdialog").getByRole("button",{name:"Marcar recebido"});
 await expect(ok).toBeVisible();
 expect(await ok.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(31, 168, 90)");
 expect(await card("Rapido pagar").getByRole("button",{name:"Pagar",exact:true}).evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(217, 59, 48)");
 await ok.click();
 await expect(card("Rapido receber")).toHaveCount(0,{timeout:10000});
 await expect(page.locator(".transaction-row.completed-item",{hasText:"Rapido receber"})).toHaveCount(1);
 await card("Rapido pagar").getByRole("button",{name:"Pagar",exact:true}).click();
 await page.getByRole("alertdialog").getByRole("button",{name:"Marcar pago"}).click();
 await expect(card("Rapido pagar")).toHaveCount(0,{timeout:10000});
 await page.locator(".transactions-period .dashboard-select-trigger").click();
 const itens=page.locator(".transactions-period .dashboard-select-menu button");
 for(const item of await itens.all())expect(await item.evaluate(el=>getComputedStyle(el).color)).toBe("rgb(15, 27, 77)");
});
