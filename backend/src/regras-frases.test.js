import test from "node:test";
import assert from "node:assert/strict";
import { interpretar, acharValor } from "./regras.js";

// As 20 frases do teste de uso comum (22/12/2026), mais variações e o que NÃO pode mudar.
// 22/12/2026 é uma terça-feira.
const hoje = "2026-12-22";
const ler = (f, dia = hoje) => interpretar(f, { hoje: dia });
const tem = (frase, esperado, dia) => {
  const r = ler(frase, dia);
  for (const [k, v] of Object.entries(esperado)) assert.deepEqual(r[k], v, `${frase} → ${k}: ${JSON.stringify(r)}`);
};
const gasto = (valor, categoria, extra = {}) => ({ intencao: "lancar", tipo: "despesa", valor, categoria, data: hoje, status: "pago", ...extra });
const receita = (valor, categoria, extra = {}) => ({ ...gasto(valor, categoria, extra), tipo: "receita" });

test("20 frases: gastos ditos de jeitos diferentes", () => {
  tem("torrei 38 reais e 50 centavos no lanche com as crianças", gasto(38.5, "Alimentação", { descricao: "Lanche crianças" }));
  tem("deixei 80 conto na oficina do carro", gasto(80, "Transporte", { descricao: "Oficina carro" }));
  tem("fiz um pix de 60 pro pedreiro", gasto(60, "Serviços", { descricao: "Pedreiro", formaPagamento: "Pix" }));
  tem("paguei 52,30 de gasolina no cartão", gasto(52.3, "Transporte"));
});
test("20 frases: receitas ditas de jeitos diferentes", () => {
  tem("caiu 2.350 do salário na conta", receita(2350, "Salário"));
  tem("me pagaram 200 pela faxina", receita(200, null, { descricao: "Faxina" }));
  tem("vendi a bicicleta velha por 350 reais", receita(350, null, { descricao: "Bicicleta velha" }));
});
test("20 frases: somas mostram a conta", () => {
  tem("gastei 15 de pão e mais 22 de café na padaria", gasto(37, "Alimentação", { conta: "R$ 15,00 + R$ 22,00" }));
  tem("paguei duas pizzas de 45 reais cada", gasto(90, "Alimentação", { conta: "2 × R$ 45,00", descricao: "Duas pizzas" }));
});
test("20 frases: datas de gasto já feito ficam no passado", () => {
  tem("sábado gastei 120 no supermercado", gasto(120, "Mercado", { data: "2026-12-19", descricao: "Supermercado" }));
  tem("anteontem paguei 35 de uber", gasto(35, "Transporte", { data: "2026-12-20" }));
  tem("paguei 140 da conta de água no dia 5", gasto(140, "Moradia", { data: "2026-12-05" }));
});
test("20 frases: consultas", () => {
  tem("ainda tem dinheiro na conta?", { intencao: "saldo" });
  tem("quanto foi embora em mercado esse mês?", { intencao: "gasto_categoria", categoria: "Mercado", periodo: null });
  tem("quanto eu gastei ontem?", { intencao: "gasto_categoria", geral: true, periodo: { de: "2026-12-21", ate: "2026-12-21" } });
  tem("tem boleto pra pagar até sexta?", { intencao: "vencimentos", dias: 3 });
});
test("20 frases: corrigir, apagar, sem valor e fora do roteiro", () => {
  tem("esse último aí é lazer, não compras", { intencao: "corrigir_categoria", categoria: "Lazer" });
  tem("esquece o que eu acabei de lançar", { intencao: "apagar_ultimo" });
  tem("paguei o dentista hoje", { intencao: "lancar", valor: null, valores: [] }); // desde 29/12/2026 pergunta quanto foi
  tem("que horas passa o ônibus pro centro?", { intencao: "desconhecido" });
});

test("valor falado com centavos", () => {
  assert.equal(acharValor("38 e 50").valor, 38.5);
  assert.equal(acharValor("trinta e oito e cinquenta").valor, 38.5);
  assert.equal(acharValor("quarenta e cinco").valor, 45);
  assert.equal(acharValor("mil e quinhentos").valor, 1500);
  assert.equal(acharValor("cento e vinte e três").valor, 123);
  assert.equal(acharValor("20 reais e 50 centavos").valor, 20.5);
});
test("“X e Y” sem dizer centavos: pode ser centavo ou dois valores, então pergunta", () => {
  const duvida = (valores, categoria) => ({ intencao: "lancar", valor: null, valores, centavos: true, categoria });
  tem("gastei 15 e 22 no mercado", duvida([15, 22], "Mercado"));
  tem("gastei quinze e vinte e dois no mercado", duvida([15, 22], "Mercado"));
  tem("gastei 15 e 22 reais no mercado", duvida([15, 22], "Mercado"));
  tem("torrei 38 e 50 no lanche com as crianças", duvida([38, 50], "Alimentação"));
  tem("me lembra de pagar 15 e 22 de luz dia 28", { intencao: "lembrete", valor: null });
  tem("gastei 15 reais e 22 no mercado", { intencao: "lancar", valor: null, valores: [15, 22] });
});
test("“38 e 50” é R$ 38,50 quando o contexto deixa claro que é centavo", () => {
  tem("gastei 38 e 50 centavos no mercado", gasto(38.5, "Mercado"));
  tem("gastei trinta e oito reais e cinquenta centavos no mercado", gasto(38.5, "Mercado"));
  tem("gastei 38,50 no mercado", gasto(38.5, "Mercado"));
  assert.equal(acharValor("38 e 50").valor, 38.5, "resposta à pergunta do total");
});
test("mais de um número: soma só quando a frase soma; na dúvida pergunta o valor", () => {
  tem("gastei 15 de pão e 22 de café", gasto(37, "Alimentação"));
  tem("gastei quinze de pão e mais vinte de café", gasto(35, "Alimentação"));
  tem("paguei 3 pizzas de 40 cada", gasto(120, "Alimentação"));
  tem("comprei 2 pizzas por 90", gasto(90, "Alimentação"));
  tem("comprei um lanche de vinte reais", gasto(20, "Alimentação"));
  tem("gastei cinquenta com uma pizza", gasto(50, "Alimentação"));
  tem("paguei 30 no 99", gasto(30, "Transporte"));
  tem("gastei 50 no mercado 24 horas", gasto(50, "Mercado"));
  const duvida = ler("gastei 40 na loja 12");
  assert.equal(duvida.intencao, "lancar"); assert.equal(duvida.valor, null); assert.deepEqual(duvida.valores, [40, 12]);
  assert.equal(ler("paguei pizza de 45 reais cada").valor, null, "sem quantidade não inventa o total");
});
test("não mistura coisas diferentes em um lançamento só", () => {
  tem("gastei 15 de pão e mais 30 de uber", { intencao: "separar", partes: [15, 30] });
  tem("gastei 100 no mercado, 50 na farmácia", { intencao: "separar", partes: [100, 50] });
  tem("recebi 200 e gastei 50 no mercado", { intencao: "separar", partes: [200, 50] });
});
test("categoria de receita não vem de lista de despesa, e vice-versa", () => {
  tem("vendi um tênis por 100", receita(100, null));
  tem("paguei 500 do salário da empregada", gasto(500, null));
});
test("dias da semana: gasto no passado, conta no futuro, e feira não é Mercado", () => {
  tem("segunda-feira gastei 50 de uber", gasto(50, "Transporte", { data: "2026-12-21", descricao: "Uber" }));
  tem("gastei 40 de pizza na sexta", gasto(40, "Alimentação", { data: "2026-12-18" }));
});
test("dia da semana: no próprio dia é o da semana anterior", () => {
  assert.equal(ler("sábado gastei 20 na padaria", "2026-12-19").data, "2026-12-12");
  assert.equal(ler("tem conta pra pagar até sexta?", "2026-12-25").dias, 0);
});
test("“segunda parcela” não é data", () => {
  tem("paguei 100 da segunda parcela do curso", gasto(100, "Educação"));
  tem("sexta parcela da faculdade paguei 300", gasto(300, "Educação"));
});
test("dia que não existe no mês passado volta mais um mês; lembrete continua no futuro", () => {
  assert.equal(ler("paguei 80 de luz no dia 31", "2026-12-22").data, "2026-10-31");
  assert.equal(ler("paguei 80 de luz no dia 22").data, hoje);
  tem("me lembra de pagar a água de 90 reais dia 5", { intencao: "lembrete", data: "2027-01-05" });
  tem("me lembra de pagar a água de 90 reais na sexta", { intencao: "lembrete", data: "2026-12-25", categoria: "Moradia" });
});
test("consulta de gasto por período", () => {
  const p = (f) => ler(f).periodo;
  assert.deepEqual(p("quanto gastei hoje"), { de: hoje, ate: hoje });
  assert.deepEqual(p("quanto gastei essa semana"), { de: "2026-12-21", ate: hoje });
  assert.deepEqual(p("quanto gastei semana passada"), { de: "2026-12-14", ate: "2026-12-20" });
  assert.deepEqual(p("quanto gastei mês passado"), { de: "2026-11-01", ate: "2026-11-30" });
  assert.deepEqual(p("quanto gastei no sábado"), { de: "2026-12-19", ate: "2026-12-19" });
  tem("quanto gastei com alimentação ontem", { categoria: "Alimentação", geral: false });
  tem("quanto gastei com transporte na segunda-feira?", { categoria: "Transporte" });
});
test("frases parecidas que não podem virar outra coisa", () => {
  tem("deixei de gastar 80 no mercado", { intencao: "desconhecido" });
  tem("paguei 120 de luz no boleto", gasto(120, "Moradia", { formaPagamento: "Boleto" }));
  tem("me lembra de pagar o boleto de 90 reais dia 28", { intencao: "lembrete" });
  tem("esse último não é compras, é lazer", { intencao: "corrigir_categoria", categoria: "Lazer" });
  tem("o último é bonito", { intencao: "desconhecido" });
  tem("esqueci o que eu acabei de lançar", { intencao: "desconhecido" });
});
test("quantidade não é preço: “um lanche” e “2 pizzas” sem valor não viram preço: pergunta quanto foi", () => {
  for (const f of ["comprei um lanche", "comprei 2 pizzas", "comprei duas pizzas", "fiz um pix pro pedreiro"]) tem(f, { intencao: "lancar", valor: null, valores: [] });
  assert.equal(ler("me lembra de pagar uma conta de luz dia 28").valor, null);
  tem("gastei 40 com 2 pizzas", gasto(40, "Alimentação"));
});
test("o valor não decide a categoria: 99 reais de internet não é o aplicativo 99", () => {
  tem("paguei 99 de internet", gasto(99, "Moradia"));
});
