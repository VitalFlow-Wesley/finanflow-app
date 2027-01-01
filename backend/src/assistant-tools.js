// Ferramentas de LEITURA do assistente. Recebem dados já limitados ao usuário (carregados pelo
// servidor a partir da sessão, nunca escolhidos pelo modelo) e devolvem números calculados pelo
// núcleo financeiro, para o modelo nunca fazer conta de cabeça. Não escrevem nada.
import { calculateSummary, calculatePurchase, calculateAccountBalances, isMealTransaction } from "./finance-core.js";
import { ACTIONS, evaluateAction, toToolDefinitions } from "./ai-actions.js";

export const ASSISTANT_TOOL_NAMES = Object.entries(ACTIONS).filter(([, action]) => action.access === "read").map(([name]) => name);

// Definições no formato da API do Claude (nome, descrição e esquema de entrada estrito).
export function assistantToolDefinitions() {
  return toToolDefinitions()
    .filter((definition) => ASSISTANT_TOOL_NAMES.includes(definition.name))
    .map((definition) => ({ name: definition.name, description: definition.description, input_schema: definition.parameters }));
}

const cents = (value) => Math.round(Number(value || 0) * 100);
const reais = (value) => value / 100;
const monthOf = (isoDate) => String(isoDate || "").slice(0, 7);
const clip = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function inRange(transaction, { month, from, to }) {
  const date = String(transaction.date || "");
  if (month) return date.slice(0, 7) === month;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function summaryTool(input, data) {
  const month = input.month || monthOf(data.today);
  const summary = calculateSummary(data.accounts, data.transactions, data.reserve, month, data.cards);
  return {
    mes: month,
    saldoAtual: summary.balance,
    saldoValeRefeicao: summary.mealBalance,
    receitasRecebidasNoMes: summary.received,
    receitasPrevistasNoMes: summary.income,
    despesasPagasNoMes: summary.paidExpenses,
    despesasPendentesNoMes: summary.expenses,
    comprasNoCartaoNoMes: summary.cardExpenses,
    faturasPagasNoMes: summary.paidInvoices,
    faturasAVencerNoMes: summary.invoices,
    dividasPagasNoMes: summary.paidDebt,
    dividasPendentesNoMes: summary.debt,
    metasPendentesNoMes: summary.goals,
    compromissosPendentes: summary.commitments,
    reservaMinima: data.reserve,
    saldoLivreSeguro: summary.free,
    observacao: "Saldo atual soma o saldo inicial das contas com tudo que já foi pago (receitas somam; despesas, dívidas e valores separados para metas saem). Compra no cartão de crédito é despesa do mês, mas não sai do saldo: quem sai é o pagamento da fatura. Saldo livre seguro = saldo atual - compromissos pendentes do mês - reserva mínima. O vale-refeição é um saldo separado."
  };
}

function listTransactionsTool(input, data) {
  const names = new Map(data.accounts.map((account) => [String(account._id), account.name]));
  const wanted = (item) =>
    inRange(item, input) &&
    (!input.type || item.type === input.type) &&
    (!input.status || item.status === input.status) &&
    (!input.category || String(item.category || "").toLowerCase() === input.category.toLowerCase());
  const matches = data.transactions.filter(wanted).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const totals = {};
  for (const item of matches) {
    const key = `${item.type}:${item.status}`;
    totals[key] = (totals[key] || 0) + cents(item.amount);
  }
  return {
    totalDeLancamentosEncontrados: matches.length,
    mostrando: Math.min(matches.length, input.limit),
    somaPorTipoEStatus: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, reais(value)])),
    lancamentos: matches.slice(0, input.limit).map((item) => ({
      data: item.date,
      descricao: clip(item.description, 80),
      tipo: item.type,
      valor: reais(cents(item.amount)),
      status: item.status,
      categoria: clip(item.category || "Outro", 50),
      conta: names.get(String(item.accountId)) ?? null,
      ...(item.cardId ? { cartao: (data.cards || []).find((card) => String(card._id) === String(item.cardId))?.name ?? "Cartão" } : {}),
      contaDestino: item.toAccountId ? names.get(String(item.toAccountId)) ?? null : undefined,
      valeRefeicao: isMealTransaction(item),
      // Só na API com chave: todos os campos do lançamento (id, accountId, notas...). O assistente do app não recebe isso.
      ...(typeof data.describe === "function" ? data.describe(item) : {})
    })),
    observacao: "Os lançamentos mais recentes vêm primeiro. A soma considera todos os lançamentos encontrados, não só os mostrados."
  };
}

function listAccountsTool(_input, data) {
  const balances = calculateAccountBalances(data.accounts, data.transactions);
  const byId = new Map(data.accounts.map((account) => [String(account._id), account]));
  return {
    contas: balances.accounts.map((item) => ({
      // Só na API com chave: o id da conta é o accountId que a criação e a edição de lançamento aceitam.
      ...(data.detailed ? { id: String(item.id), principal: Boolean(byId.get(String(item.id))?.isPrimary) } : {}),
      nome: item.name,
      saldoAtual: item.balance,
      saldoInicial: reais(cents(byId.get(String(item.id))?.balance)),
      arquivada: Boolean(byId.get(String(item.id))?.archived)
    })),
    saldoTotal: balances.total,
    semContaDefinida: balances.unassigned,
    saldoValeRefeicao: balances.mealBalance,
    observacao: "O saldo total soma todas as contas, inclusive as arquivadas. O vale-refeição é separado das contas."
  };
}

function spendingTool(input, data) {
  const range = input.month || input.from || input.to ? input : { month: monthOf(data.today) };
  const rows = new Map();
  let paid = 0;
  let pending = 0;
  for (const item of data.transactions) {
    if (item.type !== "despesa" || !inRange(item, range)) continue;
    const category = clip(item.category || "Outro", 50) || "Outro";
    const row = rows.get(category) || { paid: 0, pending: 0 };
    if (item.status === "pago") { row.paid += cents(item.amount); paid += cents(item.amount); }
    else { row.pending += cents(item.amount); pending += cents(item.amount); }
    rows.set(category, row);
  }
  return {
    periodo: range.month ? { mes: range.month } : { de: range.from ?? null, ate: range.to ?? null },
    totalPago: reais(paid),
    totalPendente: reais(pending),
    porCategoria: [...rows.entries()]
      .map(([categoria, row]) => ({ categoria, pago: reais(row.paid), pendente: reais(row.pending) }))
      .sort((a, b) => b.pago + b.pendente - (a.pago + a.pendente)),
    observacao: "Só despesas; dívidas e metas não entram."
  };
}

function canIBuyTool(input, data) {
  const summary = calculateSummary(data.accounts, data.transactions, data.reserve, monthOf(data.today), data.cards);
  const result = calculatePurchase(input.total, input.installments, summary.free);
  return {
    valorTotal: input.total,
    parcelas: input.installments,
    impactoMensal: Math.round(result.monthlyImpact * 100) / 100,
    saldoLivreSeguroAtual: summary.free,
    cabeNoSaldoLivre: result.canBuy,
    observacao: "Compara a parcela mensal com o saldo livre seguro de agora. Não considera receitas futuras nem outros planos."
  };
}

const IMPLEMENTATIONS = {
  get_summary: summaryTool,
  list_transactions: listTransactionsTool,
  list_accounts: listAccountsTool,
  spending_by_category: spendingTool,
  can_i_buy: canIBuyTool
};

// data = { accounts, transactions, reserve, today }. Devolve { ok, data } ou { ok:false, error }.
export function executeAssistantTool(name, rawInput, data) {
  if (!ASSISTANT_TOOL_NAMES.includes(name) || !Object.hasOwn(IMPLEMENTATIONS, name)) return { ok: false, error: "Ferramenta desconhecida." };
  const evaluation = evaluateAction(name, rawInput ?? {}, { permissions: { canRead: true, canWrite: false }, today: data.today });
  if (evaluation.decision === "invalid") return { ok: false, error: evaluation.errors.join(" ") };
  if (evaluation.decision === "clarify") return { ok: false, error: `Faltam informações: ${evaluation.missing.join(", ")}.` };
  if (evaluation.decision !== "execute") return { ok: false, error: evaluation.reasons.join(" ") || "Não permitido." };
  try {
    return { ok: true, data: IMPLEMENTATIONS[name](evaluation.input, data) };
  } catch {
    return { ok: false, error: "Não foi possível calcular agora." };
  }
}
