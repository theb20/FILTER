#!/usr/bin/env bash
# Déploie le backend (et le backoffice) sur Railway depuis ce Mac — même chose que le workflow deploy-railway.
# Usage : backend/scripts/deploy-railway.sh                  → tous les services + backoffice
#         backend/scripts/deploy-railway.sh gateway content  → seulement ceux-là (backoffice = « backoffice »)
# Prérequis : `railway login` fait une fois ; le dossier FILTER lié au projet (railway link -p content-abundance).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACK="$ROOT/backend"
ALL=(identity sourcing catalog content finance notification orders gateway backoffice)
if [ "$#" -gt 0 ]; then TARGETS=("$@"); else TARGETS=("${ALL[@]}"); fi

command -v railway >/dev/null || { echo "CLI Railway absente : brew install railway" >&2; exit 1; }
railway whoami >/dev/null 2>&1 || { echo "Non connecté : lancez « railway login »" >&2; exit 1; }

needs_go=0
for t in "${TARGETS[@]}"; do [ "$t" != backoffice ] && needs_go=1; done
if [ "$needs_go" = 1 ]; then
  echo "▶ Génération du code depuis le contrat"
  (cd "$BACK" && PATH="$HOME/go/bin:$PATH" make generate >/dev/null)
fi

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
for t in "${TARGETS[@]}"; do
  if [ "$t" = backoffice ]; then
    echo "▶ backoffice → ff-backoffice"
    (cd "$ROOT" && railway up backoffice --path-as-root --service ff-backoffice --ci)
    continue
  fi
  [ -d "$BACK/services/$t" ] || { echo "Service inconnu : $t" >&2; exit 1; }
  echo "▶ $t : tests + compilation"; mkdir -p "$WORK/$t"
  (cd "$BACK/services/$t" && go test ./... >/dev/null \
    && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$WORK/$t/app" ./cmd/"$t")
  cp "$BACK/deploy/railway/Dockerfile" "$BACK/deploy/railway/entrypoint.sh" "$WORK/$t/"
  echo "▶ $t → ff-$t"
  (cd "$ROOT" && railway up "$WORK/$t" --path-as-root --service "ff-$t" --ci)
done
echo "✔ Déploiement terminé : ${TARGETS[*]}"
