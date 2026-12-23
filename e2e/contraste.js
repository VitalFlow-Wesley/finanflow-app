// Mede o contraste real (WCAG) de cada texto visível dentro de um elemento: compõe transparências e, em degradê, usa o pior ponto.
export async function contrastes(alvo) {
 return alvo.evaluate((raiz) => {
  const cor = (texto) => { const n = (texto.match(/[\d.]+/g) || []).map(Number); return [n[0] || 0, n[1] || 0, n[2] || 0, n[3] ?? 1]; };
  const sobre = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const luz = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const razao = (a, b) => { const x = luz(a), y = luz(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const fundos = (el) => {
   const camadas = [];
   for (let e = el; e; e = e.parentElement) {
    const s = getComputedStyle(e), paradas = s.backgroundImage.includes("gradient") ? (s.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(cor) : [];
    if (paradas.length) camadas.push(paradas);
    const c = cor(s.backgroundColor); if (c[3] > 0) camadas.push([c]);
    if (c[3] === 1 || (paradas.length && paradas.every((p) => p[3] === 1))) break;
   }
   return camadas.reverse().reduce((bases, camada) => bases.flatMap((b) => camada.map((c) => sobre(c, b))).slice(0, 64), [[255, 255, 255, 1]]);
  };
  return [raiz, ...raiz.querySelectorAll("*")].flatMap((el) => {
   const texto = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
   if (!texto || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
   const s = getComputedStyle(el), frente = cor(s.color);
   return [{ texto: texto.slice(0, 50), classe: String(el.className?.baseVal ?? el.className).slice(0, 40), cor: s.color, razao: Math.round(Math.min(...fundos(el).map((f) => razao(sobre(frente, f), f))) * 100) / 100 }];
  });
 });
}
export const ilegiveis = async (alvo) => (await contrastes(alvo)).filter((item) => item.razao < 4.5);
