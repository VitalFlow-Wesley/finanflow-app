import test from "node:test";
import assert from "node:assert/strict";
import { avisosDeLimite, ehReserva, essencial, cortavel, lerPlano, mesesDasDividas, noVermelho, ordemDasDividas, planoDaMeta, planoDaReserva, planoDasDividas, proximoPasso, retrato, somaMeses, textoDoPlano, valorParaQuitar, vereditoDaCompra } from "./mentor.js";
import { analyzePurchase } from "./purchase-check.js";
import { TELAS, travado } from "./plano.js";
import { EDUCACAO } from "./mentor-educacao.js";
import { simulate } from "../../backend/src/debt-engine.js";
import { recursosDe } from "../../backend/src/planos.js";

const today = "2027-01-10";
let n = 0;
const lanca = (type, amount, category, date = "2027-01-05", extra = {}) => ({ _id: `t${++n}`, type, amount, category, date, status: "pago", description: category, ...extra });
// Mês do modelo: entra 4.000, essenciais 3.000, outros 500 (320 de fast-food, 180 de lazer). Sobra 500.
const mesModelo = (mes = "2027-01") => [lanca("receita", 4000, "Salário", `${mes}-05`), lanca("despesa", 3000, "Moradia", `${mes}-06`), lanca("despesa", 320, "Fast-food", `${mes}-07`), lanca("despesa", 180, "Lazer", `${mes}-08`)];
const r = (extra = {}) => retrato({ transactions: mesModelo(), today, balance: 2000, free: 2000, ...extra });
const divida = (extra) => ({ id: `d${++n}`, name: "Dívida", currentBalance: 100000, minimumPayment: 10000, interestRateMonthly: null, isOverdue: false, status: "ACTIVE", ...extra });

test("sobra segura: a menor entre a do mês e a típica, sem vale, transferência própria, meta nem dívida", () => {
  assert.equal(r().segura, 50000);
  const passado = [lanca("receita", 4000, "Salário", "2026-12-05"), lanca("despesa", 3700, "Moradia", "2026-12-06")];
  assert.equal(r({ transactions: [...mesModelo(), ...passado] }).segura, 30000);
  const vai = lanca("despesa", 900, "Outro"), volta = lanca("receita", 900, "Outro");
  const ruido = [vai, volta, lanca("receita", 600, "Benefícios", "2027-01-05", { fundingSource: "meal" }), lanca("meta", 200, "Planejamento"), lanca("transferencia_recebida", 999, "x"), lanca("pagamento_fatura", 999, "x"), lanca("divida", 400, "Empréstimo")];
  assert.equal(r({ transactions: [...mesModelo(), ...ruido], fora: new Set([vai._id, volta._id]) }).segura, 50000);
});
test("compra no cartão conta uma vez, no mês da compra", () => {
  assert.equal(r({ transactions: [...mesModelo(), lanca("despesa", 100, "Compras", "2027-01-09", { cardId: "c1" })] }).segura, 40000);
});
test("sem dado suficiente não inventa: diz o que falta e não dá número nem veredito", () => {
  const vazio = r({ transactions: [] });
  assert.deepEqual([vazio.suficiente, vazio.falta, vazio.livre], [false, ["receitas", "despesas"], 0]);
  const soReceita = r({ transactions: [lanca("receita", 4000, "Salário")] });
  assert.deepEqual(soReceita.falta, ["despesas"]);
  assert.equal(planoDaMeta(soReceita, { alvo: 100000, guardado: 0, ate: "2027-06" }).estado, "sem-dados");
  assert.equal(planoDaReserva(soReceita).estado, "sem-essenciais");
  assert.equal(vereditoDaCompra(soReceita, { total: 100 }).veredito, null);
  assert.equal(proximoPasso(soReceita).passo, "sem-dados");
  assert.equal(planoDasDividas({ ...soReceita, ativas: [divida()] }).valor, 0);
});
test("categorias: essencial, cortável e as que ficam de fora das duas listas", () => {
  for (const nome of ["Moradia", "Alimentação", "Mercado", "Saúde", "Impostos"]) assert.ok(essencial(nome) && !cortavel(nome), nome);
  for (const nome of ["Lazer", "Assinaturas", "Compras", "Fast-food", "Delivery"]) assert.ok(cortavel(nome) && !essencial(nome), nome);
  for (const nome of ["Outras despesas", "Outro", "Barbeiro"]) assert.ok(!cortavel(nome) && !essencial(nome), nome);
});
test("cortes: fast-food de 320 para 200 libera 120; gasto pequeno e limite já aceito não voltam", () => {
  const [primeiro, segundo] = r().cortes;
  assert.deepEqual([primeiro.nome, primeiro.hoje, primeiro.sugerido, primeiro.libera], ["Fast-food", 32000, 20000, 12000]);
  assert.deepEqual([segundo.nome, segundo.sugerido], ["Lazer", 11000]);
  const aceito = r({ limits: [{ category: "Fast-food", limit: 200 }] });
  assert.deepEqual(aceito.cortes.map((c) => c.nome), ["Lazer"]);
  assert.equal(aceito.aceitos, 12000);
  assert.deepEqual(r({ transactions: [...mesModelo().slice(0, 2), lanca("despesa", 40, "Lazer")] }).cortes, []);
});
test("plano da meta: cabe, aperta com corte, não chega na data e pronta", () => {
  const cabe = planoDaMeta(r(), { alvo: 300000, guardado: 0, ate: "2027-07" });
  assert.deepEqual([cabe.estado, cabe.porMes, cabe.cortes.length, cabe.semCortar], ["cabe", 50000, 0, "2027-07"]);
  const aperta = planoDaMeta(r(), { alvo: 360000, guardado: 0, ate: "2027-07" });
  assert.deepEqual([aperta.estado, aperta.porMes, aperta.aperta, aperta.cortes.map((c) => c.nome), aperta.semCortar], ["aperta", 60000, 10000, ["Fast-food"], "2027-09"]);
  const longe = planoDaMeta(r(), { alvo: 1000000, guardado: 0, ate: "2027-03" });
  assert.deepEqual([longe.estado, longe.porMes, longe.ate], ["nao-chega", 69000, somaMeses("2027-01", 15)]);
  assert.equal(planoDaMeta(r(), { alvo: 1000, guardado: 1000, ate: "2027-03" }).estado, "pronta");
  assert.equal(planoDaMeta(r(), { alvo: 0, guardado: 1000, ate: "2027-03" }).estado, "sem-valor");
});
test("a mesma sobra nunca é prometida duas vezes", () => {
  const viagem = lanca("meta", 100, "Planejamento", today, { description: "Viagem", goalTarget: 3000, notes: textoDoPlano(40000, "2027-09") });
  const com = r({ transactions: [...mesModelo(), viagem] });
  assert.equal(com.livre, 10000);
  assert.equal(com.livrePara(viagem._id).livre, 50000, "replanejar a própria meta não disputa com ela mesma");
  assert.equal(planoDaReserva(com).porMes, 10000);
  assert.equal(vereditoDaCompra(com, { total: 200 * 12, parcelas: 12 }).veredito, "nao");
  const compra = r({ plans: [{ total: 1200, monthlyLimit: 300, createdAt: "2026-12-10" }, { total: 600, monthlyLimit: 300, createdAt: "2026-01-10" }] });
  assert.equal(compra.livre, 20000, "só a compra planejada ainda em andamento conta");
  const comDivida = r({ dividas: { debts: [divida()], userPayment: null } });
  assert.deepEqual([comDivida.livre, planoDaReserva(comDivida).estado, planoDaMeta(comDivida, { alvo: 1000, guardado: 0, ate: "2027-05" }).estado], [0, "dividas", "dividas"]);
  assert.equal(r({ dividas: { debts: [divida()], userPayment: 30000 } }).livre, 20000);
});
test("plano aceito fica escrito na meta e é lido de volta", () => {
  assert.equal(textoDoPlano(123456, "2027-12"), "Plano do mentor: guardar R$ 1.234,56 por mês até 12/2027.");
  assert.deepEqual(lerPlano(textoDoPlano(123456, "2027-12")), { porMes: 123456, ate: "2027-12" });
  assert.equal(lerPlano("anotação da pessoa"), null);
});
test("reserva: 6 meses de essenciais, etapas, prazo pela sobra e mais curto com cortes", () => {
  const reserva = lanca("meta", 3000, "Planejamento", today, { description: "Reserva de emergência" });
  assert.ok(ehReserva(reserva) && !ehReserva({ description: "Viagem" }));
  const p = planoDaReserva(r({ transactions: [...mesModelo(), reserva] }));
  assert.deepEqual([p.sugerido, p.guardado, p.falta, p.porMes, p.mesesSemCorte, p.mesesComCorte], [1800000, 300000, 1500000, 50000, 30, 22]);
  assert.deepEqual(p.etapas.map((e) => e.pct), [100, 33, 16]);
  assert.equal(p.etapa.meses, 3);
  const maior = planoDaReserva(r(), { porMes: 60000 });
  assert.deepEqual([maior.cortes.map((c) => c.nome), maior.excede], [["Fast-food"], 0]);
  assert.equal(planoDaReserva(r(), { porMes: 90000 }).excede, 21000);
  assert.equal(planoDaReserva(r(), { alvo: 900000 }).falta, 900000);
});
test("posso comprar: dá, dá mas aperta e agora não, com o plano de guardar", () => {
  const pede = (total, parcelas, extra) => vereditoDaCompra(r(extra), { total, parcelas, analise: analyzePurchase({ total, installments: parcelas, today, transactions: [], balance: 2000, reserve: 0 }) });
  const da = pede(2400, 12);
  assert.deepEqual([da.veredito, da.parcela, da.depois], ["da", 20000, 30000]);
  assert.equal(pede(3600, 12).veredito, "aperta");
  const nao = pede(7200, 12);
  assert.deepEqual([nao.veredito, nao.motivo, nao.passa], ["nao", "sobra", 10000]);
  assert.deepEqual(da.guardar, { porMes: 35000, meses: 7, ate: "2027-08", reserva: 15000 });
  assert.deepEqual([pede(1500, 1).veredito, pede(1500, 1).motivo], ["aperta", "saldo"]);
  const caixa = vereditoDaCompra(r(), { total: 200, parcelas: 1, analise: { freeAfterFirst: -50, cashBeforeIncome: 10, verdict: "risky" } });
  assert.deepEqual([caixa.veredito, caixa.motivo, caixa.faltaCaixa], ["nao", "caixa", 5000]);
  assert.equal(pede(2400, 12, { dividas: { debts: [divida()], userPayment: null } }).motivo, "dividas");
});
test("limites: avisa perto e acima, com o que resta até o fim do mês", () => {
  const avisos = avisosDeLimite(r({ limits: [{ category: "Fast-food", limit: 300 }, { category: "Lazer", limit: 200 }, { category: "Moradia", limit: 9000 }] }));
  assert.deepEqual(avisos.map((a) => [a.nome, a.pct, a.passou, a.resta, a.ultimoDia]), [["Fast-food", 107, 2000, 0, "31/01"], ["Lazer", 90, 0, 2000, "31/01"]]);
  assert.equal(avisos[0].dias, 22);
});
test("resumo: o próximo passo é dívida, depois reserva, depois metas", () => {
  assert.deepEqual(proximoPasso(r({ dividas: { debts: [divida()], userPayment: null } })), { passo: "dividas", valor: 50000, aceito: false });
  assert.deepEqual(proximoPasso(r()), { passo: "reserva", valor: 50000, aceito: false });
  const cheia = lanca("meta", 18000, "Planejamento", today, { description: "Reserva" });
  assert.deepEqual(proximoPasso(r({ transactions: [...mesModelo(), cheia] })), { passo: "metas", valor: 50000 });
  assert.equal(proximoPasso(r({ balance: -10 })).passo, "saldo");
  assert.equal(proximoPasso(r({ transactions: [lanca("receita", 100, "Salário"), lanca("despesa", 300, "Moradia")] })).passo, "sem-sobra");
});
test("vermelho só quando está no vermelho", () => {
  assert.equal(noVermelho({ balance: 0, dividas: null }), false);
  assert.equal(noVermelho({ balance: 10, dividas: { debts: [divida({ currentBalance: 0, status: "PAID" })] } }), false);
  assert.equal(noVermelho({ balance: -0.01 }), true);
  assert.equal(noVermelho({ balance: 500, dividas: { debts: [divida()] } }), true);
});
test("dívidas: ordem da mais cara para a menor e valor = sobra + cortes", () => {
  const debts = [divida({ name: "sem juros" }), divida({ name: "atrasada", isOverdue: true, currentBalance: 200000 }), divida({ name: "cartão", interestRateMonthly: 12 }), divida({ name: "banco", interestRateMonthly: 3 })];
  assert.deepEqual(ordemDasDividas(debts).map((d) => d.name), ["cartão", "banco", "atrasada", "sem juros"]);
  const p = planoDasDividas(r({ dividas: { debts, userPayment: null } }));
  assert.deepEqual([p.total, p.atrasadas, p.sobra, p.liberado, p.valor, p.estrategia], [500000, 1, 50000, 19000, 69000, "avalanche"]);
  assert.equal(p.meses, mesesDasDividas(debts, 69000));
});
test("dívidas: o prazo bate com a conta do servidor, e o valor pelo prazo é o menor possível", () => {
  const debts = [divida({ interestRateMonthly: 9.5, currentBalance: 350000, minimumPayment: 40000 }), divida({ interestRateMonthly: 2.1, currentBalance: 800000, minimumPayment: 25000 }), divida({ interestRateMonthly: 0, currentBalance: 90000, minimumPayment: 9000 })];
  for (const porMes of [30000, 60000, 80000, 120000, 500000]) assert.equal(mesesDasDividas(debts, porMes), simulate(debts, 0, "avalanche", today, { monthlyBudget: porMes }).monthsRemaining, String(porMes));
  const valor = valorParaQuitar(debts, 12);
  assert.ok(mesesDasDividas(debts, valor) <= 12 && mesesDasDividas(debts, valor - 1) > 12);
  assert.equal(mesesDasDividas([divida({ interestRateMonthly: 20 })], 15000), null, "juros maiores que o pagamento: sem previsão");
});
test("trava: o grátis não tem o mentor; Plus, Premium, administrador, teste vigente e cortesia têm", () => {
  const abre = (user) => !travado({ recursos: recursosDe(user, new Set(["dono@example.test"])) }, TELAS.Planejamento);
  const logo = new Date(Date.now() + 864e5);
  assert.equal(abre({ planCode: "FREE" }), false);
  assert.equal(abre({ planCode: "PREMIUM", accessStatus: "trial", trialEndsAt: new Date(0) }), false);
  for (const user of [{ planCode: "PLUS" }, { planCode: "PREMIUM" }, { planCode: "PLUS", accessOrigin: "COURTESY" }, { planCode: "FREE", accessStatus: "trial", trialEndsAt: logo }, { planCode: "FREE", role: "ADMIN", email: "dono@example.test", emailVerified: true }]) assert.equal(abre(user), true, JSON.stringify(user));
});
test("a educação aberta não traz número nem veredito de ninguém", () => {
  for (const [parte, licao] of Object.entries(EDUCACAO)) assert.ok(licao.titulo && licao.pontos.length >= 2 && !/R\$|Agora não/.test(JSON.stringify(licao)), parte);
});

test("saldo negativo sem dívida: a sobra vai para o saldo e não é prometida de novo à reserva nem à meta", () => {
  const transactions = [["receita", "Salário", 3000], ["despesa", "Moradia", 2000]].map(([type, category, amount]) => ({ type, category, amount, status: "pago", date: "2027-01-01" }));
  const r = retrato({ transactions, balance: -500, today: "2027-01-15" });
  assert.deepEqual(proximoPasso(r), { passo: "saldo", valor: 100000 });
  assert.equal(r.livre, 0);
  assert.equal(planoDaReserva(r).estado, "dividas");
  assert.equal(planoDaMeta(r, { alvo: 100000, guardado: 0, ate: "2027-12" }).estado, "dividas");
  assert.equal(vereditoDaCompra(r, { total: 100 }).motivo, "dividas");
});
