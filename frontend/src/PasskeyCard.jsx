import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { PasswordInput } from "./app-parts.jsx";
import { api, readStoredUser } from "./app-shared.js";
import { lerMarca, marcarDispensa } from "./digital-oferta.js";
import { addPasskey, passkeyAvailable } from "./passkey.js";
import { passkeyMessage } from "./passkey-message.js";

const day = (value) => new Date(value).toLocaleDateString("pt-BR");

// Configurações → Segurança: ativar a digital neste aparelho e remover as que já existem.
export default function PasskeyCard({ hasPassword }) {
  const [items, setItems] = useState([]);
  const [available, setAvailable] = useState(null);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    passkeyAvailable().then(setAvailable);
    api("/api/me/passkeys").then((data) => setItems(data.items || [])).catch((error) => setMessage(error.message));
  }, []);

  async function activate(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const item = await addPasskey(password);
      setItems((current) => [item, ...current]);
      setPassword("");
      setMessage("Digital ativada. Na próxima vez, toque no botão da digital ao lado de Entrar.");
    } catch (error) {
      setMessage(passkeyMessage(error, "ativar"));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (removing !== item.id) return setRemoving(item.id); // o primeiro toque só pergunta
    setBusy(true);
    setMessage("");
    try {
      await api(`/api/me/passkeys/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((row) => row.id !== item.id));
      const pessoa = readStoredUser()?.id;
      if (lerMarca(pessoa).ativa === item.id) marcarDispensa(pessoa); // desativou aqui: não perguntar logo na próxima entrada
      setMessage("Removida. Ela não abre mais sua conta.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
      setRemoving("");
    }
  }

  return (
    <section className="aj-card aj-digital">
      <h2 className="aj-card-title"><Fingerprint size={20} aria-hidden="true" />Digital ou Face ID</h2>
      <p>Entre sem digitar a senha. Sua digital e seu rosto nunca saem do seu aparelho.</p>
      {items.length > 0 && <ul className="aj-digital-list">{items.map((item) => <li key={item.id}>
        <span><strong>{item.name}</strong><small>{item.lastUsedAt ? `Último uso em ${day(item.lastUsedAt)}` : `Ativada em ${day(item.createdAt)}`}</small></span>
        <button type="button" className="aj-pill" data-acao={busy && removing === item.id ? "working" : undefined} disabled={busy} aria-label={removing === item.id ? (busy ? "Removendo..." : "Confirmar remoção") : `Remover ${item.name}`} onClick={() => remove(item)}>{removing !== item.id ? "Remover" : busy ? "Removendo..." : "Confirmar remoção"}</button>
      </li>)}</ul>}
      {available === false && <p>Este aparelho ou navegador não tem digital nem Face ID disponível.</p>}
      {available && <form className="aj-form" onSubmit={activate}>
        {hasPassword && <PasswordInput id="passkey-password" label="Sua senha" value={password} onChange={setPassword} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="current-password" />}
        <button className="aj-main" data-acao={busy ? "working" : undefined} disabled={busy}>{busy ? "Aguarde..." : "Ativar neste aparelho"}</button>
      </form>}
      {message && <div className="aj-status" role="status" aria-live="polite">{message}</div>}
    </section>
  );
}
