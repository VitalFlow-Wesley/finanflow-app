import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
// Selo "Último usado" no botão da digital. WebAuthn não aceita IP, por isso "localhost".
const PRINTS = process.env.PRINTS_DIR, SITE = "http://localhost:5392";
const digital = page => page.getByRole("button", { name: /^Entrar com digital ou Face ID/ });
const google = page => page.getByRole("button", { name: /Continuar com Google/ });
async function abrir(page, metodo, cadastrada = true) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
  await page.route("**/api/auth/providers", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ google: true }) }));
  await page.addInitScript(([m, ativa]) => { if (m) localStorage.setItem("finanflow_last_method", m); if (ativa) localStorage.setItem("finanflow_digital_teste", JSON.stringify({ ativa: "p1" })); }, [metodo, cadastrada]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(SITE);
  await expect(google(page)).toBeVisible();
  if (cadastrada) await expect(digital(page)).toBeVisible();
}

test("quem entrou pela digital vê o selo na digital, sem cobrir texto nem criar rolagem", async ({ page }, info) => {
  const celular = info.project.name === "mobile";
  await abrir(page, "digital");
  await expect(digital(page)).toContainText("Último usado");
  await expect(digital(page).getByText("Digital", { exact: true })).toBeVisible();
  await expect(digital(page)).toHaveAccessibleName(/último usado/i);
  await expect(google(page)).not.toContainText("Último usado");
  for (const [width, height] of celular ? [[400, 860], [390, 700], [360, 640]] : [[1280, 800], [1280, 720], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const m = await page.evaluate(() => {
      const texto = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
      const cruza = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const selo = document.querySelector(".ent-digital .ent-last").getBoundingClientRect();
      const esqueci = texto([...document.querySelectorAll(".ent-row .ent-link")][0]);
      const entrar = texto(document.querySelector(".ent-enter:not(.ent-digital)"));
      const icone = document.querySelector(".ent-digital svg").getBoundingClientRect();
      const palavra = texto(document.querySelector(".ent-digital-nome")), botao = document.querySelector(".ent-digital").getBoundingClientRect();
      const wrap = document.querySelector(".ent-wrap").getBoundingClientRect();
      const doc = document.documentElement;
      return { esqueci: cruza(selo, esqueci), entrar: cruza(selo, entrar), icone: cruza(selo, icone), palavra: cruza(selo, palavra), lado: icone.right <= palavra.left && icone.left > botao.left && palavra.right < botao.right, dentro: selo.right <= wrap.right + 1, rolagem: doc.scrollHeight > innerHeight || doc.scrollWidth > innerWidth };
    });
    expect(m, `${width}x${height}`).toEqual({ esqueci: false, entrar: false, icone: false, palavra: false, lado: true, dentro: true, rolagem: false });
  }
  if (PRINTS) {
    await page.setViewportSize(celular ? { width: 400, height: 860 } : { width: 1280, height: 800 });
    await mkdir(PRINTS, { recursive: true });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${PRINTS}/${celular ? "celular" : "pc"}-ultimo-digital.png` });
  }
});

test("Entrar e digital têm exatamente o mesmo tamanho, lado a lado", async ({ page }, info) => {
  await abrir(page, "digital");
  for (const [width, height] of info.project.name === "mobile" ? [[400, 860], [390, 700], [360, 640]] : [[1280, 800], [1280, 720], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const m = await page.evaluate(() => {
      const [a, b] = [".ent-enter:not(.ent-digital)", ".ent-digital"].map(s => document.querySelector(s).getBoundingClientRect());
      return { largura: Math.abs(a.width - b.width) < 1, altura: Math.abs(a.height - b.height) < 1, linha: Math.abs(a.top - b.top) < 1 && a.right < b.left };
    });
    expect(m, `${width}x${height}`).toEqual({ largura: true, altura: true, linha: true });
  }
});

test("sem digital cadastrada neste aparelho: sem botão, sem selo e Entrar em largura total", async ({ page }, info) => {
  const celular = info.project.name === "mobile";
  await abrir(page, "digital", false);
  expect(await page.evaluate(() => PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())).toBe(true); // o aparelho tem leitor; só falta cadastrar
  await page.setViewportSize(celular ? { width: 400, height: 860 } : { width: 1280, height: 800 });
  await expect(digital(page)).toHaveCount(0);
  await expect(page.locator(".ent-last")).toHaveCount(0);
  const larguras = await page.evaluate(() => [".ent-enter", ".ent-google-btn"].map(s => document.querySelector(s).getBoundingClientRect().width));
  expect(Math.abs(larguras[0] - larguras[1])).toBeLessThan(1);
  if (PRINTS) {
    await mkdir(PRINTS, { recursive: true });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${PRINTS}/${celular ? "celular" : "pc"}-sem-digital.png` });
  }
});

test("quem entrou pelo Google vê o selo só no Google; sem histórico, nenhum selo", async ({ page, context }) => {
  await abrir(page, "google");
  await expect(google(page)).toContainText("Último usado");
  await expect(digital(page)).not.toContainText("Último usado");
  const nova = await context.newPage();
  await nova.addInitScript(() => localStorage.removeItem("finanflow_last_method"));
  await abrir(nova, "");
  await expect(nova.locator(".ent-last")).toHaveCount(0);
});
