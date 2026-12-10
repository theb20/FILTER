-- Une base PAR SERVICE : un service ne lit jamais les tables d'un autre. PostgreSQL ne crée que
-- POSTGRES_DB au premier démarrage ; les autres bases sont créées ici, une fois, par le point d'entrée
-- officiel de l'image (/docker-entrypoint-initdb.d).
--
-- Ce fichier n'est exécuté QUE si le volume de données est vide. Pour l'appliquer à une installation
-- existante : créer la base à la main (createdb -U filterfinder notification).
CREATE DATABASE notification OWNER filterfinder;
