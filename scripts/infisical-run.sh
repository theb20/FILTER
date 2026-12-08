#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ "$#" -lt 2 ]; then
  echo "usage: $0 <dev|staging|prod> -- <command> [arguments...]" >&2
  exit 2
fi

environment="$1"
shift
case "$environment" in
  dev|staging|prod) ;;
  *) echo "environment must be dev, staging, or prod" >&2; exit 2 ;;
esac
[ "${1:-}" = "--" ] || { echo "expected -- before the command" >&2; exit 2; }
shift
[ "$#" -gt 0 ] || { echo "missing command" >&2; exit 2; }

if [ "${FF_INFISICAL_ACTIVE:-}" = "1" ]; then
  exec "$@"
fi

command -v infisical >/dev/null 2>&1 || {
  echo "Infisical CLI is required (macOS: brew install infisical/get-cli/infisical, or npm install -g @infisical/cli)." >&2
  exit 1
}

config="$ROOT/.infisical.yaml"
project_id="${INFISICAL_PROJECT_ID:-$(awk -F':[[:space:]]*' '/^[[:space:]]*project-id:/ { print $2; exit }' "$config")}"
[ -n "$project_id" ] || { echo "Infisical project ID is missing from .infisical.yaml." >&2; exit 1; }

domain="${INFISICAL_DOMAIN:-https://eu.infisical.com}"
[ "$domain" = "https://eu.infisical.com" ] || {
  echo "This project is configured for Infisical EU (https://eu.infisical.com)." >&2
  exit 1
}
export INFISICAL_DOMAIN="$domain"
export INFISICAL_PROJECT_ID="$project_id"

credentials_file="$ROOT/backend/.env.infisical"
if [ -f "$credentials_file" ]; then
  permissions="$(stat -f '%OLp' "$credentials_file" 2>/dev/null || stat -c '%a' "$credentials_file" 2>/dev/null || echo unknown)"
  case "$permissions" in
    400|600) ;;
    *)
      echo "Permissions on $credentials_file are $permissions; run chmod 600 \"$credentials_file\"." >&2
      exit 1
      ;;
  esac
  . "$ROOT/backend/scripts/load-env.sh"
  ff_load_env "$ROOT/backend" "$credentials_file"
fi

if [ -z "${INFISICAL_CLIENT_ID:-}" ] || [ -z "${INFISICAL_CLIENT_SECRET:-}" ]; then
  echo "Set INFISICAL_CLIENT_ID and INFISICAL_CLIENT_SECRET in $credentials_file or the process environment." >&2
  exit 1
fi

# Le CLI officiel ouvre la session Universal Auth. Les identifiants passent par l'ENVIRONNEMENT :
# en argument de commande, ils seraient lisibles par tout processus de la machine (ps).
token="$(
  INFISICAL_UNIVERSAL_AUTH_CLIENT_ID="$INFISICAL_CLIENT_ID" \
  INFISICAL_UNIVERSAL_AUTH_CLIENT_SECRET="$INFISICAL_CLIENT_SECRET" \
  infisical login --method=universal-auth --domain="$domain" --plain
)" || { echo "Infisical Universal Auth failed; verify the EU endpoint, the credentials, and the Machine Identity's project access." >&2; exit 1; }
[ -n "$token" ] || { echo "Infisical returned an empty access token." >&2; exit 1; }
unset INFISICAL_CLIENT_ID INFISICAL_CLIENT_SECRET
export INFISICAL_TOKEN="$token"
unset token

exec infisical --silent run --env="$environment" --projectId="$project_id" --path=/ -- \
  env -u INFISICAL_TOKEN FF_INFISICAL_ACTIVE=1 "$@"
