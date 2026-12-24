import { useEffect, useRef, useState } from "react";
import { Bell, CalendarClock, ChartPie, Megaphone, X } from "lucide-react";
import { today } from "./app-shared.js";
import { daysUntil, noticeLabel } from "./due-notices.js";
import "./avisos.css";

// Painel do sininho: só mostra avisos que existem (comunicados do FinanFlow, vencimentos e relatórios da pessoa).
export default function Avisos({ api, onRelatorio, geral = "", comunicados = [], vencimentos = [], onClose, onVencimentos }) {
  const fechar = useRef(null);
  const aoFechar = useRef(onClose);
  aoFechar.current = onClose;
  useEffect(() => {
    const anterior = document.activeElement;
    fechar.current?.focus();
    const aoTeclar = (event) => { if (event.key === "Escape") aoFechar.current(); };
    document.addEventListener("keydown", aoTeclar);
    return () => { document.removeEventListener("keydown", aoTeclar); anterior?.focus?.(); };
  }, []);
  // Relatórios inteligentes: ficam guardados para reler. Os novos vêm antes dos vencimentos; os já lidos, depois.
  const [relatorios, setRelatorios] = useState(null);
  const [falhou, setFalhou] = useState(false);
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    let vivo = true;
    api("/api/reports").then((data) => { if (vivo) setRelatorios(data.relatorios || []); }).catch(() => { if (vivo) { setRelatorios([]); setFalhou(true); } });
    return () => { vivo = false; };
  }, [api]);
  const comoItem = (r) => ({ id: r.id, relatorio: r, titulo: r.titulo, texto: `${r.periodo} · ${r.conferidoEm ? "Conferido" : r.lido ? "Já lido" : "Toque para abrir"}` });
  const novos = (relatorios || []).filter((r) => !r.lido), lidos = (relatorios || []).filter((r) => r.lido);
  const itens = [
    ...(geral ? [{ id: "geral", titulo: "Aviso do FinanFlow", texto: geral }] : []),
    ...comunicados.map((aviso) => ({ id: aviso._id, titulo: aviso.title, texto: aviso.message })),
    ...novos.map(comoItem),
    ...vencimentos.map((entrada) => ({ id: `v-${entrada.item._id}`, titulo: entrada.item.description, texto: noticeLabel({ days: daysUntil(entrada.item.date, today) }), vencimento: true })),
    ...(todos ? lidos : lidos.slice(0, 5)).map(comoItem),
  ];
  return (
    <div className="avisos">
      <div className="avisos-fundo" aria-hidden="true" onClick={onClose} />
      <section className="avisos-painel" role="dialog" aria-modal="true" aria-labelledby="avisos-titulo">
        <header><h2 id="avisos-titulo">Avisos</h2><button type="button" className="avisos-fechar" ref={fechar} onClick={onClose} aria-label="Fechar avisos"><X size={18} aria-hidden="true" /></button></header>
        {itens.length ? <ul>{itens.map((item) => {
          const Icone = item.relatorio ? ChartPie : item.vencimento ? CalendarClock : Megaphone;
          const aoTocar = item.relatorio ? () => onRelatorio(item.relatorio.id) : item.vencimento ? onVencimentos : null;
          const corpo = <><span className="avisos-icone"><Icone size={19} aria-hidden="true" /></span><span className="avisos-texto"><strong>{item.titulo}</strong><small>{item.texto}</small></span>{item.relatorio && !item.relatorio.lido && <em className="avisos-novo">Novo</em>}</>;
          return <li key={item.id}>{aoTocar ? <button type="button" className="avisos-item" onClick={aoTocar}>{corpo}</button> : <div className="avisos-item">{corpo}</div>}</li>;
        })}</ul> : relatorios && !falhou && <div className="avisos-vazio"><Bell size={26} aria-hidden="true" /><strong>Nenhum aviso por aqui ainda</strong><small>Quando houver um comunicado, um relatório ou uma conta para vencer, aparece aqui.</small></div>}
        {!todos && lidos.length > 5 && <button type="button" className="avisos-mais" onClick={() => setTodos(true)}>Ver relatórios anteriores ({lidos.length - 5})</button>}
        {falhou && <small role="status">Não foi possível carregar os relatórios agora.</small>}
      </section>
    </div>
  );
}
