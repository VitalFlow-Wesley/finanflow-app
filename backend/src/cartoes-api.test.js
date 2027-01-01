// Cartão de crédito pelas rotas reais: compra não mexe no saldo, pagamento sai uma vez, casal, plano, agente e lixeira.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { calculateSummary, calculateAccountBalances } from "./finance-core.js";
import { mesDaFatura, somaMes } from "./fatura-core.js";
import { dataAindaNaoChegou } from "./cartoes-routes.js";
import { cadastrar, correio } from "../test-apoio/correio.js";

let mongo, server, base, db, logs = "", n = 0;
const origin = "http://localhost:5173", hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
const oid = (id) => new mongoose.Types.ObjectId(String(id));
async function pedir(path, pessoa, body, method = body ? "POST" : "GET", extra = {}) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(pessoa ? { Cookie: pessoa.cookie } : {}), Origin: origin, ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
async function criar(nome, planCode = "PREMIUM") {
  const r = await cadastrar((c, b) => pedir(c, null, b), { name: nome, email: `cartao${n += 1}@example.test`, password: "Test-only-secret-947!", acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pessoa = { id: r.body.user.id, cookie: r.cookie };
  await db.collection("users").updateOne({ _id: oid(pessoa.id) }, { $set: { planCode, accessStatus: "active", accessOrigin: "COURTESY", trialStatus: "CONVERTED" }, $unset: { trialEndsAt: 1 } });
  pessoa.espaco = (await pedir("/api/spaces", pessoa)).body.spaces[0]._id;
  const conta = await pedir(`/api/spaces/${pessoa.espaco}/accounts`, pessoa, { name: `Conta ${nome}`, balance: 1000 });
  assert.equal(conta.status, 201, JSON.stringify(conta.body));
  pessoa.conta = conta.body.account._id;
  return pessoa;
}
const rota = (p, resto = "", espaco = p.espaco) => `/api/spaces/${espaco}/${resto}`;
// Fecha no último dia do mês: "hoje" está sempre na fatura deste mês, em qualquer dia em que o teste rodar.
const novo = async (p, name, extra = {}) => { const r = await pedir(rota(p, "cards"), p, { name, limit: 500, closingDay: 31, dueDay: 10, ...extra }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.card; };
const comprar = async (p, cardId, amount, extra = {}, espaco = p.espaco) => pedir(rota(p, "transactions", espaco), p, { type: "despesa", description: "Mercado", amount, date: hoje, category: "Mercado", cardId, ...extra });
const cartaoDe = async (p, id, espaco = p.espaco) => (await pedir(rota(p, "cards", espaco), p)).body.cards.find((c) => c._id === id);
const lancamentos = async (p, espaco = p.espaco) => (await pedir(rota(p, "transactions", espaco), p)).body.transactions;
const saldo = async (p) => calculateAccountBalances((await pedir(rota(p, "accounts"), p)).body.accounts, await lancamentos(p)).total;
const atual = (card) => card.faturas.find((f) => f.mes === card.atual);
const pagar = (p, card, amount, extra = {}, espaco = p.espaco) => pedir(rota(p, `cards/${card._id}/payments`, espaco), p, { mes: card.atual, amount, accountId: p.conta, date: hoje, ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("cartoes"));
  db = mongoose.connection;
  await db.collection("featureflags").insertMany(["multiconta", "acesso_do_assistente", "modo_casal"].map((key) => ({ key, name: key, audience: "ALL", active: true })));
  const sonda = createServer().listen(0, "127.0.0.1"); await once(sonda, "listening");
  const port = sonda.address().port; await new Promise((ok) => sonda.close(ok)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("cartoes"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ANTHROPIC_API_KEY: "", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (x) => logs += x); server.stderr.on("data", (x) => logs += x);
  let pronto = false;
  for (let i = 0; i < 150 && !pronto; i += 1) { try { pronto = (await pedir("/api/ready")).status === 200; } catch { /* ainda subindo */ } if (!pronto) await new Promise((ok) => setTimeout(ok, 100)); }
  assert.ok(pronto, logs);
}, { timeout: 180000 });
after(async () => { if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("compra não mexe no saldo; pagamento parcial e total saem uma vez; a maior é recusado", async () => {
  const p = await criar("Ana"), card = await novo(p, "PAN");
  assert.equal((await comprar(p, card._id, 300)).status, 201);
  const [compra] = await lancamentos(p);
  assert.deepEqual([compra.cardId, compra.accountId, compra.status, compra.paymentMethod], [card._id, undefined, "pago", "Cartão de crédito"]);
  assert.equal(await saldo(p), 1000);
  let c = await cartaoDe(p, card._id);
  assert.deepEqual([atual(c).total, atual(c).aberto, c.usado, c.disponivel], [300, 300, 300, 200]);

  const demais = await pagar(p, c, 300.01);
  assert.equal(demais.status, 400); assert.match(demais.body.message, /passa do valor aberto/);
  assert.equal((await pagar(p, c, 100, { date: "2099-01-01" })).status, 400);
  const parcial = await pagar(p, c, 120, { requestId: "pagamento-1" });
  assert.equal(parcial.status, 201, JSON.stringify(parcial.body));
  assert.equal((await pagar(p, c, 120, { requestId: "pagamento-1" })).body.duplicate, true);
  assert.equal(await saldo(p), 880);
  assert.deepEqual([atual(parcial.body.card).aberto, parcial.body.card.disponivel], [180, 320]);

  // Dois pagamentos do resto ao mesmo tempo: só um entra.
  const juntos = await Promise.all([pagar(p, c, 180), pagar(p, c, 180)]);
  assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 409], JSON.stringify(juntos.map((r) => r.body)));
  assert.equal(await saldo(p), 700);
  c = await cartaoDe(p, card._id);
  assert.deepEqual([atual(c).aberto, atual(c).estado, c.usado], [0, "paga", 0]);

  // A despesa conta uma vez só no mês; o pagamento não vira despesa.
  const resumo = calculateSummary([{ balance: 1000 }], await lancamentos(p), 0, hoje.slice(0, 7), [c]);
  assert.deepEqual([resumo.cardExpenses, resumo.paidExpenses, resumo.expenses, resumo.paidInvoices, resumo.balance], [300, 0, 0, 300, 700]);
});

test("editar e excluir compra ou pagamento recalcula; status e lembrete da compra são recusados; lixeira restaura", async () => {
  const p = await criar("Bia"), card = await novo(p, "Agibank");
  const compra = (await comprar(p, card._id, 200)).body.transaction;
  const editar = (extra) => pedir(rota(p, `transactions/${compra._id}`), p, { type: "despesa", description: "Mercado", amount: 250, date: hoje, category: "Mercado", ...extra }, "PUT");
  assert.equal((await editar({})).status, 200); // tela antiga, sem cardId: continua no cartão
  let c = await cartaoDe(p, card._id);
  assert.equal(atual(c).total, 250);
  for (const [resto, corpo] of [["status", { status: "pendente" }], ["reminder", { reminderDate: hoje }]]) assert.equal((await pedir(rota(p, `transactions/${compra._id}/${resto}`), p, corpo, "PATCH")).status, 400);
  const lote = await pedir(rota(p, "transactions/batch"), p, { action: "pendente", ids: [compra._id] });
  assert.equal(lote.body.refused.length, 1);

  const pago = (await pagar(p, c, 250)).body.transaction;
  const corrigir = (amount) => pedir(rota(p, `cards/${card._id}/payments/${pago._id}`), p, { amount, date: hoje }, "PUT");
  assert.equal((await corrigir(251)).status, 400);
  assert.equal((await corrigir(100)).status, 200);
  assert.equal(await saldo(p), 900);
  assert.equal((await pedir(rota(p, `transactions/${pago._id}`), p, { type: "despesa", description: "x", amount: 1, date: hoje }, "PUT")).status, 400);
  assert.equal((await pedir(rota(p, `transactions/${pago._id}`), p, undefined, "DELETE")).status, 200);
  assert.equal(await saldo(p), 1000);
  c = await cartaoDe(p, card._id);
  assert.equal(atual(c).aberto, 250);

  // Restaurar o pagamento depois de pagar de novo passaria do valor: 409. Sem isso, volta.
  const lixo = (await pedir(rota(p, "trash"), p)).body.items[0];
  const outro = (await pagar(p, c, 250)).body.transaction;
  assert.equal((await pedir(rota(p, `history/${lixo.id}/restore`), p, {})).status, 409);
  await pedir(rota(p, `transactions/${outro._id}`), p, undefined, "DELETE");
  assert.equal((await pedir(rota(p, `history/${lixo.id}/restore`), p, {})).status, 200);
  assert.equal(await saldo(p), 900);

  // Tirar do cartão: vira despesa comum e aí sim sai da conta.
  assert.equal((await editar({ cardId: null, status: "pago", accountId: p.conta })).status, 200);
  assert.equal(await saldo(p), 650);
  assert.equal(atual(await cartaoDe(p, card._id)).total, 0);
});

test("parcelas caem em faturas seguidas e ocupam o limite; conta mensal futura não ocupa", async () => {
  const p = await criar("Caio"), card = await novo(p, "Nubank", { limit: 1000 });
  assert.equal((await comprar(p, card._id, 100, { installmentCount: 3 })).status, 201);
  assert.equal((await comprar(p, card._id, 40, { recurrence: "monthly", description: "Streaming" })).status, 201);
  const c = await cartaoDe(p, card._id);
  assert.deepEqual([0, 1, 2].map((i) => c.faturas.find((f) => f.mes === somaMes(c.atual, i)).total), [140, 100, 100]);
  assert.equal(c.usado, 340);
  assert.equal(c.faturas.find((f) => f.mes === somaMes(c.atual, 1)).previsto, 40);
  const resumo = calculateSummary([{ balance: 1000 }], await lancamentos(p), 0, somaMes(hoje.slice(0, 7), 1), []);
  assert.deepEqual([resumo.expenses, resumo.balance], [0, 1000]);
  const detalhe = (await pedir(rota(p, `cards/${card._id}/faturas/${somaMes(c.atual, 1)}`), p)).body;
  assert.deepEqual([detalhe.compras.length, detalhe.previstas.length, detalhe.fatura.total], [1, 1, 100]);
  // Mudou o fechamento: as compras se reorganizam sozinhas, nada foi gravado.
  const mudou = await pedir(rota(p, `cards/${card._id}`), p, { closingDay: 1, dueDay: 8 }, "PUT");
  assert.equal(mudou.status, 200);
  assert.ok(mudou.body.card.faturas.some((f) => f.mes === mesDaFatura(mudou.body.card, hoje) && f.total === 140));
});

test("cadastro: validação, nada de número completo, arquivar com fatura aberta, excluir só vazio", async () => {
  const p = await criar("Davi"), card = await novo(p, "PAN", { last4: "1234", bandeira: "visa", modelo: "dourado" });
  assert.deepEqual([card.last4, card.bandeira, card.modelo], ["1234", "visa", "dourado"]);
  for (const ruim of [{ closingDay: 32 }, { dueDay: 0 }, { limit: -1 }, { last4: "4111111111111111" }, { cvv: "123" }, { bandeira: "x" }]) assert.equal((await pedir(rota(p, "cards"), p, { name: "Outro", limit: 1, closingDay: 1, dueDay: 8, ...ruim })).status, 400, JSON.stringify(ruim));
  assert.equal((await pedir(rota(p, "cards"), p, { name: "pan", limit: 1, closingDay: 1, dueDay: 8 })).status, 409);
  assert.equal((await comprar(p, card._id, 50, { type: "receita" })).status, 400);
  assert.equal((await comprar(p, card._id, 50, { description: "4111 1111 1111 1111" })).status, 400);
  assert.equal((await comprar(p, "a".repeat(24), 50)).status, 400);
  await comprar(p, card._id, 50);
  assert.equal((await pedir(rota(p, `cards/${card._id}`), p, undefined, "DELETE")).status, 409);
  assert.equal((await pedir(rota(p, `cards/${card._id}`), p, { archived: true }, "PUT")).status, 200);
  assert.equal((await comprar(p, card._id, 10)).status, 400);
  const c = await cartaoDe(p, card._id);
  assert.deepEqual([c.archived, atual(c).aberto], [true, 50]);
  assert.equal((await pagar(p, c, 50)).status, 201);
  const vazio = await novo(p, "Vazio");
  assert.equal((await pedir(rota(p, `cards/${vazio._id}`), p, undefined, "DELETE")).status, 200);
});

test("casal: o parceiro vê, compra e paga da conta dele; a fatura é uma só; estranho não acessa", async () => {
  const ana = await criar("Ana"), beto = await criar("Beto"), fora = await criar("Fora");
  const card = await novo(ana, "PAN");
  const convite = await pedir("/api/spaces/couple", ana, { partnerName: "Beto" });
  assert.equal((await pedir(`/api/invites/${convite.body.invite.code}/accept`, beto, {})).status, 200);
  const casal = convite.body.space._id;
  const visto = await cartaoDe(beto, card._id, casal);
  assert.deepEqual([visto.dono, visto.meu], ["Ana", false]);
  const compra = await comprar(beto, card._id, 80, {}, casal);
  assert.equal(compra.status, 201, JSON.stringify(compra.body));
  assert.equal(compra.body.transaction.responsibleName, "Beto");
  assert.equal((await pedir(rota(beto, `cards/${card._id}`, casal), beto, { limit: 9 }, "PUT")).status, 403);
  assert.equal((await pagar(beto, visto, 30, {}, casal)).status, 201);
  assert.deepEqual([await saldo(ana), await saldo(beto)], [1000, 970]);
  // Ana, no espaço individual dela, vê a compra e o que o Beto já pagou.
  const meu = await cartaoDe(ana, card._id);
  assert.deepEqual([atual(meu).total, atual(meu).pago, atual(meu).aberto], [80, 30, 50]);
  const detalhe = (await pedir(rota(ana, `cards/${card._id}/faturas/${meu.atual}`), ana)).body;
  assert.deepEqual([detalhe.compras[0].meu, detalhe.pagamentos[0].meu, detalhe.pagamentos[0].accountId, detalhe.pagamentos[0].responsibleName], [false, false, undefined, "Beto"]);
  for (const caminho of ["cards", `cards/${card._id}/faturas/${meu.atual}`]) assert.equal((await pedir(rota(ana, caminho), fora)).status, 403);
  assert.equal((await pedir(rota(fora, `cards/${card._id}/payments`), fora, { mes: meu.atual, amount: 1 })).status, 404);
  assert.equal((await comprar(fora, card._id, 10)).status, 400);
});

test("plano: gratuito tem um cartão ativo; quem já tem vários continua usando e pagando todos", async () => {
  const p = await criar("Gil", "PLUS"), a = await novo(p, "PAN"), b = await novo(p, "Nubank");
  await db.collection("users").updateOne({ _id: oid(p.id) }, { $set: { planCode: "FREE" } });
  const terceiro = await pedir(rota(p, "cards"), p, { name: "Agibank", limit: 1, closingDay: 1, dueDay: 8 });
  assert.deepEqual([terceiro.status, terceiro.body.code, terceiro.body.recurso, terceiro.body.planoMinimo], [403, "PLAN_REQUIRED", "cartoes", "PLUS"]);
  assert.equal((await comprar(p, b._id, 20)).status, 201);
  assert.equal((await pagar(p, await cartaoDe(p, b._id), 20)).status, 201);
  assert.equal((await pedir(rota(p, `cards/${a._id}`), p, { archived: true }, "PUT")).status, 200);
  assert.equal((await pedir(rota(p, `cards/${a._id}`), p, { archived: false }, "PUT")).status, 403);
  assert.equal((await pedir(rota(p, `cards/${b._id}`), p, { archived: true }, "PUT")).status, 200);
  assert.equal((await pedir(rota(p, "cards"), p, { name: "Agibank", limit: 1, closingDay: 1, dueDay: 8 })).status, 201);
});

test("agente: com nome, sem nome, inexistente, sem cartão, débito e consultas calculadas no servidor", async () => {
  const p = await criar("Hugo"), falar = async (text, extra = {}) => (await pedir(rota(p, "agent/message"), p, { text, ...extra })).body;
  const sem = await falar("gastei 30 na padaria no cartão");
  assert.equal(sem.semCartao, true); assert.match(sem.reply, /não salvei nada/);
  const pan = await novo(p, "PAN");
  assert.equal((await falar("gastei 30 na padaria no cartão")).proposta.dados.cartaoId, pan._id); // só um: usa e mostra
  await novo(p, "Nubank");
  const pergunta = await falar("gastei 30 na padaria no cartão");
  assert.deepEqual([pergunta.tipo, pergunta.campo, pergunta.opcoes], ["pergunta", "cartao", ["PAN", "Nubank"]]);
  const escolhido = await falar("", { rascunho: pergunta.rascunho, campo: "cartao", resposta: "Nubank" });
  assert.deepEqual([escolhido.tipo, escolhido.proposta.resumo[0]], ["confirmar", ["Cartão", "Nubank"]]);
  assert.match(escolhido.proposta.resumo.find(([nome]) => nome === "Fatura")[1], /^fecha \d\d\/\d\d • vence \d\d\/\d\d$/);
  const direto = await falar("gastei 30 na padaria no cartão do PAN");
  assert.equal(direto.proposta.dados.cartaoId, pan._id);
  assert.match((await falar("gastei 30 na padaria no cartão do Itaú")).reply, /Não achei um cartão “itau”/);
  assert.equal((await falar("gastei 30 na padaria no débito")).proposta.dados.cartaoId, undefined);
  const salvo = await pedir(rota(p, "agent/confirm"), p, { ...direto.proposta, requestId: "agente-1" });
  assert.equal(salvo.status, 201, JSON.stringify(salvo.body)); assert.match(salvo.body.reply, /no cartão PAN/);
  assert.equal(await saldo(p), 1000);
  assert.match((await falar("quanto está a fatura do PAN?")).reply, /PAN: fatura atual R\$ 30,00/);
  assert.match((await falar("quanto falta do limite do PAN?")).reply, /faltam R\$ 470,00 do limite de R\$ 500,00/);
  assert.match((await falar("quando vence a fatura?")).reply, /PAN: .*vence em[\s\S]*Nubank: /);
  assert.match((await falar("paguei 30 da fatura do PAN")).reply, /Pagar fatura/);
  assert.match((await falar("gastei 30 no cartão 4111 1111 1111 1111")).reply, /não mande o número/);
});

test("API do assistente: lê cartões, lança no cartão, não paga fatura nem troca a conta da compra", async () => {
  const p = await criar("Iris"), card = await novo(p, "PAN");
  const { key } = (await pedir("/api/assistant-keys", p, { name: "Javis", permissions: ["read", "create", "edit_own", "delete_own", "import_batch"], consent: true })).body;
  const api = (path, body, method) => pedir(`/api/assistant-api/v1/${path}`, null, body, method, { Authorization: `Bearer ${key}` });
  const feito = await api("transactions", { type: "despesa", description: "Livro", amount: 60, date: hoje, cardId: card._id });
  assert.equal(feito.status, 201, JSON.stringify(feito.body));
  assert.deepEqual([feito.body.transaction.cardId, feito.body.transaction.accountId], [card._id, null]);
  const id = feito.body.transaction.id;
  assert.equal((await api(`transactions/${id}`, { amount: 70 }, "PATCH")).body.transaction.cardId, card._id);
  assert.equal((await api(`transactions/${id}`, { status: "pendente" }, "PATCH")).status, 409);
  const lote = await api("transactions/batch", { confirmed: true, transactions: [{ type: "despesa", description: "ok", amount: 1, date: hoje }, { type: "despesa", description: "x", amount: 1, date: hoje, cardId: "a".repeat(24) }] });
  assert.equal(lote.status, 400); assert.match(lote.body.message, /Item 2/);
  const { cartoes } = (await api("cards")).body;
  assert.deepEqual([cartoes[0].usado, cartoes[0].disponivel], [70, 430]);
  assert.equal((await api("balances")).body.saldoTotal, 1000);
  assert.equal((await api("dues?days=60")).body.vencimentos[0].descricao, "Fatura PAN");
  const pago = await pagar(p, await cartaoDe(p, card._id), 70);
  assert.equal((await api(`transactions/${pago.body.transaction._id}`, { amount: 1 }, "PATCH")).status, 409);
  assert.equal((await api("balances")).body.saldoTotal, 930);
});

test("data do pagamento: vale o hoje de quem está num fuso à frente do Brasil; além disso é futuro", () => {
  const noite = Date.parse("2027-01-01T00:30:00Z"); // 21h30 de 31/12 no Brasil, já 01/01 em Lisboa
  assert.equal(dataAindaNaoChegou("2026-12-31", noite), false);
  assert.equal(dataAindaNaoChegou("2027-01-01", noite), false);
  assert.equal(dataAindaNaoChegou("2027-01-02", noite), true);
  assert.equal(dataAindaNaoChegou("2027-01-02", Date.parse("2027-01-01T10:30:00Z")), false); // já é dia 2 em Kiritimati
});
