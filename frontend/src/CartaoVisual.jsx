import { BankMark } from "./BankPicker.jsx";
import { corDoCartao, faturaEmDestaque, fechaEVence, nomeDaBandeira, rotuloDaFatura } from "./cartoes.js";
import { formatBRL } from "./brl.js";
import "./cartoes.css";

// Símbolos simples, desenhados por nós em uma cor só: não são a arte oficial das bandeiras.
const TRACOS = {
  mastercard: "M12 3.5a5 5 0 1 0 0 9 5 5 0 0 0 0-9zM12 3.5a5 5 0 1 1 0 9",
  visa: "M4 4l4 8 4-8M13 12l3-8M16 12l3-8",
  elo: "M8 8h8a4 4 0 1 0-1.2 2.8M8 8a4 4 0 0 1 3-3.9",
  amex: "M4 3h16v10H4zM8 10.5L12 5l4 5.500M9.500 8.500h5",
  hipercard: "M7 3v10M17 3v10M7 8c3-3 7 3 10 0",
};
export function Bandeira({ id }) {
  const nome = nomeDaBandeira(id);
  if (!nome) return null;
  return <span className="cv-bandeira"><svg viewBox="0 0 24 16" aria-hidden="true"><path d={TRACOS[id]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>{nome}</span>;
}

const pct = (parte, todo) => (todo > 0 ? Math.min(100, Math.round((parte / todo) * 100)) : 0);

export function Limite({ cartao, hide }) {
  if (!cartao.limit) return <span className="cv-limite"><small>Limite não informado</small><small>Usado <b data-money>{hide(formatBRL(cartao.usado))}</b></small></span>;
  const usado = pct(cartao.usado, cartao.limit);
  return <span className={`cv-limite${cartao.estouro ? " estouro" : ""}`}>
    <small>Limite <b data-money>{hide(formatBRL(cartao.limit))}</b></small>
    <span className="cv-barra" role="img" aria-label={`${usado}% do limite usado`}><i style={{ width: `${usado}%` }} /></span>
    <span className="cv-duas"><small>Usado<b data-money>{hide(formatBRL(cartao.usado))}</b></small>
      {cartao.estouro ? <small className="cv-passou">Passou do limite<b data-money>{hide(formatBRL(cartao.estouro))}</b></small> : <small>Disponível<b data-money>{hide(formatBRL(cartao.disponivel))}</b></small>}</span>
  </span>;
}

// O cartão grande, em pé. `resumido`: só a faixa de cima (carteira empilhada, prévia do cadastro).
export default function CartaoVisual({ cartao, hide = (v) => v, resumido = false, casal = false }) {
  const fatura = cartao.faturas ? faturaEmDestaque(cartao) : null;
  return <span className={`cv${resumido ? " cv-resumido" : ""}`} style={{ "--cv": corDoCartao(cartao) }}>
    <span className="cv-topo">
      <BankMark code={cartao.bankCode} name={cartao.name} color="rgba(255,255,255,.22)" className="cv-logo" />
      <span className="cv-nome"><strong>{cartao.name}</strong><small>{casal && cartao.dono ? `Cartão de ${cartao.dono}` : resumido && cartao.last4 ? `•••• ${cartao.last4}` : "Cartão de crédito"}</small></span>
      {resumido && fatura && <span className="cv-valor-curto"><small>{fatura.estado === "vencida" ? "Vencida" : "Fatura"}</small><b data-money>{hide(formatBRL(fatura.aberto))}</b></span>}
    </span>
    {!resumido && <>
      <span className="cv-meio"><i className="cv-chip" aria-hidden="true" /><span className="cv-final">{cartao.last4 ? `•••• ${cartao.last4}` : ""}</span><Bandeira id={cartao.bandeira} /></span>
      {fatura && <span className="cv-fatura">
        <small>{rotuloDaFatura(fatura)}</small>
        <strong data-money>{hide(formatBRL(fatura.aberto))}</strong>
        <small>{fechaEVence(fatura)}</small>
        {fatura.pago > 0 && <small>Já pago <span data-money>{hide(formatBRL(fatura.pago))}</span> de <span data-money>{hide(formatBRL(fatura.total))}</span></small>}
      </span>}
      {cartao.faturas && <Limite cartao={cartao} hide={hide} />}
    </>}
  </span>;
}
