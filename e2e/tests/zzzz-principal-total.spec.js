import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call } from "../financial-fixtures.js";
// Botão único Principal/Total no cartão de saldo do Início: mostra o destino e só existe com mais de uma conta ativa.
const dir = process.env.PRINTS_DIR;
async function print(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
test("Início: o botão Principal/Total troca o saldo do cartão na hora", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "saldo"), contas = `/api/spaces/${eu.spaceId}/accounts`;
 await useActor(context, eu);
 const cartao = page.locator(".balance-focus"), botao = cartao.locator(".balance-view-toggle"), saldo = cartao.locator(".saldo-value"), rotulo = cartao.locator(".saldo-label span");
 // Uma conta só: sem botão, e o cartão mostra o saldo total.
 await page.goto("/");
 await expect(saldo).toHaveText(/1\.000,00/); await expect(rotulo).toHaveText("Saldo total"); await expect(botao).toHaveCount(0);

 expect((await call(page.request, contas, { name: "Nubank", balance: 250.5, kind: "corrente", bankCode: "260" })).status).toBe(201);
 await page.goto("/");
 // Abre em Principal; o botão mostra para onde vai.
 await expect(botao).toHaveText("Total"); await expect(rotulo).toHaveText("Saldo da conta principal"); await expect(saldo).toHaveText(/1\.000,00/);
 await print(page, info, "inicio-principal");
 await botao.click();
 await expect(botao).toHaveText("Principal", { timeout: 1000 }); await expect(rotulo).toHaveText("Saldo total"); await expect(saldo).toHaveText(/1\.250,50/, { timeout: 1000 });
 await print(page, info, "inicio-total");
 // Escolha salva, a mesma de Lançamentos.
 await page.reload();
 await expect(botao).toHaveText("Principal"); await expect(saldo).toHaveText(/1\.250,50/);
 await botao.click();
 await expect(botao).toHaveText("Total"); await expect(saldo).toHaveText(/1\.000,00/);
 // Com o olho fechado a troca continua funcionando sem revelar valores.
 await cartao.locator(".saldo-eye").click(); await botao.click();
 await expect(rotulo).toHaveText("Saldo total"); await expect(saldo).toHaveText("••••");
 await cartao.locator(".saldo-eye").click(); await botao.click();

 const medida = await cartao.evaluate((c) => { const b = c.querySelector(".balance-view-toggle").getBoundingClientRect(), q = c.getBoundingClientRect(), v = c.querySelector(".saldo-value").getBoundingClientRect(), s = c.querySelector(".saldo-split").getBoundingClientRect(); return { dentro: b.left >= q.left && b.right <= q.right, abaixo: b.top >= v.bottom - 1, acima: b.bottom <= s.top, altura: c.querySelector(".balance-view-toggle").offsetHeight, sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
 expect(medida).toMatchObject({ dentro: true, abaixo: true, acima: true }); expect(medida.altura).toBeGreaterThanOrEqual(32); expect(medida.sobra).toBeLessThanOrEqual(0);

 // Arquivou a segunda conta: volta a uma só e o botão some.
 const segunda = (await call(page.request, contas)).body.accounts.find((c) => c.name.startsWith("Nubank"));
 expect((await call(page.request, `${contas}/${segunda._id}`, { archived: true }, "PUT")).status, "arquivar").toBeLessThan(300);
 await page.reload();
 await expect(saldo).toBeVisible(); await expect(botao).toHaveCount(0);
});
