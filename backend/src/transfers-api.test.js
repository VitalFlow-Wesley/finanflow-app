import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Transferência entre contas próprias: rotas reais, saldos e estorno ao excluir.
let mongo, server, base, db, alice, bob, aliceSpace, bobSpace, deletedNubankId, logs = "";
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


const transfer = (user, space, body) => request(`/api/spaces/${space}/transfers`, user.cookie, body);
const txs = async (user, space) => (await request(`/api/spaces/${space}/transactions`, user.cookie)).body.transactions;
const balances = async (user, space) => {
  const accounts = await accountsOf(user, space), rows = await txs(user, space);
  const { calculateAccountBalances } = await import("../../frontend/src/account-balances.js");
  return calculateAccountBalances(accounts, rows);
};
let nubank, pan, arquivada, bobConta;

test("transferir exige a chave Multiconta ligada", async () => {
  await setFlag(false);
  const accounts = await accountsOf(alice, aliceSpace);
  const r = await transfer(alice, aliceSpace, { fromAccountId: accounts[0]._id, toAccountId: accounts[0]._id, amount: 10, date: today });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  await setFlag(true);
});

test("R$ 1.000 do Nubank para o Banco PAN: origem menor, destino maior, total igual, mês sem receita/despesa", async () => {
  nubank = (await createAccount(alice, aliceSpace, { name: "Nubank", balance: 3000 })).body.account;
  pan = (await createAccount(alice, aliceSpace, { name: "Banco PAN", balance: 500 })).body.account;
  const before = await balances(alice, aliceSpace);
  const r = await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: pan._id, amount: 1000, date: today, requestId: "t1" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.transaction.type, "transferencia");
  assert.equal(r.body.transaction.status, "pago");
  const after = await balances(alice, aliceSpace);
  const val = (b, id) => b.accounts.find((a) => String(a.id) === String(id)).balance;
  assert.equal(val(after, nubank._id), val(before, nubank._id) - 1000, "origem menor");
  assert.equal(val(after, pan._id), val(before, pan._id) + 1000, "destino maior");
  assert.equal(after.total, before.total, "saldo total igual");
  const { calculateSummary } = await import("../../frontend/src/finance.js");
  const accounts = await accountsOf(alice, aliceSpace);
  const rows = await txs(alice, aliceSpace);
  const period = today.slice(0, 7);
  const sem = calculateSummary(accounts, rows.filter((item) => item.type !== "transferencia"), 0, period);
  const com = calculateSummary(accounts, rows, 0, period);
  assert.equal(com.income, sem.income, "receitas do mês iguais");
  assert.equal(com.expenses, sem.expenses, "despesas do mês iguais");
  assert.equal(com.balance, sem.balance, "saldo do resumo igual");
});

test("repetir o mesmo requestId não duplica", async () => {
  const r = await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: pan._id, amount: 1000, date: today, requestId: "t1" });
  assert.equal(r.status, 200);
  assert.equal(r.body.duplicate, true);
  assert.equal((await txs(alice, aliceSpace)).filter((item) => item.type === "transferencia").length, 1);
});

test("bloqueia mesma conta, valor inválido, conta arquivada e conta de outra pessoa", async () => {
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: nubank._id, amount: 10, date: today })).status, 400);
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: pan._id, amount: 0, date: today })).status, 400);
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: pan._id, amount: -5, date: today })).status, 400);
  arquivada = (await createAccount(alice, aliceSpace, { name: "Antiga", balance: 0 })).body.account;
  const arch = await request(`/api/spaces/${aliceSpace}/accounts/${arquivada._id}`, alice.cookie, { archived: true }, "PUT");
  assert.ok([200, 201].includes(arch.status), JSON.stringify(arch.body));
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: arquivada._id, amount: 10, date: today })).status, 400);
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: arquivada._id, toAccountId: pan._id, amount: 10, date: today })).status, 400);
  bobConta = (await accountsOf(bob, bobSpace))[0];
  assert.equal((await transfer(alice, aliceSpace, { fromAccountId: nubank._id, toAccountId: bobConta._id, amount: 10, date: today })).status, 400);
  assert.equal((await transfer(bob, aliceSpace, { fromAccountId: nubank._id, toAccountId: pan._id, amount: 10, date: today })).status, 403);
  assert.equal((await txs(alice, aliceSpace)).filter((item) => item.type === "transferencia").length, 1);
});

test("transferência não pode ser editada como outro tipo", async () => {
  const t = (await txs(alice, aliceSpace)).find((item) => item.type === "transferencia");
  const r = await request(`/api/spaces/${aliceSpace}/transactions/${t._id}`, alice.cookie, tx({ description: "virou despesa" }), "PUT");
  assert.equal(r.status, 400, JSON.stringify(r.body));
});

test("excluir a transferência estorna os dois lados", async () => {
  const before = await balances(alice, aliceSpace);
  const t = (await txs(alice, aliceSpace)).find((item) => item.type === "transferencia");
  const del = await request(`/api/spaces/${aliceSpace}/transactions/${t._id}`, alice.cookie, null, "DELETE");
  assert.equal(del.status, 200, JSON.stringify(del.body));
  const after = await balances(alice, aliceSpace);
  const val = (b, id) => b.accounts.find((a) => String(a.id) === String(id)).balance;
  assert.equal(val(after, nubank._id), val(before, nubank._id) + 1000);
  assert.equal(val(after, pan._id), val(before, pan._id) - 1000);
  assert.equal(after.total, before.total);
});

test("conta fixa mensal: gera pendentes sem duplicar e cancelar preserva os meses pagos", async () => {
  const conta = (await accountsOf(alice, aliceSpace))[0];
  const created = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ description: "Internet", status: "pago", recurrence: "monthly", accountId: conta._id }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const series = (await txs(alice, aliceSpace)).filter((item) => item.description === "Internet");
  assert.equal(series.length, 24);
  assert.equal(new Set(series.map((item) => item.date)).size, 24, "sem datas repetidas");
  assert.equal((await txs(alice, aliceSpace)).filter((item) => item.description === "Internet").length, 24, "ler de novo não duplica");
  const first = series.find((item) => item.status === "pago");
  const cancel = await request(`/api/spaces/${aliceSpace}/transactions/${first._id}/cancel-recurrence`, alice.cookie, {});
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  const left = (await txs(alice, aliceSpace)).filter((item) => item.description === "Internet");
  assert.equal(left.length, 1, "só o mês pago fica");
  assert.equal(left[0].status, "pago");
  assert.equal(left[0].recurrence, "none");
});

test("conta fixa no dia 31: meses curtos caem no último dia e voltam ao 31", async () => {
  const conta = (await accountsOf(alice, aliceSpace))[0];
  const start = `${new Date().getUTCFullYear() + 1}-01-31`;
  const created = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ description: "Condomínio", status: "pendente", recurrence: "monthly", date: start, accountId: conta._id }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const dates = (await txs(alice, aliceSpace)).filter((item) => item.description === "Condomínio").map((item) => item.date).sort();
  assert.equal(new Set(dates).size, dates.length, "sem duplicar");
  for (const date of dates) {
    const [y, m, d] = date.split("-").map(Number);
    assert.equal(d, Math.min(31, new Date(Date.UTC(y, m, 0)).getUTCDate()), date);
  }
});

test("excluir conta fixa mensal preserva os meses já pagos e remove os pendentes", async () => {
  const conta = (await accountsOf(alice, aliceSpace))[0];
  const created = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ description: "Academia", status: "pago", recurrence: "monthly", accountId: conta._id }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const rows = (await txs(alice, aliceSpace)).filter((item) => item.description === "Academia");
  const pending = rows.find((item) => item.status === "pendente");
  const del = await request(`/api/spaces/${aliceSpace}/transactions/${pending._id}`, alice.cookie, null, "DELETE");
  assert.equal(del.status, 200, JSON.stringify(del.body));
  const left = (await txs(alice, aliceSpace)).filter((item) => item.description === "Academia");
  assert.equal(left.length, 1);
  assert.equal(left[0].status, "pago");
  assert.equal(left[0].recurrence, "none");
});
