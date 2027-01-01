import { test, expect } from "@playwright/test";
import { actor, useActor } from "../financial-fixtures.js";
import { ilegiveis } from "../contraste.js";
import fs from "node:fs";
// Agente de regras + importar extrato + conectar assistente, com conta de teste (zero IA, zero custo).
const dir = process.env.PRINTS_DIR;
async function shot(page, info, nome) {
 if (!dir) return;
 await page.locator(".boot-loading, .boot-cover").first().waitFor({ state: "hidden", timeout: 10000 }).catch(() => undefined);
 await page.waitForTimeout(900);
 fs.mkdirSync(dir, { recursive: true });
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
const fecha = (page) => page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
const entrar = async (page, context, info) => {
 await useActor(context, await actor(info.project.name, "voice"));
 await fecha(page);
 await page.goto("/");
 await expect(page.getByRole("button", { name: "Abrir menu do perfil", exact: true })).toBeVisible({ timeout: 20000 });
};
// No celular o caminho é o botão Novo (leque); no PC, o menu lateral.
async function ir(page, info, leque, lateral) {
 if (info.project.name === "mobile") {
  await page.getByRole("button", { name: /Novo: abrir atalhos/ }).click();
  await page.getByRole("menuitem", { name: leque }).click();
 } else await page.locator(".sidebar-nav").getByRole("button", { name: lateral, exact: true }).click();
}
const falar = async (page, frase) => {
 await page.getByLabel("Escreva ou fale").fill(frase);
 await page.getByRole("button", { name: "Enviar", exact: true }).click();
};
const ofx = (tag) => `<OFX><BANKTRANLIST>
<STMTTRN><DTPOSTED>20261205<TRNAMT>-25.90<FITID>${tag}1<MEMO>PADARIA PAO QUENTE</STMTTRN>
<STMTTRN><DTPOSTED>20261206<TRNAMT>3500.00<FITID>${tag}2<MEMO>SALARIO EMPRESA</STMTTRN>
<STMTTRN><DTPOSTED>20261207<TRNAMT>-60.00<FITID>${tag}3<MEMO>XPTO COMERCIO 123</STMTTRN>
</BANKTRANLIST></OFX>`;

test("agente: lançar com confirmação, consultar, corrigir categoria, apagar para a lixeira e não entender", async ({ page, context }, info) => {
 test.setTimeout(120000);
 await entrar(page, context, info);
 await ir(page, info, /Assistente/, "Assistente");
 await expect(page.getByRole("heading", { name: /Agente/ })).toBeVisible();
 const tela = page.getByRole("region", { name: "Agente FinanFlow" });
 await expect(tela.getByRole("button", { name: "Importar extrato" })).toBeVisible();
 await expect(tela.getByRole("button", { name: "Conectar meu assistente" })).toBeVisible();
 await shot(page, info, "agente-vazio");

 await falar(page, "gastei 25 na padaria no débito");
 const prop = page.locator(".agt-prop").last();
 await expect(prop).toContainText("Padaria");
 await expect(prop).toContainText("Alimentação");
 await expect(prop).toContainText("Cartão de débito");
 await expect(prop).toContainText("R$ 25,00");
 await shot(page, info, "agente-confirmar");
 // Balão da pessoa: texto claro sobre o marinho, legível (nunca escuro sobre escuro).
 const balao = page.locator(".agt-msg.eu").first();
 await expect(balao).toBeVisible();
 expect(await balao.locator("p").evaluate((e) => getComputedStyle(e).color)).toBe("rgb(255, 255, 255)");
 expect(await ilegiveis(balao)).toEqual([]);
 // Celular: o botão Novo e a barra inferior nunca cobrem o campo de escrever.
 if (info.project.name === "mobile") {
  const campo = await page.evaluate(() => {
   const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
   const form = r(".agt-form"), novo = r(".bb-new > span"), barra = r(".bottom-bar");
   const cx = (form.left + form.right) / 2, cy = (form.top + form.bottom) / 2;
   const noCentro = document.elementFromPoint(cx, cy);
   return { form, novo, barra, centroEhCampo: Boolean(noCentro?.closest(".agt-form")) };
  });
  expect(campo.centroEhCampo, `centro do campo livre: ${JSON.stringify(campo)}`).toBe(true);
  expect(campo.form.bottom, `campo acima do botão Novo: ${JSON.stringify(campo)}`).toBeLessThanOrEqual(campo.novo.top + 1);
 }
 await prop.getByRole("button", { name: "Confirmar" }).click();
 await expect(page.getByText(/Pronto: despesa de R\$ 25,00 salva em Alimentação/)).toBeVisible();

 await falar(page, "quanto gastei com alimentação este mês");
 await expect(page.getByText(/Em Alimentação neste mês: R\$ [\d.,]+ pagos/).last()).toBeVisible();
 await falar(page, "qual meu saldo");
 await expect(page.getByText(/Seu saldo total é R\$/)).toBeVisible();

 await falar(page, "gastei 30 com a coisa do fulano");
 await expect(page.getByText(/não sei a categoria/)).toBeVisible();
 await page.getByRole("button", { name: "Lazer", exact: true }).click();
 await page.locator(".agt-prop").last().getByRole("button", { name: "Confirmar" }).click();
 await expect(page.getByText(/salva em Lazer/)).toBeVisible();

 await falar(page, "corrige a categoria do último para Saúde");
 await page.locator(".agt-prop").last().getByRole("button", { name: "Confirmar" }).click();
 await expect(page.getByText(/agora é Saúde/)).toBeVisible();

 await falar(page, "apaga o último lançamento");
 await expect(page.getByText(/mandar este lançamento para a lixeira/)).toBeVisible();
 await page.locator(".agt-prop").last().getByRole("button", { name: "Confirmar" }).click();
 await expect(page.getByText(/foi para a lixeira/)).toBeVisible();

 await falar(page, "bom dia, me conta uma piada");
 await expect(page.getByText("Não entendi. Eu sei fazer estas coisas:")).toBeVisible();
 await expect(page.getByText(/gastei 25 na padaria no débito/).last()).toBeVisible();
 await shot(page, info, "agente-conversa");

 // Teste semanal de 29/12/2026: sem valor pergunta; futuro vira conta a pagar. Nada é salvo aqui (Cancelar).
 const inteiro = async (alvo, nome) => {
  await alvo.scrollIntoViewIfNeeded();
  const corte = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth - window.innerWidth, itens: [...document.querySelectorAll(".agt-msg, .agt-msg p, .agt-prop, .agt-prop dd, .agt-botoes button, .agt-form")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > window.innerWidth + 1 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className || e.textContent) }));
  expect(corte.pagina, "sem rolagem lateral").toBeLessThanOrEqual(0);
  expect(corte.itens, "nada cortado").toEqual([]);
  await page.screenshot({ path: info.outputPath(`${nome}.png`) }); // vai no relatório do CI
  await shot(page, info, nome);
 };
 await falar(page, "paguei a farmácia agorinha");
 await expect(page.getByText("Farmácia: quanto foi?")).toBeVisible();
 await inteiro(page.getByText("Farmácia: quanto foi?"), "agente-quanto-foi");
 await falar(page, "32,50");
 await expect(prop).toContainText("R$ 32,50");
 await expect(prop).toContainText("Saúde");
 await prop.getByRole("button", { name: "Cancelar" }).click();
 await falar(page, "amanhã vence o boleto de 340 do condomínio");
 await expect(prop).toContainText("Conta a pagar");
 await expect(prop).toContainText("Condomínio");
 await expect(prop).toContainText("R$ 340,00");
 await inteiro(prop, "agente-conta-a-pagar");
 await prop.getByRole("button", { name: "Cancelar" }).click();
 await falar(page, "fiz feira: 132,50 de fruta e 96 de carne");
 await expect(prop).toContainText("R$ 228,50 (R$ 132,50 + R$ 96,00)");
 await inteiro(prop, "agente-feira");
 await prop.getByRole("button", { name: "Cancelar" }).click();
});

test("importar extrato: prévia, categoria a escolher, duplicado marcado, saldo antes/depois, confirmação", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const tag = `e${Date.now()}`;
 await entrar(page, context, info);
 await ir(page, info, /Importar extrato/, "Importar extrato");
 await expect(page.getByRole("heading", { name: /Importar/ })).toBeVisible();
 await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "extrato.ofx", mimeType: "text/plain", buffer: Buffer.from(ofx(tag)) });
 await expect(page.getByText("PADARIA PAO QUENTE")).toBeVisible();
 await expect(page.getByText("Saldo antes")).toBeVisible();
 await expect(page.getByText("Saldo depois")).toBeVisible();
 const confirmar = page.getByRole("button", { name: /Confirmar e importar 3/ });
 await expect(confirmar).toBeDisabled();
 await expect(page.getByText(/não reconheci, escolha/)).toBeVisible();
 await shot(page, info, "extrato-previa");
 await page.locator(".agt-cat:has(em) select").selectOption("Compras");
 await expect(confirmar).toBeEnabled();
 await confirmar.click();
 await expect(page.getByText(/3 lançamento\(s\) importado\(s\)/)).toBeVisible();
 await shot(page, info, "extrato-pronto");
 // O mesmo arquivo de novo: tudo vem marcado como duplicado e fica de fora.
 await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "extrato.ofx", mimeType: "text/plain", buffer: Buffer.from(ofx(tag)) });
 await expect(page.getByText(/Duplicado\?/).first()).toBeVisible();
 await expect(page.getByRole("button", { name: /Confirmar e importar 0/ })).toBeDisabled();
 await shot(page, info, "extrato-duplicado");
 // PDF fica para depois
 await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "extrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
 await expect(page.getByText(/PDF ainda não/)).toBeVisible();
});

test("conectar meu assistente: explica, gera chave com validade e permissões, revoga", async ({ page, context }, info) => {
 test.setTimeout(120000);
 await entrar(page, context, info);
 await ir(page, info, /Conectar meu assistente/, "Conectar assistente");
 await expect(page.getByRole("heading", { name: /Conectar meu/ })).toBeVisible();
 await expect(page.getByText(/uma senha só para o assistente/)).toBeVisible();
 const form = page.locator("form").filter({ hasText: "Validade da chave" });
 await expect(form).toBeVisible({ timeout: 15000 });
 await form.getByLabel("Validade da chave").selectOption("7");
 await form.getByLabel("Nome da chave").fill("Javis teste");
 await form.getByRole("checkbox", { name: /Entendo que quem tiver esta chave/ }).check();
 await form.getByRole("button", { name: "Gerar chave" }).click();
 await expect(page.getByText(/Copie agora/)).toBeVisible();
 await expect(page.getByText(/Validade/).first()).toBeVisible();
 await shot(page, info, "conectar");
 page.once("dialog", (d) => d.accept());
 await page.getByRole("button", { name: "Revogar" }).first().click();
 await expect(page.locator(".aa-list").getByText("Javis teste")).toHaveCount(0, { timeout: 10000 });
});

test("importar extrato: CSV do banco em Windows-1252 com 'Data Lançamento' mostra acentos, descrição e sinal certos", async ({ page, context }, info) => {
 await entrar(page, context, info);
 await ir(page, info, /Importar extrato/, "Importar extrato");
 const csv = "Data Lançamento;Histórico;Descrição;Valor;Saldo\r\n10/12/2026;Pix enviado;Padaria do João;25,90 D;900,00\r\n11/12/2026;Pix recebido;Salário Empresa;3.500,00 C;4.400,00\r\n";
 await page.getByLabel("Arquivo do extrato").setInputFiles({ name: "banco.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") });
 const itens = page.locator(".agt-linhas > li");
 await expect(itens).toHaveCount(2);
 await expect(itens.nth(0)).toContainText("Padaria do João");
 await expect(itens.nth(0)).toContainText("10/12/2026 · Despesa");
 await expect(itens.nth(1)).toContainText("Salário Empresa");
 await expect(itens.nth(1)).toContainText("Receita");
 await expect(page.getByText("Preparando suas finanças")).toHaveCount(0, { timeout: 15000 });
 await shot(page, info, "extrato-acentos");
});
