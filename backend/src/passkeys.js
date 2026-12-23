import crypto from "node:crypto";
import mongoose from "mongoose";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";

// Entrar com a digital ou Face ID (passkey/WebAuthn). A biometria nunca sai do aparelho: aqui fica só a chave pública.
export const Passkey = mongoose.model("Passkey", new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  credentialId: { type: String, required: true, unique: true }, publicKey: { type: Buffer, required: true },
  counter: { type: Number, default: 0 }, transports: [String], name: { type: String, maxlength: 40 }, lastUsedAt: Date,
}, { timestamps: true }));
// Cada pedido vale uma vez só e por 5 minutos.
const PasskeyChallenge = mongoose.model("PasskeyChallenge", new mongoose.Schema({
  hash: { type: String, unique: true }, sessionId: mongoose.Schema.Types.ObjectId, expiresAt: { type: Date, expires: 0 },
}));

const CHALLENGE_MS = 5 * 60000, RECENT_LOGIN_MS = 15 * 60000, MAX_PASSKEYS = 10;
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const text = (value) => typeof value === "string" && value.length > 0;
const userHandle = (user) => new Uint8Array(Buffer.from(String(user._id), "hex"));
const publicItem = (row) => ({ id: row._id, name: row.name, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt || null });

function deviceName(agent = "") {
  const found = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Celular Android"], [/Windows/, "Computador Windows"], [/Macintosh/, "Mac"]].find(([pattern]) => pattern.test(agent));
  return found ? found[1] : "Aparelho";
}

export function registerPasskeyRoutes(app, { User, auth, authLimiter, confirmPassword, setSession, publicUser, loginDenied, frontendUrl, origins }) {
  const rpID = String(process.env.WEBAUTHN_RP_ID || "").trim() || (URL.canParse(frontendUrl) ? new URL(frontendUrl).hostname : "");
  // A digital só vale no domínio do site, mesmo que a API aceite outras origens.
  const expectedOrigin = origins.filter((origin) => { try { const { hostname } = new URL(origin); return hostname === rpID || hostname.endsWith("." + rpID); } catch { return false; } });
  const route = (handler) => async (req, res, next) => { try { res.set("Cache-Control", "no-store"); await handler(req, res); } catch (error) { next(error); } };

  const saveChallenge = (challenge, sessionId) => PasskeyChallenge.create({ hash: hash(challenge), sessionId, expiresAt: new Date(Date.now() + CHALLENGE_MS) });
  // Retira o pedido do banco ao usar: repetir a mesma resposta não encontra mais nada.
  async function takeChallenge(response, sessionId) {
    let challenge;
    try { challenge = JSON.parse(Buffer.from(response.response.clientDataJSON, "base64url").toString("utf8")).challenge; } catch { return null; }
    if (!text(challenge)) return null;
    const found = await PasskeyChallenge.findOneAndDelete({ hash: hash(challenge), sessionId: sessionId || null, expiresAt: { $gt: new Date() } });
    return found ? challenge : null;
  }
  // Resposta malformada ou assinatura errada é tentativa inválida, nunca erro 500.
  const verified = (check) => check.catch(() => ({ verified: false }));

  app.get("/api/me/passkeys", auth, route(async (req, res) => {
    res.json({ items: (await Passkey.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean()).map(publicItem) });
  }));

  // Ativar cria um novo jeito de entrar: sessão aberta não basta. Vale a senha ou ter entrado há menos de 15 minutos.
  app.post("/api/me/passkeys/options", authLimiter, auth, route(async (req, res) => {
    const user = await User.findById(req.user._id).select("+passwordHash +failedLoginAttempts +loginLockedUntil");
    if (!user.emailVerified) return res.status(403).json({ code: "PASSKEY_EMAIL_UNVERIFIED", message: "Confirme seu e-mail em Configurações antes de ativar a digital." });
    const recent = Date.now() - new Date(req.authSession.createdAt || 0).getTime() < RECENT_LOGIN_MS;
    if (user.passwordHash && req.body?.password !== undefined) {
      const check = await confirmPassword(user, req.body?.password);
      if (check === "locked") return res.status(429).json({ message: "Muitas senhas erradas. Tente novamente em 15 minutos." });
      if (check !== "ok") return res.status(403).json({ code: "PASSKEY_PASSWORD_INVALID", message: "Senha incorreta. A digital não foi ativada." });
    } else if (!recent && user.passwordHash) {
      return res.status(403).json({ code: "PASSKEY_PASSWORD_REQUIRED", message: "Digite sua senha para ativar a digital." });
    } else if (!recent) {
      return res.status(403).json({ code: "PASSKEY_NEEDS_RECENT_LOGIN", message: "Por segurança, saia, entre de novo com o Google e ative a digital em até 15 minutos." });
    }
    const existing = await Passkey.find({ userId: user._id }).lean();
    if (existing.length >= MAX_PASSKEYS) return res.status(400).json({ message: "Você já tem 10 aparelhos com digital. Remova um antes de ativar outro." });
    const options = await generateRegistrationOptions({
      rpName: "FinanFlow", rpID, userName: user.email, userDisplayName: user.name, userID: userHandle(user), attestationType: "none",
      excludeCredentials: existing.map((row) => ({ id: row.credentialId, transports: row.transports })),
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
    });
    await saveChallenge(options.challenge, req.authSession._id);
    res.json(options);
  }));

  app.post("/api/me/passkeys", authLimiter, auth, route(async (req, res) => {
    const response = req.body?.response;
    const expectedChallenge = await takeChallenge(response, req.authSession._id);
    const result = expectedChallenge ? await verified(verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true })) : { verified: false };
    if (!result.verified) return res.status(400).json({ message: "Não foi possível ativar a digital. Tente novamente." });
    const { credential } = result.registrationInfo;
    try {
      const row = await Passkey.create({ userId: req.user._id, credentialId: credential.id, publicKey: Buffer.from(credential.publicKey), counter: credential.counter, transports: (Array.isArray(credential.transports) ? credential.transports : []).filter(text).slice(0, 6), name: deviceName(req.headers["user-agent"]) });
      res.status(201).json({ item: publicItem(row) });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ message: "Este aparelho já está ativado." });
      throw error;
    }
  }));

  app.delete("/api/me/passkeys/:id", auth, route(async (req, res) => {
    const removed = mongoose.isValidObjectId(req.params.id) ? await Passkey.deleteOne({ _id: req.params.id, userId: req.user._id }) : null;
    if (!removed?.deletedCount) return res.status(404).json({ message: "Aparelho não encontrado." });
    res.json({ ok: true });
  }));

  // Não pede e-mail nem diz quem tem digital: o próprio aparelho mostra as contas que guarda.
  app.post("/api/auth/passkey/options", authLimiter, route(async (_req, res) => {
    const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
    await saveChallenge(options.challenge);
    res.json(options);
  }));

  app.post("/api/auth/passkey/login", authLimiter, route(async (req, res) => {
    const refuse = () => res.status(401).json({ message: "Não reconhecemos esta digital. Entre com e-mail ou Google e ative de novo em Configurações." });
    const response = req.body?.response;
    const expectedChallenge = await takeChallenge(response);
    const passkey = expectedChallenge && text(response.id) ? await Passkey.findOne({ credentialId: response.id }) : null;
    if (!passkey) return refuse();
    const result = await verified(verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true, credential: { id: passkey.credentialId, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.counter, transports: passkey.transports } }));
    if (!result.verified) return refuse();
    const user = await User.findById(passkey.userId);
    const handle = response.response.userHandle;
    if (!user || handle && handle !== Buffer.from(userHandle(user)).toString("base64url")) return refuse();
    const deniedMessage = loginDenied(user);
    if (deniedMessage) return res.status(403).json({ message: deniedMessage });
    const now = new Date();
    // Só avança a partir do contador conferido: dois usos ao mesmo tempo da mesma chave não passam juntos.
    const used = await Passkey.updateOne({ _id: passkey._id, counter: passkey.counter }, { $set: { counter: result.authenticationInfo.newCounter, lastUsedAt: now } });
    if (!used.matchedCount) return refuse();
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
    await setSession(res, user, false, req.body?.remember === true);
    res.json({ user: publicUser(user, false), passkeyId: passkey._id });
  }));
}
