#!/usr/bin/env bash
# Avisa pelo próprio GitHub (grátis, chega por e-mail ao responsável): abre um chamado quando o backup falha, comenta a cada
# nova falha e fecha sozinho quando volta a funcionar. O repositório é público: aqui vai só o link da execução.
# Uso: backup-aviso.sh <success|failure|cancelled>   (precisa de GH_TOKEN, GH_REPO, RESPONSAVEL e RUN_URL)
set -euo pipefail
titulo="Backup diário do banco falhou"
aberto=$(gh issue list --state open --limit 100 --json number,title --jq "map(select(.title == \"$titulo\"))[0].number // empty")
if [ "$1" = success ]; then
  if [ -n "$aberto" ]; then gh issue close "$aberto" --comment "O backup voltou a funcionar: $RUN_URL"; fi
  exit 0
fi
if [ -n "$aberto" ]; then
  gh issue comment "$aberto" --body "@$RESPONSAVEL falhou de novo. A causa está na execução: $RUN_URL"
else
  gh issue create --title "$titulo" --assignee "$RESPONSAVEL" --body "@$RESPONSAVEL nenhuma cópia nova foi guardada hoje. A causa está escrita na execução: $RUN_URL"
fi
