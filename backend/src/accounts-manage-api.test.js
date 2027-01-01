import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Gerenciar contas: editar, principal, excluir só vazia e mesclar.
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


const accPath = (space, id, tail = "") => `/api/spaces/${space}/accounts/${id}${tail}`;
const txs = async (user, space) => (await request(`/api/spaces/${space}/transactions`, user.cookie)).body.transactions;
const totalOf = async (user, space) => {
  const { calculateAccountBalances } = await import("../../frontend/src/account-balances.js");
  return calculateAccountBalances(await accountsOf(user, space), await txs(user, space));
};
let principal, nubankVazia, pan;

test("editar conta: nome, tipo, cor e ícone; valores inválidos são recusados", async () => {
  await setFlag(true);
  principal = (await accountsOf(alice, aliceSpace))[0];
  pan = (await createAccount(alice, aliceSpace, { name: "Banco PAN", balance: 500, kind: "poupanca", color: "#1a73e8", icon: "cofre" })).body.account;
  assert.equal(pan.kind, "poupanca");
  assert.equal(pan.color, "#1A73E8");
  const edited = await request(accPath(aliceSpace, pan._id), alice.cookie, { name: "PAN", kind: "investimento", color: "#00AA55", icon: "grafico" }, "PUT");
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.deepEqual([edited.body.account.name, edited.body.account.kind, edited.body.account.color, edited.body.account.icon], ["PAN", "investimento", "#00AA55", "grafico"]);
  for (const bad of [{ kind: "ouro" }, { color: "vermelho" }, { icon: "<script>" }]) assert.equal((await request(accPath(aliceSpace, pan._id), alice.cookie, bad, "PUT")).status, 400, JSON.stringify(bad));
  await request(accPath(aliceSpace, pan._id), alice.cookie, { name: "Banco PAN" }, "PUT");
});

test("código do banco: guarda 3 dígitos, limpa com vazio e recusa valor inválido", async () => {
  const withBank = await request(accPath(aliceSpace, pan._id), alice.cookie, { bankCode: "260" }, "PUT");
  assert.equal(withBank.status, 200, JSON.stringify(withBank.body));
  assert.equal(withBank.body.account.bankCode, "260");
  for (const bad of ["26", "abc", "2600", "<b>"]) assert.equal((await request(accPath(aliceSpace, pan._id), alice.cookie, { bankCode: bad }, "PUT")).status, 400, bad);
  const cleared = await request(accPath(aliceSpace, pan._id), alice.cookie, { bankCode: "" }, "PUT");
  assert.equal(cleared.body.account.bankCode, "");
});

test("definir a principal troca a marca sem apagar nada e vira o padrão dos lançamentos", async () => {
  const before = await txs(alice, aliceSpace);
  const r = await request(accPath(aliceSpace, pan._id, "/primary"), alice.cookie, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const accounts = await accountsOf(alice, aliceSpace);
  assert.deepEqual(accounts.filter((a) => a.isPrimary).map((a) => a.name), ["Banco PAN"]);
  assert.equal(accounts.length >= 2, true);
  const created = await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ description: "Sem conta escolhida", status: "pago" }));
  assert.equal(String(created.body.transaction.accountId), String(pan._id), "sem conta escolhida usa a principal");
  assert.equal((await txs(alice, aliceSpace)).length, before.length + 1, "nada foi apagado");
  const del = await request(accPath(aliceSpace, pan._id), alice.cookie, { confirmName: "Banco PAN" }, "DELETE");
  assert.equal(del.status, 409, "a principal não pode ser excluída");
  await request(accPath(aliceSpace, principal._id, "/primary"), alice.cookie, {});
});

test("excluir recusa conta com lançamentos, com transferência ou com saldo; aceita só a vazia e zerada", async () => {
  nubankVazia = (await createAccount(alice, aliceSpace, { name: "Nubank", balance: 0 })).body.account;
  const t = await request(`/api/spaces/${aliceSpace}/transfers`, alice.cookie, { fromAccountId: principal._id, toAccountId: nubankVazia._id, amount: 100, date: today });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  const blocked = await request(accPath(aliceSpace, nubankVazia._id), alice.cookie, { confirmName: "Nubank" }, "DELETE");
  assert.equal(blocked.status, 409, "só aparece como destino de uma transferência, mas não é vazia");
  const withBalance = await request(accPath(aliceSpace, pan._id), alice.cookie, { confirmName: "Banco PAN" }, "DELETE");
  assert.equal(withBalance.status, 409);
  assert.match(withBalance.body.message, /saldo inicial|lançamento/);
});

test("mesclar: pré-visualização não muda nada; origem vazia vira destino sem perder lançamentos e o total não muda", async () => {
  const beforeRows = await txs(alice, aliceSpace);
  const beforeTotal = (await totalOf(alice, aliceSpace)).total;
  const beforeAccounts = (await accountsOf(alice, aliceSpace)).length;
  const preview = await request(`/api/spaces/${aliceSpace}/accounts/merge`, alice.cookie, { fromAccountId: nubankVazia._id, toAccountId: principal._id, dryRun: true });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.preview.transactions, 1);
  assert.equal(preview.body.preview.asTarget, 1);
  assert.equal((await accountsOf(alice, aliceSpace)).length, beforeAccounts, "dryRun não muda nada");
  const merged = await request(`/api/spaces/${aliceSpace}/accounts/merge`, alice.cookie, { fromAccountId: nubankVazia._id, toAccountId: principal._id, useOriginName: true, deleteOrigin: true });
  assert.equal(merged.status, 200, JSON.stringify(merged.body));
  assert.equal(merged.body.account.name, "Nubank", "a principal agora se chama Nubank");
  const accounts = await accountsOf(alice, aliceSpace);
  assert.equal(accounts.length, beforeAccounts - 1);
  assert.equal(accounts.filter((a) => a.name === "Nubank").length, 1);
  const afterRows = await txs(alice, aliceSpace);
  assert.equal(afterRows.length, beforeRows.length, "nenhum lançamento perdido");
  assert.equal((await totalOf(alice, aliceSpace)).total, beforeTotal, "saldo total igual");
  assert.equal(afterRows.some((r) => String(r.accountId) === String(nubankVazia._id) || String(r.toAccountId) === String(nubankVazia._id)), false);
});

test("mesclar com saldos: soma os saldos, move lançamentos e transferências e arquiva a origem quando pedido", async () => {
  const a = (await createAccount(alice, aliceSpace, { name: "Origem A", balance: 300 })).body.account;
  const b = (await createAccount(alice, aliceSpace, { name: "Destino B", balance: 200 })).body.account;
  await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ accountId: a._id, description: "Despesa em A", amount: 40, status: "pago" }));
  await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, tx({ accountId: a._id, type: "receita", description: "Receita em A", amount: 90, status: "pago" }));
  await request(`/api/spaces/${aliceSpace}/transfers`, alice.cookie, { fromAccountId: a._id, toAccountId: b._id, amount: 25, date: today });
  const beforeRows = (await txs(alice, aliceSpace)).length;
  const before = await totalOf(alice, aliceSpace);
  const r = await request(`/api/spaces/${aliceSpace}/accounts/merge`, alice.cookie, { fromAccountId: a._id, toAccountId: b._id, deleteOrigin: false });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.moved, 3);
  assert.equal(r.body.account.balance, 500, "300 + 200");
  const after = await totalOf(alice, aliceSpace);
  assert.equal(after.total, before.total);
  assert.equal((await txs(alice, aliceSpace)).length, beforeRows);
  const origin = (await accountsOf(alice, aliceSpace)).find((x) => x.name === "Origem A");
  assert.equal(origin.archived, true);
  assert.equal(origin.balance, 0);
  assert.equal(after.accounts.find((x) => String(x.id) === String(a._id)).balance, 0, "origem fica vazia");
});

test("mesclar: bloqueia mesma conta, destino arquivado, conta de outra pessoa e outro usuário", async () => {
  const c = (await createAccount(alice, aliceSpace, { name: "C" })).body.account;
  const d = (await createAccount(alice, aliceSpace, { name: "D" })).body.account;
  const merge = (user, space, body) => request(`/api/spaces/${space}/accounts/merge`, user.cookie, body);
  assert.equal((await merge(alice, aliceSpace, { fromAccountId: c._id, toAccountId: c._id })).status, 409);
  await request(accPath(aliceSpace, d._id), alice.cookie, { archived: true }, "PUT");
  assert.equal((await merge(alice, aliceSpace, { fromAccountId: c._id, toAccountId: d._id })).status, 409);
  const bobConta = (await accountsOf(bob, bobSpace))[0];
  assert.equal((await merge(alice, aliceSpace, { fromAccountId: c._id, toAccountId: bobConta._id })).status, 404);
  assert.equal((await merge(bob, aliceSpace, { fromAccountId: c._id, toAccountId: principal._id })).status, 403);
  assert.equal((await merge(alice, aliceSpace, { fromAccountId: c._id })).status, 404);
  assert.equal((await request(accPath(aliceSpace, pan._id, "/primary"), bob.cookie, {})).status, 403);
  assert.equal((await accountsOf(alice, aliceSpace)).some((x) => x.name === "C"), true, "nada mudou");
});

test("migração: a conta automática antiga vira conta comum (renomeável, principal por padrão) sem perder lançamento", async () => {
  const dave = await cadastrar((c, b) => request(c, null, b), { name: "dave", email: "dave@example.test", password, acceptLegal: true });
  assert.equal(dave.status, 200, JSON.stringify(dave.body));
  const user = { ...dave.body.user, cookie: dave.cookie };
  const space = (await request("/api/spaces", user.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  await setFlag(false);
  // Antes da Multiconta: uma conta automática com lançamentos.
  assert.equal((await request(`/api/spaces/${space}/transactions`, user.cookie, tx({ description: "Antigo 1", amount: 70, status: "pago" }))).status, 201);
  assert.equal((await request(`/api/spaces/${space}/transactions`, user.cookie, tx({ description: "Antigo 2", type: "receita", amount: 300, status: "pago" }))).status, 201);
  await setFlag(true);
  const before = (await totalOf(user, space)).total;
  const accounts = await accountsOf(user, space);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].name, "Conta principal");
  assert.equal(accounts[0].isPrimary, true, "continua sendo a padrão até a pessoa escolher outra");
  // Renomeia para o banco real; o sistema não volta a chamar de "Conta principal".
  const renamed = await request(accPath(space, accounts[0]._id), user.cookie, { name: "Nubank", kind: "corrente" }, "PUT");
  assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
  const again = await accountsOf(user, space);
  assert.equal(again.length, 1);
  assert.equal(again[0].name, "Nubank");
  assert.equal(again.some((a) => a.name === "Conta principal"), false, "nenhuma Conta principal criada pelo sistema");
  assert.equal((await txs(user, space)).length, 2, "nenhum lançamento perdido");
  assert.equal((await totalOf(user, space)).total, before, "saldo total igual");
});

test("caso Wesley: renomear a principal para um nome já usado por conta vazia é recusado; mesclar resolve sem mudar o total", async () => {
  const space = aliceSpace;
  const accounts = await accountsOf(alice, space);
  const principalAcc = accounts.find((a) => a.isPrimary);
  const vazia = (await createAccount(alice, space, { name: "Nubank Real", balance: 0 })).body.account;
  const refused = await request(accPath(space, principalAcc._id), alice.cookie, { name: "Nubank Real" }, "PUT");
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /exclua-a ou mescle/);
  const before = (await totalOf(alice, space)).total;
  const rows = (await txs(alice, space)).length;
  const merged = await request(`/api/spaces/${space}/accounts/merge`, alice.cookie, { fromAccountId: vazia._id, toAccountId: principalAcc._id, useOriginName: true });
  assert.equal(merged.status, 200, JSON.stringify(merged.body));
  const after = await accountsOf(alice, space);
  const result = after.find((a) => String(a._id) === String(principalAcc._id));
  assert.equal(result.name, "Nubank Real");
  assert.equal(result.isPrimary, true);
  assert.equal((await totalOf(alice, space)).total, before);
  assert.equal((await txs(alice, space)).length, rows);
});

test("usuário novo com Multiconta ligada: nenhuma Conta principal criada; lançar exige criar conta; a primeira vira a padrão", async () => {
  await setFlag(true);
  const carol = await cadastrar((c, b) => request(c, null, b), { name: "carol", email: "carol@example.test", password, acceptLegal: true });
  assert.equal(carol.status, 200, JSON.stringify(carol.body));
  const user = { ...carol.body.user, cookie: carol.cookie };
  const space = (await request("/api/spaces", user.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  assert.deepEqual(await accountsOf(user, space), [], "o sistema não cria conta nenhuma");
  const blocked = await request(`/api/spaces/${space}/transactions`, user.cookie, tx({ description: "Sem conta" }));
  assert.equal(blocked.status, 400, JSON.stringify(blocked.body));
  assert.match(blocked.body.message, /Crie uma conta/);
  const inter = (await createAccount(user, space, { name: "Banco Inter", balance: 100 })).body.account;
  const ok = await request(`/api/spaces/${space}/transactions`, user.cookie, tx({ description: "Primeiro lançamento", status: "pago" }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(String(ok.body.transaction.accountId), String(inter._id));
  const list = await accountsOf(user, space);
  assert.deepEqual(list.map((a) => [a.name, a.isPrimary]), [["Banco Inter", true]]);
});
