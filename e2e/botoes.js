import { expect } from "@playwright/test";
import fs from "node:fs";
// Apoio da varredura de botões: cada ação é tocada duas vezes seguidas com o pedido preso no caminho.
// Exige: sinal na hora, um pedido só e o resultado escrito dentro da tela. Com erro, a mensagem tem de aparecer.
export function varredura(page, info) {
 const nome = info.project.name, testados = [];
 const escuta = async (url, metodo, aoChegar) => {
  const filtro = (u) => url.test(u.pathname + u.search);
  const rota = async (route) => (route.request().method() === metodo ? aoChegar(route) : route.fallback());
  await page.route(filtro, rota);
  return () => page.unroute(filtro, rota);
 };
 const visivel = async (texto, motivo) => {
  await expect(async () => {
   const alvos = page.getByText(texto), n = await alvos.count();
   let achou = false;
   for (let i = 0; i < n && !achou; i++) achou = await alvos.nth(i).evaluate((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight) return false;
    const topo = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    return Boolean(topo && (e.contains(topo) || topo.contains(e)));
   }).catch(() => false);
   expect(achou, `${motivo}: "${texto}" dentro da tela`).toBe(true);
  }).toPass({ timeout: 8000 });
 };
 return {
  testados,
  visivel,
  // rotulo: como sai no relatório. fazendo: texto do botão trabalhando. texto: confirmação na tela.
  async aciona(rotulo, botao, { url, metodo = "POST", fazendo, pronto = true, texto, enquanto }) {
   let pedidos = 0, solta;
   const preso = new Promise((ok) => { solta = ok; });
   const para = await escuta(url, metodo, async (route) => { pedidos++; await preso; await route.fallback(); });
   await botao.scrollIntoViewIfNeeded();
   const no = await botao.elementHandle();
   await botao.dblclick({ delay: 20 });
   await expect.poll(() => pedidos, { message: `${rotulo}: o pedido saiu` }).toBe(1);
   if (fazendo) await expect.poll(() => no.evaluate((e) => e.textContent.trim()), { message: `${rotulo}: sinal enquanto trabalha`, timeout: 3000 }).toMatch(fazendo);
   if (enquanto) await enquanto();
   solta();
   if (pronto) await expect.poll(() => no.evaluate((e) => (e.isConnected ? e.getAttribute("data-acao") : "saiu")), { message: `${rotulo}: ✓ Pronto`, timeout: 8000, intervals: [50] }).toBe("done");
   if (texto) await visivel(texto, rotulo);
   await page.waitForTimeout(pronto ? 1100 : 300);
   expect(pedidos, `${rotulo}: dois toques, um pedido`).toBe(1);
   await para();
   testados.push(rotulo);
  },
  async falha(rotulo, botao, { url, metodo = "POST" }) {
   const para = await escuta(url, metodo, (route) => route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "Erro de teste na tela." }) }));
   await botao.scrollIntoViewIfNeeded();
   await botao.click();
   await visivel("Erro de teste na tela.", `${rotulo} com erro`);
   await para();
  },
  // Botão que não chama o servidor (baixar, copiar): basta o resultado aparecer.
  async local(rotulo, botao, texto) {
   await botao.scrollIntoViewIfNeeded();
   await botao.click();
   await visivel(texto, rotulo);
   testados.push(rotulo);
  },
  // Aperta sem soltar em cima: o botão tem de afundar ou escurecer no mesmo instante. Não aciona nada.
  async toque(tela) {
   const mudos = [], botoes = page.locator("button:visible:not(:disabled)"), n = await botoes.count();
   let vistos = 0;
   for (let i = 0; i < n; i++) {
    const b = botoes.nth(i);
    if (await b.evaluate((e) => e.matches(".multi-drag-handle"))) continue;
    await b.scrollIntoViewIfNeeded();
    const r = await b.evaluate((e) => {
     const antes = getComputedStyle(e), a = `${antes.scale}|${antes.filter}`;
     e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "touch", button: 0 }));
     const d = getComputedStyle(e), depois = `${d.scale}|${d.filter}`;
     e.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "touch" }));
     return { mudou: a !== depois, nome: (e.getAttribute("aria-label") || e.textContent || e.className).trim().slice(0, 40) };
    });
    vistos++;
    if (!r.mudou) mudos.push(r.nome);
   }
   console.log(`${nome} · toque · ${tela}: ${vistos} botões, ${mudos.length} mudos`);
   expect(mudos, `${tela}: botões que não mostram o toque`).toEqual([]);
   return vistos;
  },
  async print(arquivo) {
   if (!process.env.PRINTS_DIR) return;
   fs.mkdirSync(process.env.PRINTS_DIR, { recursive: true });
   await page.screenshot({ path: `${process.env.PRINTS_DIR}/${nome === "mobile" ? "celular" : "pc"}-${arquivo}.png` });
  },
  fim(tela) { console.log(`${nome} · ${tela}: ${testados.length} botões de ação → ${testados.join("; ")}`); },
 };
}
