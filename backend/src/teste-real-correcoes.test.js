// Falhas achadas no teste real de 01/01/2027: perfil devolvendo plano errado, caminho antigo nas mensagens da chave e segundo fator sem confirmar a Administração.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { totp } from "./mfa-crypto.js";
import { cadastrar, correio } from "../test-apoio/correio.js";

let mongo, server, base, ana, chefe, logs = "";
const origin = "http://localhost:5173", password = "Senha-so-de-teste-947!";
const SEM_CONTA = "dono-sem-conta@example.test";
const col = (nome) => mongoose.connection.collection(nome);
const oid = (id) => new mongoose.Types.ObjectId(String(id));
async function request(path, quem, body, method = body === undefined ? "GET" : "POST", headers = {}) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", Origin: origin, ...(quem ? { Cookie: quem.cookie } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const texto = await r.text();
  return { status: r.status, body: texto ? JSON.parse(texto) : null, texto, cookie: r.headers.get("set-cookie")?.split(";")[0] };
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("auditoria"));
  const sonda = createServer().listen(0, "127.0.0.1"); await once(sonda, "listening");
  const port = sonda.address().port; await new Promise((r) => sonda.close(r)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("auditoria"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: SEM_CONTA, CORS_ORIGIN: origin, NODE_ENV: "test", AUTH_RATE_LIMIT_MAX: "1000", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", ANTHROPIC_API_KEY: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  let pronto = false;
  for (let i = 0; i < 300 && !pronto; i++) { try { pronto = (await request("/api/ready")).status === 200; } catch { /* subindo */ } if (!pronto) await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(pronto, logs);
  await col("featureflags").updateMany({ key: "acesso_do_assistente" }, { $set: { active: true, audience: "ALL" } });
  const pessoas = [];
  for (const nome of ["ana", "chefe"]) {
    const r = await cadastrar((c, b) => request(c, null, b), { name: `${nome} Teste`, email: `${nome}@example.test`, password, acceptLegal: true });
    assert.equal(r.status, 200, r.texto);
    pessoas.push({ ...r.body.user, cookie: r.cookie });
  }
  [ana, chefe] = pessoas;
  await col("users").updateOne({ _id: oid(chefe.id) }, { $set: { role: "ADMIN" } });
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("salvar o perfil devolve a pessoa completa, igual ao /api/me, sem nenhum segredo", async () => {
  const antes = (await request("/api/me", ana)).body.user;
  assert.equal(antes.emailVerified, true); assert.equal(antes.planCode, "PREMIUM"); assert.equal(antes.trialStatus, "ACTIVE");
  const salvo = await request("/api/me/profile", ana, { name: "Ana Nova" }, "PATCH");
  assert.equal(salvo.status, 200, salvo.texto);
  assert.deepEqual(salvo.body.user, { ...antes, name: "Ana Nova" });
  assert.deepEqual((await request("/api/me", ana)).body.user, salvo.body.user);
  assert.doesNotMatch(salvo.texto, /passwordHash|TokenHash|googleId|\$2[aby]\$/);
});

test("salvar o perfil mostra o plano que a pessoa tem de verdade", async () => {
  await col("users").updateOne({ _id: oid(ana.id) }, { $set: { planCode: "PLUS", accessOrigin: "COURTESY", trialStatus: "ENDED" } });
  const salvo = (await request("/api/me/profile", ana, { name: "Ana Plus" }, "PATCH")).body.user;
  assert.equal(salvo.planCode, "PLUS"); assert.equal(salvo.trialStatus, "ENDED"); assert.equal(salvo.accessOrigin, "COURTESY");
  await col("users").updateOne({ _id: oid(ana.id) }, { $set: { planCode: "PREMIUM", accessOrigin: "TRIAL", trialStatus: "ACTIVE" } });
});

test("chave revogada, vencida e fora do casal apontam para Configurações → Conectar meu assistente", async () => {
  const nova = async () => { const r = await request("/api/assistant-keys", ana, { name: "Javis", permissions: ["read"], consent: true }); assert.equal(r.status, 201, r.texto); return r.body; };
  const usar = async (key) => (await request("/api/assistant-api/v1/balances", null, undefined, "GET", { Authorization: `Bearer ${key}` })).body;
  const mudar = (item, campos) => col("assistantkeys").updateOne({ _id: oid(item.id) }, { $set: campos });
  for (const [code, campos] of [["space_unavailable", { coupleSpaceId: new mongoose.Types.ObjectId() }], ["key_expired", { expiresAt: new Date(0) }], ["key_revoked", { revokedAt: new Date() }]]) {
    const { key, item } = await nova();
    await mudar(item, campos);
    const r = await usar(key);
    assert.equal(r.code, code);
    assert.match(r.message, /Configurações → Conectar meu assistente/);
    assert.doesNotMatch(r.message, /Acesso do assistente/);
    await mudar(item, { revokedAt: new Date() });
  }
});

test("segundo fator: administrador configura sem confirmar a Administração; o resto das travas continua", async () => {
  const painel = (quem = chefe) => request("/api/admin/overview", quem);
  assert.equal((await painel()).body.code, "ADMIN_REAUTH_REQUIRED");
  assert.equal((await request("/api/auth/mfa/setup", ana, { password })).status, 403);
  assert.equal((await request("/api/auth/mfa/confirm", ana, { code: "000000" })).status, 403);
  assert.equal((await request("/api/auth/mfa/setup", chefe, { password: "errada" })).status, 400, "a senha atual segue obrigatória");
  const setup = await request("/api/auth/mfa/setup", chefe, { password });
  assert.equal(setup.status, 200, setup.texto);
  const feito = await request("/api/auth/mfa/confirm", chefe, { code: totp(setup.body.secret, Math.floor(Date.now() / 30000)) });
  assert.equal(feito.status, 200, feito.texto);
  assert.equal((await painel({ cookie: feito.cookie || chefe.cookie })).body.code, "ADMIN_REAUTH_REQUIRED", "ligar o segundo fator não abre a Administração");
});
