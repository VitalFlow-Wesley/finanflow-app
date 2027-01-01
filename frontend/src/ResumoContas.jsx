import { ChevronRight, CreditCard, Eye, EyeOff, Plus } from "lucide-react";
import { BankMark } from "./BankPicker.jsx";
import { calculateAccountBalances, defaultAccountId } from "./account-balances.js";
import { ehDinheiro, lugarDe } from "./carteira.js";
import { diaMes, resumoDosCartoes } from "./cartoes.js";
import { daysUntil, noticeLabel } from "./due-notices.js";
import { today } from "./app-shared.js";
import { formatBRL } from "./brl.js";
import { Limite } from "./CartaoVisual.jsx";

// Visão geral: tudo sai das contas, dos lançamentos e das faturas que já existem. Limite de cartão nunca entra no saldo.
export default function ResumoContas({ accounts, transactions, cards, hideValues, onToggleHide, casal, ir }) {
  const hide = (texto) => (hideValues ? "••••" : texto);
  const saldos = calculateAccountBalances(accounts, transactions), saldoDe = new Map(saldos.accounts.map((c) => [String(c.id), c.balance]));
  const principal = defaultAccountId(accounts), contas = accounts.filter((c) => !c.archived);
  const { vencendo, aPagar, semLimite, ...limite } = resumoDosCartoes(cards), ativos = cards.filter((c) => !c.archived);
  return <div className="rc">
    <section className="rc-saldo">
      <span>Saldo das contas</span>
      <button type="button" className="rc-olho" onClick={onToggleHide} aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}>{hideValues ? <EyeOff size={16} /> : <Eye size={16} />}</button>
      <strong data-money>{hide(formatBRL(saldos.total))}</strong>
      <small>{aPagar > 0 ? <>Faturas em aberto: <b data-money>{hide(formatBRL(aPagar))}</b></> : "O limite dos cartões não entra no saldo."}</small>
    </section>
    <section className="rc-bloco" aria-label="Faturas em aberto">
      <h2>Faturas em aberto</h2>
      {vencendo.length ? <ul className="rc-lista">{vencendo.map((linha) => {
        const dias = daysUntil(linha.date, today);
        return <li key={linha._id}><button type="button" onClick={() => ir("cartoes", { cardId: linha.cardId, mes: linha.cardInvoice })}>
          <BankMark code={linha.cartao.bankCode} name={linha.cartao.name} color="#1B2A6B" className="bank-mark" />
          <span><strong>{linha.cartao.name}</strong><small className={dias < 0 ? "rc-atraso" : ""}>{dias <= 7 ? noticeLabel({ days: dias }) : `Vence ${diaMes(linha.date)}`}{linha.fatura.estado === "aberta" ? ` · fecha ${diaMes(linha.fatura.fecha)}` : ""}</small></span>
          <b data-money>{hide(formatBRL(linha.amount))}</b><ChevronRight size={16} aria-hidden="true" />
        </button></li>;
      })}</ul> : <p className="rc-vazio">{cards.length ? "Nenhuma fatura em aberto." : "Cadastre um cartão para ver fatura, vencimento e limite aqui."}</p>}
      {!cards.length && <button type="button" className="rc-acao" onClick={() => ir("cartoes", { novo: true })}><Plus size={16} aria-hidden="true" />Adicionar cartão</button>}
    </section>
    {ativos.length > 0 && <section className="rc-bloco rc-limite" aria-label="Limite dos cartões">
      <h2>Limite dos cartões</h2>
      {limite.limite > 0 ? <Limite cartao={{ ...limite, limit: limite.limite }} hide={hide} /> : <p className="rc-vazio">Nenhum cartão com limite informado.</p>}
      {semLimite > 0 && limite.limite > 0 && <small>{semLimite} {semLimite === 1 ? "cartão sem limite informado ficou" : "cartões sem limite informado ficaram"} fora desta soma.</small>}
    </section>}
    <section className="rc-bloco" aria-label="Saldo de cada conta">
      <h2>Contas</h2>
      <ul className="rc-lista">{contas.map((conta) => <li key={conta._id}><button type="button" onClick={() => ir("conta")}>
        <BankMark code={conta.bankCode} lugar={lugarDe(conta)} name={conta.name} color={conta.color || (ehDinheiro(conta) ? "" : "#1B2A6B")} className="bank-mark" />
        <span><strong>{conta.name}</strong><small>{casal ? String(conta.ownerName || "").split(/\s+/)[0] : String(conta._id) === principal ? "Principal" : "Conta"}</small></span>
        <b data-money>{hide(formatBRL(saldoDe.get(String(conta._id)) || 0))}</b><ChevronRight size={16} aria-hidden="true" />
      </button></li>)}</ul>
      {contas.length !== saldos.accounts.length || saldos.unassigned ? <small>O saldo soma também contas arquivadas e lançamentos sem conta.</small> : null}
    </section>
    {ativos.length > 0 && <button type="button" className="rc-acao" onClick={() => ir("cartoes")}><CreditCard size={16} aria-hidden="true" />Ver meus cartões</button>}
  </div>;
}
