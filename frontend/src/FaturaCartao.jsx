import { useEffect, useState } from "react";
import { Archive, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import FormScreen from "./FormScreen.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import CartaoVisual from "./CartaoVisual.jsx";
import PagarFatura from "./PagarFatura.jsx";
import { TituloComSimbolo } from "./Simbolo.jsx";
import { Carga } from "./Carga.jsx";
import { ESTADOS, diaMes, fechaEVence, mesesDoCartao, nomeDaFatura } from "./cartoes.js";
import { formatBRL } from "./brl.js";

// Uma fatura por dentro: total, já pago, falta pagar, compras e pagamentos. Os números vêm sempre do servidor.
export default function FaturaCartao({ api, base, spaceId, meuEspaco, casal, multi, cartao, accounts, transactions, hide, mesInicial, pagarJa, reload, setMessage, onComprar, onEditar, onFechar }) {
  const [mes, setMes] = useState(mesInicial);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const [pagando, setPagando] = useState(pagarJa ? {} : null); // {} = novo pagamento; { pagamento } = corrigir
  const [feito, setFeito] = useState(null);
  const [excluindo, setExcluindo] = useState(false);
  const url = `${base}/${cartao._id}`;
  useEffect(() => {
    let vivo = true;
    setErro("");
    api(`${url}/faturas/${mes}`).then((r) => { if (vivo) setDados(r); }).catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [mes, versao, cartao]);
  const daVez = dados?.fatura.mes === mes ? dados : null, fatura = daVez?.fatura;
  const meses = mesesDoCartao(cartao), i = meses.indexOf(mes);
  const trocar = (novo) => { setFeito(null); setErro(""); setMes(novo); };
  const nomeDaConta = (id) => accounts.find((c) => String(c._id) === String(id))?.name || "";
  async function atualizar() { await reload(); setVersao((n) => n + 1); }
  async function desfazer(pagamento) {
    setErro("");
    await api(`/api/spaces/${spaceId}/transactions/${pagamento._id}`, { method: "DELETE" });
    window.setTimeout(() => { atualizar().catch((e) => setErro(e.message)); setFeito({ texto: `Pagamento de ${formatBRL(pagamento.amount)} desfeito. O valor voltou para a conta.` }); }, 900);
  }
  const quem = (item) => casal && (item.meu ? "Você" : String(item.responsibleName || "Parceiro(a)").split(/\s+/)[0]);
  const compra = (item) => <li key={item._id}><span><TituloComSimbolo item={item} /><small>{[diaMes(item.date), item.category, item.installmentCount > 1 && `parcela ${item.installmentNumber}/${item.installmentCount}`, item.recurrence === "monthly" && "todo mês", quem(item)].filter(Boolean).join(" · ")}</small></span><b data-money>{hide(formatBRL(item.amount))}</b></li>;

  if (pagando && fatura && (fatura.aberto > 0 || pagando.pagamento)) return <PagarFatura api={api} url={url} cartao={cartao} fatura={fatura} pagamento={pagando.pagamento} accounts={accounts.filter((c) => !meuEspaco || String(c.spaceId) === String(meuEspaco))} transactions={transactions} multi={multi} hide={hide} onVoltar={() => setPagando(null)} onPago={async (transaction) => {
    await atualizar();
    const falta = Math.round((fatura.aberto + (pagando.pagamento?.amount || 0) - transaction.amount) * 100) / 100, conta = nomeDaConta(transaction.accountId);
    setFeito({ texto: `${pagando.pagamento ? "Pagamento corrigido para" : "Pago"} ${formatBRL(transaction.amount)}${conta ? ` com ${conta}` : ""}. ${falta > 0 ? `Falta ${formatBRL(falta)} nesta fatura.` : "Fatura quitada."}`, pagamento: pagando.pagamento ? null : transaction });
    setPagando(null);
  }} />;

  return <FormScreen title={cartao.name} subtitle={cartao.archived ? "Cartão arquivado" : "Fatura do cartão"} onClose={onFechar} label="Fechar fatura">
    <div className="fc">
      <CartaoVisual cartao={cartao} hide={hide} casal={casal} resumido />
      <div className="fc-mes">
        <button type="button" aria-label="Fatura anterior" disabled={i <= 0} onClick={() => trocar(meses[i - 1])}><ChevronLeft size={20} aria-hidden="true" /></button>
        <div role="status">{fatura ? <><h3>{nomeDaFatura(fatura)}</h3><small>{fechaEVence(fatura)}</small></> : <h3>Carregando…</h3>}</div>
        <button type="button" aria-label="Próxima fatura" disabled={i < 0 || i >= meses.length - 1} onClick={() => trocar(meses[i + 1])}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
      {feito && <p className="fc-feito" role="status"><span>{feito.texto}</span>{feito.pagamento && <BotaoAcao fazendo="Desfazendo..." onErro={setErro} fazer={() => desfazer(feito.pagamento)}>Desfazer</BotaoAcao>}</p>}
      {erro && <p className="form-error" role="alert">{erro} {!daVez && <button type="button" className="fc-link" onClick={() => setVersao((n) => n + 1)}>Tentar de novo</button>}</p>}
      {!daVez && !erro && <Carga ativo tipo="lista" rotulo="Carregando fatura…" />}
      {daVez && <>
        <section className={`fc-caixa fc-numeros is-${fatura.estado}`}>
          <em>{ESTADOS[fatura.estado]}</em>
          <dl><div className="fc-falta"><dt>Falta pagar</dt><dd data-money>{hide(formatBRL(fatura.aberto))}</dd></div><div><dt>Total</dt><dd data-money>{hide(formatBRL(fatura.total))}</dd></div><div><dt>Já pago</dt><dd data-money>{hide(formatBRL(fatura.pago))}</dd></div></dl>
          {fatura.aMais > 0 && <p>Você pagou {hide(formatBRL(fatura.aMais))} a mais do que as compras que estão aqui. Corrija ou desfaça um pagamento.</p>}
          {fatura.previsto > 0 && <p>Ainda devem entrar {hide(formatBRL(fatura.previsto))} de contas mensais.</p>}
          {fatura.aberto > 0 && <button type="button" className="fc-pagar" onClick={() => { setFeito(null); setPagando({}); }}>Pagar fatura</button>}
        </section>
        <section className="fc-caixa" aria-label="Compras da fatura"><h3>Compras ({daVez.compras.length})</h3>{daVez.compras.length ? <ul>{daVez.compras.map(compra)}</ul> : <p>Nenhuma compra nesta fatura.</p>}
          {daVez.previstas.length > 0 && <><h3>Previstas ({daVez.previstas.length})</h3><ul>{daVez.previstas.map(compra)}</ul></>}
          {daVez.compras.length > 0 && <small>Para corrigir ou excluir uma compra, vá em Lançamentos, no mês dela.</small>}</section>
        {daVez.pagamentos.length > 0 && <section className="fc-caixa" aria-label="Pagamentos da fatura"><h3>Pagamentos ({daVez.pagamentos.length})</h3><ul>{daVez.pagamentos.map((item) => <li key={item._id} className="fc-pagamento"><span><strong>{diaMes(item.date)}{nomeDaConta(item.accountId) && ` · ${nomeDaConta(item.accountId)}`}</strong>{quem(item) && <small>{quem(item)}</small>}</span><b data-money>{hide(formatBRL(item.amount))}</b>
          {item.meu && <span className="fc-dois"><button type="button" onClick={() => { setFeito(null); setPagando({ pagamento: item }); }}>Corrigir</button><BotaoAcao fazendo="Desfazendo..." onErro={setErro} fazer={() => desfazer(item)}>Desfazer pagamento</BotaoAcao></span>}</li>)}</ul></section>}
        <div className="fc-acoes">
          {!cartao.archived && <button type="button" onClick={() => onComprar(cartao._id)}><Plus size={16} aria-hidden="true" />Lançar compra</button>}
          {cartao.meu && <>
            <button type="button" onClick={onEditar}><Pencil size={16} aria-hidden="true" />Editar cartão</button>
            {!cartao.archived && <BotaoAcao fazendo="Arquivando..." onErro={setErro} fazer={async () => { await api(url, { method: "PUT", body: JSON.stringify({ archived: true }) }); window.setTimeout(() => { reload().catch(() => undefined); onFechar(); setMessage(`Cartão ${cartao.name} arquivado.${cartao.usado > 0 ? " As faturas em aberto continuam em Cartões arquivados." : ""}`); }, 900); }}><Archive size={16} aria-hidden="true" />Arquivar</BotaoAcao>}
            <button type="button" className="fc-excluir" aria-expanded={excluindo} onClick={() => setExcluindo(!excluindo)}><Trash2 size={16} aria-hidden="true" />Excluir</button>
          </>}
        </div>
        {excluindo && <section className="fc-caixa fc-confirma" role="group" aria-label={`Excluir ${cartao.name}`}>
          <p><strong>Excluir o cartão {cartao.name}?</strong> Só dá para excluir cartão sem compra nem pagamento. Com histórico, arquive.</p>
          <div className="fc-dois"><BotaoAcao className="fc-sim" fazendo="Excluindo..." onErro={setErro} fazer={async () => { setErro(""); await api(url, { method: "DELETE" }); window.setTimeout(() => { reload().catch(() => undefined); onFechar(); setMessage(`Cartão ${cartao.name} excluído.`); }, 900); }}>Sim, excluir</BotaoAcao><button type="button" onClick={() => setExcluindo(false)}>Voltar</button></div>
        </section>}
      </>}
    </div>
  </FormScreen>;
}
