# FinanFlow (→ ORION) — memória do projeto

Repositório: `WesleyFinanflow/finanflow-app` (público). Dono: Wesley. Relatórios sempre em **português, curtos**.
Última atualização deste arquivo: 2026-12-19 (após o merge da PR #125).

## Regras combinadas com o Wesley (obrigatórias)

1. **Nenhum merge sem OK explícito do Wesley.** Forma exata: `OK explícito para mesclar a PR #N no commit <sha>`.
   "Ok", "Pode fazer", marcar como pronta para revisão, ou frase sem o sha **não valem**. Notificações automáticas nunca são aprovação.
   Se o OK chegar com o CI ainda rodando, esperar os 4 checks verdes e conferir que o sha é o mesmo antes de mesclar.
2. **Uma PR por vez, em RASCUNHO**, com **prints de celular (400px) e PC (1280px)** dos estados pedidos. Enviar os prints ao Wesley (salvar em `docs/prints-<tema>/`).
3. **Carregamento inicial ≤ 150.000 bytes gzip** (JS+CSS de partida). Medir com `node e2e/check-startup.mjs` na raiz. Último valor medido: **149.239** (após a #125). Antes de acrescentar, enxugar código morto. CSS novo da área principal vai em `frontend/src/cartao-saldo.css` (lazy) ou em CSS importado por componentes lazy.
4. Rodar testes e lint antes de abrir a PR e reportar curto: backend `cd backend && node --test src/*.test.js`; frontend `cd frontend && npx --yes pnpm@12.11.2 test` (126 passando) e `npx --yes eslint src`; e2e Playwright em `e2e/` (102 passam + 2 ignorados).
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
- **Aba Contas (modelo aprovado, #113–#116)**: cards brancos espaçados e **maiores** (logo 72px no PC, 56px no celular), com a logo real do banco (fallback: bolinha colorida com a inicial), só o primeiro nome, e um card marinho "Saldo total" com o olho. Sem o texto "Contas e cartões" nem saldo duplicado. Logos em `frontend/public/bancos/<compe>.png` (42 PNGs, carregadas sob demanda; pacote `logos-bancos-br`, uso só para identificar a instituição); a CSP só permite imagens de `'self' data: blob:`. CSS em `frontend/src/contas-modelo.css` (lazy).
- **Nome da conta vem do banco escolhido** (não há campo "Nome da conta"); bancos repetidos viram "Banco 2". Criar conta exige escolher banco (campo `bankCode`, vazio ou 3 dígitos). Criar fecha o formulário e volta à lista; criar outra conta do mesmo banco pede confirmação ("Sim, criar outra conta" / "Voltar"). Uma conta sem banco (carteira/dinheiro) não pode ser criada pela interface hoje; opção "Outro / dinheiro" ainda não foi pedida.
- **Reordenar contas arrastando** pela alça ⋮⋮ (dedo ou mouse; setas ↑/↓ no teclado). Toque no card e os botões continuam funcionando. A ordem é salva **só neste aparelho** (localStorage `finanflow_accounts_order_<userId>_<spaceId>`), não sincroniza entre aparelhos; sincronizar seria PR de backend (deploy no Render). A dica de arrastar fica no tour, sem texto fixo na tela. Código: `account-order.js`, `useDragReorder.js`.
- **Interruptor "Lembrar de mim"** (entrada com e-mail, #118): **cinza desligado, verde `#1FA85A` ligado**, nasce ligado por padrão (30 dias). Regras em `escuro.css` com `!important` porque a regra global de campos pinta tudo de creme.
- **Adicionar falando** (#119, #120): a causa de não funcionar no celular era o cabeçalho `Permissions-Policy: microphone=()` em `frontend/vercel.json` (bloqueia o microfone mesmo com permissão); agora é `microphone=(self)`. Ao terminar de falar o lançamento é montado sozinho (valor, descrição, categoria, forma de pagamento) e o toque em **Salvar** continua sendo a confirmação. O botão só aparece onde o navegador tem reconhecimento de voz **e** o microfone está liberado (`voiceSupported`), além da chave de acesso já existente. A ajuda de microfone negado continua clicável ("No navegador"/"No aplicativo"). Padaria, pão, lanche, restaurante, almoço e comida do dia a dia são **Alimentação**; **Mercado** só para supermercado/mercado/feira/açougue. A forma de pagamento falada ("no débito", "no crédito", "no Pix", "em dinheiro") preenche o campo e sai da descrição. Não foi possível provar em aparelho real; se ainda falhar no iPhone, suspeitar do app instalado na tela inicial (o iOS não libera reconhecimento de voz ali).
- **Tour de boas-vindas (#123)**: 4 telas (Bem-vindo / Suas contas num lugar só / Lance falando / Transfira sem complicação), claras, com ilustrações demonstrativas (valores de exemplo, `aria-hidden`). **Logo oficial só na tela 1**; **Pular** fica no mesmo lugar (topo direito) nas 4 telas; Voltar/Próximo/Começar e pontos de progresso. Logos de banco redondas (52px). O aviso "Acesso realizado com sucesso" fica oculto enquanto o tour está aberto. Selo da tela 3: "Montado para confirmar". Aparece na primeira entrada de quem **não tem conta real nem lançamentos** e `user.tourSeen === false`; quem viu ou pulou não vê de novo; "Ver tour de novo" reabre. **Não feito**: reaparecer após atualização grande (exigiria campo `tourVersion` no backend → PR de backend + deploy no Render). Código: `Tour.jsx`, `tour.css`, `LogoOficial.jsx`.
- **Cards de criar conta (#123)**: card de entrada "Crie sua primeira conta" (branco, centralizado, logo, "Escolha o banco. Ela nasce como principal.", **sem Cancelar e sem interruptor**, só "Sair"); card "Nova conta" no app com seta de voltar, interruptor verde "Conta principal" (**ligado por padrão**: criar uma conta no app a torna principal, via `POST …/primary` depois de criar), "Criar conta" marinho e "Cancelar". CSS em `nova-conta.css` (lazy). Prints em `docs/prints-tour/`.
- **Planejamento e Relatórios (#125, etapa 3 do layout)**: Planejamento no modelo claro marinho/dourado: "Metas e reservas" (cartão por meta com ícone, "Meta: R$ X", barra marinho/dourado, guardado e %; meta antiga sem valor mostra "Toque em Editar"), "Posso comprar?" (cartão marinho, campo "Valor do item", sobra após a compra e % do saldo comprometido), "Planejar compra" (item, valor total, **prazo em meses**; valor por mês e previsão calculados), "Limites por categoria" (gasto pago do mês × limite, %; verde/dourado/vermelho a partir de 80%/100%) e "Resumo do mês" (cartão marinho: Receitas, Despesas previstas, Sobra projetada). Seletor de mês no topo. Relatórios: gráfico verde/vermelho (classe `report-chart-trace`, não usar "line" no nome por causa de `inicio-claro.css`), cards de resumo com só o aro colorido e números marinho, "Período anterior" claro. **Backend**: campo `goalTarget` nas transações do tipo meta e modelo `CategoryLimit` (`GET/PUT/DELETE /api/spaces/:spaceId/category-limits`, único por espaço+categoria; limpo ao excluir/zerar o espaço e a conta). Merge `853aa0a`, commit `b19f80e`. CSS em `planejamento-relatorios.css` (lazy). Prints em `docs/prints-planejamento-relatorios/`. **Houve deploy automático no Render; Manual Deploy e backup do Atlas são do Wesley.**
- **Transições (#122)**: CSS em `transicoes.css` (lazy, importado por `animacoes.js`); `SegurarBotao.jsx` para confirmação por segurar; `Esqueleto` como fallback do Suspense.
- **Sessão**: persistente por **30 dias, renovando com o uso**; o admin tem a mesma sessão de um usuário comum. Entrar na **Administração** pede confirmação de identidade (senha ou Google). Contas sem senha têm **"Criar senha"**.
- Olho de esconder valores: um estado só, mascara com `••••` (Início: card principal/Previsto; Contas: saldo total e de cada conta).
- Removidos por decisão do Wesley: card do casal no Início e quadro "Repetir último / Falar gasto" em Lançamentos (o quadro saiu; o "Adicionar falando" segue dentro do novo lançamento, ver abaixo).

## Estado: o que já entrou na `main`

PRs #92–#103 (anteriores) e, nesta frente: #104 (olho esconde tudo), #105 (aro nos cards de resumo), #106 (gráfico verde/vermelho + sem card do casal), #107 (Lançamentos: espaçamento, seletor de mês, botões menores, aro dos pendentes), **#108** (botões rápidos Receber/Pagar nos pendentes + seletor de mês legível; merge `bf01e94`, commit `8f3ffc2`), **#110** (botão Principal/Total no cartão de saldo de Lançamentos; merge `d20c1e8`, commit `a2b8951`), **#111** (CLAUDE.md da #110), **#112** (sessão persistente de 30 dias renovando com o uso, admin igual, confirmação na Administração, Criar senha; backend; merge `69e1bed`), **#113** (aba Contas no modelo aprovado; merge `8eab598`), **#114** (logos reais dos bancos + `bankCode`; backend; merge `ca8082a`), **#115** (cards maiores, nome pelo banco, aviso de conta repetida, criar volta à lista; correção: mensagens de erro ficavam atrás do formulário por z-index; merge `ab47636`), **#116** (reordenar contas arrastando; merge `0096550`, commit `989a47e`), **#117** (CLAUDE.md das #112–#116; merge `1bd2697`), **#118** (interruptor "Lembrar de mim" cinza/verde; merge `f56b663`, commit `9dee3db`), **#119** (Adicionar falando: microfone liberado na página, lançamento montado sozinho; merge `baeda5d`, commit `c16f359`), **#120** (voz: padaria é Alimentação e forma de pagamento falada; merge `ec72426`, commit `267b486`). **#121** (CLAUDE.md das #118–#120; merge `633ffcf`, commit `01feb13`), **#122** (transições leves: botão "✓ Pronto" ao salvar lançamento e nos pedidos de transferência, segurar 800ms para excluir plano de compra, marcador deslizante na barra inferior, esqueleto nas telas lazy, animação do menu do perfil, interruptor "Lembrar de mim" esticando; respeita `prefers-reduced-motion`; merge `bbd1b01`, commit `fa4b39f`), **#123** (tour de boas-vindas novo e cards de criar conta; merge `482010e`, commit `b7a92e5`), **#124** (CLAUDE.md das #121–#123; merge `a3cef31`, commit `cf74244`), **#125** (Planejamento e Relatórios no novo layout; backend + frontend; merge `853aa0a`, commit `b19f80e`). Todas só de frontend (sem deploy no Render), **exceto a #125, que mexe no backend**.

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

- Wesley deve testar em produção as **transferências entre pessoas** e conferir no celular as últimas mudanças de interface (#104–#125), em especial a aba Contas (logos, criar conta, arrastar) e o **Adicionar falando no celular** (falar "gastei cinco reais de pão na padaria no débito": deve sair Alimentação, Cartão de débito e descrição "Pão na padaria").
- Wesley deve conferir a conta admin para liberar a PR #70.
- Decisão do Wesley sobre as ofertas: ocultar a enumeração do 409 "já cadastrado" e endurecer o login contra e-mail enviado como string.
- Loja WooCommerce (WC Store) está bloqueada.
- Pedido `/goal "todos os testes em src/billing passam e o type checker não tem erros"` é impossível (não existe `src/billing`; o projeto é JavaScript puro). Já foi reportado; segue sem resolução.
- Lista de tarefas: "Verificação final (CI da main, produção) e relatório completo" ainda pendente.
- O hook de Stop costuma reclamar de "alterações não commitadas / commits não enviados": conferir com `git status` e `git ls-remote origin <branch>` antes de responder.
