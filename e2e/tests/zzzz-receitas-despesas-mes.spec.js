import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction, base } from "../financial-fixtures.js";
// Receitas e Despesas do cartão de saldo: só o mês do calendário, no individual e no casal.
const dir = process.env.PRINTS_DIR;
const hoje = new Date(), chave = (n) => new Date(hoje.getFullYear(), hoje.getMonth() + n, 1, 12).toLocaleDateString("en-CA").slice(0, 7);
const nome = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(hoje);
const [ANTES, AGORA, DEPOIS] = [chave(-1), chave(0), chave(1)];
async function print(page, info, arquivo) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${arquivo}.png` });
}
const lancar = async (request, espaco, type, amount, date, status) => {
 const r = await call(request, `/api/spaces/${espaco}/transactions`, transaction({ type, amount, date, status, category: type === "receita" ? "Salário" : "Moradia", description: `${type === "receita" ? "Entrada" : "Gasto"} ${date.slice(0, 7)} ${status}` }));
 expect(r.status, JSON.stringify(r.body)).toBe(201);
};
const cartao = (page) => page.locator(".balance-focus");
async function confere(page, receitas, despesas) {
 const [r, d] = [cartao(page).locator(".saldo-item.income"), cartao(page).locator(".saldo-item.expense")];
 await expect(r).toContainText(`Receitas de ${nome}`); await expect(r.locator("strong")).toHaveText(receitas);
 await expect(d).toContainText(`Despesas de ${nome}`); await expect(d.locator("strong")).toHaveText(despesas);
 const cortado = await cartao(page).locator(".saldo-item").evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
 expect(cortado, "texto cortado no cartão").toBe(0);
 expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "rolagem lateral").toBeLessThanOrEqual(0);
}
const fecharLembrete = (page) => page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });

test("individual: só o mês atual entra, e trocar o mês em outra tela não muda o cartão", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "mesatual"), eq = page.request;
 await useActor(context, eu); await fecharLembrete(page);
 await lancar(eq, eu.spaceId, "receita", 300, `${AGORA}-01`, "pago"); await lancar(eq, eu.spaceId, "receita", 200, `${AGORA}-28`, "pendente"); // 500
 await lancar(eq, eu.spaceId, "despesa", 120.5, `${AGORA}-01`, "pago"); await lancar(eq, eu.spaceId, "despesa", 79.5, `${AGORA}-28`, "pendente"); // 200
 await lancar(eq, eu.spaceId, "receita", 900, `${ANTES}-10`, "pago"); await lancar(eq, eu.spaceId, "despesa", 90, `${ANTES}-10`, "pago");
 await lancar(eq, eu.spaceId, "receita", 700, `${DEPOIS}-10`, "pendente"); await lancar(eq, eu.spaceId, "despesa", 70, `${DEPOIS}-10`, "pendente");
 // Transferência entre contas próprias não é receita nem despesa.
 const conta = await call(eq, `/api/spaces/${eu.spaceId}/accounts`, { name: "Nubank", balance: 0, kind: "corrente", bankCode: "260" }); expect(conta.status).toBe(201);
 const contas = (await call(eq, `/api/spaces/${eu.spaceId}/accounts`)).body.accounts, de = contas.find((c) => !c.name.startsWith("Nubank")), para = contas.find((c) => c.name.startsWith("Nubank"));
 expect((await call(eq, `/api/spaces/${eu.spaceId}/transfers`, { fromAccountId: de._id, toAccountId: para._id, amount: 40, date: `${AGORA}-01`, requestId: `mes-${info.project.name}` })).status).toBe(201);

 await page.goto("/");
 await confere(page, /500,00/, /200,00/);
 await cartao(page).locator(".balance-view-toggle").click();
 // Saldo total continua com tudo o que foi pago: 1.000 + 300 + 900 - 120,50 - 90.
 await expect(cartao(page).locator(".saldo-value")).toHaveText(/1\.989,50/);
 await print(page, info, "individual");

 // Escolhe o mês anterior no Planejamento e volta.
 const ir = async (tela) => (info.project.name === "desktop" ? page.locator(".sidebar-nav").getByRole("button", { name: tela, exact: true }).click() : tela === "Início" ? page.locator(".bottom-bar").getByRole("button", { name: tela }).click() : (await page.getByRole("button", { name: "Novo: abrir atalhos", exact: true }).click(), page.getByRole("menuitem", { name: tela }).or(page.locator(".leque button", { hasText: tela })).first().click()));
 await ir("Planejamento");
 const mes = page.locator(".plan-month button:not(.plan-olho)").first(), antes = await mes.innerText();
 await mes.click();
 const curto = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(new Date(`${ANTES}-01T12:00:00`)).replace(".", "");
 await page.locator(".plan-month").getByRole("option", { name: new RegExp(`${curto}.*${ANTES.slice(0, 4)}`, "i") }).click();
 await expect(mes).not.toHaveText(antes);
 await ir("Início");
 await confere(page, /500,00/, /200,00/);
});

test("casal: soma os lançamentos das duas pessoas no mês atual", async ({ page, context, browser }, info) => {
 test.setTimeout(90000);
 const a = await actor(info.project.name, "casala"), b = await actor(info.project.name, "casalb");
 await useActor(context, a); await fecharLembrete(page);
 const outro = await browser.newContext({ baseURL: base }); await useActor(outro, b);
 const casal = await call(page.request, "/api/spaces/couple", { partnerName: "Pessoa teste" }); expect(casal.status).toBe(201);
 expect((await call(outro.request, `/api/invites/${casal.body.invite.code}/accept`, {})).status).toBe(200);
 const espaco = casal.body.space._id;
 await lancar(page.request, espaco, "receita", 1000, `${AGORA}-01`, "pago"); await lancar(outro.request, espaco, "receita", 500, `${AGORA}-28`, "pendente"); // 1.500
 await lancar(page.request, espaco, "despesa", 250, `${AGORA}-01`, "pago"); await lancar(outro.request, espaco, "despesa", 150.25, `${AGORA}-01`, "pago"); // 400,25
 await lancar(outro.request, espaco, "receita", 800, `${ANTES}-10`, "pago"); await lancar(outro.request, espaco, "despesa", 60, `${DEPOIS}-10`, "pendente");
 for (const p of [page, await outro.newPage()]) {
  if (p !== page) await fecharLembrete(p);
  await p.goto("/");
  await expect(p.locator(".hero").first()).toBeVisible();
  // O lembrete de vencimento pode abrir por cima e fechar o menu: tenta de novo até entrar no modo casal.
  await expect(async () => {
   const modo = p.locator(".profile-space-menu button", { hasText: /casal/i }).first();
   if (!(await modo.isVisible())) await p.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click({ timeout: 3000 });
   await modo.click({ timeout: 3000 });
   await expect(p.locator(".hero .eyebrow").first()).toHaveText(/compartilhado/i, { timeout: 5000 });
  }).toPass({ timeout: 40000 });
  await confere(p, /1\.500,00/, /400,25/);
 }
 await page.evaluate(() => scrollTo(0, 0));
 await print(page, info, "casal");
 await outro.close();
});
