// Agente de regras do FinanFlow: entende frases curtas SEM IA externa e SEM custo.
// Puro (sem banco, sem rede): recebe o texto e devolve o que entendeu. Nada é salvo aqui;
// quem salva é a rota, só depois da confirmação da pessoa. Nunca inventa valor nem categoria.
export const norm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const CATEGORIAS_DESPESA = ["Alimentação", "Mercado", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Assinaturas", "Compras", "Serviços", "Impostos", "Pets", "Família", "Outras despesas"];
export const CATEGORIAS_RECEITA = ["Salário", "Renda extra", "Benefícios", "Investimentos", "Reembolso", "Presente", "Outras receitas"];

// Palavra-chave -> categoria. Alimentação = comida do dia a dia; Mercado só para compra grande.
const REGRAS = [
  ["Alimentação", ["padaria", "pao", "paes", "lanche", "restaurante", "almoco", "janta", "jantar", "cafe", "cafeteria", "pizza", "pizzaria", "hamburguer", "sorvete", "ifood", "lanchonete", "marmita", "sobremesa", "salgado", "acai"]],
  ["Mercado", ["mercado", "supermercado", "hipermercado", "atacado", "atacadao", "feira", "acougue", "compra do mes", "compras do mes", "hortifruti"]],
  ["Saúde", ["farmacia", "remedio", "remedios", "medico", "consulta", "dentista", "exame", "hospital", "plano de saude", "drogaria"]],
  ["Transporte", ["combustivel", "gasolina", "etanol", "diesel", "posto", "uber", "taxi", "onibus", "metro", "estacionamento", "pedagio", "99"]],
  ["Moradia", ["aluguel", "condominio", "luz", "energia", "agua", "internet", "gas de cozinha", "iptu"]],
  ["Educação", ["escola", "faculdade", "curso", "mensalidade", "livro", "livraria"]],
  ["Lazer", ["cinema", "show", "viagem", "bar", "balada", "teatro", "parque", "jogo"]],
  ["Assinaturas", ["netflix", "spotify", "assinatura", "disney", "youtube premium", "prime"]],
  ["Pets", ["pet", "veterinario", "racao"]],
  ["Compras", ["roupa", "roupas", "sapato", "tenis", "shopping", "loja"]],
  ["Serviços", ["salao", "barbeiro", "lavanderia", "encanador", "eletricista", "conserto"]],
  ["Salário", ["salario", "pagamento da empresa", "holerite"]],
  ["Renda extra", ["freela", "freelance", "bico", "extra"]],
  ["Reembolso", ["reembolso", "estorno"]],
  ["Investimentos", ["rendimento", "dividendo", "dividendos"]]
];
const sentence = (words) => words.map((w) => w.trim()).filter(Boolean);
export function categorizar(texto) {
  const t = ` ${norm(texto).replace(/[^a-z0-9 ]/g, " ")} `;
  for (const [categoria, palavras] of REGRAS) {
    if (palavras.some((p) => t.includes(` ${p} `) || t.includes(` ${p}s `))) return categoria;
  }
  return null;
}
export function categoriaPorNome(texto) {
  const t = norm(texto).trim();
  return [...CATEGORIAS_DESPESA, ...CATEGORIAS_RECEITA].find((c) => norm(c) === t) || null;
}

export const FORMAS = [["Cartão de crédito", ["credito", "cartao de credito", "no cartao", "cartao"]], ["Cartão de débito", ["debito", "cartao de debito"]], ["Pix", ["pix"]], ["Dinheiro", ["dinheiro", "especie"]], ["Boleto", ["boleto"]]];
const UNID = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const ehNumeroPalavra = (w) => w in UNID || w === "mil";

// Valor: "45", "45,90", "R$ 1.234,56", "45 reais", "quarenta e cinco reais". Devolve { valor, tokens } ou null.
export function acharValor(texto) {
  const partes = String(texto).split(/\s+/).filter(Boolean);
  const n = partes.map((p) => norm(p).replace(/[.,;!?]+$/g, ""));
  for (let i = 0; i < partes.length; i += 1) {
    const cru = norm(partes[i]).replace(/^r\$/, "");
    const alvo = cru === "" ? norm(partes[i + 1] || "") : cru;
    const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(alvo.replace(/[;!?]+$/g, "").replace(/\.$/, "")) || /^(\d+)(?:\.(\d{1,2}))$/.exec(alvo);
    if (!m) continue;
    if (norm(partes[i - 1] || "") === "dia") continue;
    const valor = Math.round((Number(m[1].replace(/\./g, "")) + (m[2] ? Number(m[2].padEnd(2, "0")) / 100 : 0)) * 100) / 100;
    if (valor <= 0) continue;
    const usados = cru === "" ? [i, i + 1] : [i];
    return { valor, usados: [...usados, ...(/^(reais|real|conto|contos)$/.test(n[Math.max(...usados) + 1] || "") ? [Math.max(...usados) + 1] : [])] };
  }
  for (let i = 0; i < n.length; i += 1) {
    if (!ehNumeroPalavra(n[i]) || norm(partes[i - 1] || "") === "dia") continue;
    let fim = i;
    while (fim + 1 < n.length && (ehNumeroPalavra(n[fim + 1]) || (n[fim + 1] === "e" && ehNumeroPalavra(n[fim + 2] || "")))) fim += 1;
    let total = 0, atual = 0;
    for (const w of n.slice(i, fim + 1)) { if (w === "e") continue; if (w === "mil") { total += (atual || 1) * 1000; atual = 0; } else atual += UNID[w]; }
    const valor = total + atual;
    if (valor <= 0) continue;
    const usados = []; for (let k = i; k <= fim; k += 1) usados.push(k);
    if (/^(reais|real)$/.test(n[fim + 1] || "")) usados.push(fim + 1);
    return { valor, usados };
  }
  return null;
}

const dataIso = (d) => d.toISOString().slice(0, 10);
const somaDias = (iso, dias) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return dataIso(d); };
export function acharData(texto, hoje) {
  const t = norm(texto);
  if (/\banteontem\b/.test(t)) return { data: somaDias(hoje, -2), explicita: true };
  if (/\bontem\b/.test(t)) return { data: somaDias(hoje, -1), explicita: true };
  if (/\bamanha\b/.test(t)) return { data: somaDias(hoje, 1), explicita: true };
  if (/\bhoje\b/.test(t)) return { data: hoje, explicita: true };
  const dia = /\bdia (\d{1,2})\b/.exec(t);
  if (dia) {
    const d = Number(dia[1]);
    if (d >= 1 && d <= 31) {
      let [a, m] = hoje.split("-").map(Number);
      let alvo = `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (alvo < hoje) { m += 1; if (m > 12) { m = 1; a += 1; } alvo = `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
      if (!Number.isNaN(Date.parse(`${alvo}T12:00:00Z`)) && Number(alvo.slice(8)) === d) return { data: alvo, explicita: true };
    }
  }
  return { data: hoje, explicita: false };
}

export const COMANDOS = [
  "Lançar: “gastei 25 na padaria no débito”, “recebi 1500 de salário”",
  "Consultar: “quanto gastei com alimentação este mês”, “qual meu saldo”, “o que vence esta semana”, “quanto falta pra meta viagem”",
  "Lembrete: “me lembra de pagar a luz de 120 reais dia 10”",
  "Corrigir: “corrige a categoria do último para Saúde”",
  "Apagar: “apaga o último lançamento” (vai para a lixeira)"
];

const PALAVRAS_VAZIAS = new Set(["gastei", "gasto", "paguei", "comprei", "recebi", "ganhei", "no", "na", "nos", "nas", "em", "de", "do", "da", "um", "uma", "uns", "pra", "para", "com", "reais", "real", "r$", "hoje", "ontem", "anteontem", "amanha", "dia", "e", "o", "a", "foi", "me", "lembra", "lembre", "lembrete", "pagar", "paguei", "despesa", "receita", "valor", "pelo", "pela", "por", "num", "numa"]);
function descricao(texto, usadosValor, formaTokens) {
  const partes = String(texto).split(/\s+/).filter(Boolean);
  const fora = new Set(usadosValor);
  const lim = partes.filter((p, i) => {
    if (fora.has(i)) return false;
    const w = norm(p).replace(/[^a-z0-9$]/g, "");
    if (!w || PALAVRAS_VAZIAS.has(w) || formaTokens.has(w) || /^\d+$/.test(w)) return false;
    return true;
  });
  const frase = sentence(lim).join(" ").replace(/[.,;!?]+$/g, "").trim();
  return frase ? frase.charAt(0).toUpperCase() + frase.slice(1) : "";
}

export function interpretar(textoBruto, { hoje } = {}) {
  const texto = String(textoBruto || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const t = norm(texto);
  if (!texto) return { intencao: "desconhecido" };

  // Apagar / corrigir o último lançamento
  if (/\b(apag|exclu|remov|delet|desfaz|cancel)\w*\b.*\b(ultim[oa]|lancamento anterior)\b/.test(t)) return { intencao: "apagar_ultimo" };
  const corrige = /\b(corrig|mud|troc|alter|ajust)\w*\b.*\bcategoria\b/.test(t) || /\bcategoria\b.*\b(errad|certa|correta)\b/.test(t);
  if (corrige) {
    const m = /\b(?:para|pra|em|como|:)\s+(.+)$/.exec(t);
    const categoria = m ? categoriaPorNome(m[1].replace(/[.!?]+$/, "")) : categoriaPorNome(t.split(" ").slice(-1)[0]) || null;
    return { intencao: "corrigir_categoria", categoria };
  }

  // Consultas
  if (/\b(saldo|quanto (eu )?(tenho|sobrou)|quanto sobrou)\b/.test(t)) return { intencao: "saldo" };
  if (/\b(vence|vencem|vencimento|vencimentos|contas? a pagar|a pagar|proximas contas)\b/.test(t) && !/\b(lembra|lembre|lembrete)\b/.test(t)) return { intencao: "vencimentos", dias: /\bhoje\b/.test(t) ? 0 : 7 };
  if (/\bquanto falta\b.*\bmeta\b|\bmeta\b.*\bquanto falta\b|\bquanto falta (pra|para) (a |o )?(minha )?(meta )?/.test(t)) {
    const nome = /\bmeta\b\s+(?:de |do |da |para |pra )?(.+)$/.exec(t) || /\bquanto falta (?:pra|para) (?:a |o )?(?:minha |meu )?(?:meta )?(?:de |do |da )?(.+)$/.exec(t);
    return { intencao: "meta", nome: nome ? nome[1].replace(/[?.!]+$/, "").trim() : "" };
  }
  if (/\bquanto\b.*\b(gastei|gasto|gastamos|gastou|foi gasto)\b|\bgastos? (por|de|com|em)\b/.test(t) && !acharValor(texto)) {
    const cat = categoriaPorNome((/\b(?:com|em|de|na|no)\s+([a-z ]+?)(?:\s+(?:este|esse|neste|nesse|no|do)\s+mes)?[?.!]*$/.exec(t) || [])[1] || "") || categorizar(t);
    return { intencao: "gasto_categoria", categoria: cat, geral: !cat };
  }

  // Lembrete
  const valor = acharValor(texto);
  if (/\b(lembra|lembre|lembrete|avisa|me avise)\b/.test(t)) {
    const { data, explicita } = acharData(texto, hoje);
    const formas = new Set();
    const desc = descricao(texto, valor?.usados || [], formas).replace(/\b(Pagar)\b\s*/i, "");
    return { intencao: "lembrete", valor: valor?.valor ?? null, data: explicita ? data : null, descricao: desc || null, categoria: categorizar(texto) };
  }

  // Lançar despesa/receita
  const recebe = /\b(recebi|ganhei|entrou|caiu|receita|recebimento|salario)\b/.test(t);
  const gasta = /\b(gastei|gasto|paguei|comprei|compra|despesa|saiu|pago|paguei)\b/.test(t);
  if (valor && (recebe || gasta)) {
    const tipo = recebe && !gasta ? "receita" : "despesa";
    let forma = null; const formaTokens = new Set();
    for (const [nome, chaves] of FORMAS) for (const c of chaves) if (new RegExp(`\\b${c}\\b`).test(t)) { if (!forma) forma = nome; c.split(" ").forEach((p) => formaTokens.add(p)); }
    const { data } = acharData(texto, hoje);
    const desc = descricao(texto, valor.usados, formaTokens);
    const categoria = categorizar(texto) || (tipo === "receita" ? null : null);
    return { intencao: "lancar", tipo, valor: valor.valor, descricao: desc || null, categoria, formaPagamento: forma, data, status: "pago" };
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
