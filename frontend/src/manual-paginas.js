// Conteúdo do manual dentro do app: textos do manual aprovado em 27/12/2026
// (19 slides; aqui entram as páginas de tela, etapas 1 a 4). Só dados de teste nas imagens.
// Este arquivo é importado só pelo Manual.jsx (lazy), fora do carregamento inicial.

export const ETAPAS_MANUAL = [
  { id: "entrar", numero: 1, titulo: "Entrar", texto: "Login e digital" },
  { id: "lancar", numero: 2, titulo: "Lançar", texto: "Falando ou na mão" },
  { id: "organizar", numero: 3, titulo: "Organizar", texto: "Contas, carteira, cofre e casal" },
  { id: "decidir", numero: 4, titulo: "Decidir", texto: "Planejamento e relatórios" },
];

export const PAGINAS_MANUAL = [
  {
    id: "entrar",
    etapa: "entrar",
    titulo: "Entrar no FinanFlow",
    intro: "A tela de entrada reúne e-mail, Google e digital, com o selo do último jeito usado.",
    imagem: "entrar",
    legenda: "Tela de entrada",
    passos: [
      "Digite e-mail e senha e toque em Entrar, ou Continue com Google.",
      "“Lembrar de mim” ligado mantém a sessão por 30 dias.",
      "Esqueceu a senha? O link fica logo abaixo do campo de senha.",
      "Primeira vez: Criar conta pede nome, e-mail e senha de 12+ caracteres.",
    ],
  },
  {
    id: "digital",
    etapa: "entrar",
    titulo: "Entrar com a digital",
    intro: "Depois da primeira entrada, o app pergunta se quer ativar a digital ou o Face ID.",
    imagem: "digital",
    legenda: "Entrada com digital",
    passos: [
      "Ative uma vez, dentro do app, confirmando com a digital do aparelho.",
      "Nas próximas entradas, toque em Digital e pronto: sem digitar senha.",
      "O selo “Último usado” mostra o jeito que você usou da última vez.",
    ],
  },
  {
    id: "inicio",
    etapa: "lancar",
    titulo: "A tela inicial",
    intro: "Saldo total, receitas e despesas do mês e os atalhos de cada ação, tudo de cara.",
    imagem: "inicio",
    legenda: "Início",
    passos: [
      "O cartão marinho mostra o saldo; o olho esconde os valores.",
      "Atalhos: Nova transação, Transferir, Relatórios, Planejamento e Espaço do casal.",
      "Lançamentos recentes logo abaixo; barra inferior com Início, Lançamentos, Novo, Contas e Configurações.",
    ],
  },
  {
    id: "falando",
    etapa: "lancar",
    titulo: "Lançar falando",
    intro: "Fale o gasto do jeito que você fala; o app monta o lançamento e você confirma.",
    imagem: "falando",
    legenda: "Adicionar falando",
    passos: [
      "Toque em Novo e escolha Lançamento, ou use o microfone.",
      "Toque em Falar gasto e diga, por exemplo: “gastei 45 reais na farmácia”.",
      "Confira a frase, corrija se precisar e toque em Montar lançamento.",
      "Nada é salvo sem o seu toque em Salvar; nenhum áudio é gravado ou enviado.",
    ],
  },
  {
    id: "menu-novo",
    etapa: "lancar",
    titulo: "O menu Novo",
    intro: "O botão Novo abre em leque só o que funciona para você: lançar, transferir, planejar e importar.",
    imagem: "menu-novo",
    legenda: "Menu Novo aberto",
    passos: [
      "Lançamento: receita ou despesa na mão, com conta, categoria e data.",
      "Transferir: entre suas contas ou para outra pessoa pelo ID.",
      "Importar extrato e Conectar meu assistente ficam no mesmo leque.",
      "Toque no X para fechar sem fazer nada.",
    ],
  },
  {
    id: "contas",
    etapa: "organizar",
    titulo: "Contas e transferência",
    intro: "Suas contas em um lugar: saldo de cada uma, conta principal e transferência sem virar receita nem despesa.",
    imagem: "contas",
    legenda: "Contas",
    passos: [
      "Em Contas, veja o saldo total e o de cada conta (até 6 ativas).",
      "Toque em Transferência, escolha de onde sai e para onde vai, valor e confirme.",
      "Entre suas contas é só controle: não mexe no total.",
      "Para outra pessoa, o pedido chega para ela aceitar ou recusar; pendente não mexe em saldo.",
    ],
  },
  {
    id: "carteira-cofre",
    etapa: "organizar",
    titulo: "Carteira e cofre",
    intro: "Dinheiro fora do banco também entra: na carteira, no cofre de casa ou na empresa.",
    imagem: "carteira-cofre",
    legenda: "Nova conta: Banco, Carteira ou Cofre",
    passos: [
      "Em Contas, toque em Nova conta e escolha onde o dinheiro fica: Banco, Carteira ou Cofre.",
      "Carteira é o dinheiro que você carrega; Cofre é o guardado em casa ou na empresa.",
      "Fora do banco, só o nome é opcional (ex.: Cofre da empresa) e o saldo inicial.",
      "Ela entra no saldo total e aceita lançamento e transferência, igual a uma conta de banco.",
    ],
  },
  {
    id: "casal",
    etapa: "organizar",
    titulo: "Espaço do casal",
    intro: "Saldo compartilhado e metas em comum, com cada um mantendo o seu individual.",
    imagem: "casal",
    legenda: "Espaço do casal",
    passos: [
      "Abra o Espaço do casal em Configurações e convide pelo ID do parceiro.",
      "Aceito o convite, os dois veem o saldo compartilhado e as metas em comum.",
      "Termos claros: no casal, cada um vê tudo do outro no espaço compartilhado.",
    ],
  },
  {
    id: "extrato",
    etapa: "organizar",
    titulo: "Importar o extrato do banco",
    intro: "Traga o extrato OFX ou CSV e confira lançamento por lançamento antes de salvar.",
    imagem: "extrato",
    legenda: "Importar extrato",
    passos: [
      "Em Novo, toque em Importar extrato e escolha o arquivo do banco.",
      "O app separa receita e despesa e sugere a categoria de cada item.",
      "Desmarque o que não quer, ajuste a categoria e confirme a importação.",
      "Um mês por vez, até 300 lançamentos; repetidos são separados para não duplicar.",
    ],
  },
  {
    id: "relatorios",
    etapa: "decidir",
    titulo: "Relatórios inteligentes",
    intro: "O fechamento das suas contas chega sozinho: curto no sininho, completo em Relatórios.",
    imagem: "relatorios",
    legenda: "Relatório diário",
    passos: [
      "Ative em Configurações → Relatórios inteligentes e escolha diário, semanal ou mensal e o horário.",
      "O aviso mostra o resumo direto; tocando, abre o relatório completo.",
      "O relatório aponta atenção, o que fazer, maiores gastos e próximos 7 dias.",
      "No fim ele pergunta: “Falta adicionar alguma coisa?”.",
    ],
  },
  {
    id: "assistente",
    etapa: "decidir",
    titulo: "Assistente FinanFlow",
    intro: "Pergunte sobre seus gastos e receba resposta com os seus números reais, sem inventar valor.",
    imagem: "assistente",
    legenda: "Assistente",
    passos: [
      "Abra o Assistente pelo menu Novo.",
      "Use as sugestões rápidas ou escreva a pergunta.",
      "Ele só consulta os dados: não altera lançamento nenhum.",
      "Fora do que sabe responder, ele diz que não entendeu — nunca chuta.",
    ],
  },
  {
    id: "configuracoes",
    etapa: "decidir",
    titulo: "Configurações",
    intro: "Segurança, espaço do casal, avisos, aplicativo e dados, cada função num lugar só.",
    imagem: "configuracoes",
    legenda: "Configurações",
    passos: [
      "Perfil fica no menu da sua foto: nome, foto, ID único e sair da conta.",
      "Senha e biometria protege o acesso; Proteção financeira guarda o valor mínimo livre.",
      "Histórico mostra quem alterou o quê; a Lixeira restaura o que foi excluído.",
      "Em Avisos ficam os relatórios inteligentes e os lembretes de vencimento.",
    ],
  },
];

export const RESUMO_MANUAL = [
  { titulo: "Lançar sem esforço", texto: "Falando, na mão ou pelo extrato do banco, em segundos." },
  { titulo: "Saldo que bate", texto: "Contas, transferência e conferência com o extrato real." },
  { titulo: "Decisão com número", texto: "Planejamento, relatórios e assistente usando só os seus dados." },
];
