// Leitura de extrato por regras nossas (sem biblioteca, sem IA): OFX e CSV. Puro: não salva nada.
// Devolve linhas { data:"AAAA-MM-DD", descricao, valor (negativo = saída), id? }.
import crypto from "node:crypto";
import { norm } from "./regras.js";

export const MAX_LINHAS = 300;

// milhar: no CSV brasileiro "1.234" é mil duzentos e trinta e quatro; no OFX o ponto é sempre decimal.
const num = (texto, milhar = false) => {
  const bruto = String(texto ?? "").trim().replace(/[\u2212\u2013]/g, "-");
  let s = bruto.replace(/[^\d,.\-+]/g, "");
  if (!/\d/.test(s)) return null;
  // Saída: "-10", "(10)", "10-" ou "10 D" (marca de débito do banco).
  const negativo = s.startsWith("-") || s.endsWith("-") || (bruto.includes("(") && bruto.lastIndexOf(")") > bruto.indexOf("(")) || /\d\s*D$/i.test(bruto);
  s = s.replace(/[-+]/g, "");
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = s.replace(",", ".");
  else if ((s.match(/\./g) || []).length > 1 || (milhar && /^[1-9]\d{0,2}\.\d{3}$/.test(s))) s = s.replace(/\./g, "");
  const v = Number(s);
  return Number.isFinite(v) ? Math.round((negativo ? -v : v) * 100) / 100 : null;
};

const dataValida = (a, m, d) => {
  const iso = `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const t = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso && Number(a) >= 2000 && Number(a) <= 2100 ? iso : null;
};

export function parseOFX(texto) {
  const corpo = String(texto).replace(/\r/g, "");
  const blocos = corpo.split(/<STMTTRN>/i).slice(1);
  const campo = (bloco, tag) => { const m = new RegExp(`<${tag}>([^<\\n]*)`, "i").exec(bloco); return m ? m[1].trim() : ""; };
  const linhas = [];
  for (const bloco of blocos) {
    const d = campo(bloco, "DTPOSTED").replace(/\[.*$/, "");
    const data = /^(\d{4})(\d{2})(\d{2})/.exec(d) ? dataValida(d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)) : null;
    const valor = num(campo(bloco, "TRNAMT"));
    const descricao = (campo(bloco, "MEMO") || campo(bloco, "NAME")).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!data || valor === null || valor === 0) continue;
    linhas.push({ data, descricao: descricao || "Sem descrição", valor, id: campo(bloco, "FITID") || undefined });
  }
  return linhas;
}

function dividirCsv(texto) {
  const primeira = String(texto).split("\n")[0] || "";
  const sep = [";", ",", "\t"].map((s) => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i += 1; } else if (c === '"') aspas = false; else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((c) => String(c).trim()));
}

function lerData(texto) {
  const t = String(texto || "").trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (m) return dataValida(m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]);
  m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/.exec(t);
  return m ? dataValida(m[1], m[2], m[3]) : null;
}

export function parseCSV(texto) {
  const linhas = dividirCsv(String(texto).replace(/^\uFEFF/, ""));
  if (linhas.length < 2) return [];
  // Cabeçalho = primeira linha que tem uma coluna de data e uma de valor/descrição.
  let h = linhas.findIndex((l) => l.some((c) => /^(data|date)/.test(norm(c).trim())) && l.some((c) => /(valor|amount|credito|debito|lancamento|descri|historico|memo)/.test(norm(c))));
  if (h < 0) h = 0;
  const cab = linhas[h].map((c) => norm(c).trim());
  const col = (re) => cab.findIndex((c) => re.test(c));
  const naoData = (re) => cab.findIndex((c) => re.test(c) && !/^(data|date)/.test(c));
  const iData = col(/^(data|date)/), iValor = col(/^(valor|amount|quantia)/), iCred = col(/^credito|entrada/), iDeb = col(/^debito|saida/), iTipo = col(/^(tipo|natureza|d\/c|c\/d|debito\/credito|credito\/debito)/);
  // "Data Lançamento" é data, não descrição; Descrição vence Histórico quando o banco manda as duas.
  const iDesc = [/descri/, /historico|memo|title|estabelecimento|detalhe/, /lancamento/].map(naoData).find((i) => i >= 0) ?? -1;
  // Fatura do cartão Nubank (date,title,amount): compra vem positiva; o pagamento da fatura não é receita.
  const fatura = cab.join(",") === "date,title,amount";
  const linhasOk = [];
  for (const l of linhas.slice(h + 1)) {
    const data = lerData(l[iData >= 0 ? iData : 0]);
    let valor = null;
    if (iValor >= 0) {
      valor = num(l[iValor], true);
      if (valor > 0 && iTipo >= 0 && /^(d|debito|debit|saida)$/.test(norm(l[iTipo]).trim())) valor = -valor;
    } else if (iCred >= 0 || iDeb >= 0) { const c = Math.abs(num(l[iCred], true) || 0), d = Math.abs(num(l[iDeb], true) || 0); valor = Math.round((c - d) * 100) / 100; }
    else valor = num(l[l.length - 1], true);
    const descricao = String(l[iDesc >= 0 ? iDesc : 1] || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!data || valor === null || valor === 0) continue;
    if (/^saldo( (anterior|inicial|final|atual|total|disponivel|bloqueado|em conta|do dia|dia|do periodo)\b|$)/.test(norm(descricao).trim())) continue;
    if (fatura) { if (/^pagamento recebido/.test(norm(descricao).trim())) continue; valor = -valor; }
    linhasOk.push({ data, descricao: descricao || "Sem descrição", valor });
  }
  return linhasOk;
}

export function lerExtrato(nomeArquivo, conteudo) {
  const nome = String(nomeArquivo || "").toLowerCase();
  const texto = String(conteudo || "");
  if (/\.pdf$/.test(nome) || texto.startsWith("%PDF")) return { erro: "Por enquanto leio OFX e CSV. A leitura de PDF vem numa próxima versão: peça ao seu banco o arquivo OFX." };
  const ehOfx = /\.ofx$|\.qfx$/.test(nome) || /<OFX>|<STMTTRN>/i.test(texto);
  const linhas = ehOfx ? parseOFX(texto) : parseCSV(texto);
  if (!linhas.length) return { erro: "Não encontrei lançamentos neste arquivo. Use o OFX do banco ou um CSV com data, descrição e valor." };
  const vistas = new Map();
  for (const linha of linhas) { const id = idLinha(linha); const vez = vistas.get(id) || 0; vistas.set(id, vez + 1); if (vez) linha.vez = vez; }
  return { formato: ehOfx ? "ofx" : "csv", linhas: linhas.slice(0, MAX_LINHAS), cortado: linhas.length > MAX_LINHAS };
}

// Identificador estável da linha: o mesmo extrato importado de novo gera os mesmos ids (duplicado).
// Linhas idênticas no mesmo arquivo se distinguem pela ordem de repetição (linha.vez: 0, 1, 2...).
export const idLinha = (linha) => `imp:${crypto.createHash("sha1").update(`${linha.id || ""}|${linha.data}|${linha.valor}|${norm(linha.descricao)}${linha.vez ? `|${linha.vez}` : ""}`).digest("hex").slice(0, 32)}`;

const palavras = (s) => new Set(norm(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((p) => p.length > 2));
// Marca duplicado: mesmo id já importado, ou mesma data (±1 dia) e mesmo valor com descrição parecida.
export function marcaDuplicado(linha, existentes) {
  const id = idLinha(linha);
  if (existentes.some((e) => e.requestId === id)) return "Já importado antes";
  const alvo = Math.abs(linha.valor);
  const a = palavras(linha.descricao);
  const t = new Date(`${linha.data}T12:00:00Z`).getTime();
  const parecido = existentes.find((e) => {
    if (Math.abs(Number(e.amount) - alvo) > 0.005) return false;
    if (Math.abs(new Date(`${e.date}T12:00:00Z`).getTime() - t) > 86_400_000) return false;
    const b = palavras(e.description);
    const comum = [...a].filter((p) => b.has(p)).length;
    return comum > 0 || a.size === 0 || b.size === 0;
  });
  return parecido ? "Parece igual a “" + String(parecido.description).slice(0, 40) + "”" : null;
}
