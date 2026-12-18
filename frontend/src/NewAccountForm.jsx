import MoneyInput from "./MoneyInput.jsx";
import BankPicker from "./BankPicker.jsx";
import { bankName } from "./banks.js";

export const ACCOUNT_KIND_OPTIONS = [["corrente", "Conta corrente"], ["poupanca", "Poupança"], ["cartao", "Cartão"], ["investimento", "Investimento"], ["dinheiro", "Dinheiro"], ["outro", "Outro"]];
export const EMPTY_ACCOUNT_FORM = { name: "", balance: "", kind: "corrente", bankCode: "" };

// Formulário único de "Nova conta": usado em Contas e na criação da primeira conta (onboarding).
export default function NewAccountForm({ form, setForm, busy, saved, onSubmit, onCancel, submitLabel = "Criar conta" }) {
  return (
    <form className="multi-account-form" onSubmit={onSubmit}>
      <label>Nome da conta<input value={form.name} maxLength={80} placeholder="Ex.: Nubank" onChange={(event) => setForm({ ...form, name: event.target.value })} required autoFocus /></label>
      <BankPicker value={form.bankCode || ""} name={form.name} onChange={(bankCode) => setForm({ ...form, bankCode, name: form.name || (bankName(bankCode) || "") })} />
      <label>Tipo<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>{ACCOUNT_KIND_OPTIONS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label>Saldo inicial<MoneyInput value={form.balance} onValue={(balance) => setForm({ ...form, balance })} allowNegative /></label>
      <div className="multi-account-form-actions">
        <button disabled={busy} className={saved ? "saved-pulse" : undefined}>{saved ? "✓ Salvo" : busy ? "Salvando..." : submitLabel}</button>
        {onCancel && <button type="button" className="ghost-button" onClick={onCancel}>Cancelar</button>}
      </div>
    </form>
  );
}
