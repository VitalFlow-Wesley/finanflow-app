import MoneyInput from "./MoneyInput.jsx";
import { money, moneyNegative } from "./app-shared.js";
import { useSaved } from "./saved-flash.js";

// Conta única: modo casal ou sem o recurso Multiconta.
export default function ContaUnica({ accounts, setAccounts, updateAccount, summary, activeMode, loading }) {
  const savedBalance = useSaved("balance");
  const account = accounts[0];
  const updateInitialBalance = (value) => setAccounts(accounts.map((item, index) => index === 0 ? { ...item, balance: value } : item));

  return (
    <section className="primary-account-layout">
      <section className="panel primary-account-card" data-achar={account?._id}>
        <div className="panel-head">
          <div><span className="eyebrow">Conta automática</span><h2>{activeMode === "couple" ? "Conta conjunta" : "Conta principal"}</h2></div>
          <span className="automatic-badge"><span />Atualização automática</span>
        </div>
        <div className={`primary-balance ${summary.balance < 0 ? "negative" : ""}`}>
          <span>Saldo disponível agora</span>
          <strong>{money(summary.balance)}</strong>
          <small>Receitas recebidas entram; despesas, dívidas e valores separados saem automaticamente.</small>
        </div>
        {account && (
          <div className="initial-balance-form">
            <label>Saldo inicial<MoneyInput value={account.balance} onValue={updateInitialBalance} allowNegative /></label>
            <button type="button" disabled={loading} data-acao={savedBalance ? "done" : loading ? "working" : undefined} onClick={() => updateAccount(account)}>{savedBalance ? "✓ Pronto" : loading ? "Salvando..." : "Salvar saldo inicial"}</button>
          </div>
        )}
      </section>
      <section className="panel account-flow-panel">
        <div className="panel-head"><div><span className="eyebrow">Movimentação da conta</span><h2>Como o saldo foi formado</h2></div></div>
        <div className="account-flow-list">
          <div><span>Saldo inicial</span><strong>{money(summary.baseBalance)}</strong></div>
          <div className="positive"><span>Receitas recebidas</span><strong>+ {money(summary.totalReceived)}</strong></div>
          <div className="negative"><span>Despesas pagas</span><strong>{moneyNegative(summary.totalPaidExpenses)}</strong></div>
          <div className="negative"><span>Dívidas pagas</span><strong>{moneyNegative(summary.totalPaidDebt)}</strong></div>
          {summary.totalPaidInvoices > 0 && <div className="negative"><span>Faturas pagas</span><strong>{moneyNegative(summary.totalPaidInvoices)}</strong></div>}
          <div className="reserved"><span>Separado para objetivos</span><strong>{moneyNegative(summary.savedGoals)}</strong></div>
          <div className="flow-total"><span>Saldo atual</span><strong>{money(summary.balance)}</strong></div>
        </div>
      </section>
    </section>
  );
}
