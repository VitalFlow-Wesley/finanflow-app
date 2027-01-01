import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { cadastrar, correio } from "../test-apoio/correio.js";

// Simulação de jornadas reais pela API: pessoas comuns (Maria, João) e administrador (Chefe).
// Cada passo vira uma linha "SIM|<persona>|<passo>|OK/FALHA|detalhe" no log para o relatório.
let mongo, server, base, logs = "";
const origin = "http://localhost:5173", password = "Test-only-secret-947!", rows = [];
const today = new Date().toISOString().slice(0, 10);
async function http(path, cookie, body, method = body ? "POST" : "GET", o = origin) {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(o ? { Origin: o } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const setCookie = r.headers.get("set-cookie") || "";
  return { status: r.status, body: await r.json().catch(() => null), cookie: setCookie.split(";")[0], maxAge: Number(/Max-Age=(\d+)/i.exec(setCookie)?.[1]) };
}
async function step(persona, name, run) {
  try { const detail = await run(); rows.push([persona, name, "OK", detail || ""]); } catch (e) { rows.push([persona, name, "FALHA", String(e.message).split("\n")[0].slice(0, 160)]); }
}
const expectStatus = (r, ...ok) => { assert.ok(ok.includes(r.status), `status ${r.status} ${JSON.stringify(r.body)?.slice(0, 100)}`); return `HTTP ${r.status}`; };
const tx = (extra = {}) => ({ type: "despesa", description: "Mercado", amount: 50, date: today, category: "Moradia", status: "pago", ...extra });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri("sim"));
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port; await new Promise((resolve) => probe.close(resolve)); base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["src/server.js"], { env: { ...process.env, PORT: String(port), MONGODB_URI: mongo.getUri("sim"), JWT_SECRET: "test-only-session-key-482fa7440037d9e7", ADMIN_EMAILS: "chefe@example.test", AUTH_RATE_LIMIT_MAX: "1000", CORS_ORIGIN: origin, ...correio.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (c) => logs += c); server.stderr.on("data", (c) => logs += c);
  let ready = false;
  for (let i = 0; i < 120; i += 1) { try { if ((await http("/api/ready")).status === 200) { ready = true; break; } } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(ready, logs);
}, { timeout: 180000 });
after(async () => {
  console.log("SIMREPORT-BEGIN\n" + rows.map((r) => `SIM|${r.join("|")}`).join("\n") + "\nSIMREPORT-END");
  if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); } await mongoose.disconnect(); await mongo?.stop();
});

test("simulação completa", { timeout: 170000 }, async () => {
  const U = { maria: { email: "maria@example.test" }, joao: { email: "joao@example.test" }, chefe: { email: "chefe@example.test" } };
  let space = {}, txId, planId;
  // ---------- Pessoa comum: Maria ----------
  for (const [key, u] of Object.entries(U)) await step(key === "chefe" ? "Admin" : key, "criar conta", async () => {
    const r = await cadastrar((c, b) => http(c, null, b), { name: key, email: `cad.${u.email}`, password, acceptLegal: true });
    // O e-mail de administrador não nasce pelo cadastro por senha: a conta é criada com outro e o endereço é trocado no banco.
    await mongoose.connection.collection("users").updateOne({ email: `cad.${u.email}` }, { $set: { email: u.email } });
    u.cookie = r.cookie; u.id = r.body?.user?._id || r.body?.user?.id; return expectStatus(r, 200);
  });
  await step("Maria", "conta nova sem aceitar termos é recusada", async () => expectStatus(await http("/api/auth/register", null, { name: "x", email: "sem@example.test", password }), 400));
  await step("Maria", "senha fraca é recusada", async () => expectStatus(await http("/api/auth/register", null, { name: "x", email: "fraca@example.test", password: "123", acceptLegal: true }), 400));
  await step("Maria", "e-mail repetido recebe a resposta genérica, sem sessão", async () => expectStatus(await http("/api/auth/register", null, { name: "x", email: U.maria.email, password, acceptLegal: true }), 202));
  for (const key of ["maria", "joao"]) await step(key, "espaço individual criado", async () => {
    const r = await http("/api/spaces", U[key].cookie); space[key] = r.body.spaces.find((s) => s.type === "individual")._id; expectStatus(r, 200); return `role=${r.body.spaces[0].role}`;
  });
  await step("Maria", "lança salário (receita) e mercado (despesa paga)", async () => {
    expectStatus(await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ type: "receita", description: "Salário", amount: 3000, category: "Salário", requestId: "r1" })), 201);
    const r = await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ requestId: "r2" })); txId = r.body?.transaction?._id; return expectStatus(r, 201);
  });
  await step("Maria", "lança conta futura pendente", async () => expectStatus(await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ description: "Luz", amount: 120, status: "pendente", requestId: "r3" })), 201));
  await step("Maria", "repetir o mesmo envio (duplo toque) não duplica", async () => {
    await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ description: "Café", amount: 8, requestId: "dup-1" }));
    await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ description: "Café", amount: 8, requestId: "dup-1" }));
    const list = (await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie)).body.transactions.filter((t) => t.description === "Café");
    assert.equal(list.length, 1, `veio ${list.length}`); return "1 lançamento";
  });
  await step("Maria", "lista de lançamentos traz os lançamentos criados", async () => { const r = await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie); assert.equal(r.body.transactions.length, 4, `veio ${r.body.transactions.length}`); return "4 lançamentos"; });
  await step("Maria", "valor negativo, zero e texto são recusados", async () => {
    for (const amount of [-5, 0, "abc"]) assert.equal((await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ amount, requestId: "bad" + amount }))).status, 400, `amount ${amount}`);
    return "3 recusas";
  });
  await step("Maria", "data inválida é recusada e categoria vazia vira 'Outro'", async () => {
    assert.equal((await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ date: "2026-13-45", requestId: "bd" }))).status, 400);
    const c = await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ category: "", description: "SemCategoria", requestId: "bc" })); expectStatus(c, 201);
    assert.equal(c.body.transaction.category, "Outro"); return "data recusada; categoria padrão 'Outro'";
  });
  await step("Maria", "edita o valor do mercado", async () => expectStatus(await http(`/api/spaces/${space.maria}/transactions/${txId}`, U.maria.cookie, tx({ amount: 65 }), "PUT"), 200));
  await step("Maria", "marca a conta de luz como paga", async () => {
    const list = (await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie)).body.transactions; const luz = list.find((t) => t.description === "Luz");
    return expectStatus(await http(`/api/spaces/${space.maria}/transactions/${luz._id}/status`, U.maria.cookie, { status: "pago" }, "PATCH"), 200);
  });
  await step("Maria", "exclui e restaura pelo histórico (desfazer)", async () => {
    expectStatus(await http(`/api/spaces/${space.maria}/transactions/${txId}`, U.maria.cookie, null, "DELETE"), 200);
    const h = (await http(`/api/spaces/${space.maria}/history`, U.maria.cookie)).body.history.find((i) => i.canRestore);
    assert.ok(h, "sem item restaurável no histórico");
    expectStatus(await http(`/api/spaces/${space.maria}/history/${h._id}/restore`, U.maria.cookie, {}), 200);
    const back = (await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie)).body.transactions.some((t) => t.description === "Mercado"); assert.ok(back, "não voltou"); return "restaurado";
  });
  await step("Maria", "cria e apaga um plano de compra", async () => {
    const r = await http(`/api/spaces/${space.maria}/purchase-plans`, U.maria.cookie, { item: "Geladeira", total: 3000, monthlyLimit: 500 }); expectStatus(r, 201); planId = r.body.plan?._id || r.body.purchasePlan?._id;
    assert.ok(planId, "sem id"); return expectStatus(await http(`/api/spaces/${space.maria}/purchase-plans/${planId}`, U.maria.cookie, null, "DELETE"), 200);
  });
  await step("Maria", "Multiconta desligada: criar conta extra é recusado", async () => expectStatus(await http(`/api/spaces/${space.maria}/accounts`, U.maria.cookie, { name: "Nubank", balance: 10 }), 409));
  await step("Maria", "atualiza o perfil", async () => expectStatus(await http("/api/me/profile", U.maria.cookie, { name: "Maria Silva" }, "PATCH"), 200));
  await step("Maria", "envia mensagem ao suporte", async () => expectStatus(await http("/api/support", U.maria.cookie, { subject: "Dúvida", message: "Como exporto meus dados?", category: "QUESTION" }), 201));
  // ---------- Isolamento e segurança ----------
  await step("Maria", "NÃO lê o espaço do João", async () => expectStatus(await http(`/api/spaces/${space.joao}/transactions`, U.maria.cookie), 403, 404));
  await step("Maria", "NÃO lança no espaço do João", async () => expectStatus(await http(`/api/spaces/${space.joao}/transactions`, U.maria.cookie, tx({ requestId: "inv" })), 403, 404));
  await step("Maria", "NÃO apaga lançamento do João", async () => {
    const jt = (await http(`/api/spaces/${space.joao}/transactions`, U.joao.cookie, tx({ description: "Privado", requestId: "j1" }))).body.transaction._id;
    expectStatus(await http(`/api/spaces/${space.maria}/transactions/${jt}`, U.maria.cookie, null, "DELETE"), 403, 404);
    expectStatus(await http(`/api/spaces/${space.joao}/transactions/${jt}`, U.maria.cookie, null, "DELETE"), 403, 404);
    assert.equal((await http(`/api/spaces/${space.joao}/transactions`, U.joao.cookie)).body.transactions.length, 1); return "lançamento do João intacto";
  });
  await step("Maria", "NÃO acessa rotas de administrador", async () => {
    for (const p of ["/api/admin/overview", "/api/admin/users", "/api/admin/bootstrap", "/api/admin/export/users"]) assert.equal((await http(p, U.maria.cookie)).status, 403, p);
    assert.equal((await http("/api/admin/config", U.maria.cookie, { supportEnabled: false }, "PATCH")).status, 403); return "5 rotas bloqueadas";
  });
  await step("Maria", "sem login nada é acessível", async () => { for (const p of ["/api/me", `/api/spaces/${space.maria}/transactions`, "/api/admin/overview"]) assert.equal((await http(p)).status, 401, p); return "3 rotas com 401"; });
  await step("Maria", "pedido de outro site (Origin) é bloqueado", async () => expectStatus(await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ requestId: "evil" }), "POST", "https://evil.example"), 403));
  await step("Maria", "texto malicioso na descrição não quebra nada", async () => {
    const r = await http(`/api/spaces/${space.maria}/transactions`, U.maria.cookie, tx({ description: "<script>alert(1)</script>", requestId: "xss" })); assert.ok([201, 400].includes(r.status)); return `HTTP ${r.status} (tratado)`;
  });
  await step("Maria", "5 senhas erradas bloqueiam o login por 15 min", async () => {
    for (let i = 0; i < 5; i += 1) await http("/api/auth/login", null, { email: U.joao.email, password: "errada-errada-1" });
    const r = await http("/api/auth/login", null, { email: U.joao.email, password }); return expectStatus(r, 429);
  });
  // ---------- Sessões ----------
  await step("Maria", "login sem lembrar = 8 horas", async () => { const r = await http("/api/auth/login", null, { email: U.maria.email, password }); expectStatus(r, 200); assert.equal(r.maxAge, 8 * 3600); return "cookie 8h"; });
  await step("Maria", "login com lembrar = 30 dias", async () => { const r = await http("/api/auth/login", null, { email: U.maria.email, password, remember: true }); expectStatus(r, 200); assert.equal(r.maxAge, 30 * 86400); U.maria.remembered = r.cookie; return "cookie 30 dias"; });
  await step("Maria", "troca de senha derruba as sessões antigas", async () => {
    const old = (await http("/api/auth/login", null, { email: U.maria.email, password })).cookie;
    expectStatus(await http("/api/me/password", old, { currentPassword: password, newPassword: "Nova-secret-5521!x" }, "PATCH"), 200);
    assert.equal((await http("/api/me", U.maria.remembered)).status, 401, "sessão antiga continuou valendo"); U.maria.password = "Nova-secret-5521!x"; return "sessão antiga caiu";
  });
  await step("Maria", "entra com a senha nova e a antiga não funciona", async () => {
    assert.equal((await http("/api/auth/login", null, { email: U.maria.email, password })).status, 401);
    const r = await http("/api/auth/login", null, { email: U.maria.email, password: U.maria.password }); U.maria.cookie = r.cookie; return expectStatus(r, 200);
  });
  await step("Maria", "sair de todos os dispositivos", async () => {
    const other = (await http("/api/auth/login", null, { email: U.maria.email, password: U.maria.password, remember: true })).cookie;
    expectStatus(await http("/api/auth/logout-all", U.maria.cookie, {}), 200);
    assert.equal((await http("/api/me", other)).status, 401); assert.equal((await http("/api/me", U.maria.cookie)).status, 401); return "todas caíram";
  });
  await step("Maria", "zera dados do espaço (exige sessão válida)", async () => {
    const c = (await http("/api/auth/login", null, { email: U.maria.email, password: U.maria.password })).cookie; U.maria.cookie = c;
    expectStatus(await http(`/api/spaces/${space.maria}/reset`, c, { password: U.maria.password }, "DELETE"), 200);
    assert.equal((await http(`/api/spaces/${space.maria}/transactions`, c)).body.transactions.length, 0); return "espaço vazio";
  });
  await step("João", "sai normalmente e o cookie para de valer", async () => {
    await new Promise((r) => setTimeout(r, 1000));
    const c = U.joao.cookie; expectStatus(await http("/api/auth/logout", c, {}), 200); assert.equal((await http("/api/me", c)).status, 401); return "cookie invalidado";
  });
  // ---------- Administrador ----------
  await step("Admin", "login com 'lembrar' marcado dura 30 dias, igual à pessoa comum", async () => { const r = await http("/api/auth/login", null, { email: U.chefe.email, password, remember: true }); expectStatus(r, 200); assert.equal(r.maxAge, 30 * 86400); U.chefe.cookie = r.cookie; return "cookie 30 dias"; });
  await step("Admin", "Administração exige confirmar a senha na hora e a sessão do app continua de pé", async () => { const semSenha = await http("/api/admin/overview", U.chefe.cookie); expectStatus(semSenha, 403); assert.equal(semSenha.body.code, "ADMIN_REAUTH_REQUIRED"); expectStatus(await http("/api/me", U.chefe.cookie), 200); expectStatus(await http("/api/auth/admin-reauth", U.chefe.cookie, { password }), 200); return "403 sem senha, 200 depois de confirmar"; });
  await step("Admin", "painel: visão geral", async () => { const r = await http("/api/admin/overview", U.chefe.cookie); expectStatus(r, 200); return `chaves: ${Object.keys(r.body).join(",")}`; });
  await step("Admin", "lista usuários e vê Maria e João", async () => {
    const r = await http("/api/admin/users", U.chefe.cookie); expectStatus(r, 200); const emails = (r.body.users || []).map((u) => u.email);
    assert.ok(emails.includes(U.maria.email) && emails.includes(U.joao.email), emails.join()); return `${emails.length} usuários`;
  });
  await step("Admin", "NÃO vê hash de senha na lista nem no detalhe", async () => {
    const list = await http("/api/admin/users", U.chefe.cookie); assert.ok(!JSON.stringify(list.body).includes("passwordHash"));
    const id = (list.body.users || []).find((u) => u.email === U.maria.email)._id; const d = await http(`/api/admin/users/${id}`, U.chefe.cookie); expectStatus(d, 200); assert.ok(!JSON.stringify(d.body).includes("passwordHash")); U.maria.adminId = id; return "sem hash";
  });
  await step("Admin", "NÃO vê lançamentos financeiros das pessoas pelo painel", async () => {
    const d = await http(`/api/admin/users/${U.maria.adminId}`, U.chefe.cookie); assert.ok(!JSON.stringify(d.body).includes("Salário"), "descrição de lançamento vazou"); return "sem dados financeiros";
  });
  await step("Admin", "NÃO lê o espaço da Maria direto", async () => expectStatus(await http(`/api/spaces/${space.maria}/transactions`, U.chefe.cookie), 403, 404));
  await step("Admin", "cria cupom, pessoa comum resgata, não resgata de novo", async () => {
    expectStatus(await http("/api/admin/coupons", U.chefe.cookie, { code: "BEMVINDO", benefitType: "PLUS_DAYS", benefitValue: 7, allowedPlan: "ALL", allowedAudience: "ALL", maxUses: 1 }), 201);
    expectStatus(await http("/api/coupons/redeem", U.maria.cookie, { code: "BEMVINDO" }), 200);
    assert.equal((await http("/api/coupons/redeem", U.maria.cookie, { code: "BEMVINDO" })).status, 400); return "uso único respeitado";
  });
  await step("Admin", "bloqueia o acesso de uma pessoa e ela perde a entrada", async () => {
    const r = await http(`/api/admin/users/${U.maria.adminId}/access`, U.chefe.cookie, { action: "block" }, "PATCH"); expectStatus(r, 200);
    const l = await http("/api/auth/login", null, { email: U.maria.email, password: U.maria.password }); assert.ok([401, 403].includes(l.status), `login ${l.status}`);
    expectStatus(await http(`/api/admin/users/${U.maria.adminId}/access`, U.chefe.cookie, { action: "unblock" }, "PATCH"), 200); return `login bloqueado (${l.status}) e liberado depois`;
  });
  await step("Admin", "exporta usuários", async () => expectStatus(await http("/api/admin/export/users", U.chefe.cookie), 200));
  await step("Admin", "NÃO consegue virar sessão de 30 dias depois do login", async () => {
    const s = await http("/api/auth/login", null, { email: U.chefe.email, password, remember: true }); assert.equal(s.maxAge, 3600);
    expectStatus(await http("/api/auth/logout-all", s.cookie, {}), 200); assert.equal((await http("/api/admin/overview", s.cookie)).status, 401); return "sair de todos derrubou o admin";
  });
  assert.ok(true);
});
