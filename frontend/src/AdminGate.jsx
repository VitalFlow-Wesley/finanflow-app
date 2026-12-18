import { lazy, Suspense, useEffect, useMemo, useState } from "react";

const AdminApp = lazy(() => import("./AdminApp.jsx"));

// Confirmação de identidade para a Administração, na hora: quem tem senha digita a senha; quem entra pelo Google confirma pelo Google de novo.
// A sessão do app não é tocada: o servidor responde 403 (nunca 401) e a confirmação vale 15 min por sessão. Se vencer no meio do uso, a tela volta.
function takeGoogleError() {
  try {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const error = params.get("admin_confirm_error") || "";
    if (error || params.get("admin_confirm")) window.history.replaceState({}, "", window.location.pathname);
    return error;
  } catch { return ""; }
}

export default function AdminGate({ api, onLogout, onExit, ...props }) {
  // Pessoa sem papel de admin segue direto para a tela "Acesso administrativo negado"; a confirmação só é pedida a quem pode entrar.
  const [state, setState] = useState(props.user?.isAdmin ? "checking" : "ok");
  const [methods, setMethods] = useState({ hasPassword: true, hasGoogle: false });
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(() => takeGoogleError());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state !== "checking") return;
    api("/api/auth/admin-reauth").then((data) => { setMethods({ hasPassword: data.hasPassword !== false, hasGoogle: data.hasGoogle === true }); setState(data.verified ? "ok" : "ask"); }).catch(() => setState("ask"));
  }, [api, state]);

  const gatedApi = useMemo(() => async (path, options) => {
    try { return await api(path, options); } catch (error) {
      if (error.code === "ADMIN_REAUTH_REQUIRED") { setPassword(""); setMessage("Por segurança, confirme sua identidade de novo."); setState("checking"); }
      throw error;
    }
  }, [api]);

  async function confirm(event) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      await api("/api/auth/admin-reauth", { method: "POST", body: JSON.stringify({ password }) });
      setPassword(""); setState("ok");
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }

  async function confirmWithGoogle() {
    setBusy(true); setMessage("");
    try {
      const data = await api("/api/auth/admin-reauth/google", { method: "POST", body: JSON.stringify({}) });
      window.location.assign(data.url);
    } catch (error) { setMessage(error.message); setBusy(false); }
  }

  if (state === "ok") return <Suspense fallback={<p role="status">Carregando administração...</p>}><AdminApp api={gatedApi} onLogout={onLogout} onExit={onExit} {...props} /></Suspense>;
  if (state === "checking") return <p role="status">Verificando acesso...</p>;
  return (
    <main className="auth-page"><section className="auth-card">
      <span className="eyebrow">Segurança da conta</span>
      <h1>{methods.hasPassword ? "Confirme sua senha" : "Confirme sua identidade"}</h1>
      <p>{methods.hasPassword ? "Para entrar na Administração, digite sua senha de novo." : "Para entrar na Administração, confirme pelo Google de novo."} Seu acesso ao app continua aberto.</p>
      {methods.hasPassword && <form onSubmit={confirm}>
        <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus required maxLength={128} /></label>
        {message && <p role="alert" className="form-error">{message}</p>}
        <button className="login-primary" disabled={busy || !password}>{busy ? "Aguarde..." : "Confirmar e entrar"}</button>
      </form>}
      {methods.hasGoogle && <button type="button" className="login-primary" disabled={busy} onClick={confirmWithGoogle}>Confirmar com o Google</button>}
      {!methods.hasPassword && message && <p role="alert" className="form-error">{message}</p>}
      {!methods.hasPassword && !methods.hasGoogle && <p role="alert" className="form-error">Esta conta não tem senha nem Google disponível. Crie uma senha em Configurações → Segurança.</p>}
      <button type="button" className="auth-forgot" onClick={onExit}>Voltar ao app</button>
    </section></main>
  );
}
