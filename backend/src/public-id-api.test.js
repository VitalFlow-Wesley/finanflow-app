import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// ID público do usuário e primeira conta nascendo como principal.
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

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("transf"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("transf"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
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



const ID = /^FF-[A-HJ-NP-Z2-9]{8}$/;
test("cada usuário recebe um ID público único, estável, no formato FF-XXXXXXXX", async () => {
  const a1 = (await request("/api/me", alice.cookie)).body.user;
  const a2 = (await request("/api/me", alice.cookie)).body.user;
  const b1 = (await request("/api/me", bob.cookie)).body.user;
  assert.match(a1.publicId, ID);
  assert.match(b1.publicId, ID);
  assert.equal(a1.publicId, a2.publicId);
  assert.notEqual(a1.publicId, b1.publicId);
  assert.match(alice.publicId, ID, "o cadastro já devolve o ID");
});

test("usuário antigo sem ID ganha um na próxima leitura e ele não muda mais", async () => {
  await db.collection("users").updateOne({ email: "bob@example.test" }, { $unset: { publicId: 1 } });
  const first = (await request("/api/me", bob.cookie)).body.user.publicId;
  assert.match(first, ID);
  assert.equal((await request("/api/me", bob.cookie)).body.user.publicId, first);
  assert.equal((await db.collection("users").findOne({ email: "bob@example.test" })).publicId, first);
});

test("o ID é só identificador: não autentica nem aparece como credencial", async () => {
  const id = (await request("/api/me", alice.cookie)).body.user.publicId;
  const noCookie = await request("/api/me", null);
  assert.equal(noCookie.status, 401);
  const login = await request("/api/auth/login", null, { email: "alice@example.test", password: id });
  assert.notEqual(login.status, 200);
  const raw = await db.collection("users").findOne({ email: "alice@example.test" });
  assert.equal(String(raw.passwordHash).includes(id), false);
});

test("primeira conta criada vira a principal; a segunda não", async () => {
  await setFlag(true);
  const carol = await cadastrar((c, b) => request(c, null, b), { name: "carol", email: "carol@example.test", password, acceptLegal: true });
  assert.equal(carol.status, 200, JSON.stringify(carol.body));
  const user = { ...carol.body.user, cookie: carol.cookie };
  const space = (await request("/api/spaces", user.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  assert.deepEqual(await accountsOf(user, space), []);
  const first = await createAccount(user, space, { name: "Meu Banco", balance: 10 });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.account.isPrimary, true);
  const second = await createAccount(user, space, { name: "Outro Banco", balance: 0 });
  assert.equal(second.body.account.isPrimary, false);
  assert.deepEqual((await accountsOf(user, space)).filter((a) => a.isPrimary).map((a) => a.name), ["Meu Banco"]);
});
