import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKey, hashKey, looksLikeKey, normalizePermissions, hasPermission, createKeyLimiter, dueItems, KEY_PERMISSIONS } from "./assistant-key.js";

test("a chave gerada tem formato próprio, é aleatória e o hash não revela a chave", () => {
  const a = generateKey(), b = generateKey();
  assert.ok(looksLikeKey(a.key));
  assert.notEqual(a.key, b.key);
  assert.equal(a.hash, hashKey(a.key));
  assert.ok(!a.hash.includes(a.key.slice(4)));
  assert.ok(!a.hint.includes(a.key.slice(8, -8)), "a dica não mostra a chave inteira");
});
test("looksLikeKey recusa lixo e tokens de sessão", () => {
  for (const value of [undefined, "", "abc", "ffk_123", "eyJhbGciOi.x.y", `ffk_${"z".repeat(48)}`]) assert.equal(looksLikeKey(value), false);
});
test("permissões: só as conhecidas, sem repetição, ao menos uma", () => {
  assert.deepEqual(normalizePermissions(["read", "read", "create"]), ["read", "create"]);
  for (const bad of [[], ["admin"], ["read", "delete_account"], "read", null, undefined]) assert.equal(normalizePermissions(bad), null);
  assert.deepEqual(Object.keys(KEY_PERMISSIONS), ["read", "create", "edit_own", "delete_own", "import_batch"]);
  assert.equal(hasPermission({ permissions: ["read"] }, "create"), false);
  assert.equal(hasPermission({ permissions: ["read"] }, "read"), true);
});
test("limite por minuto é por chave e libera depois de 60 segundos", () => {
  let now = 0;
  const over = createKeyLimiter(() => now, 3);
  assert.deepEqual([over("k1"), over("k1"), over("k1"), over("k1")], [false, false, false, true]);
  assert.equal(over("k2"), false);
  now = 61_000;
  assert.equal(over("k1"), false);
});
test("vencimentos: só pendentes de despesa/dívida dentro da janela, atrasados marcados", () => {
  const items = [
    { _id: 1, type: "despesa", status: "pendente", date: "2026-12-10", amount: 10, description: "Atrasada" },
    { _id: 2, type: "divida", status: "pendente", date: "2026-12-20", amount: 99.999, description: "Cartão" },
    { _id: 3, type: "despesa", status: "pago", date: "2026-12-14", amount: 5, description: "Paga" },
    { _id: 4, type: "receita", status: "pendente", date: "2026-12-14", amount: 5, description: "Receita" },
    { _id: 5, type: "despesa", status: "pendente", date: "2027-03-01", amount: 5, description: "Longe" }
  ];
  const result = dueItems(items, "2026-12-13", 30);
  assert.deepEqual(result.map((item) => [item.descricao, item.atrasado]), [["Atrasada", true], ["Cartão", false]]);
  assert.equal(result[1].valor, 100);
});

import { expiryFrom, keyState, createFailureLimiter, KEY_VALID_DAYS } from "./assistant-key.js";
test("validade: 90 dias, aviso nos últimos 7, vencida e revogada", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const created = expiryFrom(now);
  assert.equal(Math.round((created - now) / 86_400_000), KEY_VALID_DAYS);
  assert.equal(keyState({ expiresAt: created }, now), "ativa");
  assert.equal(keyState({ expiresAt: new Date(now.getTime() + 7 * 86_400_000) }, now), "vencendo");
  assert.equal(keyState({ expiresAt: new Date(now.getTime() + 8 * 86_400_000) }, now), "ativa");
  assert.equal(keyState({ expiresAt: new Date(now.getTime() - 1000) }, now), "vencida");
  assert.equal(keyState({ expiresAt: created, revokedAt: now }, now), "revogada");
});
test("bloqueio por IP: só falhas contam, bloqueia no teto e libera depois de 60s", () => {
  let now = 0;
  const limiter = createFailureLimiter(() => now, 3);
  assert.equal(limiter.isBlocked("1.1.1.1"), false);
  assert.deepEqual(limiter.recordFailure("1.1.1.1"), { count: 1, justBlocked: false });
  limiter.recordFailure("1.1.1.1");
  assert.deepEqual(limiter.recordFailure("1.1.1.1"), { count: 3, justBlocked: true });
  assert.equal(limiter.isBlocked("1.1.1.1"), true);
  assert.equal(limiter.isBlocked("2.2.2.2"), false, "outro IP segue normal");
  now = 61_000;
  assert.equal(limiter.isBlocked("1.1.1.1"), false);
});
