// Dinheiro em reais. Negativo sempre como "R$ -35,49": o menos depois do cifrão, colado no número.
const NBSP = "\u00a0";
export function formatBRL(value) {
  const number = Number(value || 0);
  const text = Math.abs(number).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return number < 0 && /[1-9]/.test(text) ? text.replace(/^R\$\s?/, `R$${NBSP}-`) : text;
}
// Saída/despesa mostrada como valor negativo (recebe o valor positivo).
export const formatBRLNegative = (value) => formatBRL(-Math.abs(Number(value || 0)));
// Olho fechado: o mesmo formato, com •••• no lugar do valor.
export const MASK = "••••";
export const comOlho = (esconder, formato = formatBRL) => (esconder ? () => MASK : formato);
