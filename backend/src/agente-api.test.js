import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Agente de regras e importação de extrato. Servidor REAL, banco em memória, sem rede externa e sem IA.
let mongo, server, base, db, alice, bob, aliceSpace, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!";
async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
const say = (user, space, text, extra = {}) => request(`/api/spaces/${space}/agent/message`, user.cookie, { text, ...extra });
const confirm = (user, space, body) => request(`/api/spaces/${space}/agent/confirm`, user.cookie, body);
const txs = async (user, space) => (await request(`/api/spaces/${space}/transactions`, user.cookie)).body.transactions || [];

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("agente"));
  db = mongoose.connection;
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("agente"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (c) => { logs += c; }); server.stderr.on("data", (c) => { logs += c; });
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await request("/api/ready")).status === 200) { ready = true; break; } } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 500)); }
  assert.ok(ready, logs);
  const fixtures = [];
  for (const email of ["ana@example.test", "beto@example.test"]) {
    const r = await cadastrar((c, b) => request(c, null, b), { name: email.split("@")[0], email, password, acceptLegal: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    fixtures.push({ ...r.body.user, cookie: r.cookie });
  }
  [alice, bob] = fixtures;
  aliceSpace = (await request("/api/spaces", alice.cookie)).body.spaces.find((s) => s.type === "individual")._id;
}, { timeout: 180000 });
after(async () => {
  if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); }
  await mongoose.disconnect(); await mongo?.stop();
});

test("lançar falando: mostra o que entendeu e NADA é salvo antes de confirmar", async () => {
  assert.equal((await request(`/api/spaces/${aliceSpace}/agent/message`, null, { text: "gastei 25 na padaria" })).status, 401, "sem login não entende nada");
  const r = await say(alice, aliceSpace, "gastei 25 na padaria no débito");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.tipo, "confirmar");
  assert.deepEqual(Object.fromEntries(r.body.proposta.resumo), { Tipo: "Despesa", Descrição: "Padaria", Valor: "R$ 25,00", Categoria: "Alimentação", "Forma de pagamento": "Cartão de débito", Data: r.body.proposta.resumo.find(([k]) => k === "Data")[1], Situação: "Pago" });
  assert.equal((await txs(alice, aliceSpace)).length, 0, "ainda não salvou");
  const ok = await confirm(alice, aliceSpace, { acao: "lancar", dados: r.body.proposta.dados, requestId: "req-1" });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const lista = await txs(alice, aliceSpace);
  assert.equal(lista.length, 1); assert.equal(lista[0].origin, "agente"); assert.equal(lista[0].category, "Alimentação"); assert.equal(lista[0].paymentMethod, "Cartão de débito");
  assert.equal((await confirm(alice, aliceSpace, { acao: "lancar", dados: r.body.proposta.dados, requestId: "req-1" })).body.duplicate, true, "confirmar duas vezes não duplica");
  assert.equal((await txs(alice, aliceSpace)).length, 1);
});

test("categoria desconhecida: pergunta (nunca inventa); valor ausente: pergunta quanto foi", async () => {
  const r = await say(alice, aliceSpace, "gastei 30 com a coisa do fulano");
  assert.equal(r.body.tipo, "pergunta"); assert.equal(r.body.campo, "categoria"); assert.ok(r.body.opcoes.includes("Saúde"));
  const bad = await say(alice, aliceSpace, "", { rascunho: r.body.rascunho, campo: "categoria", resposta: "Qualquer" });
  assert.equal(bad.status, 400, "só categorias da lista");
  const c = await say(alice, aliceSpace, "", { rascunho: r.body.rascunho, campo: "categoria", resposta: "Lazer" });
  assert.equal(c.body.tipo, "confirmar"); assert.equal(c.body.proposta.dados.categoria, "Lazer");
  const antes = (await txs(alice, aliceSpace)).length;
  const q = await say(alice, aliceSpace, "paguei a farmácia agorinha");
  assert.equal(q.body.tipo, "pergunta"); assert.equal(q.body.campo, "valor"); assert.match(q.body.reply, /quanto foi\?/i); assert.equal(q.body.proposta, undefined);
  const responder = (resposta) => say(alice, aliceSpace, "", { rascunho: q.body.rascunho, campo: "valor", resposta });
  const v = await responder("32,50");
  assert.equal(v.body.tipo, "confirmar"); assert.equal(v.body.proposta.dados.valor, 32.5); assert.equal(v.body.proposta.dados.categoria, "Saúde"); assert.equal(v.body.proposta.dados.status, "pago");
  assert.equal((await responder("não sei")).body.tipo, "pergunta", "sem número continua perguntando");
  const d = await responder("deixa pra lá");
  assert.equal(d.body.tipo, "resposta"); assert.match(d.body.reply, /não salvei nada/i);
  assert.equal((await say(alice, aliceSpace, "que horas passa o ônibus pro centro?")).body.tipo, "nao_entendi");
  assert.equal((await say(alice, aliceSpace, "comprei um celular em 10x")).body.tipo, "resposta", "parcelado continua recusando");
  assert.equal((await txs(alice, aliceSpace)).length, antes, "nada foi salvo");
});

test("futuro nunca é pago: conta a pagar com aviso e receita pendente", async () => {
  const amanha = new Date(Date.parse(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" })}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const c = await say(alice, aliceSpace, "amanhã vence o boleto de 340 do condomínio");
  assert.equal(c.body.tipo, "confirmar", JSON.stringify(c.body));
  assert.deepEqual(c.body.proposta.dados, { tipo: "despesa", valor: 340, descricao: "Condomínio", categoria: "Moradia", formaPagamento: "Boleto", data: amanha, status: "pendente", lembrete: true });
  const salvo = await confirm(alice, aliceSpace, { acao: "lancar", dados: c.body.proposta.dados });
  assert.equal(salvo.status, 201, JSON.stringify(salvo.body));
  const t = (await txs(alice, aliceSpace)).find((x) => x._id === salvo.body.id);
  assert.equal(t.status, "pendente"); assert.equal(t.date, amanha); assert.deepEqual([...t.reminderDays].sort(), [0, 1]);

  const a = await say(alice, aliceSpace, "amanhã pago 90 da academia");
  assert.equal(a.body.campo, "categoria", "não sabe a categoria: pergunta");
  const a2 = await say(alice, aliceSpace, "", { rascunho: a.body.rascunho, campo: "categoria", resposta: "Saúde" });
  assert.equal(a2.body.proposta.dados.status, "pendente"); assert.equal(a2.body.proposta.dados.data, amanha); assert.equal(a2.body.proposta.dados.lembrete, true);

  const r = await say(alice, aliceSpace, "vou receber 500 de freela");
  assert.equal(r.body.campo, "data");
  const r2 = await say(alice, aliceSpace, "", { rascunho: r.body.rascunho, campo: "data", resposta: "amanhã" });
  assert.equal(r2.body.proposta.dados.status, "pendente"); assert.equal(Object.fromEntries(r2.body.proposta.resumo).Situação, "A receber");
  assert.equal((await say(alice, aliceSpace, "vou pagar 900 do celular em 3x amanhã")).body.tipo, "resposta", "parcelado continua recusando");

  const forcado = await confirm(alice, aliceSpace, { acao: "lancar", dados: { ...c.body.proposta.dados, lembrete: false, status: "pago", descricao: "Forçado" } });
  assert.equal(forcado.status, 201);
  assert.equal((await txs(alice, aliceSpace)).find((x) => x._id === forcado.body.id).status, "pendente", "o servidor não aceita futuro como pago");
  for (const id of [salvo.body.id, forcado.body.id]) assert.equal((await request(`/api/spaces/${aliceSpace}/transactions/${id}`, alice.cookie, undefined, "DELETE")).status, 200);
});

test("consultas: gasto por categoria, saldo, vencimentos e meta", async () => {
  assert.match((await say(alice, aliceSpace, "quanto gastei com alimentação este mês")).body.reply, /R\$ 25,00 pagos/);
  assert.match((await say(alice, aliceSpace, "qual meu saldo")).body.reply, /R\$/);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
  assert.equal((await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, { type: "despesa", description: "Conta de luz", amount: 80, date: today, category: "Moradia", status: "pendente" })).status, 201);
  assert.match((await say(alice, aliceSpace, "o que vence esta semana")).body.reply, /Conta de luz: R\$ 80,00/);
  assert.equal((await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, { type: "meta", description: "Viagem", amount: 300, goalTarget: 1000, date: today, category: "Outro", status: "pago" })).status, 201);
  assert.match((await say(alice, aliceSpace, "quanto falta pra meta viagem")).body.reply, /faltam R\$ 700,00/);
});

test("lembrete: pergunta o que falta e cria conta a pagar com aviso", async () => {
  const r = await say(alice, aliceSpace, "me lembra de pagar a internet dia 12");
  assert.equal(r.body.campo, "valor");
  const v = await say(alice, aliceSpace, "", { rascunho: r.body.rascunho, campo: "valor", resposta: "99,90" });
  assert.equal(v.body.tipo, "confirmar"); assert.equal(v.body.proposta.dados.status, "pendente");
  const ok = await confirm(alice, aliceSpace, { acao: "lancar", dados: v.body.proposta.dados });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const t = (await txs(alice, aliceSpace)).find((x) => x.description === "Internet");
  assert.equal(t.status, "pendente"); assert.deepEqual([...t.reminderDays].sort(), [0, 1]);
});

test("corrigir categoria e apagar o último (vai para a lixeira com registro)", async () => {
  const antes = await txs(alice, aliceSpace);
  const ultimo = [...antes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).find((t) => ["despesa", "receita"].includes(t.type));
  const c = await say(alice, aliceSpace, "corrige a categoria do último para Saúde");
  assert.equal(c.body.tipo, "confirmar");
  const okc = await confirm(alice, aliceSpace, c.body.proposta);
  assert.equal(okc.status, 200, JSON.stringify(okc.body));
  assert.equal((await txs(alice, aliceSpace)).find((t) => t._id === ultimo._id).category, "Saúde");
  const a = await say(alice, aliceSpace, "apaga o último lançamento");
  assert.equal(a.body.tipo, "confirmar");
  assert.equal((await txs(alice, aliceSpace)).length, antes.length, "ainda não apagou");
  assert.equal((await confirm(alice, aliceSpace, a.body.proposta)).status, 200);
  assert.equal((await txs(alice, aliceSpace)).length, antes.length - 1);
  const lixeira = (await request(`/api/spaces/${aliceSpace}/trash`, alice.cookie)).body;
  assert.ok(JSON.stringify(lixeira).includes(ultimo.description), "o lançamento está na lixeira");
  const audit = await db.collection("auditlogs").findOne({ spaceId: new mongoose.Types.ObjectId(aliceSpace), action: "delete", actorName: "Agente FinanFlow" });
  assert.ok(audit, "registro da exclusão com o nome do agente");
});

test("frases do dia a dia: mostra a conta da soma, pergunta na dúvida e não mistura", async () => {
  const antes = (await txs(alice, aliceSpace)).length;
  const soma = await say(alice, aliceSpace, "gastei 15 de pão e mais 22 de café na padaria");
  assert.equal(soma.body.tipo, "confirmar"); assert.equal(soma.body.proposta.dados.valor, 37);
  assert.equal(Object.fromEntries(soma.body.proposta.resumo).Valor, "R$ 37,00 (R$ 15,00 + R$ 22,00)");
  const duvida = await say(alice, aliceSpace, "gastei 40 na loja 12");
  assert.equal(duvida.body.tipo, "pergunta"); assert.equal(duvida.body.campo, "valor"); assert.match(duvida.body.reply, /R\$ 40,00.*R\$ 12,00/);
  const valor = await say(alice, aliceSpace, "", { rascunho: duvida.body.rascunho, campo: "valor", resposta: "40" });
  assert.equal(valor.body.tipo, "confirmar"); assert.equal(valor.body.proposta.dados.valor, 40);
  const separar = await say(alice, aliceSpace, "gastei 15 de pão e mais 30 de uber");
  assert.equal(separar.body.tipo, "resposta"); assert.equal(separar.body.proposta, undefined); assert.match(separar.body.reply, /um de cada vez/);
  assert.equal((await txs(alice, aliceSpace)).length, antes, "nada foi salvo");
});

test("15 e 22: pergunta o total, não salva nada antes da resposta e usa o que a pessoa responder", async () => {
  const antes = (await txs(alice, aliceSpace)).length;
  const r = await say(alice, aliceSpace, "gastei 15 e 22 no mercado");
  assert.equal(r.body.tipo, "pergunta"); assert.equal(r.body.campo, "valor"); assert.equal(r.body.proposta, undefined);
  assert.match(r.body.reply, /R\$ 15,22.*R\$ 37,00.*total\?/);
  const responder = (resposta) => say(alice, aliceSpace, "", { rascunho: r.body.rascunho, campo: "valor", resposta });
  for (const [resposta, valor] of [["37", 37], ["15 mais 22", 37], ["15,22", 15.22], ["15 reais e 22 centavos", 15.22], ["38 e 50", 38.5]]) {
    const c = await responder(resposta);
    assert.equal(c.body.tipo, "confirmar", resposta); assert.equal(c.body.proposta.dados.valor, valor, resposta); assert.equal(c.body.proposta.dados.categoria, "Mercado");
  }
  assert.equal((await responder("15 reais e 22")).body.tipo, "pergunta", "resposta ainda ambígua: pergunta de novo");
  assert.equal((await txs(alice, aliceSpace)).length, antes, "nada foi salvo");
});

test("consultas com período: gasto de ontem não traz o mês, e vencimento respeita o dia pedido", async () => {
  const dia = (n) => { const d = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" })}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const cria = async (description, amount, date, category, status) => assert.equal((await request(`/api/spaces/${aliceSpace}/transactions`, alice.cookie, { type: "despesa", description, amount, date, category, status })).status, 201);
  await cria("Posto ontem", 151, dia(-1), "Transporte", "pago");
  await cria("Cinema hoje", 61, dia(0), "Lazer", "pago");
  await cria("Conta amanhã", 71, dia(1), "Moradia", "pendente");
  await cria("Conta depois", 72, dia(5), "Moradia", "pendente");
  const ontem = (await say(alice, aliceSpace, "quanto eu gastei ontem?")).body.reply;
  assert.match(ontem, /Transporte: R\$ 151,00/); assert.doesNotMatch(ontem, /61,00/);
  assert.ok(ontem.includes(dia(-1).split("-").reverse().join("/")), "diz de que dia é");
  assert.match((await say(alice, aliceSpace, "quanto gastei com transporte ontem")).body.reply, /R\$ 151,00 pagos/);
  const contas = (await say(alice, aliceSpace, "tem boleto pra pagar até amanhã?")).body.reply;
  assert.match(contas, /Conta amanhã/); assert.doesNotMatch(contas, /Conta depois/);
});

test("isolamento: outra pessoa não confirma nem lê pelo espaço alheio", async () => {
  const alvo = (await txs(alice, aliceSpace))[0];
  assert.equal((await say(bob, aliceSpace, "qual meu saldo")).status, 403);
  assert.equal((await confirm(bob, aliceSpace, { acao: "apagar", id: alvo._id })).status, 403);
  const bobSpace = (await request("/api/spaces", bob.cookie)).body.spaces.find((s) => s.type === "individual")._id;
  assert.equal((await confirm(bob, bobSpace, { acao: "apagar", id: alvo._id })).status, 400, "id de outro espaço não existe para ele");
});

test("frase não entendida: só guarda com permissão, sem nome e sem valor", async () => {
  const frase = "me conta uma piada com Maria de 45 reais";
  assert.equal((await say(alice, aliceSpace, frase)).body.tipo, "nao_entendi");
  assert.equal(await db.collection("agentphrases").countDocuments(), 0, "sem permissão nada é guardado");
  assert.equal((await request("/api/agent/prefs", alice.cookie, { learn: true })).body.learn, true);
  const r = await say(alice, aliceSpace, frase);
  assert.equal(r.body.fraseGuardada, true);
  const guardadas = await db.collection("agentphrases").find().toArray();
  assert.equal(guardadas.length, 1);
  assert.equal(guardadas[0].texto, "me conta uma piada com _ de # reais");
  assert.equal(guardadas[0].texto.includes("Maria"), false); assert.equal(/\d/.test(guardadas[0].texto.replace("#", "")), false);
  assert.equal((await request("/api/agent/prefs", alice.cookie, { learn: false })).body.learn, false);
});

const OFX = `<OFX><BANKTRANLIST><STMTTRN><DTPOSTED>20261205<TRNAMT>-25.90<FITID>f1<MEMO>PADARIA PAO QUENTE</STMTTRN><STMTTRN><DTPOSTED>20261206<TRNAMT>3500.00<FITID>f2<MEMO>SALARIO EMPRESA</STMTTRN><STMTTRN><DTPOSTED>20261207<TRNAMT>-60.00<FITID>f3<MEMO>XPTO COMERCIO 123</STMTTRN></BANKTRANLIST></OFX>`;
test("importar extrato: prévia com categoria sugerida, saldo antes e duplicado; confirmar salva; repetir marca duplicado", async () => {
  assert.equal((await request(`/api/spaces/${aliceSpace}/import/preview`, alice.cookie, { nome: "x.pdf", conteudo: "%PDF" })).status, 400);
  const p = await request(`/api/spaces/${aliceSpace}/import/preview`, alice.cookie, { nome: "extrato.ofx", conteudo: OFX });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.deepEqual(p.body.linhas.map((l) => [l.tipo, l.categoria, l.duplicado]), [["despesa", "Alimentação", null], ["receita", "Salário", null], ["despesa", null, null]]);
  assert.equal(typeof p.body.saldoAntes, "number");
  const antes = (await txs(alice, aliceSpace)).length;
  const semCategoria = await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas: p.body.linhas });
  assert.equal(semCategoria.status, 400, "item sem categoria exige escolha");
  assert.equal((await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { linhas: p.body.linhas })).status, 400, "exige confirmação");
  assert.equal((await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas: [null] })).status, 400, "item vazio é recusado, não derruba");
  assert.equal((await txs(alice, aliceSpace)).length, antes, "nada foi salvo");
  const linhas = p.body.linhas.map((l) => (l.categoria ? l : { ...l, categoria: "Compras" }));
  const ok = await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas });
  assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.criados, 3);
  const nova = (await txs(alice, aliceSpace)).filter((t) => t.origin === "importacao");
  assert.equal(nova.length, 3); assert.ok(nova.every((t) => t.status === "pago"));
  const again = await request(`/api/spaces/${aliceSpace}/import/preview`, alice.cookie, { nome: "extrato.ofx", conteudo: OFX });
  assert.ok(again.body.linhas.every((l) => l.duplicado), "o mesmo extrato volta todo marcado como duplicado");
  const dup = await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas });
  assert.equal(dup.body.criados, 0); assert.equal(dup.body.ignorados, 3);
});

test("chave do assistente: validade escolhida (7, 30 ou 90 dias) e inválida recusada", async () => {
  await db.collection("featureflags").updateOne({ key: "acesso_do_assistente" }, { $set: { active: true, audience: "ALL" } }, { upsert: true });
  const novo = (validityDays) => request("/api/assistant-keys", alice.cookie, { name: "Javis", permissions: ["read"], consent: true, ...(validityDays === undefined ? {} : { validityDays }) });
  assert.equal((await novo(5)).status, 400);
  const sete = await novo(7);
  assert.equal(sete.status, 201, JSON.stringify(sete.body));
  const dias = (iso) => Math.round((new Date(iso) - Date.now()) / 86400000);
  assert.equal(dias(sete.body.item.expiresAt), 7);
  assert.equal(dias((await novo()).body.item.expiresAt), 90, "sem validade escolhida mantém 90 dias");
});

test("importar extrato: duas compras iguais no mesmo dia entram as duas, e repetir o arquivo não duplica", async () => {
  const conteudo = "Data;Descrição;Valor\n03/12/2026;Padaria Gemea;-5,00\n03/12/2026;Padaria Gemea;-5,00\n04/12/2026;Farmacia Gemea;-9,00\n";
  const previa = () => request(`/api/spaces/${aliceSpace}/import/preview`, alice.cookie, { nome: "a.csv", conteudo });
  const linhas = (await previa()).body.linhas;
  assert.equal(new Set(linhas.map((l) => l.id)).size, 3, "cada linha tem o seu identificador");
  const ok = await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas });
  assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.criados, 3);
  assert.equal((await txs(alice, aliceSpace)).filter((t) => t.description === "Padaria Gemea").length, 2);
  assert.ok((await previa()).body.linhas.every((l) => l.duplicado === "Já importado antes"));
  const repetido = await request(`/api/spaces/${aliceSpace}/import/confirm`, alice.cookie, { confirmado: true, linhas: [{ ...linhas[0], id: "imp:mesmo" }, { ...linhas[0], id: "imp:mesmo" }] });
  assert.equal(repetido.status, 201, "id repetido no pedido não quebra"); assert.equal(repetido.body.criados, 1);
});
test("compra parcelada: o agente não lança o valor inteiro como pago; avisa onde parcelar", async () => {
  for (const texto of ["comprei um tênis de 199,90 em 3x no cartão", "comprei uma geladeira de 1800 em dez vezes", "gastei 300 na farmácia parcelado em 2 parcelas", "comprei um celular em 12x de 150"]) {
    const r = await say(alice, aliceSpace, texto);
    assert.equal(r.body.tipo, "resposta", texto); assert.match(r.body.reply, /parcelad/i); assert.match(r.body.reply, /Parcelamento/);
  }
  for (const texto of ["paguei 100 da segunda parcela do curso", "gastei 25 na padaria no débito"]) assert.equal((await say(alice, aliceSpace, texto)).body.tipo, "confirmar", texto);
});
