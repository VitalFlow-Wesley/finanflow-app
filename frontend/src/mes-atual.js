import { localToday } from "./form-state.js";
// Receitas e Despesas do cartão de saldo: sempre o mês do calendário, não o mês escolhido em outras telas.
export const mesAtual = () => localToday().slice(0, 7);
export const nomeDoMes = (chave) => new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(`${chave}-01T12:00:00`));
const FORA = ["meta", "transferencia", "transferencia_enviada", "transferencia_recebida", "pagamento_fatura"]; // só mudam o dinheiro de lugar
export function totaisDoMes(lancamentos, chave, fora) { // fora: ids de transferência entre contas próprias lançada à mão
  const total = { receitas: 0, despesas: 0 };
  for (const item of lancamentos) {
    if (FORA.includes(item.type) || String(item.date || "").slice(0, 7) !== chave || fora?.has(String(item._id))) continue;
    if (item.type === "receita") total.receitas += Number(item.amount || 0);
    else if (item.type === "despesa" || item.type === "divida") total.despesas += Number(item.amount || 0);
  }
  return total;
}
