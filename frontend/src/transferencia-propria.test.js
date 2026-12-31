import test from "node:test";
import assert from "node:assert/strict";
import { transferenciasProprias } from "./transferencia-propria.js";
import { totaisDoMes } from "./mes-atual.js";

const EU = "u1", ELA = "u2";
const pessoas = [{ id: EU, name: "Wesley Vital" }, { id: ELA, name: "Célia Souza" }];
const contas = [
  { _id: "pan", spaceId: "s1", name: "Banco PAN", bankCode: "623" }, { _id: "nu", spaceId: "s1", name: "Nubank", bankCode: "260" },
  { _id: "mp", spaceId: "s1", name: "Mercado Pago", bankCode: "323" }, { _id: "princ", spaceId: "s1", name: "Conta principal" },
  { _id: "nuela", spaceId: "s2", name: "Nubank", bankCode: "260" },
];
let n = 0;
const linha = (type, description, accountId, extra = {}) => ({ _id: `t${n += 1}`, type, description, accountId, amount: 678.32, date: "2026-12-10", status: "pago", category: type === "receita" ? "Salário" : "Outro", spaceId: "s1", createdBy: EU, ...extra });
const sai = (descricao, conta = "pan", extra) => linha("despesa", descricao, conta, extra);
const entra = (descricao, conta = "nu", extra) => linha("receita", descricao, conta, extra);
const total = (...linhas) => totaisDoMes(linhas, "2026-12", transferenciasProprias(linhas, contas, pessoas));
const fora = (...linhas) => assert.deepEqual(total(...linhas), { receitas: 0, despesas: 0 }, linhas.map((l) => l.description).join(" + "));
const conta = (...linhas) => {
  const soma = (tipo) => linhas.filter((l) => l.type === tipo).reduce((s, l) => s + l.amount, 0);
  assert.deepEqual(total(...linhas), { receitas: soma("receita"), despesas: soma("despesa") }, linhas.map((l) => l.description).join(" + "));
};

test("par manual PAN → Nubank de R$ 678,32 sai das receitas e das despesas", () => {
  fora(sai("PAN → Nubank"), entra("PAN → Nubank"));
  fora(sai("PAN para Nubank"), entra("Recebido do PAN"));
  fora(sai("Transferência para Nubank"), entra("Transferência"));
  fora(sai("Pix enviado Nubank"), entra("Pix recebido Banco PAN"));
  fora(sai("Transferência entre contas"), entra("Entrada"));
  fora(sai("Pix enviado - Wesley Vital"), entra("Pix recebido - WESLEY VITAL"));
  fora(sai("Transferência"), entra("Transferência recebida"));
  fora(sai("Transferência Mercado Pago"), entra("Transferência", "mp"));
});

test("os dois lançados na mesma conta só saem se o texto disser os dois bancos", () => {
  fora(sai("PAN para Nubank", "princ"), entra("PAN para Nubank", "princ"));
  fora(sai("PAN para Nubank", null), entra("PAN para Nubank", null));
  conta(sai("Transferência", "princ"), entra("Transferência", "princ"));
  conta(sai("Nubank", "princ"), entra("PAN", "princ")); // pagar o Nubank e receber empréstimo do PAN
});

test("valores iguais sem indicação de transferência continuam contando", () => {
  conta(sai("Aluguel"), entra("Salário"));
  conta(sai("Mercado"), entra("Venda do sofá"));
  conta(sai("Pix"), entra("Pix"));
  conta(sai("Saída"), entra("Dinheiro na minha conta"));
  conta(sai("Mercado"), entra("Transferência", "mp"));
});

test("só um lado parece transferência: a receita ou despesa real continua", () => {
  conta(sai("PAN → Nubank"), entra("Salário"));
  conta(sai("Fatura Nubank"), entra("Transferência recebida"));
  conta(sai("Boleto Nubank"), entra("Pix recebido PAN"));
  conta(sai("Transferência para aluguel"), entra("Transferência"));
  conta(sai("Transferência", "pan", { category: "Moradia" }), entra("Transferência"));
  conta(sai("PAN → Nubank"));
  conta(entra("PAN → Nubank"));
});

test("outra pessoa ou outro titular conta, mesmo com valor igual", () => {
  conta(sai("Transferência para Célia"), entra("Transferência recebida"));
  conta(sai("Repasse Célia"), entra("Repasse"));
  conta(sai("Transferência Nubank João"), entra("Transferência PAN"));
  conta(sai("Transferência entre contas Vital João"), entra("Transferência"));
  conta(sai("Transferência para Itaú"), entra("Transferência recebida"));
  // Wesley lança a saída no espaço dele, Célia a entrada no dela.
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nuela", { spaceId: "s2", createdBy: ELA }));
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { createdBy: ELA }));
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { responsibleName: "Célia" }));
});

test("conta que leva o nome da outra pessoa não é conta própria", () => {
  const dela = [...contas, { _id: "cel", spaceId: "s1", name: "Nubank Célia", bankCode: "260" }];
  const linhas = [sai("Transferência para Nubank"), entra("Transferência", "cel")];
  assert.equal(transferenciasProprias(linhas, dela, pessoas).size, 0);
});

test("valor diferente, datas longe, vale-refeição e parcelado não formam par", () => {
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { amount: 678.33 }));
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { date: "2026-12-14" }));
  fora(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { date: "2026-12-13" }));
  conta(sai("Transferência"), entra("Transferência", "nu", { date: "2026-12-11" }));
  conta(sai("PAN → Nubank"), entra("PAN → Nubank", "nu", { fundingSource: "meal" }));
  conta(sai("PAN → Nubank", "pan", { installmentCount: 3 }), entra("PAN → Nubank"));
});

test("cada lançamento entra em um par só, escolhendo a data mais próxima", () => {
  const longe = entra("PAN → Nubank", "nu", { date: "2026-12-12" }), perto = entra("PAN → Nubank"), saida = sai("PAN → Nubank");
  assert.deepEqual([...transferenciasProprias([longe, perto, saida], contas, pessoas)].sort(), [perto._id, saida._id].sort());
});

test("par na virada do mês sai dos dois meses", () => {
  const linhas = [sai("PAN → Nubank", "pan", { date: "2026-11-30" }), entra("PAN → Nubank", "nu", { date: "2026-12-01" })];
  const ids = transferenciasProprias(linhas, contas, pessoas);
  assert.deepEqual(totaisDoMes(linhas, "2026-12", ids), { receitas: 0, despesas: 0 });
  assert.deepEqual(totaisDoMes(linhas, "2026-11", ids), { receitas: 0, despesas: 0 });
});

test("transferência tipada (própria ou entre pessoas) não forma par e nada é alterado", () => {
  const linhas = [linha("transferencia", "PAN → Nubank", "pan"), linha("transferencia_enviada", "Transferência para Célia", "pan"), entra("PAN → Nubank")];
  const antes = structuredClone(linhas);
  assert.equal(transferenciasProprias(linhas, contas, pessoas).size, 0);
  assert.deepEqual(total(...linhas), { receitas: 678.32, despesas: 0 });
  assert.deepEqual(linhas, antes);
});
