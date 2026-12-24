import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Etapa 3 do layout claro: Planejamento e Relatórios.
const PRINTS = process.env.PRINTS_DIR;
const shot = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); const wide = info.project.name !== "mobile"; await page.setViewportSize({ width: wide ? 1280 : 400, height: Number(process.env.PRINT_H || 1500) }); await page.waitForTimeout(1800); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "celular" : "pc"}-${name}.png` }); } };
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async button => { await button.click(); });
});
async function seed(page, context, info) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await useActor(context, await actor(info.project.name, "finance"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  const spaces = (await call(page.request, "/api/spaces")).body.spaces;
  const space = spaces.find(item => item.type === "individual")._id;
  const tag = info.project.name;
  for (const offset of [-5, -4, -3, -2, -1, 0]) {
    const date = new Date(); date.setUTCDate(8); date.setUTCMonth(date.getUTCMonth() + offset);
    const day = date.toISOString().slice(0, 10);
    const salary = [3000, 3200, 2800, 3100, 2600, 3400][offset + 5];
    const rent = [1200, 1500, 3300, 1700, 2900, 1300][offset + 5];
    await call(page.request, `/api/spaces/${space}/transactions`, transaction({ type: "receita", description: "Salário", amount: salary, date: day, status: "pago", category: "Salário", requestId: `pr-in-${tag}-${offset}` }));
    await call(page.request, `/api/spaces/${space}/transactions`, transaction({ description: "Aluguel e contas", amount: rent, date: day, status: "pago", requestId: `pr-out-${tag}-${offset}` }));
  }
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ description: "Internet", amount: 120, status: "pendente", requestId: `pr-pend-${tag}` }));
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ type: "receita", description: "Freela", amount: 600, category: "Outros", status: "pendente", requestId: `pr-pendin-${tag}` }));
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ type: "meta", description: "Reserva de emergência", amount: 1500, goalTarget: 3000, category: "Planejamento", status: "pago", requestId: `pr-meta1-${tag}` }));
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ type: "meta", description: "Viagem", amount: 800, goalTarget: 1600, category: "Planejamento", status: "pago", requestId: `pr-meta2-${tag}` }));
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ description: "Mercado do mês", amount: 450, category: "Alimentação", status: "pago", requestId: `pr-food-${tag}` }));
  await call(page.request, `/api/spaces/${space}/transactions`, transaction({ description: "Cinema", amount: 130, category: "Lazer", status: "pago", requestId: `pr-fun-${tag}` }));
  await call(page.request, `/api/spaces/${space}/purchase-plans`, { item: "Geladeira nova", total: 3600, monthlyLimit: 400 });
  await call(page.request, `/api/spaces/${space}/purchase-plans`, { item: "Notebook", total: 4800, monthlyLimit: 800 });
  for (const [category, limit] of [["Alimentação", 500], ["Lazer", 100], ["Moradia", 3000]]) await call(page.request, `/api/spaces/${space}/category-limits`, { category, limit }, "PUT");
  await page.reload();
  await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
}
const go = async (page, label) => {
  if (page.viewportSize().width <= 720) {
    const nav = page.getByRole("navigation", { name: "Navegação principal" });
    await nav.getByRole("button", { name: "Início", exact: true }).click();
    await page.locator(".home-actionrow").getByRole("button", { name: label, exact: true }).click();
  } else await page.getByRole("button", { name: label === "Planejamento" ? /^(Planejamento|Planejar)$/ : label }).first().click();
};
test("Planejamento claro", async ({ page, context }, info) => {
  await seed(page, context, info);
  await go(page, "Planejamento");
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  const main = page.locator(".main-content");
  const css = (loc, prop) => loc.first().evaluate((el, p) => getComputedStyle(el)[p], prop);
  // fundo claro e sem rolagem lateral
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(247, 245, 238)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // cabeçalho do modelo
  await expect(page.getByRole("heading", { name: "Planejamento", level: 1 })).toBeVisible();
  await expect(page.getByText("Metas e reservas").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Mês do planejamento/ })).toBeVisible();
  // metas: cartão claro, valor da meta, guardado e porcentagem; barra marinho com detalhe dourado
  const meta = main.locator(".goal-card", { hasText: "Reserva de emergência" });
  await expect(meta).toBeVisible();
  expect(await css(meta, "backgroundColor")).toBe("rgb(255, 255, 255)");
  await expect(meta.getByText("Meta: R$ 3.000,00")).toBeVisible();
  await expect(meta.getByText("Guardado")).toBeVisible();
  await expect(meta.locator(".goal-pct")).toHaveText("50%");
  expect(await css(meta.locator(".goal-bar > i"), "borderRightColor")).toBe("rgb(209, 166, 75)");
  expect(await css(meta.locator(".goal-bar"), "height")).toBe("10px");
  await expect(main.locator(".goal-card", { hasText: "Viagem" }).locator(".goal-pct")).toHaveText("50%");
  // Posso comprar?: cartão marinho com o campo "Valor do item"
  const comprar = main.locator("section.purchase-check");
  await expect(comprar.getByLabel("Valor do item")).toBeVisible();
  expect(await css(comprar, "backgroundImage")).toContain("rgb(15, 27, 77)");
  // Planejar compra: item, valor, prazo em meses, valor por mês e previsão
  const planejar = main.locator("#planejar-compra");
  await expect(planejar.getByLabel("Prazo (meses)")).toBeVisible();
  const geladeira = planejar.locator(".purchase-plan-card", { hasText: "Geladeira nova" });
  await expect(geladeira).toContainText("em 9 meses");
  await expect(geladeira).toContainText("por mês");
  await expect(geladeira).toContainText("Previsão:");
  // limites por categoria: gasto, limite e porcentagem; passou do limite fica vermelho
  const limites = main.locator("section.category-limits");
  const alimentacao = limites.locator(".limit-row", { hasText: "Alimentação" });
  await expect(alimentacao).toContainText("R$ 450,00 de R$ 500,00");
  await expect(alimentacao.locator(".limit-pct")).toHaveText("90%");
  const lazer = limites.locator(".limit-row", { hasText: "Lazer" });
  await expect(lazer.locator(".limit-pct")).toHaveText("130%");
  expect(await css(lazer.locator(".limit-pct"), "color")).toBe("rgb(217, 59, 48)");
  expect(await css(lazer.locator(".goal-bar > i"), "backgroundColor")).toBe("rgb(217, 59, 48)");
  // resumo do mês: cartão marinho com Receitas, Despesas previstas e Sobra projetada
  const resumo = main.locator(".plan-summary-card");
  await expect(resumo).toContainText("Receitas");
  await expect(resumo).toContainText("Despesas previstas");
  await expect(resumo).toContainText("Sobra projetada");
  expect(await css(resumo, "backgroundImage")).toContain("rgb(15, 27, 77)");
  // nenhum campo escuro com letra clara fora do cartão marinho
  for (const field of await main.locator(".goal-form input, .purchase-plan-form input").all()) expect(await css(field, "backgroundColor")).toBe("rgb(255, 255, 255)");
  await shot(page, "planejamento", info);
});
test("Relatórios claro", async ({ page, context }, info) => {
  await seed(page, context, info);
  await go(page, "Relatórios");
  await expect(page.getByRole("heading", { name: "Receitas x despesas" })).toBeVisible();
  const main = page.locator(".main-content");
  const css = (loc, prop) => loc.first().evaluate((el, p) => getComputedStyle(el)[p], prop);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(247, 245, 238)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // cartões de resumo: aro colorido, número marinho
  expect(await css(main.locator(".report-kpi.income"), "borderTopColor")).toBe("rgb(31, 168, 90)");
  expect(await css(main.locator(".report-kpi.expense"), "borderTopColor")).toBe("rgb(217, 59, 48)");
  expect(await css(main.locator(".report-kpi.income strong"), "color")).toBe("rgb(15, 27, 77)");
  expect(await css(main.locator(".report-kpi.expense strong"), "color")).toBe("rgb(15, 27, 77)");
  // gráfico de evolução: verde acima de zero, vermelho abaixo (há meses positivos e negativos nos dados)
  await expect(main.locator(".report-line-chart")).toBeVisible();
  expect(await css(main.locator(".report-chart-up .report-chart-trace"), "stroke")).toBe("rgb(31, 168, 90)");
  expect(await css(main.locator(".report-chart-down .report-chart-trace"), "stroke")).toBe("rgb(217, 59, 48)");
  await shot(page, "relatorios", info);
});
// Topo dos Relatórios: seletor, Planilha, PDF e período sem borda dupla, sem encostar um no outro e sem corte.
test("Relatórios: topo limpo", async ({ page, context }, info) => {
  await seed(page, context, info);
  let liberar; const espera = new Promise((resolve) => { liberar = resolve; });
  await page.route(/\/debt-plans?(\?|$)/, async (route) => { await espera; await route.continue(); }); // segura o "Preparando PDF..."
  await go(page, "Relatórios");
  const acoes = page.locator(".reports-actions"), periodo = page.locator(".report-period").first();
  const mobile = info.project.name === "mobile";
  const medir = () => page.evaluate(() => {
    const seletor = document.querySelector(".reports-actions .dashboard-select");
    const itens = [seletor, ...document.querySelectorAll(".reports-actions .report-action"), document.querySelector(".report-period"), document.querySelector(".report-funds-note"), seletor.querySelector("button")];
    const cortado = [...document.querySelectorAll(".reports-actions button, .reports-actions button span, .report-period, .report-period *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").length;
    const estilo = (e) => { const s = getComputedStyle(e); return { borda: s.borderTopWidth, sombra: s.boxShadow, fundo: s.backgroundColor }; };
    return { caixas: itens.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), cortado, seletor: estilo(seletor), gatilho: estilo(seletor.querySelector("button")), periodo: estilo(document.querySelector(".report-period")), rola: document.documentElement.scrollWidth > innerWidth };
  });
  const conferir = async (largura) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await page.waitForTimeout(300);
    const m = await medir(), [sel, planilha, pdf, faixa, nota, gatilho] = m.caixas;
    expect(m.rola, `rolagem em ${largura}`).toBe(false);
    expect(m.cortado, `texto cortado em ${largura}`).toBe(0);
    expect([m.seletor.borda, m.seletor.sombra, m.gatilho.borda, m.gatilho.sombra]).toEqual(["0px", "none", "1px", "none"]);
    expect([m.periodo.borda, m.periodo.sombra, m.periodo.fundo]).toEqual(["0px", "none", "rgba(0, 0, 0, 0)"]);
    for (const caixa of [sel, planilha, pdf]) expect(Math.round(caixa.h)).toBe(44);
    expect(gatilho).toEqual(sel); // a pílula do seletor é uma só
    expect(sel.x).toBeCloseTo(nota.x, 0); // alinhado aos cartões
    expect(faixa.x).toBeCloseTo(nota.x, 0);
    await expect(page.locator(".report-period:visible")).toHaveCount(1); // "Gerado em" e "Espaço" só na impressão
    expect(planilha.y).toBeCloseTo(pdf.y, 0);
    expect(pdf.x - planilha.x - planilha.w).toBeCloseTo(10, 0);
    if (largura <= 720) {
      expect(planilha.w).toBeCloseTo(pdf.w, 0);
      expect(planilha.y - sel.y - sel.h).toBeCloseTo(10, 0);
      expect(sel.w).toBeCloseTo(nota.w, 0);
      expect(pdf.x + pdf.w).toBeCloseTo(nota.x + nota.w, 0);
    } else { expect(sel.y).toBeCloseTo(planilha.y, 0); expect(planilha.x - sel.x - sel.w).toBeCloseTo(10, 0); }
    expect(faixa.y - pdf.y - pdf.h).toBeGreaterThanOrEqual(12);
    expect(nota.y - faixa.y - faixa.h).toBeGreaterThanOrEqual(12);
  };
  const foto = async (nome) => { if (!PRINTS) return; await mkdir(PRINTS, { recursive: true }); await page.setViewportSize({ width: mobile ? 390 : 1280, height: mobile ? 844 : 900 }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(1200); await page.screenshot({ path: `${PRINTS}/${mobile ? "celular" : "pc"}-${nome}.png` }); };
  await expect(acoes.getByRole("button", { name: "Preparando PDF..." })).toBeDisabled();
  await foto("preparando-pdf");
  for (const largura of mobile ? [390, 360, 320] : [1280, 768]) await conferir(largura);
  liberar();
  await expect(acoes.getByRole("button", { name: "PDF", exact: true })).toBeEnabled();
  await foto("topo");
  for (const largura of mobile ? [390, 360, 320] : [1280, 768]) await conferir(largura);
  // o seletor continua com as mesmas opções e muda o período
  const antes = await periodo.locator("strong").innerText();
  await acoes.getByRole("button", { name: "Período do relatório" }).click();
  const opcoes = page.getByRole("listbox", { name: "Período do relatório" }).getByRole("option");
  await expect(opcoes).toHaveText(["Mês atual", "3 meses", "6 meses", "1 ano"]);
  if (mobile) for (const caixa of await opcoes.evaluateAll((lista) => lista.map((e) => e.getBoundingClientRect().height))) expect(caixa).toBeGreaterThanOrEqual(44);
  await foto("seletor-aberto");
  await expect(opcoes.first().locator("span")).toHaveCSS("color", "rgb(15, 27, 77)"); // marinho sobre branco
  await expect(page.getByRole("listbox", { name: "Período do relatório" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await opcoes.filter({ hasText: "3 meses" }).click();
  await expect(periodo.locator("strong")).not.toHaveText(antes);
});
