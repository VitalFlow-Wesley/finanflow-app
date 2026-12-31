import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { actor, useActor } from "../financial-fixtures.js";
// Card de entrada (primeira conta) e card "Nova conta" dentro do app, no visual claro.
const PRINTS = process.env.PRINTS_DIR;
const shot = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.waitForTimeout(900); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "celular" : "pc"}-${name}.png` }); } };
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async button => { await button.click(); });
});

test("card de entrada: sem conta aparece centralizado; escolhe o banco e a conta nasce principal", async ({ page, context }, info) => {
  await useActor(context, await actor(info.project.name, "accounts"));
  let criada = null;
  const posts = [];
  await page.route(/\/api\/spaces\/[^/]+\/accounts$/, async route => {
    const req = route.request();
    if (req.method() === "POST") { const body = req.postDataJSON(); posts.push(body); criada = { _id: "a1", name: body.name, balance: body.balance, kind: body.kind, bankCode: body.bankCode, isPrimary: true, userCreated: true }; return route.fulfill({ status: 201, json: { account: criada } }); }
    return route.fulfill({ json: { accounts: criada ? [criada] : [] } });
  });
  await page.goto("/");
  const card = page.getByRole("dialog", { name: "Criar sua primeira conta" });
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card.getByRole("heading", { name: "Crie sua primeira conta" })).toBeVisible();
  await expect(card.getByText("Escolha onde fica o dinheiro. Ela nasce como principal.")).toBeVisible();
  await expect(card.getByText("Suas finanças em fluxo")).toBeVisible();
  await expect(card.getByRole("switch")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  await card.getByRole("button", { name: /Escolher banco/ }).click();
  await card.getByRole("option", { name: /Nubank/ }).click();
  await shot(page, "entrada-card-primeira-conta", info);
  await card.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(posts).toHaveLength(1);
  expect(posts[0].bankCode).toBe("260");
});

test("Nova conta dentro do app: card claro centralizado, interruptor Conta principal ligado e Cancelar", async ({ page, context }, info) => {
  await useActor(context, await actor(info.project.name, "accounts"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  if (info.project.name === "mobile") await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: "Contas", exact: true }).click();
  else await page.getByRole("button", { name: "Contas", exact: true }).first().click();
  await page.getByRole("button", { name: /Nova conta/ }).first().click();
  const tela = page.getByRole("dialog", { name: "Nova conta" });
  await expect(tela.getByText("Banco, carteira ou cofre")).toBeVisible();
  await expect(tela.getByText("Primeira conta")).toHaveCount(0);
  const sw = tela.getByRole("switch", { name: "Conta principal" });
  await expect(sw).toBeChecked();
  await expect(tela.getByText("Será sua conta padrão no app")).toBeVisible();
  await expect.poll(() => sw.evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(31, 168, 90)");
  await tela.getByRole("button", { name: /Escolher banco/ }).click();
  await tela.getByRole("option", { name: /Nubank/ }).click();
  await shot(page, "nova-conta-no-app", info);
  await tela.getByRole("button", { name: "Cancelar" }).click();
  await expect(tela).toHaveCount(0);
});
