// Chave de acesso do assistente (Javis): gerada pelo próprio usuário, mostrada uma única vez e
// guardada só como hash. Cada chave carrega permissões pequenas e separadas. Este arquivo é puro
// (sem banco): gera, confere e limita. As rotas ficam em assistant-key-routes.js.
import crypto from "node:crypto";

export const KEY_PREFIX = "ffk_";
export const MAX_ACTIVE_KEYS = 5;
export const MAX_BATCH_ITEMS = 50;
export const KEY_PERMISSIONS = Object.freeze({
  read: "Ler contas, categorias, lançamentos e resumos",
  create: "Criar lançamentos",
  edit_own: "Editar lançamentos criados pelo assistente",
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

// Campos que o assistente pode alterar em lançamento criado por ele. Nada de conta, tipo ou série.
export const EDITABLE_FIELDS = Object.freeze(["description", "amount", "date", "category", "status", "notes", "paymentMethod"]);

// Lançamentos a vencer: despesas/dívidas pendentes de hoje até hoje+dias (e atrasadas).
export function dueItems(transactions, today, days = 30) {
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days);
  const until = limit.toISOString().slice(0, 10);
  return transactions
    .filter((item) => ["despesa", "divida"].includes(item.type) && item.status === "pendente" && String(item.date) <= until)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((item) => ({
      id: String(item._id), data: item.date, descricao: String(item.description || "").slice(0, 80), tipo: item.type,
      valor: Math.round(Number(item.amount || 0) * 100) / 100, categoria: item.category || "Outro", atrasado: String(item.date) < today
    }));
}
