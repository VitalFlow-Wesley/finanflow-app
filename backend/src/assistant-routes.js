// Rotas do assistente financeiro. Tudo atrás da chave "assistente" (desligada por padrão) e da
// variável ANTHROPIC_API_KEY. O usuário e o espaço vêm SEMPRE da sessão; o modelo só pede consultas.
import { exigirPlano } from "./planos.js";
import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { InputError } from "./validation.js";
import { featureEnabledForUser } from "./accounts.js";
import { runAssistant } from "./assistant.js";
import { assistantToolDefinitions, executeAssistantTool } from "./assistant-tools.js";
import { ASSISTANT_CONSENT_TEXT, ASSISTANT_CONSENT_VERSION, consentState } from "./assistant-consent.js";
import { AssistantLog, createMinuteLimiter, evaluateLimits, loadCounters, readAssistantConfig, recordUsage } from "./assistant-usage.js";

export const ASSISTANT_FLAG = "assistente";
const MAX_MESSAGE_CHARS = 2000;

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const todayInFortaleza = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });

export function registerAssistantRoutes(app, { auth, User, Space, Account, Transaction, FeatureFlag, effectiveRole, adminEmails, userCanAccessSpace, spaceViewIds, createClient, cartoes }) {
  let client;
  const getClient = () => (client ??= createClient ? createClient() : new Anthropic({ maxRetries: 2, timeout: 90_000 }));
  const hasApiKey = () => Boolean(process.env.ANTHROPIC_API_KEY);
  const tooFast = createMinuteLimiter();

  async function enabledFor(user) {
    const flag = await FeatureFlag.findOne({ key: ASSISTANT_FLAG }).lean();
    return featureEnabledForUser(flag, user, effectiveRole(user, adminEmails));
  }

  app.get("/api/assistant/status", auth, wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.json({ available: false, reason: "disabled" });
    const fresh = await User.findById(req.user._id).select("assistantConsentAt assistantConsentVersion").lean();
    res.json({ available: hasApiKey(), reason: hasApiKey() ? null : "unconfigured", consent: { ...consentState(fresh), text: ASSISTANT_CONSENT_TEXT } });
  }));

  app.post("/api/assistant/consent", auth, wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.status(404).json({ message: "Assistente indisponível." });
    if (typeof req.body?.accepted !== "boolean") throw new InputError("Informe se aceita ou revoga o consentimento.");
    if (req.body.accepted) await User.updateOne({ _id: req.user._id }, { $set: { assistantConsentAt: new Date(), assistantConsentVersion: ASSISTANT_CONSENT_VERSION } });
    else await User.updateOne({ _id: req.user._id }, { $unset: { assistantConsentAt: 1, assistantConsentVersion: 1 } });
    const fresh = await User.findById(req.user._id).select("assistantConsentAt assistantConsentVersion").lean();
    res.json({ consent: consentState(fresh) });
  }));

  app.post("/api/spaces/:spaceId/assistant/messages", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
    if (!(await enabledFor(req.user))) return res.status(404).json({ message: "Assistente indisponível." });
    if (!hasApiKey()) return res.status(503).json({ code: "unconfigured", message: "O assistente ainda não foi configurado." });
    const fresh = await User.findById(req.user._id).select("assistantConsentAt assistantConsentVersion").lean();
    if (!consentState(fresh).accepted) return res.status(403).json({ code: "consent_required", message: "Aceite o termo de uso do assistente para continuar." });

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!message) throw new InputError("Escreva a sua pergunta.");
    if (message.length > MAX_MESSAGE_CHARS) throw new InputError(`A pergunta deve ter até ${MAX_MESSAGE_CHARS} caracteres.`);
    if (req.body?.history !== undefined && !Array.isArray(req.body.history)) throw new InputError("Histórico inválido.");

    const config = readAssistantConfig();
    const requestId = crypto.randomUUID();
    const started = Date.now();
    const logBase = { userId: req.user._id, spaceId: req.params.spaceId, requestId, model: config.model };
    const refuse = async (status, code, text) => {
      await AssistantLog.create({ ...logBase, status: "limit", errorCode: code, durationMs: Date.now() - started }).catch(() => undefined);
      return res.status(status).json({ code, message: text });
    };

    if (tooFast(req.user._id, config.perMinutePerUser)) return refuse(429, "rate", "Muitas perguntas seguidas. Aguarde um instante e tente de novo.");
    const counters = await loadCounters(req.user._id);
    const limits = evaluateLimits({ ...counters, monthlyBudgetUsd: config.monthlyBudgetUsd, dailyRequestsPerUser: config.dailyRequestsPerUser });
    if (!limits.allowed) {
      return limits.reason === "budget"
        ? refuse(429, "budget", "O assistente atingiu o limite de uso deste mês. Volte no próximo mês ou fale com o administrador.")
        : refuse(429, "daily", "Você atingiu o limite de perguntas de hoje. Volte amanhã.");
    }

    const viewIds = await spaceViewIds(req.params.spaceId);
    const [accounts, transactions, space] = await Promise.all([
      Account.find({ spaceId: { $in: viewIds } }).select("name balance archived").lean(),
      Transaction.find({ spaceId: { $in: viewIds } }).select("type description amount date status fundingSource category accountId toAccountId cardId").lean(),
      Space.findById(req.params.spaceId).select("reserve").lean()
    ]);
    const data = { accounts, transactions, reserve: Number(space?.reserve ?? 0), today: todayInFortaleza(), cards: cartoes ? await cartoes.carregar(viewIds, req.user._id) : [] };

    let result;
    try {
      result = await runAssistant({
        client: getClient(), model: config.model, effort: config.effort, maxTokens: config.maxTokens, fallbacks: config.fallbacks,
        today: data.today, history: req.body?.history, message, tools: assistantToolDefinitions(),
        executeTool: (name, input) => executeAssistantTool(name, input, data)
      });
    } catch (error) {
      const code = error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError ? "provider_auth"
        : error instanceof Anthropic.RateLimitError ? "provider_busy"
        : error instanceof Anthropic.APIConnectionError ? "provider_unreachable"
        : "provider_error";
      console.error("Assistente:", code, error?.status ?? "", error?.name ?? "");
      await AssistantLog.create({ ...logBase, status: "error", errorCode: code, durationMs: Date.now() - started }).catch(() => undefined);
      const busy = code === "provider_busy" || code === "provider_unreachable";
      return res.status(busy ? 503 : 502).json({ code, message: busy ? "O assistente está sobrecarregado agora. Tente de novo em instantes." : "Não foi possível falar com o assistente agora." });
    }

    const costUsd = await recordUsage({ userId: req.user._id, model: config.model, usage: result.usage });
    await AssistantLog.create({
      ...logBase, status: result.stopReason === "refusal" ? "refused" : "ok", stopReason: result.stopReason,
      tools: [...new Set(result.toolCalls.map((call) => call.name))], toolErrors: result.toolCalls.filter((call) => !call.ok).length,
      iterations: result.iterations, inputTokens: result.usage.input + result.usage.cacheRead + result.usage.cacheWrite, outputTokens: result.usage.output,
      costUsd, durationMs: Date.now() - started
    }).catch(() => undefined);
    res.json({ reply: result.reply, toolsUsed: [...new Set(result.toolCalls.map((call) => call.name))] });
  }));
}
