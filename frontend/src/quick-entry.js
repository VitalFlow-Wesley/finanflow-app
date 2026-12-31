import { createTransactionForm } from "./form-state.js";

// Entrada rápida: tudo é regra simples sobre o histórico do próprio usuário (sem IA, sem custo).
// Nada aqui salva: só sugere valores para o formulário, que continua exigindo o toque em Salvar.
export const normalizeText = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const isQuickType = (item) => item && (item.type === "receita" || item.type === "despesa") && normalizeText(item.description);
const newest = (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.createdAt || "").localeCompare(String(a.createdAt || ""));

// Favoritos: descrições que se repetem (pelo menos 2 vezes), mais usadas primeiro, empate pelo uso mais recente.
export function frequentTemplates(transactions, { limit = 6, minCount = 2 } = {}) {
  const groups = new Map();
  for (const item of [...(transactions || [])].filter(isQuickType).sort(newest)) {
    const key = `${item.type}|${normalizeText(item.description)}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { key, count: 1, latest: item });
  }
  return [...groups.values()]
    .filter((group) => group.count >= minCount)
    .sort((a, b) => b.count - a.count || newest(a.latest, b.latest))
    .slice(0, limit)
    .map(({ latest, count }) => ({
      description: latest.description, type: latest.type, category: latest.category || "", accountId: latest.accountId || "",
      paymentMethod: latest.paymentMethod || "Não informado", fundingSource: latest.fundingSource || "cash", lastAmount: Number(latest.amount || 0), count
    }));
}

// Favorito -> formulário: só falta o valor. Data de hoje; vale como gasto/recebimento já realizado.
export function templateToForm(template, today) {
  return {
    ...createTransactionForm(template.type, today),
    description: template.description, category: template.category, accountId: template.accountId,
    paymentMethod: template.paymentMethod, fundingSource: template.fundingSource, status: "pago", amount: "", origin: "manual"
  };
}

// Repetir/duplicar: copia descrição, categoria e conta; mantém o valor para conferir; data de hoje; sem parcelas.
export function duplicateToForm(transaction, today) {
  return {
    ...createTransactionForm(transaction.type, today),
    description: transaction.description, category: transaction.category || "", accountId: transaction.accountId || "",
    paymentMethod: transaction.paymentMethod || "Não informado", fundingSource: transaction.fundingSource || "cash", ...(transaction.cardId ? { cardId: transaction.cardId } : {}),
    status: transaction.status === "pago" ? "pago" : "pendente", amount: String(transaction.amount ?? ""), notes: "", origin: "manual"
  };
}

export function lastTransaction(transactions) {
  return [...(transactions || [])].filter(isQuickType).sort(newest)[0] || null;
}

// Ao digitar uma descrição já usada, sugere categoria e conta da última vez (mesmo tipo).
export function suggestFromHistory(transactions, description, type) {
  const target = normalizeText(description);
  if (!target) return null;
  const match = [...(transactions || [])].filter((item) => item.type === type && normalizeText(item.description) === target).sort(newest)[0];
  return match ? { category: match.category || "", accountId: match.accountId || "" } : null;
}

// "Parece duplicado": mesmo valor, mesma data e mesma descrição de um lançamento que já existe.
export function findLikelyDuplicate(transactions, form) {
  const amount = Number(form.amount);
  const description = normalizeText(form.description);
  if (!description || !Number.isFinite(amount) || amount <= 0 || !form.date) return null;
  return (transactions || []).find((item) => item.type !== "meta" && item.date === form.date && Math.abs(Number(item.amount || 0) - amount) < 0.005 && normalizeText(item.description) === description) || null;
}
