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
  const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((r) => probe.close(r)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, ...correio.env, PORT: String(port), MONGODB_URI: mongo.getUri("logininput"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", CORS_ORIGIN: origin, AUTH_RATE_LIMIT_MAX: "1000", NODE_ENV: "development" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + "/api/ready")).status === 200) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.equal((await cadastrar(post, { name: "Alice", email: "alice@example.test", password, acceptLegal: true })).status, 200, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongo?.stop(); });

test("login: senha que não é texto (objeto, lista, número, texto enorme) dá 401 e nunca 500", async () => {
  let n = 0;
  for (const bad of [{ ne: "x" }, { gt: "" }, ["a"], 123456789012, true, "x".repeat(5000)]) {
    // uma conta por tentativa: 5 erros seguidos bloqueiam a conta (429), e aqui queremos ver o 401 de cada formato
    const email = `u${n++}@example.test`;
    assert.equal((await cadastrar(post, { name: "U", email, password, acceptLegal: true })).status, 200);
    const r = await post("/api/auth/login", { email, password: bad });
    assert.equal(r.status, 401, JSON.stringify(bad).slice(0, 40) + " => " + r.status);
    assert.equal(r.body.message, "E-mail ou senha inválidos.");
    assert.equal(r.cookie, null);
  }
  const ok = await post("/api/auth/login", { email: "alice@example.test", password });
  assert.equal(ok.status, 200);
});
