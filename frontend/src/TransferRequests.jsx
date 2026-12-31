import "./carregando.css";
import { Carga } from "./Carga.jsx";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Info, Search, UserRound } from "lucide-react";
import MoneyInput from "./MoneyInput.jsx";
import { money } from "./app-shared.js";
import "./transfer-requests.css";

const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const acaoEstado = (done, busy, id) => (done === id ? "done" : busy === id ? "working" : undefined);

// Pedidos de transferência entre pessoas: só controle, sem dinheiro real.
// Pendente não mexe em saldo; só o aceite lança (saída no remetente, entrada no destinatário).
const STATUS = { pending: "Pendente", accepted: "Aceito", declined: "Recusado", canceled: "Cancelado" };
const when = (value) => (value ? new Date(value).toLocaleDateString("pt-BR") : "");

export default function TransferRequests({ api, accounts = [], onClose, onChanged, setMessage, startCreating = false }) {
  const active = accounts.filter((account) => !account.archived);
  const primary = active.find((account) => account.isPrimary) || active[0];
  const [tab, setTab] = useState("received");
  const [data, setData] = useState({ received: [], sent: [] });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");
  const [doing, setDoing] = useState(""); // qual botão do pedido está trabalhando
  const estado = (id, action) => (doing === action ? acaoEstado(done, busy, id) : undefined);
  const texto = (id, action, fazendo, nome) => ({ done: "✓ Pronto", working: fazendo })[estado(id, action)] || nome;
  const [creating, setCreating] = useState(startCreating);
  const [accepting, setAccepting] = useState("");
  const [destination, setDestination] = useState(String(primary?._id || ""));
  const [error, setError] = useState("");
  const [form, setForm] = useState({ publicId: "", amount: "", fromAccountId: String(primary?._id || ""), note: "" });
  const [person, setPerson] = useState(null);

  useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = previous; }; }, []);

  async function load() {
    try { setData(await api("/api/transfer-requests")); setError(""); } catch (e) { setError(e.message || "Não foi possível carregar os pedidos."); }
    setLoaded(true);
  }
  useEffect(() => { load(); }, []);

  async function act(id, action, body, success) {
    setBusy(id); setDoing(action); setError("");
    try {
      await api(`/api/transfer-requests/${id}/${action}`, { method: "POST", body: JSON.stringify(body || {}) });
      setDone(id); await pausa(850); setDone("");
      setAccepting("");
      await load();
      await onChanged?.();
      setMessage?.(success);
    } catch (e) { await load(); setError(e.message || "Não foi possível concluir."); } // o erro vem depois: recarregar a lista limpava o aviso
    setBusy("");
  }

  async function lookup() {
    setError(""); setPerson(null); setBusy("lookup");
    const id = form.publicId.trim().toUpperCase();
    try { setPerson((await api(`/api/transfer-requests/lookup/${encodeURIComponent(id)}`)).person); } catch (e) { setError(e.message || "Pessoa não encontrada."); }
    setBusy("");
  }

  async function send(event) {
    event.preventDefault();
    if (!person) return;
    setBusy("new"); setError("");
    try {
      await api("/api/transfer-requests", { method: "POST", body: JSON.stringify({ toPublicId: person.publicId, amount: Number(form.amount), fromAccountId: form.fromAccountId, note: form.note.trim() }) });
      setDone("new"); await pausa(850); setDone("");
      setCreating(false); setPerson(null); setForm({ publicId: "", amount: "", fromAccountId: String(primary?._id || ""), note: "" });
      setTab("sent"); await load();
      setMessage?.("Pedido enviado. O saldo só muda se a pessoa aceitar.");
    } catch (e) { setError(e.message || "Não foi possível enviar o pedido."); }
    setBusy("");
  }

  const missing = [!person && "buscar e confirmar a pessoa pelo ID", !(Number(form.amount) > 0) && "informar o valor", !form.fromAccountId && "escolher a conta de origem"].filter(Boolean);
  const list = tab === "received" ? data.received : data.sent;
  const pending = list.filter((item) => item.status === "pending");
  const history = list.filter((item) => item.status !== "pending");

  const row = (item) => (
    <li key={item.id} className={`tr-item tr-${item.status}`}>
      <span className="tr-avatar" aria-hidden="true"><UserRound size={18} /></span>
      <div className="tr-info">
        <strong>{item.counterpart.name}</strong>
        <small>{item.direction === "received" ? "quer te enviar" : "para"} · {when(item.respondedAt || item.createdAt)}{item.note ? ` · ${item.note}` : ""}</small>
      </div>
      <div className="tr-side">
        <b data-money>{money(item.amount)}</b>
        <span className={`tr-badge tr-badge-${item.status}`}>{STATUS[item.status]}</span>
      </div>
      {item.status === "pending" && item.direction === "received" && (
        <div className="tr-actions">
          {accepting === item.id ? (
            <>
              {active.length > 1 && <label className="tr-dest">Receber em<select aria-label="Conta que vai receber" value={destination} onChange={(e) => setDestination(e.target.value)}>{active.map((account) => <option key={account._id} value={account._id}>{account.name}</option>)}</select></label>}
              <button type="button" className="tr-primary" data-acao={estado(item.id, "accept")} disabled={busy === item.id} onClick={() => act(item.id, "accept", { accountId: destination }, "Transferência aceita. O valor entrou na sua conta.")}>{texto(item.id, "accept", "Aceitando...", "Confirmar")}</button>
              <button type="button" className="tr-secondary" disabled={busy === item.id} onClick={() => setAccepting("")}>Voltar</button>
            </>
          ) : (
            <>
              <button type="button" className="tr-primary" data-acao={estado(item.id, "accept")} disabled={busy === item.id} onClick={() => (active.length > 1 ? (setAccepting(item.id), setDestination(String(primary?._id || ""))) : act(item.id, "accept", { accountId: String(active[0]?._id || "") }, "Transferência aceita. O valor entrou na sua conta."))}>{texto(item.id, "accept", "Aceitando...", "Aceitar")}</button>
              <button type="button" className="tr-secondary" data-acao={estado(item.id, "decline")} disabled={busy === item.id} onClick={() => act(item.id, "decline", {}, "Pedido recusado. Nenhum saldo mudou.")}>{texto(item.id, "decline", "Recusando...", "Recusar")}</button>
            </>
          )}
        </div>
      )}
      {item.status === "pending" && item.direction === "sent" && (
        <div className="tr-actions"><button type="button" className="tr-secondary" data-acao={estado(item.id, "cancel")} disabled={busy === item.id} onClick={() => act(item.id, "cancel", {}, "Pedido cancelado.")}>{texto(item.id, "cancel", "Cancelando...", "Cancelar pedido")}</button></div>
      )}
    </li>
  );

  return createPortal(
    <div className="transfer-screen tr-screen" role="dialog" aria-modal="true" aria-labelledby="tr-title">
      <header className="transfer-head">
        <button className="transfer-back" type="button" onClick={creating && !startCreating ? () => { setCreating(false); setError(""); } : onClose} aria-label={creating ? "Voltar aos pedidos" : "Fechar pedidos de transferência"}><ChevronLeft size={22} aria-hidden="true" /></button>
        <div><h2 id="tr-title">{creating ? "Nova transferência" : "Pedidos de transferência"}</h2><p>{creating ? "Para outra pessoa, pelo ID" : "Entre pessoas, só com aceite"}</p></div>
      </header>
      {error && <p className="form-error tr-error" role="alert">{error}</p>}
      {creating ? (
        <form className="transfer-body tr-form" onSubmit={send}>
          <label className="tr-field">ID da pessoa
            <span className="tr-idrow"><input value={form.publicId} onChange={(e) => { setForm({ ...form, publicId: e.target.value.toUpperCase() }); setPerson(null); }} placeholder="FF-XXXXXXXX" maxLength={11} autoCapitalize="characters" autoComplete="off" />
              <button type="button" className="tr-secondary" data-acao={acaoEstado("", busy, "lookup")} disabled={busy === "lookup" || !/^FF-[A-Za-z0-9]{8}$/.test(form.publicId.trim())} onClick={lookup}><Search size={16} aria-hidden="true" /> {busy === "lookup" ? "Buscando..." : "Buscar"}</button></span>
          </label>
          {person && <p className="tr-person" role="status"><UserRound size={18} aria-hidden="true" /> <span><b>{person.name}</b><small>{person.publicId}</small></span></p>}
          <label className="tr-field">Valor<MoneyInput aria-label="Valor" value={form.amount} onValue={(amount) => setForm({ ...form, amount })} /></label>
          <label className="tr-field">Sair da conta<select aria-label="Conta de origem" value={form.fromAccountId} onChange={(e) => setForm({ ...form, fromAccountId: e.target.value })}>{active.map((account) => <option key={account._id} value={account._id}>{account.name}</option>)}</select></label>
          <label className="tr-field">Mensagem (opcional)<input value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Ex.: rateio do jantar" /></label>
          <p className="transfer-note" role="note"><Info size={18} aria-hidden="true" /><span><b>Apenas controle:</b> o pedido fica pendente e não muda o saldo de ninguém. Se a pessoa aceitar, o valor sai da sua conta e entra na dela, sem contar como receita nem despesa.</span></p>
          <button className="transfer-submit" data-acao={acaoEstado(done, busy, "new")} disabled={busy === "new" || !person || !(Number(form.amount) > 0) || !form.fromAccountId}>{done === "new" ? "✓ Pronto" : busy === "new" ? "Enviando..." : "Enviar pedido"}</button>
          {missing.length > 0 && <p className="tr-missing" role="status">Falta: {missing.join(", ")}.</p>}
        </form>
      ) : (
        <div className="tr-body">
          <div className="tr-tabs" role="tablist" aria-label="Pedidos">
            <button type="button" role="tab" aria-selected={tab === "received"} className={tab === "received" ? "on" : ""} onClick={() => setTab("received")}>Para receber{data.received.some((i) => i.status === "pending") ? <i className="tr-dot" aria-label="pendentes" /> : null}</button>
            <button type="button" role="tab" aria-selected={tab === "sent"} className={tab === "sent" ? "on" : ""} onClick={() => setTab("sent")}>Enviados</button>
          </div>
          {!loaded ? <Carga tipo="lista" rotulo="Carregando pedidos…" /> : (
            <>
              <h3 className="tr-h">{tab === "received" ? "Pedidos pendentes" : <>{pending.length > 0 && <span className="cg-mini" aria-hidden="true" />}Aguardando resposta</>}</h3>
              {pending.length ? <ul className="tr-list">{pending.map(row)}</ul> : <p className="tr-empty">{tab === "received" ? "Nenhum pedido esperando você." : "Nenhum pedido aguardando resposta."}</p>}
              <h3 className="tr-h">Histórico</h3>
              {history.length ? <ul className="tr-list">{history.map(row)}</ul> : <p className="tr-empty">Ainda não há pedidos respondidos.</p>}
            </>
          )}
          <button type="button" className="transfer-submit tr-new" disabled={!active.length} onClick={() => { setCreating(true); setError(""); }}>Nova transferência para pessoa</button>
          {!active.length && <p className="tr-empty">Crie uma conta para enviar ou receber.</p>}
        </div>
      )}
    </div>,
    document.body
  );
}
