import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { authFailure } from "./auth-errors.js";
test("token inválido ou vencido continua sendo 401", () => {
  for (const make of [() => jwt.verify("lixo", "k"), () => jwt.verify(jwt.sign({ a: 1 }, "k", { expiresIn: -10 }), "k")]) {
    try { make(); assert.fail("deveria falhar"); } catch (error) { assert.equal(authFailure(error).status, 401); }
  }
});
test("erro de banco ou interno não vira 401 (não derruba a sessão)", () => {
  for (const error of [new Error("connection timed out"), Object.assign(new Error("x"), { name: "MongoNetworkError" }), new TypeError("undefined"), null]) {
    const out = authFailure(error);
    assert.equal(out.status, 503);
    assert.match(out.message, /Tente de novo/);
  }
});
