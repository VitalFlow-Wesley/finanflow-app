import { test } from "node:test";
import assert from "node:assert/strict";
import { exigirPlano, planoEfetivo, recursosDe, recusaDePlano } from "./planos.js";

const agora = new Date("2026-12-31T12:00:00Z"), depois = new Date("2027-01-10T12:00:00Z"), antes = new Date("2026-12-20T12:00:00Z");
const plano = (user, admins) => planoEfetivo(user, admins, agora);

test("tabela aprovada: gratuito sem nada pago, Plus sem o suporte prioritário, Premium com tudo", () => {
  const plus = { relatorios: true, planejamento: true, assistente: true, extrato: true, multiconta: true, cartoes: true, suporte: false };
  assert.deepEqual(recursosDe({ planCode: "FREE" }), Object.fromEntries(Object.keys(plus).map((nome) => [nome, false])));
  assert.deepEqual(recursosDe({ planCode: "PLUS" }), plus);
  assert.deepEqual(recursosDe({ planCode: "PREMIUM" }), { ...plus, suporte: true });
});

test("administrador e teste vigente não têm trava, qualquer que seja o plano gravado", () => {
  assert.equal(plano({ planCode: "FREE", role: "ADMIN" }), "PREMIUM");
  assert.equal(plano({ planCode: "FREE", email: "Dono@example.test" }, new Set(["dono@example.test"])), "PREMIUM");
  assert.equal(plano({ planCode: "FREE", accessStatus: "trial", trialStatus: "ACTIVE", trialEndsAt: depois }), "PREMIUM");
});

test("teste vencido volta ao gratuito; cortesia e assinatura valem pelo plano concedido", () => {
  assert.equal(plano({ planCode: "PREMIUM", accessStatus: "trial", trialStatus: "ACTIVE", trialEndsAt: antes }), "FREE");
  assert.equal(plano({ planCode: "PREMIUM", accessStatus: "active", trialStatus: "ACTIVE", trialEndsAt: antes }), "FREE");
  assert.equal(plano({ planCode: "PLUS", accessStatus: "active", accessOrigin: "COURTESY", trialStatus: "CONVERTED" }), "PLUS");
  assert.equal(plano({ planCode: "PREMIUM", accessStatus: "active", accessOrigin: "SUBSCRIPTION", trialStatus: "ACTIVE", trialEndsAt: antes }), "PREMIUM");
  for (const user of [undefined, {}, { planCode: "OUTRO" }]) assert.equal(plano(user), "FREE");
});

test("a recusa diz o que está travado e onde libera; excluir o que é seu continua aberto", () => {
  assert.deepEqual(recusaDePlano("extrato"), { code: "PLAN_REQUIRED", recurso: "extrato", planoMinimo: "PLUS", message: "Importar extrato: disponível nos planos Plus e Premium." });
  assert.match(recusaDePlano("suporte").message, /no plano Premium/);
  const pedir = (method, user) => { let saida = "passou"; exigirPlano("planejamento")({ method, user }, { status: (codigo) => ({ json: (corpo) => { saida = [codigo, corpo.code]; } }) }, () => undefined); return saida; };
  assert.deepEqual(pedir("POST", { planCode: "FREE" }), [403, "PLAN_REQUIRED"]);
  assert.equal(pedir("DELETE", { planCode: "FREE" }), "passou");
  assert.equal(pedir("POST", { planCode: "PLUS" }), "passou");
});
