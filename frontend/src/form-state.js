export const localToday = () => new Date().toLocaleDateString("en-CA");

// Gasto de hoje (ou de antes) já saiu do bolso: nasce pago e mexe no saldo ao salvar. O que é futuro nasce pendente.
const autoStatus = (type, date, today) => (type === "despesa" && date <= today ? "pago" : "pendente");

export function createTransactionForm(type = "despesa", date = localToday(), today = localToday()) {
  return {
    type,
    description: "",
    amount: "",
    date,
    time: "",
    category: type === "receita" ? "Salário" : "",
    paymentMethod: "Não informado",
    notes: "",
    status: autoStatus(type, date, today),
    fundingSource: "cash",
    accountId: "",
    recurrence: "none",
    installmentCount: "1",
    origin: "manual",
  };
}

// Troca de tipo ou data no lançamento novo: o status acompanha, a não ser que a pessoa já tenha escolhido outro.
export function changeForm(form, patch, today = localToday()) {
  const next = { ...form, ...patch };
  if (next.cardId && next.type === "despesa") return { ...next, status: "pago" }; // no cartão, quem fica em aberto é a fatura
  if (form.cardId) return { ...next, status: autoStatus(next.type, next.date, today) };
  return form.status === autoStatus(form.type, form.date, today) ? { ...next, status: autoStatus(next.type, next.date, today) } : next;
}

// Texto ao lado de "Mais": mostra o que está escondido, para ninguém salvar sem saber.
export function formSummary(form, today = localToday()) {
  const paid = form.type === "receita" ? "recebida" : "paga";
  return [
    { receita: "Receita", divida: "Dívida" }[form.type] || "Despesa",
    form.date === today ? "hoje" : form.date ? form.date.split("-").reverse().join("/") : "sem data",
    form.cardId ? "no cartão" : form.status === "pago" ? paid : "pendente",
    !form.cardId && form.paymentMethod !== "Não informado" && form.paymentMethod,
    form.recurrence === "monthly" ? "todo mês" : Number(form.installmentCount) > 1 && `${form.installmentCount} parcelas`,
  ].filter(Boolean).join(" · ");
}
