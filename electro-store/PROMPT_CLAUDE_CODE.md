# Prompt pour Claude Code — Page d'accueil e-commerce électronique

> Colle ce prompt dans Claude Code, à la racine du projet `electro-store` (déjà démarré : Vite + React 18 + TypeScript + Tailwind v4 + lucide-react).
> Lance d'abord `npm install && npm run dev` pour voir l'état actuel.

---

## Objectif

Finir et peaufiner la page d'accueil d'une boutique d'électronique pour qu'elle reproduise **au pixel près la mise en page** de la maquette de référence (thème e-commerce tech style « Machic »). La structure de base est déjà codée dans `src/`. **Ne repars pas de zéro** : complète et ajuste l'existant.

Marque : **voltix** (nom et logo originaux, ne pas réutiliser le logo ou le nom du thème d'origine).

## Stack et conventions
- React 18 + TypeScript strict, Vite, Tailwind CSS v4 (tokens dans `src/index.css` via `@theme`), icônes `lucide-react`.
- Police **Inter** (400/500/600/700/800).
- Conteneur centré `max-w-[1200px] px-4`. Grille principale : `grid-cols-[240px_1fr] gap-6`.
- Les données sont dans `src/data.ts` (catégories, produits, marques). Aucun texte produit codé en dur dans les composants.

## Charte graphique (déjà dans `index.css`)
| Token | Hex | Usage |
|---|---|---|
| brand | #1d6fe0 | Boutons « Shop Now », bouton Search, liens « View All », menu actif |
| logo | #f5b400 | Pastille du logo, badge « WEEKEND DISCOUNT » du hero, compteurs panier/wishlist, barre de progression des deals, étoiles |
| price | #e5262f | Prix promo, badges -%, badge « SALE 10% », « Only 5 left in stock » |
| ok | #16a34a | Badge « TOP PRODUCT », icône panier des cartes produit |
| navy | #0d1b2a | Bandeau code promo |
| soft | #f4f6f9 | Fonds des bannières et de la recherche |
| line | #e8eaee | Toutes les bordures |

Style général : très clair, beaucoup de blanc, bordures fines 1px gris clair, coins arrondis légers (`rounded-md`), boutons en pilule (`rounded-full`), typographie petite (11–13px) pour le texte courant.

## Structure de la page (de haut en bas)

1. **TopBar** (h-8, texte 11px gris) : à gauche « About Us · My account · Featured Products · Wishlist » ; à droite « Order Tracking · English ▾ · USD ▾ ». Bordure basse.
2. **Header** (h-72px) : logo (pastille jaune + « voltix® » en gras) · barre de recherche large (sélecteur « All ▾ », loupe, placeholder « Search your favorite product... », bouton bleu « Search » collé à droite) · « Sign In / Account » avec icône user · cœur avec compteur jaune · sac avec compteur + « Total $0.00 ».
3. **NavBar** : bouton « ☰ All Departments ▾ » (240px, bordure, ouvert vers le bas) · liens « Home ▾ » (bleu, actif), « Shop ▾ », « 📱 Cell Phones », « 🎧 Headphones », « Blog », « Contact » · à droite pastille rouge % + « Only this weekend / Super Discount ▾ ».
4. **Bloc 1** — colonne gauche : menu des 11 catégories (icône + libellé, chevron › pour les 4 premières, pastille rouge « SALE 10% » sur Best Sellers). Colonne droite : **Hero** 330px de haut, fond gris clair, photo d'une femme souriante au téléphone à droite (≈60%), à gauche badge jaune « WEEKEND DISCOUNT », titre « Enhance Your » (light) / « **Entertainment** » (bold) ~34px, « Last call for up to **%20** off! » (le %20 en rouge, gros), bouton « Shop Now ». Points de carrousel en bas au centre.
5. **Bande de marques** pleine largeur : OPPO, DELL, Lenovo, ASUS, SAMSUNG, SONY en gris clair, 6 colonnes, bordure basse.
6. **Bloc 2** — colonne gauche (240px), empilée :
   - Liste de 3 garanties (International Shipment / Extended 45 day returns / Secure Payment) avec icône + titre + texte gris, séparateurs.
   - Bannière verticale « WATCH DISCOUNT — New Phone 11 » + Shop Now + image iPhone en bas.
   - « Deals of the week! » : carte produit centrée (casque Bose, badge 8%, cœur + étoile en haut à droite, nom en bleu, étoiles, $439.00 rouge + $479.00 barré, « 3-day Delivery »), puis **compte à rebours** 4 cases (jours/h/min/s) qui décompte réellement, et « Remains until the end of the offer ».
   Colonne droite, empilée (gap 32px) :
   - 2 bannières côte à côte (150px) : « Home Speaker » et « New Smartphones », eyebrow bleu « WEEKEND DISCOUNT », image produit à droite.
   - **Best Sellers** + « View All → » : 4 cartes dans un seul cadre avec séparateurs verticaux. Chaque carte : badge (rouge -% ou vert TOP PRODUCT) en haut à gauche, cœur + étoile en haut à droite, image carrée, nom 2 lignes max, étoiles + nombre d'avis, ancien prix barré au-dessus du prix rouge, icône panier verte à droite, « 2-day Delivery », éventuellement « Only 5 left in stock » en rouge.
   - Bannière large « Momentum 3 Headphone » (145px), image casque à droite.
   - **Latest Deals** + « View All → » : 2 cartes horizontales (image 120px à gauche avec badge, à droite nom, étoiles, prix, **barre de progression jaune** vendu/stock, « Available: 11 — Sold: 41 »).
   - **Bandeau code promo** bleu nuit 60px : « Super discount for your first purchase / Use discount code in checkout page. » à gauche, icône ticket + code « FREE25BAC » à droite.
   - Titre « Smartphones & Accessories » + « View All → » (début de la section suivante).

## Ce qui reste à faire (dans cet ordre)

1. **Images** : remplacer les placeholders `placehold.co` de `src/data.ts` par de vrais visuels (produits détourés sur fond blanc/transparent, photo hero libre de droits type Unsplash). Les ranger dans `public/images/`.
2. **Logo** : créer un SVG propre pour la pastille jaune (forme en goutte/feuille inclinée) dans `src/components/Logo.tsx`.
3. **Logos marques** : remplacer les noms texte par des logos SVG monochromes gris (`opacity-50 hover:opacity-100`).
4. **Section « Smartphones & Accessories »** : grille de 4 à 5 produits avec la même `ProductCard`, puis compléter le bas de page (newsletter + footer 5 colonnes + barre de paiements) dans le même style.
5. **Interactions** : méga-menu au survol des catégories avec chevron ; carrousel automatique du hero (2 slides, points cliquables) ; cœur wishlist qui se remplit ; ajout au panier qui met à jour le compteur et le total (contexte React `CartContext`).
6. **Responsive** : ≥1200px identique à la maquette ; tablette → sidebar masquée derrière le bouton « All Departments », Best Sellers en 2 colonnes ; mobile → header compact avec recherche en dessous, tout en 1 colonne, Latest Deals empilés.
7. **Vérification** : comparer visuellement avec la maquette (espacements, tailles de police, couleurs) et corriger les écarts. Aucun warning TypeScript, `npm run build` doit passer.

Ne modifie pas la charte graphique ni la structure en grille sans raison. Garde les composants petits et typés.
