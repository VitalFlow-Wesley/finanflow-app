// Lote de Lançamentos: marcar vários e resolver de uma vez, pelas rotas reais, com as mesmas travas das ações individuais.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

let mongo, server, base, db, ana, bia, carla, casal, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
const hoje = new Date().toISOString().slice(0, 10);

async function pedir(path, pessoa, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(pessoa ? { Cookie: pessoa.cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
const lista = async (pessoa, espaco = pessoa.espaco) => (await pedir(`/api/spaces/${espaco}/transactions`, pessoa)).body.transactions;
const lixeira = async (pessoa) => (await pedir(`/api/spaces/${pessoa.espaco}/trash`, pessoa)).body.items;
const lote = (pessoa, body, espaco = pessoa.espaco) => pedir(`/api/spaces/${espaco}/transactions/batch`, pessoa, body);
async function criar(pessoa, extra = {}) {
  const r = await pedir(`/api/spaces/${pessoa.espaco}/transactions`, pessoa, { type: "despesa", description: "Mercado", amount: 50, date: hoje, category: "Moradia", status: "pendente", ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.transaction;
}
const noBanco = (id) => db.collection("transactions").findOne({ _id: new mongoose.Types.ObjectId(String(id)) });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("lote"));
  db = mongoose.connection;
  const sonda = createServer().listen(0, "127.0.0.1"); await once(sonda, "listening");
  const port = sonda.address().port; await new Promise((ok) => sonda.close(ok)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("lote"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  let pronto = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await pedir("/api/ready")).status === 200) { pronto = true; break; } } catch { /* ainda subindo */ } await new Promise((ok) => setTimeout(ok, 100)); }
  assert.ok(pronto, logs);
  const pessoas = [];
  for (const nome of ["ana", "bia", "carla"]) {
    const r = await cadastrar((c, b) => pedir(c, null, b), { name: nome, email: `${nome}@example.test`, password, acceptLegal: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const pessoa = { ...r.body.user, cookie: r.cookie };
    pessoa.espaco = (await pedir("/api/spaces", pessoa)).body.spaces.find((s) => s.type === "individual")._id;
    pessoas.push(pessoa);
  }
  [ana, bia, carla] = pessoas;
  const convite = await pedir("/api/spaces/couple", ana, { partnerName: "Bia" });
  assert.equal((await pedir(`/api/invites/${convite.body.invite.code}/accept`, bia, {})).status, 200);
  casal = (await pedir("/api/spaces", ana)).body.spaces.find((s) => s.type === "couple")._id;
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("pagar em lote resolve despesa e receita, sem mudar valor nem data, e registra cada uma no histórico", async () => {
  const conta = await criar(ana, { description: "Luz", amount: 80.5 }), salario = await criar(ana, { type: "receita", category: "Salário", description: "Salário", amount: 900 });
  const r = await lote(ana, { action: "pagar", ids: [conta._id, salario._id] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.done, 2);
  assert.deepEqual(r.body.refused, []);
  assert.deepEqual([...r.body.changed].sort(), [conta._id, salario._id].sort());
  for (const antes of [conta, salario]) {
    const depois = await noBanco(antes._id);
    assert.equal(depois.status, "pago");
    assert.equal(depois.amount, antes.amount);
    assert.equal(depois.date, antes.date);
  }
  const resumos = (await db.collection("auditlogs").find({ entityId: { $in: [conta._id, salario._id] }, action: "update" }).toArray()).map((x) => x.summary).sort();
  assert.deepEqual(resumos, ["Luz: pago", "Salário: recebido"]);
});

test("voltar para pendente funciona e quem já estava pendente não ganha registro repetido", async () => {
  const paga = await criar(ana, { description: "Água", status: "pago" }), pendente = await criar(ana, { description: "Gás" });
  const r = await lote(ana, { action: "pendente", ids: [paga._id, pendente._id, paga._id] });
  assert.equal(r.body.done, 1);
  assert.equal(r.body.unchanged, 1);
  assert.deepEqual(r.body.changed, [paga._id]);
  assert.equal((await noBanco(paga._id)).status, "pendente");
  assert.equal(await db.collection("auditlogs").countDocuments({ entityId: pendente._id, action: "update" }), 0);
});

test("excluir em lote primeiro só conta, depois manda cada um para a lixeira e dá para restaurar", async () => {
  const a = await criar(ana, { description: "Excluir A" }), b = await criar(ana, { description: "Excluir B" });
  const conta = await lote(ana, { action: "excluir", ids: [a._id, b._id] });
  assert.equal(conta.body.preview, true);
  assert.equal(conta.body.total, 2);
  assert.ok(await noBanco(a._id), "contar não pode apagar");
  const r = await lote(ana, { action: "excluir", ids: [a._id, b._id], confirmTotal: 2 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.done, 2);
  assert.equal(r.body.removed, 2);
  assert.equal(await noBanco(a._id), null);
  const itens = (await lixeira(ana)).filter((x) => x.description.startsWith("Excluir "));
  assert.deepEqual(itens.map((x) => x.description).sort(), ["Excluir A", "Excluir B"]);
  assert.equal((await pedir(`/api/spaces/${ana.espaco}/history/${itens[0].id}/restore`, ana, {})).status, 200);
  assert.ok((await lista(ana)).some((x) => x.description === itens[0].description));
});

test("série segue a regra da exclusão individual: conta todas as parcelas e gera um só item na lixeira", async () => {
  const p = await criar(ana, { description: "Parcelado", installmentCount: 3 });
  const parcelas = (await lista(ana)).filter((x) => x.seriesId === p.seriesId);
  assert.equal(parcelas.length, 3);
  const ids = parcelas.slice(0, 2).map((x) => x._id);
  assert.equal((await lote(ana, { action: "excluir", ids })).body.total, 3);
  const r = await lote(ana, { action: "excluir", ids, confirmTotal: 3 });
  assert.equal(r.body.done, 2);
  assert.equal(r.body.removed, 3);
  const item = (await lixeira(ana)).filter((x) => x.description === "Parcelado");
  assert.equal(item.length, 1);
  assert.equal(item[0].count, 3);
});

test("conta fixa mensal: os meses pagos que não foram marcados ficam", async () => {
  const f = await criar(ana, { description: "Fixa", recurrence: "monthly", status: "pago" });
  const meses = (await lista(ana)).filter((x) => x.seriesId === f.seriesId), pendente = meses.find((x) => x.status === "pendente");
  const { total } = (await lote(ana, { action: "excluir", ids: [pendente._id] })).body;
  assert.equal(total, meses.length - 1);
  assert.equal((await lote(ana, { action: "excluir", ids: [pendente._id], confirmTotal: total })).status, 200);
  assert.deepEqual((await lista(ana)).filter((x) => x.seriesId === f.seriesId).map((x) => x._id), [f._id]);
});

test("se o total confirmado não bate mais, nada é excluído", async () => {
  const a = await criar(ana, { description: "Mudou" });
  const r = await lote(ana, { action: "excluir", ids: [a._id], confirmTotal: 4 });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "batch_changed");
  assert.ok(await noBanco(a._id));
});

test("no casal só mexe no que a própria pessoa criou e diz quantos ficaram de fora", async () => {
  const meu = await criar(ana, { description: "Meu" }), dela = await criar(bia, { description: "Dela" });
  const r = await lote(ana, { action: "pagar", ids: [meu._id, dela._id] }, casal);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.done, 1);
  assert.equal(r.body.refused.length, 1);
  assert.equal(r.body.refused[0].description, "Dela");
  assert.match(r.body.refused[0].reason, /quem criou/i);
  assert.equal((await noBanco(dela._id)).status, "pendente");
  const x = await lote(ana, { action: "excluir", ids: [dela._id], confirmTotal: 0 }, casal);
  assert.equal(x.body.done, 0);
  assert.ok(await noBanco(dela._id));
});

test("outro espaço: sem acesso é 403 e um id de fora não é tocado nem descrito", async () => {
  const alheio = await criar(carla, { description: "Segredo da Carla" });
  assert.equal((await lote(ana, { action: "pagar", ids: [alheio._id] }, carla.espaco)).status, 403);
  const r = await lote(ana, { action: "pagar", ids: [alheio._id] });
  assert.equal(r.body.done, 0);
  assert.equal(r.body.refused.length, 1);
  assert.doesNotMatch(JSON.stringify(r.body), /Segredo/);
  assert.equal((await noBanco(alheio._id)).status, "pendente");
  assert.equal((await pedir(`/api/spaces/${ana.espaco}/transactions/batch`, null, { action: "pagar", ids: [alheio._id] })).status, 401);
});

test("transferência entre pessoas fica travada; entre contas próprias não muda de status mas pode ser excluída", async () => {
  const meu = await criar(ana, { description: "Junto" });
  const molde = { spaceId: new mongoose.Types.ObjectId(ana.espaco), createdBy: new mongoose.Types.ObjectId(ana.id), amount: 10, date: hoje, status: "pago", category: "Transferência", recurrence: "none", createdAt: new Date() };
  const { insertedId: pessoa } = await db.collection("transactions").insertOne({ ...molde, type: "transferencia_enviada", description: "Para Bia" });
  const { insertedId: propria } = await db.collection("transactions").insertOne({ ...molde, type: "transferencia", description: "Entre contas" });
  const ids = [meu._id, String(pessoa), String(propria)];
  const s = await lote(ana, { action: "pendente", ids });
  assert.equal(s.body.refused.length, 2);
  assert.equal((await noBanco(pessoa)).status, "pago");
  assert.equal((await noBanco(propria)).status, "pago");
  const x = await lote(ana, { action: "excluir", ids, confirmTotal: 2 });
  assert.equal(x.body.done, 2);
  assert.equal(x.body.refused.length, 1);
  assert.ok(await noBanco(pessoa), "a transferência aceita continua");
  assert.equal(await noBanco(propria), null);
});

test("pedido inválido é recusado sem mexer em nada", async () => {
  const a = await criar(ana, { description: "Intacto" });
  for (const body of [{ action: "zerar", ids: [a._id] }, { action: "pagar", ids: [] }, { action: "pagar" }, { action: "pagar", ids: "x" }, { action: "pagar", ids: Array.from({ length: 201 }, () => String(new mongoose.Types.ObjectId())) }]) assert.equal((await lote(ana, body)).status, 400, JSON.stringify(body).slice(0, 80));
  const r = await lote(ana, { action: "pagar", ids: ["nao-e-id", { ne: null }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.done, 0);
  assert.equal(r.body.refused.length, 2);
  assert.equal((await noBanco(a._id)).status, "pendente");
});

test("dois pedidos iguais ao mesmo tempo não duplicam a ação", async () => {
  const a = await criar(ana, { description: "Toque duplo" });
  const rs = await Promise.all([1, 2].map(() => lote(ana, { action: "excluir", ids: [a._id], confirmTotal: 1 })));
  assert.equal(rs.filter((r) => r.status === 200 && r.body.done === 1).length, 1, JSON.stringify(rs));
  assert.equal((await lixeira(ana)).filter((x) => x.description === "Toque duplo").length, 1);
});
