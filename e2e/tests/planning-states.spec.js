import { test, expect } from "@playwright/test";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Regressão do "Planejamento em branco": a tela é aberta com a API real (Mongo + backend de verdade), no computador e no celular.
// Cobre dados reais, formato inesperado vindo da API e falha da API: em nenhum caso a página pode ficar em branco.
// No celular, Planejamento é um atalho do Início; no computador, fica no menu lateral.
const openPlanning = async page => {
  if (page.viewportSize().width <= 720) { await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: "Início", exact: true }).click(); await page.locator(".home-actionrow").getByRole("button", { name: "Planejamento", exact: true }).click(); return; }
  await page.getByRole("button", { name: /^(Planejamento|Planejar)$/ }).first().click();
};
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async button => { await button.click(); });
});
function watch(page) {
  const errors = [], logs = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") logs.push(message.text()); });
  return { errors, logs };
}
// Rotas registradas depois valem primeiro no Playwright: por isso a interceptação entra (setup) depois do useActor.
async function open(page, context, info, setup) {
  const fixture = await actor(info.project.name, "finance");
  await useActor(context, fixture);
  if (setup) await setup();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  return fixture;
}
test("Planejamento abre com dados reais, com e sem histórico, sem exceção", async ({ page, context }, info) => {
  const seen = watch(page);
  await open(page, context, info);
  await openPlanning(page);
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  // Fora do vermelho (sem dívida ativa e com saldo positivo) a parte de dívidas não aparece; o vermelho está em zzzz-mentor-tour.spec.js.
  await expect(page.getByRole("region", { name: "Mentor: RESUMO DO MÊS" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /dívidas/i })).toHaveCount(0);
  expect(seen.errors).toEqual([]);
  // Receitas e despesas em vários meses pela API real; a tela precisa continuar abrindo.
  const spaces = (await call(page.request, "/api/spaces")).body.spaces;
  const space = spaces.find(item => item.type === "individual")._id;
  for (const offset of [-3, -2, -1]) {
    const now = new Date(), date = new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, 10));
    const day = date.toISOString().slice(0, 10);
    expect((await call(page.request, `/api/spaces/${space}/transactions`, transaction({ type: "receita", description: "Salário histórico", amount: 3000, date: day, status: "pago", category: "Salário", requestId: `plan-in-${info.project.name}-${offset}` }))).status).toBe(201);
    expect((await call(page.request, `/api/spaces/${space}/transactions`, transaction({ description: "Mercado histórico", amount: 800, date: day, status: "pago", requestId: `plan-out-${info.project.name}-${offset}` }))).status).toBe(201);
  }
  await page.reload();
  await openPlanning(page);
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  await expect(page.getByText("Base insuficiente")).toHaveCount(0);
  expect(seen.errors).toEqual([]);
});
test("formato inesperado do plano de dívidas mostra aviso com caminho de volta, nunca página em branco", async ({ page, context }, info) => {
  const seen = watch(page);
  await open(page, context, info, () => context.route("**/api/spaces/*/debt-plan", async route => {
    const response = await route.fetch();
    const body = await response.json();
    // Dívida sem situação: formato que a API não deveria devolver, mas que documentos antigos podem ter.
    body.debts = [{ id: "x", name: "Dívida antiga", originalBalance: 1000, currentBalance: 1000, minimumPayment: 100, ownerUserId: "u" }];
    body.summary = { ...body.summary, original: 1000, remaining: 1000 };
    await route.fulfill({ response, json: body });
  }));
  await openPlanning(page);
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível mostrar o plano de dívidas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tentar novamente" }).first()).toBeVisible();
  const technical = seen.logs.filter(text => text.includes("planning_render_failed"));
  expect(technical.length).toBeGreaterThan(0);
  expect(technical.join(" ")).not.toMatch(/Dívida antiga|1000/);
});
test("falha da API do plano de dívidas mostra o erro e mantém o resto do Planejamento", async ({ page, context }, info) => {
  await open(page, context, info, () => context.route("**/api/spaces/*/debt-plan", route => route.fulfill({ status: 500, json: { message: "Erro interno." } })));
  await openPlanning(page);
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: /Erro interno/ })).toBeVisible();
});
