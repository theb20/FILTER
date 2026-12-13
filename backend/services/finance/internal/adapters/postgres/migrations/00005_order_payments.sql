-- +goose Up
-- Paiement des COMMANDES (commande directe, phase 1 — décisions du 10 déc. 2026). Mobile Money (CinetPay), virement
-- bancaire confirmé par l'équipe, paiement à la livraison si l'équipe l'active. Le montant vient de la commande
-- (service orders) ; ce service n'encaisse jamais plus que ce qui reste dû.

-- Réglages : une seule ligne. Les coordonnées bancaires et l'activation de Mobile Money restent dans payment_settings.
CREATE TABLE order_payment_settings (
    id                          boolean     PRIMARY KEY DEFAULT true CHECK (id),
    enabled_kinds               text[]      NOT NULL DEFAULT ARRAY['mobile_money', 'bank_transfer']::text[],
    mobile_money_minutes        int         NOT NULL DEFAULT 30 CHECK (mobile_money_minutes BETWEEN 5 AND 1440),
    bank_transfer_business_days int         NOT NULL DEFAULT 5 CHECK (bank_transfer_business_days BETWEEN 1 AND 30),
    cod_max_amount              bigint      CHECK (cod_max_amount > 0),
    cod_zone_codes              text[]      NOT NULL DEFAULT ARRAY[]::text[],
    updated_by                  uuid,
    updated_at                  timestamptz,
    CONSTRAINT order_payment_settings_kinds CHECK (enabled_kinds <@ ARRAY['mobile_money', 'bank_transfer', 'cash_on_delivery']::text[])
);
INSERT INTO order_payment_settings (id) VALUES (true);

CREATE TABLE order_payments (
    id                uuid        PRIMARY KEY,
    order_id          uuid        NOT NULL,                -- commande (service orders)
    order_number      text        NOT NULL CHECK (length(order_number) <= 40),
    user_id           uuid        NOT NULL,                -- propriétaire (contrôle d'accès du suivi)
    kind              text        NOT NULL CHECK (kind IN ('mobile_money', 'bank_transfer', 'cash_on_delivery')),
    method_code       text        NOT NULL,
    status            text        NOT NULL CHECK (status IN ('requires_action', 'processing', 'succeeded', 'failed', 'cancelled', 'expired')),
    amount            bigint      NOT NULL CHECK (amount > 0),
    currency          text        NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    customer_email    text        NOT NULL,
    customer_name     text,
    idempotency_key   text        NOT NULL,
    provider          text,
    merchant_tx_id    text        UNIQUE,
    provider_tx_id    text,
    payment_url       text,
    notify_token_hash bytea,
    payer_phone       text,
    failure_reason    text,
    bank_reference    text,
    note              text,
    expires_at        timestamptz,
    operation_id      uuid        REFERENCES operations(id) ON DELETE SET NULL,
    decided_by        uuid,
    created_at        timestamptz NOT NULL DEFAULT now(),
    paid_at           timestamptz,
    CONSTRAINT order_payments_idempotency UNIQUE (user_id, idempotency_key),
    CONSTRAINT order_payments_provider CHECK ((kind = 'mobile_money') = (provider IS NOT NULL)),
    CONSTRAINT order_payments_paid CHECK ((status = 'succeeded') = (paid_at IS NOT NULL))
);
CREATE INDEX order_payments_order ON order_payments (order_id, created_at DESC);
CREATE INDEX order_payments_status ON order_payments (status, created_at DESC);
CREATE UNIQUE INDEX order_payments_operation ON order_payments (operation_id) WHERE operation_id IS NOT NULL;

-- +goose Down
DROP TABLE order_payments;
DROP TABLE order_payment_settings;
