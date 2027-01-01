import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Confirmação da Administração pelo Google: servidor com Google "configurado" (valores de teste; nenhuma chamada real ao Google no caminho feliz do vínculo).
let mongo, server, base, users, sessions, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!", sha = (v) => createHash("sha256").update(v).digest("hex");
async function request(path, cookie, body, method = body ? "POST" : "GET", redirect = "follow") {
  const r = await fetch(base + path, { method, redirect, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: (r.headers.get("set-cookie") || "").split(";")[0], location: r.headers.get("location") || "" };
}
const login = (email, remember = true) => request("/api/auth/login", null, { email, password, remember });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("admingoogle"));
  users = mongoose.connection.collection("users"); sessions = mongoose.connection.collection("sessions");
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, ...correio.env, PORT: String(port), MONGODB_URI: mongo.getUri("admingoogle"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "gadmin@example.test,padmin@example.test", CORS_ORIGIN: origin, FRONTEND_URL: "https://app.example.test", NODE_ENV: "development", AUTH_RATE_LIMIT_MAX: "1000", GOOGLE_CLIENT_ID: "test-client-id.apps.example", GOOGLE_CLIENT_SECRET: "test-secret", GOOGLE_REDIRECT_URI: "https://api.example.test/api/auth/google/callback" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (c) => logs += c); server.stderr.on("data", (c) => logs += c);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(ready, logs);
  // O e-mail de administrador não nasce pelo cadastro por senha: a conta é criada com outro e o endereço é trocado no banco.
  for (const email of ["gadmin@example.test", "padmin@example.test", "plain@example.test"]) {
    assert.equal((await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email: `cad.${email}`, password, acceptLegal: true })).status, 200);
    await users.updateOne({ email: `cad.${email}` }, { $set: { email } });
  }
  // gadmin: entra só pelo Google (sem senha, com googleId). padmin: só senha. plain: pessoa comum.
  await users.updateOne({ email: "gadmin@example.test" }, { $set: { googleId: "g-gadmin" }, $unset: { passwordHash: 1 } });
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

async function googleAdminSession() {
  // Sessão do admin só-Google: criada direto (sem senha não há login por e-mail), como o troca-de-código do Google faria.
  const doc = await users.findOne({ email: "gadmin@example.test" });
  await users.updateOne({ _id: doc._id }, { $set: { passwordHash: "x" } });
  await users.updateOne({ _id: doc._id }, { $set: { passwordHash: (await users.findOne({ email: "padmin@example.test" })).passwordHash } });
  const r = await login("gadmin@example.test");
  await users.updateOne({ _id: doc._id }, { $unset: { passwordHash: 1 } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r;
}

test("1) status da confirmação informa os métodos: senha, Google, ou os dois", async () => {
  const g = await googleAdminSession();
  const status = await request("/api/auth/admin-reauth", g.cookie);
  assert.deepEqual(status.body, { verified: false, hasPassword: false, hasGoogle: true });
  const p = await login("padmin@example.test");
  assert.deepEqual((await request("/api/auth/admin-reauth", p.cookie)).body, { verified: false, hasPassword: true, hasGoogle: false });
  const senha = await request("/api/auth/admin-reauth", g.cookie, { password });
  assert.equal(senha.status, 400); assert.equal(senha.body.code, "ADMIN_REAUTH_NO_PASSWORD", "sem senha, quem confirma é o Google");
  assert.equal((await request("/api/me", g.cookie)).status, 200, "a sessão do app não cai");
});

test("2) começar a confirmação pelo Google: só admin ligado ao Google; gera link com login forçado e estado de uso único", async () => {
  const g = await googleAdminSession();
  const start = await request("/api/auth/admin-reauth/google", g.cookie, {});
  assert.equal(start.status, 200, JSON.stringify(start.body));
  const url = new URL(start.body.url);
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("prompt"), "login"); assert.equal(url.searchParams.get("max_age"), "0");
  assert.equal(url.searchParams.get("login_hint"), "gadmin@example.test");
  assert.equal(url.searchParams.get("redirect_uri"), "https://api.example.test/api/auth/google/callback");
  const state = url.searchParams.get("state"); assert.match(state, /^adm_[\w-]{40,}$/);
  const doc = await sessions.findOne({ adminGoogleStateHash: sha(state) });
  assert.ok(doc, "estado guardado (só o hash) na sessão no servidor"); assert.ok(!JSON.stringify(doc).includes(state));
  assert.equal((await request("/api/admin/overview", g.cookie)).status, 403, "iniciar não confirma nada");
  const p = await login("padmin@example.test");
  assert.equal((await request("/api/auth/admin-reauth/google", p.cookie, {})).status, 400, "admin sem Google ligado não usa este caminho");
  const plain = await login("plain@example.test");
  assert.equal((await request("/api/auth/admin-reauth/google", plain.cookie, {})).status, 403, "pessoa comum não entra");
  assert.equal((await request("/api/auth/admin-reauth/google", null, {})).status, 401);
});

test("3) retorno do Google: estado desconhecido, vencido ou já usado volta para /admin com erro e não confirma nada", async () => {
  const unknown = await request("/api/auth/google/callback?code=abc&state=adm_desconhecido", null, null, "GET", "manual");
  assert.equal(unknown.status, 302); assert.match(unknown.location, /^https:\/\/app\.example\.test\/admin#admin_confirm_error=/);
  const g = await googleAdminSession();
  const state = new URL((await request("/api/auth/admin-reauth/google", g.cookie, {})).body.url).searchParams.get("state");
  await sessions.updateOne({ adminGoogleStateHash: sha(state) }, { $set: { adminGoogleStateUntil: new Date(Date.now() - 1000) } });
  const expired = await request(`/api/auth/google/callback?code=abc&state=${state}`, null, null, "GET", "manual");
  assert.match(decodeURIComponent(expired.location), /expirou/);
  assert.equal((await request("/api/admin/overview", g.cookie)).status, 403);
  const state2 = new URL((await request("/api/auth/admin-reauth/google", g.cookie, {})).body.url).searchParams.get("state");
  const noCode = await request(`/api/auth/google/callback?state=${state2}`, null, null, "GET", "manual");
  assert.match(decodeURIComponent(noCode.location), /expirou/, "sem código do Google não confirma");
  assert.equal(await sessions.countDocuments({ adminGoogleStateHash: sha(state2) }), 0, "o estado é de uso único, mesmo na falha");
  assert.equal((await request("/api/admin/overview", g.cookie)).status, 403);
  assert.equal((await request("/api/me", g.cookie)).status, 200, "a sessão do app segue aberta");
});

test("4) o login normal com Google continua tratando o próprio estado (cookie), sem confundir com a confirmação", async () => {
  const r = await request("/api/auth/google/callback?code=abc&state=qualquer", null, null, "GET", "manual");
  assert.equal(r.status, 302); assert.match(r.location, /^https:\/\/app\.example\.test\/#google_auth_error=/);
});
