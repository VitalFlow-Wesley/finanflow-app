import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BANKS } from "./banks.js";
import { MODELOS, corDoCartao, faturaEmDestaque, lerFinal, mesesDoCartao, previaDaCompra, resumoDosCartoes, validarCartao } from "./cartoes.js";
import { resumoDoCartao } from "./fatura-core.js";
import { calculateReportBalances, calculateSummary } from "./finance.js";
import * as servidor from "../../backend/src/finance-core.js";
import { calculateAccountBalances, calculatePrincipalSummary } from "./account-balances.js";
import { totaisDoMes } from "./mes-atual.js";
import { pontosDaEvolucao } from "./evolucao.js";
import { changeForm, createTransactionForm, formSummary } from "./form-state.js";
import { analyzePurchase } from "./purchase-check.js";
import { buscar } from "./busca.js";

const base = { _id: "c1", name: "Nubank", bankCode: "260", limit: 1000, closingDay: 5, dueDay: 12 };
const compra = (amount, date, mais = {}) => ({ _id: `t${amount}${date}`, type: "despesa", cardId: "c1", amount, date, status: "pago", category: "Alimentação", ...mais });
const paga = (amount, date, mes) => ({ _id: `p${amount}`, type: "pagamento_fatura", cardId: "c1", cardInvoice: mes, amount, date, status: "pago", accountId: "a1", category: "Pagamento de fatura" });
const pronto = (linhas, hoje = "2027-01-08", cartao = base) => ({ ...cartao, meu: true, ...resumoDoCartao(cartao, linhas, hoje) });

test("núcleo da fatura é o mesmo arquivo na tela e no servidor", () => {
  const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), "utf8").replace(/\r/g, "");
  assert.equal(ler("./fatura-core.js"), ler("../../backend/src/fatura-core.js"));
});

test("texto branco é legível em toda cor de cartão (contraste de 4,5 ou mais)", () => {
  const luz = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const cor of [...MODELOS.map(([modelo]) => corDoCartao({ modelo })), ...BANKS.map(([bankCode]) => corDoCartao({ modelo: "banco", bankCode }))]) assert.ok(1.05 / (luz(cor) + 0.05) >= 4.5, cor);
});

test("compra é despesa uma vez e o pagamento sai da conta uma vez, em todas as contas da tela", () => {
  const contas = [{ _id: "a1", name: "PAN", balance: 1000, isPrimary: true }];
  const linhas = [compra(300, "2027-01-03"), paga(120, "2027-01-08", "2027-01")], cards = [pronto(linhas)];
  const resumo = calculateSummary(contas, linhas, 0, "2027-01", cards);
  assert.equal(resumo.balance, 880);
  assert.equal(resumo.cardExpenses, 300);
  assert.equal(resumo.commitments, 180);
  assert.equal(resumo.free, 700);
  assert.deepEqual(resumo, servidor.calculateSummary(contas, linhas, 0, "2027-01", cards));
  assert.deepEqual(calculateReportBalances(1000, linhas, 0, "2027-01", "2027-01", cards), servidor.calculateReportBalances(1000, linhas, 0, "2027-01", "2027-01", cards));
  assert.equal(calculateAccountBalances(contas, linhas).total, 880);
  assert.equal(calculatePrincipalSummary(contas, linhas, 0, "2027-01").balance, 880);
  assert.deepEqual(totaisDoMes(linhas, "2027-01"), { receitas: 0, despesas: 300 });
  assert.equal(pontosDaEvolucao(linhas, 1, "2027-01").pontos.at(-1).value, -300);
});

test("destaque do cartão é a fatura mais antiga por pagar; meses navegam sem buraco", () => {
  const cartao = pronto([compra(80, "2026-10-02"), compra(50, "2027-01-07")]);
  assert.equal(faturaEmDestaque(cartao).mes, "2026-10");
  assert.deepEqual(mesesDoCartao(cartao), ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
  assert.equal(faturaEmDestaque(pronto([compra(50, "2027-01-07")])).mes, "2027-02");
});

test("resumo soma limite só de quem informou e lista o que vence, sem fatura futura", () => {
  const a = pronto([compra(300, "2027-01-03"), compra(100, "2027-04-01", { installmentCount: 4 })]);
  const b = { ...pronto([], "2027-01-08", { ...base, _id: "c2", limit: 0 }) };
  const r = resumoDosCartoes([a, b]);
  assert.deepEqual([r.limite, r.usado, r.disponivel, r.semLimite, r.aPagar], [1000, 400, 600, 1, 300]);
  assert.equal(r.vencendo.length, 1);
});

test("prévia da compra: em qual fatura cai e quanto passa do limite", () => {
  const cartao = pronto([compra(900, "2027-01-07")]);
  assert.deepEqual(previaDaCompra(cartao, { data: "2027-01-05", valor: 50 }), { mes: "2027-01", fecha: "2027-01-05", vence: "2027-01-12", passa: 0 });
  assert.equal(previaDaCompra(cartao, { data: "2027-01-06", valor: 150 }).passa, 50);
  assert.equal(previaDaCompra(cartao, { data: "2027-01-06", valor: 50, parcelas: 3 }).passa, 50);
  assert.equal(previaDaCompra(cartao, { data: "2027-01-07", valor: 950 }, compra(900, "2027-01-07")).passa, 0);
  assert.equal(previaDaCompra(cartao, { data: "", valor: 1 }), null);
});

test("final do cartão: 4 números; número inteiro é recusado e não fica no campo", () => {
  assert.deepEqual(lerFinal("1234"), { valor: "1234", erro: "" });
  assert.equal(lerFinal("4111 1111 1111 1111").valor, "");
  assert.match(lerFinal("4111 1111 1111 1111").erro, /4 últimos/);
  assert.equal(lerFinal("12345", "1234").valor, "1234");
});

test("cadastro: dias de 1 a 31, nome pelo banco, sem repetir", () => {
  const ok = { bankCode: "260", closingDay: "5", dueDay: "12", bandeira: "visa", modelo: "banco", last4: "" };
  assert.deepEqual(validarCartao(ok).erros, {});
  assert.equal(validarCartao(ok, [{ _id: "x", name: "Nubank", meu: true }]).dados.name, "Nubank 2");
  assert.deepEqual(Object.keys(validarCartao({ ...ok, closingDay: "0", dueDay: "32", last4: "12" }).erros), ["closingDay", "dueDay", "last4"]);
  assert.ok(validarCartao({ ...ok, bankCode: "" }).erros.name);
  assert.ok(validarCartao({ ...ok, name: "4111111111111111" }).erros.name);
});

test("formulário: no cartão não há pendente; de volta à conta, o status segue a data", () => {
  const futuro = changeForm({ ...createTransactionForm("despesa", "2027-01-20", "2027-01-08") }, { cardId: "c1" }, "2027-01-08");
  assert.equal(futuro.status, "pago");
  assert.match(formSummary(futuro, "2027-01-08"), /no cartão/);
  assert.equal(changeForm(futuro, { cardId: "" }, "2027-01-08").status, "pendente");
});

test("Posso comprar?: conta a fatura em aberto, não a compra futura do cartão", () => {
  const linhas = [compra(200, "2027-01-20", { status: "pendente" }), { type: "fatura", status: "pendente", amount: 300, date: "2027-01-12", cardId: "c1" }];
  assert.equal(analyzePurchase({ total: 100, installments: 1, today: "2027-01-08", transactions: linhas, balance: 1000 }).freeAfterFirst, 600);
});

test("busca acha o cartão pelo nome e a compra pelo cartão", () => {
  const grupos = buscar("nubank", { cards: [base], transactions: [compra(10, "2027-01-02", { description: "Pão" })] });
  assert.deepEqual(grupos.map((g) => g.grupo), ["Cartões", "Lançamentos"]);
});
