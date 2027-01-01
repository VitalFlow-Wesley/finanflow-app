// Agente de regras do FinanFlow: entende frases curtas SEM IA externa e SEM custo.
// Puro (sem banco, sem rede): recebe o texto e devolve o que entendeu. Nada é salvo aqui;
// quem salva é a rota, só depois da confirmação da pessoa. Nunca inventa valor nem categoria.
import { cartaoNaFrase } from "./fatura-core.js";
export const norm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const CATEGORIAS_DESPESA = ["Alimentação", "Mercado", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Assinaturas", "Compras", "Serviços", "Impostos", "Pets", "Família", "Outras despesas"];
export const CATEGORIAS_RECEITA = ["Salário", "Renda extra", "Benefícios", "Investimentos", "Reembolso", "Presente", "Outras receitas"];

// Palavra-chave -> categoria. Alimentação = comida do dia a dia; Mercado só para compra grande.
const REGRAS = [
  ["Alimentação", ["padaria", "pao", "paes", "lanche", "restaurante", "almoco", "janta", "jantar", "cafe", "cafeteria", "pizza", "pizzaria", "hamburguer", "sorvete", "ifood", "lanchonete", "marmita", "sobremesa", "salgado", "acai"]],
  ["Mercado", ["mercado", "supermercado", "hipermercado", "atacado", "atacadao", "feira", "acougue", "compra do mes", "compras do mes", "hortifruti", "fruta", "verdura", "legume", "legumes", "carne"]],
  ["Saúde", ["farmacia", "remedio", "remedios", "medico", "consulta", "dentista", "exame", "hospital", "plano de saude", "drogaria"]],
  ["Transporte", ["combustivel", "gasolina", "etanol", "diesel", "posto", "uber", "taxi", "onibus", "metro", "estacionamento", "pedagio", "oficina", "mecanico", "99"]],
  ["Moradia", ["aluguel", "condominio", "luz", "energia", "agua", "internet", "gas de cozinha", "iptu"]],
  ["Educação", ["escola", "faculdade", "curso", "mensalidade", "livro", "livraria"]],
  ["Lazer", ["cinema", "show", "viagem", "bar", "balada", "teatro", "parque", "jogo"]],
  ["Assinaturas", ["netflix", "spotify", "assinatura", "disney", "youtube premium", "prime", "streaming", "globoplay", "hbo", "deezer"]],
  ["Pets", ["pet", "veterinario", "racao"]],
  ["Compras", ["roupa", "roupas", "sapato", "tenis", "shopping", "loja", "camiseta", "camisa", "calca", "vestido", "blusa", "bermuda", "jaqueta"]],
  ["Serviços", ["salao", "barbeiro", "lavanderia", "encanador", "eletricista", "pedreiro", "conserto"]],
  ["Salário", ["salario", "pagamento da empresa", "holerite"]],
  ["Renda extra", ["freela", "freelance", "bico", "extra"]],
  ["Reembolso", ["reembolso", "estorno"]],
  ["Investimentos", ["rendimento", "dividendo", "dividendos"]]
];
const sentence = (words) => words.map((w) => w.trim()).filter(Boolean);
export function categorizar(texto) {
  const t = ` ${norm(String(texto || "").normalize("NFC").replace(/carnê/gi, "carnet")).replace(/[^a-z0-9 ]/g, " ")} `; // carnê não é carne
  for (const [categoria, palavras] of REGRAS) {
    if (palavras.some((p) => t.includes(` ${p} `) || t.includes(` ${p}s `))) return categoria;
  }
  return null;
}
export function categoriaPorNome(texto) {
  const t = norm(texto).trim();
  return [...CATEGORIAS_DESPESA, ...CATEGORIAS_RECEITA].find((c) => norm(c) === t) || null;
}

// Débito vem antes: "cartão de débito" também tem a palavra "cartão".
export const FORMAS = [["Cartão de débito", ["debito", "cartao de debito"]], ["Cartão de crédito", ["credito", "cartao de credito", "no cartao", "cartao"]], ["Pix", ["pix"]], ["Dinheiro", ["dinheiro", "especie"]], ["Boleto", ["boleto"]]];
const UNID = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const ehNumeroPalavra = (w) => w in UNID || w === "mil";

const reais = (v) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const centavos = (v) => Math.round(v * 100) / 100;
const LIGACAO = /^(de|do|da|dos|das|no|na|nos|nas|em|com)$/;
const UNIDADE = /^(horas?|hs?|min|minutos|dias?|mes|meses|anos?|km|kg|g|litros?|l|parcelas?|x|vez|vezes|%)$/;

// Número por extenso a partir da posição i, em ordem decrescente ("cento e vinte e três"); "trinta e oito e cinquenta" para no 38.
function numeroPorExtenso(n, i) {
  let total = 0, atual = 0, teto = Infinity, fim = -1, k = i;
  while (k < n.length) {
    const w = n[k];
    if (w === "mil" && teto !== -1) { total += (atual || 1) * 1000; atual = 0; teto = -1; }
    else if (w in UNID && (teto === -1 || UNID[w] < teto)) { const v = UNID[w]; atual += v; teto = v >= 100 ? 100 : v >= 20 ? 10 : 0; }
    else break;
    fim = k;
    k += n[k + 1] === "e" ? 2 : 1;
  }
  return fim < 0 ? null : { valor: total + atual, fim };
}

// Todos os números que podem ser dinheiro, na ordem da frase. marcado = tem R$, reais ou centavos;
// contagem = quantidade de coisas ("um lanche", "2 pizzas"), que nunca vira preço.
function acharNumeros(texto) {
  const partes = String(texto).split(/\s+/).filter(Boolean);
  const n = partes.map((p) => norm(p).replace(/[.,;:!?]+$/g, ""));
  const achados = [];
  for (let i = 0; i < n.length; i += 1) {
    const cifrao = n[i].startsWith("r$");
    const ini = n[i] === "r$" ? i + 1 : i;
    const alvo = (n[ini] || "").replace(/^r\$/, "");
    const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(alvo) || /^(\d+)\.(\d{1,2})$/.exec(alvo);
    const extenso = m ? null : numeroPorExtenso(n, ini);
    if (!m && !extenso) continue;
    let valor = m ? Number(m[1].replace(/\./g, "")) + (m[2] ? Number(m[2].padEnd(2, "0")) / 100 : 0) : extenso.valor;
    let fim = m ? ini : extenso.fim, marcado = cifrao || Boolean(m?.[2]), par = null;
    const antes = n[i - 1] || "";
    const moeda = () => /^(reais|real|contos?)$/.test(n[fim + 1] || "");
    const comReais = moeda();
    if (comReais) { fim += 1; marcado = true; }
    // Centavos falados: "38 e 50", "trinta e oito e cinquenta", "20 reais e 50 centavos".
    // Sem a palavra "centavos", par guarda os dois números: "15 e 22" também pode ser 15 + 22.
    if (!m?.[2] && antes !== "dia" && n[fim + 1] === "e") {
      const c = /^\d{2}$/.test(n[fim + 2] || "") ? { valor: Number(n[fim + 2]), fim: fim + 2 } : numeroPorExtenso(n, fim + 2);
      const dizCentavos = c && n[c.fim + 1] === "centavos";
      if (c && c.valor >= (dizCentavos ? 1 : 10) && c.valor < 100 && (!comReais || dizCentavos)) {
        if (!dizCentavos) par = [valor, c.valor];
        valor += c.valor / 100; fim = c.fim + (dizCentavos ? 1 : 0); marcado = true;
        if (moeda()) fim += 1;
      }
    }
    const depois = n[fim + 1] || "";
    const usados = []; for (let k = i; k <= fim; k += 1) usados.push(k);
    i = fim;
    if (valor <= 0 || antes === "dia" || antes === "as" || (!marcado && UNIDADE.test(depois) && !(depois === "dia" && /^\d{1,2}$/.test(n[fim + 2] || "")))) continue;
    if (alvo === "99" && !marcado && /^(no|na|pelo|pela)$/.test(antes)) continue; // o aplicativo 99
    if (antes === "por" && (!depois || PALAVRAS_VAZIAS.has(depois))) marcado = true;
    const contagem = !marcado && Number.isInteger(valor) && valor <= 20
      && ((!m && valor === 1 && n.length > 1) || (/[a-z]s$/.test(depois) && !PALAVRAS_VAZIAS.has(depois)));
    achados.push({ valor: centavos(valor), usados, marcado, contagem, antes, depois, par });
  }
  return { achados, partes, n };
}

// Para quando só cabe um valor (resposta a "qual foi o total?"): aqui "38 e 50" é sempre centavo.
// Primeiro valor da frase: "45", "45,90", "R$ 1.234,56", "38 e 50", "quarenta e cinco reais". Devolve { valor, usados } ou null.
export function acharValor(texto) {
  const v = acharNumeros(texto).achados.find((a) => !a.contagem);
  return v ? { valor: v.valor, usados: v.usados } : null;
}

// Valor de um lançamento. Soma ("15 de pão e mais 22 de café") e multiplica ("duas de 45 cada") só quando a frase diz isso;
// com mais de um valor possível devolve valor null e a lista, para perguntar. Sem valor nenhum: null.
export function lerValor(texto) {
  const { achados, partes, n } = acharNumeros(texto);
  const valores = achados.filter((a) => !a.contagem);
  if (!valores.length) return null;
  const todos = valores.flatMap((v) => v.usados);
  // "15 e 22": centavos ou dois valores? Não escolhe, pergunta.
  if (valores.some((v) => v.par)) return { valor: null, valores: valores.flatMap((v) => v.par || [v.valor]), usados: todos, ...(valores.length === 1 ? { centavos: true } : {}) };
  const cada = n.indexOf("cada");
  if (cada >= 0) {
    const preco = valores.filter((v) => v.usados.at(-1) < cada).at(-1);
    const outros = achados.filter((a) => a !== preco && !(a.contagem && a.valor === 1));
    const [q] = outros;
    if (preco && outros.length === 1 && !q.marcado && Number.isInteger(q.valor) && q.valor > 1 && q.valor <= 100) {
      return { valor: centavos(q.valor * preco.valor), usados: preco.usados, conta: `${q.valor} × ${reais(preco.valor)}` };
    }
    return { valor: null, valores: valores.map((v) => v.valor), usados: todos, cada: true };
  }
  if (valores.length === 1) return { valor: valores[0].valor, usados: valores[0].usados };
  const somados = valores.slice(1).every((v, i) => /^(mais|\+)$/.test(v.antes) || ((v.antes === "e" || /,$/.test(partes[v.usados[0] - 1])) && LIGACAO.test(v.depois) && LIGACAO.test(valores[i].depois)));
  if (somados) {
    const trechos = valores.map((v, i) => partes.slice(v.usados.at(-1) + 1, valores[i + 1]?.usados[0] ?? partes.length).join(" "));
    return { valor: centavos(valores.reduce((s, v) => s + v.valor, 0)), usados: todos, conta: valores.map((v) => reais(v.valor)).join(" + "), partes: valores.map((v) => v.valor), trechos };
  }
  const marcados = valores.filter((v) => v.marcado);
  const colados = valores.some((v, i) => i > 0 && v.antes === "e" && v.usados[0] === valores[i - 1].usados.at(-1) + 2); // "15 reais e 22"
  if (marcados.length === 1 && !colados) return { valor: marcados[0].valor, usados: marcados[0].usados };
  return { valor: null, valores: valores.map((v) => v.valor), usados: todos };
}

const dataIso = (d) => d.toISOString().slice(0, 10);
const somaDias = (iso, dias) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return dataIso(d); };
const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const diaDaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
// Dia da semana dito como data. "Segunda parcela" e "quinta vez" são ordem, não data.
function acharDiaSemana(t) {
  const re = /\b((?:(?:n[ao]|n?ess[ae]|n?est[ae]|ultim[ao]|proxim[ao]) )*)(domingo|segunda|terca|quarta|quinta|sexta|sabado)([ -]feira)?( passad[ao]| que vem)?\b(?! (?:parcela|prestacao|mensalidade|via|vez|mao|rodada|loja|compra)\b)/g;
  for (const m of t.matchAll(re)) {
    const antes = t.slice(0, m.index), depois = t.slice(m.index + m[0].length);
    const claro = m[1] || m[3] || m[4] || /^(sabado|domingo)$/.test(m[2]) || /(^|\b(ate|para|pra) (a |o )?)$/.test(antes) || /^[\s.,!?]*$/.test(depois);
    if (claro) return { dia: SEMANA.indexOf(m[2]), inicio: m.index, fim: m.index + m[0].length };
  }
  return null;
}
const semDiaSemana = (texto) => { const d = acharDiaSemana(norm(texto)); return d ? `${texto.slice(0, d.inicio)} ${texto.slice(d.fim)}`.replace(/\s+/g, " ").trim() : texto; };

// passado = gasto ou recebimento que já aconteceu ("no dia 5" é o último dia 5). Sem ele (contas e lembretes), é o próximo.
export function acharData(texto, hoje, { passado = false } = {}) {
  const t = norm(texto);
  if (/\banteontem\b/.test(t)) return { data: somaDias(hoje, -2), explicita: true };
  if (/\bontem\b/.test(t)) return { data: somaDias(hoje, -1), explicita: true };
  // Em gasto já feito, "amanhã" e "que vem" falam de outra coisa ("pizza pro jantar de amanhã"), não do dia do gasto.
  if (!passado && /\bamanha\b/.test(t)) return { data: somaDias(hoje, /\bdepois de amanha\b/.test(t) ? 2 : 1), explicita: true };
  if (/\bhoje\b/.test(t)) return { data: hoje, explicita: true };
  const dia = /\bdia (\d{1,2})\b/.exec(t);
  if (dia) {
    const d = Number(dia[1]);
    if (d >= 1 && d <= 31) {
      let [a, m] = hoje.split("-").map(Number);
      const monta = () => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const existe = (iso) => { const x = new Date(`${iso}T12:00:00Z`); return !Number.isNaN(x.getTime()) && dataIso(x) === iso; };
      if (passado) {
        while (monta() > hoje || !existe(monta())) { m -= 1; if (m < 1) { m = 12; a -= 1; } }
        return { data: monta(), explicita: true };
      }
      if (monta() < hoje || /\bmes que vem\b|\bproximo mes\b/.test(t)) { m += 1; if (m > 12) { m = 1; a += 1; } }
      if (existe(monta())) return { data: monta(), explicita: true };
    }
  }
  const semana = acharDiaSemana(t);
  const queVem = /\bque vem\b|\bproxim[ao]\b/.test(t);
  if (semana && !(passado && queVem)) {
    const atual = diaDaSemana(hoje);
    if (!passado && /\bsemana que vem\b|\bproxima semana\b/.test(t)) return { data: somaDias(hoje, 7 - (atual + 6) % 7 + (semana.dia + 6) % 7), explicita: true };
    return { data: somaDias(hoje, passado ? -((atual - semana.dia + 7) % 7 || 7) : (semana.dia - atual + 7) % 7 || (queVem ? 7 : 0)), explicita: true };
  }
  return { data: hoje, explicita: false };
}

// Período de uma consulta de gasto. null = o mês atual. A semana vai de segunda a domingo.
function acharPeriodo(t, hoje) {
  const segunda = somaDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
  if (/\bsemana passada\b/.test(t)) return { de: somaDias(segunda, -7), ate: somaDias(segunda, -1) };
  if (/\b(n?ess[ae]|n?est[ae]|na|da) semana\b/.test(t)) return { de: segunda, ate: hoje };
  if (/\bmes passado\b/.test(t)) { const ate = somaDias(`${hoje.slice(0, 8)}01`, -1); return { de: `${ate.slice(0, 8)}01`, ate }; }
  const { data, explicita } = acharData(t, hoje, { passado: true });
  return explicita ? { de: data, ate: data } : null;
}
const semPeriodo = (t) => semDiaSemana(t).replace(/\b(?:(?:n[ao]|d[ao]|n?ess[ae]|n?est[ae]) )?(?:semana passada|semana|mes passado|anteontem|ontem|hoje|dia \d{1,2})\b/g, " ").replace(/\s+([?.!])/g, "$1").replace(/\s+/g, " ").trim();

// "em 3x", "em dez vezes", "12x de 150", "parcelado": compra parcelada. "Segunda parcela" ou "fui 3 vezes" não são.
export const ehParcelado = (texto) => /\b(em|por) (\d{1,2}|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|dezoito|vinte e quatro) ?(x|vezes|parcelas)\b|\b\d{1,2} ?(x|parcelas) de\b|\bparcel(ei|ado|ada|amos)\b/.test(norm(texto));

export const COMANDOS = [
  "Lançar: “gastei 25 na padaria no débito”, “recebi 1500 de salário”",
  "Consultar: “quanto gastei com alimentação este mês”, “qual meu saldo”, “o que vence esta semana”, “quanto falta pra meta viagem”",
  "Cartão: “gastei 30 no cartão do Nubank”, “quanto está a fatura do Nubank?”, “quanto falta do limite?”",
  "Lembrete: “me lembra de pagar a luz de 120 reais dia 10”, “amanhã vence o boleto de 340 do condomínio”",
  "Corrigir: “corrige a categoria do último para Saúde”",
  "Apagar: “apaga o último lançamento” (vai para a lixeira)"
];

const PALAVRAS_VAZIAS = new Set(["gastei", "gasto", "paguei", "comprei", "recebi", "ganhei", "no", "na", "nos", "nas", "em", "de", "do", "da", "um", "uma", "uns", "pra", "para", "com", "reais", "real", "r$", "hoje", "ontem", "anteontem", "amanha", "dia", "e", "o", "a", "foi", "me", "lembra", "lembre", "lembrete", "pagar", "paguei", "despesa", "receita", "valor", "pelo", "pela", "por", "num", "numa", "as", "os", "pro", "pros", "ate", "mais", "cada", "conto", "contos", "torrei", "deixei", "fiz", "mandei", "vendi", "pagaram", "pagou",
  "que", "eu", "meu", "minha", "meus", "minhas", "ja", "ainda", "agora", "agorinha", "depois", "daqui", "vem", "proximo", "proxima", "tinha", "emprestado", "devolveu", "devolveram", "deu", "deram", "fui", "fomos", "assinei", "veio", "vieram", "entrou", "caiu", "saiu",
  "vou", "vamos", "vai", "vao", "ter", "tem", "tenho", "temos", "preciso", "devo", "receber", "comprar", "gastar", "pago", "paga", "pagam", "recebo", "compro", "cai", "cair", "entra", "entrar", "vence", "vencem", "vencer", "vencimento"]);
function descricao(texto, usadosValor, formaTokens) {
  const partes = String(texto).split(/\s+/).filter(Boolean);
  const fora = new Set(usadosValor);
  const lim = partes.filter((p, i) => {
    if (fora.has(i)) return false;
    const w = norm(p).replace(/[^a-z0-9$]/g, "");
    if (/^(mes|semana)$/.test(w) && (norm(partes[i + 1]) === "que" || /^proxim[ao]$/.test(norm(partes[i - 1])))) return false; // "mês que vem"
    if (!w || PALAVRAS_VAZIAS.has(w) || formaTokens.has(w) || /^\d+$/.test(w)) return false;
    return true;
  });
  const frase = sentence(lim).join(" ").replace(/[.,;:!?]+$/g, "").trim();
  return frase ? frase.charAt(0).toUpperCase() + frase.slice(1) : "";
}

// "esse último aí é lazer, não compras": a categoria dita logo depois de "é", sem contar "não é compras".
function categoriaDita(t) {
  for (const m of t.matchAll(/(\bnao )?\b(?:e|eh|era|seria) (?:(?:pra|para) ser )?(?:de |do |da )?([a-z ]+?)(?= nao\b|[,.;!?]|$)/g)) {
    const c = m[1] ? null : categoriaPorNome(m[2]);
    if (c) return c;
  }
  return null;
}

// Quando foi: "vou pagar", "tenho que pagar" e "amanhã pago" ainda não aconteceram, então nunca viram pago.
const PASSADO = /\b(gastei|paguei|comprei|recebi|ganhei|entrou|caiu|vendi|pagaram|pagou|saiu|torrei|deixei|fiz|mandei|fui|assinei|devolveu|devolveram)\b/;
const VAI_SER = /\b(vou|vamos) (ter (que|de) )?(pagar|gastar|comprar|receber|ganhar)\b|\b(tenho|temos|preciso|devo) (que |de )?pagar\b|\b(vai|vao) (cair|entrar|me pagar)\b/;
const PRESENTE = /(^|\b(eu|e|amanha|que vem|feira|domingo|segunda|terca|quarta|quinta|sexta|sabado|dia \d{1,2})[\s,]+)(eu )?(pago|compro|recebo|cai|entra)\b|\bme pagam?\b/;
const DATA_FUTURA = /\bamanha\b|\bque vem\b|\bproxim[ao] (mes|semana|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b|\bdaqui a\b/;
const NEGADO = /\b(nao|nunca) (gastei|paguei|comprei|recebi|pago|recebo|(vou|vamos|tenho que|tenho de|preciso|devo) (pagar|gastar|comprar|receber))\b/;
const PERGUNTA = /\?\s*$|\b(o que|quais|qual|quant[oa]s?|quando|onde|como|por que|alguma?|sera que)\b/;
const FEIRA = /\bfiz (a |uma |umas |as )?(feira|compras?|mercado)\b/;

// cartoes: [{ id, name, banco }] do espaço. Só serve para reconhecer o nome dito; quem confere e calcula é a rota.
export function interpretar(textoBruto, { hoje, cartoes = [] } = {}) {
  const texto = String(textoBruto || "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 300);
  const t = norm(texto);
  if (!texto) return { intencao: "desconhecido" };

  // Apagar / corrigir o último lançamento
  if (/\b(apag|exclu|remov|delet|desfaz|cancel|esquece\b|esqueca\b)\w*\b.*\b(ultim[oa]|lancamento anterior|acabei de (lancar|colocar|registrar|anotar))\b/.test(t)) return { intencao: "apagar_ultimo" };
  const corrige = /\b(corrig|mud|troc|alter|ajust)\w*\b.*\bcategoria\b/.test(t) || /\bcategoria\b.*\b(errad|certa|correta)\b/.test(t);
  if (corrige) {
    const m = /\b(?:para|pra|em|como|:)\s+(.+)$/.exec(t);
    const categoria = m ? categoriaPorNome(m[1].replace(/[.!?]+$/, "")) : categoriaPorNome(t.split(" ").slice(-1)[0]) || null;
    return { intencao: "corrigir_categoria", categoria };
  }
  const dita = /\bultim[oa]\b/.test(t) ? categoriaDita(t) : null;
  if (dita) return { intencao: "corrigir_categoria", categoria: dita };

  const limpo = semDiaSemana(texto); // "segunda-feira" não é compra na feira
  const lido = lerValor(limpo);
  const lembra = /\b(lembra|lembre|lembrete|avisa|me avise)\b/.test(t);

  const pergunta = PERGUNTA.test(t), passado = PASSADO.test(t);
  const noCartao = cartaoNaFrase(texto, cartoes), idsCartao = noCartao.cartoes.map((c) => c.id);
  // Fatura e limite do cartão: o número vem do servidor. "Limite de Lazer" (categoria) não entra aqui.
  if (/\bfaturas?\b/.test(t) || (/\blimite\b/.test(t) && !categorizar(t) && ![...CATEGORIAS_DESPESA].some((c) => t.includes(norm(c))))) {
    const quais = idsCartao.length ? idsCartao : cartaoNaFrase(`cartao ${texto}`, cartoes).cartoes.map((c) => c.id);
    const base = { cartoes: quais, nome: quais.length ? "" : (/\b(?:fatura|cartao|limite) (?:do|da) (?!cartao|credito|limite|mes)([a-z0-9]+)/.exec(t) || [])[1] || "" };
    if (/\blimite\b/.test(t)) return { intencao: "limite_cartao", ...base };
    if (!lido && !lembra && !passado && !/\b(pagar|paga|pago)\b/.test(t)) return { intencao: /\b(vence|vencimento|fecha|fechamento)\b/.test(t) ? "vence_fatura" : "fatura", ...base };
    return { intencao: "pagar_fatura", ...base };
  }
  // "amanhã vence o boleto de 340 do condomínio" conta uma conta a pagar; "o que vence amanhã" consulta.
  const venceConta = !lembra && !passado && !pergunta && !/\bcontas a pagar\b|\bvencimentos\b/.test(t) && (lido
    ? /\b(vence|vencem|vencimento|a pagar|(pra|para) pagar)\b/.test(t)
    : /\bvence\b/.test(t) && !/^(e |ai )?(tem|tenho|mostr|list|ver\b|ve\b)/.test(t) && acharData(texto, hoje).explicita && Boolean(categorizar(limpo)));

  // Consultas
  if (/\b(saldo|quanto (eu )?(tenho|sobrou)|quanto sobrou)\b/.test(t) || (!lido && /\btem dinheiro\b|\bquanto (ainda )?tem na conta\b/.test(t))) return { intencao: "saldo" };
  if (!lembra && !venceConta && !(passado && !pergunta) && (/\b(vence|vencem|vencimento|vencimentos|contas? a pagar|a pagar|proximas contas)\b/.test(t) || (!lido && /\b(boletos?|contas?)\b.*\b(pra|para) pagar\b/.test(t)))) {
    const { data, explicita } = acharData(texto, hoje);
    const dias = explicita ? Math.max(0, Math.round((Date.parse(data) - Date.parse(hoje)) / 86400000)) : 7;
    return { intencao: "vencimentos", dias, ...(explicita && dias > 0 ? { ate: data } : {}) };
  }
  if (/\bquanto falta\b.*\bmeta\b|\bmeta\b.*\bquanto falta\b|\bquanto falta (pra|para) (a |o )?(minha )?(meta )?/.test(t)) {
    const nome = /\bmeta\b\s+(?:de |do |da |para |pra )?(.+)$/.exec(t) || /\bquanto falta (?:pra|para) (?:a |o )?(?:minha |meu )?(?:meta )?(?:de |do |da )?(.+)$/.exec(t);
    return { intencao: "meta", nome: nome ? nome[1].replace(/[?.!]+$/, "").trim() : "" };
  }
  if (/\bquanto\b.*\b(gastei|gasto|gastamos|gastou|foi gasto|foi embora|saiu)\b|\bgastos? (por|de|com|em)\b/.test(t) && !lido) {
    const q = semPeriodo(t);
    const cat = categoriaPorNome((/\b(?:com|em|de|na|no)\s+([a-z ]+?)(?:\s+(?:este|esse|neste|nesse|no|do)\s+mes)?[?.!]*$/.exec(q) || [])[1] || "") || categorizar(q);
    return { intencao: "gasto_categoria", categoria: cat, geral: !cat, periodo: acharPeriodo(t, hoje) };
  }

  // Lembrete
  if (lembra) {
    const { data, explicita } = acharData(texto, hoje);
    const desc = descricao(limpo, lido?.usados || [], new Set()).replace(/\b(Pagar)\b\s*/i, "");
    return { intencao: "lembrete", valor: lido?.valor ?? null, data: explicita ? data : null, descricao: desc || null, categoria: categorizar(limpo) };
  }

  // Lançar despesa/receita
  if (NEGADO.test(t)) return { intencao: "desconhecido" };
  const quando = acharData(texto, hoje);
  const vaiSer = VAI_SER.test(t) || (PRESENTE.test(t) && (DATA_FUTURA.test(t) || (quando.explicita && !/\b(hoje|ontem|anteontem)\b/.test(t))));
  const futuro = vaiSer || venceConta || (DATA_FUTURA.test(t) && !passado);
  const recebeu = /\b(recebi|ganhei|entrou|caiu|vendi|me (pagaram|pagou|devolveu|devolveram|deu|deram))\b/.test(t)
    || (futuro && /\b(recebo|receber|ganhar|cai|cair|entra|entrar|me pagam?|me pagar)\b/.test(t));
  const recebe = recebeu || /\b(receita|recebimento|salario)\b/.test(t);
  let gasta = venceConta || FEIRA.test(t) || /\b(gastei|gasto|paguei|comprei|compra|despesa|saiu|pago|torrei|assinei|deixei(?! de\b)|(fiz|mandei) (um |o )?pix)\b/.test(t)
    || (futuro && !recebeu && /\b(pagar|gastar|comprar|compro)\b/.test(t));

  let forma = null; const formaTokens = new Set();
  for (const [nome, chaves] of FORMAS) for (const c of chaves) if (new RegExp(`\\b${c}\\b`).test(t)) { if (!forma) forma = nome; c.split(" ").forEach((p) => formaTokens.add(p)); }
  if (noCartao.credito) { forma = "Cartão de crédito"; noCartao.palavras.forEach((p) => formaTokens.add(p)); }
  const palavras = limpo.split(" ");
  const semValor = lido ? palavras.filter((_, i) => !lido.usados.includes(i)).join(" ") : limpo.replace(/\buma (nota|grana|fortuna)( preta)?\b/gi, " ");
  const assunto = categorizar(semValor);

  // "deu 87,40 no açaí", "fui no barbeiro, 35": o verbo sozinho não diz que é gasto ("deu 40 graus"), então precisa de mais uma pista.
  if (!gasta && !recebe && lido && (lido.valor != null || lido.centavos)) {
    const deu = /^deu$/.test(norm(palavras[lido.usados[0] - 1])), fui = /\b(fui|fomos) (n[oa]s?|a[os]?|em|pr[ao]|para)\b/.test(t);
    gasta = ((deu || fui) && Boolean(assunto || forma)) || (deu && /r\$|\b(reais|contos?)\b/.test(t));
  }
  // Sem valor só segue (para perguntar quanto foi) quando a frase é claramente de dinheiro.
  const semQuanto = !lido && !pergunta && (venceConta || FEIRA.test(t)
    || (vaiSer && /\b(pagar|pago|receber|recebo)\b/.test(t))
    || /\b(gastei|paguei|comprei|torrei|recebi|vendi|me (pagaram|pagou)|(fiz|mandei) (um |o )?pix)\b/.test(t)
    || (/\bassinei\b/.test(t) && Boolean(assunto))
    || (/\b(caiu|entrou|ganhei)\b/.test(t) && CATEGORIAS_RECEITA.includes(assunto)));

  if ((lido || semQuanto) && (recebe || gasta)) {
    const tipo = recebe && (!gasta || /\bme devolv/.test(t)) ? "receita" : "despesa";
    const lista = tipo === "receita" ? CATEGORIAS_RECEITA : CATEGORIAS_DESPESA;
    const doTipo = (c) => (lista.includes(c) ? c : null);
    let categoria = doTipo(assunto) || (tipo === "receita" && /\bme devolv/.test(t) ? "Reembolso" : null);
    // Uma receita e um gasto na mesma frase, algo já pago e algo a pagar, ou gastos de categorias diferentes, não viram um lançamento só.
    const valores = lido?.partes || lido?.valores || [];
    if (((recebeu && gasta) || (passado && vaiSer)) && valores.length > 1) return { intencao: "separar", partes: valores };
    if (lido?.trechos) {
      const antesDoValor = palavras.slice(0, lido.usados[0]).join(" ");
      if (FEIRA.test(t) && categorizar(antesDoValor) === "Mercado") categoria = "Mercado"; // "fiz feira: ...": tudo é da feira
      else {
        const cats = lido.trechos.filter((x) => descricao(x, [], formaTokens)).map((x) => doTipo(categorizar(x)));
        const conhecidas = new Set(cats.filter(Boolean));
        if (conhecidas.size > 1) return { intencao: "separar", partes: valores };
        if (cats.includes(null)) categoria = null;
      }
    }
    const desc = descricao(lido ? limpo : semValor, lido?.usados || [], formaTokens) || null;
    const valor = lido?.valor ?? null, conta = lido?.conta ? { conta: lido.conta } : {};
    const dataFutura = quando.explicita && quando.data >= hoje ? quando.data : null; // sem dia dito, a rota pergunta
    if (futuro && tipo === "despesa") return { intencao: "lembrete", valor, ...conta, data: dataFutura, descricao: desc, categoria, formaPagamento: forma };
    // "paguei a luz que vence dia 10": o dia 10 é do vencimento, não do pagamento.
    const data = futuro ? dataFutura : acharData(t.replace(/\bque (vence|vencia|ia vencer)\b.*$/, ""), hoje, { passado: true }).data;
    return { intencao: "lancar", tipo, valor, ...conta, ...(valor == null ? { valores: lido?.valores || [], ...(lido?.cada ? { cada: true } : {}), ...(lido?.centavos ? { centavos: true } : {}) } : {}), descricao: desc, categoria, formaPagamento: forma, ...(noCartao.credito && tipo === "despesa" ? { credito: true, cartoes: idsCartao, cartaoDito: noCartao.nome } : {}), data, status: futuro ? "pendente" : "pago" };
  }
  return { intencao: "desconhecido" };
}

// Frase para guardar (só com permissão): sem número, sem e-mail/link, sem palavra com maiúscula (nomes) e curta.
export function anonimizar(texto) {
  const limpo = String(texto || "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (!limpo || /@|https?:|www\./i.test(limpo)) return "";
  const palavras = limpo.split(" ").map((p, i) => (/\d/.test(p) ? "#" : i > 0 && /^[A-ZÀ-Ý]/.test(p) ? "_" : p.toLowerCase().replace(/[^\p{L}#_ -]/gu, "")));
  return palavras.filter(Boolean).join(" ").slice(0, 120);
}
