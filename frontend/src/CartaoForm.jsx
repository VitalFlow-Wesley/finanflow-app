import { useMemo, useState } from "react";
import FormScreen from "./FormScreen.jsx";
import MoneyInput from "./MoneyInput.jsx";
import BankPicker from "./BankPicker.jsx";
import CartaoVisual, { Bandeira } from "./CartaoVisual.jsx";
import { BANDEIRAS, FORM_VAZIO, MODELOS, corDoCartao, diaMes, lerFinal, validarCartao } from "./cartoes.js";
import { datasDaFatura, mesDaFatura } from "./fatura-core.js";
import { today } from "./app-shared.js";
import { acao, pause } from "./saved-flash.js";

// Criar ou editar cartão. Só o final (4 números) é aceito; número completo e código de segurança nunca.
export default function CartaoForm({ api, base, cards, cartao, onSalvo, onFechar }) {
  const [form, setForm] = useState(() => (cartao ? { ...FORM_VAZIO, ...Object.fromEntries(Object.keys(FORM_VAZIO).map((k) => [k, cartao[k] ?? ""])), limit: cartao.limit ? String(cartao.limit) : "", closingDay: String(cartao.closingDay), dueDay: String(cartao.dueDay) } : FORM_VAZIO));
  const [tentou, setTentou] = useState(false);
  const [avisoFinal, setAvisoFinal] = useState("");
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState("");
  const { erros, dados } = useMemo(() => validarCartao(form, cards, cartao?._id), [form, cards]);
  const mudar = (parte) => { setErro(""); setForm((atual) => ({ ...atual, ...parte })); };
  const aviso = (campo) => tentou && erros[campo] && <small className="field-error" role="alert">{erros[campo]}</small>;
  const datas = dados.closingDay && dados.dueDay ? datasDaFatura(dados, mesDaFatura(dados, today)) : null;
  async function salvar(event) {
    event.preventDefault();
    setTentou(true);
    if (Object.keys(erros).length || avisoFinal) { requestAnimationFrame(() => document.querySelector(".cf .field-error")?.closest("label,div")?.scrollIntoView({ block: "center" })); return; }
    if (estado) return;
    setEstado("fazendo"); setErro("");
    try {
      const r = await api(cartao ? `${base}/${cartao._id}` : base, { method: cartao ? "PUT" : "POST", body: JSON.stringify(dados) });
      setEstado("pronto"); await pause();
      await onSalvo(r.card, r.valeDesde);
    } catch (e) { setErro(e.message); setEstado(""); }
  }
  return <FormScreen title={cartao ? "Editar cartão" : "Adicionar cartão"} subtitle="Cartão de crédito" onClose={onFechar} label="Fechar cadastro do cartão">
    <form className="multi-account-form cf" onSubmit={salvar} noValidate>
      <CartaoVisual cartao={{ ...form, name: dados.name || "Seu cartão" }} resumido />
      <div><BankPicker value={form.bankCode} name={form.name || "Cartão"} onChange={(bankCode) => mudar({ bankCode })} /></div>
      <label>Nome do cartão (opcional)<input value={form.name} maxLength={40} autoComplete="off" placeholder={dados.name || "Ex.: Cartão da loja"} onChange={(e) => mudar({ name: e.target.value })} />{aviso("name")}</label>
      <label>Limite (opcional)<MoneyInput value={form.limit} onValue={(limit) => mudar({ limit })} />{aviso("limit")}</label>
      <div className="cf-duas">
        <label>Dia do fechamento<input inputMode="numeric" maxLength={2} autoComplete="off" placeholder="1 a 31" value={form.closingDay} aria-invalid={Boolean(tentou && erros.closingDay)} onChange={(e) => mudar({ closingDay: e.target.value })} />{aviso("closingDay")}</label>
        <label>Dia do vencimento<input inputMode="numeric" maxLength={2} autoComplete="off" placeholder="1 a 31" value={form.dueDay} aria-invalid={Boolean(tentou && erros.dueDay)} onChange={(e) => mudar({ dueDay: e.target.value })} />{aviso("dueDay")}</label>
      </div>
      <p className="cf-dica" role="status">{datas ? `Compra feita hoje entra na fatura que fecha ${diaMes(datas.fecha)} e vence ${diaMes(datas.vence)}.` : "Os dois dias estão na fatura do seu banco. Compra feita até o dia do fechamento entra na fatura daquele mês."}</p>
      <div className="cf-grupo" role="group" aria-label="Bandeira"><span>Bandeira</span><div className="cf-opcoes">{BANDEIRAS.map(([id, nome]) => <button type="button" key={id} aria-label={nome} aria-pressed={form.bandeira === id} onClick={() => mudar({ bandeira: id })}>{id === "outra" ? nome : <Bandeira id={id} />}</button>)}</div></div>
      <div className="cf-grupo" role="group" aria-label="Cor do cartão"><span>Cor do cartão</span><div className="cf-cores">{MODELOS.map(([id, nome]) => <button type="button" key={id} aria-label={nome} title={nome} aria-pressed={form.modelo === id} style={{ "--cv": corDoCartao({ modelo: id, bankCode: form.bankCode }) }} onClick={() => mudar({ modelo: id })}><i aria-hidden="true" /><small>{id === "banco" ? "Banco" : nome}</small></button>)}</div></div>
      <label>Final do cartão (opcional)<input inputMode="numeric" autoComplete="off" name="final-do-cartao" placeholder="4 últimos números" value={form.last4} aria-invalid={Boolean(avisoFinal)} onChange={(e) => { const r = lerFinal(e.target.value, form.last4); setAvisoFinal(r.erro); mudar({ last4: r.valor }); }} />{avisoFinal ? <small className="field-error" role="alert">{avisoFinal} <button type="button" className="fc-link" onClick={() => setAvisoFinal("")}>{form.last4 ? `Ficar com ${form.last4}` : "Deixar em branco"}</button></small> : aviso("last4") || <small>Nunca digite o número completo nem o código de segurança.</small>}</label>
      {erro && <p className="form-error" role="alert">{erro}</p>}
      <div className="multi-account-form-actions">
        <button disabled={Boolean(estado)} data-acao={acao(estado === "pronto", estado === "fazendo")}>{estado === "pronto" ? "✓ Pronto" : estado ? "Salvando..." : cartao ? "Salvar cartão" : "Criar cartão"}</button>
        <button type="button" className="ghost-button" onClick={onFechar}>Cancelar</button>
      </div>
    </form>
  </FormScreen>;
}
