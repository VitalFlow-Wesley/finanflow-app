import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { linkDoEmail, mensagem } from "../correio.js";

// Confirmação por e-mail no cadastro, na tela: conferir o e-mail, login sem confirmar, link com a senha, sucesso e link que não vale mais.
const senha = "Senha-so-de-teste-947!", pasta = process.env.PRINTS_DIR;
const novo = (info, nome) => `${nome}-${info.project.name}-${Date.now()}@example.test`;
async function foto(page, info, nome) {
  if (!pasta) return;
  mkdirSync(pasta, { recursive: true });
  await page.setViewportSize(info.project.name === "mobile" ? { width: 400, height: 860 } : { width: 1280, height: 800 });
  await expect(page.locator("#abertura")).toHaveCount(0);
  await page.waitForTimeout(600); // a troca de tela desliza
  await page.screenshot({ path: join(pasta, `${nome}-${info.project.name === "mobile" ? "celular" : "pc"}.png`) });
}
const semRolagem = async (page) => expect(await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth].every((x) => x <= 1))).toBe(true);
async function cadastrarNaTela(page, email) {
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(1);
  await page.getByLabel("Nome", { exact: true }).fill("Pessoa Teste");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
}

test("cadastro: confira o e-mail, login avisa que falta confirmar, o link pede a senha e a pessoa entra", async ({ page, context }, info) => {
  const email = novo(info, "confirma");
  await page.goto("/"); await cadastrarNaTela(page, email);
  await expect(page.getByText(email)).toBeVisible(); await expect(page.getByText("spam")).toBeVisible();
  expect((await context.cookies()).filter((c) => c.name.includes("session"))).toEqual([]);
  await foto(page, info, "1-confira-seu-email"); await semRolagem(page);

  // Login antes de confirmar.
  await page.getByRole("button", { name: "Ir para Entrar" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(1);
  await expect(page.getByLabel("E-mail", { exact: true })).toHaveValue(email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123"); await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  await page.getByLabel("Senha", { exact: true }).fill(senha); await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("Falta confirmar seu e-mail.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reenviar e-mail de confirmação" })).toBeVisible(); await foto(page, info, "2-login-sem-confirmar"); await semRolagem(page);
  await page.getByRole("button", { name: "Reenviar e-mail de confirmação" }).click();
  await expect(page.getByText(/Se houver um cadastro esperando confirmação/)).toBeVisible();
  await expect(page.getByRole("button", { name: "✓ Pedido feito" })).toBeDisabled();

  // Link: abrir não chama a API; senha errada não gasta o link.
  const link = await linkDoEmail(email, /^Confirme/, 2), pedidos = [];
  page.on("request", (r) => { if (r.url().includes("/verify-email")) pedidos.push(r.url()); });
  await page.goto(link.pathname + link.search);
  await expect(page.getByRole("heading", { name: "Confirme seu e-mail" })).toBeVisible();
  await page.waitForTimeout(500); expect(pedidos).toEqual([]);
  await foto(page, info, "3-link-pede-a-senha"); await semRolagem(page);
  await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123"); await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await expect(page.getByRole("alert")).toContainText("Senha incorreta"); await expect(page.getByRole("link", { name: "Esqueci minha senha" })).toBeVisible();
  await foto(page, info, "4-link-senha-errada");
  await page.getByLabel("Senha", { exact: true }).fill(senha); await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await expect(page.getByRole("heading", { name: "E-mail confirmado" })).toBeVisible();
  await foto(page, info, "5-confirmado"); await semRolagem(page);
  await page.getByRole("button", { name: "Entrar no FinanFlow" }).click();
  await expect(page.getByRole("button", { name: "Pular" })).toBeVisible({ timeout: 20000 }); // primeira entrada: tour
  expect(new URL(page.url()).pathname).toBe("/");

  // O mesmo link de novo: não vale mais.
  await context.clearCookies(); await page.goto(link.pathname + link.search);
  await page.getByLabel("Senha", { exact: true }).fill(senha); await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await expect(page.getByRole("heading", { name: "Este link não vale mais" })).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
  await foto(page, info, "6-link-invalido"); await semRolagem(page);
  await page.getByRole("button", { name: "Enviar novo link" }).click(); await expect(page.getByLabel("E-mail", { exact: true })).toBeFocused();
  await page.getByLabel("E-mail", { exact: true }).fill(email); await page.getByRole("button", { name: "Enviar novo link" }).click();
  await expect(page.getByText(/Se houver um cadastro esperando confirmação/)).toBeVisible();
  await page.getByRole("button", { name: "Ir para Entrar" }).click();
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
});

test("e-mail que já tem conta: a tela é a mesma e o aviso leva a recuperar a senha", async ({ page }, info) => {
  const email = `${info.project.name}.user@example.test`;
  await page.goto("/"); await cadastrarNaTela(page, email);
  await expect(page.getByText(/já (está|tem)/)).toHaveCount(0);
  const { html } = await mensagem(email, /já tem conta/), destino = new URL(/href="([^"]+recuperar-senha)"/.exec(html)[1]);
  await page.goto(destino.pathname);
  await expect(page.getByRole("dialog", { name: "Recuperar senha" })).toBeVisible();
  await page.getByRole("button", { name: "Fechar recuperação" }).click();
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("convite do casal: quem se cadastra pelo convite volta a ele depois de confirmar o e-mail", async ({ page }, info) => {
  const email = novo(info, "convidada");
  await page.goto("/convite-casal?code=FF-TESTE&from=Ana"); await cadastrarNaTela(page, email);
  await expect(page.getByText(/convite do casal continua valendo/)).toBeVisible(); await semRolagem(page);
  const link = await linkDoEmail(email); await page.goto(link.pathname + link.search);
  await page.getByLabel("Senha", { exact: true }).fill(senha); await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await page.getByRole("button", { name: "Entrar no FinanFlow" }).click();
  await expect(page).toHaveURL(/convite-casal\?code=FF-TESTE/);
});

test("as telas da confirmação cabem sem rolagem em tamanhos pequenos", async ({ page }, info) => {
  await page.goto("/"); await cadastrarNaTela(page, novo(info, "cabe"));
  const tamanhos = [[360, 640], [375, 667], [400, 860], [1280, 720]];
  for (const [width, height] of tamanhos) { await page.setViewportSize({ width, height }); await semRolagem(page); }
  await page.goto("/verificar-email?token=forjado");
  await expect(page.getByRole("heading", { name: "Confirme seu e-mail" })).toBeVisible();
  for (const [width, height] of tamanhos) { await page.setViewportSize({ width, height }); await semRolagem(page); }
});
