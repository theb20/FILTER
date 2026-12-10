#!/bin/sh
# Railway ne fournit pas de fichiers secrets : les clés arrivent en variables et sont écrites ici en fichiers (0600).
set -e
umask 077
D=/tmp/secrets; mkdir -p "$D"
pem() { eval "v=\${$1:-}"; [ -n "$v" ] && { printf '%s' "$v" | base64 -d > "$D/$2"; export "$3=$D/$2"; }; return 0; }
raw() { eval "v=\${$1:-}"; [ -n "$v" ] && { printf '%s' "$v" > "$D/$2"; export "$3=$D/$2"; }; return 0; }
pem JWT_KEY_CUSTOMER_PEM_B64 customer.pem JWT_KEY_CUSTOMER_FILE
pem JWT_KEY_STAFF_PEM_B64 staff.pem JWT_KEY_STAFF_FILE
pem JWT_KEY_STAFF_CHALLENGE_PEM_B64 staff_challenge.pem JWT_KEY_STAFF_CHALLENGE_FILE
raw STAFF_TOTP_KEY totp.key STAFF_TOTP_KEY_FILE
raw FINANCE_BANK_KEY bank.key FINANCE_BANK_KEY_FILE
exec /app "$@"
