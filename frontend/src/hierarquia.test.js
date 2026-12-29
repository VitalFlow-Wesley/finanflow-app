import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
// Só 4 tamanhos de letra (--t1 a --t4) e espaços na grade de 8 (com meio passo de 4) no app inteiro.
const pasta = new URL("./", import.meta.url);
const folhas = readdirSync(pasta).filter((f) => f.endsWith(".css")).map((f) => [f, readFileSync(new URL(f, pasta), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")]);
test("toda letra usa um dos 4 tamanhos", () => {
  const raiz = folhas.find(([f]) => f === "styles.css")[1];
  assert.deepEqual([...raiz.matchAll(/--t\d: *(\d+)px/g)].map((m) => m[1]), ["12", "16", "20", "32"]);
  const fora = [];
  // calc(var(--t1)/n): letra dentro de gráfico ampliado, compensada para aparecer em 12
  for (const [f, css] of folhas) for (const [, v] of css.matchAll(/font-size:\s*([^;}]+)/g)) if (!/^(var\(--t[1-4]\)|calc\(var\(--t1\)\/1\.\d+\)|inherit|0|1em)\s*(!important)?$/.test(v.trim())) fora.push(`${f}: ${v}`);
  assert.deepEqual(fora, []);
});
test("espaços ficam na grade de 8", () => {
  const fora = [];
  for (const [f, css] of folhas) {
    if (f === "entrada.css") continue; // a entrada é medida pela altura da tela para nunca rolar
    for (const [, p, v] of css.matchAll(/(?:^|[;{\s])((?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?)\s*:\s*([^;}]+)/g)) {
      if (/calc|var|env|clamp|min\(|max\(|%/.test(v)) continue;
      for (const [, n] of v.matchAll(/(-?\d*\.?\d+)px/g)) { const a = Math.abs(n); if (a >= 3 && a <= 72 && a % 4) fora.push(`${f}: ${p} ${v}`); }
    }
  }
  assert.deepEqual(fora, []);
});
