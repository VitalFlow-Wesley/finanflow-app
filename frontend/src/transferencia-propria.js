// Lançamentos manuais que são, na verdade, uma transferência entre contas da mesma pessoa: uma despesa e uma receita
// de mesmo valor, em datas próximas, COM indicação de transferência. Só tira o par da conta do mês; nunca grava nada.
// Na dúvida, não é par: qualquer palavra que não seja de transferência, banco próprio ou nome do titular
// ("Célia", "aluguel", "fatura") faz os dois continuarem contando.
import { bankName } from "./banks.js";

const palavras = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]+/g) || [];
const lista = (texto) => new Set(texto.split(" "));
const TRANSFERE = lista("transferencia transferencias transferi transferido transferida transferir transf ted doc");
const NEUTRAS = lista("a o as os de do da dos das para pra p no na em e entre pelo pela via meu minha meus minhas mesma mesmo proprio propria proprias titular titularidade conta contas banco bank corrente poupanca saldo valor dinheiro pix enviado enviada envio enviei recebido recebida recebi recebimento entrada saida deposito outro outra outros outras");
const PROPRIA = /entre( as)?( minhas)? contas|contas? proprias?|minhas? (outra )?contas?|mesm[ao] titular/;
const CATEGORIA_NEUTRA = lista(" outro outros outras transferencia salario despesas receitas");
const SEM_NOME = lista("banco bank conta contas principal corrente poupanca do da de");

const centavos = (item) => Math.round(Number(item.amount || 0) * 100);
const dia = (item) => Date.parse(`${String(item.date || "").slice(0, 10)}T12:00:00Z`) / 864e5;
const autor = (item) => String(item.createdBy?._id || item.createdBy || "");
const serve = (item) => !item.cardId && (item.type === "despesa" || item.type === "receita") && item.fundingSource !== "meal" && !(item.installmentCount > 1) && centavos(item) > 0 && Number.isFinite(dia(item));

// Lê a descrição: que contas ela cita, se fala em transferência e se sobrou alguma palavra desconhecida.
function ler(item, contas, titular) {
  const texto = palavras(item.description), tem = new Set(texto);
  const citadas = [], conhecidas = new Set();
  for (const conta of contas) {
    const nome = conta.nomes.find((partes) => partes.every((p) => tem.has(p)));
    if (nome) { citadas.push(conta); nome.forEach((p) => conhecidas.add(p)); }
  }
  return {
    citadas,
    limpo: texto.every((p) => TRANSFERE.has(p) || NEUTRAS.has(p) || conhecidas.has(p) || titular.includes(p)),
    transfere: texto.some((p) => TRANSFERE.has(p)) || palavras(item.category).includes("transferencia") || /→|->|=>/.test(item.description),
    propria: PROPRIA.test(texto.join(" ")) || (titular.length > 0 && tem.has(titular[0])),
    move: tem.has("pix") || /entre .*contas/.test(texto.join(" ")),
    categoriaNeutra: palavras(item.category).every((p) => CATEGORIA_NEUTRA.has(p)),
  };
}

function ehPar(saida, entrada, contas, pessoas) {
  const quem = autor(saida);
  if (quem !== autor(entrada) || String(saida.spaceId) !== String(entrada.spaceId)) return false; // outra pessoa
  const titular = palavras(pessoas.find((p) => String(p.id) === quem)?.name).filter((p) => p.length > 2);
  const outros = pessoas.filter((p) => String(p.id) !== quem).map((p) => palavras(p.name)[0]);
  if ([saida, entrada].some((item) => palavras(item.responsibleName).some((p) => outros.includes(p)))) return false;

  const minhas = contas.filter((c) => c.spaceId === String(saida.spaceId));
  const [de, para] = [saida, entrada].map((item) => minhas.find((c) => c.id === String(item.accountId)));
  if ([de, para].some((c) => c?.palavras.some((p) => outros.includes(p)))) return false; // conta com o nome da outra pessoa

  const s = ler(saida, minhas, titular), e = ler(entrada, minhas, titular);
  if (!s.limpo || !e.limpo) return false;
  const distancia = Math.abs(dia(saida) - dia(entrada)), transfere = s.transfere || e.transfere;
  const mesmoBanco = (a, b) => a.nomes.some((x) => b.nomes.some((y) => x.join() === y.join()));
  const citadas = [...s.citadas, ...e.citadas];

  // Sem duas contas diferentes no lançamento, só vale se o texto disser os dois bancos.
  if (!de || !para || de === para) {
    const doisBancos = (l) => l.some((a) => l.some((b) => !mesmoBanco(a, b)));
    return doisBancos(s.citadas) || doisBancos(e.citadas) || (transfere && doisBancos(citadas));
  }
  if (!citadas.every((c) => mesmoBanco(c, de) || mesmoBanco(c, para))) return false; // fala de uma terceira conta
  if ((s.propria || e.propria) && (transfere || s.move || e.move)) return true;
  const citaDestino = s.citadas.some((c) => mesmoBanco(c, para)), citaOrigem = e.citadas.some((c) => mesmoBanco(c, de));
  if ((citaDestino && citaOrigem) || ((citaDestino || citaOrigem) && transfere)) return true;
  // Só "Transferência" dos dois lados, sem dizer o banco: exige o mesmo dia e nenhuma categoria de gasto real.
  return s.transfere && e.transfere && distancia === 0 && s.categoriaNeutra && e.categoriaNeutra;
}

export function transferenciasProprias(lancamentos = [], contas = [], pessoas = []) {
  const prontas = contas.map((conta) => {
    const todas = palavras(conta.name), nomes = [todas, palavras(bankName(conta.bankCode))].map((l) => l.filter((p) => !SEM_NOME.has(p))).filter((l) => l.length);
    return { id: String(conta._id), spaceId: String(conta.spaceId), palavras: todas, nomes };
  });
  const entradas = new Map(), pares = [], ids = new Set();
  const validos = lancamentos.filter(serve);
  for (const item of validos) if (item.type === "receita") entradas.set(centavos(item), [...(entradas.get(centavos(item)) || []), item]);
  for (const saida of validos) {
    if (saida.type !== "despesa") continue;
    for (const entrada of entradas.get(centavos(saida)) || []) {
      const distancia = Math.abs(dia(saida) - dia(entrada));
      if (distancia <= 3 && ehPar(saida, entrada, prontas, pessoas)) pares.push([distancia, String(saida._id), String(entrada._id)]);
    }
  }
  for (const [, a, b] of pares.sort((x, y) => x[0] - y[0])) if (!ids.has(a) && !ids.has(b)) ids.add(a).add(b);
  return ids;
}
