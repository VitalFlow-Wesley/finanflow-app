import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { actor, useActor } from "../financial-fixtures.js";
// Transições leves: botão que vira "Pronto", segurar para excluir, barra que desliza, menu que nasce do botão, chave que estica.
const PRINTS = process.env.PRINTS_DIR;
const shot = async (page, name) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.screenshot({ path: `${PRINTS}/${name}.png` }); } };
const tag = info => (info.project.name === "mobile" ? "celular" : "pc");
const verde = "rgb(31, 168, 90)";
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async button => { await button.click(); });
});
async function entrar(page, context, info, tipo = "finance") {
  await useActor(context, await actor(info.project.name, tipo));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  await page.waitForTimeout(1800);
}

test("chave 'Lembrar de mim' estica ao tocar e fica verde ligada", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continuar com e-mail" }).click();
  const chave = page.getByRole("checkbox", { name: /Lembrar de mim/ });
  await expect(chave).toBeChecked();
  await page.waitForTimeout(1500);
  const box = await chave.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => chave.evaluate(el => getComputedStyle(el).backgroundSize)).toMatch(/^31px/);
  await page.waitForTimeout(250);
  await shot(page, `${tag(info)}-6-chave-esticando`);
  await page.mouse.up();
  await expect.poll(() => chave.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe("rgb(31, 168, 90)");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => chave.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(verde);
});

test("barra inferior: o marcador desliza até a aba escolhida (celular)", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mobile", "a barra inferior só existe no celular");
  await entrar(page, context, info);
  const barra = page.getByRole("navigation", { name: "Navegação principal" });
  const marca = barra.locator(".bb-slide");
  await expect.poll(() => marca.evaluate(el => el.style.transform)).toBe("translateX(0%)");
  await shot(page, "celular-3-barra-inicio");
  await barra.getByRole("button", { name: "Contas", exact: true }).click();
  await expect.poll(() => marca.evaluate(el => el.style.transform)).toBe("translateX(300%)");
  await page.waitForTimeout(120);
  await shot(page, "celular-3-barra-deslizando");
  await page.waitForTimeout(500);
  await shot(page, "celular-3-barra-contas");
});

test("menu do perfil nasce do botão: animação ligada e some com 'reduzir movimento'", async ({ page, context }, info) => {
  await entrar(page, context, info);
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  const menu = page.locator(".profile-space-menu");
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate(el => getComputedStyle(el).animationName)).toBe("ff-menu-nasce");
  await page.waitForTimeout(60);
  await shot(page, `${tag(info)}-5-menu-nascendo`);
  await page.waitForTimeout(500);
  await shot(page, `${tag(info)}-5-menu-aberto`);
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click().catch(() => undefined);
  if (await menu.isVisible()) await expect.poll(() => menu.evaluate(el => getComputedStyle(el).animationName)).toBe("none");
});

test("excluir planejamento exige segurar: toque rápido não apaga, segurar apaga", async ({ page, context }, info) => {
  await entrar(page, context, info);
  if (info.project.name === "mobile") { await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: "Início", exact: true }).click(); await page.locator(".home-actionrow").getByRole("button", { name: "Planejamento", exact: true }).click(); }
  else await page.getByRole("button", { name: "Planejamento", exact: true }).first().click();
  const money = async (campo, cents) => { await campo.click(); for (let i = 0; i < 20; i++) await campo.press("Backspace"); await campo.pressSequentially(cents); };
  const bloco = page.locator("#planejar-compra");
  await bloco.getByLabel("Compra", { exact: true }).fill("Geladeira transição");
  await money(bloco.getByLabel("Valor total", { exact: true }), "300000");
  await money(bloco.getByLabel("Quanto posso guardar por mês"), "50000");
  await bloco.getByRole("button", { name: "Adicionar ao planejamento" }).click();
  const botao = page.getByRole("button", { name: /Excluir planejamento Geladeira transição/ });
  await expect(botao).toBeVisible();
  await botao.scrollIntoViewIfNeeded();
  const box = await botao.boundingBox();
  const centro = [box.x + box.width / 2, box.y + box.height / 2];
  const apagados = [];
  page.on("request", r => { if (r.method() === "DELETE" && r.url().includes("/purchase-plans/")) apagados.push(r.url()); });
  await page.mouse.move(...centro); await page.mouse.down(); await page.waitForTimeout(250); await page.mouse.up();
  await page.waitForTimeout(900);
  expect(apagados).toHaveLength(0);
  await page.mouse.down();
  await expect(botao).toHaveAttribute("data-segurando", "sim");
  await page.waitForTimeout(450);
  await shot(page, `${tag(info)}-2-segurando-para-excluir`);
  await expect.poll(() => apagados.length, { timeout: 4000 }).toBe(1);
  await page.mouse.up();
  await expect(botao).toHaveCount(0);
});

test("enviar pedido e aceitar: botão vira progresso e volta verde 'Pronto'", async ({ page, context }, info) => {
  await entrar(page, context, info, "accounts");
  let aceito = false;
  const lista = () => ({ received: [{ id: "tr1", status: aceito ? "accepted" : "pending", direction: "received", amount: 42.5, counterpart: { name: "Maria Teste" }, createdAt: new Date().toISOString() }], sent: [] });
  await page.route(/\/api\/transfer-requests(\/.*)?$/, async route => {
    const url = route.request().url(); const method = route.request().method();
    if (method === "GET" && url.includes("/lookup/")) return route.fulfill({ json: { person: { name: "Maria Teste", publicId: "FF-ABCD1234" } } });
    if (method === "POST") { await new Promise(r => setTimeout(r, 700)); if (url.endsWith("/accept")) aceito = true; return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: lista() });
  });
  await page.locator(".home-actionrow").getByRole("button", { name: /^Transferir/ }).click();
  await page.getByRole("button", { name: /Para outra pessoa/ }).click();
  await page.getByPlaceholder("FF-XXXXXXXX").fill("FF-ABCD1234");
  await page.getByRole("button", { name: /Buscar/ }).click();
  await expect(page.getByText("Maria Teste")).toBeVisible();
  const valor = page.getByLabel("Valor", { exact: true });
  await valor.click(); await valor.pressSequentially("1000");
  const enviar = page.getByRole("button", { name: "Enviar pedido" });
  await enviar.click();
  const trabalhando = page.locator('button[data-acao="working"]');
  await expect(trabalhando).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, `${tag(info)}-1-enviar-trabalhando`);
  const pronto = page.locator('button[data-acao="done"]');
  await expect(pronto).toHaveText("✓ Pronto");
  await expect(pronto).toHaveCSS("background-color", verde);
  await shot(page, `${tag(info)}-1-enviar-pronto`);
  await page.getByRole("tab", { name: /Para receber/ }).click();
  await expect(page.getByRole("button", { name: /^Aceitar$/ })).toBeVisible({ timeout: 8000 });
  await page.getByRole("button", { name: /^Aceitar$/ }).click();
  const confirmar = page.getByRole("button", { name: /^Confirmar$/ }); // com mais de uma conta há um passo para escolher o destino
  if (await confirmar.isVisible({ timeout: 1500 }).catch(() => false)) await confirmar.click();
  await expect(page.locator('button[data-acao="done"]')).toHaveText("✓ Pronto");
  await shot(page, `${tag(info)}-1-aceitar-pronto`);
});
