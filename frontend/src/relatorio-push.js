// Aviso de relatório no aparelho (Web Push). Carregado sob demanda. Sem suporte, sem permissão ou sem chave no servidor,
// nada quebra: o relatório continua chegando no sininho.
const temApi = () => typeof window !== "undefined" && "Notification" in window && "PushManager" in window && Boolean(navigator.serviceWorker);
const limite = (promessa, ms) => Promise.race([promessa, new Promise((resolve) => setTimeout(resolve, ms))]);
const registro = async () => (temApi() ? (await limite(navigator.serviceWorker.ready, 5000)) || null : null);
const assinatura = async () => { try { return (await (await registro())?.pushManager.getSubscription()) || null; } catch { return null; } };

export function chaveParaBytes(chave) {
  const texto = atob(chave.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(chave.length / 4) * 4, "="));
  return Uint8Array.from(texto, (letra) => letra.charCodeAt(0));
}

// "servidor" (push ainda não configurado) | "instalar" | "sem-suporte" | "negado" | "desligado" | "ligado"
export async function estadoPush({ chave, instalado }) {
  if (!chave) return "servidor";
  if (!instalado) return "instalar";
  if (!temApi()) return "sem-suporte";
  if (Notification.permission === "denied") return "negado";
  return Notification.permission === "granted" && (await assinatura()) ? "ligado" : "desligado";
}
// Tem de ser chamado direto no toque da pessoa: o navegador só mostra o pedido assim.
export async function pedirPermissao({ chave, instalado }) {
  if (!chave || !instalado || !temApi()) return "indisponivel";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return "denied"; }
}
const enviar = (api, sub) => { const { endpoint, keys } = sub.toJSON(); return api("/api/push/devices", { method: "POST", body: JSON.stringify({ endpoint, keys }) }); };
export async function ligarAparelho(api, chave) {
  if (!temApi() || Notification.permission !== "granted") return false;
  const manager = (await registro())?.pushManager;
  if (!manager) return false;
  const opcoes = { userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave) };
  let sub;
  try { sub = await manager.subscribe(opcoes); } catch {
    // Assinatura antiga, feita com outra chave do servidor: refaz.
    const antiga = await manager.getSubscription();
    if (!antiga) return false;
    await antiga.unsubscribe();
    sub = await manager.subscribe(opcoes);
  }
  return (await enviar(api, sub)).registrado === true;
}
export async function desligarAparelho(api) {
  const sub = await assinatura();
  if (!sub) return;
  await api("/api/push/devices", { method: "DELETE", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}
// Envio de verdade, para os aparelhos da pessoa. Devolve a frase que a tela mostra.
export async function enviarTeste(api, fuso) {
  const { enviados } = await api("/api/push/test", { method: "POST", body: JSON.stringify({ fuso }) });
  if (!enviados) return "Nenhum aparelho recebeu o aviso. Confira se o aviso está ligado neste aparelho: desligue, ligue de novo e repita o teste.";
  return `Aviso de teste enviado para ${enviados} ${enviados === 1 ? "aparelho" : "aparelhos"}.`;
}
// Ao abrir o app: liga este aparelho à sessão de agora (ou o solta, se quem entrou não usa os relatórios).
export async function sincronizarAparelho(api) {
  if (!temApi() || Notification.permission !== "granted") return;
  const sub = await assinatura();
  if (sub) await enviar(api, sub).catch(() => undefined);
}
