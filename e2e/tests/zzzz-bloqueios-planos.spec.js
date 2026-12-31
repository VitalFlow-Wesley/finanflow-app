import { test, expect } from "@playwright/test";
import { actor, useActor, call, transaction } from "../financial-fixtures.js";
import { varredura } from "../botoes.js";
import { ilegiveis } from "../contraste.js";
// Travas por plano, no servidor e na tela. Contas descartáveis "gratis", "plus", "premium" e "emteste", criadas em server.mjs.
const semRolagemLateral = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
async function abrir(page) {
 await page.goto("/");
 await expect(page.locator(".hero").first()).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0);
}
// Abre a tela pelo caminho de verdade: barra lateral no PC; barra de baixo ou leque do Novo no celular.
async function ir(page, info, tela) {
 if (info.project.name === "desktop") return page.locator(".sidebar-nav").getByRole("button", { name: tela, exact: true }).click();
 const barra = page.locator(".bottom-bar").getByRole("button", { name: tela, exact: true });
 if (await barra.count()) return barra.click();
 await page.getByRole("button", { name: "Novo: abrir atalhos" }).click();
 await page.getByRole("menuitem", { name: tela === "Conectar assistente" ? "Conectar meu assistente" : tela, exact: true }).click();
}
const cartao = (page, nome) => page.getByRole("region", { name: `${nome}: recurso dos planos Plus e Premium` });
const TELAS = [["Planejamento", "Planejamento"], ["Assistente", "Assistente"], ["Importar extrato", "Importar extrato"], ["Conectar assistente", "Assistente"]];
// O que o servidor responde em cada recurso da tabela, por fora da tela.
async function servidor(page, eu) {
 const s = `/api/spaces/${eu.spaceId}`, mes = new Date().toISOString().slice(0, 7);
 const pedidos = {
  relatorios: [["/api/reports/generate", { tipo: "diario" }], [`${s}/report-export?de=${mes}&ate=${mes}`]],
  planejamento: [[`${s}/purchase-plans`], [`${s}/category-limits`], [`${s}/debt-plan`], [`${s}/transactions`, transaction({ type: "meta", description: "Reserva", amount: 10, status: "pago" })]],
  assistente: [[`${s}/agent/message`, { text: "Qual meu saldo?" }], ["/api/assistant-keys", { name: "Javis", permissions: ["read"], consent: true }]],
  extrato: [[`${s}/import/preview`, { nome: "e.csv", conteudo: "Data;Descrição;Valor\n10/12/2026;Mercado;-50,00\n" }]],
  suporte: [["/api/support", { subject: "Ajuda", message: "Olá", priority: true }]],
  multiconta: [[`${s}/accounts`, { name: "Segunda conta" }]],
 };
 const travados = [];
 for (const [recurso, lista] of Object.entries(pedidos)) {
  const recusas = [];
  for (const [path, body] of lista) { const r = await call(page.request, path, body); recusas.push(r.status === 403 && r.body.code === "PLAN_REQUIRED" && r.body.recurso === recurso); }
  expect(new Set(recusas).size, `${recurso}: ${recusas}`).toBe(1);
  if (recusas[0]) travados.push(recurso);
 }
 return travados.sort();
}

test("Gratuito: tudo o que é pago fica travado no servidor e a tela diz o que fazer", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const eu = await actor(info.project.name, "gratis"), v = varredura(page, info);
 await useActor(context, eu);
 expect(await servidor(page, eu)).toEqual(["assistente", "extrato", "multiconta", "planejamento", "relatorios", "suporte"]);
 expect((await call(page.request, `/api/spaces/${eu.spaceId}/transactions`, transaction({ description: "Mercado do mês", amount: 80, category: "Alimentação", status: "pago" }))).status).toBe(201);
 const erros = [];
 page.on("response", (r) => { if (r.url().includes("/api/") && r.status() === 403) erros.push(r.url()); });
 await abrir(page);

 for (const [tela, nome] of TELAS) {
  await ir(page, info, tela);
  const alvo = cartao(page, nome);
  await expect(alvo).toBeVisible();
  await expect(alvo.getByText("Disponível nos planos Plus e Premium")).toBeVisible();
  await expect(alvo.getByRole("button", { name: /Quero o Plus.*9,90\/mês/ })).toBeVisible();
  await expect(alvo.getByRole("button", { name: /Quero o Premium.*19,90\/mês/ })).toBeVisible();
  await semRolagemLateral(page);
  await page.waitForTimeout(500);
  expect(await ilegiveis(alvo)).toEqual([]);
  if (tela === "Planejamento") { await v.print("bloqueio-planejamento-topo"); await alvo.getByRole("button", { name: /Quero o Plus/ }).evaluate((e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(400); }
  await v.print(`bloqueio-${tela.toLowerCase().replace(/\s/g, "-")}`);
 }

 // "Já tenho o plano" responde na tela; "Voltar ao Início" volta.
 await cartao(page, "Assistente").getByRole("button", { name: "Já tenho o plano: atualizar" }).click();
 await expect(cartao(page, "Assistente").getByText(/Seu plano atual é o Gratuito/)).toBeVisible();
 await cartao(page, "Assistente").getByRole("button", { name: "Voltar ao Início" }).click();
 await expect(page.locator(".hero").first()).toBeVisible();

 // Meta de quando tinha plano pago: não some e pode voltar ao saldo.
 await ir(page, info, "Planejamento");
 await expect(page.getByText("Viagem guardada")).toBeVisible();
 await page.getByRole("button", { name: "Devolver ao saldo" }).click();
 await page.getByRole("button", { name: "Excluir meta" }).click();
 await expect(page.getByText("Viagem guardada")).toHaveCount(0);

 // Relatórios: o básico do mês aparece; o resto mostra o cartão, inclusive pelos botões de exportar.
 await ir(page, info, "Relatórios");
 await expect(page.getByText("Relatório básico de", { exact: false })).toBeVisible();
 await expect(page.locator(".report-kpi.expense strong")).toContainText("80,00");
 await expect(page.getByRole("heading", { name: "Gastos por categoria" })).toBeVisible();
 for (const nome of ["Evolução financeira", "Período anterior", "Insights do período"]) await expect(page.getByText(nome)).toHaveCount(0);
 await expect(page.getByLabel("Período do relatório")).toHaveCount(0);
 await expect(page.locator(".floating-message")).toHaveCount(0); // o aviso da meta some sozinho em 8 s
 await v.print("relatorio-basico");
 for (const nome of ["Planilha", "PDF"]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: `${nome}: disponível nos planos Plus e Premium` }).click();
  await expect(cartao(page, "Relatórios completos e exportação").getByRole("button", { name: /Quero o Plus/ })).toBeInViewport();
 }
 await page.waitForTimeout(600);
 await v.print("relatorio-exportar-travado");

 // Contas: a que existe continua; criar outra explica o plano.
 await ir(page, info, "Contas");
 await expect(page.getByText("O plano Gratuito cria 1 conta.", { exact: false }).first()).toBeVisible();
 await page.getByRole("button", { name: "Nova conta" }).click();
 await expect(cartao(page, "Mais de uma conta")).toBeVisible();
 await page.waitForTimeout(500);
 expect(await ilegiveis(cartao(page, "Mais de uma conta"))).toEqual([]);
 await v.print("bloqueio-segunda-conta");

 // Pedir o plano abre o Suporte preenchido, e o pedido sai de verdade.
 await cartao(page, "Mais de uma conta").getByRole("button", { name: /Quero o Plus/ }).click();
 await expect(page.getByPlaceholder("Assunto")).toHaveValue("Quero o plano Plus");
 await expect(page.getByText("Pedido preenchido.", { exact: false })).toBeVisible();
 await expect(page.getByText("Suporte prioritário: só no plano Premium")).toBeVisible();
 await page.waitForTimeout(800); // fim da transição de tela
 await v.print("pedido-de-plano-no-suporte");
 await page.getByRole("button", { name: "Enviar chamado" }).click();
 await expect(page.getByText("Chamado enviado.")).toBeVisible();
 expect((await call(page.request, "/api/support/me")).body.tickets[0]).toMatchObject({ subject: "Quero o plano Plus", priority: false });

 // Configurações → Relatórios inteligentes e Conectar meu assistente mostram o mesmo cartão.
 for (const [linha, nome] of [["Relatórios inteligentes", "Relatórios completos e exportação"], ["Conectar meu assistente", "Assistente"]]) {
  await ir(page, info, "Configurações");
  await page.getByRole("button", { name: new RegExp(`^${linha}`) }).click();
  await expect(cartao(page, nome)).toBeVisible();
 }
 expect(erros).toEqual([]); // a tela não fica batendo em rota travada
});

for (const [kind, nome, travados] of [["plus", "Plus", ["suporte"]], ["premium", "Premium", []], ["emteste", "Teste vigente", []]]) test(`${nome}: telas pagas abertas${travados.length ? ", travado só no suporte prioritário" : ", sem trava"}`, async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, kind), v = varredura(page, info);
 await useActor(context, eu);
 expect(await servidor(page, eu)).toEqual(travados);
 await abrir(page);
 for (const [tela, alvo] of [["Planejamento", page.getByRole("heading", { name: "Metas e reservas" })], ["Assistente", page.locator(".agt").first()], ["Importar extrato", page.getByRole("heading", { name: /extrato/i }).first()], ["Conectar assistente", page.getByRole("heading", { name: "Como funciona" })]]) {
  await ir(page, info, tela);
  await expect(alvo).toBeVisible();
  await expect(page.locator(".bloqueio")).toHaveCount(0);
 }
 await ir(page, info, "Relatórios");
 await expect(page.getByLabel("Período do relatório")).toBeVisible();
 const baixar = page.waitForEvent("download");
 await page.getByRole("button", { name: "Planilha", exact: true }).click();
 expect((await baixar).suggestedFilename()).toMatch(/^finanflow-relatorio-.*\.csv$/);
 await expect(page.getByRole("button", { name: "Baixada" })).toBeVisible();
 await ir(page, info, "Contas");
 await page.getByRole("button", { name: "Nova conta" }).click();
 await expect(page.getByRole("dialog", { name: "Nova conta" }).getByRole("button", { name: "Criar conta" })).toBeVisible();
 await expect(page.locator(".bloqueio")).toHaveCount(0);
 await page.getByRole("button", { name: "Fechar nova conta" }).click();
 await ir(page, info, "Configurações");
 await page.getByRole("button", { name: /^Fale conosco/ }).click();
 await expect(page.getByText(travados.length ? "Suporte prioritário: só no plano Premium" : "Suporte prioritário ativo", { exact: false })).toBeVisible();
 if (kind !== "emteste") { await page.waitForTimeout(800); await v.print(`suporte-${kind}`); }
});

test("Plano liberado com o app aberto: o botão atualizar destrava na hora", async ({ page, context }, info) => {
 const eu = await actor(info.project.name, "gratis");
 await useActor(context, eu);
 await abrir(page);
 await ir(page, info, "Importar extrato");
 const alvo = cartao(page, "Importar extrato");
 await expect(alvo).toBeVisible();
 // A resposta do servidor passa a dizer que o plano foi liberado (a mudança real é feita na Administração, testada à parte).
 await page.route("**/api/me", async (route) => { const r = await route.fetch(), corpo = await r.json(); for (const nome of Object.keys(corpo.user.recursos)) corpo.user.recursos[nome] = true; await route.fulfill({ response: r, json: corpo }); });
 await alvo.getByRole("button", { name: "Já tenho o plano: atualizar" }).click();
 await expect(page.locator(".bloqueio")).toHaveCount(0);
 await expect(page.getByRole("heading", { name: /extrato/i }).first()).toBeVisible();
});
