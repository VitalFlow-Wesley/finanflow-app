import test from "node:test";
import assert from "node:assert/strict";
import { lerExtrato, idLinha, marcaDuplicado } from "./extrato.js";
const ofx = "<OFX><BANKTRANLIST><STMTTRN><DTPOSTED>20261210120000[-3:BRT]<TRNAMT>-25.90<FITID>a1<MEMO>PADARIA PAO QUENTE</STMTTRN><STMTTRN><DTPOSTED>20261211<TRNAMT>3500.00<FITID>a2<MEMO>SALARIO</STMTTRN></BANKTRANLIST></OFX>";
test("OFX: data, descrição e valor (saída negativa)", () => {
  const r = lerExtrato("extrato.ofx", ofx);
  assert.equal(r.formato, "ofx"); assert.deepEqual(r.linhas.map((l) => [l.data, l.valor]), [["2026-12-10", -25.9], ["2026-12-11", 3500]]);
});
test("CSV com ponto e vírgula, vírgula decimal e colunas crédito/débito", () => {
  assert.deepEqual(lerExtrato("a.csv", "Data;Descrição;Valor\n10/12/2026;Farmácia;-45,90\n11/12/2026;Salário;3.500,00\n").linhas.map((l) => l.valor), [-45.9, 3500]);
  assert.deepEqual(lerExtrato("b.csv", "Data,Lançamento,Crédito,Débito\n2026-12-10,Pix,100.50,\n2026-12-11,Posto,,80.00\n").linhas.map((l) => l.valor), [100.5, -80]);
});
test("PDF fica para depois; arquivo sem lançamentos dá aviso claro", () => {
  assert.match(lerExtrato("x.pdf", "%PDF").erro, /PDF/);
  assert.match(lerExtrato("x.csv", "nada;aqui\n1;2").erro, /Não encontrei/);
});
test("duplicado: mesmo id já importado ou mesmo valor/data parecidos", () => {
  const l = lerExtrato("e.ofx", ofx).linhas[0];
  assert.equal(marcaDuplicado(l, [{ requestId: idLinha(l), amount: 1, date: "2020-01-01", description: "x" }]), "Já importado antes");
  assert.match(marcaDuplicado(l, [{ amount: 25.9, date: "2026-12-10", description: "Padaria" }]), /Parece igual/);
  assert.equal(marcaDuplicado(l, [{ amount: 99, date: "2026-12-10", description: "Padaria" }]), null);
});
// Formatos reais de banco que saíam errados.
const csv = (texto) => (lerExtrato("banco.csv", texto).linhas || []).map((l) => [l.data, l.descricao, l.valor]);
test("CSV: coluna 'Data Lançamento' é data, não descrição (e Descrição vence Histórico)", () => {
  assert.deepEqual(csv("Data Lançamento;Histórico;Descrição;Valor;Saldo\n10/12/2026;Pix enviado;Padaria do João;-25,90;900,00\n"), [["2026-12-10", "Padaria do João", -25.9]]);
  assert.deepEqual(csv("Data Lançamento;Histórico;Valor\n10/12/2026;Pix enviado;-25,90\n"), [["2026-12-10", "Pix enviado", -25.9]]);
});
test("CSV: saída marcada com D, sinal no fim, sinal tipográfico ou coluna de tipo continua sendo saída", () => {
  assert.deepEqual(csv("Data;Descrição;Valor\n10/12/2026;Mercado;100,00 D\n11/12/2026;Salário;3.500,00 C\n12/12/2026;Luz;80,00-\n13/12/2026;Gás;\u2212 90,00\n").map((l) => l[2]), [-100, 3500, -80, -90]);
  assert.deepEqual(csv("Data;Descrição;Tipo;Valor\n10/12/2026;Mercado;D;100,00\n11/12/2026;Salário;Crédito;3.500,00\n").map((l) => l[2]), [-100, 3500]);
  assert.deepEqual(csv("Data;Descrição;Valor;D/C\n10/12/2026;Mercado;100,00;Débito\n").map((l) => l[2]), [-100]);
});
test("CSV: '1.234' é mil duzentos e trinta e quatro; no OFX o ponto é decimal", () => {
  assert.deepEqual(csv("Data;Descrição;Valor\n10/12/2026;Aluguel;-1.234\n").map((l) => l[2]), [-1234]);
  assert.equal(lerExtrato("a.ofx", "<STMTTRN><DTPOSTED>20261210<TRNAMT>-1.234<FITID>1<MEMO>X</STMTTRN>").linhas[0].valor, -1.23);
});
test("fatura de cartão do Nubank (date,title,amount): compra é despesa e o pagamento da fatura fica de fora", () => {
  assert.deepEqual(csv("date,title,amount\n2026-12-10,Uber,25.90\n2026-12-11,Pagamento recebido,-500.00\n2026-12-12,Estorno de compra,-10.00\n"), [["2026-12-10", "Uber", -25.9], ["2026-12-12", "Estorno de compra", 10]]);
});
test("linhas de saldo do extrato não viram lançamento", () => {
  assert.deepEqual(csv("Data;Histórico;Valor\n09/12/2026;SALDO ANTERIOR;900,00\n10/12/2026;Mercado;-30,00\n10/12/2026;Saldo do dia;870,00\n").map((l) => l[1]), ["Mercado"]);
});
