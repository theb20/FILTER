#!/usr/bin/env bash
# Environnement de développement LOCAL persistant, sans Docker : PostgreSQL 17 + NATS JetStream + les services + gateway.
# Les données vivent dans ~/.filterfinder (FF_DEV_DIR) : elles survivent aux redémarrages.
#
#   backend/scripts/dev-local.sh up           démarre tout (premier lancement : crée la base et la clé de chiffrement 2FA)
#   backend/scripts/dev-local.sh bootstrap EMAIL "NOM"   crée le PREMIER super-admin (mot de passe saisi au terminal)
#   backend/scripts/dev-local.sh reset-2fa EMAIL "MOTIF"  BRIS DE GLACE : réinitialise le 2FA d'un compte d'administration
#                                                     (à n'utiliser que si plus aucun administrateur ne peut se connecter)
#   backend/scripts/dev-local.sh status | logs | mail | down   (mail : « e-mails » de développement)
#   backend/scripts/dev-local.sh blocks                adresses bloquées (rebond permanent, plainte)
#   backend/scripts/dev-local.sh unblock <adresse>     rend une adresse joignable (blocage à tort)
#
# Prérequis : brew install postgresql@17 nats-server ; Go.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ "${1:-}" = "up" ] && [ "${FF_INFISICAL_ACTIVE:-}" != "1" ]; then
  exec "$ROOT/../scripts/infisical-run.sh" dev -- "$0" "$@"
fi
D="${FF_DEV_DIR:-$HOME/.filterfinder}"
PG_PORT="${FF_PG_PORT:-5433}"; NATS_PORT="${FF_NATS_PORT:-4223}"
GW_ADDR="${FF_GATEWAY_ADDR:-127.0.0.1:8080}"; ID_ADDR="${FF_IDENTITY_ADDR:-127.0.0.1:9001}"; SRC_ADDR="${FF_SOURCING_ADDR:-127.0.0.1:9002}"; CAT_ADDR="${FF_CATALOG_ADDR:-127.0.0.1:9003}"; FIN_ADDR="${FF_FINANCE_ADDR:-127.0.0.1:9005}"; CON_ADDR="${FF_CONTENT_ADDR:-127.0.0.1:9004}"; NOT_ADDR="${FF_NOTIFICATION_ADDR:-127.0.0.1:9006}"; NOT_GRPC="${FF_NOTIFICATION_GRPC_ADDR:-127.0.0.1:9007}"; ORD_ADDR="${FF_ORDERS_ADDR:-127.0.0.1:9008}"
ORIGINS="${ALLOWED_ORIGINS:-http://localhost:3000,http://localhost:3100,http://localhost:5173}"
PGBIN="$(brew --prefix postgresql@17 2>/dev/null)/bin"
DB="filterfinder_identity"; DB_SRC="filterfinder_sourcing"; DB_CAT="filterfinder_catalog"; DB_FIN="filterfinder_finance"; DB_CON="filterfinder_content"; DB_NOT="filterfinder_notification"; DB_ORD="filterfinder_orders"
SOCK="/tmp/ff-pg-$(id -u)"   # chemin court : la limite des sockets Unix est de ~100 caractères
mkdir -p "$D"/{bin,log,run,nats} "$D/secrets" "$SOCK"; chmod 700 "$D/secrets"

url() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB}?sslmode=disable"; }
url_src() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_SRC}?sslmode=disable"; }
url_cat() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_CAT}?sslmode=disable"; }
url_fin() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_FIN}?sslmode=disable"; }
url_con() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_CON}?sslmode=disable"; }
url_not() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_NOT}?sslmode=disable"; }
url_ord() { echo "postgres://filterfinder@127.0.0.1:${PG_PORT}/${DB_ORD}?sslmode=disable"; }

# Géolocalisation APPROXIMATIVE des connexions (profil client) : base LOCALE DB-IP « IP to City Lite » (CC BY 4.0,
# gratuite, sans compte), téléchargée une fois puis rafraîchie tous les 35 jours. Partagée entre environnements (60 Mo).
# Sans elle, tout fonctionne : les connexions s'affichent simplement sans ville.
GEOIP_DIR="${FF_GEOIP_DIR:-$HOME/.filterfinder/geoip}"; GEOIP_FILE="$GEOIP_DIR/dbip-city-lite.mmdb"
geoip_fetch() {
  mkdir -p "$GEOIP_DIR"
  [ -f "$GEOIP_FILE" ] && [ -z "$(find "$GEOIP_FILE" -mtime +35 2>/dev/null)" ] && return 0
  for m in "$(date +%Y-%m)" "$(date -v-1m +%Y-%m 2>/dev/null || date -d '-1 month' +%Y-%m)"; do
    if curl -fsSL --max-time 300 "https://download.db-ip.com/free/dbip-city-lite-$m.mmdb.gz" -o "$GEOIP_FILE.gz.part" && gunzip -c "$GEOIP_FILE.gz.part" > "$GEOIP_FILE.part"; then
      mv "$GEOIP_FILE.part" "$GEOIP_FILE"; rm -f "$GEOIP_FILE.gz.part"; echo "base de géolocalisation DB-IP ($m) : $GEOIP_FILE"; return 0
    fi
  done
  rm -f "$GEOIP_FILE.gz.part" "$GEOIP_FILE.part"; echo "base de géolocalisation indisponible : les connexions s'afficheront sans ville"
}

common_env() {
  export ENV=dev STORE=postgres DATABASE_URL="$(url)" NATS_URL="nats://127.0.0.1:${NATS_PORT}"
  export STAFF_TOTP_KEY_FILE="$D/secrets/staff_totp.key" BREACH_CHECK="${BREACH_CHECK:-pwned}" DEV_MAIL_FILE="$D/log/mail.log"
  [ -f "$GEOIP_FILE" ] && export GEOIP_CITY_FILE="$GEOIP_FILE"
  return 0
}

up() {
  command -v nats-server >/dev/null || { echo "nats-server introuvable : brew install nats-server"; exit 1; }
  [ -x "$PGBIN/initdb" ] || { echo "PostgreSQL 17 introuvable : brew install postgresql@17"; exit 1; }
  [ -f "$D/pg/PG_VERSION" ] || "$PGBIN/initdb" -D "$D/pg" -U filterfinder --auth=trust -E UTF8 >/dev/null
  # authentification « trust » : acceptable UNIQUEMENT parce que le serveur n'écoute que sur 127.0.0.1 (développement)
  "$PGBIN/pg_isready" -q -h 127.0.0.1 -p "$PG_PORT" || "$PGBIN/pg_ctl" -D "$D/pg" -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -k $SOCK" -l "$D/log/postgres.log" -w start >/dev/null
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_SRC'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_SRC"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_CAT'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_CAT"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_FIN'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_FIN"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_CON'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_CON"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_NOT'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_NOT"
  "$PGBIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder -d postgres -Atc "select 1 from pg_database where datname='$DB_ORD'" | grep -q 1 \
    || "$PGBIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U filterfinder "$DB_ORD"
  geoip_fetch
  [ -f "$D/secrets/finance_bank.key" ] || { (umask 077; openssl rand -base64 32 > "$D/secrets/finance_bank.key"); echo "clé de chiffrement des numéros de compte bancaire créée : $D/secrets/finance_bank.key (SAUVEGARDEZ-LA : sans elle, les numéros enregistrés sont perdus)"; }
  [ -f "$D/secrets/staff_totp.key" ] || { (umask 077; openssl rand -base64 32 > "$D/secrets/staff_totp.key"); echo "clé de chiffrement 2FA créée : $D/secrets/staff_totp.key (SAUVEGARDEZ-LA : sans elle, les 2FA enregistrés sont perdus)"; }
  if ! nc -z 127.0.0.1 "$NATS_PORT" 2>/dev/null; then
    nohup nats-server -js -a 127.0.0.1 -p "$NATS_PORT" -sd "$D/nats" >"$D/log/nats.log" 2>&1 </dev/null & echo $! > "$D/run/nats.pid"; sleep 1
  fi
  (cd "$ROOT/services/identity" && go build -o "$D/bin/identity" ./cmd/identity)
  (cd "$ROOT/services/gateway" && go build -o "$D/bin/gateway" ./cmd/gateway)
  (cd "$ROOT/services/sourcing" && go build -o "$D/bin/sourcing" ./cmd/sourcing)
  (cd "$ROOT/services/catalog" && go build -o "$D/bin/catalog" ./cmd/catalog)
  (cd "$ROOT/services/finance" && go build -o "$D/bin/finance" ./cmd/finance)
  (cd "$ROOT/services/content" && go build -o "$D/bin/content" ./cmd/content)
  (cd "$ROOT/services/notification" && go build -o "$D/bin/notification" ./cmd/notification)
  (cd "$ROOT/services/orders" && go build -o "$D/bin/orders" ./cmd/orders)
  common_env
  stop_app
  # E-mails réels (Resend). La clé vient d'Infisical ou de l'environnement du processus ;
  # elle n'est jamais écrite dans un journal ni passée en argument.
  # Sans elle, seule la boîte d'envoi de développement ($D/log/mail.log) est alimentée.
  if [ -z "${RESEND_API_KEY:-}" ]; then echo "ℹ RESEND_API_KEY absente : aucun e-mail réel ne part, voir $D/log/mail.log. Ajoutez-la dans Infisical (environnement dev)."; fi
  IDENTITY_GRPC_ADDR="$ID_ADDR" nohup "$D/bin/identity" >"$D/log/identity.log" 2>&1 </dev/null & echo $! > "$D/run/identity.pid"
  for _ in $(seq 1 30); do nc -z "${ID_ADDR%:*}" "${ID_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  # Service sourcing. La clé Brave est lue dans l'environnement injecté par Infisical :
  # elle n'est écrite dans AUCUN fichier ni journal et n'est jamais transmise en argument.
  if [ -z "${BRAVE_SEARCH_API_KEY:-}" ]; then echo "ℹ BRAVE_SEARCH_API_KEY absente : les appels à Brave échoueront (« secret_missing »). Ajoutez-la dans Infisical (environnement dev), puis ./dev.sh up"; fi
  DATABASE_URL="$(url_src)" SOURCING_GRPC_ADDR="$SRC_ADDR" nohup "$D/bin/sourcing" >"$D/log/sourcing.log" 2>&1 </dev/null & echo $! > "$D/run/sourcing.pid"
  for _ in $(seq 1 30); do nc -z "${SRC_ADDR%:*}" "${SRC_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  DATABASE_URL="$(url_cat)" CATALOG_GRPC_ADDR="$CAT_ADDR" nohup "$D/bin/catalog" >"$D/log/catalog.log" 2>&1 </dev/null & echo $! > "$D/run/catalog.pid"
  for _ in $(seq 1 30); do nc -z "${CAT_ADDR%:*}" "${CAT_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  DATABASE_URL="$(url_fin)" FINANCE_BANK_KEY_FILE="$D/secrets/finance_bank.key" FINANCE_GRPC_ADDR="$FIN_ADDR" nohup "$D/bin/finance" >"$D/log/finance.log" 2>&1 </dev/null & echo $! > "$D/run/finance.pid"
  for _ in $(seq 1 30); do nc -z "${FIN_ADDR%:*}" "${FIN_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  DATABASE_URL="$(url_con)" CONTENT_GRPC_ADDR="$CON_ADDR" nohup "$D/bin/content" >"$D/log/content.log" 2>&1 </dev/null & echo $! > "$D/run/content.pid"
  for _ in $(seq 1 30); do nc -z "${CON_ADDR%:*}" "${CON_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  # Service orders : panier, commandes, stock. Il lit les prix au catalogue, les réglages au contenu et les moyens
  # de paiement à finance : il démarre donc APRÈS eux.
  DATABASE_URL="$(url_ord)" ORDERS_GRPC_ADDR="$ORD_ADDR" CATALOG_ADDR="$CAT_ADDR" CONTENT_ADDR="$CON_ADDR" FINANCE_ADDR="$FIN_ADDR" \
    nohup "$D/bin/orders" >"$D/log/orders.log" 2>&1 </dev/null & echo $! > "$D/run/orders.pid"
  for _ in $(seq 1 30); do nc -z "${ORD_ADDR%:*}" "${ORD_ADDR##*:}" 2>/dev/null && break; sleep 0.5; done
  # Service notification : SEUL émetteur d'e-mails. Il a sa PROPRE base (gabarits, adresses supprimées) et
  # n'ouvre aucun port : il ne fait que lire NATS.
  #
  # Sans clé Resend il n'est PAS lancé : son consommateur durable garde les événements dans NATS, et les
  # e-mails partiront à son premier démarrage avec une clé. Le lancer sans clé le ferait seulement échouer.
  #
  # Il écoute en HTTP (sondes de vie + notifications du fournisseur : rebonds, plaintes). En local l'adresse
  # n'est pas joignable depuis Internet : sans RESEND_WEBHOOK_SECRET, l'endpoint n'est tout simplement pas
  # publié, et la liste de blocage se remplit en ligne seulement.
  if [ -n "${RESEND_API_KEY:-}" ]; then
    DATABASE_URL="$(url_not)" NOTIFICATION_HTTP_ADDR="$NOT_ADDR" NOTIFICATION_GRPC_ADDR="$NOT_GRPC" \
      SITE_URL="${SITE_URL:-http://localhost:5173}" BACKOFFICE_URL="${BACKOFFICE_URL:-http://localhost:3100}" \
      nohup "$D/bin/notification" >"$D/log/notification.log" 2>&1 </dev/null & echo $! > "$D/run/notification.pid"
      for _ in $(seq 1 30); do nc -z "${NOT_GRPC%:*}" "${NOT_GRPC##*:}" 2>/dev/null && break; sleep 0.5; done
  fi
  # En local, site, back-office et pré-rendu partagent 127.0.0.1 : 120 requêtes/minute bloque vite la navigation.
  ENV=dev ANON_PER_MINUTE="${FF_DEV_ANON_PER_MINUTE:-1200}" NATS_URL="nats://127.0.0.1:${NATS_PORT}" UPLOAD_DIR="$D/uploads" SOURCING_ADDR="$SRC_ADDR" CATALOG_ADDR="$CAT_ADDR" FINANCE_ADDR="$FIN_ADDR" CONTENT_ADDR="$CON_ADDR" ORDERS_ADDR="$ORD_ADDR" NOTIFICATION_ADDR="$NOT_GRPC" GATEWAY_ADDR="$GW_ADDR" IDENTITY_ADDR="$ID_ADDR" ALLOWED_ORIGINS="$ORIGINS" COOKIE_SECURE=false nohup "$D/bin/gateway" >"$D/log/gateway.log" 2>&1 </dev/null & echo $! > "$D/run/gateway.pid"
  sleep 1; status
}

stop_app() { for p in gateway notification orders content finance catalog sourcing identity; do [ -f "$D/run/$p.pid" ] && kill "$(cat "$D/run/$p.pid")" 2>/dev/null || true; rm -f "$D/run/$p.pid"; done; }

down() {
  stop_app
  [ -f "$D/run/nats.pid" ] && kill "$(cat "$D/run/nats.pid")" 2>/dev/null || true; rm -f "$D/run/nats.pid"
  "$PGBIN/pg_ctl" -D "$D/pg" -m fast stop >/dev/null 2>&1 || true
  echo "arrêté (données conservées dans $D)"
}

status() {
  for p in identity sourcing catalog finance content orders notification gateway; do
    if [ -f "$D/run/$p.pid" ] && kill -0 "$(cat "$D/run/$p.pid")" 2>/dev/null; then echo "$p : démarré (pid $(cat "$D/run/$p.pid"))"; else echo "$p : arrêté"; fi
  done
  "$PGBIN/pg_isready" -q -h 127.0.0.1 -p "$PG_PORT" && echo "postgresql : prêt (port $PG_PORT)" || echo "postgresql : arrêté"
  nc -z 127.0.0.1 "$NATS_PORT" 2>/dev/null && echo "nats : prêt (port $NATS_PORT)" || echo "nats : arrêté"
  curl -fsS "http://$GW_ADDR/readyz" >/dev/null 2>&1 && echo "gateway : http://$GW_ADDR (prêt)" || echo "gateway : ne répond pas (voir $D/log/gateway.log)"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  status) status ;;
  logs) tail -n 40 "$D"/log/identity.log "$D"/log/sourcing.log "$D"/log/catalog.log "$D"/log/finance.log "$D"/log/content.log "$D"/log/orders.log "$D"/log/notification.log "$D"/log/gateway.log ;;
  mail) touch "$D/log/mail.log"; tail -n "${2:-30}" "$D/log/mail.log" ;;
  blocks|unblock)
    [ -x "$D/bin/notification" ] || { echo "lancez d'abord : dev-local.sh up"; exit 1; }
    DATABASE_URL="$(url_not)" exec "$D/bin/notification" "$@" ;;
  bootstrap)
    [ $# -eq 3 ] || { echo 'usage : dev-local.sh bootstrap EMAIL "NOM"'; exit 1; }
    [ -x "$D/bin/identity" ] || { echo "lancez d'abord : dev-local.sh up"; exit 1; }
    common_env; exec "$D/bin/identity" bootstrap-admin --email "$2" --name "$3" ;;
  reset-2fa)
    [ $# -eq 3 ] || { echo 'usage : dev-local.sh reset-2fa EMAIL "MOTIF"'; exit 1; }
    [ -x "$D/bin/identity" ] || { echo "lancez d'abord : dev-local.sh up"; exit 1; }
    common_env; exec "$D/bin/identity" reset-staff-2fa --email "$2" --reason "$3" ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
