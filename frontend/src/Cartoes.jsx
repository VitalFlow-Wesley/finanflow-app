import { useEffect, useRef, useState } from "react";
import { ArchiveRestore, ChevronLeft, ChevronRight, GalleryHorizontal, Layers, LockKeyhole, Plus } from "lucide-react";
import CartaoVisual from "./CartaoVisual.jsx";
import CartaoForm from "./CartaoForm.jsx";
import FaturaCartao from "./FaturaCartao.jsx";
import FormScreen from "./FormScreen.jsx";
import Bloqueio from "./Bloqueio.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import { faturaEmDestaque, rotuloDaFatura } from "./cartoes.js";
import { formatBRL } from "./brl.js";

const CHAVE = "finanflow_cartoes_visao";

// Aba Cartões: carrossel de cartões em pé (o próximo aparece na borda) ou a carteira empilhada. Tocar abre a fatura.
export default function Cartoes({ api, userId, spaceId, meuEspaco, casal, multi, cards, accounts, transactions, hideValues, bloqueio, reload, setMessage, onComprar, pedido }) {
  const hide = (texto) => (hideValues ? "••••" : texto);
  const [visao, setVisao] = useState(() => { try { return localStorage.getItem(CHAVE) === "pilha" ? "pilha" : "carrossel"; } catch { return "carrossel"; } });
  const [aberto, setAberto] = useState(() => (pedido?.cardId ? pedido : null)); // { cardId, mes, pagar }
  const [criando, setCriando] = useState(Boolean(pedido?.novo));
  const [editando, setEditando] = useState("");
  const [atual, setAtual] = useState(0);
  const [cabeTudo, setCabeTudo] = useState(true);
  const [expandido, setExpandido] = useState("");
  const [erro, setErro] = useState("");
  const [focar, setFocar] = useState("");
  const trilho = useRef(null);
  const ativos = cards.filter((c) => !c.archived), arquivados = cards.filter((c) => c.archived);
  const meus = ativos.filter((c) => c.meu), semVaga = Boolean(bloqueio) && meus.length > 0;
  const base = `/api/spaces/${spaceId}/cards`, total = ativos.length + 1; // o último é "Adicionar cartão"

  const itens = () => [...(trilho.current?.children || [])];
  function medir() {
    const caixa = trilho.current;
    if (!caixa) return;
    const inicio = caixa.getBoundingClientRect().left, fim = caixa.scrollLeft + caixa.clientWidth >= caixa.scrollWidth - 2;
    const perto = itens().map((li, i) => [Math.abs(li.getBoundingClientRect().left - inicio), i]).sort((a, b) => a[0] - b[0])[0]?.[1] || 0;
    setCabeTudo(caixa.scrollWidth <= caixa.clientWidth + 2);
    setAtual(fim && caixa.scrollLeft > 2 ? total - 1 : perto);
  }
  function irPara(i, calmo = false) {
    const li = itens()[Math.max(0, Math.min(total - 1, i))], caixa = trilho.current;
    if (!li) return;
    caixa.scrollTo({ left: caixa.scrollLeft + li.getBoundingClientRect().left - caixa.getBoundingClientRect().left - (parseFloat(getComputedStyle(caixa).scrollPaddingLeft) || 0), behavior: calmo || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  useEffect(() => { medir(); window.addEventListener("resize", medir); return () => window.removeEventListener("resize", medir); }, [ativos.length, visao]);
  // Cartão recém-criado aparece na frente.
  useEffect(() => { const i = ativos.findIndex((c) => c._id === focar); if (i >= 0) { irPara(i); setExpandido(focar); setFocar(""); } }, [focar, cards]);

  const trocarVisao = (qual) => { setVisao(qual); try { localStorage.setItem(CHAVE, qual); } catch { /* sem armazenamento */ } };
  const abrir = (cartao) => { const fatura = faturaEmDestaque(cartao); setAberto({ cardId: cartao._id, mes: fatura?.mes || cartao.atual }); };
  const novo = () => { setErro(""); setCriando(true); };
  const rotulo = (cartao) => { const f = faturaEmDestaque(cartao); return `${cartao.name}: ${rotuloDaFatura(f).toLowerCase()} ${hideValues ? "oculta" : formatBRL(f.aberto)}. Abrir fatura`; };
  const cartaoAberto = aberto && cards.find((c) => c._id === aberto.cardId);

  return <section className="cc" aria-label="Cartões de crédito">
    <header className="cc-topo">
      <div><h2>Cartões</h2><p>{ativos.length ? "Toque em um cartão para ver a fatura e pagar." : "Fatura, limite e vencimento calculados para você."}</p></div>
      <button type="button" className="cc-novo" onClick={novo}>{semVaga ? <LockKeyhole size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}Adicionar cartão</button>
    </header>
    {ativos.length > 1 && <div className="cc-visao" role="group" aria-label="Como ver os cartões">
      {[["carrossel", "Um por vez", GalleryHorizontal], ["pilha", "Carteira empilhada", Layers]].map(([id, nome, Icone]) => <button type="button" key={id} aria-pressed={visao === id} onClick={() => trocarVisao(id)}><Icone size={16} aria-hidden="true" />{nome}</button>)}
    </div>}

    {visao === "pilha" && ativos.length > 1
      ? <ul className="cc-pilha" aria-label="Carteira empilhada">{ativos.map((cartao, i) => { const seAbre = expandido ? expandido === cartao._id : i === ativos.length - 1; return <li key={cartao._id} className={seAbre ? "is-aberto" : ""} data-achar={cartao._id} style={{ zIndex: i + 1 }}>
        <button type="button" className="cc-cartao" aria-expanded={seAbre} aria-label={seAbre ? rotulo(cartao) : `Mostrar ${cartao.name}`} onClick={() => (seAbre ? abrir(cartao) : setExpandido(cartao._id))}><CartaoVisual cartao={cartao} hide={hide} casal={casal} resumido={!seAbre} /></button>
      </li>; })}</ul>
      : <div className="cc-carrossel" data-sem-swipe>
        <ul className="cc-trilho" ref={trilho} onScroll={medir} tabIndex={-1} aria-label="Seus cartões">
          {ativos.map((cartao) => <li key={cartao._id} data-achar={cartao._id}><button type="button" className="cc-cartao" aria-label={rotulo(cartao)} onClick={() => abrir(cartao)}><CartaoVisual cartao={cartao} hide={hide} casal={casal} /></button></li>)}
          <li><button type="button" className="cc-fantasma" onClick={novo}><span aria-hidden="true">{semVaga ? <LockKeyhole size={24} /> : <Plus size={24} />}</span><strong>{ativos.length ? "Adicionar outro cartão" : "Adicionar meu primeiro cartão"}</strong><small>{semVaga ? "Disponível no Plus e no Premium" : "Banco, limite, fechamento e vencimento"}</small></button></li>
        </ul>
        {!cabeTudo && <div className="cc-passos">
          <button type="button" className="cc-seta" aria-label="Cartão anterior" disabled={atual === 0} onClick={() => irPara(atual - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          <span className="cc-pontos" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i === atual ? "on" : ""} />)}</span>
          <span className="multi-sr" role="status">{atual < ativos.length ? `Cartão ${atual + 1} de ${ativos.length}` : "Adicionar cartão"}</span>
          <button type="button" className="cc-seta" aria-label="Próximo cartão" disabled={atual >= total - 1} onClick={() => irPara(atual + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>}
      </div>}

    {arquivados.length > 0 && <details className="cc-arquivados" open={arquivados.some((c) => c.usado > 0) || undefined}>
      <summary>Cartões arquivados ({arquivados.length})</summary>
      <ul>{arquivados.map((cartao) => <li key={cartao._id} data-achar={cartao._id}>
        <button type="button" className="cc-cartao" aria-label={rotulo(cartao)} onClick={() => abrir(cartao)}><CartaoVisual cartao={cartao} hide={hide} casal={casal} resumido /></button>
        {cartao.meu && <BotaoAcao className="cc-reativar" fazendo="Reativando..." onErro={setErro} fazer={async () => { setErro(""); await api(`${base}/${cartao._id}`, { method: "PUT", body: JSON.stringify({ archived: false }) }); window.setTimeout(() => reload().catch((e) => setErro(e.message)), 900); setMessage(`Cartão ${cartao.name} reativado.`); }}><ArchiveRestore size={16} aria-hidden="true" />Reativar</BotaoAcao>}
      </li>)}</ul>
    </details>}
    {erro && <p className="form-error" role="alert">{erro}</p>}

    {criando && (semVaga
      ? <FormScreen title="Adicionar cartão" onClose={() => setCriando(false)} label="Fechar novo cartão"><Bloqueio {...bloqueio} onInicio={undefined} recurso="cartoes" /></FormScreen>
      : <CartaoForm api={api} base={base} cards={cards} onFechar={() => setCriando(false)} onSalvo={async (cartao) => { await reload(); setCriando(false); setFocar(cartao._id); setMessage(`Cartão ${cartao.name} criado.`); }} />)}
    {cartaoAberto && <FaturaCartao key={cartaoAberto._id} api={api} base={base} userId={userId} spaceId={spaceId} meuEspaco={meuEspaco} casal={casal} multi={multi} cartao={cartaoAberto} accounts={accounts} transactions={transactions} hide={hide} mesInicial={aberto.mes || cartaoAberto.atual} pagarJa={Boolean(aberto.pagar)} reload={reload} setMessage={setMessage} onComprar={onComprar} onEditar={() => setEditando(cartaoAberto._id)} onFechar={() => setAberto(null)} />}
    {editando && cards.some((c) => c._id === editando) && <CartaoForm api={api} base={base} cards={cards} cartao={cards.find((c) => c._id === editando)} onFechar={() => setEditando("")} onSalvo={async (cartao, valeDesde) => { await reload(); setEditando(""); setMessage(valeDesde ? "Cartão atualizado. As datas novas valem da próxima fatura em diante; a que já teve pagamento não muda." : `Cartão ${cartao.name} atualizado.`); }} />}
  </section>;
}
