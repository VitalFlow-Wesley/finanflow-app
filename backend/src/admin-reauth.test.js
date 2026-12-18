import { test } from "node:test";
import assert from "node:assert/strict";
import { googleConfirmationFailure } from "./admin-reauth.js";

const now = Date.UTC(2026, 11, 18, 12, 0, 0), sec = now / 1000;
const user = { googleId: "g-123" };
const ok = { sub: "g-123", email_verified: true, auth_time: sec - 20, iat: sec - 10 };

test("confirmação pelo Google: conta certa, e-mail verificado e autenticação recente passam", () => {
  assert.equal(googleConfirmationFailure(ok, user, now), "");
  assert.equal(googleConfirmationFailure({ ...ok, auth_time: undefined }, user, now), "", "sem auth_time vale a emissão recente do token");
});

test("confirmação pelo Google: outra conta Google, e-mail não verificado ou sem vínculo são recusados", () => {
  assert.match(googleConfirmationFailure({ ...ok, sub: "g-999" }, user, now), /não é a que está ligada/);
  assert.match(googleConfirmationFailure({ ...ok, email_verified: false }, user, now), /Confirme seu e-mail/);
  assert.match(googleConfirmationFailure(ok, {}, now), /não é a que está ligada/);
  assert.match(googleConfirmationFailure(null, user, now), /Confirme seu e-mail/);
});

test("confirmação pelo Google: login antigo ou carimbo no futuro não vale", () => {
  assert.match(googleConfirmationFailure({ ...ok, auth_time: sec - 3600 }, user, now), /Entre no Google de novo/);
  assert.match(googleConfirmationFailure({ ...ok, auth_time: undefined, iat: sec - 3600 }, user, now), /Entre no Google de novo/);
  assert.match(googleConfirmationFailure({ ...ok, auth_time: sec + 3600 }, user, now), /Entre no Google de novo/);
  assert.match(googleConfirmationFailure({ sub: "g-123", email_verified: true }, user, now), /Entre no Google de novo/);
});
