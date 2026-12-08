-- +goose Up
-- Correction d'un lien MORT dans l'e-mail envoyé à chaque connexion.
--
-- Le bouton pointait vers « /account/security », chemin repris de l'ancien puits d'envoi du service identity
-- et qui n'a jamais existé sur le site : l'onglet « Sécurité » de l'espace client est adressé par l'ANCRE de
-- l'URL (/profil#securite), pas par un chemin. Le bouton tombait donc sur la page « introuvable ».
--
-- La migration 00002 porte désormais la bonne valeur pour une installation neuve ; celle-ci rattrape les
-- installations déjà en service. La condition sur l'ancienne valeur rend la migration SANS EFFET sur une base
-- neuve, et surtout ne piétine pas une correction faite depuis le backoffice.
UPDATE templates SET cta_path = '/profil#securite', updated_at = now()
WHERE key = 'account.login_succeeded' AND cta_path = '/account/security';

-- +goose Down
UPDATE templates SET cta_path = '/account/security', updated_at = now()
WHERE key = 'account.login_succeeded' AND cta_path = '/profil#securite';
