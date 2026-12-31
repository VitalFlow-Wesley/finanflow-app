import MoneyInput from "./MoneyInput.jsx";
import BankPicker from "./BankPicker.jsx";
import OndeFica from "./OndeFica.jsx";
import { ehDinheiro } from "./carteira.js";
import { acao } from "./saved-flash.js";
import "./nova-conta.css";

export const ACCOUNT_KIND_OPTIONS = [["corrente", "Conta corrente"], ["poupanca", "Poupança"], ["cartao", "Cartão"], ["investimento", "Investimento"], ["outro", "Outro"]];
export const EMPTY_ACCOUNT_FORM = { name: "", balance: "", kind: "corrente", bankCode: "", principal: true };

// Formulário único de "Nova conta": usado em Contas e na criação da primeira conta (onboarding).
export default function NewAccountForm({ form, setForm, busy, saved, onSubmit, onCancel, submitLabel = "Criar conta", error = "", duplicateOf = "", onConfirmDuplicate, onCancelDuplicate, principalLocked = false, plain = false, hideSwitch = false }) {
  return (
    <form className={`multi-account-form${plain ? "" : " nova-conta-card"}`} onSubmit={onSubmit}>
      <OndeFica form={form} setForm={setForm} />
      {!ehDinheiro(form) && <BankPicker required value={form.bankCode || ""} name={form.name} onChange={(bankCode) => setForm({ ...form, bankCode })} />}
      {!ehDinheiro(form) && <label>Tipo<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>{ACCOUNT_KIND_OPTIONS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>}
      <label>Saldo inicial<MoneyInput value={form.balance} onValue={(balance) => setForm({ ...form, balance })} allowNegative /></label>
      {!hideSwitch && <label className="nc-principal"><span><strong>Conta principal</strong><small>Será sua conta padrão no app</small></span><input type="checkbox" className="nc-switch" role="switch" aria-label="Conta principal" checked={principalLocked || form.principal !== false} disabled={principalLocked} onChange={(event) => setForm({ ...form, principal: event.target.checked })} /></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {duplicateOf && (
        <div className="bank-duplicate" role="alertdialog" aria-label="Conta repetida do mesmo banco">
          <p><strong>Você já tem uma conta {duplicateOf}.</strong> Quer mesmo criar outra conta desse banco? Faz sentido se uma for PF e a outra CNPJ.</p>
          <div className="multi-account-form-actions">
            <button type="button" data-acao={acao(saved, busy)} disabled={busy} onClick={onConfirmDuplicate}>{saved ? "✓ Pronto" : busy ? "Criando..." : "Sim, criar outra conta"}</button>
            <button type="button" className="ghost-button" onClick={onCancelDuplicate}>Voltar</button>
          </div>
        </div>
      )}
      {!duplicateOf && <div className="multi-account-form-actions">
        <button disabled={busy} data-acao={acao(saved, busy)}>{saved ? "✓ Pronto" : busy ? "Salvando..." : submitLabel}</button>
        {onCancel && <button type="button" className="ghost-button" onClick={onCancel}>Cancelar</button>}
      </div>}
    </form>
  );
}
