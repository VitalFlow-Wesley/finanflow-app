import test from "node:test";
import assert from "node:assert/strict";
import { criaControle, ATRASO_MS, MINIMO_MS } from "./carregamento.js";

function cena(opc = {}) {
  let t = 0;
  const eventos = [];
  const c = criaControle({ ...opc, agora: () => t, onChange: (v) => eventos.push(v) });
  return { c, eventos, passa(ms) { for (let i = 0; i < ms; i++) { t += 1; mock.timers.tick(1); } } };
}
import { mock } from "node:test";

test("carrega rápido (menos de 1 s): nada aparece, nem esqueleto nem spinner", (ctx) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); passa(ATRASO_MS - 1); assert.equal(c.visivel(), false);
  c.set(false); passa(5000);
  assert.deepEqual(eventos, []);
  mock.timers.reset();
});

test("passou do atraso: aparece uma vez", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); passa(ATRASO_MS); assert.equal(c.visivel(), true);
  c.set(true); passa(3000);
  assert.deepEqual(eventos, [true]);
  mock.timers.reset();
});

test("depois de aparecer, fica um mínimo e não pisca de volta", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); passa(ATRASO_MS);
  passa(100); c.set(false);
  assert.equal(c.visivel(), true, "ainda visível: não some no meio de um piscar");
  passa(MINIMO_MS - 101); assert.equal(c.visivel(), true);
  passa(2); assert.equal(c.visivel(), false);
  assert.deepEqual(eventos, [true, false]);
  mock.timers.reset();
});

test("voltou a carregar durante o mínimo: continua visível, sem sumir e reaparecer", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); passa(ATRASO_MS);
  c.set(false); passa(100); c.set(true); passa(5000);
  assert.equal(c.visivel(), true);
  assert.deepEqual(eventos, [true]);
  mock.timers.reset();
});

test("terminou depois do mínimo: some na hora; nova espera recomeça o atraso", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); passa(ATRASO_MS + MINIMO_MS + 10);
  c.set(false); assert.equal(c.visivel(), false);
  c.set(true); passa(ATRASO_MS - 1); assert.equal(c.visivel(), false);
  passa(1); assert.equal(c.visivel(), true);
  assert.deepEqual(eventos, [true, false, true]);
  mock.timers.reset();
});

test("fim() cancela o que estava marcado", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { c, eventos, passa } = cena();
  c.set(true); c.fim(); passa(5000);
  assert.deepEqual(eventos, []);
  mock.timers.reset();
});
