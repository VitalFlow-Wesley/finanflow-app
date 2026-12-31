import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, base, useActor } from "../financial-fixtures.js";
// Perfil = quem eu sou. Configurações = como o app funciona. Cada função num lugar só (prints só com PRINTS_DIR).
const dir = process.env.PRINTS_DIR, senha = "Browser-test-only-947!";
const GRUPOS = {
 "Segurança": ["Senha e biometria"],
 "Casal, assistente e proteção": ["Espaço do casal", "Conectar meu assistente", "Proteção financeira"],
 "Histórico e Lixeira": ["Histórico", "Lixeira"],
 "Avisos": ["Relatórios inteligentes", "Lembretes de vencimento"],
 "Aplicativo": ["Instalar na tela inicial", "Tour", "Manual", "Fale conosco"],
 "Dados e conta": ["Exportar dados", "Termos de uso", "Política de Privacidade", "Zerar dados financeiros", "Apagar conta"],
};
async function print(page, info, nome, inteira = true) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 const cel = info.project.name === "mobile", width = cel ? 400 : 1280, height = cel ? 860 : 900;
 await page.setViewportSize({ width, height }); await page.waitForTimeout(500);
 if (inteira) {
  await page.setViewportSize({ width, height: Math.max(height, await page.evaluate(() => document.documentElement.scrollHeight)) });
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
 }
 await page.screenshot({ path: `${dir}/depois-${cel ? "celular" : "pc"}-${nome}.png` });
 await page.setViewportSize({ width, height });
}
async function abrir(page, tela) {
 await expect(async () => {
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: tela, exact: true }).click({ timeout: 3000 });
  await expect(page.getByRole("heading", { name: tela, exact: true })).toBeVisible({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}
const entrar = async (page, context, info, quem = "evolucao") => {
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 await useActor(context, await actor(info.project.name, quem)); await page.goto("/");
};
const linhas = (alvo) => alvo.locator(".aj-row-text > strong").allTextContents();

test("Perfil: só cartão, um Editar perfil, ID e Sair; nada de Configurações", async ({ page, context }, info) => {
 await entrar(page, context, info); await abrir(page, "Perfil");
 const tela = page.getByRole("region", { name: "Perfil", exact: true });
 await expect(tela.locator(".aj-row")).toHaveCount(0);
 await expect(tela.getByRole("button")).toHaveText(["", "Editar perfil", "Mostrar", "Copiar", "Sair da conta"]); // o primeiro é a seta de voltar
 await expect(tela.getByText(`${info.project.name}.evolucao@example.test`)).toBeVisible();
 await expect(tela.locator(".aj-plan")).toHaveText("Conta Premium");
 const id = tela.getByLabel("Seu ID", { exact: true });
 await expect(id).toHaveText("FF-••••••••");
 await tela.getByRole("button", { name: "Mostrar", exact: true }).click(); await expect(id).toHaveText(/^FF-[A-Z0-9-]+$/);
 await tela.getByRole("button", { name: "Ocultar", exact: true }).click(); await expect(id).toHaveText("FF-••••••••");
 await print(page, info, "perfil");
 // O que não foi salvo não fica no cartão.
 const nome = await tela.locator(".aj-profile-text strong").innerText();
 await tela.getByRole("button", { name: "Editar perfil", exact: true }).click();
 await expect(tela.getByLabel("E-mail", { exact: true })).toHaveAttribute("readonly", "");
 await tela.getByLabel("Seu nome", { exact: true }).fill("Não salvo");
 await print(page, info, "editar-perfil");
 await tela.getByRole("button", { name: "Voltar", exact: true }).click();
 await expect(tela.locator(".aj-profile-text strong")).toHaveText(nome);
 await tela.getByRole("button", { name: "Editar perfil", exact: true }).click();
 await expect(tela.getByLabel("Seu nome", { exact: true })).toHaveValue(nome);
});

test("Configurações: todas as funções, uma vez cada, no grupo certo e com o mesmo nome por dentro", async ({ page, context }, info) => {
 await entrar(page, context, info, "voice"); await abrir(page, "Configurações"); // "voice" tem o acesso do assistente liberado
 const tela = page.getByRole("region", { name: "Configurações", exact: true });
 expect(await tela.locator(".aj-group > h2").allTextContents()).toEqual(Object.keys(GRUPOS));
 for (const [grupo, nomes] of Object.entries(GRUPOS)) expect(await linhas(tela.locator(".aj-group").filter({ has: page.getByRole("heading", { name: grupo, exact: true }) })), grupo).toEqual(nomes);
 await expect(tela.getByText(/^(Sair da conta|Editar perfil|Seu ID único|Segundo fator)$/)).toHaveCount(0);
 await print(page, info, "configuracoes");
 const linha = (nome) => tela.locator(".aj-row").filter({ has: page.getByText(nome, { exact: true }) });
 const dentro = { "Senha e biometria": /Sair de todos os dispositivos/, "Proteção financeira": /Limite mínimo protegido/, "Histórico": /use a Lixeira/, "Lixeira": /Lançamentos excluídos ficam aqui/, "Relatórios inteligentes": /Receber relatórios/, "Lembretes de vencimento": /quantos dias antes/, "Instalar na tela inicial": /Instalar aplicativo/, "Manual": /./, "Fale conosco": /Enviar chamado/ };
 for (const [nome, texto] of Object.entries(dentro)) {
  await linha(nome).click();
  await expect(tela.locator(".aj-head h1")).toHaveText(nome);
  await expect(tela.getByText(texto).first()).toBeVisible();
  if (nome === "Lembretes de vencimento") await print(page, info, "lembretes-de-vencimento");
  await tela.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(tela.getByRole("heading", { name: "Configurações", exact: true })).toBeVisible();
 }
 await expect(linha("Termos de uso")).toHaveAttribute("href", "/termos");
 await expect(linha("Política de Privacidade")).toHaveAttribute("href", "/privacidade");
 const baixar = page.waitForEvent("download"); await linha("Exportar dados").click();
 expect((await baixar).suggestedFilename()).toMatch(/^finanflow-.*\.json$/);
 // Destrutivas: só a trava é conferida, nada é apagado.
 const janela = page.getByRole("alertdialog");
 for (const [nome, botao, palavra] of [["Zerar dados financeiros", "Zerar dados", "ZERAR"], ["Apagar conta", "Apagar minha conta", "APAGAR"]]) {
  await linha(nome).click();
  const confirmar = janela.getByRole("button", { name: botao, exact: true });
  await expect(confirmar).toBeDisabled();
  await janela.getByRole("textbox", { name: new RegExp(`digite ${palavra}`) }).fill(palavra);
  if (palavra === "ZERAR") await expect(confirmar).toBeEnabled();
  else { await expect(janela.getByLabel("Sua senha", { exact: true })).toBeVisible(); await expect(confirmar).toBeDisabled(); }
  await janela.getByRole("button", { name: "Cancelar", exact: true }).click(); await expect(janela).toHaveCount(0);
 }
 // Assistente e casal moram em telas próprias; a do assistente volta para cá.
 await linha("Conectar meu assistente").click();
 await expect(page.getByRole("heading", { name: "Conectar meu assistente", exact: true })).toBeVisible();
 await expect(page.getByRole("region", { name: "Chaves do assistente" })).toBeVisible();
 await print(page, info, "conectar-meu-assistente");
 await page.getByRole("button", { name: "Voltar", exact: true }).click();
 await linha("Espaço do casal").click();
 await expect(page.getByRole("region", { name: "Espaço do casal", exact: true })).toBeVisible();
 await abrir(page, "Configurações"); await linha("Tour").click();
 await expect(page.getByRole("dialog", { name: "Tour do FinanFlow" })).toBeVisible();
});

test("Sair fica só no Perfil, pede confirmação e só então encerra a sessão", async ({ page }, info) => {
 await page.goto("/");
 await page.addLocatorHandler(page.getByRole("button", { name: "Pular", exact: true }), async (x) => { await x.click(); });
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(senha);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const menu = page.getByRole("button", { name: "Abrir menu do perfil", exact: true });
 await menu.click();
 await expect(page.getByRole("menuitem", { name: "Perfil", exact: true })).toBeVisible();
 await expect(page.getByRole("menuitem", { name: /Sair/ })).toHaveCount(0);
 await menu.click();
 // Segundo fator: o administrador vê, dentro de Segurança; no Perfil não aparece.
 await abrir(page, "Configurações");
 expect(await linhas(page.locator(".aj-group").first())).toEqual(["Senha e biometria", "Segundo fator"]);
 await expect(page.getByText("Acesso realizado com sucesso.")).toHaveCount(0, { timeout: 15000 });
 await print(page, info, "configuracoes-admin");
 await abrir(page, "Perfil");
 await expect(page.getByText("Segundo fator")).toHaveCount(0);
 const sair = page.getByRole("button", { name: "Sair da conta", exact: true }), janela = page.getByRole("alertdialog");
 await sair.click(); await expect(janela).toContainText("Sair da conta?");
 await print(page, info, "sair-confirmacao", false);
 await janela.getByRole("button", { name: "Cancelar", exact: true }).click();
 expect((await page.request.get(`${base}/api/me`)).status()).toBe(200); // cancelar não encerra
 await sair.click(); await janela.getByRole("button", { name: "Sair", exact: true }).click();
 await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
 expect((await page.request.get(`${base}/api/me`)).status()).toBe(401);
});
