import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Regras dos workflows que já falharam em silêncio: publicar sem segredo ficava verde e o backup caía sem dizer o motivo.
const workflow = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

test("publicar a API sem o segredo falha em vermelho", () => {
  const empty = /if \[ -z "\$HOOK" \]; then\n([\s\S]*?)\n\s+fi\n/.exec(workflow("deploy-api-render.yml"))[1];
  assert.match(empty, /::error/); assert.match(empty, /exit 1$/); assert.ok(!empty.includes("exit 0"));
});

test("backup: diário, criptografado, 30 dias, com causa no log e aviso", () => {
  const text = workflow("mongodb-backup.yml");
  assert.match(text, /cron: "\d+ \d+ \* \* \*"/);
  assert.match(text, /openssl enc -aes-256-cbc/); assert.match(text, /retention-days: 30/); assert.match(text, /path: backup\/\n/);
  assert.equal(text.match(/node scripts\/backup-erro\.mjs/g).length, 2);
  assert.match(text, /needs: backup\n[\s\S]*if: always\(\)[\s\S]*backup-aviso\.sh/);
});
