import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { ilegiveis } from "../contraste.js";
// Entrar com a digital ou Face ID: usa o autenticador virtual do Chrome (assina de verdade). WebAuthn não aceita IP, por isso "localhost".
const PRINTS = process.env.PRINTS_DIR, SITE = "http://localhost:5392";
const shot = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "celular" : "pc"}-${name}.png` }); } };
// Prints pedidos em 390px (nome fixo no celular).
const foto = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "" : "pc-"}${name}.png` }); } };
const digital = page => page.getByRole("button", { name: "Entrar com digital ou Face ID" });
async function aparelho(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { biometria: ok => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: ok }) };
}
const pergunta = page => page.getByRole("dialog", { name: "Entrar com digital?" });
async function entrarComSenha(page, info) {
  await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.feedback@example.test`);
  await page.getByLabel("Senha", { exact: true }).fill("Browser-test-only-947!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator(".ent-shell")).toHaveCount(0);
}
// Já dentro do app: dá tempo de a pergunta aparecer e confere que não apareceu.
async function semPergunta(page) {
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("finanflow_oferta_digital"))).toBeFalsy(); // a conferência terminou
  await expect(pergunta(page)).toHaveCount(0);
}
const digitais = page => page.evaluate(async () => (await (await fetch("/api/me/passkeys")).json()).items);
const limparDigitais = page => page.evaluate(async () => { for (const { id } of (await (await fetch("/api/me/passkeys")).json()).items) await fetch(`/api/me/passkeys/${id}`, { method: "DELETE" }); });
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
  // ninguém ativou ainda: o botão da digital não aparece
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await expect(digital(page)).toHaveCount(0);
  await shot(page, "1-entrar", info);

  await entrarComSenha(page, info);
  await pergunta(page).getByRole("button", { name: "Agora não" }).click(); // ativar depois continua em Configurações
  const abrirSeguranca = async () => {
    const perfil = page.getByRole("button", { name: "Abrir menu do perfil", exact: true });
    await expect(perfil).toBeVisible();
    const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
    if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
    if (page.viewportSize().width <= 720) await page.getByRole("button", { name: "Configurações", exact: true }).first().click();
    else { await perfil.click(); await page.getByRole("menuitem", { name: "Configurações", exact: true }).click(); }
    await page.getByRole("button", { name: /^Senha e biometria/ }).click();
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
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await expect(digital(page)).toHaveCount(0); // removida aqui: o botão some
  // removida em outro aparelho: este ainda mostra o botão, mas ela não abre mais a conta
  await page.evaluate(() => localStorage.setItem("finanflow_digital_teste", JSON.stringify({ ativa: "removida" })));
  await page.goto(SITE);
  await digital(page).click();
  await expect(page.locator(".ent-msg")).toContainText("Não reconhecemos esta digital");
});

test("primeira entrada pergunta da digital; ativar não pede a senha de novo e a pergunta não volta", async ({ page }, info) => {
  const celular = info.project.name === "mobile";
  if (celular) await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await aparelho(page);
  await page.goto(SITE);
  await expect(digital(page)).toHaveCount(0);
  await entrarComSenha(page, info);
  await expect(pergunta(page)).toBeVisible();
  await expect(pergunta(page)).toContainText("nunca é enviada para nós");
  await expect(pergunta(page)).toContainText("desativar quando quiser em Configurações");
  await expect(pergunta(page).getByLabel("Sua senha")).toHaveCount(0);
  const ativar = pergunta(page).getByRole("button", { name: "Ativar digital" }), nao = pergunta(page).getByRole("button", { name: "Agora não" });
  for (const botao of [ativar, nao]) { await expect(botao).toBeInViewport({ ratio: 1 }); expect((await botao.boundingBox()).height).toBeGreaterThanOrEqual(44); }
  expect(await pergunta(page).evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight].every(sobra => sobra <= 0)), "nada cortado").toBe(true);
  expect(await ilegiveis(pergunta(page))).toEqual([]);
  await foto(page, "ativar-digital", info);
  await ativar.click();
  await expect(pergunta(page)).toHaveCount(0);
  await expect(page.locator(".floating-message")).toContainText("Digital ativada");
  expect(await digitais(page)).toHaveLength(1);

  await sair(page);
  await expect(digital(page)).toBeVisible(); // cadastrada aqui: o botão aparece
  await foto(page, "entrar-digital", info);
  await entrarComSenha(page, info);
  await semPergunta(page);
  // removida em outro lugar: a digital deste aparelho não vale mais, então volta a perguntar
  await limparDigitais(page);
  await sair(page);
  await entrarComSenha(page, info);
  await expect(pergunta(page)).toBeVisible();
});

test("'Agora não' vale 30 dias; cancelar a biometria volta ao app sem erro", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await aparelho(page);
  await page.goto(SITE);
  await entrarComSenha(page, info);
  await pergunta(page).getByRole("button", { name: "Agora não" }).click();
  await expect(pergunta(page)).toHaveCount(0);
  await sair(page);
  await entrarComSenha(page, info);
  await semPergunta(page);
  await page.evaluate(() => { for (const chave of Object.keys(localStorage).filter(k => k.startsWith("finanflow_digital_"))) localStorage.setItem(chave, JSON.stringify({ dispensa: Date.now() - 31 * 86400000 })); });
  await sair(page);
  await entrarComSenha(page, info);
  await expect(pergunta(page)).toBeVisible();
  // o navegador responde NotAllowedError quando a pessoa cancela
  await page.evaluate(() => { navigator.credentials.create = async () => { throw new DOMException("cancelled", "NotAllowedError"); }; });
  await pergunta(page).getByRole("button", { name: "Ativar digital" }).click();
  await expect(pergunta(page)).toHaveCount(0);
  await expect(page.locator(".floating-message")).toContainText("Tudo bem, a digital não foi ativada");
  expect(await digitais(page)).toHaveLength(0);
});

test("pergunta aberta há mais de 15 minutos: pede a senha ali mesmo e ativa", async ({ page }, info) => {
  await aparelho(page);
  let primeira = true;
  await page.route("**/api/me/passkeys/options", route => { if (!primeira) return route.continue(); primeira = false; return route.fulfill({ status: 403, json: { code: "PASSKEY_PASSWORD_REQUIRED", message: "Digite sua senha para ativar a digital." } }); });
  await page.goto(SITE);
  await entrarComSenha(page, info);
  await pergunta(page).getByRole("button", { name: "Ativar digital" }).click();
  await expect(pergunta(page).getByRole("alert")).toContainText("Digite sua senha");
  await pergunta(page).getByLabel("Sua senha", { exact: true }).fill("Browser-test-only-947!");
  await pergunta(page).getByRole("button", { name: "Ativar digital" }).click();
  await expect(page.locator(".floating-message")).toContainText("Digital ativada");
  await limparDigitais(page);
});

test("a pergunta espera o tour e a primeira conta", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await aparelho(page);
  let semConta = true;
  await page.route(/\/api\/spaces\/[^/]+\/accounts$/, route => semConta && route.request().method() === "GET" ? route.fulfill({ json: { accounts: [] } }) : route.fallback());
  await page.route(/\/api\/spaces\/[^/]+\/transactions$/, route => semConta && route.request().method() === "GET" ? route.fulfill({ json: { transactions: [] } }) : route.fallback());
  await page.route("**/api/platform/features", async route => { const resposta = await route.fetch(), corpo = await resposta.json(); await route.fulfill({ response: resposta, json: { ...corpo, features: { ...corpo.features, multiconta: true } } }); });
  await page.route("**/api/auth/login", async route => { const resposta = await route.fetch(), corpo = await resposta.json(); await route.fulfill({ response: resposta, json: { ...corpo, user: { ...corpo.user, tourSeen: false } } }); });
  await page.goto(SITE);
  await entrarComSenha(page, info);
  const tour = page.getByRole("dialog", { name: "Tour do FinanFlow" });
  await expect(tour).toBeVisible();
  await page.waitForTimeout(800);
  await expect(pergunta(page)).toHaveCount(0);
  await tour.getByRole("button", { name: "Pular" }).click();
  await expect(page.getByRole("heading", { name: "Crie sua primeira conta" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(pergunta(page)).toHaveCount(0);
  // conta criada; recarregar a página no meio do caminho não perde a pergunta
  semConta = false;
  await page.reload();
  await expect(pergunta(page)).toBeVisible();
  await pergunta(page).getByRole("button", { name: "Agora não" }).click();
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
});

test("aparelho sem biometria não mostra o botão nem faz a pergunta", async ({ page }, info) => {
  await page.addInitScript(() => { if (window.PublicKeyCredential) window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false; });
  await page.goto(SITE);
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(digital(page)).toHaveCount(0);
  await entrarComSenha(page, info);
  await semPergunta(page);
});

test("com o botão de digital, a entrada segue numa tela só", async ({ page }) => {
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await aparelho(page);
  await page.addInitScript(() => localStorage.setItem("finanflow_digital_teste", JSON.stringify({ ativa: "p1" })));
  for (const [width, height] of [[400, 800], [390, 700], [360, 640], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(SITE);
    await expect(digital(page)).toBeVisible();
    const sobra = await page.evaluate(() => [document.documentElement.scrollHeight - window.innerHeight, document.documentElement.scrollWidth - window.innerWidth]);
    expect(Math.max(...sobra), `${width}x${height}`).toBeLessThanOrEqual(0);
  }
});
