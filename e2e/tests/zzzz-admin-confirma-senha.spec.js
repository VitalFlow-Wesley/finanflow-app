import { test, expect } from "@playwright/test";
import fs from "node:fs";
// Tela "Confirme sua senha" (antes da Administração): visual claro marinho/dourado, empilhada, sem sobreposição, legível vazia e preenchida.
const password = "Browser-test-only-947!";
const dir = process.env.PRINTS_DIR;
async function abrirPortao(page, info, comGoogle) {
 if (comGoogle) await page.route("**/api/auth/admin-reauth", async (route) => {
  if (route.request().method() !== "GET") return route.continue();
  const resposta = await route.fetch(), json = await resposta.json();
  await route.fulfill({ response: resposta, json: { ...json, verified: false, hasPassword: true, hasGoogle: true } });
 });
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 await expect(page.getByRole("heading", { name: "Confirme sua senha", exact: true })).toBeVisible();
}
async function print(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(400);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png`, fullPage: true });
}
const caixa = (loc) => loc.boundingBox();
test("Confirme sua senha: visual, empilhado, estados e função", async ({ page }, info) => {
 test.setTimeout(120000);
 await abrirPortao(page, info, true);
 const card = page.locator(".ag-card");
 // logo oficial e slogan certo; texto inteiro
 await expect(card.getByText("Suas finanças em fluxo", { exact: true })).toBeVisible();
 await expect(page.getByText("Finanças Inteligentes")).toHaveCount(0);
 await expect(card.getByText("Para entrar na Administração, digite sua senha de novo. Seu acesso ao app continua aberto.", { exact: true })).toBeVisible();
 await expect(page.locator(".ag-label, .ag-form label")).toHaveText("Senha");
 expect(await page.locator("main.ag-page").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(245, 239, 224)");
 const campo = page.getByLabel("Senha", { exact: true }), entrar = page.getByRole("button", { name: "Confirmar e entrar", exact: true }), google = page.getByRole("button", { name: "Confirmar com o Google", exact: true }), voltar = page.getByRole("button", { name: "Voltar ao app", exact: true });
 await expect(google).toBeVisible();
 // vazio: botão desligado porém legível (texto branco sobre marinho claro)
 await expect(entrar).toBeDisabled();
 const cor = (loc, p) => loc.evaluate((el, q) => getComputedStyle(el)[q], p);
 expect(await cor(entrar, "color")).toBe("rgb(255, 255, 255)");
 expect(await cor(entrar, "backgroundColor")).toBe("rgb(107, 116, 153)");
 expect(await cor(campo, "backgroundColor")).toBe("rgb(255, 255, 255)");
 expect(await cor(campo, "borderTopColor")).toBe("rgb(15, 27, 77)");
 expect(await cor(voltar, "backgroundColor")).toBe("rgba(0, 0, 0, 0)");
 // textos legíveis (nada claro sobre branco) e botões redondos
 const lum = (c) => { const m = c.match(/\d+/g).map(Number); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]; };
 for (const alvo of [card.locator(".ff-logo-texto strong"), card.locator(".ff-logo-texto small"), card.locator("h1"), card.locator(".ag-text"), page.locator(".ag-form label"), google, voltar, card.locator(".ag-shield")]) expect(lum(await cor(alvo, "color"))).toBeLessThan(140);
 for (const alvo of [entrar, google]) expect(parseFloat(await cor(alvo, "borderTopLeftRadius"))).toBeGreaterThanOrEqual(26);
 await print(page, info, "confirme-senha-vazio");
 // um embaixo do outro, largura total, sem sobreposição nem corte
 const [bc, bf, be, bg, bv] = [await caixa(card), await caixa(campo), await caixa(entrar), await caixa(google), await caixa(voltar)];
 expect(be.y).toBeGreaterThanOrEqual(bf.y + bf.height);
 expect(bg.y).toBeGreaterThanOrEqual(be.y + be.height);
 expect(bv.y).toBeGreaterThanOrEqual(bg.y + bg.height);
 expect(Math.abs(be.width - bf.width)).toBeLessThanOrEqual(2);
 expect(Math.abs(bg.width - be.width)).toBeLessThanOrEqual(2);
 for (const b of [bc, bf, be, bg, bv]) { expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width + 1); }
 // preenchido: marinho vivo; olho mostra e oculta
 await campo.fill("senha-errada-123");
 await expect(entrar).toBeEnabled();
 expect(await cor(entrar, "backgroundColor")).toBe("rgb(15, 27, 77)");
 await expect(campo).toHaveAttribute("type", "password");
 await page.getByRole("button", { name: "Mostrar senha", exact: true }).click();
 await expect(campo).toHaveAttribute("type", "text");
 await page.getByRole("button", { name: "Ocultar senha", exact: true }).click();
 await expect(campo).toHaveAttribute("type", "password");
 await print(page, info, "confirme-senha-preenchido");
 // senha errada: mensagem legível, botões não se movem
 await entrar.click();
 const alerta = page.getByRole("alert");
 await expect(alerta).toBeVisible();
 expect(await cor(alerta, "color")).toBe("rgb(156, 33, 24)");
 const [ae, ag, av] = [await caixa(entrar), await caixa(google), await caixa(voltar)];
 for (const [a, b] of [[ae.y, be.y], [ag.y, bg.y], [av.y, bv.y]]) expect(Math.abs(a - b)).toBeLessThanOrEqual(2); // sem deslocamento (tolera subpixel)
 const ba = await caixa(alerta);
 expect(ba.y + ba.height).toBeLessThanOrEqual(ae.y);
 await print(page, info, "confirme-senha-erro");
 // teclado aberto (viewport baixo): campo e botões seguem alcançáveis
 await page.setViewportSize({ width: page.viewportSize().width, height: 330 });
 for (const alvo of [campo, entrar, google, voltar]) { await alvo.scrollIntoViewIfNeeded(); const b = await caixa(alvo); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(330); }
 // função: a senha certa entra no painel sem derrubar a sessão
 await campo.fill(password);
 await entrar.click();
 await expect(page.getByRole("heading", { name: "Painel administrativo", exact: true })).toBeVisible();
});
test("Confirme sua senha: sem Google só aparece senha; Voltar ao app mantém a sessão", async ({ page }, info) => {
 test.setTimeout(90000);
 await abrirPortao(page, info, false);
 await expect(page.getByRole("button", { name: "Confirmar com o Google", exact: true })).toHaveCount(0);
 await page.getByRole("button", { name: "Voltar ao app", exact: true }).click();
 await expect(page.getByRole("heading", { name: "Confirme sua senha", exact: true })).toHaveCount(0);
 expect((await page.request.get("http://127.0.0.1:5392/api/me")).status()).toBe(200);
});
