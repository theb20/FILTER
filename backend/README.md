# Backend FilterFinder

Microservices Go + contrat d'API. **Phase 2 en cours** : contrat écrit ; `pkg/`, gateway et un premier lot d'identity (inscription, sessions) implémentés en mémoire (voir `docs/IDENTITY-GATEWAY-MAPPING.md` §7).

| Dossier | Contenu |
|---|---|
| `api/openapi.yaml` | Contrat HTTP du gateway (OpenAPI 3.1). Chaque tag porte `x-status: draft \| validated`. |
| `api/route-rpc-map.yaml` | Correspondance exacte route ↔ RPC du périmètre validé. |
| `proto/` | Contrats gRPC internes et événements (`buf lint` / `buf breaking`). En-tête `STATUS: draft \| validated`. |
| `pkg/`, `services/gateway`, `services/identity` | Code Go (workspace `go.work`). Le code dérivé du contrat (`pkg/gen`, `services/gateway/internal/api`) est GÉNÉRÉ par `make generate` et jamais commité. |
| `deploy/` | Docker Compose (PostgreSQL, Redis, NATS, identity, notification, gateway) et Dockerfile — non testés (Docker absent de la machine de développement). |
| `tools/` | Contrôles de cohérence (OpenAPI, machine à états des commandes, génération Go). |
| `docs/` | Propositions et décisions (voir `DECISIONS-PHASE2.md`, `PROPOSITION-STATUTS.md`, `IDENTITY-GATEWAY-MAPPING.md`). |

## Contrôles

```bash
make deps              # une fois
make contract-check    # états + OpenAPI + buf lint + génération Go qui compile
make proto-breaking    # compatibilité (contrats validés), contre origin/main
```

## Règle de génération

Le code serveur (Go) et le client du frontend sont **générés** depuis `api/openapi.yaml` et `proto/` : jamais écrits à la main en parallèle.
Le code Go des `.proto` se génère avec `make generate` (plugins locaux, voir `proto/buf.gen.yaml`).

## Statut de validation

Validé : conventions communes, `proto/common`, `proto/events`, gateway, service `identity`.
Brouillon : tout le reste, à relire route par route avant chaque phase.

## Développement

```bash
make deps && make generate   # outils + code dérivé du contrat
make test                    # vet + tests de pkg, identity, gateway
```

## Persistance et tests d'intégration

- **notification** : SEUL service qui envoie un e-mail. Il lit les événements sur NATS et décide d'après sa **table des règles** (`services/notification/internal/domain/routing.go`), unique source de vérité sur qui reçoit quoi. Les textes vivent dans SA base (table `templates`, trois langues) : corriger une tournure ou ajouter une langue ne demande aucun déploiement. Les bases des liens (`SITE_URL`, `BACKOFFICE_URL`) viennent de la configuration, jamais d'un événement. Il expose un seul port HTTP : les sondes de vie et `/webhooks/resend`, qui reçoit les **rebonds et les plaintes pour pourriel** du fournisseur. Chaque notification est vérifiée par signature (schéma Svix, HMAC-SHA256, fenêtre de rejeu de 5 minutes) **avant** toute lecture ; sans `RESEND_WEBHOOK_SECRET`, l'endpoint n'est pas publié du tout — ouvert, il laisserait n'importe qui faire bloquer l'adresse de n'importe qui. Seuls un rebond que le fournisseur qualifie de `Permanent` et une plainte bloquent une adresse ; un rebond passager ou de gravité inconnue ne bloque rien. Une adresse bloquée ne reçoit plus RIEN, pas même une alerte de sécurité : `./dev.sh blocks` liste les blocages et `./dev.sh unblock <adresse>` défait celui qui serait de trop. Depuis le backoffice, les mêmes opérations se font dans « E-mails envoyés » : *Contenu des e-mails* (relecture d'un brouillon avec des valeurs d'exemple avant enregistrement, et liste des marqueurs que l'événement fournit) et *Adresses bloquées*. Ce port gRPC (`NOTIFICATION_GRPC_ADDR`) ne sert qu'à cette administration, par le gateway ; il n'envoie aucun e-mail.
- **identity** : `STORE=postgres` (défaut hors `ENV=dev`) applique les migrations goose au démarrage (`pkg/outbox` puis identity, tables de version séparées), écrit les événements dans l'**outbox** dans la même transaction que les données, et les relaie vers **NATS JetStream** (déduplication par identifiant d'événement ; consommateurs idempotents via `outbox.Process`). `STORE=memory` n'existe que pour `ENV=dev` et les tests unitaires.
- **`pkg/`** réutilisable tel quel par les autres services : `pgxtx` (unité de travail, `NewPool`), `outbox` (Publisher, Relay, Process, migrations), `natsbus`, `testsupport`.
- Le **relais d'outbox** est réveillé par `LISTEN`/`NOTIFY` : `Publisher` émet `NOTIFY outbox_new` dans la transaction qui écrit la ligne, et le relais écoute ce canal. Le ticker (60 s) ne sert plus que de filet — notification perdue, reprise après échec. À vide, un service n'interroge donc plus Postgres (voir `docs/COUT-RAILWAY.md`).
- Les pools passent tous par `pgxtx.NewPool` : aucune connexion gardée à vide (`MinConns` 0), et `idle_in_transaction_session_timeout` coupe une transaction oubliée ouverte. Réglages : `PG_MAX_CONNS`, `PG_IDLE_SECONDS`, `PG_LIFETIME_SECONDS`, `PG_IDLE_TX_TIMEOUT_SECONDS`.
- **Tests** : `make test-integration` (ou la CI) lance les tests avec PostgreSQL 17 et NATS réels via testcontainers-go (Docker requis) et `REQUIRE_INTEGRATION=1` : un test d'intégration ignoré fait échouer. En local sans Docker : `TEST_DATABASE_URL=postgres://…/postgres TEST_NATS_URL=nats://…` pointe vers des serveurs déjà lancés. Sans rien, seuls les cas de l'adaptateur mémoire tournent.

## Environnement local persistant et premier administrateur

Sans Docker : `backend/scripts/dev-local.sh up` récupère les secrets dans Infisical (`dev`), puis démarre PostgreSQL 17 + NATS JetStream + les services (dont notification) + gateway (données dans `~/.filterfinder`, qui survivent aux redémarrages). Configurez d'abord Universal Auth dans `backend/.env.infisical` (fichier local ignoré par Git, permissions `0600`). Puis `backend/scripts/dev-local.sh bootstrap <email> "<nom>"` crée le **premier super-admin** ; le mot de passe est saisi au terminal (jamais en argument ni en fichier). La commande est refusée dès qu'un super-admin existe. À la première connexion au backoffice, l'application d'authentification (2FA TOTP, obligatoire) est enregistrée et 8 codes de secours sont affichés **une seule fois**.

### Bris de glace : plus aucun administrateur ne peut se connecter

La voie normale en cas de 2FA perdu est **un code de secours**, puis la réinitialisation par un autre administrateur depuis le backoffice (`POST /admin/staff-users/{id}/reset-two-factor`, permission `admin:write`). Cette dernière suppose un administrateur capable de se connecter.

Si **plus aucun** ne peut le faire (application d'authentification et codes de secours perdus), une commande d'exploitation existe, à lancer sur la machine qui héberge le service :

```
backend/scripts/dev-local.sh reset-2fa <email> "<motif>"     # en local
identity reset-staff-2fa --email <email> --reason "<motif>"  # dans le conteneur, en production
```

Elle réinitialise le 2FA d'**un seul compte**, strictement comme la route du backoffice : secret TOTP et codes de secours effacés, sessions de ce compte révoquées, titulaire notifié par e-mail, entrée au journal d'audit (acteur `system`, motif obligatoire, journal en ajout seul). Le mot de passe, l'adresse, les rôles et les données ne changent pas ; à la connexion suivante, la personne réenregistre son application et reçoit 8 nouveaux codes de secours.

Elle est **refusée** si le compte n'est pas actif, et si le compte ne porte pas l'administration : elle rétablit un accès d'administration, elle ne sert pas à prendre la main sur un compte quelconque. Elle exige un terminal interactif et la ressaisie de l'adresse — aucun script ni tâche planifiée ne peut la déclencher.

**Ce qu'elle implique :** l'accès à l'hébergement devient équivalent à un accès d'administration du backoffice. C'est le compromis assumé de tout bris de glace ; limitez l'accès au conteneur de production en conséquence, et créez **au moins deux super-admins** pour ne pas avoir à vous en servir.

La clé `~/.filterfinder/secrets/staff_totp.key` chiffre les secrets 2FA en base : **à sauvegarder**, sans elle les 2FA enregistrés sont irrécupérables.

Personnel (déjà implémenté) : connexion + 2FA, inscription du 2FA, rafraîchissement avec rotation et détection de rejeu, déconnexion, profil. **Reste à écrire** (routes d'identity du personnel) : invitations, changement de mot de passe, réinitialisation du 2FA, rôles et permissions éditables, gestion des comptes. Le rôle `super-admin` (permission joker `*`) est installé par la migration ; son nom est « suggéré, à confirmer » dans le contrat.
