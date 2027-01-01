// Núcleo da fatura de cartão: contas puras, sem banco e sem relógio próprio.
// Este arquivo existe IGUAL em backend/src e em frontend/src (fatura-core.test.js confere): mude os dois juntos.
// Fatura nunca é gravada: sai das compras (cardId) e dos pagamentos. O "mês" da fatura (AAAA-MM) é o mês em que ela fecha.
const centavos = (valor) => Math.round(Number(valor || 0) * 100);
const emReais = (valor) => valor / 100;
const doisDigitos = (n) => String(n).padStart(2, "0");
export const somaMes = (mes, quantos) => {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + quantos;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}`;
};
// Dias 29 a 31 em mês curto: vale o último dia do mês.
const noMes = (mes, dia) => `${mes}-${doisDigitos(Math.min(dia, new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()))}`;

// Trocar o fechamento não mexe em fatura que já teve pagamento: cada ciclo vale de um mês em diante ("" = desde sempre).
function cicloDo(cartao, mes) {
  const ciclos = Array.isArray(cartao.ciclos) ? cartao.ciclos : [];
  let atual = null;
  for (const ciclo of ciclos) if (String(ciclo.desde || "") <= mes && (!atual || String(ciclo.desde || "") >= String(atual.desde || ""))) atual = ciclo;
  return atual || cartao;
}
export function trocarCiclo(cartao, { closingDay, dueDay }, ultimaComPagamento) {
  const desde = ultimaComPagamento ? somaMes(ultimaComPagamento, 1) : "";
  const antes = Array.isArray(cartao.ciclos) && cartao.ciclos.length ? cartao.ciclos : [{ desde: "", closingDay: cartao.closingDay, dueDay: cartao.dueDay }];
  return [...antes.filter((ciclo) => String(ciclo.desde || "") < desde).map((ciclo) => ({ desde: ciclo.desde || "", closingDay: ciclo.closingDay, dueDay: ciclo.dueDay })), { desde, closingDay, dueDay }];
}

export function datasDaFatura(cartao, mes) {
  const { closingDay, dueDay } = cicloDo(cartao, mes);
  return { mes, fecha: noMes(mes, closingDay), vence: noMes(dueDay > closingDay ? mes : somaMes(mes, 1), dueDay) };
}
// Compra até o dia do fechamento entra na fatura que fecha naquele mês; depois dele, na do mês seguinte.
export function mesDaFatura(cartao, data) {
  const mes = String(data).slice(0, 7);
  return String(data) <= datasDaFatura(cartao, mes).fecha ? mes : somaMes(mes, 1);
}

// Conta mensal de mês que ainda não chegou é só previsão: não soma na fatura nem ocupa limite. Parcela ocupa desde já, como no banco.
export const compraVale = (item, hoje) => item.status === "pago" || String(item.date) <= hoje || Number(item.installmentCount || 1) > 1;

// Cartão + lançamentos dele → todas as faturas, limite usado e disponível.
export function resumoDoCartao(cartao, lancamentos, hoje) {
  const atual = mesDaFatura(cartao, hoje);
  const porMes = new Map([[atual, { total: 0, pago: 0, previsto: 0, compras: 0 }]]);
  const linha = (mes) => { if (!porMes.has(mes)) porMes.set(mes, { total: 0, pago: 0, previsto: 0, compras: 0 }); return porMes.get(mes); };
  for (const item of lancamentos) {
    if (String(item.cardId || "") !== String(cartao._id)) continue;
    if (item.type === "pagamento_fatura") linha(item.cardInvoice).pago += centavos(item.amount);
    else if (item.type === "despesa") {
      const fatura = linha(mesDaFatura(cartao, item.date));
      if (compraVale(item, hoje)) { fatura.total += centavos(item.amount); fatura.compras += 1; } else fatura.previsto += centavos(item.amount);
    }
  }
  let usado = 0;
  const faturas = [...porMes].sort((a, b) => a[0].localeCompare(b[0])).map(([mes, valores]) => {
    const datas = datasDaFatura(cartao, mes), aberto = Math.max(0, valores.total - valores.pago);
    usado += aberto;
    const estado = valores.total > 0 && !aberto ? "paga" : mes > atual ? "futura" : mes === atual ? "aberta" : aberto ? (datas.vence < hoje ? "vencida" : "fechada") : "vazia";
    return { ...datas, total: emReais(valores.total), pago: emReais(valores.pago), aberto: emReais(aberto), aMais: emReais(Math.max(0, valores.pago - valores.total)), previsto: emReais(valores.previsto), compras: valores.compras, estado };
  });
  const limite = centavos(cartao.limit);
  return { atual, faturas, usado: emReais(usado), disponivel: emReais(Math.max(0, limite - usado)), estouro: emReais(limite ? Math.max(0, usado - limite) : 0) };
}

// Faturas com valor em aberto, como contas a pagar: alimentam vencimentos, avisos e o saldo livre. Não são lançamentos.
export const faturasAPagar = (cartoes = []) => cartoes.flatMap((cartao) => (cartao.faturas || []).filter((fatura) => fatura.aberto > 0)
  .map((fatura) => ({ _id: `fatura:${cartao._id}:${fatura.mes}`, type: "fatura", status: "pendente", description: `Fatura ${cartao.name}`, category: "Fatura de cartão", amount: fatura.aberto, date: fatura.vence, cardId: cartao._id, cardInvoice: fatura.mes })));

// ---------- cartão dito numa frase ----------
const simples = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const VAZIAS = new Set(["banco", "cartao", "credito", "de", "do", "da", "s", "a", "sa"]);
// Nome que também é loja só vale com a palavra "cartão": "gastei 30 no Carrefour" é a loja.
const LOJA = /\b(carrefour|bahia|magalu|magazine|renner|riachuelo|havan|marisa|atacadao|assai|extra|americanas|mercado|amazon|shopee|posto)\b/;
const apelidos = (cartao) => [...new Set([cartao.name, cartao.banco].map((nome) => simples(nome).split(" ").filter((p) => !VAZIAS.has(p)).join(" ")).filter((nome) => nome.length > 1))];

// Devolve { credito, cartoes, nome, palavras }: se a frase fala de cartão de crédito, quais cartões casam e o que tirar da descrição.
// "Cartão de débito", Pix, dinheiro e boleto nunca viram cartão de crédito.
export function cartaoNaFrase(frase, cartoes = []) {
  const t = ` ${simples(frase)} `;
  if (/\b(debito|pix|dinheiro|especie|boleto|transferencia|ted)\b/.test(t)) return { credito: false, cartoes: [], nome: "", palavras: [] };
  const falaCartao = /\b(cartao|credito)\b/.test(t);
  let achados = [], tamanho = 0, palavras = [];
  for (const cartao of cartoes) for (const nome of apelidos(cartao)) {
    const dito = falaCartao ? t.includes(` ${nome} `) : !LOJA.test(nome) && new RegExp(` (no|na|pelo|pela) (banco )?${nome} `).test(t);
    if (!dito || nome.length < tamanho) continue;
    if (nome.length > tamanho) { achados = []; tamanho = nome.length; palavras = nome.split(" "); }
    if (!achados.includes(cartao)) achados.push(cartao);
  }
  const pedido = achados.length ? "" : (/\b(?:cartao|credito)(?: de credito)? (?:do|da|no|na) (?:banco )?([a-z0-9]+)\b/.exec(t) || [])[1] || "";
  return { credito: falaCartao || achados.length > 0, cartoes: achados, nome: pedido, palavras: [...palavras, "cartao", "credito"] };
}

// ---------- segurança ----------
// Número completo de cartão (13 a 19 dígitos que passam na conta de verificação) nunca é aceito em texto nenhum.
export function temNumeroDeCartao(texto) {
  return ((typeof texto === "string" || typeof texto === "number" ? String(texto) : "").match(/\d(?:[ .-]?\d){12,18}/g) || []).some((trecho) => {
    const digitos = trecho.replace(/\D/g, "");
    let soma = 0;
    for (let i = 0; i < digitos.length; i += 1) { let d = Number(digitos[digitos.length - 1 - i]); if (i % 2) { d *= 2; if (d > 9) d -= 9; } soma += d; }
    return soma % 10 === 0;
  });
}
