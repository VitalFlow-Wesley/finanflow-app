import test from "node:test";
import assert from "node:assert/strict";
import { formatBRL, formatBRLNegative } from "./brl.js";
const norm = (text) => text.replace(/\u00a0/g, " ");
test("negativo: menos depois do cifrão, colado no número", () => {
  assert.equal(norm(formatBRL(-35.49)), "R$ -35,49");
  assert.equal(norm(formatBRL(-1234.5)), "R$ -1.234,50");
  assert.equal(norm(formatBRLNegative(100)), "R$ -100,00");
});
test("positivo e zero não mudam", () => {
  assert.equal(norm(formatBRL(35.49)), "R$ 35,49");
  assert.equal(norm(formatBRL(0)), "R$ 0,00");
  assert.equal(norm(formatBRL(-0.001)), "R$ 0,00", "arredondado a zero não ganha sinal");
  assert.equal(norm(formatBRL(undefined)), "R$ 0,00");
});
