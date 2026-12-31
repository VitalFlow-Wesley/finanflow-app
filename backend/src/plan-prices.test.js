import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Plan, seedAdminDefaults } from "./admin.js";

// Preços dos planos: Plus R$ 9,90 e Premium R$ 19,90. A migração troca só os valores antigos (29,90 e 59,90), uma única vez.
let mongo;
const planos = () => mongoose.connection.collection("plans");
const preco = async (code) => (await planos().findOne({ code })).referencePrice;
// Como em produção: planos gravados antes da migração, sem o marcador.
const gravarAntigos = (plus, premium) => planos().insertMany([
  { code: "FREE", name: "Gratuito", referencePrice: 0, features: ["Contas"], active: true },
  { code: "PLUS", name: "Plus", description: "Texto do administrador", referencePrice: plus, features: ["Contas"], active: false },
  { code: "PREMIUM", name: "Premium", referencePrice: premium, features: ["Contas"], active: true },
]);

before(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Plan.init(); });
beforeEach(() => planos().deleteMany({}));
after(async () => { await mongoose.disconnect(); await mongo?.stop(); });

test("instalação nova já nasce com 9,90 e 19,90", async () => {
  await seedAdminDefaults();
  assert.deepEqual([await preco("FREE"), await preco("PLUS"), await preco("PREMIUM")], [0, 9.9, 19.9]);
});

test("plano antigo de 29,90 e 59,90 vira 9,90 e 19,90, sem mexer no resto", async () => {
  await gravarAntigos(29.9, 59.9);
  await seedAdminDefaults();
  assert.deepEqual([await preco("FREE"), await preco("PLUS"), await preco("PREMIUM")], [0, 9.9, 19.9]);
  const plus = await planos().findOne({ code: "PLUS" });
  assert.equal(plus.description, "Texto do administrador");
  assert.equal(plus.active, false);
  assert.deepEqual(plus.features, ["Contas"]);
  assert.equal(await planos().countDocuments(), 3);
});

test("preço que o administrador mudou não é sobrescrito, e cada plano é tratado sozinho", async () => {
  await gravarAntigos(24.9, 59.9);
  await seedAdminDefaults();
  assert.deepEqual([await preco("PLUS"), await preco("PREMIUM")], [24.9, 19.9]);
});

test("rodar de novo não muda nada", async () => {
  await gravarAntigos(29.9, 49);
  await seedAdminDefaults();
  const antes = await planos().find().sort({ code: 1 }).toArray();
  await seedAdminDefaults();
  const semHora = (lista) => lista.map(({ updatedAt, ...resto }) => resto);
  assert.deepEqual(semHora(await planos().find().sort({ code: 1 }).toArray()), semHora(antes));
});

test("depois da migração, voltar à mão para 29,90 ou 59,90 é respeitado", async () => {
  // Vale para plano migrado, para plano que já tinha preço próprio e para instalação nova.
  for (const preparar of [() => gravarAntigos(29.9, 59.9), () => gravarAntigos(24.9, 49), async () => {}]) {
    await planos().deleteMany({});
    await preparar();
    await seedAdminDefaults();
    await Plan.updateOne({ code: "PLUS" }, { referencePrice: 29.9 });
    await Plan.updateOne({ code: "PREMIUM" }, { referencePrice: 59.9 });
    await seedAdminDefaults();
    assert.deepEqual([await preco("PLUS"), await preco("PREMIUM")], [29.9, 59.9]);
  }
});
