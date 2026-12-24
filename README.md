# FilterFinder

![FilterFinder Logo](./src/assets/logo.png)  

**FilterFinder** est une application web permettant aux utilisateurs de **rechercher et comparer des produits ou pièces automobiles**, passer des commandes (devis), consulter des annuaires intelligents et filtrer selon plusieurs critères (prix, catégorie, marque, etc.).

---

## 🚀 Fonctionnalités

- Recherche intelligente de produits/pièces automobiles  
- Filtrage par catégorie, prix, marque, etc.  
- Comparaison de produits  
- Gestion des devis et commandes  
- Mode sombre / clair  
- Interface responsive adaptée aux mobiles et tablettes  

---

## ▶️ Lancer tout l'environnement local (site + backoffice + backend)

```
./dev.sh up                                   # PostgreSQL, NATS, identity, gateway, site, backoffice
./dev.sh admin votre@email.com "Votre Nom"    # une seule fois : crée le premier super-admin (mot de passe saisi au terminal)
./dev.sh status | logs | down
```

| Brique | Adresse |
|---|---|
| Site (Vite) | http://localhost:5173 |
| Backoffice (Next.js) | http://localhost:3100/login |
| API (gateway) | http://127.0.0.1:8080 (`/healthz`) |

### Secrets et configuration avec Infisical

Le projet utilise Infisical Cloud EU au démarrage (pas pendant la construction des images). Le Project ID et la région sont configurés dans [`.infisical.yaml`](./.infisical.yaml). Installez le CLI, puis créez le fichier local contenant uniquement les identifiants Universal Auth :

```sh
npm install --global @infisical/cli
if [ ! -f backend/.env.infisical ]; then cp .env.infisical.example backend/.env.infisical; fi
chmod 600 backend/.env.infisical
# Remplir INFISICAL_CLIENT_ID et INFISICAL_CLIENT_SECRET dans ce fichier local.
```

Le fichier `backend/.env.infisical` est ignoré par Git. Ne collez jamais son contenu dans le code ou dans un ticket. Les secrets applicatifs sont à créer dans le projet Infisical, dans le dossier `/`, avec les noms utilisés par l'application (notamment `BRAVE_SEARCH_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY` et `POSTGRES_PASSWORD` pour Compose). Les variables de configuration comme `API_URL`, `ALLOWED_ORIGINS`, `MAIL_FROM`, `SITE_URL` et `BACKOFFICE_URL` peuvent également y être gérées.

Les scripts de développement récupèrent les secrets de l'environnement `dev` :

```sh
./dev.sh up                       # site, backoffice et backend local
cd frontend && npm run dev        # site seul
cd backoffice && npm run dev      # backoffice seul
./backend/scripts/dev-local.sh up # backend seul
./scripts/compose-infisical.sh up --build # variante Docker Compose (développement)
```

Les environnements `staging` et `prod` doivent exister dans le projet Infisical et contenir leurs propres valeurs. Un lancement ciblé peut utiliser `./scripts/infisical-run.sh prod -- <commande-de-demarrage>`. Les identifiants peuvent venir du fichier local ignoré ou de variables sécurisées fournies par la plateforme d'exécution.

Les anciens fichiers `backend/.env` et `backend/deploy/.env` ne sont plus chargés par les scripts. Ils ne sont pas supprimés automatiquement : gardez-les jusqu'à ce que les secrets nécessaires soient présents dans Infisical et que le démarrage ait été validé. `backend/.env.example` et `backend/deploy/.env.example` restent des inventaires de variables, pas des sources de secrets actives.

Les clés de chiffrement TOTP et des numéros bancaires sont volontairement des fichiers protégés (`0600`), pas des variables d'environnement. Le lancement local continue de créer/conserver ces clés dans `~/.filterfinder/secrets`. En production, les fichiers de clés JWT et de chiffrement doivent être montés ou matérialisés par la plateforme depuis un stockage de secrets, puis référencés par les variables `*_FILE` attendues par les services. Le Docker Compose présent est limité au développement ; aucun pipeline de déploiement production n'existe dans le dépôt.

La Machine Identity `es-holding` a actuellement le rôle Admin selon les informations fournies : remplacez-le par un rôle projet **en lecture seule**, limité au projet, aux environnements et aux chemins nécessaires.

- Les clés n'entrent **jamais en base de données** : le backoffice n'enregistre que le *nom* de la variable qui porte la clé (par exemple `BRAVE_SEARCH_API_KEY` pour la recherche web).
- Ne mettez **aucun secret** dans `frontend/.env` : tout ce qui commence par `VITE_` part dans le navigateur.


### Où se gère quoi (backoffice → site)

Le site ne contient plus aucune donnée : tout ce qu'il affiche se saisit au backoffice et passe par l'API.

| Sur le site | Au backoffice |
|---|---|
| Produits, fiches, prix, médias | Catalogue › Produits (publication contrôlée) |
| Catégories, marques (logos de l'accueil), secteurs | Catalogue › Catégories / Marques / Secteurs |
| Coordonnées, réseaux, chiffres d'accueil | Contenu du site › Informations du site |
| TVA, seuil de livraison offerte, seuils de devis | Boutique › Règles commerciales |
| Zones et frais de livraison, codes promotionnels | Boutique › Zones de livraison / Codes promotionnels |
| « Notre histoire » (accueil : 3 premiers paragraphes et image ; page complète `/about`) | Contenu du site › Pages, adresse `about` |
| Questions fréquentes, pages `terms`, `refund`, `privacy` | Contenu du site › Questions fréquentes / Pages légales (l'adresse de la page est son identifiant) |
| Blog (articles, catégories, étiquettes, auteurs) | Contenu du site › Articles du blog… |
| Avis clients et témoignages d'accueil (sans produit) | Boutique › Avis clients |
| Messages de contact, devis, lettre d'information | Messages reçus / Boutique › Demandes de devis |

Publier un article ou une page exige la permission « Publier — contenu » (`content:publish`).

Le site appelle l'API par un relais Vite (`/v1`) : même origine, cookie de session `HttpOnly` + `SameSite=Strict`. Le backoffice l'appelle depuis son serveur. Les données sont dans `~/.filterfinder` (conservées par `./dev.sh down`). Détails : `backend/README.md`.

---

## 🏗️ Architecture du projet

FilterFinder utilise une architecture **3 tiers** : Frontend, Backend, Base de données.

   +------------------+
   |   Frontend       |  <- React + Tailwind
   +------------------+
            |
            v
   +------------------+
   |   Backend        |  <- Node.js + Express
   +------------------+
            |
            v
   +------------------+
   | Base de données  |  <- MySQL / PostgreSQL
   +------------------+
# ⚠️ Avertissement de licence

© 2025 HL. Tous droits réservés.

Ce projet et tout son contenu (code source, images, textes, designs, logos, données, etc.) sont la **propriété exclusive de FilterFinder**.  

⚠️ **Conditions d’utilisation :**
- Il est **strictement interdit** de copier, modifier, distribuer ou utiliser ce projet sans l’autorisation écrite préalable de FilterFinder.
- Toute utilisation non autorisée pourra entraîner des **poursuites légales** conformément aux lois sur la propriété intellectuelle.

Pour obtenir une autorisation ou une licence d’utilisation, contactez : **contact@filterfinder.com**.


Les services se mettent à jour avec la même commande : ./deploy.sh sans argument recompile les 7 services du backend et les renvoie sur Railway, avec le backoffice et le site.

Quand tu changes du code

Tu modifies ton code, par exemple dans backend/services/catalog/.
Tu lances, depuis le dossier FILTER :

./deploy.sh                # tout : les 7 services + backoffice + site
./deploy.sh catalog        # ou seulement le service modifié (plus rapide)
Railway remplace l'ancienne version par la nouvelle, avec environ 10 secondes de bascule. Les données de la base ne sont pas touchées.
Si tu ne sais pas quel service tu as modifié, lance ./deploy.sh sans argument.

Correspondance entre dossiers et services Railway

Dossier modifié	Commande
backend/services/identity/	./deploy.sh identity
backend/services/catalog/	./deploy.sh catalog
backend/services/content/	./deploy.sh content
backend/services/finance/	./deploy.sh finance
backend/services/notification/	./deploy.sh notification
backend/services/sourcing/	./deploy.sh sourcing
backend/services/gateway/ ou backend/api/ (contrat)	./deploy.sh gateway (+ le service concerné)
backoffice/	./deploy.sh backoffice
frontend/	./deploy.sh site
Quand tu changes un réglage ou une clé (par exemple les clés CinetPay)

Pas besoin de redéployer le code. Ouvre Railway → projet content-abundance → le service (par exemple ff-finance) → onglet Variables, modifie la valeur, puis clique sur Deploy quand Railway le propose. Tu peux aussi me demander de le faire depuis Infisical.

Pour vérifier qu'un service tourne bien après une mise à jour


railway logs -s ff-catalog
Tu dois voir « catalog démarré ». Remplace ff-catalog par le service voulu.