import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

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
  const r = await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email: `cad.${email}`, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // O e-mail de administrador não nasce pelo cadastro por senha: a conta é criada com outro e o endereço é trocado no banco.
  await mongoose.connection.collection("users").updateOne({ email: `cad.${email}` }, { $set: { email } });
}
const login = (email, extra = {}) => request("/api/auth/login", null, { email, password, ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("remember"));
  sessions = mongoose.connection.collection("sessions");
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("remember"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "boss@example.test", AUTH_RATE_LIMIT_MAX: "500", CORS_ORIGIN: origin, ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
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

test("3) administrador: mesma regra da pessoa comum (8h, ou 30 dias marcando 'lembrar'); só o booleano true vale", async () => {
  for (const [extra, expected, maxAge] of [[{}, 8 * HOUR, 8 * 3600], [{ remember: false }, 8 * HOUR, 8 * 3600], [{ remember: "true" }, 8 * HOUR, 8 * 3600], [{ remember: 1 }, 8 * HOUR, 8 * 3600], [{ remember: true, rememberMe: true, days: 365 }, 30 * DAY, 30 * 86400]]) {
    const r = await login("boss@example.test", extra);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    near(await lifetime(r), expected); assert.equal(r.maxAge, maxAge);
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
  const boss = await login("boss@example.test");
  await age(boss.cookie, 5 * HOUR);
  assert.equal((await request("/api/me", boss.cookie)).cookie, "", "administrador sem 'lembrar' (8h) também não renova");
});

test("10) senha alterada ou 'sair de todos' derrubam também a sessão renovada", async () => {
  const r = await login("bia@example.test", { remember: true });
  await age(r.cookie, 3 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.equal((await request("/api/auth/logout-all", renewed.cookie, {})).status, 200);
  assert.equal((await request("/api/me", renewed.cookie)).status, 401);
  assert.equal((await request("/api/me", r.cookie)).status, 401, "nem o token anterior sobrevive");
});

// Administração: sessão de 30 dias igual à comum, mas entrar na área admin pede a senha de novo (sem derrubar a sessão do app).
test("11) administrador lembrado renova com o uso como qualquer pessoa", async () => {
  const r = await login("boss@example.test", { remember: true });
  await age(r.cookie, 4 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.equal(renewed.status, 200); assert.equal(renewed.maxAge, 30 * 86400);
  near(await lifetime(renewed), 30 * DAY);
});

test("12) Administração exige a senha na hora: 403 com código próprio e a sessão do app segue valendo", async () => {
  const r = await login("boss@example.test", { remember: true });
  for (const path of ["/api/admin/overview", "/api/admin/users", "/api/admin/bootstrap"]) {
    const denied = await request(path, r.cookie);
    assert.equal(denied.status, 403, path); assert.equal(denied.body.code, "ADMIN_REAUTH_REQUIRED");
  }
  assert.equal((await request("/api/me", r.cookie)).status, 200, "a sessão do app não cai");
  assert.equal((await request("/api/spaces", r.cookie)).status, 200, "o app continua usável");
  assert.equal((await request("/api/auth/admin-reauth", r.cookie)).body.verified, false);
  const wrong = await request("/api/auth/admin-reauth", r.cookie, { password: "senha-errada" });
  assert.equal(wrong.status, 403); assert.equal(wrong.body.code, "ADMIN_REAUTH_INVALID");
  assert.equal((await request("/api/me", r.cookie)).status, 200, "senha errada não derruba a sessão");
  assert.equal((await request("/api/admin/overview", r.cookie)).status, 403);
  const ok = await request("/api/auth/admin-reauth", r.cookie, { password });
  assert.equal(ok.status, 200); assert.equal(ok.body.verified, true);
  assert.equal((await request("/api/auth/admin-reauth", r.cookie)).body.verified, true);
  assert.equal((await request("/api/admin/overview", r.cookie)).status, 200);
});

test("13) confirmação vale 15 min por sessão, sobrevive à renovação do token, e sessão nova ou depois de sair pede de novo", async () => {
  const r = await login("boss@example.test", { remember: true });
  await request("/api/auth/admin-reauth", r.cookie, { password });
  await sessions.updateOne({ tokenHash: await hash(r.cookie) }, { $set: { adminVerifiedUntil: new Date(Date.now() - 1000) } });
  assert.equal((await request("/api/admin/overview", r.cookie)).body.code, "ADMIN_REAUTH_REQUIRED", "passou de 15 min sem confirmar");
  await request("/api/auth/admin-reauth", r.cookie, { password });
  await age(r.cookie, 2 * DAY);
  const renewed = await request("/api/me", r.cookie);
  assert.ok(renewed.cookie.includes("finanflow_session="));
  assert.equal((await request("/api/admin/overview", renewed.cookie)).status, 200, "renovar o token não perde a confirmação");
  const other = await login("boss@example.test", { remember: true });
  assert.equal((await request("/api/admin/overview", other.cookie)).status, 403, "outra sessão (outro aparelho) não herda a confirmação");
  assert.equal((await request("/api/auth/logout", renewed.cookie, {})).status, 200);
  const again = await login("boss@example.test", { remember: true });
  assert.equal((await request("/api/admin/overview", again.cookie)).status, 403, "depois de sair a confirmação não volta sozinha");
});

test("14) só administrador confirma; sem login é 401; conta só do Google orienta a definir senha", async () => {
  assert.equal((await request("/api/auth/admin-reauth", null, { password })).status, 401);
  const ana = await login("ana@example.test", { remember: true });
  assert.equal((await request("/api/auth/admin-reauth", ana.cookie, { password })).status, 403, "pessoa comum não entra na Administração");
  assert.equal((await request("/api/admin/overview", ana.cookie)).status, 403);
  const boss = await login("boss@example.test", { remember: true });
  const users = mongoose.connection.collection("users");
  const doc = await users.findOne({ email: "boss@example.test" });
  await users.updateOne({ _id: doc._id }, { $unset: { passwordHash: 1 } });
  const noPassword = await request("/api/auth/admin-reauth", boss.cookie, { password });
  await users.updateOne({ _id: doc._id }, { $set: { passwordHash: doc.passwordHash } });
  assert.equal(noPassword.status, 400); assert.equal(noPassword.body.code, "ADMIN_REAUTH_NO_PASSWORD");
});

test("15) tentativas erradas na confirmação bloqueiam a conta como no login (5 erros)", async () => {
  const r = await login("boss@example.test", { remember: true });
  for (let i = 0; i < 5; i += 1) assert.equal((await request("/api/auth/admin-reauth", r.cookie, { password: "errada-" + i })).status, 403);
  assert.equal((await request("/api/auth/admin-reauth", r.cookie, { password })).status, 429, "bloqueada por 15 minutos, até com a senha certa");
  assert.equal((await request("/api/me", r.cookie)).status, 200, "o app segue aberto");
  await mongoose.connection.collection("users").updateOne({ email: "boss@example.test" }, { $unset: { loginLockedUntil: 1 }, $set: { failedLoginAttempts: 0 } });
});

// Conta que entrou pelo Google e nunca teve senha: "Criar senha" pede só a nova; quem já tem senha continua precisando da atual.
test("16) conta sem senha cria a senha sem informar a atual; quem já tem senha precisa da atual", async () => {
  const users = mongoose.connection.collection("users");
  const doc = await users.findOne({ email: "bia@example.test" });
  const novaSenha = "Nova-senha-947!";
  assert.equal((await request("/api/me/password-status", null)).status, 401);
  const comSenha = await login("bia@example.test", { remember: true });
  assert.equal((await request("/api/me/password-status", comSenha.cookie)).body.hasPassword, true);
  const semAtual = await request("/api/me/password", comSenha.cookie, { newPassword: novaSenha }, "PATCH");
  assert.equal(semAtual.status, 400, "quem já tem senha não troca sem a atual");
  assert.equal((await request("/api/me/password", comSenha.cookie, { currentPassword: "errada-123456", newPassword: novaSenha }, "PATCH")).status, 400);
  await users.updateOne({ _id: doc._id }, { $unset: { passwordHash: 1 } }); // simula conta criada só pelo Google
  assert.equal((await request("/api/me/password-status", comSenha.cookie)).body.hasPassword, false);
  assert.equal((await request("/api/me/password", comSenha.cookie, { newPassword: "curta" }, "PATCH")).status, 400, "a nova senha segue as regras de força");
  const criada = await request("/api/me/password", comSenha.cookie, { newPassword: novaSenha }, "PATCH");
  assert.equal(criada.status, 200, JSON.stringify(criada.body)); assert.match(criada.body.message, /Senha criada/);
  assert.equal((await request("/api/me", comSenha.cookie)).status, 401, "as sessões abertas caem e a pessoa entra de novo");
  const entra = await request("/api/auth/login", null, { email: "bia@example.test", password: novaSenha });
  assert.equal(entra.status, 200, "entra com a senha recém-criada");
  assert.equal((await request("/api/me/password-status", entra.cookie)).body.hasPassword, true);
  assert.equal((await request("/api/me/password", entra.cookie, { newPassword: "Outra-senha-947!" }, "PATCH")).status, 400, "agora a atual é obrigatória");
  const troca = await request("/api/me/password", entra.cookie, { currentPassword: novaSenha, newPassword: "Outra-senha-947!" }, "PATCH");
  assert.equal(troca.status, 200); assert.match(troca.body.message, /Senha alterada/);
});
