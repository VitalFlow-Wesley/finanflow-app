import test from "node:test";
import assert from "node:assert/strict";
import { ehDinheiro, lugarDe, mudarLugar, nomeDoLugar } from "./carteira.js";

const vazio = { name: "", balance: "", kind: "corrente", bankCode: "", principal: true };

test("carteira e cofre são contas de dinheiro sem banco", () => {
  assert.equal(lugarDe(vazio), "banco");
  assert.equal(lugarDe({ kind: "dinheiro", icon: "cofre", bankCode: "" }), "cofre");
  assert.equal(lugarDe({ kind: "dinheiro", icon: "", bankCode: "" }), "carteira");
  assert.equal(ehDinheiro({ kind: "dinheiro", bankCode: "260" }), false);
});

test("escolher carteira limpa o banco e não a torna principal sozinha", () => {
  const carteira = mudarLugar({ ...vazio, bankCode: "260", balance: 70 }, "carteira");
  assert.deepEqual(carteira, { name: "", balance: 70, kind: "dinheiro", icon: "carteira", bankCode: "", principal: false });
  assert.equal(mudarLugar({ ...carteira, principal: true }, "cofre").principal, true);
  const banco = mudarLugar(carteira, "banco");
  assert.equal(banco.kind, "corrente");
  assert.equal(banco.principal, true);
});

test("nome digitado fica ao trocar carteira por cofre; nome automático acompanha o lugar", () => {
  const conta = { ...vazio, kind: "dinheiro", icon: "carteira" };
  assert.equal(mudarLugar({ ...conta, name: "Caixa da loja" }, "cofre").name, "Caixa da loja");
  assert.equal(nomeDoLugar(mudarLugar({ ...conta, name: "Carteira 2" }, "cofre"), []), "Cofre");
});

test("editar: voltar para banco devolve o banco e o nome de antes", () => {
  const edicao = { name: "Nubank", kind: "corrente", bankCode: "260", origBank: "260", origName: "Nubank" };
  const volta = mudarLugar(mudarLugar(edicao, "cofre"), "banco");
  assert.equal(volta.bankCode, "260");
  assert.equal(volta.name, "Nubank");
});

test("nome repetido ganha número, sem contar a própria conta nem as arquivadas", () => {
  const form = { name: "", kind: "dinheiro", icon: "carteira", bankCode: "" };
  const contas = [{ _id: "1", name: "carteira" }, { _id: "2", name: "Carteira 2" }, { _id: "3", name: "Carteira 3", archived: true }];
  assert.equal(nomeDoLugar(form, contas), "Carteira 3");
  assert.equal(nomeDoLugar(form, contas, "1"), "Carteira");
  assert.equal(nomeDoLugar({ ...form, name: " Cofre da empresa " }, contas), "Cofre da empresa");
});

test("editar: carteira que vira banco fica sem nome até a pessoa escolher o banco", () => {
  const volta = mudarLugar({ name: "Carteira", kind: "dinheiro", icon: "carteira", bankCode: "", origBank: "", origName: "" }, "banco");
  assert.equal(volta.name, "");
  assert.equal(volta.bankCode, "");
});
