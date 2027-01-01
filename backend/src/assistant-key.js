// Chave de acesso do assistente (Javis): gerada pelo próprio usuário, mostrada uma única vez e
// guardada só como hash. Cada chave carrega permissões pequenas e separadas. Este arquivo é puro
// (sem banco): gera, confere e limita. As rotas ficam em assistant-key-routes.js.
import crypto from "node:crypto";

export const KEY_PREFIX = "ffk_";
export const MAX_ACTIVE_KEYS = 5;
export const MAX_BATCH_ITEMS = 50;
// edit_own/delete_own: "own" = lançamentos ao alcance da chave (do dono e, na chave de casal, do casal), de qualquer
// origem. O nome ficou para não invalidar as chaves já criadas.
export const KEY_PERMISSIONS = Object.freeze({
  read: "Ler contas, categorias, lançamentos e resumos",
  create: "Criar lançamentos",
  edit_own: "Editar qualquer lançamento, inclusive os que você criou",
  delete_own: "Excluir qualquer lançamento, inclusive os que você criou (vão para a lixeira e dá para restaurar)",
  import_batch: "Importar lote de lançamentos já conferidos"
});

export function generateKey() {
  const secret = crypto.randomBytes(24).toString("hex");
  const key = `${KEY_PREFIX}${secret}`;
  return { key, hash: hashKey(key), hint: `${KEY_PREFIX}${secret.slice(0, 4)}…${secret.slice(-4)}` };
}

export const hashKey = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");

export function looksLikeKey(value) {
  return typeof value === "string" && /^ffk_[0-9a-f]{48}$/.test(value);
}

// Aceita só permissões conhecidas, sem repetição; exige ao menos uma.
export function normalizePermissions(input) {
  if (!Array.isArray(input)) return null;
  const clean = [...new Set(input.map(String))];
  if (!clean.length || clean.some((item) => !Object.hasOwn(KEY_PERMISSIONS, item))) return null;
  return clean;
}

export const hasPermission = (key, permission) => Array.isArray(key?.permissions) && key.permissions.includes(permission);

// Limite por minuto, por chave (memória do processo, como o limite do assistente).
export function createKeyLimiter(now = () => Date.now(), perMinute = 60) {
  const recent = new Map();
  return function overLimit(keyId) {
    const time = now();
    const id = String(keyId);
    const stamps = (recent.get(id) || []).filter((stamp) => time - stamp < 60_000);
    if (stamps.length >= perMinute) { recent.set(id, stamps); return true; }
    stamps.push(time);
    recent.set(id, stamps);
    if (recent.size > 5000) for (const [other, list] of recent) if (!list.some((stamp) => time - stamp < 60_000)) recent.delete(other);
    return false;
  };
}

// PARIDADE ENTRE CRIAR E EDITAR: não existe lista de campos editáveis. O PATCH usa a mesma função de
// validação da criação (transactionInput, em server.js): todo campo que ela aceita hoje, e qualquer campo
// novo que entrar nela amanhã, já nasce editável pelo assistente. Só ficam de fora, por segurança (e não por
// campo): espaço/dono, origem, chave que criou, autoria da edição, identificadores internos e a estrutura de
// série (recorrência/parcelas), que o assistente também não consegue criar.
export const PROTECTED_TRANSACTION_FIELDS = Object.freeze([
  "id", "_id", "spaceId", "createdBy", "origin", "assistantKeyId", "requestId", "transferRequestId",
  "seriesId", "recurrence", "installmentNumber", "installmentCount", "totalAmount", "reminderDate",
  "lastEditedByKind", "lastEditedByUserId", "lastEditedByName", "lastEditedAt", "createdAt", "updatedAt", "__v"
]);
// Campos que NÃO saem na leitura (identificadores internos de dono/espaço/chave).
export const HIDDEN_TRANSACTION_FIELDS = Object.freeze(["_id", "__v", "spaceId", "createdBy", "assistantKeyId", "transferRequestId", "lastEditedByUserId"]);

// Lançamentos a vencer: despesas/dívidas pendentes de hoje até hoje+dias (e atrasadas).
export function dueItems(transactions, today, days = 30, faturas = []) {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  const until = limit.toISOString().slice(0, 10);
  return [...transactions, ...faturas]
    .filter((item) => (item.type === "fatura" || (["despesa", "divida"].includes(item.type) && !item.cardId)) && item.status === "pendente" && String(item.date) <= until)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((item) => ({
      id: String(item._id), data: item.date, descricao: String(item.description || "").slice(0, 80), tipo: item.type,
      valor: Math.round(Number(item.amount || 0) * 100) / 100, categoria: item.category || "Outro", atrasado: String(item.date) < today
    }));
}

// ---------- validade ----------
export const KEY_VALID_DAYS = 90;
export const KEY_WARN_DAYS = 7;
export const expiryFrom = (now = new Date(), days = KEY_VALID_DAYS) => new Date(new Date(now).getTime() + days * 86_400_000);
// "ativa" | "vencendo" (faltam <= 7 dias) | "vencida" | "revogada"
export function keyState(key, now = new Date()) {
  if (key?.revokedAt) return "revogada";
  const expires = key?.expiresAt ? new Date(key.expiresAt).getTime() : Infinity;
  const time = new Date(now).getTime();
  if (expires <= time) return "vencida";
  return expires - time <= KEY_WARN_DAYS * 86_400_000 ? "vencendo" : "ativa";
}

// ---------- tentativas com chave inválida, por IP ----------
// Conta só as FALHAS (chave malformada ou inexistente). Passou do teto no minuto, o IP fica
// bloqueado até a janela esvaziar, sem consultar o banco (não revela se a chave existe).
export function createFailureLimiter(now = () => Date.now(), maxPerMinute = 8) {
  const failures = new Map();
  const recent = (ip, time) => (failures.get(ip) || []).filter((stamp) => time - stamp < 60_000);
  return {
    isBlocked(ip) {
      const time = now();
      const stamps = recent(ip, time);
      failures.set(ip, stamps);
      if (!stamps.length) failures.delete(ip);
      return stamps.length >= maxPerMinute;
    },
    // Devolve { count, justBlocked } para registrar só o primeiro erro e o instante do bloqueio.
    recordFailure(ip) {
      const time = now();
      const stamps = recent(ip, time);
      stamps.push(time);
      failures.set(ip, stamps);
      if (failures.size > 5000) for (const [other, list] of failures) if (!list.some((stamp) => time - stamp < 60_000)) failures.delete(other);
      return { count: stamps.length, justBlocked: stamps.length === maxPerMinute };
    }
  };
}
