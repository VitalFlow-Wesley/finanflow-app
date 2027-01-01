import { useEffect, useState } from "react";
import { Fingerprint, Mail, Mic, TrendingUp, UserRound, Users, X } from "lucide-react";
import { API_URL, api } from "./app-shared.js";
import { digitalNesteAparelho } from "./digital-oferta.js";
import { enterWithPasskey, passkeyAvailable } from "./passkey.js";
import { passkeyMessage } from "./passkey-message.js";
import { CampoSenha, Moldura, Ocupado, Reenviar, campo as field, guardarConvite } from "./entrada-pecas.jsx";
import { ConfiraSeuEmail } from "./ConfirmarEmail.jsx";

const GOOGLE_SVG = <svg className="ent-google" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 12.23c0-.71-.06-1.22-.2-1.75H12v3.49h5.37c-.11.87-.72 2.18-2.08 3.06l-.02.12 3.02 2.29.21.02c1.93-1.74 3.05-4.31 3.05-7.23Z"/><path fill="#34A853" d="M12 21.5c2.63 0 4.84-.85 6.45-2.31l-3.07-2.43c-.82.56-1.92.95-3.38.95a5.86 5.86 0 0 1-5.54-3.97l-.12.01-3.14 2.38-.04.11A9.75 9.75 0 0 0 12 21.5Z"/><path fill="#FBBC05" d="M6.46 13.74A5.72 5.72 0 0 1 6.15 12c0-.61.11-1.2.3-1.74v-.13L3.27 7.71l-.11.05A9.5 9.5 0 0 0 2.5 12c0 1.52.37 2.96.66 4.24l3.3-2.5Z"/><path fill="#EA4335" d="M12 6.29c1.84 0 3.08.78 3.79 1.42l2.76-2.64C16.83 3.5 14.63 2.5 12 2.5a9.75 9.75 0 0 0-8.84 5.26l3.3 2.5A5.86 5.86 0 0 1 12 6.29Z"/></svg>;

const BENEFITS = [
  [Mic, "Fale o gasto,", "ele entra sozinho"],
  [Users, "Contas do casal", "no mesmo lugar"],
  [TrendingUp, "Veja pra onde", "seu dinheiro vai"]
];

// Tela de entrada e de cadastro (mesmo visual, troca deslizando). O cadastro não abre sessão: termina em "Confira seu e-mail".
export default function AuthScreen({ pendingInvite, authMode, setAuthMode, authForm, setAuthForm, finishLogin, message, setMessage }) {
  const [view, setView] = useState(authMode === "register" ? "register" : "login");
  const [leaving, setLeaving] = useState(null);
  const [dir, setDir] = useState("");
  const [loading, setLoading] = useState(false);
  const [enviadoPara, setEnviadoPara] = useState("");
  const [semConfirmar, setSemConfirmar] = useState(""); // senha certa, mas falta confirmar o e-mail
  // O aviso de "você já tem conta" leva a /recuperar-senha sem código: abre direto o pedido de nova senha.
  const [showRecovery, setShowRecovery] = useState(() => window.location.pathname === "/recuperar-senha");
  const [recoveryEmail, setRecoveryEmail] = useState(authForm.email || "");
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [googleAvailable, setGoogleAvailable] = useState(null);
  const [passkey, setPasskey] = useState(false); // digital ou Face ID já cadastrada neste aparelho
  const [reading, setReading] = useState(false);
  let lastMethod = "";
  try { lastMethod = localStorage.getItem("finanflow_last_method") || ""; } catch { /* sem armazenamento */ }

  useEffect(() => { api("/api/auth/providers").then((data) => setGoogleAvailable(Boolean(data.google))).catch(() => setGoogleAvailable(false)); }, []);

  useEffect(() => { if (window.location.pathname === "/recuperar-senha") window.history.replaceState({}, "", "/"); }, []);

  useEffect(() => { if (digitalNesteAparelho()) passkeyAvailable().then(setPasskey); }, []);

  async function continueWithPasskey() {
    setReading(true);
    setMessage("");
    try {
      finishLogin(await enterWithPasskey(authForm.remember !== false), "digital");
    } catch (error) {
      setMessage(passkeyMessage(error, "login"));
      setReading(false);
    }
  }

  function go(next) {
    setMessage("");
    setSemConfirmar("");
    if (next !== view) {
      setLeaving(view);
      setDir(next !== "login" ? "fwd" : "back");
      window.setTimeout(() => setLeaving(null), 460);
    }
    setView(next);
    setAuthMode(next === "register" ? "register" : "login");
    if (next === "register") setAuthForm((form) => ({ ...form, acceptLegal: true }));
  }

  async function enviar(event) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setSemConfirmar("");
    setMessage("Conectando ao servidor. O primeiro acesso pode levar um minuto...");
    try {
      if (view === "register") {
        await api("/api/auth/register", { method: "POST", body: JSON.stringify({ ...authForm, remember: undefined }) });
        if (pendingInvite) guardarConvite();
        setEnviadoPara(authForm.email.trim());
        setAuthForm((form) => ({ ...form, password: "" }));
        go("sent");
      } else finishLogin(await api("/api/auth/login", { method: "POST", body: JSON.stringify({ ...authForm, remember: authForm.remember !== false }) }), "email");
    } catch (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") { setMessage(""); setSemConfirmar(authForm.email.trim()); } else setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function continueWithGoogle() {
    if (!googleAvailable) { setMessage("O login com Google está sendo configurado. Use e-mail e senha por enquanto."); return; }
    const baseUrl = import.meta.env.DEV ? (API_URL || window.location.origin) : "https://finanflow-api.onrender.com";
    // Com intent=register o servidor cria a conta na primeira vez e apenas entra nas seguintes.
    window.location.assign(baseUrl + "/api/auth/google?intent=register");
  }

  function forgotPassword() {
    setRecoveryEmail(authForm.email || "");
    setRecoveryMessage("");
    setShowRecovery(true);
  }

  async function requestPasswordReset(event) {
    event.preventDefault();
    setRecoveryLoading(true);
    setRecoveryMessage("");
    try {
      const data = await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email: recoveryEmail }) });
      setRecoveryMessage(data.message);
    } catch (error) {
      setRecoveryMessage(error.message);
    } finally {
      setRecoveryLoading(false);
    }
  }

  const emailInput = (id) => <input id={id} aria-label="E-mail" placeholder="E-mail" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} type="email" autoComplete="email" required maxLength={254} />;
  const senha = (valor) => setAuthForm({ ...authForm, password: valor });
  // Só a tela atual fica na página; a anterior permanece 0,4 s para sair deslizando.
  const panel = (name, children) => {
    const active = view === name;
    if (!active && leaving !== name) return null;
    return <div className={`ent-panel ent-panel-${name} ${active ? "is-active" : "is-leaving"} ent-${dir || "none"}`} aria-hidden={active ? undefined : "true"} inert={active ? undefined : ""}>{children}</div>;
  };

  const recuperar = showRecovery && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowRecovery(false); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
            <button className="modal-close" type="button" onClick={() => setShowRecovery(false)} aria-label="Fechar recuperação" title="Fechar"><X size={20} aria-hidden="true" /></button>
            <span className="eyebrow">Segurança da conta</span>
            <h2 id="recovery-title">Recuperar senha</h2>
            <p>Informe seu e-mail. Se ele estiver cadastrado, enviaremos um link de confirmação válido por 30 minutos.</p><p className="auth-help">Não chegou? Confira a caixa de spam, aguarde alguns minutos e peça um novo link (cada pedido novo invalida o anterior). Se continuar sem receber, fale com o suporte pelo e-mail da conta.</p>
            <form className="form" onSubmit={requestPasswordReset}>
              <label>E-mail da conta<input type="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="seuemail@exemplo.com" required maxLength={254} autoComplete="email" /></label>
              <button disabled={recoveryLoading}>{recoveryLoading ? "Enviando..." : "Enviar link de recuperação"}</button>
            </form>
            {recoveryMessage && <div className="status-box" role="status" aria-live="polite">{recoveryMessage}</div>}
          </section>
        </div>
      );

  return (
    <Moldura aviso={pendingInvite && <div className="ent-invite">Você recebeu um convite para o FinanFlow Casal. Entre ou crie sua conta para aceitar.</div>} fora={recuperar}>
        {view !== "sent" && !semConfirmar && <ul className="ent-benefits">
          {BENEFITS.map(([Icon, first, second]) => <li key={first}><span className="ent-ico"><Icon size={30} aria-hidden="true" /></span><span>{first}{" "}<br />{second}</span></li>)}
        </ul>}
        <div className="ent-stage">
          {panel("login", <>
            <form className="ent-form" onSubmit={enviar}>
              {field(Mail, emailInput("auth-email"))}
              <CampoSenha id="auth-password" valor={authForm.password} aoMudar={senha} />
              <div className="ent-row">
                <label className="remember-me"><input type="checkbox" aria-label="Lembrar de mim" checked={authForm.remember !== false} onChange={(event) => setAuthForm({ ...authForm, remember: event.target.checked })} /><span>Lembrar de mim</span></label>
                <button className="ent-link" type="button" onClick={forgotPassword}>Esqueci minha senha</button>
              </div>
              <div className="ent-enter-row">
                <button className="ent-enter" disabled={loading || reading}>{loading ? <Ocupado /> : "Entrar"}</button>
                {passkey && <button type="button" className="ent-enter ent-digital" onClick={continueWithPasskey} disabled={loading || reading} aria-label={`Entrar com digital ou Face ID${lastMethod === "digital" ? ", último usado" : ""}`} title="Entrar com digital ou Face ID">{reading ? <span className="cg-mini cg-tarde" aria-hidden="true" /> : <Fingerprint size={28} aria-hidden="true" />}<span className="ent-digital-nome">Digital</span>{lastMethod === "digital" && <em className="ent-last">Último usado</em>}</button>}
              </div>
            </form>
            <p className="ent-or"><span>ou continue com</span></p>
            <button type="button" className="ent-google-btn" onClick={continueWithGoogle} disabled={loading || googleAvailable === null}>
              {GOOGLE_SVG}
              <span>{googleAvailable === null ? "Aguarde, conectando..." : "Continuar com Google"}</span>
              {lastMethod === "google" && <em className="ent-last">Último usado</em>}
            </button>
            <p className="ent-switch">Primeira vez aqui? <button type="button" className="ent-link" onClick={() => go("register")}>Criar conta</button></p>
          </>)}
          {panel("register", <>
            <form className="ent-form" onSubmit={enviar}>
              {field(UserRound, <input id="reg-name" aria-label="Nome" placeholder="Nome" value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} autoComplete="name" required maxLength={80} />)}
              {field(Mail, emailInput("reg-email"))}
              <CampoSenha id="reg-password" valor={authForm.password} aoMudar={senha} nova />
              <p className="ent-hint">Mínimo de 12 caracteres.</p>
              <button className="ent-enter" disabled={loading}>{loading ? <Ocupado /> : "Criar conta"}</button>
            </form>
            <p className="ent-switch">Já tem conta? <button type="button" className="ent-link" onClick={() => go("login")}>Entrar</button></p>
          </>)}
          {panel("sent", <ConfiraSeuEmail email={enviadoPara} convite={Boolean(pendingInvite)} onEntrar={() => go("login")} onTrocar={() => go("register")} />)}
        </div>
        {semConfirmar && <div className="ent-msg ent-falta"><p role="alert"><strong>Falta confirmar seu e-mail.</strong> Abra o link que enviamos para você (olhe também no spam) ou peça outro.</p><Reenviar email={semConfirmar} rotulo="Reenviar e-mail de confirmação" /></div>}
        {message && <div className="ent-msg" role="status" aria-live="polite">{message}</div>}
        {view !== "sent" && <p className="ent-legal">Ao continuar, você aceita os<br /><a href="/termos" target="_blank" rel="noreferrer">Termos de Uso</a> e <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a>.</p>}
    </Moldura>
  );
}
