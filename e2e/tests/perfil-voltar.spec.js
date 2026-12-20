import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import fs from "node:fs";
// Perfil: a seta de voltar fica no mesmo lugar das outras telas e leva às Configurações (prints só com PRINTS_DIR).
const dir = process.env.PRINTS_DIR;
test("Perfil tem a seta de voltar e ela leva às Configurações", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "finance"));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await expect(async () => {
  const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
  if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: "Perfil", exact: true }).click({ timeout: 3000 });
  await expect(page.getByRole("heading", { name: "Perfil", exact: true })).toBeVisible({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
 const voltarPerfil = page.getByRole("button", { name: "Voltar", exact: true });
 await expect(voltarPerfil).toBeVisible();
 await page.waitForTimeout(700);
 const posPerfil = await voltarPerfil.boundingBox();
 // Mesma posição e tamanho da seta da tela Segurança.
 await page.getByRole("button", { name: /^Senha e biometria/ }).click();
 await page.waitForTimeout(700);
 const posSeguranca = await page.getByRole("button", { name: "Voltar", exact: true }).boundingBox();
 await page.getByRole("button", { name: "Voltar", exact: true }).click();
 expect(Math.abs(posPerfil.x - posSeguranca.x)).toBeLessThan(2);
 expect(Math.abs(posPerfil.width - posSeguranca.width)).toBeLessThan(1);
 if (dir) {
  fs.mkdirSync(dir, { recursive: true });
  const largura = page.viewportSize().width, original = page.viewportSize().height;
  const altura = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
  await page.setViewportSize({ width: largura, height: Math.max(original, altura) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-perfil-voltar.png` });
  await page.setViewportSize({ width: largura, height: original });
 }
 await page.getByRole("button", { name: "Voltar", exact: true }).click();
 await expect(page.getByRole("button", { name: /^Modo casal/ })).toBeVisible();
 await expect(page.getByRole("heading", { name: "Configurações", exact: true })).toBeVisible();
});
