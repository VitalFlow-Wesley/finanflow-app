import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Entrar com a digital ou Face ID (passkey). O "aparelho" abaixo assina de verdade, com chave ES256 própria.
let mongo, server, base, db, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const b64 = (value) => Buffer.from(value).toString("base64url");
const sha = (value) => crypto.createHash("sha256").update(value).digest();

async function request(path, cookie, body, method = body ? "POST" : "GET", from = origin) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: from }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const setCookie = r.headers.get("set-cookie") || "";
  return { status: r.status, body: await r.json().catch(() => null), cookie: setCookie.split(";")[0], maxAge: Number(/Max-Age=(\d+)/i.exec(setCookie)?.[1]) };
}

// CBOR mínimo: inteiros, bytes, texto e mapas, o que o cadastro de uma passkey usa.
function head(major, n) { return n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]); }
function cbor(value) {
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)])]);
}
class Device {
  constructor() { this.id = crypto.randomBytes(32); this.counter = 0; this.keys = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }); }
  authData(rpId, flags, extra = Buffer.alloc(0)) { const count = Buffer.alloc(4); count.writeUInt32BE(this.counter); return Buffer.concat([sha(rpId), Buffer.from([flags]), count, extra]); }
  client(type, challenge, from) { return Buffer.from(JSON.stringify({ type, challenge, origin: from, crossOrigin: false })); }
  create(options, { from = origin, verified = true } = {}) {
    this.userHandle = options.user.id;
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
    const attested = Buffer.concat([Buffer.alloc(16), Buffer.from([0, this.id.length]), this.id, cose]);
    const authData = this.authData(options.rp.id, verified ? 0x45 : 0x41, attested);
    return { id: b64(this.id), rawId: b64(this.id), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64(this.client("webauthn.create", options.challenge, from)), attestationObject: b64(cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]))), transports: ["internal"] } };
  }
  get(options, { from = origin, verified = true, rpId = options.rpId, userHandle = this.userHandle, keys = this.keys } = {}) {
    this.counter += 1;
    const authData = this.authData(rpId, verified ? 0x05 : 0x01), client = this.client("webauthn.get", options.challenge, from);
    const signature = crypto.sign("sha256", Buffer.concat([authData, sha(client)]), keys.privateKey);
    return { id: b64(this.id), rawId: b64(this.id), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64(client), authenticatorData: b64(authData), signature: b64(signature), userHandle } };
  }
}

async function account(email, { verified = true } = {}) {
  const r = await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  if (!verified) await db.collection("users").updateOne({ email }, { $set: { emailVerified: false } }); // conta antiga, de antes da confirmação obrigatória
  return r.cookie;
}
async function enroll(cookie, device = new Device()) {
  const options = await request("/api/me/passkeys/options", cookie, { password });
  assert.equal(options.status, 200, JSON.stringify(options.body));
  const saved = await request("/api/me/passkeys", cookie, { response: device.create(options.body) });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  return { device, item: saved.body.item };
}
const loginOptions = async () => { const r = await request("/api/auth/passkey/options", null, {}); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const enter = (response, extra = {}) => request("/api/auth/passkey/login", null, { response, ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("passkeys")); db = mongoose.connection;
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("passkeys"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "", AUTH_RATE_LIMIT_MAX: "500", CORS_ORIGIN: `${origin},https://outro.example.test`, FRONTEND_URL: origin, WEBAUTHN_RP_ID: "", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (c) => logs += c); server.stderr.on("data", (c) => logs += c);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(ready, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("ativa a digital e entra com ela, sem e-mail nem senha", async () => {
  const cookie = await account("ana@example.test");
  const { device, item } = await enroll(cookie);
  assert.deepEqual(Object.keys(item).sort(), ["createdAt", "id", "lastUsedAt", "name"], "a tela não recebe chave nem identificador do aparelho");
  const options = await loginOptions();
  assert.equal(options.rpId, "localhost"); assert.equal(options.userVerification, "required");
  assert.equal(options.allowCredentials?.length || 0, 0, "não revela quem tem digital");
  const r = await enter(device.get(options));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.user.email, "ana@example.test");
  assert.equal((await request("/api/me", r.cookie)).status, 200);
  assert.ok((await request("/api/me/passkeys", cookie)).body.items[0].lastUsedAt);
});

test("sessão: 8 horas, ou 30 dias com 'Lembrar de mim'", async () => {
  const { device } = await enroll(await account("sessao@example.test"));
  assert.equal((await enter(device.get(await loginOptions()))).maxAge, 8 * 3600);
  assert.equal((await enter(device.get(await loginOptions()), { remember: "true" })).maxAge, 8 * 3600);
  assert.equal((await enter(device.get(await loginOptions()), { remember: true })).maxAge, 30 * 86400);
});

test("o mesmo pedido não vale duas vezes, nem depois de vencido", async () => {
  const { device } = await enroll(await account("replay@example.test"));
  const options = await loginOptions(), response = device.get(options);
  assert.equal((await enter(response)).status, 200);
  assert.equal((await enter(response)).status, 401);
  assert.equal((await enter(device.get(options))).status, 401);
  const late = await loginOptions();
  await db.collection("passkeychallenges").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await enter(device.get(late))).status, 401);
});

test("recusa assinatura de outra chave, outro site, sem biometria e de outra pessoa", async () => {
  const { device } = await enroll(await account("forja@example.test"));
  const bad = { "chave errada": { keys: new Device().keys }, "site falso": { from: "https://falso.example" }, "origem aceita na API, mas fora do domínio da digital": { from: "https://outro.example.test" }, "outro domínio": { rpId: "falso.example" }, "sem biometria": { verified: false }, "outra pessoa": { userHandle: b64(crypto.randomBytes(12)) } };
  for (const [name, change] of Object.entries(bad)) {
    const r = await enter(device.get(await loginOptions(), change));
    assert.equal(r.status, 401, name); assert.equal(r.cookie, "", name);
  }
  const ghost = new Device(); ghost.userHandle = device.userHandle;
  assert.equal((await enter(ghost.get(await loginOptions()))).status, 401, "aparelho não cadastrado");
  assert.equal((await enter(device.get(await loginOptions()))).status, 200, "a digital certa continua valendo");
});

test("corpo malformado é recusado sem erro 500", async () => {
  for (const response of [undefined, null, "x", {}, { id: { ne: null }, response: {} }, { id: "a", response: { clientDataJSON: { gt: "" } } }, { id: "a", response: { clientDataJSON: "bnVsbA" } }]) assert.equal((await enter(response)).status, 401, JSON.stringify(response));
});

test("contador que volta atrás (cópia da chave) é recusado", async () => {
  const { device } = await enroll(await account("copia@example.test"));
  device.counter = 9; assert.equal((await enter(device.get(await loginOptions()))).status, 200);
  device.counter = 2; assert.equal((await enter(device.get(await loginOptions()))).status, 401);
});

test("ativar exige sessão, e-mail confirmado e a senha certa", async () => {
  assert.equal((await request("/api/me/passkeys/options", null, { password })).status, 401);
  const cookie = await account("ativar@example.test", { verified: false });
  assert.equal((await request("/api/me/passkeys/options", cookie, { password })).body.code, "PASSKEY_EMAIL_UNVERIFIED");
  await db.collection("users").updateOne({ email: "ativar@example.test" }, { $set: { emailVerified: true } });
  for (const wrong of ["", "errada-errada-1", { ne: "" }, null]) assert.equal((await request("/api/me/passkeys/options", cookie, { password: wrong })).status, 403);
  assert.equal((await request("/api/me/passkeys/options", cookie, { password })).status, 200);
});

test("conta com senha: quem acabou de entrar ativa sem repetir a senha; depois de 15 minutos ela é pedida", async () => {
  const cookie = await account("recente@example.test");
  assert.equal((await request("/api/me/passkeys/options", cookie, {})).status, 200);
  const user = await db.collection("users").findOne({ email: "recente@example.test" });
  await db.collection("sessions").updateMany({ userId: user._id }, { $set: { createdAt: new Date(Date.now() - 16 * 60000) } });
  const late = await request("/api/me/passkeys/options", cookie, {});
  assert.equal(late.status, 403); assert.equal(late.body.code, "PASSKEY_PASSWORD_REQUIRED");
  assert.equal((await db.collection("users").findOne({ _id: user._id })).failedLoginAttempts || 0, 0, "não digitar a senha não conta como senha errada");
  assert.equal((await request("/api/me/passkeys/options", cookie, { password })).status, 200);
});

test("entrar com a digital diz qual foi usada, para o aparelho não perguntar de novo", async () => {
  const { device, item } = await enroll(await account("qual@example.test"));
  assert.equal((await enter(device.get(await loginOptions()))).body.passkeyId, item.id);
});

test("conta só do Google: ativa se entrou há menos de 15 minutos", async () => {
  const cookie = await account("google@example.test");
  const user = await db.collection("users").findOneAndUpdate({ email: "google@example.test" }, { $set: { googleId: "g-1" }, $unset: { passwordHash: 1 } });
  assert.equal((await request("/api/me/passkeys/options", cookie, {})).status, 200);
  await db.collection("sessions").updateMany({ userId: user._id }, { $set: { createdAt: new Date(Date.now() - 16 * 60000) } });
  const late = await request("/api/me/passkeys/options", cookie, {});
  assert.equal(late.status, 403); assert.equal(late.body.code, "PASSKEY_NEEDS_RECENT_LOGIN");
});

test("cadastro recusa site falso, falta de biometria e pedido de outra sessão", async () => {
  const cookie = await account("cad@example.test"), other = await account("cad2@example.test");
  for (const change of [{ from: "https://falso.example" }, { verified: false }]) {
    const { body } = await request("/api/me/passkeys/options", cookie, { password });
    assert.equal((await request("/api/me/passkeys", cookie, { response: new Device().create(body, change) })).status, 400);
  }
  const { body } = await request("/api/me/passkeys/options", cookie, { password });
  assert.equal((await request("/api/me/passkeys", other, { response: new Device().create(body) })).status, 400);
  assert.equal((await request("/api/me/passkeys", cookie, { response: { id: { $ne: 1 } } })).status, 400);
  assert.equal(await db.collection("passkeys").countDocuments({ name: { $exists: true }, userId: (await db.collection("users").findOne({ email: "cad@example.test" }))._id }), 0);
});

test("remover: só a própria digital, e ela para de funcionar na hora", async () => {
  const cookie = await account("dona@example.test"), stranger = await account("curioso@example.test");
  const { device, item } = await enroll(cookie);
  assert.equal((await request(`/api/me/passkeys/${item.id}`, stranger, null, "DELETE")).status, 404);
  assert.equal((await request("/api/me/passkeys/nao-e-id", cookie, null, "DELETE")).status, 404);
  assert.equal((await enter(device.get(await loginOptions()))).status, 200);
  assert.equal((await request(`/api/me/passkeys/${item.id}`, cookie, null, "DELETE")).status, 200);
  assert.equal((await enter(device.get(await loginOptions()))).status, 401);
});

test("segundo fator continua sendo pedido; conta bloqueada não entra", async () => {
  const { device } = await enroll(await account("mfa@example.test"));
  await db.collection("users").updateOne({ email: "mfa@example.test" }, { $set: { mfaEnabled: true } });
  const r = await enter(device.get(await loginOptions()));
  assert.equal(r.body.user.mfaRequired, true);
  assert.equal((await request("/api/spaces", r.cookie)).body.code, "MFA_REQUIRED");
  await db.collection("users").updateOne({ email: "mfa@example.test" }, { $set: { accessStatus: "blocked" } });
  assert.equal((await enter(device.get(await loginOptions()))).status, 403);
});

test("redefinir a senha por e-mail remove as digitais", async () => {
  const { device } = await enroll(await account("reset@example.test"));
  const token = "token-de-teste";
  await db.collection("users").updateOne({ email: "reset@example.test" }, { $set: { passwordResetTokenHash: sha(token).toString("hex"), passwordResetExpiresAt: new Date(Date.now() + 60000) } });
  assert.equal((await request("/api/auth/reset-password", null, { token, password: "Outra-senha-nova-1" })).status, 200);
  assert.equal((await enter(device.get(await loginOptions()))).status, 401);
});

test("apagar a conta apaga as digitais", async () => {
  const cookie = await account("tchau@example.test");
  await enroll(cookie);
  const { _id } = await db.collection("users").findOne({ email: "tchau@example.test" });
  assert.equal(await db.collection("passkeys").countDocuments({ userId: _id }), 1);
  assert.equal((await request("/api/me", cookie, { password }, "DELETE")).status, 200);
  assert.equal(await db.collection("passkeys").countDocuments({ userId: _id }), 0);
});
