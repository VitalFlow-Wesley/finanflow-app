import { TituloComSimbolo } from "./Simbolo.jsx";
import { useEffect, useState } from "react";
import { CalendarClock, X } from "lucide-react";
import { daysUntil, noticeLabel } from "./due-notices.js";
import { formatBRL } from "./brl.js";
import { acao, useSaved } from "./saved-flash.js";
import "./due-reminder.css";

const today = new Date().toLocaleDateString("en-CA");
const money = formatBRL;

// Aviso de vencimentos da tela inicial. Carregado sob demanda para não pesar no início do app.
export default function DueReminder({ transactions, open, setOpen, markPaid, snooze, loading, currentUserId, activeMode, justPaid = [], weekText = "", pagarFatura }) {
  const [deviceState, setDeviceState] = useState("unsupported");
  useEffect(() => { import("./device-notice.js").then((module) => setDeviceState(module.deviceNoticeState())).catch(() => undefined); }, []);
  async function enableDevice() { const module = await import("./device-notice.js"); setDeviceState(await module.enableDeviceNotice()); }
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("en-CA");
  const snoozed = useSaved("snooze");
  const [snoozeItem, setSnoozeItem] = useState(null);
  const [snoozeDate, setSnoozeDate] = useState(tomorrow);
  const overdue = transactions.filter((item) => item.date < today).length;
  if (!open) return <button type="button" className="due-reminder-fab" onClick={() => setOpen(true)} aria-label={`Ver ${transactions.length} pagamentos pendentes`}><CalendarClock size={18} aria-hidden="true" />Vencimentos<strong>{transactions.length}</strong></button>;
  return (
    <aside className="due-reminder" aria-label="Lembretes de vencimento">
      <div className="due-reminder-head"><span><CalendarClock size={21} /><span><strong>{overdue ? `${overdue} ${overdue === 1 ? "conta atrasada" : "contas atrasadas"}` : transactions.some((item) => item.date === today) ? "Vencimentos de hoje" : "Vencimentos chegando"}</strong><small>{weekText || "Confirme o que já foi pago ou recebido."}</small></span></span><button type="button" onClick={() => setOpen(false)} aria-label="Lembrar depois"><X size={17} /></button></div>
      <div className="due-reminder-list">
        {justPaid.map((item) => <article key={`paid-${item._id}`} className="due-paid"><span><strong>{item.description}</strong><small>Confirmado</small></span><em>✓ Salvo</em></article>)}
        {transactions.slice(0, 5).map((item) => {
          const fatura = item.type === "fatura";
          const isOwner = String(item.createdBy || "") === String(currentUserId || "");
          const responsible = String(item.responsibleName || "Responsável").trim().split(/\s+/)[0];
          return <article key={item._id}><span><TituloComSimbolo item={item} /><small>{activeMode === "couple" && !fatura && <b>{responsible} · </b>}{noticeLabel({ days: daysUntil(item.date, today) })} · {new Intl.DateTimeFormat("pt-BR").format(new Date(`${item.date}T12:00:00`))}</small></span><em className={item.type === "receita" ? "income" : ""}>{item.type === "receita" ? "+" : "−"}{money(item.amount)}</em>{fatura ? <div className="due-reminder-actions"><button type="button" onClick={() => pagarFatura(item)}>Pagar fatura</button></div> : isOwner ? <div className="due-reminder-actions"><button type="button" disabled={loading} onClick={() => markPaid(item)}>{item.type === "receita" ? "Marcar recebido" : "Marcar pago"}</button><button type="button" className="pending-action" disabled={loading} onClick={() => { setSnoozeItem(item); setSnoozeDate(tomorrow); }}>Continuar pendente</button></div> : <button type="button" className="waiting-owner" disabled>Aguardando confirmação de {responsible}</button>}</article>;
        })}
      </div>
      {transactions.length > 5 && <small className="due-reminder-more">Mais {transactions.length - 5} pendências no extrato.</small>}
      {deviceState === "default" && <button type="button" className="due-device" onClick={enableDevice}>Ativar aviso no aparelho</button>}
      {deviceState === "denied" && <small className="due-reminder-more">Este aparelho bloqueou notificações. Tudo bem: os avisos continuam aparecendo aqui no app.</small>}
      {deviceState === "granted" && <small className="due-reminder-more">Aviso do aparelho ligado: no máximo um por dia, quando você abre o FinanFlow (não é push com o app fechado).</small>}
      <button type="button" className="due-reminder-later" onClick={() => setOpen(false)}>Fechar lembrete</button>
      {snoozeItem && <div className="reminder-date-backdrop"><form className="reminder-date-modal" onSubmit={async (event) => { event.preventDefault(); if (await snooze(snoozeItem, snoozeDate)) setSnoozeItem(null); }}><CalendarClock size={25} /><span className="eyebrow">Continuar pendente</span><h3>Quando deseja receber o lembrete novamente?</h3><p>{snoozeItem.description} continuará pendente.</p><label>Nova data do lembrete<input type="date" min={tomorrow} max="2100-12-31" value={snoozeDate} onChange={(event) => setSnoozeDate(event.target.value)} required /></label><div><button type="button" className="ghost-button" onClick={() => setSnoozeItem(null)}>Cancelar</button><button data-acao={acao(snoozed, loading)} disabled={loading}>{snoozed ? "✓ Pronto" : loading ? "Salvando..." : "Agendar lembrete"}</button></div></form></div>}
    </aside>
  );
}
