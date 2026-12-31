import { test, expect, request as pwRequest } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction, month, base } from "../financial-fixtures.js";
// Saldo negativo com o menos colado, assistente que lança/edita/exclui, lixeira com quem apagou, botão verde ao concluir.
const dir = process.env.PRINTS_DIR;
const br = (iso) => iso.split("-").reverse().join("/");
const cents = (valor) => String(Math.round(Number(valor) * 100));
async function fillMoney(campo, valor) { await campo.click(); for (let i = 0; i < 20; i++) await campo.press("Backspace"); await expect(campo).toHaveValue(""); await campo.pressSequentially(cents(valor)); }
async function shot(page, info, nome, { crescer = true } = {}) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 const arquivo = `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png`;
 if (!crescer) { await page.screenshot({ path: arquivo }); return; }
 await page.waitForTimeout(600);
 const largura = page.viewportSize().width, original = page.viewportSize().height;
 const altura = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
 await page.setViewportSize({ width: largura, height: Math.max(original, altura) });
 await page.evaluate(() => window.scrollTo(0, 0));
 await page.waitForTimeout(400);
 await page.screenshot({ path: arquivo });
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
async function irParaLancamentos(page) {
 if (page.viewportSize().width <= 720) await page.getByRole("button", { name: "Lançamentos", exact: true }).click();
 else await page.getByRole("button", { name: "Lançamentos", exact: true }).first().click();
}
const assistente = async (key) => {
 const ctx = await pwRequest.newContext({ baseURL: base, extraHTTPHeaders: { Authorization: `Bearer ${key}` } });
 return { ctx, fazer: async (path, body, method = body ? "POST" : "GET") => { const r = await ctx.fetch(`/api/assistant-api/v1/${path}`, { method, ...(body ? { data: body } : {}) }); return { status: r.status(), body: await r.json().catch(() => null) }; } };
};

test("assistente lança, edita e exclui; lixeira mostra quem apagou e restaura; permissões na tela", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const fixture = await actor(info.project.name, "voice");
 await useActor(context, fixture);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 await page.goto("/");
 const lista = await call(page.request, "/api/assistant-keys");
 test.skip(!lista.body?.available, "acesso do assistente indisponível para este usuário");
 const nova = await call(page.request, "/api/assistant-keys", { name: `Javis ${info.project.name}`, permissions: ["read", "create", "edit_own", "delete_own"], consent: true });
 expect(nova.status, JSON.stringify(nova.body)).toBe(201);
 const { ctx, fazer } = await assistente(nova.body.key);
 try {
  const feito = await fazer("transactions", { type: "despesa", description: "Café", amount: 48, date: `${month()}-12`, category: "Alimentação", status: "pago", requestId: `lix-${info.project.name}-${Date.now()}` });
  expect(feito.status, JSON.stringify(feito.body)).toBe(201);
  const id = feito.body.transaction.id;
  expect((await fazer(`transactions/${id}`, { amount: 4.8, description: "Café da manhã" }, "PATCH")).status).toBe(200);

  // o lançamento mostra quem editou por último
  await page.reload(); await irParaLancamentos(page);
  const linha = page.locator(".transaction-row", { hasText: "Café da manhã" });
  await expect(linha).toBeVisible();
  await expect(linha.getByText(/Editado por Assistente/)).toBeVisible();
  await shot(page, info, "lancamento-editado-pelo-assistente");

  // o assistente exclui: some da lista e vai para a lixeira
  expect((await fazer(`transactions/${id}`, undefined, "DELETE")).status).toBe(200);
  await page.reload(); await abrirConfig(page);
  await page.getByRole("button", { name: /^Lixeira/ }).click();
  const item = page.locator(".aj-trash-item", { hasText: "Café da manhã" });
  await expect(item).toBeVisible();
  await expect(item.getByText(/Excluído por Assistente \(Javis/)).toBeVisible();
  await shot(page, info, "lixeira");

  // restaurar: botão fica verde ("✓ Pronto") e o lançamento volta
  const restaurar = item.getByRole("button", { name: "Restaurar" });
  await restaurar.click();
  await expect(item.getByRole("button", { name: "✓ Pronto" })).toHaveAttribute("data-acao", "done");
  await expect.poll(() => item.getByRole("button", { name: "✓ Pronto" }).evaluate((el) => getComputedStyle(el).backgroundColor), { timeout: 700 }).toBe("rgb(31, 168, 90)");
  await shot(page, info, "lixeira-restaurar-verde", { crescer: false });
  await expect(page.locator(".aj-trash-item", { hasText: "Café da manhã" })).toHaveCount(0, { timeout: 10000 });
  await page.reload(); await irParaLancamentos(page);
  await expect(page.locator(".transaction-row", { hasText: "Café da manhã" })).toBeVisible();

  // tela Conectar meu assistente: o dono liga/desliga editar e excluir
  await abrirConfig(page);
  await page.getByRole("button", { name: /^Conectar meu assistente/ }).click();
  const excluir = page.getByRole("switch", { name: /Excluir lançamentos/ });
  await expect(excluir).toBeChecked();
  await expect(page.getByRole("switch", { name: /Editar lançamentos/ })).toBeChecked();
  await shot(page, info, "acesso-do-assistente");
  await page.locator("label.aa-toggle", { hasText: /Excluir lançamentos/ }).click();
  await expect(excluir).not.toBeChecked();
  await expect.poll(async () => (await fazer(`transactions/${id}`, undefined, "DELETE")).status).toBe(403);
  await page.locator("label.aa-toggle", { hasText: /Excluir lançamentos/ }).click();
  await expect(excluir).toBeChecked();
  await expect.poll(async () => (await fazer(`transactions/${id}`, undefined, "DELETE")).status).toBe(200);
  await expect.poll(async () => ((await call(page.request, `/api/spaces/${fixture.spaceId}/trash`)).body.items || []).some((row) => row.description === "Café da manhã")).toBe(true);
 } finally {
  await ctx.dispose();
  const chaves = (await call(page.request, "/api/assistant-keys")).body?.keys || [];
  for (const chave of chaves.filter((k) => !k.revokedAt && /^Javis/.test(k.name))) await call(page.request, `/api/assistant-keys/${chave.id}`, undefined, "DELETE");
 }
});

test("saldo negativo com o menos colado e botão verde ao concluir salvar e excluir", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const fixture = await actor(info.project.name, "finance");
 await useActor(context, fixture);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (b) => { await b.click(); });
 const grande = await call(page.request, `/api/spaces/${fixture.spaceId}/transactions`, transaction({ description: "Notebook", amount: 9999999.49, status: "pago", date: `${month()}-05` }));
 expect(grande.status, JSON.stringify(grande.body)).toBe(201);
 try {
  await page.goto("/");
  const saldo = page.locator(".saldo-value").first();
  await expect(saldo).toBeVisible();
  const texto = (await saldo.innerText()).replace(/\s+/g, " ").trim();
  expect(texto).toMatch(/^R\$ -[\d.]+,\d{2}$/);
  expect(texto).not.toContain("−");
  await expect(saldo.locator("span")).toHaveCount(0);
  await shot(page, info, "saldo-negativo");

  // botão verde ao salvar
  await irParaLancamentos(page);
  const novo = page.getByRole("button", { name: "Novo lançamento", exact: true });
  if (await novo.isVisible()) await novo.click();
  await page.getByRole("button", { name: /Lançamento manual/ }).click();
  const form = page.locator("form.transaction-form-panel");
  await form.getByRole("button", { name: /^Mais/ }).click();
  await form.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("despesa");
  await form.getByLabel("Descrição", { exact: true }).fill("Almoço");
  await fillMoney(form.getByLabel("Valor", { exact: true }), "12.34");
  await form.getByLabel("Data / vencimento", { exact: true }).fill(br(`${month()}-10`));
  await form.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Moradia");
  await form.getByRole("combobox", { name: "Status", exact: true }).selectOption("pago");
  await form.getByRole("button", { name: "Salvar lançamento", exact: true }).click();
  const pronto = form.getByRole("button", { name: "✓ Pronto" });
  await expect(pronto).toBeVisible();
  await expect(pronto).toHaveAttribute("data-acao", "done");
  await expect.poll(() => pronto.evaluate((el) => getComputedStyle(el).backgroundColor), { timeout: 700 }).toBe("rgb(31, 168, 90)");
  await shot(page, info, "botao-verde-salvar", { crescer: false });
  await expect(form).not.toBeVisible({ timeout: 10000 });

  // botão verde ao excluir (e o valor negativo da saída fica com o menos depois do cifrão)
  const linha = page.locator(".transaction-row", { hasText: "Almoço" });
  await expect(linha).toBeVisible();
  await expect(linha.locator(".transaction-value em")).toHaveText(/^R\$\s-12,34$/);
  await linha.getByRole("button", { name: "Excluir", exact: true }).click();
  const aviso = page.getByRole("alertdialog");
  await expect(aviso).toBeVisible();
  // antes de concluir, o botão de excluir é VERMELHO (ação de apagar)
  const botaoExcluir = aviso.locator(".confirmation-danger");
  const corBotao = async () => (await botaoExcluir.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g).slice(0, 3).map(Number);
  const [vr, vg, vb] = await corBotao();
  expect(vr, `vermelho antes de concluir (rgb ${vr},${vg},${vb})`).toBeGreaterThan(150);
  expect(vg).toBeLessThan(90);
  expect(vb).toBeLessThan(90);
  await shot(page, info, "botao-excluir-vermelho", { crescer: false });
  await botaoExcluir.click();
  const feitoExcluir = aviso.getByRole("button", { name: "✓ Pronto" });
  await expect(feitoExcluir).toBeVisible();
  await expect.poll(() => feitoExcluir.evaluate((el) => getComputedStyle(el).backgroundColor), { timeout: 700 }).toBe("rgb(31, 168, 90)");
  await shot(page, info, "botao-verde-excluir", { crescer: false });
  await expect(aviso).toHaveCount(0, { timeout: 10000 });
  await expect(linha).toHaveCount(0);
 } finally {
  const itens = (await call(page.request, `/api/spaces/${fixture.spaceId}/transactions`)).body?.transactions || [];
  for (const item of itens.filter((t) => t.description === "Notebook")) await call(page.request, `/api/spaces/${fixture.spaceId}/transactions/${item._id}`, undefined, "DELETE");
 }
});
