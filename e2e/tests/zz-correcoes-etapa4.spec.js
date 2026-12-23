import { test, expect } from "@playwright/test";
import { actor, useActor, call } from "../financial-fixtures.js";
import fs from "node:fs";
// Correções da etapa 4: Suporte, Termos, Privacidade, Aplicativo, Acesso do assistente e Espaço do casal (prints só com PRINTS_DIR).
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(700);
 const largura = page.viewportSize().width, original = page.viewportSize().height;
 const altura = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
 await page.setViewportSize({ width: largura, height: Math.max(original, altura) });
 await page.evaluate(() => window.scrollTo(0, 0));
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
 await page.setViewportSize({ width: largura, height: original });
}
async function abrirConfig(page) {
 await expect(async () => {
  const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
  if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: "Configurações", exact: true }).click({ timeout: 3000 });
  await expect(page.locator(".aj")).toBeVisible({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}
async function entrar(page, context, info, tipo = "finance") {
 await useActor(context, await actor(info.project.name, tipo));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
}
test("Suporte: o campo do tipo é legível", async ({ page, context }, info) => {
 await entrar(page, context, info);
 await abrirConfig(page);
 await page.getByRole("button", { name: /^Suporte/ }).click();
 const tipo = page.getByLabel("Tipo", { exact: true });
 await expect(tipo).toBeVisible();
 const cor = await tipo.evaluate((el) => { const c = getComputedStyle(el); return { cor: c.color, opacidade: c.opacity, fundo: c.backgroundColor }; });
 expect(cor.opacidade).toBe("1");
 const [r, g, b] = cor.cor.match(/\d+/g).map(Number);
 expect(r + g + b).toBeLessThan(250); // texto escuro sobre fundo claro
 await shot(page, info, "suporte");
});
test("Aplicativo instalado: botão cinza e apagado", async ({ page, context }, info) => {
 await context.addInitScript(() => { const original = window.matchMedia.bind(window); window.matchMedia = (q) => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent() { return false; } } : original(q); });
 await entrar(page, context, info);
 await abrirConfig(page);
 await page.getByRole("button", { name: /^Aplicativo/ }).click();
 const botao = page.getByRole("button", { name: "Aplicativo instalado", exact: true });
 await expect(botao).toBeDisabled();
 const estilo = await botao.evaluate((el) => { const c = getComputedStyle(el); return { fundo: c.backgroundColor, cor: c.color, cursor: c.cursor }; });
 const [r, g, b] = estilo.fundo.match(/\d+/g).map(Number);
 expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(25); // cinza, sem cor
 expect(estilo.cursor).toBe("not-allowed");
 await shot(page, info, "aplicativo-instalado");
});
test("Acesso do assistente: tela clara e legível, com Renovar e Revogar", async ({ page, context }, info) => {
 const chave = { id: "k1", name: "Javis", hint: "ffk_…a1b2", scope: "individual", permissions: ["read", "create"], state: "ativa", expiresAt: new Date(Date.now() + 40 * 86400000).toISOString(), lastUsedAt: null, uses: 0 };
 await page.route("**/api/assistant-keys", (r) => r.request().method() === "GET" ? r.fulfill({ json: { available: true, permissions: { read: "Ler seus dados", create: "Criar lançamentos" }, keys: [chave] } }) : r.continue());
 await page.route("**/api/platform/features", (r) => r.fulfill({ json: { features: { acesso_do_assistente: true } } }));
 await entrar(page, context, info);
 await abrirConfig(page);
 await page.getByRole("button", { name: /^Acesso do assistente/ }).click();
 await expect(page.getByRole("button", { name: "Renovar", exact: true })).toBeVisible();
 await expect(page.getByRole("button", { name: "Revogar", exact: true })).toBeVisible();
 const contrastes = await page.evaluate(() => {
  const lum = (c) => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const fundoDe = (el) => { for (let n = el; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return "rgb(255,255,255)"; };
  const ruins = [];
  for (const el of document.querySelectorAll(".assistant-access, .assistant-access *")) {
   if (el.disabled) continue; // botão desligado fica apagado de propósito
   if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
   const a = lum(getComputedStyle(el).color), b = lum(fundoDe(el));
   const razao = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
   if (razao < 4.5) ruins.push(`${el.tagName}.${el.className}:${el.textContent.trim().slice(0, 30)}:${razao.toFixed(1)}`);
  }
  return ruins;
 });
 expect(contrastes).toEqual([]);
 await shot(page, info, "acesso-do-assistente");
});
test("Termos e Privacidade: links legíveis, voltar rápido e texto atualizado", async ({ page, context }, info) => {
 await entrar(page, context, info);
 await abrirConfig(page);
 await page.getByRole("button", { name: "Voltar", exact: true }).waitFor().catch(() => {});
 await page.getByRole("button", { name: /^Perfil/ }).first().click();
 await page.getByRole("link", { name: /Termos de uso e privacidade/ }).click();
 await expect(page).toHaveURL(/\/termos$/);
 await expect(page.getByText("versão 23/12/2026")).toBeVisible();
 // Modo casal: o texto diz o que o servidor faz (spaceViewIds mostra os dois espaços individuais inteiros).
 await expect(page.getByText(/cada um vê os dados individuais do outro: todos os lançamentos, inclusive os antigos/)).toBeVisible();
 await expect(page.getByText(/Só quem criou um lançamento pode editar/)).toBeVisible();
 await expect(page.getByText(/permanecem separados/)).toHaveCount(0);
 for (const nome of ["← Voltar ao FinanFlow", "Ler a Política de Privacidade"]) {
  const cor = await page.getByRole("link", { name: nome }).evaluate((el) => getComputedStyle(el).color);
  const [r, g, b] = cor.match(/\d+/g).map(Number);
  expect(r + g + b).toBeGreaterThan(330); // dourado ou branco, nunca verde apagado
  expect(g).toBeLessThan(r + 40);
 }
 await shot(page, info, "termos");
 await page.getByRole("link", { name: "Ler a Política de Privacidade" }).click();
 await expect(page).toHaveURL(/\/privacidade$/);
 await expect(page.getByText(/Assistente financeiro, que aparece na tela Assistente/)).toBeVisible();
 await expect(page.getByText(/está desligado/)).toHaveCount(0);
 await expect(page.getByText(/a outra pessoa passa a ver seu nome, sua foto e os seus dados individuais/)).toBeVisible();
 await expect(page.getByText(/ele também pode consultar os dados do outro/)).toBeVisible();
 await expect(page.getByText(/Configurações → Suporte → Fale conosco/)).toBeVisible();
 await shot(page, info, "privacidade");
 const inicio = Date.now();
 await page.getByRole("link", { name: "← Voltar ao FinanFlow" }).click();
 // Volta sem recarregar: o Perfil reaparece na hora, sem a tela de carregamento.
 await expect(page.getByRole("heading", { name: "Perfil", exact: true })).toBeVisible({ timeout: 1500 });
 expect(Date.now() - inicio).toBeLessThan(1500);
 expect(new URL(page.url()).pathname).toBe("/");
});
test("Termos aberto direto: voltar leva ao app", async ({ page }, info) => {
 await page.goto("/termos");
 await expect(page.getByRole("heading", { name: "Termos de Uso" })).toBeVisible();
 await page.getByRole("link", { name: "← Voltar ao FinanFlow" }).click();
 await expect(page.getByRole("textbox", { name: "E-mail", exact: true })).toBeVisible({ timeout: 8000 });
 expect(new URL(page.url()).pathname).toBe("/");
});
test("Espaço do casal vinculado: sair do espaço com confirmação", async ({ page, context, browser }, info) => {
 test.setTimeout(90000);
 const base = "http://127.0.0.1:5392";
 const a = await actor(info.project.name, "partnerA"), b = await actor(info.project.name, "partnerB");
 await useActor(context, a);
 const parceiro = await browser.newContext({ baseURL: base }); await useActor(parceiro, b);
 try {
  const criado = await call(page.request, "/api/spaces/couple", { partnerName: "Partner fixture" });
  expect([200, 201]).toContain(criado.status);
  if (criado.status === 201) expect((await call(parceiro.request, `/api/invites/${criado.body.invite.code}/accept`, {})).status).toBe(200);
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
  await page.goto("/");
  await abrirConfig(page);
  await page.getByRole("button", { name: /^Modo casal/ }).click();
  await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar no espaço compartilhado" })).toHaveCount(0);
  const sair = page.getByRole("button", { name: "Sair do espaço compartilhado", exact: true });
  await expect(sair).toBeVisible();
  await shot(page, info, "casal-sair-do-espaco");
  await sair.click();
  const aviso = page.getByRole("alertdialog");
  await expect(aviso).toBeVisible();
  await expect(aviso.getByText("Sair do espaço compartilhado?")).toBeVisible();
  await shot(page, info, "casal-confirmar-saida");
  await aviso.getByRole("button", { name: "Cancelar" }).click();
  await expect(aviso).toHaveCount(0);
  await expect(sair).toBeVisible();
 } finally { await parceiro.close(); }
});
