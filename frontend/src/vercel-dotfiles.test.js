import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const spa = config.rewrites.find((item) => item.destination === "/index.html");
// A regra do Vercel é path-to-regexp; o trecho entre parênteses é a própria expressão regular.
const matches = (path) => new RegExp("^/" + spa.source.slice(1) + "$").test(path);

test("rota do app (SPA) continua valendo para páginas normais", () => {
  for (const path of ["/", "/lancamentos", "/recuperar-senha", "/admin", "/admin/usuarios", "/convite/FF-ABC", "/arquivo.v2/pagina"]) assert.equal(matches(path), true, path);
});

test("arquivos ocultos (.env, .git, .htaccess, em qualquer pasta) não caem no index.html: ficam sem rota e respondem 404", () => {
  for (const path of ["/.env", "/.env.production", "/.git/config", "/.git/HEAD", "/.htaccess", "/.DS_Store", "/pasta/.env", "/a/b/.git/config", "/.npmrc"]) assert.equal(matches(path), false, path);
});

test(".well-known continua liberado", () => {
  for (const path of ["/.well-known/security.txt", "/.well-known/assetlinks.json"]) assert.equal(matches(path), true, path);
});
