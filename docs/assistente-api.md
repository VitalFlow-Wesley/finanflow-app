# API de acesso do assistente (Javis) — Fase 2

Permite que um assistente (por exemplo o Javis) leia dados e lance por você **usando uma chave
sua**, com permissões pequenas e revogáveis. Não usa senha, não usa IA paga no servidor e **não há
nenhum segredo neste repositório**: cada chave é gerada por você em *Configurações → Acesso do
assistente* e aparece uma única vez.

## Chave
- Formato `ffk_` + 48 caracteres hexadecimais. No servidor fica **só o hash SHA-256**.
- Enviada em `Authorization: Bearer ffk_...`. Uma chave **não** abre as rotas normais do app, e o
  token de sessão do app **não** vale como chave.
- Até 5 chaves ativas por pessoa. Revogar vale na hora (`401 key_revoked`).
- **Validade de 90 dias.** Vencida: `401 key_expired` ("A validade desta chave terminou…"). O app avisa nos últimos 7 dias e tem o botão **Renovar**, que gera uma chave nova (mesmas permissões) e mantém o registro da antiga.
- O recurso nasce desligado em banco novo (Admin → Recursos → "Acesso do assistente"). O público agora é **todos os usuários**: uma migração única passa o público de "administradores" para "todos" sem mexer no interruptor (se estiver ligado, vale para todos no deploy; desligar no /admin derruba tudo na hora).
- Cada usuário gera a **própria** chave (90 dias de validade, aviso "vencendo" nos últimos 7). A chave nunca vale para outra pessoa.
- Escopo da chave: **"Só os meus dados"** (padrão) ou **"Espaço do casal"** (só leitura dos dois lados, e só do casal do qual a pessoa faz parte). O vínculo é conferido a cada chamada: saiu do casal, a chave de casal responde 403 `space_unavailable`. Lançamentos e edições feitos pela chave vão **sempre** para o espaço individual de quem gerou a chave.

## Permissões (separadas)
| Permissão | Pode |
|---|---|
| `read` | ler contas, categorias, lançamentos e resumos |
| `create` | criar lançamento |
| `edit_own` | editar lançamento **criado pelo assistente** |
| `delete_own` | excluir lançamento **criado pelo assistente** (vai para a lixeira, restaurável no app) |
| `import_batch` | importar lote já conferido (`confirmed: true`) |

**Nunca possível com a chave** (as rotas não existem): trocar senha, apagar conta ou usuário, acessar
outro usuário, alterar plano ou permissões, criar/revogar chaves. Fora da lista abaixo, qualquer
rota de `/api/assistant-api` responde `404 not_available`.

## Endpoints — base `/api/assistant-api/v1`
Leitura (`read`), sempre só do espaço individual do dono da chave:
- `GET /accounts`, `GET /balances` — saldo por conta e total
- `GET /summary?month=AAAA-MM`, `GET /month` — receitas/despesas do mês, compromissos, saldo livre seguro
- `GET /categories` — categorias já usadas
- `GET /transactions?month|from|to&type&status&limit` (limite 1–50) e `GET /recent-transactions`
- `GET /spending-by-category?month=`
- `GET /dues?days=30` — contas e dívidas pendentes com vencimento (atrasadas marcadas)
- `GET /reserve` — reserva mínima, saldo atual e saldo livre seguro
- `GET /purchase-simulation?total=&installments=` — resumo para simulação de compra

Escrita:
- `POST /transactions` (`create`) — `{type, description, amount, date, category?, status?, accountId?, requestId?}`. `requestId` evita duplicar.
- `PATCH /transactions/:id` (`edit_own`) — só campos `description, amount, date, category, status, notes, paymentMethod`, e só em lançamento com origem `assistente` e fora de série/parcelamento.
- `DELETE /transactions/:id` (`delete_own`) — só lançamento com origem `assistente` e fora de série. **Não apaga de vez:** vai para a lixeira (Configurações → Lixeira), registrado como feito pelo assistente, e o dono restaura. O dono liga/desliga editar e excluir numa chave existente em Configurações → Acesso do assistente (`PATCH /api/assistant-keys/:id/permissions`, `{edit_own?, delete_own?}`).
- `POST /transactions/batch` (`import_batch`) — `{confirmed: true, transactions: [...]}`, até 50, **tudo ou nada**.

## Auditoria, limites e erros
- Toda chamada gera registro (data, origem `assistente`, ação, o que foi criado/alterado), visível em
  Configurações; lançamentos criados/editados também entram no histórico normal.
- Limite de 60 chamadas por minuto por chave (`429 rate_limited`, `Retry-After: 60`).
- **Tentativas inválidas:** chaves malformadas ou inexistentes contam por IP (padrão: 8 por minuto). Passou disso, o IP recebe `429 too_many_attempts` por cerca de 1 minuto, sem consulta ao banco. Chave inexistente e malformada respondem igual (`401 key_invalid`). A tentativa é registrada **sem** a chave tentada e sem o IP em claro (só um resumo curto).
- Erros: `401 key_invalid` · `401 key_expired` · `429 too_many_attempts` · `401 key_revoked` · `403 permission_denied` · `403 feature_off` ·
  `404 not_found` · `400` (dado inválido) · `429 rate_limited`.

## Privacidade
Nenhum áudio, nenhuma senha compartilhada. Dados financeiros só da conta dona da chave.

## Instruções prontas para o assistente
Depois de gerar (ou renovar) a chave, a tela mostra o botão **"Copiar instruções para o assistente"**. O texto traz o endereço base da API, o cabeçalho `Authorization: Bearer` (apontando para a chave guardada no cofre seguro do Muse, com o nome `MINHA_CHAVE_FINANFLOW`), os endpoints de leitura e escrita conforme as permissões da chave, as regras (nunca apagar, nunca trocar senha, nunca acessar outro usuário) e exemplos de pedir resumo e lançar gasto falando. **A chave nunca entra nesse texto**; ela é copiada à parte, pelo botão "Copiar chave". Código: `frontend/src/assistant-instructions.js` (com teste).
