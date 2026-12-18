// Ordem das contas na aba Contas: salva por usuário (e por espaço) neste aparelho, como a escolha Principal/Total.
export const orderKey = (userId, spaceId) => `finanflow_accounts_order_${userId || "anon"}_${spaceId || "none"}`;

export function loadOrder(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

export function saveOrder(key, ids) {
  try { localStorage.setItem(key, JSON.stringify(ids.map(String))); } catch { /* sem armazenamento: a ordem vale só nesta sessão */ }
}

// Contas com posição salva vêm primeiro, na ordem salva; as novas (sem posição) ficam no fim, na ordem de criação.
export function sortByOrder(items, order) {
  const position = new Map(order.map((id, index) => [String(id), index]));
  return items
    .map((item, index) => ({ item, index, at: position.has(String(item._id)) ? position.get(String(item._id)) : null }))
    .sort((a, b) => {
      if (a.at !== null && b.at !== null) return a.at - b.at;
      if (a.at !== null) return -1;
      if (b.at !== null) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

export function moveItem(ids, from, to) {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
