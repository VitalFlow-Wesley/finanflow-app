import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import FinanFlowMark from "./FinanFlowMark.jsx";
import { api } from "./app-shared.js";
import "./carregando.css";
import "./entrada.css";

// Peças comuns da tela de entrada e da confirmação de e-mail: mesmo fundo, mesma logo, mesmos campos.
export function Moldura({ aviso, children, fora }) {
  return (
    <main className="ent-shell">
      <svg className="ent-curves" viewBox="0 0 400 800" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 560 C 40 640 30 720 -10 790" /><path d="M-10 600 C 30 660 20 730 -10 770" /><path d="M410 700 C 330 700 250 740 190 810" /></svg>
      <div className="ent-wrap">
        {aviso}
        <header className="ent-logo">
          <span className="ent-mark"><FinanFlowMark size={92} /></span>
          <span className="ent-name">Finan<b>Flow</b></span>
          <span className="ent-slogan">Suas finanças em fluxo</span>
        </header>
        {children}
      </div>
      {fora}
    </main>
  );
}

export const campo = (Icon, input) => <span className="ent-field"><Icon size={26} aria-hidden="true" />{input}</span>;

export function CampoSenha({ id, valor, aoMudar, nova = false }) {
  const [aberta, setAberta] = useState(false);
  const nome = aberta ? "Ocultar senha" : "Mostrar senha";
  return campo(LockKeyhole, <>
    <input id={id} aria-label="Senha" placeholder="Senha" value={valor} onChange={(event) => aoMudar(event.target.value)} type={aberta ? "text" : "password"} autoComplete={nova ? "new-password" : "current-password"} required minLength={nova ? 12 : 1} maxLength={128} />
    <button className="ent-eye" type="button" onClick={() => setAberta((atual) => !atual)} aria-label={nome} title={nome}>{aberta ? <EyeOff size={26} aria-hidden="true" /> : <Eye size={26} aria-hidden="true" />}</button>
  </>);
}

export const Ocupado = ({ texto = "Aguarde…" }) => <><span className="cg-mini cg-tarde" aria-hidden="true" />{texto}</>;

const PAUSA_MS = 30000; // evita gastar o limite de envios com toques seguidos
// Pede outro link de confirmação. A resposta é sempre genérica: não diz se o e-mail tem conta.
export function Reenviar({ email, classe = "ent-enter ent-claro", rotulo = "Reenviar e-mail", tipo = "button", onPedir }) {
  const [estado, setEstado] = useState(""), [texto, setTexto] = useState("");
  const espera = useRef(0);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  async function pedir() {
    if (onPedir && !onPedir()) return;
    setEstado("enviando"); setTexto("");
    try {
      setTexto((await api("/api/auth/resend-confirmation", { method: "POST", body: JSON.stringify({ email: email.trim() }) })).message);
      setEstado("pedido");
      espera.current = window.setTimeout(() => setEstado(""), PAUSA_MS);
    } catch (error) { setTexto(error.message); setEstado(""); }
  }
  return <>
    <button type={tipo} className={classe} disabled={Boolean(estado)} onClick={pedir}>{estado === "enviando" ? <Ocupado texto="Enviando…" /> : estado === "pedido" ? "✓ Pedido feito" : rotulo}</button>
    {texto && <p className="ent-retorno" role="status" aria-live="polite">{texto}</p>}
  </>;
}

// O convite do casal vem no endereço e se perderia ao sair para o e-mail: fica guardado até a confirmação neste navegador.
const CONVITE_KEY = "finanflow_convite", CONVITE_MS = 86400000;
export function guardarConvite() { try { localStorage.setItem(CONVITE_KEY, JSON.stringify({ rota: window.location.pathname + window.location.search, em: Date.now() })); } catch { /* sem armazenamento */ } }
export function retomarConvite() {
  try {
    const { rota, em } = JSON.parse(localStorage.getItem(CONVITE_KEY)) || {};
    localStorage.removeItem(CONVITE_KEY);
    return typeof rota === "string" && rota.startsWith("/convite-casal?") && Date.now() - em < CONVITE_MS ? rota : "";
  } catch { return ""; }
}
