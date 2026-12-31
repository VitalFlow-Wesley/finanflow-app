import { test, expect } from "@playwright/test";
import { actor, useActor, call, transaction, month } from "../financial-fixtures.js";
import { varredura } from "../botoes.js";
import { ilegiveis } from "../contraste.js";
// Busca (Ctrl+K) e marcar vários lançamentos. Contas descartáveis "busca", "lotea" e "loteb", criadas em server.mjs.
const mesPassado = (n) => { const d = new Date(`${month()}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
const criar = async (page, eu, extra) => {
 const r = await call(page.request, `/api/spaces/${eu.spaceId}/transactions`, transaction(extra));
 expect(r.status, JSON.stringify(r.body)).toBe(201);
 return r.body.transaction;
};
const naApi = async (page, eu) => (await call(page.request, `/api/spaces/${eu.spaceId}/transactions`)).body.transactions;
async function abrir(page) {
 await page.goto("/");
 await expect(page.locator(".hero").first()).toBeVisible();
 await expect(page.locator("#abertura")).toHaveCount(0);
 const lembrete = page.getByRole("button", { name: "Fechar lembrete", exact: true }); // conta vencida abre o lembrete sozinha
 await lembrete.click({ timeout: 4000 }).catch(() => undefined);
}
const naTela = (alvo) => expect.poll(() => alvo.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
const semRolagemLateral = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
// Botão desligado fica apagado de propósito e o verde de confirmar é cor aprovada; todo o resto tem de se ler bem.
const legivel = async (page, alvo) => { await page.waitForTimeout(500); expect((await ilegiveis(alvo)).filter((x) => !/lote-(pagar|voltar)|confirmation-ok/.test(x.classe))).toEqual([]); };
const irParaLancamentos = (page, info) => (info.project.name === "desktop" ? page.locator(".sidebar-nav") : page.locator(".bottom-bar")).getByRole("button", { name: "Lançamentos", exact: true }).click();

test("Busca: acha lançamento, conta, tela, planejamento e ação, e só leva até lá", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "busca"), v = varredura(page, info);
 await useActor(context, eu);
 const antigo = await criar(page, eu, { description: "Açaí da praça", amount: 87.4, category: "Alimentação", date: `${mesPassado(5)}-10`, status: "pago" });
 await criar(page, eu, { description: "Açougue do bairro", amount: 120, category: "Alimentação" });
 await criar(page, eu, { description: "Cinema", amount: 40, category: "Lazer", status: "pago" });
 await criar(page, eu, { type: "meta", description: "Viagem ao Chile", amount: 300, category: "Planejamento", status: "pago" });
 expect((await call(page.request, `/api/spaces/${eu.spaceId}/category-limits`, { category: "Lazer", limit: 200 }, "PUT")).status).toBe(200);
 const antes = (await naApi(page, eu)).length;
 const gravou = [];
 page.on("request", (r) => { if (r.url().includes("/api/spaces/") && r.method() !== "GET") gravou.push(`${r.method()} ${r.url()}`); });
 await abrir(page);
 const paleta = page.getByRole("dialog", { name: "Pesquisar no FinanFlow" }), campo = page.getByRole("combobox", { name: "Pesquisar" });
 const opcao = (texto) => paleta.getByRole("option").filter({ hasText: texto });

 // Abre pelo atalho com o campo pronto; Esc, clique fora e o próprio atalho fecham. Pelo botão também abre.
 for (const fechar of [() => page.keyboard.press("Escape"), () => page.mouse.click(4, 4), () => page.keyboard.press("Control+k")]) {
  await page.keyboard.press("Control+k");
  await expect(campo).toBeFocused();
  await fechar();
  await expect(paleta).toBeHidden();
 }
 await page.keyboard.press("Meta+k");
 await expect(paleta).toBeVisible();
 await page.keyboard.press("Escape");
 await page.getByRole("button", { name: "Pesquisar", exact: true }).click();
 await expect(campo).toBeFocused();

 await campo.fill("aç");
 await expect(opcao("Açaí da praça")).toBeVisible();
 await expect(opcao("Açougue do bairro")).toBeVisible();
 await semRolagemLateral(page);
 await legivel(page, paleta);
 await v.print("paleta-resultados");
 await campo.fill("xyzxyz");
 await expect(paleta.getByRole("status")).toContainText("Nada encontrado para “xyzxyz”.");
 await page.waitForTimeout(500); await v.print("paleta-sem-resultado");

 // Lançamento de outro mês: por valor, com Enter. A tela abre no mês dele e ele fica à vista e destacado.
 await campo.fill("87,40");
 await expect(paleta.getByRole("option")).toHaveCount(1);
 await campo.press("Enter");
 await expect(paleta).toBeHidden();
 const linha = page.locator(`[data-achar="${antigo._id}"]`);
 await expect(linha).toContainText("Açaí da praça");
 await expect(linha).toHaveAttribute("data-achado", "");
 await naTela(linha);
 const [ano, mes] = mesPassado(5).split("-");
 await expect(page.getByRole("button", { name: "Mês do extrato" })).toContainText(new RegExp(`${["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][mes - 1]}/${ano}`, "i"));
 await page.waitForTimeout(500); await v.print("lancamento-encontrado");

 // Setas mudam a escolha e dão a volta.
 await page.keyboard.press("Control+k");
 await campo.fill("aç");
 await expect(paleta.getByRole("option", { selected: true })).toContainText("Açougue do bairro");
 await campo.press("ArrowDown");
 await expect(paleta.getByRole("option", { selected: true })).toContainText("Açaí da praça");
 await campo.press("ArrowDown");
 await expect(paleta.getByRole("option", { selected: true })).toContainText("Açougue do bairro");
 await campo.press("ArrowUp");
 await expect(paleta.getByRole("option", { selected: true })).toContainText("Açaí da praça");

 // Conta, meta, limite e tela, com clique.
 await campo.fill("conta principal");
 await paleta.getByRole("group", { name: "Contas" }).getByRole("option").first().click();
 await expect(page.locator(`[data-achar="${eu.accountId}"]`)).toHaveAttribute("data-achado", "");
 for (const [texto, alvo] of [["viagem", "#metas-reservas"], ["lazer", ".category-limits"]]) {
  await page.keyboard.press("Control+k");
  await campo.fill(texto);
  await paleta.getByRole("group", { name: "Planejamento" }).getByRole("option").first().click();
  await expect(page.locator(alvo)).toHaveAttribute("data-achado", "");
 }
 await page.keyboard.press("Control+k");
 await campo.fill("configura");
 await campo.press("Enter");
 await expect(page.locator(".aj-row").first()).toBeVisible();

 // Ação rápida: só abre o formulário. Com ele aberto, o atalho não abre a busca por cima.
 await page.keyboard.press("Control+k");
 await campo.fill("novo lanc");
 await campo.press("Enter");
 await expect(page.getByRole("dialog", { name: "Novo lançamento" })).toBeVisible();
 await page.keyboard.press("Control+k");
 await expect(paleta).toBeHidden();
 await page.getByRole("button", { name: "Fechar lançamento" }).click();
 expect(gravou, "a busca nunca grava").toEqual([]);
 expect((await naApi(page, eu)).length).toBe(antes);

 // Valores escondidos continuam escondidos na busca.
 await irParaLancamentos(page, info);
 await page.getByRole("button", { name: "Ocultar valores" }).first().click();
 await page.keyboard.press("Control+k");
 await campo.fill("cinema");
 await expect(opcao("Cinema")).toContainText("••••");
 await expect(opcao("Cinema")).not.toContainText("40,00");
});

test("Seleção: resolve pendentes, desfaz, volta para pendente e exclui para a Lixeira", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const eu = await actor(info.project.name, "lotea"), v = varredura(page, info);
 await useActor(context, eu);
 for (const [description, extra] of [["Lote luz", { amount: 80 }], ["Lote água", { amount: 45 }], ["Lote salário", { type: "receita", category: "Salário", amount: 900 }], ["Lote internet", { amount: 99 }], ["Lote mercado", { amount: 210, status: "pago" }]]) await criar(page, eu, { description, date: `${month()}-28`, ...extra });
 await criar(page, eu, { description: "Lote sofá", amount: 100, installmentCount: 3 });
 const situacao = async () => Object.fromEntries((await naApi(page, eu)).map((x) => [x.description, `${x.status} ${x.amount} ${x.date.slice(8)}`]));
 await abrir(page);
 await irParaLancamentos(page, info);
 await page.getByRole("button", { name: "Selecionar", exact: true }).click();
 const barra = page.getByRole("region", { name: "Lançamentos marcados" }), botao = (name) => barra.getByRole("button", { name, exact: true });
 const caixa = (nome) => page.getByRole("checkbox", { name: `Marcar ${nome}`, exact: true });
 const janela = page.getByRole("alertdialog"), lote = { url: /\/transactions\/batch$/ };
 await expect(barra).toContainText("Toque para marcar");
 await expect(botao("Excluir")).toBeDisabled();
 // O toque em qualquer ponto da linha marca, inclusive no nome.
 for (const nome of ["Lote luz", "Lote água", "Lote salário"]) {
  await page.locator(".transaction-row", { hasText: nome }).click();
  await expect(caixa(nome)).toBeChecked();
 }
 await expect(barra).toContainText("3 marcados");
 await semRolagemLateral(page);
 await naTela(barra);
 await legivel(page, barra);
 await page.waitForTimeout(500); await v.print("selecao-marcados");

 // Pagar: pergunta antes, mostra o erro sem mudar nada e, no segundo toque, um pedido só.
 await botao("Marcar pago").click();
 await expect(janela).toContainText("Marcar 3 lançamentos como pagos ou recebidos?");
 await expect(janela).toContainText(/900,00 entram.*125,00 saem/);
 await legivel(page, janela);
 await v.print("selecao-confirmar-pago");
 await v.falha("Lote · Marcar pago", janela.getByRole("button", { name: "Marcar 3", exact: true }), lote);
 expect((await situacao())["Lote luz"]).toBe("pendente 80 28");
 await v.aciona("Lote · Marcar pago", janela.getByRole("button", { name: "Marcar 3", exact: true }), { ...lote, fazendo: /Aguarde/, texto: "3 lançamentos marcados como pagos ou recebidos." });
 let agora = await situacao();
 expect([agora["Lote luz"], agora["Lote água"], agora["Lote salário"], agora["Lote internet"]]).toEqual(["pago 80 28", "pago 45 28", "pago 900 28", "pendente 99 28"]);
 await page.waitForTimeout(500); await v.print("selecao-pronto");
 await v.aciona("Lote · Desfazer", botao("Desfazer"), { ...lote, fazendo: /Desfazendo/, pronto: false, texto: /Desfeito\. 3 lançamentos voltaram para pendente\./ });
 expect((await situacao())["Lote luz"]).toBe("pendente 80 28");

 // Voltar para pendente.
 await caixa("Lote mercado").check();
 await v.aciona("Lote · Voltar para pendente", botao("Voltar para pendente"), { ...lote, fazendo: /Voltando/, texto: "1 lançamento voltou para pendente." });
 expect((await situacao())["Lote mercado"]).toBe("pendente 210 28");

 // Excluir: conta antes (a compra parcelada leva as 3 parcelas) e só exclui depois do sim.
 for (const nome of ["Lote luz", "Lote internet", "Lote sofá"]) await caixa(nome).check();
 await botao("Excluir").click();
 await expect(janela).toContainText("Excluir 5 lançamentos?");
 await expect(janela).toContainText("5 lançamentos vão para a Lixeira");
 await expect(janela).toContainText("Você marcou 3");
 await legivel(page, janela);
 await v.print("selecao-confirmar-excluir");
 await janela.getByRole("button", { name: "Cancelar", exact: true }).click();
 expect(Object.keys(await situacao())).toContain("Lote luz");
 await botao("Excluir").click();
 await v.aciona("Lote · Excluir", janela.getByRole("button", { name: "Excluir 5", exact: true }), { ...lote, fazendo: /Aguarde/, texto: /5 lançamentos foram para a Lixeira/ });
 agora = await situacao();
 expect(Object.keys(agora).sort()).toEqual(["Lote mercado", "Lote salário", "Lote água"].sort());
 const { items } = (await call(page.request, `/api/spaces/${eu.spaceId}/trash`)).body;
 expect(items.map((x) => [x.description, x.count]).sort()).toEqual([["Lote internet", 1], ["Lote luz", 1], ["Lote sofá", 3]]);

 // Marcar todos, desmarcar e sair: as ações de cada linha voltam.
 await botao("Marcar todos").click();
 await expect(barra).toContainText("3 marcados");
 await botao("Desmarcar todos").click();
 await botao("Sair da seleção").click();
 await expect(barra).toBeHidden();
 await expect(page.locator(".transaction-row").first().getByRole("button", { name: "Excluir" })).toBeVisible();
});

test("Seleção no casal: faz o que pode e diz quantos ficaram de fora; a busca não mostra o outro no individual", async ({ page, context, browser }, info) => {
 test.setTimeout(120000);
 const a = await actor(info.project.name, "busca"), b = await actor(info.project.name, "loteb"), v = varredura(page, info);
 await useActor(context, a);
 const outro = await browser.newContext(); await useActor(outro, b);
 const convite = await call(page.request, "/api/spaces/couple", { partnerName: "Pessoa teste" });
 expect(convite.status).toBe(201);
 expect((await call(outro.request, `/api/invites/${convite.body.invite.code}/accept`, {})).status).toBe(200);
 await criar(page, a, { description: "Casal meu gasto" });
 await criar({ request: outro.request }, b, { description: "Casal gasto dela" });
 await abrir(page);
 const paleta = page.getByRole("dialog", { name: "Pesquisar no FinanFlow" }), campo = page.getByRole("combobox", { name: "Pesquisar" });
 await page.keyboard.press("Control+k");
 await campo.fill("casal");
 await expect(paleta.getByRole("option").filter({ hasText: "Casal meu gasto" })).toBeVisible();
 await expect(paleta.getByRole("option").filter({ hasText: "Casal gasto dela" })).toHaveCount(0);
 await page.keyboard.press("Escape");
 await page.getByRole("button", { name: "Abrir menu do perfil" }).click();
 await page.getByRole("menuitemradio", { name: /Casal/ }).click();
 await expect(page.locator(".couple-avatars").first()).toBeAttached();
 await expect(page.locator(".boot-cover")).toHaveCount(0);
 await page.keyboard.press("Control+k");
 await campo.fill("casal gasto dela");
 await campo.press("Enter");
 await expect(page.locator("[data-achado]")).toContainText("Casal gasto dela");
 await page.getByRole("button", { name: "Selecionar", exact: true }).click();
 for (const nome of ["Casal meu gasto", "Casal gasto dela"]) await page.getByRole("checkbox", { name: `Marcar ${nome}`, exact: true }).check();
 await page.getByRole("button", { name: "Marcar pago", exact: true }).click();
 await page.getByRole("alertdialog").getByRole("button", { name: "Marcar 2", exact: true }).click();
 await v.visivel(/1 lançamento marcado como pago ou recebido\. 1 ficou de fora: Só quem criou o lançamento pode mudar\./, "resultado parcial");
 await expect(page.getByRole("alertdialog")).toBeHidden();
 await page.waitForTimeout(500); await v.print("selecao-casal-parcial");
 expect((await naApi({ request: outro.request }, b)).find((x) => x.description === "Casal gasto dela").status).toBe("pendente");
 await outro.close();
});
