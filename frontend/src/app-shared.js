import { localToday } from "./form-state.js";
import { formatBRL, formatBRLNegative } from "./brl.js";

export function getApiUrl() {
  return import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "") : "";
}

export const API_URL = getApiUrl();

export const today = localToday();

export const currentMonthKey = today.slice(0, 7);

export const MAX_MONEY = 1_000_000_000_000;

export const countLabel = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function money(value) {
  return formatBRL(value);
}
export const moneyNegative = formatBRLNegative;

export function moneyOrWaiting(value, hasData) {
  return hasData ? money(value) : "Aguardando dados";
}

export function monthDate(monthKey) {
  const [year, month] = String(monthKey || currentMonthKey).split("-").map(Number);
  return new Date(year, Math.max(0, (month || 1) - 1), 1, 12);
}

export function monthLabel(monthKey, style = "long") {
  return new Intl.DateTimeFormat("pt-BR", { month: style, year: "numeric" }).format(monthDate(monthKey)).replace(".", "");
}

export function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("finanflow_user") || "null");
  } catch {
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    return null;
  }
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  try {
    return await apiAttempt(path, options, /^\/api\/auth\/(login|register|session|verify-email|resend-confirmation|passkey\/)/.test(path) ? 75000 : 15000);
  } catch (error) {
    if (!canRetry || !error.retryable) throw error;
    return apiAttempt(path, options, 60000);
  }
}

export async function apiAttempt(path, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && readStoredUser() && path !== "/api/auth/login") { window.finanflow401 = data.message; window.dispatchEvent(new Event("finanflow:unauthorized")); }
      const failure = new Error(data.message || "A API não conseguiu concluir esta operação.");
      if (data.code) failure.code = data.code;
      if (data.code === "TRIAL_EXPIRED") window.dispatchEvent(new Event("finanflow:expired"));
      if (data.code === "PLAN_REQUIRED") window.dispatchEvent(new Event("finanflow:plan"));
      throw failure;
    }
    return data;
  } catch (error) {
    if (error.name === "AbortError") throw retryableError("A API demorou para responder. Tente novamente.");
    if (error instanceof TypeError) throw retryableError("Não foi possível conectar à API. Verifique sua internet e tente novamente.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function retryableError(message) {
  const error = new Error(message);
  error.retryable = true;
  return error;
}

// Transferências: entre contas próprias ("transferencia") e entre pessoas (enviada/recebida). Nenhuma é receita nem despesa.
export const isPersonTransfer = (item) => item?.type === "transferencia_enviada" || item?.type === "transferencia_recebida";
// Pagamento de fatura também só muda dinheiro de lugar: a despesa já foi contada na compra.
export const isAnyTransfer = (item) => item?.type === "transferencia" || item?.type === "pagamento_fatura" || isPersonTransfer(item);
