import test from "node:test";
import assert from "node:assert/strict";
import { TELAS, travado } from "./plano.js";

test("só trava o que o servidor disse que está travado", () => {
  assert.equal(travado({ recursos: { extrato: false } }, "extrato"), true);
  assert.equal(travado({ recursos: { extrato: true } }, "extrato"), false);
  for (const user of [null, {}, { recursos: {} }]) assert.equal(travado(user, "extrato"), false);
});

test("Início, Lançamentos, Contas e Relatórios nunca viram tela de bloqueio inteira", () => {
  for (const tela of ["Início", "Lançamentos", "Contas", "Relatórios", "Casal", "Configurações"]) assert.equal(TELAS[tela], undefined);
});
