import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ETAPAS_MANUAL, PAGINAS_MANUAL, RESUMO_MANUAL } from "./manual-paginas.js";
import { IMAGENS_MANUAL } from "./manual-imagens.js";

test("manual: 4 etapas e páginas de tela completas, na ordem do manual aprovado", () => {
  assert.equal(ETAPAS_MANUAL.length, 4);
  assert.equal(PAGINAS_MANUAL.length, 13);
  const etapaIds = new Set(ETAPAS_MANUAL.map((e) => e.id));
  const vistos = new Set();
  for (const pagina of PAGINAS_MANUAL) {
    assert.ok(etapaIds.has(pagina.etapa), `etapa inválida em ${pagina.id}`);
    assert.ok(!vistos.has(pagina.id), `página repetida: ${pagina.id}`);
    vistos.add(pagina.id);
    assert.ok(pagina.titulo && pagina.intro && pagina.legenda, `texto faltando em ${pagina.id}`);
    assert.ok(pagina.passos.length >= 3, `passos faltando em ${pagina.id}`);
    assert.ok(pagina.passos.every((p) => p.trim().length > 10), `passo vazio em ${pagina.id}`);
  }
  assert.equal(RESUMO_MANUAL.length, 3);
});

test("manual: toda página tem a tela embutida (WebP) e nenhuma imagem sobra", () => {
  for (const pagina of PAGINAS_MANUAL) {
    const imagem = IMAGENS_MANUAL[pagina.imagem];
    assert.ok(imagem?.startsWith("data:image/webp;base64,"), `imagem faltando: ${pagina.imagem}`);
    assert.ok(imagem.length > 5000, `imagem pequena demais: ${pagina.imagem}`);
  }
  assert.deepEqual(
    Object.keys(IMAGENS_MANUAL).sort(),
    PAGINAS_MANUAL.map((p) => p.imagem).sort(),
  );
});

test("manual: carregado sob demanda, fora do carregamento inicial", () => {
  const ajustes = readFileSync(new URL("./Ajustes.jsx", import.meta.url), "utf8");
  assert.match(ajustes, /lazy\(\(\) => import\("\.\/Manual\.jsx"\)\)/);
  assert.match(ajustes, /title="Manual"/);
  const manual = readFileSync(new URL("./Manual.jsx", import.meta.url), "utf8");
  assert.match(manual, /manual-imagens\.js/);
  // Nenhum arquivo do caminho inicial pode importar o manual ou as telas dele.
  for (const arquivo of ["main.jsx", "App.jsx"]) {
    const fonte = readFileSync(new URL(`./${arquivo}`, import.meta.url), "utf8");
    assert.doesNotMatch(fonte, /Manual\.jsx|manual-imagens|manual-paginas/, `${arquivo} importa o manual`);
  }
});
