import test from "node:test";
import assert from "node:assert/strict";
import * as backend from "./finance-core.js";
import * as frontendFinance from "../../frontend/src/finance.js";
import { calculateAccountBalances as frontendAccountBalances } from "../../frontend/src/account-balances.js";

// O assistente (backend) e a tela (frontend) precisam sempre mostrar o MESMO número.
function prng(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scenario(random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const accounts = Array.from({ length: 1 + Math.floor(random() * 4) }, (_, index) => ({ _id: `a${index}`, name: `Conta ${index}`, balance: Math.round((random() - 0.3) * 500000) / 100, archived: random() < 0.15 }));
  const accountIds = [...accounts.map((account) => account._id), undefined, null, "desconhecida"];
  const months = ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"];
  const transactions = Array.from({ length: Math.floor(random() * 40) }, () => ({
    type: pick(["receita", "despesa", "divida", "meta", "transferencia", "transferencia_enviada", "transferencia_recebida", "pagamento_fatura"]),
    cardId: random() < 0.25 ? "cartao1" : undefined,
    toAccountId: pick(accountIds),
    status: pick(["pago", "pendente"]),
    fundingSource: pick(["cash", "cash", "meal"]),
    description: pick(["Mercado", "Vale-refeição", "Vale alimentação", "Salário", "Aluguel"]),
    amount: Math.round(random() * 200000) / 100 + 0.01,
    date: `${pick(months)}-${pick(["05", "10", "20", "28"])}`,
    accountId: pick(accountIds)
  }));
  const cards = [{ _id: "cartao1", faturas: months.map((mes) => ({ mes, vence: `${mes}-10`, aberto: Math.round(random() * 50000) / 100 })) }];
  return { cards, accounts, transactions, reserve: Math.round(random() * 100000) / 100, month: pick([...months, ""]) };
}

test("o backend expõe as mesmas funções do frontend", () => {
  for (const name of ["isMealTransaction", "calculateSummary", "calculatePurchase", "calculateReportBalances"]) {
    assert.equal(typeof backend[name], "function", name);
    assert.equal(typeof frontendFinance[name], "function", name);
  }
  assert.equal(typeof backend.calculateAccountBalances, "function");
});

test("resumo financeiro idêntico ao do frontend em 600 cenários aleatórios", () => {
  const random = prng(20261206);
  for (let round = 0; round < 600; round += 1) {
    const { cards, accounts, transactions, reserve, month } = scenario(random);
    assert.deepEqual(backend.calculateSummary(accounts, transactions, reserve, month, cards), frontendFinance.calculateSummary(accounts, transactions, reserve, month, cards), `rodada ${round}`);
  }
});

test("saldos por conta idênticos aos do frontend em 600 cenários aleatórios", () => {
  const random = prng(7);
  for (let round = 0; round < 600; round += 1) {
    const { accounts, transactions } = scenario(random);
    assert.deepEqual(backend.calculateAccountBalances(accounts, transactions), frontendAccountBalances(accounts, transactions), `rodada ${round}`);
  }
});

test("relatório por período idêntico ao do frontend", () => {
  const random = prng(99);
  for (let round = 0; round < 300; round += 1) {
    const { cards, accounts, transactions, reserve } = scenario(random);
    const base = accounts.reduce((sum, account) => sum + account.balance, 0);
    assert.deepEqual(backend.calculateReportBalances(base, transactions, reserve, "2026-10", "2026-12", cards), frontendFinance.calculateReportBalances(base, transactions, reserve, "2026-10", "2026-12", cards), `rodada ${round}`);
  }
});

test("'posso comprar?' idêntico ao do frontend, incluindo entradas estranhas", () => {
  for (const [total, installments, free] of [[1200, 1, 5000], [1200, 12, 100], [0, 1, 0], [-5, 0, 10], ["900", "3", "299.99"], [100.55, 2.9, 50.27], [undefined, undefined, undefined], [1e9, 1, 1]]) {
    assert.deepEqual(backend.calculatePurchase(total, installments, free), frontendFinance.calculatePurchase(total, installments, free), JSON.stringify([total, installments, free]));
  }
});

test("vale-refeição é reconhecido da mesma forma nos dois lados", () => {
  for (const transaction of [{ fundingSource: "meal" }, { type: "receita", description: "Vale-alimentação" }, { type: "receita", description: "vale refeicao" }, { type: "despesa", description: "Vale-refeição" }, { type: "receita", description: "Salário" }, { type: "receita" }]) {
    assert.equal(backend.isMealTransaction(transaction), frontendFinance.isMealTransaction(transaction), JSON.stringify(transaction));
  }
});

test("um exemplo conhecido: saldo, vale-refeição e valor livre", () => {
  const accounts = [{ _id: "a", name: "Nubank", balance: 1000 }];
  const transactions = [
    { type: "receita", status: "pago", amount: 500, date: "2026-12-05", description: "Salário", accountId: "a" },
    { type: "despesa", status: "pago", amount: 150.5, date: "2026-12-06", description: "Mercado", accountId: "a" },
    { type: "receita", status: "pago", amount: 550, date: "2026-12-01", description: "Vale-alimentação", fundingSource: "meal", accountId: "a" },
    { type: "despesa", status: "pendente", amount: 200, date: "2026-12-20", description: "Aluguel", accountId: "a" }
  ];
  const summary = backend.calculateSummary(accounts, transactions, 100, "2026-12");
  assert.equal(summary.balance, 1349.5);
  assert.equal(summary.mealBalance, 550);
  assert.equal(summary.free, 1349.5 - 200 - 100);
});

test("cartão: a compra não mexe no saldo, o pagamento sai uma vez e não vira despesa, a fatura aberta é compromisso", () => {
  const accounts = [{ _id: "a", name: "Nubank", balance: 1000 }];
  const compra = { type: "despesa", status: "pago", amount: 300, date: "2026-12-05", description: "Mercado", cardId: "c" };
  const pagamento = { type: "pagamento_fatura", status: "pago", amount: 100, date: "2026-12-20", description: "Fatura", cardId: "c", accountId: "a" };
  const cards = [{ faturas: [{ vence: "2026-12-28", aberto: 200 }, { vence: "2027-01-28", aberto: 50 }] }];
  const antes = backend.calculateSummary(accounts, [compra], 0, "2026-12");
  assert.deepEqual([antes.balance, antes.cardExpenses, antes.paidExpenses, antes.expenses], [1000, 300, 0, 0]);
  const depois = backend.calculateSummary(accounts, [compra, pagamento], 0, "2026-12", cards);
  assert.deepEqual([depois.balance, depois.paidExpenses, depois.paidInvoices, depois.invoices, depois.free], [900, 0, 100, 200, 700]);
  assert.equal(backend.calculateAccountBalances(accounts, [compra, pagamento]).accounts[0].balance, 900);
});
