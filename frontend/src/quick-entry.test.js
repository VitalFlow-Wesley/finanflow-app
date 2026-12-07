import test from "node:test";
import assert from "node:assert/strict";
import { frequentTemplates, templateToForm, duplicateToForm, suggestFromHistory, findLikelyDuplicate, lastTransaction, normalizeText } from "./quick-entry.js";

const tx = (description, date, extra = {}) => ({ type: "despesa", description, amount: 10, date, category: "Alimentação", accountId: "a1", status: "pago", ...extra });
const history = [
  tx("Mercado", "2026-12-01", { amount: 100 }), tx("mercado ", "2026-12-05", { amount: 120, category: "Mercado", accountId: "a2" }), tx("MERCADO", "2026-11-20"),
  tx("Farmácia", "2026-12-03"), tx("Farmacia", "2026-11-03", { category: "Saúde" }),
  tx("Uber", "2026-12-06"),
  tx("Salário", "2026-12-05", { type: "receita", category: "Salário" }), tx("Salário", "2026-11-05", { type: "receita", category: "Salário" }),
  { type: "meta", description: "Reserva", amount: 5, date: "2026-12-01" }, { type: "meta", description: "Reserva", amount: 5, date: "2026-11-01" }
];

test("favoritos: só descrições repetidas, mais usadas primeiro, ignorando acento/caixa e metas", () => {
  const list = frequentTemplates(history);
  assert.deepEqual(list.map((item) => [normalizeText(item.description), item.count]), [["mercado", 3], ["salario", 2], ["farmacia", 2]]);
  assert.equal(list.find((item) => item.description.trim().toLowerCase() === "mercado").category, "Mercado", "usa a categoria do uso mais recente");
  assert.equal(list.find((item) => item.description === "Salário").type, "receita");
  assert.ok(!list.some((item) => /uber|reserva/i.test(item.description)), "uso único e metas não viram favorito");
  assert.equal(frequentTemplates(history, { limit: 1 }).length, 1);
  assert.deepEqual(frequentTemplates([]), []);
});

test("favorito vira formulário só sem valor, com data de hoje, categoria e conta", () => {
  const form = templateToForm(frequentTemplates(history)[0], "2026-12-07");
  assert.equal(form.amount, ""); assert.equal(form.date, "2026-12-07"); assert.equal(form.accountId, "a2"); assert.equal(form.status, "pago"); assert.equal(form.type, "despesa");
});

test("duplicar copia valor para conferir, usa hoje e descarta parcelas/observações", () => {
  const form = duplicateToForm({ ...tx("Aluguel", "2026-11-05", { amount: 900, status: "pendente", notes: "x", installmentCount: 6, seriesId: "s" }) }, "2026-12-07");
  assert.equal(form.amount, "900"); assert.equal(form.date, "2026-12-07"); assert.equal(form.status, "pendente"); assert.equal(form.installmentCount, "1"); assert.equal(form.notes, ""); assert.equal(form.recurrence, "none");
});

test("sugestão por histórico: categoria e conta da última vez, só para o mesmo tipo", () => {
  assert.deepEqual(suggestFromHistory(history, "MERCADO", "despesa"), { category: "Mercado", accountId: "a2" });
  assert.equal(suggestFromHistory(history, "Mercado", "receita"), null);
  assert.equal(suggestFromHistory(history, "", "despesa"), null);
  assert.equal(suggestFromHistory(history, "Algo novo", "despesa"), null);
});

test("duplicidade: igual em valor, data e descrição; diferença em qualquer um libera", () => {
  const form = { description: "mercado", amount: "120", date: "2026-12-05" };
  assert.ok(findLikelyDuplicate(history, form));
  assert.equal(findLikelyDuplicate(history, { ...form, amount: "121" }), null);
  assert.equal(findLikelyDuplicate(history, { ...form, date: "2026-12-06" }), null);
  assert.equal(findLikelyDuplicate(history, { ...form, description: "padaria" }), null);
  assert.equal(findLikelyDuplicate(history, { ...form, amount: "" }), null);
});

test("último lançamento e normalização", () => {
  assert.equal(lastTransaction(history).description, "Uber");
  assert.equal(lastTransaction([]), null);
  assert.equal(normalizeText("  Farmácia  Boa "), "farmacia boa");
});
