import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoDoAviso, fusoValido, instanteLocal, montarRelatorio, periodoFechado, proximoHorario } from "./relatorio-core.js";

const limpo = (texto) => String(texto).replaceAll("\u00a0", " ");
const conta = { _id: "c1", name: "Conta", balance: 100 };
const tx = (extra) => ({ type: "despesa", description: "Mercado", amount: 10, date: "2026-12-22", status: "pago", category: "Alimentação", accountId: "c1", ...extra });
const dia22 = { tipo: "diario", periodo: { inicio: "2026-12-22", fim: "2026-12-22" }, hoje: "2026-12-23", accounts: [conta] };

test("período: ontem, última semana completa (segunda a domingo) e mês passado", () => {
  assert.deepEqual(periodoFechado("diario", "2027-01-01"), { inicio: "2026-12-31", fim: "2026-12-31" });
  for (const dia of ["2026-12-21", "2026-12-23", "2026-12-27"]) assert.deepEqual(periodoFechado("semanal", dia), { inicio: "2026-12-14", fim: "2026-12-20" });
  assert.deepEqual(periodoFechado("mensal", "2027-03-28"), { inicio: "2027-02-01", fim: "2027-02-28" });
  assert.deepEqual(periodoFechado("mensal", "2027-01-01"), { inicio: "2026-12-01", fim: "2026-12-31" });
});

test("horário: respeita fuso, dia da semana, dia do mês e virada do horário de verão", () => {
  const base = { hora: "08:00", fuso: "America/Fortaleza", diaSemana: 1, diaMes: 5 };
  assert.equal(proximoHorario("diario", base, new Date("2026-12-23T10:59:00Z")).toISOString(), "2026-12-23T11:00:00.000Z");
  assert.equal(proximoHorario("diario", base, new Date("2026-12-23T11:00:00Z")).toISOString(), "2026-12-24T11:00:00.000Z");
  assert.equal(proximoHorario("semanal", base, new Date("2026-12-23T12:00:00Z")).toISOString(), "2026-12-28T11:00:00.000Z");
  assert.equal(proximoHorario("mensal", base, new Date("2026-12-23T12:00:00Z")).toISOString(), "2027-01-05T11:00:00.000Z");
  assert.equal(instanteLocal("2026-07-01", "08:00", "America/New_York").toISOString(), "2026-07-01T12:00:00.000Z");
  assert.equal(instanteLocal("2026-12-01", "08:00", "America/New_York").toISOString(), "2026-12-01T13:00:00.000Z");
  assert.ok(fusoValido("America/Manaus")); assert.ok(!fusoValido("Lua/Cratera")); assert.ok(!fusoValido(null));
});

test("diário: veredito, totais, maiores gastos e categorias saem dos lançamentos", () => {
  const r = montarRelatorio({ ...dia22, transactions: [
    tx({ amount: 100.1, description: "Mercado" }), tx({ amount: 50.09, description: "Luz", category: "Moradia" }), tx({ amount: 20, description: "Pão" }),
    tx({ amount: 5, description: "Bala" }), tx({ amount: 7, date: "2026-12-21" }), tx({ amount: 999, status: "pendente", date: "2027-02-01" }),
  ] });
  assert.equal(limpo(r.veredito), "Ontem (22/12) você gastou R$ 175,19 em 4 lançamentos. Saldo total: R$ -82,19.");
  assert.deepEqual([r.entrou, r.saiu, r.saldoPeriodo, r.saldoTotal], [0, 175.19, -175.19, -82.19]);
  assert.deepEqual(r.maiores.map((m) => m.descricao), ["Mercado", "Luz", "Pão"]);
  assert.deepEqual(r.categorias.map((c) => [c.nome, c.valor, c.percentual]), [["Alimentação", 125.1, 71], ["Moradia", 50.09, 29]]);
  assert.equal(r.vencimentos.total, 0);
});

test("transferência não vira gasto nem receita; meta aparece como guardado", () => {
  const r = montarRelatorio({ ...dia22, transactions: [tx({ type: "transferencia_enviada", amount: 30 }), tx({ type: "meta", amount: 20 })] });
  assert.deepEqual([r.entrou, r.saiu, r.guardado, r.saldoTotal], [0, 0, 20, 50]);
  assert.match(r.veredito, /^Nada pago nem recebido ontem/);
});

test("período vazio é honesto e, sem nenhum dado, não inventa saldo", () => {
  const vazio = montarRelatorio({ ...dia22, transactions: [] });
  assert.equal(limpo(vazio.veredito), "Nenhum lançamento ontem (22/12). Saldo total: R$ 100,00.");
  assert.ok(vazio.vazio); assert.deepEqual([vazio.maiores, vazio.categorias, vazio.alertas, vazio.comparacao, vazio.acao], [[], [], [], null, null]);
  const nada = montarRelatorio({ ...dia22, accounts: [], transactions: [] });
  assert.equal(nada.veredito, "Nenhum lançamento ontem (22/12)."); assert.equal(nada.saldoTotal, null);
});

test("relatório atrasado diz a data certa, nunca “ontem”", () => {
  const r = montarRelatorio({ ...dia22, hoje: "2026-12-26", transactions: [tx({})] });
  assert.match(r.veredito, /^Em 22\/12 você gastou/);
});

test("comparação só aparece com dado dos dois lados", () => {
  const antes = (dias, amount) => tx({ date: `2026-12-${22 - dias}`, amount });
  // Começou a usar há 3 dias: a média de 7 dias seria enganosa.
  assert.equal(montarRelatorio({ ...dia22, transactions: [tx({ amount: 20 }), antes(3, 70)] }).comparacao, null);
  assert.equal(montarRelatorio({ ...dia22, transactions: [antes(7, 70), antes(1, 70)] }).comparacao, null);
  const r = montarRelatorio({ ...dia22, transactions: [tx({ amount: 25 }), antes(7, 70), antes(1, 70)] });
  assert.equal(limpo(r.comparacao.texto), "R$ 5,00 a mais que a média dos 7 dias anteriores (R$ 20,00).");
  const semana = { ...dia22, tipo: "semanal", periodo: { inicio: "2026-12-14", fim: "2026-12-20" } };
  assert.equal(montarRelatorio({ ...semana, transactions: [tx({ date: "2026-12-15" })] }).comparacao, null);
  assert.equal(limpo(montarRelatorio({ ...semana, transactions: [tx({ date: "2026-12-15", amount: 40 }), tx({ date: "2026-12-07", amount: 100 })] }).comparacao.texto), "R$ 60,00 a menos que a semana anterior (R$ 100,00).");
  const mes = { ...dia22, tipo: "mensal", periodo: { inicio: "2026-11-01", fim: "2026-11-30" } };
  assert.equal(montarRelatorio({ ...mes, transactions: [tx({ date: "2026-11-30", amount: 5 }), tx({ date: "2026-10-01", amount: 5 }), tx({ date: "2026-09-30", amount: 90 })] }).comparacao.texto, "Mesmo gasto que o mês anterior.");
});

test("vencimentos e saldo que não cobre: soma na ordem do vencimento, sem contar vale-refeição", () => {
  const pend = (extra) => tx({ status: "pendente", ...extra });
  const r = montarRelatorio({ ...dia22, transactions: [
    pend({ description: "Água", amount: 60, date: "2026-12-24" }), pend({ description: "Luz", amount: 70, date: "2026-12-26" }),
    pend({ description: "Salário", type: "receita", amount: 900, date: "2026-12-28" }), pend({ description: "Almoço", fundingSource: "meal", amount: 500, date: "2026-12-23" }), pend({ description: "Longe", amount: 9999, date: "2027-01-10" }),
  ] });
  assert.equal(r.vencimentos.total, 4);
  assert.equal(limpo(r.alertas[0].texto), "Faltam 3 dias para Luz vencer e o saldo não cobre: são R$ 130,00 a pagar até lá.");
  assert.equal(limpo(r.acao), "Separe R$ 30,00 até 26/12 para cobrir Luz.");
  const cobre = montarRelatorio({ ...dia22, transactions: [pend({ amount: 100, date: "2026-12-24" })] });
  assert.deepEqual([cobre.alertas, cobre.acao], [[], null]);
});

test("conta em atraso, limite por categoria e gasto fora do padrão", () => {
  const atraso = montarRelatorio({ ...dia22, transactions: [tx({ status: "pendente", description: "Internet", amount: 30, date: "2026-12-10" })] });
  assert.deepEqual(atraso.alertas.map((a) => limpo(a.texto)), ["1 conta em atraso, somando R$ 30,00."]);
  assert.equal(atraso.acao, "Veja se Internet (10/12) já foi paga e marque como paga.");
  const limite = (valor) => montarRelatorio({ ...dia22, accounts: [{ ...conta, balance: 1000 }], transactions: [tx({ amount: valor })], limites: [{ category: "Alimentação", limit: 100 }] });
  assert.deepEqual(limite(79).alertas, []);
  assert.equal(limite(85).alertas[0].texto, "Alimentação já usou 85% do limite de dezembro."); assert.equal(limpo(limite(85).acao), "Restam R$ 15,00 em Alimentação até o fim de dezembro.");
  assert.equal(limpo(limite(120).alertas[0].texto), "Alimentação passou do limite de dezembro: R$ 120,00 de R$ 100,00.");
  const dias = [7, 5, 3].map((n) => tx({ date: `2026-12-${22 - n}`, amount: 70 }));
  const fora = montarRelatorio({ ...dia22, accounts: [{ ...conta, balance: 5000 }], transactions: [...dias, tx({ amount: 60 })] });
  assert.deepEqual(fora.alertas.map((a) => a.tipo), ["padrao"]);
  assert.deepEqual(montarRelatorio({ ...dia22, accounts: [{ ...conta, balance: 5000 }], transactions: [...dias, tx({ amount: 59 })] }).alertas, []);
});

test("corpo do aviso: entrou, saiu, saldo, o que vence e a pergunta, uma por linha", () => {
  const transactions = [tx({ amount: 1519.3 }), tx({ type: "receita", amount: 300 }), tx({ type: "receita", status: "pendente", description: "Salário", amount: 900, date: "2026-12-24" }), tx({ status: "pendente", description: "Conta de luz", amount: 189.9, date: "2026-12-26" }), tx({ status: "pendente", description: "Internet", amount: 99, date: "2026-12-27" })];
  const corpo = limpo(corpoDoAviso(montarRelatorio({ ...dia22, accounts: [{ ...conta, balance: 1000 }], transactions })));
  assert.equal(corpo, "Entrou: R$ 300,00\nSaiu: R$ 1.519,30\nSaldo total: R$ -219,30\nVence 26/12: Conta de luz, R$ 189,90 (e mais 2)\nFalta adicionar alguma coisa?");
});
test("corpo do aviso: só a receber, descrição enorme e dia sem movimento", () => {
  const receber = limpo(corpoDoAviso(montarRelatorio({ ...dia22, transactions: [tx({ type: "receita", status: "pendente", description: "Freela", amount: 50, date: "2026-12-24" })] })));
  assert.match(receber, /\nA receber 24\/12: Freela, R\$ 50,00\n/);
  const longa = corpoDoAviso(montarRelatorio({ ...dia22, transactions: [tx({ status: "pendente", description: "x".repeat(500), date: "2026-12-24" })] }));
  assert.ok(longa.length < 250);
  assert.equal(limpo(corpoDoAviso(montarRelatorio({ ...dia22, accounts: [], transactions: [] }))), "Entrou: R$ 0,00\nSaiu: R$ 0,00\nSaldo do período: R$ 0,00\nNada para vencer nos próximos 7 dias.\nFalta adicionar alguma coisa?");
});
