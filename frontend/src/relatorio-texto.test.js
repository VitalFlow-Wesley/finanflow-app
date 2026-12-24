import test from "node:test";
import assert from "node:assert/strict";
import { mascarar, resumoAgenda, separarNegativos } from "./relatorio-texto.js";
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
