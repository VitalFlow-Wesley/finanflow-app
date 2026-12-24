import { useEffect, useRef, useState } from "react";
import { Lightbulb, TriangleAlert, X } from "lucide-react";
import { api, money } from "./app-shared.js";
import { DashboardSelect } from "./app-parts.jsx";
import { dataCurta, dataHora, FREQUENCIAS, mascarar, separarNegativos } from "./relatorio-texto.js";
import "./relatorio.css";
import "./carregando.css";

const NOMES = Object.fromEntries(FREQUENCIAS);

// Área de Relatórios: os relatórios inteligentes guardados, inteiros. Sem nenhum guardado, a seção não aparece.
export default function RelatorioCompleto({ id, abrir, hideValues }) {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    let vivo = true;
    api("/api/reports").then((data) => { if (vivo) setLista(data.relatorios || []); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);
  if (!lista.length && !id) return null;
  const opcoes = [{ value: "", label: "Escolha um relatório" }, ...lista.map((r) => ({ value: r.id, label: `${NOMES[r.tipo]} · ${r.periodo}` }))];
  return (
    <section className="rel rel-completo" aria-labelledby="rel-completo">
      <h3 id="rel-completo">Relatórios inteligentes</h3>
      {lista.length > 0 && <DashboardSelect label="Escolher relatório" value={id} onChange={abrir} options={opcoes} />}
      {id && <Inteiro key={id} id={id} hideValues={hideValues} onFechar={() => abrir("")} />}
    </section>
  );
}

function Inteiro({ id, hideValues, onFechar }) {
  const [dado, setDado] = useState(null);
  const [erro, setErro] = useState("");
  const titulo = useRef(null);
  useEffect(() => {
    let vivo = true;
    api(`/api/reports/${encodeURIComponent(id)}`).then(({ relatorio }) => { if (vivo) setDado(relatorio); }).catch((error) => { if (vivo) setErro(error.message); });
    return () => { vivo = false; };
  }, [id]);
  useEffect(() => { if (dado) { titulo.current?.focus({ preventScroll: true }); titulo.current?.scrollIntoView({ block: "start" }); } }, [dado]);

  const c = dado?.conteudo;
  const valor = (n) => (hideValues ? "••••" : money(n));
  const texto = (t) => mascarar(t, hideValues);
  const Numero = ({ nome, n, tom }) => <div className={`rel-num is-${tom}`}><small>{nome}</small><strong className={n < 0 && !hideValues ? "neg" : ""}>{valor(n)}</strong></div>;
  if (erro) return <p className="rel-cartao" role="alert">{erro}</p>;
  if (!c) return <p className="rel-espera" role="status"><span className="cg-mini" aria-hidden="true" />Abrindo o relatório…</p>;
  return (
    <>
      <div className="rel-topo"><h3 ref={titulo} tabIndex={-1}>{dado.titulo} · {dado.periodo}</h3><button type="button" className="rel-voltar" onClick={onFechar} aria-label="Fechar relatório"><X size={20} aria-hidden="true" /></button></div>
      <p className="rel-veredito">{separarNegativos(texto(c.veredito)).map((parte, i) => (i % 2 ? <span className="neg" key={i}>{parte}</span> : parte))}</p>
      {!c.vazio && <section className="rel-nums" aria-label="Números do período">
        <Numero nome="Entrou" n={c.entrou} tom="entrou" /><Numero nome="Saiu" n={c.saiu} tom="saiu" />
        <Numero nome="Saldo do período" n={c.saldoPeriodo} tom="saldo" />{c.saldoTotal !== null && <Numero nome="Saldo total" n={c.saldoTotal} tom="saldo" />}
      </section>}
      {c.guardado > 0 && <p className="rel-cartao">Guardado em metas: <b>{valor(c.guardado)}</b></p>}
      {c.alertas.length > 0 && <section className="rel-cartao is-alerta"><h4><TriangleAlert size={19} aria-hidden="true" />Atenção</h4><ul>{c.alertas.map((a) => <li key={a.texto}>{texto(a.texto)}</li>)}</ul></section>}
      {c.acao && <section className="rel-cartao is-acao"><h4><Lightbulb size={19} aria-hidden="true" />O que fazer</h4><p>{texto(c.acao)}</p></section>}
      {c.maiores.length > 0 && <section className="rel-cartao"><h4>Maiores gastos</h4><ul className="rel-lista">{c.maiores.map((m, i) => <li key={i}><span><strong>{m.descricao}</strong><small>{m.categoria}{dado.tipo === "diario" ? "" : ` · ${dataCurta(m.data)}`}</small></span><b>{valor(m.valor)}</b></li>)}</ul></section>}
      {c.categorias.length > 0 && <section className="rel-cartao"><h4>Onde mais pesou</h4><ul className="rel-lista">{c.categorias.map((k) => <li key={k.nome} className="rel-cat"><span><strong>{k.nome}</strong><small>{k.percentual}% dos gastos</small></span><b>{valor(k.valor)}</b><i aria-hidden="true"><i style={{ width: `${k.percentual}%` }} /></i></li>)}</ul></section>}
      {c.comparacao && <section className="rel-cartao"><h4>Comparando</h4><p>{texto(c.comparacao.texto)}</p></section>}
      <section className="rel-cartao"><h4>Próximos {c.vencimentos.dias} dias</h4>
        {c.vencimentos.total ? <ul className="rel-lista">{c.vencimentos.itens.map((v, i) => <li key={i}><span><strong>{v.descricao}</strong><small><em className={v.receber ? "receber" : "pagar"}>{v.receber ? "Receber" : "Pagar"}</em> {dataCurta(v.data)}</small></span><b>{valor(v.valor)}</b></li>)}</ul> : <p>Nada para vencer.</p>}
        {c.vencimentos.total > c.vencimentos.itens.length && <small>E mais {c.vencimentos.total - c.vencimentos.itens.length}.</small>}
      </section>
      <p className="rel-pe">Gerado em {dataHora(dado.geradoEm)}, só com os lançamentos do seu espaço individual.</p>
    </>
  );
}
