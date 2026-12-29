import { useEffect, useState } from "react";
import { ArrowDown, ChevronLeft, Info } from "lucide-react";
import MoneyInput from "./MoneyInput.jsx";
import DateInput from "./DateInput.jsx";
import { createPortal } from "react-dom";
import { money, today } from "./app-shared.js";
import { calculateAccountBalances } from "./account-balances.js";
import { acao, useSaved } from "./saved-flash.js";

// Tela de transferência entre contas próprias: só controle, sem dinheiro real.
// Sai da origem, entra no destino; o saldo total não muda e não vira receita nem despesa.
export default function TransferModal({ accounts = [], transactions = [], loading, onClose, onSave }) {
  const done = useSaved("transfer");
  const active = accounts.filter((account) => !account.archived);
  const balances = new Map(calculateAccountBalances(accounts, transactions).accounts.map((item) => [String(item.id), item.balance]));
  const [from, setFrom] = useState(String(active[0]?._id || ""));
  const [to, setTo] = useState(String(active[1]?._id || ""));
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = previous; }; }, []);
  const value = Number(amount || 0);
  const valid = from && to && from !== to && value > 0;
  const balanceOf = (id) => money(balances.get(String(id)) ?? 0);
  const submit = (event) => { event.preventDefault(); if (valid) onSave({ fromAccountId: from, toAccountId: to, amount: value, date, description: note.trim(), requestId: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }); };
  const picker = (label, id, setId, caption) => (
    <label className="transfer-account">
      <span className="transfer-account-tag">{caption}</span>
      <select aria-label={label} value={id} onChange={(e) => setId(e.target.value)}>{active.map((account) => <option key={account._id} value={account._id}>{account.name}</option>)}</select>
      <span className="transfer-account-balance"><small>Saldo disponível</small><strong data-money>{balanceOf(id)}</strong></span>
    </label>
  );
  return createPortal(
    <div className="transfer-screen" role="dialog" aria-modal="true" aria-labelledby="transfer-title">
      <header className="transfer-head">
        <button className="transfer-back" type="button" onClick={onClose} aria-label="Fechar transferência"><ChevronLeft size={22} aria-hidden="true" /></button>
        <div><h2 id="transfer-title">Transferência</h2><p>Mova entre suas contas</p></div>
      </header>
      <form className="transfer-body" onSubmit={submit}>
        <section className="transfer-value">
          <span>Valor da transferência</span>
          <MoneyInput aria-label="Valor" value={amount} onValue={setAmount} />
          <small>Quanto você quer transferir?</small>
        </section>
        {picker("Conta de origem", from, setFrom, "De")}
        <span className="transfer-arrow" aria-hidden="true"><ArrowDown size={18} /></span>
        {picker("Conta de destino", to, setTo, "Para")}
        <div className="transfer-row">
          <label>Data<DateInput value={date} onValue={setDate} required /></label>
          <label>Descrição (opcional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="Ex.: reserva, aluguel, guardar…" /></label>
        </div>
        {from && from === to && <p className="form-error" role="alert">Origem e destino precisam ser contas diferentes.</p>}
        <p className="transfer-note" role="note"><Info size={18} aria-hidden="true" /><span><b>Apenas controle:</b> esta transferência é um registro no FinanFlow e não move dinheiro real entre bancos. O saldo total não muda e não conta como receita nem despesa.</span></p>
        <button className="transfer-submit" data-acao={acao(done, loading)} disabled={loading || done || !valid}>{done ? "✓ Pronto" : loading ? "Transferindo..." : "Transferir"}</button>
      </form>
    </div>,
    document.body
  );
}
