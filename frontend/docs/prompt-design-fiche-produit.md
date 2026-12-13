# Prompt — Design complet de la page « Fiche produit »

> Copiez tout ce qui suit dans l'outil de design ou de génération d'interface.

---

## 1. Contexte

Conçois la **page de détail d'un produit** d'un site e-commerce B2B/B2C de **pièces et consommables industriels**
(filtres à huile, à air, hydrauliques, cartouches d'eau, groupes électrogènes, panneaux solaires…), vendu en
**Côte d'Ivoire** (Abidjan, intérieur du pays, international). Les prix sont en **francs CFA (F CFA, XOF), sans
centimes**, affichés **hors taxes (HT)** avec la TVA indiquée à part. Clients : particuliers, garages,
entreprises, acheteurs professionnels qui commandent parfois en volume ou demandent un devis.

Ton visuel : **sérieux, technique, rassurant, net**. Pas de fioritures, pas de faux signaux d'urgence
(« plus que 2 en stock ! », compte à rebours, faux prix barré). **Aucune donnée inventée** : un bloc sans donnée
réelle ne s'affiche pas (pas d'avis factices, pas de nombre de ventes, pas de prix conseillé barré).

Langues : français (par défaut), anglais, espagnol. Prévoir des libellés de longueur variable.

---

## 2. Identité visuelle (jetons de design)

Police : **Inter** (repli Roboto, system-ui), sans-serif.

| Jeton | Valeur | Usage |
|---|---|---|
| `night` | `#0F1A2D` | Texte fort, titres, prix, bouton secondaire, pastilles sombres, contour de focus |
| `navy` | `#17253C` | Survol du bouton sombre |
| `abyss` | `#0A1322` | Bandes de contraste profondes |
| `action` | `#76B6D4` | Bouton principal, pastille promo (bleu ciel du logo) |
| `action-dark` | `#5A9CBC` | Survol / pression du bouton principal |
| `action-soft` | `#A9D8EE` | Reflet clair, accents sur fond sombre, vignette active de la visionneuse |
| `link` | `#1B6E96` | Liens |
| `slate` | `#3A4A63` | Texte secondaire |
| `page` | `#F4F7FA` | Fond de page légèrement bleuté |
| `info` | `#E7F2F9` | Bandeaux d'information |
| `mist` | `#DCE7F0` | Filets, séparateurs |
| `muted` | `#EDF1F6` | Surfaces neutres |
| `brand-red` | `#D7452B` | Cœur « gardé de côté » actif |
| `trust` | `#00B67A` | Signaux de confiance |
| Gris | gray-100 `#F3F4F6`, gray-200 `#E5E7EB`, gray-500/600/700 | Fonds d'encadrés, filets, textes atténués |

Couleurs de signal **sémantiques** (ne jamais les passer en bleu de marque) : vert = succès / disponible,
ambre = avertissement / stock faible, rouge = erreur / rupture.

Le bouton principal de marque peut utiliser un **dégradé du chevron du logo** `#76B6D4 → #A9D8EE` avec texte `night`.

Échelle typographique :
- Display 40 px / 1.1 / −0.02em
- H2 24 px / 1.25 / −0.01em
- H3 17 px / 1.35
- Corps 15 px / 1.55
- Petit 13 px / 1.45
- Micro 11.5 px / 1.4 / +0.12em (capitales)

Rayons : 6 px (boutons, vignettes, champs), 8 px (encadrés, tableaux), 16 px (cadre de l'image principale),
pilule (pastilles, boutons ronds).

Focus clavier : contour de 2 px `night`, décalé de 2 px, **toujours visible**.

---

## 3. Structure générale

Page sur fond blanc, pleine largeur, marges latérales 16 px (mobile) / 24 px (tablette) / 32 px (desktop),
marge basse de 96 px (pour la barre d'achat collante). Ordre vertical :

1. En-tête de fiche (fil d'Ariane + partage, marque, titre, repères, note)
2. Zone héros en **deux colonnes égales** (desktop ≥ 1024 px) : **galerie à gauche, bloc d'achat à droite**,
   écart 32 px, alignées en haut. Sur mobile : galerie puis achat, empilés.
3. Carrousel « Produits associés »
4. Sections pleine largeur dépliables : Description, Caractéristiques, carte Boutique, Avis clients,
   Compatibilités et références, Questions fréquentes
5. Barre d'achat collante en bas d'écran (apparaît quand le bloc d'achat sort de l'écran)

---

## 4. En-tête de fiche

Séparé du reste par un filet bas gris clair (1 px), padding bas 16 px.

**Ligne 1** (desktop : une ligne justifiée ; mobile : empilée) :
- **Fil d'Ariane** à gauche, 12.5 px, gris 600 : `Accueil / Produits / {Catégorie} / {Nom du produit}`.
  Séparateurs « / » gris 400. Liens soulignés au survol, couleur `link`. Le dernier élément (produit courant)
  en `night`, medium, tronqué à ~46 caractères avec points de suspension.
- **Partage** à droite : libellé « Partager » 13 px gris 600, puis 4 boutons ronds de 32 px (icônes 15–18 px,
  `night`, fond transparent, survol gris 100) : **WhatsApp, Facebook, e-mail, X**. Le message pré-rempli
  contient le nom, le prix et une invitation : « Ça pourrait vous intéresser : {nom}, {prix} HT. Commandez-le en
  quelques clics 👇 » + lien.

**Marque** (si renseignée), marge haute 20 px, 14 px : nom de la marque en `night` semi-gras, puis lien
« 🏪 Afficher la boutique » (icône magasin 14 px, couleur `link`).

**Titre H1** : 24 px mobile / 28 px desktop, gras, `night`, interligne serré, **2 lignes maximum** (coupure
propre au-delà).

**Repères** (pastilles en ligne, écart 8 px, marge haute 12 px) :
- « Fabriqué sur commande » (si applicable) : pastille sombre `night`, texte blanc, 12 px gras.
- « Référence {REF} » : pastille neutre gris 100, texte gris 700, 12 px medium.
- Catégorie : pastille neutre cliquable (survol gris 200).

**Note** (seulement s'il existe des avis) : 5 étoiles de 15 px, la moyenne en gras (« 4,6 »), lien
« {n} avis » qui ouvre et fait défiler jusqu'à la section Avis, petite icône info avec infobulle
« Basé sur {n} avis ».

---

## 5. Galerie (colonne gauche)

Collante sur desktop (reste visible au défilement, ancrée à 16 px du haut).

- **Vignettes verticales** à gauche (desktop/tablette uniquement), colonne de 64 px de large, hauteur max 456 px
  avec défilement : carrés de 64 × 64 px, fond gris 100, rayon 6 px, image contenue avec 4 px de marge.
  Vignette active : **bordure 2 px `night`** ; inactives : bordure 1 px gris clair. Survol ou focus = changement
  d'image immédiat. Flèches ↑/↓ au clavier.
- **Image principale** : cadre **carré**, fond gris 100, **rayon 16 px**, image contenue avec 24 px de marge.
  - Survol : **loupe ×2** qui suit le curseur (zoom fluide 150 ms).
  - Clic : ouvre la **visionneuse plein écran**.
  - Pastille « 🔍 Survolez pour zoomer » en bas à gauche (fond blanc 90 %, 11 px, gris 600, desktop seulement).
  - Si plusieurs photos : flèches ‹ › rondes de 36 px (fond blanc, ombre moyenne) centrées verticalement à
    12 px des bords, et compteur « 2 / 5 » en bas à droite (pilule `night` 80 %, texte blanc 11 px).
  - **Bouton cœur** « Garder cet article de côté » en haut à droite : rond de 40 px, fond blanc, ombre ; cœur
    vide `night`, plein `brand-red` quand actif.
- **Sans photo** : une **vue 3D animée** d'un filtre (particules, rotation au glisser) remplace l'image, avec un
  dessin au trait gris en attendant le chargement.

**Visionneuse plein écran** : fond `night` à 95 %, barre haute (nom du produit tronqué en blanc 14 px + bouton
fermer ✕ rond 40 px), image centrée au maximum de l'espace, flèches rondes de 44 px (fond blanc 90 %),
rangée de vignettes de 56 px en bas (active : bordure 2 px `action`). Échap ferme, ←/→ naviguent, le défilement
de la page est bloqué.

---

## 6. Bloc d'achat (colonne droite)

### 6.1 Produit à prix fixe

1. **Prix** : 32 px mobile / 36 px desktop, gras, `night`, ex. « 12 500 F CFA ». Pas de prix barré.
2. Sous le prix, 13 px gris 600 : « Prix unitaire HT, hors TVA (18 %). »
3. **Remise sur volume** (si le catalogue en définit) : lien-bouton 13 px avec une pastille promo `action`
   « −10 % » + « Remise sur volume dès 50 unités » + chevron qui pivote. Au clic, un **tableau** zébré
   (gris 100 / blanc, rayon 8 px, 13 px) : « Dès 50 unités | −5 % | 11 875 F CFA / unité ». Pourcentage en vert.
4. **Encadré des montants** (fond gris 100, rayon 8 px, padding 16 px, 13 px) :
   - « Total hors taxes …… 37 500 F CFA » (valeur en gras `night`)
   - « Total TTC (TVA 18 %) …… 44 250 F CFA »
   - Filet, puis « Payable par Mobile Money, Virement bancaire… » (12.5 px gris 600).
   Les totaux se recalculent avec la quantité.
5. **Déclinaisons** (si elles existent ; sinon rien).
6. **Disponibilité** : pastille d'état : « En stock » (vert), « Stock faible : plus que N » (ambre, seulement
   si le stock réel est bas), « Rupture de stock » (rouge), « Fabriqué sur commande », « Disponibilité sur demande ».
7. **Quantité** : libellé 13 px medium « Quantité », sélecteur − [ 1 ] + (plafonné au stock disponible). Si le
   produit a un **minimum de commande**, l'afficher clairement (« Vendu par 100 unités minimum ») et démarrer
   le sélecteur à ce minimum.
8. **Deux boutons** côte à côte (desktop) ou empilés (mobile), hauteur **48 px**, rayon 6 px, 15 px gras,
   pleine largeur de leur colonne, écart 10 px :
   - **« Commander maintenant »** : fond `action` (ou dégradé du chevron), texte `night`, survol `action-dark`.
   - **« 🛒 Ajouter au panier »** : fond `night`, texte blanc, survol `navy`.
   - Désactivés (fond gris 200, texte gris) si rupture.
   - Au clic : une **animation** fait voler une miniature du produit vers l'icône panier de l'en-tête ;
     notification « {produit} ajouté au panier ».
9. Lien discret 13 px `link` : « Besoin d'un volume ? Demander un devis ».

### 6.2 Produit « sur devis »

Prix remplacé par **« Sur devis »** (même taille), puis 13 px gris 700 : « Le prix de cette pièce vous est
communiqué dans notre devis, selon la quantité et le délai souhaités. », pastille de disponibilité, et **un seul
bouton** principal « Demander un devis › ». Pas de quantité, pas de panier.

### 6.3 « Livraison et promesses »

Bloc séparé par un filet haut, titre 15 px gras `night`. Liste de lignes de 13 px (icône 15 px gris 500 à
gauche, libellé gris 600 + valeur `night` medium), séparées par des filets très clairs :
- 🏪 « Vendu et expédié par **{nom de la boutique}** »
- 📍 « Livrer à **{zone}** — Modifier » (le lien ouvre un sélecteur de zone en place)
- 🚚 « Livraison estimée **entre le mardi 16 décembre et le jeudi 18 décembre** » (calculée selon la zone et le
  délai de fabrication)
- 🚚 « Frais de livraison **2 500 F CFA** — offerte dès 100 000 F CFA » ou « **Offerte** »

### 6.4 Réassurance

Filet haut, liste compacte (icône 15 px + titre gras `night` + « — » + texte gris 600, 13 px) :
- 🚚 **Livraison** — Abidjan, intérieur du pays et international
- ↩️ **Retours simples** — conditions détaillées dans notre politique de remboursement
- 🛡️ **Paiement sécurisé** — moyens réellement proposés
- 🎧 **Support dédié** — conseil par WhatsApp et téléphone

Puis « Moyens de paiement acceptés » (12.5 px gris 600) et une rangée de **logos de paiement** (Orange Money, MTN
MoMo, Moov, Wave, virement…), petits, alignés, en couleurs d'origine.

---

## 7. Produits associés

Titre 22 px gras « Produits associés ». **Carrousel horizontal** à défilement libre avec aimantation
(scroll-snap), sans flèches obligatoires, écart 10 px. Cartes produit de 260 px (mobile) / 280 px (desktop) :
image carrée sur fond gris clair, marque, nom (2 lignes max), prix en gras, pastille de disponibilité,
bouton d'ajout rapide.

---

## 8. Sections détaillées (pleine largeur)

Filet haut, marge haute 32 px. Chaque section est un **accordéon** : en-tête cliquable (titre 22 px gras
`night` à gauche, chevron ▾ 20 px gris 500 à droite qui pivote de 180° à l'ouverture), padding vertical 16 px,
filet bas gris 200. Ouvertes par défaut. Le contenu reste présent même replié (référencement).

1. **Description du produit** : texte riche (titres, listes, gras, images intégrées), largeur de lecture
   confortable.
2. **Caractéristiques** : tableau 2 colonnes, 14 px, lignes zébrées gris 100 / blanc ; colonne libellé 40 %
   (gris 600 medium), colonne valeur (`night` medium). Lignes : Référence, Marque, Catégorie, puis attributs
   techniques avec unités (ex. « Filetage | 3/4"-16 UNF », « Hauteur | 142 mm »). Booléens affichés ✓ / ✗.
3. **Carte Boutique** : encart de la boutique officielle (logo, nom, « Boutique officielle », bouton
   « Visiter la boutique »).
4. **Avis clients ({n})** : note moyenne en grand, étoiles, **histogramme de répartition 5→1 étoiles**, puis les
   avis (auteur, date, étoiles, texte, mention « Achat vérifié » seulement si vérifié, photos de l'avis en
   vignettes), bouton « Voir tous les avis » / « Voir moins d'avis ». Encadré « Origine de nos avis ».
   Sans avis : « Aucun avis pour l'instant. »
5. **Compatibilités et références** : sous-titres 14 px gras ; listes de **puces** (fond gris 100, rayon 6 px,
   13 px) : « Machines compatibles », « Références croisées » (équivalences OEM), « Secteurs d'activité ».
6. **Questions fréquentes** : accordéon de questions/réponses (compatibilité, délais, facture, moyens de
   paiement).

---

## 9. Barre d'achat collante

Apparaît par **glissement vers le haut (300 ms)** dès que le bloc d'achat sort de l'écran par le haut ;
disparaît quand on y revient. Fixée en bas, pleine largeur, fond blanc 95 % avec **flou d'arrière-plan**,
filet haut gris 200, padding 10 px.

Contenu, de gauche à droite :
- Miniature 48 × 48 px (fond gris 100, rayon 6 px), desktop seulement.
- Nom du produit 14 px semi-gras (tronqué) + « Référence {REF} · {Marque} » 12.5 px gris 600, desktop seulement.
- Prix 17 px gras `night` (ou « Sur devis »).
- Boutons de 44 px : « Commander maintenant » (principal) et « 🛒 Ajouter au panier » (sombre).
  **Sur mobile, seul le bouton principal reste**, en pleine largeur à côté du prix.

---

## 10. États

- **Chargement** : un bloc blanc arrondi (6 px) avec ombre légère, hauteur réservée (≈ 120 % de l'écran) pour
  éviter que le pied de page saute ; texte « Chargement… ». Idéalement, des **squelettes** gris animés reprenant
  la forme de la galerie, du prix et des boutons.
- **Produit introuvable** : carte centrée, titre 32 px gras « Produit introuvable », texte d'explication,
  bouton de marque « Parcourir le catalogue → ».
- **Rupture** : boutons d'achat désactivés, pastille rouge, lien devis toujours actif.
- **Image en erreur** : retomber sur le dessin au trait.

---

## 11. Responsive

- **< 640 px** : pas de colonne de vignettes (navigation par flèches et balayage), boutons empilés pleine
  largeur, partage sous le fil d'Ariane, barre collante réduite au prix + bouton principal.
- **640–1023 px** : vignettes visibles, galerie puis achat empilés, boutons côte à côte.
- **≥ 1024 px** : deux colonnes égales, galerie collante.

---

## 12. Accessibilité et détails d'interaction

- Contraste AA minimum partout. Le texte `night` sur le bouton `action` doit rester lisible.
- Tout est atteignable au clavier, avec un focus visible (2 px `night`).
- Les boutons-icônes ont tous un libellé accessible (« Partager sur WhatsApp », « Photo suivante »…).
- Le cœur annonce son état (activé / désactivé).
- La visionneuse est une fenêtre modale (focus piégé, fermeture par Échap, focus initial sur « Fermer »).
- Les animations respectent « réduire les animations » (pas de loupe animée, pas de vol vers le panier).
- Données structurées produit (nom, référence, image, marque, prix HT en XOF, disponibilité, note) et
  fil d'Ariane intégrés à la page.

---

## 13. Livrables attendus

1. Maquettes **desktop (1440 px)**, **tablette (768 px)** et **mobile (390 px)**.
2. Variantes : produit à prix fixe avec remise volume ; produit sur devis ; produit en rupture ; produit sans
   photo (vue 3D) ; produit sans avis.
3. États : survol et focus des boutons, galerie zoomée, visionneuse ouverte, tableau des remises ouvert,
   sélecteur de zone ouvert, barre collante visible.
4. Composants réutilisables : bouton principal, bouton sombre, pastilles (sombre, neutre, promo, états de
   stock), sélecteur de quantité, ligne de livraison, accordéon, carte produit.
