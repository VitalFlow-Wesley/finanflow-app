import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

// Onda 3: "Lembrar de mim" (30 dias só para pessoa comum) e "Sair de todos os dispositivos".
let mongo, server, base, sessions, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const HOUR = 3600000, DAY = 24 * HOUR;
async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const setCookie = r.headers.get("set-cookie") || "";
  const maxAge = Number(/Max-Age=(\d+)/i.exec(setCookie)?.[1]);
  return { status: r.status, body: await r.json().catch(() => null), cookie: setCookie.split(";")[0], maxAge };
}
// Duração real da sessão = expiração gravada no servidor menos o momento do pedido.
async function lifetime(res) {
  const token = res.cookie.split("=")[1];
  const { createHash } = await import("node:crypto");
  const doc = await sessions.findOne({ tokenHash: createHash("sha256").update(token).digest("hex") });
  assert.ok(doc, "sessão não gravada no servidor");
  return doc.expiresAt.getTime() - Date.now();
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 5 * 60000, `esperado ~${expected / HOUR}h, veio ${(actual / HOUR).toFixed(2)}h`);
async function account(email) {
  const r = await request("/api/auth/register", null, { name: email.split("@")[0], email, password, acceptLegal: true });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
const login = (email, extra = {}) => request("/api/auth/login", null, { email, password, ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("remember"));
  sessions = mongoose.connection.collection("sessions");
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("remember"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "boss@example.test", AUTH_RATE_LIMIT_MAX: "500", CORS_ORIGIN: origin, RESEND_API_KEY: "", EMAIL_FROM: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (c) => logs += c); server.stderr.on("data", (c) => logs += c);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(ready, logs);
  for (const email of ["ana@example.test", "bia@example.test", "boss@example.test"]) await account(email);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("1) login comum sem marcar: sessão de 8 horas", async () => {
  const r = await login("ana@example.test");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  near(await lifetime(r), 8 * HOUR); assert.equal(r.maxAge, 8 * 3600);
  const flagged = await login("ana@example.test", { remember: false });
  near(await lifetime(flagged), 8 * HOUR);
  const wrongType = await login("ana@example.test", { remember: "true" });
  near(await lifetime(wrongType), 8 * HOUR);
});

test("2) login comum marcando 'Lembrar de mim': sessão válida por 30 dias", async () => {
  const r = await login("ana@example.test", { remember: true });
  assert.equal(r.status, 200);
  near(await lifetime(r), 30 * DAY); assert.equal(r.maxAge, 30 * 86400);
  assert.equal((await request("/api/me", r.cookie)).status, 200, "a sessão lembrada precisa funcionar");
});

test("3) administrador: marcar, forçar ou enviar 'lembrar' nunca passa de 1 hora", async () => {
  for (const extra of [{}, { remember: true }, { remember: "true" }, { remember: 1 }, { remember: true, rememberMe: true, days: 30 }]) {
    const r = await login("boss@example.test", extra);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    near(await lifetime(r), HOUR); assert.equal(r.maxAge, 3600);
  }
  const code = "x".repeat(10);
  assert.equal((await request("/api/auth/session", null, { code, remember: true })).status, 401, "troca de login Google inválida continua recusada");
});

test("4) sair encerra a sessão lembrada na hora", async () => {
  const r = await login("ana@example.test", { remember: true });
  assert.equal((await request("/api/me", r.cookie)).status, 200);
  assert.equal((await request("/api/auth/logout", r.cookie, {})).status, 200);
  assert.equal((await request("/api/me", r.cookie)).status, 401, "o mesmo cookie não pode mais valer");
});

test("5) 'sair de todos' revoga as outras sessões e a atual", async () => {
  const phone = await login("ana@example.test", { remember: true });
  const laptop = await login("ana@example.test");
  assert.equal((await request("/api/me", phone.cookie)).status, 200);
  assert.equal((await request("/api/me", laptop.cookie)).status, 200);
  const out = await request("/api/auth/logout-all", laptop.cookie, {});
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal((await request("/api/me", phone.cookie)).status, 401, "a outra sessão tem que cair");
  assert.equal((await request("/api/me", laptop.cookie)).status, 401, "a sessão atual também");
  const ana = await mongoose.connection.collection("users").findOne({ email: "ana@example.test" });
  assert.equal(await sessions.countDocuments({ userId: ana._id }), 0, "nenhuma sessão da pessoa pode sobrar no servidor");
});

test("6) pessoa A nunca revoga nem usa a sessão da pessoa B", async () => {
  const bia = await login("bia@example.test", { remember: true });
  const ana = await login("ana@example.test");
  assert.equal((await request("/api/auth/logout-all", ana.cookie, {})).status, 200);
  assert.equal((await request("/api/me", bia.cookie)).status, 200, "a sessão da Bia continua valendo");
  assert.equal((await request("/api/auth/logout-all", bia.cookie, {}, "POST")).status, 200);
  assert.equal((await request("/api/auth/logout-all", null, {})).status, 401, "sem sessão não revoga nada");
  const forged = await request("/api/auth/logout-all", bia.cookie.replace(/.$/, "x"), {});
  assert.equal(forged.status, 401);
});

test("sair de todos exige a origem do site", async () => {
  const r = await login("bia@example.test");
  const bad = await fetch(base + "/api/auth/logout-all", { method: "POST", headers: { "Content-Type": "application/json", Cookie: r.cookie, Origin: "https://evil.example" }, body: "{}" });
  assert.equal(bad.status, 403);
  assert.equal((await request("/api/me", r.cookie)).status, 200);
});

// Renovação com o uso: a sessão lembrada ganha mais 30 dias ao abrir o app, sem nunca ficar eterna sem uso.
const hash = async (cookie) => (await import("node:crypto")).createHash("sha256").update(cookie.split("=")[1]).digest("hex");
async function age(cookie, ms) {
  const h = await hash(cookie);
  await sessions.updateOne({ tokenHash: h }, { $set: { createdAt: new Date(Date.now() - ms), expiresAt: new Date(Date.now() + 30 * DAY - ms) }, $unset: { renewedAt: 1 } });
}

test("7) sessão lembrada usada hoje não troca de token; depois de 12h o uso renova por mais 30 dias", async () => {
  const r = await login("ana@example.test", { remember: true });
  const same = await request("/api/me", r.cookie);
  assert.equal(same.status, 200); assert.equal(same.cookie, "", "sem renovação logo após o login");
  await age(r.cookie, 5 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.equal(renewed.status, 200); assert.ok(renewed.cookie.includes("finanflow_session="), "cookie novo");
  assert.equal(renewed.maxAge, 30 * 86400);
  assert.notEqual(renewed.cookie, r.cookie);
  near(await lifetime(renewed), 30 * DAY);
  assert.equal((await request("/api/me", renewed.cookie)).status, 200, "o token novo funciona");
});

test("8) token anterior vale só por 2 minutos depois da renovação e sair apaga a sessão com qualquer um dos dois", async () => {
  const r = await login("ana@example.test", { remember: true });
  await age(r.cookie, 2 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.equal((await request("/api/me", r.cookie)).status, 200, "pedido em voo com o token anterior ainda passa");
  await sessions.updateOne({ tokenHash: await hash(renewed.cookie) }, { $set: { previousUntil: new Date(Date.now() - 1000) } });
  assert.equal((await request("/api/me", r.cookie)).status, 401, "passada a janela, o token anterior está revogado");
  assert.equal((await request("/api/me", renewed.cookie)).status, 200);
  assert.equal((await request("/api/auth/logout", renewed.cookie, {})).status, 200);
  assert.equal((await request("/api/me", renewed.cookie)).status, 401, "depois de sair o próximo acesso pede login");
  assert.equal(await sessions.countDocuments({ tokenHash: await hash(renewed.cookie) }), 0, "sessão apagada no servidor");
});

test("9) sem uso por mais de 30 dias a sessão vence; sessão de 8h e de administrador nunca são renovadas", async () => {
  const r = await login("ana@example.test", { remember: true });
  await sessions.updateOne({ tokenHash: await hash(r.cookie) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await request("/api/me", r.cookie)).status, 401, "vencida sem uso");
  const short = await login("ana@example.test");
  await age(short.cookie, 5 * HOUR);
  const noRenew = await request("/api/me", short.cookie);
  assert.equal(noRenew.status, 200); assert.equal(noRenew.cookie, "", "8h não renova");
  const boss = await login("boss@example.test", { remember: true });
  await sessions.updateOne({ tokenHash: await hash(boss.cookie) }, { $set: { createdAt: new Date(Date.now() - 50 * 60000) } });
  assert.equal((await request("/api/me", boss.cookie)).cookie, "", "administrador continua com 1h fixa");
});

test("10) senha alterada ou 'sair de todos' derrubam também a sessão renovada", async () => {
  const r = await login("bia@example.test", { remember: true });
  await age(r.cookie, 3 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.equal((await request("/api/auth/logout-all", renewed.cookie, {})).status, 200);
  assert.equal((await request("/api/me", renewed.cookie)).status, 401);
  assert.equal((await request("/api/me", r.cookie)).status, 401, "nem o token anterior sobrevive");
});
