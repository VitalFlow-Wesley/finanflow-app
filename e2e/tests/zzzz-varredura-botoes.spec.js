import { test, expect, request as pwRequest } from "@playwright/test";
import { actor, useActor, call, transaction, month, base } from "../financial-fixtures.js";
import { varredura } from "../botoes.js";
// Varredura dos botões do app: cada ação mostra o toque, o progresso, o resultado e o erro, sem repetir a ação.
// Tudo em contas descartáveis ("botoes" e "botoesb"), criadas em server.mjs.
const nomeExato = (raiz, name) => raiz.getByRole("button", { name, exact: true });
async function dinheiro(campo, valor) { await campo.click(); for (let i = 0; i < 12; i++) await campo.press("Backspace"); await campo.pressSequentially(String(Math.round(valor * 100))); }
async function abrir(page, context, fixture) {
 await useActor(context, fixture);
 page.setDefaultTimeout(12000);
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 page.on("dialog", (d) => d.accept());
 await page.goto("/");
 await expect(page.locator(".hero").first()).toBeVisible();
}
async function aba(page, info, nome) {
 if (nome === "Configurações" || nome === "Perfil") {
  await nomeExato(page, "Abrir menu do perfil").click();
  return page.getByRole("menuitem", { name: nome, exact: true }).click();
 }
 if (info.project.name === "desktop") return page.locator(".sidebar-nav").getByRole("button", { name: nome, exact: true }).click();
 const barra = page.getByRole("button", { name: nome, exact: true });
 if (["Início", "Lançamentos", "Contas"].includes(nome)) return barra.last().click();
 await page.getByRole("button", { name: "Novo: abrir atalhos", exact: true }).click();
 return page.getByRole("menuitem", { name: nome }).or(page.locator(".leque button", { hasText: nome })).first().click();
}
const ajustes = async (page, info, linha) => {
 await aba(page, info, "Configurações");
 await page.locator(".aj-row", { hasText: linha }).first().click();
};
const criar = async (page, espaco, extra) => {
 const r = await call(page.request, `/api/spaces/${espaco}/transactions`, transaction(extra));
 expect(r.status, JSON.stringify(r.body)).toBe(201);
 return r.body;
};

test("Lançamentos: pagar, receber, excluir, desfazer e cancelar recorrência", async ({ page, context }, info) => {
 test.setTimeout(150000);
 const eu = await actor(info.project.name, "botoes"), v = varredura(page, info);
 await useActor(context, eu);
 await criar(page, eu.spaceId, { description: "Varredura pagar", date: `${month()}-28` });
 await criar(page, eu.spaceId, { type: "receita", category: "Salário", description: "Varredura receber", date: `${month()}-28` });
 await criar(page, eu.spaceId, { description: "Varredura fixa", date: `${month()}-28`, recurrence: "monthly" });
 await abrir(page, context, eu);
 await aba(page, info, "Lançamentos");
 const linha = (t) => page.locator(".transactions-layout article, .transactions-layout .transaction-row", { hasText: t }).first();
 for (const [texto, rapido, marcar, ok] of [["Varredura pagar", "Pagar", "Marcar pago", "Pagamento confirmado."], ["Varredura receber", "Receber", "Marcar recebido", "Recebimento confirmado."]]) {
  await linha(texto).getByRole("button", { name: rapido }).first().click();
  const janela = page.getByRole("alertdialog");
  await v.falha(`Lançamentos · ${marcar}`, nomeExato(janela, marcar), { url: /\/status$/, metodo: "PATCH" });
  if (!(await janela.isVisible())) await linha(texto).getByRole("button", { name: rapido }).first().click();
  await v.aciona(`Lançamentos · ${marcar}`, nomeExato(janela, marcar), { url: /\/status$/, metodo: "PATCH", fazendo: /Aguarde/, texto: ok });
 }
 // Cancelar recorrência: pergunta antes.
 await linha("Varredura fixa").getByRole("button", { name: /Editar/ }).first().click();
 await nomeExato(page, "Cancelar recorrência").click();
 const janela = page.getByRole("alertdialog");
 await expect(janela).toContainText("Cancelar a recorrência?");
 await v.print("lancamentos-cancelar-recorrencia");
 await v.falha("Lançamentos · Cancelar recorrência", nomeExato(janela, "Cancelar recorrência"), { url: /cancel-recurrence$/ });
 await v.aciona("Lançamentos · Cancelar recorrência", nomeExato(janela, "Cancelar recorrência"), { url: /cancel-recurrence$/, fazendo: /Aguarde/, texto: /Recorrência cancelada\./ });
 // Novo lançamento, desfazer e excluir.
 for (const passo of ["desfazer", "excluir"]) {
  await nomeExato(page, "Novo lançamento").click();
  await page.getByRole("button", { name: /Lançamento manual/ }).click();
  const form = page.locator(".transaction-form-panel");
  await dinheiro(form.locator("[data-money-input]").first(), 12.5);
  await form.getByLabel("Descrição").fill(`Varredura ${passo}`);
  await form.getByLabel("Categoria").selectOption({ index: 1 });
  let pedidos = 0;
  const conta = (r) => { if (r.method() === "POST" && /\/transactions$/.test(new URL(r.url()).pathname)) pedidos++; };
  page.on("request", conta);
  await form.locator('button[type="submit"], button:not([type])').last().dblclick();
  await v.visivel(/Lançamento salvo\./, "Salvar lançamento");
  page.off("request", conta);
  expect(pedidos, "salvar lançamento uma vez").toBe(1);
  if (passo === "desfazer") {
   v.testados.push("Lançamentos · Salvar lançamento");
   await v.aciona("Lançamentos · Desfazer", nomeExato(page, "Desfazer"), { url: /\/transactions\/[a-f0-9]+$/, metodo: "DELETE", pronto: false, enquanto: () => v.visivel("Desfazendo...", "Desfazer"), texto: /Lançamento desfeito/ });
  }
 }
 await linha("Varredura excluir").getByRole("button", { name: /Excluir/ }).first().click();
 await v.aciona("Lançamentos · Excluir lançamento", nomeExato(page.getByRole("alertdialog"), "Excluir lançamento"), { url: /\/transactions\/[a-f0-9]+$/, metodo: "DELETE", fazendo: /Aguarde/, texto: /Lançamento excluído/ });
 await expect(page.locator(".transactions-layout")).not.toContainText("Varredura excluir");
 v.fim("Lançamentos");
});

test("Planejamento: metas, limites, compra e dívidas", async ({ page, context }, info) => {
 test.setTimeout(240000);
 const eu = await actor(info.project.name, "botoes"), v = varredura(page, info);
 await useActor(context, eu);
 // Com gasto no mês, a lista de limites cresce ao salvar e empurra a linha nova para baixo.
 await criar(page, eu.spaceId, { description: "Varredura gasto do mês", category: "Moradia", status: "pago", date: `${month()}-01` });
 await abrir(page, context, eu);
 await aba(page, info, "Planejamento");
 await nomeExato(page, "Nova meta").click();
 const meta = page.locator(".goal-form");
 await meta.getByLabel("Nome da meta").fill("Meta varredura");
 await dinheiro(meta.locator("[data-money-input]").nth(1), 30);
 await v.falha("Planejamento · Separar dinheiro", nomeExato(meta, "Separar dinheiro"), { url: /\/transactions$/ });
 await expect(meta.getByLabel("Nome da meta"), "o erro não fecha o formulário nem apaga o que foi digitado").toHaveValue("Meta varredura");
 await v.aciona("Planejamento · Separar dinheiro", nomeExato(meta, "Separar dinheiro"), { url: /\/transactions$/, fazendo: /Salvando/, texto: /Dinheiro separado/ });
 const cartao = page.locator(".goal-card", { hasText: "Meta varredura" });
 await nomeExato(cartao, "Editar").click();
 await v.aciona("Planejamento · Salvar alteração da meta", nomeExato(meta, "Salvar alteração"), { url: /\/transactions\//, metodo: "PUT", fazendo: /Salvando/, texto: "Meta atualizada." });
 await expect(meta).toHaveCount(0);
 await nomeExato(cartao, "Excluir").click();
 await v.aciona("Planejamento · Excluir meta", nomeExato(page.getByRole("alertdialog"), "Excluir meta"), { url: /\/transactions\//, metodo: "DELETE", fazendo: /Aguarde/, texto: /Meta excluída/ });
 await expect(cartao).toHaveCount(0);

 const limites = page.locator(".category-limits");
 await nomeExato(limites, "Ajustar").click();
 await limites.getByLabel("Categoria").fill("Lazer");
 await dinheiro(limites.locator("[data-money-input]"), 200);
 await v.falha("Planejamento · Salvar limite", nomeExato(limites, "Salvar limite"), { url: /category-limits$/, metodo: "PUT" });
 // Pior caso, com o pedido em andamento: o botão encostado na barra de baixo (ou no fim da tela, no PC). A linha salva nasce depois dele e tem de aparecer sozinha.
 // folga: espaço entre o fim do elemento e a barra (negativa = escondido atrás dela ou fora da tela).
 const folga = (alvo) => alvo.evaluate((e) => {
  const barra = document.querySelector('[aria-label="Novo: abrir atalhos"]')?.closest("nav")?.getBoundingClientRect();
  return (barra?.height ? barra.top : innerHeight) - e.getBoundingClientRect().bottom;
 });
 const encostar = async () => {
  const sobra = await folga(limites.locator(".limit-form > button"));
  await page.evaluate((y) => window.scrollBy({ top: y, behavior: "instant" }), 8 - sobra);
 };
 await v.aciona("Planejamento · Salvar limite", nomeExato(limites, "Salvar limite"), { url: /category-limits$/, metodo: "PUT", fazendo: /Salvando/, enquanto: encostar, texto: /Lazer: R\$/ });
 expect(await folga(limites.locator(".limit-saved li", { hasText: "Lazer" })), "a linha do limite salvo inteira, acima da barra").toBeGreaterThanOrEqual(0);
 await nomeExato(limites, "Remover").click();
 await expect(limites.locator(".limit-saved")).toContainText("Lazer"); // o primeiro toque só pergunta
 await v.falha("Planejamento · Remover limite", nomeExato(limites, "Confirmar"), { url: /category-limits\/Lazer$/, metodo: "DELETE" });
 await v.aciona("Planejamento · Remover limite", nomeExato(limites, "Confirmar"), { url: /category-limits\/Lazer$/, metodo: "DELETE", fazendo: /Removendo/, texto: "Limite de Lazer removido.", enquanto: () => v.print("planejamento-remover-limite") });
 await expect(limites.locator(".limit-saved")).toHaveCount(0);

 const compra = page.locator(".purchase-planner");
 await compra.getByPlaceholder("Ex: geladeira").fill("Bicicleta");
 await dinheiro(compra.locator("[data-money-input]"), 600);
 await compra.getByPlaceholder("Ex: 6").fill("6");
 await v.aciona("Planejamento · Adicionar compra", nomeExato(compra, "Adicionar ao planejamento"), { url: /purchase-plans$/, fazendo: /Salvando/, texto: /Objetivo de compra adicionado/ });
 const lixeira = compra.locator(".purchase-plan-delete");
 await lixeira.click();
 await v.visivel("Para excluir, segure a lixeira.", "toque curto na lixeira da compra");
 await v.print("planejamento-segure-lixeira");
 await lixeira.hover(); await page.mouse.down(); await page.waitForTimeout(1000); await page.mouse.up();
 await v.visivel("Planejamento de compra removido.", "Excluir compra");
 await expect(compra.locator(".purchase-plan-card")).toHaveCount(0);
 v.testados.push("Planejamento · Excluir compra");

 // Dívidas: a parte só aparece no vermelho. Uma despesa paga deixa o saldo negativo e sai no fim.
 await expect(page.locator(".debt-plan")).toHaveCount(0);
 const vermelho = await criar(page, eu.spaceId, { description: "Varredura vermelho", amount: 50000, status: "pago", date: `${month()}-01` });
 await page.reload();
 await aba(page, info, "Planejamento");
 const dividas = page.locator(".debt-plan");
 await nomeExato(dividas, "Adicionar dívida").first().click();
 const janela = page.locator(".dp-dialog");
 await janela.getByLabel("Nome", { exact: true }).fill("Cartão varredura");
 for (const [i, valor] of [900, 900, 100].entries()) await dinheiro(janela.locator("[data-money-input]").nth(i), valor);
 await janela.getByLabel("Próximo vencimento").fill(`${month()}-28`);
 await v.aciona("Dívidas · Salvar dívida", nomeExato(janela, "Salvar"), { url: /\/debts$/, fazendo: /Salvando/ });
 await expect(dividas.locator(".dp-debts")).toContainText("Cartão varredura");
 await v.falha("Dívidas · Atualizar dados", nomeExato(dividas, "Atualizar dados"), { url: /recalculate$/ });
 await v.aciona("Dívidas · Atualizar dados", nomeExato(dividas, "Atualizar dados"), { url: /recalculate$/, fazendo: /Atualizando/ });
 for (const nome of ["Avalanche", "Bola de neve", "Recomendado pelo FinanFlow"]) {
  const b = dividas.locator(".dp-strategies button", { hasText: nome });
  await v.aciona(`Dívidas · Estratégia ${nome}`, b, { url: /debt-plan$/, metodo: "PUT", fazendo: /Aplicando/, pronto: false });
  await expect(b).toHaveAttribute("aria-pressed", "true");
 }
 await dinheiro(dividas.locator(".dp-settings [data-money-input]"), 150);
 await v.aciona("Dívidas · Salvar valor", nomeExato(dividas, "Salvar valor"), { url: /debt-plan$/, metodo: "PUT", fazendo: /Salvando/ });
 await v.aciona("Dívidas · Ver plano mensal", dividas.getByRole("button", { name: /plano mensal/ }), { url: /debt-plan$/, metodo: "PUT", fazendo: /Abrindo/, pronto: false, texto: "Plano mensal para quitar dívidas" });
 await v.aciona("Dívidas · Trocar estratégia", dividas.locator(".dp-alternative-strategy"), { url: /debt-plan$/, metodo: "PUT", fazendo: /Trocando/ });
 await v.aciona("Dívidas · Recalcular plano", dividas.locator(".dp-recalculate"), { url: /recalculate$/, fazendo: /Recalculando/, enquanto: () => v.print("dividas-recalculando") });
 await aba(page, info, "Planejamento"); // tocar na aba sai do plano mensal
 await expect(page.locator(".dp-monthly")).toHaveCount(0);
 await nomeExato(dividas, "Ver detalhes").scrollIntoViewIfNeeded();
 expect(await dividas.locator(".dp-debt").evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).length), "linha da dívida cortada").toBe(0);
 await v.print("dividas-acoes");
 await nomeExato(dividas, "Ver detalhes").click();
 await nomeExato(janela, "Editar dados").click();
 await janela.getByLabel("Nome", { exact: true }).fill("Cartão editado");
 await v.aciona("Dívidas · Editar dados", nomeExato(janela, "Salvar"), { url: /\/update$/, fazendo: /Salvando/ });
 await expect(dividas.locator(".dp-debts")).toContainText("Cartão editado");
 await nomeExato(dividas, "Negociar").click();
 await janela.getByLabel("Novo vencimento").fill(`${month()}-28`);
 await v.aciona("Dívidas · Negociar", nomeExato(janela, "Salvar"), { url: /negotiate$/, fazendo: /Salvando/ });
 await nomeExato(dividas, "Marcar como quitada").click();
 await v.aciona("Dívidas · Confirmar quitação", nomeExato(janela, "Confirmar quitação"), { url: /mark-paid$/, fazendo: /Salvando/, texto: "Quitada" });
 await expect(dividas).toContainText("Parabéns! Você está sem dívidas.");
 expect((await call(page.request, `/api/spaces/${eu.spaceId}/transactions/${vermelho._id || vermelho.transaction?._id}`, undefined, "DELETE")).status).toBe(200);
 v.fim("Planejamento");
});

test("Contas e transferências: arquivar, reativar, mesclar, excluir, restaurar e pedidos", async ({ page, context }, info) => {
 test.setTimeout(240000);
 const eu = await actor(info.project.name, "botoes"), outro = await actor(info.project.name, "botoesb"), v = varredura(page, info);
 await useActor(context, eu);
 const contas = `/api/spaces/${eu.spaceId}/accounts`;
 for (const [name, bankCode] of [["Nubank", "260"], ["Inter", "077"]]) expect((await call(page.request, contas, { name, balance: 0, kind: "corrente", bankCode })).status).toBe(201);
 await abrir(page, context, eu);
 await aba(page, info, "Contas");
 const cartao = (n) => page.locator(".multi-account-list > li", { hasText: n }).first();
 const abre = async (n) => { const b = cartao(n).locator(".multi-account-card"); if (await b.getAttribute("aria-expanded") !== "true") await b.click(); };
 // Nova conta
 await nomeExato(page, "Nova conta").click();
 const nova = page.locator(".form-screen");
 await nova.locator("button, input", { hasText: /banco/i }).first().click().catch(() => undefined);
 await nova.getByRole("button", { name: "Cancelar", exact: true }).click();

 await abre("Inter");
 await v.falha("Contas · Tornar principal", nomeExato(page, "Definir Inter como principal"), { url: /\/primary$/ });
 await v.aciona("Contas · Tornar principal", nomeExato(page, "Definir Inter como principal"), { url: /\/primary$/, fazendo: /Salvando/, pronto: false, texto: "Inter agora é a conta principal." });
 await abre("Nubank");
 await nomeExato(page, "Editar Nubank").click();
 await v.aciona("Contas · Salvar edição", nomeExato(page.locator(".form-screen"), "Salvar"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "PUT", fazendo: /Salvando/, texto: "Conta atualizada." });
 await abre("Nubank");
 await v.falha("Contas · Arquivar", nomeExato(page, "Arquivar Nubank"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "PUT" });
 await v.aciona("Contas · Arquivar", nomeExato(page, "Arquivar Nubank"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "PUT", fazendo: /Arquivando/, texto: "Conta Nubank arquivada.", enquanto: () => v.print("contas-arquivando") });
 await expect(page.getByRole("list", { name: "Contas ativas" })).not.toContainText("Nubank");
 await page.getByText(/Contas arquivadas/).click();
 await abre("Nubank");
 await v.aciona("Contas · Reativar", nomeExato(page, "Reativar Nubank"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "PUT", fazendo: /Reativando/, texto: "Conta Nubank reativada." });
 await expect(page.getByRole("list", { name: "Contas ativas" })).toContainText("Nubank");
 await abre("Nubank");
 await nomeExato(page, "Excluir Nubank").click();
 await page.getByLabel("Digite o nome da conta para confirmar").fill("Nubank");
 await v.falha("Contas · Excluir", nomeExato(page, "Excluir definitivamente"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "DELETE" });
 await v.aciona("Contas · Excluir", nomeExato(page, "Excluir definitivamente"), { url: /\/accounts\/[a-f0-9]+$/, metodo: "DELETE", fazendo: /Excluindo/, texto: "Conta Nubank excluída." });
 await page.getByText(/Contas excluídas recentemente/).click();
 await v.falha("Contas · Restaurar", nomeExato(page, "Restaurar Nubank"), { url: /\/restore\// });
 await v.aciona("Contas · Restaurar", nomeExato(page, "Restaurar Nubank"), { url: /\/restore\//, fazendo: /Restaurando/, texto: /Conta Nubank restaurada/ });
 await abre("Nubank");
 await nomeExato(page, "Mesclar Nubank com outra conta").click();
 await expect(page.locator(".multi-merge-preview")).toBeVisible();
 await v.aciona("Contas · Mesclar", page.locator(".multi-account-merge .multi-account-form-actions button").first(), { url: /\/merge$/, fazendo: /Mesclando/, texto: /Contas mescladas/ });

 // Transferência entre as próprias contas
 await page.locator(".multi-transfer-btn").click();
 await page.locator(".tr-choice-card").first().click();
 const tela = page.locator(".transfer-screen");
 await dinheiro(tela.locator("[data-money-input]").first(), 5);
 await v.aciona("Transferir · Entre minhas contas", tela.locator(".transfer-submit"), { url: /\/transfers$/, texto: /Transferência registrada/ });

 // Pedidos entre pessoas: a outra pessoa é o usuário descartável "botoesb"
 const la = await pwRequest.newContext({ baseURL: base, extraHTTPHeaders: { Origin: base, Cookie: `finanflow_session=${outro.cookie}` } });
 const id = (await (await la.get("/api/me")).json()).user.publicId, meuId = (await call(page.request, "/api/me")).body.user.publicId;
 const contaLa = (await (await la.get(`/api/spaces/${outro.spaceId}/accounts`)).json()).accounts[0]._id;
 for (const amount of [11, 12]) expect((await la.post("/api/transfer-requests", { data: { toPublicId: meuId, amount, fromAccountId: contaLa, note: `varredura ${amount}` } })).status()).toBeLessThan(300);
 await page.locator(".multi-requests-btn").click();
 const pedidos = page.locator(".tr-screen"), item = (t) => pedidos.locator(".tr-item", { hasText: t });
 await v.falha("Transferir · Recusar", nomeExato(item("varredura 11"), "Recusar"), { url: /\/decline$/ });
 await v.aciona("Transferir · Recusar", nomeExato(item("varredura 11"), "Recusar"), { url: /\/decline$/, fazendo: /Recusando/, texto: "Pedido recusado. Nenhum saldo mudou.", enquanto: () => v.print("transferir-recusando") });
 await expect(item("varredura 11")).toContainText("Recusado");
 await nomeExato(item("varredura 12"), "Aceitar").click();
 await v.aciona("Transferir · Confirmar aceite", nomeExato(item("varredura 12"), "Confirmar"), { url: /\/accept$/, fazendo: /Aceitando/, texto: /Transferência aceita/ });
 await nomeExato(pedidos, "Nova transferência para pessoa").click();
 await pedidos.getByPlaceholder("FF-XXXXXXXX").fill(id);
 await v.falha("Transferir · Buscar pessoa", nomeExato(pedidos, "Buscar"), { url: /\/lookup\//, metodo: "GET" });
 await v.aciona("Transferir · Buscar pessoa", nomeExato(pedidos, "Buscar"), { url: /\/lookup\//, metodo: "GET", fazendo: /Buscando/, pronto: false, texto: id });
 await dinheiro(pedidos.locator("[data-money-input]"), 13);
 await v.aciona("Transferir · Enviar pedido", nomeExato(pedidos, "Enviar pedido"), { url: /\/transfer-requests$/, fazendo: /Enviando/, texto: /Pedido enviado/ });
 await v.aciona("Transferir · Cancelar pedido", nomeExato(pedidos, "Cancelar pedido"), { url: /\/cancel$/, fazendo: /Cancelando/, texto: "Pedido cancelado." });
 await la.dispose();
 v.fim("Contas e transferências");
});

test("Relatórios, Configurações, Perfil, assistente e casal", async ({ page, context }, info) => {
 test.setTimeout(300000);
 const eu = await actor(info.project.name, "botoes"), v = varredura(page, info);
 await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => undefined);
 await useActor(context, eu);
 const apagado = await criar(page, eu.spaceId, { description: "Varredura histórico" }), apagado2 = await criar(page, eu.spaceId, { description: "Varredura lixeira" });
 for (const x of [apagado, apagado2]) await call(page.request, `/api/spaces/${eu.spaceId}/transactions/${x.transaction?._id || x.transactions[0]._id}`, undefined, "DELETE");
 await page.addInitScript(() => { window.print = () => { document.title = "impresso"; }; });
 await abrir(page, context, eu);
 await aba(page, info, "Relatórios");
 await v.local("Relatórios · Planilha", nomeExato(page.locator(".reports-actions"), "Planilha"), "Baixada");
 const pdf = page.locator(".reports-actions .report-action").last();
 await expect(pdf).toHaveText("PDF"); await pdf.click(); await expect(page).toHaveTitle("impresso"); v.testados.push("Relatórios · PDF");

 await ajustes(page, info, "Histórico");
 // O Histórico só mostra; quem restaura é a Lixeira.
 await expect(page.locator(".aj-history > div", { hasText: "Varredura histórico" }).first()).toBeVisible();
 await expect(page.locator(".aj-history").getByRole("button")).toHaveCount(0);
 await ajustes(page, info, "Lixeira");
 await expect(page.locator(".aj-trash-item", { hasText: "Varredura histórico" })).toBeVisible();
 await v.falha("Lixeira · Restaurar", page.locator(".aj-trash-item", { hasText: "Varredura lixeira" }).getByRole("button"), { url: /\/restore$/ });
 await v.aciona("Lixeira · Restaurar", page.locator(".aj-trash-item", { hasText: "Varredura lixeira" }).getByRole("button"), { url: /\/restore$/, fazendo: /Restaurando/, texto: /Lançamento restaurado/ });

 await ajustes(page, info, "Fale conosco");
 const suporte = async () => { await page.getByPlaceholder("Assunto").fill("Varredura"); await page.getByPlaceholder("Conte o que aconteceu").fill("Teste descartável"); };
 await suporte();
 await v.falha("Suporte · Enviar chamado", nomeExato(page, "Enviar chamado"), { url: /\/api\/support$/ });
 await v.aciona("Suporte · Enviar chamado", nomeExato(page, "Enviar chamado"), { url: /\/api\/support$/, fazendo: /Enviando/, texto: "Chamado enviado." });
 await expect(page.locator(".aj-tickets > span")).toHaveCount(1);
 await v.print("suporte-enviado");

 await ajustes(page, info, "Proteção financeira");
 await v.aciona("Proteção · Salvar", nomeExato(page, "Salvar proteção"), { url: /\/settings$/, metodo: "PATCH", fazendo: /Salvando/, texto: /Limite protegido salvo/ });
 await ajustes(page, info, "Instalar na tela inicial");
 await expect(nomeExato(page, "Instalar aplicativo")).toBeDisabled();
 await v.visivel(/Adicionar à tela inicial/, "Instalar aplicativo desligado explica o caminho");
 v.testados.push("Aplicativo · Instalar (explica)");
 await aba(page, info, "Configurações");
 await v.local("Dados · Exportar dados", page.locator(".aj-row", { hasText: "Exportar dados" }), /Arquivo finanflow-.*\.json baixado\./);
 await v.print("dados-exportados");

 // Perfil: foto e nome
 await aba(page, info, "Perfil");
 await v.local("Perfil · Copiar ID", nomeExato(page.locator(".aj-id"), "Copiar"), "Copiado");
 await nomeExato(page, "Editar perfil").click();
 const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP8z8DAwMDAxMDAwMAAAA0GAQMpnP1vAAAAAElFTkSuQmCC", "base64");
 await page.locator('.aj input[type="file"]').setInputFiles({ name: "f.png", mimeType: "image/png", buffer: png });
 await expect(page.getByText("Clique em Salvar para confirmar a foto.")).toBeVisible(); // a foto vai junto no Salvar perfil
 await v.falha("Perfil · Salvar perfil", nomeExato(page, "Salvar perfil"), { url: /\/me\/profile$/, metodo: "PATCH" });
 await v.aciona("Perfil · Salvar perfil", nomeExato(page, "Salvar perfil"), { url: /\/me\/profile$/, metodo: "PATCH", fazendo: /Salvando/, texto: /Perfil salvo/ });

 // Relatórios inteligentes (o servidor pode não liberar para este usuário: aí a resposta é o aviso na tela)
 await ajustes(page, info, "Relatórios inteligentes");
 const liga = page.getByRole("switch", { name: "Receber relatórios" });
 await v.aciona("Relatórios inteligentes · Receber", liga, { url: /reports\/settings$/, metodo: "PUT", fazendo: /Salvando/, pronto: false });
 await expect(page.locator(".aj-note").first()).toBeVisible();

 // Assistente
 await ajustes(page, info, "Conectar meu assistente");
 const aa = page.locator(".assistant-access");
 await aa.locator('.aa-check input[type="checkbox"]').last().check();
 await v.falha("Assistente · Gerar chave", nomeExato(aa, "Gerar chave"), { url: /assistant-keys$/ });
 await v.aciona("Assistente · Gerar chave", nomeExato(aa, "Gerar chave"), { url: /assistant-keys$/, fazendo: /Gerando/, pronto: false });
 await aa.locator(".aa-fresh").scrollIntoViewIfNeeded();
 await v.local("Assistente · Copiar chave", nomeExato(aa, "Copiar chave"), "✓ Copiada");
 await nomeExato(aa, "Já guardei").click();
 await v.falha("Assistente · Renovar", nomeExato(aa, "Renovar"), { url: /\/renew$/ });
 await v.aciona("Assistente · Renovar", nomeExato(aa, "Renovar"), { url: /\/renew$/, fazendo: /Renovando/ });
 await expect(aa.locator(".aa-list > li")).toHaveCount(2); // a anterior continua valendo até ser revogada
 await v.aciona("Assistente · Permissão de editar", aa.locator(".aa-toggle").first(), { url: /\/permissions$/, metodo: "PATCH", pronto: false, texto: "Permissão salva." });
 await v.aciona("Assistente · Ver registro", aa.locator(".aa-link").first(), { url: /assistant-keys\/log$/, metodo: "GET", fazendo: /Abrindo registro/, pronto: false });
 await expect(aa.locator(".aa-log")).toBeVisible();
 await v.falha("Assistente · Revogar", nomeExato(aa, "Revogar").first(), { url: /assistant-keys\/[^/]+$/, metodo: "DELETE" });
 await v.print("assistente-erro-na-linha");
 // Pior caso: "Revogar" logo acima da barra de baixo, com outra chave depois. A confirmação tem de aparecer mesmo assim.
 await nomeExato(aa, "Revogar").first().evaluate((e, folga) => window.scrollBy({ top: e.getBoundingClientRect().bottom - (innerHeight - folga), behavior: "instant" }), info.project.name === "mobile" ? 110 : 10);
 await v.aciona("Assistente · Revogar", nomeExato(aa, "Revogar").first(), { url: /assistant-keys\/[^/]+$/, metodo: "DELETE", fazendo: /Revogando/, texto: /revogada\./ });
 await expect(aa.locator(".aa-list > li")).toHaveCount(1);
 await v.visivel(/revogada\./, "Assistente · Revogar, depois que a chave sai da lista");

 // Casal
 await aba(page, info, "Espaço do casal");
 await nomeExato(page, "Criar convite do casal").click();
 await page.getByPlaceholder("Ex: Ana").fill("Pessoa teste");
 await v.aciona("Casal · Criar convite", page.locator(".aj-invite-form .aj-main"), { url: /spaces\/couple$/, fazendo: /Criando/, pronto: false, texto: /Convite do casal criado/ });
 await v.aciona("Casal · Verificar aceite", nomeExato(page, "Verificar aceite"), { url: /\/api\/spaces$/, metodo: "GET", fazendo: /Verificando/, pronto: false, texto: /aguardando aceite/i });
 await v.local("Casal · Copiar convite", nomeExato(page, "Copiar link de convite"), "Link copiado");
 await nomeExato(page, "Sair do espaço compartilhado").click();
 const janela = page.getByRole("alertdialog");
 await v.aciona("Casal · Sair do espaço", nomeExato(janela, "Sair do espaço"), { url: /\/members\/me$/, metodo: "DELETE", fazendo: /Aguarde/, texto: /Você saiu do espaço do casal/, enquanto: () => v.print("casal-saindo") });

 // Zerar dados, por último
 await aba(page, info, "Configurações");
 await page.locator(".aj-row", { hasText: "Zerar dados financeiros" }).click();
 await janela.locator(".confirmation-type input").fill("ZERAR");
 const senhaZerar = janela.getByLabel("Sua senha", { exact: true });
 await senhaZerar.fill("senha-errada-123"); await nomeExato(janela, "Zerar dados").click();
 await expect(janela.getByRole("alert")).toHaveText("Senha incorreta. Nada foi apagado."); await v.print("dados-zerar-senha-errada");
 await senhaZerar.fill("Browser-test-only-947!");
 await v.aciona("Dados · Zerar dados", nomeExato(janela, "Zerar dados"), { url: /\/reset$/, metodo: "DELETE", fazendo: /Aguarde/, texto: "Dados financeiros zerados.", enquanto: () => v.print("dados-zerando") });
 await expect(janela).toHaveCount(0);
 v.fim("Relatórios, Configurações e casal");
});

test("Sair, sair de todos e apagar conta dão sinal antes da resposta", async ({ page, context }, info) => {
 test.setTimeout(120000);
 const eu = await actor(info.project.name, "botoesb"), v = varredura(page, info);
 await abrir(page, context, eu);
 await aba(page, info, "Perfil");
 await nomeExato(page, "Sair da conta").click();
  await expect(page.getByRole("alertdialog")).toContainText("Sair da conta?");
  await v.falha("Perfil · Sair da conta", nomeExato(page.getByRole("alertdialog"), "Sair"), { url: /auth\/logout$/ });
  if (await page.getByRole("alertdialog").isVisible()) await nomeExato(page.getByRole("alertdialog"), "Cancelar").click();
 await aba(page, info, "Configurações");
 const apagar = page.locator(".aj-row", { hasText: "Apagar conta" });
 await v.aciona("Dados · Apagar conta (abrir)", apagar, { url: /password-status$/, metodo: "GET", fazendo: /Abrindo/, pronto: false, texto: "Apagar sua conta?" });
 const janela = page.getByRole("alertdialog");
 await janela.locator(".confirmation-type input").fill("APAGAR");
 await janela.locator("#confirm-password").fill("senha-errada-de-teste");
 await nomeExato(janela, "Apagar minha conta").click();
 await expect(janela.getByRole("alert")).toBeVisible(); v.testados.push("Dados · Apagar conta (senha errada avisa)");
 await nomeExato(janela, "Cancelar").click();
 await ajustes(page, info, "Senha e biometria");
 await nomeExato(page, "Sair de todos os dispositivos").click();
 await v.falha("Segurança · Sair de todos", nomeExato(janela, "Sair de todos"), { url: /logout-all$/ });
 if (!(await janela.isVisible())) await nomeExato(page, "Sair de todos os dispositivos").click();
 await v.aciona("Segurança · Sair de todos", nomeExato(janela, "Sair de todos"), { url: /logout-all$/, fazendo: /Aguarde/, pronto: false, texto: /Você saiu de todos os dispositivos/ });
 v.fim("Sair");
});

test("Todos os botões das abas mostram o toque", async ({ page, context }, info) => {
 test.setTimeout(180000);
 const eu = await actor(info.project.name, "accounts"), v = varredura(page, info);
 await abrir(page, context, eu);
 await page.waitForTimeout(1500); // o CSS do toque é carregado depois da abertura
 let total = 0;
 for (const nome of ["Início", "Lançamentos", "Contas", "Planejamento", "Relatórios", "Assistente", "Espaço do casal", "Configurações", "Perfil"]) {
  await aba(page, info, nome);
  await page.waitForTimeout(700);
  total += await v.toque(nome);
 }
 for (const linha of ["Senha e biometria", "Conectar meu assistente", "Proteção financeira", "Histórico", "Lixeira", "Relatórios inteligentes", "Lembretes de vencimento", "Instalar na tela inicial", "Manual", "Fale conosco"]) {
  await ajustes(page, info, linha);
  await page.waitForTimeout(500);
  total += await v.toque(`Configurações · ${linha}`);
 }
 console.log(`${info.project.name} · toque: ${total} botões conferidos`);
});
