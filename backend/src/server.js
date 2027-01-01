import { updatePendingSeries } from "./pending-series.js";
import { registerMfaRoutes } from "./mfa.js";
import { Passkey, registerPasskeyRoutes } from "./passkeys.js";
import { authFailure } from "./auth-errors.js";
import express from "express";
import { reconcileSubscription, extendTrial, grantManualPlan } from "./access-management.js";
import { deleteUserData } from "./user-lifecycle.js";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import helmet from "helmet";
import { OAuth2Client } from "google-auth-library";
import { emailAddress, InputError, isProfilePhoto, isoDate, moneyValue, oneOf, optionalText, plainNumber, reminderDaysList, requiredText } from "./validation.js";
import { addMonthsToIsoDate, installmentDates, missingMonthlyRows, monthlyDates, repeatInstallmentAmount } from "./recurrence.js";
import { ensureTransactionRequestIndex, requestIndexKey, requestIndexOptions } from "./transaction-index.js";
import { FeatureFlag, AdminAudit, AdminNote, AppConfig, CouponUsage, Subscription, SupportTicket, registerAdminRoutes, seedAdminDefaults } from "./admin.js";
import { googleConfirmationFailure } from "./admin-reauth.js";
import { accessDenied as policyAccessDenied, accessExpired as policyAccessExpired, canManageUser, canAccessAdmin, canAccessSuperAdmin, effectiveRole } from "./admin-policy.js";
import { DebtPlan, registerDebtPlanRoutes } from "./debt-plan.js";
import { registerAssistantRoutes } from "./assistant-routes.js";
import { AssistantKey, AssistantKeyLog, registerAssistantKeyRoutes } from "./assistant-key-routes.js";
import { registerAgentRoutes } from "./agente-routes.js";
import { registerBatchRoutes } from "./lote-routes.js";
import { Card, criarCartoes, registerCardRoutes } from "./cartoes-routes.js";
import { AssistantLog, AssistantUsage } from "./assistant-usage.js";
import { apagarRelatorios, criarRelatorios, esquecerAparelhos, registerReportRoutes } from "./relatorios.js";
import { PROXIES, TETO_DA_REDE, origemDe, temCampoProibido } from "./origem.js";
import { exigirPlano, recursoLiberado, recursosDe, recusaDePlano } from "./planos.js";
import { MULTI_ACCOUNT_FLAG, featureEnabledForUser, parseAccountInput, assertCanCreate, assertCanUpdate, assertCanDelete, assertCanMerge, chooseAccountForTransaction, accountDeleteAudit, planAccountRestore } from "./accounts.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const configuredEmailFrom = String(process.env.EMAIL_FROM || "").trim();
// The Resend onboarding address only sends to the account owner.  Production
// recovery links must always use our verified domain so every user can reset
// their password.
const EMAIL_FROM = configuredEmailFrom && !configuredEmailFrom.includes("@resend.dev")
  ? configuredEmailFrom
  : "FinanFlow <nao-responda@vitalflow.ia.br>";
const FRONTEND_URL = String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
const GOOGLE_CLIENT_ID = String(process.env.GOOGLE_CLIENT_ID || "").trim();
const GOOGLE_CLIENT_SECRET = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
const GOOGLE_REDIRECT_URI = String(process.env.GOOGLE_REDIRECT_URI || "").trim();
const googleOAuthClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI) : null;
const googleOAuthConfigured = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI);
const LEGAL_VERSION = "2026-09-03";
const ADMIN_EMAILS = new Set(String(process.env.ADMIN_EMAILS || "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean));
const CORS_ORIGINS = String(process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.set("trust proxy", PROXIES);
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Resource-Policy": "same-site",
  });
  next();
});

const requestBuckets = new Map();
const cheio = (key, max) => { const bucket = requestBuckets.get(key); return Boolean(bucket && bucket.resetAt > Date.now() && bucket.count >= max); };
function contar(key, windowMs) {
  const now = Date.now(), bucket = requestBuckets.get(key);
  if (bucket && bucket.resetAt > now) bucket.count += 1;
  else requestBuckets.set(key, { count: 1, resetAt: now + windowMs });
  if (requestBuckets.size > 5000) for (const [bucketKey, value] of requestBuckets) if (value.resetAt <= now) requestBuckets.delete(bucketKey);
}
// "porUsuario" conta por pessoa em vez de por IP (só em rotas que já passaram pelo auth).
// "scope" junta rotas no mesmo contador; sem ele vale a rota declarada, e não o endereço digitado: "/API/Auth/Login/" é a mesma rota.
function rateLimit({ windowMs, max, scope, porUsuario = false }) {
  return (req, res, next) => {
    const rota = scope || req.route?.path || req.path, origem = origemDe(req);
    const limites = porUsuario && req.user ? [[`${req.user._id}:${rota}`, max]] : [[`${origem.pessoa}:${rota}`, max], [`rede ${origem.rede}:${rota}`, max * TETO_DA_REDE]];
    const estourado = limites.find(([key, teto]) => cheio(key, teto));
    if (estourado) {
      res.set("Retry-After", String(Math.ceil((requestBuckets.get(estourado[0]).resetAt - Date.now()) / 1000)));
      return res.status(429).json({ message: "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
    }
    for (const [key] of limites) contar(key, windowMs);
    next();
  };
}

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10 });
// Tentativas de login para e-mails sem conta: contadas na memória com a mesma regra das contas reais (5 erros = 15 min).
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("senha-descartavel-so-para-igualar-o-tempo", 10);
const unknownLoginFailures = new Map();
function unknownLoginLocked(email) {
  const entry = unknownLoginFailures.get(email);
  return Boolean(entry?.lockedUntil && entry.lockedUntil > Date.now());
}
function registerUnknownLoginFailure(email) {
  const now = Date.now();
  if (unknownLoginFailures.size > 5000) for (const [key, value] of unknownLoginFailures) if ((value.lockedUntil || value.expiresAt) <= now) unknownLoginFailures.delete(key);
  if (unknownLoginFailures.size > 20000) return; // proteção de memória: sem espaço, só deixa de contar
  const entry = unknownLoginFailures.get(email);
  const count = (entry && entry.expiresAt > now ? entry.count : 0) + 1;
  if (count >= 5) unknownLoginFailures.set(email, { count: 0, lockedUntil: now + 15 * 60 * 1000, expiresAt: now + 15 * 60 * 1000 });
  else unknownLoginFailures.set(email, { count, expiresAt: now + 15 * 60 * 1000 });
}
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 5 });
const transferLookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.TRANSFER_LOOKUP_LIMIT_MAX) || 30, scope: "transfer-lookup" });
// Conta por pessoa: ninguém adivinha cupom em massa, e quem divide o mesmo IP não é afetado.
const couponLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, scope: "coupons", porUsuario: true });
const inviteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.INVITE_RATE_LIMIT_MAX) || 30, scope: "invites" });

app.use(cors({
  origin(origin, callback) {
    if (!origin || CORS_ORIGINS.includes(origin)) return callback(null, true);
    return callback(Object.assign(new Error("Origem não permitida pelo CORS."), { status: 403 }));
  },
  credentials: true,
}));
app.use(express.json({ limit: "200kb" }));
app.use((req, res, next) => (temCampoProibido(req.body) ? res.status(400).json({ message: "Há um campo com nome inválido no pedido." }) : next()));

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    profilePhoto: { type: String, default: "", maxlength: 120000 },
    passwordHash: { type: String, required: function passwordRequired() { return !this.googleId; } },
    googleId: { type: String, unique: true, sparse: true, trim: true },
    passwordChangedAt: { type: Date },
    oauthExchangeHash: { type: String, select: false },
    oauthExchangeExpiresAt: { type: Date, select: false },
    passwordVersion: { type: Number, default: 0 },
    mfaEnabled: { type: Boolean, default: false },
    mfaVersion: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpiresAt: { type: Date, select: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    loginLockedUntil: { type: Date, select: false },
    termsAcceptedAt: { type: Date },
    privacyAcceptedAt: { type: Date },
    legalVersion: { type: String, maxlength: 20 },
    tourSeenAt: { type: Date },
    publicId: { type: String, unique: true, sparse: true, trim: true, maxlength: 20 },
    assistantConsentAt: { type: Date },
    agentLearnAt: { type: Date },
    assistantConsentVersion: { type: String, maxlength: 20 },
    accessStatus: { type: String, enum: ["active", "trial", "blocked"], default: "active" },
    trialEndsAt: { type: Date },
    blockedAt: { type: Date },
    role: { type: String, enum: ["USER", "ADMIN", "SUPER_ADMIN"], default: "USER" },
    lastLoginAt: { type: Date },
    trialStartedAt: { type: Date },
    trialStatus: { type: String, enum: ["NOT_STARTED", "ACTIVE", "EXPIRED", "CONVERTED", "CANCELLED"], default: "NOT_STARTED" },
    planCode: { type: String, default: "FREE", maxlength: 30 },
    accessOrigin: { type: String, enum: ["TRIAL", "COURTESY", "SUBSCRIPTION", "FREE"] },
  },
  { timestamps: true }
);

const spaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ["individual", "couple"], required: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reserve: { type: Number, default: 0, min: 0, max: 1000000000000 },
    reserveConfigured: { type: Boolean, default: false },
    // Só para a trava das contas mensais (extendRecurringTransactions); nunca sai nas respostas.
    recurrenceLock: { type: Number, select: false },
  },
  { timestamps: true }
);

const memberSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["owner", "member"], default: "member" },
  },
  { timestamps: true }
);
memberSchema.index({ spaceId: 1, userId: 1 }, { unique: true });

const accountSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    ownerName: { type: String, default: "Individual", maxlength: 80 },
    balance: { type: Number, default: 0 },
    archived: { type: Boolean, default: false },
    // Contas criadas pelo recurso Multiconta: o modo antigo nunca as junta nem as apaga.
    userCreated: { type: Boolean, default: false },
    // Gerenciar contas: tipo, aparência e qual é a principal (a padrão para lançamentos novos).
    kind: { type: String, enum: ["corrente", "poupanca", "cartao", "investimento", "dinheiro", "outro"], default: "corrente" },
    color: { type: String, default: "", maxlength: 7 },
    icon: { type: String, default: "", maxlength: 20 },
    bankCode: { type: String, default: "", match: /^(\d{3})?$/ },
    isPrimary: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const transactionSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
    accountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account" },
    toAccountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account" },
    transferRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "TransferRequest" },
    // Cartão de crédito: a compra é despesa com cardId e sem conta; o pagamento da fatura tem cardId, conta e o mês da fatura (AAAA-MM).
    cardId: { type: mongoose.Schema.Types.ObjectId, ref: "Card", index: true, sparse: true },
    cardInvoice: { type: String, match: /^\d{4}-\d{2}$/ },
    type: { type: String, enum: ["receita", "despesa", "divida", "meta", "transferencia", "transferencia_enviada", "transferencia_recebida", "pagamento_fatura"], required: true },
    description: { type: String, required: true, trim: true, maxlength: 160 },
    amount: { type: Number, required: true, min: 0.01, max: 1000000000000 },
    date: { type: String, required: true },
    time: { type: String, default: "", maxlength: 5 },
    status: { type: String, enum: ["pendente", "pago"], default: "pendente" },
    fundingSource: { type: String, enum: ["cash", "meal"], default: "cash" },
    category: { type: String, default: "Outro", maxlength: 50 },
    paymentMethod: { type: String, default: "Não informado", maxlength: 50 },
    notes: { type: String, default: "", maxlength: 300 },
    seriesId: { type: String, index: true },
    recurrence: { type: String, enum: ["none", "monthly"], default: "none" },
    installmentNumber: { type: Number, min: 1, max: 120 },
    installmentCount: { type: Number, min: 1, max: 120 },
    totalAmount: { type: Number, min: 0.01, max: 1000000000000 },
    goalTarget: { type: Number, min: 0.01, max: 1000000000000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    responsibleName: { type: String, default: "Individual", maxlength: 80 },
    requestId: { type: String, maxlength: 80 },
    reminderDate: { type: String },
    reminderDays: { type: [Number], default: undefined },
    origin: { type: String, enum: ["app", "assistente", "agente", "importacao"], default: "app" },
    assistantKeyId: { type: mongoose.Schema.Types.ObjectId },
    // Última edição: quem (pessoa ou assistente) e quando. O rótulo dono/parceiro é calculado na leitura.
    lastEditedByKind: { type: String, enum: ["pessoa", "assistente"] },
    lastEditedByUserId: { type: mongoose.Schema.Types.ObjectId },
    lastEditedByName: { type: String, maxlength: 80 },
    lastEditedAt: { type: Date },
  },
  { timestamps: true }
);
transactionSchema.index(requestIndexKey, requestIndexOptions);

const merchantCategoryMapSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  normalizedName: { type: String, required: true, maxlength: 160 },
  displayName: { type: String, required: true, maxlength: 160 },
  category: { type: String, required: true, maxlength: 50 },
  usageCount: { type: Number, default: 1, min: 1 },
}, { timestamps: true });
merchantCategoryMapSchema.index({ userId: 1, normalizedName: 1 }, { unique: true });
const MerchantCategoryMap = mongoose.model("MerchantCategoryMap", merchantCategoryMapSchema);

const purchasePlanSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true, index: true },
    item: { type: String, required: true, trim: true, maxlength: 120 },
    total: { type: Number, required: true, min: 0.01, max: 1000000000000 },
    monthlyLimit: { type: Number, required: true, min: 0.01, max: 1000000000000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    responsibleName: { type: String, default: "Individual", maxlength: 80 },
  },
  { timestamps: true }
);

const inviteSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
    code: { type: String, required: true, unique: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
  },
  { timestamps: true }
);

const auditLogSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    userName: { type: String, required: true, maxlength: 80 },
    action: { type: String, enum: ["create", "update", "delete", "restore", "reset", "settings"], required: true },
    entityType: { type: String, enum: ["transaction", "account", "card", "space", "transfer_request"], required: true },
    entityId: { type: String, default: "", maxlength: 80 },
    summary: { type: String, required: true, maxlength: 180 },
    // Quem fez: uma pessoa (userId) ou o assistente (com o nome da chave). O rótulo dono/parceiro é calculado na leitura.
    actorKind: { type: String, enum: ["pessoa", "assistente"], default: "pessoa" },
    actorName: { type: String, maxlength: 80 },
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
    restoredAt: { type: Date },
  },
  { timestamps: true }
);
auditLogSchema.index({ spaceId: 1, createdAt: -1 });

const backupSnapshotSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, maxlength: 80 },
    space: { type: mongoose.Schema.Types.Mixed },
    accounts: [{ type: mongoose.Schema.Types.Mixed }],
    transactions: [{ type: mongoose.Schema.Types.Mixed }],
    cards: [{ type: mongoose.Schema.Types.Mixed }],
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

// ID público: identifica a pessoa em transferências entre pessoas. Não é senha nem dá acesso à conta.
const PUBLIC_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generatePublicId() {
  let code = "";
  for (const byte of crypto.randomBytes(8)) code += PUBLIC_ID_ALPHABET[byte % PUBLIC_ID_ALPHABET.length];
  return `FF-${code}`;
}
userSchema.pre("validate", function assignPublicId() {
  if (!this.publicId) this.publicId = generatePublicId();
});
const User = mongoose.model("User", userSchema);
async function ensurePublicId(user) {
  if (!user || user.publicId) return user;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generatePublicId();
    try {
      const result = await User.updateOne({ _id: user._id, publicId: { $exists: false } }, { $set: { publicId: candidate } });
      if (result.modifiedCount === 1) { user.publicId = candidate; return user; }
      const fresh = await User.findById(user._id).select("publicId");
      if (fresh?.publicId) { user.publicId = fresh.publicId; return user; }
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  return user;
}
const Space = mongoose.model("Space", spaceSchema);
const Member = mongoose.model("Member", memberSchema);
const Account = mongoose.model("Account", accountSchema);
const Transaction = mongoose.model("Transaction", transactionSchema);
const cartoes = criarCartoes({ User, Space, Transaction });
// Pedido de transferência entre pessoas: pendente não mexe no saldo de ninguém; só o aceite cria os dois lançamentos.
const transferRequestSchema = new mongoose.Schema(
  {
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    toUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fromAccountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account", required: true },
    toAccountId: { type: mongoose.Schema.Types.ObjectId, ref: "Account" },
    amount: { type: Number, required: true, min: 0.01, max: 1000000000000 },
    note: { type: String, default: "", maxlength: 200 },
    status: { type: String, enum: ["pending", "accepted", "declined", "canceled"], default: "pending", index: true },
    respondedAt: { type: Date },
    senderTransactionId: { type: mongoose.Schema.Types.ObjectId },
    receiverTransactionId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true }
);
const TransferRequest = mongoose.model("TransferRequest", transferRequestSchema);
const PurchasePlan = mongoose.model("PurchasePlan", purchasePlanSchema);
// Limite mensal de gasto por categoria (Planejamento). Um limite por categoria em cada espaço.
const categoryLimitSchema = new mongoose.Schema(
  {
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true },
    category: { type: String, required: true, trim: true, maxlength: 50 },
    limit: { type: Number, required: true, min: 0.01, max: 1000000000000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);
categoryLimitSchema.index({ spaceId: 1, category: 1 }, { unique: true });
const CategoryLimit = mongoose.model("CategoryLimit", categoryLimitSchema);
const Invite = mongoose.model("Invite", inviteSchema);
const AuditLog = mongoose.model("AuditLog", auditLogSchema);
const BackupSnapshot = mongoose.model("BackupSnapshot", backupSnapshotSchema);

const Session = mongoose.model("Session", new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, index: true }, tokenHash: { type: String, unique: true }, remembered: { type: Boolean, default: false },
  mfaVerified: { type: Boolean, default: false }, mfaVersion: { type: Number, default: 0 }, expiresAt: { type: Date, expires: 0 },
  // Renovação com o uso: o token anterior segue valendo por poucos minutos para pedidos que já estavam em voo.
  adminVerifiedUntil: Date, adminGoogleStateHash: { type: String, index: true, sparse: true }, adminGoogleStateUntil: Date, renewedAt: Date, previousTokenHash: { type: String, index: true, sparse: true }, previousUntil: Date }, { timestamps: true }));

const isPersonTransfer = (type) => type === "transferencia_enviada" || type === "transferencia_recebida";
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const SESSION_HOURS = { user: 8, remembered: 720 };
// Server-side rule: só `remember === true` (booleano) dá a sessão de 30 dias; qualquer outra coisa fica em 8h. Vale igual para administradores:
// a proteção deles fica na confirmação de senha ao entrar na Administração (adminOnly), não em derrubar a sessão do app.
function sessionHours(_user, remember = false) {
  return remember === true ? SESSION_HOURS.remembered : SESSION_HOURS.user;
}
function createToken(user, remember = false) {
  return jwt.sign({ userId: user._id.toString(), email: user.email, passwordVersion: Number(user.passwordVersion || 0), jti: crypto.randomUUID() }, JWT_SECRET, { expiresIn: sessionHours(user, remember) + "h", issuer: "finanflow" });
}

const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-finanflow_session" : "finanflow_session";
const sessionOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" };
async function setSession(res, user, mfaVerified = false, remember = false) {
  const hours = sessionHours(user, remember);
  const remembered = hours === SESSION_HOURS.remembered;
  const token = createToken(user, remembered);
  await Session.create({ userId: user._id, mfaVerified, mfaVersion: Number(user.mfaVersion || 0), remembered, tokenHash: hashResetToken(token), expiresAt: new Date(jwt.decode(token).exp * 1000) });
  res.cookie(SESSION_COOKIE, token, { ...sessionOptions, maxAge: hours * 3600000 });
  res.set("Cache-Control", "no-store");
}

// Sessão lembrada (30 dias) renova a cada uso: ao abrir o app, se passaram 12h desde a última renovação, o servidor troca o token
// (novo JWT, novo prazo de 30 dias, cookie novo) e revoga o anterior após 2 min. Sem uso por 30 dias a sessão vence; sair a apaga.
const RENEW_AFTER_MS = 12 * 3600000, RENEW_GRACE_MS = 2 * 60000;
async function renewSession(req, res) {
  const current = req.authSession;
  if (!current?.remembered || !req.user) return;
  const now = Date.now();
  if (now - new Date(current.renewedAt || current.createdAt).getTime() < RENEW_AFTER_MS) return;
  const token = createToken(req.user, true);
  const expiresAt = new Date(jwt.decode(token).exp * 1000);
  const renewed = await Session.updateOne(
    { _id: current._id, tokenHash: current.tokenHash },
    { $set: { tokenHash: hashResetToken(token), expiresAt, renewedAt: new Date(now), previousTokenHash: current.tokenHash, previousUntil: new Date(now + RENEW_GRACE_MS) } }
  );
  if (renewed.modifiedCount !== 1) return; // outro pedido já renovou: este segue com o token que tem
  res.cookie(SESSION_COOKIE, token, { ...sessionOptions, maxAge: SESSION_HOURS.remembered * 3600000 });
  res.set("Cache-Control", "no-store");
}

function googleAuthRedirect(res, params = {}) {
  return res.redirect(FRONTEND_URL + "/#" + new URLSearchParams(params).toString());
}

function readCookie(req, name) {
  const prefix = name + "=";
  const value = String(req.headers.cookie || "").split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix));
  return value ? decodeURIComponent(value.slice(prefix.length)) : "";
}

function clearGoogleAuthCookies(res) {
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth/google" };
  res.clearCookie("finanflow_google_state", options);
  res.clearCookie("finanflow_google_intent", options);
}

function googleAuthCookieOptions() {
  return { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth/google", maxAge: 10 * 60 * 1000 };
}

function safeStateEquals(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validatePassword(value, label = "A senha") {
  if (typeof value !== "string" || !value) throw new InputError(`${label} é obrigatória.`);
  if (value.length < 12) throw new InputError(`${label} precisa ter pelo menos 12 caracteres.`);
  if (value.length > 128) throw new InputError(`${label} deve ter até 128 caracteres.`);
  return value;
}

function hashResetToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function sendPasswordResetEmail(email, token) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      subject: "Redefina sua senha do FinanFlow",
      html: `<p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${FRONTEND_URL}/recuperar-senha?token=${encodeURIComponent(token)}">Criar uma nova senha</a></p><p>Este link expira em 30 minutos. Se você não fez a solicitação, ignore este e-mail.</p>`,
    }),
  });
  if (!response.ok) throw new Error("Falha ao enviar e-mail de recuperação.");
}

async function sendEmailVerificationEmail(email, token) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: [email], subject: "Confirme seu e-mail no FinanFlow", html: `<p>Confirme que este e-mail é seu para reforçar a segurança da sua conta.</p><p><a href="${FRONTEND_URL}/verificar-email?token=${encodeURIComponent(token)}">Confirmar meu e-mail</a></p><p>Este link expira em 24 horas. Se você não criou uma conta no FinanFlow, ignore este e-mail.</p>` }),
  });
  if (!response.ok) throw new Error("Falha ao enviar e-mail de confirmação.");
}

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
    const token = bearer || readCookie(req, SESSION_COOKIE);
    if (!bearer && token && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !CORS_ORIGINS.includes(req.headers.origin)) return res.status(403).json({ message: "Origem da solicitação inválida." });
    if (!token) return res.status(401).json({ message: "Token não informado." });
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"], issuer: "finanflow" });
    res.set("Cache-Control", "no-store");
    const tokenHash = hashResetToken(token), now = new Date();
    const currentSession = await Session.findOne({ userId: decoded.userId, expiresAt: { $gt: now }, $or: [{ tokenHash }, { previousTokenHash: tokenHash, previousUntil: { $gt: now } }] });
    if (!currentSession) return res.status(401).json({ message: "Sessão encerrada. Entre novamente." });
    const user = await User.findById(decoded.userId).select("-passwordHash");
    if (!user) return res.status(401).json({ message: "Usuário não encontrado." });
    if (Number(currentSession.mfaVersion || 0) !== Number(user.mfaVersion || 0)) return res.status(401).json({ message: "A proteção da conta mudou. Entre novamente." });
    const config=await AppConfig.findOne({key:"global"}).select("maintenanceMode maintenanceMessage").lean();
    await reconcileSubscription(user, Subscription);
    user.role = effectiveRole(user, ADMIN_EMAILS);
    const currentRole = user.role;
    if(config?.maintenanceMode&&currentRole==="USER")return res.status(503).json({message:config.maintenanceMessage||"FinanFlow está em manutenção. Voltaremos em breve."});
    const deniedMessage = accessDenied(user);
    if (deniedMessage) {
      if (!accessExpired(user)) return res.status(403).json({ message: deniedMessage });
      if (!openWhenExpired(req)) return res.status(403).json({ code: "TRIAL_EXPIRED", message: deniedMessage });
    }
    if (Number(decoded.passwordVersion || 0) !== Number(user.passwordVersion || 0)) {
      return res.status(401).json({ message: "Sua senha foi alterada. Entre novamente." });
    }
    req.user = user;
    req.authSession = currentSession;
    // Sem o segundo fator só dá para LER a própria sessão (a tela do código precisa); apagar a conta também é /api/me e fica de fora.
    if (user.mfaEnabled && !currentSession.mfaVerified && !(req.method === "GET" && req.path === "/api/me") && !req.path.startsWith("/api/auth/mfa/")) return res.status(403).json({ message: "Confirme o segundo fator para continuar.", code: "MFA_REQUIRED" });
    next();
  } catch (error) {
    const failure = authFailure(error);
    if (failure.status !== 401) console.error("Falha ao validar a sessão (não é token inválido):", error?.name, error?.message);
    return res.status(failure.status).json({ message: failure.message });
  }
}

async function userCanAccessSpace(userId, spaceId) {
  return Boolean(await Member.findOne({ userId, spaceId }));
}

// Contas criadas antes do tour existir contam como "já viram": só quem se cadastra depois vê o tour sozinho.
const TOUR_LAUNCH_DATE = new Date("2026-12-12T00:00:00Z");
const tourSeen = (user) => Boolean(user.tourSeenAt) || (user.createdAt ? new Date(user.createdAt) < TOUR_LAUNCH_DATE : false);

function publicUser(user, mfaVerified = true) {
  const role = effectiveRole(user,ADMIN_EMAILS);
  return { mfaEnabled: Boolean(user.mfaEnabled), mfaRequired: Boolean(user.mfaEnabled && !mfaVerified), id: user._id, name: user.name, email: user.email, profilePhoto: user.profilePhoto || "", emailVerified: Boolean(user.emailVerified), role, isAdmin: role !== "USER", accessStatus: user.accessStatus || "active", trialEndsAt: user.trialEndsAt || null, accessExpired: accessExpired(user), trialStatus:user.trialStatus||"NOT_STARTED",planCode:user.planCode||"FREE",accessOrigin:user.accessOrigin||null, recursos: recursosDe(user, ADMIN_EMAILS), tourSeen: tourSeen(user), publicId: user.publicId || null };
}

function accessDenied(user) {
  return policyAccessDenied(user, ADMIN_EMAILS);
}
const accessExpired = (user) => policyAccessExpired(user, ADMIN_EMAILS);
// Entrar: com o teste vencido a pessoa entra só para ver a explicação, exportar os dados e apagar a conta.
const loginDenied = (user) => (accessExpired(user) ? "" : accessDenied(user));
const OPEN_WHEN_EXPIRED = new Set(["GET /api/me", "DELETE /api/me", "GET /api/me/password-status", "GET /api/me/export", "POST /api/auth/logout-all"]);
const openWhenExpired = (req) => OPEN_WHEN_EXPIRED.has(`${req.method} ${req.path}`) || req.path.startsWith("/api/auth/mfa/");

function adminRoleOnly(req, res, next) {
  const role=effectiveRole(req.user,ADMIN_EMAILS);
  req.user.role=role;
  if (!canAccessAdmin(role)) return res.status(403).json({ message: "Acesso administrativo não autorizado." });
  next();
}

// Área de Administração: além do papel, exige a senha confirmada há pouco nesta sessão (15 min sem uso de rotas admin).
// A falta de confirmação responde 403 com código próprio — nunca 401 —, então a sessão do app continua de pé.
const ADMIN_REAUTH_MS = 15 * 60000;
function adminOnly(req, res, next) {
  adminRoleOnly(req, res, () => {
    const now = Date.now(), until = req.authSession?.adminVerifiedUntil ? new Date(req.authSession.adminVerifiedUntil).getTime() : 0;
    if (until <= now) return res.status(403).json({ message: "Confirme sua senha para acessar a Administração.", code: "ADMIN_REAUTH_REQUIRED" });
    if (until - now < ADMIN_REAUTH_MS - 60000) Session.updateOne({ _id: req.authSession._id }, { $set: { adminVerifiedUntil: new Date(now + ADMIN_REAUTH_MS) } }).catch(() => undefined);
    next();
  });
}

function superAdminOnly(req,res,next){adminOnly(req,res,()=>canAccessSuperAdmin(req.user.role)?next():res.status(403).json({message:"Ação exclusiva de SUPER_ADMIN."}));}

async function sendRecoveryForUser(user){
  if(!RESEND_API_KEY||!EMAIL_FROM) throw new InputError("Envio de e-mail ainda não configurado.");
  const token=crypto.randomBytes(32).toString("base64url");user.passwordResetTokenHash=hashResetToken(token);user.passwordResetExpiresAt=new Date(Date.now()+30*60*1000);await user.save();await sendPasswordResetEmail(user.email,token);
}

async function sendVerificationForUser(user) {
  if (!RESEND_API_KEY || !EMAIL_FROM) throw new InputError("Envio de e-mail ainda não configurado.");
  if (user.emailVerified) return false;
  const token = crypto.randomBytes(32).toString("base64url");
  user.emailVerificationTokenHash = hashResetToken(token);
  user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();
  try { await sendEmailVerificationEmail(user.email, token); } catch (error) {
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();
    throw error;
  }
  return true;
}

async function spaceViewIds(spaceId) {
  const space = await Space.findById(spaceId).lean();
  if (!space || space.type !== "couple") return [new mongoose.Types.ObjectId(spaceId)];
  const members = await Member.find({ spaceId }).select("userId").lean();
  const individualSpaces = await Space.find({ type: "individual", ownerId: { $in: members.map((item) => item.userId) } }).select("_id ownerId").lean();
  return individualSpaces.map((item) => item._id);
}

async function userWriteSpaceId(requestedSpaceId, userId) {
  const requestedSpace = await Space.findById(requestedSpaceId).select("type").lean();
  if (!requestedSpace || requestedSpace.type !== "couple") return requestedSpaceId;
  const individual = await Space.findOne({ type: "individual", ownerId: userId }).select("_id").lean();
  if (!individual) throw new InputError("Seu espaço individual não foi encontrado.");
  return individual._id;
}

async function serializeSpaceForUser(member) {
  const space = member.spaceId.toObject();
  const memberships = await Member.find({ spaceId: space._id }).populate("userId", "name profilePhoto").sort({ createdAt: 1 });
  const members = memberships.filter((item) => item.userId).map((item) => ({
    id: item.userId._id,
    name: item.userId.name,
    firstName: String(item.userId.name || "Pessoa").trim().split(/\s+/)[0],
    profilePhoto: item.userId.profilePhoto || "",
    role: item.role,
  }));
  if (space.type === "couple" && members.length) {
    const individualSpaces = await Space.find({ type: "individual", ownerId: { $in: members.map((item) => item.id) } }).select("reserve").lean();
    space.reserve = individualSpaces.reduce((total, item) => total + Number(item.reserve || 0), 0);
  }
  return { ...space, role: member.role, memberCount: members.length, members };
}

function plainDocument(value) {
  if (!value) return value;
  return typeof value.toObject === "function" ? value.toObject() : value;
}


// Rótulo de quem agiu, do ponto de vista de quem está vendo: "assistente", "dono" (a própria pessoa) ou "parceiro".
function actorLabel({ kind, userId, name }, viewerId) {
  if (kind === "assistente") return { kind: "assistente", name: name || "Assistente" };
  return { kind: String(userId) === String(viewerId) ? "dono" : "parceiro", name: name || "" };
}
const editedByPerson = (user) => ({ lastEditedByKind: "pessoa", lastEditedByUserId: user._id, lastEditedByName: String(user.name || "").split(/\s+/)[0].slice(0, 80), lastEditedAt: new Date() });
function transactionForViewer(transaction, viewerId) {
  const plain = typeof transaction.toObject === "function" ? transaction.toObject() : { ...transaction };
  const { lastEditedByKind, lastEditedByUserId, lastEditedByName, ...rest } = plain;
  return lastEditedByKind ? { ...rest, lastEditedByKind, lastEditedByName, editedBy: { ...actorLabel({ kind: lastEditedByKind, userId: lastEditedByUserId, name: lastEditedByName }, viewerId), at: plain.lastEditedAt } } : rest;
}
function auditEntry({ spaceId, user, action, entityType, entityId = "", summary, before, after, actorKind = "pessoa", actorName }) {
  return {
    spaceId,
    userId: user._id,
    userName: String(user.name || "Usuário").split(/\s+/)[0],
    actorKind,
    ...(actorName ? { actorName: String(actorName).slice(0, 80) } : {}),
    action,
    entityType,
    entityId: String(entityId || ""),
    summary,
    before: before ? plainDocument(before) : undefined,
    after: after ? plainDocument(after) : undefined,
  };
}
async function recordAudit({ session, ...entry }) {
  const [row] = await AuditLog.create([auditEntry(entry)], session ? { session } : {});
  return row;
}

async function createSpaceSnapshot(spaceId, user, reason) {
  const [space, accounts, transactions, cards] = await Promise.all([
    Space.findById(spaceId).lean(),
    Account.find({ spaceId }).lean(),
    Transaction.find({ spaceId }).lean(),
    Card.find({ spaceId }).lean(),
  ]);
  return BackupSnapshot.create({
    spaceId,
    createdBy: user._id,
    reason,
    space,
    accounts,
    transactions,
    cards,
    expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  });
}

async function createInviteForSpace(spaceId, userId) {
  await Invite.updateMany({ spaceId, usedAt: { $exists: false } }, { $set: { usedAt: new Date() } });
  // Código imprevisível (80 bits de aleatoriedade criptográfica): não dá para adivinhar nem listar convites.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = `FF-${Array.from(crypto.randomBytes(16), (byte) => alphabet[byte % alphabet.length]).join("")}`;
  return Invite.create({ spaceId, code, createdBy: userId, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
}

async function ensurePrimaryAccount(spaceId, ownerName = "Individual") {
  const space = await Space.findById(spaceId);
  if (!space) {
    const error = new Error("Espaço não encontrado.");
    error.status = 404;
    throw error;
  }
  // Contas do recurso Multiconta (userCreated) ficam fora da junção automática do modo antigo.
  // Sem o recurso, nenhuma conta tem esse campo e o comportamento é exatamente o de sempre.
  const accounts = (await Account.find({ spaceId }).sort({ createdAt: 1 })).filter((account) => !account.userCreated);
  const preferredName = space.type === "couple" ? "Conta conjunta" : "Conta principal";
  let primary = accounts.find((account) => account.name === preferredName) || accounts[0];
  if (!primary) {
    primary = await Account.create({ spaceId, name: preferredName, ownerName: space.type === "couple" ? "Casal" : ownerName, balance: 0 });
  }
  const duplicateIds = accounts.filter((account) => String(account._id) !== String(primary._id)).map((account) => account._id);
  if (duplicateIds.length) {
    const consolidatedBalance = accounts.reduce((total, account) => total + Number(account.balance || 0), 0);
    primary = await Account.findByIdAndUpdate(primary._id, { name: preferredName, balance: consolidatedBalance }, { new: true, runValidators: true });
    await Transaction.updateMany({ spaceId, $or: [{ accountId: { $in: duplicateIds } }, { accountId: null, cardId: null }] }, { $set: { accountId: primary._id } });
    await Account.deleteMany({ _id: { $in: duplicateIds }, spaceId });
  } else {
    if (primary.name !== preferredName) primary = await Account.findByIdAndUpdate(primary._id, { name: preferredName }, { new: true, runValidators: true });
    await Transaction.updateMany({ spaceId, accountId: null, cardId: null }, { $set: { accountId: primary._id } });
  }
  return primary;
}

// Multiconta: ligada só se a chave existir e estiver ativa para este usuário (padrão: desligada).
async function multiAccountOn(user) {
  const flag = await FeatureFlag.findOne({ key: MULTI_ACCOUNT_FLAG }).lean();
  return featureEnabledForUser(flag, user, effectiveRole(user, ADMIN_EMAILS));
}

// Com a Multiconta ligada: garante ao menos uma conta, completa lançamentos sem conta e NUNCA junta nem apaga contas.
async function ensureBaseAccounts(spaceId, ownerName = "Individual") {
  const space = await Space.findById(spaceId);
  if (!space) {
    const error = new Error("Espaço não encontrado.");
    error.status = 404;
    throw error;
  }
  // Sem "Conta principal" forçada: com a Multiconta ligada o sistema não cria conta nenhuma; a pessoa cria
  // as contas com o nome do banco e escolhe a principal (só a conta padrão ao lançar).
  const accounts = await Account.find({ spaceId }).sort({ createdAt: 1 });
  if (!accounts.length) return accounts;
  // Migração de quem já tinha a conta automática: ela vira uma conta comum (renomeável, arquivável e
  // mesclável) e continua sendo a padrão até a pessoa escolher outra. Só marca; nada é renomeado nem movido.
  if (!accounts.some((account) => account.isPrimary)) {
    let current;
    try { current = chooseAccountForTransaction({ accounts }); } catch { current = undefined; }
    if (current) {
      await Account.updateOne({ _id: current._id }, { $set: { isPrimary: true } });
      current.isPrimary = true;
    }
  }
  const fallback = accounts.find((account) => account.isPrimary && !account.archived) ?? accounts.find((account) => !account.archived) ?? accounts[0];
  await Transaction.updateMany({ spaceId, accountId: null, cardId: null }, { $set: { accountId: fallback._id } });
  return accounts;
}

async function normalizeAccountIdForSpace(accountId, spaceId, ownerName, { multi = false, currentAccountId } = {}) {
  if (multi) {
    const accounts = await ensureBaseAccounts(spaceId, ownerName);
    return chooseAccountForTransaction({ requestedId: accountId, currentAccountId, accounts })._id;
  }
  const primary = await ensurePrimaryAccount(spaceId, ownerName);
  return primary._id;
}

function transactionInput(body, accountId, user) {
  return {
    accountId,
    type: oneOf(body?.type, ["receita", "despesa", "divida", "meta"], "Tipo"),
    description: requiredText(body?.description, "Descrição", 160),
    amount: moneyValue(body?.amount, { label: "Valor", min: 0.01 }),
    date: isoDate(body?.date, "Data"),
    time: optionalText(body?.time, "", 5),
    status: oneOf(body?.status ?? "pendente", ["pendente", "pago"], "Status"),
    fundingSource: oneOf(body?.fundingSource ?? "cash", ["cash", "meal"], "Origem do saldo"),
    category: optionalText(body?.category, "Outro", 50),
    paymentMethod: optionalText(body?.paymentMethod, "Não informado", 50),
    notes: optionalText(body?.notes, "", 300),
    reminderDays: reminderDaysList(body?.reminderDays),
    createdBy: user._id,
    responsibleName: optionalText(body?.responsibleName, user.name, 80),
    ...(body?.type === "meta" && body?.goalTarget !== undefined && body?.goalTarget !== null && body?.goalTarget !== "" ? { goalTarget: moneyValue(body.goalTarget, { label: "Valor da meta", min: 0.01 }) } : {}),
  };
}

const monthlyRows = (spaceId, session = null) => Transaction.find({ spaceId, recurrence: "monthly", seriesId: { $exists: true } }).sort({ date: 1 }).session(session);
async function extendRecurringTransactions(spaceId) {
  const horizon = addMonthsToIsoDate(new Date().toISOString().slice(0, 10), 12);
  if (!missingMonthlyRows(await monthlyRows(spaceId), horizon).length) return;
  // Trava por espaço: toda abertura que vai criar meses escreve antes no mesmo documento do espaço. Se duas chegam juntas, o MongoDB
  // recusa a segunda, a transação recomeça, relê a série já completa e não cria nada. Vale também entre processos diferentes.
  await mongoose.connection.transaction(async (session) => {
    const locked = await Space.updateOne({ _id: spaceId }, { $inc: { recurrenceLock: 1 } }, { session, timestamps: false });
    if (!locked.matchedCount) return;
    const missing = missingMonthlyRows(await monthlyRows(spaceId, session), horizon);
    if (!missing.length) return;
    await Transaction.insertMany(missing.map(({ last, date }) => ({
      spaceId: last.spaceId, accountId: last.accountId, cardId: last.cardId, type: last.type, description: last.description, fundingSource: last.fundingSource || "cash", ...(last.cardId ? { paymentMethod: last.paymentMethod } : {}),
      amount: last.amount, date, status: "pendente", category: last.category,
      createdBy: last.createdBy, responsibleName: last.responsibleName, seriesId: last.seriesId, recurrence: "monthly",
    })), { session });
  });
}

async function createIndividualSpaceForUser(user) {
  const space = await Space.create({ name: `Individual de ${user.name}`, type: "individual", ownerId: user._id });
  await Member.create({ spaceId: space._id, userId: user._id, role: "owner" });
  // Com a Multiconta ligada a pessoa cria as próprias contas; sem ela, o modo antigo mantém a conta automática.
  if (!(await multiAccountOn(user))) await Account.create({ spaceId: space._id, name: "Conta principal", ownerName: user.name, balance: 0 });
  return space;
}

app.get("/api/health", (_req, res) => {
  // "commit" vem do próprio Render (RENDER_GIT_COMMIT): mostra qual versão está no ar, sem expor dados.
  res.json({ ok: true, app: "FinanFlow API", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected", commit: (process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || null });
});

app.get("/api/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready, database: ready ? "connected" : "unavailable", email: RESEND_API_KEY && EMAIL_FROM ? "configured" : "not_configured", timestamp: new Date().toISOString(),environment:process.env.RAILWAY_ENVIRONMENT_NAME||process.env.NODE_ENV||"local",version:process.env.RENDER_GIT_COMMIT||process.env.RAILWAY_GIT_COMMIT_SHA||process.env.APP_VERSION||"local" });
});

app.get("/api/status", (_req, res) => {
  const databaseOnline = mongoose.connection.readyState === 1;
  res.status(databaseOnline ? 200 : 503).json({ ok: databaseOnline, services: { api: "operational", database: databaseOnline ? "operational" : "unavailable", email: RESEND_API_KEY && EMAIL_FROM ? "operational" : "not_configured" }, checkedAt: new Date().toISOString() });
});

app.get("/api/auth/providers", (_req, res) => {
  res.json({ google: googleOAuthConfigured });
});

app.get("/api/auth/google", authLimiter, (req, res) => {
  if (!googleOAuthConfigured) return res.status(503).json({ message: "O login com Google ainda não está configurado." });
  const intent = req.query?.intent === "register" ? "register" : "login";
  const state = crypto.randomBytes(32).toString("base64url");
  const cookieOptions = googleAuthCookieOptions();
  res.cookie("finanflow_google_state", state, cookieOptions);
  res.cookie("finanflow_google_intent", intent, cookieOptions);
  const query = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: GOOGLE_REDIRECT_URI, response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
  return res.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + query);
});

app.get("/api/auth/google/callback", authLimiter, async (req, res) => {
  if (typeof req.query?.state === "string" && req.query.state.startsWith("adm_")) return finishAdminGoogleConfirmation(req, res, req.query.state);
  const savedState = readCookie(req, "finanflow_google_state");
  const intent = readCookie(req, "finanflow_google_intent");
  clearGoogleAuthCookies(res);
  try {
    if (!googleOAuthConfigured || !googleOAuthClient) throw new InputError("O login com Google ainda não está configurado.");
    if (!req.query?.code || !safeStateEquals(req.query?.state, savedState)) throw new InputError("A confirmação do login com Google expirou. Tente novamente.");
    const tokens = await googleOAuthClient.getToken({ code: req.query.code, redirect_uri: GOOGLE_REDIRECT_URI });
    if (!tokens.tokens.id_token) throw new InputError("Não foi possível confirmar sua conta Google.");
    const ticket = await googleOAuthClient.verifyIdToken({ idToken: tokens.tokens.id_token, audience: GOOGLE_CLIENT_ID });
    const profile = ticket.getPayload();
    const email = emailAddress(profile?.email);
    if (!profile?.sub || profile.email_verified !== true) throw new InputError("Confirme seu e-mail no Google antes de continuar.");
    let user = await User.findOne({ googleId: profile.sub });
    if (!user) user = await User.findOne({ email });
    if (!user) {
      if (intent !== "register") throw new InputError("Não encontramos uma conta com este Google. Escolha Criar conta para começar.");
      const platformConfig = await AppConfig.findOne({ key: "global" }).lean();
      if (platformConfig?.registrationsOpen === false) throw new InputError("Novos cadastros estão temporariamente fechados.");
      const acceptedAt = new Date();
      const trialEnabled = platformConfig?.trialEnabled !== false;
      const trialEndsAt = trialEnabled ? new Date(Date.now() + Number(platformConfig?.defaultTrialDays || 30) * 86400000) : undefined;
      user = await User.create({ name: requiredText(profile.name || email.split("@")[0], "Nome", 80), email, googleId: profile.sub, emailVerified: true, termsAcceptedAt: acceptedAt, privacyAcceptedAt: acceptedAt, legalVersion: LEGAL_VERSION, accessStatus: trialEnabled ? "trial" : "active", trialStartedAt: trialEnabled ? acceptedAt : undefined, trialEndsAt, trialStatus: trialEnabled ? "ACTIVE" : "NOT_STARTED", planCode: trialEnabled ? (platformConfig?.trialPlanCode || "PREMIUM") : (platformConfig?.defaultPlanCode || "FREE") });
      await createIndividualSpaceForUser(user);
      if (trialEnabled) await Subscription.create({ userId: user._id, planCode: user.planCode, startsAt: acceptedAt, endsAt: trialEndsAt, status: "TRIAL", origin: "TRIAL" });
    } else {
      const deniedMessage = loginDenied(user);
      if (deniedMessage) throw new InputError(deniedMessage);
      if (user.googleId && user.googleId !== profile.sub) throw new InputError("Este e-mail já está vinculado a outra conta Google.");
      if (!user.googleId) user.googleId = profile.sub;
      user.emailVerified = true;
      user.lastLoginAt = new Date();
      await user.save();
    }
    const exchange = crypto.randomBytes(32).toString("base64url");
    user.oauthExchangeHash = hashResetToken(exchange);
    user.oauthExchangeExpiresAt = new Date(Date.now() + 60000);
    await user.save();
    return googleAuthRedirect(res, { google_auth_code: exchange });
  } catch (error) {
    return googleAuthRedirect(res, { google_auth_error: error instanceof InputError ? error.message : "Não foi possível entrar com Google. Tente novamente." });
  }
});

app.post("/api/auth/register", registerLimiter, async (req, res) => {
  try {
    const platformConfig=await AppConfig.findOne({key:"global"}).lean();
    if(platformConfig?.registrationsOpen===false)return res.status(403).json({message:"Novos cadastros estão temporariamente fechados."});
    const { name: rawName, email: rawEmail, password, acceptLegal } = req.body || {};
    const name = requiredText(rawName, "Nome", 80);
    const email = emailAddress(rawEmail);
    validatePassword(password);
    if (acceptLegal !== true) throw new InputError("Aceite os Termos de Uso e a Política de Privacidade para criar a conta.");
    // E-mail de ADMIN_EMAILS vira administrador: pelo cadastro por senha, que não prova o e-mail, ele nunca nasce (só pelo Google).
    // A resposta é a mesma de e-mail já usado, para não revelar quem é administrador.
    const existing = ADMIN_EMAILS.has(email) || await User.exists({ email });
    if (existing) return res.status(409).json({ message: "Este e-mail já está cadastrado." });
    const passwordHash = await bcrypt.hash(password, 10);
    const acceptedAt = new Date();
    const trialEnabled=platformConfig?.trialEnabled!==false;
    const trialEndsAt=trialEnabled?new Date(Date.now()+Number(platformConfig?.defaultTrialDays||30)*86400000):undefined;
    const user = await User.create({ name, email, passwordHash, termsAcceptedAt: acceptedAt, privacyAcceptedAt: acceptedAt, legalVersion: LEGAL_VERSION,accessStatus:trialEnabled?"trial":"active",trialStartedAt:trialEnabled?acceptedAt:undefined,trialEndsAt,trialStatus:trialEnabled?"ACTIVE":"NOT_STARTED",planCode:trialEnabled?(platformConfig?.trialPlanCode||"PREMIUM"):(platformConfig?.defaultPlanCode||"FREE") });
    await createIndividualSpaceForUser(user);
    if(trialEnabled)await Subscription.create({userId:user._id,planCode:user.planCode,startsAt:acceptedAt,endsAt:trialEndsAt,status:"TRIAL",origin:"TRIAL"});
    try { await sendVerificationForUser(user); } catch { /* The account remains available; the user can resend from Settings. */ }
    await setSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    if (error?.code === 11000) return res.status(409).json({ message: "Este e-mail já está cadastrado." });
    res.status(500).json({ message: "Erro ao criar cadastro." });
  }
});

app.post("/api/auth/forgot-password", authLimiter, async (req, res) => {
  const genericMessage = "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.";
  try {
    if (!RESEND_API_KEY || !EMAIL_FROM) {
      return res.status(503).json({ message: "A recuperação por e-mail ainda não está configurada." });
    }
    const email = emailAddress(req.body?.email);
    // Responde antes de procurar a conta: nem o tempo nem uma falha no envio contam se o e-mail está cadastrado.
    res.json({ ok: true, message: genericMessage });
    // No máximo 5 envios por hora para a mesma pessoa; acima disso vale o último link enviado.
    const chave = `recuperar:${email}`;
    if (cheio(chave, 5)) return;
    contar(chave, 60 * 60 * 1000);
    enviarRecuperacao(email).catch((error) => console.error("Falha ao enviar a recuperação de senha:", error?.name, error?.message));
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Não foi possível pedir a nova senha agora. Tente novamente." });
  }
});
async function enviarRecuperacao(email) {
  const user = await User.findOne({ email });
  if (!user) return;
  const token = crypto.randomBytes(32).toString("base64url");
  user.passwordResetTokenHash = hashResetToken(token);
  user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();
  try { await sendPasswordResetEmail(user.email, token); } catch (error) {
    await User.updateOne({ _id: user._id, passwordResetTokenHash: hashResetToken(token) }, { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } });
    throw error;
  }
}

app.post("/api/auth/reset-password", authLimiter, async (req, res) => {
  try {
    const token = requiredText(req.body?.token, "Token", 100);
    const password = validatePassword(req.body?.password, "A nova senha");
    const user = await User.findOne({
      passwordResetTokenHash: hashResetToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");
    if (!user) return res.status(400).json({ message: "Este link é inválido ou expirou." });
    user.passwordHash = await bcrypt.hash(password, 10);
    user.passwordChangedAt = new Date();
    user.passwordVersion = Number(user.passwordVersion || 0) + 1;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();
    // Quem redefine por e-mail pode estar recuperando a conta: digitais ativadas antes deixam de valer.
    await Passkey.deleteMany({ userId: user._id });
    res.json({ ok: true, message: "Senha redefinida. Entre novamente." });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Erro ao redefinir senha." });
  }
});

app.post("/api/auth/verify-email", authLimiter, async (req, res) => {
  try {
    const token = requiredText(req.body?.token, "Token", 100);
    const user = await User.findOne({ emailVerificationTokenHash: hashResetToken(token), emailVerificationExpiresAt: { $gt: new Date() } }).select("+emailVerificationTokenHash +emailVerificationExpiresAt");
    if (!user) return res.status(400).json({ message: "Este link é inválido ou expirou. Solicite um novo link nas Configurações." });
    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();
    res.json({ ok: true, message: "E-mail confirmado com sucesso." });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Não foi possível confirmar seu e-mail agora." });
  }
});

app.post("/api/auth/resend-verification", authLimiter, auth, async (req, res) => {
  try {
    if (req.user.emailVerified) return res.json({ ok: true, alreadyVerified: true, message: "Seu e-mail já está confirmado." });
    await sendVerificationForUser(req.user);
    res.json({ ok: true, message: "Enviamos um novo link de confirmação para seu e-mail." });
  } catch (error) {
    if (error instanceof InputError) return res.status(503).json({ message: error.message });
    res.status(502).json({ message: "Não foi possível enviar o e-mail agora. Tente novamente." });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body || {};
    const email = emailAddress(rawEmail);
    const user = await User.findOne({ email }).select("+failedLoginAttempts +loginLockedUntil");
    if (!user || !user.passwordHash) {
      // E-mail sem conta (ou conta só do Google): mesma resposta, mesmo bloqueio após 5 erros e mesmo tempo de uma conta real,
      // para ninguém descobrir pelo 429 nem pela demora quais e-mails têm conta.
      if (unknownLoginLocked(email)) return res.status(429).json({ message: "Acesso temporariamente bloqueado. Tente novamente em 15 minutos." });
      await bcrypt.compare(typeof password === "string" ? password.slice(0, 128) : "", DUMMY_PASSWORD_HASH);
      registerUnknownLoginFailure(email);
      return res.status(401).json({ message: "E-mail ou senha inválidos." });
    }
    if (user.loginLockedUntil && user.loginLockedUntil > new Date()) return res.status(429).json({ message: "Acesso temporariamente bloqueado. Tente novamente em 15 minutos." });
    // Senha só vale como texto: objeto/lista no lugar dela é tentativa inválida (401), nunca erro 500.
    const valid = typeof password === "string" && password.length <= 128 && await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      user.failedLoginAttempts = Number(user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 5) {
        user.loginLockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        user.failedLoginAttempts = 0;
      }
      await user.save();
      return res.status(401).json({ message: "E-mail ou senha inválidos." });
    }
    const deniedMessage = loginDenied(user);
    if (deniedMessage) return res.status(403).json({ message: deniedMessage });
    user.failedLoginAttempts = 0;
    user.loginLockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();
    await setSession(res, user, false, req.body?.remember === true);
    res.json({ user: publicUser(user, false) });
  } catch (error) {
    if (error instanceof InputError) return res.status(401).json({ message: "E-mail ou senha inválidos." });
    res.status(500).json({ message: "Erro ao fazer login." });
  }
});

app.post("/api/auth/session", authLimiter, async (req, res) => {
  const code = typeof req.body?.code === "string" ? req.body.code : "";
  if (!code || code.length > 100) return res.status(401).json({ message: "Confirmação de login inválida." });
  const user = await User.findOneAndUpdate({ oauthExchangeHash: hashResetToken(code), oauthExchangeExpiresAt: { $gt: new Date() } }, { $unset: { oauthExchangeHash: 1, oauthExchangeExpiresAt: 1 } }, { new: true });
  if (!user || loginDenied(user)) return res.status(401).json({ message: "Confirmação de login expirada." });
  await setSession(res, user, false, req.body?.remember === true);
  res.json({ user: publicUser(user, false) });
});
app.post("/api/auth/logout-all", auth, asyncHandler(async (req, res) => {
  if (!CORS_ORIGINS.includes(req.headers.origin)) return res.status(403).json({ message: "Origem inválida." });
  const result = await Session.deleteMany({ userId: req.user._id });
  await esquecerAparelhos({ userId: req.user._id });
  res.clearCookie(SESSION_COOKIE, sessionOptions);
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, revoked: result.deletedCount || 0 });
}));
app.post("/api/auth/logout", async (req, res) => { if (!CORS_ORIGINS.includes(req.headers.origin)) return res.status(403).json({message:"Origem inválida."}); const token=readCookie(req,SESSION_COOKIE); if(token){const h=hashResetToken(token);const session=await Session.findOneAndDelete({$or:[{tokenHash:h},{previousTokenHash:h}]});if(session)await esquecerAparelhos({sessionId:session._id});} res.clearCookie(SESSION_COOKIE, sessionOptions); res.set("Cache-Control","no-store"); res.json({ ok: true }); });

registerMfaRoutes(app, { User, Session, auth, adminOnly: adminRoleOnly, authLimiter, confirmPassword, setSession, publicUser, JWT_SECRET });
registerPasskeyRoutes(app, { User, auth, authLimiter, confirmPassword, setSession, publicUser, loginDenied, frontendUrl: FRONTEND_URL, origins: CORS_ORIGINS });

app.get("/api/auth/admin-reauth", auth, adminRoleOnly, asyncHandler(async (req, res) => {
  const until = req.authSession?.adminVerifiedUntil;
  const user = await User.findById(req.user._id).select("+passwordHash +googleId");
  res.json({ verified: Boolean(until) && new Date(until) > new Date(), hasPassword: Boolean(user?.passwordHash), hasGoogle: Boolean(user?.googleId) && googleOAuthConfigured });
}));
// Google: o app abre o Google (prompt=login, max_age=0) e o callback marca esta sessão como confirmada. O vínculo é um estado de uso
// único guardado na própria sessão no servidor (o cookie do app não viaja até o domínio da API, então não dá para usar cookie aqui).
app.post("/api/auth/admin-reauth/google", authLimiter, auth, adminRoleOnly, asyncHandler(async (req, res) => {
  if (!googleOAuthConfigured) return res.status(503).json({ message: "O login com Google ainda não está configurado." });
  const user = await User.findById(req.user._id).select("googleId email");
  if (!user?.googleId) return res.status(400).json({ code: "ADMIN_REAUTH_NO_GOOGLE", message: "Esta conta não está ligada ao Google." });
  const state = "adm_" + crypto.randomBytes(32).toString("base64url");
  await Session.updateOne({ _id: req.authSession._id }, { $set: { adminGoogleStateHash: hashResetToken(state), adminGoogleStateUntil: new Date(Date.now() + 10 * 60000) } });
  const query = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: GOOGLE_REDIRECT_URI, response_type: "code", scope: "openid email", state, prompt: "login", max_age: "0", login_hint: user.email });
  res.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + query });
}));
async function finishAdminGoogleConfirmation(req, res, state) {
  const back = (params) => res.redirect(FRONTEND_URL + "/admin#" + new URLSearchParams(params));
  try {
    const session = await Session.findOneAndUpdate({ adminGoogleStateHash: hashResetToken(state), adminGoogleStateUntil: { $gt: new Date() }, expiresAt: { $gt: new Date() } }, { $unset: { adminGoogleStateHash: 1, adminGoogleStateUntil: 1 } });
    if (!session || !req.query?.code || !googleOAuthConfigured || !googleOAuthClient) throw new InputError("A confirmação pelo Google expirou. Tente novamente.");
    const tokens = await googleOAuthClient.getToken({ code: req.query.code, redirect_uri: GOOGLE_REDIRECT_URI });
    if (!tokens.tokens.id_token) throw new InputError("Não foi possível confirmar sua conta Google.");
    const ticket = await googleOAuthClient.verifyIdToken({ idToken: tokens.tokens.id_token, audience: GOOGLE_CLIENT_ID });
    const user = await User.findById(session.userId).select("+googleId");
    if (!user || !canAccessAdmin(effectiveRole(user, ADMIN_EMAILS))) throw new InputError("Acesso administrativo não autorizado.");
    if (user.mfaEnabled && !session.mfaVerified) throw new InputError("Confirme o segundo fator para continuar.");
    const failure = googleConfirmationFailure(ticket.getPayload(), user);
    if (failure) throw new InputError(failure);
    await Session.updateOne({ _id: session._id }, { $set: { adminVerifiedUntil: new Date(Date.now() + ADMIN_REAUTH_MS) } });
    return back({ admin_confirm: "ok" });
  } catch (error) {
    return back({ admin_confirm_error: error instanceof InputError ? error.message : "Não foi possível confirmar pelo Google. Tente novamente." });
  }
}
// Confirma de novo a senha de quem já está com a sessão aberta. Mesma regra do login: 5 erros bloqueiam por 15 minutos.
async function confirmPassword(user, password) {
  if (user.loginLockedUntil && user.loginLockedUntil > new Date()) return "locked";
  const valid = typeof password === "string" && password.length <= 128 && await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    user.failedLoginAttempts = Number(user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= 5) { user.loginLockedUntil = new Date(Date.now() + 15 * 60 * 1000); user.failedLoginAttempts = 0; }
    await user.save();
    return "invalid";
  }
  if (user.failedLoginAttempts) { user.failedLoginAttempts = 0; await user.save(); }
  return "ok";
}
app.post("/api/auth/admin-reauth", authLimiter, auth, adminRoleOnly, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+passwordHash +failedLoginAttempts +loginLockedUntil");
  if (!user?.passwordHash) return res.status(400).json({ code: "ADMIN_REAUTH_NO_PASSWORD", message: "Esta conta não tem senha. Confirme pelo Google ou crie uma senha em Configurações → Segurança (“Criar senha”)." });
  const check = await confirmPassword(user, req.body?.password);
  if (check === "locked") return res.status(429).json({ message: "Acesso temporariamente bloqueado. Tente novamente em 15 minutos." });
  if (check !== "ok") return res.status(403).json({ code: "ADMIN_REAUTH_INVALID", message: "Senha incorreta." });
  await Session.updateOne({ _id: req.authSession._id }, { $set: { adminVerifiedUntil: new Date(Date.now() + ADMIN_REAUTH_MS) } });
  res.json({ verified: true });
}));
app.get("/api/me", auth, asyncHandler(async (req, res) => { await renewSession(req, res); await ensurePublicId(req.user); res.json({ user: publicUser(req.user, req.authSession?.mfaVerified) }); }));

app.patch("/api/me/tour", auth, asyncHandler(async (req, res) => {
  const seen = req.body?.seen !== false;
  const user = await User.findByIdAndUpdate(req.user._id, seen ? { tourSeenAt: new Date() } : { $unset: { tourSeenAt: 1 } }, { new: true });
  res.json({ user: publicUser(user, req.authSession?.mfaVerified) });
}));

app.patch("/api/me/profile", auth, async (req, res) => {
  try {
    const name = requiredText(req.body?.name ?? req.user.name, "Nome", 80);
    // Sem o campo da foto, a foto fica como está; vazio remove.
    const profilePhoto = req.body?.profilePhoto === undefined ? String(req.user.profilePhoto || "") : req.body.profilePhoto ?? "";
    if (profilePhoto !== "" && !isProfilePhoto(profilePhoto)) {
      return res.status(400).json({ message: "A foto de perfil não é válida ou ficou muito grande." });
    }
    const user = await User.findByIdAndUpdate(req.user._id, { name, profilePhoto }, { new: true, runValidators: true }).select("name email profilePhoto");
    await Transaction.updateMany({ createdBy: user._id }, { responsibleName: name.split(/\s+/)[0] });
    res.json({ user: publicUser(user), message: "Perfil atualizado." });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Erro ao salvar o perfil." });
  }
});

// Conta criada pelo Google nunca teve senha: a tela vira "Criar senha" e pede só a nova. Quem já tem senha precisa da atual para trocar.
// Exportação dos próprios dados (só o espaço individual da pessoa, nunca os do parceiro). Vale também com o teste vencido.
app.get("/api/me/export", auth, asyncHandler(async (req, res) => {
  const space = await Space.findOne({ type: "individual", ownerId: req.user._id }).lean();
  const mine = { spaceId: space?._id };
  const [accounts, transactions, purchasePlans, categoryLimits, cards] = space
    ? await Promise.all([Account.find(mine).lean(), Transaction.find(mine).sort({ date: -1, createdAt: -1 }).lean(), PurchasePlan.find(mine).lean(), CategoryLimit.find(mine).lean(), Card.find(mine).lean()])
    : [[], [], [], [], []];
  res.json({ exportedAt: new Date().toISOString(), space: "individual", accounts, transactions, cards, purchasePlans, categoryLimits, protectedAmount: Number(space?.reserve || 0) });
}));
app.get("/api/me/password-status", auth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+passwordHash");
  res.json({ hasPassword: Boolean(user?.passwordHash) });
}));
app.patch("/api/me/password", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("+passwordHash +failedLoginAttempts +loginLockedUntil");
    if (!user) return res.status(400).json({ message: "A senha atual está incorreta." });
    const creating = !user.passwordHash;
    // A atual não passa pela regra de força: senha antiga e curta precisa poder ser trocada.
    const currentPassword = creating ? "" : req.body?.currentPassword;
    if (!creating && (typeof currentPassword !== "string" || !currentPassword)) throw new InputError("A senha atual é obrigatória.");
    const newPassword = validatePassword(req.body?.newPassword, "A nova senha");
    if (!creating) {
      if (currentPassword === newPassword) return res.status(400).json({ message: "A nova senha deve ser diferente da atual." });
      const check = await confirmPassword(user, currentPassword);
      if (check === "locked") return res.status(429).json({ message: "Muitas tentativas. Tente novamente em 15 minutos." });
      if (check !== "ok") return res.status(400).json({ message: "A senha atual está incorreta." });
    }
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordChangedAt = new Date();
    user.passwordVersion = Number(user.passwordVersion || 0) + 1;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();
    res.json({ ok: true, message: creating ? "Senha criada. Entre novamente." : "Senha alterada. Entre novamente." });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Erro ao alterar senha." });
  }
});

const deleteAccount = userId => deleteUserData({User,Space,Member,Account,Card,Transaction,PurchasePlan,CategoryLimit,Invite,DebtPlan,AuditLog,BackupSnapshot,MerchantCategoryMap,Subscription,CouponUsage,SupportTicket,AdminNote,AdminAudit,Session,AssistantLog,AssistantUsage,AssistantKey,AssistantKeyLog,TransferRequest},userId);
// Sessão aberta não basta para apagar tudo: quem tem senha confirma a senha aqui no servidor; conta só do Google precisa ter entrado há pouco.
const DELETE_RECENT_LOGIN_MS = 15 * 60000;
async function recusaParaApagar(req, { naoApagou, acao }) {
  const user = await User.findById(req.user._id).select("+passwordHash +failedLoginAttempts +loginLockedUntil");
  if (!user) return [401, { message: "Sessão inválida. Entre novamente." }];
  if (!user.passwordHash) {
    return Date.now() - new Date(req.authSession?.createdAt || 0).getTime() < DELETE_RECENT_LOGIN_MS ? null : [403, { code: "DELETE_NEEDS_RECENT_LOGIN", message: `Por segurança, saia, entre de novo com o Google e ${acao} em até 15 minutos.` }];
  }
  const check = await confirmPassword(user, req.body?.password);
  if (check === "locked") return [429, { message: "Muitas senhas erradas. Tente novamente em 15 minutos." }];
  return check === "ok" ? null : [403, { code: "DELETE_PASSWORD_INVALID", message: `Senha incorreta. ${naoApagou}` }];
}
app.delete("/api/me", authLimiter, auth, asyncHandler(async (req,res) => {
  if(ADMIN_EMAILS.has(String(req.user.email).toLowerCase()))return res.status(403).json({message:"O administrador principal não pode excluir a própria conta."});
  const recusa = await recusaParaApagar(req, { naoApagou: "Sua conta não foi apagada.", acao: "apague a conta" });
  if (recusa) return res.status(recusa[0]).json(recusa[1]);
  await deleteAccount(req.user._id);
  res.clearCookie(SESSION_COOKIE,sessionOptions);
  res.json({ok:true});
}));

app.get("/api/spaces", auth, asyncHandler(async (req, res) => {
  const memberships = await Member.find({ userId: req.user._id }).populate("spaceId");
  res.json({ spaces: await Promise.all(memberships.filter((item) => item.spaceId).map(serializeSpaceForUser)) });
}));

app.patch("/api/spaces/:spaceId/settings", auth, async (req, res) => {
  try {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
    const reserve = plainNumber(req.body?.reserve);
    if (!Number.isFinite(reserve) || reserve < 0 || reserve > 1000000000000) {
      return res.status(400).json({ message: "Informe uma reserva válida." });
    }
    const requested = await Space.findById(req.params.spaceId);
    if (!requested) return res.status(404).json({ message: "Espaço não encontrado." });
    const target = requested.type === "couple" ? await Space.findOne({ type: "individual", ownerId: req.user._id }) : requested;
    if (!target) return res.status(404).json({ message: "Espaço individual não encontrado." });
    const before = target.toObject();
    target.reserve = reserve;
    target.reserveConfigured = true;
    await target.save();
    await recordAudit({ spaceId: target._id, user: req.user, action: "settings", entityType: "space", entityId: target._id, summary: "Proteção financeira individual atualizada", before, after: target });
    const membership = await Member.findOne({ userId: req.user._id, spaceId: requested._id });
    res.json({ space: await serializeSpaceForUser({ spaceId: requested, role: membership.role }) });
  } catch (error) {
    res.status(500).json({ message: "Erro ao salvar configurações." });
  }
});

const featureAvailable = key => async (req,res,next) => {
  const flag=await FeatureFlag.findOne({key}).lean();
  if(flag && (!flag.active || flag.audience === "ADMINS" && req.user.role === "USER" || flag.audience === "PREMIUM" && req.user.planCode !== "PREMIUM" || flag.audience === "TEST_GROUP" && req.user.trialStatus !== "ACTIVE"))return res.status(403).json({message:"Este recurso está desativado ou indisponível para sua conta."});
  next();
};
app.use(["/api/spaces/:spaceId/purchase-plans","/api/spaces/:spaceId/category-limits"],auth,featureAvailable("planejamento"),exigirPlano("planejamento"));
app.use(["/api/spaces/:spaceId/debt-plan","/api/spaces/:spaceId/debts"],auth,featureAvailable("planejamento"),exigirPlano("planejamento"));
app.post("/api/spaces/couple", auth, featureAvailable("modo_casal"), async (req, res) => {
  try {
    const partnerName = optionalText(req.body?.partnerName, "Parceiro(a)", 80);
    const existingOwnedCouple = await Space.findOne({ ownerId: req.user._id, type: "couple" }).sort({ createdAt: 1 });
    if (existingOwnedCouple) {
      const memberCount = await Member.countDocuments({ spaceId: existingOwnedCouple._id });
      const invite = memberCount > 1 ? null : await createInviteForSpace(existingOwnedCouple._id, req.user._id);
      return res.json({ space: { ...existingOwnedCouple.toObject(), memberCount }, invite });
    }

    const memberships = await Member.find({ userId: req.user._id }).populate("spaceId");
    if (memberships.some((item) => item.spaceId?.type === "couple")) {
      return res.status(409).json({ message: "Você já participa de um espaço de casal." });
    }

    const space = await Space.create({ name: `${req.user.name} & ${partnerName}`, type: "couple", ownerId: req.user._id });
    await Member.create({ spaceId: space._id, userId: req.user._id, role: "owner" });
    await Account.create({ spaceId: space._id, name: "Conta conjunta", ownerName: "Casal", balance: 0 });
    const invite = await createInviteForSpace(space._id, req.user._id);
    res.status(201).json({ space: { ...space.toObject(), memberCount: 1 }, invite });
  } catch (error) {
    if (error instanceof InputError) return res.status(400).json({ message: error.message });
    res.status(500).json({ message: "Erro ao criar espaço casal." });
  }
});

app.get("/api/invites/:code", inviteLimiter, async (req, res) => {
  try {
    const invite = await Invite.findOne({ code: req.params.code }).populate("spaceId").populate("createdBy", "name");
    if (!invite) return res.status(404).json({ message: "Convite não encontrado." });
    const memberCount = await Member.countDocuments({ spaceId: invite.spaceId._id });
    res.json({
      invite: {
        code: invite.code,
        used: Boolean(invite.usedAt),
        expired: invite.expiresAt < new Date(),
        expiresAt: invite.expiresAt,
        spaceName: invite.spaceId.name,
        ownerName: invite.createdBy?.name || "FinanFlow",
        memberCount,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Erro ao consultar convite." });
  }
});

app.post("/api/invites/:code/accept", inviteLimiter, auth, async (req, res) => {
  try {
    const invite = await Invite.findOne({ code: req.params.code }).populate("spaceId");
    if (!invite) return res.status(404).json({ message: "Convite não encontrado." });
    if (invite.usedAt) return res.status(410).json({ message: "Convite já utilizado." });
    if (invite.expiresAt < new Date()) return res.status(410).json({ message: "Convite expirado." });
    if (String(invite.createdBy) === String(req.user._id)) return res.status(400).json({ message: "Este convite deve ser aceito pela outra pessoa." });
    const currentMember = await Member.findOne({ spaceId: invite.spaceId._id, userId: req.user._id });
    if (!currentMember) {
      const memberships = await Member.find({ userId: req.user._id }).populate("spaceId");
      if (memberships.some((item) => item.spaceId?.type === "couple" && String(item.spaceId._id) !== String(invite.spaceId._id))) {
        return res.status(409).json({ message: "Você já participa de outro espaço de casal." });
      }
      const memberCount = await Member.countDocuments({ spaceId: invite.spaceId._id });
      if (memberCount >= 2) return res.status(409).json({ message: "Este espaço de casal já tem duas pessoas." });
    }
    const claimedInvite = await Invite.findOneAndUpdate(
      { _id: invite._id, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { new: true }
    );
    if (!claimedInvite) return res.status(410).json({ message: "Convite expirado ou já utilizado." });
    try {
      await Member.updateOne({ spaceId: invite.spaceId._id, userId: req.user._id }, { role: "member" }, { upsert: true });
    } catch (error) {
      await Invite.updateOne({ _id: claimedInvite._id }, { $unset: { usedAt: 1 } });
      throw error;
    }
    res.json({ space: invite.spaceId });
  } catch (error) {
    res.status(500).json({ message: "Erro ao aceitar convite." });
  }
});

app.delete("/api/spaces/:spaceId/members/me", auth, asyncHandler(async (req, res) => {
  const membership = await Member.findOne({ userId: req.user._id, spaceId: req.params.spaceId }).populate("spaceId");
  if (!membership?.spaceId || membership.spaceId.type !== "couple") return res.status(404).json({ message: "Espaço do casal não encontrado." });
  const space = membership.spaceId;
  await recordAudit({ spaceId: space._id, user: req.user, action: "settings", entityType: "space", entityId: space._id, summary: `${req.user.name.split(/\s+/)[0]} saiu do espaço do casal`, before: membership });
  // O vínculo do casal desfaz para os dois lados: ninguém fica preso no espaço antigo.
  await Promise.all([
    Member.deleteMany({ spaceId: space._id }),
    Invite.deleteMany({ spaceId: space._id }),
    Transaction.deleteMany({ spaceId: space._id }),
    Account.deleteMany({ spaceId: space._id }),
    Card.deleteMany({ spaceId: space._id }),
    PurchasePlan.deleteMany({ spaceId: space._id }),
    CategoryLimit.deleteMany({ spaceId: space._id }),
    Space.deleteOne({ _id: space._id }),
  ]);
  res.json({ ok: true });
}));

app.get("/api/spaces/:spaceId/accounts", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  if (viewIds.length === 1 && String(viewIds[0]) === String(req.params.spaceId)) {
    if (await multiAccountOn(req.user)) return res.json({ accounts: await ensureBaseAccounts(req.params.spaceId, req.user.name) });
    return res.json({ accounts: [await ensurePrimaryAccount(req.params.spaceId, req.user.name)] });
  }
  const individualSpaces = await Space.find({ _id: { $in: viewIds } }).select("_id ownerId").lean();
  const accounts = await Account.find({ spaceId: { $in: viewIds } }).lean();
  const ownerBySpace = new Map(individualSpaces.map((space) => [String(space._id), String(space.ownerId)]));
  accounts.sort((a, b) => Number(ownerBySpace.get(String(b.spaceId)) === String(req.user._id)) - Number(ownerBySpace.get(String(a.spaceId)) === String(req.user._id)));
  res.json({ accounts });
}));

app.post("/api/spaces/:spaceId/accounts", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (await multiAccountOn(req.user)) {
    const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
    const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
    // Plano gratuito: uma conta. Conta arquivada também conta; quem já tem mais de uma continua com todas e pode reativá-las.
    if (accounts.length && !recursoLiberado(req.user, "multiconta")) return res.status(403).json(recusaDePlano("multiconta"));
    const input = parseAccountInput(req.body, req.user);
    assertCanCreate(accounts, input.name);
    const created = await Account.create({ ...input, spaceId: writeSpaceId, userCreated: true, isPrimary: !accounts.some((item) => !item.archived && item.isPrimary) });
    await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "create", entityType: "account", entityId: created._id, summary: `Conta criada: ${created.name}`, after: created });
    return res.status(201).json({ account: created });
  }
  const account = await ensurePrimaryAccount(req.params.spaceId, req.user.name);
  res.status(409).json({ message: "Este espaço já possui uma conta principal automática.", account });
}));

app.put("/api/spaces/:spaceId/accounts/:accountId", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  if (await multiAccountOn(req.user)) {
    const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
    const current = accounts.find((item) => String(item._id) === String(req.params.accountId));
    if (!current) return res.status(404).json({ message: "Conta não encontrada." });
    const patch = parseAccountInput(req.body, req.user, { partial: true });
    assertCanUpdate({ account: current, patch, accounts });
    const before = current.toObject();
    const updated = await Account.findOneAndUpdate({ _id: current._id, spaceId: writeSpaceId }, { $set: patch }, { new: true, runValidators: true });
    if (!updated) return res.status(404).json({ message: "Conta não encontrada." });
    const verb = patch.archived === true ? "arquivada" : patch.archived === false ? "reativada" : "atualizada";
    await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "update", entityType: "account", entityId: updated._id, summary: `Conta ${verb}: ${updated.name}`, before, after: updated });
    return res.json({ account: updated });
  }
  const primary = await ensurePrimaryAccount(writeSpaceId, req.user.name);
  if (String(primary._id) !== String(req.params.accountId)) return res.status(404).json({ message: "Conta principal não encontrada." });
  const space = await Space.findById(writeSpaceId);
  const account = await Account.findOneAndUpdate(
    { _id: primary._id, spaceId: writeSpaceId },
    {
      name: space?.type === "couple" ? "Conta conjunta" : "Conta principal",
      ownerName: optionalText(req.body?.ownerName, req.user.name, 80),
      balance: moneyValue(req.body?.balance ?? 0, { label: "Saldo" }),
    },
    { new: true, runValidators: true }
  );
  if (!account) return res.status(404).json({ message: "Conta não encontrada." });
  await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "update", entityType: "account", entityId: account._id, summary: "Saldo inicial atualizado", before: primary, after: account });
  res.json({ account });
}));

app.delete("/api/spaces/:spaceId/accounts/:accountId", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (await multiAccountOn(req.user)) {
    const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
    const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
    const target = accounts.find((item) => String(item._id) === String(req.params.accountId));
    if (!target) return res.status(404).json({ message: "Conta não encontrada." });
    const transactions = await Transaction.find({ spaceId: writeSpaceId, $or: [{ accountId: target._id }, { toAccountId: target._id }] }).lean();
    assertCanDelete({ account: target, accounts, confirmName: req.body?.confirmName, transactionCount: transactions.length });
    const { summary, before } = accountDeleteAudit({ account: target.toObject(), transactions });
    // A cópia vai para a auditoria ANTES de apagar qualquer coisa.
    await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "delete", entityType: "account", entityId: target._id, summary, before });
    await Account.deleteOne({ _id: target._id, spaceId: writeSpaceId });
    return res.json({ ok: true, removedTransactions: 0 });
  }
  const account = await ensurePrimaryAccount(req.params.spaceId, req.user.name);
  if (String(account._id) !== String(req.params.accountId)) return res.status(404).json({ message: "Conta não encontrada." });
  res.status(409).json({ message: "A conta principal automática não pode ser excluída." });
}));

// Gerenciar contas: definir a principal (só troca a marca; nada é apagado).
app.post("/api/spaces/:spaceId/accounts/:accountId/primary", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (!(await multiAccountOn(req.user))) return res.status(409).json({ message: "O recurso de várias contas está desativado." });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
  const target = accounts.find((item) => String(item._id) === String(req.params.accountId));
  if (!target) return res.status(404).json({ message: "Conta não encontrada." });
  if (target.archived) return res.status(409).json({ message: "Reative a conta antes de torná-la a principal." });
  await Account.updateMany({ spaceId: writeSpaceId, _id: { $ne: target._id } }, { $set: { isPrimary: false } });
  const updated = await Account.findOneAndUpdate({ _id: target._id, spaceId: writeSpaceId }, { $set: { isPrimary: true } }, { new: true });
  await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "update", entityType: "account", entityId: updated._id, summary: `Conta principal agora é: ${updated.name}`, after: updated });
  res.json({ account: updated, accounts: await Account.find({ spaceId: writeSpaceId }).sort({ createdAt: 1 }) });
}));

// Gerenciar contas: mesclar origem → destino. `dryRun` só conta o que vai mover (para a confirmação).
app.post("/api/spaces/:spaceId/accounts/merge", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (!(await multiAccountOn(req.user))) return res.status(409).json({ message: "O recurso de várias contas está desativado." });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
  const from = accounts.find((item) => String(item._id) === String(req.body?.fromAccountId));
  const to = accounts.find((item) => String(item._id) === String(req.body?.toAccountId));
  if (!from || !to) return res.status(404).json({ message: "Conta não encontrada neste espaço." });
  assertCanMerge({ from, to, accounts });
  const asSource = await Transaction.countDocuments({ spaceId: writeSpaceId, accountId: from._id });
  const asTarget = await Transaction.countDocuments({ spaceId: writeSpaceId, toAccountId: from._id });
  const between = await Transaction.countDocuments({ spaceId: writeSpaceId, type: "transferencia", $or: [{ accountId: from._id, toAccountId: to._id }, { accountId: to._id, toAccountId: from._id }] });
  const moved = await Transaction.countDocuments({ spaceId: writeSpaceId, $or: [{ accountId: from._id }, { toAccountId: from._id }] });
  const summary = { fromName: from.name, toName: to.name, transactions: moved, asSource, asTarget, transfersBetween: between, fromBalance: from.balance, toBalance: to.balance, resultBalance: Math.round((Number(from.balance || 0) + Number(to.balance || 0)) * 100) / 100 };
  if (req.body?.dryRun === true) return res.json({ preview: summary });
  const deleteOrigin = req.body?.deleteOrigin !== false;
  const useOriginName = req.body?.useOriginName === true;
  const fromSnapshot = from.toObject(), toSnapshot = to.toObject();
  let result;
  await mongoose.connection.transaction(async (session) => {
    await Transaction.updateMany({ spaceId: writeSpaceId, accountId: from._id }, { $set: { accountId: to._id } }, { session });
    await Transaction.updateMany({ spaceId: writeSpaceId, toAccountId: from._id }, { $set: { toAccountId: to._id } }, { session });
    const left = await Transaction.countDocuments({ spaceId: writeSpaceId, $or: [{ accountId: from._id }, { toAccountId: from._id }] }).session(session);
    if (left) throw new Error("A mesclagem não moveu todos os lançamentos.");
    const patch = { balance: summary.resultBalance };
    if (from.isPrimary) patch.isPrimary = true;
    if (deleteOrigin) await Account.deleteOne({ _id: from._id, spaceId: writeSpaceId }, { session });
    else await Account.updateOne({ _id: from._id, spaceId: writeSpaceId }, { $set: { balance: 0, archived: true, isPrimary: false } }, { session });
    if (useOriginName) patch.name = from.name;
    result = await Account.findOneAndUpdate({ _id: to._id, spaceId: writeSpaceId }, { $set: patch }, { new: true, session, runValidators: true });
  });
  await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "update", entityType: "account", entityId: to._id, summary: `Contas mescladas: ${from.name} → ${result.name} (${moved} lançamento${moved === 1 ? "" : "s"})`.slice(0, 180), before: { from: fromSnapshot, to: toSnapshot }, after: result });
  res.json({ account: result, moved, deletedOrigin: deleteOrigin });
}));

// Multiconta: contas excluídas recentemente (cópias da auditoria que ainda não foram restauradas).
app.get("/api/spaces/:spaceId/accounts/deleted", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (!(await multiAccountOn(req.user))) return res.json({ deleted: [] });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const deleted = await AuditLog.aggregate([
    { $match: { spaceId: new mongoose.Types.ObjectId(String(writeSpaceId)), userId: new mongoose.Types.ObjectId(String(req.user._id)), action: "delete", entityType: "account", restoredAt: { $exists: false } } },
    { $sort: { createdAt: -1 } },
    { $limit: 10 },
    { $project: { _id: 1, createdAt: 1, name: "$before.account.name", balance: "$before.account.balance", archived: "$before.account.archived", transactionCount: { $size: { $ifNull: ["$before.transactions", []] } } } },
  ]);
  res.json({ deleted });
}));

// Multiconta: restaura uma conta excluída (e os lançamentos dela) a partir da cópia da auditoria.
app.post("/api/spaces/:spaceId/accounts/restore/:auditId", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  if (!(await multiAccountOn(req.user))) return res.status(409).json({ message: "O recurso de várias contas está desativado." });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const audit = await AuditLog.findOne({ _id: req.params.auditId, spaceId: writeSpaceId, userId: req.user._id, action: "delete", entityType: "account", restoredAt: { $exists: false } }).lean();
  if (!audit) return res.status(404).json({ message: "Esta conta não está mais disponível para restauração." });
  const accounts = await ensureBaseAccounts(writeSpaceId, req.user.name);
  const snapshot = audit.before;
  const ids = (Array.isArray(snapshot?.transactions) ? snapshot.transactions : []).map((item) => item?._id).filter(Boolean);
  const existingTransactionIds = new Set((await Transaction.find({ _id: { $in: ids } }).select("_id").lean()).map((item) => String(item._id)));
  const plan = planAccountRestore({ snapshot, accounts, writeSpaceId, existingTransactionIds });
  const account = plan.resume ? accounts.find((item) => String(item._id) === String(snapshot.account._id)) : await Account.create(plan.accountDoc);
  if (plan.transactionDocs.length) await Transaction.insertMany(plan.transactionDocs);
  await AuditLog.updateOne({ _id: audit._id }, { $set: { restoredAt: new Date() } });
  const count = plan.transactionDocs.length;
  await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "restore", entityType: "account", entityId: account._id, summary: `Conta restaurada: ${account.name} (${count} lançamento${count === 1 ? "" : "s"})`, after: account });
  res.json({ account, restoredTransactions: count, renamed: plan.renamed });
}));

app.get("/api/spaces/:spaceId/transactions", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  await Promise.all(viewIds.map((spaceId) => extendRecurringTransactions(spaceId)));
  await cartoes.confirmarCompras(viewIds);
  const rows = await Transaction.find({ spaceId: { $in: viewIds } }).sort({ date: -1, createdAt: -1 });
  res.json({ transactions: rows.map((row) => transactionForViewer(row, req.user._id)) });
}));

// Dados da planilha de Relatórios (meses de "de" a "ate", AAAA-MM): a exportação passa pelo servidor para a trava do plano valer de verdade.
app.get("/api/spaces/:spaceId/report-export", auth, exigirPlano("relatorios"), asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const { de, ate } = req.query;
  if (![de, ate].every((mes) => typeof mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) || de > ate) throw new InputError("Período inválido.");
  const viewIds = await spaceViewIds(req.params.spaceId);
  const itens = await Transaction.find({ spaceId: { $in: viewIds }, date: { $gte: `${de}-01`, $lte: `${ate}-31` } }).sort({ date: -1, createdAt: -1 }).select("date type description category responsibleName status fundingSource amount").lean();
  res.json({ itens });
}));

app.get("/api/spaces/:spaceId/purchase-plans", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  res.json({ plans: await PurchasePlan.find({ spaceId: { $in: viewIds } }).sort({ createdAt: 1 }) });
}));

app.post("/api/spaces/:spaceId/purchase-plans", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const item = typeof req.body?.item === "string" ? req.body.item.trim() : "";
  const total = plainNumber(req.body?.total);
  const monthlyLimit = plainNumber(req.body?.monthlyLimit);
  if (!item || item.length > 120) return res.status(400).json({ message: "Informe o produto com até 120 caracteres." });
  if (!Number.isFinite(total) || total <= 0 || total > 1000000000000) return res.status(400).json({ message: "Informe um valor total válido." });
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0 || monthlyLimit > 1000000000000) return res.status(400).json({ message: "Informe quanto pode guardar por mês." });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const plan = await PurchasePlan.create({ spaceId: writeSpaceId, item, total, monthlyLimit, createdBy: req.user._id, responsibleName: req.user.name });
  res.status(201).json({ plan });
}));

app.delete("/api/spaces/:spaceId/purchase-plans/:planId", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const plan = await PurchasePlan.findOne({ _id: req.params.planId, spaceId: { $in: viewIds } });
  if (!plan) return res.status(404).json({ message: "Planejamento não encontrado." });
  if (String(plan.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou este planejamento pode excluí-lo." });
  await plan.deleteOne();
  res.json({ ok: true });
}));

app.get("/api/spaces/:spaceId/category-limits", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  res.json({ limits: await CategoryLimit.find({ spaceId: { $in: viewIds } }).sort({ category: 1 }) });
}));

// Define (ou troca) o limite mensal de uma categoria. Um limite por categoria em cada espaço.
app.put("/api/spaces/:spaceId/category-limits", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const category = requiredText(req.body?.category, "Categoria", 50);
  const limit = moneyValue(req.body?.limit, { label: "Limite", min: 0.01 });
  const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
  const item = await CategoryLimit.findOneAndUpdate(
    { spaceId: writeSpaceId, category },
    { $set: { limit }, $setOnInsert: { createdBy: req.user._id } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ limit: item });
}));

app.delete("/api/spaces/:spaceId/category-limits/:category", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  await CategoryLimit.deleteMany({ spaceId: { $in: viewIds }, category: String(req.params.category || "").slice(0, 50) });
  res.json({ ok: true });
}));

function normalizeMerchantName(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}

app.get("/api/merchant-category-map", auth, asyncHandler(async (req, res) => {
  const items = await MerchantCategoryMap.find({ userId: req.user._id }).sort({ usageCount: -1 }).limit(300).lean();
  res.json({ items: items.map((item) => ({ normalizedName: item.normalizedName, category: item.category })) });
}));

app.post("/api/merchant-category-map", auth, asyncHandler(async (req, res) => {
  const displayName = requiredText(req.body?.displayName, "Estabelecimento", 160);
  const normalizedName = normalizeMerchantName(displayName);
  const category = requiredText(req.body?.category, "Categoria", 50);
  if (normalizedName.length < 2) return res.status(400).json({ message: "Estabelecimento inválido." });
  const item = await MerchantCategoryMap.findOneAndUpdate(
    { userId: req.user._id, normalizedName },
    { $set: { displayName, category }, $inc: { usageCount: 1 } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ item });
}));

app.post("/api/spaces/:spaceId/transactions", auth, async (req, res) => {
  try {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
    if (req.body?.type === "meta" && !recursoLiberado(req.user, "planejamento")) return res.status(403).json(recusaDePlano("planejamento"));
    // Compra no cartão fica no espaço do cartão (no casal pode ser o do parceiro) e não toca em conta nenhuma.
    const card = await cartoes.paraCompra(req.body?.cardId, await spaceViewIds(req.params.spaceId));
    const writeSpaceId = card ? card.spaceId : await userWriteSpaceId(req.params.spaceId, req.user._id);
    const requestId = optionalText(req.body?.requestId, "", 80);
    if (requestId) {
      const duplicate = await Transaction.findOne({ spaceId: writeSpaceId, requestId });
      if (duplicate) return res.json({ transaction: duplicate, transactions: [duplicate], duplicate: true });
    }
    const accountId = card ? undefined : await normalizeAccountIdForSpace(req.body?.accountId, writeSpaceId, req.user.name, { multi: await multiAccountOn(req.user) });
    const input = card ? cartoes.camposDaCompra(transactionInput(req.body, undefined, req.user), card) : transactionInput(req.body, accountId, req.user);
    const statusDe = (date, index) => (card ? cartoes.situacao(date, index) : index === 0 ? input.status : "pendente");
    const recurrence = req.body?.recurrence === "monthly" ? "monthly" : "none";
    const installmentCount = Math.max(1, Math.min(120, Math.trunc(Number(req.body?.installmentCount || 1))));
    if (recurrence === "monthly" && installmentCount > 1) return res.status(400).json({ message: "Escolha conta fixa mensal ou parcelamento, não os dois." });
    const seriesId = recurrence === "monthly" || installmentCount > 1 ? crypto.randomUUID() : undefined;
    const documents = [];
    if (recurrence === "monthly") {
      for (const [index, date] of monthlyDates(input.date).entries()) {
        documents.push({ ...input, spaceId: writeSpaceId, date, status: statusDe(date, index), seriesId, recurrence });
      }
    } else if (installmentCount > 1) {
      const totalAmount = Number((input.amount * installmentCount).toFixed(2));
      if (totalAmount > 1000000000000) return res.status(400).json({ message: "O valor total do parcelamento ultrapassa o limite permitido." });
      const installmentAmounts = repeatInstallmentAmount(input.amount, installmentCount);
      for (const [index, date] of installmentDates(input.date, installmentCount).entries()) {
        documents.push({ ...input, spaceId: writeSpaceId, amount: installmentAmounts[index], date, status: statusDe(date, index), seriesId, recurrence: "none", installmentNumber: index + 1, installmentCount, totalAmount });
      }
    } else {
      documents.push({ ...input, spaceId: writeSpaceId, recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: input.amount });
    }
    if (requestId) documents[0].requestId = requestId;
    const transactions = await Transaction.insertMany(documents);
    await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "create", entityType: "transaction", entityId: transactions[0]._id, summary: `Lançamento criado: ${input.description}`, after: transactions });
    res.status(201).json({ transaction: transactions[0], transactions });
  } catch (error) {
    if (error?.code === 11000 && req.body?.requestId) {
      const viewIds = await spaceViewIds(req.params.spaceId);
      const duplicate = await Transaction.findOne({ spaceId: { $in: viewIds }, requestId: req.body.requestId, createdBy: req.user._id });
      if (duplicate) return res.json({ transaction: duplicate, transactions: [duplicate], duplicate: true });
    }
    const invalidInput = error.status === 400 || error.name === "ValidationError";
    res.status(invalidInput ? 400 : 500).json({ message: invalidInput ? error.message : "Erro ao criar lançamento." });
  }
});

app.post("/api/spaces/:spaceId/transactions/:transactionId/cancel-recurrence", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const selected = await Transaction.findOne({ _id: req.params.transactionId, spaceId: { $in: viewIds } });
  if (!selected) return res.status(404).json({ message: "Lançamento não encontrado." });
  if (String(selected.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou o lançamento pode cancelar a recorrência." });
  if (selected.recurrence !== "monthly" || !selected.seriesId) return res.status(400).json({ message: "Este lançamento não é uma conta fixa mensal." });
  // Remove só os meses ainda pendentes a partir deste; meses pagos e anteriores ficam intactos.
  const rows = await Transaction.find({ spaceId: selected.spaceId, seriesId: selected.seriesId });
  const toRemove = rows.filter((row) => row.status === "pendente" && row.date >= selected.date);
  await Transaction.deleteMany({ _id: { $in: toRemove.map((row) => row._id) } });
  await Transaction.updateMany({ spaceId: selected.spaceId, seriesId: selected.seriesId }, { $set: { recurrence: "none" } });
  await recordAudit({ spaceId: selected.spaceId, user: req.user, action: "delete", entityType: "transaction", entityId: selected._id, summary: `Lançamento excluído: ${selected.description} (recorrência cancelada)`.slice(0, 180), before: toRemove });
  res.json({ ok: true, removed: toRemove.length, kept: rows.length - toRemove.length });
}));

app.post("/api/spaces/:spaceId/transfers", auth, async (req, res) => {
  try {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
    if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para transferir entre contas." });
    const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
    const accounts = (await ensureBaseAccounts(writeSpaceId, req.user.name)).filter((account) => !account.archived);
    const from = accounts.find((account) => String(account._id) === String(req.body?.fromAccountId));
    const to = accounts.find((account) => String(account._id) === String(req.body?.toAccountId));
    if (!from || !to) return res.status(400).json({ message: "Escolha duas contas ativas." });
    if (String(from._id) === String(to._id)) return res.status(400).json({ message: "Origem e destino precisam ser contas diferentes." });
    const requestId = optionalText(req.body?.requestId, "", 80);
    if (requestId) {
      const duplicate = await Transaction.findOne({ spaceId: writeSpaceId, requestId });
      if (duplicate) return res.json({ transaction: duplicate, duplicate: true });
    }
    const amount = moneyValue(req.body?.amount, { label: "Valor", min: 0.01 });
    const date = isoDate(req.body?.date, "Data");
    const description = optionalText(req.body?.description, "", 160) || `Transferência: ${from.name} → ${to.name}`;
    const transaction = await Transaction.create({
      spaceId: writeSpaceId, accountId: from._id, toAccountId: to._id, type: "transferencia", description, amount, date,
      status: "pago", category: "Transferência", paymentMethod: "Transferência", notes: optionalText(req.body?.notes, "", 300),
      recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: amount, createdBy: req.user._id,
      responsibleName: optionalText(req.body?.responsibleName, req.user.name, 80), ...(requestId ? { requestId } : {}),
    });
    await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "create", entityType: "transaction", entityId: transaction._id, summary: `Transferência criada: ${from.name} → ${to.name}`, after: [transaction] });
    res.status(201).json({ transaction });
  } catch (error) {
    const invalidInput = error.status === 400 || error.name === "ValidationError";
    res.status(invalidInput ? 400 : 500).json({ message: invalidInput ? error.message : "Erro ao criar transferência." });
  }
});

// ---- Pedidos de transferência entre pessoas (Multiconta) ----
const MAX_PENDING_TRANSFERS = 20;
const brToday = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const firstName = (user) => String(user?.name || "Pessoa").trim().split(/\s+/)[0];
const maskedName = (user) => {
  const parts = String(user?.name || "Pessoa").trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

async function personalAccounts(userId) {
  const space = await Space.findOne({ type: "individual", ownerId: userId }).select("_id").lean();
  if (!space) return { space: null, accounts: [] };
  const accounts = await Account.find({ spaceId: space._id, archived: { $ne: true } });
  return { space, accounts };
}

function transferView(row, viewerId, names) {
  const mine = String(row.fromUserId) === String(viewerId);
  const other = names.get(String(mine ? row.toUserId : row.fromUserId));
  return {
    id: row._id, direction: mine ? "sent" : "received", status: row.status, amount: row.amount, note: row.note || "",
    createdAt: row.createdAt, respondedAt: row.respondedAt || null,
    counterpart: { name: other?.name ? maskedName(other) : "Pessoa", publicId: other?.publicId || null },
    ...(mine ? { fromAccountId: row.fromAccountId } : {}),
  };
}

app.get("/api/transfer-requests/lookup/:publicId", auth, transferLookupLimiter, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const publicId = String(req.params.publicId || "").trim().toUpperCase();
  if (!/^FF-[A-Z0-9]{8}$/.test(publicId)) return res.status(400).json({ message: "ID inválido. Use o formato FF-XXXXXXXX." });
  if (publicId === req.user.publicId) return res.status(400).json({ message: "Você não pode transferir para si mesmo." });
  const target = await User.findOne({ publicId }).select("name publicId");
  if (!target) return res.status(404).json({ message: "Nenhuma pessoa encontrada com esse ID." });
  res.json({ person: { name: maskedName(target), publicId: target.publicId } });
}));

app.get("/api/transfer-requests", auth, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const rows = await TransferRequest.find({ $or: [{ fromUserId: req.user._id }, { toUserId: req.user._id }] }).sort({ createdAt: -1 }).limit(200).lean();
  const ids = [...new Set(rows.flatMap((row) => [String(row.fromUserId), String(row.toUserId)]))];
  const users = await User.find({ _id: { $in: ids } }).select("name publicId").lean();
  const names = new Map(users.map((user) => [String(user._id), user]));
  const items = rows.map((row) => transferView(row, req.user._id, names));
  res.json({
    received: items.filter((item) => item.direction === "received"),
    sent: items.filter((item) => item.direction === "sent"),
    pendingReceived: items.filter((item) => item.direction === "received" && item.status === "pending").length,
  });
}));

app.post("/api/transfer-requests", auth, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const publicId = String(req.body?.toPublicId || "").trim().toUpperCase();
  if (!/^FF-[A-Z0-9]{8}$/.test(publicId)) return res.status(400).json({ message: "ID inválido. Use o formato FF-XXXXXXXX." });
  if (publicId === req.user.publicId) return res.status(400).json({ message: "Você não pode transferir para si mesmo." });
  const target = await User.findOne({ publicId }).select("_id name publicId");
  if (!target) return res.status(404).json({ message: "Nenhuma pessoa encontrada com esse ID." });
  if (String(target._id) === String(req.user._id)) return res.status(400).json({ message: "Você não pode transferir para si mesmo." });
  const amount = moneyValue(req.body?.amount, { label: "Valor", min: 0.01 });
  const note = optionalText(req.body?.note, "", 200);
  const { accounts } = await personalAccounts(req.user._id);
  const from = accounts.find((account) => String(account._id) === String(req.body?.fromAccountId));
  if (!from) return res.status(400).json({ message: "Escolha uma das suas contas ativas como origem." });
  const open = await TransferRequest.countDocuments({ fromUserId: req.user._id, status: "pending" });
  if (open >= MAX_PENDING_TRANSFERS) return res.status(429).json({ message: "Você já tem muitos pedidos pendentes. Aguarde respostas ou cancele alguns." });
  const request = await TransferRequest.create({ fromUserId: req.user._id, toUserId: target._id, fromAccountId: from._id, amount, note });
  await recordAudit({ spaceId: from.spaceId, user: req.user, action: "create", entityType: "transfer_request", entityId: request._id, summary: `Pedido de transferência enviado: R$ ${amount.toFixed(2)} para ${maskedName(target)}`, after: [request] });
  res.status(201).json({ request: transferView(request.toObject(), req.user._id, new Map([[String(target._id), target]])) });
}));

async function loadTransferFor(req, res, role) {
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(404).json({ message: "Pedido não encontrado." }); return null; }
  const row = await TransferRequest.findById(req.params.id);
  const field = role === "receiver" ? "toUserId" : "fromUserId";
  // Quem não participa do pedido recebe 404 (não revela que ele existe); o outro lado recebe 403.
  if (!row || (String(row.fromUserId) !== String(req.user._id) && String(row.toUserId) !== String(req.user._id))) { res.status(404).json({ message: "Pedido não encontrado." }); return null; }
  if (String(row[field]) !== String(req.user._id)) { res.status(403).json({ message: role === "receiver" ? "Só quem recebe o pedido pode responder." : "Só quem enviou o pedido pode cancelá-lo." }); return null; }
  return row;
}

app.post("/api/transfer-requests/:id/accept", auth, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const row = await loadTransferFor(req, res, "receiver");
  if (!row) return;
  if (row.status !== "pending") return res.status(409).json({ message: "Este pedido já foi respondido." });
  const receiver = await personalAccounts(req.user._id);
  if (!receiver.accounts.length) return res.status(400).json({ message: "Crie uma conta antes de aceitar." });
  const chosenId = req.body?.accountId;
  const toAccount = chosenId ? receiver.accounts.find((account) => String(account._id) === String(chosenId)) : receiver.accounts.find((account) => account.isPrimary) || receiver.accounts[0];
  if (!toAccount) return res.status(400).json({ message: "Escolha uma das suas contas ativas para receber." });
  const sender = await personalAccounts(row.fromUserId);
  if (!sender.space) return res.status(409).json({ message: "A conta de quem enviou não está mais disponível." });
  const fromAccount = sender.accounts.find((account) => String(account._id) === String(row.fromAccountId)) || sender.accounts.find((account) => account.isPrimary);
  if (!fromAccount) return res.status(409).json({ message: "A conta de origem de quem enviou não está mais disponível. Peça um novo pedido." });
  const [senderUser, receiverUser] = await Promise.all([User.findById(row.fromUserId).select("name"), User.findById(row.toUserId).select("name")]);
  const date = brToday();
  const base = { status: "pago", date, category: "Transferência", paymentMethod: "Transferência", recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: row.amount, amount: row.amount, transferRequestId: row._id, notes: row.note || "" };
  let done;
  await mongoose.connection.transaction(async (session) => {
    // Troca de estado condicional: só um aceite vence, mesmo com cliques/requisições simultâneas.
    done = await TransferRequest.findOneAndUpdate({ _id: row._id, status: "pending" }, { $set: { status: "accepted", respondedAt: new Date(), toAccountId: toAccount._id, fromAccountId: fromAccount._id } }, { new: true, session });
    if (!done) return;
    const [sent] = await Transaction.create([{ ...base, spaceId: sender.space._id, accountId: fromAccount._id, type: "transferencia_enviada", description: `Transferência para ${firstName(receiverUser)}`, createdBy: row.fromUserId, responsibleName: firstName(senderUser) }], { session });
    const [got] = await Transaction.create([{ ...base, spaceId: receiver.space._id, accountId: toAccount._id, type: "transferencia_recebida", description: `Transferência de ${firstName(senderUser)}`, createdBy: req.user._id, responsibleName: firstName(receiverUser) }], { session });
    done.senderTransactionId = sent._id; done.receiverTransactionId = got._id;
    await done.save({ session });
  });
  if (!done) return res.status(409).json({ message: "Este pedido já foi respondido." });
  await recordAudit({ spaceId: receiver.space._id, user: req.user, action: "update", entityType: "transfer_request", entityId: done._id, summary: `Transferência aceita: R$ ${done.amount.toFixed(2)} de ${maskedName(senderUser)}`, after: [done] });
  await recordAudit({ spaceId: sender.space._id, user: req.user, action: "update", entityType: "transfer_request", entityId: done._id, summary: `Transferência aceita por ${maskedName(receiverUser)}: R$ ${done.amount.toFixed(2)}`, after: [done] });
  res.json({ request: { id: done._id, status: done.status, amount: done.amount } });
}));

app.post("/api/transfer-requests/:id/decline", auth, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const row = await loadTransferFor(req, res, "receiver");
  if (!row) return;
  const done = await TransferRequest.findOneAndUpdate({ _id: row._id, status: "pending" }, { $set: { status: "declined", respondedAt: new Date() } }, { new: true });
  if (!done) return res.status(409).json({ message: "Este pedido já foi respondido." });
  const { space } = await personalAccounts(req.user._id);
  if (space) await recordAudit({ spaceId: space._id, user: req.user, action: "update", entityType: "transfer_request", entityId: done._id, summary: `Transferência recusada: R$ ${done.amount.toFixed(2)}`, after: [done] });
  res.json({ request: { id: done._id, status: done.status, amount: done.amount } });
}));

app.post("/api/transfer-requests/:id/cancel", auth, asyncHandler(async (req, res) => {
  if (!(await multiAccountOn(req.user))) return res.status(400).json({ message: "Ative as múltiplas contas para usar transferências entre pessoas." });
  const row = await loadTransferFor(req, res, "sender");
  if (!row) return;
  const done = await TransferRequest.findOneAndUpdate({ _id: row._id, status: "pending" }, { $set: { status: "canceled", respondedAt: new Date() } }, { new: true });
  if (!done) return res.status(409).json({ message: "Este pedido já foi respondido." });
  const { space } = await personalAccounts(req.user._id);
  if (space) await recordAudit({ spaceId: space._id, user: req.user, action: "update", entityType: "transfer_request", entityId: done._id, summary: `Pedido de transferência cancelado: R$ ${done.amount.toFixed(2)}`, after: [done] });
  res.json({ request: { id: done._id, status: done.status, amount: done.amount } });
}));

app.patch("/api/spaces/:spaceId/transactions/:transactionId/status", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const existing = await Transaction.findOne({ _id: req.params.transactionId, spaceId: { $in: viewIds } });
  if (!existing) return res.status(404).json({ message: "Lançamento não encontrado." });
  if (isPersonTransfer(existing.type)) return res.status(400).json({ message: "Transferências entre pessoas não mudam de status." });
  if (existing.cardId) return res.status(400).json({ message: "Lançamento de cartão não muda de status: pague a fatura em Contas → Cartões." });
  if (String(existing.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou o lançamento pode confirmar o pagamento." });
  const status = oneOf(req.body?.status, ["pendente", "pago"], "Status");
  const transaction = await Transaction.findByIdAndUpdate(existing._id, { $set: { status }, ...(status === "pago" ? { $unset: { reminderDate: 1 } } : {}) }, { new: true, runValidators: true });
  await recordAudit({ spaceId: existing.spaceId, user: req.user, action: "update", entityType: "transaction", entityId: transaction._id, summary: `${transaction.description}: ${status === "pago" ? transaction.type === "receita" ? "recebido" : "pago" : "pendente"}`, before: existing, after: transaction });
  res.json({ transaction });
}));

app.patch("/api/spaces/:spaceId/transactions/:transactionId/reminder", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const existing = await Transaction.findOne({ _id: req.params.transactionId, spaceId: { $in: viewIds } });
  if (!existing) return res.status(404).json({ message: "Lançamento não encontrado." });
  if (String(existing.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou o lançamento pode reagendar o lembrete." });
  if (existing.cardId) return res.status(400).json({ message: "Compra no cartão não tem lembrete próprio: quem vence é a fatura." });
  if (existing.status !== "pendente") return res.status(409).json({ message: "Este lançamento já foi concluído." });
  const reminderDate = isoDate(req.body?.reminderDate, "Nova data do lembrete");
  const transaction = await Transaction.findByIdAndUpdate(existing._id, { reminderDate }, { new: true, runValidators: true });
  await recordAudit({ spaceId: existing.spaceId, user: req.user, action: "update", entityType: "transaction", entityId: transaction._id, summary: `Lembrete reagendado: ${transaction.description}`, before: existing, after: transaction });
  res.json({ transaction });
}));

app.patch("/api/spaces/:spaceId/transactions/:transactionId/pending-series", auth, asyncHandler(async (req,res)=>{
  if(!await userCanAccessSpace(req.user._id,req.params.spaceId))return res.status(403).json({message:"Sem acesso ao espaço."});
  const viewIds=await spaceViewIds(req.params.spaceId);
  const selected=await Transaction.findOne({_id:req.params.transactionId,spaceId:{$in:viewIds}}).lean();
  if(!selected)return res.status(404).json({message:"Lançamento não encontrado."});
  if(String(selected.createdBy)!==String(req.user._id))return res.status(403).json({message:"Somente quem criou a série pode editá-la."});
  if((req.body?.cardId!==undefined && String(req.body.cardId||"")!==String(selected.cardId||"")))throw new InputError("Nesta edição a série não troca de conta para cartão nem de cartão. Exclua e lance de novo.");
  if(selected.cardId){
    const card=await cartoes.paraCompra(selected.cardId,viewIds,selected.cardId);
    const input={...cartoes.camposDaCompra(transactionInput(req.body,undefined,req.user),card),status:"pendente"};
    return res.json(await updatePendingSeries({Transaction,AuditLog,selectedId:selected._id,viewIds,user:req.user,input,snapshot:req.body?.seriesSnapshot,structure:{recurrence:req.body?.recurrence||"none",installmentCount:Number(req.body?.installmentCount||1)}}));
  }
  const requestedAccount=req.body?.accountId||selected.accountId;
  const account=requestedAccount ? await Account.findOne({_id:requestedAccount,spaceId:selected.spaceId}).lean() : await Account.findOne({spaceId:selected.spaceId}).sort({createdAt:1}).lean();
  if(!account)throw new InputError("Conta principal não encontrada. Atualize as contas antes de editar.");
  const accountId=account._id;
  const input=transactionInput(req.body,accountId,req.user);
  const result=await updatePendingSeries({Transaction,AuditLog,selectedId:selected._id,viewIds,user:req.user,input,snapshot:req.body?.seriesSnapshot,structure:{recurrence:req.body?.recurrence||"none",installmentCount:Number(req.body?.installmentCount||1)}});
  res.json(result);
}));

app.put("/api/spaces/:spaceId/transactions/:transactionId", auth, async (req, res) => {
  try {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
    const viewIds = await spaceViewIds(req.params.spaceId);
    const existing = await Transaction.findOne({ _id: req.params.transactionId, spaceId: { $in: viewIds } });
    if (!existing) return res.status(404).json({ message: "Lançamento não encontrado." });
    if (existing.type === "transferencia") return res.status(400).json({ message: "Transferências não são editadas: exclua e crie outra." });
    if (existing.type === "pagamento_fatura") return res.status(400).json({ message: "Corrija o pagamento na fatura, em Contas → Cartões." });
    if (isPersonTransfer(existing.type)) return res.status(400).json({ message: "Transferências entre pessoas não podem ser editadas." });
    if ([existing.type, req.body?.type].includes("meta") && !recursoLiberado(req.user, "planejamento")) return res.status(403).json(recusaDePlano("planejamento"));
    if (String(existing.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou o lançamento pode editá-lo." });
    // Sem cardId no pedido (tela antiga em cache), a compra continua no cartão em que estava.
    const card = await cartoes.paraCompra(req.body?.cardId === undefined ? existing.cardId : req.body.cardId, viewIds, existing.cardId);
    const targetSpaceId = card ? card.spaceId : existing.cardId ? await userWriteSpaceId(req.params.spaceId, req.user._id) : existing.spaceId;
    const accountId = card ? undefined : await normalizeAccountIdForSpace(req.body?.accountId ?? existing.accountId, targetSpaceId, req.user.name, { multi: await multiAccountOn(req.user), currentAccountId: existing.accountId });
    const input = card ? cartoes.camposDaCompra(transactionInput(req.body, undefined, req.user), card) : transactionInput(req.body, accountId, req.user);
    const statusDe = (date, index) => (card ? cartoes.situacao(date, index) : index === 0 ? input.status : "pendente");
    const recurrence = req.body?.recurrence === "monthly" ? "monthly" : "none";
    const installmentCount = Math.max(1, Math.min(120, Math.trunc(Number(req.body?.installmentCount || 1))));
    if (recurrence === "monthly" && installmentCount > 1) return res.status(400).json({ message: "Escolha conta fixa mensal ou parcelamento, não os dois." });
    const previous = existing.seriesId
      ? await Transaction.find({ spaceId: existing.spaceId, seriesId: existing.seriesId }).sort({ date: 1 })
      : [existing];
    if (previous.some(item => String(item._id) !== String(existing._id) && item.status === "pago")) {
      return res.status(409).json({ message: existing.cardId ? "Esta compra já tem parcelas ou meses em outras faturas. Para corrigir tudo, exclua e lance de novo." : "Esta série possui outros pagamentos concluídos. A edição completa foi bloqueada para preservar o histórico." });
    }
    const grouped = recurrence === "monthly" || installmentCount > 1;
    const seriesId = grouped ? (existing.seriesId || crypto.randomUUID()) : undefined;
    const documents = [];
    if (recurrence === "monthly") {
      for (const [index, date] of monthlyDates(input.date).entries()) {
        documents.push({ ...input, spaceId: targetSpaceId, date, status: statusDe(date, index), seriesId, recurrence: "monthly" });
      }
    } else if (installmentCount > 1) {
      const totalAmount = Number((input.amount * installmentCount).toFixed(2));
      if (totalAmount > 1000000000000) return res.status(400).json({ message: "O valor total do parcelamento ultrapassa o limite permitido." });
      const amounts = repeatInstallmentAmount(input.amount, installmentCount);
      for (const [index, date] of installmentDates(input.date, installmentCount).entries()) {
        documents.push({ ...input, spaceId: targetSpaceId, amount: amounts[index], date, status: statusDe(date, index), seriesId, recurrence: "none", installmentNumber: index + 1, installmentCount, totalAmount });
      }
    } else {
      documents.push({ ...input, spaceId: targetSpaceId, recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: input.amount });
    }
    if (existing.seriesId) await Transaction.deleteMany({ spaceId: existing.spaceId, seriesId: existing.seriesId, _id: { $ne: existing._id } });
    const first = documents.shift();
    const obsoleteFields = recurrence === "monthly"
      ? { installmentNumber: 1, installmentCount: 1, totalAmount: 1, reminderDate: 1 }
      : grouped ? { reminderDate: 1 } : { seriesId: 1, reminderDate: 1 };
    if (first.goalTarget === undefined) obsoleteFields.goalTarget = 1;
    if (card) { obsoleteFields.accountId = 1; obsoleteFields.reminderDays = 1; for (const field of ["accountId", "reminderDays"]) delete first[field]; }
    else if (existing.cardId) obsoleteFields.cardId = 1;
    const transaction = await Transaction.findByIdAndUpdate(existing._id, { $set: { ...first, ...editedByPerson(req.user) }, $unset: obsoleteFields }, { new: true, runValidators: true });
    if (documents.length) await Transaction.insertMany(documents);
    await recordAudit({ spaceId: existing.spaceId, user: req.user, action: "update", entityType: "transaction", entityId: transaction._id, summary: `Lançamento atualizado: ${transaction.description}`, before: previous, after: [transaction, ...documents] });
    res.json({ transaction });
  } catch (error) {
    const invalidInput = error.status === 400 || error.name === "ValidationError";
    res.status(invalidInput ? 400 : 500).json({ message: invalidInput ? error.message : "Erro ao atualizar lançamento." });
  }
});

app.delete("/api/spaces/:spaceId/transactions/:transactionId", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const transaction = await Transaction.findOne({ _id: req.params.transactionId, spaceId: { $in: viewIds } });
  if (!transaction) return res.status(404).json({ message: "Lançamento não encontrado." });
  if (isPersonTransfer(transaction.type)) return res.status(400).json({ message: "Transferências entre pessoas aceitas não podem ser excluídas." });
  if (String(transaction.createdBy) !== String(req.user._id)) return res.status(403).json({ message: "Somente quem criou o lançamento pode excluí-lo." });
  await trashTransaction(transaction, await rowsToRemove(transaction), { user: req.user });
  res.json({ ok: true });
}));

// Excluir, no app e na API do assistente: a mesma regra para os dois.
// Conta fixa mensal: remove só os meses pendentes (igual cancelar recorrência); os pagos ficam.
// Se o item escolhido já está pago, ele também é removido, por pedido explícito. Parcelado: a série inteira.
const isMonthlySeries = (transaction) => transaction.recurrence === "monthly" && Boolean(transaction.seriesId);
async function rowsToRemove(transaction, session = null) {
  if (!transaction.seriesId) return [transaction];
  const rows = await Transaction.find({ spaceId: transaction.spaceId, seriesId: transaction.seriesId }).session(session);
  return isMonthlySeries(transaction) ? rows.filter((row) => row.status === "pendente" || String(row._id) === String(transaction._id)) : rows;
}
// A cópia para a lixeira é gravada ANTES de apagar: se ela falhar, nada se perde.
async function trashTransaction(transaction, rows, { user, actorKind, actorName, session }) {
  await recordAudit({ spaceId: transaction.spaceId, user, action: "delete", entityType: "transaction", entityId: transaction._id, summary: `Lançamento excluído: ${transaction.description}`, actorKind, actorName, before: rows, session });
  await Transaction.deleteMany({ _id: { $in: rows.map((row) => row._id) } }, { session });
  if (isMonthlySeries(transaction)) await Transaction.updateMany({ spaceId: transaction.spaceId, seriesId: transaction.seriesId }, { $set: { recurrence: "none" } }, { session });
}
// Lixeira de cada pessoa: o que ela (ou o assistente dela) excluiu e o que saiu do espaço individual dela, mesmo
// que tenha sido o assistente do parceiro.
async function trashOwnership(userId) {
  const own = await Space.find({ type: "individual", ownerId: userId }).select("_id").lean();
  return { $or: [{ userId }, { spaceId: { $in: own.map((item) => item._id) } }] };
}

// Lixeira: tudo o que foi excluído (por você ou pelo assistente) fica aqui e pode ser restaurado. Nada some de vez.
app.get("/api/spaces/:spaceId/trash", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const rows = await AuditLog.find({ spaceId: { $in: [...viewIds, req.params.spaceId] }, ...(await trashOwnership(req.user._id)), action: "delete", entityType: "transaction", restoredAt: { $exists: false } }).sort({ createdAt: -1 }).limit(200).lean();
  const items = rows.map((row) => {
    const snapshots = (Array.isArray(row.before) ? row.before : [row.before]).filter(Boolean);
    const main = snapshots.find((item) => String(item._id) === String(row.entityId)) || snapshots[0] || {};
    return {
      id: String(row._id), description: main.description || row.summary.replace("Lançamento excluído: ", ""), amount: main.amount, type: main.type, date: main.date, category: main.category,
      count: snapshots.length, deletedAt: row.createdAt,
      deletedBy: actorLabel({ kind: row.actorKind, userId: row.userId, name: row.actorName || row.userName }, req.user._id),
    };
  });
  res.json({ items });
}));

app.get("/api/spaces/:spaceId/history", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const history = await AuditLog.find({ spaceId: { $in: [...viewIds, req.params.spaceId] } }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ history: history.map(({ before, after, ...item }) => ({ ...item, actor: actorLabel({ kind: item.actorKind, userId: item.userId, name: item.actorName || item.userName }, req.user._id), canRestore: item.action === "delete" && item.entityType === "transaction" && !item.restoredAt })) });
}));

app.post("/api/spaces/:spaceId/history/:auditId/restore", auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const viewIds = await spaceViewIds(req.params.spaceId);
  const audit = await AuditLog.findOne({ _id: req.params.auditId, spaceId: { $in: [...viewIds, req.params.spaceId] }, ...(await trashOwnership(req.user._id)), action: "delete", entityType: "transaction", restoredAt: { $exists: false } });
  if (!audit) return res.status(404).json({ message: "Este lançamento não está mais disponível para restauração." });
  const snapshots = Array.isArray(audit.before) ? audit.before : [audit.before];
  const documents = snapshots.filter(Boolean).map((snapshot) => plainDocument(snapshot));
  await cartoes.conferirVolta(documents);
  // A conta pode ter sido excluída depois: o lançamento volta para a principal, nunca para uma conta que não existe.
  const contaIds = documents.flatMap((item) => [item.accountId, item.toAccountId]).filter(Boolean);
  const vivas = new Set((await Account.find({ _id: { $in: contaIds }, spaceId: audit.spaceId }).select("_id").lean()).map((item) => String(item._id)));
  const semConta = documents.filter((item) => [item.accountId, item.toAccountId].some((id) => id && !vivas.has(String(id))));
  if (semConta.some((item) => item.type === "transferencia")) return res.status(409).json({ message: "Uma das contas desta transferência foi excluída. Restaure a conta antes." });
  if (semConta.length) {
    const principal = await normalizeAccountIdForSpace(undefined, audit.spaceId, req.user.name, { multi: await multiAccountOn(req.user) });
    for (const item of semConta) item.accountId = principal;
  }
  const restored = [];
  for (const document of documents) {
    const exists = document?._id && await Transaction.exists({ _id: document._id });
    if (!exists) restored.push(await Transaction.create(document));
  }
  audit.restoredAt = new Date();
  await audit.save();
  await recordAudit({ spaceId: audit.spaceId, user: req.user, action: "restore", entityType: "transaction", entityId: audit.entityId, summary: `Lançamento restaurado: ${audit.summary.replace("Lançamento excluído: ", "")}`, after: restored });
  res.json({ restored });
}));

app.delete("/api/spaces/:spaceId/reset", authLimiter, auth, asyncHandler(async (req, res) => {
  if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) return res.status(403).json({ message: "Sem acesso ao espaço." });
  const space = await Space.findById(req.params.spaceId);
  const recusa = await recusaParaApagar(req, { naoApagou: "Nada foi apagado.", acao: "zere os dados" });
  if (recusa) return res.status(recusa[0]).json(recusa[1]);
  const snapshot = await createSpaceSnapshot(req.params.spaceId, req.user, "before_reset");
  // No espaço do casal cada um zera só o que é seu; a conta conjunta é dos dois e fica.
  const casal = space?.type === "couple", meus = { spaceId: req.params.spaceId, ...(casal ? { createdBy: req.user._id } : {}) };
  for (const colecao of [Transaction, PurchasePlan, CategoryLimit, Card]) await colecao.deleteMany(meus);
  if (!casal) {
    await Account.deleteMany(meus);
    if (space) await apagarRelatorios(space.ownerId); // os relatórios guardam números destes lançamentos
    if (!(await multiAccountOn(req.user))) await Account.create({ spaceId: req.params.spaceId, name: "Conta principal", ownerName: req.user.name, balance: 0 });
  }
  await recordAudit({ spaceId: req.params.spaceId, user: req.user, action: "reset", entityType: "space", entityId: req.params.spaceId, summary: "Dados financeiros zerados com cópia de segurança", after: { backupId: snapshot._id } });
  res.json({ ok: true });
}));

app.get("/api/admin/overview", auth, adminOnly, asyncHandler(async (_req, res) => {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [users, spaces, transactions, newUsers, pendingInvites] = await Promise.all([
    User.countDocuments(), Space.countDocuments(), Transaction.countDocuments(), User.countDocuments({ createdAt: { $gte: since } }), Invite.countDocuments({ usedAt: { $exists: false }, expiresAt: { $gt: new Date() } }),
  ]);
  res.json({ users, spaces, transactions, newUsers, pendingInvites, database: mongoose.connection.readyState === 1 ? "online" : "offline", emailConfigured: Boolean(RESEND_API_KEY && EMAIL_FROM), generatedAt: new Date().toISOString() });
}));

app.get("/api/admin/users", auth, adminOnly, asyncHandler(async (_req, res) => {
  const users = await User.find().select("name email createdAt legalVersion termsAcceptedAt accessStatus trialEndsAt blockedAt").sort({ createdAt: -1 }).limit(200).lean();
  const memberships = await Member.aggregate([{ $match: { userId: { $in: users.map((user) => user._id) } } }, { $group: { _id: "$userId", spaces: { $sum: 1 } } }]);
  const spaceCounts = new Map(memberships.map((item) => [String(item._id), item.spaces]));
  res.json({ users: users.map((user) => ({ ...user, accessStatus: user.accessStatus || "active", spaces: spaceCounts.get(String(user._id)) || 0, isAdmin: ADMIN_EMAILS.has(String(user.email).toLowerCase()) })) });
}));

app.patch("/api/admin/users/:userId/access", auth, adminOnly, asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.userId);
  if (!target) return res.status(404).json({ message: "Usuário não encontrado." });
  const action = oneOf(req.body?.action, ["trial", "activate", "block", "unblock"], "Ação");
  if (!canManageUser(req.user, target, ADMIN_EMAILS)) return res.status(403).json({ message: "Esta conta administrativa está protegida." });
  if (action === "trial") {
    const months = Number(req.body?.months);
    if (![1, 2, 3].includes(months)) throw new InputError("Escolha um teste de 1, 2 ou 3 meses.");
    const trialEndsAt = new Date(Math.max(Date.now(), +new Date(target.trialEndsAt || 0)));
    trialEndsAt.setUTCMonth(trialEndsAt.getUTCMonth() + months);
    extendTrial(target,{endsAt:trialEndsAt.toISOString().slice(0,10),planCode:target.planCode});
    target.blockedAt = undefined;
  } else if (action === "block") {
    target.accessStatus = "blocked"; target.blockedAt = new Date(); target.passwordVersion = Number(target.passwordVersion || 0) + 1;
  } else {
    grantManualPlan(target,target.planCode || "FREE");
  }
  await target.save();
  res.json({ message: action === "trial" ? "Período de teste aplicado." : action === "block" ? "Usuário bloqueado e sessões encerradas." : "Acesso liberado." });
}));

registerAdminRoutes(app,{auth,adminOnly,superAdminOnly,User,Space,Member,Account,Transaction,PurchasePlan,Invite,publicUser,canManageUser:(actor,target)=>canManageUser(actor,target,ADMIN_EMAILS),deleteAccount,sendRecovery:sendRecoveryForUser,couponLimiter});
registerDebtPlanRoutes(app, { auth, Space, Member, Account, Transaction, cartoes });
registerCardRoutes(app, { auth, cartoes, Transaction, userCanAccessSpace, userWriteSpaceId, spaceViewIds, normalizeAccountIdForSpace, multiAccountOn, recordAudit, transactionForViewer });
// Quem não passa pelo auth (chave do assistente e geração agendada) confere antes se a assinatura ainda vale.
const atualizarPlano = (user) => reconcileSubscription(user, Subscription);
// Assistente financeiro: atrás da chave "assistente" (desligada) e da variável ANTHROPIC_API_KEY.
registerBatchRoutes(app, { auth, Transaction, AuditLog, userCanAccessSpace, spaceViewIds, auditEntry, rowsToRemove, trashTransaction });
registerAssistantKeyRoutes(app, { auth, User, Space, Member, spaceViewIds, Account, Transaction, FeatureFlag, effectiveRole, adminEmails: ADMIN_EMAILS, normalizeAccountIdForSpace, multiAccountOn, transactionInput, recordAudit, isPersonTransfer, rowsToRemove, trashTransaction, atualizarPlano, cartoes });
registerAgentRoutes(app, { auth, User, Account, Transaction, userCanAccessSpace, userWriteSpaceId, spaceViewIds, normalizeAccountIdForSpace, multiAccountOn, transactionInput, recordAudit, cartoes });
const relatorios = criarRelatorios({ User, Space, Account, Transaction, CategoryLimit, accessDenied, adminEmails: ADMIN_EMAILS, atualizarPlano, cartoes });
registerReportRoutes(app, { auth, adminOnly: adminRoleOnly, rateLimit, servico: relatorios });
registerAssistantRoutes(app, { auth, User, Space, Account, Transaction, FeatureFlag, effectiveRole, adminEmails: ADMIN_EMAILS, userCanAccessSpace, spaceViewIds, cartoes });

app.use((_req, res) => res.status(404).json({ message: "Rota não encontrada." }));

app.use((error, _req, res, _next) => {
  if (!error.status || error.status >= 500) console.error("Erro na API:", error.name, error.message);
  const invalidInput = error.status === 400 || error.name === "ValidationError" || error.name === "CastError";
  const status = invalidInput ? 400 : error.status >= 400 && error.status < 500 ? error.status : 500;
  res.status(status).json({ message: status < 500 ? (error.name !== "CastError" && error.message) || "Dados inválidos." : "Erro interno da API." });
});

async function start() {
  if (!MONGODB_URI) {
    console.error("MONGODB_URI não configurado.");
    process.exit(1);
  }
  if (!JWT_SECRET || JWT_SECRET.length < 32 || JWT_SECRET.includes("COLE_AQUI")) {
    console.error("JWT_SECRET não configurado ou muito curto. Use pelo menos 32 caracteres.");
    process.exit(1);
  }
  await mongoose.connect(MONGODB_URI);
  await ensureTransactionRequestIndex(Transaction.collection);
  console.log("MongoDB conectado.");
  const automaticReserveCutoff = new Date("2026-09-04T20:00:00.000Z");
  await Space.updateMany(
    { reserveConfigured: { $exists: false }, createdAt: { $lt: automaticReserveCutoff } },
    { $set: { reserveConfigured: true } },
  );
  await Space.updateMany(
    { reserveConfigured: { $exists: false }, createdAt: { $gte: automaticReserveCutoff }, reserve: 300 },
    { $set: { reserve: 0, reserveConfigured: false } },
  );
  for (const pending of await User.find({ publicId: { $exists: false } }).select("_id")) await ensurePublicId(pending);
  await seedAdminDefaults();
  app.listen(PORT, () => console.log(`FinanFlow API rodando na porta ${PORT}`));
  relatorios.iniciar();
}

start().catch((error) => {
  console.error("Erro ao iniciar API:", error);
  process.exit(1);
});
