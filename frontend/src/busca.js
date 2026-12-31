// Busca do Ctrl+K: procura só no que já está carregado do espaço atual (individual ou casal). Nada vai para fora do aparelho.
export const normaliza = (texto) => String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const POR_GRUPO = 8;

// `on` traz os recursos ligados para a pessoa: o que está desligado não aparece.
export function destinos(on = {}) {
  const tela = (id, titulo, detalhe, termos = "", chave = "") => ({ grupo: "Telas", id, titulo, detalhe, termos, chave });
  const acao = (id, titulo, detalhe, termos = "", chave = "") => ({ grupo: "Ações", id, titulo, detalhe, termos, chave });
  return [
    acao("lancamento", "Novo lançamento", "Abre o formulário; você confere e salva", "adicionar criar gasto despesa receita"),
    acao("transferir", "Transferir", "Entre suas contas ou para outra pessoa", "transferencia enviar pix", "transferir"),
    tela("Início", "Início", "Saldo e resumo", "home principal painel"),
    tela("Lançamentos", "Lançamentos", "Seu extrato do mês", "movimentacoes despesas receitas pendentes"),
    tela("Contas", "Contas", "Contas, cartões e faturas", "bancos cartoes credito fatura limite saldo"),
    tela("Planejamento", "Planejamento", "Metas, limites e compras", "reservas dividas", "planejamento"),
    tela("Relatórios", "Relatórios", "Gráficos e comparativos", "analise resumo", "relatorios"),
    tela("Assistente", "Assistente", "Lance e consulte escrevendo ou falando", "agente ajuda voz"),
    tela("Importar extrato", "Importar extrato", "Arquivo do banco (OFX ou CSV)", "ofx csv arquivo"),
    tela("Conectar assistente", "Conectar meu assistente", "Chave de acesso", "chave api"),
    tela("Casal", "Espaço do casal", "Convite e finanças a dois", "parceiro convite"),
    tela("Configurações", "Configurações", "Segurança, avisos, Lixeira e dados", "ajustes lixeira tema segurança senha biometria histórico suporte manual tour exportar"),
    tela("Perfil", "Perfil", "Seus dados, ID e sair da conta", "nome foto id sair"),
  ].filter((item) => !item.chave || on[item.chave] !== false);
}

const palavras = (texto) => normaliza(texto).split(/[^a-z0-9]+/).filter(Boolean);
const numero = (valor) => Number(valor || 0).toFixed(2).replace(".", ",");

// Pontos de um item para o texto digitado: 0 = não serve. Todas as palavras precisam bater em algum lugar.
function pontos(termos, { titulo, extras = "", valor, data = "" }) {
  const doTitulo = palavras(titulo), outras = palavras(extras);
  let soma = 0;
  for (const termo of termos) {
    if (doTitulo.some((p) => p.startsWith(termo.texto))) soma += 3;
    else if (outras.some((p) => p.startsWith(termo.texto))) soma += 2;
    else if (termo.valor && valor !== undefined && numero(valor).startsWith(termo.valor)) soma += 2;
    else if (/^\d+\/\d*(\/\d*)?$/.test(termo.texto) && data.startsWith(termo.texto)) soma += 2;
    else if (termo.texto.length > 2 && /^[a-z]+$/.test(termo.texto) && normaliza(`${titulo} ${extras}`).includes(termo.texto)) soma += 1;
    else return 0;
  }
  return soma;
}
function termosDe(texto) {
  return normaliza(texto).replace(/r\$/g, " ").split(/\s+/).filter((t) => /[a-z0-9]/.test(t)).map((t) => {
    // "1.234,56" e "87.4" viram o mesmo formato do valor guardado
    const valor = /^[\d.,]+$/.test(t) ? (/^\d+\.\d{1,2}$/.test(t) ? t.replace(".", ",") : t.replaceAll(".", "")) : "";
    return { texto: valor ? t : t.replace(/^[^a-z0-9]+|[^a-z0-9/]+$/g, ""), valor };
  });
}

export function buscar(texto, { transactions = [], accounts = [], cards = [], plans = [], limits = [], destinos: lugares = [], hoje = "" }) {
  const termos = termosDe(texto);
  const grupos = new Map(["Ações", "Telas", "Contas", "Cartões", "Planejamento", "Lançamentos"].map((g) => [g, []]));
  if (!termos.length) {
    if (!String(texto || "").trim()) for (const item of lugares) grupos.get(item.grupo).push(item);
    return fechar(grupos);
  }
  const por = (grupo, item, campos) => { const p = pontos(termos, campos); if (p) grupos.get(grupo).push({ ...item, grupo, pontos: p }); };
  for (const item of lugares) por(item.grupo, item, { titulo: item.titulo, extras: item.termos });
  const nomes = new Map(accounts.map((conta) => [String(conta._id), conta.name || "Conta"]));
  for (const conta of accounts) por("Contas", { id: String(conta._id), titulo: conta.name || "Conta", detalhe: conta.archived ? "Conta arquivada" : "Conta" }, { titulo: conta.name });
  for (const cartao of cards) { nomes.set(String(cartao._id), cartao.name); por("Cartões", { id: String(cartao._id), titulo: cartao.name, detalhe: cartao.archived ? "Cartão arquivado" : "Cartão de crédito" }, { titulo: cartao.name, extras: "cartao credito fatura" }); }
  if (lugares.some((item) => item.id === "Planejamento")) {
    for (const meta of transactions) if (meta.type === "meta") por("Planejamento", { id: String(meta._id), alvo: "meta", titulo: meta.description, detalhe: "Meta ou reserva", valor: meta.amount }, { titulo: meta.description, extras: "meta reserva", valor: meta.amount });
    for (const plano of plans) por("Planejamento", { id: String(plano._id), alvo: "plano", titulo: plano.item, detalhe: "Compra planejada", valor: plano.total }, { titulo: plano.item, extras: "compra plano", valor: plano.total });
    for (const limite of limits) por("Planejamento", { id: String(limite._id || limite.category), alvo: "limite", titulo: limite.category, detalhe: "Limite por categoria", valor: limite.limit }, { titulo: limite.category, extras: "limite", valor: limite.limit });
  }
  for (const item of transactions) {
    if (item.type === "meta") continue;
    const data = String(item.date || "").split("-").reverse().join("/");
    const conta = [item.accountId, item.toAccountId, item.cardId].map((id) => id && nomes.get(String(id))).filter(Boolean).join(" → ");
    por("Lançamentos", { id: String(item._id), titulo: item.description, detalhe: [data, item.category, conta].filter(Boolean).join(" · "), valor: item.amount, item },
      { titulo: item.description, extras: `${item.category || ""} ${conta}`, valor: item.amount, data });
  }
  const longe = (r) => (r.item && hoje ? Math.abs(Date.parse(r.item.date) - Date.parse(hoje)) || 0 : 0);
  for (const lista of grupos.values()) lista.sort((a, b) => b.pontos - a.pontos || longe(a) - longe(b));
  return fechar(grupos);
}
const fechar = (grupos) => [...grupos].filter(([, itens]) => itens.length).map(([grupo, itens]) => (grupo === "Telas" ? { grupo, itens, resto: 0 } : { grupo, itens: itens.slice(0, POR_GRUPO), resto: Math.max(0, itens.length - POR_GRUPO) }));
