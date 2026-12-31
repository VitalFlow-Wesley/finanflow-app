// Relatórios inteligentes: contas puras (sem banco, sem relógio próprio). Todo número sai dos lançamentos da pessoa; sem dado, o campo fica null.
//
// REGRA DO PERÍODO (vale para agendado, atrasado e "Gerar agora"): o relatório é sempre do último período FECHADO antes do dia do horário.
//   diário = ontem; semanal = a última semana completa, de segunda a domingo; mensal = o mês passado inteiro.
import { calculateAccountBalances, isMealTransaction } from "./finance-core.js";
import { faturasAPagar } from "./fatura-core.js";

export const TIPOS = ["diario", "semanal", "mensal"];
export const TITULOS = { diario: "Relatório diário", semanal: "Relatório semanal", mensal: "Relatório mensal" };
export const FUSO_PADRAO = "America/Fortaleza";
export const DIAS_VENCIMENTO = 7;

const cents = (valor) => Math.round(Number(valor || 0) * 100);
const deCents = (valor) => valor / 100;
export const reais = (valor) => `R$\u00a0${Number(valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const nomeMes = (iso) => MESES[Number(iso.slice(5, 7)) - 1];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function somarDias(iso, dias) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
export const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000);
const diaDaSemana = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = domingo
const mesAnterior = (iso) => { const fim = somarDias(`${iso.slice(0, 7)}-01`, -1); return { inicio: `${fim.slice(0, 7)}-01`, fim }; };

// ---------- fuso e horários ----------
export function fusoValido(fuso) {
  if (typeof fuso !== "string" || !fuso || fuso.length > 60) return false;
  try { new Intl.DateTimeFormat("en-CA", { timeZone: fuso }); return true; } catch { return false; }
}
const formatos = new Map();
function relogioLocal(instante, fuso) {
  if (!formatos.has(fuso)) formatos.set(fuso, new Intl.DateTimeFormat("en-CA", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  const p = Object.fromEntries(formatos.get(fuso).formatToParts(instante).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, comoUtc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) };
}
export const dataLocal = (instante, fuso) => relogioLocal(instante, fuso).data;
// Instante em que o relógio do fuso marca data + hora. A segunda conta acerta os dias de virada do horário de verão.
export function instanteLocal(data, hora, fuso) {
  const alvo = Date.parse(`${data}T${hora}:00Z`);
  const desvio = (t) => relogioLocal(new Date(t), fuso).comoUtc - Math.floor(t / 1000) * 1000;
  return new Date(alvo - desvio(alvo - desvio(alvo)));
}
// Próximo horário do relatório, sempre DEPOIS de "depois".
export function proximoHorario(tipo, config, depois) {
  let dia = dataLocal(depois, config.fuso);
  for (let i = 0; i < 70; i += 1, dia = somarDias(dia, 1)) {
    if (tipo === "semanal" && diaDaSemana(dia) !== config.diaSemana) continue;
    if (tipo === "mensal" && Number(dia.slice(8, 10)) !== config.diaMes) continue;
    const instante = instanteLocal(dia, config.hora, config.fuso);
    if (instante > depois) return instante;
  }
  throw new Error("Horário do relatório inválido.");
}

// ---------- período ----------
export function periodoFechado(tipo, dia) {
  if (tipo === "diario") { const ontem = somarDias(dia, -1); return { inicio: ontem, fim: ontem }; }
  if (tipo === "semanal") { const segunda = somarDias(dia, -((diaDaSemana(dia) + 6) % 7)); return { inicio: somarDias(segunda, -7), fim: somarDias(segunda, -1) }; }
  return mesAnterior(dia);
}
export function nomePeriodo(tipo, { inicio, fim }) {
  if (tipo === "diario") return `${diaMes(inicio)}/${inicio.slice(0, 4)}`;
  if (tipo === "semanal") return `${diaMes(inicio)} a ${diaMes(fim)}/${fim.slice(0, 4)}`;
  return `${nomeMes(inicio)} de ${inicio.slice(0, 4)}`;
}
function quando(tipo, periodo, hoje) {
  if (tipo === "diario") return periodo.fim === somarDias(hoje, -1) ? `ontem (${diaMes(periodo.fim)})` : `em ${diaMes(periodo.fim)}`;
  if (tipo === "semanal") return `na semana de ${diaMes(periodo.inicio)} a ${diaMes(periodo.fim)}`;
  return `em ${nomePeriodo(tipo, periodo)}`;
}
const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

// ---------- conteúdo ----------
const ehGasto = (t) => t.type === "despesa" || t.type === "divida";
const ehConta = (t) => ehGasto(t) || t.type === "fatura"; // fatura de cartão vence, mas não é gasto novo
const paga = (t) => t.status === "pago";
const entre = (inicio, fim) => (t) => String(t.date) >= inicio && String(t.date) <= fim;
const somar = (linhas) => linhas.reduce((total, t) => total + cents(t.amount), 0);

// Só compara quando existe gasto dos dois lados. Na média diária, a pessoa também precisa já usar o app desde o começo dos 7 dias.
function comparar(tipo, periodo, saiu, gastosPagos, primeiraData) {
  if (!saiu) return null;
  const inicio = tipo === "mensal" ? mesAnterior(periodo.inicio).inicio : somarDias(periodo.inicio, -7);
  const fim = somarDias(periodo.inicio, -1);
  const anteriores = gastosPagos.filter(entre(inicio, fim));
  if (!anteriores.length || (tipo === "diario" && primeiraData > inicio)) return null;
  const base = tipo === "diario" ? Math.round(somar(anteriores) / 7) : somar(anteriores);
  if (!base) return null;
  const diferenca = saiu - base;
  const referencia = { diario: "a média dos 7 dias anteriores", semanal: "a semana anterior", mensal: "o mês anterior" }[tipo];
  const texto = diferenca === 0 ? `Mesmo gasto que ${referencia}.` : `${reais(deCents(Math.abs(diferenca)))} ${diferenca > 0 ? "a mais" : "a menos"} que ${referencia} (${reais(deCents(base))}).`;
  // "Bem fora do padrão": no dia, o dobro da média (com gasto em pelo menos 3 dos 7 dias); na semana e no mês, 50% acima.
  const diasComGasto = new Set(anteriores.map((t) => t.date)).size;
  const foraDoPadrao = tipo === "diario" ? diasComGasto >= 3 && saiu >= base * 2 : saiu >= base * 1.5;
  return { base: deCents(base), diferenca: deCents(diferenca), texto, foraDoPadrao };
}

function prazo(hoje, item) {
  const dias = diasEntre(hoje, item.date);
  if (dias < 0) return `${item.description} está em atraso`;
  if (dias === 0) return `${item.description} vence hoje`;
  if (dias === 1) return `Falta 1 dia para ${item.description} vencer`;
  return `Faltam ${dias} dias para ${item.description} vencer`;
}

// tipo + período + dados da própria pessoa → relatório pronto para guardar. "hoje" é a data local na hora de gerar.
export function montarRelatorio({ tipo, periodo, hoje, accounts = [], transactions = [], limites = [], cards = [] }) {
  const linhas = transactions.filter((t) => t.date).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const doPeriodo = linhas.filter(entre(periodo.inicio, periodo.fim));
  const pagas = doPeriodo.filter(paga);
  const gastos = pagas.filter(ehGasto), ganhos = pagas.filter((t) => t.type === "receita");
  const entrou = somar(ganhos), saiu = somar(gastos), guardado = somar(pagas.filter((t) => t.type === "meta"));
  const temDados = accounts.length > 0 || linhas.length > 0;
  const saldo = temDados ? calculateAccountBalances(accounts, transactions).total : null;

  const momento = quando(tipo, periodo, hoje);
  let frase;
  if (!doPeriodo.length) frase = `Nenhum lançamento ${momento}.`;
  else if (gastos.length && ganhos.length) frase = `${maiuscula(momento)} entrou ${reais(deCents(entrou))} e saiu ${reais(deCents(saiu))}, em ${plural(gastos.length + ganhos.length, "lançamento", "lançamentos")}.`;
  else if (gastos.length) frase = `${maiuscula(momento)} você gastou ${reais(deCents(saiu))} em ${plural(gastos.length, "lançamento", "lançamentos")}.`;
  else if (ganhos.length) frase = `${maiuscula(momento)} você recebeu ${reais(deCents(entrou))} em ${plural(ganhos.length, "lançamento", "lançamentos")} e não teve gasto.`;
  else frase = `Nada pago nem recebido ${momento}.`;
  const veredito = `${frase}${saldo === null ? "" : ` Saldo total: ${reais(saldo)}.`}`;

  const porCategoria = new Map();
  for (const t of gastos) porCategoria.set(t.category || "Outro", (porCategoria.get(t.category || "Outro") || 0) + cents(t.amount));
  const categorias = [...porCategoria].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nome, valor]) => ({ nome, valor: deCents(valor), percentual: Math.round((valor / saiu) * 100) }));
  const maiores = gastos.slice().sort((a, b) => cents(b.amount) - cents(a.amount)).slice(0, 3).map((t) => ({ descricao: t.description, valor: deCents(cents(t.amount)), categoria: t.category || "Outro", data: t.date }));

  const gastosPagos = linhas.filter((t) => ehGasto(t) && paga(t));
  const comparacao = comparar(tipo, periodo, saiu, gastosPagos, linhas[0]?.date || "9999");

  // Compra no cartão não vence sozinha: quem vence é a fatura.
  const pendentes = [...linhas.filter((t) => t.status === "pendente" && !t.cardId && (ehGasto(t) || t.type === "receita")), ...faturasAPagar(cards)].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const ate = somarDias(hoje, DIAS_VENCIMENTO);
  const proximos = pendentes.filter(entre(hoje, ate));
  const vencimentos = { dias: DIAS_VENCIMENTO, total: proximos.length, itens: proximos.slice(0, 6).map((t) => ({ descricao: t.description, valor: deCents(cents(t.amount)), data: t.date, receber: t.type === "receita" })) };

  const alertas = [];
  let acao = null;
  // Conta próxima (ou atrasada) que o saldo de hoje não cobre, somando o que vence antes dela. Vale-refeição não entra.
  const aPagar = pendentes.filter((t) => ehConta(t) && !isMealTransaction(t) && t.date <= ate);
  if (saldo !== null) {
    let acumulado = 0;
    const descoberta = aPagar.find((t) => { acumulado += cents(t.amount); return acumulado > cents(saldo); });
    if (descoberta) {
      const falta = reais(deCents(acumulado - cents(saldo)));
      alertas.push({ tipo: "saldo", texto: `${prazo(hoje, descoberta)} e o saldo não cobre: são ${reais(deCents(acumulado))} a pagar até lá.` });
      acao = descoberta.date > hoje ? `Separe ${falta} até ${diaMes(descoberta.date)} para cobrir ${descoberta.description}.` : `Faltam ${falta} para cobrir ${descoberta.description}.`;
    }
  }
  const atrasadas = pendentes.filter((t) => ehConta(t) && t.date < hoje);
  if (atrasadas.length) {
    alertas.push({ tipo: "atraso", texto: `${plural(atrasadas.length, "conta em atraso", "contas em atraso")}, somando ${reais(deCents(somar(atrasadas)))}.` });
    acao ||= `Veja se ${atrasadas[0].description} (${diaMes(atrasadas[0].date)}) já foi paga e marque como paga.`;
  }
  // Limites por categoria: mesmo cálculo da tela Planejamento (gasto pago no mês), no mês em que o período termina.
  const mes = periodo.fim.slice(0, 7), mesAberto = mes === hoje.slice(0, 7);
  for (const { category, limit } of limites) {
    const teto = cents(limit), gasto = somar(gastosPagos.filter((t) => (t.category || "Outro") === category && t.date.slice(0, 7) === mes));
    if (!teto || gasto < teto * 0.8) continue;
    if (gasto > teto) {
      alertas.push({ tipo: "limite", texto: `${category} passou do limite de ${nomeMes(periodo.fim)}: ${reais(deCents(gasto))} de ${reais(deCents(teto))}.` });
      if (mesAberto) acao ||= `Segure os gastos em ${category} até o fim de ${nomeMes(periodo.fim)}.`;
    } else if (mesAberto) {
      alertas.push({ tipo: "limite", texto: `${category} já usou ${Math.floor((gasto / teto) * 100)}% do limite de ${nomeMes(periodo.fim)}.` });
      acao ||= gasto === teto ? `Segure os gastos em ${category} até o fim de ${nomeMes(periodo.fim)}.` : `Restam ${reais(deCents(teto - gasto))} em ${category} até o fim de ${nomeMes(periodo.fim)}.`;
    }
  }
  if (comparacao?.foraDoPadrao) alertas.push({ tipo: "padrao", texto: `Gasto bem acima do seu normal: ${reais(deCents(saiu))}, contra ${reais(comparacao.base)}.` });

  return {
    veredito, vazio: !doPeriodo.length, lancamentos: doPeriodo.length,
    entrou: deCents(entrou), saiu: deCents(saiu), saldoPeriodo: deCents(entrou - saiu), guardado: deCents(guardado), saldoTotal: saldo,
    maiores, categorias, comparacao: comparacao && { base: comparacao.base, diferenca: comparacao.diferenca, texto: comparacao.texto },
    vencimentos, alertas, acao,
  };
}

// Corpo do aviso no aparelho: o mesmo resumo curto do sininho (resumoCurto em frontend/src/relatorio-texto.js), uma informação por linha.
// Os valores aparecem no aviso a pedido do Wesley (24/12/2026). A descrição é cortada para o aviso expandido mostrar tudo.
export function corpoDoAviso({ entrou, saiu, saldoPeriodo, saldoTotal, vencimentos }) {
  const vence = vencimentos.itens.find((v) => !v.receber) || vencimentos.itens[0], outros = vencimentos.total - 1;
  const nome = vence && (vence.descricao.length > 40 ? `${vence.descricao.slice(0, 39).trimEnd()}…` : vence.descricao);
  return [
    `Entrou: ${reais(entrou)}`,
    `Saiu: ${reais(saiu)}`,
    saldoTotal === null ? `Saldo do período: ${reais(saldoPeriodo)}` : `Saldo total: ${reais(saldoTotal)}`,
    vence ? `${vence.receber ? "A receber" : "Vence"} ${diaMes(vence.data)}: ${nome}, ${reais(vence.valor)}${outros > 0 ? ` (e mais ${outros})` : ""}` : `Nada para vencer nos próximos ${vencimentos.dias} dias.`,
    "Falta adicionar alguma coisa?",
  ].join("\n");
}
