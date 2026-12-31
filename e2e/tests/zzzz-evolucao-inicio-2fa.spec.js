import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { totp } from "../../backend/src/mfa-crypto.js";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
// Início: "Evolução financeira" abre no mês atual (dia a dia). Segundo fator: campos brancos, senha com olho, só para administrador.
const dir = process.env.PRINTS_DIR, senha = "Browser-test-only-947!";
const hoje = new Date(), chave = (n) => new Date(hoje.getFullYear(), hoje.getMonth() + n, 1, 12).toLocaleDateString("en-CA").slice(0, 7);
const nomeDoMes = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(hoje);
const BRANCO = "rgb(255, 255, 255)", MARINHO = "rgb(15, 27, 77)";
async function print(alvo, info, arquivo) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await (alvo.page?.() || alvo).waitForTimeout(500);
 await alvo.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${arquivo}.png` });
}
const tamanho = async (page, info) => { if (dir) await page.setViewportSize(info.project.name === "mobile" ? { width: 400, height: 860 } : { width: 1280, height: 900 }); };
const css = (alvo, nome) => alvo.evaluate((e, n) => getComputedStyle(e)[n], nome);
const lancar = async (request, espaco, type, amount, date, extra = {}) => {
 const r = await call(request, `/api/spaces/${espaco}/transactions`, transaction({ type, amount, date, status: "pago", category: type === "receita" ? "Salário" : "Moradia", description: `${type} ${date}`, ...extra }));
 expect(r.status, JSON.stringify(r.body)).toBe(201);
};
const fecharLembrete = (page) => page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });

test("Início: evolução financeira abre no mês atual e troca para 3 e 6 meses", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "evolucao"), eq = page.request;
 await tamanho(page, info); await useActor(context, eu); await fecharLembrete(page);
 // no mês: -400 no dia 3, passa a +600 no dia 9, -300 no dia 15 e fecha em +450 no dia 22
 await lancar(eq, eu.spaceId, "despesa", 400, `${chave(0)}-03`); await lancar(eq, eu.spaceId, "receita", 1000, `${chave(0)}-09`);
 await lancar(eq, eu.spaceId, "despesa", 300, `${chave(0)}-15`); await lancar(eq, eu.spaceId, "receita", 150, `${chave(0)}-22`);
 for (const [n, r, d] of [[-1, 900, 1300], [-2, 1500, 700], [-4, 800, 950]]) { await lancar(eq, eu.spaceId, "receita", r, `${chave(n)}-05`); await lancar(eq, eu.spaceId, "despesa", d, `${chave(n)}-12`); }
 await page.goto("/");
 const cartao = page.locator(".monthly-overview"), gatilho = cartao.getByRole("button", { name: "Período do gráfico" });
 await gatilho.scrollIntoViewIfNeeded();
 await cartao.evaluate((e) => e.scrollIntoView({ block: "center" }));
 await print(cartao, info, "inicio-evolucao");
 await gatilho.click(); await print(page, info, "inicio-evolucao-seletor"); await gatilho.click();
 await expect(gatilho).toHaveText("Mês atual");
 await expect(cartao.locator(".eyebrow")).toHaveText(new RegExp(nomeDoMes, "i"));
 await expect(cartao.locator(".chart-current")).toHaveText(/450,00/);
 // dia a dia: a linha tem um trecho por dia do mês, com verde e vermelho
 const dias = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
 const traco = cartao.locator(".chart-up .chart-line");
 expect((await traco.getAttribute("d")).match(/[MLQ]/g)).toHaveLength(dias);
 expect(await css(traco, "stroke")).toBe("rgb(31, 168, 90)");
 expect(await css(cartao.locator(".chart-down .chart-line"), "stroke")).toBe("rgb(217, 59, 48)");
 await expect(cartao.locator(".chart-month-label").first()).toHaveText("1");
 await expect(cartao.locator(".chart-month-label").last()).toHaveText(String(dias));
 // seletor legível: texto e fundo com contraste, três opções como nos Relatórios
 await gatilho.click();
 const lista = page.getByRole("listbox", { name: "Período do gráfico" }), opcoes = lista.getByRole("option");
 await expect(opcoes).toHaveText(["Mês atual", "3 meses", "6 meses"]);
 await expect(lista).toHaveCSS("background-color", BRANCO);
 for (const texto of await opcoes.locator("span").all()) await expect(texto).toHaveCSS("color", MARINHO);
 for (const n of [3, 6]) {
  await opcoes.filter({ hasText: `${n} meses` }).click();
  await expect(gatilho).toHaveText(`${n} meses`);
  await expect(cartao.locator(".eyebrow")).toHaveText(`Últimos ${n} meses`);
  await expect(cartao.locator(".chart-month-label")).toHaveCount(n);
  await expect(cartao.locator(".chart-current")).toHaveText(/450,00/);
  if (n === 6) await print(cartao, info, "inicio-evolucao-6-meses");
  if (n === 3) await gatilho.click();
 }
 await page.reload();
 await expect(gatilho).toHaveText("Mês atual"); // sempre abre no mês
 expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("Início: mês sem lançamento explica e deixa ver os meses anteriores", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "evolucaovazia");
 await useActor(context, eu); await fecharLembrete(page);
 await lancar(page.request, eu.spaceId, "receita", 250, `${chave(-2)}-10`);
 await page.goto("/");
 const cartao = page.locator(".monthly-overview");
 await expect(cartao).toContainText("Nenhum lançamento neste mês");
 await cartao.getByRole("button", { name: "Período do gráfico" }).click();
 await page.getByRole("option", { name: "3 meses" }).click();
 await expect(cartao.locator(".balance-chart")).toBeVisible();
});

test("Segundo fator: campos brancos com texto marinho e senha com olho", async ({ page }, info) => {
 await tamanho(page, info);
 await page.goto("/");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(senha);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 await page.addLocatorHandler(page.getByRole("button", { name: "Pular", exact: true }), async (x) => { await x.click(); });
 await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
 await page.getByRole("menuitem", { name: "Configurações", exact: true }).click();
 await page.getByRole("button", { name: /Segundo fator/ }).click();
 // a confirmação de identidade da Administração vale para configurar o segundo fator
 expect((await page.request.post("/api/auth/admin-reauth", { headers: { Origin: "http://127.0.0.1:5392" }, data: { password: senha } })).status()).toBe(200);
 const campo = page.getByLabel("Senha atual", { exact: true });
 await campo.fill(senha); await campo.blur();
 await print(page, info, "2fa-senha");
 const claro = async (alvo) => { await expect(alvo).toHaveCSS("background-color", BRANCO); await expect(alvo).toHaveCSS("color", MARINHO); };
 await claro(campo);
 await expect(campo).toHaveAttribute("type", "password");
 await page.getByRole("button", { name: "Mostrar senha", exact: true }).click();
 await expect(campo).toHaveAttribute("type", "text"); await claro(campo);
 await print(page, info, "2fa-senha-visivel");
 await page.getByRole("button", { name: "Ocultar senha", exact: true }).click();
 await expect(campo).toHaveAttribute("type", "password");
 await page.getByRole("button", { name: "Começar configuração", exact: true }).click();
 const codigo = page.getByLabel("Código de 6 dígitos", { exact: true });
 const segredo = await page.locator(".mfa-secret").innerText();
 await codigo.fill("123456"); await claro(codigo);
 if (dir) { // o segredo do print é de um banco descartável; mesmo assim sai coberto
  await page.locator(".mfa-secret").evaluate((e) => { e.textContent = "CHAVE DE EXEMPLO"; });
  await print(page, info, "2fa-codigo");
 }
 expect(totp(segredo, Math.floor(Date.now() / 30000))).toMatch(/^\d{6}$/);
 await page.getByRole("button", { name: "Recomeçar configuração", exact: true }).click(); // não ativa: outros testes usam esta conta
 await claro(campo);
});

test("Segundo fator é só do administrador: usuário comum não vê nem consegue configurar", async ({ page, context }, info) => {
 await useActor(context, await actor(info.project.name, "evolucao")); await fecharLembrete(page);
 await page.goto("/");
 await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
 await page.getByRole("menuitem", { name: "Configurações", exact: true }).click();
 await expect(page.getByRole("heading", { name: "Segurança" }).first()).toBeVisible();
 await expect(page.getByRole("button", { name: /Segundo fator/ })).toHaveCount(0);
 for (const [rota, corpo] of [["setup", { password: senha }], ["confirm", { code: "123456" }]]) {
  const r = await call(page.request, `/api/auth/mfa/${rota}`, corpo);
  expect(r.status, rota).toBe(403); expect(r.body.message).toBe("Acesso administrativo não autorizado.");
 }
});
