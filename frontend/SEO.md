# Référencement naturel (SEO) — audit et mise en œuvre

Date : 7 déc. 2026 · Site : https://expertises-services-holding.com (Vite + React, rendu navigateur, Firebase Hosting)
Objectif : visibilité des fiches produit et des catégories de filtres industriels en Côte d'Ivoire ; conversion = demande de devis.

## Résumé exécutif

1. **Le site en ligne est exclu des moteurs (P0, constaté).** La page déployée contient à la fois `index, follow` et
   `noindex, nofollow` (le `noindex` « de développement » d'`index.html` a été décommenté au déploiement). Google applique
   la directive la plus restrictive. Corrigé dans le code : le prochain déploiement le retire.
2. **Google aurait indexé le site en anglais (P1, constaté dans le code).** La langue venait du navigateur ; le robot de
   Google se présente en `en-US`. Désormais : français par défaut, anglais et espagnol au choix (décision du 7 déc.).
3. **Toutes les adresses renvoyaient le même HTML (P1).** Même titre, même description, aucune canonique, aperçus de partage
   identiques. Corrigé : chaque page publique a ses balises, figées dans le HTML au build (pré-rendu).
4. **`/robots.txt` et `/sitemap.xml` renvoyaient la page d'accueil (P1, constaté en ligne).** Corrigé : fichiers réels.
5. **Adresses produit opaques `/card?id=<uuid>` (P2).** Remplacées par `/produit/<slug>` ; les anciennes redirigent.

Aucun classement n'est garanti ; les effets se mesurent dans la Search Console après déploiement.

## Méthode et limites

- Code du dépôt (`frontend/`, contrat `backend/api/openapi.yaml`), site en ligne interrogé en lecture (curl), navigateur
  Chromium 151 (Playwright 1.62) sur une pile locale ISOLÉE alimentée par des données de test.
- Mesures de performance : mobile simulé (412 px, 1,6 Mbit/s, 150 ms, processeur ÷4), médiane de 3 passages, serveur de
  test reproduisant `firebase.json`. Ce sont des données de LABORATOIRE, pas de terrain (CrUX).
- **Non vérifié** : Search Console (indexation réelle, requêtes, clics), Analytics, Lighthouse/PageSpeed (exécution refusée
  dans cet environnement), volumes de recherche (aucun outil de mots-clés connecté : rien n'est chiffré ici).

## Constats priorisés

| Priorité | Périmètre | Constat et preuve | Impact | Effort | Action |
|---|---|---|---|---|---|
| P0 | Tout le site en ligne | `noindex, nofollow` dans le HTML servi par `.com` et `.web.app` | Aucune page indexable | Faible | Fait : retiré, avertissement dans `index.html` ; **redéployer** |
| P1 | Langue | `navigator.language` → `en` pour Googlebot | Contenu indexé en anglais | Faible | Fait : français par défaut |
| P1 | Toutes les pages | HTML initial identique, pas de canonique, `og:image` relative | Titres/aperçus génériques, doublons `.web.app`/`.com` | Moyen | Fait : `seo.js` + pré-rendu des en-têtes, canonique absolue sur `.com` |
| P1 | robots / sitemap | Réécriture `** → index.html` : 200 HTML pour `/robots.txt` | Pas de sitemap | Faible | Fait : `robots.txt`, `sitemap.xml` généré au build |
| P1 | Pages privées et 404 | Indexables (compte, panier, connexion, recherche, 404 en 200) | Pages pauvres indexées, « soft 404 » | Faible | Fait : `noindex, follow` |
| P1 | Fiche produit | CLS 0,63 (pied de page repoussé au chargement) | Core Web Vitals « mauvais » | Faible | Fait : hauteur réservée → CLS 0 |
| P1 | Performance mobile | LCP ≈ 5,6 à 8,8 s en laboratoire ; écran de chargement imposé 1 s (`loader.js`) | LCP « mauvais » (> 2,5 s) | Moyen | **À faire** : alléger le JS initial, supprimer le délai minimal du chargeur, optimiser la vidéo/images d'accueil |
| P2 | Fiches produit | `/card?id=<uuid>` | Adresses illisibles au partage | Moyen | Fait : `/produit/<slug>` + redirection |
| P2 | Données structurées | `Product` réduit (nom, SKU) ; rien sur l'accueil | Pas d'éligibilité aux résultats enrichis | Faible | Fait : `Product` (image, description, offre XOF si prix fixe), `BreadcrumbList`, `WebSite`, `Organization` |
| P2 | Pages catégorie/marque/secteur | Titre H1 et `<title>` génériques | Pages d'entrée peu distinctes | Faible | Fait : titre, description et canonique propres |
| P2 | Pages catalogue à paramètres | `/category?cat=…` non pré-rendables (fichiers statiques par chemin) | Canonique posée seulement après JavaScript | Moyen | **Recommandé** : adresses `/categorie/<slug>`, `/marque/<slug>`, `/secteur/<slug>` |
| P3 | Marque | « Holding Ledan & Associé » (logo, organisation) vs « FilterFinder » (titres) vs domaine `expertises-services-holding` | Signal de marque dispersé | — | **À décider** (voir Points à confirmer) |
| P3 | Code | Clé `nav.account` en double dans les 3 traductions ; ESLint absent du projet | Qualité | Faible | À corriger par l'équipe |

## Modifications effectuées

| Fichier | Changement | Validation |
|---|---|---|
| `index.html` | Titre/description fidèles (filtres industriels, Côte d'Ivoire), `og:*`/`twitter:*` absolus, `keywords` et `noindex` commenté retirés | HTML pré-rendu inspecté |
| `src/assets/lib/seo.js` (nouveau) | `useSeo` : titre, description, robots, canonique sur `SITE_URL`, Open Graph, Twitter ; `usePrivatePage` ; `productPath` | Navigateur : 13 scénarios |
| `src/main.jsx` | Retire les copies statiques des données structurées au démarrage (pas de doublon) | 1 seul JSON-LD rendu |
| Pages publiques | Titres + descriptions (FR/EN/ES) : accueil, catalogue, catégories/marques/secteurs, marques, contact, devis, confidentialité, pages « about/terms/refund », blog, fiche produit | idem |
| Pages privées | `noindex, follow` : compte, panier, connexion, mot de passe, OAuth, vérification e-mail, sécurisation, résultats web, 404, page non publiée, produit introuvable, recherche libre, filtres combinés | idem |
| `I18nProvider.jsx` | Français par défaut (choix mémorisé conservé) | Googlebot `en-US` → `lang="fr"` |
| `productDetail.jsx`, `App.jsx`, `ProductCard.jsx`, `Latest.jsx` | Route `/produit/:slug`, redirection de `/card?id=`, JSON-LD `Product` + `BreadcrumbList`, hauteur réservée au chargement | Redirection et CLS mesurés |
| `home.jsx` | JSON-LD `WebSite` + `Organization` (données saisies au backoffice ; rien d'inventé) | HTML inspecté |
| `public/robots.txt` | Tout autorisé (les pages privées se déclarent `noindex`), lien vers le sitemap | 200 `text/plain` |
| `scripts/prerender.mjs` (nouveau), `package.json` | `npm run build:seo` : build, en-têtes pré-rendus par page, `sitemap.xml` | 8 pages pré-rendues, 11 adresses au sitemap (données de test) |
| `firebase.json` | `cleanUrls`, application vierge servie par `app.html`, cache long des fichiers hachés | Serveur de test équivalent |
| `public/loader.js` | Pas d'écran de chargement si le contenu est déjà présent | — |
| Contrat API | `ProductSummary.slug` (liens des listes vers `/produit/<slug>`) | `check_contract.py` cohérent, tests gateway |

**Choix technique mesuré** : le pré-rendu fige uniquement l'EN-TÊTE HTML. Figer aussi le contenu a été testé puis abandonné :
React remplace ce contenu au démarrage, ce qui faisait sauter la page (CLS accueil 0 → 0,26 ; fiche 0,64 → 0,89).

## Déploiement

```sh
cd frontend
PRERENDER_API=https://<API publique> npm run build:seo   # build + en-têtes pré-rendus + sitemap.xml + robots.txt
firebase deploy --only hosting                           # par la personne habilitée
```

Le pré-rendu lit l'API publique (lecture seule) : à relancer après chaque publication importante (produits, articles,
pages). Il échoue (code 1) si aucune page n'a pu être pré-rendue : ne pas déployer dans ce cas.

**Garde-fou** : `firebase.json` réécrit toute adresse non pré-rendue vers `/app.html`. Si ce fichier manque, TOUTES les
pages répondent « Page Not Found » (seule l'accueil survit, car `index.html` est un fichier réel). `vite.config.js`
écrit donc `app.html` à la fin de CHAQUE build : un déploiement fait avec `npm run build` perd le pré-rendu, mais le
site reste entièrement navigable. `build:seo` reste la commande de déploiement.

Après déploiement : vérifier `https://expertises-services-holding.com/robots.txt`, `/sitemap.xml`, l'absence de
`noindex` dans le code source de l'accueil, puis déclarer le domaine et le sitemap dans la Google Search Console.

## Plan d'action

- **0–30 jours** : redéployer avec `build:seo` ; Search Console (propriété de domaine, sitemap, inspection d'URL de l'accueil,
  d'une catégorie, d'une fiche) ; Rich Results Test sur une fiche produit ; publier les pages `about`, `terms`, `refund`
  (actuellement non publiées donc non indexées) ; renseigner les fiches produit (descriptions utiles, images réelles avec
  texte alternatif).
- **31–60 jours** : performance mobile (délai minimal du chargeur, poids du JS et des médias de l'accueil) ; adresses de
  catégorie/marque/secteur sans paramètres (pré-rendables) ; fiche Google Business Profile si l'adresse d'Abidjan reçoit du
  public (ne pas créer de fiche pour une simple domiciliation).
- **61–90 jours** : contenus de blog répondant aux questions réelles des acheteurs (équivalences de références, entretien) ;
  analyse des requêtes de la Search Console pour ajuster titres et descriptions ; versions EN/ES indexables seulement si un
  marché le justifie (adresses par langue + hreflang).

## KPI à suivre

| KPI | Valeur initiale | Cible / hypothèse | Source | Fréquence |
|---|---|---|---|---|
| Pages indexées (accueil, catégories, fiches) | 0 attendu (noindex en ligne) — à confirmer | Toutes les pages du sitemap | Search Console › Pages | Hebdomadaire |
| Impressions / clics organiques | Inconnu | Hausse après indexation (pas de chiffre promis) | Search Console › Performances | Hebdomadaire |
| CTR par groupe de pages | Inconnu | À fixer après 4 semaines de données | Search Console | Mensuelle |
| Demandes de devis issues du référencement | Inconnu | À mesurer (aucun outil d'analyse en place) | À équiper | Mensuelle |
| LCP / CLS mobile (terrain) | Labo : LCP 5,6–8,8 s ; CLS 0 (accueil), 0 (fiche, corrigé) | LCP ≤ 2,5 s, CLS ≤ 0,1 au 75e centile | CrUX / PageSpeed | Mensuelle |

## Points à confirmer

- **Nom à mettre en avant** : « FilterFinder » (titres actuels, `WebSite`) ou « Holding Ledan & Associé » (logo, organisation,
  `og:site_name` à aligner) ? Le domaine ne reprend ni l'un ni l'autre.
- `https://www.expertises-services-holding.com` répond 404 : rediriger le `www` vers le domaine nu.
- `*.web.app` / `*.firebaseapp.com` servent le même site : la canonique pointe vers `.com` ; une redirection côté
  hébergement serait plus nette.
- Données de développement visibles par le sitemap si on pré-rend contre la base de dev (ex. secteur « test ») : toujours
  utiliser l'API de PRODUCTION pour `build:seo`.
