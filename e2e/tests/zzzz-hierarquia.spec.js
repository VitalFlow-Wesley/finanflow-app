import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor } from "../financial-fixtures.js";
// Hierarquia visual: só 4 tamanhos de letra na tela (12, 16, 20 e 32) e nada passando da borda.
const dir = process.env.PRINTS_DIR;
const medir = (page) => page.evaluate(() => {
 const tamanhos = new Set();
 for (const el of document.querySelectorAll("body *")) {
  if (el.closest("svg,script,style,option") || !el.getClientRects().length) continue; // letra de gráfico acompanha a escala do desenho
  if ([...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.matches("select,textarea,input:not([type=checkbox]):not([type=radio]):not([type=file])")) tamanhos.add(getComputedStyle(el).fontSize);
 }
 return { fora: [...tamanhos].filter((t) => !["12px", "16px", "20px", "32px"].includes(t)), sobra: document.documentElement.scrollWidth - innerWidth };
});
async function conferir(page, info, nome) {
 await page.waitForTimeout(500);
 expect(await medir(page), nome).toEqual({ fora: [], sobra: 0 });
 if (dir) { fs.mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` }); }
}
test("só 4 tamanhos de letra nas telas principais, sem rolagem lateral", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "voice"));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
 const barra = page.getByRole("navigation", { name: "Navegação principal" });
 for (const nome of ["Início", "Lançamentos", "Contas", "Configurações"]) {
  await (info.project.name === "mobile" ? barra : page.locator(".sidebar-nav")).getByRole("button", { name: nome, exact: true }).click();
  await conferir(page, info, nome.normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase());
 }
});
