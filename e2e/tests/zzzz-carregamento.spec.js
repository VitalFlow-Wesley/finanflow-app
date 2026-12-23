import { test, expect } from "@playwright/test";
import { actor, useActor, call, base } from "../financial-fixtures.js";
import fs from "node:fs";
// Regra: carrega rápido = nada; passou de 1 s = esqueleto (formato conhecido) ou spinner (resultado só depois); nunca tela errada.
const dir = process.env.PRINTS_DIR;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
const vigia = () => {
 window.__cg = { montagens: 0, primeira: 0, linha: [] };
 let tinha = false;
 const olhar = () => {
  const tem = Boolean(document.querySelector(".cg-raiz, .cg-spin"));
  if (tem && !tinha) window.__cg.montagens += 1;
  tinha = tem;
  if (document.querySelector(".first-account-card")) window.__cg.primeira += 1;
 };
 new MutationObserver(olhar).observe(document, { childList: true, subtree: true });
 const laco = () => { olhar(); requestAnimationFrame(laco); };
 requestAnimationFrame(laco);
};
const fecha = (page) => page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
// A carga inicial é da abertura (zzzz-abertura.spec.js); o esqueleto aparece ao entrar pela tela de login.
const entra = async (page, info) => {
 await page.goto("/");
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.user@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill("Browser-test-only-947!");
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 await expect(page.locator(".boot-loading")).toBeVisible({ timeout: 10000 });
};
const semTela = (page) => page.evaluate(() => ({ cap: Boolean(document.querySelector(".boot-loading")), saldo: Boolean(document.querySelector(".saldo-value, .home-balance, .balance-card")) }));

test("carrega rápido: nenhum esqueleto nem spinner aparece", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "accounts"));
 await page.addInitScript(vigia);
 await fecha(page);
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
 await page.waitForTimeout(1500);
 expect(await page.evaluate(() => window.__cg.montagens), "carregamento visível numa carga rápida").toBe(0);
});

test("carrega devagar: capa neutra na hora, esqueleto do Início só depois de 1 s, uma vez só, e some ao chegar", async ({ page }, info) => {
 test.setTimeout(90000);
 await page.addInitScript(vigia);
 await fecha(page);
 await page.route(/\/api\/spaces(\/|$|\?)/, async (rota) => { await espera(3200); await rota.continue(); });
 await entra(page, info);
 await page.waitForTimeout(300);
 let e = await semTela(page);
 expect(e.cap, "capa neutra enquanto espera").toBe(true);
 expect(await page.locator(".cg-raiz, .cg-spin").count(), "nada aparece antes de 1 s").toBe(0);
 await expect(page.locator(".cg-raiz")).toBeVisible({ timeout: 4000 });
 await expect(page.getByRole("status").filter({ hasText: "Carregando o início" })).toHaveCount(1);
 await expect(page.locator(".cg-saldo")).toBeVisible();
 expect(await page.locator(".cg-raiz .cg-b[aria-hidden], .cg-raiz [aria-hidden=true]").count()).toBeGreaterThan(3);
 await shot(page, info, "esqueleto-inicio");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
 await expect(page.locator(".cg-raiz")).toHaveCount(0);
 const v = await page.evaluate(() => window.__cg);
 expect(v.montagens, "esqueleto montou uma vez só (sem piscar de volta)").toBe(1);
 expect(v.primeira, "card Crie sua primeira conta").toBe(0);
});

test("movimento reduzido: esqueleto e spinner ficam parados", async ({ page }, info) => {
 test.setTimeout(60000);
 await page.emulateMedia({ reducedMotion: "reduce" });
 await fecha(page);
 await page.route(/\/api\/spaces(\/|$|\?)/, async (rota) => { await espera(2600); await rota.continue(); });
 await entra(page, info);
 await expect(page.locator(".cg-raiz")).toBeVisible({ timeout: 4000 });
 expect(await page.locator(".cg-b").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

test("login devagar: spinner no botão só depois de 1 s; rápido não mostra", async ({ page }, info) => {
 test.setTimeout(60000);
 await page.addInitScript(vigia);
 let lento = true;
 await page.route("**/api/auth/login", async (rota) => { if (lento) await espera(2600); await rota.continue(); });
 await page.goto("/");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.user@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill("Browser-test-only-947!");
 const botao = page.getByRole("button", { name: "Entrar", exact: true });
 await botao.click();
 const spin = page.locator("button.ent-enter .cg-mini");
 await expect(spin).toHaveCount(1);
 await page.waitForTimeout(400);
 expect(await spin.evaluate((el) => getComputedStyle(el).opacity), "spinner escondido nos primeiros instantes").toBe("0");
 await expect(async () => { expect(await spin.evaluate((el) => getComputedStyle(el).opacity)).toBe("1"); }).toPass({ timeout: 3000 });
 await shot(page, info, "spinner-login");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
});

test("troca Individual/Casal lenta: capa na hora, spinner só depois de 1 s, nunca a tela errada", async ({ browser, page, context }, info) => {
 test.setTimeout(150000);
 const a = await actor(info.project.name, "accounts"), b = await actor(info.project.name, "partnerB");
 await useActor(context, a);
 const ctxB = await browser.newContext({ baseURL: base }); await useActor(ctxB, b);
 const casal = async (req) => ((await call(req, "/api/spaces")).body.spaces || []).find((s) => s.type === "couple");
 const limpar = async (req) => { const c = await casal(req); if (c) await call(req, `/api/spaces/${c._id}/members/me`, undefined, "DELETE"); };
 try {
  await limpar(page.request); await limpar(ctxB.request);
  const conv = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" });
  expect(conv.status).toBe(201);
  expect((await call(ctxB.request, `/api/invites/${conv.body.invite.code}/accept`, {})).status).toBe(200);
  await page.addInitScript(vigia);
  await fecha(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
  let lento = false;
  await page.route(/\/api\/spaces\/[^/]+\/(accounts|transactions|summary|category-limits)/, async (rota) => { if (lento) await espera(2600); await rota.continue(); });
  lento = true;
  await page.evaluate(() => { window.__cg.montagens = 0; });
  const trocar = async (nome) => {
   await expect(async () => {
    const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
    if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
    await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click({ timeout: 3000 });
    await page.getByRole("menuitemradio", { name: new RegExp(`^${nome}`) }).click({ timeout: 3000 });
   }).toPass({ timeout: 30000 });
  };
  await trocar("Casal");
  // na hora: capa opaca por cima de tudo, sem spinner ainda
  await expect(page.locator(".boot-cover")).toBeVisible({ timeout: 3000 });
  expect(await page.locator(".boot-cover").evaluate((el) => { const c = getComputedStyle(el).backgroundColor; return c !== "rgba(0, 0, 0, 0)" && c !== "transparent"; }), "capa opaca").toBe(true);
  expect(await page.locator(".cg-spin").count(), "sem spinner antes de 1 s").toBe(0);
  await expect(page.locator(".boot-cover .cg-spin")).toBeVisible({ timeout: 4000 });
  await shot(page, info, "spinner-troca-de-modo");
  await expect(page.locator(".boot-cover")).toHaveCount(0, { timeout: 15000 });
  lento = false;
  await trocar("Individual");
  await expect(page.locator(".boot-cover")).toHaveCount(0, { timeout: 15000 });
  const v = await page.evaluate(() => window.__cg);
  expect(v.primeira, "card Crie sua primeira conta apareceu ao trocar de modo").toBe(0);
  expect(v.montagens, "spinner montou uma vez só na troca lenta").toBeLessThanOrEqual(1);
  await expect(page.getByRole("dialog", { name: "Criar sua primeira conta" })).toHaveCount(0);
 } finally {
  await limpar(page.request).catch(() => {}); await limpar(ctxB.request).catch(() => {});
  await ctxB.close();
 }
});

test("Administração devagar: esqueleto com pessoas de foto redonda depois de 1 s", async ({ page }, info) => {
 test.setTimeout(90000);
 const senha = "Browser-test-only-947!";
 let lento = false;
 await page.route(/\/api\/admin\/bootstrap/, async (rota) => { if (lento) await espera(2800); await rota.continue(); });
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(senha);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const porta = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), painel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await porta.or(painel).first().waitFor();
 lento = true;
 if (await porta.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(senha); await page.getByRole("button", { name: "Confirmar e entrar", exact: true }).click(); }
 await expect(page.locator(".cg-admin")).toBeVisible({ timeout: 6000 });
 expect(await page.locator(".cg-pessoa").count()).toBeGreaterThanOrEqual(3);
 await shot(page, info, "esqueleto-administracao");
 await expect(painel).toBeVisible({ timeout: 20000 });
 await expect(page.locator(".cg-admin")).toHaveCount(0);
});
