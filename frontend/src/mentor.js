// Mentor do Planejamento: regras nossas, sem IA, sem rede e sem gravar nada. Tudo sai dos lançamentos, metas, limites e dívidas da pessoa.
// Por dentro as contas são em centavos. Sem dado suficiente, devolve o que falta em vez de um número.
import { isMealTransaction } from "./finance.js";
import { formatBRL } from "./brl.js";

const cents = (valor) => Math.round(Number(valor || 0) * 100);
export const reais = (valor) => valor / 100;
const soma = (lista) => lista.reduce((total, valor) => total + valor, 0);
const mesDe = (data) => String(data || "").slice(0, 7);
const simples = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const indice = (chave) => { const [ano, mes] = chave.split("-").map(Number); return ano * 12 + mes - 1; };
export const somaMeses = (chave, n) => { const i = indice(chave) + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`; };
export const distancia = (de, ate) => indice(ate) - indice(de);

// Essencial entra na conta da reserva; cortável é o que o mentor pode sugerir reduzir. O que não está em nenhuma das listas não é cortado nem chamado de essencial.
const ESSENCIAL = /^(moradia|casa|contas?|aluguel|condominio|agua|luz|energia|gas|internet|telefone|alimentacao|mercado|supermercado|feira|transporte|combustivel|saude|farmacia|educacao|escola|impostos?|familia|filhos|servicos?|pets?|seguros?)\b/;
const CORTAVEL = /^(lazer|assinaturas?|compras|presentes?|viagem|viagens|fast.?food|delivery|ifood|restaurantes?|lanches?|bar|bares|cinema|jogos?|streaming|beleza|roupas?|vestuario|hobby|hobbies|festas?|eletronicos)\b/;
export const essencial = (categoria) => ESSENCIAL.test(simples(categoria));
export const cortavel = (categoria) => CORTAVEL.test(simples(categoria));
export const ehReserva = (meta) => /\breserva\b|emergencia/.test(simples(meta?.description));

// O plano aceito fica escrito na própria meta (campo de observações, que já existe e vale em todos os aparelhos).
export const textoDoPlano = (porMes, ate) => `Plano do mentor: guardar ${formatBRL(reais(porMes)).replace(/\u00a0/g, " ")} por mês até ${ate.split("-").reverse().join("/")}.`;
export function lerPlano(notas) {
  const achado = /Plano do mentor: guardar R\$\s?([\d.]+,\d{2}) por mês até (\d{2})\/(\d{4})/.exec(String(notas || ""));
  return achado ? { porMes: cents(achado[1].replace(/\./g, "").replace(",", ".")), ate: `${achado[3]}-${achado[2]}` } : null;
}

// Um mês: o que entrou e o que saiu pela data do lançamento (compra no cartão conta no dia da compra). Dívida fica à parte.
function lerMeses(lancamentos, fora) {
  const meses = new Map();
  for (const item of lancamentos) {
    if (!["receita", "despesa"].includes(item.type) || isMealTransaction(item) || fora?.has(String(item._id))) continue;
    const chave = mesDe(item.date), valor = cents(item.amount);
    const mes = meses.get(chave) || { chave, receitas: 0, essenciais: 0, outros: 0, categorias: new Map() };
    if (item.type === "receita") mes.receitas += valor;
    else {
      const nome = item.category || "Outro";
      if (essencial(nome)) mes.essenciais += valor; else mes.outros += valor;
      mes.categorias.set(nome, (mes.categorias.get(nome) || 0) + valor);
    }
    meses.set(chave, mes);
  }
  return meses;
}
const VAZIO = { receitas: 0, essenciais: 0, outros: 0, categorias: new Map() };
const gastos = (mes) => mes.essenciais + mes.outros;
const completo = (mes) => mes.receitas > 0 && gastos(mes) > 0;

// Retrato que todas as partes do mentor usam, para a mesma sobra nunca aparecer com dois valores.
// dividas: resposta de /debt-plan (centavos). fora: ids de transferência entre contas próprias.
export function retrato({ transactions = [], limits = [], plans = [], dividas = null, balance = 0, free = 0, today, fora }) {
  const hoje = mesDe(today), meses = lerMeses(transactions, fora);
  const atual = meses.get(hoje) || VAZIO;
  const passados = [...meses.values()].filter((mes) => mes.chave < hoje && mes.chave >= somaMeses(hoje, -6) && completo(mes)).sort((a, b) => b.chave.localeCompare(a.chave)).slice(0, 3);
  const media = (campo) => Math.round(soma(passados.map(campo)) / passados.length);

  // Sobra segura = a menor entre a projetada do mês e a típica dos últimos meses fechados.
  const sobraMes = completo(atual) ? atual.receitas - gastos(atual) : null;
  const sobraTipica = passados.length ? media((mes) => mes.receitas - gastos(mes)) : null;
  const conhecidas = [sobraMes, sobraTipica].filter((valor) => valor !== null);
  const suficiente = conhecidas.length > 0;
  const sobra = suficiente ? Math.min(...conhecidas) : 0;
  const segura = Math.max(0, sobra);
  const falta = suficiente ? [] : [!atual.receitas && "receitas", !gastos(atual) && "despesas"].filter(Boolean);

  const limites = new Map(limits.map((item) => [item.category, cents(item.limit)]));
  const nomes = new Set((passados.length ? passados : [atual]).flatMap((mes) => [...mes.categorias.keys()]));
  const categorias = [...nomes].filter(cortavel).map((nome) => ({ nome, hoje: passados.length ? media((mes) => mes.categorias.get(nome) || 0) : atual.categorias.get(nome), limite: limites.get(nome) || 0 }));
  // Corte: cerca de um terço a menos, arredondado para baixo de 10 em 10. Gasto pequeno (menos de R$ 50) não compensa.
  const cortes = categorias.filter((item) => item.hoje >= 5000).map((item) => {
    const sugerido = Math.floor((item.hoje * 0.65) / 1000) * 1000;
    return { ...item, sugerido, libera: (item.limite ? Math.min(item.hoje, item.limite) : item.hoje) - sugerido };
  }).filter((item) => item.libera > 0).sort((a, b) => b.libera - a.libera);
  const aceitos = soma(categorias.map((item) => (item.limite ? Math.max(0, item.hoje - item.limite) : 0)));

  const metas = transactions.filter((item) => item.type === "meta" && item.status === "pago");
  const comPlano = metas.map((meta) => ({ id: String(meta._id), plano: lerPlano(meta.notes), falta: cents(meta.goalTarget) - cents(meta.amount) })).filter((meta) => meta.plano && meta.falta > 0);
  const compras = plans.filter((plano) => Number(plano.monthlyLimit) > 0 && somaMeses(mesDe(plano.createdAt) || hoje, Math.ceil(plano.total / plano.monthlyLimit)) > hoje);
  const ativas = (dividas?.debts || []).filter((divida) => divida.currentBalance > 0);
  const aceitoDividas = ativas.length && dividas.userPayment != null ? dividas.userPayment : null;
  // Saldo negativo sem dívida cadastrada também vem na frente: a sobra tira o saldo do vermelho antes de ir para reserva ou meta.
  const dividasNaFrente = ativas.length > 0 ? aceitoDividas === null : cents(balance) < 0;

  // Quanto da sobra ainda não foi prometido. `menos` é a meta que está sendo replanejada (o plano dela não disputa com ela mesma).
  function livrePara(menos) {
    if (!suficiente || dividasNaFrente) return { livre: 0, aceitos: 0, cortes: [], prometido: 0 };
    const prometido = (aceitoDividas || 0) + soma(comPlano.filter((meta) => meta.id !== String(menos)).map((meta) => Math.min(meta.plano.porMes, meta.falta))) + soma(compras.map((plano) => cents(plano.monthlyLimit)));
    return { livre: Math.max(0, segura - Math.max(0, prometido - aceitos)), aceitos: Math.max(0, aceitos - prometido), cortes, prometido };
  }
  const baseEssenciais = passados.length && media((mes) => mes.essenciais) > 0 ? media((mes) => mes.essenciais) : atual.essenciais;
  return {
    hoje, today, suficiente, falta, sobra, segura, sobraMes, sobraTipica, mesesUsados: passados.length, atual: { receitas: atual.receitas, essenciais: atual.essenciais, outros: atual.outros },
    essenciais: baseEssenciais, cortes, aceitos, metas, ativas, dividasNaFrente, aceitoDividas, livrePara, livre: livrePara().livre, limites, categoriasDoMes: atual.categorias,
    saldo: cents(balance), saldoLivre: cents(free), vermelho: noVermelho({ balance, dividas }),
  };
}

// Só é vermelho com saldo negativo ou dívida ativa cadastrada.
export const noVermelho = ({ balance = 0, dividas = null }) => cents(balance) < 0 || Boolean(dividas?.debts?.some((divida) => divida.currentBalance > 0));

// Os maiores cortes primeiro, só até cobrir o que falta.
export function escolherCortes(cortes, precisa) {
  const usados = [];
  let liberado = 0;
  for (const corte of cortes) { if (liberado >= precisa) break; usados.push(corte); liberado += corte.libera; }
  return { usados, liberado };
}
const mesesPara = (falta, porMes) => (porMes > 0 ? Math.ceil(falta / porMes) : null);

// Meta com data: quanto por mês, se cabe, se aperta quanto e onde cortar. Se nem com cortes dá, propõe a data possível.
export function planoDaMeta(r, { id, alvo, guardado, ate }) {
  const falta = Math.max(0, alvo - guardado);
  if (!alvo) return { estado: "sem-valor" };
  if (!falta) return { estado: "pronta" };
  if (!r.suficiente) return { estado: "sem-dados", falta };
  if (r.dividasNaFrente) return { estado: "dividas", falta };
  const { livre, aceitos, cortes } = r.livrePara(id), disponivel = livre + aceitos;
  const meses = Math.max(1, distancia(r.hoje, ate)), precisa = Math.ceil(falta / meses);
  const semCortar = mesesPara(falta, disponivel);
  const comum = { falta, meses, precisa, livre, aceitos, disponivel, semCortar: semCortar && somaMeses(r.hoje, semCortar) };
  if (precisa <= disponivel) return { ...comum, estado: "cabe", porMes: precisa, ate, cortes: [], resta: disponivel - precisa };
  const { usados, liberado } = escolherCortes(cortes, precisa - disponivel);
  if (disponivel + liberado >= precisa) return { ...comum, estado: "aperta", porMes: precisa, ate, cortes: usados, aperta: precisa - disponivel, liberado, resta: disponivel + liberado - precisa };
  const porMes = disponivel + liberado, possivel = mesesPara(falta, porMes);
  return { ...comum, estado: porMes ? "nao-chega" : "sem-sobra", porMes, ate: possivel && somaMeses(r.hoje, possivel), cortes: usados, aperta: precisa - disponivel, liberado, resta: 0 };
}

// Reserva: essenciais de 6 meses (referência para renda estável), em etapas de 1, 3 e 6.
export function planoDaReserva(r, { alvo, porMes } = {}) {
  const reservas = r.metas.filter(ehReserva), guardado = soma(reservas.map((meta) => cents(meta.amount)));
  const meta = reservas[0] || null;
  if (!r.essenciais) return { estado: "sem-essenciais", guardado, meta };
  const sugerido = r.essenciais * 6, total = alvo > 0 ? alvo : sugerido, falta = Math.max(0, total - guardado);
  const etapas = [1, 3, 6].map((n) => ({ meses: n, valor: r.essenciais * n, pct: Math.min(100, Math.floor((guardado / (r.essenciais * n)) * 100)) }));
  const comum = { essenciais: r.essenciais, sugerido, alvo: total, guardado, falta, etapas, etapa: etapas.find((item) => item.pct < 100) || null, meta };
  if (!falta) return { ...comum, estado: "pronta" };
  if (!r.suficiente) return { ...comum, estado: "sem-dados" };
  if (r.dividasNaFrente) return { ...comum, estado: "dividas" };
  const { livre, aceitos, cortes } = r.livrePara(meta?._id), disponivel = livre + aceitos, liberavel = soma(cortes.map((corte) => corte.libera));
  const mensal = Math.min(porMes > 0 ? porMes : disponivel || liberavel, falta);
  const { usados, liberado } = escolherCortes(cortes, mensal - disponivel);
  const meses = mesesPara(falta, mensal);
  return {
    ...comum, estado: mensal ? "plano" : "sem-sobra", livre, disponivel, porMes: mensal, meses, ate: meses && somaMeses(r.hoje, meses),
    cortes: usados, excede: Math.max(0, mensal - disponivel - liberado),
    mesesSemCorte: mesesPara(falta, disponivel), mesesComCorte: liberavel ? mesesPara(falta, disponivel + liberavel) : null, liberavel,
  };
}

// "Posso comprar?": a parcela contra a sobra que ninguém prometeu ainda. `analise` é a checagem de caixa que já existia (purchase-check.js).
export function vereditoDaCompra(r, { total, parcelas = 1, analise }) {
  const preco = cents(total), parcela = Math.ceil(preco / parcelas);
  if (preco <= 0) return null;
  if (!r.suficiente) return { veredito: null, parcela };
  const { livre } = r, cabe = parcela <= livre;
  const caixa = analise ? Math.min(analise.freeAfterFirst, analise.cashBeforeIncome) : 0;
  const doSaldo = !cabe && parcelas === 1 && !r.ativas.length && preco <= r.saldoLivre; // à vista com dinheiro que já está livre no saldo
  let veredito = "da", motivo = "folga";
  if (!cabe && !doSaldo) { veredito = "nao"; motivo = r.dividasNaFrente ? "dividas" : "sobra"; }
  else if (caixa < 0) { veredito = "nao"; motivo = "caixa"; }
  else if (doSaldo) { veredito = "aperta"; motivo = "saldo"; }
  else if (parcela * 2 > livre) { veredito = "aperta"; motivo = "metade"; }
  else if (analise?.verdict === "tight" && analise.historyMonths > 0) { veredito = "aperta"; motivo = "meses"; } // sem mês fechado não há projeção dos próximos
  // Guardar antes: 70% da sobra livre para a compra, o resto continua indo para a reserva.
  const passo = livre >= 10000 ? 1000 : 100, cota = Math.min(preco, Math.floor((livre * 0.7) / passo) * passo);
  const meses = mesesPara(preco, cota);
  return { veredito, motivo, parcela, livre, depois: Math.max(0, livre - parcela), passa: Math.max(0, parcela - livre), faltaCaixa: Math.max(0, -cents(caixa)), guardar: cota > 0 ? { porMes: cota, meses, ate: somaMeses(r.hoje, meses), reserva: livre - cota } : null };
}

// Categoria com limite perto (80%) ou acima: quanto passou ou quanto ainda cabe até o fim do mês.
export function avisosDeLimite(r) {
  const [ano, mes] = r.hoje.split("-").map(Number), ultimo = new Date(ano, mes, 0).getDate(), dias = ultimo - Number(r.today.slice(8, 10)) + 1;
  return [...r.limites].map(([nome, limite]) => { const gasto = r.categoriasDoMes.get(nome) || 0; return { nome, limite, gasto, pct: Math.round((gasto / limite) * 100), passou: Math.max(0, gasto - limite), resta: Math.max(0, limite - gasto), dias, ultimoDia: `${String(ultimo).padStart(2, "0")}/${String(mes).padStart(2, "0")}` }; })
    .filter((item) => item.pct >= 80).sort((a, b) => b.pct - a.pct);
}

// O próximo passo usa a sobra uma vez só: dívida, se houver; senão reserva; senão metas.
export function proximoPasso(r) {
  if (!r.suficiente) return { passo: "sem-dados" };
  if (r.ativas.length) return { passo: "dividas", valor: r.aceitoDividas ?? r.segura, aceito: r.aceitoDividas !== null };
  if (r.saldo < 0) return { passo: "saldo", valor: r.segura };
  if (!r.segura) return { passo: "sem-sobra", valor: -r.sobra };
  const reserva = planoDaReserva(r), aceito = lerPlano(reserva.meta?.notes);
  if (reserva.estado !== "pronta" && aceito) return { passo: "reserva", valor: Math.min(aceito.porMes, reserva.falta || aceito.porMes), aceito: true };
  if (!r.livre) return { passo: "prometida", valor: r.segura };
  if (reserva.estado !== "pronta") return { passo: "reserva", valor: Math.min(r.livre, reserva.falta || r.livre), aceito: false };
  return { passo: "metas", valor: r.livre };
}

// ===== Dívidas (valores já em centavos, como o servidor devolve) =====
// Da mais cara para a menor: juros maiores, depois as atrasadas, depois o saldo menor.
export const ordemDasDividas = (dividas) => dividas.filter((divida) => divida.currentBalance > 0).sort((a, b) => (b.interestRateMonthly ?? -1) - (a.interestRateMonthly ?? -1) || Number(Boolean(b.isOverdue)) - Number(Boolean(a.isOverdue)) || a.currentBalance - b.currentBalance);
// Mesma conta do servidor (debt-engine.js, conferida em teste): juros sobre o saldo, parcelas mínimas e o que sobrar na primeira da fila.
export function mesesDasDividas(dividas, porMes) {
  const fila = ordemDasDividas(dividas).map((divida) => ({ saldo: divida.currentBalance, minimo: divida.minimumPayment || 0, juros: (divida.interestRateMonthly || 0) / 100 }));
  for (let mes = 1; mes <= 600 && porMes > 0; mes += 1) {
    const ativas = fila.filter((divida) => divida.saldo > 0), antes = soma(ativas.map((divida) => divida.saldo));
    for (const divida of ativas) divida.saldo += Math.round(divida.saldo * divida.juros);
    const minimos = ativas.map((divida) => Math.min(divida.minimo, divida.saldo)), total = soma(minimos);
    let resta = porMes;
    ativas.forEach((divida, i) => { const paga = Math.min(resta, total > porMes ? Math.floor((minimos[i] * porMes) / total) : minimos[i]); divida.saldo -= paga; resta -= paga; });
    for (const divida of ativas) { const paga = Math.min(resta, divida.saldo); divida.saldo -= paga; resta -= paga; }
    if (ativas.every((divida) => divida.saldo <= 0)) return mes;
    if (soma(ativas.map((divida) => divida.saldo)) >= antes) return null; // os juros comem o pagamento
  }
  return null;
}
// Menor valor por mês que quita no prazo pedido.
export function valorParaQuitar(dividas, meses) {
  let baixo = 1, alto = soma(ordemDasDividas(dividas).map((divida) => Math.ceil(divida.currentBalance * (1 + (divida.interestRateMonthly || 0) / 100)))) + 1;
  while (baixo < alto) { const meio = Math.floor((baixo + alto) / 2), da = mesesDasDividas(dividas, meio); if (da !== null && da <= meses) alto = meio; else baixo = meio + 1; }
  return alto;
}
export function planoDasDividas(r, porMes) {
  const fila = ordemDasDividas(r.ativas), total = soma(fila.map((divida) => divida.currentBalance)), minimos = soma(fila.map((divida) => Math.min(divida.minimumPayment || 0, divida.currentBalance)));
  const liberavel = soma(r.cortes.map((corte) => corte.libera)), disponivel = r.segura + r.aceitos, teto = fila.length ? valorParaQuitar(fila, 1) : Math.max(0, -r.saldo);
  const sugerido = r.suficiente ? Math.min(teto, disponivel + liberavel) : 0, valor = porMes > 0 ? porMes : sugerido;
  const { usados, liberado } = escolherCortes(r.cortes, valor - disponivel);
  const meses = !valor ? null : fila.length ? mesesDasDividas(fila, valor) : mesesPara(teto, valor);
  return { fila, total, atrasadas: fila.filter((divida) => divida.isOverdue).length, minimos, sobra: disponivel, cortes: usados, liberado, sugerido, valor, meses, ate: meses && somaMeses(r.hoje, meses - 1), excede: r.suficiente ? Math.max(0, valor - disponivel - liberado) : 0, abaixoDosMinimos: valor > 0 && valor < minimos, semJuros: fila.filter((divida) => divida.interestRateMonthly == null).length, estrategia: fila.some((divida) => divida.interestRateMonthly > 0) ? "avalanche" : "recommended" };
}
