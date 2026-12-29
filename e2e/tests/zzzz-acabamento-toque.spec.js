import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Acabamento: botão afunda na hora do toque, Salvar vira progresso e depois verde "Pronto", Receber verde e Pagar vermelho, formulário sobe como folha.
const dir = process.env.PRINTS_DIR;
const VERDE = "rgb(31, 168, 90)", VERMELHO = "rgb(217, 59, 48)";
const hoje = () => new Date().toLocaleDateString("en-CA");
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const celular = (info) => info.project.name === "mobile";
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.screenshot({ path: `${dir}/${celular(info) ? "celular" : "pc"}-${nome}.png` });
}
async function abrir(page, context, info, tipo = "finance") {
 await useActor(context, await actor(info.project.name, tipo));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
 await page.waitForTimeout(1800);
}
const menu = (page, nome) => page.getByRole("button", { name: nome, exact: true }).first().click();
const lento = (page, url, metodo, ms = 700) => page.route(url, async (rota) => { if (rota.request().method() === metodo) await espera(ms); await rota.continue(); });
const estilo = (alvo, prop) => alvo.evaluate((el, p) => getComputedStyle(el)[p], prop);
async function centro(alvo) { await alvo.scrollIntoViewIfNeeded(); const b = await alvo.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }

test("botão afunda no mesmo instante do toque e volta ao soltar", async ({ page, context }, info) => {
 await abrir(page, context, info);
 const botao = page.locator(".home-actionrow button").first();
 // mede no mesmo ciclo do pointerdown: não pode esperar transição nem servidor
 const medida = await botao.evaluate((el) => {
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, button: 0 }));
  const naHora = Number(getComputedStyle(el).scale);
  el.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, isPrimary: true }));
  return naHora;
 });
 expect(medida).toBeGreaterThan(0.9);
 expect(medida).toBeLessThan(0.98);
 await expect.poll(() => estilo(botao, "scale")).toBe("none");
 expect(await estilo(botao, "touchAction")).toBe("manipulation");
 await page.mouse.move(...await centro(botao)); await page.mouse.down();
 await shot(page, info, "1-botao-afundado");
 await page.mouse.move(2, 2); await page.mouse.up();
 // movimento reduzido: não encolhe, mas ainda responde (escurece)
 await page.emulateMedia({ reducedMotion: "reduce" });
 await page.mouse.move(...await centro(botao)); await page.mouse.down();
 expect(await estilo(botao, "scale")).toBe("none");
 expect(await estilo(botao, "filter")).toContain("brightness");
 await page.mouse.move(2, 2); await page.mouse.up();
});

test("Receber verde e Pagar vermelho; confirmar vira progresso, depois verde 'Pronto', e fecha", async ({ page, context }, info) => {
 const fixture = await actor(info.project.name, "finance");
 await useActor(context, fixture);
 await page.goto("/");
 for (const extra of [{ description: "Luz do toque" }, { description: "Freela do toque", type: "receita", category: "Salário" }])
  expect((await call(page.request, `/api/spaces/${fixture.spaceId}/transactions`, transaction({ amount: 12, date: hoje(), ...extra }))).status).toBeLessThan(300);
 await abrir(page, context, info);
 await menu(page, "Lançamentos");
 const luz = page.locator(".transaction-row", { hasText: "Luz do toque" }), freela = page.locator(".transaction-row", { hasText: "Freela do toque" });
 const pagar = luz.getByRole("button", { name: "Pagar", exact: true }), receber = freela.getByRole("button", { name: "Receber", exact: true });
 await expect(pagar).toHaveCSS("background-color", VERMELHO);
 await expect(receber).toHaveCSS("background-color", VERDE);
 await luz.scrollIntoViewIfNeeded();
 await shot(page, info, "2-pagar-receber");
 await lento(page, /\/transactions\/[^/]+\/status$/, "PATCH");
 for (const [linha, botao, nome] of [[luz, pagar, "Marcar pago"], [freela, receber, "Marcar recebido"]]) {
  await botao.click();
  const folha = page.getByRole("alertdialog");
  await folha.getByRole("button", { name: nome }).click();
  await expect(folha.locator('button[data-acao="working"]')).toBeVisible();
  if (nome === "Marcar pago") await shot(page, info, "3-pagar-progresso");
  const pronto = folha.locator('button[data-acao="done"]');
  await expect(pronto).toHaveText("✓ Pronto");
  await expect(pronto).toBeDisabled(); // não dá para confirmar duas vezes
  await expect(pronto).toHaveCSS("background-color", VERDE);
  if (nome === "Marcar pago") { await page.waitForTimeout(250); await shot(page, info, "4-pagar-pronto"); }
  await expect(folha).toHaveCount(0);
  await expect(linha.getByRole("button", { name: /^(Pagar|Receber)$/ })).toHaveCount(0);
 }
});

test("pagar com erro no servidor: fecha a folha, avisa e não mostra 'Pronto'", async ({ page, context }, info) => {
 const fixture = await actor(info.project.name, "finance");
 await useActor(context, fixture);
 await page.goto("/");
 const nome = "Gás do toque";
 await call(page.request, `/api/spaces/${fixture.spaceId}/transactions`, transaction({ description: nome, amount: 5, date: hoje() }));
 await abrir(page, context, info);
 await menu(page, "Lançamentos");
 await page.route(/\/transactions\/[^/]+\/status$/, (rota) => rota.fulfill({ status: 500, json: { message: "Falha de teste" } }));
 await page.evaluate(() => { window.__pronto = 0; new MutationObserver(() => { if (document.querySelector('[data-acao="done"]')) window.__pronto += 1; }).observe(document.body, { subtree: true, childList: true, attributes: true }); });
 const linha = page.locator(".transaction-row", { hasText: nome });
 await linha.getByRole("button", { name: "Pagar", exact: true }).click();
 await page.getByRole("alertdialog").getByRole("button", { name: "Marcar pago" }).click();
 await expect(page.getByRole("alertdialog")).toHaveCount(0);
 await expect(page.locator(".floating-message")).toBeVisible();
 expect(await page.evaluate(() => window.__pronto)).toBe(0);
 await expect(linha.getByRole("button", { name: "Pagar", exact: true })).toBeVisible();
});

test("formulário e confirmação sobem de baixo como folha no celular; reduzir movimento abre parado", async ({ page, context }, info) => {
 const fixture = await actor(info.project.name, "finance");
 await useActor(context, fixture);
 await page.goto("/");
 const nome = "Água do toque";
 await call(page.request, `/api/spaces/${fixture.spaceId}/transactions`, transaction({ description: nome, amount: 7, date: hoje() }));
 await abrir(page, context, info);
 // já baixado antes do primeiro toque: abrir não espera a rede
 await expect.poll(() => page.evaluate(() => performance.getEntriesByType("resource").some((r) => /FormScreen-[^/]+\.js/.test(r.name)))).toBe(true);
 await menu(page, "Lançamentos");
 const linha = page.locator(".transaction-row", { hasText: nome });
 await linha.getByRole("button", { name: "Pagar", exact: true }).click();
 const folha = page.locator(".confirmation-modal");
 await expect(folha).toBeVisible();
 if (celular(info)) {
  expect(await estilo(folha, "animationName")).toBe("ff-folha-sobe");
  await page.waitForTimeout(500);
  const b = await folha.boundingBox(), tela = page.viewportSize();
  expect(Math.abs(b.y + b.height - tela.height)).toBeLessThanOrEqual(1);
  expect(Math.round(b.width)).toBe(tela.width);
 } else expect(await estilo(folha, "animationName")).toBe("ff-cartao-surge");
 await page.waitForTimeout(400);
 await shot(page, info, "5-folha-confirmar");
 await folha.getByRole("button", { name: "Cancelar" }).click();
 await linha.getByRole("button", { name: "Editar", exact: true }).click();
 const tela = page.locator(".form-screen");
 await expect(tela).toBeVisible();
 expect(await estilo(tela, "animationName")).toBe(celular(info) ? "ff-folha-sobe" : "ff-cartao-surge");
 await page.waitForTimeout(500);
 await shot(page, info, "6-formulario-aberto");
 await lento(page, /\/transactions\/[^/]+$/, "PUT");
 await tela.getByRole("button", { name: "Salvar edição" }).click();
 await expect(tela.locator('button[data-acao="working"]')).toBeVisible();
 await page.waitForTimeout(200);
 await shot(page, info, "7-salvar-progresso");
 await expect(tela.locator('button[data-acao="done"]')).toHaveText("✓ Pronto");
 await expect(tela.locator('button[data-acao="done"]')).toHaveCSS("background-color", VERDE);
 await page.waitForTimeout(250);
 await shot(page, info, "8-salvar-pronto");
 await expect(tela).toHaveCount(0);
 await page.emulateMedia({ reducedMotion: "reduce" });
 await linha.getByRole("button", { name: "Pagar", exact: true }).click();
 expect(await estilo(folha, "animationName")).toBe("none");
 await folha.getByRole("button", { name: "Cancelar" }).click();
});

test("editar conta e transferir: progresso e depois verde 'Pronto' antes de fechar", async ({ page, context }, info) => {
 const fixture = await actor(info.project.name, "accounts");
 await useActor(context, fixture);
 await page.goto("/");
 await call(page.request, `/api/spaces/${fixture.spaceId}/accounts`, { name: "Reserva", balance: 0, kind: "corrente", bankCode: "" });
 await abrir(page, context, info, "accounts");
 await page.locator(".home-actionrow").getByRole("button", { name: /^Transferir/ }).click();
 await page.getByRole("button", { name: /Entre minhas contas|minhas contas/i }).click();
 const tela = page.locator(".transfer-screen");
 const valor = tela.getByLabel("Valor", { exact: true });
 await valor.click(); await valor.pressSequentially("100");
 await lento(page, /\/transfers$/, "POST");
 await tela.getByRole("button", { name: "Transferir", exact: true }).click();
 await expect(tela.locator('button[data-acao="working"]')).toBeVisible();
 const pronto = tela.locator('button[data-acao="done"]');
 await expect(pronto).toHaveText("✓ Pronto");
 await expect(pronto).toHaveCSS("background-color", VERDE);
 await expect(pronto).toBeDisabled();
 await page.waitForTimeout(250);
 await shot(page, info, "9-transferir-pronto");
 await expect(tela).toHaveCount(0);
 await menu(page, "Contas");
 await page.locator(".multi-account-card, .multi-account-list > li").first().click();
 await page.getByRole("button", { name: /^Editar / }).first().click();
 const edicao = page.locator(".form-screen");
 await lento(page, /\/accounts\/[^/]+$/, "PUT");
 await edicao.getByRole("button", { name: "Salvar", exact: true }).click();
 await expect(edicao.locator('button[data-acao="working"]')).toBeVisible();
 await expect(edicao.locator('button[data-acao="done"]')).toHaveText("✓ Pronto");
 await expect(edicao).toHaveCount(0);
});
