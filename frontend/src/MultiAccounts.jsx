import { localToday } from "./form-state.js";
import { TituloComSimbolo } from "./Simbolo.jsx";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import MoneyInput from "./MoneyInput.jsx";
import NewAccountForm from "./NewAccountForm.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import OndeFica from "./OndeFica.jsx";
import { ehDinheiro, lugarDe, nomeDoLugar } from "./carteira.js";
import BankPicker, { BankMark } from "./BankPicker.jsx";
import { accountNameFor, bankName, cardName } from "./banks.js";
import { loadOrder, moveItem, orderKey, saveOrder, sortByOrder } from "./account-order.js";
import useDragReorder from "./useDragReorder.js";
import FormScreen from "./FormScreen.jsx";
import Bloqueio from "./Bloqueio.jsx";
import "./contas-modelo.css";
import { Eye, EyeOff, GripVertical, ArrowLeftRight, Archive, ArchiveRestore, ChevronRight, ChevronUp, Coins, CreditCard, GitMerge, History, Landmark, Pencil, PiggyBank, Plus, Star, Trash2, TrendingUp, Wallet } from "lucide-react";
import { calculateAccountBalances, defaultAccountId } from "./account-balances.js";
import { isMealTransaction } from "./finance.js";
import { acao, flashSaved, pause, useSaved } from "./saved-flash.js";
import { formatBRL } from "./brl.js";
import { Carga } from "./Carga.jsx";
import "./carregando.css";
const TransferRequests = lazy(() => import("./TransferRequests.jsx"));

// Tela de Contas do recurso Multiconta (só aparece com a chave ligada, no modo individual).
const MAX_ACCOUNTS = 6;
const DOTS = ["#8A2BE2", "#E67E22", "#1A73E8", "#2E7D5B", "#C0392B", "#D1A64B"];
const money = formatBRL;
const KINDS = [["corrente", "Conta corrente"], ["poupanca", "Poupança"], ["cartao", "Cartão"], ["investimento", "Investimento"], ["dinheiro", "Dinheiro"], ["outro", "Outro"]];
const ICONS = { banco: Landmark, carteira: Wallet, cartao: CreditCard, cofre: PiggyBank, moeda: Coins, grafico: TrendingUp };
const ICON_NAMES = [["banco", "Banco"], ["carteira", "Carteira"], ["cartao", "Cartão"], ["cofre", "Cofre"], ["moeda", "Moeda"], ["grafico", "Gráfico"]];
const COLORS = ["#D1A64B", "#2E7D5B", "#1A73E8", "#8A2BE2", "#C0392B", "#E67E22"];
const kindLabel = (kind) => KINDS.find(([value]) => value === kind)?.[1] || "Conta corrente";
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

const shiftMonth = (key, delta) => { const [y, m] = key.split("-").map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthName = (key) => new Date(`${key}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const currentMonth = () => localToday().slice(0, 7);

export default function MultiAccounts({ accounts, transactions, api, spaceId, reload, setMessage, onNewTransaction, onTransfer, dataReady = true, hideValues = false, onToggleHide, userId, bloqueio }) {
  const hide = (text) => (hideValues ? "••••" : text);
  const savedCreate = useSaved("account-create");
  const savedEdit = useSaved("account-edit");
  const savedDelete = useSaved("account-delete");
  const savedMerge = useSaved("account-merge");
  const cardRefs = useRef(new Map());
  const [selectedId, setSelectedId] = useState(null);
  const [statementOpen, setStatementOpen] = useState(false);
  const [month, setMonth] = useState(currentMonth);
  const [busy, setBusy] = useState(false);
  const [primaryBusy, setPrimaryBusy] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", balance: "", kind: "corrente", bankCode: "", principal: true });
  const [formError, setFormError] = useState("");
  const [dupConfirm, setDupConfirm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [merging, setMerging] = useState(null);
  const [deletedAccounts, setDeletedAccounts] = useState([]);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [pendingRequests, setPendingRequests] = useState(0);
  const loadPendingRequests = () => api("/api/transfer-requests").then((data) => setPendingRequests(data.pendingReceived || 0)).catch(() => setPendingRequests(0));
  useEffect(() => { loadPendingRequests(); }, [spaceId]);

  const balances = useMemo(() => calculateAccountBalances(accounts, transactions), [accounts, transactions]);
  const balanceById = useMemo(() => new Map(balances.accounts.map((item) => [String(item.id), item.balance])), [balances]);
  const active = accounts.filter((account) => !account.archived);
  const primaryId = defaultAccountId(accounts);
  const archived = accounts.filter((account) => account.archived);
  const atLimit = active.length >= MAX_ACCOUNTS;
  const semVaga = Boolean(bloqueio) && accounts.length > 0; // plano com 1 conta: a trava é só para criar outra
  const base = `/api/spaces/${spaceId}/accounts`;
  // Ordem escolhida arrastando: salva por usuário e espaço; contas novas entram no fim.
  const storeKey = orderKey(userId, spaceId);
  const [order, setOrder] = useState(() => loadOrder(storeKey));
  useEffect(() => { setOrder(loadOrder(storeKey)); }, [storeKey]);
  const ordered = sortByOrder(active, order);
  const [moved, setMoved] = useState("");
  const handleRefs = useRef(new Map());
  function reorder(from, to, id) {
    const next = moveItem(ordered.map((item) => String(item._id)), from, to);
    saveOrder(storeKey, next);
    setOrder(next);
    const account = ordered[from];
    setMoved(`${account?.name || "Conta"} movida para a posição ${to + 1} de ${next.length}.`);
    requestAnimationFrame(() => handleRefs.current.get(id)?.focus?.());
  }
  const { drag, handlers } = useDragReorder({ items: ordered, getEl: (id) => cardRefs.current.get(id), onReorder: reorder });

  async function loadDeleted() {
    try {
      const data = await api(`${base}/deleted`);
      setDeletedAccounts(data.deleted || []);
    } catch {
      setDeletedAccounts([]);
    }
  }
  useEffect(() => { if (spaceId) loadDeleted(); }, [spaceId]);

  useEffect(() => { setDupConfirm(false); }, [form.bankCode]);

  async function run(action, success, after) {
    setBusy(true);
    setFormError("");
    try {
      await action();
      await reload();
      await loadDeleted();
      setMessage(success);
      after?.();
    } catch (error) {
      setFormError(error.message);
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  // O nome vem do banco escolhido. Ao terminar, fecha o formulário e volta para a lista de Contas com a conta nova.
  function submitCreate(event, confirmed = false) {
    event?.preventDefault?.();
    const code = form.bankCode;
    const dinheiro = ehDinheiro(form);
    if (!code && !dinheiro) return setFormError("Escolha o banco da conta.");
    const balance = form.balance === "" ? 0 : Number(form.balance);
    if (!Number.isFinite(balance)) return setFormError("Informe um saldo inicial válido.");
    if (!dinheiro && !confirmed && active.some((account) => account.bankCode === code)) { setDupConfirm(true); return; }
    const name = dinheiro ? nomeDoLugar(form, accounts) : accountNameFor(code, accounts);
    run(async () => {
      const created = await api(base, { method: "POST", body: JSON.stringify({ name, balance, kind: form.kind || "corrente", icon: form.icon || "", bankCode: code }) });
      if (form.principal !== false && created?.account && !created.account.isPrimary) await api(`${base}/${created.account._id}/primary`, { method: "POST", body: JSON.stringify({}) });
      flashSaved("account-create"); await pause();
      setForm({ name: "", balance: "", kind: "corrente", bankCode: "", principal: true });
      setCreating(false);
      setDupConfirm(false);
    }, `Conta ${name} criada.`);
  }

  function submitEdit(event) {
    event.preventDefault();
    const name = ehDinheiro(editing) ? nomeDoLugar(editing, accounts, editing.id) : editing.bankCode && editing.bankCode !== editing.origBank ? accountNameFor(editing.bankCode, accounts, editing.id) : editing.name.trim();
    if (!name) return setFormError("Escolha o banco da conta.");
    const balance = editing.balance === "" ? 0 : Number(editing.balance);
    if (!Number.isFinite(balance)) return setFormError("Informe um saldo inicial válido.");
    run(async () => {
      await api(`${base}/${editing.id}`, { method: "PUT", body: JSON.stringify({ name, balance, kind: editing.kind, color: editing.color || "", icon: editing.icon || "", bankCode: editing.bankCode || "" }) });
      flashSaved("account-edit");
    }, "Conta atualizada.", () => window.setTimeout(() => setEditing(null), 900));
  }

  async function setArchived(account, value) {
    await api(`${base}/${account._id}`, { method: "PUT", body: JSON.stringify({ archived: value }) });
    // A conta muda de lista: espera o "✓ Pronto" aparecer antes de ela sair do lugar.
    window.setTimeout(() => reload().catch((error) => setMessage(error.message)), 900);
    setMessage(value ? `Conta ${account.name} arquivada.` : `Conta ${account.name} reativada.`);
  }

  function confirmDelete(account) {
    run(async () => {
      await api(`${base}/${account._id}`, { method: "DELETE", body: JSON.stringify({ confirmName: deleting.confirm }) });
      flashSaved("account-delete", 900); await pause(900);
      setDeleting(null);
      setSelectedId(null);
    }, `Conta ${account.name} excluída.`);
  }

  useEffect(() => {
    if (!merging?.toId) return undefined;
    let alive = true;
    api(`${base}/merge`, { method: "POST", body: JSON.stringify({ fromAccountId: merging.id, toAccountId: merging.toId, dryRun: true }) })
      .then((data) => { if (alive) setMerging((current) => (current && current.toId === merging.toId ? { ...current, preview: data.preview, error: "" } : current)); })
      .catch((error) => { if (alive) setMerging((current) => (current ? { ...current, preview: null, error: error.message } : current)); });
    return () => { alive = false; };
  }, [merging?.id, merging?.toId]);

  function confirmMerge(account) {
    run(async () => {
      await api(`${base}/merge`, { method: "POST", body: JSON.stringify({ fromAccountId: merging.id, toAccountId: merging.toId, deleteOrigin: merging.deleteOrigin, useOriginName: merging.useOriginName }) });
      flashSaved("account-merge"); await pause();
      setMerging(null);
      setSelectedId(null);
    }, `Contas mescladas: ${account.name} foi unida à conta de destino. O saldo total não mudou.`);
  }

  async function restoreAccount(entry) {
    const data = await api(`${base}/restore/${entry._id}`, { method: "POST", body: JSON.stringify({}) });
    await reload();
    window.setTimeout(loadDeleted, 900);
    const count = data.restoredTransactions || 0;
    setMessage(`Conta ${data.account.name} restaurada (${count} lançamento${count === 1 ? "" : "s"}).${data.renamed ? " O nome mudou porque já existe uma conta com esse nome." : ""}`);
  }

  const startEdit = (account) => { setDeleting(null); setEditing({ id: account._id, name: account.name, balance: String(account.balance ?? 0), kind: account.kind || "corrente", color: account.color || "", icon: account.icon || "", bankCode: account.bankCode || "", origBank: account.bankCode || "", origName: ehDinheiro(account) ? "" : account.name }); setFormError(""); };
  const startDelete = (account) => { setEditing(null); setMerging(null); setDeleting({ id: account._id, confirm: "" }); };
  const startMerge = (account) => { setEditing(null); setDeleting(null); const target = active.find((item) => item._id !== account._id); setMerging({ id: account._id, toId: target ? String(target._id) : "", deleteOrigin: true, useOriginName: false, preview: null }); };
  const makePrimary = async (account) => { setPrimaryBusy(String(account._id)); try { await run(() => api(`${base}/${account._id}/primary`, { method: "POST", body: JSON.stringify({}) }), `${account.name} agora é a conta principal.`); } finally { setPrimaryBusy(""); } };
  const lastActive = (account) => !account.archived && active.length <= 1;
  const onlyAccount = accounts.length <= 1;

  // Tocar no cartão expande os detalhes ali mesmo; fechar volta ao tamanho normal sem mexer na rolagem.
  function toggleCard(account) {
    const id = String(account._id);
    const element = cardRefs.current.get(id);
    if (selectedId === id) {
      setSelectedId(null);
      setEditing(null);
      setDeleting(null);
      requestAnimationFrame(() => { const top = element?.getBoundingClientRect().top; if (top !== undefined && top < 0) window.scrollBy(0, top - 8); });
      return;
    }
    setSelectedId(id);
    setStatementOpen(false);
    setMonth(currentMonth());
    setEditing(null);
    setDeleting(null);
  }

  function renderCard(account, index = -1) {
    const current = balanceById.get(String(account._id)) ?? 0;
    const open = selectedId === String(account._id);
    const id = String(account._id);
    const canDrag = index >= 0 && ordered.length > 1;
    const dragging = drag?.id === id;
    const others = drag ? ordered.filter((item) => String(item._id) !== drag.id) : [];
    const dropClass = drag && !dragging ? (others[drag.to] && String(others[drag.to]._id) === id ? " drop-before" : !others[drag.to] && others[others.length - 1] && String(others[others.length - 1]._id) === id ? " drop-after" : "") : "";
    return (
      <li key={account._id} data-achar={id} ref={(node) => { if (node) cardRefs.current.set(id, node); else cardRefs.current.delete(id); }} className={`${open ? "is-open" : ""}${dragging ? " is-dragging" : ""}${dropClass}`.trim() || undefined} style={dragging ? { transform: `translateY(${drag.dy}px)` } : undefined}>
        <div className="multi-account-row">
        {canDrag && <button type="button" className="multi-drag-handle" ref={(node) => { if (node) handleRefs.current.set(id, node); else handleRefs.current.delete(id); }} aria-label={`Mover ${account.name}: arraste, ou use as setas para cima e para baixo`} {...handlers(account, index)}><GripVertical size={18} aria-hidden="true" /></button>}
        <button type="button" className={`multi-account-card ${account.archived ? "is-archived" : ""}${canDrag ? " has-handle" : ""}`} aria-expanded={open} onClick={() => toggleCard(account)}>
          <BankMark code={account.bankCode} lugar={lugarDe(account)} name={account.name} color={account.color || (ehDinheiro(account) ? "" : DOTS[String(account.name).length % DOTS.length])} />
          <span className="multi-account-title">
            <strong>{ehDinheiro(account) ? account.name : cardName(account.name)}{String(account._id) === primaryId && !account.archived && <em className="multi-primary-badge"> ★ Principal</em>}</strong>
            <small>{account.archived ? "Arquivada" : `${kindLabel(account.kind)} · ${String(account.ownerName || "Individual").split(/\s+/)[0]}`}</small>
          </span>
          <strong className={`multi-account-amount${current < 0 ? " negative" : ""}`} data-money>{hide(money(current))}</strong>
          {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
        </button>
        </div>
        {open && renderDetail(account)}
      </li>
    );
  }

  function renderDetail(account) {
    const current = balanceById.get(String(account._id)) ?? 0;
    const own = transactions.filter((item) => String(item.accountId) === String(account._id) || (item.type === "transferencia" && String(item.toAccountId) === String(account._id)));
    const statement = [...own].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 60);
    const spent = own.filter((item) => item.status === "pago" && (item.type === "despesa" || item.type === "divida") && !isMealTransaction(item) && String(item.date || "").slice(0, 7) === month).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const cannotRemove = lastActive(account) || onlyAccount;
    return (
      <section className="multi-account-detail" aria-label={`Detalhes de ${account.name}`}>
        <div className="multi-account-hero">
          <div>
            <small>Saldo disponível{account.archived ? " (conta arquivada)" : ""}</small>
            <strong data-money>{hide(money(current))}</strong>
            <small>Saldo inicial <span data-money>{hide(money(account.balance))}</span></small>
          </div>
          <button type="button" className="multi-link" aria-expanded={statementOpen} onClick={() => setStatementOpen((open) => !open)}>Ver Extrato <ChevronRight size={16} aria-hidden="true" /></button>
        </div>
        {statementOpen && (statement.length ? (
          <ul className="multi-statement" aria-label="Extrato da conta">
            {statement.map((item) => <li key={item._id}><span>{String(item.date || "").slice(0, 10).split("-").reverse().join("/")}</span><TituloComSimbolo item={item} /><em data-money>{(item.type === "receita" || (item.type === "transferencia" && String(item.toAccountId) === String(account._id))) ? "+" : ""}{hide((item.type === "receita" || (item.type === "transferencia" && String(item.toAccountId) === String(account._id))) ? money(item.amount) : formatBRL(-Math.abs(Number(item.amount || 0))))}</em></li>)}
          </ul>
        ) : <p className="multi-account-note">Nenhum lançamento nesta conta.</p>)}
        <div className="multi-account-tiles">
          {!account.archived && <button type="button" disabled={busy} onClick={() => onNewTransaction?.(account._id)}><Plus size={22} aria-hidden="true" />Novo lançamento</button>}
          {!account.archived && <button type="button" disabled={busy} onClick={() => startEdit(account)} aria-label={`Editar ${account.name}`}><Pencil size={22} aria-hidden="true" />Editar</button>}
          {account.archived
            ? <BotaoAcao disabled={busy || atLimit} title={atLimit ? `Limite de ${MAX_ACCOUNTS} contas ativas` : undefined} fazendo="Reativando..." fazer={() => setArchived(account, false)} onErro={setMessage} aria-label={`Reativar ${account.name}`}><ArchiveRestore size={22} aria-hidden="true" />Reativar</BotaoAcao>
            : <BotaoAcao disabled={busy || cannotRemove} title={cannotRemove ? "Mantenha pelo menos uma conta ativa" : undefined} fazendo="Arquivando..." fazer={() => setArchived(account, true)} onErro={setMessage} aria-label={`Arquivar ${account.name}`}><Archive size={22} aria-hidden="true" />Arquivar</BotaoAcao>}
          {!account.archived && String(account._id) !== primaryId && <button type="button" disabled={busy} data-acao={primaryBusy === String(account._id) ? "working" : undefined} onClick={() => makePrimary(account)} aria-label={`Definir ${account.name} como principal`}><Star size={22} aria-hidden="true" />{primaryBusy === String(account._id) ? "Salvando..." : "Tornar principal"}</button>}
          {active.length >= 2 && <button type="button" disabled={busy} onClick={() => startMerge(account)} aria-label={`Mesclar ${account.name} com outra conta`}><GitMerge size={22} aria-hidden="true" />Mesclar</button>}
          <button type="button" className="danger" disabled={busy || cannotRemove} title={cannotRemove ? "Mantenha pelo menos uma conta ativa" : undefined} onClick={() => startDelete(account)} aria-label={`Excluir ${account.name}`}><Trash2 size={22} aria-hidden="true" />Excluir</button>
        </div>
        <h3>Análise de {monthName(month)}</h3>
        <div className="multi-analysis">
          <small>{spent > 0 ? "Total gasto neste mês" : "Sem gastos neste mês"}</small>
          <strong data-money>{hide(money(spent))}</strong>
          <button type="button" className="multi-link" onClick={() => setMonth(shiftMonth(month, -1))}>Acesse para analisar períodos anteriores. <ChevronRight size={16} aria-hidden="true" /></button>
          {month !== currentMonth() && <button type="button" className="multi-link" onClick={() => setMonth(currentMonth())}>Voltar ao mês atual</button>}
        </div>
        {editing?.id === account._id && (
          <FormScreen title={`Editar ${account.name}`} onClose={() => setEditing(null)} label="Fechar edição">
          <form className="panel multi-account-form" onSubmit={submitEdit}>
            <OndeFica form={editing} setForm={setEditing} />
            {!ehDinheiro(editing) && <><label>Tipo<select value={editing.kind} onChange={(event) => setEditing({ ...editing, kind: event.target.value })}>{KINDS.filter(([value]) => value !== "dinheiro" || editing.kind === value).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <BankPicker value={editing.bankCode || ""} name={editing.name} onChange={(bankCode) => setEditing({ ...editing, bankCode })} />
            <label>Ícone<select value={editing.icon} onChange={(event) => setEditing({ ...editing, icon: event.target.value })}><option value="">Padrão</option>{ICON_NAMES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label></>}
            <div className="multi-color-picker" role="group" aria-label="Cor da conta"><span>Cor</span>{["", ...COLORS].map((color) => <button type="button" key={color || "none"} className={editing.color === color ? "on" : ""} aria-label={color ? `Cor ${color}` : "Sem cor"} aria-pressed={editing.color === color} style={color ? { background: color } : undefined} onClick={() => setEditing({ ...editing, color })}>{color ? "" : "∅"}</button>)}</div>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <label>Saldo inicial<MoneyInput value={editing.balance} onValue={(balance) => setEditing({ ...editing, balance })} allowNegative /></label>
            <div className="multi-account-form-actions">
              <button disabled={busy || savedEdit} data-acao={acao(savedEdit, busy)}>{savedEdit ? "✓ Pronto" : busy ? "Salvando..." : "Salvar"}</button>
              <button type="button" className="ghost-button" onClick={() => setEditing(null)}>Cancelar</button>
            </div>
          </form>
          </FormScreen>
        )}
        {deleting?.id === account._id && <FormScreen title={`Excluir ${account.name}`} onClose={() => setDeleting(null)} label="Fechar exclusão">{(own.length > 0 || Number(account.balance || 0) !== 0 || String(account._id) === primaryId ? (
          <div className="panel multi-account-delete" role="group" aria-label={`Excluir ${account.name}`}>
            <p><strong>Esta conta não pode ser excluída agora.</strong> {own.length > 0 ? `Ela tem ${own.length} lançamento${own.length === 1 ? "" : "s"}.` : Number(account.balance || 0) !== 0 ? "Ela tem saldo inicial." : "Ela é a conta principal."} Só é possível excluir conta vazia, para nunca perder lançamento nem mudar o saldo total. {String(account._id) === primaryId && own.length === 0 ? "Defina outra conta como principal antes." : "Arquive ou mescle com outra conta."}</p>
            <div className="multi-account-form-actions">
              {!account.archived && <BotaoAcao disabled={busy || cannotRemove} fazendo="Arquivando..." fazer={async () => { await setArchived(account, true); window.setTimeout(() => setDeleting(null), 900); }} onErro={setMessage}>Arquivar</BotaoAcao>}
              {active.length >= 2 && !account.archived && <button type="button" disabled={busy} onClick={() => startMerge(account)}>Mesclar com outra conta</button>}
              <button type="button" className="ghost-button" onClick={() => setDeleting(null)}>Fechar</button>
            </div>
          </div>
        ) : (
          <div className="panel multi-account-delete" role="group" aria-label={`Confirmar exclusão de ${account.name}`}>
            <p><strong>Excluir a conta {account.name}?</strong> Ela está vazia (sem lançamentos e sem saldo), então nada será perdido.</p>
            <label>Digite o nome da conta para confirmar<input value={deleting.confirm} onChange={(event) => setDeleting({ ...deleting, confirm: event.target.value })} autoComplete="off" /></label>
            <div className="multi-account-form-actions">
              <button type="button" className="danger-button" disabled={busy || !sameName(deleting.confirm, account.name)} data-acao={savedDelete ? "done" : busy ? "working" : undefined} onClick={() => confirmDelete(account)}>{savedDelete ? "✓ Pronto" : busy ? "Excluindo..." : "Excluir definitivamente"}</button>
              <button type="button" className="ghost-button" onClick={() => setDeleting(null)}>Cancelar</button>
            </div>
          </div>
        ))}</FormScreen>}
        {merging?.id === account._id && (() => {
          const target = accounts.find((item) => String(item._id) === merging.toId);
          const view = merging.preview;
          return (
            <FormScreen title={`Mesclar ${account.name}`} onClose={() => setMerging(null)} label="Fechar mesclagem">
            <div className="panel multi-account-merge" role="group" aria-label={`Mesclar ${account.name}`}>
              <p><strong className="multi-merge-title">Mesclar {account.name} em outra conta</strong>Todos os lançamentos e transferências desta conta vão para a conta de destino; os saldos iniciais se somam e o saldo total não muda.</p>
              <label>Conta de destino<select value={merging.toId} onChange={(event) => setMerging({ ...merging, toId: event.target.value, preview: null, error: "" })}>{active.filter((item) => item._id !== account._id).map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}</select></label>
              {view && <p className="multi-merge-preview" role="status">Vão mover <b>{view.transactions} lançamento{view.transactions === 1 ? "" : "s"}</b> de {view.fromName} para {view.toName}{view.transfersBetween ? ` (${view.transfersBetween} transferência${view.transfersBetween === 1 ? "" : "s"} entre as duas viram movimentos internos)` : ""}. Saldo inicial: {money(view.fromBalance)} + {money(view.toBalance)} = <b>{money(view.resultBalance)}</b>.</p>}
              {merging.error && <p className="form-error" role="alert">{merging.error}</p>}
              <label className="multi-check"><input type="checkbox" checked={merging.useOriginName} onChange={(event) => setMerging({ ...merging, useOriginName: event.target.checked })} /> Chamar a conta resultante de “{account.name}”</label>
              <label className="multi-check"><input type="checkbox" checked={merging.deleteOrigin} onChange={(event) => setMerging({ ...merging, deleteOrigin: event.target.checked })} /> Excluir a conta de origem depois (ela fica vazia); desmarque para só arquivar</label>
              <div className="multi-account-form-actions">
                <button type="button" data-acao={acao(savedMerge, busy)} disabled={busy || !view || !target} onClick={() => confirmMerge(account)}>{savedMerge ? "✓ Pronto" : busy ? "Mesclando..." : `Mesclar${view ? ` (${view.transactions} lançamento${view.transactions === 1 ? "" : "s"})` : ""}`}</button>
                <button type="button" className="ghost-button" onClick={() => setMerging(null)}>Cancelar</button>
              </div>
            </div>
            </FormScreen>
          );
        })()}
      </section>
    );
  }

  return (
    <section className="multi-accounts">
      <section className="panel multi-accounts-head">
        <div className="panel-head">
          <div><span className="eyebrow">Suas contas</span><h2>Contas</h2></div>
          <div className="multi-head-actions">
            <button type="button" className="multi-transfer-btn" disabled={busy || !onTransfer} onClick={() => onTransfer?.()}><ArrowLeftRight size={16} aria-hidden="true" /> Transferência</button>
            <button type="button" disabled={busy || (atLimit && !semVaga)} title={atLimit && !semVaga ? `Limite de ${MAX_ACCOUNTS} contas ativas` : undefined} onClick={() => { setCreating((open) => !open); setEditing(null); setDeleting(null); setFormError(""); setDupConfirm(false); setForm({ name: "", balance: "", kind: "corrente", bankCode: "", principal: true }); }}><Plus size={16} aria-hidden="true" /> Nova conta</button>
          </div>
        </div>
        <button type="button" className="multi-requests-btn" onClick={() => setRequestsOpen(true)}><ArrowLeftRight size={16} aria-hidden="true" /> Pedidos de transferência{pendingRequests ? <span className="multi-requests-badge" aria-label={`${pendingRequests} pendente(s)`}>{pendingRequests}</span> : null}<ChevronRight size={16} aria-hidden="true" /></button>
        {requestsOpen && <Suspense fallback={null}><TransferRequests api={api} accounts={accounts} setMessage={setMessage} onChanged={async () => { await reload(); await loadPendingRequests(); }} onClose={() => { setRequestsOpen(false); loadPendingRequests(); }} /></Suspense>}
        <div className="multi-accounts-total">
          <span>Saldo total</span>
          <button type="button" className="multi-eye" onClick={onToggleHide} aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}>{hideValues ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          <strong data-money>{hide(money(balances.total))}</strong>
          <small>{semVaga ? `${active.length} ${active.length === 1 ? "conta ativa" : "contas ativas"}. O plano Gratuito cria 1 conta.` : `${active.length} de ${MAX_ACCOUNTS} contas ativas.`} O total soma todas as contas, inclusive as arquivadas.</small>
        </div>
        {creating && semVaga && <FormScreen title="Nova conta" onClose={() => setCreating(false)} label="Fechar nova conta"><Bloqueio {...bloqueio} onInicio={undefined} recurso="multiconta" /></FormScreen>}
        {creating && !semVaga && (
          <FormScreen title="Nova conta" subtitle="Banco, carteira ou cofre" onClose={() => setCreating(false)} label="Fechar nova conta">
            <NewAccountForm principalLocked={active.length === 0} form={form} setForm={setForm} busy={busy} saved={savedCreate} onSubmit={submitCreate} onCancel={() => setCreating(false)} error={formError} duplicateOf={dupConfirm ? `do ${bankName(form.bankCode)}` : ""} onConfirmDuplicate={() => submitCreate(null, true)} onCancelDuplicate={() => setDupConfirm(false)} />
          </FormScreen>
        )}
      </section>

      {!dataReady && !accounts.length
        ? <Carga tipo="contas" rotulo="Carregando contas…" />
        : active.length === 0
          ? <div className="multi-account-empty" role="note"><Landmark size={22} aria-hidden="true" /><p><strong>Crie sua primeira conta</strong><br />Use o nome do seu banco (ex.: Nubank). Depois escolha qual delas é a principal, a conta padrão ao lançar.</p></div>
          : <ul className="multi-account-list" aria-label="Contas ativas">{ordered.map((account, index) => renderCard(account, index))}</ul>}

      <p className="multi-sr" role="status" aria-live="polite">{moved}</p>
      {balances.unassigned !== 0 && (
        <p className="multi-account-note" role="note">Há {money(balances.unassigned)} em lançamentos sem conta definida; eles já estão incluídos no saldo total.</p>
      )}

      {archived.length > 0 && (
        <details className="multi-account-archived">
          <summary>Contas arquivadas ({archived.length})</summary>
          <ul className="multi-account-list" aria-label="Contas arquivadas">{archived.map((account) => renderCard(account))}</ul>
        </details>
      )}

      {deletedAccounts.length > 0 && (
        <details className="multi-account-deleted">
          <summary><History size={16} aria-hidden="true" /> Contas excluídas recentemente ({deletedAccounts.length})</summary>
          <ul className="multi-account-list" aria-label="Contas excluídas recentemente">
            {deletedAccounts.map((entry) => {
              const blocked = !entry.archived && atLimit;
              return (
                <li key={entry._id} className="multi-account-card is-archived multi-account-deleted-row">
                  <div className="multi-account-main">
                    <span className="multi-account-icon" aria-hidden="true"><Landmark size={20} /></span>
                    <div className="multi-account-title">
                      <strong>{entry.name}</strong>
                      <small>{entry.transactionCount} lançamento{entry.transactionCount === 1 ? "" : "s"} · excluída em {new Date(entry.createdAt).toLocaleDateString("pt-BR")}</small>
                    </div>
                  </div>
                  <div className="multi-account-actions">
                    <BotaoAcao className="ghost-button" disabled={busy || blocked} title={blocked ? `Limite de ${MAX_ACCOUNTS} contas ativas: arquive ou exclua uma antes` : undefined} fazendo="Restaurando..." fazer={() => restoreAccount(entry)} onErro={setMessage} aria-label={`Restaurar ${entry.name}`}><ArchiveRestore size={16} aria-hidden="true" /> Restaurar</BotaoAcao>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
