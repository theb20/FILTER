#!/usr/bin/env bash
# Déploiement tout-en-un de FILTER.
#   ./deploy.sh                 → backend (7 services) + backoffice sur Railway, puis site sur Firebase
#   ./deploy.sh site            → site Firebase seulement
#   ./deploy.sh gateway content → seulement ces services Railway (noms : identity sourcing catalog content
#                                 finance notification gateway backoffice site)
# Prérequis (une fois) : railway login · firebase login · backend/.env.infisical (accès Infisical prod).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
API="https://api.expertises-services-holding.com"
SITE="https://expertises-services-holding.com"

if [ "$#" -gt 0 ]; then TARGETS=("$@"); else TARGETS=(identity sourcing catalog content finance notification gateway backoffice site); fi

railway_targets=(); do_site=0
for t in "${TARGETS[@]}"; do
  if [ "$t" = site ]; then do_site=1; else railway_targets+=("$t"); fi
done

if [ "${#railway_targets[@]}" -gt 0 ]; then
  echo "━━ Railway : ${railway_targets[*]}"
  "$ROOT/backend/scripts/deploy-railway.sh" "${railway_targets[@]}"
fi

if [ "$do_site" = 1 ]; then
  command -v firebase >/dev/null || { echo "CLI Firebase absente : npm install -g firebase-tools" >&2; exit 1; }
  echo "━━ Site : build de production (API $API) + pré-rendu"
  cd "$ROOT/frontend"
  # Les clés Firebase viennent d'Infisical (prod) sous leurs noms courts ; Vite attend le préfixe VITE_.
  API="$API" SITE="$SITE" "$ROOT/scripts/infisical-run.sh" prod -- sh -c '
    export VITE_FIREBASE_API_KEY="${APIKEY:-}" VITE_FIREBASE_AUTH_DOMAIN="${AUTHDOMAINE:-}" \
           VITE_FIREBASE_PROJECT_ID="${PROJECTID:-}" VITE_FIREBASE_STORAGE_BUCKET="${STORAGEBUCKET:-}" \
           VITE_FIREBASE_MESSAGING_SENDER_ID="${MESSAGINGSENDERID:-}" VITE_FIREBASE_APP_ID="${APPID:-}" \
           VITE_FIREBASE_MEASUREMENT_ID="${MEASUREMENTID:-}" \
           VITE_APP_ENV=production VITE_API_URL="$API" VITE_SITE_URL="$SITE" SITE_URL="$SITE" PRERENDER_API="$API"
    npm run build:seo'
  grep -q "${API#https://}" dist/assets/*.js || { echo "L'adresse de l'API est absente du build : déploiement annulé" >&2; exit 1; }
  echo "━━ Site : publication Firebase Hosting"
  firebase deploy --only hosting --non-interactive
fi

echo "✔ Terminé : ${TARGETS[*]}"
