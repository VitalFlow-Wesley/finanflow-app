import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Send, ShieldCheck, Sparkles } from "lucide-react";
import { voiceSupported } from "./voice-access.js";
import FinanFlowMark from "./FinanFlowMark.jsx";
import "./assistente.css";

// Chat do assistente financeiro (só aparece com a chave "assistente" ligada). Só consulta dados.
// O histórico fica apenas nesta tela (memória do navegador) e nunca é gravado.
const MAX_CHARS = 2000;
const SUGGESTIONS = ["Como economizar este mês?", "Onde estão meus maiores gastos?", "Quanto posso gastar?", "Dicas para minha meta"];

export default function Assistant({ api, spaceId }) {
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const [listening, setListening] = useState(false);
  const recognition = useRef(null);
  const canSpeak = useMemo(() => voiceSupported(), []);
  useEffect(() => () => { try { recognition.current?.abort(); } catch { /* já parou */ } }, []);

  // Ditado pelo próprio navegador (nenhum áudio vai ao servidor): só preenche o campo; o envio continua sendo o toque em Enviar.
  function dictate() {
    if (listening) { try { recognition.current?.stop(); } catch { /* já parou */ } return; }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;
    setError("");
    try {
      const instance = new Recognition();
      instance.lang = "pt-BR"; instance.interimResults = true; instance.continuous = false;
      instance.onresult = (event) => setText(Array.from(event.results).map((result) => result[0]?.transcript || "").join(" ").trim());
      instance.onerror = (event) => { setListening(false); setError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "O microfone foi negado. Digite sua dúvida no campo." : "Não consegui ouvir. Tente de novo ou digite sua dúvida."); };
      instance.onend = () => setListening(false);
      recognition.current = instance; setListening(true); instance.start();
    } catch { setListening(false); setError("Não consegui usar o microfone. Digite sua dúvida no campo."); }
  }

  useEffect(() => { api("/api/assistant/status").then(setStatus).catch(() => setStatus({ available: false, reason: "error" })); }, []);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [messages, busy]);

  async function setConsent(accepted) {
    setBusy(true); setError("");
    try {
      const data = await api("/api/assistant/consent", { method: "POST", body: JSON.stringify({ accepted }) });
      setStatus((current) => ({ ...current, consent: { ...current.consent, ...data.consent } }));
    } catch (requestError) { setError(requestError.message); } finally { setBusy(false); }
  }

  async function send(question) {
    const message = String(question ?? text).trim();
    if (!message || busy) return;
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: "user", content: message }]);
    setText(""); setBusy(true); setError("");
    try {
      const data = await api(`/api/spaces/${spaceId}/assistant/messages`, { method: "POST", body: JSON.stringify({ message, history }) });
      setMessages((current) => [...current, { role: "assistant", content: data.reply }]);
    } catch (requestError) {
      if (requestError.code === "consent_required") setStatus((current) => ({ ...current, consent: { ...current.consent, accepted: false } }));
      setError(requestError.message || "Não foi possível falar com o assistente agora.");
    } finally { setBusy(false); }
  }

  if (!status) return <section className="ast" aria-busy="true"><p className="ast-card">Carregando…</p></section>;
  // Sem chave de IA não há o que avisar: o agente de regras, logo acima, já atende.
  if (status.reason === "unconfigured") return null;
  if (!status.available) return <section className="ast"><div className="ast-card"><h2>Assistente indisponível</h2><p>O assistente não está disponível no momento.</p></div></section>;

  if (!status.consent?.accepted) {
    return (
      <section className="ast" aria-labelledby="assistant-consent-title">
        <div className="ast-card">
          <h2 id="assistant-consent-title"><ShieldCheck size={22} aria-hidden="true" /> Antes de começar</h2>
          <div className="assistant-consent-text">{String(status.consent?.text || "").split("\n").map((line, index) => <p key={index}>{line}</p>)}</div>
          {error && <p className="assistant-error" role="alert">{error}</p>}
          <button type="button" className="ast-send-wide" disabled={busy} onClick={() => setConsent(true)}>Li e aceito</button>
        </div>
      </section>
    );
  }

  return (
    <section className="ast" aria-label="Assistente financeiro">
      <header className="ast-head">
        <span className="ast-mark" aria-hidden="true"><Sparkles size={26} /></span>
        <div><h1>Assistente Finan<b>Flow</b></h1><p>Tire dúvidas e receba dicas para suas finanças. Só consulta seus dados e não altera nada.</p></div>
      </header>
      <div className="ast-log" role="log" aria-live="polite" aria-label="Conversa">
        {!messages.length && <p className="ast-empty">Pergunte sobre suas finanças. Confira os números importantes.</p>}
        {messages.map((item, index) => item.role === "user"
          ? <div key={index} className="ast-msg user"><span className="sr-only">Você: </span>{item.content}</div>
          : <div key={index} className="ast-row"><span className="ast-face" aria-hidden="true"><FinanFlowMark size={26} /></span><div className="ast-msg assistant"><span className="sr-only">Assistente: </span>{item.content}</div></div>)}
        {busy && <div className="ast-row"><span className="ast-face" aria-hidden="true"><FinanFlowMark size={26} /></span><div className="ast-msg assistant is-typing" role="status">Consultando seus dados<i /><i /><i /></div></div>}
        <div ref={endRef} />
      </div>
      <div className="ast-suggest"><strong>Sugestões rápidas</strong><div>{SUGGESTIONS.map((suggestion) => <button type="button" key={suggestion} disabled={busy} onClick={() => send(suggestion)}>{suggestion}</button>)}</div></div>
      {error && <p className="assistant-error" role="alert">{error}</p>}
      <form className="ast-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <label className="sr-only" htmlFor="assistant-input">Sua pergunta</label>
        <textarea id="assistant-input" rows={1} maxLength={MAX_CHARS} value={text} placeholder="Digite sua dúvida..." onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }} />
        {canSpeak && <button type="button" className={`ast-mic${listening ? " is-on" : ""}`} aria-label={listening ? "Parar de ouvir" : "Falar sua dúvida"} aria-pressed={listening} onClick={dictate}><Mic size={20} aria-hidden="true" /></button>}
        <button type="submit" className="ast-send" disabled={busy || !text.trim()} aria-label="Enviar"><Send size={20} aria-hidden="true" /></button>
      </form>
      <button type="button" className="assistant-revoke" disabled={busy} onClick={() => setConsent(false)}>Revogar consentimento</button>
    </section>
  );
}
