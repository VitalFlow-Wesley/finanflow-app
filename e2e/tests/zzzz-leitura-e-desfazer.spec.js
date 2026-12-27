import { test, expect } from "@playwright/test";
import { actor, useActor, call, base } from "../financial-fixtures.js";
import { ilegiveis } from "../contraste.js";
import fs from "node:fs";
// Teste geral de 27/12/2026: textos que sumiam no fundo e o aviso "Desfazer" que tapava botões por 10 segundos.
const dir = process.env.PRINTS_DIR;
const shot = async (page, info, nome) => {
 if (!dir) return;
 await page.waitForTimeout(700); fs.mkdirSync(dir, { recursive: true });
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
};
const entrar = async (page, context, info, tipo) => {
 await useActor(context, await actor(info.project.name, tipo));
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
 await expect(page.getByText("Preparando suas finanças")).toHaveCount(0, { timeout: 15000 });
};
const aba = (page, info, nome) => page.locator(info.project.name === "mobile" ? ".bottom-bar" : ".sidebar-nav").getByRole("button", { name: nome, exact: true }).click();
const legivel = async (alvo) => expect(await ilegiveis(alvo)).toEqual([]);

test("recuperar senha: a janela é legível (texto não some no fundo branco)", async ({ page }, info) => {
 await page.goto("/");
 await expect(page.getByText("Preparando suas finanças")).toHaveCount(0, { timeout: 15000 });
 await page.getByRole("button", { name: "Esqueci minha senha" }).click();
 const janela = page.getByRole("dialog", { name: "Recuperar senha" });
 await expect(janela).toBeVisible();
 await page.waitForTimeout(500);
 await legivel(janela);
 await shot(page, info, "recuperar-senha");
});

test("lançar falando e Contas: títulos legíveis; no PC, item ativo do menu e 'Ver todas' também", async ({ page, context }, info) => {
 await entrar(page, context, info, "voice");
 if (info.project.name !== "mobile") {
  await legivel(page.locator(".sidebar-nav button.active"));
  await legivel(page.getByRole("button", { name: "Ver todas" }));
  await shot(page, info, "menu-ativo");
 }
 await aba(page, info, "Contas");
 const cabeca = page.locator(".multi-accounts-head .eyebrow");
 await expect(cabeca).toBeVisible();
 await legivel(cabeca);
 await aba(page, info, "Lançamentos");
 await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
 await page.getByRole("button", { name: /Adicionar falando/ }).click();
 const voz = page.getByRole("region", { name: "Lançamento por voz" });
 await expect(voz).toBeVisible();
 await legivel(voz.locator(".eyebrow, h2").first());
 await legivel(voz.locator("h2"));
 await shot(page, info, "voz");
});

test("aviso Desfazer: dá para ler, não corta a palavra e não tapa o botão Novo nem outra tela", async ({ page, context }, info) => {
 await entrar(page, context, info, "voice");
 await aba(page, info, "Lançamentos");
 await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
 await page.getByRole("button", { name: /Lançamento manual/ }).click();
 const form = page.locator("form.transaction-form-panel");
 await form.getByLabel("Valor", { exact: true }).fill("1234");
 await form.getByLabel("Descrição", { exact: true }).fill("Teste do desfazer");
 await form.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Compras");
 await form.getByRole("button", { name: "Salvar lançamento", exact: true }).click();
 const barra = page.locator(".undo-bar");
 await expect(barra).toBeVisible();
 await expect(form).toHaveCount(0);
 await legivel(barra);
 expect((await barra.getByRole("button", { name: "Desfazer" }).boundingBox()).height, "o botão fica em uma linha só").toBeLessThan(50);
 await shot(page, info, "desfazer");
 // Dentro dos 10 segundos o caminho para outra tela funciona e o aviso não vai junto.
 if (info.project.name === "mobile") {
  await page.getByRole("button", { name: /Novo: abrir atalhos/ }).click();
  await page.getByRole("menuitem", { name: "Importar extrato", exact: true }).click({ timeout: 3000 });
 } else await aba(page, info, "Importar extrato");
 await expect(page.getByRole("heading", { name: "Importar extrato" })).toBeVisible();
 await expect(barra).toHaveCount(0);
});

test("PC no modo casal: as fotos dos dois não tapam o nome no menu lateral", async ({ browser, page, context }, info) => {
 test.skip(info.project.name === "mobile", "menu lateral só existe no PC");
 // Casal de teste só para esta conferência; desfeito no fim.
 const ctxB = await browser.newContext({ baseURL: base });
 await useActor(context, await actor(info.project.name, "partnerA")); await useActor(ctxB, await actor(info.project.name, "partnerB"));
 const casal = ((await call(page.request, "/api/spaces")).body.spaces || []).find((s) => s.type === "couple");
 if (!casal) { const conv = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" }); expect(conv.status).toBe(201); expect((await call(ctxB.request, `/api/invites/${conv.body.invite.code}/accept`, {})).status).toBe(200); }
 await entrar(page, context, info, "partnerA");
 await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
 await page.getByRole("menuitemradio", { name: /^Casal/ }).click();
 const fotos = page.locator(".sidebar-couple-avatars");
 await expect(fotos).toBeVisible();
 await expect(page.locator(".profile-trigger-copy")).toContainText("Modo casal");
 await shot(page, info, "menu-casal");
 const f = await fotos.boundingBox(), ultima = await fotos.locator(".user-avatar").last().boundingBox(), nome = await page.locator(".profile-trigger-copy strong").boundingBox();
 expect(nome.x, "o nome começa depois da última foto").toBeGreaterThanOrEqual(Math.max(f.x + f.width, ultima.x + ultima.width));
 const depois = ((await call(page.request, "/api/spaces")).body.spaces || []).find((x) => x.type === "couple");
 if (depois) await call(page.request, `/api/spaces/${depois._id}/members/me`, undefined, "DELETE");
 await ctxB.close();
});
