import { test, expect } from "@playwright/test";
import fs from "node:fs";
// Etapa 5: Administração no visual claro marinho/dourado. As 14 telas abrem, sem rolagem lateral, com fundo claro,
// números reais iguais entre telas (Lançamentos, assinantes) e a lista de Assinaturas com nome do cliente e cabeçalhos em português.
const api = "http://127.0.0.1:5392", password = "Browser-test-only-947!";
const dir = process.env.PRINTS_DIR;
const TELAS = [
 ["dashboard", "Painel", "Painel administrativo"], ["clients", "Clientes", "Clientes"], ["subscriptions", "Assinaturas", "Assinaturas"], ["reports", "Relatórios", "Relatórios"],
 ["trials", "Testes grátis", "Testes grátis"], ["plans", "Planos", "Planos"], ["coupons", "Cupons", "Cupons"], ["analytics", "Uso do app", "Uso do app"],
 ["communication", "Comunicação", "Comunicação"], ["support", "Suporte", "Suporte"], ["features", "Recursos", "Recursos"], ["audit", "Auditoria", "Auditoria"],
 ["status", "Status do sistema", "Status do sistema"], ["settings", "Configurações", "Configurações"],
];
async function entrar(page, info) {
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const gate = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), panel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await gate.or(panel).first().waitFor();
 if (await gate.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(password); await page.getByRole("button", { name: "Confirmar e entrar", exact: true }).click(); }
 await expect(panel).toBeVisible();
}
async function ir(page, info, chave, nome) {
 if (info.project.name === "mobile") {
  const barra = page.locator(".admin-mobile-nav");
  if (["dashboard", "clients", "subscriptions", "reports"].includes(chave)) await barra.getByRole("button", { name: nome, exact: true }).click();
  else { await barra.getByRole("button", { name: "Mais", exact: true }).click(); await page.locator(".admin-more-menu").getByRole("button", { name: nome, exact: true }).click(); }
 } else await page.locator(".admin-sidebar nav").getByRole("button", { name: nome, exact: true }).click();
}
async function print(page, info, n, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${String(n).padStart(2, "0")}-${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replaceAll(" ", "-")}.png`, fullPage: true });
}
test("Administração: 14 telas no visual claro, sem rolagem lateral e com navegação do celular e do PC", async ({ page }, info) => {
 test.setTimeout(240000);
 await entrar(page, info);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 const mobile = info.project.name === "mobile";
 if (mobile) {
  const nomes = await page.locator(".admin-mobile-nav button").allInnerTexts();
  expect(nomes.map((t) => t.trim())).toEqual(["Painel", "Clientes", "Assinaturas", "Relatórios", "Mais"]);
  await expect(page.locator(".admin-mobile-nav")).toBeVisible();
 } else {
  const itens = await page.locator(".admin-sidebar nav button").allInnerTexts();
  expect(itens.map((t) => t.trim())).toHaveLength(14);
  expect(await page.locator(".admin-sidebar").evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
 }
 let n = 0;
 for (const [chave, nome, titulo] of TELAS) {
  n++;
  await ir(page, info, chave, nome);
  await expect(page.getByRole("heading", { name: titulo, exact: true }).first()).toBeVisible();
  await expect(page.locator(".admin-kicker")).toHaveCount(0);
  // fundo claro azulado (Modelo 2B) e cartões de lista brancos
  const fundo = await page.locator("main.admin-shell").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(fundo).toBe("rgb(237, 241, 250)");
  const lum = (c) => { const m = c.match(/\d+/g).map(Number); return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]); };
  const cartao = page.locator(".admin-card").first();
  if (await cartao.count()) expect(lum(await cartao.evaluate((el) => getComputedStyle(el).backgroundColor))).toBeGreaterThan(240);
  // nada passa da largura da tela
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await print(page, info, n, nome);
 }
});
test("Administração: Lançamentos igual no Painel e no Status; assinantes batem; Assinaturas com cliente e datas rotuladas", async ({ page }, info) => {
 test.setTimeout(120000);
 await entrar(page, info);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 const boot = await (await page.request.get(api + "/api/admin/bootstrap")).json();
 const s = boot.stats;
 const cartao = (nome) => page.locator(`[data-num="${nome}"] strong`).first();
 await expect(cartao("LANÇAMENTOS")).toHaveText(String(s.transactions));
 await expect(cartao("PAGANDO")).toHaveText(String(s.subscriptionsActive));
 await expect(cartao("PLANOS ATIVOS")).toHaveText(String(s.subscriptionsActive + s.trials));
 await expect(page.getByText("Sem integração", { exact: true }).first()).toBeVisible();
 await ir(page, info, "status", "Status do sistema");
 await expect(cartao("LANÇAMENTOS")).toHaveText(String(s.transactions));
 await expect(cartao("USUÁRIOS")).toHaveText(String(s.users));
 await expect(cartao("REGISTROS DE AUDITORIA")).toHaveText(String(s.auditRecords));
 await ir(page, info, "reports", "Relatórios");
 await expect(cartao("PAGANDO")).toHaveText(String(s.subscriptionsActive));
 await expect(cartao("PLANOS ATIVOS")).toHaveText(String(s.subscriptionsActive + s.trials));
 await ir(page, info, "subscriptions", "Assinaturas");
 await expect(page.getByText("Data de início", { exact: true })).toBeVisible();
 await expect(page.getByText("Data de término", { exact: true })).toBeVisible();
 const texto = await page.locator("main.admin-shell").innerText();
 for (const cru of ["PLANCODE", "planCode", "ORIGIN", "origin", "startsAt"]) expect(texto).not.toContain(cru);
 if (boot.subscriptions.length) {
  expect(boot.subscriptions[0].userId?.name).toBeTruthy();
  await expect(page.locator(".subs-lista > .ad-linha").first()).toContainText(boot.subscriptions[0].userId.name);
 }
});

test("Administração: legibilidade em Planos, Comunicação, Recursos e Status; backup em português", async ({ page }, info) => {
 test.setTimeout(120000);
 await entrar(page, info);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 const lum = (c) => { const m = c.match(/\d+/g).map(Number); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]; };
 const cor = (loc, prop = "color") => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
 // Planos: preço, descrição e recursos escuros sobre o cartão branco
 await ir(page, info, "plans", "Planos");
 const plano = page.locator(".admin-plan").first();
 await expect(plano).toBeVisible();
 for (const alvo of [plano.locator("strong"), plano.locator("li").first()]) expect(lum(await cor(alvo))).toBeLessThan(110);
 // Preços novos: o banco do teste nasce com 29,90 e 59,90 e a migração troca ao subir o servidor
 for (const [nome, preco] of [["Plus", /^R\$\s9,90\s*\/mês$/], ["Premium", /^R\$\s19,90\s*\/mês$/]]) {
  const cartao = page.locator(".admin-plan").filter({ has: page.getByRole("heading", { name: nome, exact: true }) });
  await expect(cartao.locator("strong")).toHaveText(preco);
 }
 await expect(page.locator(".plan-grid")).not.toContainText(/29,90|59,90/);
 if (dir) await page.screenshot({ path: `${dir}/planos-${info.project.name === "mobile" ? "celular" : "pc"}.png`, fullPage: true });
 // campos: fundo claro e texto escuro em todas as telas com formulário
 for (const [chave, nome] of [["communication", "Comunicação"], ["features", "Recursos"], ["plans", "Planos"], ["coupons", "Cupons"], ["settings", "Configurações"]]) {
  await ir(page, info, chave, nome);
  await page.waitForTimeout(400);
  const campos = page.locator("main.admin-shell input:not([type=checkbox]):not([type=radio]):visible, main.admin-shell textarea:visible, main.admin-shell select:visible");
  const total = await campos.count();
  for (let i = 0; i < total; i++) {
   const c = campos.nth(i);
   expect(lum(await cor(c, "backgroundColor")), `${nome} campo ${i} fundo`).toBeGreaterThan(200);
   expect(lum(await cor(c)), `${nome} campo ${i} texto`).toBeLessThan(110);
  }
 }
 // Status do sistema: nenhum texto cortado nem partido no meio da palavra
 await ir(page, info, "status", "Status do sistema");
 await expect(page.locator(".system-grid .admin-stat").first()).toBeVisible();
 const cartoes = page.locator(".system-grid .admin-stat");
 for (let i = 0; i < await cartoes.count(); i++) {
  const c = cartoes.nth(i);
  const r = await c.evaluate((el) => [...el.querySelectorAll("small,strong")].map((n) => ({ t: n.textContent, cortado: n.scrollWidth > n.clientWidth + 1, linhas: (() => { const g = document.createRange(); g.selectNodeContents(n); return new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size; })() })));
  for (const x of r) expect(x.cortado, `${x.t} cortado`).toBe(false);
  const rotulo = r[0];
  if (rotulo.t === "AUTENTICAÇÃO") expect(rotulo.linhas).toBe(1);
 }
 await expect(page.getByText("Conectado", { exact: true })).toBeVisible();
 // Configurações: backup em português
 await ir(page, info, "settings", "Configurações");
 for (const t of ["Exportar clientes", "Exportar planos", "Exportar assinaturas", "Exportar cupons", "Exportar auditoria", "Exportar configurações"]) await expect(page.getByRole("button", { name: t, exact: true })).toBeVisible();
 for (const t of ["users", "plans", "subscriptions", "coupons", "audit", "config"]) await expect(page.getByRole("button", { name: `Exportar ${t}`, exact: true })).toHaveCount(0);
});
