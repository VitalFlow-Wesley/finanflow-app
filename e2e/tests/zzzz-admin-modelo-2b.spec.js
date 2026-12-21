import { test, expect, request as pwRequest } from "@playwright/test";
import fs from "node:fs";
import { actor } from "../financial-fixtures.js";
import zlib from "node:zlib";
import crypto from "node:crypto";
// Modelo 2B da Administração: topo marinho, 4 cartões coloridos com significado, listas limpas, foto redonda (ou iniciais),
// barra inferior flutuante, tudo em português e sem rolagem lateral.
const api = "http://127.0.0.1:5392", password = "Browser-test-only-947!";
const dir = process.env.PRINTS_DIR;
const TELAS = [
 ["dashboard", "Painel", "Painel administrativo"], ["clients", "Clientes", "Clientes"], ["subscriptions", "Assinaturas", "Assinaturas"], ["reports", "Relatórios", "Relatórios"],
 ["trials", "Testes grátis", "Testes grátis"], ["plans", "Planos", "Planos"], ["coupons", "Cupons", "Cupons"], ["analytics", "Uso do app", "Uso do app"],
 ["communication", "Comunicação", "Comunicação"], ["support", "Suporte", "Suporte"], ["features", "Recursos", "Recursos"], ["audit", "Auditoria", "Auditoria"],
 ["status", "Status do sistema", "Status do sistema"], ["settings", "Configurações", "Configurações"],
];
// PNG de verdade (cabeça e ombros sobre fundo colorido) gerado na hora, sem arquivo binário no repositório.
function avatarPng(fundo, pele = [196, 132, 96], roupa = [30, 64, 175], ruido = false) {
 // ruido: foto grande (~90 KB em base64), como uma foto de câmera de verdade, para provar que foto pesada também aparece nas listas
 const w = ruido ? 150 : 96, h = ruido ? 150 : 96, linhas = [];
 for (let y = 0; y < h; y++) {
  const l = [0];
  for (let x = 0; x < w; x++) {
   let c = fundo;
   const dxc = x - 48, dyc = y - 36;
   if (dxc * dxc + dyc * dyc < 17 * 17) c = pele;
   else if (y > 58 && ((x - 48) ** 2) / (34 * 34) + ((y - 100) ** 2) / (42 * 42) < 1) c = roupa;
   l.push(...(ruido ? crypto.randomBytes(3) : c));
  }
  linhas.push(Buffer.from(l));
 }
 const crc = (buf) => { let c, n, t = []; for (n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const b of buf) r = t[(r ^ b) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
 const bloco = (tipo, dados) => { const t = Buffer.from(tipo), len = Buffer.alloc(4); len.writeUInt32BE(dados.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, dados]))); return Buffer.concat([len, t, dados, c]); };
 const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
 const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", zlib.deflateSync(Buffer.concat(linhas))), bloco("IEND", Buffer.alloc(0))]);
 return `data:image/png;base64,${png.toString("base64")}`;
}
async function colocaFoto(project, kind, foto) {
 const ctx = await pwRequest.newContext({ baseURL: api, extraHTTPHeaders: { Origin: api } });
 const email = `${project}.${kind}@example.test`;
 const login = await ctx.post("/api/auth/login", { data: { email, password } });
 expect(login.status(), `login ${email}`).toBe(200);
 const r = await ctx.patch("/api/me/profile", { data: { name: `${project} ${kind}`, profilePhoto: foto } });
 expect(r.status(), `foto ${email}`).toBe(200);
 await ctx.dispose();
}
async function entrar(page, info) {
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const gate = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), panel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await gate.or(panel).first().waitFor();
 if (await gate.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(password); await page.getByRole("button", { name: "Confirmar e entrar", exact: true }).click(); }
 await expect(panel).toBeVisible();
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
}
async function ir(page, info, chave, nome) {
 if (info.project.name === "mobile") {
  const barra = page.locator(".admin-mobile-nav");
  if (["dashboard", "clients", "subscriptions", "reports"].includes(chave)) await barra.getByRole("button", { name: nome, exact: true }).click();
  else { await barra.getByRole("button", { name: "Mais", exact: true }).click(); await page.locator(".admin-more-menu").getByRole("button", { name: nome, exact: true }).click(); }
 } else await page.locator(".admin-sidebar nav").getByRole("button", { name: nome, exact: true }).click();
}
const slug = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replaceAll(" ", "-");
async function print(page, info, n, nome, opcoes = {}) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(600);
 const arquivo = `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${String(n).padStart(2, "0")}-${slug(nome)}.png`;
 if (opcoes.viewport) return page.screenshot({ path: arquivo });
 // na imagem da tela inteira a barra fixa de baixo vai para o fim da página (e não para o meio)
 await page.evaluate(() => { document.documentElement.classList.remove("ff-topo-mini"); const b = document.querySelector(".admin-mobile-nav"); if (b && getComputedStyle(b).position === "fixed") { b.dataset.fix = "1"; b.style.position = "absolute"; b.style.top = `${document.documentElement.scrollHeight - 80}px`; b.style.bottom = "auto"; } const sb = document.querySelector(".admin-sidebar"); if (sb && getComputedStyle(sb).position === "fixed" && getComputedStyle(sb).display !== "none") { sb.dataset.fix = "1"; sb.style.position = "absolute"; sb.style.height = `${document.documentElement.scrollHeight}px`; sb.style.bottom = "auto"; } });
 await page.screenshot({ path: arquivo, fullPage: true });
 await page.evaluate(() => { const b = document.querySelector(".admin-mobile-nav"); if (b?.dataset.fix) { b.style.position = ""; b.style.top = ""; b.style.bottom = ""; delete b.dataset.fix; } const sb = document.querySelector(".admin-sidebar"); if (sb?.dataset.fix) { sb.style.position = ""; sb.style.height = ""; sb.style.bottom = ""; delete sb.dataset.fix; } });
}
const lum = (c) => { const m = c.match(/\d+/g).map(Number); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]; };

async function fotoFixture(project, kind, foto) {
 const f = await actor(project, kind);
 const ctx = await pwRequest.newContext({ baseURL: api, extraHTTPHeaders: { Origin: api, Cookie: `finanflow_session=${f.cookie}` } });
 const r = await ctx.patch("/api/me/profile", { data: { name: `${project} ${kind}`, profilePhoto: foto } });
 expect(r.status(), `foto ${project} ${kind}`).toBe(200);
 await ctx.dispose();
}
test.beforeAll(async ({}, info) => {
 const p = info.project.name;
 await colocaFoto(p, "owner", avatarPng([200, 200, 200], [196, 132, 96], [30, 64, 175], true)); // o próprio administrador, com foto pesada
 await colocaFoto(p, "user", avatarPng([244, 168, 200], [196, 132, 96], [124, 58, 237]));
 await colocaFoto(p, "tour", avatarPng([240, 212, 150], [150, 98, 70], [30, 64, 175]));
 await colocaFoto(p, "tourflow", avatarPng([160, 226, 190], [214, 160, 120], [22, 130, 80]));
 await fotoFixture(p, "voice", avatarPng([250, 190, 170], [180, 120, 90], [190, 70, 60]));
 await fotoFixture(p, "accounts", avatarPng([170, 200, 250], [200, 140, 105], [20, 90, 160]));
});
test.afterAll(async ({}, info) => {
 const p = info.project.name;
 for (const k of ["owner", "user", "tour", "tourflow"]) await colocaFoto(p, k, "");
 for (const k of ["voice", "accounts"]) await fotoFixture(p, k, "");
});

test("Modelo 2B: topo marinho, 4 cartões com cor de significado, foto ou iniciais e navegação das 14 telas", async ({ page }, info) => {
 test.setTimeout(240000);
 await entrar(page, info);
 const mobile = info.project.name === "mobile";
 const boot = await (await page.request.get(api + "/api/admin/bootstrap")).json();
 const s = boot.stats;
 // topo marinho em degradê com título e subtítulo
 const topo = page.locator(".admin-top");
 await expect(topo.getByRole("heading", { name: "Painel administrativo", exact: true })).toBeVisible();
 await expect(topo.getByText("Hoje no FinanFlow", { exact: true })).toBeVisible();
 expect(await topo.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
 expect(lum(await topo.evaluate((el) => getComputedStyle(el).color))).toBeGreaterThan(200);
 // 4 cartões do Painel, cada um com a cor do seu significado
 const cartoes = page.locator(".admin-stats.dashboard-primary .admin-stat");
 await expect(cartoes).toHaveCount(4);
 const esperado = [["USUÁRIOS", "azul", s.users], ["ATIVOS", "verde", s.active], ["EM TESTE", "amarelo", s.trials], ["PAGANDO", s.subscriptionsActive ? "verde" : "vermelho", s.subscriptionsActive]];
 for (let i = 0; i < 4; i++) {
  const c = cartoes.nth(i);
  await expect(c.locator("small")).toHaveText(esperado[i][0]);
  await expect(c.locator("strong")).toHaveText(String(esperado[i][2]));
  await expect(c).toHaveClass(new RegExp(esperado[i][1]));
  expect(await c.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
 }
 // números de apoio batem com a API e a receita continua "sem integração"
 await expect(page.locator('[data-num="LANÇAMENTOS"] strong').first()).toHaveText(String(s.transactions));
 await expect(page.locator('[data-num="PLANOS ATIVOS"] strong').first()).toHaveText(String(s.subscriptionsActive + s.trials));
 await expect(page.getByText("Sem integração", { exact: true }).first()).toBeVisible();
 // gráfico: barras azuis, mês atual verde, valor em cima de cada barra e legenda
 await expect(page.locator(".admin-bar-col")).toHaveCount(6);
 await expect(page.locator(".admin-bar-col.atual")).toHaveCount(1);
 await expect(page.locator(".admin-bar-col .admin-bar-plot > b")).toHaveCount(6);
 await expect(page.getByText("Mês atual", { exact: true })).toBeVisible();
 // Últimos cadastros: linhas limpas com foto ou iniciais, selo de estado à direita
 const cadastros = page.locator(".admin-card", { has: page.getByRole("heading", { name: "Últimos cadastros" }) }).locator(".ad-linha");
 expect(await cadastros.count()).toBeGreaterThan(0);
 await expect(cadastros.first().locator(".ad-selo")).toBeVisible();
 // sem caixa dentro de caixa: nenhum cartão branco dentro de outro
 expect(await page.locator(".admin-card .admin-card").count()).toBe(0);
 // barra inferior (celular) / lateral (PC)
 if (mobile) {
  const nomes = (await page.locator(".admin-mobile-nav button").allInnerTexts()).map((t) => t.trim());
  expect(nomes).toEqual(["Painel", "Clientes", "Assinaturas", "Relatórios", "Mais"]);
  const barra = page.locator(".admin-mobile-nav");
  expect(await barra.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  expect(lum(await barra.evaluate((el) => getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)" ? "rgb(6,26,74)" : getComputedStyle(el).backgroundColor))).toBeLessThan(80);
  // flutuante: afastada das bordas (conferido depois que qualquer animação de entrada termina)
  await expect.poll(async () => { const c = await barra.boundingBox(); const w = page.viewportSize().width; return c.x > 4 && c.x + c.width < w - 4; }, { timeout: 5000, message: "barra inferior encostada nas bordas" }).toBe(true);
  expect(await barra.evaluate((el) => { const c = getComputedStyle(el); return [c.left, c.right, c.borderTopLeftRadius]; })).toEqual(["12px", "12px", "26px"]);
  expect(await barra.locator("button.active").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
 } else {
  expect(await page.locator(".admin-sidebar nav button").count()).toBe(14);
  expect(await page.locator(".admin-sidebar").evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  const larg = await cartoes.first().evaluate((el) => el.getBoundingClientRect().width);
  expect(larg).toBeLessThan(330);
 }
 await print(page, info, 1, "Painel");
 // 14 telas: título, sem rolagem lateral, sem texto em inglês
 let n = 0;
 const emTesteBase = Number(await page.locator('.admin-stat[data-num="EM TESTE"] strong').first().innerText());
 const ingles = [/\bRole\b/, /\bUSER\b/, /featureflag/i, /\bupdated\b/i, /\bcreated\b/i, /\bdeleted\b/i, /\bSUPER_ADMIN\b/, /\bADMIN\b/, /\bOPEN\b/, /\bIN_PROGRESS\b/, /\bFREE\b/, /\bPLUS\b/, /\bPREMIUM\b/, /\bOnline\b/, /gateway/i, /1970/];
 for (const [chave, nome, titulo] of TELAS) {
  n++;
  await ir(page, info, chave, nome);
  await expect(page.getByRole("heading", { name: titulo, exact: true }).first()).toBeVisible();
  await expect(page.locator(".admin-kicker"), `${nome}: sem contador de tela`).toHaveCount(0);
  expect(await page.locator("main.admin-shell").innerText(), `${nome}: sem "DE 14"`).not.toMatch(/\d+ DE 14/);
  await expect(page.locator(".mfa-security-button"), `${nome}: segundo fator não é da Administração`).toHaveCount(0);
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${nome} rolagem lateral`).toBeLessThanOrEqual(1);
  const texto = await page.locator("main.admin-shell").innerText();
  for (const re of ingles) expect(texto, `${nome} texto em inglês ${re}`).not.toMatch(re);
  // cartões coloridos: no máximo 4 por tela, só com as cores do significado
  const qtd = await page.locator(".admin-stat").count();
  expect(qtd).toBeLessThanOrEqual(4);
  for (let i = 0; i < qtd; i++) expect(await page.locator(".admin-stat").nth(i).getAttribute("class")).toMatch(/azul|verde|amarelo|vermelho/);
  const num = async (nomeNum) => (await page.locator(`.admin-shell [data-num="${nomeNum}"] strong, .admin-shell .admin-stat[data-num="${nomeNum}"] strong`).first().innerText()).trim();
  if (chave === "trials") {
   const card = Number(await num("EM TESTE AGORA"));
   expect(await page.locator(".trials .ad-selo", { hasText: /^Em teste$/ }).count(), "Testes grátis: cartão x lista").toBe(card);
  }
  if (chave === "reports") expect(Number(await num("EM TESTE")), "Relatórios: em teste = Painel").toBe(emTesteBase);
  if (chave === "audit") {
   const cortados = await page.locator(".audit-list .ad-linha-texto strong, .audit-list .ad-linha-texto small").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
   expect(cortados, "Auditoria: texto cortado").toEqual([]);
  }
  if (chave !== "dashboard") await print(page, info, n, nome);
 }
});

test("Modelo 2B: Clientes com foto e sem foto, foto quebrada vira iniciais, detalhe sem caixa dentro de caixa e em português", async ({ page }, info) => {
 test.setTimeout(180000);
 const mobile = info.project.name === "mobile";
 let quebrar = true;
 // uma foto que falha ao carregar: precisa virar iniciais coloridas, nunca imagem quebrada
 await page.route("**/api/admin/bootstrap**", async (route) => {
  try {
   const r = await route.fetch();
   const j = await r.json();
   if (quebrar && j.users?.length) {
    const alvo = j.users.find((u) => !u.profilePhoto && /owner/.test(u.email)) || j.users[j.users.length - 1];
    alvo.profilePhoto = "data:image/png;base64,AAAA";
   }
   await route.fulfill({ status: r.status(), headers: { "content-type": "application/json" }, body: JSON.stringify(j) });
  } catch { /* página já fechou */ }
 });
 await entrar(page, info);
 await ir(page, info, "clients", "Clientes");
 await expect(page.locator(".admin-client-list .ad-linha").first()).toBeVisible();
 await page.waitForTimeout(500);
 const fotos = await page.locator(".admin-client-list .ad-foto").evaluateAll((els) => els.map((e) => ({ modo: e.dataset.foto, ok: e.querySelector("img") ? e.querySelector("img").complete && e.querySelector("img").naturalWidth > 0 : null, iniciais: e.querySelector("b")?.textContent || "" })));
 expect(fotos.some((f) => f.modo === "sim" && f.ok === true), "cliente com foto").toBe(true);
 expect(fotos.some((f) => f.modo === "nao" && /^[A-Z0-9]{1,2}$/.test(f.iniciais)), "cliente sem foto").toBe(true);
 expect(fotos.filter((f) => f.modo === "sim" && f.ok !== true), "imagem quebrada visível").toHaveLength(0);
 // campos do topo da lista: busca única, filtros em botões redondos, exportar discreto
 await expect(page.getByPlaceholder("Buscar nome ou e-mail")).toBeVisible();
 expect(await page.locator(".client-search").evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
 expect(await page.locator(".client-search input").evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
 expect(await page.locator(".filter-select > button").first().evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(14);
 await expect(page.locator(".admin-stats .admin-stat")).toHaveCount(4);
 await print(page, info, 20, "Clientes com foto e sem foto");
 // detalhe do cliente com foto
 const comFoto = page.locator(".admin-client-list article").filter({ has: page.locator('.ad-foto[data-foto="sim"]') }).first();
 await comFoto.getByRole("button", { name: "Ver cliente", exact: true }).click();
 const dialog = page.getByRole("dialog");
 await expect(dialog).toBeVisible();
 await expect(dialog.getByText("Função", { exact: true })).toBeVisible();
 await expect(dialog.getByText(/^usuário$/)).toBeVisible();
 await expect(dialog.getByText("Plano de cortesia — sem vencimento", { exact: true })).toBeVisible();
 await expect(dialog.locator(".detalhe-topo .ad-foto.grande img")).toBeVisible();
 const txt = await dialog.innerText();
 for (const re of [/\bRole\b/, /\bUSER\b/, /\bADMIN\b/]) expect(txt).not.toMatch(re);
 // um nível só de caixa: nada de cartão dentro do cartão do detalhe
 expect(await dialog.locator(".admin-card, article").count()).toBe(0);
 // fechar sem verde solto
 const fechar = dialog.getByRole("button", { name: "Fechar detalhes do cliente", exact: true });
 const fundo = await fechar.evaluate((el) => getComputedStyle(el).backgroundColor);
 const [r, g, b] = fundo.match(/\d+/g).map(Number);
 expect(g > r + 40 && g > b + 40, `fechar verde: ${fundo}`).toBe(false);
 await expect(dialog.getByRole("button", { name: "Premium", exact: true })).toBeVisible();
 await print(page, info, 21, "Detalhe do cliente com foto", { viewport: true });
 await page.keyboard.press("Escape");
 await expect(dialog).not.toBeVisible();
 // detalhe sem foto: iniciais coloridas grandes
 const semFoto = page.locator(".admin-client-list article").filter({ has: page.locator('.ad-foto[data-foto="nao"]') }).first();
 await semFoto.getByRole("button", { name: "Ver cliente", exact: true }).click();
 await expect(dialog.locator(".detalhe-topo .ad-foto.grande b")).toBeVisible();
 await print(page, info, 22, "Detalhe do cliente sem foto", { viewport: true });
 await page.keyboard.press("Escape");
 // menu "Mais" (celular): lista limpa com ícone e nome de cada tela
 if (mobile) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".admin-mobile-nav").getByRole("button", { name: "Mais", exact: true }).click();
  await expect(page.locator(".admin-more-menu")).toBeVisible();
  expect(await page.locator(".admin-more-menu button").count()).toBeGreaterThanOrEqual(10);
  await print(page, info, 24, "Menu Mais", { viewport: true });
  await page.locator(".admin-mobile-nav").getByRole("button", { name: "Mais", exact: true }).click();
 }
 // Painel: Últimos cadastros mostra a mesma lógica
 await ir(page, info, "dashboard", "Painel");
 await expect(page.locator(".admin-card .ad-foto").first()).toBeVisible();
 await print(page, info, 23, "Painel com fotos");
 quebrar = false;
 await page.unroute("**/api/admin/bootstrap**");
});

test("Modelo 2B: Auditoria traduzida e foto nova aparece sozinha", async ({ page }, info) => {
 test.setTimeout(120000);
 await entrar(page, info);
 const boot = await (await page.request.get(api + "/api/admin/bootstrap")).json();
 // gera um registro "Recurso atualizado" sem mudar nada (mesmo valor)
 const flag = boot.flags[0];
 const r = await page.request.patch(`${api}/api/admin/features/${flag._id}`, { data: { active: flag.active }, headers: { Origin: api } });
 expect(r.status()).toBe(200);
 await ir(page, info, "audit", "Auditoria");
 await expect(page.getByText("Recurso atualizado", { exact: true }).first()).toBeVisible();
 expect(await page.locator("main.admin-shell").innerText()).not.toMatch(/featureflag/i);
 // foto trocada no perfil aparece na Administração sem cadastro manual (atualização automática ao voltar à tela)
 await ir(page, info, "clients", "Clientes");
 const alvo = `${info.project.name} tourskip`;
 const linha = page.locator(".admin-client-list article").filter({ hasText: alvo }).first();
 await expect(linha.locator('.ad-foto[data-foto="nao"]')).toBeVisible();
 await colocaFoto(info.project.name, "tourskip", avatarPng([200, 210, 250], [190, 130, 100], [200, 60, 60]));
 await page.getByRole("button", { name: "Atualizar", exact: true }).or(page.getByTitle("Atualizar dados")).first().click();
 await expect(linha.locator('.ad-foto[data-foto="sim"] img')).toBeVisible();
 await colocaFoto(info.project.name, "tourskip", "");
});

// Gráfico de barras: todas nascem da mesma linha de base e crescem para cima; valor em cima, mês embaixo; zero é um risquinho.
async function confereGrafico(page, nome) {
 const g = page.locator(".admin-bar-chart").first();
 await expect(g).toBeVisible();
 const colunas = await g.locator(".admin-bar-col").evaluateAll((cols) => cols.map((c) => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: b.height }; };
  return { valor: Number(c.querySelector("b").textContent), plot: r(c.querySelector(".admin-bar-plot")), barra: r(c.querySelector(".admin-bar-plot > i")), num: r(c.querySelector("b")), mes: r(c.querySelector(":scope > span")), atual: c.classList.contains("atual"), cor: getComputedStyle(c.querySelector("i")).backgroundImage };
 }));
 expect(colunas).toHaveLength(6);
 const base = colunas[0].plot.bottom;
 const max = Math.max(...colunas.map((c) => c.valor), 1), maiorAltura = Math.max(...colunas.map((c) => c.barra.height));
 colunas.forEach((c, i) => {
  expect(Math.abs(c.plot.bottom - base), `${nome} coluna ${i}: mesma base`).toBeLessThanOrEqual(1);
  expect(Math.abs(c.barra.bottom - (c.plot.bottom - 2)), `${nome} coluna ${i}: barra apoiada na linha de base`).toBeLessThanOrEqual(2);
  expect(c.num.bottom, `${nome} coluna ${i}: valor em cima da barra`).toBeLessThanOrEqual(c.barra.top + 1);
  expect(c.mes.top, `${nome} coluna ${i}: mês embaixo da base`).toBeGreaterThanOrEqual(c.plot.bottom - 1);
  if (c.valor === 0) expect(c.barra.height, `${nome} coluna ${i}: zero é um risquinho`).toBeLessThanOrEqual(4);
  else expect(Math.abs(c.barra.height / maiorAltura - Math.max(0.06, c.valor / max)), `${nome} coluna ${i}: altura proporcional`).toBeLessThanOrEqual(0.06);
  expect(c.num.top, `${nome} coluna ${i}: valor dentro do gráfico`).toBeGreaterThanOrEqual(c.plot.top - 1);
 });
 expect(colunas.filter((c) => c.atual)).toHaveLength(1);
 expect(colunas[5].atual).toBe(true);
 expect(colunas[5].cor).toContain("42, 211, 138");
 expect(colunas[0].cor).toContain("75, 134, 255");
}
test("Modelo 2B: gráfico com base comum nos dois lugares, foto do próprio administrador nas listas e sem contador nem botão de segundo fator", async ({ page }, info) => {
 test.setTimeout(180000);
 await entrar(page, info);
 await expect(page.getByRole("heading", { name: "Painel administrativo", exact: true })).toBeVisible();
 await expect(page.locator(".admin-top-texto")).not.toContainText("DE 14");
 await expect(page.getByRole("button", { name: /segundo fator/i })).toHaveCount(0);
 await page.waitForTimeout(300);
 await confereGrafico(page, "Painel");
 await print(page, info, 30, "grafico-painel");
 // a foto do próprio administrador (pesada) aparece na lista de Clientes e no detalhe, igual ao topo
 await ir(page, info, "clients", "Clientes");
 await page.getByPlaceholder("Buscar nome ou e-mail").fill(`${info.project.name}.owner@`);
 const linha = page.locator(".admin-client-list article", { hasText: `${info.project.name}.owner@` }).first();
 await expect(linha).toBeVisible();
 await expect(linha.locator(".ad-foto")).toHaveAttribute("data-foto", "sim");
 expect(await linha.locator(".ad-foto img").evaluate((img) => img.complete && img.naturalWidth > 0), "foto carregou").toBe(true);
 await print(page, info, 31, "clientes-foto-do-admin");
 await linha.getByRole("button", { name: "Ver cliente", exact: true }).click();
 const dlg = page.getByRole("dialog");
 await expect(dlg.locator(".detalhe-topo .ad-foto.grande")).toHaveAttribute("data-foto", "sim");
 await dlg.getByRole("button", { name: "Fechar detalhes do cliente", exact: true }).click();
 await ir(page, info, "reports", "Relatórios");
 await page.waitForTimeout(300);
 await confereGrafico(page, "Relatórios");
 await print(page, info, 32, "grafico-relatorios");
});
