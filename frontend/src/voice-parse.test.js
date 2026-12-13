import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpoken } from "./voice-parse.js";

const categories = {
  despesa: ["Alimentação", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Assinaturas", "Compras", "Serviços", "Impostos", "Pets", "Família", "Outras despesas"],
  receita: ["Salário", "Renda extra", "Benefícios", "Investimentos", "Reembolso", "Presente", "Outras receitas"],
};
const ctx = { today: "2026-12-12", categories, defaultAccountId: "conta-1" };

test("gastei 45 reais na farmácia -> despesa de 45, Saúde, descrição Farmácia, hoje, conta padrão", () => {
  const r = parseSpoken("gastei 45 reais na farmácia", ctx);
  assert.deepEqual([r.type, r.amount, r.category, r.description, r.date, r.accountId], ["despesa", 45, "Saúde", "Farmácia", "2026-12-12", "conta-1"]);
});

test("valor com centavos: R$ 45,90 e 45,90 reais", () => {
  assert.equal(parseSpoken("paguei R$ 45,90 no mercado", ctx).amount, 45.9);
  assert.equal(parseSpoken("comprei remédio por 45,90 reais", ctx).amount, 45.9);
  assert.equal(parseSpoken("gastei R$45,90 na farmácia", ctx).amount, 45.9);
  assert.equal(parseSpoken("gastei 1.234,56 reais no mercado", ctx).amount, 1234.56);
});

test("valor por extenso simples", () => {
  assert.equal(parseSpoken("gastei quarenta e cinco reais na farmácia", ctx).amount, 45);
  assert.equal(parseSpoken("paguei cem reais de luz", ctx).amount, 100);
  assert.equal(parseSpoken("paguei duzentos e cinquenta reais de internet", ctx).amount, 250);
  assert.equal(parseSpoken("gastei dois mil e quinhentos reais no aluguel", ctx).amount, 2500);
  assert.equal(parseSpoken("gastei vinte reais e cinquenta centavos no lanche", ctx).amount, 20.5);
});

test("receita x despesa pelo verbo", () => {
  const receita = parseSpoken("recebi 1200 reais de salário", ctx);
  assert.deepEqual([receita.type, receita.amount, receita.category], ["receita", 1200, "Salário"]);
  assert.equal(parseSpoken("ganhei 50 reais de presente", ctx).type, "receita");
  assert.equal(parseSpoken("entrou 300 reais de freela", ctx).category, "Renda extra");
  assert.equal(parseSpoken("comprei pão por 8 reais", ctx).type, "despesa");
});

test("ontem, anteontem, amanhã e hoje", () => {
  assert.equal(parseSpoken("gastei 30 reais ontem no lanche", ctx).date, "2026-12-11");
  assert.equal(parseSpoken("gastei 30 reais anteontem no lanche", ctx).date, "2026-12-10");
  assert.equal(parseSpoken("vou pagar 30 reais amanhã de luz", ctx).date, "2026-12-13");
  assert.equal(parseSpoken("gastei 30 reais hoje no lanche", ctx).date, "2026-12-12");
  assert.equal(parseSpoken("gastei 30 reais ontem", { ...ctx, today: "2026-01-01" }).date, "2025-12-31");
});

test("categorias por palavra-chave, usando só as que o app tem", () => {
  assert.equal(parseSpoken("gastei 20 reais de gasolina", ctx).category, "Transporte");
  assert.equal(parseSpoken("gastei 30 no ifood", ctx).category, "Alimentação");
  assert.equal(parseSpoken("paguei 90 reais de internet", ctx).category, "Moradia");
  assert.equal(parseSpoken("gastei 60 no supermercado", ctx).category, "Alimentação");
  // se a pessoa tem "Mercado" e "Casa/Contas" como categorias, elas valem primeiro
  const custom = { ...ctx, categories: { ...categories, despesa: [...categories.despesa, "Mercado", "Casa/Contas"] } };
  assert.equal(parseSpoken("gastei 60 no supermercado", custom).category, "Mercado");
  assert.equal(parseSpoken("paguei 90 reais de luz", custom).category, "Casa/Contas");
});

test("categoria desconhecida cai para conferência manual (vazia), sem inventar", () => {
  const r = parseSpoken("gastei 15 reais com o Zé", ctx);
  assert.equal(r.category, "");
  assert.equal(r.recognized.category, false);
  assert.equal(r.amount, 15);
  assert.equal(r.description, "Zé");
});

test("sem valor reconhecido: amount nulo para a pessoa digitar", () => {
  const r = parseSpoken("gastei na farmácia", ctx);
  assert.equal(r.amount, null);
  assert.equal(r.recognized.amount, false);
  assert.equal(r.description, "Farmácia");
});

test("descrição não inventa detalhe: só o que foi dito, sem verbo, valor ou data", () => {
  assert.equal(parseSpoken("gastei 45 reais na farmácia ontem", ctx).description, "Farmácia");
  assert.equal(parseSpoken("paguei R$ 120,50 da conta de luz", ctx).description, "Conta de luz");
  assert.equal(parseSpoken("gastei 45", ctx).description, "");
});

test("preferência local sobrescreve categoria e conta para a mesma palavra", () => {
  const prefs = { farmacia: { category: "Família", accountId: "conta-9" } };
  const r = parseSpoken("gastei 45 reais na farmácia", { ...ctx, prefs });
  assert.deepEqual([r.category, r.accountId], ["Família", "conta-9"]);
  // categoria preferida que não existe mais é ignorada
  const stale = parseSpoken("gastei 45 reais na farmácia", { ...ctx, prefs: { farmacia: { category: "Inexistente", accountId: "" } } });
  assert.equal(stale.category, "Saúde");
});
