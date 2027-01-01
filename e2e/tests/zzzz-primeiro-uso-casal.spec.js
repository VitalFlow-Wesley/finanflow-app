import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { call, transaction } from "../financial-fixtures.js";
import { contrastes, ilegiveis } from "../contraste.js";
import fs from "node:fs";
import { cadastrar } from "../correio.js";
// Primeiro uso e casal: aviso que não bloqueia nada, textos legíveis, menu Novo com nomes inteiros, convite honesto e teste vencido explicado.
const dir = process.env.PRINTS_DIR, password = "Browser-test-only-947!";
async function shot(page, info, nome) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 if (info.project.name === "mobile") await page.setViewportSize({ width: 400, height: 839 });
 await page.waitForTimeout(500);
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA");
async function pessoa(page, info, nome, conta = true) {
 const r = await cadastrar((caminho, corpo) => call(page.request, caminho, corpo), { name: nome, email: `${nome}-${info.project.name}-${Date.now()}@example.test`.toLowerCase(), password, acceptLegal: true });
 expect(r.status, JSON.stringify(r.body)).toBe(200);
 await call(page.request, "/api/me/tour", { seen: true }, "PATCH");
 const espaco = (await call(page.request, "/api/spaces")).body.spaces.find((item) => item.type === "individual")._id;
 if (conta) await call(page.request, `/api/spaces/${espaco}/accounts`, { name: "Nubank", balance: 1000 });
 return espaco;
}
async function comVencimentos(page, info, nome) {
 const espaco = await pessoa(page, info, nome);
 for (const [description, n] of [["Luz", -2], ["Aluguel", 0], ["Internet", 1]]) expect((await call(page.request, `/api/spaces/${espaco}/transactions`, transaction({ description, date: dia(n) }))).status).toBe(201);
 await page.goto("/");
 await expect(aviso(page)).toBeVisible();
}
const aviso = (page) => page.getByRole("complementary", { name: "Lembretes de vencimento" });
// O ponto central do elemento tem de ser dele mesmo: nada por cima.
const livre = (alvo) => alvo.evaluate((el) => { const c = el.getBoundingClientRect(), topo = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2); return el.contains(topo) || `coberto por ${topo?.className || topo?.tagName}`; });
const abrirNovo = (page) => page.getByRole("button", { name: "Novo: abrir atalhos" }).click();
const leque = (page) => page.getByRole("menu", { name: "Atalhos do botão Novo" });

test("aviso de vencimento não cobre o menu Novo nem o Enviar, aberto ou fechado", async ({ page }, info) => {
 test.setTimeout(90000);
 const celular = info.project.name === "mobile";
 await comVencimentos(page, info, "Avisada");
 await shot(page, info, "aviso-inicio");
 for (const estado of ["aberto", "fechado"]) {
  if (celular) {
   await abrirNovo(page); await page.waitForTimeout(600);
   for (const item of await leque(page).getByRole("menuitem").all()) expect(await livre(item), `${estado}: ${await item.textContent()}`).toBe(true);
   if (estado === "aberto") await shot(page, info, "aviso-com-menu-novo");
   await leque(page).getByRole("menuitem", { name: "Assistente", exact: true }).click();
  } else await page.getByRole("button", { name: "Assistente", exact: true }).first().click();
  const enviar = page.getByRole("button", { name: "Enviar", exact: true });
  await enviar.evaluate((el) => el.scrollIntoView({ block: "center" }));
  expect(await livre(enviar), `Enviar com aviso ${estado}`).toBe(true);
  if (estado === "aberto") {
   await shot(page, info, "aviso-assistente-enviar");
   await page.getByRole("button", { name: "Fechar lembrete", exact: true }).click();
   await expect(aviso(page)).toHaveCount(0);
  }
 }
 // Fechado, o botão que reabre o aviso acompanha a página: não flutua por cima de nada.
 const reabrir = page.getByRole("button", { name: /^Ver \d+ pagamentos? pendentes?$/ });
 expect(await reabrir.evaluate((el) => getComputedStyle(el).position)).not.toBe("fixed");
 await reabrir.click();
 await expect(aviso(page)).toBeVisible();
});

test("vencimentos legíveis no Início e no aviso (4,5 para 1)", async ({ page }, info) => {
 await comVencimentos(page, info, "Contraste");
 const cartao = page.locator(".hero-dues");
 await expect(cartao).toContainText("Aluguel");
 expect(await ilegiveis(cartao)).toEqual([]);
 expect(await ilegiveis(aviso(page))).toEqual([]);
 await page.getByRole("button", { name: "Fechar lembrete", exact: true }).click();
 expect(await ilegiveis(page.locator(".due-reminder-fab"))).toEqual([]);
 await cartao.evaluate((el) => el.scrollIntoView({ block: "center" }));
 await shot(page, info, "vencimentos-legiveis");
});

test("erro da primeira conta legível", async ({ page }, info) => {
 await pessoa(page, info, "Primeira", false);
 await page.goto("/");
 await page.getByRole("button", { name: "Criar conta", exact: true }).click();
 const erro = page.getByRole("alert").filter({ hasText: "Escolha o banco da conta." });
 await expect(erro).toBeVisible();
 expect(await ilegiveis(erro)).toEqual([]);
 await shot(page, info, "erro-primeira-conta");
});

test("rótulo 'Aviso ativo' da Administração legível", async ({ page }, info) => {
 await call(page.request, "/api/auth/login", { email: `${info.project.name}.owner@example.test`, password });
 await page.setViewportSize({ width: 1280, height: 800 });
 await page.goto("/admin");
 await page.locator("input[type=password]").fill(password); await page.keyboard.press("Enter");
 await page.getByRole("button", { name: "Comunicação", exact: true }).first().click();
 const rotulo = page.locator("label").filter({ hasText: "Aviso ativo" });
 await expect(rotulo).toBeVisible();
 expect((await contrastes(rotulo)).length).toBe(1);
 expect(await ilegiveis(rotulo)).toEqual([]);
 if (info.project.name === "mobile") await page.setViewportSize({ width: 400, height: 839 });
 await rotulo.evaluate((el) => el.scrollIntoView({ block: "center" }));
 await shot(page, info, "administracao-aviso-ativo");
});

test("menu Novo: 8 nomes inteiros, legíveis e sem encostar um no outro", async ({ page }, info) => {
 test.skip(info.project.name !== "mobile", "o menu Novo só existe no celular");
 await pessoa(page, info, "Menu");
 await page.goto("/");
 for (const [width, height] of [[360, 640], [400, 839], [412, 839]]) {
  await page.setViewportSize({ width, height });
  await abrirNovo(page); await page.waitForTimeout(600);
  const itens = await leque(page).getByRole("menuitem").evaluateAll((els) => els.map((el) => {
   const caixa = (e) => { const c = e.getBoundingClientRect(); return { x: c.x, y: c.y, r: c.right, b: c.bottom }; }, nome = el.querySelector(".leque-nome");
   return { nome: nome.textContent, item: caixa(el), texto: caixa(nome), fonte: parseFloat(getComputedStyle(nome).fontSize), cortado: nome.scrollWidth > nome.clientWidth + 1 };
  }));
  expect(itens.map((i) => i.nome)).toEqual(["Lançamento", "Transferir", "Planejamento", "Relatórios", "Assistente", "Espaço do casal", "Importar extrato", "Conectar meu assistente"]);
  const barra = await page.locator(".bb-new > span").boundingBox();
  itens.forEach((a, i) => {
   expect(a.fonte, a.nome).toBeGreaterThanOrEqual(12); expect(a.cortado, a.nome).toBe(false);
   expect(Math.min(a.item.r - a.item.x, a.item.b - a.item.y), `toque de ${a.nome}`).toBeGreaterThanOrEqual(48);
   expect(a.item.x, a.nome).toBeGreaterThanOrEqual(0); expect(a.item.r, a.nome).toBeLessThanOrEqual(width); expect(a.item.y, a.nome).toBeGreaterThanOrEqual(0);
   expect(a.item.b, `${a.nome} sobre o botão Novo`).toBeLessThanOrEqual(barra.y);
   itens.slice(i + 1).forEach((b) => expect(a.item.x < b.item.r && b.item.x < a.item.r && a.item.y < b.item.b && b.item.y < a.item.b, `${a.nome} x ${b.nome} em ${width}px`).toBe(false));
  });
  if (width === 400) await shot(page, info, "menu-novo-8-nomes");
  await page.keyboard.press("Escape"); await expect(leque(page)).toHaveCount(0);
 }
});

test("convite do casal diz antes do aceite o que será compartilhado, e é isso mesmo que acontece", async ({ page, browser }, info) => {
 test.setTimeout(90000);
 const outro = await browser.newContext({ baseURL: info.project.use.baseURL }), ana = await outro.newPage();
 await pessoa(ana, info, "Ana");
 const convite = await call(ana.request, "/api/spaces/couple", { partnerName: "Beto" });
 const espacoBeto = await pessoa(page, info, "Beto");
 const antigo = await call(page.request, `/api/spaces/${espacoBeto}/transactions`, transaction({ description: "Presente surpresa", date: "2026-01-05", notes: "segredo", status: "pago" }));
 await page.goto(`/convite-casal?code=${convite.body.invite.code}`);
 const aviso = page.getByRole("region", { name: "O que será compartilhado" });
 await expect(aviso).toContainText("lançamentos individuais, inclusive os antigos");
 await expect(aviso).toContainText("contas e saldos");
 await expect(aviso).toContainText("Só quem criou");
 await expect(page.locator("body")).not.toContainText("continuam separados");
 const aceitar = page.getByRole("button", { name: "Aceitar convite", exact: true });
 expect((await aviso.boundingBox()).y).toBeLessThan((await aceitar.boundingBox()).y);
 expect(await ilegiveis(aviso)).toEqual([]);
 await shot(page, info, "casal-antes-do-aceite");
 await aceitar.click();
 await expect(aviso).toHaveCount(0);
 // Confere o texto contra o servidor: Ana vê o lançamento antigo e a conta do Beto, mas não edita.
 const casal = (await call(ana.request, "/api/spaces")).body.spaces.find((item) => item.type === "couple")._id;
 const visto = (await call(ana.request, `/api/spaces/${casal}/transactions`)).body.transactions.find((item) => item.description === "Presente surpresa");
 expect(visto.notes).toBe("segredo");
 expect((await call(ana.request, `/api/spaces/${casal}/accounts`)).body.accounts.some((item) => String(item.spaceId) === String(espacoBeto))).toBe(true);
 expect((await call(ana.request, `/api/spaces/${casal}/transactions/${antigo.body.transaction._id}`, undefined, "DELETE")).status).toBe(403);
 await outro.close();
});

test("quem cria o convite também lê a verdade sobre o compartilhamento", async ({ page }, info) => {
 await pessoa(page, info, "Convida");
 await call(page.request, "/api/spaces/couple", { partnerName: "Caio" });
 await page.goto("/");
 if (info.project.name === "mobile") { await abrirNovo(page); await leque(page).getByRole("menuitem", { name: "Espaço do casal", exact: true }).click(); }
 else await page.getByRole("button", { name: "Espaço do casal", exact: true }).first().click();
 const tela = page.locator(".aj-casal");
 await tela.getByRole("button", { name: "Gerar novo link" }).click();
 await expect(tela).toContainText("lançamentos individuais, inclusive os antigos");
 await expect(tela).not.toContainText("continuam separados");
 await tela.locator(".aj-invite").evaluate((el) => el.scrollIntoView({ block: "center" }));
 await shot(page, info, "casal-quem-convida");
});

test("teste vencido: tela explica, exporta e apaga a conta, sem voltar ao login", async ({ page }, info) => {
 test.setTimeout(90000);
 await page.goto("/");
 await page.getByLabel("E-mail", { exact: true }).fill(`${info.project.name}.vencido@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const titulo = page.getByRole("heading", { name: "Seu teste grátis terminou" });
 await expect(titulo).toBeVisible();
 await expect(page.locator("main")).toContainText("Nada foi apagado");
 expect((await ilegiveis(page.locator("main"))).filter((item) => item.texto !== "Flow")).toEqual([]);
 await shot(page, info, "teste-vencido");
 await page.reload(); await expect(titulo).toBeVisible();
 const baixar = page.waitForEvent("download");
 await page.getByRole("button", { name: "Exportar meus dados" }).click();
 const dados = JSON.parse(await readFile(await (await baixar).path(), "utf8"));
 expect(dados.transactions.map((item) => item.description)).toEqual(["Mercado guardado"]);
 expect(dados.accounts.length).toBe(1);
 await page.getByRole("button", { name: "Apagar minha conta" }).click();
 const janela = page.getByRole("alertdialog");
 await janela.getByLabel(/digite APAGAR/).fill("APAGAR");
 await janela.getByLabel("Sua senha", { exact: true }).fill("errada");
 await janela.getByRole("button", { name: "Apagar minha conta" }).click();
 await expect(janela).toContainText("Senha incorreta");
 expect((await ilegiveis(janela)).map((i) => `${i.texto} ${i.razao}`)).toEqual([]);
 await shot(page, info, "teste-vencido-apagar");
 await janela.getByLabel("Sua senha", { exact: true }).fill(password);
 await janela.getByRole("button", { name: "Apagar minha conta" }).click();
 await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
 expect((await call(page.request, "/api/auth/login", { email: `${info.project.name}.vencido@example.test`, password })).status).toBe(401);
});
