// Confirmação por e-mail no cadastro. O número no nome de cada teste é o requisito do pedido de 01/01/2027.
// Banco em memória, provedor de e-mail local (test-apoio/correio.js) e Google de mentira (test-apoio/google-falso.js).
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

const origin = "http://localhost:5173", password = "Senha-so-de-teste-947!", outra = "Outra-senha-de-teste-38!";
const ADMIN = "dona@example.test", DIA = 86400000;
const servidores = [];
let mongo, base, semCorreio, logs = "";
const col = (nome) => mongoose.connection.collection(nome);
const conta = (email) => col("users").findOne({ email });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function subir(env, args = []) {
  const sonda = createServer().listen(0, "127.0.0.1"); await once(sonda, "listening");
  const { port } = sonda.address(); await new Promise((r) => sonda.close(r));
  const url = `http://127.0.0.1:${port}`;
  const filho = spawn(process.execPath, [...args, "src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("confirmacao"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: ADMIN, CORS_ORIGIN: origin, FRONTEND_URL: "https://app.example.test", NODE_ENV: "development", AUTH_RATE_LIMIT_MAX: "1000", ANTHROPIC_API_KEY: "", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  filho.stdout.on("data", (x) => logs += x); filho.stderr.on("data", (x) => logs += x);
  servidores.push(filho);
  for (let i = 0; i < 300; i += 1) { try { if ((await fetch(`${url}/api/ready`)).status === 200) return url; } catch { /* subindo */ } await espera(100); }
  return assert.fail(logs);
}
async function pedir(path, cookie, body, method = body === undefined ? "GET" : "POST", { raiz = base, headers = {} } = {}) {
  const r = await fetch(raiz + path, { method, redirect: "manual", headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const texto = await r.text();
  let json = null; try { json = JSON.parse(texto); } catch { /* redirecionamento */ }
  return { status: r.status, body: json, texto, cookies: r.headers.getSetCookie(), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.startsWith("finanflow_session=") && c.length > 20), location: r.headers.get("location") || "" };
}
const post = (path, body) => pedir(path, null, body);
const registrar = (email, extra = {}) => post("/api/auth/register", { name: "Pessoa Teste", email, password, acceptLegal: true, ...extra });
const entrar = (email, senha = password) => post("/api/auth/login", { email, password: senha });
const confirmar = (token, senha = password) => post("/api/auth/verify-email", { token, password: senha });
async function esperarConta(email) { for (let i = 0; i < 200; i += 1) { const u = await conta(email); if (u) return u; await espera(25); } return assert.fail(`${email} não foi criado`); }
async function google(perfil, intent = "register") {
  const inicio = await pedir(`/api/auth/google?intent=${intent}`);
  const cookies = inicio.cookies.map((c) => c.split(";")[0]).join("; "), state = new URL(inicio.location).searchParams.get("state");
  const code = Buffer.from(JSON.stringify({ email_verified: true, ...perfil })).toString("base64url");
  const volta = new URLSearchParams(new URL((await pedir(`/api/auth/google/callback?code=${code}&state=${state}`, cookies)).location).hash.slice(1));
  if (volta.get("google_auth_error")) return { erro: volta.get("google_auth_error") };
  return post("/api/auth/session", { code: volta.get("google_auth_code"), remember: true });
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("confirmacao"));
  base = await subir({ ...correio.env, GOOGLE_CLIENT_ID: "teste.apps.example", GOOGLE_CLIENT_SECRET: "teste", GOOGLE_REDIRECT_URI: "https://api.example.test/api/auth/google/callback" }, ["--import", pathToFileURL(resolve("test-apoio/google-falso.js")).href]);
  semCorreio = await subir({ RESEND_API_KEY: "", EMAIL_FROM: "" });
}, { timeout: 180000 });
after(async () => {
  for (const filho of servidores) if (filho.exitCode === null) { filho.kill(); await once(filho, "exit"); }
  await mongoose.disconnect(); await mongo?.stop();
});

test("1 e 7. cadastro novo: resposta genérica sem sessão, login pede a confirmação, o link com a senha entra e o teste grátis conta dali", async () => {
  const email = "nova@example.test", r = await registrar(` ${email.toUpperCase()} `);
  assert.equal(r.status, 202, r.texto); assert.deepEqual(r.cookies, []); assert.equal(r.body.user, undefined);
  const mensagem = await correio.esperar(email), token = await correio.token(email);
  assert.equal(mensagem.rota, "POST /emails");
  assert.match(mensagem.html, /https:\/\/app\.example\.test\/verificar-email\?token=/); assert.match(mensagem.html, /24 horas/); assert.match(mensagem.html, /Se não foi você, ignore/);
  const pendente = await conta(email);
  assert.equal(pendente.emailVerified, false); assert.equal(pendente.confirmationRequired, true);
  assert.equal(pendente.trialStatus, "NOT_STARTED"); assert.equal(pendente.trialEndsAt, undefined); assert.equal(pendente.planCode, "FREE");
  assert.equal(await col("subscriptions").countDocuments({ userId: pendente._id }), 0);
  assert.ok(!JSON.stringify(pendente).includes(token), "o banco guarda só o hash");

  const cedo = await entrar(email);
  assert.equal(cedo.status, 403); assert.equal(cedo.body.code, "EMAIL_NOT_VERIFIED"); assert.equal(cedo.cookie, undefined);

  await col("users").updateOne({ email }, { $set: { createdAt: new Date(Date.now() - 20 * 3600000) } }); // confirmou 20 h depois
  const antes = Date.now(), ok = await confirmar(token);
  assert.equal(ok.status, 200, ok.texto); assert.ok(ok.cookie); assert.equal(ok.body.user.emailVerified, true);
  const ativa = await conta(email), assinatura = await col("subscriptions").findOne({ userId: ativa._id });
  assert.equal(ativa.accessStatus, "trial"); assert.equal(ativa.trialStatus, "ACTIVE"); assert.equal(ativa.confirmationRequired, undefined);
  assert.ok(+ativa.trialStartedAt >= antes); assert.ok(Math.abs(ativa.trialEndsAt - ativa.trialStartedAt - 30 * DIA) < 1000, "30 dias inteiros a partir da confirmação");
  assert.equal(+assinatura.endsAt, +ativa.trialEndsAt); assert.equal(assinatura.origin, "TRIAL");
  const espacos = await pedir("/api/spaces", ok.cookie);
  assert.equal(espacos.status, 200); assert.equal(espacos.body.spaces.length, 1);
  assert.equal((await entrar(email)).status, 200);
});

test("1. e-mail já cadastrado: mesma resposta do novo, nada muda na conta e vai um aviso com entrar e recuperar", async () => {
  const email = "antiga@example.test";
  assert.equal((await cadastrar(post, { name: "Nome Original", email, password, acceptLegal: true })).status, 200);
  const antes = await conta(email), igual = await registrar(email, { name: "Invasor", password: outra }), novo = await registrar("outra-nova@example.test");
  assert.deepEqual([igual.status, igual.texto, igual.cookies], [novo.status, novo.texto, novo.cookies]);
  const aviso = await correio.esperar(email, /já tem conta/);
  assert.match(aviso.html, /href="https:\/\/app\.example\.test\/"/); assert.match(aviso.html, /href="https:\/\/app\.example\.test\/recuperar-senha"/); assert.match(aviso.html, /ignore este e-mail/);
  assert.doesNotMatch(aviso.html, /Invasor|Nome Original|token=/);
  assert.deepEqual(await conta(email), antes);
  assert.equal(await col("users").countDocuments({ email }), 1); assert.equal(await col("subscriptions").countDocuments({ userId: antes._id }), 1);
  assert.equal((await entrar(email, outra)).status, 401); assert.equal((await entrar(email)).status, 200);
});

test("1. pendente recadastrando: mesma resposta, senha e nome originais, link novo vale e o anterior não", async () => {
  const email = "pendente@example.test", primeira = await registrar(email, { name: "Nome Original" });
  const velho = await correio.token(email), segunda = await registrar(email, { name: "Outro Nome", password: outra });
  const novo = await correio.token(email, 2);
  assert.deepEqual([segunda.status, segunda.texto], [primeira.status, primeira.texto]);
  assert.equal((await conta(email)).name, "Nome Original");
  assert.equal((await confirmar(velho)).body.code, "VERIFICATION_INVALID");
  assert.equal((await confirmar(novo, outra)).status, 403); // a senha do recadastro não entrou
  assert.equal((await confirmar(novo)).status, 200);
});

test("1. dois cadastros do mesmo e-mail ao mesmo tempo criam uma conta só", async () => {
  const email = "corrida@example.test", r = await Promise.all([1, 2, 3].map(() => registrar(email)));
  assert.deepEqual(r.map((x) => x.status), [202, 202, 202]);
  await correio.esperar(email, /^Confirme/, 3);
  assert.equal(await col("users").countDocuments({ email }), 1);
});

test("1. enumeração: novo, pendente, confirmado e administrador têm o mesmo status, corpo e cabeçalhos, sem esperar o e-mail", async () => {
  correio.demora = 1500;
  try {
    const respostas = [];
    for (const email of ["enum-nova@example.test", "enum-nova@example.test", "antiga@example.test", ADMIN]) { const t = Date.now(), r = await registrar(email); respostas.push({ r, ms: Date.now() - t }); }
    for (const { r, ms } of respostas) { assert.deepEqual([r.status, r.texto, r.cookies], [202, respostas[0].r.texto, []]); assert.ok(ms < 1200, `esperou o envio: ${ms} ms`); }
  } finally { correio.demora = 0; }
  // O que a pessoa digitou errado continua com mensagem própria, e não depende de haver conta.
  for (const email of ["antiga@example.test", "ninguem-aqui@example.test"]) {
    assert.match((await registrar(email, { password: "curta" })).body.message, /12 caracteres/);
    assert.match((await registrar(email, { acceptLegal: false })).body.message, /Termos/);
  }
  assert.equal((await registrar("sem-arroba")).status, 400);
});

test("1. cadastros fechados na Administração: recusa clara, igual para todo e-mail", async () => {
  await col("appconfigs").updateOne({ key: "global" }, { $set: { registrationsOpen: false } });
  try {
    const a = await registrar("antiga@example.test"), b = await registrar("fechado@example.test");
    assert.equal(a.status, 403); assert.deepEqual(a.body, b.body);
  } finally { await col("appconfigs").updateOne({ key: "global" }, { $set: { registrationsOpen: true } }); }
  await espera(200); assert.equal(await conta("fechado@example.test"), null);
});

test("1. administrador: cadastro por senha não cria conta e nenhum link confirma uma conta com e-mail de ADMIN_EMAILS", async () => {
  assert.equal((await registrar(ADMIN)).status, 202);
  await espera(300);
  assert.equal(await conta(ADMIN), null); assert.equal(correio.de(ADMIN).length, 0);
  // Pior caso: a pessoa se cadastrou e só depois o e-mail entrou na lista de administradores.
  await registrar("vira-admin@example.test");
  const token = await correio.token("vira-admin@example.test");
  await col("users").updateOne({ email: "vira-admin@example.test" }, { $set: { email: ADMIN } });
  assert.equal((await confirmar(token)).body.code, "VERIFICATION_INVALID");
  assert.equal((await entrar(ADMIN)).body.code, "EMAIL_NOT_VERIFIED");
  await post("/api/auth/resend-confirmation", { email: ADMIN });
  await post("/api/auth/forgot-password", { email: ADMIN });
  const reset = /token=([^"]+)"/.exec((await correio.esperar(ADMIN, /^Redefina/)).html)[1];
  assert.equal((await post("/api/auth/reset-password", { token: reset, password: outra })).status, 200);
  assert.equal((await entrar(ADMIN, outra)).body.code, "EMAIL_NOT_VERIFIED", "nem a senha nova ativa: só o Google");
  assert.equal(correio.de(ADMIN, /^Confirme/).length, 0);
  const pelo = await google({ sub: "g-dona", email: ADMIN, name: "Dona" });
  assert.equal(pelo.status, 200, pelo.texto); assert.equal(pelo.body.user.isAdmin, true);
});

test("1. provedor de e-mail desligado: indisponível, igual para todos, e nenhuma conta presa é criada", async () => {
  const no = (path, body) => pedir(path, null, body, "POST", { raiz: semCorreio });
  const corpo = (email) => ({ name: "X", email, password, acceptLegal: true });
  const a = await no("/api/auth/register", corpo("antiga@example.test")), b = await no("/api/auth/register", corpo("presa@example.test")), c = await no("/api/auth/register", corpo(ADMIN));
  assert.equal(a.status, 503); assert.deepEqual(a.body, b.body); assert.deepEqual(a.body, c.body); assert.match(a.body.message, /Google/);
  assert.equal((await no("/api/auth/resend-confirmation", { email: "antiga@example.test" })).status, 503);
  await espera(200); assert.equal(await conta("presa@example.test"), null);
});

test("3. link: abrir não ativa, senha errada não consome e tem limite, forjado, vencido e reusado são recusados sem dizer de quem é", async () => {
  const email = "link@example.test"; await registrar(email);
  const token = await correio.token(email);
  const soAbrir = await post("/api/auth/verify-email", { token }); // o que um leitor automático de e-mail conseguiria fazer
  assert.equal(soAbrir.status, 400); assert.equal(soAbrir.body.code, "VERIFICATION_PASSWORD_REQUIRED"); assert.equal(soAbrir.cookie, undefined);
  assert.equal((await conta(email)).emailVerified, false);
  for (const ruim of ["x".repeat(43), "", "y".repeat(500), { $ne: null }, null, 5]) { const r = await confirmar(ruim); assert.equal(r.status, 400); assert.ok(!r.texto.includes(email)); }
  const errada = await confirmar(token, outra);
  assert.equal(errada.status, 403); assert.equal(errada.body.code, "VERIFICATION_PASSWORD_INVALID"); assert.ok(!errada.texto.includes(email)); assert.equal(errada.cookie, undefined);
  for (let i = 0; i < 4; i += 1) assert.equal((await confirmar(token, outra)).status, 403);
  assert.equal((await confirmar(token)).status, 429, "depois de 5 erros nem a senha certa passa por 15 minutos");
  await col("users").updateOne({ email }, { $unset: { loginLockedUntil: 1 } });
  const { emailVerificationExpiresAt } = await conta(email);
  await col("users").updateOne({ email }, { $set: { emailVerificationExpiresAt: new Date(Date.now() - 1000) } });
  const vencido = await confirmar(token);
  assert.equal(vencido.status, 400); assert.equal(vencido.body.code, "VERIFICATION_INVALID"); assert.ok(!vencido.texto.includes(email));
  await col("users").updateOne({ email }, { $set: { emailVerificationExpiresAt } });
  assert.equal((await confirmar(token)).status, 200);
  assert.deepEqual((await confirmar(token)).body, vencido.body, "reusado responde como vencido");
});

test("3. uso único em corrida: de vários toques ao mesmo tempo só um confirma, com um teste grátis e um espaço", async () => {
  const email = "toques@example.test"; await registrar(email);
  const token = await correio.token(email), r = await Promise.all(Array.from({ length: 6 }, () => confirmar(token)));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 400, 400, 400, 400, 400]);
  const { _id } = await conta(email);
  assert.equal(await col("subscriptions").countDocuments({ userId: _id }), 1); assert.equal(await col("spaces").countDocuments({ ownerId: _id }), 1);
});

test("4. reenvio sem login: mesma resposta para pendente, confirmado e inexistente, e só o pendente recebe", async () => {
  const email = "reenvio@example.test"; await registrar(email);
  const velho = await correio.token(email), pedirLink = (e) => post("/api/auth/resend-confirmation", { email: e });
  const respostas = [await pedirLink(email), await pedirLink("antiga@example.test"), await pedirLink("inexistente@example.test")];
  for (const r of respostas) assert.deepEqual([r.status, r.texto], [200, respostas[0].texto]);
  const novo = await correio.token(email, 2);
  assert.equal(correio.de("antiga@example.test", /^Confirme/).length, 1); assert.equal(correio.de("inexistente@example.test").length, 0);
  assert.equal((await confirmar(velho)).status, 400); assert.equal((await confirmar(novo)).status, 200);
});

test("1 e 4. no máximo 5 e-mails por hora para o mesmo endereço, cadastro e reenvio somados, e o último link segue valendo", async () => {
  const email = "teto@example.test", respostas = [];
  for (let i = 0; i < 4; i += 1) { respostas.push((await registrar(email)).texto); await correio.esperar(email, /./, i + 1); }
  for (let i = 0; i < 6; i += 1) assert.equal((await post("/api/auth/resend-confirmation", { email })).status, 200);
  respostas.push((await registrar(email)).texto);
  await espera(500);
  assert.equal(correio.de(email).length, 5); assert.equal(new Set(respostas).size, 1);
  const ok = await confirmar(await correio.token(email, 5));
  assert.equal(ok.status, 200, ok.texto);
  await registrar(email); await espera(300);
  assert.equal(correio.de(email).length, 5, "o aviso de conta existente entra na mesma conta");
});

test("1. provedor com erro: a resposta é a mesma, o erro não leva o e-mail para o log e dá para pedir outro link", async () => {
  const email = "falha@example.test"; correio.falhar = true;
  try { assert.equal((await registrar(email)).status, 202); await correio.esperar(email); await espera(200); } finally { correio.falhar = false; }
  assert.ok(!logs.includes(email)); assert.equal((await conta(email)).emailVerificationTokenHash, undefined);
  await post("/api/auth/resend-confirmation", { email });
  assert.equal((await confirmar(await correio.token(email, 2))).status, 200);
});

test("5. login pendente: senha errada é igual à de conta que não existe; só a senha certa fala da confirmação", async () => {
  const email = "espera@example.test"; await registrar(email); await esperarConta(email);
  const errada = await entrar(email, outra), ninguem = await entrar("fantasma@example.test", outra);
  assert.deepEqual([errada.status, errada.texto], [ninguem.status, ninguem.texto]); assert.equal(errada.status, 401);
  const certa = await entrar(email);
  assert.equal(certa.status, 403); assert.equal(certa.body.code, "EMAIL_NOT_VERIFIED"); assert.deepEqual(certa.cookies, []);
});

test("5. nenhuma sessão de conta pendente serve: a API recusa com código próprio, menos pedir o link e sair; chave do assistente também", async () => {
  const email = "sessao@example.test", r = await cadastrar(post, { name: "Sessão", email, password, acceptLegal: true });
  await col("featureflags").updateMany({ key: "acesso_do_assistente" }, { $set: { active: true, audience: "ALL" } });
  const chave = await pedir("/api/assistant-keys", r.cookie, { name: "Teste", permissions: ["read"], consent: true });
  assert.equal(chave.status, 201, chave.texto);
  const usar = () => pedir("/api/assistant-api/v1/accounts", null, undefined, "GET", { headers: { Authorization: `Bearer ${chave.body.key}` } });
  assert.equal((await usar()).status, 200);
  await col("users").updateOne({ email }, { $set: { emailVerified: false, confirmationRequired: true } }); // sessão que sobrou numa conta pendente
  for (const [path, body, method] of [["/api/me"], ["/api/spaces"], ["/api/me/export"], ["/api/me", { password }, "DELETE"], ["/api/me/passkeys/options", { password }], ["/api/me/profile", { name: "X" }, "PATCH"]]) {
    const recusa = await pedir(path, r.cookie, body, method);
    assert.equal(recusa.status, 403, path); assert.equal(recusa.body.code, "EMAIL_NOT_VERIFIED", path);
  }
  assert.equal((await usar()).status, 403);
  assert.equal((await pedir("/api/auth/resend-verification", r.cookie, {})).status, 200);
  await correio.token(email, 2);
  assert.equal((await pedir("/api/auth/logout-all", r.cookie, {})).status, 200);
});

test("6 e 7. conta antiga sem e-mail confirmado entra normal; confirmar depois não dá teste novo nem tira o que ela tem", async () => {
  const email = "veterana@example.test"; await cadastrar(post, { name: "Veterana", email, password, acceptLegal: true });
  const fim = new Date(Date.now() + 3 * DIA);
  await col("users").updateOne({ email }, { $set: { emailVerified: false, trialEndsAt: fim }, $unset: { confirmationRequired: 1 } });
  const dentro = await entrar(email);
  assert.equal(dentro.status, 200, dentro.texto); assert.equal(dentro.body.user.emailVerified, false);
  assert.equal((await pedir("/api/spaces", dentro.cookie)).status, 200);
  assert.equal((await pedir("/api/auth/resend-verification", dentro.cookie, {})).status, 200); // botão de Configurações
  const ok = await confirmar(await correio.token(email, 2));
  assert.equal(ok.status, 200, ok.texto);
  const depois = await conta(email);
  assert.equal(depois.emailVerified, true); assert.equal(+depois.trialEndsAt, +fim); assert.equal(await col("subscriptions").countDocuments({ userId: depois._id }), 1);
  // Sem teste nenhum (plano gratuito antigo): continua sem.
  await col("users").updateOne({ email }, { $set: { emailVerified: false, accessStatus: "active", trialStatus: "NOT_STARTED", planCode: "FREE" }, $unset: { trialEndsAt: 1, trialStartedAt: 1 } });
  await pedir("/api/auth/resend-verification", dentro.cookie, {});
  assert.equal((await confirmar(await correio.token(email, 3))).status, 200);
  const gratuita = await conta(email);
  assert.equal(gratuita.trialStatus, "NOT_STARTED"); assert.equal(gratuita.trialEndsAt, undefined); assert.equal(gratuita.planCode, "FREE");
});

test("7. plano dado pela Administração antes da confirmação é mantido", async () => {
  const email = "cortesia@example.test"; await registrar(email);
  const token = await correio.token(email);
  await col("users").updateOne({ email }, { $set: { planCode: "PLUS", accessStatus: "active", accessOrigin: "COURTESY", trialStatus: "CONVERTED" } });
  assert.equal((await confirmar(token)).status, 200);
  const u = await conta(email); assert.equal(u.planCode, "PLUS"); assert.equal(u.trialStatus, "CONVERTED"); assert.equal(u.trialEndsAt, undefined);
});

test("6. Google: conta nova entra confirmada com teste; pendente é ativada e a senha de quem cadastrou antes deixa de valer", async () => {
  const nova = await google({ sub: "g-nova", email: "google-nova@example.test", name: "Google Nova" });
  assert.equal(nova.status, 200, nova.texto); assert.equal(nova.body.user.emailVerified, true); assert.equal(nova.body.user.trialStatus, "ACTIVE");
  assert.equal(correio.de("google-nova@example.test").length, 0);

  const email = "google-pendente@example.test"; await registrar(email); // pode ter sido outra pessoa, com o e-mail da vítima
  const token = await correio.token(email), r = await google({ sub: "g-pendente", email, name: "Dona do E-mail" });
  assert.equal(r.status, 200, r.texto); assert.equal(r.body.user.emailVerified, true); assert.equal(r.body.user.trialStatus, "ACTIVE");
  assert.equal((await pedir("/api/spaces", r.cookie)).body.spaces.length, 1);
  assert.equal((await entrar(email)).status, 401, "a senha do cadastro não prova o e-mail");
  assert.equal((await confirmar(token)).status, 400);
  const { _id } = await conta(email); assert.equal(await col("subscriptions").countDocuments({ userId: _id }), 1);
  assert.equal((await google({ sub: "g-pendente", email, name: "Dona" }, "login")).status, 200);
  assert.ok((await google({ sub: "g-x", email: "nao-provado@example.test", email_verified: false })).erro);

  // Conta antiga com senha continua com a senha depois de entrar pelo Google.
  assert.equal((await google({ sub: "g-antiga", email: "antiga@example.test", name: "A" })).status, 200);
  assert.equal((await entrar("antiga@example.test")).status, 200);
});

test("6. redefinir a senha pelo link do e-mail ativa a conta pendente e começa o teste", async () => {
  const email = "esqueci@example.test"; await registrar(email);
  const link = await correio.token(email);
  await post("/api/auth/forgot-password", { email });
  const token = /token=([^"]+)"/.exec((await correio.esperar(email, /^Redefina/)).html)[1];
  assert.equal((await post("/api/auth/reset-password", { token, password: outra })).status, 200);
  const r = await entrar(email, outra);
  assert.equal(r.status, 200, r.texto); assert.equal(r.body.user.emailVerified, true); assert.equal(r.body.user.trialStatus, "ACTIVE");
  assert.equal((await pedir("/api/spaces", r.cookie)).body.spaces.length, 1);
  assert.equal((await confirmar(link, outra)).status, 400);
});
