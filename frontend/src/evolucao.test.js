import test from "node:test";
import assert from "node:assert/strict";
import { pontosDaEvolucao } from "./evolucao.js";
const l = (type, amount, date, _id = date + type) => ({ type, amount, date, _id });
const base = [l("despesa", 400, "2026-12-03"), l("receita", 1000, "2026-12-09"), l("divida", 300, "2026-12-15"), l("receita", 50, "2026-11-30"), l("meta", 999, "2026-12-10"), l("transferencia_enviada", 999, "2026-12-10")];
test("mês atual: um ponto por dia, acumulando até o resultado do mês", () => {
  const { pontos, movimentos } = pontosDaEvolucao(base, 1, "2026-12");
  assert.equal(pontos.length, 31); assert.equal(movimentos, 3);
  assert.deepEqual([1, 3, 8, 9, 14, 15, 31].map((d) => pontos[d - 1].value), [0, -400, -400, 600, 600, 300, 300]);
  assert.deepEqual(pontos.map((p) => p.label).filter(Boolean), ["1", "8", "15", "22", "31"]);
});
test("fevereiro e data com hora", () => {
  const { pontos } = pontosDaEvolucao([l("receita", 10, "2027-02-28T12:00:00.000Z")], 1, "2027-02");
  assert.equal(pontos.length, 28); assert.equal(pontos.at(-1).value, 10); assert.equal(pontos.at(-1).label, "28");
});
test("3 e 6 meses: um ponto por mês, atravessando o ano", () => {
  assert.deepEqual(pontosDaEvolucao(base, 3, "2026-12").pontos.map((p) => [p.key, p.value]), [["2026-10", 0], ["2026-11", 50], ["2026-12", 300]]);
  assert.deepEqual(pontosDaEvolucao([], 6, "2027-02").pontos.map((p) => p.key), ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
});
test("transferência própria fica fora e centavos não sobram", () => {
  const itens = [l("despesa", 678.32, "2026-12-02", "a"), l("receita", 678.32, "2026-12-04", "b"), l("receita", 0.1, "2026-12-05", "c"), l("receita", 0.2, "2026-12-06", "d")];
  const { pontos, movimentos } = pontosDaEvolucao(itens, 1, "2026-12", new Set(["a", "b"]));
  assert.equal(movimentos, 2); assert.equal(pontos[2].value, 0); assert.equal(pontos.at(-1).value, 0.3);
});
