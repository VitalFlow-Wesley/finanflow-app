import { test } from "node:test";
import assert from "node:assert/strict";
import { daysUntil, reminderDaysOf, noticeFor, noticeLabel, dueNotices, weekSummary, weekSummaryText, digestText, alreadyNotifiedToday, markNotified } from "./due-notices.js";

const today = "2026-12-13";
const bill = (extra = {}) => ({ _id: "1", type: "despesa", status: "pendente", description: "Luz", amount: 100, date: "2026-12-16", reminderDays: [3, 1, 0], ...extra });

test("conta vencendo em 3 dias, 1 dia e no dia avisa nesses dias e só neles", () => {
  assert.equal(noticeFor(bill(), "2026-12-13").days, 3);
  assert.equal(noticeFor(bill(), "2026-12-14"), null, "faltando 2 dias não avisa");
  assert.equal(noticeFor(bill(), "2026-12-15").kind, "tomorrow");
  assert.equal(noticeFor(bill(), "2026-12-16").kind, "today");
  assert.equal(noticeFor(bill(), "2026-12-12"), null, "faltando 4 dias não avisa");
});
test("configurável por lançamento: só 'no dia', só '1 dia antes', ou nenhum aviso antecipado", () => {
  assert.equal(noticeFor(bill({ reminderDays: [0] }), "2026-12-15"), null);
  assert.equal(noticeFor(bill({ reminderDays: [1] }), "2026-12-15").days, 1);
  assert.equal(noticeFor(bill({ reminderDays: [] }), "2026-12-16"), null, "sem nenhum dia marcado não avisa, nem no dia");
});
test("atrasada sempre avisa, mesmo sem dias marcados; paga, meta e sem data nunca", () => {
  assert.equal(noticeFor(bill({ date: "2026-12-10", reminderDays: [] }), today).kind, "overdue");
  assert.equal(noticeFor(bill({ status: "pago" }), "2026-12-16"), null);
  assert.equal(noticeFor(bill({ type: "meta" }), "2026-12-16"), null);
  assert.equal(noticeFor(bill({ date: "" }), today), null);
});
test("lançamento antigo (sem escolha) mantém o comportamento de antes: avisa no dia", () => {
  const old = bill({ reminderDays: undefined });
  assert.deepEqual(reminderDaysOf(old), [0]);
  assert.equal(noticeFor(old, "2026-12-15"), null);
  assert.equal(noticeFor(old, "2026-12-16").kind, "today");
});
test("'Continuar pendente' (reminderDate) adia o aviso", () => {
  assert.equal(noticeFor(bill({ date: "2026-12-10", reminderDate: "2026-12-20" }), today), null);
  assert.equal(noticeFor(bill({ date: "2026-12-10", reminderDate: "2026-12-13" }), today).kind, "overdue");
});
test("textos e ordem: atrasadas primeiro", () => {
  assert.equal(noticeLabel({ days: -1 }), "Venceu ontem");
  assert.equal(noticeLabel({ days: -4 }), "Venceu há 4 dias");
  assert.equal(noticeLabel({ days: 0 }), "Vence hoje");
  assert.equal(noticeLabel({ days: 1 }), "Vence amanhã");
  assert.equal(noticeLabel({ days: 3 }), "Vence em 3 dias");
  const list = dueNotices([bill({ _id: "a", date: "2026-12-16" }), bill({ _id: "b", date: "2026-12-10" }), bill({ _id: "c", date: "2026-12-14" })], today);
  assert.deepEqual(list.map((entry) => entry.item._id), ["b", "c", "a"]);
});
test("resumo da semana soma só pendentes de despesa/dívida de hoje a +6 dias; atrasadas à parte", () => {
  const items = [bill({ amount: 10.1, date: "2026-12-13" }), bill({ amount: 20.2, date: "2026-12-19" }), bill({ date: "2026-12-20" }), bill({ date: "2026-12-01" }), bill({ type: "receita", date: "2026-12-14" }), bill({ status: "pago", date: "2026-12-14" })];
  const summary = weekSummary(items, today);
  assert.deepEqual(summary, { count: 2, total: 30.3, overdue: 1 });
  assert.equal(weekSummaryText(summary, (v) => `R$ ${v}`), "Esta semana vencem 2 contas, R$ 30.3. 1 conta atrasada.");
  assert.equal(weekSummaryText({ count: 0, total: 0, overdue: 0 }, String), "");
});
test("notificação do aparelho: texto agrupado e no máximo um por dia", () => {
  const notices = dueNotices([bill({ date: "2026-12-10" }), bill({ _id: "x", date: "2026-12-13" }), bill({ _id: "y", date: "2026-12-16" })], today);
  assert.equal(digestText(notices), "1 atrasada · 1 vence hoje · 1 vence em breve");
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(alreadyNotifiedToday(storage, today), false);
  markNotified(storage, today);
  assert.equal(alreadyNotifiedToday(storage, today), true);
  assert.equal(alreadyNotifiedToday(storage, "2026-12-14"), false);
  assert.equal(alreadyNotifiedToday({ getItem() { throw new Error("bloqueado"); } }, today), true, "sem armazenamento, não insiste");
});
test("daysUntil atravessa virada de mês e ano", () => {
  assert.equal(daysUntil("2027-01-02", "2026-12-31"), 2);
  assert.equal(daysUntil("2026-12-31", "2027-01-02"), -2);
});
