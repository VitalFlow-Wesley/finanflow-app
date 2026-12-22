import { InputError, MAX_YEAR, yearInRange } from "./validation.js";

export function addMonthsToIsoDate(value, months) {
  const [year, month, day] = value.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

export function splitInstallmentAmounts(totalAmount, count) {
  const totalCents = Math.round(Number(totalAmount) * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - (baseCents * count);
  return Array.from({ length: count }, (_, index) => (baseCents + (index < remainder ? 1 : 0)) / 100);
}

export function repeatInstallmentAmount(amount, count) {
  const normalizedAmount = Number(Number(amount).toFixed(2));
  return Array.from({ length: count }, () => normalizedAmount);
}

// Conta fixa: até 24 meses de uma vez, sem passar do último ano aceito.
export const SERIES_BATCH = 24;
export function monthlyDates(start) {
  return Array.from({ length: SERIES_BATCH }, (_, index) => addMonthsToIsoDate(start, index)).filter(yearInRange);
}

export function installmentDates(start, count) {
  const dates = Array.from({ length: count }, (_, index) => addMonthsToIsoDate(start, index));
  if (!yearInRange(dates.at(-1))) throw new InputError(`As parcelas passam do ano ${MAX_YEAR}. Confira a data ou a quantidade.`);
  return dates;
}

// Meses que faltam em cada série mensal até o horizonte. "rows" vem em ordem de data. O laço tem número fixo de voltas e
// ignora série com data fora da faixa: um dado ruim já gravado não pode prender o servidor nem encher o banco.
export function missingMonthlyRows(rows, horizon) {
  const series = new Map();
  for (const row of rows) {
    if (!series.has(row.seriesId)) series.set(row.seriesId, { first: row, last: row });
    else series.get(row.seriesId).last = row;
  }
  const missing = [];
  for (const { first, last } of series.values()) {
    if (!yearInRange(first.date) || !yearInRange(last.date)) continue;
    for (let step = 1; step <= SERIES_BATCH; step += 1) {
      // O dia escolhido é o da primeira ocorrência (ex.: dia 31 volta a 31 nos meses longos).
      const date = addMonthsToIsoDate(last.date.slice(0, 7) + first.date.slice(7), step);
      if (date > horizon || !yearInRange(date)) break;
      missing.push({ last, date });
    }
  }
  return missing;
}
