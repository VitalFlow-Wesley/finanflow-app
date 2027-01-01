import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { cadastrar, correio } from "../test-apoio/correio.js";

const origin = "http://localhost:5173", password = "Test-only-secret-947!";
let mongo, server, base, logs = "";
async function call(path, { cookie, body, method } = {}) {
  const r = await fetch(base + path, { method: method || (body ? "POST" : "GET"), headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((r) => probe.close(r)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, ...correio.env, PORT: String(port), MONGODB_URI: mongo.getUri("invites"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", CORS_ORIGIN: origin, AUTH_RATE_LIMIT_MAX: "1000", INVITE_RATE_LIMIT_MAX: "12", NODE_ENV: "development" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + "/api/ready")).status === 200) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongo?.stop(); });

test("convite: código novo é longo e imprevisível, e a consulta legítima continua funcionando", async () => {
  const alice = await cadastrar((c, b) => call(c, { body: b }), { name: "Alice", email: "alice@example.test", password, acceptLegal: true });
  assert.equal(alice.status, 200, logs);
  const couple = await call("/api/spaces/couple", { cookie: alice.cookie, body: { partnerName: "Bob" } });
  assert.equal(couple.status, 201, JSON.stringify(couple.body));
  assert.match(couple.body.invite.code, /^FF-[A-HJ-NP-Z2-9]{16}$/);
  const again = await call("/api/spaces/couple", { cookie: alice.cookie, body: { partnerName: "Bob" } });
  assert.notEqual(again.body.invite.code, couple.body.invite.code, "cada convite tem código novo");
  const seen = await call(`/api/invites/${couple.body.invite.code}`);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.invite.used, true, "o convite anterior foi invalidado ao gerar outro");
});

test("convite: consultar códigos diferentes em sequência esbarra no limite (429), em consulta e em aceite", async () => {
  const lookups = [];
  for (let i = 0; i < 20; i++) lookups.push((await call(`/api/invites/FF-CHUTE${String(i).padStart(4, "0")}`)).status);
  assert.equal(lookups[0], 404);
  assert.ok(lookups.includes(429), String(lookups));
  const accept = await call("/api/invites/FF-OUTROCHUTE/accept", { body: {} });
  assert.equal(accept.status, 429, "o aceite divide o mesmo limite da consulta");
});

