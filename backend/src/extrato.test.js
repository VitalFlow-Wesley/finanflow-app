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
