import { test, expect, request as pwRequest } from "@playwright/test";
import fs from "node:fs";
// Testes grátis: +3, +7, +15, +30 e Encerrar, um por um, em três usuários descartáveis (dois em teste e um vencido, criados em server.mjs).
const api = "http://127.0.0.1:5392", password = "Browser-test-only-947!", DIA = 86400000;
const dir = process.env.PRINTS_DIR;
const br = (v) => new Intl.DateTimeFormat("pt-BR").format(new Date(v));
async function abrir(page, info) {
 await page.goto("/admin");
 await page.getByRole("textbox", { name: "E-mail", exact: true }).fill(`${info.project.name}.owner@example.test`);
 await page.getByLabel("Senha", { exact: true }).fill(password);
 await page.getByRole("button", { name: "Entrar", exact: true }).click();
 const gate = page.getByRole("heading", { name: "Confirme sua senha", exact: true }), panel = page.getByRole("heading", { name: "Painel administrativo", exact: true });
 await gate.or(panel).first().waitFor();
 if (await gate.isVisible()) { await page.getByLabel("Senha", { exact: true }).fill(password); await page.getByRole("button", { name: "Confirmar e entrar", exact: true }).click(); }
 await expect(panel).toBeVisible();
 await page.addLocatorHandler(page.getByRole("button", { name: "Fechar lembrete", exact: true }), async (x) => { await x.click(); });
 if (info.project.name === "mobile") {
  await page.locator(".admin-mobile-nav").getByRole("button", { name: "Mais", exact: true }).click();
  await page.locator(".admin-more-menu").getByRole("button", { name: "Testes grátis", exact: true }).click();
 } else await page.locator(".admin-sidebar nav").getByRole("button", { name: "Testes grátis", exact: true }).click();
 await expect(page.getByRole("heading", { name: "Usuários em teste grátis", exact: true })).toBeVisible();
}
const linha = (page, info, letra) => page.locator(".trials .ad-linha", { hasText: `${info.project.name}.teste-${letra}@example.test` });
const botao = (row, nome) => row.getByRole("button", { name: nome, exact: true });
async function noServidor(page, info, letra) {
 const r = await page.request.get("/api/admin/bootstrap?section=trials");
 expect(r.status()).toBe(200);
 return (await r.json()).users.find((u) => u.email === `${info.project.name}.teste-${letra}@example.test`);
}
async function print(page, info, nome, row) {
 if (!dir) return;
 fs.mkdirSync(dir, { recursive: true });
 await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
 await page.waitForTimeout(nome.includes("erro") ? 3000 : 400); // depois do reload, espera a abertura do app sumir
 await page.screenshot({ path: `${dir}/${info.project.name === "mobile" ? "celular" : "pc"}-${nome}.png` });
}
async function semCorte(page, row) {
 expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "rolagem lateral").toBeLessThanOrEqual(0);
 const cortados = await row.locator("button, small, .admin-aviso, .ad-selo").evaluateAll((l) => l.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
 expect(cortados, "texto cortado").toEqual([]);
}
const segurar = (page) => {
 // Segura o pedido no caminho para ver o estado "salvando" sem depender da velocidade da máquina.
 const s = { pedidos: 0, solta: () => undefined };
 return page.route("**/api/admin/users/*", async (route) => {
  if (route.request().method() !== "PATCH") return route.continue();
  s.pedidos++;
  await new Promise((ok) => { s.solta = ok; });
  await route.continue();
 }).then(() => s);
};

test("cada botão do teste grátis dá sinal na hora, em todos os usuários de teste", async ({ page }, info) => {
 test.setTimeout(120000);
 await abrir(page, info);
 const rede = await segurar(page);
 for (const letra of ["a", "b", "c"]) {
  const row = linha(page, info, letra);
  await expect(row.locator(".ad-selo")).toHaveText(letra === "c" ? "Expirado" : "Em teste");
  if (letra === "a") { await semCorte(page, row); await print(page, info, "01-lista", row); }
  for (const dias of [3, 7, 15, 30]) {
   const antes = await noServidor(page, info, letra), pedidos = rede.pedidos, b = botao(row, `+${dias} dias`);
   const base = Math.max(Date.now(), new Date(antes.trialEndsAt).getTime());
   await b.dblclick(); // dois toques seguidos contam como um só
   const salvando = row.locator('button[data-acao="working"]');
   await expect(salvando).toHaveText("Salvando...");
   await expect(row.locator("button:disabled")).toHaveCount(5);
   await semCorte(page, row);
   if (letra === "a" && dias === 30) await print(page, info, "02-salvando", row);
   rede.solta();
   const fim = br(base + dias * DIA);
   await expect(row.locator('button[data-acao="done"]')).toHaveText("✓ Pronto");
   await expect(row.getByRole("status")).toHaveText(`Teste estendido até ${fim}`);
   await expect(row.locator(".teste-fim")).toHaveText(`Teste até ${fim}`);
   await expect(row.locator(".ad-selo")).toHaveText("Em teste");
   if (letra === "a" && dias === 30) await print(page, info, "03-confirmacao", row);
   await expect(b).toBeEnabled();
   expect(rede.pedidos - pedidos, "um pedido só").toBe(1);
   const depois = await noServidor(page, info, letra);
   expect(Math.abs(new Date(depois.trialEndsAt).getTime() - base - dias * DIA), `servidor: teste ${letra} +${dias}`).toBeLessThan(60000);
   await semCorte(page, row);
   console.log(`${info.project.name} · teste ${letra} · +${dias} dias: ${br(antes.trialEndsAt)} -> ${br(depois.trialEndsAt)} ok`);
  }
 }
 for (const letra of ["a", "b", "c"]) {
  const row = linha(page, info, letra), pedidos = rede.pedidos;
  await botao(row, "Encerrar").dblclick();
  await expect(row.locator('button[data-acao="working"]')).toHaveText("Salvando...");
  rede.solta();
  await expect(row.locator('button[data-acao="done"]')).toHaveText("✓ Pronto");
  await expect(row.getByRole("status")).toHaveText("Teste encerrado");
  await expect(row.locator(".ad-selo")).toHaveText("Encerrado");
  await expect(row.locator("button")).toHaveCount(0);
  await expect(row.getByRole("status"), "a confirmação continua na tela").toBeVisible();
  expect(rede.pedidos - pedidos, "um pedido só").toBe(1);
  const depois = await noServidor(page, info, letra);
  expect([depois.accessStatus, depois.trialStatus, depois.planCode, depois.trialEndsAt ?? null]).toEqual(["active", "CANCELLED", "FREE", null]);
  await semCorte(page, row);
  if (letra === "a") await print(page, info, "04-encerrado", row);
  console.log(`${info.project.name} · teste ${letra} · Encerrar: ok`);
 }
});

test("erro ao estender aparece na linha e nada muda", async ({ page }, info) => {
 await abrir(page, info);
 // Volta o usuário "a" para teste, se o teste anterior já o encerrou.
 const alvo = await noServidor(page, info, "a");
 expect((await page.request.patch(`/api/admin/users/${alvo._id}`, { data: { action: "trial", days: 5 }, headers: { Origin: api } })).status()).toBe(200);
 await page.reload();
 const row = linha(page, info, "a"), fim = row.locator(".teste-fim");
 const antes = await fim.textContent();
 await page.route("**/api/admin/users/*", (route) => route.request().method() === "PATCH" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Não foi possível salvar agora." }) }) : route.continue());
 for (const nome of ["+3 dias", "+7 dias", "+15 dias", "+30 dias", "Encerrar"]) {
  await botao(row, nome).click();
  await expect(row.getByRole("alert")).toHaveText("Não foi possível salvar agora.");
  await expect(botao(row, nome)).toBeEnabled();
  await expect(fim).toHaveText(antes);
 }
 await semCorte(page, row);
 await print(page, info, "05-erro", row);
});

test("quem não é administrador não estende nem encerra teste", async ({ page }, info) => {
 await abrir(page, info);
 const alvo = await noServidor(page, info, "b");
 const comum = await pwRequest.newContext({ baseURL: api, extraHTTPHeaders: { Origin: api } });
 expect((await comum.patch(`/api/admin/users/${alvo._id}`, { data: { action: "trial", days: 3 } })).status()).toBe(401);
 expect((await comum.post("/api/auth/login", { data: { email: `${info.project.name}.user@example.test`, password } })).status()).toBe(200);
 for (const data of [{ action: "trial", days: 3 }, { action: "trial", days: 7 }, { action: "trial", days: 15 }, { action: "trial", days: 30 }, { action: "end_trial" }])
  expect((await comum.patch(`/api/admin/users/${alvo._id}`, { data })).status()).toBe(403);
 await comum.dispose();
 const depois = await noServidor(page, info, "b");
 expect([depois.trialStatus, depois.trialEndsAt]).toEqual([alvo.trialStatus, alvo.trialEndsAt]);
});
