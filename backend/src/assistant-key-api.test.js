import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

// Fase 2: chave de acesso do assistente. Servidor REAL, banco em memória, sem rede externa.
let mongo, server, base, db, alice, bob, aliceSpace, bobSpace, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
async function api(key, path, body, method = body ? "POST" : "GET") {
  const r = await fetch(`${base}/api/assistant-api/v1/${path}`, { method, headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const setFlag = (active, audience = "ALL") => db.collection("featureflags").updateOne({ key: "acesso_do_assistente" }, { $set: { key: "acesso_do_assistente", name: "Acesso do assistente", active, audience } }, { upsert: true });
const newKey = async (user, permissions, name = "Javis") => request("/api/assistant-keys", user.cookie, { name, permissions, consent: true });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("chaveassistente"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), ASSISTANT_KEY_RATE_PER_MINUTE: "12", MONGODB_URI: mongo.getUri("chaveassistente"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", RESEND_API_KEY: "", EMAIL_FROM: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", ANTHROPIC_API_KEY: "chave-de-teste", ANTHROPIC_BASE_URL: fakeUrl, ASSISTANT_DAILY_REQUESTS_PER_USER: "6", ASSISTANT_REQUESTS_PER_MINUTE: "100", ASSISTANT_MONTHLY_BUDGET_USD: "10" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { logs += chunk; }); server.stderr.on("data", (chunk) => { logs += chunk; });
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
  const fixtures = [];
  for (const email of ["alice@example.test", "bob@example.test"]) {
    const r = await request("/api/auth/register", null, { name: email.split("@")[0], email, password, acceptLegal: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    fixtures.push({ ...r.body.user, cookie: r.cookie });
  }
  [alice, bob] = fixtures;
  const individual = async (user) => (await request("/api/spaces", user.cookie)).body.spaces.find((space) => space.type === "individual")._id;
  [aliceSpace, bobSpace] = [await individual(alice), await individual(bob)];
  const launch = (user, space, type, description, amount, status, date = today) => request(`/api/spaces/${space}/transactions`, user.cookie, { type, description, amount, date, category: "Outro", status, requestId: `seed-${description}` });
  for (const created of [
    await launch(alice, aliceSpace, "receita", "Salário de teste", 1000, "pago"),
    await launch(alice, aliceSpace, "despesa", "Aluguel de teste", 100, "pendente"),
    await launch(bob, bobSpace, "despesa", "SEGREDO DO BOB", 77, "pago")
  ]) assert.equal(created.status, 201, JSON.stringify(created.body));
}, { timeout: 180000 });
after(async () => {
  if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); }
  await mongoose.disconnect(); await mongo?.stop();
});

test("a chave nasce desligada: ninguém gera chave e a API recusa", async () => {
  const flag = await db.collection("featureflags").findOne({ key: "acesso_do_assistente" });
  assert.ok(flag, "a chave deveria ser cadastrada na partida do servidor");
  assert.equal(flag.active, false);
  assert.equal((await newKey(alice, ["read"])).status, 404);
  assert.equal((await request("/api/assistant-keys", alice.cookie)).body.available, false);
  assert.equal((await request("/api/assistant-keys")).status, 401, "sem login não vê nada");
});

test("gerar: a chave aparece uma única vez e o servidor guarda só o hash", async () => {
  await setFlag(true, "ALL");
  assert.equal((await request("/api/assistant-keys", alice.cookie, { name: "Javis", permissions: ["read"] })).status, 400, "exige consentimento");
  assert.equal((await request("/api/assistant-keys", alice.cookie, { name: "Javis", permissions: ["apagar_tudo"], consent: true })).status, 400, "permissão desconhecida");
  const created = await newKey(alice, ["read", "create", "edit_own", "import_batch"]);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.match(created.body.key, /^ffk_[0-9a-f]{48}$/);
  const stored = await db.collection("assistantkeys").findOne({ _id: new mongoose.Types.ObjectId(created.body.item.id) });
  assert.notEqual(stored.keyHash, created.body.key);
  assert.equal(JSON.stringify(stored).includes(created.body.key), false, "a chave completa não é guardada");
  const listed = await request("/api/assistant-keys", alice.cookie);
  assert.equal(JSON.stringify(listed.body).includes(created.body.key), false, "a listagem nunca mostra a chave");
  alice.fullKey = created.body.key; alice.keyId = created.body.item.id;
});

test("leitura: só dados da conta dona da chave", async () => {
  const summary = await api(alice.fullKey, "summary");
  assert.equal(summary.status, 200, JSON.stringify(summary.body));
  const accounts = await api(alice.fullKey, "accounts");
  assert.equal(accounts.status, 200);
  const all = JSON.stringify((await api(alice.fullKey, "transactions?limit=50")).body);
  assert.ok(all.includes("Salário de teste"));
  assert.equal(all.includes("SEGREDO DO BOB"), false, "dado de outro usuário nunca aparece");
  const dues = await api(alice.fullKey, "dues?days=30");
  assert.ok(dues.body.vencimentos.some((item) => item.descricao === "Aluguel de teste"));
  for (const path of ["balances", "month", "categories", "recent-transactions", "spending-by-category", "reserve", "purchase-simulation?total=300&installments=3"]) {
    const r = await api(alice.fullKey, path);
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.body)}`);
  }
});

test("sem chave, chave inventada ou token de sessão: 401 claro", async () => {
  assert.equal((await api(undefined, "summary")).status, 401);
  assert.equal((await api(`ffk_${"0".repeat(48)}`, "summary")).status, 401);
  assert.equal((await api(alice.cookie.split("=")[1], "summary")).status, 401, "token de sessão não vale como chave");
  const asSession = await fetch(`${base}/api/spaces`, { headers: { Authorization: `Bearer ${alice.fullKey}` } });
  assert.equal(asSession.status, 401, "a chave também não abre as rotas normais do app");
});

test("escrita: criar, deduplicar, marcar origem 'assistente' e registrar", async () => {
  const body = { type: "despesa", description: "Café do assistente", amount: 12.5, date: today, category: "Alimentação", status: "pago", requestId: "req-1" };
  const created = await api(alice.fullKey, "transactions", body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.transaction.origin, "assistente");
  const again = await api(alice.fullKey, "transactions", body);
  assert.equal(again.body.duplicate, true);
  assert.equal(await db.collection("transactions").countDocuments({ description: "Café do assistente" }), 1);
  alice.txId = created.body.transaction.id;
  const log = (await request("/api/assistant-keys/log", alice.cookie)).body.log;
  assert.ok(log.some((row) => row.origin === "assistente" && row.entityIds?.includes(alice.txId)));
  const audit = await db.collection("auditlogs").findOne({ entityId: alice.txId });
  assert.match(audit.summary, /Assistente criou/);
});

test("editar: só o que o assistente criou, só campos permitidos", async () => {
  const ok = await api(alice.fullKey, `transactions/${alice.txId}`, { amount: 15, description: "Café corrigido" }, "PATCH");
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.transaction.amount, 15);
  assert.equal((await api(alice.fullKey, `transactions/${alice.txId}`, { type: "receita" }, "PATCH")).status, 400, "tipo não pode mudar");
  assert.equal((await api(alice.fullKey, `transactions/${alice.txId}`, { accountId: "x" }, "PATCH")).status, 400, "conta não pode mudar");
  const mine = await db.collection("transactions").findOne({ description: "Aluguel de teste" });
  const denied = await api(alice.fullKey, `transactions/${mine._id}`, { amount: 1 }, "PATCH");
  assert.equal(denied.status, 403, "lançamento feito por você no app não é do assistente");
  const others = await db.collection("transactions").findOne({ description: "SEGREDO DO BOB" });
  assert.equal((await api(alice.fullKey, `transactions/${others._id}`, { amount: 1 }, "PATCH")).status, 404, "lançamento de outro usuário não existe para esta chave");
});

test("lote: precisa de confirmação, é tudo-ou-nada e respeita o limite", async () => {
  const item = (n) => ({ type: "despesa", description: `Lote ${n}`, amount: n, date: today, category: "Outro", status: "pendente" });
  assert.equal((await api(alice.fullKey, "transactions/batch", { transactions: [item(1)] })).status, 400, "sem confirmed");
  assert.equal((await api(alice.fullKey, "transactions/batch", { confirmed: true, transactions: [item(1), { ...item(2), amount: -5 }] })).status, 400);
  assert.equal(await db.collection("transactions").countDocuments({ description: /^Lote / }), 0, "nada gravado se um item é inválido");
  assert.equal((await api(alice.fullKey, "transactions/batch", { confirmed: true, transactions: Array.from({ length: 51 }, (_, i) => item(i + 1)) })).status, 400);
  const ok = await api(alice.fullKey, "transactions/batch", { confirmed: true, transactions: [item(1), item(2), item(3)] });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.created, 3);
});

test("permissões são separadas: chave só de leitura não escreve", async () => {
  const readOnly = (await newKey(alice, ["read"], "Só leitura")).body;
  assert.equal((await api(readOnly.key, "summary")).status, 200);
  const denied = await api(readOnly.key, "transactions", { type: "despesa", description: "x", amount: 1, date: today });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, "permission_denied");
  const writeOnly = (await newKey(alice, ["create"], "Só criar")).body;
  assert.equal((await api(writeOnly.key, "summary")).status, 403, "sem 'read' não lê");
});

test("o que é proibido não existe para a chave: senha, conta, usuário, plano, permissão", async () => {
  for (const [path, method] of [["me", "DELETE"], ["me/password", "PATCH"], ["users", "GET"], ["plan", "PATCH"], ["admin/users", "GET"], ["keys", "POST"]]) {
    const r = await api(alice.fullKey, path, method === "GET" ? undefined : {}, method);
    assert.equal(r.status, 404, `${method} ${path}`);
  }
  for (const [path, method] of [["/api/me", "DELETE"], ["/api/me/password", "PATCH"], ["/api/admin/bootstrap", "GET"], ["/api/assistant-keys", "POST"]]) {
    const r = await fetch(base + path, { method, headers: { Authorization: `Bearer ${alice.fullKey}`, "Content-Type": "application/json" }, ...(method === "GET" ? {} : { body: "{}" }) });
    assert.equal(r.status, 401, `${method} ${path} com a chave do assistente`);
  }
});

test("revogar: a chave para de funcionar na hora, com mensagem clara; outro usuário não revoga", async () => {
  const victim = (await newKey(alice, ["read"], "Descartável")).body;
  assert.equal((await api(victim.key, "summary")).status, 200);
  assert.equal((await request(`/api/assistant-keys/${victim.item.id}`, bob.cookie, undefined, "DELETE")).status, 404, "outro usuário não revoga");
  assert.equal((await api(victim.key, "summary")).status, 200);
  assert.equal((await request(`/api/assistant-keys/${victim.item.id}`, alice.cookie, undefined, "DELETE")).status, 200);
  const after = await api(victim.key, "summary");
  assert.equal(after.status, 401);
  assert.equal(after.body.code, "key_revoked");
  assert.match(after.body.message, /revogada/);
  assert.equal((await request(`/api/assistant-keys/${victim.item.id}`, alice.cookie, undefined, "DELETE")).status, 404, "já revogada");
});

test("limite por minuto: depois do teto vem 429 claro", async () => {
  const key = (await newKey(bob, ["read"], "Limite")).body.key;
  let last;
  for (let i = 0; i < 14; i += 1) last = await api(key, "reserve");
  assert.equal(last.status, 429);
  assert.equal(last.body.code, "rate_limited");
});

test("limite de chaves ativas e desligar o recurso derruba o acesso", async () => {
  await setFlag(true, "ALL");
  let status = 201;
  for (let i = 0; i < 6 && status === 201; i += 1) status = (await newKey(bob, ["read"], `k${i}`)).status;
  assert.equal(status, 400, "máximo de chaves ativas");
  await setFlag(false, "ALL");
  const r = await api(alice.fullKey, "summary");
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "feature_off");
  await setFlag(true, "ALL");
});
