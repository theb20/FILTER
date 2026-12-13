-- +goose Up
-- Langue du client (fr | en | es) au moment du paiement : l'e-mail « paiement échoué » lui est écrit dans sa langue.
ALTER TABLE order_payments ADD COLUMN locale text NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en', 'es'));

-- +goose Down
ALTER TABLE order_payments DROP COLUMN locale;
