import { expect, test } from "@playwright/test";
import { actor, call, transaction, useActor } from "../financial-fixtures.js";

// Início igual ao modelo aprovado em 23/12/2026.
const hoje = () => new Date().toLocaleDateString("en-CA");
async function limpar(request, base, filtro) {
  const lista = await call(request, base);
  for (const item of lista.body.transactions.filter(filtro)) await call(request, `${base}/${item._id}`, undefined, "DELETE");
}

test("Início: cartão compacto, um olho só e saldo negativo sem frase nem percentual", async ({ page, context }, info) => {
  const fixture = await actor(info.project.name, "feedback");
  await useActor(context, fixture);
  const base = `/api/spaces/${fixture.spaceId}/transactions`;
  const criado = await call(page.request, base, transaction({ description: "Gasto grande", amount: 90000, date: hoje(), status: "pago", accountId: fixture.accountId }));
  expect(criado.status).toBe(201);
  await page.goto("/");
  const cartao = page.locator(".saldo-card");
  await expect(cartao.locator(".saldo-value")).toHaveText(/^R\$\s-/);
  await expect(cartao.locator(".saldo-value")).toHaveCSS("color", "rgb(255, 163, 163)");
  await expect(cartao).not.toContainText(/negativo|este mês|Principal/);
  await expect(cartao.locator(".saldo-item")).toHaveCount(2);
  expect((await cartao.boundingBox()).height).toBeLessThan(240);
  await expect(page.getByRole("button", { name: "Ocultar valores" })).toHaveCount(1);
  await page.getByRole("button", { name: "Ocultar valores" }).click();
  await expect(cartao.locator(".saldo-value")).toHaveText("••••");
  await page.getByRole("button", { name: "Mostrar valores" }).click();
  await expect(page.locator(".hero-quick .round-label")).toHaveText(["Nova transação", "Transferir", "Relatórios", "Planejamento", "Assistente", "Espaço do casal"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await limpar(page.request, base, (item) => item.description === "Gasto grande");
});

test("Início: Meta do mês só aparece com meta ativa e usa os valores reais", async ({ page, context }, info) => {
  const fixture = await actor(info.project.name, "feedback");
  await useActor(context, fixture);
  const base = `/api/spaces/${fixture.spaceId}/transactions`;
  await limpar(page.request, base, (item) => item.type === "meta");
  await page.goto("/");
  await expect(page.locator(".recent-panel h2")).toHaveText("Lançamentos recentes");
  await expect(page.getByText("Meta do mês")).toHaveCount(0);
  const meta = await call(page.request, base, { type: "meta", description: "Viagem", amount: 120, goalTarget: 480, date: hoje(), category: "Planejamento", status: "pago", recurrence: "none", installmentCount: 1, accountId: null });
  expect(meta.status).toBe(201);
  await page.reload();
  const cartao = page.locator(".meta-mes");
  await expect(cartao).toContainText(/Economizar R\$\s480,00/);
  await expect(cartao).toContainText(/R\$\s120,00 de R\$\s480,00/);
  await expect(cartao).toContainText("25%");
  await cartao.click();
  await expect(page.getByRole("heading", { name: "Metas e reservas" })).toBeVisible();
  await limpar(page.request, base, (item) => item.type === "meta");
});

test("Sininho: sem aviso não tem bolinha; com conta para vencer acende e lista o aviso", async ({ page, context }, info) => {
  const fixture = await actor(info.project.name, "feedback");
  await useActor(context, fixture);
  await context.route("**/api/announcements/current", (route) => route.fulfill({ json: { announcements: [] } }));
  const base = `/api/spaces/${fixture.spaceId}/transactions`;
  await limpar(page.request, base, (item) => item.status === "pendente");
  await page.goto("/");
  const sino = page.locator(".sino");
  await expect(sino).toHaveAccessibleName("Avisos");
  await expect(sino.locator("i")).toHaveCount(0);
  await sino.click();
  const painel = page.getByRole("dialog", { name: "Avisos" });
  await expect(painel).toContainText("Nenhum aviso por aqui ainda");
  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(sino).toBeFocused();
  expect((await call(page.request, base, transaction({ description: "Conta de luz", date: hoje(), reminderDays: [0] }))).status).toBe(201);
  await page.reload();
  await expect(sino.locator("i")).toHaveCount(1);
  await sino.click();
  await expect(painel).toContainText("Conta de luz");
  await expect(painel).toContainText("Vence hoje");
  await painel.getByRole("button", { name: /Conta de luz/ }).click();
  await expect(painel).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Lançamentos" })).toBeVisible();
  await limpar(page.request, base, (item) => item.description === "Conta de luz");
});
