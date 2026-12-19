import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
// Tela de entrada e de cadastro no desenho marinho/dourado.
const PRINTS = process.env.PRINTS_DIR;
const shot = async (page, name, info) => { if (PRINTS) { await mkdir(PRINTS, { recursive: true }); await page.waitForTimeout(700); await page.screenshot({ path: `${PRINTS}/${info.project.name === "mobile" ? "celular" : "pc"}-${name}.png`, fullPage: true }); } };
const rgb = (loc, prop) => loc.first().evaluate((el, p) => getComputedStyle(el)[p], prop);
const semCorte = async page => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const cortados = await page.evaluate(() => [...document.querySelectorAll(".ent-shell *")].filter(el => el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map(el => el.textContent.trim()));
  expect(cortados).toEqual([]);
  // nenhum texto ou botão passa da borda da tela nem do contêiner
  const fora = await page.evaluate(() => { const wrap = document.querySelector(".ent-wrap").getBoundingClientRect(); return [...document.querySelectorAll(".ent-wrap *")].filter(el => el.closest(".ent-curves") === null && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && (el.getBoundingClientRect().right > Math.min(window.innerWidth, wrap.right) + 1 || el.getBoundingClientRect().left < Math.max(0, wrap.left) - 1)).map(el => `${el.tagName} ${el.textContent.trim().slice(0, 24)}`); });
  expect(fora).toEqual([]);
};

test("entrada: desenho aprovado, sem título, fundo marinho e letras legíveis", async ({ page }, info) => {
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await page.addInitScript(() => { localStorage.setItem("finanflow_last_method", "google"); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Continuar com Google/ })).toContainText("Último usado");
  await expect(page.getByText("Suas finanças em fluxo")).toBeVisible();
  await expect(page.getByText(/Bem-vindo/)).toHaveCount(0);
  await expect(page.getByRole("heading")).toHaveCount(0);
  for (const text of ["Fale o gasto, ele entra sozinho", "Contas do casal no mesmo lugar", "Veja pra onde seu dinheiro vai"]) await expect(page.getByText(text, { exact: true })).toBeVisible();
  // ordem: e-mail, senha, lembrar + esqueci, entrar, divisor, Google, criar conta, termos
  const y = async loc => { const b = await loc.first().boundingBox(); return b.y + b.height / 2; };
  const ordem = [page.getByRole("textbox", { name: "E-mail", exact: true }), page.getByLabel("Senha", { exact: true }), page.getByRole("checkbox", { name: /Lembrar de mim/ }), page.getByRole("button", { name: "Entrar", exact: true }), page.getByText("ou continue com"), page.getByRole("button", { name: /Continuar com Google/ }), page.getByRole("button", { name: "Criar conta", exact: true }), page.getByRole("link", { name: "Termos de Uso" })];
  const ys = []; for (const loc of ordem) ys.push(await y(loc));
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  expect(Math.abs((await y(page.getByRole("button", { name: "Esqueci minha senha" }))) - ys[2])).toBeLessThan(20);
  expect(await rgb(page.locator(".ent-shell"), "backgroundImage")).toContain("rgb(6, 11, 38)");
  expect(await rgb(page.locator(".ent-name b"), "backgroundImage")).toContain("rgb(201, 162, 74)");
  expect(await rgb(page.locator(".ent-mark"), "backgroundColor")).toBe("rgb(255, 255, 255)");
  expect(await rgb(page.locator(".remember-me input"), "backgroundColor")).toBe("rgb(31, 168, 90)");
  expect(await rgb(page.getByRole("textbox", { name: "E-mail", exact: true }), "color")).toBe("rgb(246, 234, 214)");
  await semCorte(page);
  await shot(page, "entrar", info);
});

test("cadastro no mesmo visual, troca deslizando entre entrar e criar conta", async ({ page }, info) => {
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await page.goto("/");
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  // durante a troca as duas telas existem; ao fim só a do cadastro fica visível
  await expect(page.getByRole("button", { name: "Criar conta e entrar", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar com Google/ })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(600);
  await expect(page.getByRole("textbox", { name: "Nome", exact: true })).toBeVisible();
  await expect(page.getByText("Mínimo de 12 caracteres.")).toBeVisible();
  await expect(page.locator(".ent-panel-login")).toHaveCount(0);
  await semCorte(page);
  await shot(page, "criar-conta", info);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Criar conta e entrar", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Continuar com Google/ })).toBeVisible();
});

for (const fonte of ["padrão", "larga"]) test(`entrada e cadastro cabem numa tela só, sem rolagem, em celulares e no PC (fonte ${fonte})`, async ({ page }) => {
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await page.addInitScript(() => { localStorage.setItem("finanflow_last_method", "google"); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tamanhos = [[400, 800], [390, 844], [390, 700], [360, 640], [1280, 800], [1280, 720], [1440, 900]];
  for (const [width, height] of tamanhos) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Continuar com Google/ })).toBeVisible();
    // fonte larga: simula aparelhos sem a fonte do app (texto mais largo)
    if (fonte === "larga") await page.addStyleTag({ content: "html body #root .ent-shell, html body #root .ent-shell * { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }" });
    const cabe = async () => page.evaluate(() => ({ alto: document.documentElement.scrollHeight - window.innerHeight, largo: document.documentElement.scrollWidth - window.innerWidth }));
    const a = await cabe();
    expect(a.alto, `entrar ${width}x${height} rolagem vertical`).toBeLessThanOrEqual(0);
    expect(a.largo, `entrar ${width}x${height} rolagem lateral`).toBeLessThanOrEqual(0);
    await semCorte(page);
    await page.getByRole("button", { name: "Criar conta", exact: true }).click();
    await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(1);
    const b = await cabe();
    expect(b.alto, `criar conta ${width}x${height} rolagem vertical`).toBeLessThanOrEqual(0);
    expect(b.largo, `criar conta ${width}x${height} rolagem lateral`).toBeLessThanOrEqual(0);
    await semCorte(page);
    // o botão final (termos) fica dentro da tela
    const termos = await page.getByRole("link", { name: "Termos de Uso" }).boundingBox();
    expect(termos.y + termos.height).toBeLessThanOrEqual(height);
  }
});
