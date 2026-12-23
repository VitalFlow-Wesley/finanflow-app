import test from "node:test";
import assert from "node:assert/strict";
import { metaAtiva } from "./meta-ativa.js";

const meta = (extra) => ({ type: "meta", description: "Viagem", amount: 340, goalTarget: 500, createdAt: "2026-12-01", ...extra });

test("sem meta ativa o cartão não aparece", () => {
  assert.equal(metaAtiva([]), null);
  assert.equal(metaAtiva([{ type: "despesa", amount: 10, goalTarget: 500 }]), null);
  assert.equal(metaAtiva([meta({ goalTarget: undefined })]), null);
  assert.equal(metaAtiva([meta({ amount: 500 })]), null);
});

test("usa os valores reais da meta", () => {
  assert.deepEqual(metaAtiva([meta()]), { nome: "Viagem", guardado: 340, alvo: 500, pct: 68 });
  assert.equal(metaAtiva([meta({ amount: 499.99 })]).pct, 99);
});

test("com várias metas vale a ativa criada por último", () => {
  assert.equal(metaAtiva([meta(), meta({ description: "Casa", createdAt: "2026-12-10" }), meta({ description: "Feita", amount: 900, createdAt: "2026-12-20" })]).nome, "Casa");
});
