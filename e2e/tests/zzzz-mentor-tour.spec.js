import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { actor, useActor, call, transaction, month } from "../financial-fixtures.js";
import { varredura } from "../botoes.js";
import { ilegiveis } from "../contraste.js";
// Mentor dentro do Planejamento e tour de 5 telas com a coruja. Contas descartáveis "mentor", "mentormeta", "mentorverm" e "mentorvazio" (server.mjs).
// Números da base: entra 5.000, sai 3.000 de essenciais e 670 de não essenciais → sobra segura de 1.330 por mês.
const GASTOS = [["Moradia", 1800], ["Alimentação", 900], ["Transporte", 300], ["Fast-food", 320], ["Lazer", 250], ["Assinaturas", 100]];
const nbsp = (texto) => texto.replace(/R\$ /g, "R$\u00a0");
const mesMais = (n) => { const [a, m] = month().split("-").map(Number), d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const rota = (eu, resto) => `/api/spaces/${eu.spaceId}/${resto}`;
async function lancar(page, eu, extra) {
 const r = await call(page.request, rota(eu, "transactions"), transaction({ status: "pago", date: `${month()}-01`, ...extra }));
 expect(r.status, JSON.stringify(r.body)).toBe(201);
}
async function semear(page, eu) {
 for (const n of [-3, -2, -1, 0]) {
  const date = `${mesMais(n)}-01`;
  await lancar(page, eu, { type: "receita", category: "Salário", description: "Salário", amount: 5000, date });
  for (const [category, amount] of GASTOS) await lancar(page, eu, { category, description: category, amount, date });
 }
}
async function planejar(page, info) {
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 await page.goto("/");
 await expect(page.locator(".hero").first()).toBeVisible();
 await abrirPlanejamento(page, info);
}
async function abrirPlanejamento(page, info) {
 if (info.project.name === "desktop") await page.locator(".sidebar-nav").getByRole("button", { name: "Planejamento", exact: true }).click();
 else {
  await page.getByRole("button", { name: "Novo: abrir atalhos", exact: true }).click();
  await page.getByRole("menuitem", { name: "Planejamento" }).or(page.locator(".leque button", { hasText: "Planejamento" })).first().click();
 }
}
const bloco = (page, selo) => page.getByRole("region", { name: `Mentor: ${selo}`, exact: true });
async function dinheiro(campo, valor) { await campo.click(); for (let i = 0; i < 12; i++) await campo.press("Backspace"); await campo.pressSequentially(String(Math.round(valor * 100))); }
// A parte inteira da tela, com a janela alta para a barra de baixo não tapar; confere corte e leitura nos dois tamanhos.
async function conferir(page, info, alvo, nome) {
 const antes = page.viewportSize();
 const semBarras = await page.addStyleTag({ content: "header.topbar, nav, .mobile-nav { visibility: hidden !important; }" });
 await page.setViewportSize({ width: antes.width, height: 2600 });
 await alvo.scrollIntoViewIfNeeded();
 await page.waitForTimeout(400);
 const cortados = await alvo.evaluate((raiz) => [...raiz.querySelectorAll(".mentor, .mentor *")].filter((e) => e.clientWidth && getComputedStyle(e).display !== "inline" && !/^(INPUT|SELECT|svg)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.tagName}.${e.className}: ${e.textContent.slice(0, 40)}`));
 expect(cortados, `${nome}: texto cortado`).toEqual([]);
 expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${nome}: rolagem para o lado`).toBeLessThanOrEqual(0);
 for (const m of await alvo.locator(".mentor").all()) expect(await ilegiveis(m), `${nome}: letra difícil de ler`).toEqual([]);
 if (process.env.PRINTS_DIR) { fs.mkdirSync(process.env.PRINTS_DIR, { recursive: true }); await alvo.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` }); }
 await semBarras.evaluate((e) => e.remove());
 await page.setViewportSize(antes);
}

test("mentor: plano da meta com cortes, limites, resumo e olho", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "mentor"), v = varredura(page, info);
 await useActor(context, eu);
 await semear(page, eu);
 await lancar(page, eu, { type: "meta", category: "Planejamento", description: "Viagem", amount: 1000, goalTarget: 19000 });
 expect((await call(page.request, rota(eu, "category-limits"), { category: "Transporte", limit: 310 }, "PUT")).status).toBe(200);
 await planejar(page, info);
 const meta = bloco(page, "PLANO DA META"), metas = page.locator("#metas-reservas"), limites = page.locator(".category-limits");
 await expect(meta).toContainText(nbsp("aperta R$ 170,00 por mês"));
 await expect(meta).toContainText(nbsp("Fast-food: de R$ 320,00 para R$ 200,00 (libera R$ 120,00)"));
 await expect(meta).toContainText("Sem cortar nada, fica pronta em");
 await expect(page.locator("#plano-dividas"), "fora do vermelho não existe parte de dívidas").toHaveCount(0);
 await expect(page.getByText(/sair das dívidas|Plano para sair/i)).toHaveCount(0);
 // Resumo: a sobra aparece uma vez só, com os números lançados.
 const resumo = bloco(page, "RESUMO DO MÊS");
 for (const texto of ["R$ 5.000,00", "R$ 3.000,00", "R$ 670,00", "R$ 1.330,00"]) await expect(resumo).toContainText(nbsp(texto));
 await expect(resumo).toContainText("para a reserva de emergência");
 // Limites: sugestão, total liberado e aviso de perto do limite.
 await expect(bloco(page, "LIMITES SUGERIDOS")).toContainText(nbsp("Total liberado por mêsR$ 250,00"));
 await expect(bloco(page, "aviso de Transporte")).toContainText(nbsp("já usou 97% do limite. Gaste no máximo R$ 10,00"));
 await conferir(page, info, metas, "mentor-1-meta");
 await conferir(page, info, limites, "mentor-4-limites");
 await conferir(page, info, page.locator("section", { has: resumo }).last(), "mentor-5-resumo");
 // Aceitar: nada grava antes do Confirmar; com erro, a mensagem aparece e dá para repetir.
 const escritas = [];
 page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/") && r.method() !== "GET") escritas.push(r.method()); });
 await meta.getByRole("button", { name: "Aceitar plano" }).click();
 const confirma = meta.getByRole("group", { name: "Confirmar com o mentor" });
 await expect(confirma).toContainText(nbsp("Limite de Fast-food passa a R$ 200,00 por mês."));
 expect(escritas).toEqual([]);
 await v.falha("Mentor · Aceitar plano da meta", confirma.getByRole("button", { name: "Confirmar" }), { url: /\/transactions\/[a-f0-9]+$/, metodo: "PUT" });
 await v.aciona("Mentor · Aceitar plano da meta", confirma.getByRole("button", { name: "Confirmar" }), { url: /\/transactions\/[a-f0-9]+$/, metodo: "PUT", enquanto: () => expect(confirma.getByRole("button", { name: "Voltar" }), "não dá para fechar no meio do salvamento").toBeDisabled() });
 await expect(meta).toContainText("Plano aceito:");
 await expect(page.locator(".goal-card", { hasText: "Viagem" })).toContainText(nbsp("Plano: R$ 1.500,00 por mês até"));
 await expect(bloco(page, "aviso de Fast-food")).toContainText(nbsp("passou R$ 120,00 do limite"));
 const gravados = (await call(page.request, rota(eu, "category-limits"))).body.limits;
 expect(Object.fromEntries(gravados.map((l) => [l.category, l.limit]))).toEqual({ Transporte: 310, "Fast-food": 200, Lazer: 160 });
 await conferir(page, info, metas, "mentor-1-meta-aceita");
 // Ajustar limite pelo aviso: abre preenchido e muda de verdade.
 await bloco(page, "aviso de Transporte").getByRole("button", { name: "Ajustar limite" }).click();
 await expect(limites.getByLabel("Categoria")).toHaveValue("Transporte");
 await dinheiro(limites.locator("[data-money-input]"), 500);
 await limites.getByRole("button", { name: "Salvar limite" }).click();
 await expect(bloco(page, "aviso de Transporte")).toHaveCount(0);
 // O plano fica na conta: vale depois de recarregar.
 await page.reload();
 await abrirPlanejamento(page, info);
 await expect(meta).toContainText("Plano aceito:");
 // Olho fechado: nenhum valor no mentor.
 await page.getByRole("button", { name: "Ocultar valores" }).first().click();
 await expect(meta).toContainText("••••");
 for (const texto of await page.locator(".mentor").allInnerTexts()) expect(texto).not.toMatch(/R\$\s?-?\d/);
});

test("mentor: reserva em etapas e Posso comprar nos três casos", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "mentormeta"), v = varredura(page, info);
 await useActor(context, eu);
 await semear(page, eu);
 await planejar(page, info);
 const painel = page.locator("section.purchase-check"), resultado = painel.getByRole("region", { name: "Resultado da análise de compra" });
 const analisar = async (item, total, parcelas) => {
  await painel.getByLabel("O que você quer comprar").fill(item);
  await dinheiro(painel.getByLabel("Valor do item"), total);
  await painel.getByLabel("Em quantas parcelas").fill(String(parcelas));
  await painel.getByRole("button", { name: "Analisar compra" }).click();
 };
 const escritas = [], anota = (r) => { if (new URL(r.url()).pathname.startsWith("/api/") && r.method() !== "GET") escritas.push(r.method()); };
 page.on("request", anota);
 await analisar("Televisão", 2400, 12);
 await expect(painel.locator(".pc-parcelas")).toHaveText(nbsp("12x de R$ 200,00"));
 await expect(bloco(page, "DÁ")).toContainText(nbsp("de R$ 1.330,00 para R$ 1.130,00"));
 await conferir(page, info, painel, "mentor-3-comprar-da");
 await analisar("Moto", 6000, 6);
 await expect(bloco(page, "DÁ, MAS APERTA")).toBeVisible();
 await conferir(page, info, painel, "mentor-3-comprar-aperta");
 await analisar("Carro", 12000, 2);
 await expect(bloco(page, "AGORA NÃO")).toContainText(nbsp("passa R$ 4.670,00 da sua sobra livre"));
 await expect(resultado).toContainText("não impede a compra");
 await conferir(page, info, painel, "mentor-3-comprar-agora-nao");
 await bloco(page, "AGORA NÃO").getByRole("button", { name: "Agora não" }).click();
 await expect(resultado).toHaveCount(0);
 expect(escritas, "analisar e fechar não grava nada").toEqual([]);
 page.off("request", anota);
 // Reserva: 6 × 3.000, etapas e aceite com efeito na lista de metas.
 const reserva = bloco(page, "RESERVA DE EMERGÊNCIA");
 await expect(reserva).toContainText(nbsp("Sugestão: R$ 18.000,00"));
 await expect(reserva).toContainText("Uma etapa de cada vez");
 await expect(reserva).toContainText("14 meses");
 await conferir(page, info, page.locator("#metas-reservas"), "mentor-2-reserva");
 await reserva.getByRole("button", { name: "Aceitar sugestão" }).click();
 await v.aciona("Mentor · Aceitar reserva", reserva.getByRole("button", { name: "Confirmar" }), { url: /\/transactions$/ });
 const cartao = page.locator(".goal-card", { hasText: "Reserva de emergência" });
 await expect(cartao).toContainText(nbsp("Plano: R$ 1.330,00 por mês"));
 await expect(reserva).toContainText("Plano aceito:");
 // A mesma sobra não é prometida de novo: com ela toda na reserva, a compra não cabe mais.
 await analisar("Televisão", 2400, 12);
 await expect(bloco(page, "AGORA NÃO")).toBeVisible();
 // Comprar mesmo assim: nunca bloqueia, abre o lançamento preenchido.
 await resultado.getByRole("button", { name: "Comprar mesmo assim" }).click();
 await expect(page.locator(".transaction-form-panel").getByLabel("Descrição")).toHaveValue("Televisão");
 await expect(page.locator(".transaction-form-panel [data-money-input]").first()).toHaveValue(/200,00/);
});

test("mentor: Guardar pra comprar vira meta sem digitar de novo; dívidas só no vermelho", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "mentorverm"), v = varredura(page, info);
 await useActor(context, eu);
 await semear(page, eu);
 await planejar(page, info);
 await expect(bloco(page, "RESUMO DO MÊS")).toBeVisible();
 await expect(page.locator("#plano-dividas")).toHaveCount(0);
 const painel = page.locator("section.purchase-check");
 await painel.getByLabel("O que você quer comprar").fill("Geladeira");
 await dinheiro(painel.getByLabel("Valor do item"), 9000);
 await painel.getByLabel("Em quantas parcelas").fill("3");
 await painel.getByRole("button", { name: "Analisar compra" }).click();
 await painel.getByRole("button", { name: "Guardar pra comprar" }).click();
 const form = page.locator(".goal-form");
 await expect(form.getByLabel("Nome da meta")).toHaveValue("Geladeira");
 await v.aciona("Mentor · Guardar pra comprar", form.getByRole("button", { name: "Separar dinheiro" }), { url: /\/transactions$/ });
 const cartao = page.locator(".goal-card", { hasText: "Geladeira" });
 await expect(cartao).toContainText(nbsp("Meta: R$ 9.000,00"));
 await expect(cartao).toContainText(nbsp("Plano: R$ 930,00 por mês"));
 // Duas dívidas cadastradas: agora está no vermelho.
 for (const [name, saldo, parcela, juros] of [["Empréstimo", 3000, 200, 2], ["Cartão antigo", 4000, 300, 12]]) {
  const { revision } = (await call(page.request, rota(eu, "debt-plan"))).body;
  const r = await call(page.request, rota(eu, "debts"), { revision, name, originalBalance: saldo, currentBalance: saldo, minimumPayment: parcela, interestRateMonthly: juros, dueDate: `${mesMais(1)}-10`, shared: false });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
 }
 await page.reload();
 await abrirPlanejamento(page, info);
 const dividas = bloco(page, "SAIR DO VERMELHO");
 await expect(dividas).toContainText(nbsp("Total em dívidasR$ 7.000,00"));
 await expect(dividas.locator(".mentor-fila li")).toHaveText([/Cartão antigo.*12% ao mês/, /Empréstimo.*2% ao mês/]);
 await expect(bloco(page, "PLANO DA META")).toContainText("Primeiro as dívidas");
 await expect(bloco(page, "RESUMO DO MÊS")).toContainText("nas dívidas");
 await conferir(page, info, page.locator("#plano-dividas"), "mentor-6-dividas");
 // Valor e prazo editáveis: o prazo pedido recalcula o valor.
 await dividas.getByLabel("Quitar em (meses)").fill("12");
 await expect(dividas).toContainText("você quita tudo em 12 meses");
 await dividas.getByRole("button", { name: "Aceitar plano" }).click();
 await v.aciona("Mentor · Aceitar plano das dívidas", dividas.getByRole("button", { name: "Confirmar" }), { url: /debt-plan$/, metodo: "PUT" });
 await expect(dividas).toContainText("Plano aceito:");
 expect((await call(page.request, rota(eu, "debt-plan"))).body.userPayment).toBeGreaterThan(0);
 await dividas.getByRole("button", { name: "+ Adicionar dívida que falta" }).click();
 await expect(page.locator(".dp-dialog")).toBeVisible();
});

test("mentor: sem dados não inventa; saldo negativo abre a parte de dívidas", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "mentorvazio");
 await useActor(context, eu);
 await lancar(page, eu, { type: "meta", category: "Planejamento", description: "Curso", amount: 10, goalTarget: 900 });
 await planejar(page, info);
 await expect(bloco(page, "PLANO DA META")).toContainText("Lance suas receitas e despesas do mês para o mentor calcular.");
 await expect(bloco(page, "RESUMO DO MÊS")).toContainText("Lance suas receitas e despesas do mês");
 await expect(page.locator("#plano-dividas")).toHaveCount(0);
 await conferir(page, info, page.locator("#metas-reservas"), "mentor-7-sem-dados");
 await lancar(page, eu, { description: "Conserto", category: "Moradia", amount: 3000 });
 await page.reload();
 await abrirPlanejamento(page, info);
 await expect(bloco(page, "SAIR DO VERMELHO")).toContainText(/Seu saldo está em R\$\s-2\.0\d0,00/);
 await expect(bloco(page, "SAIR DO VERMELHO")).toContainText("Faltam as receitas deste mês.");
});

test("mentor: no Gratuito a educação é aberta e o plano do mentor fica no convite", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "gratis");
 await useActor(context, eu);
 await planejar(page, info);
 await expect(page.locator(".mentor-aulas")).toBeVisible();
 await expect(page.getByText(/R\$\s9,90/).first()).toBeVisible();
 await expect(page.getByRole("region", { name: /^Mentor: / }), "nenhum veredito nem plano").toHaveCount(0);
 await expect(page.locator(".mentor-aulas")).not.toContainText(/dívidas do mais|R\$/);
 await expect(page.getByRole("button", { name: "Aceitar plano" })).toHaveCount(0);
 const r = await call(page.request, rota(eu, "category-limits"), { category: "Lazer", limit: 100 }, "PUT");
 expect([r.status, r.body.code]).toEqual([403, "PLAN_REQUIRED"]);
 await expect(page.locator("#abertura")).toHaveCount(0);
 if (process.env.PRINTS_DIR) await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name === "mobile" ? "celular" : "pc"}-mentor-8-gratuito.png`, fullPage: true });
});

test("tour: 5 telas por Configurações, voltar, avançar, concluir, pular e nada cortado", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "mentor");
 await useActor(context, eu);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 await page.goto("/");
 await expect(page.locator(".hero").first()).toBeVisible();
 const tour = page.getByRole("dialog", { name: "Tour do FinanFlow" });
 await expect(tour, "quem já viu o tour antigo não é obrigado a ver de novo").toHaveCount(0);
 const abrir = async () => {
  await page.getByRole("button", { name: "Abrir menu do perfil", exact: true }).click();
  await page.getByRole("menuitem", { name: "Configurações", exact: true }).click();
  await page.getByRole("button", { name: /^Tour/ }).click();
  await expect(tour).toBeVisible();
 };
 await abrir();
 const passo = (n) => expect(tour.getByRole("progressbar")).toHaveAttribute("aria-valuenow", String(n));
 const tamanhos = info.project.name === "mobile" ? [[412, 839], [360, 640]] : [[1280, 720], [1024, 768]];
 for (let n = 1; n <= 5; n++) {
  await passo(n);
  await expect(tour.getByRole("button", { name: "Pular" })).toBeVisible();
  for (const [width, height] of [...tamanhos].reverse()) {
   await page.setViewportSize({ width, height });
   await page.waitForTimeout(350);
   const lado = await tour.evaluate((e) => [...e.querySelectorAll("*")].filter((x) => x.clientWidth && getComputedStyle(x).display !== "inline" && !x.closest("svg") && x.scrollWidth > x.clientWidth + 1).map((x) => `${x.className}: ${x.textContent.slice(0, 30)}`));
   expect(lado, `tela ${n} em ${width}px: texto cortado`).toEqual([]);
   if (height > 700) { const b = await tour.locator(".tour-main").boundingBox(); expect(b.y + b.height, `tela ${n} em ${width}x${height}: botão à vista sem rolar`).toBeLessThanOrEqual(height); }
  }
  expect((await ilegiveis(tour)).filter((x) => x.texto !== "Flow"), `tela ${n}: letra difícil de ler`).toEqual([]);
  if (process.env.PRINTS_DIR) { fs.mkdirSync(process.env.PRINTS_DIR, { recursive: true }); await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name === "mobile" ? "celular" : "pc"}-tour-${n}.png` }); }
  if (n === 3) { await tour.getByRole("button", { name: "Voltar" }).click(); await passo(2); await tour.getByRole("button", { name: "Próximo" }).click(); await passo(3); }
  if (n < 5) await tour.getByRole("button", { name: n === 1 ? "Começar" : "Próximo" }).click();
 }
 await tour.getByRole("button", { name: "Concluir" }).click();
 await expect(tour).toHaveCount(0);
 await abrir();
 await passo(1);
 await tour.getByRole("button", { name: "Pular" }).click();
 await expect(tour).toHaveCount(0);
});
