import test from "node:test";
import assert from "node:assert/strict";
import { calculateSummary } from "./finance-core.js";
import { ASSISTANT_TOOL_NAMES, assistantToolDefinitions, executeAssistantTool } from "./assistant-tools.js";

const data = () => ({
  today: "2026-12-06",
  reserve: 100,
  accounts: [
    { _id: "a1", name: "Nubank", balance: 1000, archived: false },
    { _id: "a2", name: "Santander", balance: 200, archived: false }
  ],
  transactions: [
    { type: "receita", status: "pago", amount: 3000, date: "2026-12-05", description: "Salário", category: "Salário", accountId: "a1" },
    { type: "despesa", status: "pago", amount: 150.5, date: "2026-12-04", description: "Mercado do bairro", category: "Alimentação", accountId: "a1", notes: "segredo da observação" },
    { type: "despesa", status: "pago", amount: 80, date: "2026-12-03", description: "Padaria", category: "Alimentação", accountId: "a2" },
    { type: "despesa", status: "pendente", amount: 1200, date: "2026-12-20", description: "Aluguel", category: "Moradia", accountId: "a1" },
    { type: "despesa", status: "pago", amount: 99, date: "2026-11-10", description: "Internet", category: "Casa", accountId: "a1" },
    { type: "receita", status: "pago", amount: 550, date: "2026-12-01", description: "Vale-alimentação", fundingSource: "meal", accountId: "a1" },
    { type: "divida", status: "pendente", amount: 300, date: "2026-12-15", description: "Cartão", category: "Dívidas", accountId: "a2" }
  ]
});
const run = (name, input = {}, d = data()) => executeAssistantTool(name, input, d);

test("só ferramentas de leitura são expostas, no formato da API", () => {
  assert.deepEqual([...ASSISTANT_TOOL_NAMES].sort(), ["can_i_buy", "get_summary", "list_accounts", "list_transactions", "spending_by_category"]);
  for (const definition of assistantToolDefinitions()) {
    assert.equal(typeof definition.name, "string");
    assert.equal(typeof definition.description, "string");
    assert.equal(definition.input_schema.type, "object");
    assert.equal(definition.input_schema.additionalProperties, false);
  }
  for (const write of ["create_transaction", "delete_transaction", "set_transaction_status"]) {
    assert.equal(assistantToolDefinitions().some((definition) => definition.name === write), false, write);
    assert.equal(run(write, {}).ok, false, write);
  }
});

test("resumo do mês bate com o núcleo financeiro", () => {
  const d = data();
  const result = run("get_summary", { month: "2026-12" }, d);
  const expected = calculateSummary(d.accounts, d.transactions, d.reserve, "2026-12");
  assert.equal(result.ok, true);
  assert.equal(result.data.saldoAtual, expected.balance);
  assert.equal(result.data.saldoLivreSeguro, expected.free);
  assert.equal(result.data.saldoValeRefeicao, 550);
  assert.equal(result.data.despesasPagasNoMes, 230.5);
  assert.equal(result.data.despesasPendentesNoMes, 1200);
  assert.equal(result.data.reservaMinima, 100);
});

test("sem mês informado usa o mês de hoje; mês inválido é recusado", () => {
  assert.equal(run("get_summary").data.mes, "2026-12");
  assert.equal(run("get_summary", { month: "2026-13" }).ok, false);
});

test("lista de lançamentos: filtros, ordem, limite, nome da conta e sem observações", () => {
  const result = run("list_transactions", { type: "despesa", status: "pago", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(result.ok, true);
  assert.equal(result.data.totalDeLancamentosEncontrados, 2);
  assert.deepEqual(result.data.lancamentos.map((item) => item.descricao), ["Mercado do bairro", "Padaria"]);
  assert.deepEqual(result.data.lancamentos.map((item) => item.conta), ["Nubank", "Santander"]);
  assert.equal(result.data.somaPorTipoEStatus["despesa:pago"], 230.5);
  assert.ok(!JSON.stringify(result.data).includes("segredo da observação"), "observações não podem sair");
  assert.equal(run("list_transactions", { limit: 1 }).data.lancamentos.length, 1);
  assert.equal(run("list_transactions", { limit: 1 }).data.totalDeLancamentosEncontrados, 7);
  assert.equal(run("list_transactions", { category: "alimentação" }).data.totalDeLancamentosEncontrados, 2);
});

test("a soma da lista considera todos os encontrados, não só os mostrados", () => {
  const result = run("list_transactions", { type: "despesa", limit: 1 });
  assert.equal(result.data.lancamentos.length, 1);
  assert.equal(result.data.somaPorTipoEStatus["despesa:pago"], 329.5);
  assert.equal(result.data.somaPorTipoEStatus["despesa:pendente"], 1200);
});

test("o vale-refeição é identificado nos lançamentos", () => {
  const meal = run("list_transactions", { type: "receita" }).data.lancamentos.find((item) => item.descricao === "Vale-alimentação");
  assert.equal(meal.valeRefeicao, true);
});

test("descrições longas ou com quebras de linha são compactadas", () => {
  const d = data();
  d.transactions.push({ type: "despesa", status: "pago", amount: 1, date: "2026-12-06", description: `Linha 1\n\n   Linha 2 ${"x".repeat(200)}`, category: "Outro", accountId: "a1" });
  const item = run("list_transactions", { limit: 1 }, d).data.lancamentos[0];
  assert.ok(item.descricao.length <= 80);
  assert.ok(!item.descricao.includes("\n"));
});

test("contas: saldo por conta, total e vale-refeição", () => {
  const result = run("list_accounts");
  assert.equal(result.ok, true);
  const nubank = result.data.contas.find((item) => item.nome === "Nubank");
  assert.equal(nubank.saldoInicial, 1000);
  assert.equal(nubank.saldoAtual, 1000 + 3000 - 150.5 - 99);
  assert.equal(result.data.saldoValeRefeicao, 550);
  assert.equal(result.data.saldoTotal, run("get_summary").data.saldoAtual);
});

test("gastos por categoria no mês e em período, do maior para o menor", () => {
  const month = run("spending_by_category", { month: "2026-12" }).data;
  assert.equal(month.totalPago, 230.5);
  assert.equal(month.totalPendente, 1200);
  assert.deepEqual(month.porCategoria.map((row) => row.categoria), ["Moradia", "Alimentação"]);
  assert.equal(month.porCategoria[1].pago, 230.5);
  const range = run("spending_by_category", { from: "2026-11-01", to: "2026-11-30" }).data;
  assert.equal(range.totalPago, 99);
  assert.equal(run("spending_by_category").data.periodo.mes, "2026-12");
  assert.equal(run("spending_by_category", { month: "2026-12", from: "2026-12-01" }).ok, false);
});

test("posso comprar?: compara a parcela com o saldo livre seguro", () => {
  const free = run("get_summary").data.saldoLivreSeguro;
  const yes = run("can_i_buy", { total: 600, installments: 3 }).data;
  assert.equal(yes.impactoMensal, 200);
  assert.equal(yes.saldoLivreSeguroAtual, free);
  assert.equal(yes.cabeNoSaldoLivre, true);
  assert.equal(run("can_i_buy", { total: free * 10, installments: 1 }).data.cabeNoSaldoLivre, false);
  assert.equal(run("can_i_buy", {}).ok, false);
  assert.equal(run("can_i_buy", { total: "mil" }).ok, false);
});

test("entradas inválidas ou maliciosas viram erro, sem executar nada", () => {
  for (const input of [{ spaceId: "x" }, { userId: "y" }, { limit: 999 }, { from: "ontem" }, "texto", [], null]) {
    const result = run("list_transactions", input);
    assert.equal(result.ok, input === null, JSON.stringify(input)); // null vira {} e é válido
  }
  assert.equal(run("drop_database").ok, false);
  assert.equal(run("__proto__").ok, false);
  assert.equal(run("constructor").ok, false);
});

test("as ferramentas não alteram os dados recebidos", () => {
  const d = data();
  const before = JSON.stringify(d);
  for (const name of ASSISTANT_TOOL_NAMES) run(name, name === "can_i_buy" ? { total: 100 } : {}, d);
  assert.equal(JSON.stringify(d), before);
});

test("sem dados, tudo devolve zeros e listas vazias", () => {
  const empty = { today: "2026-12-06", reserve: 0, accounts: [], transactions: [] };
  assert.equal(run("get_summary", {}, empty).data.saldoAtual, 0);
  assert.deepEqual(run("list_accounts", {}, empty).data.contas, []);
  assert.deepEqual(run("list_transactions", {}, empty).data.lancamentos, []);
  assert.deepEqual(run("spending_by_category", {}, empty).data.porCategoria, []);
});
