// Textos do lote de Lançamentos: a pergunta antes e o resultado depois, sempre com os números de verdade.
const n = (total, um, muitos) => `${total} ${total === 1 ? um : muitos}`;

export function textoDoResultado({ action, done, unchanged = 0, removed = 0, refused = [] }) {
  const partes = [];
  if (action === "excluir" ? removed : done) {
    partes.push({
      pagar: `${n(done, "lançamento marcado como pago ou recebido", "lançamentos marcados como pagos ou recebidos")}.`,
      pendente: `${n(done, "lançamento voltou", "lançamentos voltaram")} para pendente.`,
      excluir: `${n(removed, "lançamento foi", "lançamentos foram")} para a Lixeira, em Configurações.`,
    }[action]);
  } else partes.push("Nada mudou.");
  if (unchanged) partes.push(`${n(unchanged, "já estava", "já estavam")} assim.`);
  if (refused.length) partes.push(`${n(refused.length, "ficou", "ficaram")} de fora: ${[...new Set(refused.map((item) => item.reason))].join(" ")}`);
  return partes.join(" ");
}

export function perguntaDoLote(action, { itens = [], preview }, money) {
  if (action === "excluir") {
    const { marked, total, refused } = preview;
    return {
      eyebrow: "Excluir lançamentos",
      title: `Excluir ${n(total, "lançamento", "lançamentos")}?`,
      description: `${n(total, "lançamento vai", "lançamentos vão")} para a Lixeira, em Configurações, onde dá para restaurar.${refused.length ? ` ${n(refused.length, "marcado fica", "marcados ficam")} de fora: ${[...new Set(refused.map((item) => item.reason))].join(" ")}` : ""}`,
      note: total > marked ? `Você marcou ${marked}, mas há contas em série: a conta fixa leva os meses pendentes (os pagos não marcados ficam) e o parcelamento leva todas as parcelas.` : "Só os lançamentos marcados serão excluídos.",
      confirmLabel: `Excluir ${total}`,
    };
  }
  const pendentes = itens.filter((item) => item.status !== "pago");
  const soma = (receita) => pendentes.filter((item) => (item.type === "receita") === receita).reduce((total, item) => total + Number(item.amount || 0), 0);
  const [entra, sai] = [soma(true), soma(false)];
  return {
    eyebrow: "Confirmar pagamentos",
    title: `Marcar ${n(pendentes.length, "lançamento como pago ou recebido", "lançamentos como pagos ou recebidos")}?`,
    description: `${[entra && `${money(entra)} entram`, sai && `${money(sai)} saem`].filter(Boolean).join(" e ")} do seu saldo agora.`.replace(/entram do seu saldo/, "entram no seu saldo"),
    note: "Valores e datas não mudam. Dá para voltar para pendente depois.",
    confirmLabel: `Marcar ${pendentes.length}`,
    ok: true,
  };
}
