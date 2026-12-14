// Máscara de valor "de banco": os dígitos entram pela direita, pelos centavos.
// digitar 1 → R$ 0,01 · 12 → R$ 0,12 · 12140 → R$ 121,40 · apagar remove o último dígito.
// O valor guardado/enviado continua sendo o mesmo número decimal de antes ("121.40").

const MAX_DIGITS = 15; // cabe MAX_MONEY (1 trilhão) com centavos

// Só os dígitos, sem zeros à esquerda.
export function onlyDigits(text) {
  return String(text ?? "").replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_DIGITS);
}

// "12140" → "121.40" · "1" → "0.01" · "" → "". Com negative: "-121.40".
export function digitsToDecimal(digits, negative = false) {
  if (!digits) return "";
  const padded = digits.padStart(3, "0");
  const decimal = `${padded.slice(0, -2)}.${padded.slice(-2)}`;
  return negative && Number(decimal) !== 0 ? `-${decimal}` : decimal;
}

// 121.4 | "121.40" | "-5" → { digits: "12140", negative: false } ...
export function decimalToParts(value) {
  if (value === null || value === undefined || value === "") return { digits: "", negative: false };
  const number = Number(value);
  if (!Number.isFinite(number)) return { digits: "", negative: false };
  const cents = Math.round(Math.abs(number) * 100);
  return { digits: cents ? String(cents).slice(0, MAX_DIGITS) : "", negative: number < 0 && cents > 0 };
}

// "12140" → "R$ 121,40" · "" → "" (campo vazio mostra o placeholder).
export function formatMasked(digits, negative = false) {
  if (!digits) return "";
  const padded = digits.padStart(3, "0");
  const integer = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}R$ ${integer},${padded.slice(-2)}`;
}

// Aplica o que a pessoa digitou/apagou no texto do campo. Pega só os dígitos do texto novo
// (por isso apagar remove o último dígito) e usa um "-" extra como alternador de sinal.
export function applyTyping(text, { allowNegative = false, max = Infinity } = {}) {
  let digits = onlyDigits(text);
  // O texto do campo já traz o "-" do estado atual: número ímpar de "-" = negativo, par = positivo.
  const negative = allowNegative && Boolean(digits) && (String(text).match(/-/g) || []).length % 2 === 1;
  while (digits && Number(digitsToDecimal(digits)) > max) digits = digits.slice(0, -1);
  return { digits, negative, decimal: digitsToDecimal(digits, negative), text: formatMasked(digits, negative) };
}
