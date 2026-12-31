// Cartões de crédito na tela: cores, bandeiras, validação do cadastro e resumo. Contas puras; a fatura vem pronta do servidor.
import { bankName, accountNameFor } from "./banks.js";
import { datasDaFatura, faturasAPagar, mesDaFatura, somaMes, temNumeroDeCartao } from "./fatura-core.js";

export const BANDEIRAS = [["mastercard", "Mastercard"], ["visa", "Visa"], ["elo", "Elo"], ["amex", "Amex"], ["hipercard", "Hipercard"], ["outra", "Outra"]];
export const nomeDaBandeira = (id) => (id && id !== "outra" ? BANDEIRAS.find(([valor]) => valor === id)?.[1] || "" : "");

// Tons próximos da cor de cada banco, escurecidos até o texto branco ficar legível (cartoes.test.js confere).
const DO_BANCO = {
  "260": "#820AD1", "623": "#00719C", "121": "#0B3FD1", "341": "#B34700", "237": "#B0102B", "033": "#C00000", "001": "#12378A", "104": "#005CA9", "077": "#B84A00",
  "336": "#242424", "290": "#0B6B3A", "380": "#0E7A3E", "323": "#0070A8", "748": "#2B6B1F", "756": "#00564F", "197": "#00703C", "208": "#0B2A5B", "422": "#1B2A6B",
  "212": "#00663A", "041": "#004B93", "348": "#1A1A1A", "318": "#B34700", "655": "#1F3B8C", "403": "#B3123F", "335": "#10314F", "707": "#0B4A8F", "389": "#0B4A8F",
};
const TONS = { marinho: "#1B2A6B", dourado: "#8A6414", azul: "#0B4FB3", verde: "#0B6B3A", roxo: "#6D1FB3", laranja: "#B34700", vermelho: "#B0102B", grafite: "#33373F" };
export const MODELOS = [["banco", "Cor do banco"], ["marinho", "Marinho"], ["dourado", "Dourado"], ["azul", "Azul"], ["verde", "Verde"], ["roxo", "Roxo"], ["laranja", "Laranja"], ["vermelho", "Vermelho"], ["grafite", "Grafite"]];
export const corDoCartao = ({ modelo, bankCode } = {}) => TONS[modelo] || DO_BANCO[bankCode] || TONS.marinho;

export const diaMes = (iso) => String(iso || "").split("-").reverse().slice(0, 2).join("/");
export const dataInteira = (iso) => String(iso || "").split("-").reverse().join("/");
export const fechaEVence = (fatura) => `fecha ${diaMes(fatura.fecha)} • vence ${diaMes(fatura.vence)}`;
// A fatura tem o nome do mês em que vence, como nos bancos.
export const nomeDaFatura = (fatura) => `Fatura de ${new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(`${fatura.vence}T12:00:00`))}`;
export const ESTADOS = { paga: "Paga", aberta: "Aberta", fechada: "Fechada", vencida: "Vencida", futura: "Próxima", vazia: "Sem compras" };

// A fatura que o cartão mostra: a mais antiga ainda por pagar; sem nenhuma, a do ciclo de hoje.
export const faturaEmDestaque = (cartao) => cartao.faturas.find((f) => f.estado === "vencida" || f.estado === "fechada") || cartao.faturas.find((f) => f.mes === cartao.atual);
export const rotuloDaFatura = (fatura) => ({ vencida: "Fatura vencida", fechada: "Fatura a pagar" }[fatura.estado] || "Fatura atual");

// Meses por onde dá para navegar: do primeiro ao último com movimento, sem buraco.
export function mesesDoCartao(cartao) {
  const meses = cartao.faturas.map((f) => f.mes).sort(), lista = [];
  for (let mes = meses[0]; mes && mes <= meses.at(-1); mes = somaMes(mes, 1)) lista.push(mes);
  return lista;
}

export function resumoDosCartoes(cartoes) {
  const ativos = cartoes.filter((c) => !c.archived), soma = (lista, campo) => Math.round(lista.reduce((t, c) => t + Number(c[campo] || 0), 0) * 100) / 100;
  const comLimite = ativos.filter((c) => c.limit > 0);
  const vencendo = faturasAPagar(cartoes).map((linha) => { const cartao = cartoes.find((c) => c._id === linha.cardId); return { ...linha, cartao, fatura: cartao.faturas.find((f) => f.mes === linha.cardInvoice) }; })
    .filter((linha) => linha.fatura.estado !== "futura").sort((a, b) => a.date.localeCompare(b.date));
  return { limite: soma(comLimite, "limit"), usado: soma(comLimite, "usado"), disponivel: soma(comLimite, "disponivel"), estouro: soma(comLimite, "estouro"), semLimite: ativos.length - comLimite.length, vencendo, aPagar: soma(vencendo, "amount") };
}

// Onde a compra cai e se passa do limite. `antes`: a mesma compra já lançada (edição), que não pode contar duas vezes.
export function previaDaCompra(cartao, { data, valor, parcelas = 1 }, antes) {
  if (!cartao || !/^\d{4}-\d{2}-\d{2}$/.test(data || "")) return null;
  const fatura = datasDaFatura(cartao, mesDaFatura(cartao, data));
  const usado = Number(cartao.usado || 0) - (antes && String(antes.cardId) === String(cartao._id) ? Number(antes.amount || 0) : 0);
  const passa = Math.round((usado + Number(valor || 0) * Number(parcelas || 1) - Number(cartao.limit || 0)) * 100) / 100;
  return { ...fatura, passa: cartao.limit > 0 && Number(valor) > 0 && passa > 0 ? passa : 0 };
}

const SO_FINAL = "Use só os 4 últimos números. O número completo do cartão nunca é pedido nem guardado.";
// Final do cartão: número colado inteiro é recusado e não fica nem no campo.
export function lerFinal(texto, anterior = "") {
  const digitos = String(texto || "").replace(/\D/g, "");
  if (digitos.length > 4) return { valor: digitos.length === 5 && digitos.startsWith(anterior) && anterior.length === 4 ? anterior : "", erro: SO_FINAL };
  return { valor: digitos, erro: /[^\d\s]/.test(String(texto || "")) ? "Só números." : "" };
}

const dia = (texto) => (/^\d{1,2}$/.test(String(texto).trim()) && Number(texto) >= 1 && Number(texto) <= 31 ? Number(texto) : 0);
export const FORM_VAZIO = { name: "", bankCode: "", limit: "", closingDay: "", dueDay: "", bandeira: "outra", modelo: "banco", last4: "" };
export function validarCartao(form, cartoes = [], id) {
  const erros = {}, nome = String(form.name || "").trim() || (form.bankCode ? accountNameFor(form.bankCode, cartoes, id) : "");
  if (!nome) erros.name = "Escolha o banco ou dê um nome ao cartão.";
  else if (temNumeroDeCartao(nome)) erros.name = SO_FINAL;
  else if (cartoes.some((c) => !c.archived && String(c._id) !== String(id) && c.meu !== false && c.name.trim().toLowerCase() === nome.toLowerCase())) erros.name = "Já existe um cartão com esse nome.";
  if (!(Number(form.limit || 0) >= 0)) erros.limit = "O limite não pode ser negativo.";
  if (!dia(form.closingDay)) erros.closingDay = "Informe um dia de 1 a 31.";
  if (!dia(form.dueDay)) erros.dueDay = "Informe um dia de 1 a 31.";
  if (form.last4 && !/^\d{4}$/.test(form.last4)) erros.last4 = "O final tem 4 números. Complete ou deixe em branco.";
  return { erros, dados: { name: nome.slice(0, 40), banco: bankName(form.bankCode), bankCode: form.bankCode || "", limit: Number(form.limit || 0), closingDay: dia(form.closingDay), dueDay: dia(form.dueDay), bandeira: form.bandeira, modelo: form.modelo, last4: form.last4 } };
}
