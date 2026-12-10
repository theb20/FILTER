#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$#" -eq 0 ]; then
  echo "usage: $0 <docker compose arguments...>" >&2
  exit 2
fi

command -v docker >/dev/null 2>&1 || { echo "Docker CLI is required for the Compose deployment." >&2; exit 1; }
data_dir="${FF_DEV_DIR:-$HOME/.filterfinder}"
key_dir="$data_dir/secrets"
key_file="$key_dir/staff_totp.key"
mkdir -p "$key_dir"
chmod 700 "$key_dir"
if [ ! -f "$key_file" ]; then
  (umask 077; openssl rand -base64 32 > "$key_file")
fi
chmod 600 "$key_file"
export STAFF_TOTP_KEY_FILE_PATH="$key_file"
exec "$ROOT/scripts/infisical-run.sh" dev -- \
  docker compose -f "$ROOT/backend/deploy/docker-compose.yml" "$@"
