// Confirmação de identidade pelo Google para entrar na Administração (contas sem senha, ou quem prefere o Google).
// Regras puras, sem rede: o servidor chama isto depois de trocar o código e validar a assinatura do id_token no Google.
export const ADMIN_GOOGLE_FRESH_SECONDS = 300;
export function googleConfirmationFailure(profile, user, nowMs = Date.now()) {
  if (!profile?.sub || profile.email_verified !== true) return "Confirme seu e-mail no Google antes de continuar.";
  if (!user?.googleId || String(user.googleId) !== String(profile.sub)) return "Esta conta Google não é a que está ligada ao seu FinanFlow.";
  // Com prompt=login o Google refaz a autenticação; conferimos que o carimbo é recente (auth_time quando vier, senão a emissão do token).
  const stamp = Number.isFinite(Number(profile.auth_time)) && profile.auth_time != null ? Number(profile.auth_time) : Number(profile.iat);
  if (!Number.isFinite(stamp) || nowMs / 1000 - stamp > ADMIN_GOOGLE_FRESH_SECONDS || stamp - nowMs / 1000 > 60) return "Entre no Google de novo para confirmar sua identidade.";
  return "";
}
