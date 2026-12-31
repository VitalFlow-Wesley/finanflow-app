import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Transferência entre contas próprias lançada à mão (despesa + receita) não entra em Receitas nem Despesas do cartão.
const dir = process.env.PRINTS_DIR;
const HOJE = new Date().toLocaleDateString("en-CA");
test("PAN → Nubank lançado como despesa e receita sai do cartão; o que é real continua", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "propria"), eq = page.request;
 await useActor(context, eu);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 const nova = async (name, bankCode) => { const r = await call(eq, `/api/spaces/${eu.spaceId}/accounts`, { name, balance: 0, kind: "corrente", bankCode }); expect(r.status, JSON.stringify(r.body)).toBe(201); };
 await nova("Banco PAN", "623"); await nova("Nubank", "260");
 const contas = (await call(eq, `/api/spaces/${eu.spaceId}/accounts`)).body.accounts, id = (nome) => contas.find((c) => c.name === nome)._id;
 const lancar = async (type, description, amount, conta, category = type === "receita" ? "Salário" : "Outro") => {
  const r = await call(eq, `/api/spaces/${eu.spaceId}/transactions`, transaction({ type, description, amount, category, accountId: id(conta), date: HOJE, status: "pago" }));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
 };
 const cartao = page.locator(".balance-focus");
 const confere = async (receitas, despesas) => {
  await expect(cartao.locator(".saldo-item.income strong")).toHaveText(receitas);
  await expect(cartao.locator(".saldo-item.expense strong")).toHaveText(despesas);
 };
 // Valor igual sem indicação (300 e 300) e dinheiro mandado para outra pessoa: tudo conta.
 await lancar("receita", "Salário", 300, "Nubank"); await lancar("despesa", "Aluguel", 300, "Banco PAN", "Moradia");
 await lancar("despesa", "Transferência para Célia", 50, "Banco PAN"); await lancar("receita", "Transferência recebida", 50, "Nubank");
 await page.goto("/");
 await confere(/^R\$\s350,00$/, /^R\$\s350,00$/);
 const botao = cartao.locator(".balance-view-toggle"), rotulo = cartao.locator(".saldo-label");
 await botao.click(); await expect(rotulo).toContainText("Saldo total"); // a escolha fica salva para depois de recarregar
 const antes = await cartao.locator(".saldo-value").innerText();
 // O par próprio não muda o cartão nem o saldo total, e continua inteiro na lista.
 await lancar("despesa", "PAN → Nubank", 678.32, "Banco PAN"); await lancar("receita", "PAN → Nubank", 678.32, "Nubank");
 await page.reload();
 await confere(/^R\$\s350,00$/, /^R\$\s350,00$/);
 await expect(rotulo).toContainText("Saldo total"); await expect(cartao.locator(".saldo-value")).toHaveText(antes);
 // "Gastos por categoria", na mesma tela, segue a mesma regra: em Outro só fica o que foi para Célia.
 const lateral = page.locator(".home-side .side-panel").last();
 await expect(lateral).toContainText(/300,00/); await expect(lateral).toContainText(/50,00/); await expect(lateral).not.toContainText(/728,32|678,32/);
 const { transactions } = (await call(eq, `/api/spaces/${eu.spaceId}/transactions`)).body;
 expect(transactions.filter((t) => t.amount === 678.32).map((t) => t.type).sort()).toEqual(["despesa", "receita"]);
 if (dir) { fs.mkdirSync(dir, { recursive: true }); 
  await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
  await page.waitForTimeout(600); await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-cartao.png` }); }
});
