import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, Mic, Square, X } from "lucide-react";
import { APP_STEPS, DEVICES, HELP_STEPS, IN_APP_WARNING, MODES, defaultGuide, defaultMode, detectDevice, readMicPermission } from "./voice-help.js";
import { loadPreferences, parseSpoken } from "./voice-parse.js";
import { createTransactionForm } from "./form-state.js";
import { cartaoNaFrase, temNumeroDeCartao } from "./fatura-core.js";
import "./voice.css";

const recognitionClass = () => (typeof window === "undefined" ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

const ERRORS = {
  "not-allowed": "O microfone foi negado. Tudo bem: digite a frase abaixo.",
  "service-not-allowed": "O microfone foi negado. Tudo bem: digite a frase abaixo.",
  "no-speech": "Não ouvi nada. Toque em Falar gasto de novo ou digite a frase abaixo.",
  "audio-capture": "Não encontrei um microfone. Digite a frase abaixo.",
  network: "A transcrição de voz do navegador falhou (sem conexão?). Digite a frase abaixo.",
};

// Lançamento por voz: a voz é transcrita pelo próprio navegador (Web Speech API). Nenhum áudio vai para o servidor.
// Este componente só monta o formulário; quem salva é o formulário normal, com o toque em Salvar.
export default function VoiceEntry({ cards = [], abrirCartao, categories, defaultAccountId, today, onReady, onClose }) {
  const Recognition = useMemo(recognitionClass, []);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState(Recognition ? "" : "Seu navegador não suporta reconhecimento de voz. Digite a frase abaixo que eu monto o lançamento do mesmo jeito.");
  const [denied, setDenied] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const device = useMemo(() => detectDevice(typeof navigator === "undefined" ? "" : navigator.userAgent), []);
  const [guide, setGuide] = useState(() => defaultGuide(device));
  const [mode, setMode] = useState(() => defaultMode());
  const [pergunta, setPergunta] = useState(null); // cartão: { texto, opcoes, frase } ou { texto, alvo, acao }
  const recognition = useRef(null);
  const heard = useRef("");
  const buildRef = useRef(null);

  // Depois de negado, reconhece a liberação sozinho: quando a pessoa volta das configurações (foco/visibilidade) ou o navegador avisa a mudança.
  useEffect(() => {
    if (!denied) return undefined;
    let status = null;
    let alive = true;
    const liberar = () => { if (!alive) return; setDenied(false); setHelpOpen(false); setReady(true); setNotice(""); };
    const check = async () => { if ((await readMicPermission()) === "granted") liberar(); };
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    try { navigator.permissions?.query({ name: "microphone" }).then((result) => { status = result; if (!alive) return; result.onchange = check; }).catch(() => {}); } catch { /* sem suporte: só o botão "tentar de novo" */ }
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; if (status) status.onchange = null; window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", onVisible); };
  }, [denied]);

  useEffect(() => () => { heard.current = ""; try { recognition.current?.abort(); } catch { /* já parou */ } }, []);

  function listen() {
    if (!Recognition) return;
    setNotice("");
    setPergunta(null);
    setDenied(false);
    setReady(false);
    try {
      const instance = new Recognition();
      instance.lang = "pt-BR";
      instance.interimResults = true;
      instance.continuous = false;
      instance.onresult = (event) => { const spoken = Array.from(event.results).map((result) => result[0]?.transcript || "").join(" ").trim(); heard.current = spoken; setText(spoken); };
      instance.onerror = (event) => { setListening(false); setDenied(event.error === "not-allowed" || event.error === "service-not-allowed"); setNotice(ERRORS[event.error] || "Não consegui transcrever a voz. Digite a frase abaixo."); };
      instance.onend = () => { setListening(false); if (heard.current.trim()) buildRef.current?.(heard.current); };
      recognition.current = instance;
      heard.current = "";
      setListening(true);
      instance.start();
    } catch {
      setListening(false);
      setNotice("Não consegui usar o microfone. Digite a frase abaixo.");
    }
  }

  // "Já liberei, tentar de novo": se o navegador já mostra o microfone liberado, só destrava o botão; senão tenta ouvir de novo.
  async function retry() {
    if ((await readMicPermission()) === "granted") { setDenied(false); setHelpOpen(false); setReady(true); setNotice(""); return; }
    setHelpOpen(false);
    listen();
  }

  function stop() {
    try { recognition.current?.stop(); } catch { /* já parou */ }
    setListening(false);
  }

  // Ao terminar de falar, o lançamento já é montado sozinho (valor, descrição e categoria); o toque em Salvar continua sendo a confirmação.
  function build(said = text, escolhido = null) {
    const spoken = String(said).trim();
    if (!spoken) return;
    heard.current = "";
    stop();
    setPergunta(null); setNotice("");
    if (temNumeroDeCartao(spoken)) { setText(""); setNotice("Nunca fale nem digite o número completo do cartão. Diga só o nome dele."); return; }
    const ativos = cards.filter((c) => !c.archived), fala = cartaoNaFrase(spoken, ativos);
    const opcoes = { today, categories, prefs: loadPreferences(), defaultAccountId };
    let parsed = parseSpoken(spoken, opcoes), cartao = null;
    if (parsed.type === "despesa" && cards.length && /\bfatura\b/i.test(spoken)) { setPergunta({ texto: "Pagamento de fatura não é uma despesa nova: as compras já contaram. Pague pelo cartão, em Contas.", acao: "Abrir Cartões", alvo: { aba: "cartoes" } }); return; }
    if (parsed.type === "despesa" && fala.credito) {
      if (!ativos.length) { setPergunta({ texto: "Você ainda não tem cartão de crédito cadastrado. Crie o cartão e depois lance a compra.", acao: "Criar cartão", alvo: { novo: true } }); return; }
      cartao = escolhido || (fala.cartoes.length === 1 ? fala.cartoes[0] : !fala.nome && !fala.cartoes.length && ativos.length === 1 ? ativos[0] : null);
      if (!cartao) { setPergunta({ texto: fala.nome && !fala.cartoes.length ? "Não achei esse cartão. Em qual deles foi?" : "Em qual cartão foi?", opcoes: fala.cartoes.length ? fala.cartoes : ativos, frase: spoken }); return; }
      parsed = parseSpoken(spoken, { ...opcoes, tirar: fala.palavras });
    }
    const form = {
      ...createTransactionForm(parsed.type, parsed.date),
      description: parsed.description,
      amount: parsed.amount === null ? "" : String(parsed.amount),
      category: parsed.category,
      paymentMethod: cartao ? "Cartão de crédito" : parsed.paymentMethod || "Não informado",
      ...(cartao ? { cardId: cartao._id } : {}),
      accountId: parsed.accountId,
      status: "pago",
      origin: "manual",
    };
    const missing = [parsed.amount === null && "o valor", !parsed.category && "a categoria", !parsed.description && "a descrição"].filter(Boolean);
    const note = `Montei o lançamento a partir de “${spoken}”. ${missing.length ? `Não identifiquei ${missing.join(" e ")}: complete antes de salvar. ` : ""}Confira tudo e toque em Salvar.`;
    onReady(form, note, { description: parsed.description, amount: form.amount, category: parsed.category, accountId: parsed.accountId, keyword: parsed.keyword });
  }

  buildRef.current = build;

  return (
    <section className="panel voice-entry" aria-label="Lançamento por voz">
      <div className="panel-head">
        <div><span className="eyebrow">Lançamento por voz</span><h2>Fale o lançamento</h2></div>
        <button type="button" className="icon-close" aria-label="Fechar lançamento por voz" onClick={onClose}><X size={18} /></button>
      </div>
      <p className="voice-privacy">A voz é transcrita pelo seu navegador e nenhum áudio é gravado ou enviado. Nada é salvo sem o seu toque em Salvar.</p>
      {Recognition && (listening
        ? <button type="button" className="voice-mic is-listening" onClick={stop}><Square size={20} aria-hidden="true" /> Parar</button>
        : <button type="button" className={`voice-mic${ready ? " is-ready" : ""}`} onClick={listen}><Mic size={20} aria-hidden="true" /> Falar gasto</button>)}
      {listening && <p className="voice-status" role="status">Ouvindo… diga, por exemplo: “gastei 45 reais na farmácia”.</p>}
      {ready && <p className="voice-status" role="status">Microfone liberado! Toque em Falar gasto e diga o lançamento.</p>}
      {notice && (denied
        ? <button type="button" className="voice-notice voice-notice-button" onClick={() => setHelpOpen(true)}><span>{notice}</span><strong><CircleHelp size={16} aria-hidden="true" /> Toque aqui para ver como liberar o microfone</strong></button>
        : <p className="voice-notice" role="alert">{notice}</p>)}
      <label className="voice-field">Frase (pode corrigir)
        <textarea value={text} rows={2} placeholder="Ex.: gastei 45 reais na farmácia" onChange={(event) => setText(event.target.value)} />
      </label>
      {pergunta && <div className="voice-cartao" role="group" aria-label={pergunta.texto}><p role="alert">{pergunta.texto}</p>
        {pergunta.opcoes?.map((c) => <button type="button" key={c._id} onClick={() => build(pergunta.frase, c)}>{c.name}{c.last4 ? ` •••• ${c.last4}` : ""}</button>)}
        {pergunta.acao && <button type="button" onClick={() => abrirCartao?.(pergunta.alvo)}>{pergunta.acao}</button>}
      </div>}
      <button type="button" className="voice-build" disabled={!text.trim()} onClick={() => build()}>Montar lançamento</button>
      {helpOpen && createPortal(
        <div className="voice-help-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="voice-help" role="dialog" aria-modal="true" aria-labelledby="voice-help-title" onClick={(event) => event.stopPropagation()}>
            <div className="voice-help-head"><h3 id="voice-help-title">Como liberar o microfone</h3><button type="button" className="icon-close ghost-button" aria-label="Fechar ajuda" onClick={() => setHelpOpen(false)}><X size={18} /></button></div>
            <p className="voice-help-lead">O FinanFlow não consegue abrir as configurações do seu navegador nem do celular. Siga estes passos e volte aqui.</p>
            {device === "inapp" && <p className="voice-help-warn" role="note">{IN_APP_WARNING}</p>}
            <div className="voice-help-tabs" role="tablist" aria-label="Como você usa o FinanFlow">
              {MODES.map((item) => <button key={item.id} type="button" role="tab" aria-selected={mode === item.id} className={`ghost-button${mode === item.id ? " is-active" : ""}`} onClick={() => setMode(item.id)}>{item.label}</button>)}
            </div>
            {mode === "browser"
              ? <>
                <div className="voice-help-tabs voice-help-tabs-small" role="tablist" aria-label="Seu aparelho">
                  {DEVICES.map((item) => <button key={item.id} type="button" role="tab" aria-selected={guide === item.id} className={`ghost-button${guide === item.id ? " is-active" : ""}`} onClick={() => setGuide(item.id)}>{item.label}</button>)}
                </div>
                <ol className="voice-help-steps">{HELP_STEPS[guide].map((step) => <li key={step}>{step}</li>)}</ol>
              </>
              : <>
                <p className="voice-help-lead">Se você abre o FinanFlow pelo ícone na tela inicial, não existe cadeado. Libere pelos ajustes do celular:</p>
                <ol className="voice-help-steps">{APP_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
              </>}
            <p className="voice-help-note">Se preferir, feche esta ajuda e digite a frase: o lançamento é montado do mesmo jeito.</p>
            <button type="button" className="voice-help-retry ghost-button" onClick={retry}>Já liberei, tentar de novo</button>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
