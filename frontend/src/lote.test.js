import test from "node:test";
import assert from "node:assert/strict";
import { textoDoResultado, perguntaDoLote } from "./lote.js";

const din = (v) => `R$ ${v}`;
test("o resultado diz quantos foram, quantos já estavam e quantos ficaram de fora, com o motivo", () => {
  assert.equal(textoDoResultado({ action: "pagar", done: 1, unchanged: 0, refused: [] }), "1 lançamento marcado como pago ou recebido.");
  assert.equal(textoDoResultado({ action: "pendente", done: 3, unchanged: 1, refused: [] }), "3 lançamentos voltaram para pendente. 1 já estava assim.");
  const fora = [{ reason: "Só quem criou o lançamento pode mudar." }, { reason: "Só quem criou o lançamento pode mudar." }];
  assert.equal(textoDoResultado({ action: "pagar", done: 2, unchanged: 0, refused: fora }), "2 lançamentos marcados como pagos ou recebidos. 2 ficaram de fora: Só quem criou o lançamento pode mudar.");
  assert.equal(textoDoResultado({ action: "excluir", done: 0, removed: 0, refused: fora.slice(1) }), "Nada mudou. 1 ficou de fora: Só quem criou o lançamento pode mudar.");
  assert.equal(textoDoResultado({ action: "excluir", done: 2, removed: 5, refused: [] }), "5 lançamentos foram para a Lixeira, em Configurações.");
});
test("a pergunta de excluir diz quantos vão para a lixeira e avisa quando a série leva mais", () => {
  const p = perguntaDoLote("excluir", { preview: { marked: 2, total: 2, refused: [] } }, din);
  assert.equal(p.title, "Excluir 2 lançamentos?");
  assert.match(p.description, /^2 lançamentos vão para a Lixeira/);
  assert.equal(p.confirmLabel, "Excluir 2");
  const serie = perguntaDoLote("excluir", { preview: { marked: 1, total: 12, refused: [{ reason: "x" }] } }, din);
  assert.equal(serie.title, "Excluir 12 lançamentos?");
  assert.match(serie.note, /parcelas/);
  assert.match(serie.description, /1 marcado fica de fora/);
});
test("a pergunta de pagar soma só o que está pendente, separando entrada e saída", () => {
  const p = perguntaDoLote("pagar", { itens: [{ type: "despesa", status: "pendente", amount: 10 }, { type: "receita", status: "pendente", amount: 30 }, { type: "despesa", status: "pago", amount: 99 }] }, din);
  assert.equal(p.title, "Marcar 2 lançamentos como pagos ou recebidos?");
  assert.match(p.description, /R\$ 30 .*entram.*R\$ 10 .*saem/);
  assert.equal(p.ok, true);
});
