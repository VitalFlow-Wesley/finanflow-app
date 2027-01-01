import { test, expect } from "@playwright/test";
import { call } from "../financial-fixtures.js";
import fs from "node:fs";
import { cadastrar } from "../correio.js";
// Primeiro uso: formulário curto (valor, descrição, categoria) e despesa de hoje já paga, com o saldo mudando na hora.
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 if (info.project.name === "mobile") await page.setViewportSize({ width: 400, height: 839 });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
async function abrir(page, info, nome) {
 const email = `${nome}-${info.project.name}-${Date.now()}@example.test`;
 const r = await cadastrar((caminho, corpo) => call(page.request, caminho, corpo), { name: nome, email, password: "Browser-test-only-947!", acceptLegal: true });
 expect(r.status, JSON.stringify(r.body)).toBe(200);
 await call(page.request, "/api/me/tour", { seen: true }, "PATCH");
 const espaco = (await call(page.request, "/api/spaces")).body.spaces.find((item) => item.type === "individual")._id;
 await call(page.request, `/api/spaces/${espaco}/accounts`, { name: "Nubank", balance: 1000 });
 await page.goto("/");
 await irPara(page, info, "Lançamentos");
 const novo = page.getByRole("button", { name: "Novo lançamento", exact: true }); if (await novo.isVisible()) await novo.click();
 await page.getByRole("button", { name: /Lançamento manual/ }).click();
 return page.locator("form.transaction-form-panel");
}
const irPara = (page, info, nome) => page.locator(info.project.name === "mobile" ? ".bottom-nav, nav" : "nav, aside").getByRole("button", { name: nome, exact: true }).first().click();

test("lançamento novo mostra só valor, descrição e categoria; o resto fica em Mais", async ({ page }, info) => {
 const form = await abrir(page, info, "curto");
 await expect(form.locator("input:visible, select:visible")).toHaveCount(3);
 for (const campo of ["Valor", "Descrição"]) await expect(form.getByLabel(campo, { exact: true })).toBeVisible();
 await expect(form.getByRole("combobox", { name: "Categoria", exact: true })).toBeVisible();
 const mais = form.getByRole("button", { name: /^Mais/ });
 await expect(mais).toHaveAttribute("aria-expanded", "false");
 await expect(mais).toContainText("Despesa · hoje · paga");
 await shot(page, info, "formulario-curto");
 await mais.click();
 await expect(mais).toHaveAttribute("aria-expanded", "true");
 for (const campo of ["Data / vencimento", "Hora", "Observação (opcional)", "Repetir todo mês"]) await expect(form.getByLabel(campo, { exact: true })).toBeVisible();
 for (const campo of ["Tipo", "Status", "Forma de pagamento", "Parcelamento"]) await expect(form.getByRole("combobox", { name: campo, exact: true })).toBeVisible();
 // "Mais" fica logo depois da categoria e abre os campos abaixo dele, começando pelo Tipo.
 const topo = async (alvo) => (await alvo.boundingBox()).y;
 expect(await topo(mais)).toBeLessThan(await topo(form.getByRole("combobox", { name: "Tipo", exact: true })));
 expect(await topo(form.getByRole("combobox", { name: "Tipo", exact: true }))).toBeLessThan(await topo(form.getByLabel("Data / vencimento", { exact: true })));
 await expect(form.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("pago");
 await shot(page, info, "mais-aberto");
 await form.getByLabel("Data / vencimento", { exact: true }).fill("31/12/2099");
 await expect(form.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("pendente");
 await shot(page, info, "data-futura-pendente");
 await mais.click();
 await expect(mais).toContainText("31/12/2099 · pendente");
});

test("despesa de hoje nasce paga e o saldo muda antes de o servidor responder", async ({ page }, info) => {
 const form = await abrir(page, info, "paga");
 await form.getByLabel("Valor", { exact: true }).fill("5000");
 await form.getByLabel("Descrição", { exact: true }).fill("Mercado da semana");
 await form.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("Alimentação");
 let soltar; const presa = new Promise((resolve) => { soltar = resolve; });
 let enviado;
 await page.route(/\/transactions$/, async (route) => {
  if (route.request().method() !== "POST") return route.continue();
  enviado = route.request().postDataJSON(); await presa; await route.continue();
 });
 await form.getByRole("button", { name: "Salvar lançamento", exact: true }).click();
 await expect(form).not.toBeVisible();
 await irPara(page, info, "Início");
 await expect(page.locator(".saldo-card").first()).toContainText(/R\$\s*950,00/);
 expect(enviado.status).toBe("pago");
 await shot(page, info, "saldo-na-hora");
 const resposta = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/transactions"));
 soltar();
 expect((await (await resposta).json()).transaction.status).toBe("pago");
 await expect(page.locator(".saldo-card").first()).toContainText(/R\$\s*950,00/);
});
