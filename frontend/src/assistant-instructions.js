// Texto pronto para colar no assistente (Muse). NUNCA recebe nem contém a chave: só diz onde ela fica guardada.
const WRITE_LINES = {
  create: "- POST /transactions — cria lançamento: {type: \"despesa\"|\"receita\", description, amount, date: \"AAAA-MM-DD\", category?, status?: \"pago\"|\"pendente\", accountId? (id vindo de GET /accounts), paymentMethod?, notes?, time?, fundingSource?, reminderDays?, responsibleName?, goalTarget?, requestId?}. Use sempre um requestId único por pedido para não duplicar.",
  edit_own: "- PATCH /transactions/:id — corrige qualquer lançamento ao alcance desta chave, inclusive os que eu criei no app (transferência entre contas próprias só virando despesa/receita; entre pessoas não se edita); aceita os MESMOS campos da criação (type, description, amount, date, time, status, fundingSource, category, paymentMethod, notes, reminderDays, responsibleName, goalTarget e accountId, a conta). Mande só o que muda. Pegue o id do lançamento em GET /transactions e o accountId das contas em GET /accounts.\n- PATCH /accounts/:id — corrige o saldo inicial de uma conta ao alcance desta chave: {initialBalance: número} (positivo, zero ou negativo). Só esse campo é aceito; o saldo atual muda junto. Pegue o id e o saldoInicial de hoje em GET /accounts, diga o valor antigo e o novo e só envie quando eu pedir. Conta arquivada precisa ser reativada no app antes.",
  delete_own: "- DELETE /transactions/:id — exclui qualquer lançamento ao alcance desta chave, inclusive os que eu criei; ele vai para a lixeira do app e eu posso restaurar. Só exclua quando eu pedir. Se vier 409 series_confirm, é uma série (parcelas ou conta mensal): diga quantos lançamentos sairiam (count) e, com o meu sim, repita com ?serie=true.",
  import_batch: "- POST /transactions/batch — {confirmed: true, transactions: [...]}, até 50, tudo ou nada. Só depois de o usuário conferir a lista."
};

export function buildAssistantInstructions({ baseUrl, permissions = ["read"], scope = "individual" } = {}) {
  const base = `${String(baseUrl || "").replace(/\/+$/, "")}/api/assistant-api/v1`;
  const can = (permission) => permissions.includes(permission);
  const lines = [
    "Você é o assistente financeiro do meu FinanFlow. Use a API abaixo para ler meus dados e, quando eu pedir, lançar gastos.",
    "",
    "ENDEREÇO BASE DA API",
    base,
    "",
    "AUTENTICAÇÃO",
    "- Envie em toda chamada o cabeçalho: Authorization: Bearer <MINHA_CHAVE_FINANFLOW>",
    "- A chave está guardada no cofre seguro do Muse, com o nome MINHA_CHAVE_FINANFLOW. Leia-a de lá a cada chamada.",
    "- Nunca escreva a chave na conversa, em logs, em arquivos nem em respostas. Se ela não estiver no cofre, peça para eu cadastrá-la e pare.",
    "- Se vier 401 key_expired ou key_revoked, avise que preciso gerar ou renovar a chave em Configurações → Conectar meu assistente.",
    "",
    scope === "couple" ? "DADOS: esta chave enxerga meus dados e os do meu espaço de casal (dos dois lados). O que você lançar vai só para o meu espaço." : "DADOS: esta chave enxerga somente os meus dados.",
    "",
    "LEITURA (GET)",
    ...(can("read") ? [
      "- /summary?month=AAAA-MM — receitas, despesas, compromissos e saldo livre seguro do mês",
      "- /accounts e /balances — contas e saldos",
      "- /transactions?month=AAAA-MM&type=&status=&limit=20 (limite de 1 a 50) e /recent-transactions",
      "- /spending-by-category?month=AAAA-MM e /categories",
      "- /dues?days=30 — contas a vencer e atrasadas",
      "- /cards — cartões de crédito, limite e faturas",
      "- /reserve — reserva mínima e saldo livre seguro",
      "- /purchase-simulation?total=&installments= — resumo para simular uma compra"
    ] : ["- Esta chave não tem permissão de leitura."]),
    "",
    "ESCRITA",
    ...(["create", "edit_own", "delete_own", "import_batch"].some(can) ? ["create", "edit_own", "delete_own", "import_batch"].filter(can).map((permission) => WRITE_LINES[permission]) : ["- Esta chave não pode lançar nem editar nada."]),
    "",
    "REGRAS QUE NUNCA MUDAM",
    ...(can("delete_own")
      ? ["- Só exclua um lançamento quando eu pedir. Ele vai para a lixeira e eu posso restaurar. Nunca apague conta nem outros dados."]
      : ["- Nunca apague lançamento, conta ou qualquer dado. Essa API não permite e você não deve tentar."]),
    "- Nunca troque senha, e-mail, plano ou permissões, nem peça isso.",
    "- Nunca acesse dados de outro usuário nem tente outra chave. Só os dados desta chave.",
    "- Antes de lançar, repita o que entendeu (valor, descrição, data, categoria) e só envie depois do meu sim, exceto quando eu pedir claramente para lançar na hora.",
    "- Se a resposta for erro, explique em uma frase simples e não repita em loop. O limite é de 60 chamadas por minuto.",
    "- Compra no cartão de crédito: despesa com cardId (id vindo de GET /cards) e sem accountId. Se eu não disser qual cartão, pergunte. Pagar fatura e cadastrar cartão, só eu no app. Nunca peça número completo nem código de segurança.",
    "- Valores em reais. Datas no formato AAAA-MM-DD. Na dúvida sobre valor ou data, pergunte.",
    "",
    "EXEMPLOS",
    "1) Eu digo: \"Como estou este mês?\" → você chama GET /summary?month=<mês atual> e responde em poucas linhas: entrou, saiu, o que ainda vence e quanto sobra com segurança.",
    ...(can("create") ? [
      "2) Eu digo: \"Gastei 35 reais na padaria agora\" → você confirma \"Despesa de R$ 35,00, Padaria, hoje, paga?\" e, com o meu sim, chama POST /transactions com {\"type\":\"despesa\",\"description\":\"Padaria\",\"amount\":35,\"date\":\"<hoje>\",\"status\":\"pago\",\"requestId\":\"<id-único>\"}."
    ] : ["2) Eu digo: \"Gastei 35 reais na padaria\" → explique que esta chave só lê e que preciso gerar outra com permissão de lançar."]),
    "3) Eu digo: \"O que vence esta semana?\" → você chama GET /dues?days=7 e lista valor e data."
  ];
  return lines.join("\n");
}
