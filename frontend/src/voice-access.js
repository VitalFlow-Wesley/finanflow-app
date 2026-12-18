// "Adicionar falando" aparece quando o assistente está ativado para a pessoa E ela autorizou, em uma
// chave válida (não revogada, não vencida), a permissão de criar lançamentos. Sem isso, fica escondida.
export function assistantCanAdd(keys, now = Date.now()) {
  return Array.isArray(keys) && keys.some((key) => key
    && !key.revokedAt
    && key.state !== "vencida"
    && !(key.expiresAt && new Date(key.expiresAt).getTime() <= now)
    && Array.isArray(key.permissions) && key.permissions.includes("create"));
}

// O botão só aparece onde a voz pode funcionar de verdade: o navegador tem reconhecimento de voz e a política da página libera o microfone.
export function voiceSupported(win = typeof window === "undefined" ? null : window, doc = typeof document === "undefined" ? null : document) {
  if (!win || !(win.SpeechRecognition || win.webkitSpeechRecognition)) return false;
  try { return doc?.featurePolicy?.allowsFeature?.("microphone") !== false; } catch { return true; }
}
