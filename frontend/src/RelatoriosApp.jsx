import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Lightbulb, Plus, TriangleAlert } from "lucide-react";
import { money } from "./app-shared.js";
import { mascarar, separarNegativos } from "./relatorio-texto.js";
import "./relatorio.css";
import "./carregando.css";

// Relatórios inteligentes dentro do app: conta os não lidos (sininho), abre o relatório tocado no aviso do aparelho e mostra a tela dele.
export default function RelatoriosApp({ api, id, abrir, onNaoLidos, onAdicionar, hideValues }) {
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
  return id ? <Relatorio key={id} api={api} id={id} hideValues={hideValues} onLido={contar} onFechar={() => abrir("")} onAdicionar={onAdicionar} /> : null;
}

const dataCurta = (iso) => String(iso).slice(0, 10).split("-").reverse().slice(0, 2).join("/");
const dataHora = (valor) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(valor)).replace(",", " às");

function Relatorio({ api, id, hideValues, onLido, onFechar, onAdicionar }) {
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
  const texto = (t) => mascarar(t, hideValues);
  const Numero = ({ nome, n, tom }) => <div className={`rel-num is-${tom}`}><small>{nome}</small><strong className={n < 0 && !hideValues ? "neg" : ""}>{valor(n)}</strong></div>;
  return (
    <div className="rel" role="dialog" aria-modal="true" aria-labelledby="rel-titulo">
      <div className="rel-pagina">
        <header>
          <button type="button" className="rel-voltar" ref={voltar} onClick={onFechar} aria-label="Fechar relatório"><ArrowLeft size={22} aria-hidden="true" /></button>
          <div><h1 id="rel-titulo">{dado?.titulo || "Relatório"}</h1>{dado && <p>{dado.periodo}{dado.origem === "agora" && <em className="rel-selo">Gerado agora</em>}</p>}</div>
        </header>
        {!dado && !erro && <p className="rel-espera" role="status"><span className="cg-mini" aria-hidden="true" />Abrindo o relatório…</p>}
        {erro && <p className="rel-cartao" role="alert">{erro}</p>}
        {c && <>
          <p className="rel-veredito">{separarNegativos(texto(c.veredito)).map((parte, i) => (i % 2 ? <span className="neg" key={i}>{parte}</span> : parte))}</p>
          {!c.vazio && <section className="rel-nums" aria-label="Números do período">
            <Numero nome="Entrou" n={c.entrou} tom="entrou" /><Numero nome="Saiu" n={c.saiu} tom="saiu" />
            <Numero nome="Saldo do período" n={c.saldoPeriodo} tom="saldo" />{c.saldoTotal !== null && <Numero nome="Saldo total" n={c.saldoTotal} tom="saldo" />}
          </section>}
          {c.guardado > 0 && <p className="rel-cartao">Guardado em metas: <b>{valor(c.guardado)}</b></p>}
          {c.alertas.length > 0 && <section className="rel-cartao is-alerta"><h2><TriangleAlert size={19} aria-hidden="true" />Atenção</h2><ul>{c.alertas.map((a) => <li key={a.texto}>{texto(a.texto)}</li>)}</ul></section>}
          {c.acao && <section className="rel-cartao is-acao"><h2><Lightbulb size={19} aria-hidden="true" />O que fazer</h2><p>{texto(c.acao)}</p></section>}
          {c.maiores.length > 0 && <section className="rel-cartao"><h2>Maiores gastos</h2><ul className="rel-lista">{c.maiores.map((m, i) => <li key={i}><span><strong>{m.descricao}</strong><small>{m.categoria}{dado.tipo === "diario" ? "" : ` · ${dataCurta(m.data)}`}</small></span><b>{valor(m.valor)}</b></li>)}</ul></section>}
          {c.categorias.length > 0 && <section className="rel-cartao"><h2>Onde mais pesou</h2><ul className="rel-lista">{c.categorias.map((k) => <li key={k.nome} className="rel-cat"><span><strong>{k.nome}</strong><small>{k.percentual}% dos gastos</small></span><b>{valor(k.valor)}</b><i aria-hidden="true"><i style={{ width: `${k.percentual}%` }} /></i></li>)}</ul></section>}
          {c.comparacao && <section className="rel-cartao"><h2>Comparando</h2><p>{texto(c.comparacao.texto)}</p></section>}
          <section className="rel-cartao"><h2>Próximos {c.vencimentos.dias} dias</h2>
            {c.vencimentos.total ? <ul className="rel-lista">{c.vencimentos.itens.map((v, i) => <li key={i}><span><strong>{v.descricao}</strong><small><em className={v.receber ? "receber" : "pagar"}>{v.receber ? "Receber" : "Pagar"}</em> {dataCurta(v.data)}</small></span><b>{valor(v.valor)}</b></li>)}</ul> : <p>Nada para vencer.</p>}
            {c.vencimentos.total > c.vencimentos.itens.length && <small>E mais {c.vencimentos.total - c.vencimentos.itens.length}.</small>}
          </section>
          <section className="rel-fim" aria-labelledby="rel-fim">
            <h2 id="rel-fim">Falta adicionar alguma coisa?</h2>
            <button type="button" className="rel-principal" onClick={onAdicionar}><Plus size={20} aria-hidden="true" />Adicionar lançamento</button>
            {dado.conferidoEm ? <p className="rel-conferido" role="status"><Check size={20} aria-hidden="true" />Conferido em {dataHora(dado.conferidoEm)}</p>
              : <button type="button" className="rel-secundario" disabled={conferindo} onClick={conferir}><Check size={20} aria-hidden="true" />{conferindo ? "Salvando..." : "Tá tudo lançado"}</button>}
            {falha && <p role="alert">{falha}</p>}
          </section>
          <p className="rel-pe">Gerado em {dataHora(dado.geradoEm)}, só com os lançamentos do seu espaço individual.</p>
        </>}
      </div>
    </div>
  );
}
