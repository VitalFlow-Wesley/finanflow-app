import test from "node:test";
import assert from "node:assert/strict";
import { assistantCanAdd } from "./voice-access.js";

const future = new Date(Date.now() + 86_400_000).toISOString();
test("autorizada com permissão de criar", () => assert.equal(assistantCanAdd([{ permissions: ["read", "create"], state: "ativa", expiresAt: future }]), true));
test("sem permissão de criar fica escondida", () => assert.equal(assistantCanAdd([{ permissions: ["read"], state: "ativa", expiresAt: future }]), false));
test("chave revogada ou vencida não vale", () => {
  assert.equal(assistantCanAdd([{ permissions: ["create"], revokedAt: new Date().toISOString() }]), false);
  assert.equal(assistantCanAdd([{ permissions: ["create"], state: "vencida" }]), false);
  assert.equal(assistantCanAdd([{ permissions: ["create"], expiresAt: new Date(Date.now() - 1000).toISOString() }]), false);
});
test("sem chaves", () => { assert.equal(assistantCanAdd([]), false); assert.equal(assistantCanAdd(undefined), false); });
