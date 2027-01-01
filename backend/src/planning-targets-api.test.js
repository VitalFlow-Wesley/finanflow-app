import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Planejamento: valor-alvo da meta e limites por categoria (rotas reais).
let mongo, server, base, db, alice, bob, aliceSpace, bobSpace, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const today = new Date().toISOString().slice(0, 10);

async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
const setFlag = (active, audience = "ALL") => db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { key: "multiconta", name: "Multiconta", active, audience } }, { upsert: true });
const accountsOf = async (user, space) => (await request(`/api/spaces/${space}/accounts`, user.cookie)).body.accounts;
const createAccount = (user, space, body) => request(`/api/spaces/${space}/accounts`, user.cookie, body);
const tx = (extra = {}) => ({ type: "despesa", description: "Mercado", amount: 50, date: today, category: "Moradia", status: "pago", ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("planlim"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("planlim"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
  const fixtures = [];
  for (const email of ["alice@example.test", "bob@example.test"]) {
    const r = await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email, password, acceptLegal: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    fixtures.push({ ...r.body.user, cookie: r.cookie });
  }
  [alice, bob] = fixtures;
  aliceSpace = (await request("/api/spaces", alice.cookie)).body.spaces.find((space) => space.type === "individual")._id;
  bobSpace = (await request("/api/spaces", bob.cookie)).body.spaces.find((space) => space.type === "individual")._id;
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

const goal = (extra = {}) => ({ type: "meta", description: "Reserva", amount: 500, date: today, category: "Planejamento", status: "pago", ...extra });

test("meta guarda o valor-alvo e a edição sem valor-alvo o remove", async () => {
  const created = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, goal({ goalTarget: 3000 }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.transaction.goalTarget, 3000);
  const id = created.body.transaction._id;
  const kept = await request(`/api/spaces/${aliceSpace}/transactions/${id}`, alice.cookie, goal({ amount: 800, goalTarget: 4000 }), "PUT");
  assert.equal(kept.status, 200, JSON.stringify(kept.body));
  assert.equal(kept.body.transaction.goalTarget, 4000);
  const cleared = await request(`/api/spaces/${aliceSpace}/transactions/${id}`, alice.cookie, goal({ amount: 800 }), "PUT");
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  assert.equal(cleared.body.transaction.goalTarget, undefined);
});

test("valor-alvo inválido é recusado e só vale para meta", async () => {
  for (const bad of [0, -5, "abc", 1e13]) {
    const r = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, goal({ goalTarget: bad, requestId: `bad-${String(bad)}` }));
    assert.equal(r.status, 400, `goalTarget ${bad}: ${JSON.stringify(r.body)}`);
  }
  const expense = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, { type: "despesa", description: "Mercado", amount: 40, date: today, category: "Moradia", status: "pago", goalTarget: 999 });
  assert.equal(expense.status, 201);
  assert.equal(expense.body.transaction.goalTarget, undefined);
});

test("limite por categoria: define, troca, lista e remove", async () => {
  const empty = await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie);
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.limits, []);
  const first = await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie, { category: "Alimentação", limit: 1000 }, "PUT");
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.limit.limit, 1000);
  const swapped = await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie, { category: "Alimentação", limit: 1200 }, "PUT");
  assert.equal(swapped.status, 200);
  await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie, { category: "Transporte", limit: 300 }, "PUT");
  const list = (await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie)).body.limits;
  assert.deepEqual(list.map((item) => [item.category, item.limit]), [["Alimentação", 1200], ["Transporte", 300]]);
  const removed = await request(`/api/spaces/${aliceSpace}/category-limits/${encodeURIComponent("Alimentação")}`, alice.cookie, null, "DELETE");
  assert.equal(removed.status, 200);
  assert.deepEqual((await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie)).body.limits.map((item) => item.category), ["Transporte"]);
});

test("limite por categoria recusa valor inválido, exige login e é isolado por espaço", async () => {
  for (const body of [{ category: "Lazer", limit: 0 }, { category: "Lazer", limit: -1 }, { category: "Lazer", limit: "x" }, { category: "", limit: 10 }, { limit: 10 }]) {
    const r = await request(`/api/spaces/${aliceSpace}/category-limits`, alice.cookie, body, "PUT");
    assert.equal(r.status, 400, JSON.stringify(body) + JSON.stringify(r.body));
  }
  assert.equal((await request(`/api/spaces/${aliceSpace}/category-limits`, null)).status, 401);
  assert.equal((await request(`/api/spaces/${aliceSpace}/category-limits`, bob.cookie)).status, 403);
  assert.equal((await request(`/api/spaces/${aliceSpace}/category-limits`, bob.cookie, { category: "Lazer", limit: 50 }, "PUT")).status, 403);
  assert.deepEqual((await request(`/api/spaces/${bobSpace}/category-limits`, bob.cookie)).body.limits, []);
});
