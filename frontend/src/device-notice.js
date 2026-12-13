// Notificação do aparelho (opcional). Carregado só quando preciso. Não é push: só aparece quando o
// app é aberto; se o aparelho bloquear, o aviso dentro do app continua valendo.
export function deviceNoticeState() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission; // "default" | "granted" | "denied"
}
export async function enableDeviceNotice() {
  if (deviceNoticeState() === "unsupported") return "unsupported";
  try { return await Notification.requestPermission(); } catch { return "denied"; }
}
export async function showDigest(text) {
  if (deviceNoticeState() !== "granted") return false;
  const options = { body: text, icon: "/icons/finanflow-192.png", tag: "finanflow-vencimentos" };
  try {
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration) await registration.showNotification("FinanFlow: vencimentos", options);
    else new Notification("FinanFlow: vencimentos", options);
    return true;
  } catch { return false; }
}
