import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
// Entrar com a digital ou Face ID: usa o autenticador virtual do Chrome (assina de verdade). WebAuthn não aceita IP, por isso "localhost".
const PRINTS = process.env.PRINTS_DIR, SITE = "http://localhost:5392";
const shot = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "celular" : "pc"}-${name}.png` }); } };
const digital = page => page.getByRole("button", { name: "Entrar com digital ou Face ID" });
async function aparelho(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { biometria: ok => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: ok }) };
}
async function sair(page) {
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.removeItem("finanflow_user"));
  await page.goto(SITE);
}

test("ativa a digital em Segurança, entra sem senha, remove e ela deixa de valer", async ({ page }, info) => {
  if (PRINTS) await page.setViewportSize(info.project.name === "mobile" ? { width: 400, height: 860 } : { width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const celular = await aparelho(page);
  await page.goto(SITE);
  await expect(digital(page)).toBeVisible();
  // alinhado com "Entrar", sem ocupar outra linha
  const a = await page.getByRole("button", { name: "Entrar", exact: true }).boundingBox(), b = await digital(page).boundingBox();
  expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(Math.abs(a.height - b.height)).toBeLessThan(2); expect(b.width).toBeGreaterThanOrEqual(44);
  await shot(page, "1-entrar", info);
  // ninguém ativou ainda: mensagem clara, sem entrar
  await digital(page).click();
  await expect(page.locator(".ent-msg")).toContainText("ative em Configurações → Segurança", { timeout: 40000 });

  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.feedback@example.test`);
  await page.getByLabel("Senha", { exact: true }).fill("Browser-test-only-947!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".ent-shell")).toHaveCount(0);
  const abrirSeguranca = async () => {
    const perfil = page.getByRole("button", { name: "Abrir menu do perfil", exact: true });
    await expect(perfil).toBeVisible();
    const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
    if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
    if (page.viewportSize().width <= 720) await page.getByRole("button", { name: "Configurações", exact: true }).first().click();
    else { await perfil.click(); await page.getByRole("menuitem", { name: "Configurações", exact: true }).click(); }
    await page.getByRole("button", { name: /^Segurança/ }).click();
  };
  await abrirSeguranca();
  const cartao = page.locator(".aj-digital");
  await expect(cartao).toContainText("nunca saem do seu aparelho");
  await cartao.scrollIntoViewIfNeeded(); await shot(page, "2-seguranca", info);
  await cartao.getByLabel("Sua senha").fill("senha-errada-123");
  await cartao.getByRole("button", { name: "Ativar neste aparelho" }).click();
  await expect(cartao.getByRole("status")).toContainText("Senha incorreta");
  await cartao.getByLabel("Sua senha").fill("Browser-test-only-947!");
  await cartao.getByRole("button", { name: "Ativar neste aparelho" }).click();
  await expect(cartao.getByRole("status")).toContainText("Digital ativada");
  await expect(cartao.locator("li")).toHaveCount(1);
  await cartao.scrollIntoViewIfNeeded(); await shot(page, "3-ativada", info);

  await sair(page);
  await celular.biometria(false);
  await digital(page).click();
  await expect(page.locator(".ent-msg")).toContainText("Configurações", { timeout: 40000 });
  await celular.biometria(true);
  await digital(page).click();
  await expect(page.locator(".ent-shell")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("finanflow_last_method"))).toBe("digital");
  const [sessao] = (await page.context().cookies()).filter(c => c.name === "finanflow_session");
  expect(sessao.expires - Date.now() / 1000).toBeGreaterThan(29 * 86400); // "Lembrar de mim" ligado

  await abrirSeguranca();
  await cartao.getByRole("button", { name: /^Remover/ }).click();
  await cartao.getByRole("button", { name: "Confirmar remoção" }).click();
  await expect(cartao.locator("li")).toHaveCount(0);
  await sair(page);
  await digital(page).click();
  await expect(page.locator(".ent-msg")).toContainText("Não reconhecemos esta digital");
});

test("aparelho sem biometria não mostra o botão", async ({ page }) => {
  await page.addInitScript(() => { if (window.PublicKeyCredential) window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false; });
  await page.goto(SITE);
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(digital(page)).toHaveCount(0);
});

test("com o botão de digital, a entrada segue numa tela só", async ({ page }) => {
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await aparelho(page);
  for (const [width, height] of [[400, 800], [390, 700], [360, 640], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(SITE);
    await expect(digital(page)).toBeVisible();
    const sobra = await page.evaluate(() => [document.documentElement.scrollHeight - window.innerHeight, document.documentElement.scrollWidth - window.innerWidth]);
    expect(Math.max(...sobra), `${width}x${height}`).toBeLessThanOrEqual(0);
  }
});
