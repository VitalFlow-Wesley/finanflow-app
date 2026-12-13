import test from "node:test";
import assert from "node:assert/strict";
import { analyzePurchase, normalizePurchase } from "./purchase-check.js";

const today = "2026-12-13";
const tx = (type, date, amount, status = "pendente", extra = {}) => ({ type, date, amount, status, description: type, ...extra });
// Histórico estável: renda 4.000 e contas 2.500 por mês (set–nov), dezembro com salário e contas lançados.
const history = ["2026-09", "2026-10", "2026-11"].flatMap((month) => [tx("receita", `${month}-05`, 4000, "pago"), tx("despesa", `${month}-10`, 2500, "pago")]);
const december = [tx("receita", "2026-12-05", 4000, "pago"), tx("despesa", "2026-12-10", 2500, "pago"), tx("despesa", "2026-12-20", 300), tx("receita", "2027-01-05", 4000)];
const base = { today, transactions: [...history, ...december], balance: 3000, free: 1200, reserve: 500 };

test("normaliza valor e parcelas (mínimo 1, máximo 24, sem negativos)", () => {
  assert.deepEqual(normalizePurchase({ total: "1200", installments: "0" }), { total: 1200, installments: 1, installment: 1200 });
  assert.equal(normalizePurchase({ total: 100, installments: 99 }).installments, 24);
  assert.equal(normalizePurchase({ total: -5, installments: 3 }).total, 0);
});

test("sem valor, não há análise", () => assert.equal(analyzePurchase({ ...base, total: 0, installments: 1 }).ready, false));

test("compra pequena parcelada: tranquilo, reserva preservada, cabe até o salário", () => {
  const result = analyzePurchase({ ...base, total: 600, installments: 3 });
  assert.equal(result.verdict, "ok");
  assert.equal(result.purchase.installment, 200);
  assert.equal(result.freeAfterFirst, 1000);
  assert.ok(result.checks.every((check) => check.status === "ok"));
  assert.match(result.note, /não impede a compra/);
});

test("compra à vista maior que a folga: pesa demais e mexe na reserva, mas nunca bloqueia", () => {
  const result = analyzePurchase({ ...base, total: 2000, installments: 1 });
  assert.equal(result.verdict, "risky");
  assert.equal(result.freeAfterFirst, -800);
  assert.equal(result.checks.find((check) => check.id === "reserve").status, "bad");
  assert.ok(result.ready);
});

test("contas antes do salário: avisa quando o saldo não cobre contas + parcela", () => {
  const result = analyzePurchase({ ...base, balance: 400, total: 600, installments: 1 });
  const bills = result.checks.find((check) => check.id === "bills");
  assert.equal(bills.status, "bad");
  assert.equal(result.cashBeforeIncome, -500);
  assert.match(bills.detail, /faltam R\$\s?500,00/);
});

test("parcela máxima segura vem do mês mais apertado e o prazo sugerido cabe nela", () => {
  const result = analyzePurchase({ ...base, free: 900, total: 3000, installments: 1 });
  assert.equal(result.verdict, "risky");
  assert.equal(result.safeInstallment, 900);
  assert.ok(result.suggestedInstallments >= 4 && result.suggestedInstallments <= 24);
  assert.ok(3000 / result.suggestedInstallments <= result.safeInstallment + 0.01);
});

test("renda ainda fraca na conta: sem histórico a análise funciona e avisa que usa só o mês atual", () => {
  const result = analyzePurchase({ today, transactions: [], balance: 1000, free: 800, reserve: 0, total: 300, installments: 2 });
  assert.ok(result.ready);
  assert.equal(result.historyMonths, 0);
  assert.equal(result.checks.find((check) => check.id === "reserve").status, "ok");
});

test("parcela acima de 30% da renda típica vira aviso de 'apertado'", () => {
  const result = analyzePurchase({ ...base, free: 5000, balance: 9000, total: 1500, installments: 1 });
  assert.equal(result.checks.find((check) => check.id === "weight").status, "warn");
  assert.equal(result.verdict, "tight");
});

test("vale-refeição não conta como renda e meta paga não vira compromisso", () => {
  const result = analyzePurchase({ ...base, transactions: [...base.transactions, tx("receita", "2026-12-08", 900, "pago", { fundingSource: "meal" }), tx("meta", "2026-12-02", 400, "pago")], total: 600, installments: 3 });
  assert.equal(result.verdict, "ok");
});

test("sem 'free' informado, calcula o saldo livre do mês: saldo − pendentes do mês − reserva", () => {
  const result = analyzePurchase({ today, transactions: [tx("despesa", "2026-12-20", 300), tx("despesa", "2026-12-05", 999, "pago")], balance: 1000, reserve: 200, total: 100, installments: 1 });
  assert.equal(result.freeAfterFirst, 400);
});
