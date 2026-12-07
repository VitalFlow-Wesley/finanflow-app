export const localToday = () => new Date().toLocaleDateString("en-CA");

export function createTransactionForm(type = "despesa", date = localToday()) {
  return {
    type,
    description: "",
    amount: "",
    date,
    time: "",
    category: type === "receita" ? "Salário" : "",
    paymentMethod: "Não informado",
    notes: "",
    status: "pendente",
    fundingSource: "cash",
    accountId: "",
    recurrence: "none",
    installmentCount: "1",
    origin: "manual",
  };
}
