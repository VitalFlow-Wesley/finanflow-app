import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { money } from "./app-shared.js";
import { dataCurta, dataHora, mascarar, resumoCurto } from "./relatorio-texto.js";
import "./relatorio.css";
import "./carregando.css";

// Relatórios inteligentes dentro do app: conta os não lidos (sininho), abre o relatório tocado no aviso do aparelho e mostra a versão curta dele.
// O relatório inteiro fica na área de Relatórios (RelatorioCompleto.jsx).
export default function RelatoriosApp({ api, id, abrir, onNaoLidos, onAdicionar, onCompleto, hideValues }) {
  const avisar = useRef(); avisar.current = onNaoLidos;
  const abrirAtual = useRef(); abrirAtual.current = abrir;
  const contar = useCallback(() => api("/api/reports").then((data) => { avisar.current(data.naoLidos || 0); return data; }).catch(() => undefined), [api]);
  useEffect(() => {
    const url = new URL(window.location.href), doAviso = url.searchParams.get("relatorio");
    if (doAviso) { url.searchParams.delete("relatorio"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); abrirAtual.current(doAviso); }
    contar();
    import("./relatorio-push.js").then((push) => push.sincronizarAparelho(api)).catch(() => undefined);
    let ultima = Date.now();
    const aoVoltar = () => { if (document.visibilityState === "visible" && Date.now() - ultima > 60000) { ultima = Date.now(); contar(); } };
    const aoTocar = (event) => { if (event.data?.tipo === "abrir-relatorio" && event.data.id) abrirAtual.current(String(event.data.id)); };
    document.addEventListener("visibilitychange", aoVoltar);
    navigator.serviceWorker?.addEventListener?.("message", aoTocar);
    return () => { document.removeEventListener("visibilitychange", aoVoltar); navigator.serviceWorker?.removeEventListener?.("message", aoTocar); avisar.current(0); };
  }, [api, contar]);
  return id ? <Relatorio key={id} api={api} id={id} hideValues={hideValues} onLido={contar} onFechar={() => abrir("")} onAdicionar={onAdicionar} onCompleto={onCompleto} /> : null;
}

function Relatorio({ api, id, hideValues, onLido, onFechar, onAdicionar, onCompleto }) {
  const [dado, setDado] = useState(null);
  const [erro, setErro] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const [falha, setFalha] = useState("");
  const voltar = useRef(null);
  const fechar = useRef(); fechar.current = onFechar;
  const lido = useRef(); lido.current = onLido;
  useEffect(() => {
    let vivo = true;
    api(`/api/reports/${encodeURIComponent(id)}`).then(({ relatorio }) => {
      if (!vivo) return;
      setDado(relatorio);
      if (!relatorio.lido) api(`/api/reports/${relatorio.id}/read`, { method: "POST", body: "{}" }).then(() => lido.current()).catch(() => undefined);
    }).catch((error) => { if (vivo) setErro(error.message); });
    return () => { vivo = false; };
  }, [api, id]);
  useEffect(() => {
    const anterior = document.activeElement;
    voltar.current?.focus();
    const aoTeclar = (event) => { if (event.key === "Escape") fechar.current(); };
    document.addEventListener("keydown", aoTeclar);
    return () => { document.removeEventListener("keydown", aoTeclar); anterior?.focus?.(); };
  }, []);
  async function conferir() {
    setConferindo(true); setFalha("");
    try { const { relatorio } = await api(`/api/reports/${dado.id}/confirm`, { method: "POST", body: "{}" }); setDado((atual) => ({ ...atual, conferidoEm: relatorio.conferidoEm })); lido.current(); }
    catch (error) { setFalha(error.message); }
    finally { setConferindo(false); }
  }

  const c = dado?.conteudo;
  const valor = (n) => (hideValues ? "••••" : money(n));
  const curto = c && resumoCurto(c);
  return (
    <div className="rel rel-tela" role="dialog" aria-modal="true" aria-labelledby="rel-titulo">
      <div className="rel-pagina">
        <header>
          <button type="button" className="rel-voltar" ref={voltar} onClick={onFechar} aria-label="Fechar relatório"><ArrowLeft size={22} aria-hidden="true" /></button>
          <div><h1 id="rel-titulo">{dado?.titulo || "Relatório"}</h1>{dado && <p>{dado.periodo}{dado.origem === "agora" && <em className="rel-selo">Gerado agora</em>}</p>}</div>
        </header>
        {!dado && !erro && <p className="rel-espera" role="status"><span className="cg-mini" aria-hidden="true" />Abrindo o relatório…</p>}
        {erro && <p className="rel-cartao" role="alert">{erro}</p>}
        {c && <>
          <section className="rel-curto" aria-label="Resumo do período">
            {c.vazio && <p>Nenhum lançamento neste período.</p>}
            {curto.linhas.map(([nome, n]) => <p key={nome} className={`rel-linha ${{ Entrou: "is-entrou", Saiu: "is-saiu" }[nome] || "is-saldo"}`}><span>{nome}</span> <strong className={n < 0 && !hideValues ? "neg" : ""}>{valor(n)}</strong></p>)}
            {curto.vence ? <p className="rel-vence"><span><em className={curto.vence.receber ? "receber" : "pagar"}>{curto.vence.receber ? "Receber" : "Pagar"}</em> {curto.vence.descricao}</span> <span>{dataCurta(curto.vence.data)} · {valor(curto.vence.valor)}</span></p> : <p>Nada para vencer nos próximos {c.vencimentos.dias} dias.</p>}
            {curto.outros > 0 && <small>E mais {curto.outros} para vencer nos próximos {c.vencimentos.dias} dias.</small>}
            {curto.alerta && <p className="rel-risco"><TriangleAlert size={18} aria-hidden="true" /><span>{mascarar(curto.alerta, hideValues)}</span></p>}
          </section>
          <section className="rel-fim" aria-labelledby="rel-fim">
            <h2 id="rel-fim">Falta adicionar alguma coisa?</h2>
            <button type="button" className="rel-principal" onClick={onAdicionar}><Plus size={20} aria-hidden="true" />Adicionar lançamento</button>
            {dado.conferidoEm ? <p className="rel-conferido" role="status"><Check size={20} aria-hidden="true" />Conferido em {dataHora(dado.conferidoEm)}</p>
              : <button type="button" className="rel-secundario" disabled={conferindo} onClick={conferir}><Check size={20} aria-hidden="true" />{conferindo ? "Salvando..." : "Tá tudo lançado"}</button>}
            {falha && <p role="alert">{falha}</p>}
          </section>
          {onCompleto && <button type="button" className="rel-link" onClick={() => onCompleto(dado)}>Ver relatório completo<ChevronRight size={18} aria-hidden="true" /></button>}
        </>}
      </div>
    </div>
  );
}
