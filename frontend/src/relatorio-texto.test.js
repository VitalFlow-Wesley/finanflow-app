import test from "node:test";
import assert from "node:assert/strict";
import { HORAS, MINUTOS, mascarar, resumoAgenda, resumoCurto, separarNegativos, trocarHora } from "./relatorio-texto.js";
const N = "\u00a0";
test("olho fechado some com os valores do texto e mantém o resto", () => {
  const texto = `Ontem (22/12) você gastou R$${N}1.170,19 em 3 lançamentos. Saldo total: R$${N}-967,94.`;
  assert.equal(mascarar(texto, true), "Ontem (22/12) você gastou R$ •••• em 3 lançamentos. Saldo total: R$ ••••.");
  assert.equal(mascarar(texto, false), texto);
});
test("só o valor negativo é separado para pintar", () => {
  assert.deepEqual(separarNegativos(`Entrou R$${N}5,00. Saldo total: R$${N}-1.967,94.`), [`Entrou R$${N}5,00. Saldo total: `, `R$${N}-1.967,94`, "."]);
});
test("a frase da agenda diz quando chega e de qual período", () => {
  assert.equal(resumoAgenda({ frequencias: { diario: true, mensal: true }, hora: "08:00", diaMes: 5 }), "Chega todo dia às 08:00, sobre o dia anterior; todo dia 5 às 08:00, sobre o mês passado.");
  assert.match(resumoAgenda({ frequencias: { semanal: true }, hora: "20:15", diaSemana: 0 }), /todo domingo às 20:15/);
  assert.match(resumoAgenda({ frequencias: { semanal: true }, hora: "20:15", diaSemana: 1 }), /toda segunda-feira/);
  assert.equal(resumoAgenda({}), "Escolha pelo menos uma frequência.");
});
const conteudo = (extra = {}) => ({ vazio: false, entrou: 300, saiu: 1519.3, saldoPeriodo: -1219.3, saldoTotal: -219.3, vencimentos: { dias: 7, total: 0, itens: [] }, alertas: [], ...extra });
const vence = (descricao, receber = false) => ({ descricao, valor: 10, data: "2026-12-26", receber });
test("curto: entrou, saiu e um saldo só, com os números guardados no relatório", () => {
  assert.deepEqual(resumoCurto(conteudo()).linhas, [["Entrou", 300], ["Saiu", 1519.3], ["Saldo total", -219.3]]);
  assert.deepEqual(resumoCurto(conteudo({ saldoTotal: null })).linhas[2], ["Saldo do período", -1219.3]);
});
test("curto: período sem lançamento não mostra entrou e saiu zerados", () => {
  assert.deepEqual(resumoCurto(conteudo({ vazio: true, entrou: 0, saiu: 0, saldoPeriodo: 0, saldoTotal: 50 })).linhas, [["Saldo total", 50]]);
  assert.deepEqual(resumoCurto(conteudo({ vazio: true, entrou: 0, saiu: 0, saldoPeriodo: 0, saldoTotal: null })).linhas, []);
});
test("curto: um vencimento só, com a conta a pagar na frente, e quantos ficaram de fora", () => {
  const itens = [vence("Salário", true), vence("Conta de luz"), vence("Internet")];
  const resumo = resumoCurto(conteudo({ vencimentos: { dias: 7, total: 9, itens } }));
  assert.equal(resumo.vence.descricao, "Conta de luz"); assert.equal(resumo.outros, 8);
  assert.equal(resumoCurto(conteudo({ vencimentos: { dias: 7, total: 1, itens: itens.slice(0, 1) } })).vence.descricao, "Salário");
  assert.equal(resumoCurto(conteudo()).vence, null);
});
test("curto: alerta só com risco real (saldo que não cobre ou conta em atraso), um só", () => {
  const saldo = { tipo: "saldo", texto: "longo" }, atraso = { tipo: "atraso", texto: "1 conta em atraso, somando R$ 10,00." }, padrao = { tipo: "padrao", texto: "p" }, limite = { tipo: "limite", texto: "l" };
  assert.equal(resumoCurto(conteudo({ alertas: [saldo, atraso] })).alerta, "O saldo não cobre as contas a pagar.");
  assert.equal(resumoCurto(conteudo({ alertas: [atraso, limite] })).alerta, atraso.texto);
  assert.equal(resumoCurto(conteudo({ alertas: [limite, padrao] })).alerta, "");
});
test("o seletor tem 24 horas e todos os 60 minutos", () => {
  assert.deepEqual([HORAS.length, HORAS[0], HORAS[23]], [24, "00", "23"]);
  assert.deepEqual([MINUTOS.length, MINUTOS[3], MINUTOS[59]], [60, "03", "59"]);
});
test("trocar hora ou minuto mantém a outra parte e o formato HH:MM", () => {
  assert.equal(trocarHora("08:03", { hora: "07" }), "07:03");
  assert.equal(trocarHora("08:03", { minuto: "05" }), "08:05");
  assert.equal(trocarHora("", { hora: "09" }), "09:00");
});
