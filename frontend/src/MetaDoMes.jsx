import { ChartNoAxesColumn, ChevronRight } from "lucide-react";
import { money } from "./app-shared.js";
import { metaAtiva } from "./meta-ativa.js";

const MASK = "••••";

// Cartão "Meta do mês" do Início: só existe com uma meta ativa de verdade (com valor definido e ainda não alcançada).
export default function MetaDoMes({ transactions, hideValues, onOpen }) {
  const meta = metaAtiva(transactions);
  if (!meta) return null;
  const valor = (numero) => (hideValues ? MASK : money(numero));
  const Caixa = onOpen ? "button" : "div";
  return (
    <section className="home-split meta-mes-area" aria-label="Meta do mês">
      <Caixa className="meta-mes" {...(onOpen ? { type: "button", onClick: onOpen } : {})}>
        <span className="meta-mes-topo">
          <span className="meta-mes-icone"><ChartNoAxesColumn size={20} aria-hidden="true" /></span>
          <span className="meta-mes-texto"><strong>Meta do mês</strong><small>Economizar {valor(meta.alvo)}{meta.nome && ` · ${meta.nome}`}</small></span>
          {onOpen && <span className="meta-mes-seta"><ChevronRight size={16} aria-hidden="true" /></span>}
        </span>
        <span className="meta-mes-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={meta.pct} aria-label="Progresso da meta"><i style={{ width: `${meta.pct}%` }} /></span>
        <span className="meta-mes-numeros"><span>{valor(meta.guardado)} de {valor(meta.alvo)}</span><b>{meta.pct}%</b></span>
      </Caixa>
    </section>
  );
}
