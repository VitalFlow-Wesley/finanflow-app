import test from "node:test";
import assert from "node:assert/strict";
import { acharData, categorizar, interpretar } from "./regras.js";

// Falhas do teste semanal de 29/12/2026 (uma terça-feira) e o que fica perto delas.
const hoje = "2026-12-29", amanha = "2026-12-30", ontem = "2026-12-28";
const tem = (frase, esperado) => {
  const r = interpretar(frase, { hoje });
  for (const [k, v] of Object.entries(esperado)) assert.deepEqual(r[k], v, `${frase} → ${k}: ${JSON.stringify(r)}`);
};
const gasto = (valor, categoria, extra = {}) => ({ intencao: "lancar", tipo: "despesa", valor, categoria, data: hoje, status: "pago", ...extra });
const conta = (valor, data, extra = {}) => ({ intencao: "lembrete", valor, data, ...extra });

test("futuro nunca é pago: vira conta a pagar", () => {
  tem("amanhã pago 90 da academia", conta(90, amanha, { descricao: "Academia" }));
  tem("pago 90 da academia amanhã", conta(90, amanha));
  tem("depois de amanhã pago 90 da academia", conta(90, "2026-12-31", { descricao: "Academia" }));
  tem("vou pagar 120 de luz na sexta", conta(120, "2027-01-01", { descricao: "Luz", categoria: "Moradia" }));
  tem("dia 10 pago 300 da faculdade", conta(300, "2027-01-10", { categoria: "Educação" }));
  tem("tenho que pagar 90 da academia", conta(90, null));
  tem("semana que vem pago 90 da academia", conta(90, null, { descricao: "Academia" }));
  tem("comprei pão por 10 e vou pagar amanhã", conta(10, amanha));
});
test("vencimento dito com valor registra a conta; sem valor de conta conhecida pergunta", () => {
  tem("amanhã vence o boleto de 340 do condomínio", conta(340, amanha, { descricao: "Condomínio", categoria: "Moradia", formaPagamento: "Boleto" }));
  tem("tenho um boleto de 340 do condomínio que vence dia 10", conta(340, "2027-01-10", { descricao: "Condomínio" }));
  tem("vence hoje a luz de 120", conta(120, hoje, { descricao: "Luz" }));
  tem("vence o boleto de 340 do condomínio", conta(340, null));
  tem("amanhã vence o condomínio", conta(null, amanha));
});
test("consulta de vencimentos continua consulta", () => {
  for (const f of ["o que vence amanhã", "o que vence esta semana", "vence alguma conta amanhã?", "quais contas vencem até sexta", "contas a pagar", "tem boleto que vence amanhã", "quais contas de mais de 100 reais vencem amanhã"]) tem(f, { intencao: "vencimentos" });
});
test("receita futura fica pendente", () => {
  tem("amanhã recebo 500 de freela", { intencao: "lancar", tipo: "receita", valor: 500, categoria: "Renda extra", data: amanha, status: "pendente", descricao: "Freela" });
  tem("vou receber 500 de freela", { intencao: "lancar", tipo: "receita", data: null, status: "pendente" });
});
test("verbo no passado perto de data futura: já foi pago, com a data de hoje", () => {
  tem("paguei 90 da luz que vence amanhã", gasto(90, "Moradia"));
  tem("comprei pizza de 80 pro jantar de amanhã", gasto(80, "Alimentação"));
  tem("paguei 90 de luz e amanhã pago 50 de água", { intencao: "separar", partes: [90, 50] });
});
test("datas futuras com “que vem”", () => {
  assert.equal(acharData("dia 30 do mês que vem", hoje).data, "2027-01-30");
  assert.equal(acharData("terça que vem", hoje).data, "2027-01-05");
  assert.equal(acharData("sexta da semana que vem", hoje).data, "2027-01-08");
});
test("gasto ou receita sem valor pergunta quanto foi", () => {
  const falta = (tipo, extra = {}) => ({ intencao: "lancar", tipo, valor: null, valores: [], status: "pago", ...extra });
  tem("paguei a farmácia agorinha", falta("despesa", { descricao: "Farmácia", categoria: "Saúde", data: hoje }));
  tem("gastei uma nota no shopping", falta("despesa", { descricao: "Shopping", categoria: "Compras" }));
  tem("paguei o dentista ontem", falta("despesa", { data: ontem }));
  tem("caiu o salário", falta("receita", { categoria: "Salário" }));
  tem("assinei um streaming", falta("despesa", { categoria: "Assinaturas" }));
});
test("sem valor, mas pergunta, negação ou outra conversa: não entendi", () => {
  for (const f of ["quando paguei o dentista", "paguei a luz?", "não paguei a luz", "caiu a internet", "deu tudo certo", "ganhei o jogo", "fui no cinema", "deu 3 a 1 no jogo", "deu 40 graus", "assinei o contrato", "não vou pagar 90 da academia amanhã", "ainda não paguei a luz de 120"]) tem(f, { intencao: "desconhecido" });
});
test("verbos novos", () => {
  tem("deu 87,40 no açaí com a família ontem no Pix", gasto(87.4, "Alimentação", { data: ontem, formaPagamento: "Pix", descricao: "Açaí família" }));
  tem("fui no barbeiro, 35 no débito", gasto(35, "Serviços", { formaPagamento: "Cartão de débito", descricao: "Barbeiro" }));
  tem("assinei um streaming, 19,90 no cartão", gasto(19.9, "Assinaturas", { formaPagamento: "Cartão de crédito", descricao: "Streaming" }));
  tem("meu irmão me devolveu 180 que eu tinha emprestado", { ...gasto(180, "Reembolso"), tipo: "receita", descricao: "Irmão" });
  tem("me devolveram 50 que eu paguei a mais", { tipo: "receita", valor: 50 });
  tem("minha mãe me deu 50", { intencao: "lancar", tipo: "receita", valor: 50 });
});
test("feira com vários itens soma e mostra a conta", () => {
  tem("fiz feira: 132,50 de fruta e 96 de carne", gasto(228.5, "Mercado", { conta: "R$ 132,50 + R$ 96,00" }));
  tem("fiz feira: 20 de pão e 96 de carne", gasto(116, "Mercado"));
});
test("categorias novas, e carnê não é carne", () => {
  for (const [t, c] of [["streaming", "Assinaturas"], ["camiseta", "Compras"], ["roupa", "Compras"], ["duas camisetas", "Compras"], ["carne", "Mercado"], ["carnê", null]]) assert.equal(categorizar(t), c, t);
});
test("descrição sem o verbo", () => {
  tem("paguei a conta de água que veio 140", { descricao: "Conta água", valor: 140 });
  tem("entrou 200 de reembolso da empresa", { descricao: "Reembolso empresa", categoria: "Reembolso", tipo: "receita" });
});
test("valor antes de “dia 5” é valor, não quantidade de dias", () => {
  tem("vou pagar o aluguel de 1200 dia 5 do mês que vem", conta(1200, "2027-01-05", { descricao: "Aluguel", categoria: "Moradia" }));
  tem("paguei 90 dia 5 na farmácia", gasto(90, "Saúde", { data: "2026-12-05" }));
  tem("paguei a farmácia faz 3 dias", { valor: null });
});
