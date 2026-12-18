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

// Causa provada da voz não funcionar no celular com a permissão concedida: a página era servida com
// "Permissions-Policy: microphone=()", que bloqueia o microfone (getUserMedia e SpeechRecognition dão not-allowed).
test("a página libera o microfone para ela mesma (Permissions-Policy)", async () => {
  const { readFile } = await import("node:fs/promises");
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  const policy = config.headers.flatMap((rule) => rule.headers).find((header) => header.key === "Permissions-Policy").value;
  assert.match(policy, /microphone=\(self\)/);
  assert.doesNotMatch(policy, /microphone=\(\)/);
});
test("voiceSupported: só com reconhecimento de voz e microfone liberado pela política da página", async () => {
  const { voiceSupported } = await import("./voice-access.js");
  const liberado = { featurePolicy: { allowsFeature: () => true } };
  assert.equal(voiceSupported({ webkitSpeechRecognition() {} }, liberado), true);
  assert.equal(voiceSupported({ SpeechRecognition() {} }, liberado), true);
  assert.equal(voiceSupported({}, liberado), false);
  assert.equal(voiceSupported({ SpeechRecognition() {} }, { featurePolicy: { allowsFeature: () => false } }), false);
  assert.equal(voiceSupported({ SpeechRecognition() {} }, {}), true);
});
