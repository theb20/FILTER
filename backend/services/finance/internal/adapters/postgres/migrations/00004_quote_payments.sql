-- +goose Up
-- Paiement des devis (décision du 7 déc. 2026) : Mobile Money en ligne (CinetPay) ou virement confirmé par l'équipe.
-- Le montant est toujours décidé par le serveur (devis envoyé − déjà payé) ; l'encaissement produit une opération de
-- recette dont l'écriture reste en BROUILLON (le comptable la valide).

-- Réglages : une seule ligne. Les clés du prestataire n'y sont JAMAIS (variables d'environnement).
CREATE TABLE payment_settings (
    id                       boolean     PRIMARY KEY DEFAULT true CHECK (id),
    mobile_money_enabled     boolean     NOT NULL DEFAULT false,
    bank_name                text        NOT NULL DEFAULT '' CHECK (length(bank_name) <= 120),
    account_holder           text        NOT NULL DEFAULT '' CHECK (length(account_holder) <= 120),
    iban                     text        NOT NULL DEFAULT '' CHECK (length(iban) <= 40),
    bic                      text        NOT NULL DEFAULT '' CHECK (length(bic) <= 11),
    account_number           text        NOT NULL DEFAULT '' CHECK (length(account_number) <= 40),
    bank_instructions        text        NOT NULL DEFAULT '' CHECK (length(bank_instructions) <= 1000),
    deposit_category_id      uuid        REFERENCES operation_categories(id) ON DELETE SET NULL,
    total_category_id        uuid        REFERENCES operation_categories(id) ON DELETE SET NULL,
    mobile_money_account_id  uuid        REFERENCES accounts(id) ON DELETE SET NULL,
    bank_transfer_account_id uuid        REFERENCES accounts(id) ON DELETE SET NULL,
    journal_id               uuid        REFERENCES journals(id) ON DELETE SET NULL,
    updated_by               uuid,
    updated_at               timestamptz
);
INSERT INTO payment_settings (id) VALUES (true);

CREATE TABLE quote_payments (
    id                      uuid        PRIMARY KEY,
    request_id              uuid        NOT NULL,            -- demande de devis (service content)
    quote_number            text        NOT NULL CHECK (length(quote_number) <= 60),
    due_kind                text        NOT NULL CHECK (due_kind IN ('deposit', 'total')),
    method                  text        NOT NULL CHECK (method IN ('mobile_money', 'bank_transfer')),
    status                  text        NOT NULL CHECK (status IN ('pending', 'awaiting_confirmation', 'succeeded', 'failed', 'cancelled')),
    amount_due              bigint      NOT NULL CHECK (amount_due > 0), -- montant demandé par le devis au moment du paiement
    amount                  bigint      NOT NULL CHECK (amount > 0 AND amount <= amount_due),
    currency                text        NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    customer_email          text        NOT NULL,
    customer_name           text        NOT NULL,
    provider                text,
    merchant_tx_id          text        UNIQUE,              -- identifiant envoyé au prestataire (30 caractères au plus)
    provider_tx_id          text,
    payment_url             text,
    notify_token_hash       bytea,                           -- SHA-256 du jeton de notification du prestataire (jamais le jeton lui-même)
    payer_phone             text,
    failure_reason          text,
    note                    text,
    operation_id            uuid        REFERENCES operations(id) ON DELETE SET NULL,
    decided_by              uuid,
    created_at              timestamptz NOT NULL DEFAULT now(),
    settled_at              timestamptz,
    CONSTRAINT quote_payments_provider CHECK ((method = 'mobile_money') = (provider IS NOT NULL)),
    CONSTRAINT quote_payments_settled CHECK ((status = 'succeeded') = (settled_at IS NOT NULL))
);
CREATE INDEX quote_payments_request ON quote_payments (request_id, created_at DESC);
CREATE INDEX quote_payments_status ON quote_payments (status, created_at DESC);
-- Une opération de recette ne sert qu'à UN paiement (l'encaissement n'est jamais compté deux fois).
CREATE UNIQUE INDEX quote_payments_operation ON quote_payments (operation_id) WHERE operation_id IS NOT NULL;

-- +goose Down
DROP TABLE quote_payments;
DROP TABLE payment_settings;
