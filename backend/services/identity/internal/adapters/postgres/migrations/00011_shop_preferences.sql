-- +goose Up
-- Catégories préférées du client (slugs du catalogue), pour personnaliser l'accueil (« Nous vous recommandons »).
ALTER TABLE user_preferences
    ADD COLUMN shop_categories text[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE user_preferences DROP COLUMN shop_categories;
