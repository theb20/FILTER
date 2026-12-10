-- +goose Up
-- Alertes par e-mail à chaque connexion : activées par défaut, désactivables par la personne.
-- L'alerte « nouvel appareil » et les alertes de sécurité (mot de passe, 2FA, sessions) ne sont PAS concernées :
-- elles partent toujours, car elles signalent une prise de contrôle possible.

ALTER TABLE users
    ADD COLUMN login_email_alerts boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE users DROP COLUMN login_email_alerts;
