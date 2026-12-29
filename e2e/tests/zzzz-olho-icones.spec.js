import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, month } from "../financial-fixtures.js";
// Pedido de 29/12/2026: olho pequeno e redondo no cartão marinho e símbolo por loja ou categoria nos lançamentos.
const dir = process.env.PRINTS_DIR;
const shot = async (page, info, nome, opcoes = {}) => {
 if (!dir) return;
 await page.waitForTimeout(700); fs.mkdirSync(dir, { recursive: true });
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png`, ...opcoes });
};
// [descrição, categoria, símbolo esperado, tipo, situação]
const LINHAS = [
 ["Shopee capinha", "Outras despesas", "shopee"],
 ["Mercado Livre fone", "Compras", "mercadolivre"],
 ["IFD*Restaurante", "Alimentação", "ifood"],
 ["Uber centro", "Transporte", "uber"],
 ["Presente da feira", "Outras despesas", "outras despesas"],
 ["AMAZON MKTPLC", "Outros", "amazon"],
 ["Magalu geladeira", "Compras", "magalu"],
 ["AliExpress cabo", "Outros", "aliexpress"],
 ["Aluguel", "Moradia", "moradia", "despesa", "pendente"],
 ["Farmácia", "Saúde", "saude"],
 ["Salário", "Salário", "salario", "receita"],
];
const olho = (alvo) => alvo.evaluate((el) => {
 const r = el.getBoundingClientRect(), s = el.querySelector("svg").getBoundingClientRect(), css = getComputedStyle(el);
 const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
 const toca = (dx, dy) => el.contains(document.elementFromPoint(cx + dx, cy + dy));
 return { largura: Math.round(r.width), altura: Math.round(r.height), raio: css.borderRadius, icone: Math.round(s.width),
  centrado: Math.abs(s.x + s.width / 2 - cx) < 0.6 && Math.abs(s.y + s.height / 2 - cy) < 0.6,
  toque44: [toca(-21, 0), toca(21, 0), toca(0, -21), toca(0, 21)].join() };
});
// O botão afunda ao toque (scale): expect.poll espera a animação terminar antes de cobrar a medida exata.
const CERTO = { largura: 32, altura: 32, raio: "50%", icone: 16, centrado: true, toque44: "true,true,true,true" };
const sobra = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("olho pequeno e redondo; cada lançamento com o símbolo da loja ou da categoria", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "voice"));
 // Lista de exemplo só na resposta: nada é gravado no banco de teste.
 await page.route(/\/api\/spaces\/[^/]+\/transactions(\?.*)?$/, async (route) => {
  if (route.request().method() !== "GET") return route.fallback();
  const resposta = await route.fetch(); const corpo = await resposta.json();
  const transactions = LINHAS.map(([description, category, , type = "despesa", status = "pago"], i) => ({ _id: `${i}`.padStart(24, "a"), type, description, category, status, amount: 40 + i, date: `${month()}-10`, recurrence: "none", installmentCount: 1, createdAt: `2026-01-01T00:00:${59 - i}.000Z` }));
  return route.fulfill({ response: resposta, json: { ...corpo, transactions } });
 });
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 const aba = (nome) => page.locator(info.project.name === "mobile" ? ".bottom-bar" : ".sidebar-nav").getByRole("button", { name: nome, exact: true }).click();
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
 await expect(page.locator("#abertura")).toHaveCount(0, { timeout: 15000 });
 const recentes = page.locator(".recent-panel");
 await expect(recentes.locator(".recent-item")).toHaveCount(5);
 await shot(page, info, "inicio", { fullPage: true });
 await aba("Lançamentos");
 await expect(page.locator(".transaction-row")).toHaveCount(LINHAS.length);
 await shot(page, info, "lancamentos", { fullPage: true });
 await aba("Contas");
 await expect(page.locator(".multi-eye")).toBeVisible();
 await shot(page, info, "contas");
 await expect.poll(() => olho(page.locator(".multi-eye")), "Contas").toEqual(CERTO);
 expect(await sobra(page)).toBe(0);
 await page.locator(".multi-eye").click();
 await expect(page.locator(".multi-accounts-total")).toContainText("••••");
 await shot(page, info, "contas-escondido");
 await expect.poll(() => olho(page.locator(".multi-eye")), "Contas escondido").toEqual(CERTO);
 await page.locator(".multi-eye").click();
 for (const nome of ["Lançamentos", "Início"]) {
  await aba(nome);
  await page.locator(".saldo-eye").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect.poll(() => olho(page.locator(".saldo-eye")), nome).toEqual(CERTO);
  expect(await sobra(page)).toBe(0);
  const lista = nome === "Início" ? LINHAS.slice(0, 5) : LINHAS;
  for (const [descricao, , simbolo] of lista) {
   const linha = page.locator(nome === "Início" ? ".recent-item" : ".transaction-row").filter({ hasText: descricao });
   await expect.soft(linha.locator("[data-simbolo]"), `${nome}: ${descricao}`).toHaveAttribute("data-simbolo", simbolo);
  }
 }
});
