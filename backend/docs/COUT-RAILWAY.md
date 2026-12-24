# Coût à vide du projet Railway `content-abundance` (production)

Relevé du 24/12/2026, avant modification. But : supprimer le travail fait **sans visite**, sans rien changer
au comportement visible.

## 1. Mesures avant changement

| Grandeur | Valeur relevée |
|---|---|
| Services | 13 (9 applicatifs + NATS + Postgres + 2 Redis) |
| Mémoire moyenne | ≈ 0,56 Go |
| vCPU moyen | ≈ 0,06 |
| Trafic vers Postgres (5432) | ≈ 1 Ko/s **par service**, en continu, pour `ff-orders`, `ff-sourcing`, `ff-content`, `ff-catalog`, `ff-identity`, `ff-finance` — soit ≈ 6 Ko/s au total, ≈ 500 Mo/jour |
| Trafic vers NATS | continu depuis `ff-notification` |
| Mémoire `ff-backoffice` | ≈ 146 Mo |
| Régions | Postgres en `europe-west4`, tous les autres services en `sfo` |
| Connexions `idle in transaction` | 4 |

### D'où venait ce trafic

Le relais d'outbox interrogeait Postgres **toutes les 500 ms** dans chacun des six services qui en font tourner
un (`pkg/outbox/relay.go`, champ `Interval`). Chaque passage à vide coûte trois allers-retours — `BEGIN`,
`SELECT … FOR UPDATE SKIP LOCKED`, `COMMIT` — soit **six transactions par seconde et par service**, sans aucun
événement à relayer. C'est l'exact profil mesuré : six services, ≈ 1 Ko/s chacun, en continu.

Les quatre connexions `idle in transaction` viennent du même endroit : entre le `SELECT` et le `COMMIT`, la session
est dans cet état. Un relevé instantané en attrape quelques-unes sur les six relais.

Le trafic vers NATS depuis `ff-notification` est celui des consommateurs JetStream durables (demandes de livraison
et battements de cœur du client). Il est inhérent à la livraison des messages : **laissé tel quel**.

## 2. Ce qui a changé

| Changement | Fichier |
|---|---|
| Le relais est réveillé par `LISTEN`/`NOTIFY` au lieu d'un ticker de 500 ms ; le ticker ne reste qu'en filet de sécurité, à 60 s | `pkg/outbox/relay.go` |
| `NOTIFY` est émis **dans la transaction** qui écrit la ligne, en un seul aller-retour (CTE modifiante + `pg_notify`) | `pkg/outbox/outbox.go` |
| Pool de connexions réglé explicitement : `MinConns` 0, inactivité 2 min, durée de vie 30 min, `idle_in_transaction_session_timeout` 60 s | `pkg/pgxtx/pool.go`, et les 7 `store.go` |
| Purge quotidienne des lignes d'outbox publiées (rétention 7 j, comme le flux NATS) — `PurgePublished` n'était appelée nulle part | `pkg/outbox/relay.go` |

### Aucun message n'est perdu

Trois garanties, dans cet ordre :

1. **La notification est transactionnelle.** Postgres ne délivre un `NOTIFY` qu'à la validation de la transaction,
   et l'annule avec elle. Une ligne validée est donc toujours annoncée ; une ligne annulée ne l'est jamais
   (test `TestNotificationAnnuleeAvecLaTransaction`).
2. **Le ticker reste un filet.** Si la connexion d'écoute tombe, ou si une notification se perd, le balayage de 60 s
   rattrape la ligne. À chaque reprise de l'écoute après coupure, un réveil immédiat est forcé, car une notification
   a pu être émise pendant la coupure (test `TestRelaisRattrapeSansNotification`).
3. **Les reprises gardent leur heure.** Une ligne en échec est replanifiée (`next_attempt_at`) ; le relais se réveille
   à cette heure-là, sans attendre les 60 s.

La livraison reste « au moins une fois » côté relais et « exactement une fois » côté effet : identifiant d'événement
stable, déduplication NATS sur 2 minutes, table `processed_events`. Le changement ne touche à aucun de ces trois
mécanismes. La coupure `idle_in_transaction_session_timeout` est sûre pour la même raison : une transaction coupée
est annulée, la ligne n'est pas marquée publiée, et elle repart avec le même identifiant.

### Attendu après déploiement

| Grandeur | Avant | Attendu |
|---|---|---|
| Transactions Postgres à vide | 36/s (6 services × 6) | 0,1/s (6 services × 1 par minute) |
| Trafic vers Postgres à vide | ≈ 6 Ko/s | < 0,1 Ko/s |
| `idle in transaction` | 4 | 0 au repos |
| Latence de relais d'un événement | 0 à 500 ms | quelques millisecondes (réveil immédiat) |

La latence s'améliore au passage : l'événement part dès la validation au lieu d'attendre le prochain tick.

## 3. Comment comparer après déploiement

**Métriques Railway** — projet `content-abundance`, environnement `production`, onglet *Metrics*. Comparer sur une
fenêtre de 24 h, hors heures de visite, et relever les mêmes trois grandeurs : *Network egress* du service Postgres,
*Memory* et *CPU* de chaque service. Le point de comparaison est le tableau du §1.

**Côté base** — depuis un service du projet (`railway ssh --service ff-catalog`), sur chaque base :

```sql
-- transactions validées par seconde : relever deux fois à 60 s d'écart, puis diviser l'écart par 60
SELECT datname, xact_commit, now() FROM pg_stat_database WHERE datname LIKE 'filterfinder%';

-- il ne doit plus rien y avoir en « idle in transaction » au repos
SELECT state, count(*) FROM pg_stat_activity GROUP BY state ORDER BY 2 DESC;

-- l'écoute du relais : une connexion par service, qui ne consomme aucun trafic
SELECT count(*) FROM pg_stat_activity WHERE query LIKE 'LISTEN %';

-- la file ne doit pas s'allonger : si ce compte grimpe, le relais ne tourne plus
SELECT count(*) FROM outbox WHERE published_at IS NULL;
```

`xact_commit` est la mesure la plus parlante : son taux doit tomber d'environ 6/s à environ 0,017/s par service.

**Vérification fonctionnelle** — après déploiement, provoquer un événement réel (créer un produit au backoffice) et
vérifier que la notification correspondante part en quelques secondes, pas en une minute. C'est la preuve que le
réveil par `NOTIFY` fonctionne ; si seul le filet de 60 s répondait, le délai serait visible.

## 4. `ff-backoffice` en Serverless

**Possible.** C'est une application Next.js 16 servie en requête/réponse, sans tâche de fond :

- aucun `setInterval`, aucune revalidation périodique (`export const revalidate`) — seulement `revalidatePath`,
  déclenché par une action de l'utilisateur ;
- aucune connexion à Postgres, à NATS ni à Redis (ses variables ne contiennent que `API_URL` et les clés Firebase) ;
- le WebSocket des alertes est ouvert par le **navigateur** vers `ff-gateway`, pas par le serveur du backoffice.

Contrepartie : un démarrage à froid sur la première visite après une période creuse. Pour un back-office
d'administration, c'est acceptable. Gain : les ≈ 146 Mo ne sont plus facturés hors des heures d'utilisation.

**`ff-gateway` ne doit pas passer en Serverless** : il tient les WebSockets d'alertes ouverts.

Le réglage est dans le tableau de bord (service → *Settings* → *Serverless*), pas dans le dépôt. **En attente de ton
accord.**

## 5. Les deux Redis

Un seul des deux sert. `REDIS_URL` de `ff-gateway` pointe sur `redis.railway.internal`, c'est-à-dire le service
nommé **`Redis`**. Aucun autre service du projet n'a de variable Redis, et le code ne connaît qu'un seul Redis
(limitation de débit et idempotence du gateway, `services/gateway/cmd/gateway/main.go`).

**`Redis-JyMP` n'a donc aucun consommateur** (volume `redis-volume-poVE`).

Avant de le supprimer : vérifier qu'il est bien vide (`DBSIZE` et `INFO keyspace`) et garder une sauvegarde du
volume. **Je ne supprime rien sans ton accord** — et comme demandé, je ne touche ni à son image ni à son volume.

## 6. Mettre Postgres et les services dans la même région

Aujourd'hui Postgres est en `europe-west4` et les neuf services en `sfo` : chaque aller-retour SQL traverse
l'Atlantique et un continent, soit ≈ 140 ms. Le relais payait trois allers-retours deux fois par seconde. Même
après le passage à l'événement, **chaque requête d'un visiteur** paie encore cette distance.

Railway ne déplace pas une base avec son volume : il faut recréer et recharger.

### Quel sens choisir

Déplacer **Postgres vers `sfo`** plutôt que les neuf services vers l'Europe : un seul service à recréer au lieu de
neuf, et le volume NATS reste sur place. À arbitrer selon l'endroit d'où viennent les visiteurs — si la clientèle
est en Afrique de l'Ouest ou en Europe, c'est l'inverse qu'il faut faire, et alors ce sont les services qui bougent
(plus long, mais sans transfert de données).

### Déroulé proposé (Postgres vers `sfo`)

1. **Avant.** Créer un nouveau service Postgres dans `sfo`, sans y toucher au reste. Noter la taille de chaque base
   (`\l+`) pour estimer la durée du transfert.
2. **Répétition à blanc.** `pg_dump` → `pg_restore` vers le nouveau service, sans couper la production, pour mesurer
   la durée réelle et vérifier que tout passe (extensions, séquences, tables `goose_*`).
3. **Sauvegarde.** `pg_dump -Fc` de chacune des sept bases `filterfinder_*` (identity, sourcing, catalog, content, finance, notification, orders ; le gateway n’a pas de base), copie conservée hors de Railway, et
   **vérification de la restauration** sur une base jetable. Une sauvegarde non restaurée ne compte pas.
4. **Coupure.** Mettre les neuf services à zéro réplique (ils cessent d'écrire), puis `pg_dump`/`pg_restore` final,
   puis basculer `DATABASE_URL` de chaque service vers le nouvel hôte, puis redémarrer.
5. **Vérification.** `/readyz` de chaque service, un parcours réel de bout en bout, et le compte
   `SELECT count(*) FROM outbox WHERE published_at IS NULL` — il doit se vider.
6. **Après.** Garder l'ancien Postgres **arrêté mais non supprimé** pendant une semaine, retour arrière possible en
   changeant `DATABASE_URL`. Ne le supprimer qu'ensuite.

### Durée de coupure estimée

Entre **20 et 45 minutes** pour des bases de quelques centaines de mégaoctets : l'essentiel est le `pg_dump` et le
`pg_restore` des sept bases, pas la bascule des variables. L'étape 2 donne le chiffre exact avant de s'engager —
c'est pour cela qu'elle est là. À faire sur une plage creuse.

**Rien de tout cela n'est engagé. En attente de ton accord, point par point.**
