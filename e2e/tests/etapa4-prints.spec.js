import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import fs from "node:fs";
// Etapa 4: Configurações, Perfil, Espaço do casal e Assistente nas duas larguras (prints só com PRINTS_DIR).
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(700);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png`, fullPage: true });
}
async function abrirMenu(page, item) {
 await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
 await page.getByRole("menuitem", { name: item, exact: true }).click();
}
test("Configurações e Perfil: telas novas", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "finance"));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await abrirMenu(page, "Configurações");
 await expect(page.getByRole("button", { name: /^Modo casal/ })).toBeVisible();
 await expect(page.getByRole("button", { name: /^Tour/ })).toBeVisible();
 await shot(page, info, "1-configuracoes");
 for (const [linha, nome] of [["Segurança", "2-seguranca"], ["Proteção financeira", "3-protecao"], ["Aplicativo", "4-aplicativo"], ["Histórico", "5-historico"], ["Dados e conta", "6-dados"], ["Suporte", "7-suporte"]]) {
  await page.getByRole("button", { name: new RegExp(`^${linha}`) }).click();
  await shot(page, info, nome);
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
 }
 await abrirMenu(page, "Perfil");
 await expect(page.getByRole("button", { name: "Editar perfil", exact: true })).toBeVisible();
 await expect(page.getByRole("button", { name: "Sair da conta" }).first()).toBeVisible();
 await expect(page.getByRole("button", { name: /Mostrar/ })).toBeVisible();
 await shot(page, info, "8-perfil");
 await page.getByRole("button", { name: "Editar perfil", exact: true }).click();
 await shot(page, info, "9-editar-perfil");
 await page.getByRole("button", { name: "Voltar", exact: true }).click();
 await page.getByRole("button", { name: /^Notificações/ }).click();
 await shot(page, info, "10-notificacoes");
});
test("Espaço do casal: sem espaço e com convite", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "finance"));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await abrirMenu(page, "Configurações");
 await page.getByRole("button", { name: /^Modo casal/ }).click();
 await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible();
 await shot(page, info, "11-casal-sem-espaco");
});
test("Assistente: consentimento e conversa", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "finance"));
 let aceito = false;
 await page.route("**/api/platform/features", (r) => r.fulfill({ json: { features: { assistente: true } } }));
 await page.route("**/api/assistant/status", (r) => r.fulfill({ json: { available: true, consent: { accepted: aceito, text: "O assistente lê seus lançamentos para responder.\nVocê pode revogar quando quiser." } } }));
 await page.route("**/api/assistant/consent", (r) => { aceito = true; return r.fulfill({ json: { consent: { accepted: true } } }); });
 await page.route("**/api/spaces/*/assistant/messages", (r) => r.fulfill({ json: { reply: "Você gastou menos com Alimentação este mês. Que tal reservar a diferença para a sua meta?" } }));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 if (info.project.name === "mobile") await page.locator(".home-actionrow").getByRole("button", { name: "Assistente", exact: true }).click();
 else await page.getByRole("button", { name: "Assistente", exact: true }).first().click();
 await shot(page, info, "12-assistente-aceite");
 await page.getByRole("button", { name: "Li e aceito", exact: true }).click();
 await expect(page.getByRole("textbox")).toBeVisible();
 await shot(page, info, "13-assistente-vazio");
 await page.getByRole("textbox").fill("Como estão meus gastos?");
 await page.getByRole("button", { name: /Enviar/ }).click();
 await expect(page.getByText(/Você gastou menos/)).toBeVisible();
 await shot(page, info, "14-assistente-conversa");
});
