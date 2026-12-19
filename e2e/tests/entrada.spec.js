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
