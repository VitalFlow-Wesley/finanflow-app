// Travas por plano pelas rotas reais: gratuito barrado no servidor, Plus só sem suporte prioritário, Premium, teste e administrador sem trava.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

let mongo, server, base, db, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!", hoje = new Date().toISOString().slice(0, 10), mes = hoje.slice(0, 7);
const csv = "Data;Descrição;Valor\n10/12/2026;Mercado Teste;-50,00\n";
const oid = (id) => new mongoose.Types.ObjectId(String(id));

async function pedir(path, pessoa, body, method = body ? "POST" : "GET", extra = {}) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(pessoa ? { Cookie: pessoa.cookie } : {}), Origin: origin, ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
let conta = 0;
async function criar(nome) {
  const r = await cadastrar((c, b) => pedir(c, null, b), { name: nome, email: `${nome}${conta += 1}@example.test`, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // O e-mail de administrador não nasce pelo cadastro por senha: a conta é criada com outro e o endereço é trocado no banco.
  if (nome === "admin") await db.collection("users").updateOne({ _id: oid(r.body.user.id) }, { $set: { email: "admin@example.test" } });
  const pessoa = { id: r.body.user.id, cookie: r.cookie };
  pessoa.espaco = (await pedir("/api/spaces", pessoa)).body.spaces[0]._id;
  return pessoa;
}
const mudar = (pessoa, campos) => db.collection("users").updateOne({ _id: oid(pessoa.id) }, { $set: campos, $unset: { trialEndsAt: 1 } });
async function comPlano(nome, planCode) {
  const pessoa = await criar(nome);
  await mudar(pessoa, { planCode, accessStatus: "active", accessOrigin: "COURTESY", trialStatus: "CONVERTED" });
  return pessoa;
}
// Cada recurso da tabela, com o que uma pessoa com acesso recebe (qualquer coisa que não seja a recusa de plano).
const ROTAS = {
  relatorios: (p) => [["/api/reports/generate", { tipo: "diario" }], ["/api/reports/settings", { ativo: true, frequencias: { diario: true }, hora: "08:00" }, "PUT"], [`/api/reports/${"a".repeat(24)}`], [`/api/spaces/${p.espaco}/report-export?de=${mes}&ate=${mes}`]],
  planejamento: (p) => [[`/api/spaces/${p.espaco}/purchase-plans`], [`/api/spaces/${p.espaco}/purchase-plans`, { item: "Geladeira", total: 900, monthlyLimit: 100 }], [`/api/spaces/${p.espaco}/category-limits`], [`/api/spaces/${p.espaco}/category-limits`, { category: "Lazer", limit: 10 }, "PUT"], [`/api/spaces/${p.espaco}/debt-plan`], [`/api/spaces/${p.espaco}/debts`, { name: "x" }], [`/api/spaces/${p.espaco}/transactions`, { type: "meta", description: "Viagem", amount: 10, date: hoje, status: "pago" }]],
  assistente: (p) => [[`/api/spaces/${p.espaco}/agent/message`, { text: "Qual meu saldo?" }], [`/api/spaces/${p.espaco}/agent/confirm`, { acao: "lancar", dados: {} }], [`/api/spaces/${p.espaco}/assistant/messages`, { message: "oi" }], ["/api/assistant-keys", { name: "Javis", permissions: ["read"], consent: true }]],
  extrato: (p) => [[`/api/spaces/${p.espaco}/import/preview`, { nome: "e.csv", conteudo: csv }], [`/api/spaces/${p.espaco}/import/confirm`, { confirmado: true, linhas: [] }]],
  suporte: () => [["/api/support", { subject: "Ajuda", message: "Olá", priority: true }]],
};
async function conferir(pessoa, travados) {
  for (const [recurso, rotas] of Object.entries(ROTAS)) for (const [path, body, method] of rotas(pessoa)) {
    const r = await pedir(path, pessoa, body, method), onde = `${recurso} ${method || ""} ${path} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`;
    if (travados.includes(recurso)) { assert.equal(r.status, 403, onde); assert.equal(r.body.code, "PLAN_REQUIRED", onde); assert.equal(r.body.recurso, recurso, onde); assert.equal(r.body.planoMinimo, recurso === "suporte" ? "PREMIUM" : "PLUS"); }
    else { assert.notEqual(r.body?.code, "PLAN_REQUIRED", onde); assert.ok(r.status < 500 || r.body?.code === "unconfigured", onde); }
  }
  const segunda = await pedir(`/api/spaces/${pessoa.espaco}/accounts`, pessoa, { name: "Banco A" });
  assert.equal(segunda.status, 201, JSON.stringify(segunda.body)); // a primeira conta é de todos os planos
  const outra = await pedir(`/api/spaces/${pessoa.espaco}/accounts`, pessoa, { name: "Banco B" });
  assert.deepEqual([outra.status, outra.body.recurso], travados.includes("multiconta") ? [403, "multiconta"] : [201, undefined]);
  const cartao = (name) => pedir(`/api/spaces/${pessoa.espaco}/cards`, pessoa, { name, limit: 100, closingDay: 5, dueDay: 12 });
  assert.equal((await cartao("Cartão A")).status, 201); // o primeiro cartão é de todos os planos
  const outroCartao = await cartao("Cartão B");
  assert.deepEqual([outroCartao.status, outroCartao.body.recurso, outroCartao.body.code], travados.includes("cartoes") ? [403, "cartoes", "PLAN_REQUIRED"] : [201, undefined, undefined]);
  const recursos = (await pedir("/api/me", pessoa)).body.user.recursos;
  for (const [nome, liberado] of Object.entries(recursos)) assert.equal(liberado, !travados.includes(nome), nome);
}
const PAGOS = ["relatorios", "planejamento", "assistente", "extrato", "multiconta", "cartoes"];

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("planos"));
  db = mongoose.connection;
  await db.collection("featureflags").insertMany(["multiconta", "acesso_do_assistente", "assistente"].map((key) => ({ key, name: key, audience: "ALL", active: true })));
  const sonda = createServer().listen(0, "127.0.0.1"); await once(sonda, "listening");
  const port = sonda.address().port; await new Promise((ok) => sonda.close(ok)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("planos"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ANTHROPIC_API_KEY: "", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  let pronto = false;
  for (let i = 0; i < 150 && !pronto; i += 1) { try { pronto = (await pedir("/api/ready")).status === 200; } catch { /* ainda subindo */ } if (!pronto) await new Promise((ok) => setTimeout(ok, 100)); }
  assert.ok(pronto, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("gratuito: barrado no servidor em tudo o que é pago", async () => conferir(await comPlano("gratis", "FREE"), [...PAGOS, "suporte"]));
test("Plus: liberado em tudo, menos no suporte prioritário", async () => conferir(await comPlano("plus", "PLUS"), ["suporte"]));
test("Premium: sem trava", async () => conferir(await comPlano("premium", "PREMIUM"), []));
test("administrador: sem trava mesmo com o plano gratuito gravado", async () => { const admin = await criar("admin"); await mudar(admin, { planCode: "FREE", accessStatus: "active", trialStatus: "NOT_STARTED" }); await conferir(admin, []); });
test("teste vigente: sem trava mesmo com o plano gratuito gravado", async () => {
  const pessoa = await criar("teste");
  await db.collection("users").updateOne({ _id: oid(pessoa.id) }, { $set: { planCode: "FREE" } });
  await conferir(pessoa, []);
});
test("assinatura vencida: cai para o gratuito na hora, inclusive para a chave do assistente", async () => {
  const pessoa = await criar("assina");
  await mudar(pessoa, { planCode: "PLUS", accessStatus: "active", accessOrigin: "SUBSCRIPTION", trialStatus: "CONVERTED" });
  await db.collection("subscriptions").insertOne({ userId: oid(pessoa.id), planCode: "PLUS", status: "MANUAL", startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 86400000), createdAt: new Date() });
  const { key, item } = (await pedir("/api/assistant-keys", pessoa, { name: "Javis", permissions: ["read"], consent: true })).body;
  const usar = () => pedir("/api/assistant-api/v1/balances", null, undefined, "GET", { Authorization: `Bearer ${key}` });
  assert.equal((await usar()).status, 200);
  await db.collection("subscriptions").updateMany({ userId: oid(pessoa.id) }, { $set: { endsAt: new Date(Date.now() - 1000) } });
  const barrada = await usar();
  assert.deepEqual([barrada.status, barrada.body.code], [403, "plan_required"]);
  assert.equal((await pedir("/api/me", pessoa)).body.user.recursos.assistente, false);
  // Revogar a chave é segurança: continua aberto em qualquer plano.
  assert.equal((await pedir(`/api/assistant-keys/${item.id}`, pessoa, undefined, "DELETE")).status, 200);
});

test("quem tinha mais no plano pago não perde nada ao voltar para o gratuito", async () => {
  const p = await comPlano("volta", "PLUS"), contas = `/api/spaces/${p.espaco}/accounts`;
  const a = (await pedir(contas, p, { name: "Banco A" })).body.account; const b = (await pedir(contas, p, { name: "Banco B" })).body.account;
  const meta = (await pedir(`/api/spaces/${p.espaco}/transactions`, p, { type: "meta", description: "Viagem", amount: 10, date: hoje, status: "pago" })).body.transaction;
  const compra = (await pedir(`/api/spaces/${p.espaco}/purchase-plans`, p, { item: "Geladeira", total: 900, monthlyLimit: 100 })).body.plan;
  await mudar(p, { planCode: "FREE" });
  assert.equal((await pedir(contas, p)).body.accounts.length, 2);
  assert.equal((await pedir(contas, p, { name: "Banco C" })).status, 403);
  // Arquivar não abre vaga para conta nova; arquivar, reativar, renomear e lançar nas contas que já tem seguem livres.
  assert.equal((await pedir(`${contas}/${b._id}`, p, { archived: true }, "PUT")).status, 200);
  assert.equal((await pedir(contas, p, { name: "Banco C" })).status, 403);
  assert.equal((await pedir(`${contas}/${b._id}`, p, { archived: false }, "PUT")).status, 200);
  assert.equal((await pedir(`${contas}/${b._id}`, p, { name: "Banco D" }, "PUT")).status, 200);
  assert.equal((await pedir(`/api/spaces/${p.espaco}/transactions`, p, { type: "despesa", description: "Pão", amount: 5, date: hoje, status: "pago", accountId: b._id })).status, 201);
  assert.equal((await pedir(`/api/spaces/${p.espaco}/transactions`, p)).body.transactions.length, 2);
  // Meta e plano de compra: mexer é pago; excluir (devolver o dinheiro ao saldo) é livre.
  assert.equal((await pedir(`/api/spaces/${p.espaco}/transactions/${meta._id}`, p, { type: "meta", description: "Viagem", amount: 99, date: hoje, status: "pago" }, "PUT")).body.code, "PLAN_REQUIRED");
  assert.equal((await pedir(`/api/spaces/${p.espaco}/transactions/${meta._id}`, p, undefined, "DELETE")).status, 200);
  assert.equal((await pedir(`/api/spaces/${p.espaco}/purchase-plans/${compra._id}`, p, undefined, "DELETE")).status, 200);
  assert.equal((await pedir("/api/me/export", p)).body.accounts.length, 2);
  assert.ok(a);
});

test("casal e lançamentos são de todos os planos", async () => {
  const p = await comPlano("casal", "FREE"), par = await comPlano("par", "FREE");
  const convite = await pedir("/api/spaces/couple", p, { partnerName: "Par" });
  assert.equal(convite.status, 201);
  assert.equal((await pedir(`/api/invites/${convite.body.invite.code}/accept`, par, {})).status, 200);
  await pedir(`/api/spaces/${p.espaco}/accounts`, p, { name: "Banco A" });
  const divida = await pedir(`/api/spaces/${p.espaco}/transactions`, p, { type: "divida", description: "Cartão", amount: 5, date: hoje, status: "pendente" });
  assert.equal(divida.status, 201, JSON.stringify(divida.body));
});

test("planilha: só os meses pedidos, só do próprio espaço e período conferido", async () => {
  const p = await comPlano("planilha", "PLUS"), outra = await comPlano("outra", "PLUS"), rota = `/api/spaces/${p.espaco}/report-export`;
  await pedir(`/api/spaces/${p.espaco}/accounts`, p, { name: "Banco A" });
  for (const [description, date] of [["Dentro", "2026-10-31"], ["Fora", "2026-11-01"]]) await pedir(`/api/spaces/${p.espaco}/transactions`, p, { type: "despesa", description, amount: 5, date, status: "pago" });
  const r = await pedir(`${rota}?de=2026-09&ate=2026-10`, p);
  assert.deepEqual(r.body.itens.map((item) => item.description), ["Dentro"]);
  assert.equal((await pedir(`${rota}?de=2026-09&ate=2026-10`, outra)).status, 403);
  for (const busca of ["", "?de=2026-13&ate=2026-13", "?de=2026-10&ate=2026-09", "?de[$gt]=&ate=2026-10"]) assert.equal((await pedir(rota + busca, p)).status, 400, busca);
});

test("suporte: a prioridade vem do plano, nunca do pedido; preços vêm da Administração", async () => {
  const plus = await comPlano("sup", "PLUS"), premium = await comPlano("vip", "PREMIUM"), chamado = { subject: "Ajuda", message: "Olá" };
  assert.equal((await pedir("/api/support", plus, chamado)).body.ticket.priority, false);
  assert.equal((await pedir("/api/support", premium, chamado)).body.ticket.priority, true);
  assert.deepEqual((await pedir("/api/plans", plus)).body.plans.map((x) => [x.code, x.price]), [["FREE", 0], ["PLUS", 9.9], ["PREMIUM", 19.9]]);
  assert.equal((await pedir("/api/plans")).status, 401);
});
