import { useEffect, useState } from "react";
import "./assistant-access.css";

// Configurações → Acesso do assistente. A chave aparece UMA vez, na criação; depois só a dica.
export default function AssistantAccess({ api }) {
  const [data, setData] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [name, setName] = useState("Javis"), [picked, setPicked] = useState(["read"]), [consent, setConsent] = useState(false);
  const [fresh, setFresh] = useState(null), [copied, setCopied] = useState(false), [log, setLog] = useState(null);
  const load = () => api("/api/assistant-keys").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!data?.available) return null;
  const toggle = (permission) => setPicked((list) => (list.includes(permission) ? list.filter((item) => item !== permission) : [...list, permission]));
  async function create(event) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api("/api/assistant-keys", { method: "POST", body: JSON.stringify({ name, permissions: picked, consent }) });
      setFresh(result.key); setConsent(false); setCopied(false); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function revoke(item) {
    if (!window.confirm(`Revogar a chave "${item.name}"? O assistente perde o acesso na hora.`)) return;
    setError("");
    try { await api(`/api/assistant-keys/${item.id}`, { method: "DELETE" }); await load(); } catch (e) { setError(e.message); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(fresh); setCopied(true); } catch { setError("Não consegui copiar. Selecione a chave e copie manualmente."); }
  }
  const active = data.keys.filter((item) => !item.revokedAt);
  return (
    <section className="settings-card assistant-access" aria-label="Acesso do assistente">
      <h2>Acesso do assistente</h2>
      <p>Gere uma chave para um assistente (como o Javis) ler seus dados e lançar por você, <strong>só com as permissões que você marcar</strong>. Ele nunca troca senha, apaga conta nem mexe em plano. Você pode revogar quando quiser.</p>
      {fresh && <div className="aa-fresh" role="alert">
        <strong>Copie agora: esta chave não será mostrada de novo.</strong>
        <code>{fresh}</code>
        <div><button type="button" onClick={copy}>{copied ? "✓ Copiada" : "Copiar chave"}</button><button type="button" onClick={() => setFresh(null)}>Já guardei</button></div>
      </div>}
      {active.length > 0 && <ul className="aa-list">{active.map((item) => (
        <li key={item.id}><div><strong>{item.name}</strong><small>{item.hint} · {item.permissions.map((p) => data.permissions[p]).join("; ")}</small><small>{item.lastUsedAt ? `Último uso: ${new Date(item.lastUsedAt).toLocaleString("pt-BR")} (${item.uses} chamadas)` : "Ainda não usada"}</small></div><button type="button" className="aa-revoke" onClick={() => revoke(item)}>Revogar</button></li>
      ))}</ul>}
      <form onSubmit={create}>
        <label>Nome da chave<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <fieldset><legend>O que o assistente poderá fazer</legend>
          {Object.entries(data.permissions).map(([key, label]) => <label key={key} className="aa-check"><input type="checkbox" checked={picked.includes(key)} onChange={() => toggle(key)} />{label}</label>)}
        </fieldset>
        <label className="aa-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Entendo que quem tiver esta chave poderá fazer isso na minha conta até eu revogar.</label>
        {error && <p className="aa-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy || !consent || !picked.length || !name.trim()}>{busy ? "Gerando..." : "Gerar chave"}</button>
      </form>
      <button type="button" className="aa-link" onClick={() => api("/api/assistant-keys/log").then((r) => setLog(r.log)).catch((e) => setError(e.message))}>Ver registro de ações do assistente</button>
      {log && <ul className="aa-log">{log.length === 0 ? <li>Nenhuma ação ainda.</li> : log.map((row, index) => <li key={index}><small>{new Date(row.at).toLocaleString("pt-BR")} · {row.origin}</small> {row.summary}</li>)}</ul>}
    </section>
  );
}
