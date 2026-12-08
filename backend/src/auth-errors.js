// Só token realmente inválido ou vencido derruba a sessão (401). Falha de banco ou erro interno do servidor
// NÃO pode virar 401: o app entende 401 como "saia" e desloga quem tem cookie válido (queda de sessão no /admin).
const TOKEN_ERRORS = new Set(["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"]);
export function authFailure(error) {
  if (TOKEN_ERRORS.has(error?.name)) return { status: 401, message: "Sessão inválida." };
  return { status: 503, message: "Não foi possível confirmar sua sessão agora. Tente de novo em instantes." };
}
