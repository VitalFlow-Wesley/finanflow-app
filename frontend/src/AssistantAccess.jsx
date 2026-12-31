import { useEffect, useRef, useState } from "react";
import "./assistant-access.css";
import BotaoAcao from "./BotaoAcao.jsx";
import { API_URL } from "./app-shared.js";
import { buildAssistantInstructions } from "./assistant-instructions.js";

// Configurações → Conectar meu assistente. A chave aparece UMA vez, na criação; depois só a dica.
export default function AssistantAccess({ api, hasCouple = false, indisponivel = null, soRevogar = false }) {
  const [data, setData] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [name, setName] = useState("Javis"), [picked, setPicked] = useState(["read"]), [consent, setConsent] = useState(false), [scope, setScope] = useState("individual"), [validity, setValidity] = useState(90);
  const [permBusy, setPermBusy] = useState("");
  const [notice, setNotice] = useState(""), noticeRef = useRef(null);
  const [rowError, setRowError] = useState({ id: "", text: "" }); // resultado na linha da chave, não lá embaixo no formulário
  const [fresh, setFresh] = useState(null), [copied, setCopied] = useState(false), [freshInfo, setFreshInfo] = useState(null), [copiedGuide, setCopiedGuide] = useState(false), [log, setLog] = useState(null), [logError, setLogError] = useState("");
  const load = () => api("/api/assistant-keys").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return error && indisponivel ? <p className="aa-error" role="alert">{error}</p> : null;
  if (!data.available) return indisponivel;
  const toggle = (permission) => setPicked((list) => (list.includes(permission) ? list.filter((item) => item !== permission) : [...list, permission]));
  async function create(event) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api("/api/assistant-keys", { method: "POST", body: JSON.stringify({ name, permissions: picked, consent, validityDays: validity, scope: hasCouple ? scope : "individual" }) });
      setFresh(result.key); setFreshInfo({ permissions: result.item?.permissions || picked, scope: result.item?.scope || "individual" }); setConsent(false); setCopied(false); setCopiedGuide(false); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  // A confirmação fica depois da lista: sem isto, sai da tela ou fica atrás da barra de baixo.
  const showNotice = (block) => requestAnimationFrame(() => noticeRef.current?.scrollIntoView?.({ block }));
  async function revoke(item) {
    if (!window.confirm(`Revogar a chave "${item.name}"? O assistente perde o acesso na hora.`)) return false;
    setRowError({ id: "", text: "" }); setNotice("");
    await api(`/api/assistant-keys/${item.id}`, { method: "DELETE" });
    setNotice(`Chave "${item.name}" revogada.`); showNotice("center");
    window.setTimeout(() => load().then(() => showNotice("nearest")), 900);
  }
  async function setPermission(item, permission, value) {
    setRowError({ id: "", text: "" }); setNotice(""); setPermBusy(`${item.id}:${permission}`);
    try { await api(`/api/assistant-keys/${item.id}/permissions`, { method: "PATCH", body: JSON.stringify({ [permission]: value }) }); await load(); setRowError({ id: item.id, text: "Permissão salva.", ok: true }); }
    catch (e) { setRowError({ id: item.id, text: e.message }); } finally { setPermBusy(""); }
  }
  async function renew(item) {
    setRowError({ id: "", text: "" }); setNotice("");
    const result = await api(`/api/assistant-keys/${item.id}/renew`, { method: "POST", body: JSON.stringify({}) });
    setFresh(result.key); setFreshInfo({ permissions: result.item?.permissions || ["read"], scope: result.item?.scope || "individual" }); setCopied(false); setCopiedGuide(false);
    window.setTimeout(load, 900);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(fresh); setCopied(true); } catch { setError("Não consegui copiar. Selecione a chave e copie manualmente."); }
  }
  async function copyGuide() {
    // O texto é montado SEM a chave: ela fica no cofre seguro do assistente.
    try { await navigator.clipboard.writeText(buildAssistantInstructions({ baseUrl: API_URL || window.location.origin, ...freshInfo })); setCopiedGuide(true); } catch { setError("Não consegui copiar as instruções."); }
  }
  const active = data.keys.filter((item) => !item.revokedAt);
  const daysLeft = (item) => Math.max(0, Math.ceil((new Date(item.expiresAt) - Date.now()) / 86_400_000));
  // Plano sem assistente: as chaves param de funcionar, mas a pessoa ainda pode revogar.
  if (soRevogar && !active.length) return notice ? <p role="status">{notice}</p> : null;
  if (soRevogar) return <section className="settings-card assistant-access" aria-label="Chaves do assistente">
      <h2>Suas chaves</h2>
      <p>Elas não funcionam no plano atual. Você pode revogar as que não quer mais.</p>
      <ul className="aa-list">{active.map((item) => <li key={item.id}><div><strong>{item.name}</strong><small>{item.hint}</small></div><div className="aa-actions"><BotaoAcao className="aa-revoke" fazendo="Revogando..." fazer={() => revoke(item)} onErro={(text) => setRowError({ id: item.id, text })}>Revogar</BotaoAcao></div>{rowError.id === item.id && <p className="aa-error" role="alert">{rowError.text}</p>}</li>)}</ul>
      {notice && <p ref={noticeRef} role="status">{notice}</p>}
    </section>;
  const soon = active.filter((item) => item.state === "vencendo");
  const expired = active.filter((item) => item.state === "vencida");
  return (
    <section className="settings-card assistant-access" aria-label="Chaves do assistente">
      <h2>Chaves do assistente</h2>
      <p>Gere uma chave para um assistente (como o Javis) ler seus dados e lançar por você, <strong>só com as permissões que você marcar</strong>. Com editar e excluir ligados, ele mexe em qualquer lançamento, inclusive nos que você criou: tudo fica marcado como feito por ele, e o que ele excluir vai para a Lixeira. Ele nunca troca senha, apaga conta nem mexe em plano. Você pode revogar quando quiser.</p>
      {fresh && <div className="aa-fresh" role="alert">
        <strong>Copie agora: esta chave não será mostrada de novo.</strong>
        <code>{fresh}</code>
        <small>As instruções não incluem a chave: cadastre a chave no cofre seguro do Muse com o nome MINHA_CHAVE_FINANFLOW e cole o texto das instruções no assistente.</small>
        <div><button type="button" onClick={copy}>{copied ? "✓ Copiada" : "Copiar chave"}</button><button type="button" onClick={copyGuide}>{copiedGuide ? "✓ Instruções copiadas" : "Copiar instruções para o assistente"}</button><button type="button" onClick={() => setFresh(null)}>Já guardei</button></div>
      </div>}
      {(soon.length > 0 || expired.length > 0) && <p className="aa-warn" role="alert">
        {expired.length > 0 && <>A validade de {expired.length === 1 ? "uma chave terminou" : `${expired.length} chaves terminou`}: o assistente já não consegue usá-la. </>}
        {soon.length > 0 && <>{soon.length === 1 ? `A chave "${soon[0].name}" vence` : `${soon.length} chaves vencem`} em até 7 dias. </>}
        Toque em Renovar para gerar uma nova; a antiga continua no registro.
      </p>}
      {active.length > 0 && <ul className="aa-list">{active.map((item) => (
        <li key={item.id}><div><strong>{item.name}</strong><small>{item.hint} · {item.scope === "couple" ? "Espaço do casal" : "Só os meus dados"} · {item.permissions.map((p) => data.permissions[p]).join("; ")}</small><small className={item.state === "ativa" ? undefined : "aa-state"}>{item.state === "vencida" ? "Validade encerrada" : `Vence em ${daysLeft(item)} dia(s)`}{item.state === "vencendo" ? " — renove" : ""}</small><small>{item.lastUsedAt ? `Último uso: ${new Date(item.lastUsedAt).toLocaleString("pt-BR")} (${item.uses} chamadas)` : "Ainda não usada"}</small>{item.state !== "vencida" && <div className="aa-perms" role="group" aria-label={`Permissões de corrigir da chave ${item.name}`}>
          {[["edit_own", "Editar lançamentos"], ["delete_own", "Excluir lançamentos (vão para a lixeira)"]].map(([perm, label]) => <label key={perm} className="aa-toggle"><input type="checkbox" role="switch" checked={item.permissions.includes(perm)} disabled={permBusy === `${item.id}:${perm}`} onChange={(event) => setPermission(item, perm, event.target.checked)} /><span className="aa-switch" aria-hidden="true"><i /></span><span>{label}</span></label>)}
        </div>}</div><div className="aa-actions"><BotaoAcao className="aa-renew" fazendo="Renovando..." fazer={() => renew(item)} onErro={(text) => setRowError({ id: item.id, text })}>Renovar</BotaoAcao><BotaoAcao className="aa-revoke" fazendo="Revogando..." fazer={() => revoke(item)} onErro={(text) => setRowError({ id: item.id, text })}>Revogar</BotaoAcao></div>{rowError.id === item.id && <p className={rowError.ok ? "aj-status" : "aa-error"} role={rowError.ok ? "status" : "alert"}>{rowError.text}</p>}</li>
      ))}</ul>}
      {notice && <p ref={noticeRef} role="status">{notice}</p>}
      <form onSubmit={create}>
        <label>Nome da chave<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        {hasCouple && <fieldset><legend>Quais dados o assistente alcança</legend>
          <label className="aa-check"><input type="radio" name="aa-scope" checked={scope === "individual"} onChange={() => setScope("individual")} />Só os meus dados</label>
          <label className="aa-check"><input type="radio" name="aa-scope" checked={scope === "couple"} onChange={() => setScope("couple")} />Espaço do casal (ler, editar e excluir valem para os dois lados, conforme o que você marcar abaixo; o que ele lançar vai só para o meu espaço)</label>
        </fieldset>}
        <fieldset><legend>O que o assistente poderá fazer</legend>
          {Object.entries(data.permissions).map(([key, label]) => <label key={key} className="aa-check"><input type="checkbox" checked={picked.includes(key)} onChange={() => toggle(key)} />{label}</label>)}
        </fieldset>
        <label>Validade da chave<select value={validity} onChange={(e) => setValidity(Number(e.target.value))}><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option></select></label>
        <label className="aa-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Entendo que quem tiver esta chave poderá fazer isso na minha conta até eu revogar.</label>
        {error && <p className="aa-error" role="alert">{error}</p>}
        <button type="submit" data-acao={busy ? "working" : undefined} disabled={busy || !consent || !picked.length || !name.trim()}>{busy ? "Gerando..." : "Gerar chave"}</button>
      </form>
      <button type="button" className="aa-link" disabled={log === "abrindo"} onClick={() => { setLogError(""); setLog("abrindo"); api("/api/assistant-keys/log").then((r) => setLog(r.log)).catch((e) => { setLog(null); setLogError(e.message); }); }}>{log === "abrindo" ? "Abrindo registro..." : "Ver registro de ações do assistente"}</button>
      {logError && <p className="aa-error" role="alert">{logError}</p>}
      {Array.isArray(log) && <ul className="aa-log">{log.length === 0 ? <li>Nenhuma ação ainda.</li> : log.map((row, index) => <li key={index}><small>{new Date(row.at).toLocaleString("pt-BR")} · {row.origin}</small> {row.summary}</li>)}</ul>}
    </section>
  );
}
