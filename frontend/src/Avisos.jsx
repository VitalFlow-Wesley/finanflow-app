import { useEffect, useRef } from "react";
import { Bell, CalendarClock, Megaphone, X } from "lucide-react";
import { today } from "./app-shared.js";
import { daysUntil, noticeLabel } from "./due-notices.js";
import "./avisos.css";

// Painel do sininho: só mostra avisos que existem (comunicados do FinanFlow e vencimentos da pessoa).
export default function Avisos({ geral = "", comunicados = [], vencimentos = [], onClose, onVencimentos }) {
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
  const itens = [
    ...(geral ? [{ id: "geral", titulo: "Aviso do FinanFlow", texto: geral }] : []),
    ...comunicados.map((aviso) => ({ id: aviso._id, titulo: aviso.title, texto: aviso.message })),
    ...vencimentos.map((entrada) => ({ id: `v-${entrada.item._id}`, titulo: entrada.item.description, texto: noticeLabel({ days: daysUntil(entrada.item.date, today) }), vencimento: true })),
  ];
  return (
    <div className="avisos">
      <div className="avisos-fundo" aria-hidden="true" onClick={onClose} />
      <section className="avisos-painel" role="dialog" aria-modal="true" aria-labelledby="avisos-titulo">
        <header><h2 id="avisos-titulo">Avisos</h2><button type="button" className="avisos-fechar" ref={fechar} onClick={onClose} aria-label="Fechar avisos"><X size={18} aria-hidden="true" /></button></header>
        {itens.length ? <ul>{itens.map((item) => {
          const Icone = item.vencimento ? CalendarClock : Megaphone;
          const corpo = <><span className="avisos-icone"><Icone size={19} aria-hidden="true" /></span><span className="avisos-texto"><strong>{item.titulo}</strong><small>{item.texto}</small></span></>;
          return <li key={item.id}>{item.vencimento ? <button type="button" className="avisos-item" onClick={onVencimentos}>{corpo}</button> : <div className="avisos-item">{corpo}</div>}</li>;
        })}</ul> : <div className="avisos-vazio"><Bell size={26} aria-hidden="true" /><strong>Nenhum aviso por aqui ainda</strong><small>Quando houver um comunicado ou uma conta para vencer, aparece aqui.</small></div>}
      </section>
    </div>
  );
}
