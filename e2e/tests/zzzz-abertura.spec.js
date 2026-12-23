import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import fs from "node:fs";
// Abertura Versão A: cobre todo o carregamento inicial, sem rodinha nem esqueleto, e sai quando há tela de verdade.
const dir = process.env.PRINTS_DIR;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const atrasa = (page, rota, ms) => page.route(rota, async (r) => { await espera(ms); await r.continue(); });
const vigia = () => {
 window.__ab = { giros: 0, vazios: 0 };
 const laco = () => {
  if (document.querySelector(".cg-raiz, .cg-spin")) window.__ab.giros += 1;
  if (document.querySelector(".boot-loading") && !document.querySelector("#abertura:not(.ab-sai)")) window.__ab.vazios += 1;
  requestAnimationFrame(laco);
 };
 requestAnimationFrame(laco);
};
const medidas = (page) => page.evaluate(() => window.__ab);

test("abertura: sessão lenta fica na abertura, avisa depois de 6 s e sai direto na entrada", async ({ page }) => {
 test.setTimeout(60000);
 await page.addInitScript(vigia);
 await atrasa(page, "**/api/me", 8000);
 await page.goto("/");
 const tela = page.locator("#abertura");
 await expect(tela.getByRole("img", { name: "FinanFlow" })).toBeVisible();
 expect(await tela.locator("img").evaluate(async (i) => { await i.decode(); return i.naturalWidth; })).toBe(1040);
 await expect(tela.getByText("Preparando suas finanças…")).toBeVisible();
 await expect(tela.getByText("Quase lá, acordando o servidor…")).toBeVisible({ timeout: 7500 });
 await expect(tela).toHaveCount(0, { timeout: 15000 });
 await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
 expect(await medidas(page)).toEqual({ giros: 0, vazios: 0 });
});

test("abertura: já logado, espera os dados e sai direto no Início", async ({ page, context }, info) => {
 test.setTimeout(60000);
 await useActor(context, await actor(info.project.name, "accounts"));
 await page.addInitScript(vigia);
 await atrasa(page, /\/api\/spaces(\/|$|\?)/, 1500);
 await page.goto("/");
 await expect(page.locator("#abertura")).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 20000 });
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
 expect(await medidas(page)).toEqual({ giros: 0, vazios: 0 });
});

test("abertura: movimento reduzido mostra a tela pronta e parada", async ({ page }) => {
 await page.emulateMedia({ reducedMotion: "reduce" });
 await atrasa(page, "**/api/me", 2500);
 await page.goto("/");
 await expect(page.locator("#abertura .ab-texto")).toBeVisible();
 expect(await page.evaluate(() => document.querySelector("#abertura").getAnimations({ subtree: true }).length)).toBe(0);
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
});

test("abertura: logo e texto cabem na tela e não encostam nas ondas", async ({ page }, info) => {
 test.setTimeout(60000);
 await page.emulateMedia({ reducedMotion: "reduce" });
 await atrasa(page, "**/api/me", 4000);
 for (const [largura, altura] of info.project.name === "mobile" ? [[390, 844], [360, 640], [320, 568]] : [[1280, 800], [1920, 1080], [1024, 600]]) {
  await page.setViewportSize({ width: largura, height: altura });
  await page.goto("/");
  const r = await page.evaluate(() => {
   const c = (s) => document.querySelector(s).getBoundingClientRect();
   return { logo: c(".ab-logo"), barra: c(".ab-barra"), texto: c(".ab-texto"), onda: c(".ab-o1") };
  });
  const nome = `${largura}x${altura}`;
  expect(r.logo.left, nome).toBeGreaterThanOrEqual(0);
  expect(r.logo.right, nome).toBeLessThanOrEqual(largura);
  expect(r.logo.bottom, nome).toBeLessThan(r.barra.top);
  expect(r.texto.bottom, nome).toBeLessThanOrEqual(r.onda.top + altura * 0.05);
 }
});

test("prints da abertura", async ({ page }, info) => {
 test.skip(!dir, "só com PRINTS_DIR");
 fs.mkdirSync(dir, { recursive: true });
 const cel = info.project.name === "mobile";
 await page.setViewportSize(cel ? { width: 390, height: 844 } : { width: 1280, height: 800 });
 await atrasa(page, "**/api/me", 9000);
 await page.goto("/", { waitUntil: "commit" });
 await page.locator("#abertura img").waitFor();
 for (const [nome, ms] of [["1-entrada", 650], ["2-pronta", 2600], ["3-servidor-acordando", 6800]]) {
  await page.waitForFunction((t) => performance.now() - (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 1e9) >= t, ms);
  await page.screenshot({ path: `${dir}/${cel ? "celular-390" : "pc-1280"}-${nome}.png` });
 }
});
