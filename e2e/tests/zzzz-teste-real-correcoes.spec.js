import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Falhas do teste real de 01/01/2027: o olho esconde Início e Relatórios inteiros, e o chat de IA sem configuração não aparece.
const dir = process.env.PRINTS_DIR;
const agora = new Date(), dia = (meses, d) => new Date(agora.getFullYear(), agora.getMonth() + meses, d, 12).toLocaleDateString("en-CA");
const hoje = dia(0, agora.getDate()), REAIS = /R\$\s?-?\d/;
async function print(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(1500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png`, fullPage: true });
}
const tamanho = async (page, info) => { if (!dir) return; await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize(info.project.name === "mobile" ? { width: 400, height: 860 } : { width: 1280, height: 900 }); };
async function abrir(page, info, leque, lateral) {
 if (info.project.name === "mobile") {
  await page.getByRole("button", { name: /Novo: abrir atalhos/ }).click();
  await page.getByRole("menuitem", { name: leque }).click();
 } else await page.locator(".sidebar-nav").getByRole("button", { name: lateral, exact: true }).click();
}
// Texto, dicas (title) e rótulos do conteúdo: nada com "R$ número" pode sobrar.
const conteudo = (page) => page.locator(".main-content").evaluate((e) => [e.textContent, ...[...e.querySelectorAll("[title],[aria-label]")].flatMap((x) => [x.getAttribute("title"), x.getAttribute("aria-label")])].join(" | "));

test("olho fechado: nenhum valor à mostra no Início nem nos Relatórios; aberto, tudo volta", async ({ page, context }, info) => {
 test.setTimeout(90000);
 const f = await actor(info.project.name, "olho"); await useActor(context, f); await tamanho(page, info);
 const base = `/api/spaces/${f.spaceId}/transactions`;
 for (const extra of [
  { type: "receita", description: "Salário", amount: 3210, category: "Salário", date: hoje, status: "pago" },
  { description: "Aluguel", amount: 987.65, date: hoje, status: "pago" },
  { description: "Mercado do mês passado", amount: 432.1, category: "Mercado", date: dia(-1, 10), status: "pago" },
  { description: "Internet", amount: 119.9, date: dia(0, agora.getDate() + 5), status: "pendente" },
 ]) { const r = await call(page.request, base, transaction({ accountId: f.accountId, ...extra })); expect(r.status, JSON.stringify(r.body)).toBe(201); }
 const plano = await call(page.request, `/api/spaces/${f.spaceId}/debt-plan`);
 const divida = await call(page.request, `/api/spaces/${f.spaceId}/debts`, { name: "Empréstimo", originalBalance: "400", currentBalance: "400", minimumPayment: "100", dueDate: dia(1, 20), interestRateMonthly: "0", shared: false, revision: plano.body.revision });
 expect(divida.status).toBe(200);

 await page.goto("/");
 const recentes = page.locator(".recent-value"), saldoAtual = page.locator(".stat-card", { hasText: "Saldo atual" }).locator("strong");
 await expect(recentes.first()).toHaveText(REAIS);
 await expect(saldoAtual).toHaveText(REAIS);
 await expect(page.locator(".chart-current")).toHaveText(REAIS);
 await page.getByRole("button", { name: "Ocultar valores" }).click();
 for (const alvo of [recentes.first(), saldoAtual, page.locator(".chart-current"), page.locator(".chart-value-label").first()]) { await expect(alvo).toHaveText("••••"); await expect(alvo).toHaveCSS("filter", "none"); }
 expect(await conteudo(page)).not.toMatch(REAIS);
 await print(page, info, "inicio-olho-fechado");

 await abrir(page, info, /Relatórios/, "Relatórios");
 const nota = page.locator(".report-funds-note");
 await expect(nota).toContainText("••••");
 await expect(page.locator(".dp-report")).toContainText("Total inicial");
 for (const alvo of [".report-kpi > strong", ".category-report-list em", ".largest-expense-list em", ".report-month > small", ".comparison-list .data-row > strong"]) { await expect(page.locator(alvo).first()).toContainText("••••"); await expect(page.locator(alvo).first()).toHaveCSS("filter", "none"); }
 await expect(page.locator(".report-chart-label").first()).toHaveText("••••");
 expect(await conteudo(page)).not.toMatch(REAIS);
 await print(page, info, "relatorios-olho-fechado");

 await page.evaluate(() => localStorage.clear()); await page.reload();
 await abrir(page, info, /Relatórios/, "Relatórios");
 await expect(nota).toHaveText(/R\$\s0,00.*R\$\s0,00/);
 await expect(page.locator(".report-kpi.income strong").first()).toHaveText(/R\$\s3\.210,00/);
 await expect(page.locator(".main-content")).not.toContainText("••••");
 await print(page, info, "relatorios-olho-aberto");
});

test("Assistente: sem chave de IA só o agente aparece; outros motivos continuam avisando", async ({ page, context }, info) => {
 const f = await actor(info.project.name, "olho"); await useActor(context, f); await tamanho(page, info);
 let reason = "unconfigured";
 await page.route("**/api/platform/features", async (route) => { const resposta = await route.fetch(), corpo = await resposta.json(); await route.fulfill({ response: resposta, json: { ...corpo, features: { ...corpo.features, assistente: true } } }); });
 await page.route("**/api/assistant/status", (route) => route.fulfill({ json: { available: false, reason } }));
 await page.goto("/");
 const pronto = page.waitForResponse("**/api/assistant/status");
 await abrir(page, info, /^Assistente/, "Assistente");
 await pronto;
 await expect(page.locator(".ast")).toHaveCount(0);
 await expect(page.getByText("Assistente indisponível")).toHaveCount(0);
 await expect(page.locator(".main-content").getByRole("textbox").first()).toBeVisible();
 await print(page, info, "assistente-sem-chave");
 reason = "disabled";
 await page.reload();
 await abrir(page, info, /^Assistente/, "Assistente");
 await expect(page.getByText("O assistente não está disponível no momento.")).toBeVisible();
});
