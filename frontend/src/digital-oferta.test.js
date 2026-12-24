import test from "node:test";
import assert from "node:assert/strict";
import { DISPENSA_MS, deveOferecer, digitalNesteAparelho, lerMarca, marcarAtiva, marcarDispensa } from "./digital-oferta.js";

const agora = Date.UTC(2026, 11, 23), dia = 86400000;
const memoria = () => { const dados = new Map(); return { getItem: (chave) => dados.get(chave) ?? null, setItem: (chave, valor) => dados.set(chave, valor), key: (n) => [...dados.keys()][n] ?? null, get length() { return dados.size; } }; };

test("aparelho sem marca: pergunta", () => {
  assert.equal(deveOferecer({}, [], agora), true);
  assert.equal(deveOferecer({}, [{ id: "outro-aparelho" }], agora), true, "digital de outro aparelho não conta");
});
test("digital já ativa neste aparelho: não pergunta; se ela foi removida da conta, volta a perguntar", () => {
  assert.equal(deveOferecer({ ativa: "a1" }, [{ id: "a1" }], agora), false);
  assert.equal(deveOferecer({ ativa: "a1" }, [{ id: "b2" }], agora), true);
});
test("aparelho que respondeu 'já ativado' sem dizer qual: vale enquanto a conta tiver alguma digital", () => {
  assert.equal(deveOferecer({ ativa: true }, [{ id: "x" }], agora), false);
  assert.equal(deveOferecer({ ativa: true }, [], agora), true);
});
test("'Agora não' vale 30 dias", () => {
  assert.equal(deveOferecer({ dispensa: agora - 29 * dia }, [], agora), false);
  assert.equal(deveOferecer({ dispensa: agora - DISPENSA_MS }, [], agora), true);
  assert.equal(deveOferecer({ dispensa: agora + 400 * dia }, [], agora), true, "relógio que voltou atrás não cala a pergunta para sempre");
});
test("limite de 10 aparelhos: não oferece o que o servidor recusaria", () => {
  assert.equal(deveOferecer({}, Array.from({ length: 10 }, (_, id) => ({ id })), agora), false);
});
test("botão da digital: só com digital cadastrada neste aparelho, de qualquer pessoa", () => {
  const caixa = memoria();
  caixa.setItem("finanflow_last_method", "digital");
  assert.equal(digitalNesteAparelho(caixa), false);
  marcarDispensa("ana", agora, caixa); caixa.setItem("finanflow_digital_lixo", "{");
  assert.equal(digitalNesteAparelho(caixa), false, "'Agora não' não é digital cadastrada");
  marcarAtiva("bia", "p1", caixa);
  assert.equal(digitalNesteAparelho(caixa), true);
  marcarDispensa("bia", agora, caixa);
  assert.equal(digitalNesteAparelho(caixa), false, "removida em Configurações");
  marcarAtiva("caio", true, caixa);
  assert.equal(digitalNesteAparelho(caixa), true);
  assert.equal(digitalNesteAparelho({ get length() { throw new Error("bloqueado"); } }), false);
});
test("a marca é de cada pessoa e aguenta lixo no armazenamento", () => {
  const caixa = memoria();
  marcarDispensa("ana", agora, caixa); marcarAtiva("bia", "p1", caixa);
  assert.deepEqual(lerMarca("ana", caixa), { dispensa: agora });
  assert.deepEqual(lerMarca("bia", caixa), { ativa: "p1" });
  assert.deepEqual(lerMarca("caio", caixa), {});
  for (const lixo of ["{", "null", "7"]) { caixa.setItem("finanflow_digital_ana", lixo); assert.deepEqual(lerMarca("ana", caixa), {}); }
});
