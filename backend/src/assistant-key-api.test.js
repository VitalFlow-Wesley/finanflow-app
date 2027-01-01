import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Fase 2: chave de acesso do assistente. Servidor REAL, banco em memória, sem rede externa.
let mongo, server, base, db, alice, bob, aliceSpace, bobSpace, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
async function api(key, path, body, method = body ? "POST" : "GET", ip) {
  const r = await fetch(`${base}/api/assistant-api/v1/${path}`, { method, headers: { "Content-Type": "application/json", ...(ip ? { "X-Forwarded-For": ip } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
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
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), ASSISTANT_KEY_FAIL_PER_MINUTE: "5", MONGODB_URI: mongo.getUri("chaveassistente"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", ASSISTANT_DAILY_REQUESTS_PER_USER: "6", ASSISTANT_REQUESTS_PER_MINUTE: "100", ASSISTANT_MONTHLY_BUDGET_USD: "10" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { logs += chunk; }); server.stderr.on("data", (chunk) => { logs += chunk; });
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

test("editar: qualquer lançamento do dono da chave, só campos permitidos", async () => {
  const ok = await api(alice.fullKey, `transactions/${alice.txId}`, { amount: 15, description: "Café corrigido" }, "PATCH");
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.transaction.amount, 15);
  assert.equal((await api(alice.fullKey, `transactions/${alice.txId}`, { accountId: "x" }, "PATCH")).status, 400, "conta inválida é recusada, nunca cai na padrão");
  assert.equal((await api(alice.fullKey, `transactions/${alice.txId}`, { spaceId: "x" }, "PATCH")).status, 400, "espaço é protegido");
  assert.equal((await api(alice.fullKey, `transactions/${alice.txId}`, { origin: "app" }, "PATCH")).status, 400, "origem é protegida");
  const mine = await db.collection("transactions").findOne({ description: "Aluguel de teste" });
  const own = await api(alice.fullKey, `transactions/${mine._id}`, { notes: "ajustado pelo assistente" }, "PATCH");
  assert.equal(own.status, 200, "lançamento feito pelo dono no app também é editável");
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
  for (let i = 0; i < 65; i += 1) last = await api(key, "reserve");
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

test("validade: a chave nasce com 90 dias; vencida é recusada com erro claro de validade", async () => {
  const created = await newKey(alice, ["read"], "Vai vencer");
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const days = (new Date(created.body.item.expiresAt) - Date.now()) / 86_400_000;
  assert.ok(days > 89.9 && days <= 90, `validade de ${days} dias`);
  assert.equal(created.body.item.state, "ativa");
  assert.equal((await api(created.body.key, "reserve")).status, 200);
  await db.collection("assistantkeys").updateOne({ _id: new mongoose.Types.ObjectId(created.body.item.id) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await api(created.body.key, "reserve");
  assert.equal(expired.status, 401);
  assert.equal(expired.body.code, "key_expired");
  assert.match(expired.body.message, /validade/);
  alice.expiredId = created.body.item.id; alice.expiredKey = created.body.key;
});

test("aviso: faltando 7 dias ou menos a chave aparece como 'vencendo'", async () => {
  const created = await newKey(alice, ["read"], "Quase vencendo");
  await db.collection("assistantkeys").updateOne({ _id: new mongoose.Types.ObjectId(created.body.item.id) }, { $set: { expiresAt: new Date(Date.now() + 5 * 86_400_000) } });
  const listed = (await request("/api/assistant-keys", alice.cookie)).body.keys.find((item) => item.id === created.body.item.id);
  assert.equal(listed.state, "vencendo");
  await request(`/api/assistant-keys/${created.body.item.id}`, alice.cookie, undefined, "DELETE");
});

test("renovar: gera chave nova com as mesmas permissões e mantém o registro antigo", async () => {
  const renewed = await request(`/api/assistant-keys/${alice.expiredId}/renew`, alice.cookie, {});
  assert.equal(renewed.status, 201, JSON.stringify(renewed.body));
  assert.notEqual(renewed.body.key, alice.expiredKey);
  assert.deepEqual(renewed.body.item.permissions, ["read"]);
  assert.equal(renewed.body.item.renewedFromId, alice.expiredId);
  assert.equal((await api(renewed.body.key, "reserve")).status, 200, "a nova funciona");
  assert.equal((await api(alice.expiredKey, "reserve")).body.code, "key_expired", "a antiga segue vencida");
  const listed = (await request("/api/assistant-keys", alice.cookie)).body.keys;
  assert.ok(listed.some((item) => item.id === alice.expiredId && item.state === "vencida"), "o registro antigo continua na lista");
  assert.equal((await request(`/api/assistant-keys/${alice.expiredId}/renew`, bob.cookie, {})).status, 404, "outro usuário não renova");
  const log = (await request("/api/assistant-keys/log", alice.cookie)).body.log;
  assert.ok(log.some((row) => row.action === "key.renew"));
});

test("IP com chaves inválidas seguidas é bloqueado, sem revelar nada; outro IP com chave válida segue normal", async () => {
  const tried = `ffk_${"a".repeat(48)}`;
  const answers = [];
  for (let i = 0; i < 5; i += 1) answers.push(await api(i % 2 ? tried : "lixo", "summary", undefined, "GET", "10.9.9.9"));
  assert.ok(answers.every((item) => item.status === 401 && item.body.code === "key_invalid"), "inexistente e malformada respondem igual");
  assert.deepEqual(answers[0].body, answers[1].body, "mesma resposta: não revela se a chave existe");
  const blocked = await api(tried, "summary", undefined, "GET", "10.9.9.9");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, "too_many_attempts");
  assert.equal((await api(alice.fullKey, "summary", undefined, "GET", "10.9.9.9")).status, 429, "do IP bloqueado nem a chave válida passa durante o minuto");
  assert.equal((await api(alice.fullKey, "summary", undefined, "GET", "10.8.8.8")).status, 200, "outro IP com chave válida segue normal");
  assert.equal((await api(alice.fullKey, "summary")).status, 200, "sem IP especial também");
  // Registro da tentativa: existe, mas nunca guarda a chave tentada nem o IP em claro.
  const rows = await db.collection("assistantkeylogs").find({ action: { $in: ["key.invalid", "key.blocked"] } }).toArray();
  assert.ok(rows.some((row) => row.action === "key.blocked"));
  const dump = JSON.stringify(rows);
  assert.equal(dump.includes(tried), false, "a chave tentada não é guardada");
  assert.equal(dump.includes("10.9.9.9"), false, "o IP não é guardado em claro");
  assert.ok(rows.length <= 4, "não enche o banco: só a primeira falha e o bloqueio por IP");
});

test("todos os usuários: chave de casal lê só o casal; chave individual não vê o parceiro; saiu do casal, perde o acesso", async () => {
  await setFlag(true, "ALL");
  const oid = (value) => new mongoose.Types.ObjectId(value);
  await db.collection("assistantkeys").updateMany({ userId: oid(alice.id || alice._id), revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }); // abre espaço no limite de chaves ativas
  const coupleId = new mongoose.Types.ObjectId();
  await db.collection("spaces").insertOne({ _id: coupleId, name: "Alice & Bob", type: "couple", ownerId: oid(alice.id || alice._id), reserve: 0, createdAt: new Date(), updatedAt: new Date() });
  const memberRows = [alice, bob].map((user) => ({ spaceId: coupleId, userId: oid(user.id || user._id), role: "member", createdAt: new Date(), updatedAt: new Date() }));
  await db.collection("members").insertMany(memberRows);

  // Chave individual (padrão): nada do parceiro.
  const own = await request("/api/assistant-keys", alice.cookie, { name: "Só minha", permissions: ["read", "create"], consent: true });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  assert.equal(own.body.item.scope, "individual");
  assert.equal(JSON.stringify((await api(own.body.key, "transactions?limit=50")).body).includes("SEGREDO DO BOB"), false);

  // Chave do casal: lê os dois lados, mas só nesse casal.
  const couple = await request("/api/assistant-keys", alice.cookie, { name: "Casal", permissions: ["read", "create"], scope: "couple", consent: true });
  assert.equal(couple.status, 201, JSON.stringify(couple.body));
  assert.equal(couple.body.item.scope, "couple");
  const seen = JSON.stringify((await api(couple.body.key, "transactions?limit=50")).body);
  assert.ok(seen.includes("Salário de teste") && seen.includes("SEGREDO DO BOB"), "o casal enxerga os dois lados");

  // Escrita da chave do casal sempre vai para o espaço individual de quem gerou a chave.
  const created = await api(couple.body.key, "transactions", { type: "despesa", description: "Mercado do casal", amount: 12, date: today, category: "Outro", status: "pago", requestId: "casal-1" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const stored = await db.collection("transactions").findOne({ description: "Mercado do casal" });
  assert.equal(String(stored.spaceId), String(aliceSpace), "escrita só no espaço individual do dono da chave");

  // Quem não está no casal não consegue gerar chave de casal; e nunca usa a de outra pessoa.
  const carolReg = await cadastrar((c, b) => request(c, null, b), { name: "carol", email: "carol@example.test", password, acceptLegal: true });
  assert.equal(carolReg.status, 200, JSON.stringify(carolReg.body));
  const carol = { ...carolReg.body.user, cookie: carolReg.cookie };
  assert.equal((await request("/api/assistant-keys", carol.cookie, { name: "Carol", permissions: ["read"], scope: "couple", consent: true })).status, 400);
  const carolKey = await request("/api/assistant-keys", carol.cookie, { name: "Carol", permissions: ["read"], consent: true });
  assert.equal(carolKey.status, 201, "usuário comum gera a própria chave");
  const carolSees = JSON.stringify((await api(carolKey.body.key, "transactions?limit=50")).body);
  assert.equal(carolSees.includes("SEGREDO DO BOB") || carolSees.includes("Salário de teste"), false, "outro usuário não vê nada do casal");
  assert.equal((await request("/api/assistant-keys", alice.cookie, { name: "Inválida", permissions: ["read"], scope: "todos", consent: true })).status, 400);

  // Renovar mantém o escopo enquanto ainda for do casal.
  const renewed = await request(`/api/assistant-keys/${couple.body.item.id}/renew`, alice.cookie, {}, "POST");
  assert.equal(renewed.status, 201, JSON.stringify(renewed.body));
  assert.equal(renewed.body.item.scope, "couple");

  // Saiu do casal: a chave de casal para na hora; a individual continua.
  await db.collection("members").deleteOne({ spaceId: coupleId, userId: oid(alice.id || alice._id) });
  const after = await api(renewed.body.key, "summary");
  assert.equal(after.status, 403);
  assert.equal(after.body.code, "space_unavailable");
  assert.equal((await api(own.body.key, "summary")).status, 200);
  assert.equal((await request(`/api/assistant-keys/${couple.body.item.id}/renew`, alice.cookie, {}, "POST")).status, 400, "não renova chave de casal depois de sair");
});

test("liberação para todos: a migração troca ADMINS por ALL uma única vez e respeita o interruptor", async () => {
  await db.collection("featureflags").updateOne({ key: "acesso_do_assistente" }, { $set: { audience: "ADMINS", active: true }, $unset: { rolloutAllAt: "" } });
  const { seedAdminDefaults } = await import("./admin.js");
  await seedAdminDefaults();
  let flag = await db.collection("featureflags").findOne({ key: "acesso_do_assistente" });
  assert.equal(flag.audience, "ALL");
  assert.equal(flag.active, true, "o interruptor do admin não é mexido");
  assert.ok(flag.rolloutAllAt);
  await db.collection("featureflags").updateOne({ key: "acesso_do_assistente" }, { $set: { audience: "ADMINS" } });
  await seedAdminDefaults();
  flag = await db.collection("featureflags").findOne({ key: "acesso_do_assistente" });
  assert.equal(flag.audience, "ADMINS", "mudança manual posterior não é desfeita");
});

test("transferência entre contas próprias: a API do assistente debita a origem e credita o destino (caso real Nubank → Banco PAN)", async () => {
  await db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { key: "multiconta", name: "Multiconta", active: true, audience: "ALL" } }, { upsert: true });
  const reg = await cadastrar((c, b) => request(c, null, b), { name: "transf", email: "transf-real2@example.test", password, acceptLegal: true });
  assert.equal(reg.status, 200, JSON.stringify(reg.body));
  const carol = { ...reg.body.user, cookie: reg.cookie };
  const space = (await request("/api/spaces", carol.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  const nubank = (await request(`/api/spaces/${space}/accounts`, carol.cookie, { name: "Nubank", balance: 1183.61 })).body.account;
  const pan = (await request(`/api/spaces/${space}/accounts`, carol.cookie, { name: "Banco PAN", balance: 0 })).body.account;
  assert.ok(nubank && pan);
  const transfer = await request(`/api/spaces/${space}/transfers`, carol.cookie, { fromAccountId: nubank._id, toAccountId: pan._id, amount: 1000, date: today });
  assert.equal(transfer.status, 201, JSON.stringify(transfer.body));
  await setFlag(true, "ALL");
  const created = await newKey(carol, ["read"], "Carol");
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const key = created.body.key;
  for (const path of ["balances", "accounts"]) {
    const r = await api(key, path);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const byName = Object.fromEntries(r.body.contas.map((c) => [c.nome, c.saldoAtual]));
    assert.equal(byName["Nubank"], 183.61, `${path}: ${JSON.stringify(r.body)}`);
    assert.equal(byName["Banco PAN"], 1000, `${path}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.semContaDefinida, 0, `${path}: nada em "sem conta definida"`);
    assert.equal(r.body.saldoTotal, 1183.61, `${path}: total igual ao app`);
  }
  const summary = await api(key, "summary");
  assert.equal(summary.status, 200, JSON.stringify(summary.body));
  assert.equal(JSON.stringify(summary.body).includes("sem conta"), false);
  const month = await api(key, "month");
  assert.equal(month.body.receitas ?? 0, 0, "transferência não é receita");
  assert.equal(month.body.despesas ?? 0, 0, "transferência não é despesa");
});

test("assistente lança, edita e exclui; vai para a lixeira com quem apagou e volta ao restaurar", async () => {
  await setFlag(true, "ALL");
  const made = await newKey(alice, ["read", "create", "edit_own"], "Javis lixeira");
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const key = made.body.key, keyId = made.body.item.id;
  const created = await api(key, "transactions", { type: "despesa", description: "Lançado errado", amount: 99, date: today, category: "Outro", status: "pago", requestId: "lixeira-1" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.transaction.id;
  // sem a permissão de excluir: recusado
  assert.equal((await api(key, `transactions/${id}`, undefined, "DELETE")).status, 403);
  // o dono liga "excluir" na tela; só edit_own/delete_own podem ser alterados assim
  assert.equal((await request(`/api/assistant-keys/${keyId}/permissions`, alice.cookie, { read: false }, "PATCH")).status, 400);
  assert.equal((await request(`/api/assistant-keys/${keyId}/permissions`, bob.cookie, { delete_own: true }, "PATCH")).status, 404, "chave de outra pessoa");
  const on = await request(`/api/assistant-keys/${keyId}/permissions`, alice.cookie, { delete_own: true }, "PATCH");
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.ok(on.body.item.permissions.includes("delete_own"));
  // edita: aparece "editado pelo assistente"
  assert.equal((await api(key, `transactions/${id}`, { amount: 12.5, description: "Corrigido" }, "PATCH")).status, 200);
  const listed = (await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie)).body.transactions.find((item) => item._id === id);
  assert.equal(listed.editedBy.kind, "assistente");
  assert.equal(listed.editedBy.name, "Javis lixeira");
  // exclui: some da lista, vai para a lixeira
  const del = await api(key, `transactions/${id}`, undefined, "DELETE");
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal((await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie)).body.transactions.some((item) => item._id === id), false);
  const trash = (await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body.items;
  const item = trash.find((row) => row.description === "Corrigido");
  assert.ok(item, JSON.stringify(trash));
  assert.equal(item.deletedBy.kind, "assistente");
  assert.equal(item.deletedBy.name, "Javis lixeira");
  assert.equal(item.amount, 12.5);
  assert.equal((await request(`/api/spaces/${bobSpace}/trash`, bob.cookie)).body.items.some((row) => row.description === "Corrigido"), false, "lixeira é de cada um");
  // restaura: volta à lista e sai da lixeira
  const back = await request(`/api/spaces/${aliceSpace}/history/${item.id}/restore`, alice.cookie, {});
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.equal((await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie)).body.transactions.some((row) => row._id === id && row.description === "Corrigido"), true);
  assert.equal((await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body.items.some((row) => row.id === item.id), false);
  // exclusão pelo app (dono) também vai para a lixeira, marcada como "dono"
  const mine = (await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie)).body.transactions.find((row) => row.description === "Aluguel de teste");
  assert.equal((await request(`/api/spaces/${aliceSpace}/transactions/${mine._id}`, alice.cookie, undefined, "DELETE")).status, 200);
  const trash2 = (await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body.items.find((row) => row.description === "Aluguel de teste");
  assert.equal(trash2.deletedBy.kind, "dono");
  assert.equal((await request(`/api/spaces/${aliceSpace}/history/${trash2.id}/restore`, alice.cookie, {})).status, 200);
  // desliga: volta a recusar
  await request(`/api/assistant-keys/${keyId}/permissions`, alice.cookie, { delete_own: false }, "PATCH");
  assert.equal((await api(key, `transactions/${id}`, undefined, "DELETE")).status, 403);
});

// ---------- paridade total entre criar e editar (21/12/2026) ----------
const setMulti = (active) => db.collection("featureflags").updateOne({ key: "multiconta" }, { $set: { key: "multiconta", name: "Multiconta", active, audience: "ALL" } }, { upsert: true });
// Sem cadastro novo (o servidor limita cadastros): reaproveita alice e bob e libera as vagas de chave deles.
const freeKeys = (...users) => db.collection("assistantkeys").updateMany({ userId: { $in: users.map((user) => new mongoose.Types.ObjectId(user._id || user.id)) } }, { $set: { revokedAt: new Date() } });
const listAll = async (key) => (await api(key, "transactions?limit=50")).body.lancamentos;

test("paridade: todo campo aceito na criação é aceito na edição, com a mesma validação", async () => {
  await setFlag(true, "ALL"); await setMulti(false); await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "create", "edit_own"], "Paridade")).body.key;
  const full = { type: "despesa", description: "Lançamento completo", amount: 285.82, date: today, time: "10:30", status: "pendente", fundingSource: "cash", category: "Mercado", paymentMethod: "Pix", notes: "obs original", reminderDays: [1], responsibleName: "Ana", requestId: "paridade-1" };
  const created = await api(key, "transactions", full);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.transaction.id;
  // a leitura devolve id e TODOS os campos, para conferir antes de editar
  const row = (await listAll(key)).find((item) => item.id === id);
  for (const [field, value] of Object.entries({ type: "despesa", description: "Lançamento completo", amount: 285.82, date: today, time: "10:30", status: "pendente", fundingSource: "cash", category: "Mercado", paymentMethod: "Pix", notes: "obs original", responsibleName: "Ana", origin: "assistente" })) assert.equal(row[field], value, `leitura: ${field}`);
  assert.deepEqual(row.reminderDays, [1]);
  assert.ok(row.accountId, "leitura devolve accountId");
  assert.equal(row.editavelPeloAssistente, true);
  // cada campo da criação, um por vez, pelo PATCH
  const changes = { type: "receita", description: "Descrição nova", amount: 300.1, date: "2026-12-30", time: "08:05", status: "pago", fundingSource: "meal", category: "Salário", paymentMethod: "Cartão de débito", notes: "obs nova", reminderDays: [3, 0], responsibleName: "Bia" };
  for (const [field, value] of Object.entries(changes)) {
    const r = await api(key, `transactions/${id}`, { [field]: value }, "PATCH");
    assert.equal(r.status, 200, `${field}: ${JSON.stringify(r.body)}`);
    assert.deepEqual(r.body.transaction[field], value, `PATCH ${field}`);
  }
  const after = (await listAll(key)).find((item) => item.id === id);
  for (const [field, value] of Object.entries(changes)) assert.deepEqual(after[field], value, `leitura depois: ${field}`);
  assert.equal(after.lastEditedByKind, "assistente");
  // mesma validação da criação: valor/tipo/status/data inválidos são recusados
  for (const bad of [{ amount: 0 }, { amount: "abc" }, { type: "transferencia" }, { status: "talvez" }, { date: "31/12/2026" }, { fundingSource: "pix" }, { reminderDays: [9] }, { description: "" }])
    assert.equal((await api(key, `transactions/${id}`, bad, "PATCH")).status, 400, JSON.stringify(bad));
  // meta: goalTarget editável; sai ao deixar de ser meta
  assert.equal((await api(key, `transactions/${id}`, { type: "meta", goalTarget: 5000 }, "PATCH")).body.transaction.goalTarget, 5000);
  assert.equal((await api(key, `transactions/${id}`, { goalTarget: 6000 }, "PATCH")).body.transaction.goalTarget, 6000);
  assert.equal((await api(key, `transactions/${id}`, { type: "despesa" }, "PATCH")).body.transaction.goalTarget, undefined);
  // protegidos e desconhecidos: erro claro, nada gravado
  for (const field of ["spaceId", "createdBy", "origin", "assistantKeyId", "seriesId", "recurrence", "installmentCount", "lastEditedByName", "requestId"]) {
    const r = await api(key, `transactions/${id}`, { [field]: "x" }, "PATCH");
    assert.equal(r.status, 400, field); assert.match(r.body.message, /protegidos/, field);
  }
  const unknown = await api(key, `transactions/${id}`, { corDoCartao: "azul" }, "PATCH");
  assert.equal(unknown.status, 400); assert.match(unknown.body.message, /desconhecidos/);
  assert.equal((await api(key, `transactions/${id}`, {}, "PATCH")).status, 400, "corpo vazio");
  const stored = await db.collection("transactions").findOne({ _id: new mongoose.Types.ObjectId(id) });
  assert.equal(String(stored.spaceId), aliceSpace); assert.equal(stored.origin, "assistente");
  const audit = await db.collection("auditlogs").find({ entityId: id }).toArray();
  assert.ok(audit.filter((row) => row.action === "update" && row.actorKind === "assistente").length >= 5, "cada edição fica no registro");
});

test("contas: /accounts e /balances devolvem o id; criar na conta certa; trocar Nubank por Banco PAN; recusar conta de outro espaço", async () => {
  await setFlag(true, "ALL"); await setMulti(true); await freeKeys(alice, bob);
  const carol = { ...alice, space: aliceSpace }, dave = { ...bob, space: bobSpace };
  const nubank = (await request(`/api/spaces/${carol.space}/accounts`, carol.cookie, { name: "Nubank", balance: 1000 })).body.account;
  const pan = (await request(`/api/spaces/${carol.space}/accounts`, carol.cookie, { name: "Banco PAN", balance: 0 })).body.account;
  const daveAccount = (await request(`/api/spaces/${dave.space}/accounts`, dave.cookie, { name: "Conta do Dave", balance: 50 })).body.account;
  assert.ok(nubank && pan && daveAccount);
  const key = (await newKey(carol, ["read", "create", "edit_own", "delete_own"], "Carol PAN")).body.key;
  for (const path of ["accounts", "balances"]) {
    const r = await api(key, path);
    const byName = Object.fromEntries(r.body.contas.map((c) => [c.nome, c]));
    assert.equal(byName["Nubank"].id, nubank._id, `${path}: id da Nubank`);
    assert.equal(byName["Banco PAN"].id, pan._id, `${path}: id do Banco PAN`);
    assert.equal(typeof byName["Nubank"].saldoAtual, "number");
  }
  // criar já na conta certa, com o id vindo de /accounts
  const created = await api(key, "transactions", { type: "despesa", description: "Compra errada na Nubank", amount: 285.82, date: today, category: "Outro", status: "pago", accountId: nubank._id, requestId: "pan-1" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.transaction.accountId, nubank._id);
  const id = created.body.transaction.id;
  const saldo = async (name) => (await api(key, "balances")).body.contas.find((c) => c.nome === name).saldoAtual;
  assert.equal(await saldo("Nubank"), 714.18);
  // trocar a conta: Nubank → Banco PAN (o caso real de 21/12/2026)
  const moved = await api(key, `transactions/${id}`, { accountId: pan._id }, "PATCH");
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.transaction.accountId, pan._id);
  assert.equal(await saldo("Nubank"), 1000);
  assert.equal(await saldo("Banco PAN"), -285.82);
  assert.equal((await listAll(key)).find((item) => item.id === id).accountId, pan._id, "a leitura mostra a conta nova");
  // editar outro campo sem mandar conta NÃO mexe na conta
  assert.equal((await api(key, `transactions/${id}`, { notes: "só observação" }, "PATCH")).body.transaction.accountId, pan._id);
  // conta de outro espaço, inexistente e malformada: recusadas com erro claro, e o lançamento fica onde estava
  for (const bad of [daveAccount._id, new mongoose.Types.ObjectId().toString(), "nao-e-id"]) {
    const r = await api(key, `transactions/${id}`, { accountId: bad }, "PATCH");
    assert.equal(r.status, 400, bad); assert.match(r.body.message, /Conta inválida/, bad);
    const c = await api(key, "transactions", { type: "despesa", description: "não deve nascer", amount: 1, date: today, accountId: bad });
    assert.equal(c.status, 400, `criação com ${bad}`);
  }
  assert.equal(await db.collection("transactions").countDocuments({ description: "não deve nascer" }), 0);
  assert.equal((await listAll(key)).find((item) => item.id === id).accountId, pan._id);
  // conta arquivada não recebe lançamento
  assert.equal((await request(`/api/spaces/${carol.space}/accounts/${nubank._id}`, carol.cookie, { name: "Nubank", archived: true }, "PUT")).status, 200);
  const archived = await api(key, `transactions/${id}`, { accountId: nubank._id }, "PATCH");
  assert.equal(archived.status, 400, JSON.stringify(archived.body)); assert.match(archived.body.message, /arquivada/);
  // exclusão continua indo para a lixeira
  assert.equal((await api(key, `transactions/${id}`, undefined, "DELETE")).status, 200);
});

test("Múltiplas contas desligadas: pedir outra conta é recusado (não é ignorado em silêncio)", async () => {
  await setFlag(true, "ALL"); await setMulti(false); await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "create", "edit_own"], "Sem multi")).body.key;
  const made = await api(key, "transactions", { type: "despesa", description: "Sem multiconta", amount: 5, date: today, requestId: "sem-multi-1" });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.transaction.id, principal = made.body.transaction.accountId;
  assert.ok(principal);
  assert.equal((await api(key, `transactions/${id}`, { accountId: principal }, "PATCH")).status, 200, "a própria conta principal é aceita");
  const other = await api(key, `transactions/${id}`, { accountId: new mongoose.Types.ObjectId().toString() }, "PATCH");
  assert.equal(other.status, 400); assert.match(other.body.message, /múltiplas contas/i);
  assert.equal((await api(key, "transactions", { type: "despesa", description: "x", amount: 1, date: today, accountId: new mongoose.Types.ObjectId().toString() })).status, 400);
});

test("parcela/recorrência: edita só a linha do assistente sem quebrar a série; excluir a série exige confirmação explícita", async () => {
  await setFlag(true, "ALL"); await setMulti(false); await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "create", "edit_own", "delete_own"], "Série")).body.key;
  const made = await api(key, "transactions", { type: "despesa", description: "Parcela 1", amount: 100, date: today, status: "pendente", requestId: "serie-1" });
  const id = made.body.transaction.id;
  const base = await db.collection("transactions").findOne({ _id: new mongoose.Types.ObjectId(id) });
  // simula a série (o app a monta; a API do assistente não cria série): 3 parcelas com o mesmo seriesId
  const seriesId = "serie-teste-paridade";
  await db.collection("transactions").updateOne({ _id: base._id }, { $set: { seriesId, installmentNumber: 1, installmentCount: 3, totalAmount: 300 } });
  await db.collection("transactions").insertMany([2, 3].map((n) => ({ ...base, _id: new mongoose.Types.ObjectId(), description: `Parcela ${n}`, seriesId, installmentNumber: n, installmentCount: 3, totalAmount: 300, requestId: undefined, origin: "app" })));
  const edited = await api(key, `transactions/${id}`, { amount: 120, status: "pago", category: "Casa" }, "PATCH");
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.transaction.amount, 120);
  assert.equal(edited.body.transaction.seriesId, seriesId);
  assert.equal(edited.body.transaction.installmentCount, 3);
  const rows = await db.collection("transactions").find({ seriesId }).sort({ installmentNumber: 1 }).toArray();
  assert.equal(rows.length, 3, "a série continua com as 3 parcelas");
  assert.deepEqual(rows.map((row) => row.amount), [120, 100, 100], "só a parcela editada mudou");
  assert.deepEqual(rows.map((row) => row.installmentNumber), [1, 2, 3]);
  assert.equal(rows[0].totalAmount, 300, "estrutura da série intocada");
  assert.equal((await api(key, `transactions/${id}`, { installmentCount: 5 }, "PATCH")).status, 400, "estrutura da série é protegida");
  const del = await api(key, `transactions/${id}`, undefined, "DELETE");
  assert.equal(del.status, 409); assert.equal(del.body.code, "series_confirm"); assert.equal(del.body.count, 3); assert.match(del.body.message, /serie=true/);
  assert.equal(await db.collection("transactions").countDocuments({ seriesId }), 3);
  // parcela criada pelo app também é editável, e só ela muda
  assert.equal((await api(key, `transactions/${rows[1]._id}`, { amount: 90 }, "PATCH")).status, 200);
  // com serie=true a série inteira vai para a lixeira num item só, e volta inteira ao restaurar
  const all = await api(key, `transactions/${id}?serie=true`, undefined, "DELETE");
  assert.equal(all.status, 200, JSON.stringify(all.body)); assert.equal(all.body.count, 3);
  assert.equal(await db.collection("transactions").countDocuments({ seriesId }), 0);
  const item = (await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body.items.find((row) => row.count === 3);
  assert.equal(item.deletedBy.name, "Série");
  assert.equal((await request(`/api/spaces/${aliceSpace}/history/${item.id}/restore`, alice.cookie, {})).status, 200);
  assert.equal(await db.collection("transactions").countDocuments({ seriesId }), 3);
});

// ---------- autonomia total nos lançamentos do dono (27/12/2026) ----------
const oid = (value) => new mongoose.Types.ObjectId(String(value));
const seed = async (user, space, description, extra = {}) => {
  const r = await request(`/api/spaces/${space}/transactions`, user.cookie, { type: "despesa", description, amount: 40, date: today, category: "Outro", status: "pago", requestId: `aut-${description}`, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return db.collection("transactions").findOne({ description });
};

test("autonomia: edita lançamento criado pelo dono no app e grava quem editou", async () => {
  await setFlag(true, "ALL"); await setMulti(false); await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "edit_own"], "Javis total")).body.key;
  const row = await seed(alice, aliceSpace, "Feito no app");
  assert.equal((await listAll(key)).find((item) => item.id === String(row._id)).editavelPeloAssistente, true);
  const r = await api(key, `transactions/${row._id}`, { amount: 55 }, "PATCH");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const stored = await db.collection("transactions").findOne({ _id: row._id });
  assert.equal(stored.amount, 55);
  assert.equal(stored.origin, "app", "a origem não muda");
  assert.equal(String(stored.createdBy), String(row.createdBy), "quem criou não muda");
  assert.equal(stored.lastEditedByKind, "assistente");
  assert.equal(stored.lastEditedByName, "Javis total");
  assert.ok(stored.lastEditedAt instanceof Date);
  const audit = await db.collection("auditlogs").findOne({ entityId: String(row._id), action: "update" });
  assert.equal(audit.actorKind, "assistente"); assert.equal(audit.actorName, "Javis total");
  assert.equal(audit.before.amount, 40); assert.equal(audit.after.amount, 55);
});

test("autonomia: exclui para a lixeira lançamento criado pelo dono, com autoria, e o dono restaura", async () => {
  await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "delete_own"], "Javis total")).body.key;
  const row = await seed(alice, aliceSpace, "Apagar do app");
  const r = await api(key, `transactions/${row._id}`, undefined, "DELETE");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(await db.collection("transactions").countDocuments({ _id: row._id }), 0);
  const item = (await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body.items.find((entry) => entry.description === "Apagar do app");
  assert.deepEqual(item.deletedBy, { kind: "assistente", name: "Javis total" });
  assert.ok(item.deletedAt);
  assert.equal((await request(`/api/spaces/${aliceSpace}/history/${item.id}/restore`, alice.cookie, {})).status, 200);
  const back = await db.collection("transactions").findOne({ _id: row._id });
  assert.equal(back.origin, "app"); assert.equal(back.amount, 40);
});

test("autonomia: conta mensal com serie=true tira só os meses pendentes; os pagos ficam", async () => {
  await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "delete_own"], "Mensal")).body.key;
  await seed(alice, aliceSpace, "Internet mensal", { recurrence: "monthly" });
  const rows = await db.collection("transactions").find({ description: "Internet mensal" }).sort({ date: 1 }).toArray();
  assert.ok(rows.length > 2); assert.equal(rows[0].status, "pago");
  assert.equal((await api(key, `transactions/${rows[1]._id}`, undefined, "DELETE")).body.count, rows.length - 1);
  const r = await api(key, `transactions/${rows[1]._id}?serie=true`, undefined, "DELETE");
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.count, rows.length - 1);
  const left = await db.collection("transactions").find({ description: "Internet mensal" }).toArray();
  assert.deepEqual(left.map((row) => [row.status, row.recurrence]), [["pago", "none"]]);
});

test("autonomia: transferências seguem as travas do app", async () => {
  await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "edit_own", "delete_own"], "Transf")).body.key;
  const base = { spaceId: oid(aliceSpace), amount: 5, date: today, status: "pago", createdBy: oid(alice.id || alice._id), createdAt: new Date(), updatedAt: new Date() };
  const own = { ...base, _id: new mongoose.Types.ObjectId(), type: "transferencia", description: "Entre contas minhas" };
  const person = { ...base, _id: new mongoose.Types.ObjectId(), type: "transferencia_enviada", description: "Para outra pessoa" };
  await db.collection("transactions").insertMany([own, person]);
  const seen = await listAll(key);
  assert.equal(seen.find((item) => item.id === String(person._id)).editavelPeloAssistente, false);
  assert.equal(seen.find((item) => item.id === String(own._id)).editavelPeloAssistente, true);
  const locked = await api(key, `transactions/${person._id}`, { type: "despesa" }, "PATCH");
  assert.equal(locked.status, 409); assert.equal(locked.body.code, "transfer_locked");
  // entre contas próprias: sem virar despesa/receita não edita; virando, limpa a conta de destino
  assert.equal((await api(key, `transactions/${own._id}`, { amount: 6 }, "PATCH")).body.code, "transfer_locked");
  await db.collection("transactions").updateOne({ _id: own._id }, { $set: { toAccountId: new mongoose.Types.ObjectId() } });
  const converted = await api(key, `transactions/${own._id}`, { type: "despesa" }, "PATCH");
  assert.equal(converted.status, 200, JSON.stringify(converted.body));
  assert.equal(converted.body.transaction.type, "despesa");
  assert.equal(converted.body.transaction.toAccountId, null);
  assert.equal((await api(key, `transactions/${person._id}`, undefined, "DELETE")).body.code, "transfer_locked");
  assert.equal(await db.collection("transactions").countDocuments({ _id: person._id }), 1);
  assert.equal((await api(key, `transactions/${own._id}`, undefined, "DELETE")).status, 200);
});

test("autonomia: outro usuário continua barrado; no casal só a chave de casal alcança o parceiro, e perde ao sair", async () => {
  await freeKeys(alice, bob);
  const row = await seed(bob, bobSpace, "Lançamento do Bob");
  const perms = ["read", "edit_own", "delete_own"];
  const own = (await newKey(alice, perms, "Individual")).body.key;
  const barred = async (key, status) => {
    assert.equal((await api(key, `transactions/${row._id}`, { amount: 1 }, "PATCH")).status, status);
    assert.equal((await api(key, `transactions/${row._id}`, undefined, "DELETE")).status, status);
    assert.equal((await db.collection("transactions").findOne({ _id: row._id })).amount, 40, "intocado");
  };
  await barred(own, 404);
  const coupleId = new mongoose.Types.ObjectId();
  await db.collection("members").deleteMany({ userId: oid(bob.id || bob._id), spaceId: { $ne: oid(bobSpace) } });
  await db.collection("spaces").insertOne({ _id: coupleId, name: "Casal autonomia", type: "couple", ownerId: oid(alice.id || alice._id), reserve: 0, createdAt: new Date(), updatedAt: new Date() });
  await db.collection("members").insertMany([alice, bob].map((user) => ({ spaceId: coupleId, userId: oid(user.id || user._id), role: "member", createdAt: new Date(), updatedAt: new Date() })));
  await barred(own, 404); // chave individual não ganha o parceiro por estar no casal
  const made = await request("/api/assistant-keys", alice.cookie, { name: "Casal total", permissions: perms, scope: "couple", consent: true });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const couple = made.body.key;
  const edited = await api(couple, `transactions/${row._id}`, { notes: "ok" }, "PATCH");
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const stored = await db.collection("transactions").findOne({ _id: row._id });
  assert.equal(String(stored.spaceId), String(bobSpace), "continua no espaço do parceiro");
  assert.equal(String(stored.accountId), String(row.accountId), "e na conta do parceiro");
  assert.equal(String(stored.createdBy), String(row.createdBy));
  assert.equal(stored.lastEditedByName, "Casal total");
  // o dono do lançamento vê na própria lixeira e restaura, mesmo sem ter sido ele a excluir
  assert.equal((await api(couple, `transactions/${row._id}`, undefined, "DELETE")).status, 200);
  const item = (await request(`/api/spaces/${bobSpace}/trash`, bob.cookie)).body.items.find((entry) => entry.description === "Lançamento do Bob");
  assert.deepEqual(item?.deletedBy, { kind: "assistente", name: "Casal total" });
  assert.equal((await request(`/api/spaces/${bobSpace}/history/${item.id}/restore`, bob.cookie, {})).status, 200);
  await db.collection("members").deleteOne({ spaceId: coupleId, userId: oid(alice.id || alice._id) });
  await barred(couple, 403);
});

// ---------- saldo inicial da conta (27/12/2026) ----------
const newAccount = async (user, space, name, balance) => {
  const r = await request(`/api/spaces/${space}/accounts`, user.cookie, { name, balance });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.account;
};
const storedAccount = (id) => db.collection("accounts").findOne({ _id: oid(id) });

test("saldo inicial: edita positivo, negativo e zero, só o saldo muda, e fica na auditoria", async () => {
  await setFlag(true, "ALL"); await setMulti(true); await freeKeys(alice, bob);
  const key = (await newKey(alice, ["read", "create", "edit_own"], "Javis saldo")).body.key;
  const account = await newAccount(alice, aliceSpace, "Conta saldo", 100);
  assert.equal((await api(key, "transactions", { type: "despesa", description: "Gasto da conta saldo", amount: 30, date: today, status: "pago", accountId: account._id })).status, 201);
  const original = await storedAccount(account._id);
  for (const [sent, saved] of [[2500.5, 2500.5], [-35.49, -35.49], [0, 0], [10.239, 10.24]]) {
    const r = await api(key, `accounts/${account._id}`, { initialBalance: sent }, "PATCH");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, { conta: { id: account._id, principal: false, nome: "Conta saldo", saldoAtual: Math.round((saved - 30) * 100) / 100, saldoInicial: saved, arquivada: false } });
    assert.deepEqual((await api(key, "accounts")).body.contas.find((item) => item.id === account._id), r.body.conta, "mesmo formato de GET /accounts");
  }
  const { balance, updatedAt, ...rest } = await storedAccount(account._id);
  const { balance: _balance, updatedAt: _updatedAt, ...restBefore } = original;
  assert.equal(balance, 10.24); assert.ok(updatedAt);
  assert.deepEqual(rest, restBefore, "nenhum outro campo da conta muda");
  const audits = await db.collection("auditlogs").find({ entityId: account._id, action: "update" }).sort({ createdAt: 1 }).toArray();
  assert.deepEqual(audits.map((row) => [row.before.balance, row.after.balance]), [[100, 2500.5], [2500.5, -35.49], [-35.49, 0], [0, 10.24]]);
  for (const row of audits) {
    assert.equal(row.entityType, "account"); assert.equal(String(row.spaceId), aliceSpace);
    assert.equal(row.actorKind, "assistente"); assert.equal(row.actorName, "Javis saldo");
    assert.match(row.summary, /Conta saldo/);
  }
  const log = (await request("/api/assistant-keys/log", alice.cookie)).body.log;
  assert.ok(log.some((row) => row.action === "PATCH /api/assistant-api/v1/accounts/:id" && row.status === 200 && row.entityIds.includes(account._id)));
});

test("saldo inicial: sem edit_own é 403 e nada muda", async () => {
  await freeKeys(alice, bob);
  const account = await newAccount(alice, aliceSpace, "Conta sem permissão", 70);
  const key = (await newKey(alice, ["read", "create", "delete_own", "import_batch"], "Sem editar")).body.key;
  const r = await api(key, `accounts/${account._id}`, { initialBalance: 1 }, "PATCH");
  assert.equal(r.status, 403); assert.equal(r.body.code, "permission_denied");
  assert.equal((await storedAccount(account._id)).balance, 70);
});

test("saldo inicial: valor inválido, corpo vazio, campo extra e conta arquivada são 400, sem gravar nada", async () => {
  await freeKeys(alice, bob);
  const key = (await newKey(alice, ["edit_own"], "Validação")).body.key;
  const account = await newAccount(alice, aliceSpace, "Conta validação", 70);
  const patch = (body) => api(key, `accounts/${account._id}`, body, "PATCH");
  for (const bad of ["abc", "", "10", null, true, [5], {}, 1e15, -1e15]) {
    const r = await patch({ initialBalance: bad });
    assert.equal(r.status, 400, JSON.stringify(bad)); assert.match(r.body.message, /saldo/i);
  }
  for (const body of [{}, []]) assert.equal((await patch(body)).status, 400, "corpo sem o campo");
  for (const field of ["name", "isPrimary", "archived", "balance", "spaceId", "saldoInicial"]) {
    const r = await patch({ initialBalance: 5, [field]: "x" });
    assert.equal(r.status, 400, field);
    assert.match(r.body.message, new RegExp(`${field}.*initialBalance`), "lista o campo recusado e o aceito");
  }
  assert.equal((await storedAccount(account._id)).balance, 70);
  assert.equal((await request(`/api/spaces/${aliceSpace}/accounts/${account._id}`, alice.cookie, { archived: true }, "PUT")).status, 200);
  const archived = await patch({ initialBalance: 5 });
  assert.equal(archived.status, 400); assert.match(archived.body.message, /arquivada/);
  assert.equal((await storedAccount(account._id)).balance, 70);
  assert.equal(await db.collection("auditlogs").countDocuments({ entityId: account._id, actorKind: "assistente" }), 0);
});

test("saldo inicial: fora do escopo é 404 igual a inexistente; a chave de casal alcança o parceiro", async () => {
  await freeKeys(alice, bob);
  const account = await newAccount(bob, bobSpace, "Conta do Bob saldo", 50);
  const own = (await newKey(alice, ["read", "edit_own"], "Individual saldo")).body.key;
  const missing = await api(own, `accounts/${new mongoose.Types.ObjectId()}`, { initialBalance: 1 }, "PATCH");
  assert.equal(missing.status, 404); assert.equal(missing.body.code, "not_found");
  // corpo inválido também não revela que a conta existe
  for (const [id, body] of [[account._id, { initialBalance: 1 }], [account._id, { name: "x" }], ["nao-e-id", { initialBalance: 1 }]]) {
    assert.deepEqual(await api(own, `accounts/${id}`, body, "PATCH"), missing);
  }
  assert.equal((await storedAccount(account._id)).balance, 50);

  const coupleId = new mongoose.Types.ObjectId(), users = [alice, bob].map((user) => oid(user.id || user._id));
  await db.collection("members").deleteMany({ userId: { $in: users }, spaceId: { $nin: [oid(aliceSpace), oid(bobSpace)] } });
  await db.collection("spaces").insertOne({ _id: coupleId, name: "Casal saldo", type: "couple", ownerId: users[0], reserve: 0, createdAt: new Date(), updatedAt: new Date() });
  await db.collection("members").insertMany(users.map((userId) => ({ spaceId: coupleId, userId, role: "member", createdAt: new Date(), updatedAt: new Date() })));
  assert.deepEqual(await api(own, `accounts/${account._id}`, { initialBalance: 1 }, "PATCH"), missing, "chave individual não ganha o parceiro");
  const couple = (await request("/api/assistant-keys", alice.cookie, { name: "Casal saldo", permissions: ["edit_own"], scope: "couple", consent: true })).body.key;
  const r = await api(couple, `accounts/${account._id}`, { initialBalance: -20 }, "PATCH");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.conta.id, account._id); assert.equal(r.body.conta.saldoInicial, -20);
  const stored = await storedAccount(account._id);
  assert.equal(stored.balance, -20); assert.equal(String(stored.spaceId), bobSpace, "continua no espaço do parceiro");
  const audit = await db.collection("auditlogs").findOne({ entityId: account._id, actorKind: "assistente" });
  assert.equal(String(audit.spaceId), bobSpace); assert.equal(audit.actorName, "Casal saldo");
  await db.collection("members").deleteOne({ spaceId: coupleId, userId: users[0] });
  assert.equal((await api(couple, `accounts/${account._id}`, { initialBalance: 9 }, "PATCH")).status, 403);
  assert.equal((await storedAccount(account._id)).balance, -20);
});
