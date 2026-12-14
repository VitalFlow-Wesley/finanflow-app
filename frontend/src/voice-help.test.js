import test from "node:test";
import assert from "node:assert/strict";
import { detectDevice, defaultGuide, HELP_STEPS, APP_STEPS, MODES, defaultMode, isInstalledApp, readMicPermission } from "./voice-help.js";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1";

test("detecta Android e iPhone", () => {
  assert.equal(detectDevice(ANDROID), "android");
  assert.equal(detectDevice(IPHONE), "ios");
  assert.equal(detectDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/126"), "outro");
});
test("dentro de WhatsApp/Instagram/Facebook avisa para abrir no navegador", () => {
  assert.equal(detectDevice(`${ANDROID} Instagram 330.0`), "inapp");
  assert.equal(detectDevice(`${IPHONE} [FBAN/FBIOS;FBAV/450.0]`), "inapp");
  assert.equal(detectDevice(`${ANDROID} WhatsApp/2.24`), "inapp");
});
test("guia padrão: iPhone usa o do Safari, o resto o do Android", () => {
  assert.equal(defaultGuide("ios"), "ios");
  assert.equal(defaultGuide("android"), "android");
  assert.equal(defaultGuide("inapp"), "android");
});
test("passos seguem a ordem pedida", () => {
  assert.match(HELP_STEPS.android[0], /cadeado/);
  assert.match(HELP_STEPS.android[1], /Permissões/);
  assert.match(HELP_STEPS.android[2], /Microfone/);
  assert.match(HELP_STEPS.android[3], /Permitir/);
  assert.match(HELP_STEPS.android[4], /Já liberei, tentar de novo/);
  assert.match(HELP_STEPS.ios[0], /aA/);
  assert.match(HELP_STEPS.ios[1], /Ajustes do site/);
  assert.match(HELP_STEPS.ios[3], /Permitir/);
});
test("leitura da permissão: sem API ou com erro devolve null; com API devolve o estado", async () => {
  assert.equal(await readMicPermission({}), null);
  assert.equal(await readMicPermission({ permissions: { query: async () => { throw new TypeError("x"); } } }), null);
  assert.equal(await readMicPermission({ permissions: { query: async () => ({ state: "granted" }) } }), "granted");
});

test("duas abas: No navegador e No aplicativo", () => assert.deepEqual(MODES.map((mode) => mode.label), ["No navegador", "No aplicativo"]));
test("passos do aplicativo seguem a ordem pedida", () => {
  const joined = APP_STEPS.join(" | ");
  const order = ["Ajustes do celular", "Aplicativos", "Chrome", "Permissões", "Microfone", "Permitir", "Já liberei, tentar de novo"].map((word) => joined.indexOf(word));
  assert.ok(order.every((pos, i) => pos >= 0 && (i === 0 || pos > order[i - 1])), `ordem: ${order}`);
  assert.match(APP_STEPS[2], /FinanFlow/);
  assert.ok(!APP_STEPS.some((step) => /cadeado/i.test(step)), "sem cadeado no aplicativo");
});
test("app instalado abre na aba No aplicativo; no navegador, na aba No navegador", () => {
  assert.equal(isInstalledApp({ matchMedia: (q) => ({ matches: q.includes("standalone") }) }), true);
  assert.equal(isInstalledApp({ navigator: { standalone: true }, matchMedia: () => ({ matches: false }) }), true);
  assert.equal(defaultMode({ matchMedia: () => ({ matches: false }) }), "browser");
  assert.equal(defaultMode({ matchMedia: (q) => ({ matches: q.includes("standalone") }) }), "app");
  assert.equal(defaultMode(null), "browser");
});
