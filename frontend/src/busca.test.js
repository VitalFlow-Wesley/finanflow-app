import test from "node:test";
import assert from "node:assert/strict";
import { buscar, destinos } from "./busca.js";

const contas = [{ _id: "c1", name: "Nubank" }, { _id: "c2", name: "Itaú", archived: true }];
const lancamentos = [
  { _id: "1", type: "despesa", description: "Açaí da praça", category: "Alimentação", amount: 87.4, date: "2026-12-10", status: "pago", accountId: "c1" },
  { _id: "2", type: "despesa", description: "Mercado do mês", category: "Compras", amount: 1234.56, date: "2026-11-02", status: "pendente", accountId: "c2" },
  { _id: "3", type: "receita", description: "Salário", category: "Salário", amount: 5000, date: "2026-12-05", status: "pago", accountId: "c1" },
  { _id: "4", type: "meta", description: "Viagem", category: "Planejamento", amount: 300, date: "2026-12-01", status: "pago" },
  { _id: "5", type: "despesa", description: "Mercado antigo", category: "Compras", amount: 287.4, date: "2026-03-02", status: "pago", accountId: "c1" },
];
const dados = { transactions: lancamentos, accounts: contas, plans: [{ _id: "p1", item: "Geladeira", total: 3000 }], limits: [{ _id: "l1", category: "Lazer", limit: 200 }], hoje: "2026-12-31" };
const achar = (texto, extra = {}) => buscar(texto, { ...dados, destinos: destinos({}), ...extra });
const ids = (r, grupo) => (r.find((g) => g.grupo === grupo)?.itens || []).map((i) => i.id);

test("acha lançamento por descrição sem acento, categoria, conta e valor", () => {
  assert.deepEqual(ids(achar("acai"), "Lançamentos"), ["1"]);
  assert.deepEqual(ids(achar("alimentacao"), "Lançamentos"), ["1"]);
  assert.deepEqual(ids(achar("itau"), "Lançamentos"), ["2"]);
  for (const valor of ["87,40", "87.4", "87", "R$ 87,40"]) assert.deepEqual(ids(achar(valor), "Lançamentos"), ["1"], valor);
  for (const valor of ["1234,56", "1.234,56", "1234"]) assert.deepEqual(ids(achar(valor), "Lançamentos"), ["2"], valor);
});
test("todas as palavras precisam bater e o mais perto de hoje vem primeiro", () => {
  assert.deepEqual(ids(achar("mercado"), "Lançamentos"), ["2", "5"]);
  assert.deepEqual(ids(achar("mercado nubank"), "Lançamentos"), ["5"]);
});
test("acha conta, meta, plano, limite e tela", () => {
  assert.deepEqual(ids(achar("nub"), "Contas"), ["c1"]);
  assert.deepEqual(ids(achar("viagem"), "Planejamento"), ["4"]);
  assert.deepEqual(ids(achar("viagem"), "Lançamentos"), [], "meta não aparece como lançamento");
  assert.deepEqual(ids(achar("geladeira"), "Planejamento"), ["p1"]);
  assert.deepEqual(ids(achar("lazer"), "Planejamento"), ["l1"]);
  assert.deepEqual(ids(achar("relat"), "Telas"), ["Relatórios"]);
  assert.deepEqual(ids(achar("casal"), "Telas"), ["Casal"]);
});
test("recurso desligado não aparece na busca", () => {
  const sem = destinos({ transferir: false, planejamento: false, relatorios: false });
  assert.deepEqual(ids(achar("transferir", { destinos: sem }), "Ações"), []);
  assert.deepEqual(ids(achar("relatorios", { destinos: sem }), "Telas"), []);
  assert.deepEqual(achar("viagem", { destinos: sem }), [], "com o Planejamento desligado, meta não leva a lugar nenhum");
  assert.deepEqual(ids(achar("transferir"), "Ações"), ["transferir"]);
});
test("sem texto mostra ações e telas; sem resultado devolve lista vazia", () => {
  assert.deepEqual(achar("  ").map((g) => g.grupo), ["Ações", "Telas"]);
  assert.deepEqual(achar("xyzxyz"), []);
});
test("lista longa mostra o começo e diz quantos ficaram de fora", () => {
  const muitos = Array.from({ length: 20 }, (_, i) => ({ ...lancamentos[0], _id: `m${i}` }));
  const grupo = achar("acai", { transactions: muitos }).find((g) => g.grupo === "Lançamentos");
  assert.equal(grupo.itens.length, 8);
  assert.equal(grupo.resto, 12);
});
