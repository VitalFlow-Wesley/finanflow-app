import { useState } from "react";
import { CreditCard, Landmark } from "lucide-react";
import { diaMes, previaDaCompra } from "./cartoes.js";
import { formatBRL } from "./brl.js";
import "./escolha-cartao.css";

// Despesa: sai da conta ou vai para o cartão? No cartão, mostra em qual fatura cai antes de salvar e avisa se passar do limite.
export default function EscolhaCartao({ cards, form, editando, onMudar }) {
  const [noCartao, setNoCartao] = useState(Boolean(form.cardId));
  const opcoes = cards.filter((c) => !c.archived || String(c._id) === String(form.cardId));
  const cartao = opcoes.find((c) => String(c._id) === String(form.cardId)), parcelas = form.recurrence === "monthly" ? 1 : Number(form.installmentCount || 1);
  const previa = previaDaCompra(cartao, { data: form.date, valor: form.amount, parcelas }, editando);
  const preso = Boolean(form.editScope); // série já lançada não troca de conta nem de cartão
  const escolher = (cardId) => onMudar({ cardId, paymentMethod: "Cartão de crédito", fundingSource: "cash" });
  return <div className="ec field-wide" data-f="cartao">
    <span id="ec-titulo">Como pagou?</span>
    <div className="ec-duas" role="group" aria-labelledby="ec-titulo">
      <button type="button" aria-pressed={!noCartao} disabled={preso} onClick={() => { setNoCartao(false); if (form.cardId) onMudar({ cardId: "", paymentMethod: "Não informado" }); }}><Landmark size={20} aria-hidden="true" />Conta ou dinheiro</button>
      <button type="button" aria-pressed={noCartao} disabled={preso} onClick={() => { setNoCartao(true); if (!form.cardId && opcoes.length === 1) escolher(opcoes[0]._id); }}><CreditCard size={20} aria-hidden="true" />Cartão de crédito</button>
    </div>
    {noCartao && <label>Qual cartão<select required disabled={preso} value={form.cardId || ""} onChange={(e) => escolher(e.target.value)}><option value="" disabled>Escolha o cartão</option>{opcoes.map((c) => <option key={c._id} value={c._id}>{c.name}{c.last4 ? ` •••• ${c.last4}` : ""}{c.archived ? " (arquivado)" : ""}</option>)}</select></label>}
    {noCartao && previa && <p className="ec-fatura" role="status">{parcelas > 1 ? "A 1ª parcela entra" : "Entra"} na fatura que fecha {diaMes(previa.fecha)} e vence {diaMes(previa.vence)}. O saldo da conta só muda quando você pagar a fatura.</p>}
    {noCartao && previa?.passa > 0 && <p className="ec-passa" role="alert">Esta compra passa {formatBRL(previa.passa)} do limite do cartão. Você pode salvar mesmo assim.</p>}
  </div>;
}
