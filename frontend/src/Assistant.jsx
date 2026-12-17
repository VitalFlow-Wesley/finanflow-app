import { useEffect, useRef, useState } from "react";
import { Send, ShieldCheck, Sparkles } from "lucide-react";

// Chat do assistente financeiro (só aparece com a chave "assistente" ligada). Só consulta dados.
// O histórico fica apenas nesta tela (memória do navegador) e nunca é gravado.
const MAX_CHARS = 2000;
const SUGGESTIONS = ["Quanto posso gastar sem apertar o mês?", "Quanto gastei por categoria este mês?", "Posso comprar algo de R$ 1.200 em 6 vezes?"];

export default function Assistant({ api, spaceId }) {
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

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

  if (!status) return <section className="assistant-panel" aria-busy="true"><p>Carregando…</p></section>;
  if (!status.available) return <section className="assistant-panel"><h2>Assistente indisponível</h2><p>{status.reason === "unconfigured" ? "O assistente ainda não foi configurado." : "O assistente não está disponível no momento."}</p></section>;

  if (!status.consent?.accepted) {
    return (
      <section className="assistant-panel" aria-labelledby="assistant-consent-title">
        <h2 id="assistant-consent-title"><ShieldCheck size={22} aria-hidden="true" /> Antes de começar</h2>
        <div className="assistant-consent-text">{String(status.consent?.text || "").split("\n").map((line, index) => <p key={index}>{line}</p>)}</div>
        {error && <p className="assistant-error" role="alert">{error}</p>}
        <button type="button" className="primary" disabled={busy} onClick={() => setConsent(true)}>Li e aceito</button>
      </section>
    );
  }

  return (
    <section className="assistant-panel" aria-label="Assistente financeiro">
      <header className="assistant-head">
        <h2><Sparkles size={22} aria-hidden="true" /> Assistente</h2>
        <p>Consulta os seus dados do FinanFlow. Não altera nada. Confira os números importantes.</p>
      </header>
      <div className="assistant-log" role="log" aria-live="polite" aria-label="Conversa">
        {!messages.length && (
          <div className="assistant-suggestions">
            {SUGGESTIONS.map((suggestion) => <button type="button" key={suggestion} disabled={busy} onClick={() => send(suggestion)}>{suggestion}</button>)}
          </div>
        )}
        {messages.map((item, index) => <div key={index} className={`assistant-msg ${item.role}`}><span className="sr-only">{item.role === "user" ? "Você: " : "Assistente: "}</span>{item.content}</div>)}
        {busy && <div className="assistant-msg assistant" role="status">Consultando seus dados…</div>}
        <div ref={endRef} />
      </div>
      {error && <p className="assistant-error" role="alert">{error}</p>}
      <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <label className="sr-only" htmlFor="assistant-input">Sua pergunta</label>
        <textarea id="assistant-input" rows={2} maxLength={MAX_CHARS} value={text} placeholder="Pergunte sobre suas finanças" onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }} />
        <button type="submit" className="primary" disabled={busy || !text.trim()} aria-label="Enviar"><Send size={18} aria-hidden="true" /></button>
      </form>
      <button type="button" className="assistant-revoke" disabled={busy} onClick={() => setConsent(false)}>Revogar consentimento</button>
    </section>
  );
}
