export const MAX_MONEY = 1_000_000_000_000;

export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InputError";
    this.status = 400;
  }
}

// Só texto ou número viram texto: objeto, lista ou verdadeiro/falso gravaria "[object Object]" ou derrubaria a rota com erro 500.
function plainText(value) {
  if (value !== undefined && value !== null && typeof value !== "string" && typeof value !== "number") throw new InputError("Envie os campos de texto como texto.");
  return String(value ?? "").trim();
}
// Number([5]) é 5 e Number(true) é 1: aqui só número ou texto com número contam; o resto é NaN.
export const plainNumber = (value) => (typeof value === "number" || typeof value === "string" ? Number(value) : NaN);

export function requiredText(value, label, maxLength) {
  const normalized = plainText(value);
  if (!normalized) throw new InputError(`${label} é obrigatório.`);
  if (normalized.length > maxLength) throw new InputError(`${label} deve ter até ${maxLength} caracteres.`);
  return normalized;
}

export function optionalText(value, fallback, maxLength) {
  const normalized = plainText(value) || fallback;
  if (normalized.length > maxLength) throw new InputError(`Texto deve ter até ${maxLength} caracteres.`);
  return normalized;
}

export function emailAddress(value) {
  const normalized = requiredText(value, "E-mail", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new InputError("Informe um e-mail válido.");
  return normalized;
}

export function moneyValue(value, { label = "Valor", min = -MAX_MONEY, max = MAX_MONEY } = {}) {
  const normalized = plainNumber(value);
  if (!Number.isFinite(normalized) || normalized < min || normalized > max) throw new InputError(`Informe um ${label.toLowerCase()} válido.`);
  return normalized;
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw new InputError(`${label} inválido.`);
  return value;
}

// Faixa de anos aceita no app inteiro. Fora dela a conta de meses perde o sentido (o ano 10000 quebra a ordem das datas em texto).
export const MIN_YEAR = 2000, MAX_YEAR = 2100;
export const yearInRange = (date) => /^\d{4}-/.test(String(date)) && Number(String(date).slice(0, 4)) >= MIN_YEAR && Number(String(date).slice(0, 4)) <= MAX_YEAR;

export function isoDate(value) {
  const normalized = requiredText(value, "Data", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) throw new InputError("Informe uma data válida.");
  const [year, month, day] = normalized.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) throw new InputError("Informe uma data válida.");
  if (!yearInRange(normalized)) throw new InputError(`Informe uma data entre ${MIN_YEAR} e ${MAX_YEAR}.`);
  return normalized;
}

// Avisos de vencimento por lançamento: quantos dias antes avisar (0 = no dia, 1, 3). Ausente = não mexe.
export const REMINDER_DAY_CHOICES = [3, 1, 0];
export function reminderDaysList(value) {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new InputError("Escolha os avisos de vencimento em uma lista.");
  if (value.some((day) => !(typeof day === "number" || (typeof day === "string" && day.trim() !== "")))) throw new InputError("Os avisos podem ser 3 dias antes, 1 dia antes ou no dia.");
  const days = [...new Set(value.map(Number))];
  if (days.some((day) => !REMINDER_DAY_CHOICES.includes(day))) throw new InputError("Os avisos podem ser 3 dias antes, 1 dia antes ou no dia.");
  return REMINDER_DAY_CHOICES.filter((day) => days.includes(day));
}

// Foto de perfil: só data URL de imagem raster (png/jpeg/webp) em base64 válido e com a assinatura real do formato.
// Impede guardar HTML/script ou lixo disfarçado de imagem; SVG nunca é aceito.
export const MAX_PROFILE_PHOTO_LENGTH = 120000;
export function isProfilePhoto(value) {
  if (typeof value !== "string" || value.length > MAX_PROFILE_PHOTO_LENGTH) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (match[2].length % 4 !== 0 || bytes.length < 12) return false;
  if (match[1] === "png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (match[1] === "jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
}
