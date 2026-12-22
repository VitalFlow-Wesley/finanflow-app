import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, redact } from "../../scripts/backup-erro.mjs";

// O log do GitHub Actions é público: o motivo da falha precisa aparecer, e nada do banco pode aparecer junto.
const uri = "mongodb+srv://robo%2Bapp:S3nh%40Ficticia@cluster-teste.abc12.mongodb.net/bancoteste?retryWrites=true";

test("cada falha conhecida vira uma causa clara", () => {
  for (const [text, code] of [
    ['Failed: can\'t create session: connection() error occurred during connection handshake: auth error: sasl conversation error: unable to authenticate using mechanism "SCRAM-SHA-1": (AtlasError) bad auth : authentication failed', "SENHA_OU_USUARIO"],
    ["Failed: error creating intents: (Unauthorized) not authorized on bancoteste to execute command", "PERMISSAO"],
    ["server selection error: server selection timeout, last error: remote error: tls: internal error", "IP_BLOQUEADO"],
    ["error parsing uri: lookup _mongodb._tcp.x.mongodb.net on 1.1.1.1:53: no such host", "ENDERECO"],
    ["error parsing command line: error parsing uri: must be URL encoded", "SEGREDO_MAL_FORMADO"],
    ["server selection error: context deadline exceeded", "SEM_CONEXAO"],
    ["algo novo", "DESCONHECIDA"],
  ]) assert.equal(classify(text).code, code, text);
});

test("nada do endereço, do login ou das coleções aparece no log", () => {
  const dirty = `Failed: ${uri} user robo+app pass S3nh@Ficticia e S3nh%40Ficticia host cluster-teste.abc12.mongodb.net shard-00.abc12.mongodb.net:27017 ip 10.20.30.40:27017 db bancoteste \`bancoteste.users\` fulano@exemplo.com`;
  const safe = redact(dirty, uri);
  for (const secret of ["robo", "S3nh", "Ficticia", "abc12", "10.20", "bancoteste", "users", "fulano"]) assert.ok(!safe.includes(secret), `${secret} em: ${safe}`);
  assert.match(safe, /^Failed:/);
});

test("pela linha de comando: mostra só a causa e as linhas de erro", () => {
  const dir = mkdtempSync(join(tmpdir(), "bk-")), file = join(dir, "dump.log");
  writeFileSync(file, `writing \`bancoteste.users\` to archive\ndone dumping bancoteste.users (12 documents)\nFailed: bad auth for robo+app at ${uri}\n`);
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("../../scripts/backup-erro.mjs", import.meta.url)), "cópia", file], { env: { ...process.env, MONGODB_URI: uri }, encoding: "utf8" });
  rmSync(dir, { recursive: true });
  assert.match(run.stdout, /^::error title=Backup falhou \(cópia\)::SENHA_OU_USUARIO/);
  assert.ok(!/users|robo|S3nh|documents/.test(run.stdout), run.stdout);
});
