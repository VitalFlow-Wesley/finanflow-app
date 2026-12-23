// Meta ativa: tem valor definido (goalTarget) e ainda não foi alcançada. Com várias, vale a criada por último.
export function metaAtiva(transactions = []) {
  const ativas = transactions
    .filter((item) => item.type === "meta" && Number(item.goalTarget) > 0 && Number(item.amount || 0) < Number(item.goalTarget))
    .sort((a, b) => String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || "")));
  if (!ativas.length) return null;
  const guardado = Number(ativas[0].amount || 0);
  const alvo = Number(ativas[0].goalTarget);
  // Mesmo arredondamento do Planejamento, mas 100% só quando a meta foi mesmo alcançada (e aí ela deixa de ser ativa).
  return { nome: String(ativas[0].description || "").trim(), guardado, alvo, pct: Math.min(99, Math.round((guardado / alvo) * 100)) };
}
