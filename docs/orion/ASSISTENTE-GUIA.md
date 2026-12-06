# Assistente financeiro — guia de ativação, riscos e reversão

Estado: **código no ar, recurso DESLIGADO**. Nada muda para ninguém até a chave ser ligada.

## O que é
Chat dentro do app (menu "Assistente") que responde perguntas sobre as finanças da própria pessoa. **Somente leitura**: não cria, edita nem apaga nada. O Claude roda no servidor (a chave nunca vai ao navegador) e só enxerga dados por 5 ferramentas: resumo, lançamentos, contas, gastos por categoria e "posso comprar?". Os números vêm do cálculo do app (`finance-core.js`, testado contra o do frontend), nunca do modelo.

## Como ligar (passo a passo)
1. Crie uma chave em console.anthropic.com (com limite de gasto definido lá também).
2. No Render → serviço da API → Environment, crie `ANTHROPIC_API_KEY` (só lá; nunca em chat, código ou GitHub). Faça o redeploy.
3. No painel Admin → Recursos → "Assistente": defina o público **"Apenas administradores"** e depois ative.
4. Entre como admin, abra "Assistente", leia e aceite o termo, faça perguntas de teste.
5. Só depois de validar, mude o público para todos (ou premium).

Variáveis opcionais (Render): `ASSISTANT_MODEL` (padrão `claude-opus-5-5`), `ASSISTANT_EFFORT` (padrão `medium`), `ASSISTANT_MAX_TOKENS` (4000), `ASSISTANT_MONTHLY_BUDGET_USD` (padrão **10**), `ASSISTANT_DAILY_REQUESTS_PER_USER` (40), `ASSISTANT_REQUESTS_PER_MINUTE` (8), `ASSISTANT_FALLBACKS=off` para desligar o modelo reserva automático.

## Custo (estimativa, não medida)
Cerca de R$ 0,15–0,20 por pergunta com Opus 5.5; ~R$ 0,09 com Sonnet 5.5; ~R$ 0,005 com Haiku 5.5. O teto mensal (US$ 10 por padrão) bloqueia o assistente para todos quando atingido. Para reduzir custo, troque `ASSISTANT_MODEL` para `claude-sonnet-5-5` ou `claude-haiku-5-5`.

## Proteções implementadas
- Chave desligada por padrão; público "Apenas administradores" no início.
- Identidade e espaço vêm sempre da sessão; o modelo não consegue pedir dados de outra pessoa (testado).
- Texto de lançamentos é tratado como dado, nunca como instrução (injeção de prompt); histórico enviado pelo navegador é saneado (só texto).
- Observações dos lançamentos, e-mail, senha e fotos nunca são enviados (testado).
- Consentimento (LGPD) versionado, revogável; sem consentimento nada sai do servidor.
- Limites por minuto, por pessoa/dia e teto mensal global.
- Registro técnico (tokens, custo, ferramentas) **sem o texto das conversas**, apagado em 180 dias e junto com a conta.
- Erros do provedor viram mensagens genéricas; a chave nunca aparece em resposta ou log.

## Riscos e pendências do dono
- **Termo de consentimento é rascunho**: peça revisão jurídica (`backend/src/assistant-consent.js`; mudar o texto exige subir `ASSISTANT_CONSENT_VERSION`, o que pede novo aceite).
- **Política de Privacidade** precisa citar o provedor de IA (Anthropic) como operador e a finalidade; hoje ainda cita Railway.
- Descrições de lançamentos são enviadas à Anthropic quando a pessoa pergunta; é o que o termo informa.
- Respostas de IA podem errar; o assistente avisa para conferir números importantes.
- Não implementado: ações que escrevem (criar/editar lançamentos), simulações de dívidas, histórico salvo de conversas.

## Como reverter
- Imediato: Admin → Recursos → desative "Assistente" (some do menu, rotas respondem 404).
- Total: remova `ANTHROPIC_API_KEY` no Render. Para apagar o código: reverter os PRs do assistente (backend e chat) no GitHub.
