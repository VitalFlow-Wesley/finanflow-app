// "Adicionar falando" aparece quando o assistente está ativado para a pessoa E ela autorizou, em uma
// chave válida (não revogada, não vencida), a permissão de criar lançamentos. Sem isso, fica escondida.
export function assistantCanAdd(keys, now = Date.now()) {
  return Array.isArray(keys) && keys.some((key) => key
    && !key.revokedAt
    && key.state !== "vencida"
    && !(key.expiresAt && new Date(key.expiresAt).getTime() <= now)
    && Array.isArray(key.permissions) && key.permissions.includes("create"));
}
