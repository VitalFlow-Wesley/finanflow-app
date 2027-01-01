// Fase 2: acesso do assistente (Javis) por chave própria. Duas partes:
//  1) /api/assistant-keys  → o usuário (logado, no app) gera, lista e revoga as chaves dele.
//  2) /api/assistant-api/v1 → o assistente usa a chave. Só existe o que está listado aqui: não há
//     rota para senha, exclusão de conta/usuário, outro usuário, plano ou permissão.
import { pendente } from "./confirmacao.js";
import { faturasAPagar } from "./fatura-core.js";
import mongoose from "mongoose";
import { InputError } from "./validation.js";
import { featureEnabledForUser, parseAccountInput } from "./accounts.js";
import { exigirPlano, recursoLiberado, recusaDePlano } from "./planos.js";
import { executeAssistantTool } from "./assistant-tools.js";
import { calculateSummary, calculateAccountBalances } from "./finance-core.js";
import crypto from "node:crypto";
import { TETO_DA_REDE, origemDe } from "./origem.js";
import { KEY_PERMISSIONS, KEY_VALID_DAYS, MAX_ACTIVE_KEYS, createFailureLimiter, expiryFrom, keyState, MAX_BATCH_ITEMS, PROTECTED_TRANSACTION_FIELDS, HIDDEN_TRANSACTION_FIELDS, createKeyLimiter, dueItems, generateKey, hasPermission, hashKey, looksLikeKey, normalizePermissions } from "./assistant-key.js";

export const ASSISTANT_ACCESS_FLAG = "acesso_do_assistente";
const KEY_RATE_PER_MINUTE = Number(process.env.ASSISTANT_KEY_RATE_PER_MINUTE) || 60;
const FAIL_PER_MINUTE = Number(process.env.ASSISTANT_KEY_FAIL_PER_MINUTE) || 8;

const keySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
  // Escopo "casal": o espaço do casal do qual o dono da chave faz parte (vínculo conferido a cada chamada).
  // Ler, editar e excluir valem para os dois lados; o que o assistente CRIA vai sempre para o espaço do dono (spaceId).
  coupleSpaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space" },
  name: { type: String, required: true, maxlength: 60 },
  keyHash: { type: String, required: true, unique: true },
  hint: { type: String, required: true, maxlength: 30 },
  permissions: [{ type: String, enum: Object.keys(KEY_PERMISSIONS) }],
  expiresAt: Date,
  renewedFromId: { type: mongoose.Schema.Types.ObjectId },
  lastUsedAt: Date,
  uses: { type: Number, default: 0 },
  revokedAt: Date
}, { timestamps: true });
export const AssistantKey = mongoose.models.AssistantKey || mongoose.model("AssistantKey", keySchema);

const logSchema = new mongoose.Schema({
  keyId: { type: mongoose.Schema.Types.ObjectId, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, index: true },
  origin: { type: String, default: "assistente" },
  action: { type: String, maxlength: 60 },
  status: { type: Number },
  summary: { type: String, maxlength: 240 },
  entityIds: [String]
}, { timestamps: true });
export const AssistantKeyLog = mongoose.models.AssistantKeyLog || mongoose.model("AssistantKeyLog", logSchema);

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
const publicKey = (key) => ({ id: String(key._id), name: key.name, hint: key.hint, permissions: key.permissions, createdAt: key.createdAt, expiresAt: key.expiresAt || null, state: keyState(key), renewedFromId: key.renewedFromId ? String(key.renewedFromId) : null, lastUsedAt: key.lastUsedAt || null, uses: key.uses || 0, revokedAt: key.revokedAt || null , scope: key.coupleSpaceId ? "couple" : "individual" });
// Todos os campos do lançamento (lidos do próprio registro, então campo novo aparece sozinho), menos os
// identificadores internos de dono/espaço/chave. accountId/toAccountId sempre presentes (null se vazio).
const publicTransaction = (item) => {
  const plain = typeof item?.toObject === "function" ? item.toObject() : item;
  const out = { id: String(plain._id), accountId: null, toAccountId: null, origin: "app" };
  for (const [field, value] of Object.entries(plain)) {
    if (HIDDEN_TRANSACTION_FIELDS.includes(field) || value === undefined) continue;
    out[field] = value instanceof mongoose.Types.ObjectId ? String(value) : value instanceof Date ? value.toISOString() : Array.isArray(value) ? [...value] : value;
  }
  out.origin = plain.origin || "app";
  // Qualquer origem é editável (app, assistente, importação). Só transferência entre pessoas não se edita, nem no app;
  // transferência entre contas próprias pode virar despesa/receita (correção de lançamento errado).
  out.editavelPeloAssistente = !["transferencia_enviada", "transferencia_recebida", "pagamento_fatura"].includes(plain.type);
  return out;
};

export function registerAssistantKeyRoutes(app, { auth, User, Space, Member, spaceViewIds, Account, Transaction, FeatureFlag, effectiveRole, adminEmails, normalizeAccountIdForSpace, multiAccountOn, transactionInput, recordAudit, isPersonTransfer, rowsToRemove, trashTransaction, atualizarPlano = async () => undefined, cartoes }) {
  const overLimit = createKeyLimiter(undefined, KEY_RATE_PER_MINUTE);
  const failures = createFailureLimiter(undefined, FAIL_PER_MINUTE);
  const falhasDaRede = createFailureLimiter(undefined, FAIL_PER_MINUTE * TETO_DA_REDE);
  // O IP nunca é guardado em claro: só um resumo curto, suficiente para agrupar tentativas.
  const ipTag = (req) => crypto.createHash("sha256").update(origemDe(req).pessoa).digest("hex").slice(0, 12);

  async function enabledFor(user) {
    const flag = await FeatureFlag.findOne({ key: ASSISTANT_ACCESS_FLAG }).lean();
    return featureEnabledForUser(flag, user, effectiveRole(user, adminEmails));
  }

  // Espaço do casal do qual o usuário faz parte AGORA (vínculo conferido no banco, nunca vindo do cliente).
  async function userCoupleSpaceId(userId) {
    const memberships = await Member.find({ userId }).select("spaceId").lean();
    if (!memberships.length) return null;
    const couple = await Space.findOne({ _id: { $in: memberships.map((item) => item.spaceId) }, type: "couple" }).select("_id").lean();
    return couple?._id || null;
  }

  // ---------- 1) gerenciar chaves (sessão do usuário) ----------
  app.get("/api/assistant-keys", auth, wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.json({ available: false, keys: [], permissions: {} });
    const keys = await AssistantKey.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(20).lean();
    res.json({ available: true, permissions: KEY_PERMISSIONS, keys: keys.map(publicKey) });
  }));

  app.post("/api/assistant-keys", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.status(404).json({ message: "Recurso indisponível." });
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "";
    if (!name) throw new InputError("Dê um nome para a chave.");
    const permissions = normalizePermissions(req.body?.permissions);
    if (!permissions) throw new InputError("Escolha ao menos uma permissão válida.");
    if (req.body?.consent !== true) throw new InputError("Confirme que entende o que o assistente poderá fazer.");
    const validityDays = req.body?.validityDays === undefined ? KEY_VALID_DAYS : Number(req.body.validityDays);
    if (![7, 30, 90].includes(validityDays)) throw new InputError("Escolha a validade da chave: 7, 30 ou 90 dias.");
    if ((await AssistantKey.countDocuments({ userId: req.user._id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } })) >= MAX_ACTIVE_KEYS) throw new InputError(`Você já tem ${MAX_ACTIVE_KEYS} chaves ativas. Revogue uma antes de criar outra.`);
    const space = await Space.findOne({ type: "individual", ownerId: req.user._id }).select("_id").lean();
    if (!space) throw new InputError("Seu espaço individual não foi encontrado.");
    const scope = req.body?.scope === undefined ? "individual" : req.body.scope;
    if (scope !== "individual" && scope !== "couple") throw new InputError("Escolha se o assistente vê só os seus dados ou o espaço do casal.");
    const coupleSpaceId = scope === "couple" ? await userCoupleSpaceId(req.user._id) : undefined;
    if (scope === "couple" && !coupleSpaceId) throw new InputError("Você não faz parte de um espaço do casal.");
    const { key, hash, hint } = generateKey();
    const created = await AssistantKey.create({ userId: req.user._id, spaceId: space._id, ...(coupleSpaceId ? { coupleSpaceId } : {}), name, keyHash: hash, hint, permissions, expiresAt: expiryFrom(new Date(), validityDays) });
    await AssistantKeyLog.create({ keyId: created._id, userId: req.user._id, origin: "usuario", action: "key.create", status: 201, summary: `Chave criada: ${name} (${permissions.join(", ")}), ${coupleSpaceId ? "alcança o espaço do casal" : "alcança só os seus dados"}, vale ${KEY_VALID_DAYS} dias` });
    // A chave completa só aparece nesta resposta. Depois só existe o hash no servidor.
    res.set("Cache-Control", "no-store").status(201).json({ key, item: publicKey(created) });
  }));

  // Renovar = gerar uma chave NOVA com o mesmo nome e permissões. O registro antigo continua na lista
  // (fica vencida ou revogada por você); nada é apagado.
  app.post("/api/assistant-keys/:id/renew", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.status(404).json({ message: "Recurso indisponível." });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Chave não encontrada." });
    const old = await AssistantKey.findOne({ _id: req.params.id, userId: req.user._id });
    if (!old || old.revokedAt) return res.status(404).json({ message: "Chave não encontrada ou já revogada." });
    if ((await AssistantKey.countDocuments({ userId: req.user._id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } })) >= MAX_ACTIVE_KEYS) throw new InputError(`Você já tem ${MAX_ACTIVE_KEYS} chaves ativas. Revogue uma antes de renovar.`);
    // Chave de casal só renova se a pessoa ainda faz parte desse espaço; senão, gere uma chave individual.
    if (old.coupleSpaceId && String((await userCoupleSpaceId(req.user._id)) || "") !== String(old.coupleSpaceId)) throw new InputError("Você não faz mais parte do espaço do casal desta chave. Gere uma chave nova só com os seus dados.");
    const { key, hash, hint } = generateKey();
    const created = await AssistantKey.create({ userId: req.user._id, spaceId: old.spaceId, ...(old.coupleSpaceId ? { coupleSpaceId: old.coupleSpaceId } : {}), name: old.name, keyHash: hash, hint, permissions: old.permissions, expiresAt: expiryFrom(), renewedFromId: old._id });
    await AssistantKeyLog.create({ keyId: created._id, userId: req.user._id, origin: "usuario", action: "key.renew", status: 201, summary: `Chave renovada: ${old.name} (a anterior continua registrada)` });
    res.set("Cache-Control", "no-store").status(201).json({ key, item: publicKey(created) });
  }));

  app.delete("/api/assistant-keys/:id", auth, wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Chave não encontrada." });
    const key = await AssistantKey.findOneAndUpdate({ _id: req.params.id, userId: req.user._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { new: true });
    if (!key) return res.status(404).json({ message: "Chave não encontrada ou já revogada." });
    await AssistantKeyLog.create({ keyId: key._id, userId: req.user._id, origin: "usuario", action: "key.revoke", status: 200, summary: `Chave revogada: ${key.name}` });
    res.json({ item: publicKey(key) });
  }));

  // O dono liga/desliga, numa chave que já existe, só as permissões de corrigir (editar e excluir). As demais não mudam aqui.
  app.patch("/api/assistant-keys/:id/permissions", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    if (!(await enabledFor(req.user))) return res.status(404).json({ message: "Recurso indisponível." });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Chave não encontrada." });
    const toggles = ["edit_own", "delete_own"];
    const unknown = Object.keys(req.body || {}).filter((field) => !toggles.includes(field) || typeof req.body[field] !== "boolean");
    if (unknown.length || !Object.keys(req.body || {}).length) throw new InputError("Envie edit_own e/ou delete_own como verdadeiro ou falso.");
    const key = await AssistantKey.findOne({ _id: req.params.id, userId: req.user._id, revokedAt: { $exists: false } });
    if (!key) return res.status(404).json({ message: "Chave não encontrada ou já revogada." });
    const next = new Set(key.permissions);
    for (const field of toggles) if (req.body[field] !== undefined) (req.body[field] ? next.add(field) : next.delete(field));
    key.permissions = [...next];
    await key.save();
    await AssistantKeyLog.create({ keyId: key._id, userId: req.user._id, origin: "usuario", action: "key.permissions", status: 200, summary: `Permissões de ${key.name}: ${key.permissions.join(", ")}`.slice(0, 240) });
    res.json({ item: publicKey(key) });
  }));

  app.get("/api/assistant-keys/log", auth, wrap(async (req, res) => {
    const rows = await AssistantKeyLog.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ log: rows.map((row) => ({ at: row.createdAt, origin: row.origin, action: row.action, status: row.status, summary: row.summary, entityIds: row.entityIds })) });
  }));

  // ---------- 2) API do assistente (chave) ----------
  const keyAuth = (permission) => wrap(async (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    res.set("Cache-Control", "no-store");
    // Bloqueio por IP: muitas chaves inválidas seguidas. Resposta genérica, sem consultar o banco.
    const origem = origemDe(req);
    if (failures.isBlocked(origem.pessoa) || falhasDaRede.isBlocked(origem.rede)) return res.status(429).set("Retry-After", "60").json({ code: "too_many_attempts", message: "Muitas tentativas. Aguarde um minuto e tente de novo." });
    const invalid = async () => {
      const { count, justBlocked } = failures.recordFailure(origem.pessoa);
      falhasDaRede.recordFailure(origem.rede);
      // Registra só a primeira falha e o momento do bloqueio (evita encher o banco). Nunca guarda a chave tentada.
      if (count === 1 || justBlocked) await AssistantKeyLog.create({ origin: "desconhecido", action: justBlocked ? "key.blocked" : "key.invalid", status: justBlocked ? 429 : 401, summary: justBlocked ? `IP ${ipTag(req)} bloqueado por 1 minuto após ${count} tentativas inválidas` : `Tentativa com chave inválida (origem ${ipTag(req)})` }).catch(() => undefined);
      return res.status(401).json({ code: "key_invalid", message: "Chave do assistente ausente ou inválida." });
    };
    if (!looksLikeKey(token)) return invalid();
    const key = await AssistantKey.findOne({ keyHash: hashKey(token) });
    if (!key) return invalid();
    if (key.revokedAt) return res.status(401).json({ code: "key_revoked", message: "Esta chave foi revogada pelo dono da conta. Gere outra em Configurações → Conectar meu assistente." });
    if (key.expiresAt && key.expiresAt <= new Date()) return res.status(401).json({ code: "key_expired", message: "A validade desta chave terminou. Gere uma nova em Configurações → Conectar meu assistente (botão Renovar)." });
    const user = await User.findById(key.userId).select("-passwordHash");
    if (!user || pendente(user) || user.accessStatus === "blocked" || user.accessStatus === "suspended") return res.status(403).json({ code: "account_unavailable", message: "A conta não está disponível." });
    if (!(await enabledFor(user))) return res.status(403).json({ code: "feature_off", message: "O acesso do assistente está desligado." });
    await atualizarPlano(user);
    if (!recursoLiberado(user, "assistente", adminEmails)) return res.status(403).json({ ...recusaDePlano("assistente"), code: "plan_required" });
    // Chave de casal: o vínculo com o espaço do casal é conferido a CADA chamada. Saiu do casal = sem acesso, na hora.
    if (key.coupleSpaceId && !(await Member.exists({ userId: key.userId, spaceId: key.coupleSpaceId }))) return res.status(403).json({ code: "space_unavailable", message: "O dono desta chave não faz mais parte do espaço do casal. Revogue-a e gere outra em Configurações → Conectar meu assistente." });
    if (!hasPermission(key, permission)) return res.status(403).json({ code: "permission_denied", message: `Esta chave não tem a permissão "${permission}".` });
    if (overLimit(key._id)) return res.status(429).set("Retry-After", "60").json({ code: "rate_limited", message: "Muitas chamadas seguidas. Aguarde um minuto." });
    await AssistantKey.updateOne({ _id: key._id }, { $set: { lastUsedAt: new Date() }, $inc: { uses: 1 } });
    req.key = key; req.keyUser = user;
    next();
  });
  const record = (req, status, summary, entityIds = []) => AssistantKeyLog.create({ keyId: req.key._id, userId: req.key.userId, action: `${req.method} ${req.route?.path || req.path}`.slice(0, 60), status, summary: String(summary).slice(0, 240), entityIds: entityIds.map(String) }).catch(() => undefined);

  const spacesOf = (key) => (key.coupleSpaceId ? spaceViewIds(key.coupleSpaceId) : [key.spaceId]);
  async function loadData(key) {
    await cartoes.confirmarCompras(await spacesOf(key));
    if (key.coupleSpaceId) {
      // Mesma visão do app no modo casal: o conjunto dos espaços individuais dos membros. Nada além disso.
      const viewIds = await spaceViewIds(key.coupleSpaceId);
      const [accounts, transactions, spaces] = await Promise.all([
        Account.find({ spaceId: { $in: viewIds } }).select("name balance archived isPrimary").lean(),
        Transaction.find({ spaceId: { $in: viewIds } }).lean(),
        Space.find({ _id: { $in: viewIds } }).select("reserve").lean()
      ]);
      return { cards: await cartoes.carregar(viewIds, key.userId), accounts, transactions, reserve: spaces.reduce((total, item) => total + Number(item.reserve || 0), 0), today: today(), detailed: true, describe: publicTransaction };
    }
    const [accounts, transactions, space] = await Promise.all([
      Account.find({ spaceId: key.spaceId }).select("name balance archived isPrimary").lean(),
      Transaction.find({ spaceId: key.spaceId }).lean(),
      Space.findById(key.spaceId).select("reserve").lean()
    ]);
    return { cards: await cartoes.carregar([key.spaceId], key.userId), accounts, transactions, reserve: Number(space?.reserve ?? 0), today: today(), detailed: true, describe: publicTransaction };
  }
  const readEndpoint = (path, produce) => app.get(`/api/assistant-api/v1/${path}`, keyAuth("read"), wrap(async (req, res) => {
    const data = await loadData(req.key);
    const body = await produce(req, data);
    if (body?.error) { await record(req, 400, `Leitura recusada: ${path}`); return res.status(400).json({ code: "bad_request", message: body.error }); }
    await record(req, 200, `Leitura: ${path}`);
    res.json(body);
  }));
  const tool = (name, input) => (_req, data) => {
    const result = executeAssistantTool(name, input(_req), data);
    return result.ok ? result.data : { error: result.error };
  };
  const num = (value) => (value === undefined ? undefined : Number(value));

  readEndpoint("accounts", tool("list_accounts", () => ({})));
  readEndpoint("balances", tool("list_accounts", () => ({})));
  readEndpoint("summary", tool("get_summary", (req) => (req.query.month ? { month: String(req.query.month) } : {})));
  readEndpoint("month", tool("get_summary", (req) => (req.query.month ? { month: String(req.query.month) } : {})));
  readEndpoint("categories", (_req, data) => ({ categorias: [...new Set(data.transactions.map((item) => item.category || "Outro"))].sort(), observacao: "Categorias já usadas nos lançamentos." }));
  readEndpoint("transactions", tool("list_transactions", (req) => ({ ...(req.query.month ? { month: String(req.query.month) } : {}), ...(req.query.from ? { from: String(req.query.from) } : {}), ...(req.query.to ? { to: String(req.query.to) } : {}), ...(req.query.type ? { type: String(req.query.type) } : {}), ...(req.query.status ? { status: String(req.query.status) } : {}), limit: num(req.query.limit) || 20 })));
  readEndpoint("recent-transactions", tool("list_transactions", () => ({ limit: 10 })));
  readEndpoint("spending-by-category", tool("spending_by_category", (req) => (req.query.month ? { month: String(req.query.month) } : {})));
  readEndpoint("dues", (req, data) => ({ hoje: data.today, vencimentos: dueItems(data.transactions, data.today, Math.min(90, Math.max(1, Number(req.query.days) || 30)), faturasAPagar(data.cards)) }));
  // Cartões e faturas: só leitura. Pagar fatura e mexer no cadastro do cartão continuam só no app.
  readEndpoint("cards", (_req, data) => ({ cartoes: data.cards.map((card) => ({ id: String(card._id), nome: card.name, banco: card.banco, dono: card.dono, limite: card.limit, usado: card.usado, disponivel: card.disponivel, acimaDoLimite: card.estouro, arquivado: Boolean(card.archived), faturaAtual: card.atual, faturas: card.faturas })), observacao: "O mês da fatura é o mês em que ela fecha. Para lançar compra no cartão, mande cardId (o id daqui) numa despesa. Compra no cartão não sai do saldo; o pagamento da fatura é feito no app." }));
  readEndpoint("reserve", (_req, data) => {
    const summary = calculateSummary(data.accounts, data.transactions, data.reserve, data.today.slice(0, 7), data.cards);
    return { reservaMinima: data.reserve, saldoAtual: summary.balance, saldoLivreSeguro: summary.free };
  });
  readEndpoint("purchase-simulation", tool("can_i_buy", (req) => ({ total: num(req.query.total), installments: num(req.query.installments) || 1 })));

  // Escritas: sempre no espaço da chave, sempre com origem "assistente" e registro.
  async function createOne(req, body) {
    const key = req.key, user = req.keyUser;
    if (body?.requestId) {
      const duplicate = await Transaction.findOne({ spaceId: key.spaceId, requestId: String(body.requestId).slice(0, 80) });
      if (duplicate) return { duplicate: true, document: duplicate };
    }
    const card = await cartoes.paraCompra(body?.cardId, await spacesOf(key));
    const spaceId = card ? card.spaceId : key.spaceId;
    if (card && body.accountId) throw new InputError("Mande cardId ou accountId, não os dois: compra no cartão não sai de conta.");
    if (card && body.requestId) {
      const duplicate = await Transaction.findOne({ spaceId, requestId: String(body.requestId).slice(0, 80) });
      if (duplicate) return { duplicate: true, document: duplicate };
    }
    const input = card ? cartoes.camposDaCompra(transactionInput(body, undefined, user), card) : transactionInput(body, await accountFor(req, body?.accountId, undefined), user);
    const document = await Transaction.create({ ...input, spaceId, recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: input.amount, origin: "assistente", assistantKeyId: key._id, ...(body?.requestId ? { requestId: String(body.requestId).slice(0, 80) } : {}) });
    await recordAudit({ spaceId, user, action: "create", entityType: "transaction", entityId: document._id, summary: `Assistente criou: ${input.description}`.slice(0, 180), actorKind: "assistente", actorName: key.name, after: document });
    return { document };
  }

  app.post("/api/assistant-api/v1/transactions", keyAuth("create"), wrap(async (req, res) => {
    const { document, duplicate } = await createOne(req, req.body);
    await record(req, duplicate ? 200 : 201, `Lançamento ${duplicate ? "já existia" : "criado"}: ${document.description} (${document.amount})`, [document._id]);
    res.status(duplicate ? 200 : 201).json({ transaction: publicTransaction(document), duplicate: Boolean(duplicate) });
  }));

  // Alcance de editar e excluir: qualquer lançamento do dono da chave, tenha sido criado no app, importado ou pelo
  // assistente; na chave de casal, também os do parceiro. Fora disso o lançamento não existe para a chave (404).
  async function findInScope(key, id, Model = Transaction) {
    if (!mongoose.isValidObjectId(id)) return null;
    const spaceIds = key.coupleSpaceId ? await spaceViewIds(key.coupleSpaceId) : [key.spaceId];
    return Model.findOne({ _id: id, spaceId: { $in: spaceIds } });
  }
  const notFound = (res) => res.status(404).json({ code: "not_found", message: "Lançamento não encontrado." });

  // Conta do lançamento: sempre uma conta do espaço do lançamento. Conta inexistente, de outro espaço ou arquivada é
  // recusada com erro claro (nunca cai na padrão em silêncio). Com Múltiplas contas desligadas só existe a
  // conta principal: pedir outra é recusado, em vez de ser ignorado.
  async function accountFor(req, requested, currentAccountId, spaceId = req.key.spaceId) {
    const asked = requested !== undefined && requested !== null && requested !== "";
    // No lançamento do parceiro valem as contas (e o recurso de múltiplas contas) do parceiro.
    const owner = String(spaceId) === String(req.key.spaceId) ? req.keyUser : await User.findById((await Space.findById(spaceId).select("ownerId").lean())?.ownerId).select("-passwordHash");
    if (!owner) throw new InputError("O dono deste lançamento não foi encontrado.");
    const multi = await multiAccountOn(owner);
    const resolved = await normalizeAccountIdForSpace(asked ? requested : currentAccountId, spaceId, owner.name, { multi, currentAccountId });
    if (!multi && asked && String(requested) !== String(resolved)) throw new InputError("As múltiplas contas estão desligadas: só existe a conta principal. Ligue o recurso no app para escolher outra conta.");
    return resolved;
  }
  // Campos que a criação aceita (descobertos na própria função de validação) = campos que o PATCH aceita.
  const PATCHABLE = [...Object.keys(transactionInput({ type: "meta", description: "x", amount: 1, date: "2000-01-01", goalTarget: 1 }, undefined, { _id: "x", name: "x" })).filter((field) => field !== "createdBy"), "accountId"];

  app.patch("/api/assistant-api/v1/transactions/:id", keyAuth("edit_own"), wrap(async (req, res) => {
    const existing = await findInScope(req.key, req.params.id);
    if (!existing) return notFound(res);
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    if (isPersonTransfer(existing.type)) return res.status(409).json({ code: "transfer_locked", message: "Transferências entre pessoas aceitas não são editadas (nem no app)." });
    if (existing.type === "pagamento_fatura") return res.status(409).json({ code: "card_payment_locked", message: "Pagamento de fatura se corrige no app, em Contas → Cartões." });
    if (existing.cardId && ["accountId", "status", "paymentMethod", "fundingSource", "reminderDays"].some((field) => body[field] !== undefined)) return res.status(409).json({ code: "card_purchase_locked", message: "Compra no cartão não tem conta nem status próprios: ela é paga na fatura. Dá para corrigir valor, descrição, data e categoria." });
    // Transferência entre contas próprias só se edita virando despesa/receita (era lançamento errado, não transferência).
    if (existing.type === "transferencia" && !["despesa", "receita"].includes(body.type)) return res.status(409).json({ code: "transfer_locked", message: "Transferência entre contas próprias só se corrige virando despesa ou receita (mande type). Para mudar valor ou contas, exclua e crie outra." });
    const sent = Object.keys(body);
    if (!sent.length) throw new InputError(`Envie ao menos um campo para alterar. Campos aceitos: ${PATCHABLE.join(", ")}.`);
    const protectedSent = sent.filter((field) => PROTECTED_TRANSACTION_FIELDS.includes(field));
    if (protectedSent.length) throw new InputError(`Campos protegidos, que o assistente não altera (espaço, dono, origem, auditoria e estrutura de parcelas/recorrência): ${protectedSent.join(", ")}.`);
    const unknown = sent.filter((field) => !PATCHABLE.includes(field));
    if (unknown.length) throw new InputError(`Campos desconhecidos: ${unknown.join(", ")}. Campos aceitos: ${PATCHABLE.join(", ")}.`);
    // Parcela/recorrência: edita só ESTA linha (mesmos campos da criação); as demais parcelas e a série não são tocadas.
    const card = await cartoes.paraCompra(existing.cardId, [existing.spaceId], existing.cardId);
    const accountId = card ? undefined : await accountFor(req, body.accountId, existing.accountId, existing.spaceId);
    const dados = transactionInput({ ...existing.toObject(), ...body }, accountId, req.keyUser);
    const input = card ? { ...cartoes.camposDaCompra(dados, card), status: existing.status } : dados;
    const before = existing.toObject();
    for (const field of PATCHABLE) if (field !== "accountId") existing.set(field, input[field]);
    existing.accountId = accountId;
    if (input.type !== "transferencia") existing.toAccountId = undefined; // virou despesa/receita: não sobra conta de destino
    existing.reminderDate = undefined; // igual ao app: mudou o lançamento, o lembrete reagendado cai
    Object.assign(existing, { lastEditedByKind: "assistente", lastEditedByName: req.key.name, lastEditedAt: new Date() });
    existing.lastEditedByUserId = undefined;
    await existing.save();
    await recordAudit({ spaceId: existing.spaceId, user: req.keyUser, action: "update", entityType: "transaction", entityId: existing._id, summary: `Assistente editou: ${existing.description}`.slice(0, 180), actorKind: "assistente", actorName: req.key.name, before, after: existing });
    await record(req, 200, `Lançamento editado: ${existing.description} (${sent.join(", ")})`, [existing._id]);
    res.json({ transaction: publicTransaction(existing) });
  }));

  // Excluir: vai para a lixeira (restaurável no app), pela mesma regra de série do app. Quando o pedido leva mais de
  // uma linha, a API avisa quantas são e só segue com ?serie=true, para uma parcela não virar a série toda sem querer.
  app.delete("/api/assistant-api/v1/transactions/:id", keyAuth("delete_own"), wrap(async (req, res) => {
    const existing = await findInScope(req.key, req.params.id);
    if (!existing) return notFound(res);
    if (isPersonTransfer(existing.type)) return res.status(409).json({ code: "transfer_locked", message: "Transferências entre pessoas aceitas não podem ser excluídas (nem no app)." });
    const rows = await rowsToRemove(existing);
    if (rows.length > 1 && req.query.serie !== "true") return res.status(409).json({ code: "series_confirm", count: rows.length, message: `Este lançamento faz parte de uma série: excluir manda ${rows.length} lançamentos para a lixeira${existing.recurrence === "monthly" ? " (este e os meses pendentes)" : " (todas as parcelas)"}. Confirme com o usuário e repita com ?serie=true. Para ajustar só este, use PATCH.` });
    await trashTransaction(existing, rows, { user: req.keyUser, actorKind: "assistente", actorName: req.key.name });
    await record(req, 200, `Enviado para a lixeira: ${existing.description}${rows.length > 1 ? ` (${rows.length} lançamentos da série)` : ""}`, rows.map((row) => row._id));
    res.json({ ok: true, trashed: true, id: String(existing._id), count: rows.length });
  }));

  // Saldo inicial da conta (no banco: balance; em GET /accounts: saldoInicial). É o único campo de conta que a chave
  // altera: nome, principal e arquivar continuam só no app. Mesma validação e arredondamento da edição de conta do app.
  app.patch("/api/assistant-api/v1/accounts/:id", keyAuth("edit_own"), wrap(async (req, res) => {
    const account = await findInScope(req.key, req.params.id, Account);
    if (!account) return res.status(404).json({ code: "not_found", message: "Conta não encontrada." });
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const refused = Object.keys(body).filter((field) => field !== "initialBalance");
    if (refused.length) throw new InputError(`Campos que o assistente não altera na conta: ${refused.join(", ")}. Campo aceito: initialBalance.`);
    if (typeof body.initialBalance !== "number") throw new InputError("Envie initialBalance (saldo inicial) como número: positivo, zero ou negativo.");
    const { balance } = parseAccountInput({ balance: body.initialBalance }, req.keyUser, { partial: true });
    // Igual ao app, onde a conta arquivada só pode ser editada depois de reativada.
    if (account.archived) throw new InputError("Esta conta está arquivada. Reative-a no app antes de mudar o saldo inicial.");
    const before = account.toObject();
    account.balance = balance;
    await account.save();
    await recordAudit({ spaceId: account.spaceId, user: req.keyUser, action: "update", entityType: "account", entityId: account._id, summary: `Assistente editou o saldo inicial: ${account.name}`.slice(0, 180), actorKind: "assistente", actorName: req.key.name, before, after: account });
    await record(req, 200, `Saldo inicial editado: ${account.name} (${before.balance} → ${balance})`, [account._id]);
    const { data } = executeAssistantTool("list_accounts", {}, await loadData(req.key));
    res.json({ conta: data.contas.find((item) => item.id === String(account._id)) });
  }));

  // Lote conferido: o assistente só envia depois de mostrar a lista a você (confirmed:true).
  // Tudo ou nada: se um item for inválido, nada é gravado.
  app.post("/api/assistant-api/v1/transactions/batch", keyAuth("import_batch"), wrap(async (req, res) => {
    const items = req.body?.transactions;
    if (req.body?.confirmed !== true) throw new InputError("Envie confirmed:true somente depois de o usuário conferir a lista.");
    if (!Array.isArray(items) || !items.length) throw new InputError("Envie a lista em transactions.");
    if (items.length > MAX_BATCH_ITEMS) throw new InputError(`O lote aceita até ${MAX_BATCH_ITEMS} lançamentos.`);
    items.forEach((item, index) => {
      try { const dados = transactionInput(item, undefined, req.keyUser); if (item.cardId && dados.type !== "despesa") throw new InputError("No cartão de crédito só dá para lançar despesa."); } catch (error) { throw new InputError(`Item ${index + 1}: ${error.message}`); }
    });
    // Cartão errado em qualquer item recusa o lote inteiro antes de gravar.
    const spaceIds = await spacesOf(req.key);
    for (const [index, item] of items.entries()) {
      try { const card = await cartoes.paraCompra(item.cardId, spaceIds); if (card) cartoes.camposDaCompra(transactionInput(item, undefined, req.keyUser), card); if (card && item.accountId) throw new InputError("Mande cardId ou accountId, não os dois."); } catch (error) { throw new InputError(`Item ${index + 1}: ${error.message}`); }
    }
    const created = [];
    for (const item of items) created.push((await createOne(req, item)).document);
    await record(req, 201, `Lote importado: ${created.length} lançamento(s)`, created.map((item) => item._id));
    res.status(201).json({ created: created.length, transactions: created.map(publicTransaction) });
  }));

  // Qualquer outra rota sob a API do assistente: não existe (nada de senha, conta, usuário, plano).
  app.use("/api/assistant-api", (_req, res) => res.status(404).json({ code: "not_available", message: "Esta ação não está disponível para o assistente." }));
}
