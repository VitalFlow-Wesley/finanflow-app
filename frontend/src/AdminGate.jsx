import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import "./admin-gate.css";

const AdminApp = lazy(() => import("./AdminApp.jsx"));

// Confirmação de identidade para a Administração, na hora: quem tem senha digita a senha; quem entra pelo Google confirma pelo Google de novo.
// A sessão do app não é tocada: o servidor responde 403 (nunca 401) e a confirmação vale 15 min por sessão. Se vencer no meio do uso, a tela volta.
const GOOGLE_SVG = <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 12.23c0-.71-.06-1.22-.2-1.75H12v3.49h5.37c-.11.87-.72 2.18-2.08 3.06l-.02.12 3.02 2.29.21.02c1.93-1.74 3.05-4.31 3.05-7.23Z"/><path fill="#34A853" d="M12 21.5c2.63 0 4.84-.85 6.45-2.31l-3.07-2.43c-.82.56-1.92.95-3.38.95a5.86 5.86 0 0 1-5.54-3.97l-.12.01-3.14 2.38-.04.11A9.75 9.75 0 0 0 12 21.5Z"/><path fill="#FBBC05" d="M6.46 13.74A5.72 5.72 0 0 1 6.15 12c0-.61.11-1.2.3-1.74v-.13L3.27 7.71l-.11.05A9.5 9.5 0 0 0 2.5 12c0 1.52.37 2.96.66 4.24l3.3-2.5Z"/><path fill="#EA4335" d="M12 6.29c1.84 0 3.08.78 3.79 1.42l2.76-2.64C16.83 3.5 14.63 2.5 12 2.5a9.75 9.75 0 0 0-8.84 5.26l3.3 2.5A5.86 5.86 0 0 1 12 6.29Z"/></svg>;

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
  const [show, setShow] = useState(false);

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
    <main className="ag-page"><section className="ag-card">
      <div className="ag-logo"><LogoOficial size={44} /></div>
      <span className="ag-shield" aria-hidden="true"><ShieldCheck size={22} /></span>
      <h1>{methods.hasPassword ? "Confirme sua senha" : "Confirme sua identidade"}</h1>
      <p className="ag-text">{methods.hasPassword ? "Para entrar na Administração, digite sua senha de novo." : "Para entrar na Administração, confirme pelo Google de novo."} Seu acesso ao app continua aberto.</p>
      {methods.hasPassword && <form onSubmit={confirm} className="ag-form">
        <label htmlFor="ag-senha">Senha</label>
        <div className="ag-field">
          <input id="ag-senha" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus required maxLength={128} />
          <button type="button" className="ag-eye" aria-label={show ? "Ocultar senha" : "Mostrar senha"} aria-pressed={show} onClick={() => setShow(!show)}>{show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}</button>
        </div>
        <div className="ag-msg">{message && <p role="alert" className="ag-error">{message}</p>}</div>
        <button className="ag-primary" disabled={busy || !password}>{busy ? "Aguarde..." : "Confirmar e entrar"}</button>
      </form>}
      {methods.hasGoogle && <button type="button" className="ag-google" disabled={busy} onClick={confirmWithGoogle}>{GOOGLE_SVG}<span>Confirmar com o Google</span></button>}
      {!methods.hasPassword && <div className="ag-msg">{message && <p role="alert" className="ag-error">{message}</p>}</div>}
      {!methods.hasPassword && !methods.hasGoogle && <p role="alert" className="ag-error">Esta conta não tem senha nem Google disponível. Crie uma senha em Configurações → Segurança.</p>}
      <button type="button" className="ag-back" onClick={onExit}>Voltar ao app</button>
    </section></main>
  );
}
