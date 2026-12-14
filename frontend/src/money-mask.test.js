import test from "node:test";
import assert from "node:assert/strict";
import { applyTyping, decimalToParts, digitsToDecimal, formatMasked, onlyDigits } from "./money-mask.js";

// Simula a pessoa digitando um dígito por vez no campo.
function type(keys, options = {}) {
  let state = { text: "", negative: false };
  for (const key of keys) state = applyTyping(state.text + key, options);
  return state;
}
const backspace = (state, options = {}) => applyTyping(state.text.slice(0, -1), options);

test("digitar 1 mostra R$ 0,01; 12 mostra R$ 0,12; 12140 mostra R$ 121,40", () => {
  assert.equal(type("1").text, "R$ 0,01");
  assert.equal(type("12").text, "R$ 0,12");
  assert.equal(type("12140").text, "R$ 121,40");
  assert.equal(type("12140").decimal, "121.40");
});

test("passo a passo, da direita para a esquerda", () => {
  const steps = [];
  let state = { text: "", negative: false };
  for (const key of "12140") { state = applyTyping(state.text + key); steps.push(state.text); }
  assert.deepEqual(steps, ["R$ 0,01", "R$ 0,12", "R$ 1,21", "R$ 12,14", "R$ 121,40"]);
});

test("apagar remove o último dígito e volta o valor do mesmo jeito", () => {
  let state = type("12140");
  const back = [];
  while (state.text) { state = backspace(state); back.push(state.text); }
  assert.deepEqual(back, ["R$ 12,14", "R$ 1,21", "R$ 0,12", "R$ 0,01", ""]);
  assert.equal(backspace(type("1")).decimal, "");
});

test("zeros à esquerda não contam e milhares ganham ponto", () => {
  assert.equal(type("000").text, "");
  assert.equal(type("0012").text, "R$ 0,12");
  assert.equal(type("123456789").text, "R$ 1.234.567,89");
  assert.equal(onlyDigits("R$ 0,05"), "5");
});

test("o valor guardado continua o mesmo número decimal", () => {
  assert.equal(digitsToDecimal("12140"), "121.40");
  assert.equal(Number(type("12140").decimal), 121.4);
  assert.equal(digitsToDecimal("5"), "0.05");
  assert.equal(digitsToDecimal(""), "");
});

test("valor existente (número ou texto) volta formatado para a edição", () => {
  assert.equal(formatMasked(decimalToParts(121.4).digits), "R$ 121,40");
  assert.equal(formatMasked(decimalToParts("1500").digits), "R$ 1.500,00");
  assert.equal(formatMasked(decimalToParts(0.07).digits), "R$ 0,07");
  assert.equal(formatMasked(decimalToParts(0.1 + 0.2).digits), "R$ 0,30"); // sem ruído de ponto flutuante
  assert.deepEqual(decimalToParts(""), { digits: "", negative: false });
  assert.deepEqual(decimalToParts(0), { digits: "", negative: false });
});

test("limite máximo: dígito que estoura o limite é ignorado", () => {
  const max = 1000;
  assert.equal(type("100000", { max }).decimal, "1000.00");
  assert.equal(type("1000001", { max }).decimal, "1000.00");
});

test("saldo negativo: '-' alterna o sinal e os dígitos seguem pela direita", () => {
  const options = { allowNegative: true };
  let state = type("5000", options);
  assert.equal(state.text, "R$ 50,00");
  state = applyTyping(`-${state.text}`, options);
  assert.equal(state.text, "-R$ 50,00");
  assert.equal(state.decimal, "-50.00");
  state = applyTyping(state.text + "7", options);
  assert.equal(state.decimal, "-500.07");
  state = applyTyping(`-${state.text}`, options);
  assert.equal(state.decimal, "500.07");
  assert.equal(decimalToParts("-50").negative, true);
  assert.equal(type("5", { allowNegative: false }).negative, false);
});
