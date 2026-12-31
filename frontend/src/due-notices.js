// Avisos de vencimento (Fase 3). Puro e testado: decide quais lançamentos aparecem no aviso de hoje,
// monta os textos e controla "no máximo um aviso agrupado por dia". Não fala com servidor nem com o navegador.
export const REMINDER_OPTIONS = Object.freeze([
  { days: 3, label: "3 dias antes" },
  { days: 1, label: "1 dia antes" },
  { days: 0, label: "No dia" }
]);
export const DEFAULT_REMINDER_DAYS = Object.freeze([3, 1, 0]);

const DAY = 86_400_000;
const asUtc = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
export const daysUntil = (date, today) => Math.round((asUtc(date) - asUtc(today)) / DAY);

// Lançamentos antigos (sem escolha) mantêm o comportamento de sempre: avisar no dia e depois dele.
export function reminderDaysOf(item) {
  return Array.isArray(item?.reminderDays) ? item.reminderDays.map(Number).filter((day) => DEFAULT_REMINDER_DAYS.includes(day)) : [0];
}

// null = não avisar hoje. Senão { days, kind }: days = dias até vencer (negativo = atrasado).
export function noticeFor(item, today) {
  if (!item || item.type === "meta" || item.status !== "pendente" || !item.date) return null;
  const days = daysUntil(item.date, today);
  if (item.reminderDate && String(item.reminderDate) > today) return null; // "Continuar pendente" adiou o aviso
  if (item.reminderDate && String(item.reminderDate) <= today) return { days, kind: days < 0 ? "overdue" : days === 0 ? "today" : days === 1 ? "tomorrow" : "soon" };
  if (days < 0) return { days, kind: "overdue" };
  if (!reminderDaysOf(item).includes(days)) return null;
  return { days, kind: days === 0 ? "today" : days === 1 ? "tomorrow" : "soon" };
}

export function noticeLabel({ days }) {
  if (days < 0) return days === -1 ? "Venceu ontem" : `Venceu há ${-days} dias`;
  if (days === 0) return "Vence hoje";
  if (days === 1) return "Vence amanhã";
  return `Vence em ${days} dias`;
}

// Lista do aviso: atrasados primeiro, depois por proximidade.
export function dueNotices(transactions, today) {
  return transactions
    .map((item) => ({ item, notice: noticeFor(item, today) }))
    .filter((entry) => entry.notice)
    .sort((a, b) => a.notice.days - b.notice.days || String(a.item.description).localeCompare(String(b.item.description)));
}

// Resumo curto da semana (hoje + 6 dias) de contas e dívidas pendentes. Atrasadas ficam à parte.
export function weekSummary(transactions, today) {
  let count = 0, total = 0, overdue = 0;
  for (const item of transactions) {
    if (item.status !== "pendente" || !["despesa", "divida", "fatura"].includes(item.type) || !item.date) continue;
    const days = daysUntil(item.date, today);
    if (days < 0) overdue += 1;
    else if (days <= 6) { count += 1; total += Math.round(Number(item.amount || 0) * 100); }
  }
  return { count, total: total / 100, overdue };
}

export function weekSummaryText(summary, formatMoney) {
  const parts = [];
  if (summary.count) parts.push(`Esta semana ${summary.count === 1 ? "vence 1 conta" : `vencem ${summary.count} contas`}, ${formatMoney(summary.total)}.`);
  if (summary.overdue) parts.push(`${summary.overdue === 1 ? "1 conta atrasada" : `${summary.overdue} contas atrasadas`}.`);
  return parts.join(" ");
}

// UM texto só para a notificação do aparelho (agrupado, sem listar tudo).
export function digestText(notices) {
  const count = (test) => notices.filter((entry) => test(entry.notice)).length;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const parts = [];
  const overdue = count((n) => n.days < 0), today = count((n) => n.days === 0), later = count((n) => n.days > 0);
  if (overdue) parts.push(`${plural(overdue, "atrasada", "atrasadas")}`);
  if (today) parts.push(`${plural(today, "vence hoje", "vencem hoje")}`);
  if (later) parts.push(`${plural(later, "vence em breve", "vencem em breve")}`);
  return parts.join(" · ");
}

// No máximo um aviso do aparelho por dia (guarda o último dia avisado).
export const NOTIFIED_KEY = "finanflow_notified_day";
export function alreadyNotifiedToday(storage, today) {
  try { return storage.getItem(NOTIFIED_KEY) === today; } catch { return true; }
}
export function markNotified(storage, today) {
  try { storage.setItem(NOTIFIED_KEY, today); } catch { /* sem armazenamento: o aviso dentro do app continua */ }
}
