import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const headerFor = (source) => config.headers.find((item) => item.source === source)?.headers.find((h) => h.key === "X-Robots-Tag")?.value || "";

test("painel /admin não é indexado: cabeçalho noindex", () => {
  assert.match(headerFor("/admin(.*)"), /noindex/);
  assert.match(headerFor("/admin(.*)"), /nofollow/);
});

test("API não é indexada: cabeçalho noindex", () => {
  assert.match(headerFor("/api/(.*)"), /noindex/);
});

test("robots.txt real: libera o site, bloqueia só /api/ e NÃO bloqueia /admin (para o noindex poder ser lido)", () => {
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Disallow: \/api\//);
  assert.doesNotMatch(robots, /Disallow: \/admin/);
});

test("os cabeçalhos de segurança existentes continuam em todas as rotas", () => {
  const all = config.headers.find((item) => item.source === "/(.*)").headers.map((h) => h.key);
  for (const key of ["Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy"]) assert.ok(all.includes(key), key);
});
