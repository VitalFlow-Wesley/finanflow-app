# API de acesso do assistente (Javis) — Fase 2

Permite que um assistente (por exemplo o Javis) leia dados e lance por você **usando uma chave
sua**, com permissões pequenas e revogáveis. Não usa senha, não usa IA paga no servidor e **não há
nenhum segredo neste repositório**: cada chave é gerada por você em *Configurações → Acesso do
assistente* e aparece uma única vez.

## Chave
- Formato `ffk_` + 48 caracteres hexadecimais. No servidor fica **só o hash SHA-256**.
- Enviada em `Authorization: Bearer ffk_...`. Uma chave **não** abre as rotas normais do app, e o
  token de sessão do app **não** vale como chave.
- **Plano:** o assistente é dos planos Plus e Premium (teste grátis vigente e administrador também). No plano Gratuito a chave responde `403 plan_required` e volta a funcionar quando o plano for liberado; listar e revogar continuam abertos.
- Até 5 chaves ativas por pessoa. Revogar vale na hora (`401 key_revoked`).
- **Validade de 90 dias.** Vencida: `401 key_expired` ("A validade desta chave terminou…"). O app avisa nos últimos 7 dias e tem o botão **Renovar**, que gera uma chave nova (mesmas permissões) e mantém o registro da antiga.
- O recurso nasce desligado em banco novo (Admin → Recursos → "Acesso do assistente"). O público agora é **todos os usuários**: uma migração única passa o público de "administradores" para "todos" sem mexer no interruptor (se estiver ligado, vale para todos no deploy; desligar no /admin derruba tudo na hora).
- Cada usuário gera a **própria** chave (90 dias de validade, aviso "vencendo" nos últimos 7). A chave nunca vale para outra pessoa.
- Escopo da chave: **"Só os meus dados"** (padrão) ou **"Espaço do casal"** (os dois lados, e só do casal do qual a pessoa faz parte). O vínculo é conferido a cada chamada: saiu do casal, a chave de casal responde 403 `space_unavailable`. Editar e excluir valem para os lançamentos que a chave alcança: os do dono e, na chave de casal, também os do parceiro. O que a chave **cria** vai sempre para o espaço individual de quem a gerou.

## Permissões (separadas)
| Permissão | Pode |
|---|---|
| `read` | ler contas, categorias, lançamentos e resumos |
| `create` | criar lançamento |
| `edit_own` | editar **qualquer lançamento** ao alcance da chave, inclusive os criados pelo dono no app, e o **saldo inicial** das contas ao alcance da chave |
| `delete_own` | excluir **qualquer lançamento** ao alcance da chave (vai para a lixeira, restaurável no app) |
| `import_batch` | importar lote já conferido (`confirmed: true`) |

**Nunca possível com a chave** (as rotas não existem): trocar senha, apagar conta ou usuário, acessar
outro usuário, alterar plano ou permissões, criar/revogar chaves. Fora da lista abaixo, qualquer
rota de `/api/assistant-api` responde `404 not_available`.

## Endpoints — base `/api/assistant-api/v1`
Leitura (`read`), só do espaço individual do dono da chave (na chave de casal, dos dois lados):
- `GET /accounts`, `GET /balances` — saldo por conta e total. Cada conta traz **`id`** (é o `accountId` que a criação e a edição aceitam), `nome`, `principal`, saldo e se está arquivada.
- `GET /summary?month=AAAA-MM`, `GET /month` — receitas/despesas do mês, compromissos, saldo livre seguro
- `GET /categories` — categorias já usadas
- `GET /transactions?month|from|to&type&status&limit` (limite 1–50) e `GET /recent-transactions` — cada lançamento traz **`id`, `accountId` e todos os campos** do registro (lista na seção *Campos do lançamento*), mais `editavelPeloAssistente` (`false` só em transferência entre pessoas), para conferir antes de editar.
- `GET /spending-by-category?month=`
- `GET /dues?days=30` — contas e dívidas pendentes com vencimento (atrasadas marcadas)
- `GET /cards` — cartões de crédito: `id` (é o `cardId` da compra), limite, usado, disponível e as faturas (`mes` = mês em que fecha, `fecha`, `vence`, `total`, `pago`, `aberto`, `estado`). Só leitura
- `GET /reserve` — reserva mínima, saldo atual e saldo livre seguro
- `GET /purchase-simulation?total=&installments=` — resumo para simulação de compra

Escrita:
- `POST /transactions` (`create`) — campos na seção *Campos do lançamento*. `requestId` evita duplicar. `accountId` precisa ser conta ativa do espaço da chave (o id vem de `GET /accounts`); inexistente, de outro espaço ou arquivada dá `400 Conta inválida…`, **nunca** cai na conta padrão em silêncio.
- `PATCH /transactions/:id` (`edit_own`) — **paridade total com a criação**: aceita todos os campos da criação, com a mesma validação; mande só o que muda. Vale para qualquer origem (app, assistente, importação). Transferência entre pessoas aceita não se edita, nem no app (`409 transfer_locked`); transferência entre contas próprias só se corrige virando despesa ou receita (mande `type`, a conta de destino é limpa). Detalhes e exceções abaixo.
- `DELETE /transactions/:id` (`delete_own`) — qualquer lançamento ao alcance da chave. Em série vale a regra do app (parcelado: todas as parcelas; conta mensal: o mês escolhido e os pendentes); se sair mais de uma linha, a primeira chamada responde `409 series_confirm` com `count`, e só `?serie=true` executa. Transferência entre pessoas aceita não se exclui, nem no app (`409 transfer_locked`). **Não apaga de vez:** vai para a lixeira (Configurações → Lixeira), registrado como feito pelo assistente, e o dono restaura (no casal, o dono do lançamento também o vê na própria lixeira). O dono liga/desliga editar e excluir numa chave existente em Configurações → Conectar meu assistente (`PATCH /api/assistant-keys/:id/permissions`, `{edit_own?, delete_own?}`).
- `PATCH /accounts/:id` (`edit_own`) — muda **só o saldo inicial** da conta: `{"initialBalance": -35.49}` (número positivo, zero ou negativo, com a mesma validação e o mesmo arredondamento em centavos da edição de conta no app). O `id` vem de `GET /accounts`, onde o valor aparece como `saldoInicial`. Responde `{conta: {id, nome, principal, saldoAtual, saldoInicial, arquivada}}`, no formato de `GET /accounts`. Qualquer outro campo (nome, principal, arquivar…) dá `400` com a lista; conta arquivada dá `400` (reative no app antes); conta inexistente ou fora do alcance da chave dá `404 not_found`. Na chave de casal vale para as contas dos dois lados. Fica na auditoria com o valor anterior e o novo, registrado como feito pelo assistente.
- `POST /transactions/batch` (`import_batch`) — `{confirmed: true, transactions: [...]}`, até 50, **tudo ou nada**.

## Campos do lançamento (criar = editar)
Não existe lista separada de campos editáveis: o `PATCH` usa a **mesma validação da criação**
(`transactionInput`, em `backend/src/server.js`). Todo campo que ela aceitar, hoje ou no futuro, já
nasce editável pelo assistente, sem outra PR.

| Campo | Regra |
|---|---|
| `type` | `receita`, `despesa`, `divida` ou `meta` (transferências não) |
| `description` | texto, 1–160 caracteres |
| `amount` | valor maior que zero |
| `date` | `AAAA-MM-DD` |
| `time` | `HH:MM` (opcional) |
| `status` | `pendente` ou `pago` |
| `fundingSource` | `cash` (conta) ou `meal` (vale-refeição) |
| `category` | texto até 50 (padrão `Outro`) |
| `paymentMethod` | texto até 50 (padrão `Não informado`) |
| `notes` | texto até 300 |
| `reminderDays` | lista com `3`, `1` e/ou `0` dias antes; `null` limpa |
| `responsibleName` | texto até 80 |
| `goalTarget` | valor da meta; só vale com `type: "meta"` e sai ao deixar de ser meta |
| `cardId` | cartão de crédito (id de `GET /cards`), só em `despesa` e sem `accountId`: a compra entra na fatura e não sai do saldo. Pagar a fatura e cadastrar cartão são feitos só no app |
| `accountId` | **conta** do mesmo espaço do lançamento (id de `GET /accounts`); com *Múltiplas contas* desligadas só existe a conta principal e pedir outra dá `400` |
| `requestId` | só na criação (evita duplicar); não se edita |

**Na edição, o que não vai no corpo não muda** (inclusive a conta). Cada edição fica no registro de
auditoria e no lançamento ("Editado por Assistente (nome)"); `lastEditedBy*` é gravado pelo servidor.

**Únicas exceções, por segurança e não por campo** (recusadas com `400`, lista no erro): espaço e dono
(`spaceId`, `createdBy`), `origin`, `assistantKeyId`, auditoria (`lastEditedBy*`, `createdAt`,
`updatedAt`), identificadores internos e a **estrutura de série** (`seriesId`, `recurrence`,
`installmentNumber`, `installmentCount`, `totalAmount`) — esta o assistente também não consegue criar.
Lançamento de outra pessoa, fora do escopo da chave, responde `404`. Editar não muda `origin` nem quem criou.

**Parcelado e conta fixa mensal.** O assistente não cria séries, mas edita e exclui as
que existem no app. O `PATCH` edita **só aquela parcela/mês** (todos os campos
acima), sem tocar nas outras linhas nem na estrutura da série. Duas consequências a saber:
(1) mudar o `amount` de uma parcela **não recalcula** `totalAmount` das demais; (2) **excluir**
leva a série, como no app, e por isso pede `?serie=true` depois de o usuário confirmar.

## Auditoria, limites e erros
- Toda chamada gera registro (data, origem `assistente`, ação, o que foi criado/alterado), visível em
  Configurações; lançamentos criados/editados também entram no histórico normal.
- Limite de 60 chamadas por minuto por chave (`429 rate_limited`, `Retry-After: 60`).
- **Tentativas inválidas:** chaves malformadas ou inexistentes contam por IP (padrão: 8 por minuto). Passou disso, o IP recebe `429 too_many_attempts` por cerca de 1 minuto, sem consulta ao banco. Chave inexistente e malformada respondem igual (`401 key_invalid`). A tentativa é registrada **sem** a chave tentada e sem o IP em claro (só um resumo curto).
- Erros: `401 key_invalid` · `401 key_expired` · `429 too_many_attempts` · `401 key_revoked` · `403 permission_denied` · `403 feature_off` · `403 plan_required` ·
  `404 not_found` · `400` (dado inválido) · `429 rate_limited`.

## Privacidade
Nenhum áudio, nenhuma senha compartilhada. Dados financeiros só da conta dona da chave e, na chave de casal, do casal.

## Instruções prontas para o assistente
Depois de gerar (ou renovar) a chave, a tela mostra o botão **"Copiar instruções para o assistente"**. O texto traz o endereço base da API, o cabeçalho `Authorization: Bearer` (apontando para a chave guardada no cofre seguro do Muse, com o nome `MINHA_CHAVE_FINANFLOW`), os endpoints de leitura e escrita conforme as permissões da chave, as regras (só excluir quando pedido, nunca trocar senha, nunca acessar outro usuário) e exemplos de pedir resumo e lançar gasto falando. **A chave nunca entra nesse texto**; ela é copiada à parte, pelo botão "Copiar chave". Código: `frontend/src/assistant-instructions.js` (com teste).
