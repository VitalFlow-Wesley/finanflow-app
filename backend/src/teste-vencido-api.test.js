import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Teste grátis vencido: a pessoa entra, vê a explicação e só pode exportar os próprios dados, apagar a conta ou sair.
let mongo, server, base, db, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const today = new Date().toISOString().slice(0, 10);
const oid = (id) => new mongoose.Types.ObjectId(String(id));

async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
let count = 0;
async function person(name) {
  count += 1;
  const r = await cadastrar((c, b) => request(c, null, b), { name, email: `${name.toLowerCase()}${count}@example.test`, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const cookie = r.cookie, me = (await request("/api/me", cookie)).body.user;
  const space = (await request("/api/spaces", cookie)).body.spaces.find((item) => item.type === "individual")._id;
  return { id: r.body.user.id, email: r.body.user.email, publicId: me.publicId, cookie, space };
}
const tx = (extra = {}) => ({ type: "despesa", description: "Aluguel", amount: 50, date: today, category: "Moradia", status: "pendente", ...extra });
const addTx = (user, extra) => request(`/api/spaces/${user.space}/transactions`, user.cookie, tx(extra));

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("vencido"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("vencido"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill("SIGKILL"); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

const vencer = (user, extra = {}) => db.collection("users").updateOne({ _id: oid(user.id) }, { $set: { accessStatus: "trial", trialStatus: "ACTIVE", trialEndsAt: new Date(Date.now() - 60000), ...extra } });

test("teste vencido: entra e recebe a situação, mas não usa o app", async () => {
  const ana = await person("Vencida");
  assert.equal((await request("/api/me", ana.cookie)).body.user.accessExpired, false);
  await vencer(ana);
  const login = await request("/api/auth/login", null, { email: ana.email, password });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.equal(login.body.user.accessExpired, true);
  assert.equal((await request("/api/me", ana.cookie)).body.user.accessExpired, true);
  for (const r of [await request("/api/spaces", ana.cookie), await addTx(ana), await request("/api/me/profile", ana.cookie, { name: "Outra" }, "PATCH")]) {
    assert.equal(r.status, 403); assert.equal(r.body.code, "TRIAL_EXPIRED");
  }
});

test("teste vencido: exporta só os próprios dados, nunca os do parceiro", async () => {
  const ana = await person("Exporta"), bia = await person("Parceira");
  assert.equal((await addTx(ana, { description: "Da Ana" })).status, 201);
  assert.equal((await addTx(bia, { description: "Da Bia" })).status, 201);
  const casal = await request("/api/spaces/couple", ana.cookie, { partnerName: "Bia" });
  const code = casal.body.invite.code;
  assert.equal((await request(`/api/invites/${code}/accept`, bia.cookie, {})).status, 200);
  await vencer(ana);
  const r = await request("/api/me/export", ana.cookie);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.transactions.map((item) => item.description), ["Da Ana"]);
  assert.ok(r.body.accounts.length >= 1);
  assert.equal((await request("/api/me/export")).status, 401);
});

test("teste vencido: apagar a conta segue liberado e continua pedindo a senha", async () => {
  const ana = await person("Apaga");
  await vencer(ana);
  assert.equal((await request("/api/me/password-status", ana.cookie)).body.hasPassword, true);
  assert.equal((await request("/api/me", ana.cookie, { password: "errada" }, "DELETE")).status, 403);
  assert.equal((await request("/api/me", ana.cookie, { password }, "DELETE")).status, 200);
  assert.equal(await db.collection("users").countDocuments({ _id: oid(ana.id) }), 0);
});

test("conta bloqueada continua sem entrar, mesmo com teste vencido", async () => {
  const ana = await person("Bloqueada");
  await vencer(ana, { accessStatus: "blocked" });
  assert.equal((await request("/api/auth/login", null, { email: ana.email, password })).status, 403);
  assert.equal((await request("/api/me", ana.cookie)).status, 403);
  assert.equal((await request("/api/me/export", ana.cookie)).status, 403);
});
