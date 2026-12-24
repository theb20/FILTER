-- +goose Up
-- Commande directe, phase 1 (décisions du 10 déc. 2026, docs/PROPOSITION-COMMANDE.md).
-- Montants : entiers en unités mineures (XOF : le franc), HORS TAXES sauf mention. Prix relus dans le catalogue
-- puis FIGÉS dans la commande.

-- ── panier ────────────────────────────────────────────────────────────────────
-- Un panier par client connecté, ou par jeton d'invité (cookie). Jamais les deux.
CREATE TABLE carts (
    id          uuid        PRIMARY KEY,
    user_id     uuid        UNIQUE,
    guest_token text        UNIQUE CHECK (length(guest_token) BETWEEN 22 AND 64),
    zone_code   text        NOT NULL DEFAULT '' CHECK (length(zone_code) <= 60),
    promo_code  text        CHECK (length(promo_code) <= 40),
    note        text        CHECK (length(note) <= 200),
    converted   int         NOT NULL DEFAULT 0, -- commandes passées depuis ce panier (statistiques)
    merge_hash  text,                           -- empreinte de la dernière fusion (fusion idempotente)
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT carts_owner CHECK ((user_id IS NULL) <> (guest_token IS NULL))
);

-- Une ligne est soit dans le panier, soit « pour plus tard » (saved), jamais les deux.
CREATE TABLE cart_items (
    cart_id      uuid        NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    product_id   uuid        NOT NULL,
    quantity     int         NOT NULL CHECK (quantity BETWEEN 1 AND 9999),
    saved        boolean     NOT NULL DEFAULT false,
    price_at_add bigint      CHECK (price_at_add >= 0),
    added_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cart_id, product_id)
);

-- ── commandes ─────────────────────────────────────────────────────────────────
CREATE TABLE order_counters (
    year int    PRIMARY KEY,
    last bigint NOT NULL DEFAULT 0
);

CREATE TABLE orders (
    id                  uuid        PRIMARY KEY,
    number              text        NOT NULL UNIQUE,              -- CMD-2026-000001
    user_id             uuid        NOT NULL,
    customer_email      text        NOT NULL,
    customer_name       text,
    locale              text        NOT NULL DEFAULT 'fr',
    idempotency_key     text        NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
    status              text        NOT NULL CHECK (status IN ('placed', 'preparing', 'shipped', 'delivered', 'cancelled')),
    payment_status      text        NOT NULL CHECK (payment_status IN ('pending', 'paid', 'partially_refunded', 'refunded', 'failed', 'voided')),
    refund_pending      boolean     NOT NULL DEFAULT false,
    currency            text        NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    -- totaux figés
    subtotal            bigint      NOT NULL CHECK (subtotal >= 0),
    promo_discount      bigint      NOT NULL DEFAULT 0 CHECK (promo_discount >= 0),
    shipping            bigint      NOT NULL DEFAULT 0 CHECK (shipping >= 0),
    free_shipping       boolean     NOT NULL DEFAULT false,
    total_excl_tax      bigint      NOT NULL CHECK (total_excl_tax >= 0),
    tax_rate_bp         int         NOT NULL CHECK (tax_rate_bp BETWEEN 0 AND 10000),
    tax                 bigint      NOT NULL CHECK (tax >= 0),
    total_incl_tax      bigint      NOT NULL CHECK (total_incl_tax >= 0),
    total_paid          bigint      NOT NULL DEFAULT 0 CHECK (total_paid >= 0),
    total_refunded      bigint      NOT NULL DEFAULT 0 CHECK (total_refunded >= 0),
    promo_code          text,
    zone_code           text        NOT NULL,
    payment_method_code text        NOT NULL,
    payment_kind        text        NOT NULL CHECK (payment_kind IN ('mobile_money', 'card', 'bank_transfer', 'cash_on_delivery', 'deferred_invoice')),
    payment_expires_at  timestamptz,
    billing_address     jsonb       NOT NULL,
    shipping_address    jsonb       NOT NULL,
    country             text        NOT NULL CHECK (country ~ '^[A-Z]{2}$'), -- pays de livraison (filtres)
    customer_reference  text        CHECK (length(customer_reference) <= 100),
    note                text        CHECK (length(note) <= 500),
    cancellation_reason text,
    placed_at           timestamptz NOT NULL,
    paid_at             timestamptz,
    cancelled_at        timestamptz,
    updated_at          timestamptz NOT NULL,
    CONSTRAINT orders_idempotency UNIQUE (user_id, idempotency_key),
    CONSTRAINT orders_cancelled CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
    -- Invariant du contrat : commande annulée ET argent encaissé => remboursement à faire.
    CONSTRAINT orders_refund_invariant CHECK (NOT (status = 'cancelled' AND payment_status IN ('paid', 'partially_refunded') AND NOT refund_pending))
);
CREATE INDEX orders_user ON orders (user_id, placed_at DESC);
CREATE INDEX orders_placed ON orders (placed_at DESC);
CREATE INDEX orders_status ON orders (status, payment_status);
-- Échéances de paiement à surveiller (annulation automatique).
CREATE INDEX orders_expiring ON orders (payment_expires_at) WHERE status = 'placed' AND payment_status IN ('pending', 'failed');

CREATE TABLE order_lines (
    order_id         uuid    NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    position         int     NOT NULL,
    product_id       uuid    NOT NULL,
    sku              text    NOT NULL,
    name             text    NOT NULL,
    quantity         int     NOT NULL CHECK (quantity >= 1),
    unit_price       bigint  NOT NULL CHECK (unit_price >= 0),
    tax_rate_bp      int     NOT NULL,
    line_total       bigint  NOT NULL CHECK (line_total >= 0),
    fulfillment_mode text    NOT NULL CHECK (fulfillment_mode IN ('stock', 'made_to_order')),
    lead_time_days   int,
    PRIMARY KEY (order_id, position)
);
CREATE INDEX order_lines_product ON order_lines (product_id);

-- Historique append-only : statut logistique (order) et statut de paiement (payment), notes de l'équipe (note).
CREATE TABLE order_history (
    id        bigserial   PRIMARY KEY,
    order_id  uuid        NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    kind      text        NOT NULL CHECK (kind IN ('order', 'payment', 'note')),
    from_val  text,
    to_val    text        NOT NULL,
    at        timestamptz NOT NULL,
    actor     text        NOT NULL,                 -- customer | system | staff:<id>
    note      text        CHECK (length(note) <= 2000),
    reason    text
);
CREATE INDEX order_history_order ON order_history (order_id, at);

-- ── stock (entrepôt unique « Principal » en phase 1) ──────────────────────────
CREATE TABLE stock_levels (
    product_id uuid        PRIMARY KEY,
    sku        text        NOT NULL,
    on_hand    bigint      NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
    reserved   bigint      NOT NULL DEFAULT 0 CHECK (reserved >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT stock_levels_reserved CHECK (reserved <= on_hand)
);

CREATE TABLE stock_movements (
    id         uuid        PRIMARY KEY,
    product_id uuid        NOT NULL,
    delta      bigint      NOT NULL CHECK (delta <> 0),
    reason     text        NOT NULL CHECK (reason IN ('receipt', 'correction', 'damage', 'return', 'other', 'sale')),
    reference  text        CHECK (length(reference) <= 100),
    note       text        CHECK (length(note) <= 500),
    actor      text        NOT NULL,
    at         timestamptz NOT NULL
);
CREATE INDEX stock_movements_product ON stock_movements (product_id, at DESC);
CREATE INDEX stock_movements_at ON stock_movements (at DESC, id DESC);

-- Réservations : une ligne par (commande, produit) en stock. active → consumed (expédition) | released.
CREATE TABLE stock_reservations (
    owner_ref  uuid        NOT NULL,               -- commande
    product_id uuid        NOT NULL,
    quantity   bigint      NOT NULL CHECK (quantity >= 1),
    status     text        NOT NULL CHECK (status IN ('active', 'consumed', 'released')),
    expires_at timestamptz,                         -- NULL : jusqu'à la livraison
    created_at timestamptz NOT NULL,
    PRIMARY KEY (owner_ref, product_id)
);
CREATE INDEX stock_reservations_expiring ON stock_reservations (expires_at) WHERE status = 'active' AND expires_at IS NOT NULL;

-- ── réglages (order, fulfillment) ────────────────────────────────────────────
CREATE TABLE settings (
    key        text        PRIMARY KEY CHECK (key IN ('order', 'fulfillment')),
    data       jsonb       NOT NULL,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE settings;
DROP TABLE stock_reservations;
DROP TABLE stock_movements;
DROP TABLE stock_levels;
DROP TABLE order_history;
DROP TABLE order_lines;
DROP TABLE orders;
DROP TABLE order_counters;
DROP TABLE cart_items;
DROP TABLE carts;
