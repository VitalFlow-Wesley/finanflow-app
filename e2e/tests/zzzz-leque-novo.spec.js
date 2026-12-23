import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import { contrastes, ilegiveis } from "../contraste.js";
import fs from "node:fs";
// Leque do botão Novo (celular): abre de qualquer tela, fecha sem sair da tela, cada opção leva ao destino real.
const dir = process.env.PRINTS_DIR;
const NOMES = ["Lançamento", "Transferir", "Planejamento", "Relatórios", "Assistente", "Espaço do casal", "Importar extrato", "Conectar meu assistente"];
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await page.waitForTimeout(700);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
async function preparar(page, context, info) {
 const a = await actor(info.project.name, "accounts");
 await useActor(context, a);
 // o recurso "assistente" fica desligado por padrão; aqui ele é ligado só na resposta desta página para ver as 6 opções
 await page.route("**/api/platform/features", async (route) => {
  const resposta = await route.fetch();
  const json = await resposta.json();
  json.features = { ...(json.features || {}), assistente: true };
  await route.fulfill({ response: resposta, json });
 });
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.evaluate((el) => el.click()); });
}
const novo = (page) => page.getByRole("button", { name: /^Novo: abrir atalhos$|^Fechar atalhos do Novo$/ });
const leque = (page) => page.getByRole("menu", { name: "Atalhos do botão Novo" });
async function abrir(page) {
 await novo(page).click();
 await expect(leque(page)).toBeVisible();
 await expect(novo(page)).toHaveAttribute("aria-expanded", "true");
 await expect(leque(page).getByRole("menuitem")).toHaveCount(8);
 await page.waitForTimeout(500);
}
async function itensNaTela(page) {
 const itens = await leque(page).getByRole("menuitem").all();
 const caixas = [];
 for (const item of itens) {
  const caixa = await item.boundingBox();
  const { largura, altura } = { largura: page.viewportSize().width, altura: page.viewportSize().height };
  expect(caixa.x, "item cortado à esquerda").toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width, "item cortado à direita").toBeLessThanOrEqual(largura);
  expect(caixa.y, "item cortado em cima").toBeGreaterThanOrEqual(0);
  expect(caixa.y + caixa.height, "item abaixo da tela").toBeLessThanOrEqual(altura);
  expect(await item.locator("svg").count(), "ícone").toBe(1);
  caixas.push(caixa);
 }
 // o ícone redondo de cada opção não pode encostar no do vizinho
 const bolas = [];
 for (const item of itens) bolas.push(await item.locator(".leque-ico").boundingBox());
 for (let i = 1; i < bolas.length; i += 1) {
  const a = bolas[i - 1], b = bolas[i];
  const distancia = Math.hypot(a.x + a.width / 2 - (b.x + b.width / 2), a.y + a.height / 2 - (b.y + b.height / 2));
  expect(distancia, `ícones ${i - 1} e ${i} sobrepostos`).toBeGreaterThan(a.width);
 }
}
const naTela = (page, texto) => page.locator(".hero h1", { hasText: texto });

test("leque do Novo (celular): abre do Início e de Lançamentos, fecha sem sair da tela e leva aos destinos reais", async ({ page, context }, info) => {
 test.skip(info.project.name !== "mobile", "o leque só existe no celular");
 test.setTimeout(150000);
 await preparar(page, context, info);
 await page.goto("/");
 const barra = page.getByRole("navigation", { name: "Navegação principal" });
 await expect(barra.getByRole("button")).toHaveText(["Início", "Lançamentos", "Novo", "Contas", "Configurações"]);
 await expect(barra.getByRole("button", { name: "Início", exact: true })).toHaveClass(/active/);
 await expect(page.getByRole("menu")).toHaveCount(0);
 await shot(page, info, "leque-fechado");

 // 1) do Início: ordem, nomes, ícones, tudo dentro da tela
 await abrir(page);
 expect(await leque(page).getByRole("menuitem").allTextContents()).toEqual(NOMES);
 await itensNaTela(page);
 // véu leve (a tela atrás continua legível) e nomes com contraste próprio
 const veu = await page.locator(".leque-fundo").evaluate((el) => Number((getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || [])[3] ?? 1));
 expect(veu).toBeGreaterThan(0);
 expect(veu, "véu escuro demais").toBeLessThanOrEqual(0.4);
 expect((await contrastes(leque(page))).map((item) => item.texto)).toEqual(NOMES);
 expect(await ilegiveis(leque(page))).toEqual([]);
 await shot(page, info, "leque-aberto-inicio");

 // 2) fechar sem sair da tela: X, fora do menu, Esc e voltar
 await novo(page).click();
 await expect(page.getByRole("menu")).toHaveCount(0);
 await expect(barra.getByRole("button", { name: "Início", exact: true })).toHaveClass(/active/);
 await abrir(page);
 await page.mouse.click(8, 120);
 await expect(page.getByRole("menu")).toHaveCount(0);
 await abrir(page);
 await page.keyboard.press("Escape");
 await expect(page.getByRole("menu")).toHaveCount(0);
 await abrir(page);
 const urlAntes = page.url();
 await page.goBack();
 await expect(page.getByRole("menu")).toHaveCount(0);
 expect(page.url()).toBe(urlAntes);
 await expect(barra.getByRole("button", { name: "Início", exact: true })).toHaveClass(/active/);
 await expect(naTela(page, "Planejamento")).toHaveCount(0);

 // 3) de Lançamentos: abre igual
 await barra.getByRole("button", { name: "Lançamentos", exact: true }).click();
 await expect(barra.getByRole("button", { name: "Lançamentos", exact: true })).toHaveClass(/active/);
 await abrir(page);
 await itensNaTela(page);
 await shot(page, info, "leque-aberto-lancamentos");
 await novo(page).click();
 await expect(barra.getByRole("button", { name: "Lançamentos", exact: true })).toHaveClass(/active/);

 // 4) cada opção leva ao destino real (fecha o leque e abre a tela/fluxo)
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Planejamento" }).click();
 await expect(page.getByRole("menu")).toHaveCount(0);
 await expect(naTela(page, "Planejamento")).toBeVisible();
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Relatórios" }).click();
 await expect(naTela(page, "Relatórios")).toBeVisible();
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Assistente", exact: true }).click();
 await expect(page.locator(".ast").first()).toBeVisible();
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Espaço do casal" }).click();
 await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible();
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Transferir" }).click();
 await expect(page.getByRole("dialog").first()).toBeVisible();
 await expect(page.getByRole("menu")).toHaveCount(0);
 await page.getByRole("dialog").first().getByRole("button", { name: "Fechar", exact: true }).click();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await abrir(page); await leque(page).getByRole("menuitem", { name: "Lançamento" }).click();
 await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toBeVisible();
});

test("leque do Novo: o Assistente (agente de regras) e as entradas de extrato e conexão sempre aparecem", async ({ page, context }, info) => {
 test.skip(info.project.name !== "mobile", "o leque só existe no celular");
 const a = await actor(info.project.name, "finance");
 await useActor(context, a);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.evaluate((el) => el.click()); });
 await page.goto("/");
 await novo(page).click();
 await expect(leque(page).getByRole("menuitem", { name: "Assistente", exact: true })).toHaveCount(1);
 await expect(leque(page).getByRole("menuitem", { name: "Transferir" })).toHaveCount(0); // sem multiconta não há transferência
 await expect(leque(page).getByRole("menuitem")).toHaveText(["Lançamento", "Planejamento", "Relatórios", "Assistente", "Espaço do casal", "Importar extrato", "Conectar meu assistente"]);
});

test("PC: sem leque; a barra lateral alcança os mesmos destinos com ícone e nome", async ({ page, context }, info) => {
 test.skip(info.project.name !== "desktop", "barra lateral só no PC");
 test.setTimeout(120000);
 await preparar(page, context, info);
 await page.goto("/");
 const lateral = page.locator(".sidebar-nav");
 await expect(lateral).toBeVisible();
 await expect(page.getByRole("button", { name: "Abrir atalhos do Novo" })).toHaveCount(0);
 for (const nome of ["Início", "Lançamentos", "Contas", "Planejamento", "Relatórios", "Assistente", "Transferir", "Espaço do casal", "Configurações"]) {
  const botao = lateral.getByRole("button", { name: nome, exact: true });
  await expect(botao, nome).toBeVisible();
  await expect(botao.locator("svg"), `ícone de ${nome}`).toHaveCount(1);
 }
 await shot(page, info, "barra-lateral");
 await lateral.getByRole("button", { name: "Espaço do casal", exact: true }).click();
 await expect(page.getByRole("region", { name: "Espaço do casal" })).toBeVisible();
 await lateral.getByRole("button", { name: "Transferir", exact: true }).click();
 await expect(page.getByRole("dialog").first()).toBeVisible();
 await page.getByRole("dialog").first().getByRole("button", { name: "Fechar", exact: true }).click();
 await expect(page.getByRole("dialog")).toHaveCount(0);
});
