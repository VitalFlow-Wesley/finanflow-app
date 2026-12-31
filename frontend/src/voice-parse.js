// Lançamento por voz: interpreta a frase LOCALMENTE com regras simples (sem IA, sem API, sem custo).
// Nada aqui salva: só monta os campos para a tela de conferência, que continua exigindo o toque em Salvar.
const norm = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tokensOf = (text) => String(text || "").trim().split(/\s+/).filter(Boolean);

const UNITS = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const TENS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const HUNDREDS = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const isNumberWord = (word) => word in UNITS || word in TENS || word in HUNDREDS || word === "mil";

// "quarenta e cinco" -> 45; "duzentos e cinquenta" -> 250; "dois mil e quinhentos" -> 2500
function wordsToNumber(words) {
  let total = 0;
  let current = 0;
  let seen = false;
  for (const word of words) {
    if (word === "e") continue;
    seen = true;
    if (word === "mil") { total += (current || 1) * 1000; current = 0; }
    else current += UNITS[word] ?? TENS[word] ?? HUNDREDS[word] ?? 0;
  }
  return seen ? total + current : null;
}

// Acha o valor na frase. Devolve { amount, indexes } (posições dos tokens usados, para sair da descrição).
function findAmount(tokens) {
  const normalized = tokens.map((token) => norm(token).replace(/[.,;!?]+$/g, ""));
  // 1) dígitos: "R$ 45,90", "45,90 reais", "45 reais", "1.234,56"
  for (let i = 0; i < tokens.length; i += 1) {
    const raw = norm(tokens[i]).replace(/^r\$/, "");
    const next = raw === "" ? normalized[i + 1] : raw;
    const value = raw === "" ? norm(tokens[i + 1] || "") : raw;
    const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(String(value).replace(/[;!?]+$/g, "").replace(/[,.]$/, ""));
    if (!match || next === undefined) continue;
    const hasCurrency = norm(tokens[i]).startsWith("r$") || raw === "" || /^(reais|real|conto|contos|pratas?)$/.test(normalized[i + 1 + (raw === "" ? 1 : 0)] || "");
    const looksLikeDate = /^(dia)$/.test(normalized[i - 1] || "");
    if (looksLikeDate) continue;
    const intPart = Number(match[1].replace(/\./g, ""));
    const cents = match[2] ? Number(match[2].padEnd(2, "0")) / 100 : 0;
    const used = raw === "" ? [i, i + 1] : [i];
    const after = normalized[Math.max(...used) + 1];
    if (/^(reais|real|conto|contos|pratas?)$/.test(after || "")) used.push(Math.max(...used) + 1);
    if (hasCurrency || tokens.length >= 1) return { amount: Math.round((intPart + cents) * 100) / 100, indexes: used };
  }
  // 2) por extenso: "quarenta e cinco reais", "cem reais", "vinte reais e cinquenta centavos"
  for (let i = 0; i < normalized.length; i += 1) {
    if (!isNumberWord(normalized[i])) continue;
    let end = i;
    while (end + 1 < normalized.length && (isNumberWord(normalized[end + 1]) || (normalized[end + 1] === "e" && isNumberWord(normalized[end + 2] || "")))) end += 1;
    const value = wordsToNumber(normalized.slice(i, end + 1));
    if (value === null || value <= 0) continue;
    const indexes = [];
    for (let k = i; k <= end; k += 1) indexes.push(k);
    let amount = value;
    let cursor = end + 1;
    if (/^(reais|real)$/.test(normalized[cursor] || "")) { indexes.push(cursor); cursor += 1; }
    if (normalized[cursor] === "e" && isNumberWord(normalized[cursor + 1] || "")) {
      let stop = cursor + 1;
      while (stop + 1 < normalized.length && (isNumberWord(normalized[stop + 1]) || normalized[stop + 1] === "e")) stop += 1;
      const centsWords = normalized.slice(cursor + 1, stop + 1);
      if (/^(centavo|centavos)$/.test(normalized[stop + 1] || "")) {
        amount += (wordsToNumber(centsWords) || 0) / 100;
        for (let k = cursor; k <= stop + 1; k += 1) indexes.push(k);
      }
    }
    return { amount: Math.round(amount * 100) / 100, indexes };
  }
  return { amount: null, indexes: [] };
}

const INCOME_WORDS = new Set(["recebi", "ganhei", "entrou", "caiu", "recebido"]);
const EXPENSE_WORDS = new Set(["gastei", "paguei", "comprei", "gasto", "gastamos", "pagamos", "compramos"]);
const VERBS = new Set([...INCOME_WORDS, ...EXPENSE_WORDS, "foram", "fui", "deu", "custou", "pago"]);
const DATE_WORDS = new Set(["hoje", "ontem", "anteontem", "amanha"]);
const CURRENCY_WORDS = new Set(["reais", "real", "centavos", "centavo", "r$"]);
const STOP_WORDS = new Set(["na", "no", "nas", "nos", "em", "de", "do", "da", "dos", "das", "com", "para", "pra", "pro", "a", "o", "as", "os", "um", "uma", "por", "e", "reais", "real", "centavos", "centavo", "r$", "dia", "meu", "minha", "foi", "que"]);

// Palavras-chave -> categorias. Cada regra lista nomes em ordem de preferência; vale o primeiro que existe no app.
const RULES = [
  { words: ["farmacia", "remedio", "remedios", "medico", "consulta", "dentista", "hospital", "exame", "exames", "plano de saude", "droga", "drogaria"], names: ["Saúde"] },
  { words: ["mercado", "supermercado", "feira", "acougue", "hortifruti", "sacolao", "atacadao"], names: ["Mercado", "Alimentação"] },
  { words: ["gasolina", "combustivel", "etanol", "alcool", "uber", "taxi", "onibus", "estacionamento", "pedagio", "metro", "99", "passagem"], names: ["Transporte"] },
  { words: ["padaria", "pao", "paes", "lanche", "lanchonete", "restaurante", "ifood", "pizza", "almoco", "jantar", "cafe", "hamburguer", "comida", "marmita", "salgado", "sorvete", "acai", "bar"], names: ["Alimentação"] },
  { words: ["luz", "agua", "internet", "energia", "gas", "condominio", "aluguel", "telefone", "celular"], names: ["Casa/Contas", "Contas", "Casa", "Moradia"] },
  { words: ["escola", "curso", "faculdade", "livro", "livros", "mensalidade"], names: ["Educação"] },
  { words: ["cinema", "show", "viagem", "festa", "jogo", "parque", "streaming"], names: ["Lazer"] },
  { words: ["netflix", "spotify", "assinatura", "disney", "youtube", "prime"], names: ["Assinaturas"] },
  { words: ["pet", "racao", "veterinario", "petshop"], names: ["Pets"] },
  { words: ["roupa", "roupas", "sapato", "tenis", "loja", "shopping", "presente de"], names: ["Compras"] },
  { words: ["salario", "pagamento do mes", "holerite"], names: ["Salário"] },
  { words: ["freela", "freelance", "bico", "renda extra", "venda"], names: ["Renda extra"] },
  { words: ["reembolso"], names: ["Reembolso"] },
  { words: ["presente"], names: ["Presente"] },
];

// Forma de pagamento falada ("no débito", "no crédito", "no Pix", "em dinheiro"): preenche o campo e sai da descrição.
// Exige uma preposição antes (ou estar no fim da frase), para não confundir "fatura do cartão de crédito" com a forma de pagamento.
const PAY_PREPS = new Set(["no", "na", "em", "com", "pelo", "pela", "via", "por"]);
const PAY_PHRASES = [
  ["Cartão de débito", [["cartao", "de", "debito"], ["cartao", "debito"], ["debito"]], false],
  ["Cartão de crédito", [["cartao", "de", "credito"], ["cartao", "credito"], ["credito"]], false],
  ["Pix", [["pix"]], false],
  ["Dinheiro", [["dinheiro"], ["especie"]], true],
];
function findPayment(words) {
  for (const [method, phrases, needsPrep] of PAY_PHRASES) {
    for (const phrase of phrases) {
      for (let i = 0; i + phrase.length <= words.length; i += 1) {
        if (!phrase.every((word, k) => words[i + k] === word)) continue;
        const hasPrep = i > 0 && PAY_PREPS.has(words[i - 1]);
        if (!hasPrep && (needsPrep || i + phrase.length < words.length || ["do", "da", "de", "dos", "das"].includes(words[i - 1]))) continue;
        const indexes = [];
        for (let k = hasPrep ? i - 1 : i; k < i + phrase.length; k += 1) indexes.push(k);
        return { method, indexes };
      }
    }
  }
  return { method: "", indexes: [] };
}

const wordInText = (normalizedText, word) => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(normalizedText);

function shiftDate(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const PREFS_KEY = "finanflow_voice_prefs";
export function loadPreferences() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}; } catch { return {}; }
}
export function rememberPreference(keyword, category, accountId) {
  if (!keyword) return;
  try {
    const prefs = loadPreferences();
    prefs[keyword] = { category: category || "", accountId: accountId || "" };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch { /* sem armazenamento */ }
}

const LIGA_CARTAO = new Set([...PAY_PREPS, "de", "do", "da", "banco"]);
/**
 * parseSpoken("gastei 45 reais na farmácia", { today, categories: {despesa:[...], receita:[...]}, prefs, defaultAccountId })
 * -> { type, amount, date, category, description, accountId, keyword, recognized: { amount, category } }
 */
export function parseSpoken(text, { today, categories = {}, prefs = {}, defaultAccountId = "", tirar = [] } = {}) {
  const tokens = tokensOf(text);
  const normalizedTokens = tokens.map((token) => norm(token).replace(/[.,;!?]+$/g, ""));
  // Palavras do cartão citado ("no cartão do Nubank") saem da descrição e não contam para a categoria.
  const doCartao = new Set();
  for (const palavra of tirar) {
    let index = normalizedTokens.lastIndexOf(palavra);
    if (index < 0) continue;
    doCartao.add(index);
    while (index > 0 && LIGA_CARTAO.has(normalizedTokens[index - 1])) { index -= 1; doCartao.add(index); }
  }
  const normalizedText = normalizedTokens.filter((_, index) => !doCartao.has(index)).join(" ");

  // Tipo: vale o primeiro verbo que aparece; sem verbo, despesa.
  let type = "despesa";
  for (const word of normalizedTokens) {
    if (INCOME_WORDS.has(word)) { type = "receita"; break; }
    if (EXPENSE_WORDS.has(word)) { type = "despesa"; break; }
  }

  const { amount, indexes } = findAmount(tokens);
  const used = new Set([...indexes, ...doCartao]);
  const payment = findPayment(normalizedTokens);
  payment.indexes.forEach((index) => used.add(index));

  let date = today;
  if (normalizedTokens.includes("anteontem")) date = shiftDate(today, -2);
  else if (normalizedTokens.includes("ontem")) date = shiftDate(today, -1);
  else if (normalizedTokens.includes("amanha")) date = shiftDate(today, 1);

  // Categoria por palavra-chave, só entre as categorias que existem no app (senão fica para conferência manual).
  const available = categories[type] || [];
  const findAvailable = (names) => { for (const name of names) { const match = available.find((item) => norm(item) === norm(name)); if (match) return match; } return ""; };
  let category = "";
  let keyword = "";
  for (const rule of RULES) {
    const hit = rule.words.find((word) => wordInText(normalizedText, word));
    if (!hit) continue;
    const found = findAvailable(rule.names);
    if (found) { category = found; keyword = hit; break; }
  }

  // Descrição: o que sobra depois de tirar verbos, valor, data e conectivos. Sem inventar detalhe.
  const kept = tokens.filter((token, index) => {
    if (used.has(index)) return false;
    const word = normalizedTokens[index];
    return word && !VERBS.has(word) && !DATE_WORDS.has(word) && !CURRENCY_WORDS.has(word) && !isNumberWord(word) && !/^\d/.test(word) && !word.startsWith("r$");
  });
  // tira conectivos do início ("na farmácia" -> "farmácia")
  while (kept.length && STOP_WORDS.has(norm(kept[0]))) kept.shift();
  while (kept.length && STOP_WORDS.has(norm(kept[kept.length - 1]).replace(/[.,;!?]+$/g, ""))) kept.pop();
  let description = kept.join(" ").replace(/[.,;!?]+$/g, "").trim();
  description = description ? description.charAt(0).toUpperCase() + description.slice(1) : "";
  if (!keyword && description) keyword = norm(description);

  // Preferência local: se a pessoa corrigiu esta palavra antes, usa o que ela escolheu.
  let accountId = defaultAccountId || "";
  const preference = prefs[keyword] || prefs[norm(description)];
  if (preference) {
    if (preference.category && available.some((item) => norm(item) === norm(preference.category))) category = preference.category;
    if (preference.accountId) accountId = preference.accountId;
  }

  return { type, amount, date, category, description, accountId, keyword, paymentMethod: payment.method, recognized: { amount: amount !== null, category: Boolean(category) } };
}
