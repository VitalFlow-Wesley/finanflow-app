import test from "node:test";
import assert from "node:assert/strict";
import { passkeyMessage } from "./passkey-message.js";

const named = (name, extra) => Object.assign(new Error("The operation failed"), { name }, extra);

test("cancelar ou não ter digital explica o próximo passo, em português", () => {
  assert.match(passkeyMessage(named("NotAllowedError"), "login"), /ative em Configurações → Segurança/);
  assert.match(passkeyMessage(named("AbortError"), "login"), /ative em Configurações → Segurança/);
  assert.match(passkeyMessage(named("NotAllowedError"), "ativar"), /não foi ativada/);
});
test("aparelho repetido e endereço errado têm mensagem própria", () => {
  assert.match(passkeyMessage(named("InvalidStateError"), "ativar"), /já está ativado/);
  assert.match(passkeyMessage(named("SecurityError"), "login"), /endereço/);
});
test("mensagem do servidor passa como veio; erro técnico do navegador nunca aparece em inglês", () => {
  assert.equal(passkeyMessage(new Error("Senha incorreta."), "ativar"), "Senha incorreta.");
  assert.doesNotMatch(passkeyMessage(named("UnknownError"), "login"), /operation/);
});
