import { expect, test } from "@playwright/test";
import { actor, call, transaction, useActor } from "../financial-fixtures.js";

// Relatórios inteligentes: configuração, gerar agora, sininho e tela do relatório. Usuário "reminders", com a multiconta desligada.
test.use({ locale: "pt-BR" });
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
const PRINTS = process.env.PRINTS_RELATORIOS;
// PRINTS_RELATORIOS=<pasta> grava os prints: celular em 390px e PC em 1280px. "inteira" estica a janela até caber tudo.
async function print(page, info, nome, inteira) {
  if (!PRINTS) return;
  const mobile = info.project.name === "mobile", width = mobile ? 390 : 1280, padrao = mobile ? 844 : 900;
  await page.setViewportSize({ width, height: padrao });
  await page.waitForTimeout(nome === "sininho" ? 6000 : 1500); // abertura e "✓ Salvo" já passaram
  if (inteira) { await page.setViewportSize({ width, height: Math.max(padrao, await page.evaluate(() => (document.querySelector(".rel") || document.documentElement).scrollHeight)) }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400); }
  await page.screenshot({ path: `${PRINTS}/${nome}${mobile ? "" : "-pc"}.png` });
  await page.setViewportSize({ width, height: padrao });
}
const abrirConfig = async (page) => { await page.goto("/"); await page.evaluate(() => document.querySelector(".due-reminder")?.remove()); await page.getByRole("button", { name: "Configurações", exact: true }).locator("visible=true").first().click(); await page.getByRole("button", { name: /Relatórios inteligentes/ }).click(); };
const semCorte = async (page) => expect(await page.evaluate(() => [...document.querySelectorAll(".rel *, .aj *, .avisos *")].filter((e) => e.clientWidth && e.getBoundingClientRect().right > innerWidth + 1).length)).toBe(0);
async function limpar(request, base) { for (const item of (await call(request, base)).body.transactions) await call(request, `${base}/${item._id}`, undefined, "DELETE"); }
async function preparar(page, context, info) {
  const fixture = await actor(info.project.name, "reminders");
  await useActor(context, fixture);
  const base = `/api/spaces/${fixture.spaceId}/transactions`;
  await limpar(page.request, base);
  return { base, criar: async (extra) => expect((await call(page.request, base, transaction({ accountId: fixture.accountId, status: "pago", date: dia(-1), ...extra }))).status).toBe(201) };
}

test("Relatórios: ligar, salvar frequência e horário, e desligar", async ({ page, context }, info) => {
  await preparar(page, context, info);
  await abrirConfig(page);
  const liga = page.getByRole("switch", { name: "Receber relatórios" });
  await expect(liga).toHaveAttribute("aria-checked", "false");
  await liga.click();
  await expect(liga).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Diário", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Semanal", exact: true }).click();
  await page.getByLabel("Horário").fill("19:30");
  await page.getByLabel("Dia da semana").selectOption({ label: "Domingo" });
  await expect(page.getByText(/Chega todo dia às 19:30, sobre o dia anterior; todo domingo/)).toBeVisible();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("button", { name: "✓ Salvo" })).toBeVisible();
  await expect(page.getByText(/ainda não foi ligado/)).toBeVisible(); // servidor sem chaves de push
  await semCorte(page);
  await print(page, info, "configuracao", true);
  const salvo = (await call(page.request, "/api/reports/settings")).body.config;
  expect(salvo).toMatchObject({ ativo: true, frequencias: { diario: true, semanal: true, mensal: false }, hora: "19:30", diaSemana: 0 });
  await abrirConfig(page);
  await expect(page.getByLabel("Horário")).toHaveValue("19:30");
  await liga.click();
  await expect(liga).toHaveAttribute("aria-checked", "false");
  await expect(page.getByLabel("Horário")).toHaveCount(0);
  expect((await call(page.request, "/api/reports/settings")).body.config.ativo).toBe(false);
});

test("Relatórios: chega no sininho, abre, marca lido, confere e leva para lançar", async ({ page, context }, info) => {
  const { base, criar } = await preparar(page, context, info);
  await criar({ description: "Supermercado", amount: 1320.4, category: "Alimentação" });
  await criar({ description: "Gasolina", amount: 150, category: "Transporte" });
  await criar({ description: "Farmácia", amount: 48.9, category: "Saúde" });
  await criar({ description: "Freela", amount: 300, type: "receita", category: "Renda extra" });
  await criar({ description: "Conta de luz", amount: 189.9, status: "pendente", date: dia(3) });
  const { relatorio } = (await call(page.request, "/api/reports/generate", { tipo: "diario", fuso: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone) })).body;
  await page.goto("/");
  const sino = page.locator(".sino");
  await expect(sino).toHaveAccessibleName("Avisos: há aviso para ver");
  await sino.click();
  const item = page.getByRole("button", { name: /Relatório diário/ }).first();
  await expect(item).toContainText("Novo");
  await semCorte(page);
  await print(page, info, "sininho");
  await item.click();
  const tela = page.getByRole("dialog", { name: "Relatório diário" });
  await expect(tela).toContainText(/Ontem \(\d\d\/\d\d\) entrou R\$\s300,00 e saiu R\$\s1\.519,30, em 4 lançamentos\. Saldo total: R\$\s-219,30\./);
  await expect(tela.locator(".rel-veredito .neg")).toHaveCSS("color", "rgb(255, 163, 163)");
  await expect(tela).toContainText("Faltam 3 dias para Conta de luz vencer e o saldo não cobre");
  await expect(tela.getByRole("heading", { name: "Falta adicionar alguma coisa?" })).toBeVisible();
  await semCorte(page);
  await print(page, info, "relatorio", true);
  await expect.poll(async () => (await call(page.request, "/api/reports")).body.naoLidos).toBe(0);
  await tela.getByRole("button", { name: "Tá tudo lançado" }).click();
  await expect(tela.getByText(/Conferido em/)).toBeVisible();
  const guardado = (await call(page.request, "/api/reports")).body.relatorios.find((r) => r.id === relatorio.id);
  expect(guardado.lido).toBe(true); expect(guardado.conferidoEm).toBeTruthy();
  await tela.getByRole("button", { name: "Adicionar lançamento" }).click();
  await expect(tela).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Novo lançamento" })).toBeVisible();
  await limpar(page.request, base);
});

test("Relatórios: dia sem lançamento é honesto; o toque no aviso abre direto e o olho esconde os valores", async ({ page, context }, info) => {
  await preparar(page, context, info);
  await page.addInitScript(() => localStorage.setItem("finanflow_hide_values", "true"));
  const { relatorio } = (await call(page.request, "/api/reports/generate", { tipo: "semanal" })).body;
  await page.goto(`/?relatorio=${relatorio.id}`);
  const tela = page.getByRole("dialog", { name: "Relatório semanal" });
  await expect(tela).toContainText("Nenhum lançamento na semana de");
  await expect(tela).toContainText("Saldo total: R$ ••••");
  await expect(tela).not.toContainText("1.000,00");
  await expect(tela.getByText("Falta adicionar alguma coisa?")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await page.keyboard.press("Escape");
  await expect(tela).toHaveCount(0);
  await page.goto(`/?relatorio=${"a".repeat(24)}`);
  await expect(page.getByRole("alert")).toContainText("Relatório não encontrado.");
});

test("Relatórios: notificação negada não quebra nada; o relatório segue no app", async ({ page, context }, info) => {
  await preparar(page, context, info);
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (consulta) => (consulta === "(display-mode: standalone)" ? { matches: true, addEventListener() {}, removeEventListener() {} } : original(consulta));
    window.Notification = class { static permission = "default"; static async requestPermission() { window.pediu = (window.pediu || 0) + 1; this.permission = "denied"; return "denied"; } };
  });
  await page.route("**/api/reports/settings", async (route) => { if (route.request().method() !== "GET") return route.continue(); const resposta = await route.fetch(); return route.fulfill({ json: { ...(await resposta.json()), pushKey: "BPubTeste" } }); });
  await abrirConfig(page);
  expect(await page.evaluate(() => window.pediu)).toBeUndefined(); // nunca na abertura
  const liga = page.getByRole("switch", { name: "Receber relatórios" });
  await liga.click();
  await expect(liga).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText(/As notificações estão bloqueadas neste aparelho/)).toBeVisible();
  expect(await page.evaluate(() => window.pediu)).toBe(1);
  await page.getByRole("button", { name: "Gerar agora" }).click();
  await expect(page.getByRole("dialog", { name: "Relatório diário" })).toContainText("Nenhum lançamento ontem");
  await page.getByRole("button", { name: "Fechar relatório" }).click();
  await liga.click();
  await expect(liga).toHaveAttribute("aria-checked", "false");
});
