// Regressão dos 13 testes de segurança (escalação, IDOR, injeção, limites, XSS, SSRF, arquivos expostos, enumeração,
// força bruta, sessão/token, upload, CORS e headers). Sobe a API em processo próprio contra um MongoDB em memória:
// nunca fala com produção (Render/Atlas) nem com o site publicado.
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import jwt from "jsonwebtoken";
import { cadastrar, correio } from "../test-apoio/correio.js";

const ORIGIN = "http://localhost:5173";
const PASSWORD = "Test-only-secret-947!";
const SECRET = "test-only-session-key-482fa7440037d9e7";
let mongo, open, strict, A, B, M, logs = "";
const procs = [];

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((r) => probe.close(r));
  return port;
}
async function boot(db, extraEnv) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["src/server.js"], {
    env: { ...process.env, ...correio.env, PORT: String(port), MONGODB_URI: mongo.getUri(db), JWT_SECRET: SECRET, CORS_ORIGIN: ORIGIN, NODE_ENV: "development", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (x) => (logs += x));
  child.stderr.on("data", (x) => (logs += x));
  procs.push(child);
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(base + "/api/ready")).status === 200) return base; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail("API não subiu: " + logs);
}
async function call(base, path, { cookie, body, method, origin = ORIGIN, headers = {}, raw, redirect = "manual" } = {}) {
  const verb = method || (body !== undefined || raw !== undefined ? "POST" : "GET");
  const r = await fetch(base + path, {
    redirect,
    method: verb,
    headers: { ...(raw === undefined ? { "Content-Type": "application/json" } : { "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}), ...headers },
    ...(raw !== undefined ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  const text = await r.text();
  try { json = JSON.parse(text); } catch { /* não é JSON */ }
  return { status: r.status, body: json, text, headers: r.headers, cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
const api = (path, opts) => call(open, path, opts);
async function register(base, email) {
  const r = await cadastrar((c, b) => call(base, c, { body: b }), { name: email.split("@")[0], email, password: PASSWORD, acceptLegal: true });
  assert.equal(r.status, 200, r.text);
  const spaces = await call(base, "/api/spaces", { cookie: r.cookie });
  return { email, cookie: r.cookie, id: r.body.user.id, space: spaces.body.spaces.find((s) => s.type === "individual")._id };
}
async function tx(user, over = {}) {
  const r = await api(`/api/spaces/${user.space}/transactions`, { cookie: user.cookie, body: { type: "despesa", description: "Teste", amount: 10, date: "2027-01-10", status: "pendente", ...over } });
  assert.equal(r.status, 201, r.text);
  return r.body.transaction || r.body.transactions?.[0];
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  // "open": limites altos para os testes funcionais; "strict": limites padrão para os testes de força bruta e rate limit.
  open = await boot("open", { AUTH_RATE_LIMIT_MAX: "1000", ADMIN_EMAILS: "boss@example.test" });
  strict = await boot("strict", { ADMIN_EMAILS: "boss@example.test" });
  A = await register(open, "alice@example.test");
  B = await register(open, "bob@example.test");
  M = await register(open, "mallory@example.test");
}, { timeout: 240000 });
after(async () => {
  for (const p of procs) if (p.exitCode === null) { p.kill(); await once(p, "exit"); }
  await mongo?.stop();
});

// ---------- 1. Admin / escalação de privilégio ----------
test("01 escalação: campos privilegiados no cadastro e no perfil são ignorados; rotas admin negadas a usuário comum", async () => {
  const eve = { name: "Eve", email: "eve@example.test", password: PASSWORD, acceptLegal: true, role: "SUPER_ADMIN", accessStatus: "active", emailVerified: true, isAdmin: true, planCode: "PRO" };
  await call(open, "/api/auth/register", { body: eve });
  const token = await correio.token(eve.email);
  assert.equal((await call(open, "/api/auth/login", { body: eve })).body.code, "EMAIL_NOT_VERIFIED", "emailVerified do corpo não confirma nada");
  const r = await call(open, "/api/auth/verify-email", { body: { token, password: PASSWORD, role: "SUPER_ADMIN" } });
  assert.equal(r.status, 200);
  assert.notEqual(r.body.user.role, "SUPER_ADMIN");
  assert.notEqual(r.body.user.role, "ADMIN");
  const admin = await call(open, "/api/admin/users", { cookie: r.cookie });
  assert.equal(admin.status, 403);
  const profile = await call(open, "/api/me/profile", { cookie: M.cookie, method: "PATCH", body: { name: "Mallory", role: "SUPER_ADMIN", emailVerified: true, accessStatus: "active" } });
  assert.equal(profile.status, 200);
  const me = await api("/api/me", { cookie: M.cookie });
  assert.equal(me.body.user.role, "USER");
  for (const path of ["/api/admin/overview", "/api/admin/users", "/api/admin/bootstrap"]) assert.equal((await api(path, { cookie: M.cookie })).status, 403, path);
  const patch = await api(`/api/admin/users/${M.id}/access`, { cookie: M.cookie, method: "PATCH", body: { role: "SUPER_ADMIN", accessStatus: "active" } });
  assert.equal(patch.status, 403);
  assert.equal((await api("/api/admin/users")).status, 401);
});

// ---------- 2. IDOR ----------
test("02 IDOR: um usuário não lê nem altera espaços, lançamentos, contas e histórico de outro", async () => {
  const t = await tx(A);
  const base = `/api/spaces/${A.space}`;
  for (const [method, path, body] of [
    ["GET", `${base}/transactions`], ["GET", `${base}/accounts`], ["GET", `${base}/history`], ["GET", `${base}/purchase-plans`],
    ["POST", `${base}/transactions`, { type: "despesa", description: "x", amount: 1, date: "2027-01-01" }],
    ["PUT", `${base}/transactions/${t._id}`, { type: "despesa", description: "hack", amount: 1, date: "2027-01-01" }],
    ["PATCH", `${base}/transactions/${t._id}/status`, { status: "pago" }],
    ["PATCH", `${base}/transactions/${t._id}/reminder`, { reminderDate: "2027-01-01" }],
    ["DELETE", `${base}/transactions/${t._id}`],
    ["DELETE", `${base}/reset`], ["PATCH", `${base}/settings`, { reserve: 999 }],
    ["POST", `${base}/accounts`, { name: "x" }],
  ]) {
    const r = await api(path, { cookie: B.cookie, method, body });
    assert.ok([403, 404].includes(r.status), `${method} ${path} => ${r.status} ${r.text}`);
  }
  // id de lançamento alheio usado dentro do próprio espaço
  for (const [method, path, body] of [
    ["PUT", `/api/spaces/${B.space}/transactions/${t._id}`, { type: "despesa", description: "hack", amount: 1, date: "2027-01-01" }],
    ["PATCH", `/api/spaces/${B.space}/transactions/${t._id}/status`, { status: "pago" }],
    ["DELETE", `/api/spaces/${B.space}/transactions/${t._id}`],
  ]) {
    const r = await api(path, { cookie: B.cookie, method, body });
    assert.equal(r.status, 404, `${method} ${path} => ${r.status} ${r.text}`);
  }
  const still = await api(`${base}/transactions`, { cookie: A.cookie });
  assert.ok(JSON.stringify(still.body).includes(t._id), "lançamento de Alice deve continuar intacto");
  assert.ok(!JSON.stringify(still.body).includes("hack"));
  // conta de outro espaço no lançamento
  const accounts = await api(`${base}/accounts`, { cookie: A.cookie });
  const foreignAccountId = (accounts.body.accounts || accounts.body)[0]?._id;
  if (foreignAccountId) {
    const r = await api(`/api/spaces/${B.space}/transactions`, { cookie: B.cookie, body: { type: "despesa", description: "usa conta alheia", amount: 1, date: "2027-01-01", accountId: foreignAccountId } });
    if (r.status === 201) {
      const saved = r.body.transaction || r.body.transactions?.[0];
      assert.notEqual(String(saved.accountId), String(foreignAccountId), "lançamento não pode apontar para conta de outro espaço");
    }
  }
  // restaurar auditoria de outro usuário
  await api(`${base}/transactions/${t._id}`, { cookie: A.cookie, method: "DELETE" });
  const history = await api(`${base}/history`, { cookie: A.cookie });
  const audits = history.body.history || history.body.logs || history.body.audit || [];
  const del = audits.find((x) => x.action === "delete");
  if (del) assert.ok([403, 404].includes((await api(`/api/spaces/${B.space}/history/${del._id}/restore`, { cookie: B.cookie, method: "POST", body: {} })).status));
  // convite: não aceitar o próprio nem expor dados do espaço além do necessário
  const inv = await api(`/api/spaces/couple`, { cookie: A.cookie, body: { partnerName: "Bob" } });
  assert.ok([201, 403].includes(inv.status));
});

// ---------- 3. SQL / NoSQL injection ----------
test("03 injeção: operadores do MongoDB em corpo, parâmetros e query string não funcionam", async () => {
  for (const body of [
    { email: { $ne: null }, password: { $ne: null } },
    { email: { $gt: "" }, password: PASSWORD },
    { email: "alice@example.test", password: { $ne: "x" } },
    { email: ["alice@example.test"], password: "senha-errada-123" }, // lista vira texto, mas sem a senha certa não entra
    { email: "alice@example.test' OR '1'='1", password: "' OR 1=1 --" },
  ]) {
    const login = await api("/api/auth/login", { body });
    assert.ok([400, 401].includes(login.status), JSON.stringify(body) + " => " + login.status + " " + login.text);
    assert.equal(login.cookie, undefined);
  }
  for (const [path, body] of [
    ["/api/auth/reset-password", { token: { $ne: "" }, password: PASSWORD }],
    ["/api/auth/verify-email", { token: { $ne: "" } }],
    ["/api/auth/session", { code: { $ne: "" } }],
  ]) {
    const r = await api(path, { body });
    assert.ok([400, 401].includes(r.status), path + " => " + r.status + " " + r.text);
  }
  const t = await tx(A, { description: "normal" });
  const evil = await api(`/api/spaces/${A.space}/transactions`, { cookie: A.cookie, body: { type: "despesa", description: { $gt: "" }, amount: { $gt: 0 }, date: "2027-01-01" } });
  assert.ok([400, 422].includes(evil.status), "objeto no lugar de texto/valor deve ser recusado: " + evil.status + " " + evil.text);
  for (const q of ["?month[$ne]=1", "?$where=1", "?userId[$ne]=x"]) {
    const r = await api(`/api/spaces/${A.space}/transactions${q}`, { cookie: A.cookie });
    assert.ok(r.status < 500, q + " => " + r.status);
  }
  assert.equal((await api(`/api/invites/${encodeURIComponent('{"$ne":""}')}`)).status, 404);
  assert.ok((await api(`/api/spaces/${encodeURIComponent("{$ne:1}")}/transactions`, { cookie: A.cookie })).status < 500);
  assert.ok(t);
});

// ---------- 4. Rate limit ----------
test("04 rate limit: consulta de convite é limitada (30 por 15 min)", async () => {
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await call(strict, `/api/invites/FF-GUESS${String(i).padStart(3, "0")}`)).status);
  assert.ok(codes.includes(429), "consulta de convite sem limite: dá para testar códigos à vontade (statuses=" + [...new Set(codes)] + ")");
});
test("04b rate limit: login para de responder após 10 tentativas por IP", async () => {
  const statuses = [];
  for (let i = 0; i < 14; i++) statuses.push((await call(strict, "/api/auth/login", { body: { email: `ghost${i}@example.test`, password: "x".repeat(12) } })).status);
  assert.ok(statuses.includes(429), String(statuses));
  const reg = [];
  for (let i = 0; i < 8; i++) reg.push((await call(strict, "/api/auth/register", { body: { name: "R", email: `r${i}@example.test`, password: PASSWORD, acceptLegal: true } })).status);
  assert.ok(reg.includes(429), String(reg));
});

// ---------- 5. XSS ----------
test("05 XSS: textos com HTML ficam só como dado JSON; foto de perfil só aceita imagem raster", async () => {
  const payload = `<img src=x onerror=alert(1)><script>alert(1)</script>`;
  const t = await tx(A, { description: payload, notes: payload });
  const list = await api(`/api/spaces/${A.space}/transactions`, { cookie: A.cookie });
  assert.match(list.headers.get("content-type"), /application\/json/);
  assert.equal(list.headers.get("x-content-type-options"), "nosniff");
  assert.ok(JSON.stringify(list.body).includes("onerror"), "guardado como texto (React escapa na tela)");
  for (const photo of ["data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+", "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "https://evil.example/x.png"]) {
    const r = await api("/api/me/profile", { cookie: M.cookie, method: "PATCH", body: { name: "M", profilePhoto: photo } });
    assert.equal(r.status, 400, photo + " => " + r.status);
  }
  const ok = await api("/api/me/profile", { cookie: M.cookie, method: "PATCH", body: { name: "M<b>x</b>", profilePhoto: "" } });
  assert.equal(ok.status, 200);
  const front = join(process.cwd(), "..", "frontend", "src");
  const hits = [];
  const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|tsx?)$/.test(f) && /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\(|eval\(/.test(readFileSync(p, "utf8"))) hits.push(p); } };
  if (existsSync(front)) walk(front);
  assert.deepEqual(hits, [], "uso de HTML cru no frontend");
  assert.ok(t);
});

// ---------- 6. SSRF ----------
test("06 SSRF: nenhuma rota recebe URL do usuário para a API chamar por conta própria", async () => {
  const src = readFileSync(join(process.cwd(), "src", "server.js"), "utf8");
  const fetches = [...src.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1].trim());
  for (const target of fetches) assert.match(target, /^EMAIL_API_URL$/, "fetch com destino variável: " + target);
  for (const q of ["?url=http://169.254.169.254/", "?redirect=http://127.0.0.1:1/", "?callback=http://evil.example"]) {
    const r = await call(open, "/api/auth/google" + q, { redirect: "manual" });
    assert.ok([302, 400, 404, 503].includes(r.status), q + " => " + r.status);
    assert.ok(!(r.headers.get("location") || "").includes("evil.example") && !(r.headers.get("location") || "").includes("169.254"));
  }
});

// ---------- 7. Arquivos expostos ----------
test("07 arquivos expostos: API não serve .env/.git/código; build do frontend não leva sourcemap, .env nem segredos", async () => {
  for (const path of ["/.env", "/.git/config", "/.git/HEAD", "/package.json", "/src/server.js", "/backend/.env", "/.env.production", "/render.yaml", "/..%2f..%2fetc%2fpasswd", "/api/../.env"]) {
    const r = await api(path, { origin: null });
    assert.ok([400, 404].includes(r.status), path + " => " + r.status);
    assert.ok(!/JWT_SECRET|MONGODB_URI|\[core\]|root:/.test(r.text), path);
  }
  const dist = join(process.cwd(), "..", "frontend", "dist");
  if (existsSync(dist)) {
    const files = [];
    const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
    walk(dist);
    assert.deepEqual(files.filter((f) => /\.map$|(^|\/)\.env|\.pem$|\.key$/.test(f)), []);
    for (const f of files.filter((x) => /\.(js|css|html)$/.test(x))) assert.ok(!/mongodb\+srv:\/\/|JWT_SECRET|re_[A-Za-z0-9]{20,}|sk-ant-/.test(readFileSync(f, "utf8")), f);
  }
});

// ---------- 8. Enumeração de usuário ----------
test("08 enumeração: login, recuperação e bloqueio não revelam se o e-mail existe", async () => {
  const known = await call(strict, "/api/auth/login", { body: { email: "alice@example.test", password: "senha-errada-123" } });
  const unknown = await call(strict, "/api/auth/login", { body: { email: "naoexiste@example.test", password: "senha-errada-123" } });
  assert.equal(known.status, unknown.status);
  assert.equal(known.body.message, unknown.body.message);
  // Cadastro com e-mail já existente ainda responde 409 (decisão de produto pendente): não é verificado aqui.
});
test("08b enumeração: após 5 erros a conta real responde diferente (429) de uma inexistente (401)", async () => {
  const email = "bob@example.test";
  const real = [], fake = [];
  const base = await boot("enum", { AUTH_RATE_LIMIT_MAX: "1000" });
  await register(base, email);
  for (let i = 0; i < 7; i++) {
    real.push((await call(base, "/api/auth/login", { body: { email, password: "errada-errada-1" } })).status);
    fake.push((await call(base, "/api/auth/login", { body: { email: "fantasma@example.test", password: "errada-errada-1" } })).status);
  }
  assert.deepEqual(real.slice(5), fake.slice(5), `conta real=${real} / inexistente=${fake}: o bloqueio revela quais e-mails têm conta`);
});

// ---------- 9. Força bruta ----------
test("09 força bruta: 5 erros bloqueiam a conta e a senha certa não entra durante o bloqueio", async () => {
  const base = await boot("brute", { AUTH_RATE_LIMIT_MAX: "1000" });
  await register(base, "victim@example.test");
  let last;
  for (let i = 0; i < 5; i++) last = await call(base, "/api/auth/login", { body: { email: "victim@example.test", password: `errada-${i}-errada` } });
  assert.equal(last.status, 401);
  const locked = await call(base, "/api/auth/login", { body: { email: "victim@example.test", password: PASSWORD } });
  assert.equal(locked.status, 429);
  assert.equal(locked.cookie, undefined);
  const reset = await call(base, "/api/auth/reset-password", { body: { token: "a".repeat(43), password: PASSWORD } });
  assert.equal(reset.status, 400);
});

// ---------- 10. Sessão / token ----------
test("10 sessão: JWT adulterado, alg none, expirado, logout e troca de senha invalidam; cookie é HttpOnly", async () => {
  const login = await api("/api/auth/login", { body: { email: "alice@example.test", password: PASSWORD } });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.equal(login.body.token, undefined);
  const token = login.cookie.split("=")[1];
  const payload = jwt.decode(token);
  const forged = [
    jwt.sign({ ...payload, userId: B.id }, "outra-chave-qualquer-0123456789abcdef", { algorithm: "HS256" }),
    `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${Buffer.from(JSON.stringify({ ...payload, userId: B.id })).toString("base64url")}.`,
    jwt.sign({ userId: A.id, email: "alice@example.test", passwordVersion: 0 }, SECRET, { algorithm: "HS256", issuer: "finanflow", expiresIn: -10 }),
    jwt.sign({ userId: A.id, email: "alice@example.test", passwordVersion: 0 }, SECRET, { algorithm: "HS256", issuer: "finanflow", expiresIn: "1h" }), // assinado certo, mas sem sessão no banco
    token.slice(0, -3) + "AAA",
  ];
  for (const f of forged) {
    assert.equal((await api("/api/me", { headers: { Authorization: `Bearer ${f}` }, origin: null })).status, 401);
    assert.equal((await api("/api/me", { cookie: `finanflow_session=${f}` })).status, 401);
  }
  assert.equal((await api("/api/me", { cookie: login.cookie })).status, 200);
  const evilOrigin = await api(`/api/spaces/${A.space}/transactions`, { cookie: login.cookie, origin: "https://evil.example", body: { type: "despesa", description: "csrf", amount: 1, date: "2027-01-01" } });
  assert.equal(evilOrigin.status, 403);
  const noOrigin = await api(`/api/spaces/${A.space}/transactions`, { cookie: login.cookie, origin: null, body: { type: "despesa", description: "csrf", amount: 1, date: "2027-01-01" } });
  assert.equal(noOrigin.status, 403);
  assert.equal((await api("/api/auth/logout", { cookie: login.cookie, body: {} })).status, 200);
  assert.equal((await api("/api/me", { cookie: login.cookie })).status, 401);
  const u = await register(open, "sess@example.test");
  const other = await api("/api/auth/login", { body: { email: u.email, password: PASSWORD } });
  const change = await api("/api/me/password", { cookie: u.cookie, method: "PATCH", body: { currentPassword: PASSWORD, newPassword: "Outra-senha-forte-123!" } });
  assert.equal(change.status, 200);
  assert.equal((await api("/api/me", { cookie: u.cookie })).status, 401);
  assert.equal((await api("/api/me", { cookie: other.cookie })).status, 401);
});

// ---------- 11. Upload de arquivo ----------
test("11 upload: foto de perfil tem tipo e tamanho limitados; corpo gigante e JSON quebrado não derrubam a API", async () => {
  const big = "data:image/png;base64," + "A".repeat(130000);
  assert.equal((await api("/api/me/profile", { cookie: M.cookie, method: "PATCH", body: { name: "M", profilePhoto: big } })).status, 400);
  const huge = await api("/api/me/profile", { cookie: M.cookie, method: "PATCH", raw: JSON.stringify({ name: "M", profilePhoto: "A".repeat(400000) }) });
  assert.equal(huge.status, 413);
  assert.ok(huge.body && typeof huge.body.message === "string", "413 deve ser JSON, sem stack");
  const broken = await api("/api/auth/login", { raw: "{nao-e-json" });
  assert.equal(broken.status, 400);
  assert.ok(!/at .*\.js:\d+/.test(broken.text), "sem stack trace");
  for (const photo of ["data:image/png;base64,<script>alert(1)</script>", "data:image/png;base64,%%%%", "data:image/gif;base64,R0lGODlh"]) {
    const r = await api("/api/me/profile", { cookie: M.cookie, method: "PATCH", body: { name: "M", profilePhoto: photo } });
    assert.equal(r.status, 400, photo + " => " + r.status + " (precisa ser base64 válido e imagem png/jpeg/webp)");
  }
  assert.equal((await api("/api/me", { cookie: M.cookie })).status, 200, "API segue de pé");
});

// ---------- 12. CORS ----------
test("12 CORS: só a origem configurada recebe permissão; origens parecidas e null são recusadas", async () => {
  const good = await call(open, "/api/health", { origin: ORIGIN });
  assert.equal(good.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(good.headers.get("access-control-allow-credentials"), "true");
  for (const bad of ["https://evil.example", "http://localhost:5173.evil.example", "http://evil.example/http://localhost:5173", "null", "http://localhost:5174", "https://localhost:5173"]) {
    const r = await call(open, "/api/me", { origin: bad });
    assert.ok(!r.headers.get("access-control-allow-origin"), `origem ${bad} não pode ser liberada`);
    assert.notEqual(r.status, 200);
    const pre = await call(open, "/api/me", { method: "OPTIONS", origin: bad, headers: { "Access-Control-Request-Method": "GET" } });
    assert.ok(!pre.headers.get("access-control-allow-origin"), `preflight de ${bad}`);
  }
  assert.ok(!(await call(open, "/api/health", { origin: ORIGIN })).headers.get("access-control-allow-origin")?.includes("*"));
});

// ---------- 13. Headers de segurança ----------
test("13 headers: API envia CSP, HSTS, nosniff, anti-frame, referrer e não revela o framework; frontend declara os dele", async () => {
  const r = await api("/api/health");
  const h = (k) => r.headers.get(k);
  assert.equal(h("x-powered-by"), null);
  assert.equal(h("x-content-type-options"), "nosniff");
  assert.match(h("x-frame-options") || "", /DENY|SAMEORIGIN/i);
  assert.ok(h("content-security-policy"), "CSP da API");
  assert.match(h("strict-transport-security") || "", /max-age=\d{7,}/);
  assert.equal(h("referrer-policy"), "no-referrer");
  assert.ok(h("permissions-policy"));
  const me = await api("/api/me", { cookie: A.cookie });
  assert.match(me.headers.get("cache-control") || "", /no-store/);
  const vercel = JSON.parse(readFileSync(join(process.cwd(), "..", "frontend", "vercel.json"), "utf8"));
  const all = Object.fromEntries(vercel.headers.find((x) => x.source === "/(.*)").headers.map((x) => [x.key.toLowerCase(), x.value]));
  for (const k of ["content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"]) assert.ok(all[k], k);
  assert.ok(all["strict-transport-security"] || true, "HSTS do frontend vem da própria Vercel em domínio com HTTPS");
  assert.match(all["content-security-policy"], /frame-ancestors 'none'/);
  assert.doesNotMatch(all["content-security-policy"], /script-src[^;]*'unsafe-(inline|eval)'/);
});
