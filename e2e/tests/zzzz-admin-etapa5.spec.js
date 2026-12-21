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
  await expect(page.locator(".admin-kicker")).toContainText(`${n} DE 14`);
  // fundo claro e cartões brancos
  const fundo = await page.locator("main.admin-shell").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(fundo).toBe("rgb(245, 239, 224)");
  const lum = (c) => { const m = c.match(/\d+/g).map(Number); return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]); };
  const cartao = page.locator(".admin-card, .admin-stat").first();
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
 const cartao = (nome) => page.locator(".admin-stat").filter({ has: page.locator("small", { hasText: new RegExp(`^${nome}$`) }) }).locator("strong");
 await expect(cartao("LANÇAMENTOS")).toHaveText(String(s.transactions));
 await expect(cartao("ASSINANTES PAGANDO")).toHaveText(String(s.subscriptionsActive));
 await expect(cartao("PLANOS ATIVOS")).toHaveText(String(s.subscriptionsActive + s.trials));
 await expect(page.getByText("Sem integração", { exact: true }).first()).toBeVisible();
 await ir(page, info, "status", "Status do sistema");
 await expect(cartao("LANÇAMENTOS")).toHaveText(String(s.transactions));
 await expect(cartao("USUÁRIOS")).toHaveText(String(s.users));
 await expect(cartao("REGISTROS DE AUDITORIA")).toHaveText(String(s.auditRecords));
 await ir(page, info, "reports", "Relatórios");
 await expect(cartao("ASSINANTES PAGANDO")).toHaveText(String(s.subscriptionsActive));
 await expect(cartao("PLANOS ATIVOS")).toHaveText(String(s.subscriptionsActive + s.trials));
 await ir(page, info, "subscriptions", "Assinaturas");
 await expect(page.getByText("Data de início", { exact: true })).toBeVisible();
 await expect(page.getByText("Data de término", { exact: true })).toBeVisible();
 const texto = await page.locator("main.admin-shell").innerText();
 for (const cru of ["PLANCODE", "planCode", "ORIGIN", "origin", "startsAt"]) expect(texto).not.toContain(cru);
 if (boot.subscriptions.length) {
  expect(boot.subscriptions[0].userId?.name).toBeTruthy();
  await expect(page.locator(".subs-table > div:not(.thead)").first()).toContainText(boot.subscriptions[0].userId.name);
 }
});
