import test from "node:test";
import assert from "node:assert/strict";
import { buildAssistantInstructions } from "./assistant-instructions.js";

const KEY = "ffk_0123456789abcdef0123456789abcdef0123456789abcdef";
test("texto traz endereço base, Bearer, cofre, endpoints e regras", () => {
  const text = buildAssistantInstructions({ baseUrl: "https://app.exemplo.com/", permissions: ["read", "create", "edit_own", "import_batch"] });
  assert.match(text, /https:\/\/app\.exemplo\.com\/api\/assistant-api\/v1\n/);
  assert.match(text, /Authorization: Bearer <MINHA_CHAVE_FINANFLOW>/);
  assert.match(text, /cofre seguro/);
  for (const part of ["GET", "POST /transactions", "PATCH /transactions/:id", "/transactions/batch", "Nunca apague", "Nunca troque senha", "outro usuário", "Gastei 35", "Como estou"]) assert.ok(text.includes(part), part);
});
test("a chave nunca entra no texto, nem por engano", () => {
  const text = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read"], key: KEY, apiKey: KEY });
  assert.equal(text.includes(KEY), false);
  assert.equal(/ffk_[0-9a-f]{10}/.test(text), false);
});
test("só descreve a escrita que a chave permite", () => {
  const readOnly = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read"] });
  assert.equal(readOnly.includes("POST /transactions"), false);
  assert.match(readOnly, /não pode lançar/);
  const couple = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read"], scope: "couple" });
  assert.match(couple, /espaço de casal/);
});
test("com permissão de excluir, descreve o DELETE e a lixeira", () => {
  const text = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read", "create", "delete_own"] });
  assert.match(text, /DELETE \/transactions\/:id/);
  assert.match(text, /lixeira/);
  assert.match(text, /inclusive os que eu criei/);
  assert.match(text, /serie=true/);
  assert.doesNotMatch(text, /criado por você|você mesmo criou/);
  assert.equal(text.includes("Nunca apague lançamento"), false);
});
test("saldo inicial da conta só aparece para chave que edita", () => {
  const editor = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read", "edit_own"] });
  assert.match(editor, /PATCH \/accounts\/:id/);
  assert.match(editor, /initialBalance/);
  const other = buildAssistantInstructions({ baseUrl: "https://x.test", permissions: ["read", "create", "delete_own", "import_batch"] });
  assert.doesNotMatch(other, /PATCH \/accounts|initialBalance/);
});
