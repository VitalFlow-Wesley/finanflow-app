// Custo, limites e registro de uso do assistente. Nada aqui guarda o conteúdo das conversas.
import mongoose from "mongoose";

// US$ por milhão de tokens. Valores da documentação da API; cache de leitura = 0,1x e de escrita = 1,25x
// da entrada (estimativa). Modelo desconhecido usa o preço do Opus (conservador, para o teto nunca subestimar).
export const PRICES_USD_PER_MTOK = Object.freeze({
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 }
});
const FALLBACK_PRICE = PRICES_USD_PER_MTOK["claude-opus-5-5"];

const number = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);

export function estimateCostUsd(model, usage = {}) {
  const price = PRICES_USD_PER_MTOK[model] ?? FALLBACK_PRICE;
  const total =
    number(usage.input) * price.input + number(usage.output) * price.output +
    number(usage.cacheRead) * price.cacheRead + number(usage.cacheWrite) * price.cacheWrite;
  return Math.round((total / 1_000_000) * 1_000_000) / 1_000_000;
}

// Decide se uma nova pergunta pode seguir. `globalMonth` e `userDay` são os contadores já gravados.
export function evaluateLimits({ globalMonth, userDay, monthlyBudgetUsd, dailyRequestsPerUser }) {
  if (number(globalMonth?.costUsd) >= number(monthlyBudgetUsd)) return { allowed: false, reason: "budget" };
  if (number(userDay?.requests) >= number(dailyRequestsPerUser)) return { allowed: false, reason: "daily" };
  return { allowed: true };
}

export function readAssistantConfig(env = process.env) {
  const toNumber = (value, fallback) => (Number.isFinite(Number(value)) && String(value ?? "").trim() !== "" && Number(value) > 0 ? Number(value) : fallback);
  return {
    model: String(env.ASSISTANT_MODEL || "claude-opus-5-5").trim(),
    effort: String(env.ASSISTANT_EFFORT || "medium").trim(),
    maxTokens: Math.round(toNumber(env.ASSISTANT_MAX_TOKENS, 4000)),
    monthlyBudgetUsd: toNumber(env.ASSISTANT_MONTHLY_BUDGET_USD, 10),
    dailyRequestsPerUser: Math.round(toNumber(env.ASSISTANT_DAILY_REQUESTS_PER_USER, 40)),
    perMinutePerUser: Math.round(toNumber(env.ASSISTANT_REQUESTS_PER_MINUTE, 8)),
    fallbacks: String(env.ASSISTANT_FALLBACKS || "on").toLowerCase() !== "off"
  };
}

const counterSchema = new mongoose.Schema(
  {
    scope: { type: String, enum: ["global-month", "user-day"], required: true },
    key: { type: String, required: true, maxlength: 80 },
    requests: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    cacheReadTokens: { type: Number, default: 0 },
    cacheWriteTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 400 }
  },
  { versionKey: false }
);
counterSchema.index({ scope: 1, key: 1 }, { unique: true });
export const AssistantUsage = mongoose.models.AssistantUsage || mongoose.model("AssistantUsage", counterSchema);

// Registro técnico por pedido: SEM o texto da conversa nem dados financeiros. Some em 180 dias.
const logSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    spaceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    requestId: { type: String, maxlength: 60 },
    model: { type: String, maxlength: 60 },
    status: { type: String, enum: ["ok", "refused", "limit", "error"], required: true },
    errorCode: { type: String, maxlength: 60 },
    stopReason: { type: String, maxlength: 30 },
    tools: [{ type: String, maxlength: 40 }],
    toolErrors: { type: Number, default: 0 },
    iterations: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 180 }
  },
  { versionKey: false }
);
export const AssistantLog = mongoose.models.AssistantLog || mongoose.model("AssistantLog", logSchema);

// Limite curto por pessoa (perguntas por minuto), em memória: segura contra rajadas e laços no cliente.
export function createMinuteLimiter(now = () => Date.now()) {
  const recent = new Map();
  return function tooFast(userId, perMinute) {
    const time = now();
    const key = String(userId);
    const stamps = (recent.get(key) || []).filter((stamp) => time - stamp < 60_000);
    if (stamps.length >= perMinute) { recent.set(key, stamps); return true; }
    stamps.push(time);
    recent.set(key, stamps);
    if (recent.size > 5000) for (const [other, list] of recent) if (!list.some((stamp) => time - stamp < 60_000)) recent.delete(other);
    return false;
  };
}

export const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);
export const dayKey = (userId, date = new Date()) => `${userId}:${date.toISOString().slice(0, 10)}`;

export async function loadCounters(userId, date = new Date()) {
  const [globalMonth, userDay] = await Promise.all([
    AssistantUsage.findOne({ scope: "global-month", key: monthKey(date) }).lean(),
    AssistantUsage.findOne({ scope: "user-day", key: dayKey(userId, date) }).lean()
  ]);
  return { globalMonth, userDay };
}

export async function recordUsage({ userId, model, usage, requests = 1, date = new Date() }) {
  const costUsd = estimateCostUsd(model, usage);
  const increments = {
    requests,
    inputTokens: number(usage?.input),
    outputTokens: number(usage?.output),
    cacheReadTokens: number(usage?.cacheRead),
    cacheWriteTokens: number(usage?.cacheWrite),
    costUsd
  };
  await Promise.all([
    AssistantUsage.updateOne({ scope: "global-month", key: monthKey(date) }, { $inc: increments }, { upsert: true }),
    AssistantUsage.updateOne({ scope: "user-day", key: dayKey(userId, date) }, { $inc: increments }, { upsert: true })
  ]);
  return costUsd;
}
