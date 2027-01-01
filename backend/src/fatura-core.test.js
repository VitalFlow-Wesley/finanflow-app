import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cartaoNaFrase, datasDaFatura, faturasAPagar, mesDaFatura, resumoDoCartao, temNumeroDeCartao, trocarCiclo } from "./fatura-core.js";
import { interpretar } from "./regras.js";
import { parseCardInput } from "./cartoes-routes.js";

const cartao = (closingDay, dueDay, extra = {}) => ({ _id: "c", name: "PAN", limit: 1000, closingDay, dueDay, ...extra });
const compra = (date, amount, extra = {}) => ({ type: "despesa", status: "pago", cardId: "c", date, amount, ...extra });
const pagou = (cardInvoice, amount) => ({ type: "pagamento_fatura", status: "pago", cardId: "c", cardInvoice, amount, date: "2026-12-20" });
const da = (resumo, mes) => resumo.faturas.find((f) => f.mes === mes);

test("o núcleo da fatura é o mesmo arquivo no servidor e na tela", () => {
  const ler = (url) => readFileSync(new URL(url, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(ler("./fatura-core.js"), ler("../../frontend/src/fatura-core.js"));
});

test("fechamento: antes e no dia entram na fatura do mês; depois, na seguinte, inclusive na virada do ano", () => {
  const c = cartao(10, 17);
  assert.deepEqual(["2026-12-09", "2026-12-10", "2026-12-11"].map((d) => mesDaFatura(c, d)), ["2026-12", "2026-12", "2027-01"]);
  assert.deepEqual(datasDaFatura(c, "2027-01"), { mes: "2027-01", fecha: "2027-01-10", vence: "2027-01-17" });
});

test("vencimento: depois do fechamento é no mesmo mês; antes ou igual, no seguinte", () => {
  assert.equal(datasDaFatura(cartao(10, 17), "2026-12").vence, "2026-12-17");
  assert.equal(datasDaFatura(cartao(28, 5), "2026-12").vence, "2027-01-05");
  assert.equal(datasDaFatura(cartao(10, 10), "2026-11").vence, "2026-12-10");
});

test("mês curto: dias 29 a 31 prendem no último dia", () => {
  const c = cartao(31, 30);
  assert.deepEqual(datasDaFatura(c, "2027-02"), { mes: "2027-02", fecha: "2027-02-28", vence: "2027-03-30" });
  assert.equal(datasDaFatura(c, "2028-02").fecha, "2028-02-29");
  assert.equal(datasDaFatura(c, "2027-01").vence, "2027-02-28");
  assert.equal(mesDaFatura(c, "2027-02-28"), "2027-02");
  assert.equal(mesDaFatura(c, "2027-03-01"), "2027-03");
});

test("fatura, limite usado, disponível, estouro e estados", () => {
  const itens = [compra("2026-11-20", 400), compra("2026-12-05", 100), compra("2026-12-12", 200), pagou("2026-12", 150)];
  const r = resumoDoCartao(cartao(10, 17), itens, "2026-12-15");
  assert.deepEqual([r.atual, r.usado, r.disponivel, r.estouro], ["2027-01", 550, 450, 0]);
  assert.deepEqual([da(r, "2026-12").total, da(r, "2026-12").pago, da(r, "2026-12").aberto, da(r, "2026-12").estado], [500, 150, 350, "fechada"]);
  assert.equal(da(resumoDoCartao(cartao(10, 17), itens, "2026-12-18"), "2026-12").estado, "vencida");
  const cheio = resumoDoCartao(cartao(10, 17), [...itens, compra("2026-12-13", 900)], "2026-12-15");
  assert.deepEqual([cheio.usado, cheio.disponivel, cheio.estouro], [1450, 0, 450]);
  assert.deepEqual([resumoDoCartao(cartao(10, 17, { limit: 0 }), itens, "2026-12-15").estouro], [0]);
});

test("excluir uma compra de fatura paga não deixa fatura negativa", () => {
  const r = resumoDoCartao(cartao(10, 17), [compra("2026-12-05", 100), pagou("2026-12", 150)], "2026-12-15");
  assert.deepEqual([da(r, "2026-12").aberto, da(r, "2026-12").aMais, r.usado], [0, 50, 0]);
});

test("parcela ocupa o limite desde já; conta mensal futura é só prevista", () => {
  const itens = [compra("2026-12-05", 100, { installmentCount: 3 }), compra("2027-01-05", 100, { installmentCount: 3, status: "pendente" }), compra("2027-02-05", 100, { installmentCount: 3, status: "pendente" }), compra("2027-01-06", 40, { status: "pendente" })];
  const r = resumoDoCartao(cartao(10, 17), itens, "2026-12-08");
  assert.equal(r.usado, 300);
  assert.deepEqual(["2026-12", "2027-01", "2027-02"].map((mes) => da(r, mes).total), [100, 100, 100]);
  assert.equal(da(r, "2027-01").previsto, 40);
});

test("trocar o fechamento não mexe na fatura que já teve pagamento", () => {
  const c = cartao(10, 17, { ciclos: [{ desde: "", closingDay: 10, dueDay: 17 }] });
  const trocado = { ...c, closingDay: 25, dueDay: 2, ciclos: trocarCiclo(c, { closingDay: 25, dueDay: 2 }, "2026-12") };
  assert.equal(mesDaFatura(trocado, "2026-12-12"), "2027-01");
  assert.equal(datasDaFatura(trocado, "2026-12").vence, "2026-12-17");
  assert.equal(datasDaFatura(trocado, "2027-01").fecha, "2027-01-25");
  assert.deepEqual(trocarCiclo(c, { closingDay: 25, dueDay: 2 }), [{ desde: "", closingDay: 25, dueDay: 2 }]);
});

test("fatura em aberto vira conta a pagar com o valor que falta", () => {
  const c = { ...cartao(10, 17), ...resumoDoCartao(cartao(10, 17), [compra("2026-12-05", 100), pagou("2026-12", 30)], "2026-12-15") };
  assert.deepEqual(faturasAPagar([c]).map((f) => [f.description, f.amount, f.date]), [["Fatura PAN", 70, "2026-12-17"]]);
});

const lista = [{ id: "1", name: "PAN", banco: "Banco Pan" }, { id: "2", name: "Agibank", banco: "Agibank" }, { id: "3", name: "Nubank", banco: "Nubank" }];
const ids = (frase, cartoes = lista) => { const r = cartaoNaFrase(frase, cartoes); return r.credito ? r.cartoes.map((c) => c.id) : null; };
test("cartão dito na frase: nome certo, ambíguo, inexistente e o que nunca vira crédito", () => {
  assert.deepEqual(ids("gastei 30 no cartão"), []);
  assert.deepEqual(ids("gastei 30 no cartão do PAN"), ["1"]);
  assert.deepEqual(ids("gastei 30 no Nubank"), ["3"]);
  assert.deepEqual(ids("gastei 30 no agibank"), ["2"]);
  assert.deepEqual(ids("gastei 30 no cartão do Itaú"), []);
  assert.equal(cartaoNaFrase("gastei 30 no cartão do Itaú", lista).nome, "itau");
  for (const frase of ["gastei 30 no cartão de débito", "gastei 30 no débito do Nubank", "gastei 30 no pix do Nubank", "comprei 5 de pão", "gastei 30 na padaria"]) assert.equal(ids(frase), null, frase);
  const dois = [{ id: "3", name: "Nubank", banco: "Nubank" }, { id: "4", name: "Nubank Black", banco: "Nubank" }];
  assert.deepEqual(ids("gastei 30 no cartão nubank", dois), ["3", "4"]);
  assert.deepEqual(ids("gastei 30 no cartão nubank black", dois), ["4"]);
  assert.equal(ids("gastei 30 no carrefour", [{ id: "9", name: "Carrefour" }]), null);
  assert.deepEqual(ids("gastei 30 no cartão carrefour", [{ id: "9", name: "Carrefour" }]), ["9"]);
});

test("agente entende compra no cartão e perguntas de fatura e limite", () => {
  const ler = (frase) => interpretar(frase, { hoje: "2026-12-15", cartoes: lista });
  const c = ler("gastei 30 na padaria no cartão do PAN");
  assert.deepEqual([c.intencao, c.valor, c.categoria, c.descricao, c.credito, c.cartoes], ["lancar", 30, "Alimentação", "Padaria", true, ["1"]]);
  assert.equal(ler("gastei 30 na padaria no cartão de débito").credito, undefined);
  assert.equal(ler("gastei 30 na padaria no cartão de débito").formaPagamento, "Cartão de débito");
  assert.deepEqual([ler("quanto está a fatura do PAN?").intencao, ler("quanto está a fatura do PAN?").cartoes], ["fatura", ["1"]]);
  assert.deepEqual([ler("quanto falta do limite do Nubank?").intencao, ler("quanto falta do limite do Nubank?").cartoes], ["limite_cartao", ["3"]]);
  assert.equal(ler("quando vence a fatura?").intencao, "vence_fatura");
  assert.equal(ler("paguei 200 da fatura do Nubank").intencao, "pagar_fatura");
  assert.equal(ler("quanto falta pra meta viagem").intencao, "meta");
  assert.equal(ler("o que vence esta semana").intencao, "vencimentos");
});

test("número completo e CVV nunca entram; o final tem exatamente 4 dígitos", () => {
  assert.ok(temNumeroDeCartao("4111 1111 1111 1111"));
  assert.ok(!temNumeroDeCartao("boleto 1234 5678"));
  const base = { name: "PAN", limit: 100, closingDay: 5, dueDay: 12 };
  assert.equal(parseCardInput({ ...base, last4: "1234" }).last4, "1234");
  for (const last4 of ["123", "12345", "4111111111111111", "12a4"]) assert.throws(() => parseCardInput({ ...base, last4 }), /4 últimos dígitos/, last4);
  assert.throws(() => parseCardInput({ ...base, cvv: "123" }), /código de segurança/);
  assert.throws(() => parseCardInput({ ...base, name: "PAN 4111111111111111" }), /número completo/);
  for (const errado of [{ closingDay: 0 }, { closingDay: 32 }, { dueDay: "" }, { dueDay: 1.5 }, { limit: -1 }, { limit: "" }, { name: " " }]) assert.throws(() => parseCardInput({ ...base, ...errado }), undefined, JSON.stringify(errado));
});
