import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { actor, useActor, call, hoje, transaction } from "../financial-fixtures.js";
// Cartões e fatura. Contas descartáveis "cartoes", "cartoesvoz", "cartoesgratis", "cartoesa" e "cartoesb", criadas em server.mjs. Dados e finais inventados.
const dir = process.env.PRINTS_DIR;
const print = async (page, info, nome) => {
 if (!dir) return;
 await mkdir(dir, { recursive: true }); await page.waitForTimeout(900);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
};
const HOJE = hoje();
const abrir = (page, nome) => page.getByRole("button", { name: nome, exact: true }).first().click();
const ir = async (page, info, leque, lateral) => {
 if (info.project.name === "mobile") { await page.getByRole("button", { name: /Novo: abrir atalhos/ }).click(); await page.getByRole("menuitem", { name: leque, exact: true }).click(); }
 else await page.locator(".sidebar-nav").getByRole("button", { name: lateral, exact: true }).click();
};
const aba = (page, nome) => page.getByRole("tablist", { name: "Contas e cartões" }).getByRole("tab", { name: nome });
const digitar = async (campo, centavos) => { await campo.click(); await campo.pressSequentially(centavos); };
const semCorte = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const cartao = (page, nome) => page.locator(".cc-trilho .cc-cartao").filter({ hasText: nome });
const fatura = (page) => page.locator(".fc");
const linha = (page, rotulo) => page.locator(".fc-numeros dl > div").filter({ hasText: rotulo }).locator("dd");
const criarCartao = (page, eu, dados) => call(page.request, `/api/spaces/${eu.spaceId}/cards`, { name: "", banco: "", bankCode: "", limit: 0, closingDay: 10, dueDay: 17, bandeira: "outra", modelo: "banco", last4: "", ...dados });
const saldo = async (page, eu) => {
 const contas = (await call(page.request, `/api/spaces/${eu.spaceId}/accounts`)).body.accounts, itens = (await call(page.request, `/api/spaces/${eu.spaceId}/transactions`)).body.transactions;
 return { itens, total: contas.reduce((s, c) => s + c.balance, 0) + itens.reduce((s, t) => s + (t.status !== "pago" || t.cardId && t.type === "despesa" ? 0 : t.type === "receita" ? t.amount : -t.amount), 0) };
};
test.beforeEach(async ({ page }, info) => {
 if (info.project.name === "mobile") await page.setViewportSize({ width: 400, height: 840 });
 page.setDefaultTimeout(15000);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (botao) => { await botao.click(); });
});

test("Cartões: criar dois, comprar pelo formulário e pelo agente, pagar uma parte e o resto, sem despesa em dobro", async ({ page, context }, info) => {
 test.setTimeout(180000);
 const eu = await actor(info.project.name, "cartoes");
 await useActor(context, eu);
 await page.goto("/"); await abrir(page, "Contas");

 // As abas trocam por clique e por teclado; a escolhida fica marcada.
 await expect(aba(page, "Conta")).toHaveAttribute("aria-selected", "true");
 await aba(page, "Resumo").click();
 await expect(page.locator(".rc-saldo")).toContainText("1.000,00");
 await aba(page, "Resumo").press("ArrowRight"); await expect(aba(page, "Conta")).toHaveAttribute("aria-selected", "true");
 await aba(page, "Conta").press("ArrowRight"); await expect(aba(page, "Cartões")).toHaveAttribute("aria-selected", "true");
 await expect(page.getByRole("button", { name: /Adicionar meu primeiro cartão/ })).toBeVisible();
 await semCorte(page);

 // Cadastro: erros visíveis, número grande recusado, final opcional.
 await page.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
 const cadastro = page.getByRole("dialog", { name: "Adicionar cartão" });
 await cadastro.getByRole("button", { name: "Criar cartão" }).click();
 await expect(cadastro.getByText("Informe um dia de 1 a 31.")).toHaveCount(2);
 await expect(cadastro.getByText("Escolha o banco ou dê um nome ao cartão.")).toBeVisible();
 await cadastro.getByRole("button", { name: /Escolher banco|Sem banco/ }).click();
 await cadastro.getByLabel("Buscar banco").fill("nubank");
 await cadastro.getByRole("option", { name: "Nubank" }).first().click();
 await digitar(cadastro.getByLabel("Limite (opcional)"), "100000");
 await cadastro.getByLabel("Dia do fechamento").fill("32");
 await expect(cadastro.getByText("Informe um dia de 1 a 31.")).toHaveCount(2);
 await cadastro.getByLabel("Dia do fechamento").fill("10"); await cadastro.getByLabel("Dia do vencimento").fill("17");
 await expect(cadastro.locator(".cf-dica")).toContainText(/fecha 10\/\d\d e vence 17\/\d\d/);
 const final = cadastro.getByLabel(/^Final do cartão/);
 await final.fill("4111 1111 1111 1111");
 await expect(final).toHaveValue(""); await expect(cadastro.locator(".field-error")).toBeVisible();
 await cadastro.getByRole("button", { name: "Criar cartão" }).click();
 await expect(cadastro).toBeVisible();
 expect((await call(page.request, `/api/spaces/${eu.spaceId}/cards`)).body.cards).toHaveLength(0);
 await final.fill("4321"); await expect(cadastro.locator(".field-error")).toHaveCount(0);
 await cadastro.getByRole("button", { name: "Mastercard" }).click();
 await semCorte(page); await print(page, info, "criar-cartao");
 await cadastro.getByRole("button", { name: "Criar cartão" }).click();
 await expect(cadastro).toHaveCount(0);
 await expect(cartao(page, "Nubank")).toContainText("•••• 4321");
 expect((await criarCartao(page, eu, { name: "Agibank", banco: "Agibank", bankCode: "121", limit: 2500, closingDay: 25, dueDay: 5, bandeira: "visa", last4: "8765" })).status).toBe(201);

 // Compra pelo formulário: mostra a fatura antes de salvar e avisa acima do limite sem impedir.
 await page.reload(); await abrir(page, "Contas"); await aba(page, "Cartões").click();
 await cartao(page, "Nubank").click();
 await expect(fatura(page)).toContainText("Nenhuma compra nesta fatura");
 await fatura(page).getByRole("button", { name: "Lançar compra" }).click();
 const form = page.locator("form.transaction-form-panel");
 await expect(form.getByRole("button", { name: "Cartão de crédito" })).toHaveAttribute("aria-pressed", "true");
 await expect(form.getByLabel("Qual cartão")).toHaveValue(/.+/);
 await digitar(form.getByLabel("Valor", { exact: true }), "120000");
 await form.getByLabel("Descrição", { exact: true }).fill("Geladeira usada"); await form.locator("label", { hasText: /^Categoria/ }).locator("select").selectOption({ index: 1 });
 await expect(form.locator(".ec-fatura")).toContainText(/fecha 10\/\d\d e vence 17\/\d\d/);
 await expect(form.locator(".ec-passa")).toContainText("200,00");
 await semCorte(page); await print(page, info, "lancar-no-cartao");
 await form.getByRole("button", { name: /^Salvar/ }).click();
 await expect(form).toHaveCount(0);
 let estado = await saldo(page, eu);
 expect(estado.total).toBe(1000);
 expect(estado.itens.filter((t) => t.cardId)).toHaveLength(1);

 // Agente: sem dizer qual cartão, pergunta; a resposta vira a compra depois do Confirmar.
 await ir(page, info, "Assistente", "Assistente");
 await page.getByLabel("Escreva ou fale").fill("gastei 80 no mercado no cartão de crédito"); await page.getByRole("button", { name: "Enviar" }).click();
 const opcoes = page.locator(".agt-chips").last();
 await expect(opcoes.getByRole("button", { name: /Nubank/ })).toBeVisible(); await expect(opcoes.getByRole("button", { name: /Agibank/ })).toBeVisible();
 await expect(page.locator(".floating-message")).toHaveCount(0);
 await print(page, info, "agente-pergunta-cartao");
 await opcoes.getByRole("button", { name: /Nubank/ }).click();
 await expect(page.locator(".agt-prop").last()).toContainText("Nubank");
 await page.locator(".agt-prop").last().getByRole("button", { name: "Confirmar" }).click();
 await expect(page.locator(".agt-feito").last()).toBeVisible();
 estado = await saldo(page, eu); expect(estado.total).toBe(1000);

 // Fatura 1.280: paga 500 e depois o resto.
 await abrir(page, "Contas"); await aba(page, "Cartões").click();
 await expect(cartao(page, "Nubank")).toContainText("1.280,00"); await expect(cartao(page, "Nubank")).toContainText("Passou do limite");
 await cartao(page, "Nubank").click();
 await expect(linha(page, "Falta pagar")).toHaveText(/1\.280,00/);
 await fatura(page).getByRole("button", { name: "Pagar fatura" }).click();
 const pagar = page.locator("form.pf");
 await pagar.getByRole("button", { name: /Outro valor/ }).click();
 await digitar(pagar.getByLabel("Valor do pagamento"), "200000"); await pagar.locator(".pf-confirma").click();
 await expect(pagar.locator(".form-error")).toContainText("passa do valor aberto");
 await pagar.getByLabel("Valor do pagamento").click(); await page.waitForTimeout(100);
 for (let k = 0; k < 6; k += 1) { await page.keyboard.press("Backspace"); await page.waitForTimeout(80); }
 await expect(pagar.getByLabel("Valor do pagamento")).toHaveValue(""); await digitar(pagar.getByLabel("Valor do pagamento"), "50000");
 await expect(pagar.locator(".pf-nota").first()).toContainText("780,00");
 await semCorte(page); await print(page, info, "pagar-uma-parte");
 await pagar.locator(".pf-confirma").click();
 await expect(fatura(page).locator(".fc-feito")).toContainText("Falta R$");
 await expect(linha(page, "Já pago")).toHaveText(/500,00/); await expect(linha(page, "Falta pagar")).toHaveText(/780,00/);
 await print(page, info, "fatura-depois-de-pagar-parte");
 estado = await saldo(page, eu); expect(estado.total).toBe(500);

 // Desfazer devolve tudo; paga de novo, em duas vezes, até quitar.
 await fatura(page).locator(".fc-feito").getByRole("button", { name: "Desfazer" }).click();
 await expect(linha(page, "Falta pagar")).toHaveText(/1\.280,00/);
 expect((await saldo(page, eu)).total).toBe(1000);
 for (const [centavos, falta] of [["50000", /780,00/], ["", /0,00/]]) {
  await fatura(page).getByRole("button", { name: "Pagar fatura" }).click();
  if (centavos) { await pagar.getByRole("button", { name: /Outro valor/ }).click(); await digitar(pagar.getByLabel("Valor do pagamento"), centavos); }
  await pagar.locator(".pf-confirma").click();
  await expect(linha(page, "Falta pagar")).toHaveText(falta);
 }
 await expect(fatura(page).locator(".fc-numeros em")).toHaveText(/paga/i);
 await expect(fatura(page).getByRole("button", { name: "Pagar fatura" })).toHaveCount(0);
 estado = await saldo(page, eu); expect(estado.total).toBe(-280);

 // Início: a despesa do mês é a das compras, uma vez só; o pagamento não aparece nela.
 await page.getByRole("button", { name: "Fechar fatura" }).click(); await abrir(page, "Início");
 await expect(page.locator(".hero-home")).toContainText("1.280,00"); await expect(page.locator(".hero-home")).not.toContainText("2.560,00");
 await expect(page.locator(".hero-home")).toContainText("-280,00");
});

test("Contas em abas: deslizar com o dedo, carrossel com o próximo à vista, carteira empilhada, resumo e telas sem corte", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const eu = await actor(info.project.name, "cartoesvoz"), espaco = `/api/spaces/${eu.spaceId}`;
 await useActor(context, eu);
 await call(page.request, `${espaco}/accounts`, { name: "PAN", bankCode: "623", balance: 1840.5, kind: "corrente" });
 await call(page.request, `${espaco}/accounts`, { name: "Nubank", bankCode: "260", balance: 620, kind: "corrente" });
 const ids = [];
 for (const dados of [{ name: "PAN", banco: "Banco PAN", bankCode: "623", limit: 3200, bandeira: "visa", last4: "4417" }, { name: "Agibank", banco: "Agibank", bankCode: "121", limit: 1500, bandeira: "mastercard", closingDay: 25, dueDay: 5, last4: "2093" }, { name: "Nubank", banco: "Nubank", bankCode: "260", limit: 5000, bandeira: "mastercard", closingDay: 28, dueDay: 8 }]) ids.push((await criarCartao(page, eu, dados)).body.card._id);
 for (const [i, description, amount, category] of [[0, "Mercado da semana", 286.4, "Mercado"], [0, "Posto Shell", 180, "Transporte"], [1, "Farmácia", 74.9, "Saúde"], [2, "Netflix", 44.9, "Lazer"], [2, "Tênis novo", 349.9, "Outras despesas"]])
  expect((await call(page.request, `${espaco}/transactions`, transaction({ description, amount, category, date: HOJE, status: "pago", cardId: ids[i] }))).status).toBeLessThan(300);
 await page.goto("/"); await abrir(page, "Contas");
 await expect(page.locator(".multi-account-card").first()).toBeVisible(); await semCorte(page); await print(page, info, "aba-conta");
 // Saldo abaixo do nome, no mesmo alinhamento.
 const [nome, valor] = await page.locator(".multi-account-card").first().evaluate((el) => [".multi-account-title", ".multi-account-amount"].map((s) => { const r = el.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, fim: r.bottom }; }));
 expect(valor.y).toBeGreaterThanOrEqual(nome.fim - 1); expect(Math.abs(valor.x - nome.x)).toBeLessThan(2);

 await aba(page, "Resumo").click();
 await expect(page.locator(".rc")).toContainText("936,10"); await expect(page.locator(".rc-saldo")).toContainText("3.460,50");
 await semCorte(page); await print(page, info, "aba-resumo");

 if (info.project.name === "mobile") {
  const cdp = await context.newCDPSession(page), caixa = await page.locator(".rc-saldo").boundingBox(), y = caixa.y + caixa.height / 2;
  const arrastar = async (de, ate) => {
   await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: de, y }] });
   for (let k = 1; k <= 6; k += 1) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: de + ((ate - de) * k) / 6, y }] });
   await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  // O dedo vale mesmo com a aba ainda entrando (animação segurada no começo): antes o gesto caía na área vazia e se perdia.
  const lenta = await page.addStyleTag({ content: ".ca-palco[data-lado]{animation-duration:60s!important}" });
  await aba(page, "Conta").click(); await aba(page, "Resumo").click();
  await arrastar(340, 80); await expect(aba(page, "Conta")).toHaveAttribute("aria-selected", "true");
  await lenta.evaluate((el) => el.remove()); await page.waitForTimeout(400);
  await arrastar(80, 340); await expect(aba(page, "Resumo")).toHaveAttribute("aria-selected", "true");
 }
 await aba(page, "Cartões").click();
 const trilho = page.locator(".cc-trilho");
 await expect(trilho.locator(".cc-cartao")).toHaveCount(3);
 // O cartão é em pé e o próximo aparece na borda.
 const medidas = await trilho.evaluate((el) => { const c = el.getBoundingClientRect(); return [...el.children].map((li) => { const r = li.querySelector("button").getBoundingClientRect(); return { l: r.width, a: r.height, visivel: Math.max(0, Math.min(r.right, c.right) - Math.max(r.left, c.left)) }; }); });
 for (const m of medidas) expect(m.a).toBeGreaterThan(m.l * 1.2);
 expect(medidas.some((m) => m.visivel > 24 && m.visivel < m.l - 8)).toBe(true);
 await semCorte(page); await print(page, info, "aba-cartoes");
 for (let k = 0; k < 3; k += 1) { const seta = page.getByRole("button", { name: "Próximo cartão" }); if (await seta.isEnabled()) await seta.click(); await page.waitForTimeout(450); }
 await expect(page.getByRole("button", { name: /Adicionar outro cartão/ })).toBeInViewport({ ratio: 0.9 });
 await print(page, info, "adicionar-cartao");

 await page.getByRole("button", { name: "Carteira empilhada" }).click();
 await expect(page.locator(".cc-pilha > li")).toHaveCount(3);
 await page.getByRole("button", { name: "Mostrar PAN" }).click();
 await expect(page.locator(".cc-pilha .is-aberto")).toContainText("466,40");
 await semCorte(page); await print(page, info, "carteira-empilhada");
 await page.locator(".cc-pilha .is-aberto button").click();
 await expect(fatura(page)).toContainText("Mercado da semana"); await semCorte(page); await print(page, info, "fatura");
 // A fatura anterior abre vazia, sem botão de pagar.
 const anterior = fatura(page).getByRole("button", { name: "Fatura anterior" });
 if (await anterior.isEnabled()) { await anterior.click(); await expect(fatura(page)).toContainText("Nenhuma compra nesta fatura"); }
 await page.getByRole("button", { name: "Fechar fatura" }).click();

 // Voz digitada: pergunta o cartão, tira o nome dele da descrição e nunca aceita o número inteiro.
 if (info.project.name === "mobile") await ir(page, info, "Lançamento"); else { await abrir(page, "Lançamentos"); await abrir(page, "Novo lançamento"); }
 await page.getByRole("button", { name: /Adicionar falando/ }).click();
 const painel = page.getByRole("region", { name: "Lançamento por voz" }), montar = async (frase) => { await painel.getByRole("textbox").fill(frase); await painel.getByRole("button", { name: "Montar lançamento" }).click(); };
 await montar("gastei 35 no cartão 4111 1111 1111 1111");
 await expect(painel.getByRole("alert")).toContainText("número completo"); await expect(painel.getByRole("textbox")).toHaveValue("");
 await montar("gastei 35 reais de almoço no cartão de crédito");
 await expect(painel.locator(".voice-cartao button")).toHaveCount(3);
 await print(page, info, "voz-pergunta-cartao");
 await painel.locator(".voice-cartao").getByRole("button", { name: /PAN/ }).click();
 const form = page.locator("form.transaction-form-panel");
 await expect(form.getByLabel("Descrição", { exact: true })).toHaveValue("Almoço"); await expect(form.getByLabel("Qual cartão")).toHaveValue(ids[0]);
});

test("Plano Gratuito: um cartão liberado, o segundo mostra a trava", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "cartoesgratis");
 await useActor(context, eu);
 expect((await criarCartao(page, eu, { name: "Nubank", banco: "Nubank", bankCode: "260", limit: 800 })).status).toBe(201);
 expect((await criarCartao(page, eu, { name: "PAN", banco: "Banco PAN", bankCode: "623" })).body.code).toBe("PLAN_REQUIRED");
 await page.goto("/"); await abrir(page, "Contas"); await aba(page, "Cartões").click();
 await expect(cartao(page, "Nubank")).toBeVisible();
 await page.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
 const tela = page.getByRole("dialog", { name: "Adicionar cartão" });
 await expect(tela).toContainText("Vários cartões"); await expect(tela.getByRole("button", { name: /Quero o Plus/ })).toBeVisible();
 await semCorte(page); await print(page, info, "trava-do-plano");
});

test("Início: fatura que vence hoje aparece no lembrete e leva direto ao pagamento", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "cartoesb");
 await useActor(context, eu);
 const antes = (dias) => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10); };
 const id = (await criarCartao(page, eu, { name: "Agibank", banco: "Agibank", bankCode: "121", limit: 1500, closingDay: Number(antes(5).slice(8)), dueDay: Number(HOJE.slice(8)) })).body.card._id;
 await call(page.request, `/api/spaces/${eu.spaceId}/transactions`, transaction({ description: "Remédio", amount: 64.9, date: antes(8), status: "pago", cardId: id, category: "Saúde" }));
 await page.removeLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }));
 await page.goto("/");
 const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
 await expect(lembrete).toBeVisible(); await expect(page.getByText("Fatura Agibank").first()).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0);
 await page.getByText("Fatura Agibank").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
 await print(page, info, "lembrete-da-fatura");
 await page.getByRole("button", { name: /Pagar fatura/ }).first().click();
 await expect(page.locator("form.pf")).toContainText("64,90");
 await page.locator(".pf-confirma").click();
 await expect(fatura(page).locator(".fc-feito")).toContainText("Fatura quitada");
});

test("Cartão com histórico não é excluído; arquivado com fatura aberta continua pagável", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "cartoesa");
 await useActor(context, eu);
 const id = (await criarCartao(page, eu, { name: "Loja", limit: 500, modelo: "grafite" })).body.card._id;
 await call(page.request, `/api/spaces/${eu.spaceId}/transactions`, transaction({ description: "Camisa", amount: 90, date: HOJE, status: "pago", cardId: id, category: "Outras despesas" }));
 await page.goto("/"); await abrir(page, "Contas"); await aba(page, "Cartões").click(); await cartao(page, "Loja").click();
 await fatura(page).getByRole("button", { name: "Excluir", exact: true }).click(); await fatura(page).getByRole("button", { name: "Sim, excluir" }).click();
 await expect(fatura(page).getByRole("alert")).toBeVisible();
 await fatura(page).getByRole("button", { name: "Arquivar" }).click();
 await expect(fatura(page)).toHaveCount(0);
 await expect(page.locator(".cc-arquivados")).toContainText("90,00");
 await page.locator(".cc-arquivados .cc-cartao").click();
 await fatura(page).getByRole("button", { name: "Pagar fatura" }).click(); await page.locator(".pf-confirma").click();
 await expect(fatura(page).locator(".fc-feito")).toContainText("Fatura quitada");
});
