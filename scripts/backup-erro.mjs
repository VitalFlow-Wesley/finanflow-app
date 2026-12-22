// Mostra no log do GitHub (que é PÚBLICO) por que a cópia do banco falhou, sem senha, usuário, endereço nem nome de coleção.
// Uso: node scripts/backup-erro.mjs <etapa> <arquivo de log>   (lê MONGODB_URI do ambiente só para saber o que esconder)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CAUSES = [
  [/bad auth|authentication failed|AuthenticationFailed|unable to authenticate/i, "SENHA_OU_USUARIO", "O banco recusou o usuário ou a senha do segredo MONGODB_URI."],
  [/not authorized|Unauthorized|requires authentication|not allowed to do action/i, "PERMISSAO", "O usuário do banco entrou, mas não tem permissão para ler tudo."],
  [/tlsv1 alert internal error|tls: internal error|IP.{0,20}whitelist|IP access list/i, "IP_BLOQUEADO", "O Atlas recusou a conexão antes do login: sinal típico de IP fora da lista de acesso."],
  [/no such host|lookup .* (on|:)|server misbehaving|NXDOMAIN/i, "ENDERECO", "O endereço do banco não foi encontrado (cluster removido, pausado ou endereço errado)."],
  [/error parsing (uri|command line)|invalid (uri|connection string)|must be URL encoded|unescaped/i, "SEGREDO_MAL_FORMADO", "O segredo MONGODB_URI está escrito em formato inválido."],
  [/server selection (error|timeout)|connection refused|i\/o timeout|context deadline exceeded|could not connect/i, "SEM_CONEXAO", "Não houve resposta do banco (IP bloqueado, cluster pausado ou rede)."],
];

export function classify(text) {
  const found = CAUSES.find(([pattern]) => pattern.test(text));
  return found ? { code: found[1], message: found[2] } : { code: "DESCONHECIDA", message: "Causa não reconhecida; veja as linhas de erro abaixo." };
}

export function redact(text, uri = "") {
  const secrets = new Set();
  const match = /^mongodb(?:\+srv)?:\/\/(?:([^@/]*)@)?([^/?]*)(?:\/([^?]*))?/.exec(uri);
  if (match) {
    const [user = "", ...rest] = (match[1] || "").split(":");
    for (const part of [uri, match[1], user, rest.join(":"), match[3], match[2], ...match[2].split(",")]) {
      if (!part) continue;
      secrets.add(part);
      try { secrets.add(decodeURIComponent(part)); } catch { /* não estava codificado */ }
    }
  }
  let safe = String(text);
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) safe = safe.split(secret).join("***");
  return safe
    .replace(/mongodb(\+srv)?:\/\/\S+/gi, "***")
    .replace(/[\w.-]+\.mongodb\.net(:\d+)?/gi, "***")
    .replace(/[^\s@"'`]+@[^\s@"'`]+/g, "***")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "***")
    .replace(/`[^`]*`/g, "`***`")
    .replace(/^::/gm, ": :");
}

// Só linhas de erro: as de progresso citam coleções e quantidades.
export function errorLines(text) {
  return String(text).split(/\r?\n/).filter((line) => /fail|error|denied|refused|timeout|unable|cannot|can't|invalid/i.test(line)).slice(-8).map((line) => line.slice(0, 500));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , step = "backup", file] = process.argv;
  let text = "";
  try { text = readFileSync(file, "utf8"); } catch { text = "error: log da etapa não encontrado"; }
  const cause = classify(text);
  console.log(`::error title=Backup falhou (${step})::${cause.code}: ${cause.message}`);
  for (const line of redact(errorLines(text).join("\n"), process.env.MONGODB_URI).split("\n")) console.log(line);
}
