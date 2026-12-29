import test from "node:test";
import assert from "node:assert/strict";
import { interpretar, categorizar, acharValor, anonimizar, COMANDOS } from "./regras.js";
const hoje = "2026-12-21";
const ler = (f) => interpretar(f, { hoje });

test("categoria automática: comida do dia a dia é Alimentação; Mercado só compra grande", () => {
  for (const t of ["padaria", "pão", "lanche", "restaurante", "almoço"]) assert.equal(categorizar(t), "Alimentação", t);
  for (const t of ["supermercado", "mercado", "compras do mês"]) assert.equal(categorizar(t), "Mercado", t);
  assert.equal(categorizar("farmácia"), "Saúde");
  assert.equal(categorizar("combustível"), "Transporte");
  assert.equal(categorizar("coisa estranha qualquer"), null, "sem regra não inventa categoria");
});
test("lançar: valor, lugar, categoria e forma de pagamento", () => {
  assert.deepEqual(ler("gastei 25 na padaria no débito"), { intencao: "lancar", tipo: "despesa", valor: 25, descricao: "Padaria", categoria: "Alimentação", formaPagamento: "Cartão de débito", data: hoje, status: "pago" });
  const r = ler("recebi 1.500,50 de salário");
  assert.equal(r.tipo, "receita"); assert.equal(r.valor, 1500.5); assert.equal(r.categoria, "Salário");
  assert.equal(ler("paguei cem reais de farmácia ontem").data, "2026-12-20");
  assert.equal(ler("gastei quarenta e cinco reais no pix na padaria").valor, 45);
  assert.equal(ler("gastei 12 no pix").formaPagamento, "Pix");
});
test("nunca inventa: sem valor não inventa (fica vazio para perguntar); sem regra a categoria fica vazia", () => {
  assert.equal(ler("gastei na padaria").valor, null);
  const r = ler("gastei 30 com a coisa do fulano");
  assert.equal(r.intencao, "lancar"); assert.equal(r.categoria, null);
});
test("consultas, lembrete, apagar e corrigir", () => {
  assert.equal(ler("quanto gastei com alimentação este mês").categoria, "Alimentação");
  assert.equal(ler("qual meu saldo").intencao, "saldo");
  assert.equal(ler("o que vence esta semana").intencao, "vencimentos");
  assert.equal(ler("quanto falta pra meta viagem").nome, "viagem");
  const l = ler("me lembra de pagar a luz de 120 reais dia 10");
  assert.equal(l.intencao, "lembrete"); assert.equal(l.valor, 120); assert.equal(l.data, "2027-01-10"); assert.equal(l.descricao, "Luz");
  assert.equal(ler("apaga o último lançamento").intencao, "apagar_ultimo");
  assert.deepEqual(ler("corrige a categoria do último para Saúde"), { intencao: "corrigir_categoria", categoria: "Saúde" });
  assert.equal(ler("corrige a categoria do último").categoria, null);
});
test("fora do roteiro: não entendeu e há lista de comandos", () => {
  for (const f of ["bom dia", "qual a capital da França", "", "   "]) assert.equal(ler(f).intencao, "desconhecido", f);
  assert.ok(COMANDOS.length >= 5);
});
test("valor: formatos comuns", () => {
  assert.equal(acharValor("R$ 45,90").valor, 45.9);
  assert.equal(acharValor("dia 10 e 25 reais").valor, 25, "o dia não é valor");
  assert.equal(acharValor("sem número"), null);
});
test("frase guardada: sem número, sem nome, sem e-mail", () => {
  assert.equal(anonimizar("gastei 45,90 na padaria do Seu João"), "gastei # na padaria do _ _");
  assert.equal(anonimizar("manda para ana@x.com"), "");
  assert.equal(anonimizar("fala com https://x.com"), "");
});
