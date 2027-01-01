// Análise de compra por regras locais (sem IA, sem rede). Tudo é explicável e nada aqui bloqueia a compra.
import { formatBRL } from "./brl.js";
// Premissas, todas mostradas ao usuário: a 1ª parcela cai no mês da compra; meses futuros contam o que já está
// lançado e, onde faltar lançamento, o valor típico dos últimos meses.
const cents = (value) => Math.round(Number(value || 0) * 100);
const reais = (value) => value / 100;
const monthOf = (date) => String(date || "").slice(0, 7);
const addMonths = (monthKey, offset) => {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1 + offset, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};
export const MAX_INSTALLMENTS = 24;

// O que ainda sai do bolso: compra no cartão não sai da conta, quem sai é a fatura (linha "fatura", com o valor em aberto).
const sai = (item, tipos) => item.type === "fatura" || (tipos.includes(item.type) && !item.cardId);

export function normalizePurchase({ total, installments }) {
  const value = Math.max(0, Number(total) || 0);
  const count = Math.min(MAX_INSTALLMENTS, Math.max(1, Math.floor(Number(installments) || 1)));
  return { total: value, installments: count, installment: count ? value / count : 0 };
}

function monthTotals(transactions) {
  const months = new Map();
  for (const item of transactions) {
    const key = monthOf(item.date);
    if (!/^\d{4}-\d{2}$/.test(key) || item.type === "receita" && item.fundingSource === "meal") continue;
    const row = months.get(key) || { income: 0, commitments: 0 };
    const amount = cents(item.amount);
    if (item.type === "receita") row.income += amount;
    else if (item.type === "despesa" || item.type === "divida" || item.type === "meta") row.commitments += amount;
    months.set(key, row);
  }
  return months;
}

// Média dos últimos meses (até 3) anteriores ao atual que tenham movimento.
function typicalValues(months, currentMonth) {
  const past = [...months.entries()].filter(([key]) => key < currentMonth).sort(([a], [b]) => b.localeCompare(a)).slice(0, 3).map(([, row]) => row);
  const average = (field) => { const values = past.map((row) => row[field]).filter((value) => value > 0); return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; };
  return { income: average("income"), commitments: average("commitments"), months: past.length };
}

// Folga por mês (em centavos), da compra em diante, SEM a compra: o mês atual usa o saldo livre já calculado pelo app.
function projectMargins({ months, typical, currentMonth, freeNow, count }) {
  const margins = [];
  for (let offset = 0; offset < count; offset += 1) {
    const key = addMonths(currentMonth, offset);
    const row = months.get(key) || { income: 0, commitments: 0 };
    if (offset === 0) { margins.push({ key, margin: cents(freeNow), estimated: false }); continue; }
    const income = row.income > 0 ? row.income : typical.income;
    const commitments = Math.max(row.commitments, typical.commitments);
    margins.push({ key, margin: income - commitments, estimated: row.income === 0 || row.commitments < typical.commitments });
  }
  return margins;
}

const safeInstallmentFor = (inputs, count) => Math.max(0, Math.min(...projectMargins({ ...inputs, count }).map((row) => row.margin)));

export function analyzePurchase({ total, installments, today, transactions = [], balance = 0, free, reserve = 0 }) {
  const purchase = normalizePurchase({ total, installments });
  if (purchase.total <= 0) return { ready: false, purchase };
  const currentMonth = monthOf(today);
  const items = transactions.filter((item) => item.type !== "meta" || item.status === "pendente");
  const months = monthTotals(items);
  const typical = typicalValues(months, currentMonth);
  // Saldo livre do mês atual: saldo − compromissos pendentes do mês − reserva (a mesma regra do resumo do app).
  const pendingMonth = items.filter((item) => item.status === "pendente" && monthOf(item.date) === currentMonth && item.fundingSource !== "meal" && sai(item, ["despesa", "divida", "meta"])).reduce((sum, item) => sum + cents(item.amount), 0);
  const freeNowCents = free === undefined || free === null ? cents(balance) - pendingMonth - cents(reserve) : cents(free);
  const inputs = { months, typical, currentMonth, freeNow: reais(freeNowCents) };
  const installmentCents = cents(purchase.installment);
  const safeCents = safeInstallmentFor(inputs, purchase.installments);
  const margins = projectMargins({ ...inputs, count: purchase.installments });
  const worst = margins.reduce((low, row) => (row.margin < low.margin ? row : low), margins[0]);
  const freeAfterFirst = freeNowCents - installmentCents;

  // Contas que vencem antes da próxima entrada de dinheiro cadastrada.
  const pending = items.filter((item) => item.status === "pendente" && item.date >= today);
  const nextIncome = pending.filter((item) => item.type === "receita" && item.fundingSource !== "meal").map((item) => item.date).sort()[0] || "";
  const horizon = nextIncome || addMonths(today.slice(0, 7), 1) + "-01";
  const billsBefore = pending.filter((item) => sai(item, ["despesa", "divida"]) && item.date <= horizon && (!nextIncome || item.date < nextIncome));
  const billsBeforeCents = billsBefore.reduce((sum, item) => sum + cents(item.amount), 0);
  const cashBeforeIncome = cents(balance) - billsBeforeCents - installmentCents;

  const typicalIncome = typical.income;
  const tight = typicalIncome > 0 ? installmentCents > typicalIncome * 0.3 : false;

  // Menor prazo (até 24x) em que a parcela cabe na folga.
  let suggestedInstallments = null;
  for (let count = 1; count <= MAX_INSTALLMENTS; count += 1) {
    if (cents(purchase.total / count) <= safeInstallmentFor(inputs, count)) { suggestedInstallments = count; break; }
  }

  const checks = [];
  const fits = freeAfterFirst >= 0;
  checks.push({ id: "month", status: fits ? "ok" : "bad", title: fits ? "Cabe no mês" : "Não cabe no mês", detail: fits
    ? `Depois da 1ª parcela de ${format(installmentCents)}, ainda sobram ${format(freeAfterFirst)} este mês (já descontando contas e a reserva).`
    : `Depois da 1ª parcela de ${format(installmentCents)}, faltam ${format(-freeAfterFirst)} este mês (já considerando contas e a reserva).` });
  const reserveKept = freeAfterFirst >= 0;
  checks.push({ id: "reserve", status: reserveKept ? "ok" : "bad", title: reserveKept ? "Reserva de emergência preservada" : "Mexe na reserva de emergência", detail: reserveKept
    ? (cents(reserve) > 0 ? `Sua reserva de ${format(cents(reserve))} continua intacta.` : "Você não definiu reserva nas Configurações; defina uma para esta checagem ficar mais útil.")
    : `Para pagar, parte da sua reserva de ${format(cents(reserve))} seria usada.` });
  const incomeText = nextIncome ? `antes da próxima entrada, em ${nextIncome.split("-").reverse().join("/")}` : "nos próximos 30 dias, pois não há entrada futura cadastrada";
  checks.push({ id: "bills", status: cashBeforeIncome >= 0 ? "ok" : "bad", title: cashBeforeIncome >= 0 ? "Contas pagas até o salário" : "Faltaria dinheiro antes do salário", detail: cashBeforeIncome >= 0
    ? `Há ${billsBefore.length} ${billsBefore.length === 1 ? "conta" : "contas"} (${format(billsBeforeCents)}) ${incomeText}; depois delas e da parcela sobram ${format(cashBeforeIncome)} no saldo.`
    : `Há ${billsBefore.length} ${billsBefore.length === 1 ? "conta" : "contas"} (${format(billsBeforeCents)}) ${incomeText}; com a parcela, faltam ${format(-cashBeforeIncome)} no saldo.` });
  if (purchase.installments > 1) {
    const monthsOk = worst.margin - installmentCents >= 0;
    checks.push({ id: "months", status: monthsOk ? "ok" : "warn", title: monthsOk ? "Cabe nos meses seguintes" : "Aperta em algum mês", detail: monthsOk
      ? `Mesmo no mês mais apertado (${monthLabelOf(worst.key)}) a parcela cabe, com ${format(worst.margin - installmentCents)} de folga${margins.some((row) => row.estimated) ? " (meses futuros usam o gasto e a renda típicos dos últimos meses)" : ""}.`
      : `Em ${monthLabelOf(worst.key)} a folga prevista é ${format(worst.margin)} e a parcela é ${format(installmentCents)}${margins.some((row) => row.estimated) ? " (usa o gasto e a renda típicos dos últimos meses onde falta lançamento)" : ""}.` });
  }
  if (typicalIncome > 0) checks.push({ id: "weight", status: tight ? "warn" : "ok", title: tight ? "Parcela pesada para a sua renda" : "Parcela leve para a sua renda", detail: `A parcela equivale a ${Math.round((installmentCents / typicalIncome) * 100)}% da sua renda típica de ${format(typicalIncome)}${tight ? "; acima de 30% costuma apertar o orçamento" : ""}.` });

  const bad = checks.some((check) => check.status === "bad");
  const warn = checks.some((check) => check.status === "warn");
  const verdict = bad ? "risky" : warn ? "tight" : "ok";
  return {
    ready: true,
    purchase,
    verdict,
    verdictText: { ok: "Parece tranquilo", tight: "Dá, mas fica apertado", risky: "Pesa demais agora" }[verdict],
    checks,
    freeAfterFirst: reais(freeAfterFirst),
    cashBeforeIncome: reais(cashBeforeIncome),
    safeInstallment: reais(safeCents),
    safeTotal: reais(safeCents * purchase.installments),
    suggestedInstallments,
    historyMonths: typical.months,
    note: "É uma estimativa com base nos seus lançamentos, só para ajudar. Ela não impede a compra: a decisão é sua.",
  };
}

function format(centsValue) {
  return formatBRL(reais(centsValue));
}
function monthLabelOf(key) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1, 12));
}
