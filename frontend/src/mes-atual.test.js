import test from "node:test";
import assert from "node:assert/strict";
import { nomeDoMes, totaisDoMes } from "./mes-atual.js";

const linha = (type, amount, date, status = "pago") => ({ type, amount, date, status });

test("soma pago e pendente só do mês pedido", () => {
  const linhas = [
    linha("receita", 300, "2026-12-01"), linha("receita", 200, "2026-12-31", "pendente"),
    linha("despesa", 120.5, "2026-12-15"), linha("divida", 79.5, "2026-12-20", "pendente"),
    linha("receita", 900, "2026-11-30"), linha("despesa", 90, "2026-11-30"),
    linha("receita", 700, "2027-01-01", "pendente"), linha("despesa", 70, "2027-01-01", "pendente"), linha("despesa", 5, "2025-12-10"),
  ];
  assert.deepEqual(totaisDoMes(linhas, "2026-12"), { receitas: 500, despesas: 200 });
  assert.deepEqual(totaisDoMes(linhas, "2027-01"), { receitas: 700, despesas: 70 });
});

test("transferências, metas e linhas sem data ficam de fora", () => {
  const linhas = ["meta", "transferencia", "transferencia_enviada", "transferencia_recebida"].map((t) => linha(t, 50, "2026-12-10"));
  assert.deepEqual(totaisDoMes([...linhas, linha("receita", 10)], "2026-12"), { receitas: 0, despesas: 0 });
});

test("nome do mês em português, minúsculo", () => {
  assert.equal(nomeDoMes("2026-12"), "dezembro");
  assert.equal(nomeDoMes("2027-03"), "março");
});
