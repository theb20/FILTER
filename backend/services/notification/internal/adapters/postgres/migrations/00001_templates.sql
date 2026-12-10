-- +goose Up
-- Gabarits d'e-mails : UNE ligne par (clé, langue). Corriger un texte ou ajouter une langue ne demande donc
-- aucun déploiement de code. La clé vient de la table des règles (services/notification/internal/domain).
CREATE TABLE templates (
    -- « domaine.message » et, facultativement, « #variante » quand un même événement mérite deux messages.
    key         text        NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+(#[a-z0-9_]+)?$'),
    locale      text        NOT NULL CHECK (locale IN ('fr', 'en', 'es')),
    subject     text        NOT NULL CHECK (subject <> ''),
    preheader   text        NOT NULL DEFAULT '',
    title       text        NOT NULL CHECK (title <> ''),
    paragraphs  text[]      NOT NULL DEFAULT '{}',
    cta_label   text        NOT NULL DEFAULT '',
    -- Chemin ajouté à l'URL de base, marqueurs compris. La BASE vient de la configuration : une URL fournie
    -- par un événement serait un vecteur d'hameçonnage.
    cta_path    text        NOT NULL DEFAULT '' CHECK (cta_path = '' OR cta_path LIKE '/%'),
    -- Base du lien : le site public, ou le backoffice pour les messages destinés au personnel.
    cta_base    text        NOT NULL DEFAULT 'site' CHECK (cta_base IN ('site', 'backoffice')),
    note        text        NOT NULL DEFAULT '',
    -- Lignes du tableau de détails, sous la forme « champ:Libellé ».
    row_fields  text[]      NOT NULL DEFAULT '{}',
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (key, locale)
);

-- Adresses bloquées DÉFINITIVEMENT : rebond permanent ou plainte pour pourriel. Un message obligatoire passe
-- outre une désinscription, jamais outre ce blocage : continuer d'écrire à une adresse morte ou à quelqu'un
-- qui nous a signalés coûte la réputation du domaine d'envoi.
CREATE TABLE suppressions (
    email      text        PRIMARY KEY,
    reason     text        NOT NULL CHECK (reason IN ('bounce', 'complaint', 'manual')),
    detail     text        NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE suppressions;
DROP TABLE templates;
