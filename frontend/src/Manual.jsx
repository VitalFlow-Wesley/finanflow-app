import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import { ETAPAS_MANUAL, PAGINAS_MANUAL, RESUMO_MANUAL } from "./manual-paginas.js";
import { IMAGENS_MANUAL } from "./manual-imagens.js";
import "./manual.css";

// Manual dentro do app (pedido do Wesley, 27/12/2026): as páginas do manual aprovado,
// sem sair do FinanFlow. Carregado sob demanda (lazy em Ajustes.jsx): texto, CSS e
// telas (manual-imagens.js) só baixam quando a pessoa toca em "Manual", então o
// carregamento inicial não cresce. Telas reais, só com dados de teste.
// Página 0 = capa/índice, 1..N = telas por etapa, última = resumo.
const TOTAL = PAGINAS_MANUAL.length + 2;

export default function Manual({ onFechar }) {
  const [pagina, setPagina] = useState(0);
  const topoRef = useRef(null);
  const primeiraDaEtapa = (etapaId) => PAGINAS_MANUAL.findIndex((p) => p.etapa === etapaId) + 1;
  const atual = pagina >= 1 && pagina <= PAGINAS_MANUAL.length ? PAGINAS_MANUAL[pagina - 1] : null;

  useEffect(() => {
    topoRef.current?.scrollIntoView({ block: "start" });
  }, [pagina]);

  return (
    <div className="mn" ref={topoRef}>
      <nav className="mn-etapas" aria-label="Etapas do manual">
        <button type="button" className={`mn-chip${pagina === 0 ? " is-on" : ""}`} onClick={() => setPagina(0)}>
          <BookOpen size={16} aria-hidden="true" />Índice
        </button>
        {ETAPAS_MANUAL.map((etapa) => (
          <button
            key={etapa.id}
            type="button"
            className={`mn-chip${atual?.etapa === etapa.id ? " is-on" : ""}`}
            onClick={() => setPagina(primeiraDaEtapa(etapa.id))}
          >
            {etapa.numero} · {etapa.titulo}
          </button>
        ))}
      </nav>

      {pagina === 0 && (
        <section className="mn-capa" aria-label="Manual de uso">
          <LogoOficial size={52} />
          <h2>Manual de uso</h2>
          <p>Suas finanças em fluxo: lance falando, veja pra onde o dinheiro vai e planeje sem se enrolar.</p>
          <p className="mn-capa-nota">Telas reais do app, com dados de teste. Toque numa página para abrir, ou use Próxima para seguir na ordem.</p>
          {ETAPAS_MANUAL.map((etapa) => (
            <div key={etapa.id} className="mn-indice-grupo">
              <h3><span>{etapa.numero}</span>{etapa.titulo}<small>{etapa.texto}</small></h3>
              <div className="mn-indice">
                {PAGINAS_MANUAL.map((p, i) => p.etapa === etapa.id && (
                  <button key={p.id} type="button" className="mn-indice-item" onClick={() => setPagina(i + 1)}>
                    <span>{p.titulo}</span>
                    <ChevronRight size={19} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {atual && (
        <article className="mn-pagina" aria-label={atual.titulo}>
          <p className="mn-etapa-rotulo">
            Etapa {ETAPAS_MANUAL.find((e) => e.id === atual.etapa).numero} · {ETAPAS_MANUAL.find((e) => e.id === atual.etapa).titulo}
          </p>
          <h2>{atual.titulo}</h2>
          <p className="mn-intro">{atual.intro}</p>
          <div className="mn-corpo">
            <figure className="mn-tela">
              <img src={IMAGENS_MANUAL[atual.imagem]} alt={`Tela do app: ${atual.legenda}, com dados de teste`} />
              <figcaption>{atual.legenda} · dados de teste</figcaption>
            </figure>
            <ol className="mn-passos">
              {atual.passos.map((passo, i) => (
                <li key={i}><span aria-hidden="true">{i + 1}</span><p>{passo}</p></li>
              ))}
            </ol>
          </div>
        </article>
      )}

      {pagina === TOTAL - 1 && (
        <section className="mn-resumo" aria-label="Em resumo">
          <p className="mn-etapa-rotulo">Em resumo</p>
          <h2>Do gasto falado ao fechamento do mês, sem planilha e sem surpresa.</h2>
          <div className="mn-resumo-cartoes">
            {RESUMO_MANUAL.map((item) => (
              <div key={item.titulo} className="mn-resumo-cartao">
                <Check size={20} aria-hidden="true" />
                <strong>{item.titulo}</strong>
                <p>{item.texto}</p>
              </div>
            ))}
          </div>
          <p className="mn-capa-nota">Telas capturadas do sistema real, com dados fictícios de teste. Nenhum dado real de cliente nas imagens.</p>
          {onFechar && <button type="button" className="mn-fechar" onClick={onFechar}>Voltar às Configurações</button>}
        </section>
      )}

      <div className="mn-nav">
        <button type="button" className="mn-nav-btn" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>
          <ArrowLeft size={18} aria-hidden="true" />Anterior
        </button>
        <span className="mn-nav-pos" aria-live="polite">Página {pagina + 1} de {TOTAL}</span>
        <button type="button" className="mn-nav-btn is-next" disabled={pagina === TOTAL - 1} onClick={() => setPagina(pagina + 1)}>
          Próxima<ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="mn-progresso" aria-hidden="true"><i style={{ width: `${((pagina + 1) / TOTAL) * 100}%` }} /></div>
    </div>
  );
}
