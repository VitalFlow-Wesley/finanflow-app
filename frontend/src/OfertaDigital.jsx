import { useEffect, useRef, useState } from "react";
import { Fingerprint, ShieldCheck } from "lucide-react";
import { PasswordInput } from "./app-parts.jsx";
import { api } from "./app-shared.js";
import { deveOferecer, lerMarca, marcarDispensa } from "./digital-oferta.js";
import { addPasskey, passkeyAvailable } from "./passkey.js";
import { passkeyMessage } from "./passkey-message.js";
import "./oferta-digital.css";

const semAbertura = async () => { while (document.getElementById("abertura")) await new Promise((resolve) => setTimeout(resolve, 100)); };

// Pergunta feita logo depois de entrar. Não mostra nada enquanto confere se faz sentido perguntar.
export default function OfertaDigital({ userId, onClose }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askPassword, setAskPassword] = useState(false); // só se já passaram 15 minutos da entrada
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef(null);

  useEffect(() => {
    let left = false;
    (async () => {
      const offer = await passkeyAvailable() && deveOferecer(lerMarca(userId), (await api("/api/me/passkeys")).items || []);
      if (offer) await semAbertura();
      if (left) return;
      if (offer) setOpen(true); else onClose();
    })().catch(() => { if (!left) onClose(); });
    return () => { left = true; };
  }, [userId]);
  useEffect(() => { if (open) dialog.current.showModal(); }, [open]);

  function notNow() {
    marcarDispensa(userId);
    onClose();
  }

  async function activate(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await addPasskey(askPassword ? password : undefined);
      onClose("Digital ativada. Na próxima vez, toque no botão da digital ao lado de Entrar.");
    } catch (failure) {
      if (["NotAllowedError", "AbortError"].includes(failure.name)) return onClose("Tudo bem, a digital não foi ativada. Quando quiser, ative em Configurações → Segurança.");
      if (failure.name === "InvalidStateError") return onClose(passkeyMessage(failure, "ativar"));
      if (failure.code === "PASSKEY_PASSWORD_REQUIRED") setAskPassword(true);
      setError(passkeyMessage(failure, "ativar"));
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <dialog ref={dialog} className="oferta-digital" aria-labelledby="oferta-digital-titulo" aria-describedby="oferta-digital-texto" onCancel={(event) => { event.preventDefault(); if (!busy) notNow(); }}>
      <form onSubmit={activate}>
        <span className="od-icone" aria-hidden="true"><Fingerprint size={44} /></span>
        <h2 id="oferta-digital-titulo">Entrar com digital?</h2>
        <div id="oferta-digital-texto">
          <p>Entre mais rápido e com mais segurança, sem precisar do Google ou da senha toda vez.</p>
          <p className="od-seguro"><ShieldCheck size={22} aria-hidden="true" /><span>Sua digital fica no seu aparelho e <strong>nunca é enviada para nós</strong>.</span></p>
          <p className="od-depois">Você pode desativar quando quiser em Configurações.</p>
        </div>
        {askPassword && <PasswordInput id="oferta-digital-senha" label="Sua senha" value={password} onChange={setPassword} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="current-password" />}
        {error && <p className="od-erro" role="alert">{error}</p>}
        <button type="submit" className="od-ativar" data-acao={busy ? "working" : undefined} disabled={busy}>{busy ? "Aguarde..." : "Ativar digital"}</button>
        <button type="button" className="od-nao" disabled={busy} onClick={notNow}>Agora não</button>
      </form>
    </dialog>
  );
}
