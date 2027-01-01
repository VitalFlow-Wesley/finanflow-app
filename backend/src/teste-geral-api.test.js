import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Falhas achadas no teste geral de 27/12/2026: troca de senha sem trava, perfil e restauração da lixeira.
let mongo, server, base, db, logs = "", count = 0;
const origin = "http://localhost:5173", password = "Test-only-secret-947!", nova = "Outra-senha-947!";
const today = new Date().toISOString().slice(0, 10);
const oid = (id) => new mongoose.Types.ObjectId(String(id));
async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
async function person(name) {
  count += 1;
  const r = await cadastrar((c, b) => request(c, null, b), { name, email: `${name.toLowerCase()}${count}@example.test`, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const space = (await request("/api/spaces", r.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  return { id: r.body.user.id, email: r.body.user.email, cookie: r.cookie, space };
}
const conta = async (u, name, extra = {}) => { const r = await request(`/api/spaces/${u.space}/accounts`, u.cookie, { name, balance: 0, ...extra }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.account._id; };
const trocar = (u, currentPassword, newPassword = nova) => request("/api/me/password", u.cookie, { currentPassword, newPassword }, "PATCH");

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("geral"));
  db = mongoose.connection;
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("geral"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill("SIGKILL"); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("trocar senha: 5 erros na senha atual travam por 15 minutos, como no login", async () => {
  const u = await person("Trava");
  for (let i = 0; i < 5; i += 1) assert.equal((await trocar(u, `chute-numero-${i}-x`)).status, 400);
  assert.equal((await trocar(u, password)).status, 429, "com a sessão roubada não dá para testar senhas sem fim");
  await db.collection("users").updateOne({ _id: oid(u.id) }, { $unset: { loginLockedUntil: 1 } });
  assert.equal((await trocar(u, password)).status, 200, "passado o bloqueio, a senha certa funciona");
  assert.equal((await request("/api/auth/login", null, { email: u.email, password: nova })).status, 200);
});

test("trocar senha: quem tem senha antiga curta consegue trocar por uma forte", async () => {
  const u = await person("Antiga");
  await db.collection("users").updateOne({ _id: oid(u.id) }, { $set: { passwordHash: await bcrypt.hash("curta1", 4) } });
  assert.equal((await trocar(u, "curta1", "curta2")).status, 400, "a nova continua exigindo 12 caracteres");
  assert.equal((await trocar(u, "curta1")).status, 200);
});

test("perfil: nome vazio ou longo é 400 (não 500) e salvar só o nome mantém a foto", async () => {
  const u = await person("Perfil"), foto = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(22, 1)]).toString("base64")}`;
  const salvar = (body) => request("/api/me/profile", u.cookie, body, "PATCH");
  assert.equal((await salvar({ name: "   " })).status, 400);
  assert.equal((await salvar({ name: "a".repeat(81) })).status, 400);
  assert.equal((await salvar({ name: "Perfil", profilePhoto: foto })).status, 200);
  assert.equal((await salvar({ name: "Perfil Novo" })).body.user.profilePhoto, foto, "a foto não some");
  assert.equal((await salvar({ name: "Perfil Novo", profilePhoto: "" })).body.user.profilePhoto, "", "remover a foto continua funcionando");
});

test("lixeira: lançamento de conta que não existe mais volta para a principal; transferência sem conta é recusada", async () => {
  await db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { active: true, audience: "ALL" } });
  const u = await person("Lixo"), principal = await conta(u, "Nubank"), outra = await conta(u, "Inter", { principal: false });
  const criado = await request(`/api/spaces/${u.space}/transactions`, u.cookie, { type: "despesa", description: "Mercado", amount: 40, date: today, category: "Mercado", status: "pago", accountId: outra });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const tr = await request(`/api/spaces/${u.space}/transfers`, u.cookie, { fromAccountId: principal, toAccountId: outra, amount: 10, date: today });
  assert.equal(tr.status, 201, JSON.stringify(tr.body));
  for (const t of await db.collection("transactions").find({ spaceId: oid(u.space) }).toArray()) assert.equal((await request(`/api/spaces/${u.space}/transactions/${t._id}`, u.cookie, undefined, "DELETE")).status, 200);
  const apagada = await request(`/api/spaces/${u.space}/accounts/${outra}`, u.cookie, { confirmName: "Inter" }, "DELETE");
  assert.equal(apagada.status, 200, JSON.stringify(apagada.body));
  const itens = (await request(`/api/spaces/${u.space}/trash`, u.cookie)).body.items;
  assert.equal(itens.length, 2);
  const volta = (item) => request(`/api/spaces/${u.space}/history/${item.id}/restore`, u.cookie, {});
  assert.equal((await volta(itens.find((i) => i.type === "despesa"))).status, 200);
  assert.equal((await volta(itens.find((i) => i.type === "transferencia"))).status, 409);
  const vivos = await db.collection("transactions").find({ spaceId: oid(u.space) }).toArray();
  const contas = new Set((await db.collection("accounts").find({ spaceId: oid(u.space) }).toArray()).map((a) => String(a._id)));
  assert.equal(vivos.length, 1);
  assert.ok(contas.has(String(vivos[0].accountId)), "o lançamento restaurado aponta para uma conta que existe");
});
