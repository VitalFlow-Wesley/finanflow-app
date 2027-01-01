import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { cadastrar, correio } from "../test-apoio/correio.js";

const origin = "http://localhost:5173", password = "Test-only-secret-947!";
let mongo, server, base, logs = "";
async function post(path, body) {
  const started = performance.now();
  const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json(), ms: performance.now() - started };
}
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((r) => probe.close(r)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, ...correio.env, PORT: String(port), MONGODB_URI: mongo.getUri("loginenum"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", CORS_ORIGIN: origin, AUTH_RATE_LIMIT_MAX: "1000", NODE_ENV: "development" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + "/api/ready")).status === 200) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.equal((await cadastrar(post, { name: "Alice", email: "alice@example.test", password, acceptLegal: true })).status, 200, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongo?.stop(); });

test("login: e-mail com conta e e-mail sem conta respondem igual em todas as tentativas, inclusive o bloqueio", async () => {
  const real = [], fake = [];
  for (let i = 0; i < 8; i++) {
    real.push(await post("/api/auth/login", { email: "alice@example.test", password: "errada-errada-1" }));
    fake.push(await post("/api/auth/login", { email: "fantasma@example.test", password: "errada-errada-1" }));
  }
  assert.deepEqual(real.map((x) => x.status), fake.map((x) => x.status), "mesmos códigos: 401 nas 5 primeiras, depois 429");
  assert.deepEqual(real.map((x) => x.body.message), fake.map((x) => x.body.message));
  assert.equal(fake[4].status, 401);
  assert.equal(fake[5].status, 429);
  // senha certa durante o bloqueio continua sem entrar
  assert.equal((await post("/api/auth/login", { email: "alice@example.test", password })).status, 429);
});

test("login: e-mail sem conta também passa pelo bcrypt (tempo parecido com o de uma conta real)", async () => {
  await cadastrar(post, { name: "Bia", email: "bia@example.test", password, acceptLegal: true });
  const time = async (email) => { const samples = []; for (let i = 0; i < 3; i++) samples.push((await post("/api/auth/login", { email: `${i}${email}`, password: "errada-errada-1" })).ms); return Math.min(...samples); };
  const unknown = await time("semconta@example.test");
  const known = (await post("/api/auth/login", { email: "bia@example.test", password: "errada-errada-1" })).ms;
  assert.ok(unknown > known / 4, `sem conta=${unknown.toFixed(0)}ms conta real=${known.toFixed(0)}ms: sem bcrypt a resposta seria ordens de grandeza mais rápida`);
});
