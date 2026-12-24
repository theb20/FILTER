# Commande directe en ligne : phase 1

Statut : **VALIDÉ le 10 déc. 2026** (réglages du §4 acceptés tels quels ; un produit sans stock saisi est refusé, sauf « sur commande »). Une fois validée, ses routes passent en `validated` dans `openapi.yaml` et `route-rpc-map.yaml`. Les `.proto` concernés passent eux aussi en `validated`.

Déploiement production (12 déc. 2026) : service Railway `ff-orders` créé avec la base dédiée `filterfinder_orders`; `ORDERS_ADDR` raccordé au Gateway. Le workflow et le script de déploiement incluent désormais `orders`.

Décisions de l'utilisateur (10 déc. 2026) :
- vraie commande directe, et non panier → devis ;
- moyens de paiement : Mobile Money (CinetPay), virement, et paiement à la livraison **seulement s'il est activé dans les réglages du backoffice** ;
- **suivi de stock**.

Les règles de statut et de paiement sont celles déjà validées dans [PROPOSITION-STATUTS.md](PROPOSITION-STATUTS.md). Ce document ne les modifie pas.

---

## 1. Architecture

Les gRPC définis restent la référence. Seule la répartition entre processus est choisie pour la phase 1.

| Processus (Railway) | Base | Services gRPC implémentés |
|---|---|---|
| **`orders`** (nouveau) | `filterfinder_orders` | `cart.v1.CartService`, `order.v1.OrderService`, `fulfillment.v1.FulfillmentService` (stock et réservations seulement) |
| `finance` (existant) | `filterfinder_finance` | `payment.v1.PaymentService`, qui s'ajoute au paiement des devis : même prestataire CinetPay, mêmes coordonnées bancaires, même comptabilisation |

Le gateway joint ces services par adresse : `ORDERS_ADDR` pour panier, commande et stock, `FINANCE_ADDR` pour le paiement. Les échanges passent par l'outbox et NATS :
- `PaymentSucceeded` / `PaymentFailed` (finance → orders) ;
- `OrderPlaced`, `OrderStatusChanged` (orders → notification, pour les e-mails).

**Prix et taxes.** Le prix de chaque ligne est relu dans le catalogue au moment de la commande, puis figé. Le taux de TVA vient des réglages commerce : 18 % aujourd'hui. La livraison suit la zone choisie dans le panier : zones et seuil de livraison gratuite viennent des réglages du site. Le service `pricing` (règles fiscales, remises volume, devises) reste hors phase 1, et la devise de commande est le XOF.

## 2. Routes de la phase 1 (route ↔ RPC)

### Site (client connecté)

| Route | RPC |
|---|---|
| `GET /cart` | `cart.GetCart` |
| `POST /cart/items` | `cart.AddItem` |
| `PATCH /cart/items/{productId}` | `cart.SetQuantity` |
| `DELETE /cart/items/{productId}` | `cart.RemoveItem` |
| `POST /cart/merge` | `cart.MergeCart` : à la connexion, le panier local (`ff_cart_v1`) rejoint le panier du compte |
| `PUT /cart/zone` | `cart.SetZone` |
| `PUT /cart/note` | `cart.SetNote` |
| `POST /orders` | `order.CreateOrder` : relit le panier, revérifie prix et stock, réserve le stock |
| `GET /orders` | `order.ListOrders` |
| `GET /orders/{id}` | `order.GetOrder` |
| `POST /orders/{id}/cancel` | `order.CancelOrder` : autorisé tant que la commande est `placed` |
| `GET /payment-methods` | `payment.ListPaymentMethods` : seuls les moyens activés **et** configurés |
| `POST /payments` | `payment.CreatePayment` : redirection CinetPay, instructions de virement, ou rien (livraison) |
| `GET /payments/{id}` | `payment.GetPayment` |
| `POST /webhooks/payments/{provider}` | **existant**, élargi : une notification CinetPay vise un devis **ou** une commande |

### Backoffice

| Route | RPC | Permission |
|---|---|---|
| `GET /admin/orders` | `order.ListOrdersAdmin` | `orders.read` |
| `GET /admin/orders/{id}` | `order.GetOrder` (vue personnel) | `orders.read` |
| `POST /admin/orders/{id}/transitions` | `order.TransitionOrder` | `orders.write` |
| `POST /admin/orders/{id}/notes` | `order.AddOrderNote` | `orders.write` |
| `GET/PUT /admin/order-settings` | `order.GetSettings` / `PutSettings` | `settings.write` |
| `GET /admin/payments`, `GET /admin/payments/{id}` | `payment.ListPayments` / `GetPayment` | `finance.read` |
| `POST /admin/payments/{id}/mark-paid` | `payment.MarkPaymentPaid` : virement reçu, ou encaissement à la livraison | `finance.write` |
| `GET/PUT /admin/payment-settings` | `payment.GetSettings` / `PutSettings` : moyens activés (dont la livraison), délais, garde-fous | `settings.write` |
| `GET /admin/stock`, `POST /admin/stock/adjustments`, `GET /admin/stock/movements` | `fulfillment.ListStock` / `AdjustStock` / `ListStockMovements` | `catalog.write` |
| `GET/PUT /admin/fulfillment-settings` | `fulfillment.GetSettings` / `PutSettings` : durées de réservation | `settings.write` |

**Hors phase 1** : remboursements (`/admin/refunds`, `/admin/orders/{id}/refunds`), facture PDF, entrepôts multiples, import et export de stock, codes promo dans le panier, « sauvegarder pour plus tard », panier → devis, tableaux de bord, carte bancaire, facture différée.

Le remboursement automatique à l'annulation d'une commande payée est **signalé** : `refundPending = true` et alerte au backoffice. Il sera **traité** en phase 2, manuellement d'ici là.

## 3. Stock

- Un **entrepôt unique** « Principal » est créé automatiquement. Le multi-entrepôt viendra plus tard.
- Chaque produit a :
  - une quantité **en stock** ;
  - une quantité **réservée** ;
  - le **disponible**, égal à `stock − réservé` ;
  - un seuil d'alerte.

  Le personnel ajuste le stock au backoffice, et chaque mouvement est historisé (qui, quand, pourquoi).
- **Produit sans stock saisi** : la commande est refusée (`OUT_OF_STOCK`), sauf pour un produit « sur commande » (`made_to_order`), qui ne consomme pas de stock.
- **Réservation à la commande**, avec une durée qui dépend du moyen de paiement :
  - Mobile Money : 30 min ;
  - virement : égale au délai de virement ;
  - livraison : jusqu'à la livraison.

  Paiement reçu → la réservation devient une **sortie de stock**. Expiration ou annulation → le stock est **libéré**.
- La fiche produit et le panier affichent la disponibilité réelle.

## 4. Valeurs proposées (modifiables au backoffice)

| Réglage | Proposition |
|---|---|
| Délai de paiement Mobile Money | 30 minutes, puis annulation automatique et stock libéré |
| Délai de virement | 5 jours ouvrés |
| Paiement à la livraison | **désactivé** ; l'activer au backoffice, avec plafond de montant et zones facultatifs |
| Annulation par le client | tant que la commande est `placed` (pas encore en préparation) |
| Numéro de commande | `CMD-2026-000001` (année, puis compteur sur 6 chiffres) |
| Compte client | **obligatoire** pour commander (le contrat l'exige) ; le panier invité est conservé puis fusionné à la connexion |

## 5. E-mails (service `notification`)

- Commande enregistrée, avec récapitulatif et, pour un virement, les instructions et l'échéance.
- Paiement reçu.
- Commande expédiée.
- Commande annulée.

Tous en français, anglais et espagnol, comme les autres modèles.

## 6. Ordre de livraison du code

1. Contrat :
   - statut `validated` sur ces routes ;
   - `route-rpc-map.yaml` et `ogen.yml` ;
   - les permissions `orders.*`.
2. Service `orders` :
   - migrations ;
   - panier, commande et stock ;
   - tests unitaires, puis tests d'intégration PostgreSQL.
3. `finance` : `PaymentService` pour les commandes, en réutilisant CinetPay, et le webhook élargi.
4. Gateway (gestionnaires), plus `dev-local.sh` et `deploy.sh`.
5. `notification` : les modèles d'e-mails.
6. Site :
   - fusion du panier à la connexion et au passage en commande ;
   - le tunnel existant est branché tel quel.
7. Backoffice :
   - menus Commandes et Stock ;
   - réglages paiement et livraison.
8. Essai complet en local. Déploiement **sur accord**, avec création du service Railway `ff-orders` et de sa base.
