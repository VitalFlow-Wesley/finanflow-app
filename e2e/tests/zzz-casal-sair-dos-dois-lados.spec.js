import { test, expect } from "@playwright/test";
import { actor, useActor, call, base } from "../financial-fixtures.js";
import fs from "node:fs";
// Espaço do casal: sair desfaz o vínculo dos dois lados, "aguardando aceite" também sai, e nada vaza da largura.
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(600);
 const largura = page.viewportSize().width, original = page.viewportSize().height;
 const altura = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, window.innerHeight));
 await page.setViewportSize({ width: largura, height: Math.max(original, altura) });
 await page.evaluate(() => window.scrollTo(0, 0));
 await page.waitForTimeout(400);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
 await page.setViewportSize({ width: largura, height: original });
}
async function semVazamento(page) {
 await page.waitForTimeout(700);
 const r = await page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const raiz = document.querySelector(".aj-casal");
  const fora = [...raiz.querySelectorAll("*")].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && (b.right > w + 1 || b.left < -1); }).map((el) => `${el.tagName}.${el.className}`.slice(0, 60));
  return { rolagem: document.documentElement.scrollWidth - w, fora: fora.slice(0, 5) };
 });
 expect(r.rolagem, "rolagem horizontal").toBeLessThanOrEqual(0);
 expect(r.fora, "elementos fora da largura").toEqual([]);
}
async function abrirCasal(page) {
 await expect(async () => {
  const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true });
  if (await lembrete.isVisible().catch(() => false)) await lembrete.click();
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: "Configurações", exact: true }).click({ timeout: 3000 });
  await page.getByRole("button", { name: /^Espaço do casal: / }).click({ timeout: 3000 });
  await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}
const temCasal = async (req) => ((await call(req, "/api/spaces")).body.spaces || []).find((s) => s.type === "couple");
async function limpar(req) { const c = await temCasal(req); if (c) await call(req, `/api/spaces/${c._id}/members/me`, undefined, "DELETE"); }

test("casal: sair desfaz o vínculo dos dois lados e libera convite novo; aguardando aceite também sai", async ({ browser, page, context }, info) => {
 test.setTimeout(150000);
 const a = await actor(info.project.name, "partnerA"), b = await actor(info.project.name, "partnerB");
 await useActor(context, a);
 const ctxB = await browser.newContext({ baseURL: base }); await useActor(ctxB, b);
 const pageB = await ctxB.newPage();
 try {
  await limpar(page.request); await limpar(ctxB.request);
  await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
  await pageB.addLocatorHandler(pageB.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });

  // 1) sem parceiro
  await page.goto("/"); await abrirCasal(page);
  await expect(page.getByRole("button", { name: "Criar convite do casal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair do espaço compartilhado" })).toHaveCount(0);
  await semVazamento(page); await shot(page, info, "casal-sem-parceiro");

  // 2) aguardando aceite: tem "Sair", confirma, e volta ao estado sem parceiro
  const criado = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" });
  expect([200, 201]).toContain(criado.status);
  await page.reload(); await abrirCasal(page);
  await expect(page.getByRole("button", { name: "Aguardando aceite" })).toBeVisible();
  await semVazamento(page);
  await page.getByRole("button", { name: "Gerar novo link", exact: true }).last().click();
  await expect(page.getByText(/Código:/)).toBeVisible();
  await semVazamento(page); await shot(page, info, "casal-aguardando-aceite");
  const sairEspera = page.getByRole("button", { name: "Sair do espaço compartilhado", exact: true });
  await expect(sairEspera).toBeVisible();
  await sairEspera.click();
  const aviso = page.getByRole("alertdialog");
  await expect(aviso).toBeVisible();
  await shot(page, info, "casal-aguardando-confirmar-saida");
  await aviso.getByRole("button", { name: "Sair do espaço", exact: true }).click();
  await expect(aviso).toHaveCount(0);
  await expect.poll(async () => await temCasal(page.request), { timeout: 15000 }).toBeUndefined();
  await page.reload(); await abrirCasal(page);
  await expect(page.getByRole("button", { name: "Criar convite do casal" })).toBeVisible();

  // 3) vínculo completo: A convida, B aceita
  const conv = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" });
  expect(conv.status).toBe(201);
  expect((await call(ctxB.request, `/api/invites/${conv.body.invite.code}/accept`, {})).status).toBe(200);
  await page.reload(); await abrirCasal(page);
  await expect(page.getByRole("button", { name: "Sair do espaço compartilhado", exact: true })).toBeVisible();
  await semVazamento(page); await shot(page, info, "casal-vinculado");
  await pageB.goto("/"); await abrirCasal(pageB);
  await expect(pageB.getByRole("button", { name: "Sair do espaço compartilhado", exact: true })).toBeVisible();

  // 4) A sai pela tela: os dois lados ficam livres
  await page.getByRole("button", { name: "Sair do espaço compartilhado", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sair do espaço", exact: true }).click();
  await expect(page.getByRole("button", { name: "Criar convite do casal" }).or(page.getByRole("button", { name: "Início" }).first())).toBeVisible({ timeout: 15000 });
  await expect.poll(() => temCasal(page.request)).toBeUndefined();
  expect(await temCasal(ctxB.request), "o outro lado também saiu").toBeUndefined();
  // B, sem fazer nada, volta ao estado livre na própria tela (sondagem/foco) e já aceita um convite novo
  await pageB.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(pageB.getByRole("button", { name: "Criar convite do casal" })).toBeVisible({ timeout: 25000 });
  const novo = await call(page.request, "/api/spaces/couple", { partnerName: "Parceiro" });
  expect(novo.status).toBe(201);
  const aceite = await call(ctxB.request, `/api/invites/${novo.body.invite.code}/accept`, {});
  expect(aceite.status, JSON.stringify(aceite.body)).toBe(200);
  expect((await temCasal(ctxB.request))?.memberCount).toBe(2);
 } finally {
  await limpar(page.request).catch(() => {}); await limpar(ctxB.request).catch(() => {});
  await ctxB.close();
 }
});
