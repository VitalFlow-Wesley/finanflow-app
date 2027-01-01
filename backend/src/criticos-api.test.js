import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Defeitos críticos do teste real de 21/12/2026: data que derrubava a API, conta mensal duplicada e conta apagada com restos.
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
const list = (user) => request(`/api/spaces/${user.space}/transactions`, user.cookie);
const row = (user, extra) => ({ spaceId: oid(user.space), type: "despesa", description: "Aluguel", amount: 50, status: "pendente", category: "Moradia", fundingSource: "cash", createdBy: oid(user.id), responsibleName: "Teste", recurrence: "monthly", ...extra });
function monthsAgo(n) { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 5)).toISOString().slice(0, 10); }

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("criticos"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("criticos"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill("SIGKILL"); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("conta mensal: 6 aberturas ao mesmo tempo criam cada mês uma vez só", async () => {
  const u = await person("Mensal");
  await db.collection("transactions").insertOne(row(u, { date: monthsAgo(20), seriesId: "serie-antiga" }));
  const opened = await Promise.all(Array.from({ length: 6 }, () => list(u)));
  assert.ok(opened.every((r) => r.status === 200), JSON.stringify(opened.map((r) => r.status)));
  const months = (await db.collection("transactions").find({ seriesId: "serie-antiga" }).toArray()).map((r) => r.date.slice(0, 7));
  assert.ok(months.length > 20, `a série continua sendo completada (${months.length})`);
  assert.equal(new Set(months).size, months.length, `meses repetidos: ${months.length - new Set(months).size}`);
  for (const r of opened) { const seen = r.body.transactions.map((t) => t.date.slice(0, 7)); assert.equal(new Set(seen).size, seen.length, "nenhuma abertura mostra mês repetido"); }
});

test("apagar conta: senha conferida no servidor", async () => {
  const u = await person("Senha");
  const none = await request("/api/me", u.cookie, null, "DELETE");
  assert.equal(none.status, 403, "sem senha não apaga");
  assert.equal((await request("/api/me", u.cookie, { password: "errada" }, "DELETE")).status, 403);
  assert.equal((await request("/api/me", u.cookie, { password: { ne: "" } }, "DELETE")).status, 403, "objeto no lugar da senha");
  assert.equal((await request("/api/me", u.cookie)).status, 200, "a conta e a sessão continuam");
  assert.equal((await request("/api/me", u.cookie, { password }, "DELETE")).status, 200);
  assert.equal((await request("/api/me", u.cookie)).status, 401);
});

test("apagar conta: 5 senhas erradas bloqueiam por 15 minutos, mesmo com a certa", async () => {
  const u = await person("Tentativas");
  for (let i = 0; i < 5; i += 1) assert.equal((await request("/api/me", u.cookie, { password: "errada" + i }, "DELETE")).status, 403);
  assert.equal((await request("/api/me", u.cookie, { password }, "DELETE")).status, 429);
  assert.ok(await db.collection("users").findOne({ _id: oid(u.id) }), "não apagou");
});

test("apagar conta só do Google (sem senha): exige ter entrado há pouco", async () => {
  const u = await person("Google");
  await db.collection("users").updateOne({ _id: oid(u.id) }, { $set: { googleId: "g-criticos-1" }, $unset: { passwordHash: 1 } });
  await db.collection("sessions").updateMany({ userId: oid(u.id) }, { $set: { createdAt: new Date(Date.now() - 60 * 60000) } });
  const old = await request("/api/me", u.cookie, null, "DELETE");
  assert.equal(old.status, 403); assert.equal(old.body.code, "DELETE_NEEDS_RECENT_LOGIN");
  await db.collection("sessions").updateMany({ userId: oid(u.id) }, { $set: { createdAt: new Date() } });
  assert.equal((await request("/api/me", u.cookie, null, "DELETE")).status, 200);
});

test("apagar conta não deixa resto: chaves, registro de uso, pedidos e o texto da mensagem", async () => {
  await db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { key: "multiconta", name: "Multiconta", active: true, audience: "ALL" } }, { upsert: true });
  const ana = await person("Ana"), bia = await person("Bia");
  const conta = async (u) => (await request(`/api/spaces/${u.space}/accounts`, u.cookie, { name: "Banco", balance: 500 })).body.account;
  const from = await conta(ana), to = await conta(bia);
  const ask = (note) => request("/api/transfer-requests", ana.cookie, { toPublicId: bia.publicId, amount: 10, fromAccountId: from._id, note });
  assert.equal((await ask("SEGREDO aceito")).status, 201);
  const accepted = (await db.collection("transferrequests").findOne({ fromUserId: oid(ana.id) }))._id;
  assert.equal((await request(`/api/transfer-requests/${accepted}/accept`, bia.cookie, { accountId: to._id })).status, 200);
  assert.equal((await ask("SEGREDO pendente")).status, 201);
  for (const u of [ana, bia]) {
    await db.collection("assistantkeys").insertOne({ userId: oid(u.id), spaceId: oid(u.space), name: "Chave", keyHash: `hash-${u.id}`, hint: "x", permissions: [] });
    await db.collection("assistantkeylogs").insertOne({ userId: oid(u.id), action: "teste", summary: "uso" });
  }
  assert.equal((await request("/api/me", ana.cookie, { password }, "DELETE")).status, 200);
  for (const [name, filter] of [["assistantkeys", { userId: oid(ana.id) }], ["assistantkeylogs", { userId: oid(ana.id) }], ["transferrequests", { $or: [{ fromUserId: oid(ana.id) }, { toUserId: oid(ana.id) }] }]])
    assert.equal(await db.collection(name).countDocuments(filter), 0, name);
  for (const { name } of await db.db.listCollections().toArray()) {
    const docs = JSON.stringify(await db.collection(name).find({}).toArray());
    assert.ok(!docs.includes("SEGREDO"), `o texto da mensagem ficou em ${name}`);
    assert.ok(!docs.includes(ana.email), `o e-mail ficou em ${name}`);
  }
  assert.equal(await db.collection("assistantkeys").countDocuments({ userId: oid(bia.id) }), 1, "a chave da outra pessoa fica");
  assert.equal(await db.collection("assistantkeylogs").countDocuments({ userId: oid(bia.id) }), 1);
  const received = (await list(bia)).body.transactions.filter((t) => t.type === "transferencia_recebida");
  assert.equal(received.length, 1, "o dinheiro recebido continua no extrato da outra pessoa"); assert.equal(received[0].amount, 10);
  await db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { active: false } });
});

test("datas: a API só aceita de 2000 a 2100", async () => {
  const u = await person("Datas");
  for (const date of ["1999-12-31", "2101-01-01", "0999-05-31", "9998-02-10"]) {
    const r = await addTx(u, { date });
    assert.equal(r.status, 400, date); assert.match(r.body.message, /2000 e 2100/);
  }
  for (const date of ["2000-01-01", "2100-12-31"]) assert.equal((await addTx(u, { date })).status, 201, date);
  const monthly = await addTx(u, { date: "2100-06-10", recurrence: "monthly" });
  assert.equal(monthly.status, 201); assert.equal(monthly.body.transactions.at(-1).date, "2100-12-10", "a repetição para no fim de 2100");
  assert.equal((await addTx(u, { date: "2100-06-10", installmentCount: 12 })).status, 400, "parcela depois de 2100");
  assert.equal((await list(u)).status, 200);
});

test("série já gravada com ano absurdo não prende nem enche o banco", async () => {
  const u = await person("Gravada");
  await db.collection("transactions").insertMany([
    row(u, { date: "9998-02-10", seriesId: "futuro" }), row(u, { date: "9999-12-10", seriesId: "limite" }),
    row(u, { date: "10000-01-10", seriesId: "cinco" }), row(u, { date: "0999-05-31", seriesId: "antigo" }),
  ]);
  assert.equal((await list(u)).status, 200);
  assert.equal(await db.collection("transactions").countDocuments({ spaceId: oid(u.space) }), 4);
  assert.equal((await request("/api/health")).status, 200);
});

test("despesa em 10/06/9999 repetindo todo mês é recusada e a API continua respondendo", async () => {
  const u = await person("Travada");
  const r = await addTx(u, { date: "9999-06-10", recurrence: "monthly" });
  await list(u).catch(() => null);
  assert.equal((await request("/api/health")).status, 200, "a API parou de responder");
  assert.equal(r.status, 400); assert.match(r.body.message, /2000 e 2100/);
  assert.equal(await db.collection("transactions").countDocuments({ spaceId: oid(u.space) }), 0);
});
