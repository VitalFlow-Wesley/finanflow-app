import { test, expect } from "@playwright/test";
import { actor, useActor, call, base } from "../financial-fixtures.js";
import fs from "node:fs";
// Trocar casal <-> individual nunca mostra o card "Crie sua primeira conta" para quem já tem conta.
const dir = process.env.PRINTS_DIR;
const temCasal = async (req) => ((await call(req, "/api/spaces")).body.spaces || []).find((s) => s.type === "couple");
async function limpar(req) { const c = await temCasal(req); if (c) await call(req, `/api/spaces/${c._id}/members/me`, undefined, "DELETE"); }
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
async function trocar(page, nome) {
 await expect(async () => {
  const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
  if (await lembrete.isVisible().catch(() => false)) await lembrete.click({ timeout: 2000 }).catch(() => undefined); // o vigia da página pode fechar antes
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click({ timeout: 3000 });
  await page.getByRole("menuitemradio", { name: new RegExp(`^${nome}`) }).click({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}

test("trocar de modo (casal e individual) não pisca a tela de criar conta", async ({ browser, page, context }, info) => {
 test.setTimeout(150000);
 const a = await actor(info.project.name, "accounts"), b = await actor(info.project.name, "partnerB");
 await useActor(context, a);
 const ctxB = await browser.newContext({ baseURL: base }); await useActor(ctxB, b);
 try {
  await limpar(page.request); await limpar(ctxB.request);
  const conv = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" });
  expect(conv.status).toBe(201);
  expect((await call(ctxB.request, `/api/invites/${conv.body.invite.code}/accept`, {})).status).toBe(200);
  // Vigia: qualquer quadro em que o card de primeira conta exista no DOM conta como piscada.
  await page.addInitScript(() => {
   window.__piscou = 0;
   const olhar = () => { if (document.querySelector(".first-account-card")) window.__piscou += 1; };
   new MutationObserver(olhar).observe(document, { childList: true, subtree: true });
   const laco = () => { olhar(); requestAnimationFrame(laco); };
   requestAnimationFrame(laco);
  });
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
  expect(await page.evaluate(() => window.__piscou), "carga inicial").toBe(0);

  for (let volta = 0; volta < 3; volta += 1) {
   await trocar(page, "Casal");
   await expect(page.getByRole("menuitemradio", { name: /^Casal/ })).toHaveCount(0);
   await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
   await expect(page.getByRole("menuitemradio", { name: /^Casal/ })).toHaveAttribute("aria-checked", "true");
   await page.keyboard.press("Escape");
   if (volta === 0) await shot(page, info, "modo-casal");
   await trocar(page, "Individual");
   await expect(page.locator(".boot-cover")).toHaveCount(0, { timeout: 10000 });
   await page.waitForTimeout(500);
   if (volta === 0) await shot(page, info, "modo-individual");
  }
  expect(await page.evaluate(() => window.__piscou), "card Crie sua primeira conta apareceu ao trocar de modo").toBe(0);
  await expect(page.getByRole("dialog", { name: "Criar sua primeira conta" })).toHaveCount(0);
 } finally {
  await limpar(page.request).catch(() => {}); await limpar(ctxB.request).catch(() => {});
  await ctxB.close();
 }
});
