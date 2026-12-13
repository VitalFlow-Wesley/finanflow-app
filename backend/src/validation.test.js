import test from "node:test";
import assert from "node:assert/strict";
import { emailAddress, isoDate, moneyValue, oneOf, requiredText } from "./validation.js";

test("normaliza textos e e-mails", () => {
  assert.equal(requiredText("  Conta principal  ", "Conta", 80), "Conta principal");
  assert.equal(emailAddress("  TESTE@EXEMPLO.COM "), "teste@exemplo.com");
});

test("rejeita valor zero quando o mínimo é um centavo", () => {
  assert.throws(() => moneyValue(0, { min: 0.01 }), /valor válido/i);
  assert.equal(moneyValue("10.50", { min: 0.01 }), 10.5);
});

test("valida enumerações e datas ISO", () => {
  assert.equal(oneOf("receita", ["receita", "despesa"], "Tipo"), "receita");
  assert.throws(() => oneOf("outro", ["receita", "despesa"], "Tipo"), /inválido/i);
  assert.equal(isoDate("2026-06-20"), "2026-06-20");
  assert.throws(() => isoDate("20/06/2026"), /data válida/i);
  assert.throws(() => isoDate("2026-02-31"), /data válida/i);
});

import { reminderDaysList } from "./validation.js";
test("avisos de vencimento: aceita 3, 1 e 0, ordena, remove repetidos e recusa o resto", () => {
  assert.equal(reminderDaysList(undefined), undefined, "ausente não mexe no que já existe");
  assert.deepEqual(reminderDaysList([0, 3, 1, 1]), [3, 1, 0]);
  assert.deepEqual(reminderDaysList([]), [], "vazio = sem avisos antecipados");
  assert.deepEqual(reminderDaysList(["1"]), [1]);
  for (const bad of ["3", 3, [2], [-1], [7], [null, 1], [{}]]) assert.throws(() => reminderDaysList(bad), /avisos|lista/);
});
