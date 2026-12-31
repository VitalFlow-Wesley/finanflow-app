import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { actor, useActor, call, base, transaction } from "../financial-fixtures.js";
// Conta Carteira/Cofre: dinheiro fora do banco. Contas descartáveis "carteira", "carteiraa", "carteirab" e "gratis", criadas em server.mjs.
const dir = process.env.PRINTS_DIR;
const print = async (page, info, nome) => {
 if (!dir) return;
 await mkdir(dir, { recursive: true }); await page.waitForTimeout(900);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
};
const HOJE = new Date().toISOString().slice(0, 10);
const abrir = (page, nome) => page.getByRole("button", { name: nome, exact: true }).first().click();
const cartao = (page, nome) => page.locator(".multi-account-card").filter({ has: page.locator(".multi-account-title strong", { hasText: new RegExp(`^${nome}( ★ Principal)?$`) }) });
const digitar = async (campo, centavos) => { await campo.click(); await campo.pressSequentially(centavos); };
const cabe = (alvo) => alvo.evaluate((el) => el.scrollWidth - el.clientWidth);
test.beforeEach(async ({ page }) => {
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (botao) => { await botao.click(); });
});

test("Carteira e Cofre: criar com saldo, lançar, transferir nos dois sentidos e conferir os saldos", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "carteira"), espaco = `/api/spaces/${eu.spaceId}`;
 await useActor(context, eu);
 await page.goto("/"); await abrir(page, "Contas");
 const tela = page.getByRole("dialog", { name: "Nova conta" });
 const onde = tela.getByRole("group", { name: "Onde fica o dinheiro" });

 // Carteira: sem banco nem tipo, nome opcional, não vira principal sozinha.
 await page.getByRole("button", { name: /Nova conta/ }).click();
 await expect(onde.getByRole("button", { name: "Banco" })).toHaveAttribute("aria-pressed", "true");
 await print(page, info, "nova-conta-banco");
 await onde.getByRole("button", { name: "Carteira" }).click();
 await expect(onde.getByRole("button", { name: "Carteira" })).toHaveAttribute("aria-pressed", "true");
 await expect(tela.getByRole("button", { name: /Escolher banco/ })).toHaveCount(0);
 await expect(tela.getByRole("combobox", { name: "Tipo" })).toHaveCount(0);
 await expect(tela.getByRole("switch", { name: "Conta principal" })).not.toBeChecked();
 await digitar(tela.getByLabel("Saldo inicial"), "7000");
 expect(await cabe(onde)).toBeLessThanOrEqual(0);
 await print(page, info, "nova-conta-carteira");
 await tela.getByRole("button", { name: "Criar conta", exact: true }).click();
 await expect(tela).toHaveCount(0);
 await expect(cartao(page, "Carteira")).toContainText("70,00");
 await expect(cartao(page, "Carteira").locator('[data-lugar="carteira"] svg')).toBeVisible();
 await expect(cartao(page, "Conta")).toContainText("Principal");

 // Cofre com nome próprio, que aparece inteiro no cartão.
 await page.getByRole("button", { name: /Nova conta/ }).click();
 await onde.getByRole("button", { name: "Cofre" }).click();
 await tela.getByLabel("Nome (opcional)").fill("Cofre da empresa");
 await digitar(tela.getByLabel("Saldo inicial"), "70000");
 await print(page, info, "nova-conta-cofre");
 await tela.getByRole("button", { name: "Criar conta", exact: true }).click();
 await expect(tela).toHaveCount(0);
 await expect(cartao(page, "Cofre da empresa")).toContainText("700,00");
 await expect(cartao(page, "Cofre da empresa").locator('[data-lugar="cofre"] svg')).toBeVisible();
 await expect(page.locator(".multi-accounts-total strong")).toHaveText(/1\.770,00/);
 await print(page, info, "contas-com-carteira-e-cofre");

 const contas = (await call(page.request, `${espaco}/accounts`)).body.accounts, carteira = contas.find((c) => c.name === "Carteira"), banco = contas.find((c) => c.isPrimary);
 expect(carteira).toMatchObject({ kind: "dinheiro", icon: "carteira", bankCode: "", isPrimary: false });

 // Lançamento pela tela, escolhendo a carteira; receita pela API na mesma conta.
 await cartao(page, "Carteira").click();
 await page.getByRole("button", { name: "Novo lançamento", exact: true }).last().click();
 const manual = page.getByRole("button", { name: /Lançamento manual/ }), form = page.locator("form.transaction-form-panel");
 await expect(manual.or(form).first()).toBeVisible();
 if (await manual.isVisible()) await manual.click();
 await form.getByRole("button", { name: /^Mais/ }).click();
 await form.getByRole("combobox", { name: "Conta", exact: true }).selectOption({ label: "Carteira" });
 await form.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("despesa");
 await form.getByLabel("Descrição", { exact: true }).fill("Teste feira");
 await digitar(form.getByLabel("Valor", { exact: true }), "2000");
 await form.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Alimentação");
 await form.getByRole("combobox", { name: "Status", exact: true }).selectOption("pago");
 const salvo = page.waitForResponse((r) => r.request().method() === "POST" && /\/transactions$/.test(new URL(r.url()).pathname));
 await form.getByRole("button", { name: "Salvar lançamento", exact: true }).click();
 const despesa = await (await salvo).json(); expect(JSON.stringify(despesa)).toContain(carteira._id);
 await expect(form).not.toBeVisible();
 expect((await call(page.request, `${espaco}/transactions`, transaction({ type: "receita", description: "Teste troco", amount: 10, date: HOJE, category: "Outro", status: "pago", accountId: carteira._id }))).status).toBe(201);

 // Banco → carteira (100) e carteira → banco (40), pela tela de Transferência.
 const transferir = async (de, para, centavos, nome) => {
  await page.goto("/"); await abrir(page, "Contas");
  await page.locator(".multi-transfer-btn").click();
  const t = page.locator(".transfer-screen");
  if (!(await t.isVisible().catch(() => false))) await page.getByRole("button", { name: /Entre minhas contas|Minhas contas|minhas contas/ }).click({ timeout: 4000 }).catch(() => undefined);
  await expect(t).toBeVisible();
  await t.getByLabel("Conta de origem").selectOption(de); await t.getByLabel("Conta de destino").selectOption(para);
  await digitar(t.getByLabel("Valor", { exact: true }), centavos);
  await print(page, info, nome);
  await t.getByRole("button", { name: "Transferir", exact: true }).click();
  await expect(t).toHaveCount(0);
 };
 await transferir(banco._id, carteira._id, "10000", "transferir-banco-para-carteira");
 await transferir(carteira._id, banco._id, "4000", "transferir-carteira-para-banco");

 // Carteira: 70 - 20 + 10 + 100 - 40 = 120. Banco: 1000 - 100 + 40 = 940. Total: 1.760.
 await page.goto("/"); await abrir(page, "Contas");
 await expect(cartao(page, "Carteira")).toContainText("120,00");
 await expect(cartao(page, "Conta")).toContainText("940,00");
 await expect(page.locator(".multi-accounts-total strong")).toHaveText(/1\.760,00/);
 await cartao(page, "Carteira").click(); await page.getByRole("button", { name: /Ver Extrato/ }).click();
 await expect(page.getByRole("list", { name: "Extrato da conta" }).getByRole("listitem")).toHaveCount(4);
 await print(page, info, "extrato-da-carteira");

 // Principal/Total no Início.
 await page.goto("/");
 const foco = page.locator(".balance-focus"), saldo = foco.locator(".saldo-value"), botao = foco.locator(".balance-view-toggle");
 await expect(saldo).toHaveText(/940,00/); await botao.click(); await expect(saldo).toHaveText(/1\.760,00/);
 await print(page, info, "inicio-saldo-total"); await botao.click();
});

test("Editar: carteira vira cofre, muda de nome e pode virar conta de banco", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "carteira"), contas = `/api/spaces/${eu.spaceId}/accounts`;
 await useActor(context, eu);
 const criada = await call(page.request, contas, { name: "Carteira 9", balance: 5, kind: "dinheiro", icon: "carteira", bankCode: "" }); expect(criada.status).toBe(201);
 const editar = async (nome) => { await page.goto("/"); await abrir(page, "Contas"); await cartao(page, nome).click(); await page.getByRole("button", { name: `Editar ${nome}` }).click(); return page.getByRole("dialog", { name: `Editar ${nome}` }); };
 const ler = async () => (await call(page.request, contas)).body.accounts.find((c) => c._id === criada.body.account._id);
 let tela = await editar("Carteira 9");
 await tela.getByRole("button", { name: "Cofre", exact: true }).click();
 await tela.getByLabel("Nome (opcional)").fill("Caixa da loja");
 await print(page, info, "editar-para-cofre");
 await tela.getByRole("button", { name: "Salvar", exact: true }).click(); await expect(tela).toHaveCount(0);
 await expect(cartao(page, "Caixa da loja").locator('[data-lugar="cofre"]')).toBeVisible();
 expect(await ler()).toMatchObject({ name: "Caixa da loja", kind: "dinheiro", icon: "cofre", balance: 5 });
 tela = await editar("Caixa da loja");
 await tela.getByRole("button", { name: "Banco", exact: true }).click();
 // Sem escolher o banco, avisa e não salva.
 await tela.getByRole("button", { name: "Salvar", exact: true }).click(); await expect(tela.getByRole("alert")).toHaveText("Escolha o banco da conta.");
 expect((await ler()).kind).toBe("dinheiro");
 await tela.getByRole("button", { name: /Sem banco/ }).click(); await tela.getByRole("option", { name: /Nubank/ }).click();
 await tela.getByRole("button", { name: "Salvar", exact: true }).click(); await expect(tela).toHaveCount(0);
 expect(await ler()).toMatchObject({ name: "Nubank", kind: "corrente", bankCode: "260" });
});

test("Arquivar e reativar: a carteira sai da lista, o saldo total não muda e ela volta igual", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "carteira"), contas = `/api/spaces/${eu.spaceId}/accounts`;
 await useActor(context, eu);
 const criada = await call(page.request, contas, { name: "Dinheiro em casa", balance: 30, kind: "dinheiro", icon: "carteira", bankCode: "" }); expect(criada.status).toBe(201);
 const ler = async () => (await call(page.request, contas)).body.accounts.find((c) => c._id === criada.body.account._id);
 await page.goto("/"); await abrir(page, "Contas");
 const total = page.locator(".multi-accounts-total strong"), antes = await total.innerText();
 await cartao(page, "Dinheiro em casa").click();
 await page.getByRole("button", { name: "Arquivar Dinheiro em casa" }).click();
 await expect(page.getByText("Conta Dinheiro em casa arquivada.")).toBeVisible();
 await expect.poll(async () => (await ler()).archived).toBe(true);
 await expect(total).toHaveText(antes);
 await page.getByText(/Contas arquivadas \(/).click();
 const arquivadas = page.getByRole("list", { name: "Contas arquivadas" });
 await expect(arquivadas).toContainText("Dinheiro em casa");
 await expect(arquivadas.locator('[data-lugar="carteira"] svg path').first()).toHaveCSS("color", "rgb(232, 200, 115)");
 await print(page, info, "carteira-arquivada");
 const reativar = page.getByRole("button", { name: /(Reativar|Desarquivar) Dinheiro em casa/ });
 if (!(await reativar.isVisible())) await arquivadas.locator(".multi-account-card", { hasText: "Dinheiro em casa" }).click();
 await reativar.click();
 await expect.poll(async () => (await ler()).archived).toBe(false);
 expect(await ler()).toMatchObject({ kind: "dinheiro", icon: "carteira", balance: 30 });
});

test("Casal: a carteira de cada pessoa entra no saldo total dos dois", async ({ page, context, browser }, info) => {
 test.setTimeout(90000);
 const a = await actor(info.project.name, "carteiraa"), b = await actor(info.project.name, "carteirab");
 await useActor(context, a);
 const outro = await browser.newContext({ baseURL: base }); await useActor(outro, b);
 const casal = await call(page.request, "/api/spaces/couple", { partnerName: "Pessoa teste" }); expect(casal.status).toBe(201);
 expect((await call(outro.request, `/api/invites/${casal.body.invite.code}/accept`, {})).status).toBe(200);
 const contas = `/api/spaces/${casal.body.space._id}/accounts`;
 for (const [pedido, balance] of [[page.request, 70], [outro.request, 700]]) expect((await call(pedido, contas, { name: "Carteira", balance, kind: "dinheiro", icon: "carteira", bankCode: "" })).status).toBe(201);
 const lista = (await call(page.request, contas)).body.accounts;
 expect(lista.filter((c) => c.kind === "dinheiro").map((c) => c.balance).sort((x, y) => x - y)).toEqual([70, 700]);
 await page.goto("/");
 const foco = page.locator(".balance-focus"), botao = foco.locator(".balance-view-toggle");
 // O lembrete de vencimento pode abrir por cima e fechar o menu: tenta de novo até entrar no modo casal.
 await expect(async () => {
  const modo = page.locator(".profile-space-menu button", { hasText: /casal/i }).first();
  if (!(await modo.isVisible())) await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click({ timeout: 3000 });
  await modo.click({ timeout: 3000 });
  await expect(page.locator(".hero .eyebrow").first()).toHaveText(/compartilhado/i, { timeout: 5000 });
 }).toPass({ timeout: 40000 });
 await expect(foco).toBeVisible();
 if (await botao.count() && (await botao.innerText()).trim() === "Total") await botao.click();
 await expect(foco.locator(".saldo-value")).toHaveText(/2\.770,00/);
 await print(page, info, "casal-saldo-total");
 await outro.close();
});

test("Plano Gratuito: a carteira conta como conta e não fura a trava de 1 conta", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "gratis");
 await useActor(context, eu);
 const recusa = await call(page.request, `/api/spaces/${eu.spaceId}/accounts`, { name: "Carteira", balance: 70, kind: "dinheiro", icon: "carteira", bankCode: "" });
 expect(recusa.status).toBe(403); expect(recusa.body.recurso).toBe("multiconta");
 await page.goto("/"); await abrir(page, "Contas"); await page.getByRole("button", { name: /Nova conta/ }).click();
 await expect(page.getByRole("dialog", { name: "Nova conta" })).toBeVisible();
 await expect(page.getByRole("group", { name: "Onde fica o dinheiro" })).toHaveCount(0);
});

test("Primeira conta: dá para começar só com a carteira", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "accounts"));
 // Outros testes deixam contas vencendo neste usuário: o lembrete fica atrás do cartão e não atrapalha, então não se tenta fechá-lo.
 await page.removeLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }));
 let criada = null; const enviados = [];
 await page.route(/\/api\/spaces\/[^/]+\/accounts$/, async (rota) => {
  if (rota.request().method() !== "POST") return rota.fulfill({ json: { accounts: criada ? [criada] : [] } });
  const corpo = rota.request().postDataJSON(); enviados.push(corpo); criada = { _id: "a1", ...corpo, isPrimary: true, userCreated: true };
  return rota.fulfill({ status: 201, json: { account: criada } });
 });
 await page.goto("/");
 const card = page.getByRole("dialog", { name: "Criar sua primeira conta" });
 await card.getByRole("button", { name: "Carteira", exact: true }).click();
 await digitar(card.getByLabel("Saldo inicial"), "7000");
 if (dir) await page.waitForTimeout(3000); // a abertura animada termina antes do print
 await print(page, info, "primeira-conta-carteira");
 await card.getByRole("button", { name: "Criar conta", exact: true }).click();
 await expect(card).toHaveCount(0);
 expect(enviados).toHaveLength(1); expect(enviados[0]).toMatchObject({ name: "Carteira", balance: 70, kind: "dinheiro", icon: "carteira", bankCode: "" });
});
