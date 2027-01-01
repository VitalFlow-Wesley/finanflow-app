import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, KeyRound, Mic, Send, Sparkles } from "lucide-react";
import { voiceSupported } from "./voice-access.js";
import "./agente.css";

// Agente do FinanFlow: entende frases curtas por regras do servidor (sem IA externa, sem custo).
// Nada é salvo antes do toque em Confirmar. Histórico só nesta tela.
const SUGESTOES = ["Gastei 25 na padaria no débito", "Quanto gastei com alimentação este mês?", "Qual meu saldo?", "O que vence esta semana?", "Quanto está a fatura do cartão?"];

export default function Agente({ api, spaceId, onChanged, onExtrato, onConectar, onCartao, ia = null }) {
  const [msgs, setMsgs] = useState([]);
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [learn, setLearn] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const fim = useRef(null), rec = useRef(null);
  const podeFalar = useMemo(() => voiceSupported(), []);
  useEffect(() => () => { try { rec.current?.abort(); } catch { /* já parou */ } }, []);
  useEffect(() => { api("/api/agent/prefs").then((r) => setLearn(Boolean(r.learn))).catch(() => undefined); }, []);
  useEffect(() => { fim.current?.scrollIntoView?.({ block: "end" }); }, [msgs, busy]);
  const add = (m) => setMsgs((lista) => [...lista, { id: Math.random().toString(36).slice(2), ...m }]);
  const marca = (id, mudanca) => setMsgs((lista) => lista.map((m) => (m.id === id ? { ...m, ...mudanca } : m)));

  function ditar() {
    if (ouvindo) { try { rec.current?.stop(); } catch { /* já parou */ } return; }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return;
    setErro("");
    try {
      const r = new R();
      r.lang = "pt-BR"; r.interimResults = true; r.continuous = false;
      r.onresult = (e) => setTexto(Array.from(e.results).map((x) => x[0]?.transcript || "").join(" ").trim());
      r.onerror = (e) => { setOuvindo(false); setErro(e.error === "not-allowed" || e.error === "service-not-allowed" ? "O microfone foi negado. Digite no campo." : "Não consegui ouvir. Digite no campo."); };
      r.onend = () => setOuvindo(false);
      rec.current = r; setOuvindo(true); r.start();
    } catch { setOuvindo(false); setErro("Não consegui usar o microfone. Digite no campo."); }
  }

  async function enviar(frase, extra = null, mostrar = frase) {
    const t = String(frase ?? texto).trim();
    if (!t && !extra) return;
    if (mostrar) add({ de: "eu", texto: mostrar });
    setTexto(""); setBusy(true); setErro("");
    try {
      const r = await api(`/api/spaces/${spaceId}/agent/message`, { method: "POST", body: JSON.stringify(extra ? { text: "", ...extra } : { text: t }) });
      add({ de: "ag", texto: r.reply, tipo: r.tipo, proposta: r.proposta, opcoes: r.opcoes, campo: r.campo, rascunho: r.rascunho, comandos: r.comandos, semCartao: r.semCartao, guardada: r.fraseGuardada });
    } catch (e) { setErro(e.message); } finally { setBusy(false); }
  }
  async function confirmar(m) {
    marca(m.id, { estado: "working" }); setErro("");
    try {
      const p = m.proposta;
      const corpo = p.acao === "lancar" ? { acao: "lancar", dados: p.dados, requestId: `ag-${m.id}-${Date.now()}`.slice(0, 80) } : p.acao === "apagar" ? { acao: "apagar", id: p.id } : { acao: "categoria", id: p.id, categoria: p.categoria };
      const r = await api(`/api/spaces/${spaceId}/agent/confirm`, { method: "POST", body: JSON.stringify(corpo) });
      marca(m.id, { estado: "done" }); add({ de: "ag", texto: r.reply, tipo: "resposta" });
      onChanged?.();
    } catch (e) { marca(m.id, { estado: undefined }); setErro(e.message); }
  }
  async function guardarPref(valor) {
    setLearn(valor);
    try { await api("/api/agent/prefs", { method: "POST", body: JSON.stringify({ learn: valor }) }); } catch (e) { setLearn(!valor); setErro(e.message); }
  }

  const ultima = msgs[msgs.length - 1];
  return <section className="agt" aria-label="Agente FinanFlow">
    <header className="agt-head">
      <span className="agt-mark" aria-hidden="true"><Sparkles size={26} /></span>
      <div><h1>Agente <b>FinanFlow</b></h1><p>Lance e consulte falando ou digitando. Nada é salvo sem o seu OK.</p></div>
    </header>
    <div className="agt-atalhos">
      <button type="button" onClick={onExtrato}><FileUp size={18} aria-hidden="true" />Importar extrato</button>
      <button type="button" onClick={onConectar}><KeyRound size={18} aria-hidden="true" />Conectar meu assistente</button>
    </div>
    <div className="agt-card">
      <div className="agt-log" role="log" aria-live="polite" aria-label="Conversa com o agente">
        {!msgs.length && <div className="agt-vazio"><strong>Experimente:</strong><div>{SUGESTOES.map((s) => <button key={s} type="button" onClick={() => enviar(s)}>{s}</button>)}</div></div>}
        {msgs.map((m) => <div key={m.id} className={"agt-msg " + (m.de === "eu" ? "eu" : "ag")}>
          <p>{m.texto}</p>
          {m.comandos && <ul>{m.comandos.map((c) => <li key={c}>{c}</li>)}</ul>}
          {m.guardada && <small>Guardei só a frase, sem nomes e sem valores, para melhorar o agente.</small>}
          {m.proposta && <div className="agt-prop">
            <dl>{m.proposta.resumo.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {m.estado !== "done" && <div className="agt-botoes">
              <button type="button" className="agt-ok" disabled={busy || m.estado === "working"} data-acao={m.estado === "working" ? "working" : undefined} onClick={() => confirmar(m)}>{m.estado === "working" ? "Salvando..." : "Confirmar"}</button>
              <button type="button" className="agt-cancel" disabled={m.estado === "working"} onClick={() => { marca(m.id, { proposta: null }); add({ de: "ag", texto: "Tudo bem, não salvei nada." }); }}>Cancelar</button>
            </div>}
            {m.estado === "done" && <b className="agt-feito">✓ Pronto</b>}
          </div>}
          {m.opcoes && m === ultima && <div className="agt-chips" role="group" aria-label="Escolha uma opção">{m.opcoes.map((o) => <button key={o} type="button" disabled={busy} onClick={() => enviar("", { rascunho: m.rascunho, campo: m.campo, resposta: o }, o)}>{o}</button>)}</div>}
          {m.semCartao && onCartao && <div className="agt-chips"><button type="button" onClick={onCartao}>Criar cartão</button></div>}
          {m.campo && !m.opcoes && m === ultima && <small>Responda no campo abaixo.</small>}
        </div>)}
        {busy && <div className="agt-msg ag" aria-live="polite"><span className="cg-mini cg-tarde" role="status" aria-label="Pensando" /></div>}
        <div ref={fim} />
      </div>
      {erro && <p className="agt-erro" role="alert">{erro}</p>}
      <form className="agt-form" onSubmit={(e) => { e.preventDefault(); if (ultima?.campo && !ultima.opcoes && ultima.rascunho) enviar(texto, { rascunho: ultima.rascunho, campo: ultima.campo, resposta: texto }, texto); else enviar(texto); }}>
        <textarea value={texto} rows={1} maxLength={300} aria-label="Escreva ou fale" placeholder="Ex.: gastei 25 na padaria no débito" onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} />
        {podeFalar && <button type="button" className="agt-mic" aria-pressed={ouvindo} aria-label={ouvindo ? "Parar de ouvir" : "Falar"} onClick={ditar}><Mic size={22} aria-hidden="true" /></button>}
        <button type="submit" className="agt-send" aria-label="Enviar" disabled={busy || !texto.trim()}><Send size={22} aria-hidden="true" /></button>
      </form>
      <label className="agt-learn"><input type="checkbox" checked={learn} onChange={(e) => guardarPref(e.target.checked)} />Permito guardar frases que o agente não entendeu, sem nomes e sem valores, para melhorar as regras.</label>
    </div>
    {ia}
  </section>;
}
