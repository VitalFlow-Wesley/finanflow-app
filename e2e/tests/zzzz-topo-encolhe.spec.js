import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import fs from "node:fs";
// Topo do celular: normal e preenchido no início da tela; ao rolar encolhe e fica transparente, sem tampar o conteúdo;
// volta ao normal no início. No PC a barra lateral não muda. Com "reduzir movimento" o estado muda, mas sem transição.
const password = "Browser-test-only-947!";
const dir = process.env.PRINTS_DIR;
async function print(page, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(600);
 await page.screenshot({ path: `${dir}/${nome}.png` });
}
const alpha = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length > 3 ? m[3] : 1; };
const topo = (page, sel) => page.locator(sel).evaluate((el) => {
 const c = getComputedStyle(el), r = el.getBoundingClientRect();
 return { h: Math.round(r.height), w: Math.round(r.width), bg: c.backgroundColor, bgi: c.backgroundImage, shadow: c.boxShadow, dur: c.transitionDuration, pos: c.position };
});
const rolar = async (page, y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(500); };
const noInicio = (t) => { expect(t.h).toBeGreaterThanOrEqual(60); expect(alpha(t.bg) > 0.9 || t.bgi !== "none").toBe(true); };
const rolando = (t) => { expect(t.h).toBeLessThanOrEqual(56); expect(alpha(t.bg)).toBe(0); expect(t.bgi).toBe("none"); expect(t.shadow).toBe("none"); };

async function prepararApp(page, context, info) {
 const a = await actor(info.project.name, "accounts");
 await useActor(context, a);
 await page.goto("/");
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.evaluate((el) => el.click()); });
 await expect(page.locator(".sidebar")).toBeVisible();
}
test("topo do app: normal no início, encolhe e fica transparente ao rolar, volta ao normal (Início e Configurações)", async ({ page, context }, info) => {
 test.skip(info.project.name !== "mobile", "o topo fixo existe no celular");
 test.setTimeout(120000);
 await prepararApp(page, context, info);
 for (const [tela, nome] of [["Início", "inicio"], ["Configurações", "configuracoes"]]) {
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: tela, exact: true }).click();
  await rolar(page, 0);
  await expect(page.locator("html")).not.toHaveClass(/ff-topo-mini/);
  const t0 = await topo(page, ".sidebar");
  noInicio(t0);
  await expect(page.locator(".sidebar .brand-icon")).toBeVisible();
  await print(page, `celular-${nome}-topo-no-inicio`);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(1100);
  await rolar(page, 520);
  await expect(page.locator("html")).toHaveClass(/ff-topo-mini/);
  const t1 = await topo(page, ".sidebar");
  rolando(t1);
  // logo e foto continuam; o texto sai; o conteúdo rolando não é coberto por uma faixa preenchida
  await expect(page.locator(".sidebar .brand-icon")).toBeVisible();
  await expect(page.locator(".sidebar .user-avatar").first()).toBeVisible();
  expect(parseFloat(await page.locator(".sidebar .brand > div:last-child").evaluate((el) => getComputedStyle(el).opacity))).toBe(0);
  await print(page, `celular-${nome}-topo-rolando`);
  await rolar(page, 0);
  await expect(page.locator("html")).not.toHaveClass(/ff-topo-mini/);
  noInicio(await topo(page, ".sidebar"));
  expect((await topo(page, ".sidebar")).dur).toContain("0.28s");
 }
});
test("topo do app com reduzir movimento: encolhe sem transição", async ({ page, context }, info) => {
 test.skip(info.project.name !== "mobile");
 test.setTimeout(90000);
 await page.emulateMedia({ reducedMotion: "reduce" });
 await prepararApp(page, context, info);
 await rolar(page, 520);
 await expect(page.locator("html")).toHaveClass(/ff-topo-mini/);
 const t = await topo(page, ".sidebar");
 rolando(t);
 expect(t.dur.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
});
test("PC: a barra lateral não muda ao rolar", async ({ page, context }, info) => {
 test.skip(info.project.name !== "desktop");
 test.setTimeout(90000);
 await prepararApp(page, context, info);
 const antes = await topo(page, ".sidebar");
 await rolar(page, 500);
 const depois = await topo(page, ".sidebar");
 expect(depois.h).toBe(antes.h); expect(depois.w).toBe(antes.w); expect(depois.bg).toBe(antes.bg);
 await expect(page.locator(".sidebar .brand > div:last-child")).toBeVisible();
});
test("topo da Administração (celular): normal, encolhe ao rolar e volta", async ({ page }, info) => {
 test.skip(info.project.name !== "mobile");
 test.setTimeout(120000);
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const gate = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), panel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await gate.or(panel).first().waitFor();
 if (await gate.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(password); await page.getByRole("button", { name: "Confirmar e entrar", exact: true }).click(); }
 await expect(panel).toBeVisible();
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.evaluate((el) => el.click()); });
 for (const [chave, nome] of [["dashboard", "painel"], ["clients", "clientes"]]) {
  await page.locator(".admin-mobile-nav").getByRole("button", { name: chave === "dashboard" ? "Painel" : "Clientes", exact: true }).click();
  await rolar(page, 0);
  const t0 = await topo(page, ".admin-mobile-header");
  expect(t0.pos).toBe("sticky"); noInicio(t0);
  await print(page, `celular-admin-${nome}-topo-no-inicio`);
  await rolar(page, 600);
  await expect(page.locator("html")).toHaveClass(/ff-topo-mini/);
  rolando(await topo(page, ".admin-mobile-header"));
  await print(page, `celular-admin-${nome}-topo-rolando`);
  await rolar(page, 0);
  noInicio(await topo(page, ".admin-mobile-header"));
 }
});
