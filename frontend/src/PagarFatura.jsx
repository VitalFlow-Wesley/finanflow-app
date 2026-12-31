import { useRef, useState } from "react";
import FormScreen from "./FormScreen.jsx";
import MoneyInput from "./MoneyInput.jsx";
import DateInput from "./DateInput.jsx";
import { calculateAccountBalances, defaultAccountId } from "./account-balances.js";
import { fechaEVence, nomeDaFatura } from "./cartoes.js";
import { today } from "./app-shared.js";
import { formatBRL } from "./brl.js";
import { acao, pause } from "./saved-flash.js";

// Pagar a fatura (tudo ou uma parte) ou corrigir um pagamento. O valor sai da conta escolhida e não vira despesa nova.
export default function PagarFatura({ api, url, cartao, fatura, pagamento, accounts, transactions, multi, hide, onVoltar, onPago }) {
  const maximo = Math.round((fatura.aberto + (pagamento?.amount || 0)) * 100) / 100;
  const ativas = accounts.filter((c) => !c.archived || String(c._id) === String(pagamento?.accountId));
  const [tudo, setTudo] = useState(!pagamento);
  const [valor, setValor] = useState(pagamento ? String(pagamento.amount) : "");
  const [conta, setConta] = useState(String(pagamento?.accountId || defaultAccountId(accounts)));
  const [data, setData] = useState(pagamento?.date || today);
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState("");
  const pedido = useRef(crypto.randomUUID()), ocupado = useRef(false);
  const saldo = new Map(calculateAccountBalances(accounts, transactions).accounts.map((c) => [String(c.id), c.balance]));
  const quanto = tudo ? maximo : Number(valor || 0);
  const escolhida = ativas.find((c) => String(c._id) === conta);
  async function pagar(event) {
    event.preventDefault();
    if (ocupado.current) return;
    if (!(quanto > 0)) return setErro("Informe um valor maior que zero.");
    if (quanto > maximo) return setErro(`O pagamento passa do valor aberto da fatura (${formatBRL(maximo)}).`);
    if (!data) return setErro("Informe a data do pagamento.");
    if (data > today) return setErro("A data do pagamento não pode ser no futuro.");
    ocupado.current = true; setEstado("fazendo"); setErro("");
    try {
      const r = await api(pagamento ? `${url}/payments/${pagamento._id}` : `${url}/payments`, { method: pagamento ? "PUT" : "POST", body: JSON.stringify({ mes: fatura.mes, amount: quanto, date: data, ...(multi && conta ? { accountId: conta } : {}), ...(pagamento ? {} : { requestId: pedido.current }) }) });
      setEstado("pronto"); await pause();
      await onPago(r.transaction);
    } catch (e) { setErro(e.message); setEstado(""); } finally { ocupado.current = false; }
  }
  return <FormScreen title={pagamento ? "Corrigir pagamento" : "Pagar fatura"} subtitle={cartao.name} onClose={onVoltar} label="Voltar para a fatura">
    <form className="panel multi-account-form pf" onSubmit={pagar} noValidate>
      <p className="pf-topo"><span>{nomeDaFatura(fatura)}<small>{fechaEVence(fatura)}</small></span><b data-money>{hide(formatBRL(maximo))}</b></p>
      <div className="pf-quanto" role="group" aria-label="Quanto pagar">
        <button type="button" aria-pressed={tudo} onClick={() => { setTudo(true); setErro(""); }}>Valor total<small data-money>{hide(formatBRL(maximo))}</small></button>
        <button type="button" aria-pressed={!tudo} onClick={() => { setTudo(false); setErro(""); }}>Outro valor<small>Pagar uma parte</small></button>
      </div>
      {!tudo && <label>Valor do pagamento<MoneyInput value={valor} onValue={(v) => { setValor(v); setErro(""); }} autoFocus /></label>}
      {!tudo && quanto > 0 && quanto < maximo && <p className="pf-nota">Vão faltar {formatBRL(Math.round((maximo - quanto) * 100) / 100)} nesta fatura. Dá para pagar o resto depois. O app não calcula juros.</p>}
      {multi && ativas.length > 1
        ? <label>Pagar com a conta<select value={conta} onChange={(e) => setConta(e.target.value)}>{ativas.map((c) => <option key={c._id} value={String(c._id)}>{c.name} ({hide(formatBRL(saldo.get(String(c._id)) || 0))})</option>)}</select></label>
        : <p className="pf-nota">Sai da conta <strong>{escolhida?.name || "principal"}</strong>{escolhida ? `, saldo de ${hide(formatBRL(saldo.get(conta) || 0))}` : ""}.</p>}
      <label>Data do pagamento<DateInput value={data} onValue={setData} /></label>
      {erro && <p className="form-error" role="alert">{erro}</p>}
      <div className="multi-account-form-actions">
        <button className="pf-confirma" disabled={Boolean(estado)} data-acao={acao(estado === "pronto", estado === "fazendo")}>{estado === "pronto" ? "✓ Pronto" : estado ? "Salvando..." : pagamento ? "Salvar correção" : `Confirmar pagamento${quanto > 0 ? ` de ${hide(formatBRL(quanto))}` : ""}`}</button>
        <button type="button" className="ghost-button" onClick={onVoltar}>Voltar</button>
      </div>
      <small>O valor sai do saldo da conta. As compras já contaram como despesa, então o pagamento não conta de novo.</small>
    </form>
  </FormScreen>;
}
