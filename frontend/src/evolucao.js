// "Evolução financeira" do Início: resultado (receitas menos saídas) do mês atual dia a dia, ou dos últimos meses.
// Mesma conta do cartão de saldo: pago + pendente, sem metas, sem transferências e sem as próprias lançadas à mão (`fora`).
const FORA = ["meta", "transferencia", "transferencia_enviada", "transferencia_recebida", "pagamento_fatura"];
const doisDigitos = (n) => String(n).padStart(2, "0");
export function pontosDaEvolucao(lancamentos, meses, mes, fora) {
  const [ano, numero] = mes.split("-").map(Number), ultimoDia = new Date(ano, numero, 0).getDate();
  const marcados = [1, 8, 15, 22, ultimoDia]; // dias escritos embaixo do gráfico
  const pontos = meses === 1
    ? Array.from({ length: ultimoDia }, (_, i) => ({ key: `${mes}-${doisDigitos(i + 1)}`, label: marcados.includes(i + 1) ? String(i + 1) : "", value: 0 }))
    : Array.from({ length: meses }, (_, i) => {
        const data = new Date(ano, numero - meses + i, 1);
        return { key: `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}`, label: new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(data).replace(".", ""), value: 0 };
      });
  const porChave = new Map(pontos.map((ponto) => [ponto.key, ponto]));
  let movimentos = 0;
  for (const item of lancamentos) {
    if (FORA.includes(item.type) || fora?.has(String(item._id))) continue;
    const ponto = porChave.get(String(item.date || "").slice(0, meses === 1 ? 10 : 7));
    if (!ponto) continue;
    movimentos += 1;
    ponto.value += (item.type === "receita" ? 1 : -1) * Number(item.amount || 0);
  }
  // No mês, cada dia mostra o acumulado até ele; o último é o resultado do mês.
  if (meses === 1) pontos.forEach((ponto, i) => { if (i) ponto.value += pontos[i - 1].value; });
  for (const ponto of pontos) ponto.value = Math.round(ponto.value * 100) / 100; // sem sobra de centavo de ponto flutuante
  return { pontos, movimentos };
}
