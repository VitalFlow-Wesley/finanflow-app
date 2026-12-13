import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { loadPreferences, parseSpoken } from "./voice-parse.js";
import { createTransactionForm } from "./form-state.js";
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
export default function VoiceEntry({ categories, defaultAccountId, today, onReady, onClose }) {
  const Recognition = useMemo(recognitionClass, []);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState(Recognition ? "" : "Seu navegador não suporta reconhecimento de voz. Digite a frase abaixo que eu monto o lançamento do mesmo jeito.");
  const recognition = useRef(null);

  useEffect(() => () => { try { recognition.current?.abort(); } catch { /* já parou */ } }, []);

  function listen() {
    if (!Recognition) return;
    setNotice("");
    try {
      const instance = new Recognition();
      instance.lang = "pt-BR";
      instance.interimResults = true;
      instance.continuous = false;
      instance.onresult = (event) => setText(Array.from(event.results).map((result) => result[0]?.transcript || "").join(" ").trim());
      instance.onerror = (event) => { setListening(false); setNotice(ERRORS[event.error] || "Não consegui transcrever a voz. Digite a frase abaixo."); };
      instance.onend = () => setListening(false);
      recognition.current = instance;
      setListening(true);
      instance.start();
    } catch {
      setListening(false);
      setNotice("Não consegui usar o microfone. Digite a frase abaixo.");
    }
  }

  function stop() {
    try { recognition.current?.stop(); } catch { /* já parou */ }
    setListening(false);
  }

  function build() {
    const spoken = text.trim();
    if (!spoken) return;
    stop();
    const parsed = parseSpoken(spoken, { today, categories, prefs: loadPreferences(), defaultAccountId });
    const form = {
      ...createTransactionForm(parsed.type, parsed.date),
      description: parsed.description,
      amount: parsed.amount === null ? "" : String(parsed.amount),
      category: parsed.category,
      accountId: parsed.accountId,
      status: "pago",
      origin: "manual",
    };
    const missing = [parsed.amount === null && "o valor", !parsed.category && "a categoria", !parsed.description && "a descrição"].filter(Boolean);
    const note = `Montei o lançamento a partir de “${spoken}”. ${missing.length ? `Não identifiquei ${missing.join(" e ")}: complete antes de salvar. ` : ""}Confira tudo e toque em Salvar.`;
    onReady(form, note, { description: parsed.description, amount: form.amount, category: parsed.category, accountId: parsed.accountId, keyword: parsed.keyword });
  }

  return (
    <section className="panel voice-entry" aria-label="Lançamento por voz">
      <div className="panel-head">
        <div><span className="eyebrow">Lançamento por voz</span><h2>Fale o lançamento</h2></div>
        <button type="button" className="icon-close" aria-label="Fechar lançamento por voz" onClick={onClose}><X size={18} /></button>
      </div>
      <p className="voice-privacy">A voz é transcrita pelo seu navegador e nenhum áudio é gravado ou enviado. Nada é salvo sem o seu toque em Salvar.</p>
      {Recognition && (listening
        ? <button type="button" className="voice-mic is-listening" onClick={stop}><Square size={20} aria-hidden="true" /> Parar</button>
        : <button type="button" className="voice-mic" onClick={listen}><Mic size={20} aria-hidden="true" /> Falar gasto</button>)}
      {listening && <p className="voice-status" role="status">Ouvindo… diga, por exemplo: “gastei 45 reais na farmácia”.</p>}
      {notice && <p className="voice-notice" role="alert">{notice}</p>}
      <label className="voice-field">Frase (pode corrigir)
        <textarea value={text} rows={2} placeholder="Ex.: gastei 45 reais na farmácia" onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" className="voice-build" disabled={!text.trim()} onClick={build}>Montar lançamento</button>
    </section>
  );
}
