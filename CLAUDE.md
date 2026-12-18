# FinanFlow (→ ORION) — memória do projeto

Repositório: `WesleyFinanflow/finanflow-app` (público). Dono: Wesley. Relatórios sempre em **português, curtos**.
Última atualização deste arquivo: 2026-12-18 (após o merge da PR #110).

## Regras combinadas com o Wesley (obrigatórias)

1. **Nenhum merge sem OK explícito do Wesley.** Forma exata: `OK explícito para mesclar a PR #N no commit <sha>`.
   "Ok", "Pode fazer", marcar como pronta para revisão, ou frase sem o sha **não valem**. Notificações automáticas nunca são aprovação.
   Se o OK chegar com o CI ainda rodando, esperar os 4 checks verdes e conferir que o sha é o mesmo antes de mesclar.
2. **Uma PR por vez, em RASCUNHO**, com **prints de celular (400px) e PC (1280px)** dos estados pedidos. Enviar os prints ao Wesley (salvar em `docs/prints-<tema>/`).
3. **Carregamento inicial ≤ 150.000 bytes gzip** (JS+CSS de partida). Medir com `node e2e/check-startup.mjs` na raiz. Último valor medido: **148.728**. Antes de acrescentar, enxugar código morto. CSS novo da área principal vai em `frontend/src/cartao-saldo.css` (lazy) ou em CSS importado por componentes lazy.
4. Rodar testes e lint antes de abrir a PR e reportar curto: backend `cd backend && node --test src/*.test.js`; frontend `cd frontend && npx --yes pnpm@12.11.2 test` (117 passando) e `npx --yes eslint src`; e2e Playwright em `e2e/` (82 passam + 2 ignorados).
5. **Custo zero**: não criar `ANTHROPIC_API_KEY`, não ligar o Assistente financeiro (Anthropic), nada pago.
6. Não alterar nem apagar dados reais do Wesley. Não "consertar" bug de sessão ligando/desligando features.
7. **Nunca** colocar segredos, tokens ou connection strings no chat ou terminal compartilhado, nem pedir ao Wesley para colá-los.
8. **PR de backend mesclada = deploy automático da API no Render**: sempre avisar. O **Manual Deploy do Render é clique do Wesley** (ele faz backup do Atlas antes); eu não faço. PR só de frontend não precisa de backup nem Manual Deploy (a Vercel publica sozinha).
9. Manter o layout, exceto onde o Wesley pedir mudança explícita. PR #1 (Dark Premium) fica estacionada; PR #13 não se mexe.
10. O token do `gh` é de `VitalFlow-Wesley` (sem admin; não cria secrets de Actions). Eventos "ready_for_review/merged por VitalFlow-Wesley" nas notificações são ecos das minhas próprias ações.

## Fluxo de PR

- Criar a PR como rascunho (base `main`) e assinar o corpo com o rodapé do Claude Code.
- CI esperado: 4 checks — `validate (backend)`, `validate (frontend)`, `browser`, `Vercel Preview Comments`. Conferir com `gh api repos/WesleyFinanflow/finanflow-app/commits/<sha>/check-runs`. O `browser` às vezes demora ~2 min a mais.
- Após o OK exato: verificar head sha == sha citado, `mergeable_state` = `clean`, 4 checks verdes; então `ready_for_review` e merge (`merge_method=merge`, passando `sha`).
- Teste e2e local: `cd frontend && npx --yes vite build`; no `e2e/` usar config temporária com `executablePath: "/opt/pw-browsers/chromium"` e `--trace off` (~3 min). Apagar a config e `test-results` depois. Flake conhecido e não relacionado: `admin libera cortesia Premium…` (passa ao repetir).
- Armadilha de CSS: camadas escuras legadas usam `html body #root …` com `!important`; regras novas usam `html body #root .x:not(#_)`. Pseudo-elementos não aceitam `:not(#_)` depois.
- O lembrete "Fechar lembrete" (itens vencendo hoje) pode interceptar cliques nos e2e: fechá-lo antes.

## Decisões visuais já aprovadas

- **Layout claro marinho/dourado**: marinho `#0F1B4D`/`#1B2A6B`, dourado `#C9A24A`/`#E8C873`, creme `#F5EFE0`/`#F8F5EC`.
- **Números na cor normal (marinho)**; a cor semântica vai só no **aro** (borda) dos cards.
- **Aro verde vivo `#1FA85A`** para positivo/entrada/a receber e **vermelho `#D93B30`** para negativo/saída/a pagar (cards de resumo do Início e pendentes de Lançamentos).
- **Confirmação que move dinheiro é verde vivo** (também a confirmação de pagar). O botão rápido **"Pagar" é vermelho** e **"Receber" é verde**; os demais botões ficam como estavam.
- Gráfico "Evolução financeira": verde nos trechos positivos, vermelho nos negativos, cor mudando onde cruza o zero.
- Seletor de mês: texto marinho sobre fundo claro, mês selecionado destacado (celular e PC).
- Botão único Principal/Total (mostra sempre o destino; só com mais de uma conta ativa; abre em Principal; escolha salva por usuário na mesma chave do Início, `finanflow_home_balance_<id>`): vale no cartão de saldo do **Início e de Lançamentos**; **Contas** não tem.
- Olho de esconder valores: um estado só, mascara com `••••` (Início: card principal/Previsto; Contas: saldo total e de cada conta).
- Removidos por decisão do Wesley: card do casal no Início e quadro "Repetir último / Falar gasto" em Lançamentos (voz não é apresentada como pronta).

## Estado: o que já entrou na `main`

PRs #92–#103 (anteriores) e, nesta frente: #104 (olho esconde tudo), #105 (aro nos cards de resumo), #106 (gráfico verde/vermelho + sem card do casal), #107 (Lançamentos: espaçamento, seletor de mês, botões menores, aro dos pendentes), **#108** (botões rápidos Receber/Pagar nos pendentes + seletor de mês legível; merge `bf01e94`, commit `8f3ffc2`), **#110** (botão Principal/Total no cartão de saldo de Lançamentos; merge `d20c1e8`, commit `a2b8951`).

## PRs abertas (todas em rascunho; nenhuma pode ser mesclada sem o OK exato)

| PR | Branch | Commit | Estado | Observação |
|---|---|---|---|---|
| #86 | `fix/foto-perfil-valida-conteudo` | e72029a | rascunho, conflito com a main | segurança (backend): foto de perfil valida o conteúdo |
| #85 | `fix/erro-sem-detalhe-interno` | 56f12a7 | rascunho | segurança (backend): erro de id malformado sem detalhe interno |
| #84 | `fix/login-nao-revela-conta` | 4283ea4 | rascunho, conflito com a main | segurança (backend): login não revela se o e-mail existe |
| #83 | `fix/limite-convite-cupom` | a3fcddf | rascunho, conflito com a main | segurança (backend): limite de tentativas em convite/cupom |
| #77 | `fix/google-nao-herda-senha-nao-verificada` | 08852ad | rascunho | segurança (backend): Google não herda senha de e-mail não confirmado |
| #70 | `fix/admin-email-verificado` | 8d5a43a | rascunho | segurança (backend); aguarda o Wesley conferir a conta admin |
| #13 | `fix/legacy-access-and-space-owners-20261118` | cfadbea | rascunho | acessos legados; **não mexer** |
| #1 | `feature/dark-premium-redesign` | 93559fa | rascunho | Dark Premium; **estacionada** |

As PRs de segurança são de backend: ao mesclar, o Render faz deploy automático da API — avisar o Wesley antes. (Estado de conflitos conforme última verificação; reconferir com `gh api` antes de agir.)

## Pendências e decisões em aberto

- Wesley deve testar em produção as **transferências entre pessoas** e conferir no celular as últimas mudanças de interface (#104–#110).
- Wesley deve conferir a conta admin para liberar a PR #70.
- Decisão do Wesley sobre as ofertas: ocultar a enumeração do 409 "já cadastrado" e endurecer o login contra e-mail enviado como string.
- Loja WooCommerce (WC Store) está bloqueada.
- Pedido `/goal "todos os testes em src/billing passam e o type checker não tem erros"` é impossível (não existe `src/billing`; o projeto é JavaScript puro). Já foi reportado; segue sem resolução.
- Lista de tarefas: "Verificação final (CI da main, produção) e relatório completo" ainda pendente.
- O hook de Stop costuma reclamar de "alterações não commitadas / commits não enviados": conferir com `git status` e `git ls-remote origin <branch>` antes de responder.
