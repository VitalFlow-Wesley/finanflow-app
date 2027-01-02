import { useMemo, useState } from "react";
import MoneyInput from "./MoneyInput.jsx";
import { CircleCheck, CircleAlert, ShieldAlert, ShoppingCart } from "lucide-react";
import { analyzePurchase, MAX_INSTALLMENTS } from "./purchase-check.js";
import { today } from "./app-shared.js";
import { comOlho } from "./brl.js";
import { MentorCompra, VEREDITOS } from "./Mentor.jsx";
import { vereditoDaCompra } from "./mentor.js";
import "./purchase-check.css";

const ICON = { ok: CircleCheck, warn: CircleAlert, bad: ShieldAlert };
const LABEL = { ok: "Tudo certo", warn: "Atenção", bad: "Problema" };

// "Posso comprar?": análise por regras locais (sem IA e sem rede). Nunca impede a compra; só explica o impacto.
export default function PurchaseCheck({ transactions, balance, reserve, hasData, retrato, hideValues, onGuardar, onComprar }) {
  const money = comOlho(hideValues);
  const [form, setForm] = useState({ item: "", total: "", installments: "1" });
  const [asked, setAsked] = useState(null);
  const result = useMemo(() => (asked ? analyzePurchase({ ...asked, today, transactions, balance, reserve }) : null), [asked, transactions, balance, reserve]);
  const mentor = result?.ready && retrato ? vereditoDaCompra(retrato, { total: result.purchase.total, parcelas: result.purchase.installments, analise: result }) : null;
  const parcelas = Math.floor(Number(form.installments));
  const limpar = () => { setForm({ item: "", total: "", installments: "1" }); setAsked(null); };
  const submit = (event) => { event.preventDefault(); setAsked({ total: form.total, installments: form.installments }); };
  const change = (patch) => { setForm({ ...form, ...patch }); setAsked(null); };
  return (
    <section className="panel purchase-check" aria-labelledby="purchase-check-title">
      <div className="panel-head"><span className="pc-head-icon" aria-hidden="true"><ShoppingCart size={22} /></span><div><h2 id="purchase-check-title">Posso comprar?</h2><p>Descubra se cabe no seu orçamento. É só uma estimativa e não impede a compra.</p></div></div>
      <form className="pc-form" onSubmit={submit}>
        <label>O que você quer comprar<input value={form.item} onChange={(event) => change({ item: event.target.value })} placeholder="Ex: geladeira" maxLength={80} /></label>
        <label className="pc-value">Valor do item<MoneyInput value={form.total} onValue={(total) => change({ total })} required /></label>
        <label>Em quantas parcelas<input type="number" value={form.installments} onChange={(event) => change({ installments: event.target.value })} min="1" max={MAX_INSTALLMENTS} step="1" inputMode="numeric" required /></label>
        {Number(form.total) > 0 && parcelas >= 1 && parcelas <= MAX_INSTALLMENTS && <p className="pc-parcelas" aria-live="polite">{parcelas}x de {money(Number(form.total) / parcelas)}</p>}
        <button type="submit" disabled={!hasData}>{hasData ? "Analisar compra" : "Aguardando dados"}</button>
      </form>
      {result?.ready && (
        <div className="pc-result" role="region" aria-label="Resultado da análise de compra" aria-live="polite">
          <p className={`pc-verdict pc-${{ da: "ok", aperta: "tight", nao: "risky" }[mentor?.veredito] || "tight"}`}><strong>{mentor ? VEREDITOS[mentor.veredito] || "Falta dado para responder" : "Não deu para responder agora"}</strong><span>{form.item ? `${form.item}: ` : ""}{result.purchase.installments}x de {money(result.purchase.installment)}</span></p>
          <p className="pc-answer"><span><small>Sobra após a compra</small><strong className={result.freeAfterFirst < 0 ? "neg" : ""}>{money(result.freeAfterFirst)}</strong></span>{Number(balance) > 0 && <span><small>Compromete do saldo</small><strong>{Math.round((result.purchase.total / Number(balance)) * 100)}%</strong></span>}</p>
          {mentor && <MentorCompra r={retrato} v={mentor} parcelas={result.purchase.installments} hideValues={hideValues} onGuardar={() => onGuardar({ item: form.item.trim(), total: result.purchase.total, ...mentor.guardar })} onComprar={() => onComprar({ item: form.item.trim(), parcela: mentor.parcela / 100, parcelas: result.purchase.installments })} onFechar={limpar} />}
          <details className="pc-more"><summary>Ver detalhes</summary>
          <div className="pc-numbers">
            <span><small>Sobra no mês depois da 1ª parcela</small><strong className={result.freeAfterFirst < 0 ? "neg" : ""}>{money(result.freeAfterFirst)}</strong></span>
            <span><small>Saldo antes da próxima entrada</small><strong className={result.cashBeforeIncome < 0 ? "neg" : ""}>{money(result.cashBeforeIncome)}</strong></span>
            <span><small>Maior parcela segura</small><strong>{money(result.safeInstallment)}</strong></span>
            <span><small>{result.suggestedInstallments ? "Menor prazo que cabe" : "Prazo que cabe"}</small><strong>{result.suggestedInstallments ? `${result.suggestedInstallments}x de ${money(result.purchase.total / result.suggestedInstallments)}` : `não cabe em ${MAX_INSTALLMENTS}x`}</strong></span>
          </div>
          <ul className="pc-checks">{(hideValues ? result.checks.map((check) => ({ ...check, detail: check.detail.replace(/R\$\s?-?[\d.]+,\d{2}/g, money()) })) : result.checks).map((check) => { const Icon = ICON[check.status]; return <li key={check.id} className={`pc-${check.status}`}><Icon size={19} aria-hidden="true" /><span><strong><span className="pc-badge">{LABEL[check.status]}: </span>{check.title}</strong><small>{check.detail}</small></span></li>; })}</ul>
          <p className="pc-note" role="note">{result.note}{result.historyMonths < 2 ? " Com pouco histórico, as projeções dos próximos meses são menos precisas." : ""}</p>
          </details>
        </div>
      )}
    </section>
  );
}
