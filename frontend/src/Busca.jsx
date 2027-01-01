import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, ChartPie, CreditCard, House, KeyRound, ListChecks, FileDown, HeartHandshake, Plus, Search, Settings, Sparkles, Target, TrendingUp, UserRound, X } from "lucide-react";
import { api, money, moneyNegative, today } from "./app-shared.js";
import { buscar, destinos } from "./busca.js";
import Simbolo from "./Simbolo.jsx";
import "./busca.css";

const ICONES = { lancamento: Plus, transferir: ArrowLeftRight, "Início": House, "Lançamentos": ListChecks, Contas: CreditCard, Planejamento: TrendingUp, "Relatórios": ChartPie, Assistente: Sparkles, "Importar extrato": FileDown, "Conectar assistente": KeyRound, Casal: HeartHandshake, "Configurações": Settings, Perfil: UserRound };
const ALVOS = { meta: "#metas-reservas", plano: "#planejar-compra", limite: ".category-limits" };

// A tela escolhida pode ainda estar carregando: espera o alvo aparecer, rola até ele e o destaca por um instante.
function destacar(seletor, tentativas = 40) {
  const alvo = document.querySelector(seletor);
  if (!alvo) { if (tentativas) setTimeout(() => destacar(seletor, tentativas - 1), 100); return; }
  const calmo = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  alvo.scrollIntoView({ block: "center", behavior: calmo ? "auto" : "smooth" });
  alvo.setAttribute("data-achado", "");
  setTimeout(() => alvo.removeAttribute("data-achado"), 4000);
}

// Paleta do Ctrl+K. Só leva a pessoa até o lugar: nunca salva, paga nem exclui nada.
export default function Busca({ semLimites = false, onClose, spaceId, transactions, accounts, cards, plans, ligados, hideValues, go, abrirCartao, setMonth, openNew, openTransfer }) {
  const [texto, setTexto] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [limits, setLimits] = useState([]);
  const lista = useRef(null), campo = useRef(null);
  const lugares = useMemo(() => destinos(ligados), [ligados.transferir, ligados.planejamento, ligados.relatorios]);
  const grupos = useMemo(() => buscar(texto, { transactions, accounts, cards, plans, limits, destinos: lugares, hoje: today }), [texto, transactions, accounts, cards, plans, limits, lugares]);
  const itens = grupos.flatMap((grupo) => grupo.itens);

  useEffect(() => {
    if (semLimites || ligados.planejamento === false) return undefined;
    let vivo = true;
    api(`/api/spaces/${spaceId}/category-limits`).then((data) => { if (vivo) setLimits(data?.limits || []); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [spaceId]);
  useEffect(() => {
    const antes = document.body.style.overflow, foco = document.activeElement;
    document.body.style.overflow = "hidden";
    campo.current?.focus();
    const tecla = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", tecla);
    return () => { document.body.style.overflow = antes; document.removeEventListener("keydown", tecla); foco?.focus?.({ preventScroll: true }); };
  }, []);
  useEffect(() => { lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [ativo, texto]);

  function escolher(item) {
    if (!item) return;
    onClose();
    if (item.id === "lancamento") return openNew();
    if (item.id === "transferir") return openTransfer();
    if (item.grupo === "Telas") return go(item.id);
    if (item.grupo === "Cartões") return abrirCartao({ cardId: item.id });
    if (item.grupo === "Lançamentos") setMonth(String(item.item.date).slice(0, 7));
    if (item.grupo === "Contas") abrirCartao({ aba: "conta" }); else go(item.grupo);
    destacar(ALVOS[item.alvo] || `[data-achar="${item.id}"]`);
  }
  function teclar(event) {
    if (event.nativeEvent.isComposing) return;
    const passo = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (passo && itens.length) { event.preventDefault(); setAtivo((atual) => (atual + passo + itens.length) % itens.length); }
    if (event.key === "Enter") { event.preventDefault(); escolher(itens[ativo]); }
    if (event.key === "Tab") event.preventDefault(); // o foco não sai da busca; Esc fecha
  }
  const valor = ({ valor: v, item }) => (v === undefined ? null : <em>{hideValues ? "••••" : item && !["receita", "transferencia", "transferencia_recebida"].includes(item.type) ? moneyNegative(v) : money(v)}</em>);
  let posicao = -1;

  return createPortal(<div className="busca-fundo" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="busca" role="dialog" aria-modal="true" aria-label="Pesquisar no FinanFlow">
      <div className="busca-campo">
        <Search size={20} aria-hidden="true" />
        <input ref={campo} role="combobox" aria-label="Pesquisar" aria-expanded="true" aria-controls="busca-lista" aria-activedescendant={itens[ativo] ? `busca-${ativo}` : undefined} autoComplete="off" spellCheck="false" enterKeyHint="go" maxLength={120} placeholder="Lançamento, valor, conta, tela…" value={texto} onChange={(event) => { setTexto(event.target.value); setAtivo(0); }} onKeyDown={teclar} />
        <button type="button" className="busca-fechar" aria-label="Fechar pesquisa" onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
      <div className="busca-lista" id="busca-lista" role="listbox" aria-label="Resultados" ref={lista}>
        {grupos.map(({ grupo, itens: doGrupo, resto }) => <div role="group" aria-label={grupo} key={grupo}>
          <p className="busca-grupo" aria-hidden="true">{grupo}</p>
          {doGrupo.map((item) => {
            posicao += 1;
            const i = posicao, Icone = ICONES[item.id] || (grupo === "Contas" || grupo === "Cartões" ? CreditCard : Target);
            return <div role="option" id={`busca-${i}`} aria-selected={i === ativo} className="busca-item" key={item.id} onMouseMove={() => setAtivo(i)} onClick={() => escolher(item)}>
              {item.item ? <Simbolo item={item.item} /> : <span className="busca-icone"><Icone size={18} aria-hidden="true" /></span>}
              <span className="busca-texto"><strong>{item.titulo}</strong><small>{item.item?.status === "pendente" ? "Pendente · " : ""}{item.detalhe}</small></span>
              {valor(item)}
            </div>;
          })}
          {resto > 0 && <p className="busca-resto">Mais {resto} {resto === 1 ? "resultado" : "resultados"}. Escreva mais para afinar.</p>}
        </div>)}
      </div>
      {!itens.length && <p className="busca-vazia" role="status"><strong>Nada encontrado para “{texto.trim()}”.</strong> Tente a descrição, a categoria, o valor ou o nome da conta.</p>}
      <p className="busca-dica" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> escolher <kbd>Enter</kbd> abrir <kbd>Esc</kbd> fechar</p>
    </section>
  </div>, document.getElementById("root"));
}
