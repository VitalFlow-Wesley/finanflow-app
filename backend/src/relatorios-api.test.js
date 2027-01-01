import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import express from "express";
import { generateVAPIDKeys } from "web-push";
import { criarPush, criarRelatorios, enderecoPushValido, registerReportRoutes, relatoriosInteligentesLiberado, PushDevice, ReportConfig, SmartReport } from "./relatorios.js";
import { canAccessAdmin } from "./admin-policy.js";
import { corpoDoAviso, dataLocal, somarDias } from "./relatorio-core.js";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Rotas de verdade (servidor à parte, com chaves VAPID descartáveis) e o agendador aqui dentro, com relógio controlado, no mesmo banco.
let mongo, server, base, db, servico, outroProcesso, comEnvio, baseComEnvio, foraDoAr = false, logs = "";
const avisos = [], limites = [];
const origin = "http://localhost:5173", password = "Test-only-secret-947!", fuso = "America/Fortaleza";
const vapid = generateVAPIDKeys();
const env = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: "https://example.test" };
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const hoje = () => dataLocal(new Date(), fuso);
const ontem = () => somarDias(hoje(), -1);

async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const r = await fetch(base + path, { method, signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
let count = 0;
async function person(name) {
  count += 1;
  const email = `${name.toLowerCase()}${count}@example.test`;
  const r = await cadastrar((c, b) => request(c, null, b), { name, email, password, acceptLegal: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const space = (await request("/api/spaces", r.cookie)).body.spaces.find((item) => item.type === "individual")._id;
  return { id: r.body.user.id, email, cookie: r.cookie, space };
}
const gasto = async (user, extra = {}) => { const r = await request(`/api/spaces/${user.space}/transactions`, user.cookie, { type: "despesa", description: "Mercado", amount: 50, date: ontem(), category: "Alimentação", status: "pago", ...extra }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r; };
const ligar = (user, extra = {}) => request("/api/reports/settings", user.cookie, { ativo: true, frequencias: { diario: true }, hora: "08:00", diaSemana: 1, diaMes: 1, fuso, ...extra }, "PUT");
const lista = async (user) => (await request("/api/reports", user.cookie)).body;
const config = (user) => ReportConfig.findOne({ userId: oid(user.id) }).lean();
const agendar = (user, tipo, quando) => ReportConfig.updateOne({ userId: oid(user.id) }, { $set: { [`proximo.${tipo}`]: quando } });
const aparelho = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/aparelho-${n}`, keys: { p256dh: "BPub_chave-de-teste", auth: "segredo_teste" } });
const relatorios = (user, filtro = {}) => SmartReport.find({ userId: oid(user.id), ...filtro }).sort({ inicio: 1 }).lean();
// Relógio de teste sempre no futuro: o agendador do servidor à parte nunca disputa estes horários.
const em = (dias, hora = 12) => new Date(`${somarDias(hoje(), dias)}T${String(hora).padStart(2, "0")}:00:00Z`);

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("relatorios"));
  db = mongoose.connection;
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, ...env, PORT: String(port), MONGODB_URI: mongo.getUri("relatorios"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "admin-nobody@example.test", CORS_ORIGIN: origin, NODE_ENV: "production", AUTH_RATE_LIMIT_MAX: "1000", ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => logs += chunk); server.stderr.on("data", (chunk) => logs += chunk);
  let ready = false;
  for (let i = 0; i < 150 && !ready; i += 1) { try { ready = (await request("/api/ready")).status === 200; } catch { /* ainda subindo */ } if (!ready) await new Promise((resolve) => setTimeout(resolve, 100)); }
  assert.ok(ready, logs);
  const solto = (nome, colecao) => mongoose.model(nome, new mongoose.Schema({}, { strict: false, collection: colecao }));
  const pecas = {
    User: solto("User", "users"), Space: mongoose.model("Space", new mongoose.Schema({ type: String, ownerId: mongoose.Schema.Types.ObjectId }, { collection: "spaces", typeKey: "$type" })),
    Account: mongoose.model("Account", new mongoose.Schema({ spaceId: mongoose.Schema.Types.ObjectId, name: String, balance: Number }, { collection: "accounts" })),
    Transaction: mongoose.model("Transaction", new mongoose.Schema({ spaceId: { $type: mongoose.Schema.Types.ObjectId } }, { strict: false, collection: "transactions", typeKey: "$type" })),
    CategoryLimit: mongoose.model("CategoryLimit", new mongoose.Schema({ spaceId: mongoose.Schema.Types.ObjectId }, { strict: false, collection: "categorylimits" })),
    accessDenied: (user) => (user.get("accessStatus") === "blocked" ? "bloqueado" : ""),
    push: criarPush({ env, enviar: async (destino, corpo, opcoes) => { avisos.push({ destino, corpo, opcoes }); if (destino.endpoint.endsWith("sumiu")) throw Object.assign(new Error("gone"), { statusCode: 410 }); if (foraDoAr || destino.endpoint.endsWith("falha")) throw Object.assign(new Error("fora do ar"), { statusCode: 503 }); } }),
  };
  servico = criarRelatorios(pecas); outroProcesso = criarRelatorios(pecas);
  // As mesmas rotas com o envio de mentira: o servidor à parte usa o envio de verdade, que nunca chega em aparelho de teste.
  const app = express(); app.use(express.json());
  const auth = async (req, res, next) => { req.user = await pecas.User.findById(req.get("x-pessoa")); next(); };
  const adminOnly = (req, res, next) => (canAccessAdmin(req.user.get("role")) ? next() : res.status(403).json({}));
  registerReportRoutes(app, { auth, adminOnly, servico, rateLimit: (regra) => (req, _res, next) => { limites.push(regra.scope); next(); } });
  comEnvio = app.listen(0, "127.0.0.1"); await once(comEnvio, "listening"); baseComEnvio = `http://127.0.0.1:${comEnvio.address().port}`;
}, { timeout: 180000 });
after(async () => { comEnvio?.close(); if (server && server.exitCode === null) { server.kill("SIGKILL"); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop(); });

test("começa desligado; salva frequência, horário e fuso; recusa valor inválido", async () => {
  const ana = await person("Ana");
  const inicial = (await request("/api/reports/settings", ana.cookie)).body;
  assert.equal(inicial.config.ativo, false); assert.equal(inicial.config.fuso, fuso); assert.equal(inicial.novo, true); assert.equal(inicial.pushKey, vapid.publicKey);
  const salvo = await ligar(ana, { frequencias: { diario: true, mensal: true }, hora: "21:30", diaMes: 5, fuso: "America/Manaus" });
  assert.equal(salvo.status, 200, JSON.stringify(salvo.body));
  assert.deepEqual((await request("/api/reports/settings", ana.cookie)).body.config, { ativo: true, frequencias: { diario: true, semanal: false, mensal: true }, hora: "21:30", diaSemana: 1, diaMes: 5, fuso: "America/Manaus" });
  const { proximo } = await config(ana);
  assert.equal(proximo.diario.toISOString().slice(11, 16), "01:30"); assert.ok(proximo.diario > new Date()); assert.ok(!proximo.semanal);
  for (const ruim of [{ frequencias: {} }, { hora: "25:00" }, { hora: { $gt: "" } }, { fuso: "Lua/Cratera" }, { diaMes: 31 }, { diaSemana: 9 }]) assert.equal((await ligar(ana, ruim)).status, 400, JSON.stringify(ruim));
  assert.equal((await request("/api/reports/settings", ana.cookie, { ativo: "sim" }, "PUT")).status, 400);
});

test("no horário gera um relatório com os números reais; rodar de novo não duplica", async () => {
  const bia = await person("Bia");
  await gasto(bia, { amount: 120.5 }); await gasto(bia, { amount: 30, description: "Ônibus", category: "Transporte" });
  await ligar(bia);
  const horario = new Date((await config(bia)).proximo.diario);
  // Move os gastos para a véspera do próximo horário, que é o período fechado dele.
  const vespera = somarDias(dataLocal(horario, fuso), -1);
  await db.collection("transactions").updateMany({ createdBy: oid(bia.id) }, { $set: { date: vespera } });
  assert.equal(await servico.porEmDia(oid(bia.id), new Date(horario - 60000)), 0, "antes da hora não gera");
  assert.equal(await servico.porEmDia(oid(bia.id), horario), 1);
  assert.equal(await servico.porEmDia(oid(bia.id), horario), 0);
  await agendar(bia, "diario", horario); // como se o servidor tivesse caído antes de andar a fila
  await Promise.all([servico.porEmDia(oid(bia.id), horario), servico.porEmDia(oid(bia.id), horario)]);
  const [unico, ...resto] = await relatorios(bia);
  assert.equal(resto.length, 0);
  assert.equal(unico.inicio, vespera); assert.equal(unico.conteudo.saiu, 150.5); assert.equal(unico.conteudo.lancamentos, 2); assert.equal(unico.conteudo.saldoTotal, -150.5);
  assert.ok((await config(bia)).proximo.diario > horario);
});

test("servidor dormiu: gera cada dia perdido uma vez, com o período certo, e avisa só do último", async () => {
  const caio = await person("Caio");
  await ligar(caio);
  await request("/api/push/devices", caio.cookie, aparelho("caio"));
  avisos.length = 0;
  await agendar(caio, "diario", em(1, 11));
  assert.equal(await servico.porEmDia(oid(caio.id), em(4)), 4);
  assert.deepEqual((await relatorios(caio)).map((r) => r.inicio), [0, 1, 2, 3].map((n) => somarDias(hoje(), n)));
  assert.equal(await servico.porEmDia(oid(caio.id), em(4)), 0);
  assert.equal(avisos.length, 1);
  assert.equal((await config(caio)).proximo.diario.toISOString(), em(5, 11).toISOString());
  // Semanal e mensal seguem a mesma fila.
  await ligar(caio, { frequencias: { semanal: true, mensal: true } });
  await agendar(caio, "semanal", (await config(caio)).proximo.semanal);
  await servico.porEmDia(oid(caio.id), em(75));
  for (const tipo of ["semanal", "mensal"]) { const feitos = await relatorios(caio, { tipo }); assert.ok(feitos.length >= 2, tipo); assert.equal(new Set(feitos.map((r) => r.inicio)).size, feitos.length); }
});

test("trocar o horário não pula o período que ainda ia sair", async () => {
  const davi = await person("Davi");
  await ligar(davi, { hora: "20:00" });
  const agora = em(3, 13); // 10h em Fortaleza
  await agendar(davi, "diario", new Date(em(3, 23)));
  const user = { _id: oid(davi.id) };
  const salvo = await servico.salvarConfig(user, { ativo: true, frequencias: { diario: true }, hora: "08:00", fuso }, agora);
  assert.equal(salvo.proximo.diario.toISOString(), em(3, 23).toISOString());
  await servico.porEmDia(user._id, em(4, 12));
  assert.deepEqual((await relatorios(davi)).map((r) => r.inicio), [somarDias(hoje(), 2), somarDias(hoje(), 3)]);
});

test("desligar para de gerar e esquece os aparelhos; religar não recupera o tempo desligado", async () => {
  const eva = await person("Eva");
  await ligar(eva); await request("/api/push/devices", eva.cookie, aparelho("eva"));
  assert.equal((await request("/api/reports/settings", eva.cookie, { ativo: false }, "PUT")).body.config.ativo, false);
  assert.equal(await servico.porEmDia(oid(eva.id), em(9)), 0);
  assert.equal((await relatorios(eva)).length, 0);
  assert.equal(await PushDevice.countDocuments({ userId: oid(eva.id) }), 0);
  assert.equal((await request("/api/push/devices", eva.cookie, aparelho("eva"))).body.registrado, false);
  await ligar(eva);
  assert.ok((await config(eva)).proximo.diario > new Date());
});

test("conta bloqueada não recebe nem acumula fila", async () => {
  const gil = await person("Gil");
  await ligar(gil); await agendar(gil, "diario", em(1, 11));
  await db.collection("users").updateOne({ _id: oid(gil.id) }, { $set: { accessStatus: "blocked" } });
  assert.equal(await servico.porEmDia(oid(gil.id), em(5)), 0);
  assert.equal((await relatorios(gil)).length, 0);
  assert.ok((await config(gil)).proximo.diario > em(5));
});

test("gerar agora: marcado, não repete, e o agendado do mesmo período usa o mesmo relatório", async () => {
  const lia = await person("Lia");
  await gasto(lia, { amount: 40 });
  const um = await request("/api/reports/generate", lia.cookie, { tipo: "diario", fuso });
  assert.equal(um.status, 201, JSON.stringify(um.body));
  assert.equal(um.body.relatorio.origem, "agora"); assert.equal(um.body.relatorio.conteudo.saiu, 40); assert.equal(um.body.relatorio.inicio, ontem());
  await gasto(lia, { amount: 5 });
  const dois = await request("/api/reports/generate", lia.cookie, { tipo: "diario", fuso });
  assert.equal(dois.body.relatorio.id, um.body.relatorio.id); assert.equal(dois.body.relatorio.conteudo.saiu, 45);
  await request(`/api/reports/${um.body.relatorio.id}/read`, lia.cookie, {});
  await ligar(lia); await agendar(lia, "diario", new Date(`${hoje()}T03:00:00Z`));
  // O agendador do servidor e este podem disputar o mesmo horário: o resultado tem de ser um só.
  await servico.porEmDia(oid(lia.id)); await lista(lia);
  const todos = await relatorios(lia, { inicio: ontem() });
  assert.equal(todos.length, 1); assert.equal(todos[0].origem, "agendado"); assert.equal(todos[0].lidoEm, null);
  assert.equal((await request("/api/reports/generate", lia.cookie, { tipo: "anual" })).status, 400);
});

test("sininho: não lido, abrir marca lido, “Tá tudo lançado” confere sem apagar", async () => {
  const mia = await person("Mia");
  const { id } = (await request("/api/reports/generate", mia.cookie, { tipo: "diario", fuso })).body.relatorio;
  let l = await lista(mia);
  assert.equal(l.naoLidos, 1); assert.equal(l.relatorios[0].titulo, "Relatório diário"); assert.match(l.relatorios[0].veredito, /^Nenhum lançamento ontem/);
  assert.equal((await request(`/api/reports/${id}/read`, mia.cookie, {})).body.relatorio.lido, true);
  const conferido = (await request(`/api/reports/${id}/confirm`, mia.cookie, {})).body.relatorio.conferidoEm;
  assert.ok(conferido);
  assert.equal((await request(`/api/reports/${id}/confirm`, mia.cookie, {})).body.relatorio.conferidoEm, conferido);
  l = await lista(mia);
  assert.equal(l.naoLidos, 0); assert.equal(l.relatorios.length, 1); assert.equal(l.relatorios[0].conferidoEm, conferido);
});

test("outra pessoa não lê, não marca nem confere; sem sessão nada abre", async () => {
  const noa = await person("Noa"), ivo = await person("Ivo");
  const { id } = (await request("/api/reports/generate", noa.cookie, { tipo: "diario", fuso })).body.relatorio;
  assert.equal((await request(`/api/reports/${id}`, ivo.cookie)).status, 404);
  for (const acao of ["read", "confirm"]) assert.equal((await request(`/api/reports/${id}/${acao}`, ivo.cookie, {})).status, 404);
  assert.equal((await lista(ivo)).relatorios.length, 0);
  assert.equal((await relatorios(noa))[0].lidoEm, null);
  assert.equal((await request("/api/reports/nao-e-id", noa.cookie)).status, 404);
  for (const caminho of ["/api/reports", "/api/reports/settings", `/api/reports/${id}`]) assert.equal((await request(caminho)).status, 401);
});

test("casal: o relatório de um nunca traz dado do outro", async () => {
  const rui = await person("Rui"), sol = await person("Sol");
  const casal = await request("/api/spaces/couple", rui.cookie, { name: "Casal", partnerName: "Sol" });
  const code = casal.body.invite?.code || casal.body.code;
  assert.ok(code, JSON.stringify(casal.body));
  assert.equal((await request(`/api/invites/${code}/accept`, sol.cookie, {})).status < 300, true);
  await gasto(rui, { amount: 11, description: "Presente surpresa" }); await gasto(sol, { amount: 22, description: "Farmácia" });
  const doRui = (await request("/api/reports/generate", rui.cookie, { tipo: "diario", fuso })).body.relatorio, daSol = (await request("/api/reports/generate", sol.cookie, { tipo: "diario", fuso })).body.relatorio;
  assert.equal(doRui.conteudo.saiu, 11); assert.equal(daSol.conteudo.saiu, 22);
  assert.ok(!JSON.stringify(daSol).includes("Presente surpresa")); assert.ok(!JSON.stringify(doRui).includes("Farmácia"));
  assert.equal((await request(`/api/reports/${doRui.id}`, sol.cookie)).status, 404);
});

test("push: título, id e resumo curto; some quando o aparelho cancela, e para ao sair ou trocar a senha", async () => {
  const teo = await person("Teo");
  await ligar(teo);
  assert.equal((await request("/api/push/devices", teo.cookie, { ...aparelho("x"), endpoint: "http://169.254.169.254/latest" })).status, 400);
  assert.equal((await request("/api/push/devices", teo.cookie, aparelho("teo"))).body.registrado, true);
  await request("/api/push/devices", teo.cookie, aparelho("teo-sumiu"));
  avisos.length = 0; await gasto(teo, { amount: 987.65, date: hoje() }); await agendar(teo, "diario", em(1, 11));
  await servico.porEmDia(oid(teo.id), em(1));
  assert.equal(avisos.length, 2);
  const corpo = JSON.parse(avisos[0].corpo);
  assert.deepEqual(Object.keys(corpo).sort(), ["corpo", "id", "titulo"]); assert.equal(corpo.titulo, "Relatório diário");
  // Os números do aviso são os do relatório guardado que o toque abre.
  const guardado = (await relatorios(teo)).find((r) => String(r._id) === corpo.id);
  assert.equal(corpo.corpo, corpoDoAviso(guardado.conteudo));
  assert.match(corpo.corpo, /Saiu: R\$\u00a0987,65\n/); assert.match(corpo.corpo, /\nFalta adicionar alguma coisa\?$/);
  assert.equal(await PushDevice.countDocuments({ userId: oid(teo.id) }), 1);
  // Outra pessoa entra no mesmo aparelho: o endereço muda de dono, nunca fica com os dois.
  const uli = await person("Uli"); await ligar(uli);
  await request("/api/push/devices", uli.cookie, aparelho("teo"));
  assert.equal(await PushDevice.countDocuments({ userId: oid(teo.id) }), 0);
  assert.equal((await request("/api/auth/logout", uli.cookie, {})).status, 200);
  assert.equal(await PushDevice.countDocuments({ userId: oid(uli.id) }), 0);
  await request("/api/push/devices", teo.cookie, aparelho("teo2"));
  await db.collection("users").updateOne({ _id: oid(teo.id) }, { $inc: { passwordVersion: 1 } });
  avisos.length = 0; await servico.porEmDia(oid(teo.id), em(2)); assert.equal(avisos.length, 0);
});

test("push: sem chaves ou com chave inválida fica desligado; só serviços conhecidos são aceitos", async () => {
  assert.equal(criarPush({ env: {} }).chave, null);
  assert.equal(await criarPush({ env: {} }).avisar({}, {}), 0);
  assert.equal(criarPush({ env: { ...env, VAPID_PRIVATE_KEY: "errada" } }).chave, null);
  for (const bom of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/a", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://wns2-par02p.notify.windows.com/w/?token=a"]) assert.ok(enderecoPushValido(bom), bom);
  for (const ruim of ["http://fcm.googleapis.com/a", "https://localhost/a", "https://fcm.googleapis.com.evil.test/a", "https://evilpush.apple.com/a", "https://fcm.googleapis.com:8080/a", null, {}]) assert.ok(!enderecoPushValido(ruim), String(ruim));
});

test("apagar a conta e zerar os dados levam os relatórios junto", async () => {
  const val = await person("Val");
  await ligar(val); await request("/api/push/devices", val.cookie, aparelho("val")); await request("/api/reports/generate", val.cookie, { tipo: "diario", fuso });
  assert.equal((await request(`/api/spaces/${val.space}/reset`, val.cookie, { password }, "DELETE")).status, 200);
  assert.equal((await relatorios(val)).length, 0); assert.ok((await config(val)).ativo);
  await request("/api/reports/generate", val.cookie, { tipo: "diario", fuso });
  assert.equal((await request("/api/me", val.cookie, { password }, "DELETE")).status, 200);
  for (const Model of [ReportConfig, SmartReport, PushDevice]) assert.equal(await Model.countDocuments({ userId: oid(val.id) }), 0);
});

test("limite de tentativas no “Gerar agora” conta por pessoa; a trava do plano barra só o gratuito", async () => {
  const zoe = await person("Zoe"), yan = await person("Yan");
  const status = []; for (let i = 0; i < 11; i += 1) status.push((await request("/api/reports/generate", zoe.cookie, { tipo: "diario", fuso })).status);
  assert.deepEqual([status[9], status[10]], [201, 429]);
  assert.equal((await request("/api/reports/generate", yan.cookie, { tipo: "diario", fuso })).status, 201);
  for (const [planCode, liberado] of [["FREE", false], ["PLUS", true], ["PREMIUM", true]]) assert.equal(relatoriosInteligentesLiberado({ planCode }), liberado);
  assert.equal((await request("/api/reports/settings", yan.cookie)).body.liberado, true);
});

// ---------- aviso de teste ----------
async function testarAviso(user) {
  const r = await fetch(`${baseComEnvio}/api/push/test`, { method: "POST", headers: { "Content-Type": "application/json", "x-pessoa": user.id }, body: JSON.stringify({ fuso }) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const tornarAdmin = (user) => db.collection("users").updateOne({ _id: oid(user.id) }, { $set: { role: "ADMIN" } });
const para = (nome) => avisos.filter((aviso) => aviso.destino.endpoint.includes(`aparelho-${nome}`));
const registrar = async (user, nome) => assert.equal((await request("/api/push/devices", user.cookie, aparelho(nome))).body.registrado, true);

test("aviso de teste: só o administrador usa; pessoa comum recebe 403 e nada é enviado nem gerado", async () => {
  assert.equal((await request("/api/push/test", null, {})).status, 401);
  const ada = await person("Ada");
  await ligar(ada); await registrar(ada, "ada"); avisos.length = 0;
  assert.equal((await request("/api/push/test", ada.cookie, { fuso })).status, 403);
  assert.equal((await testarAviso(ada)).status, 403);
  assert.equal(para("ada").length, 0); assert.equal((await relatorios(ada)).length, 0);
  // O aviso agendado de quem não é administrador continua saindo.
  await agendar(ada, "diario", em(1, 11)); await servico.porEmDia(oid(ada.id), em(1));
  assert.equal(para("ada").length, 1);
  await PushDevice.deleteMany({ userId: oid(ada.id) }); await tornarAdmin(ada);
  const r = await request("/api/push/test", ada.cookie, { fuso });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body, { enviados: 0 });
});

test("aviso de teste: vai só para os aparelhos da própria pessoa, com o relatório diário mais recente, e conta os que receberam", async () => {
  const bel = await person("Bel"), cau = await person("Cau");
  await ligar(bel); await ligar(cau); await tornarAdmin(bel);
  for (const nome of ["bel1", "bel2", "bel-falha"]) await registrar(bel, nome);
  await registrar(cau, "cau");
  await gasto(bel, { amount: 77, date: somarDias(hoje(), -2) }); await gasto(bel, { amount: 33 });
  const user = { _id: oid(bel.id) };
  // O mais recente é o do período mais novo, mesmo que o antigo tenha sido gerado depois.
  const recente = await servico.gerarAgora(user, { tipo: "diario", fuso });
  await servico.gerarAgora(user, { tipo: "diario", fuso }, em(-1));
  await servico.gerarAgora(user, { tipo: "semanal", fuso });
  avisos.length = 0; limites.length = 0;
  const r = await testarAviso(bel);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body, { enviados: 2 });
  assert.deepEqual(limites, ["relatorios-escrita"]);
  assert.equal(para("bel").length, 3); assert.equal(para("cau").length, 0);
  const corpo = JSON.parse(avisos[0].corpo);
  assert.equal(corpo.titulo, "Relatório diário"); assert.equal(corpo.id, String(recente._id)); assert.equal(corpo.corpo, corpoDoAviso(recente.conteudo));
  assert.match(corpo.corpo, /Saiu: R\$\u00a033,00\n/);
  assert.equal((await relatorios(bel)).length, 3, "não cria relatório quando já existe diário");
});

test("aviso de teste: sem relatório diário, gera o de ontem e usa ele; não gasta o aviso agendado", async () => {
  const dan = await person("Dan");
  await ligar(dan); await tornarAdmin(dan); await registrar(dan, "dan"); await gasto(dan, { amount: 12 });
  avisos.length = 0;
  assert.deepEqual((await testarAviso(dan)).body, { enviados: 1 });
  const [feito, ...resto] = await relatorios(dan);
  assert.equal(resto.length, 0); assert.equal(feito.tipo, "diario"); assert.equal(feito.inicio, ontem()); assert.equal(feito.origem, "agora"); assert.equal(feito.avisadoEm, null);
  assert.equal(JSON.parse(para("dan")[0].corpo).id, String(feito._id));
  // O agendado do mesmo período ainda avisa, uma vez.
  await agendar(dan, "diario", new Date(em(0, 3))); avisos.length = 0;
  await servico.porEmDia(oid(dan.id), new Date(em(0, 4)));
  assert.equal(para("dan").length, 1); assert.ok((await relatorios(dan))[0].avisadoEm);
});

test("aviso de teste: um relatório agendado ainda sem aviso continua sem marca", async () => {
  const edu = await person("Edu");
  await ligar(edu); await agendar(edu, "diario", em(1, 11)); await servico.porEmDia(oid(edu.id), em(1));
  await registrar(edu, "edu"); await tornarAdmin(edu);
  assert.deepEqual((await testarAviso(edu)).body, { enviados: 1 });
  assert.equal((await relatorios(edu))[0].avisadoEm, null);
});

// ---------- aviso agendado sem perda ----------
test("aviso agendado: se todos os envios falham, não marca e a próxima rodada tenta de novo; avisado não repete", async () => {
  const fia = await person("Fia");
  await ligar(fia); await registrar(fia, "fia1"); await registrar(fia, "fia2");
  await agendar(fia, "diario", em(1, 11)); avisos.length = 0; foraDoAr = true;
  try { await servico.rodada(em(1)); } finally { foraDoAr = false; }
  assert.equal(para("fia").length, 2); assert.equal((await relatorios(fia))[0].avisadoEm, null);
  avisos.length = 0;
  // Dois processos ao mesmo tempo (troca de versão do servidor): sai um aviso só por aparelho.
  await Promise.all([servico.rodada(em(1, 13)), outroProcesso.rodada(em(1, 13))]);
  assert.equal(para("fia").length, 2); assert.ok((await relatorios(fia))[0].avisadoEm);
  await servico.rodada(em(1, 14)); assert.equal(para("fia").length, 2);
});

test("aviso agendado: um aparelho que recebeu já basta para marcar", async () => {
  const gui = await person("Gui");
  await ligar(gui); await registrar(gui, "gui"); await registrar(gui, "gui-falha");
  await agendar(gui, "diario", em(1, 11)); avisos.length = 0;
  await servico.rodada(em(1)); await servico.rodada(em(1, 13));
  assert.equal(para("gui").length, 2); assert.ok((await relatorios(gui))[0].avisadoEm);
});

test("aviso agendado: sem aparelho não marca; ao ligar o aparelho sai só o mais recente, e nunca um velho", async () => {
  const hel = await person("Hel"), iza = await person("Iza");
  for (const user of [hel, iza]) { await ligar(user); await agendar(user, "diario", em(1, 11)); await servico.porEmDia(oid(user.id), em(3)); }
  assert.deepEqual((await relatorios(hel)).map((r) => r.avisadoEm), [null, null, null]);
  await registrar(hel, "hel"); avisos.length = 0;
  await servico.rodada(em(3, 13)); await servico.rodada(em(3, 14));
  assert.equal(para("hel").length, 1);
  assert.deepEqual((await relatorios(hel)).map((r) => Boolean(r.avisadoEm)), [false, false, true]);
  // Mais de um dia depois, com a frequência já fora da fila, o aviso perdido não sai atrasado.
  await agendar(iza, "diario", em(30)); await registrar(iza, "iza");
  await servico.rodada(em(4, 13)); assert.equal(para("iza").length, 0);
});

test("geração agendada: no plano gratuito nada é gerado nem some; com o Plus volta a gerar", async () => {
  const gil = await person("Gil");
  await gasto(gil); await ligar(gil);
  const plano = (planCode) => db.collection("users").updateOne({ _id: oid(gil.id) }, { $set: { planCode, accessStatus: "active", trialStatus: "CONVERTED", accessOrigin: "COURTESY" }, $unset: { trialEndsAt: 1 } });
  await request("/api/reports/generate", gil.cookie, { tipo: "diario", fuso });
  await plano("FREE");
  await agendar(gil, "diario", em(40, 11));
  await servico.rodada(em(40));
  assert.equal((await relatorios(gil)).length, 1);
  assert.deepEqual(await lista(gil), { relatorios: [], naoLidos: 0, ativo: false });
  await plano("PLUS");
  assert.equal((await lista(gil)).relatorios.length, 1);
  await agendar(gil, "diario", em(41, 11));
  await servico.rodada(em(41));
  assert.equal((await relatorios(gil)).length, 2);
});
