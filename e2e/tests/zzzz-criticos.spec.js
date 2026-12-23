import { test, expect } from "@playwright/test";
import { call } from "../financial-fixtures.js";
import fs from "node:fs";
// Defeitos críticos do teste real: ano absurdo travava a API pela tela, e a conta era apagada sem pedir a senha.
const dir = process.env.PRINTS_DIR, password = "Browser-test-only-947!";
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
async function novaPessoa(page, info, nome) {
 const email = `${nome}-${info.project.name}-${Date.now()}@example.test`;
 const r = await call(page.request, "/api/auth/register", { name: nome, email, password, acceptLegal: true });
 expect(r.status, JSON.stringify(r.body)).toBe(201);
 await call(page.request, "/api/me/tour", { seen: true }, "PATCH");
 const espaco = (await call(page.request, "/api/spaces")).body.spaces.find((item) => item.type === "individual")._id;
 await call(page.request, `/api/spaces/${espaco}/accounts`, { name: "Nubank", balance: 1000 });
 await page.goto("/");
 return email;
}
async function menu(page, item) {
 await expect(async () => {
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click({ timeout: 3000 });
 }).toPass({ timeout: 30000 });
}

test("data fora de 2000 a 2100 não passa da tela, nem com Repetir todo mês", async ({ page }, info) => {
 await novaPessoa(page, info, "datas");
 await page.locator(info.project.name === "mobile" ? ".bottom-nav, nav" : "nav, aside").getByRole("button", { name: "Lançamentos", exact: true }).first().click();
 const novo = page.getByRole("button", { name: "Novo lançamento", exact: true }); if (await novo.isVisible()) await novo.click();
 await page.getByRole("button", { name: /Lançamento manual/ }).click();
 const form = page.locator("form.transaction-form-panel"), data = form.getByLabel("Data / vencimento", { exact: true });
 await form.getByRole("button", { name: /^Mais/ }).click();
 let enviados = 0;
 page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/transactions")) enviados += 1; });
 await form.getByLabel("Descrição", { exact: true }).fill("Aluguel");
 await form.getByLabel("Valor", { exact: true }).fill("5000");
 await form.getByRole("checkbox", { name: "Repetir todo mês" }).check();
 for (const ruim of ["10/06/9999", "31/12/1999", "01/01/2101"]) {
  await data.fill(ruim);
  expect(await data.evaluate((el) => el.validationMessage), ruim).toBe("Use dd/mm/aaaa, com ano de 2000 a 2100.");
 }
 await data.fill("10/06/9999");
 await form.locator("button[type=submit], button.primary, button:has-text('Salvar')").last().click();
 await shot(page, info, "data-9999-recusada");
 expect(enviados).toBe(0);
 for (const boa of ["01/01/2000", "31/12/2100"]) { await data.fill(boa); expect(await data.evaluate((el) => el.validationMessage), boa).toBe(""); }
 expect((await call(page.request, "/api/health")).status).toBe(200);
});

test("apagar conta pede a senha, mostra o erro na própria janela e só então apaga", async ({ page }, info) => {
 const email = await novaPessoa(page, info, "apagar");
 await menu(page, "Configurações");
 await page.getByRole("button", { name: /^Dados e conta/ }).click();
 await page.getByRole("button", { name: /^Apagar conta/ }).click();
 const janela = page.getByRole("alertdialog"), apagar = janela.getByRole("button", { name: "Apagar minha conta", exact: true });
 const senha = janela.getByLabel("Sua senha", { exact: true });
 await expect(senha).toBeVisible();
 await janela.getByRole("textbox", { name: /digite APAGAR/ }).fill("APAGAR");
 await expect(apagar).toBeDisabled();
 await shot(page, info, "apagar-conta-pede-senha");
 await senha.fill("senha-errada"); await apagar.click();
 await expect(janela.getByRole("alert")).toHaveText("Senha incorreta. Sua conta não foi apagada.");
 await shot(page, info, "apagar-conta-senha-errada");
 const caixa = await janela.boundingBox(), tela = page.viewportSize();
 expect(caixa.x).toBeGreaterThanOrEqual(0); expect(caixa.x + caixa.width).toBeLessThanOrEqual(tela.width + 1);
 expect((await call(page.request, "/api/me")).status).toBe(200);
 await senha.fill(password); await apagar.click();
 await expect(janela).toHaveCount(0);
 await expect.poll(async () => (await call(page.request, "/api/auth/login", { email, password })).status).toBe(401);
});
