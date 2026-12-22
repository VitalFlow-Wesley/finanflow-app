import { test, expect } from "@playwright/test";
import { actor, useActor, call } from "../financial-fixtures.js";
import fs from "node:fs";
// Etapa 4: Configurações, Perfil, Espaço do casal e Assistente nas duas larguras (prints só com PRINTS_DIR).
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(700);
 // Página inteira sem sobrepor as barras fixas: a janela cresce até a altura da tela (topo e rodapé ficam nos lugares certos).
 const largura = page.viewportSize().width, original = page.viewportSize().height;
 const altura = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
 await page.setViewportSize({ width: largura, height: Math.max(original, altura) });
 await page.evaluate(() => window.scrollTo(0, 0));
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
 await page.setViewportSize({ width: largura, height: original });
}
async function abrirMenu(page, item) {
 // O lembrete de vencimentos pode fechar o menu: fecha o lembrete e repete até a tela abrir.
 await expect(async () => {
  const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
  if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click({ timeout: 3000 });
  await expect(page.locator(".aj")).toBeVisible({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}

// Barra lateral (PC): marca só a tela aberta. Celular: o fim da tela fica acima da barra inferior.
async function conferirNavegacao(page, info, ativa) {
 if (info.project.name !== "mobile") {
  await expect(page.locator(".sidebar-nav button.active")).toHaveCount(1);
  await expect(page.locator(".sidebar-nav button.active")).toHaveAttribute("aria-label", ativa);
 } else {
  const fim = await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const el = document.querySelector("#root .aj, #root .ast"); const last = [...el.querySelectorAll(":scope > *")].pop(); const barra = document.querySelector(".bottom-bar").getBoundingClientRect(); return { fundo: last.getBoundingClientRect().bottom, topoBarra: barra.top }; });
  expect(fim.fundo).toBeLessThanOrEqual(fim.topoBarra);
 }
}
test("Configurações e Perfil: telas novas", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "finance"));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 await abrirMenu(page, "Configurações");
 await expect(page.getByRole("button", { name: /^Modo casal/ })).toBeVisible();
 await expect(page.getByRole("button", { name: /^Tour/ })).toBeVisible();
 await conferirNavegacao(page, info, "Configurações");
 await expect(page.getByRole("button", { name: /^Modo casal: desligado/ })).toBeVisible();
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
 await conferirNavegacao(page, info, "Perfil");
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
 await conferirNavegacao(page, info, "Espaço do casal");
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
 await expect(page.getByRole("textbox", { name: "Sua pergunta" })).toBeVisible();
 await expect(page.getByText("Online", { exact: true })).toHaveCount(0);
 for (const t of ["Como economizar este mês?", "Onde estão meus maiores gastos?", "Quanto posso gastar?", "Dicas para minha meta"]) await expect(page.getByRole("button", { name: t, exact: true })).toBeVisible();
 await conferirNavegacao(page, info, "Assistente");
 await shot(page, info, "13-assistente-vazio");
 await page.getByRole("textbox", { name: "Sua pergunta" }).fill("Como estão meus gastos?");
 await page.getByRole("region", { name: "Assistente financeiro" }).getByRole("button", { name: /Enviar/ }).click();
 await expect(page.getByText(/Você gastou menos/)).toBeVisible();
 await shot(page, info, "14-assistente-conversa");
});

test("Espaço do casal com parceiro vinculado e Modo casal ligado", async ({ page, context, browser }, info) => {
 test.setTimeout(90000);
 const base = "http://127.0.0.1:5392";
 const a = await actor(info.project.name, "partnerA"), b = await actor(info.project.name, "partnerB");
 await useActor(context, a);
 const parceiro = await browser.newContext({ baseURL: base }); await useActor(parceiro, b);
 try {
  const criado = await call(page.request, "/api/spaces/couple", { partnerName: "Partner fixture" });
  // Roda por último: se o teste de casal já vinculou os dois, o espaço existe e o convite foi aceito.
  expect([200, 201]).toContain(criado.status);
  if (criado.status === 201) expect((await call(parceiro.request, `/api/invites/${criado.body.invite.code}/accept`, {})).status).toBe(200);
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
  await page.goto("/");
  await abrirMenu(page, "Configurações");
  await expect(page.getByRole("button", { name: /^Modo casal: ligado/ })).toBeVisible();
  await expect(page.locator(".aj-switch.is-on")).toHaveCount(1);
  await shot(page, info, "15-configuracoes-casal-ligado");
  await page.getByRole("button", { name: /^Modo casal/ }).click();
  await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible();
  await expect(page.locator(".aj-ring.is-empty")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sair do espaço compartilhado" })).toBeVisible();
  await conferirNavegacao(page, info, "Espaço do casal");
  await shot(page, info, "16-casal-com-parceiro");
 } finally { await parceiro.close(); }
});
test("Perfil de conta gratuita não mostra selo Premium", async ({ page }, info) => {
 await page.goto("/");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.user@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill("Browser-test-only-947!");
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).waitFor();
 await abrirMenu(page, "Perfil");
 await expect(page.getByRole("button", { name: "Editar perfil", exact: true })).toBeVisible();
 await expect(page.getByText(/Premium/)).toHaveCount(0);
 await shot(page, info, "17-perfil-conta-gratuita");
});
