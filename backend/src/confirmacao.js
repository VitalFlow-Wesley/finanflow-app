import crypto from "node:crypto";
import mongoose from "mongoose";
import { InputError, emailAddress } from "./validation.js";

// Cadastro por e-mail e senha só entra depois de confirmar o e-mail. A exigência fica marcada na conta nova (confirmationRequired):
// conta que já existia antes não tem a marca e segue entrando, mesmo sem o e-mail confirmado.
export const pendente = (user) => Boolean(user?.confirmationRequired && !user.emailVerified);
export const RECUSA_PENDENTE = { code: "EMAIL_NOT_VERIFIED", message: "Falta confirmar seu e-mail. Abra o link que enviamos para a sua caixa de entrada ou peça outro." };
// O mínimo que uma sessão de conta pendente ainda poderia fazer: pedir outro link e sair.
const LIVRE_PENDENTE = new Set(["POST /api/auth/resend-verification", "POST /api/auth/logout-all"]);
export const liberadoPendente = (req) => LIVRE_PENDENTE.has(`${req.method} ${req.path}`);

const LINK_INVALIDO = { code: "VERIFICATION_INVALID", message: "Este link é inválido, já foi usado ou expirou." };
const SEM_EMAIL = "O cadastro por e-mail está indisponível agora. Tente mais tarde ou continue com o Google.";
const PRAZO_MS = 24 * 60 * 60 * 1000, ENVIOS_POR_HORA = 5;
const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Campos do teste grátis que começa agora (ou do plano de entrada, com o teste desligado na Administração).
export function planoInicial(config, agora = new Date()) {
  if (config?.trialEnabled === false) return { accessStatus: "active", trialStatus: "NOT_STARTED", planCode: config?.defaultPlanCode || "FREE" };
  return { accessStatus: "trial", trialStatus: "ACTIVE", trialStartedAt: agora, trialEndsAt: new Date(+agora + Number(config?.defaultTrialDays || 30) * 86400000), planCode: config?.trialPlanCode || "PREMIUM" };
}

export function criarConfirmacao({ User, Space, Subscription, AppConfig, adminEmails, emailPronto, enviarEmail, frontendUrl, cheio, contar, criarEspaco, loginDenied }) {
  // Administrador por ADMIN_EMAILS nasce e é confirmado só pelo Google: link de e-mail nunca ativa essa conta.
  const soPeloGoogle = (user) => pendente(user) && adminEmails.has(user.email);

  // Confirmação e aviso somados: no máximo 5 e-mails por hora para o mesmo endereço.
  function podeEnviar(email) {
    const chave = `confirmar:${email}`;
    if (cheio(chave, ENVIOS_POR_HORA)) return false;
    contar(chave, 60 * 60 * 1000);
    return true;
  }

  async function enviarLink(user) {
    if (!emailPronto) throw new InputError("Envio de e-mail ainda não configurado.");
    if (user.emailVerified || soPeloGoogle(user)) return false;
    const token = crypto.randomBytes(32).toString("base64url"), tokenHash = hash(token);
    const gravado = await User.updateOne({ _id: user._id, emailVerified: { $ne: true } }, { $set: { emailVerificationTokenHash: tokenHash, emailVerificationExpiresAt: new Date(Date.now() + PRAZO_MS) } });
    if (!gravado.matchedCount) return false;
    try {
      await enviarEmail(user.email, "Confirme seu e-mail no FinanFlow", `<p>Recebemos um cadastro no FinanFlow com este e-mail. Para confirmar que ele é seu, abra o link e digite a senha criada no cadastro.</p><p><a href="${frontendUrl}/verificar-email?token=${encodeURIComponent(token)}">Confirmar meu e-mail</a></p><p>Este link expira em 24 horas e só pode ser usado uma vez. Se não foi você, ignore este e-mail: sem a confirmação, ninguém entra.</p>`);
    } catch (error) {
      await User.updateOne({ _id: user._id, emailVerificationTokenHash: tokenHash }, { $unset: { emailVerificationTokenHash: 1, emailVerificationExpiresAt: 1 } });
      throw error;
    }
    return true;
  }
  const enviarAviso = (email) => enviarEmail(email, "Você já tem conta no FinanFlow", `<p>Alguém tentou criar uma conta no FinanFlow com este e-mail, mas ele já tem uma conta. Nada mudou: sua senha e seus dados continuam os mesmos.</p><p><a href="${frontendUrl}/">Entrar no FinanFlow</a></p><p>Não lembra a senha? <a href="${frontendUrl}/recuperar-senha">Recuperar a senha</a></p><p>Se não foi você, ignore este e-mail.</p>`);

  // Único caminho que ativa uma conta pendente. Quem consome o link é o próprio banco, numa transação: de dois pedidos ao mesmo tempo,
  // só um encontra a conta, e é ele que começa o teste grátis. Conta antiga só fica com o e-mail confirmado, sem teste novo.
  async function ativar(filtro, { set = {}, unset = {} } = {}) {
    const config = await AppConfig.findOne({ key: "global" }).lean();
    let antes = null;
    await mongoose.connection.transaction(async (session) => {
      antes = await User.findOneAndUpdate(filtro, { $set: { ...set, emailVerified: true }, $unset: { ...unset, emailVerificationTokenHash: 1, emailVerificationExpiresAt: 1, confirmationRequired: 1 } }, { session });
      // Se a Administração já deu um plano ou teste à conta pendente, vale o que ela deu.
      if (!pendente(antes) || antes.trialStatus !== "NOT_STARTED" || antes.accessOrigin) return;
      const plano = planoInicial(config);
      if (plano.accessStatus !== "trial") return;
      await User.updateOne({ _id: antes._id }, { $set: plano }, { session });
      await Subscription.create([{ userId: antes._id, planCode: plano.planCode, startsAt: plano.trialStartedAt, endsAt: plano.trialEndsAt, status: "TRIAL", origin: "TRIAL" }], { session });
    });
    if (!antes) return null;
    const user = await User.findById(antes._id);
    if (pendente(antes) && !(await Space.exists({ ownerId: user._id, type: "individual" }))) await criarEspaco(user);
    return user;
  }

  // O Google provou o e-mail. A senha do cadastro cai: quem a criou pode não ser o dono do e-mail (em Configurações dá para criar outra).
  const ativarPeloGoogle = (user, googleId) => ativar({ _id: user._id, confirmationRequired: true, emailVerified: { $ne: true } }, { set: { googleId, lastLoginAt: new Date(), passwordVersion: Number(user.passwordVersion || 0) + 1 }, unset: { passwordHash: 1 } });
  // Redefinir a senha pelo link do e-mail também prova a caixa de entrada.
  const ativarPelaSenhaNova = async (user) => (pendente(user) && !soPeloGoogle(user) && !loginDenied(user) ? ativar({ _id: user._id, confirmationRequired: true, emailVerified: { $ne: true } }) : null);

  // Roda depois da resposta do cadastro, que é a mesma para e-mail novo, pendente, já usado ou de administrador.
  async function concluirCadastro({ email, config, ...dados }) {
    let user = await User.findOne({ email });
    if (!user) {
      if (adminEmails.has(email)) return;
      try { user = await User.create({ ...dados, email, confirmationRequired: true, planCode: config?.defaultPlanCode || "FREE" }); } catch (error) {
        if (error?.code !== 11000) throw error;
        user = await User.findOne({ email }); // dois cadastros ao mesmo tempo: vale o primeiro
        if (!user) throw error;
      }
    }
    if (soPeloGoogle(user) || !podeEnviar(email)) return;
    await (pendente(user) ? enviarLink(user) : enviarAviso(email));
  }

  function registrarRotas(app, { authLimiter, auth, confirmPassword, setSession, publicUser }) {
    // Abrir o link não muda nada: a confirmação pede o link (caixa de entrada) e a senha do cadastro juntos.
    app.post("/api/auth/verify-email", authLimiter, async (req, res) => {
      try {
        const token = req.body?.token, password = req.body?.password;
        if (typeof token !== "string" || !token || token.length > 100) return res.status(400).json(LINK_INVALIDO);
        const link = { emailVerificationTokenHash: hash(token), emailVerificationExpiresAt: { $gt: new Date() }, emailVerified: { $ne: true } };
        const user = await User.findOne(link).select("+failedLoginAttempts +loginLockedUntil");
        if (!user?.passwordHash || soPeloGoogle(user)) return res.status(400).json(LINK_INVALIDO);
        if (typeof password !== "string" || !password) return res.status(400).json({ code: "VERIFICATION_PASSWORD_REQUIRED", message: "Digite a senha criada no cadastro para confirmar." });
        const check = await confirmPassword(user, password);
        if (check === "locked") return res.status(429).json({ message: "Muitas senhas erradas. Tente novamente em 15 minutos ou recupere a senha." });
        if (check !== "ok") return res.status(403).json({ code: "VERIFICATION_PASSWORD_INVALID", message: "Senha incorreta. O link continua valendo: tente de novo ou recupere a senha." });
        const deniedMessage = loginDenied(user);
        if (deniedMessage) return res.status(403).json({ message: deniedMessage });
        const ativo = await ativar({ _id: user._id, passwordHash: user.passwordHash, ...link }, { set: { lastLoginAt: new Date() } });
        if (!ativo) return res.status(400).json(LINK_INVALIDO);
        await setSession(res, ativo, false, req.body?.remember === true);
        res.json({ ok: true, message: "E-mail confirmado com sucesso.", user: publicUser(ativo, false) });
      } catch (error) {
        console.error("Falha ao confirmar o e-mail:", error?.name, error?.message);
        res.status(500).json({ message: "Não foi possível confirmar seu e-mail agora. Tente novamente." });
      }
    });

    // Sem estar logado: a resposta nunca diz se há conta, se já foi confirmada ou se passou do limite de envios.
    app.post("/api/auth/resend-confirmation", authLimiter, async (req, res) => {
      try {
        const email = emailAddress(req.body?.email);
        if (!emailPronto) return res.status(503).json({ message: "O envio de e-mail está indisponível agora. Tente mais tarde." });
        res.json({ ok: true, message: "Se houver um cadastro esperando confirmação, enviaremos um novo link. Confira também o spam." });
        reenviar(email).catch((error) => console.error("Falha ao reenviar a confirmação:", error?.name, error?.message));
      } catch (error) {
        if (error instanceof InputError) return res.status(400).json({ message: error.message });
        res.status(500).json({ message: "Não foi possível pedir o link agora. Tente novamente." });
      }
    });
    async function reenviar(email) {
      const user = await User.findOne({ email });
      if (pendente(user) && !soPeloGoogle(user) && podeEnviar(email)) await enviarLink(user);
    }

    app.post("/api/auth/resend-verification", authLimiter, auth, async (req, res) => {
      try {
        if (req.user.emailVerified) return res.json({ ok: true, alreadyVerified: true, message: "Seu e-mail já está confirmado." });
        if (emailPronto && !podeEnviar(req.user.email)) return res.status(429).json({ message: "Já enviamos vários links. Use o último que chegou ou tente de novo em uma hora." });
        await enviarLink(req.user);
        res.json({ ok: true, message: "Enviamos um novo link de confirmação para seu e-mail." });
      } catch (error) {
        if (error instanceof InputError) return res.status(503).json({ message: error.message });
        res.status(502).json({ message: "Não foi possível enviar o e-mail agora. Tente novamente." });
      }
    });
  }

  return { semEmail: SEM_EMAIL, ativarPeloGoogle, ativarPelaSenhaNova, concluirCadastro, registrarRotas };
}
