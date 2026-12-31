import { test, expect } from "@playwright/test";
import { varredura } from "../botoes.js";
import { call } from "../financial-fixtures.js";
// Varredura dos botões da Administração, só com clientes descartáveis criados em server.mjs.
const password = "Browser-test-only-947!";
const nomeExato = (raiz, name) => raiz.getByRole("button", { name, exact: true });
const amanha = (dias, corte = 10) => new Date(Date.now() + dias * 86400000).toISOString().slice(0, corte);
async function abrir(page, info) {
 page.setDefaultTimeout(12000);
 page.on("dialog", (d) => d.accept());
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await nomeExato(page, "Entrar").click();
 const gate = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), painel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await gate.or(painel).first().waitFor();
 if (await gate.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(password); await nomeExato(page, "Confirmar e entrar").click(); }
 await expect(painel).toBeVisible();
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
}
async function aba(page, info, nome) {
 if (info.project.name === "desktop") return nomeExato(page.locator(".admin-sidebar nav"), nome).click();
 const barra = page.locator(".admin-mobile-nav");
 if (["Painel", "Clientes", "Assinaturas", "Relatórios"].includes(nome)) return nomeExato(barra, nome).click();
 await nomeExato(barra, "Mais").click();
 return nomeExato(page.locator(".admin-more-menu"), nome).click();
}
const semRolagem = async (page, onde) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `rolagem lateral em ${onde}`).toBeLessThanOrEqual(0);

test("Clientes: bloquear, exportar e tudo da ficha do cliente", async ({ page }, info) => {
 test.setTimeout(240000);
 const v = varredura(page, info), nome = info.project.name;
 await abrir(page, info);
 await aba(page, info, "Clientes");
 const linha = (tipo) => page.locator("article", { hasText: `${nome}.botao-${tipo}@example.test` });
 const usuario = { url: /\/api\/admin\/users\/[0-9a-f]{24}$/, metodo: "PATCH" };
 await v.falha("Clientes · Bloquear", nomeExato(linha("cliente"), "Bloquear"), usuario);
 await v.aciona("Clientes · Bloquear", nomeExato(linha("cliente"), "Bloquear"), { ...usuario, texto: /bloquead/i });
 await v.print("admin-clientes-bloqueado");
 await semRolagem(page, "Clientes");
 await v.aciona("Clientes · Desbloquear", nomeExato(linha("cliente"), "Desbloquear"), { ...usuario, texto: /desbloquead|liberad/i });
 const baixa = page.waitForEvent("download");
 await page.locator(".export-clients").click(); await baixa; v.testados.push("Clientes · Exportar");

 await nomeExato(linha("cliente"), "Ver cliente").click();
 const ficha = page.getByRole("dialog");
 await expect(ficha.getByText("Notas internas")).toBeVisible();
 const acao = { ...usuario, fazendo: undefined, pronto: false, texto: "Acesso atualizado com sucesso." };
 await v.falha("Ficha · Bloquear", nomeExato(ficha, "Bloquear"), usuario);
 for (const b of ["Bloquear", "Desbloquear", "Encerrar sessões", "+3 dias", "+7 dias", "+15 dias", "+30 dias", "Encerrar teste", "Plus", "Premium", "Gratuito"]) {
  await v.aciona(`Ficha · ${b}`, nomeExato(ficha, b), { ...acao, enquanto: () => expect(ficha.locator(".busy")).toBeVisible() });
 }
 await v.print("admin-ficha-aviso");
 for (const papel of ["ADMIN", "USER"]) { await ficha.locator("select").selectOption(papel); await v.visivel("Acesso atualizado com sucesso.", "Ficha · Função"); await expect(ficha.locator("select")).toHaveValue(papel); }
 v.testados.push("Ficha · Função do cliente");
 await v.falha("Ficha · Enviar recuperação", nomeExato(ficha, "Enviar recuperação"), { url: /\/recovery$/ });
 const semEnvio = (u) => /\/recovery$/.test(u.pathname); // o servidor de teste não envia e-mail
 await page.route(semEnvio, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
 await v.aciona("Ficha · Enviar recuperação", nomeExato(ficha, "Enviar recuperação"), { url: /\/recovery$/, fazendo: /Enviando/, texto: /ecupera/ });
 await page.unroute(semEnvio);
 await expect(nomeExato(ficha, "Adicionar nota")).toBeDisabled();
 await ficha.getByPlaceholder("Nota privada para administradores").fill("Nota da varredura");
 await v.aciona("Ficha · Adicionar nota", nomeExato(ficha, "Adicionar nota"), { url: /\/notes$/, pronto: false, texto: "Nota adicionada." });
 await expect(ficha.locator(".notes")).toContainText("Nota da varredura");
 await nomeExato(ficha, "Fechar detalhes do cliente").click();

 await nomeExato(linha("apagar"), "Ver cliente").click();
 await nomeExato(ficha, "Excluir conta e dados vinculados").click();
 const certeza = ficha.locator(".admin-confirm"), some = { url: usuario.url, metodo: "DELETE" };
 await v.falha("Ficha · Excluir conta", nomeExato(certeza, "Excluir conta"), some);
 await v.aciona("Ficha · Excluir conta", nomeExato(certeza, "Excluir conta"), { ...some, fazendo: /Excluindo/, texto: /exclu/i, enquanto: () => v.print("admin-excluindo-conta") });
 await expect(ficha).toHaveCount(0);
 await expect(linha("apagar")).toHaveCount(0);
 v.fim("Administração · Clientes");
});

test("Assinaturas, planos, cupons e relatórios da Administração", async ({ page }, info) => {
 test.setTimeout(240000);
 const v = varredura(page, info), codigo = `VAR${info.project.name.toUpperCase()}`;
 await abrir(page, info);
 await aba(page, info, "Assinaturas");
 const form = page.locator(".admin-inline-form");
 await form.locator("select").first().selectOption({ label: await form.locator("option", { hasText: `${info.project.name}.botao-cliente` }).or(form.locator("option", { hasText: `${info.project.name} cliente` })).first().textContent() });
 await form.locator('input[type="date"]').last().fill(amanha(30));
 await v.falha("Assinaturas · Ativar manualmente", nomeExato(form, "Ativar manualmente"), { url: /\/subscriptions$/ });
 await v.aciona("Assinaturas · Ativar manualmente", nomeExato(form, "Ativar manualmente"), { url: /\/subscriptions$/, fazendo: /Salvando/, texto: "Assinatura ativada." });
 await semRolagem(page, "Assinaturas");

 await aba(page, info, "Planos");
 await nomeExato(page, "Editar plano").first().click();
 await expect(page.locator(".plan-form input").first()).toBeInViewport();
 await expect(page.locator(".plan-form input").first()).not.toHaveValue(""); v.testados.push("Planos · Editar plano");
 await v.falha("Planos · Salvar plano", nomeExato(page, "Salvar plano"), { url: /\/plans\/[0-9a-f]{24}$/, metodo: "PATCH" });
 await v.aciona("Planos · Salvar plano", nomeExato(page, "Salvar plano"), { url: /\/plans\/[0-9a-f]{24}$/, metodo: "PATCH", fazendo: /Salvando/, pronto: false, texto: "Plano salvo." });

 await aba(page, info, "Cupons");
 await page.locator(".admin-section-head button").first().click();
 const cf = page.locator(".coupon-form");
 await cf.getByLabel("Código").fill(codigo);
 await cf.getByLabel("Valor do benefício").fill("10");
 await cf.getByLabel("Data de início").fill(amanha(0));
 await v.falha("Cupons · Criar cupom", nomeExato(cf, "Criar cupom"), { url: /\/coupons$/ });
 await v.aciona("Cupons · Criar cupom", nomeExato(cf, "Criar cupom"), { url: /\/coupons$/, fazendo: /Salvando/ });
 const cupom = page.locator("article.coupon-table", { hasText: new RegExp(`${codigo}(?!-)`) });
 await nomeExato(cupom, "Editar").click();
 await cf.getByLabel("Descrição").fill("Cupom de teste");
 await v.aciona("Cupons · Salvar alterações", nomeExato(cf, "Salvar alterações"), { url: /\/coupons\//, metodo: "PATCH", fazendo: /Salvando/ });
 await v.falha("Cupons · Desativar", nomeExato(cupom, "Desativar"), { url: /\/toggle$/ });
 await v.aciona("Cupons · Desativar", nomeExato(cupom, "Desativar"), { url: /\/toggle$/, texto: "Cupom desativado." });
 await v.print("admin-cupom-desativado");
 await v.aciona("Cupons · Ativar", nomeExato(cupom, "Ativar"), { url: /\/toggle$/, texto: "Cupom ativado." });
 await v.aciona("Cupons · Utilizações", nomeExato(cupom, "Utilizações"), { url: /\/usages$/, metodo: "GET", fazendo: /Abrindo/, pronto: false });
 await expect(page.getByRole("heading", { name: /tiliza/ }).first()).toBeInViewport();
 await nomeExato(page, "Fechar").or(page.getByRole("button", { name: /Fechar/ })).first().click();
 await v.aciona("Cupons · Duplicar", nomeExato(cupom, "Duplicar"), { url: /\/duplicate$/, fazendo: /Duplicando/, texto: "Cópia criada como desativada." });
 await v.falha("Cupons · Excluir", nomeExato(cupom, "Excluir"), { url: /\/coupons\/[0-9a-f]{24}$/, metodo: "DELETE" });
 const vizinhos = []; page.on("request", (r) => { if (/\/coupons\/[^/]+\/(toggle|duplicate|usages)$/.test(r.url())) vizinhos.push(r.url()); });
 await v.aciona("Cupons · Excluir", nomeExato(cupom, "Excluir"), { url: /\/coupons\/[0-9a-f]{24}$/, metodo: "DELETE", texto: `Cupom ${codigo} excluído.` });
 expect(vizinhos, "o segundo toque em Excluir não aciona o botão vizinho").toEqual([]);
 await expect(cupom).toHaveCount(0);
 await semRolagem(page, "Cupons");

 await aba(page, info, "Relatórios");
 for (const [i, nome, ok] of [[0, "Excel", "Planilha baixada."], [1, "PDF", "PDF baixado."]]) {
  const baixa = page.waitForEvent("download");
  await v.local(`Relatórios · ${nome}`, page.locator(".admin-report-bar button").nth(i), ok); await baixa;
 }
 v.fim("Administração · Assinaturas, planos, cupons e relatórios");
});

test("Comunicação, suporte, recursos, status, configurações e sair da Administração", async ({ page }, info) => {
 test.setTimeout(240000);
 const v = varredura(page, info), titulo = `Aviso varredura ${info.project.name}`;
 await abrir(page, info);
 expect((await call(page.request, "/api/support", { subject: `Chamado ${titulo}`, message: "Teste descartável", category: "QUESTION" })).status).toBeLessThan(300);
 await page.reload(); await expect(page.locator(".admin-shell")).toBeVisible();

 await aba(page, info, "Comunicação");
 const f = page.locator(".communication-form-card");
 await f.getByPlaceholder(/Manutenção programada/).fill(titulo);
 await f.locator("textarea").fill("Mensagem descartável");
 await nomeExato(f, "Admins").click();
 await f.locator('input[type="datetime-local"]').first().fill(amanha(20, 16)); await f.locator('input[type="datetime-local"]').last().fill(amanha(21, 16));
 await v.falha("Comunicação · Publicar aviso", nomeExato(f, "Publicar aviso"), { url: /\/announcements$/ });
 await v.aciona("Comunicação · Publicar aviso", nomeExato(f, "Publicar aviso"), { url: /\/announcements$/, fazendo: /Salvando/, texto: "Aviso publicado." });
 const aviso = page.locator(".announcements-list article", { hasText: titulo }), um = /\/announcements\/[0-9a-f]{24}$/;
 for (const [t, rotulo] of [["Visualizar", "Visualizar"], ["Editar", "Editar"]]) { await aviso.getByTitle(t).click(); await expect(f.getByRole("heading", { name: "Editar aviso" })).toBeInViewport(); v.testados.push(`Comunicação · ${rotulo}`); if (t === "Visualizar") await nomeExato(f, "Cancelar").click(); }
 await v.aciona("Comunicação · Salvar alterações", nomeExato(f, "Salvar alterações"), { url: um, metodo: "PATCH", fazendo: /Salvando/, texto: "Aviso atualizado." });
 await v.falha("Comunicação · Desativar", aviso.getByTitle("Desativar"), { url: um, metodo: "PATCH" });
 await v.aciona("Comunicação · Desativar", aviso.getByTitle("Desativar"), { url: um, metodo: "PATCH", texto: "Aviso desativado." });
 await v.print("admin-aviso-desativado");
 await v.aciona("Comunicação · Ativar", aviso.getByTitle("Ativar"), { url: um, metodo: "PATCH", texto: "Aviso ativado." });
 await v.falha("Comunicação · Excluir", aviso.getByTitle("Excluir"), { url: um, metodo: "DELETE" });
 await v.aciona("Comunicação · Excluir", aviso.getByTitle("Excluir"), { url: um, metodo: "DELETE", texto: "Aviso excluído." });
 await expect(aviso).toHaveCount(0);
 await semRolagem(page, "Comunicação");

 await aba(page, info, "Suporte");
 const chamado = page.locator(".ticket-list button", { hasText: titulo }), det = page.locator(".ticket-detail"), t = { url: /\/tickets\//, metodo: "PATCH" };
 for (const [b, ok] of [["Assumir", "Chamado em atendimento."], ["Resolver", "Chamado resolvido."], ["Fechar", "Chamado fechado."]]) {
  await chamado.click();
  await expect(det.getByRole("heading", { name: `Chamado ${titulo}` })).toBeInViewport();
  if (b === "Assumir") await v.falha("Suporte · Assumir", nomeExato(det, b), t);
  await v.aciona(`Suporte · ${b}`, nomeExato(det, b), { ...t, texto: ok, enquanto: b === "Resolver" ? () => v.print("admin-suporte-salvando") : undefined });
 }

 await aba(page, info, "Recursos");
 const recurso = page.locator(".feature-list article").first(), chave = recurso.locator(".toggle"), rec = { url: /\/features\//, metodo: "PATCH" };
 await v.falha("Recursos · Ligar/desligar", chave, rec);
 const ligado = (await recurso.getAttribute("class")) === "active";
 for (const estava of [ligado, !ligado]) await v.aciona(`Recursos · ${estava ? "Desligar" : "Ligar"}`, chave, { ...rec, pronto: false, texto: estava ? "Recurso desativado." : "Recurso ativado.", enquanto: () => expect(recurso).toContainText("Salvando...") });
 const publico = await recurso.locator("select").inputValue();
 for (const p of [publico === "ADMINS" ? "ALL" : "ADMINS", publico]) { await recurso.locator("select").selectOption(p); await v.visivel("Público atualizado.", "Recursos · Público"); await expect(recurso.locator("select")).toHaveValue(p); await expect(recurso.locator("select")).toBeEnabled(); }
 v.testados.push("Recursos · Público permitido");
 await v.print("admin-recursos");

 await aba(page, info, "Status do sistema");
 await v.aciona("Status · Atualizar status", nomeExato(page, "Atualizar status"), { url: /\/api\/ready$/, metodo: "GET", fazendo: /Verificando/ });

 await aba(page, info, "Configurações");
 await v.falha("Configurações · Salvar", nomeExato(page, "Salvar configurações"), { url: /\/config$/, metodo: "PATCH" });
 await v.aciona("Configurações · Salvar", nomeExato(page, "Salvar configurações"), { url: /\/config$/, metodo: "PATCH", fazendo: /Salvando/, texto: "Configurações salvas." });
 for (const [k, n] of [["users", "clientes"], ["plans", "planos"], ["subscriptions", "assinaturas"], ["coupons", "cupons"], ["audit", "auditoria"], ["config", "configurações"]]) {
  await v.aciona(`Configurações · Exportar ${n}`, nomeExato(page, `Exportar ${n}`), { url: new RegExp(`/export/${k}$`), metodo: "GET", fazendo: /Exportando/, texto: `Arquivo finanflow-${k}.json baixado.` });
 }
 await semRolagem(page, "Configurações");
 // Sair, por último
 await page.evaluate(() => scrollTo(0, 0));
 const sair = page.locator(".admin-profile-logout:visible");
 if (!(await sair.count())) await page.locator('button[aria-label*="erfil"]:visible, .admin-profile-trigger:visible').first().click();
  await sair.first().click();
  await expect(page.getByRole("alertdialog")).toContainText("Sair da conta?");
  await v.falha("Sair da conta", page.getByRole("alertdialog").getByRole("button", { name: "Sair", exact: true }), { url: /auth\/logout$/ });
  if (!(await page.getByRole("alertdialog").isVisible())) { await page.locator('button[aria-label*="erfil"]:visible, .admin-profile-trigger:visible').first().click(); await sair.first().click(); }
  await v.aciona("Sair da conta", page.getByRole("alertdialog").getByRole("button", { name: "Sair", exact: true }), { url: /auth\/logout$/, pronto: false });
 await expect(page.locator(".admin-shell .admin-content, .admin-sidebar")).toHaveCount(0);
 v.fim("Administração · Comunicação, suporte, recursos e configurações");
});

test("Todos os botões da Administração mostram o toque", async ({ page }, info) => {
 test.setTimeout(180000);
 const v = varredura(page, info);
 await abrir(page, info);
 await page.waitForTimeout(1500);
 let total = 0;
 for (const nome of ["Painel", "Clientes", "Assinaturas", "Relatórios", "Testes grátis", "Planos", "Cupons", "Comunicação", "Suporte", "Recursos", "Auditoria", "Status do sistema", "Configurações"]) {
  await aba(page, info, nome); await page.waitForTimeout(500);
  total += await v.toque(`Administração · ${nome}`);
 }
 console.log(`${info.project.name} · toque na Administração: ${total} botões conferidos`);
});
