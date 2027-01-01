import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Pedidos de transferência entre pessoas: pendente / aceito / recusado e bloqueios de segurança.
let mongo, server, base, db, alice, bob, carol, aliceSpace, bobSpace, carolSpace, logs = "";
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
  await mongoose.connect(mongo.getUri("transp"));
  db = mongoose.connection;
  const portProbe = createServer().listen(0, "127.0.0.1"); await once(portProbe, "listening");
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("transp"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* ainda subindo */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
  const fixtures = [];
  for (const email of ["alice@example.test", "bob@example.test", "carol@example.test"]) {
    const r = await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email, password, acceptLegal: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    fixtures.push({ ...r.body.user, cookie: r.cookie });
  }
  [alice, bob, carol] = fixtures;
  for (const user of fixtures) user.publicId = (await request("/api/me", user.cookie)).body.user.publicId;
  aliceSpace = (await request("/api/spaces", alice.cookie)).body.spaces.find((space) => space.type === "individual")._id;
  bobSpace = (await request("/api/spaces", bob.cookie)).body.spaces.find((space) => space.type === "individual")._id;
  carolSpace = (await request("/api/spaces", carol.cookie)).body.spaces.find((space) => space.type === "individual")._id;
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

const txs = async (user, space) => (await request(`/api/spaces/${space}/transactions`, user.cookie)).body.transactions;
const balances = async (user, space) => {
  const { calculateAccountBalances } = await import("../../frontend/src/account-balances.js");
  return calculateAccountBalances(await accountsOf(user, space), await txs(user, space));
};
const ask = (user, toPublicId, extra = {}) => request("/api/transfer-requests", user.cookie, { toPublicId, amount: 100, fromAccountId: aliceAcc._id, note: "Obrigado", ...extra });
let aliceAcc, bobAcc, bobPan, carolAcc;

test("sem Multiconta, as rotas recusam", async () => {
  await setFlag(false);
  assert.equal((await request("/api/transfer-requests", alice.cookie)).status, 400);
  await setFlag(true);
  aliceAcc = (await createAccount(alice, aliceSpace, { name: "Nubank", balance: 1000 })).body.account;
  bobAcc = (await createAccount(bob, bobSpace, { name: "Itaú", balance: 50 })).body.account;
  bobPan = (await createAccount(bob, bobSpace, { name: "Banco PAN", balance: 0 })).body.account;
  carolAcc = (await createAccount(carol, carolSpace, { name: "Caixa", balance: 10 })).body.account;
});

test("buscar pessoa pelo ID: nome mascarado, ID inexistente 404, formato inválido 400, a si mesmo 400", async () => {
  const ok = await request(`/api/transfer-requests/lookup/${bob.publicId}`, alice.cookie);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.person.publicId, bob.publicId);
  assert.ok(!JSON.stringify(ok.body).includes("example.test"), "não vaza e-mail");
  assert.equal((await request("/api/transfer-requests/lookup/FF-ZZZZZZZZ", alice.cookie)).status, 404);
  assert.equal((await request("/api/transfer-requests/lookup/abc", alice.cookie)).status, 400);
  assert.equal((await request(`/api/transfer-requests/lookup/${alice.publicId}`, alice.cookie)).status, 400);
  assert.equal((await request(`/api/transfer-requests/lookup/${bob.publicId}`)).status, 401);
});

test("PENDENTE: criar pedido não mexe no saldo de ninguém nem cria lançamento", async () => {
  const before = [await balances(alice, aliceSpace), await balances(bob, bobSpace)];
  const created = await ask(alice, bob.publicId);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.request.status, "pending");
  const after = [await balances(alice, aliceSpace), await balances(bob, bobSpace)];
  assert.deepEqual(after.map((x) => x.total), before.map((x) => x.total));
  assert.equal((await txs(alice, aliceSpace)).filter((t) => t.type.startsWith("transferencia_")).length, 0);
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.type.startsWith("transferencia_")).length, 0);
  const received = await request("/api/transfer-requests", bob.cookie);
  assert.equal(received.body.received.length, 1);
  assert.equal(received.body.pendingReceived, 1);
  assert.equal(received.body.received[0].amount, 100);
  assert.equal(received.body.received[0].counterpart.publicId, alice.publicId);
  const sent = await request("/api/transfer-requests", alice.cookie);
  assert.equal(sent.body.sent.length, 1);
  assert.equal(sent.body.sent[0].counterpart.publicId, bob.publicId);
  assert.equal((await request("/api/transfer-requests", carol.cookie)).body.received.length, 0, "terceiros não veem");
});

test("validações do envio: a si mesmo, ID inexistente, valor, conta de outro usuário, conta arquivada", async () => {
  assert.equal((await ask(alice, alice.publicId)).status, 400);
  assert.equal((await ask(alice, "FF-ZZZZZZZZ")).status, 404);
  for (const amount of [0, -5, "abc", null]) assert.equal((await ask(alice, bob.publicId, { amount })).status, 400, String(amount));
  assert.equal((await ask(alice, bob.publicId, { fromAccountId: bobAcc._id })).status, 400, "conta de outro usuário");
  assert.equal((await ask(alice, bob.publicId, { fromAccountId: "nada" })).status, 400);
  const temp = (await createAccount(alice, aliceSpace, { name: "Velha", balance: 0 })).body.account;
  await request(`/api/spaces/${aliceSpace}/accounts/${temp._id}`, alice.cookie, { archived: true }, "PUT");
  assert.equal((await ask(alice, bob.publicId, { fromAccountId: temp._id })).status, 400, "conta arquivada");
  assert.equal((await ask(alice, bob.publicId, { note: "x".repeat(201) })).status, 400);
});

test("segurança: só quem recebe responde; só quem envia cancela; terceiros não enxergam o pedido", async () => {
  const id = (await request("/api/transfer-requests", bob.cookie)).body.received[0].id;
  for (const action of ["accept", "decline"]) {
    assert.equal((await request(`/api/transfer-requests/${id}/${action}`, alice.cookie, {})).status, 403, `remetente não pode ${action}`);
    assert.equal((await request(`/api/transfer-requests/${id}/${action}`, carol.cookie, {})).status, 404, `terceiro não pode ${action}`);
  }
  assert.equal((await request(`/api/transfer-requests/${id}/cancel`, bob.cookie, {})).status, 403, "destinatário não cancela");
  assert.equal((await request(`/api/transfer-requests/${id}/cancel`, carol.cookie, {})).status, 404);
  assert.equal((await request(`/api/transfer-requests/naoeid/accept`, bob.cookie, {})).status, 404);
  const still = await request("/api/transfer-requests", bob.cookie);
  assert.equal(still.body.received[0].status, "pending");
});

test("ACEITO: sai do remetente e entra no destinatário, sem virar receita/despesa", async () => {
  const id = (await request("/api/transfer-requests", bob.cookie)).body.received[0].id;
  const { calculateSummary } = await import("../../frontend/src/finance.js");
  const aBefore = await balances(alice, aliceSpace), bBefore = await balances(bob, bobSpace);
  const wrongAccount = await request(`/api/transfer-requests/${id}/accept`, bob.cookie, { accountId: aliceAcc._id });
  assert.equal(wrongAccount.status, 400, "conta de outro usuário como destino");
  const accepted = await request(`/api/transfer-requests/${id}/accept`, bob.cookie, { accountId: bobPan._id });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.equal(accepted.body.request.status, "accepted");
  const aAfter = await balances(alice, aliceSpace), bAfter = await balances(bob, bobSpace);
  assert.equal(aAfter.total, aBefore.total - 100);
  assert.equal(bAfter.total, bBefore.total + 100);
  assert.equal(aAfter.accounts.find((a) => String(a.id) === aliceAcc._id).balance, aBefore.accounts.find((a) => String(a.id) === aliceAcc._id).balance - 100);
  assert.equal(bAfter.accounts.find((a) => String(a.id) === bobPan._id).balance, 100, "entrou na conta escolhida");
  assert.equal(bAfter.accounts.find((a) => String(a.id) === bobAcc._id).balance, 50, "outra conta intacta");
  const aliceRows = (await txs(alice, aliceSpace)).filter((t) => t.type === "transferencia_enviada");
  const bobRows = (await txs(bob, bobSpace)).filter((t) => t.type === "transferencia_recebida");
  assert.equal(aliceRows.length, 1); assert.equal(bobRows.length, 1);
  const summary = calculateSummary(await accountsOf(bob, bobSpace), await txs(bob, bobSpace), 0, "");
  assert.equal(summary.received, 0, "não conta como receita");
  assert.equal(summary.totalReceived, 0);
  const aliceSummary = calculateSummary(await accountsOf(alice, aliceSpace), await txs(alice, aliceSpace), 0, "");
  assert.equal(aliceSummary.paidExpenses, 0, "não conta como despesa");
  assert.equal(aliceSummary.totalPaidExpenses, 0);
  assert.equal(aliceSummary.balance, 900);
  assert.equal(summary.balance, 150);
});

test("aceitar de novo ou recusar/cancelar depois: 409, e o saldo não muda", async () => {
  const sent = (await request("/api/transfer-requests", alice.cookie)).body.sent[0];
  const total = (await balances(bob, bobSpace)).total;
  assert.equal((await request(`/api/transfer-requests/${sent.id}/accept`, bob.cookie, {})).status, 409);
  assert.equal((await request(`/api/transfer-requests/${sent.id}/decline`, bob.cookie, {})).status, 409);
  assert.equal((await request(`/api/transfer-requests/${sent.id}/cancel`, alice.cookie, {})).status, 409);
  assert.equal((await balances(bob, bobSpace)).total, total);
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.type === "transferencia_recebida").length, 1);
});

test("aceites simultâneos: só um vence e só um par de lançamentos nasce", async () => {
  const created = await ask(alice, bob.publicId, { amount: 30 });
  const id = created.body.request.id;
  const results = await Promise.all([1, 2, 3, 4].map(() => request(`/api/transfer-requests/${id}/accept`, bob.cookie, { accountId: bobAcc._id })));
  assert.equal(results.filter((r) => r.status === 200).length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.equal(results.filter((r) => r.status === 409).length, 3);
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.type === "transferencia_recebida" && t.amount === 30).length, 1);
  assert.equal((await txs(alice, aliceSpace)).filter((t) => t.type === "transferencia_enviada" && t.amount === 30).length, 1);
});

test("RECUSADO: fica no histórico e nenhum saldo muda", async () => {
  const before = [(await balances(alice, aliceSpace)).total, (await balances(bob, bobSpace)).total];
  const created = await ask(alice, bob.publicId, { amount: 77 });
  const declined = await request(`/api/transfer-requests/${created.body.request.id}/decline`, bob.cookie, {});
  assert.equal(declined.status, 200);
  assert.equal(declined.body.request.status, "declined");
  assert.deepEqual([(await balances(alice, aliceSpace)).total, (await balances(bob, bobSpace)).total], before);
  const list = await request("/api/transfer-requests", alice.cookie);
  assert.ok(list.body.sent.some((item) => item.status === "declined" && item.amount === 77));
  assert.equal((await request("/api/transfer-requests", bob.cookie)).body.pendingReceived, 0);
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.amount === 77).length, 0);
});

test("CANCELADO pelo remetente: sem efeito no saldo; aceitar depois dá 409", async () => {
  const created = await ask(alice, bob.publicId, { amount: 12 });
  const id = created.body.request.id;
  assert.equal((await request(`/api/transfer-requests/${id}/cancel`, alice.cookie, {})).body.request.status, "canceled");
  assert.equal((await request(`/api/transfer-requests/${id}/accept`, bob.cookie, {})).status, 409);
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.amount === 12).length, 0);
});

test("destinatário sem conta não aceita; conta de origem arquivada cai na principal do remetente", async () => {
  const dave = (await cadastrar((c, b) => request(c, null, b), { name: "dave", email: "dave@example.test", password, acceptLegal: true }));
  const davePublic = (await request("/api/me", dave.cookie)).body.user.publicId;
  const toDave = await ask(alice, davePublic, { amount: 5 });
  assert.equal((await request(`/api/transfer-requests/${toDave.body.request.id}/accept`, dave.cookie, {})).status, 400, "sem conta");
  const extra = (await createAccount(alice, aliceSpace, { name: "Extra", balance: 200 })).body.account;
  const created = await ask(alice, bob.publicId, { amount: 20, fromAccountId: extra._id });
  await request(`/api/spaces/${aliceSpace}/accounts/${extra._id}`, alice.cookie, { archived: true }, "PUT");
  const accepted = await request(`/api/transfer-requests/${created.body.request.id}/accept`, bob.cookie, {});
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const row = (await txs(alice, aliceSpace)).find((t) => t.type === "transferencia_enviada" && t.amount === 20);
  assert.ok(row);
  assert.notEqual(String(row.accountId), extra._id, "não debita conta arquivada");
});

test("lançamentos de transferência entre pessoas não podem ser editados, excluídos nem criados à mão", async () => {
  const row = (await txs(bob, bobSpace)).find((t) => t.type === "transferencia_recebida");
  const path = `/api/spaces/${bobSpace}/transactions/${row._id}`;
  assert.equal((await request(path, bob.cookie, { description: "x", amount: 1 }, "PUT")).status, 400);
  assert.equal((await request(path, bob.cookie, null, "DELETE")).status, 400);
  assert.equal((await request(`${path}/status`, bob.cookie, { status: "pendente" }, "PATCH")).status, 400);
  const forged = await request(`/api/spaces/${bobSpace}/transactions`, bob.cookie, tx({ type: "transferencia_recebida", amount: 999 }));
  assert.equal(forged.status, 400, "tipo não pode ser forjado");
  assert.equal((await txs(bob, bobSpace)).filter((t) => t.id === row._id || t._id === row._id).length, 1);
});

test("limite de pedidos pendentes por pessoa", async () => {
  let last;
  for (let i = 0; i < 25; i += 1) { last = await ask(carol, bob.publicId, { amount: 1, fromAccountId: carolAcc._id }); if (last.status !== 201) break; }
  assert.equal(last.status, 429);
});
