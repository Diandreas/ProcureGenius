---
name: design-compact-procura
description: "Style d'interface compact et sobre issu de Procura et Procura Santé. À utiliser pour appliquer le style compact Procura à une interface web ou mobile, pour une refonte UI, une nouvelle page, un design system (thème, jetons, composants), ou une identité visuelle avec icônes illustrées et mascotte. Couvre les jetons (couleurs, typographie, rayons, ombres, densité), la mise en page (barre latérale, en-tête, navigation mobile), les recettes de composants (KPI, tableaux, filtres, onglets, dialogues, états vides), le système d'identité (icônes illustrées SVG, mascotte), les règles UX (une action principale par étape, menus par rôle, onglets orientés tâches), le ton, les formats français et une procédure de refonte avec checklist."
---

# Style compact Procura

Ce skill décrit le style des applications Procura (facturation et achats) et Procura Santé (clinique), après leur refonte « compacte ». Il sert à appliquer ce style à **n'importe quelle application**, avec n'importe quelle pile. Les exemples de code sont en React et MUI, parce que les deux applications d'origine utilisent ces outils.

Références à charger au besoin :
- `references/theme-mui.md` : thème MUI complet prêt à coller, plus un équivalent en variables CSS et en Tailwind.
- `references/composants.md` : recettes de code (PageHeader, StatCard, EmptyState, NavIcon, statuts, formateurs).
- `references/identite-exemple.md` : l'identité concrète de Procura (palette, icônes par module, poses de mascotte) et un modèle à remplir pour une autre application.

Conventions :
- Les valeurs sans mention viennent du code réel des deux applications. La mention **(reco)** signale une recommandation, utile mais non mesurée dans le code.
- Quand deux valeurs sont données (Santé / Procura), **prendre la valeur Santé par défaut** : c'est celle du thème prêt à coller. L'autre reste une variante acceptable.
- Ne pas reprendre le nom, la mascotte ni les icônes de Procura dans une autre application : ils ne servent que d'exemple.

---

## 1. Philosophie en 7 règles

1. **Une interface sobre, signée par ses illustrations.** Cartes, tableaux et formulaires restent neutres et denses. La personnalité vient des icônes illustrées et de la mascotte, à des endroits précis et en petite quantité.
2. **Dense mais aéré.** On réduit les marges, les hauteurs et les tailles de police, sans jamais coller les éléments. Objectif mesurable : sur mobile, une page principale tient sur environ un écran (844 px de haut). Une ligne de liste tient sur 2 lignes de texte.
3. **Plat.** Des surfaces blanches avec un filet de 1 px. Pas de néomorphisme, pas de dégradé, pas de halo, pas d'ombre colorée. Seuls les menus et les dialogues gardent une ombre légère.
4. **Un seul accent.** Une seule couleur d'action : `#2563eb` par défaut, ou le bleu de marque de l'application s'il existe. Le vert, l'orange et le rouge ne servent qu'à signaler un statut, jamais à décorer.
5. **Petits rayons.** 4 px pour les contrôles, 6 px pour les cartes, 8 px pour les dialogues. Pas de pilules. Les cercles restent ronds.
6. **Ne jamais dénaturer l'application.** Le compact ne doit pas produire une application MUI générique. On garde le nom, le logo, les icônes illustrées, la mascotte et le vocabulaire métier de l'application. On les remet à leur place ; on ne les supprime pas.
7. **La logique avant la décoration.** Une action principale par écran et par étape, déduite de l'état métier. Peu d'onglets, chacun avec une phrase qui dit à quoi il sert. Aucun cul-de-sac.

---

## 2. Jetons de design

### 2.1 Couleurs de l'interface

L'échelle de gris est le Slate de Tailwind : 50 `#f8fafc`, 100 `#f1f5f9`, 200 `#e2e8f0`, 300 `#cbd5e1`, 400 `#94a3b8`, 500 `#64748b`, 600 `#475569`, 700 `#334155`, 800 `#1e293b`, 900 `#0f172a`.

| Rôle | Clair | Sombre |
|---|---|---|
| Primaire (seule couleur d'action) | `#2563eb` · light `#3b82f6` · dark `#1d4ed8` | `#3b82f6` |
| Secondaire | slate 500 `#64748b` | slate 400 `#94a3b8` |
| Texte principal / secondaire / désactivé | `#0f172a` / `#64748b` / `#94a3b8` | `#f1f5f9` / `#94a3b8` / `#64748b` |
| Fond de page | `#f8fafc` (Santé) ou `#f4f6fa` (Procura) | `#0b1220` (Santé) ou `#111827` (Procura) |
| Surface (`paper`) | `#ffffff` | `#111827` (Santé) ou `#1a2333` (Procura) |
| Surface discrète (`subtle`) | `#f1f5f9` ou `#f8fafc` | `#162032` |
| Bordure / bordure forte | `#e2e8f0` / `#cbd5e1` | `rgba(255,255,255,.08)` / `.16` |
| Survol | `rgba(15,23,42,0.04)` | `rgba(255,255,255,0.05)` |
| Sélection (teinte primaire) | `rgba(37,99,235,0.08)` | `rgba(59,130,246,0.16)` |
| Succès / alerte / erreur | `#16a34a` / `#d97706` / `#dc2626` (Santé) ; `#10b981` / `#f59e0b` / `#ef4444` (Procura) | `#4ade80` / `#fbbf24` / `#f87171` (Santé) ; `#34d399` / `#fbbf24` / `#f87171` (Procura) |
| Info | `#2563eb` (Santé) ou `#3b82f6` (Procura) : un bleu, jamais une 2e couleur | `#60a5fa` |

Fond d'un statut : `alpha(couleur, 0.10–0.12)` en clair, `0.20` en sombre. Texte du statut : variante `dark` de la couleur en clair, variante `light` en sombre.

Palette des graphiques : `#2563eb, #60a5fa, #1e40af, #93c5fd, #64748b, #94a3b8, #334155, #cbd5e1` (nuances du bleu, puis gris). La meilleure valeur d'un tableau se signale par un fond `rgba(37,99,235,0.08)`, pas par du vert vif.

### 2.2 Couleurs de l'identité (icônes et marque uniquement)

Chaque application définit une palette d'illustration de 4 couleurs : contour sombre, masse principale, surface claire (pastilles), accent (petits détails). Exemple réel dans `references/identite-exemple.md` § 3. Ces couleurs ne servent **jamais** pour un bouton ni pour du texte courant.

### 2.3 Typographie

Police : `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`. Taille de base 14 px. Graisse forte = 600 ; 700 seulement pour les montants et les titres très visibles.

| Usage | Taille | Graisse |
|---|---|---|
| h1 (rare, pages publiques) | 1.75–2rem | 600, -0.02em |
| Titre de page dans l'en-tête | 1rem (16 px) | 600 |
| Titre de section / de carte | 0.875–0.9375rem | 600 |
| Texte courant (body1) | 0.875rem (14 px) | 400 |
| Texte secondaire (body2) | 0.8125rem (13 px) | 400 |
| Bouton | 0.8125rem | 500, sans majuscules |
| Caption | 0.75rem | 400–500 |
| Étiquette de groupe ou de section | 0.6875–0.7rem | 600–700, MAJUSCULES, +0.05 à 0.08em |
| Valeur de KPI | 1.125rem (mobile) à 1.375rem | 600, -0.01em |

- Chiffres : `font-variant-numeric: tabular-nums`, alignés à droite dans les tableaux.
- Plancher : aucun texte sous **11 px** (0.6875rem) sur mobile.
- Champs de saisie à **16 px sur mobile** pour éviter le zoom d'iOS.
- Casse : majuscule en début de phrase seulement. Les MAJUSCULES intégrales sont réservées aux petites étiquettes de groupe.

### 2.4 Espacement, rayons, bordures, ombres

- Unité d'espacement : 8 px. Rayon de base : 4 px (`shape.borderRadius: 4`, donc `borderRadius: 1` = 4 px, `1.5` = 6 px, `2` = 8 px).
- Rayons : 4 px pour boutons, champs, puces, onglets, tooltips ; **6 px** pour cartes, Paper, menus, alertes, tableaux ; 8 px pour dialogues ; 16 px seulement en haut d'une bottom sheet mobile. Jamais 12 à 20 px ailleurs.
- Bordures : 1 px, couleur `divider`. Au survol d'une carte cliquable, la bordure passe en primaire.
- Ombres :
  - filet : `0 0 0 1px <bordure>` (Santé) ou `0 1px 2px rgba(15,23,42,.04), 0 0 0 1px rgba(15,23,42,.07)` (Procura) ;
  - flottante (menus, popovers) : `0 8px 24px rgba(15,23,42,.10), 0 0 0 1px rgba(15,23,42,.06)` ;
  - flottante en sombre : `0 8px 24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.08)` ;
  - dialogue : l'ombre flottante (Santé) ou `0 20px 60px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.08)` (Procura) ;
  - anneau de focus d'un champ : `0 0 0 3px rgba(37,99,235,.12)` (`rgba(59,130,246,.2)` en sombre).

### 2.5 Tailles des contrôles

| Élément | Valeur |
|---|---|
| Bouton | hauteur 32, padding `5px 12px` ; small 28 (`3px 10px`, 0.75rem) ; large 40 (`8px 18px`) |
| Champ | `size="small"` partout (environ 36–40 px) |
| Cellule de tableau | `8px 12px`, small `6px 10px` ; en-tête 600, 0.75rem, slate 600, fond slate 50 |
| Puce (chip) | hauteur 24 (small 20, puce de statut 22), 0.7–0.75rem, rayon 4 |
| Onglet | hauteur 38–40, indicateur 2 px |
| Élément de menu | `minHeight 34`, 0.8125rem |
| Élément de navigation | `minHeight 34–40` |
| Padding de carte | `14px 16px`, 12 px sur mobile |
| Cible tactile | 40 à 44 px (zone élargie par `::after` sans changer l'aspect) |
| Bouton d'icône de carte | 30×30, icône 16 |

---

## 3. Mise en page

### 3.1 Ordinateur

- **Barre latérale** de 240 à 248 px. Variante repliable à 76 px (Procura).
  - En haut : la marque (pictogramme + nom, sous-titre = nom de l'organisation).
  - Navigation **groupée dans l'ordre du métier**, étiquettes de groupe en petites majuscules grises.
  - Une **icône illustrée par module** (20–22 px), libellé 0.8125–0.875rem.
  - Élément actif : fond `alpha(primary, .08–.10)`, texte primaire en 600, éventuellement une barre de 3 px à gauche.
  - Sous-pages dans un `Collapse`, **dépliées seulement quand on est dans la section**.
  - Compteurs : pastille de 18 px, fond `alpha(primary,.1)`, « 99+ » au-delà de 99.
  - Module verrouillé : opacité 0.55 et petit cadenas.
- **En-tête** de 56 px (Procura descend à 48 px sur mobile) : icône du module (26 px), section en petit gris (masquée sur mobile), **titre de la page** (1rem, 600), puis **une seule action contextuelle** à droite (« Nouvelle facture »).
- Le titre et l'icône viennent d'une **configuration de navigation unique** (`navConfig`) : les pages ne redessinent pas leur propre grand titre.
- **Contenu** : padding horizontal `{xs: 12px, sm: 20px, md: 24px}` (Santé ; Procura : `{xs: 10px, sm: 16px}`), conteneur `maxWidth: 1400px`, centré. `minWidth: 0` sur les enfants flex pour éviter tout débordement horizontal.

### 3.2 Mobile

- **Barre du bas** : 4 entrées (libellé court `short`) + un bouton « Plus » qui ouvre un tiroir groupé par domaine. Hauteur 56, libellés 0.6875rem, icônes 22 px, `padding-bottom: env(safe-area-inset-bottom)`. Variante : 2 entrées, un bouton central pour l'assistant IA, 2 entrées, puis « Plus ».
- Barre **masquée** sur les pages de création, d'édition, d'assistant pas à pas, de chat et de détail. Le contenu réserve alors seulement `16px + safe-area` en bas, sinon `72px + safe-area`.
- **Bouton retour** dans l'en-tête sur les pages de détail et les formulaires.
- **Barre d'actions collante** (`MobileActionBar`) en bas pour l'action principale d'un formulaire ou d'une fiche, boutons de 44 px.
- Dialogues en **bottom sheet** (coins 16 px en haut, poignée 36×4, `max-height 92vh`, safe-area).
- Les tableaux deviennent des **listes de lignes sur 2 lignes** : titre 0.9rem/600 et méta « code · sous-titre » 0.75rem à gauche ; montant tabulaire et statut à droite ; barre d'accent de 3 px.

### 3.3 Démarrage

Pas d'écran blanc : une silhouette de l'application (barre latérale, en-tête, quelques cartes grises `#e2e8f0`) s'affiche pendant la vérification de session (`BootShell`), avec `aria-busy`.

---

## 4. Recettes de composants

Code complet dans `references/composants.md`.

- **En-tête de page** (`PageHeader`) : titre (1.125–1.25rem, 600) et sous-titre à gauche, actions à droite, empilées sous le titre sur mobile. `iconSrc` (28 px) seulement pour les pages **sans** en-tête d'application (impression, page publique). Une seule action principale (contained) ; les autres en outlined ou dans un menu « … ».
- **KPI** (`StatCard` / `StatTile`) : surface plate, libellé gris 0.8125rem en 500, **valeur en noir** 1.125–1.375rem/600, sous-texte en caption. Pas une couleur par indicateur. Une carte de service porte son icône illustrée à 28 px en haut à droite ; une carte générique, une icône au trait grise de 18 px. Grille : 2 colonnes sur mobile, 4 à 5 sur ordinateur. Une tuile cliquable sert de **filtre rapide** (`aria-pressed`, actif = bordure primaire + fond `alpha(primary,.04–.08)`).
- **Tableaux** : cellules `8px 12px`, en-tête gris clair, survol = couleur de survol du thème (`rgba(15,23,42,.04)`), chiffres tabulaires à droite, actions de ligne en icônes au trait de 16–18 px. Sur mobile, liste dense.
- **Filtres** : une recherche (hauteur 40–44, icône 20) et des filtres à droite dans une `FilterBar` (Paper outlined, `p 1.25`, `gap 1`, retour à la ligne). Filtres secondaires repliables. Filtres actifs affichés en chips supprimables.
- **Onglets** : 3 à 5 au maximum, orientés tâche. Onglet courant dans l'URL (`?onglet=`) ; l'onglet par défaut n'ajoute aucun paramètre. Sous les onglets, une phrase d'aide en body2 grise.
- **Sections** (`SectionCard`) : Paper outlined de 6 px, en-tête `px 2 / py 1.25` avec filet inférieur, titre 0.875rem/600, actions à droite, corps `p 2`. Sur mobile, sections repliables qui affichent leur total.
- **Formulaires** : champs `small`, étiquettes au-dessus ou flottantes, regroupés en sections ; 16 px sur mobile ; action principale collante sur mobile ; « Annuler » en text, à gauche ou en dernier.
- **Dialogues** : titre 1rem/600 (`14px 20px`), actions `10px 20px 14px`, rayon 8, bottom sheet sur mobile. Les réglages d'un module sont regroupés dans **une seule** fenêtre de réglages ; les exports dans **un seul** menu.
- **Statuts** : puce rectangulaire (rayon 4 px, pas une pilule) de 22 px de haut, fond `alpha(couleur,.10)`, point facultatif de 6 px, texte 0.72rem en 500, casse de phrase. Un dictionnaire de statuts partagé donne **le même libellé et la même couleur pour une étape sur tous les écrans**. Tons limités à `neutral | primary | success | warning | error`.
- **États vides, chargement, erreur** : mascotte (80–96 px pour une page, 48 px dans une carte), titre court 0.875rem/600, phrase d'aide qui dit quoi faire, éventuellement un bouton. `py 5` (3 en compact). Erreur : pose « erreur » et bouton « Réessayer ».
- **Snackbars** : 3 au maximum, en bas à droite, 3 s. Texte court au vouvoiement.
- **Graphiques** : palette bleue puis grise, axes « 14/11 » (jour) ou « nov. 26 » (mois), info-bulles « 14/11/2026 », montants compacts « 1,5 k FCFA ».
- **Carte de confirmation (IA ou action lourde)** : avant d'exécuter, un récapitulatif chiffré dans un cadre à bordure (rayon 6, `maxWidth 560`) : en-tête (icône 18 + titre 0.875rem/700 + état), lignes libellé / valeur, tableau des lignes, totaux à droite, avertissements. Boutons `small` de 34 px : [Créer] [Modifier…] [Annuler]. Actionnable seulement sur la dernière réponse.
- **Chat IA** : fil centré à 760 px ; bulle primaire pour l'utilisateur (`6px 6px 2px 6px`) ; réponse de l'assistant sans bulle, avec l'avatar de marque (28 px) ; 3 suggestions au maximum.
- **Upsell** : bottom sheet sur mobile, mascotte, titre, phrase courte, 3 avantages cochés, bouton de 44 px.

---

## 5. Système d'identité

### 5.1 Deux familles d'icônes, jamais mélangées au même endroit

| Icônes illustrées (signature) | Icônes au trait (outillage) |
|---|---|
| Une icône = un module, partout | Actions en ligne seulement |
| Navigation (20–22 px), en-tête (26 px), cartes de module et KPI de service (28 px), raccourcis (22 px), connexion et onboarding (22–32 px sur pastille claire) | `startIcon` de bouton, actions de ligne, adornments de champ, outils de l'en-tête, indicateur gris d'un KPI générique (16–20 px, variante Outlined, couleur héritée) |
| Jamais dans un bouton, jamais répétée sur chaque ligne | Jamais pour représenter un module |

Règles :
1. **Une icône par titre.** Pas d'icône devant le titre d'une page qui a déjà l'icône du module dans l'en-tête.
2. Une icône illustrée par module, pas par sous-page.
3. En mode sombre, poser l'icône illustrée sur une pastille claire (`#eef4ff`, rayon 6, +4 px), sinon le contour sombre disparaît.
4. Toujours prévoir un repli au trait si l'image manque (`NavIcon`).

### 5.2 Fabriquer un jeu d'icônes illustrées dans ce style

- SVG `viewBox="0 0 300 300"`, fond transparent.
- **Contour principal** : couleur sombre de la marque, `stroke-width="14"`, `stroke-linejoin="round"`, `stroke-linecap="round"`.
- **Remplissages** : bleu de marque pour les masses principales ; bleu clair ou blanc pour les surfaces claires.
- **Accent** (une 4e couleur, par exemple turquoise) sur 1 ou 2 petits détails seulement : bulle, croix, centre d'horloge.
- Petits détails en traits de 6 à 8.
- Formes géométriques simples et lisibles à 20 px : 2 ou 3 formes par icône. Remplissages partiels avec `clipPath`.
- Nommage en anglais, kebab-case (`purchase-order.svg`), dans `public/icon/`. Ajouter l'entrée dans le tableau module → icône et dans `navConfig`.
- Tester à 20 px en clair et en sombre avant de valider.

### 5.3 Mascotte

| Pose | Usage |
|---|---|
| joyeuse (`happy`) | Connexion, accueil, bienvenue |
| lecture (`reading`) | Liste vide |
| réflexion (`thinking`) | Recherche sans résultat, chargement long, IA qui réfléchit |
| pouce levé (`thumbup`) | Tout est traité (file vide) |
| enthousiaste (`excited`) | Grande réussite, fin d'onboarding |
| erreur (`error`) | Erreur, échec de connexion, 404 |
| avatar | Pictogramme de marque, avatar de l'IA |

Tailles : connexion 160–170 px ; page d'erreur 112 px ; état vide de page 80–96 px ; état vide en carte 48 px ; conversation 20–32 px.

Règles :
1. **Une mascotte par écran au maximum.** Le pictogramme de marque et l'avatar de l'assistant IA ne comptent pas : ce sont des logos. Un dialogue ouvert (upsell, activation) compte comme un nouvel écran.
2. Elle **remplace** une grosse icône grise ; elle ne s'ajoute pas par-dessus.
3. Toujours avec un titre court et une phrase d'aide. Jamais dans un tableau rempli ni sur un KPI.
4. Aucune animation dans l'interface de travail. Un flottement doux est toléré sur l'onboarding et l'assistant.
5. Ne pas la déformer, la recolorer, la recadrer ni la poser sur un fond chargé.

### 5.4 Marque

Pictogramme (avatar de la mascotte ou logo, sur pastille claire, rayon 6, contour 1 px) + logotype. Si le nom a deux mots, le premier en couleur du texte, le second en primaire (exemple dans `references/identite-exemple.md` § 2). Placer la marque en haut de la barre latérale (sous-titre = nom de l'organisation), sur le panneau de connexion et en haut de page sur mobile. Ne jamais la remplacer par une icône générique ni par le logo d'un client.

Page de connexion : panneau de marque à gauche (sur md et plus, 400–460 px, fond sombre de la marque), mascotte joyeuse, accroche, 3 promesses avec icônes illustrées sur pastille claire ; formulaire à droite (`maxWidth 380`) sur fond uni. Sur mobile : petite mascotte (72 px) au-dessus du formulaire.

---

## 6. Règles UX

1. **Une action principale par ligne et par étape**, déduite de l'état métier. Exemple pour une facture : « Envoyer » si brouillon, « Encaisser » si envoyée, « Voir » si payée (exemple de file d'accueil dans `references/identite-exemple.md` § 7). Les autres actions vont dans un menu « … ». Si l'utilisateur n'a pas accès au module visé, la ligne ouvre simplement la fiche.
2. **Ordre utile par défaut** : l'urgent d'abord, puis l'ordre d'arrivée. Les éléments terminés sont repliables.
3. **Menus et données selon le rôle**, avec la même règle côté interface et côté API (une source unique des modules par rôle). Un accès refusé affiche une page claire : « Accès restreint. Adressez-vous à un administrateur. »
4. **Restructurer un module surchargé en 3 à 5 onglets orientés tâche.** Schéma type : « À faire aujourd'hui » (par défaut), la liste complète, les actions groupées, les statistiques. Le premier onglet commence par 3 ou 4 chiffres du jour cliquables, puis des listes de travail classées de la plus utile à la moins urgente. Exemple complet : `references/identite-exemple.md` § 6.
5. **Valeurs par défaut intelligentes** : motif proposé d'office selon le contexte, période par défaut, modèles de message préremplis avec variables (`{nom}`, `{organisation}`).
6. **Pas de cul-de-sac** : chaque état vide propose une action ; chaque erreur dit quoi faire ; chaque page de détail a un retour ; une action irréversible demande une confirmation.
7. **Statuts partagés** : un seul dictionnaire, les mêmes libellés partout.
8. **Vocabulaire du métier**, jamais de valeur technique visible (`XAF` devient « FCFA », `partially_paid` devient « Acompte versé », un code `snake_case` sans traduction devient une phrase).
9. **Formats locaux** :
   - montants avec espace insécable et devise de l'organisation : « 1 500 FCFA », « 1 234,56 € ». 0 décimale pour XAF, XOF, JPY, KRW, GNF, RWF. Jamais de « $ » en dur. Valeur vide : « - » ;
   - dates JJ/MM/AAAA ; dates locales sans passer par UTC (`toISOString` décale d'un jour) ;
   - noms « Prénom NOM », téléphones groupés par 2 ou 3 chiffres (`690 00 00 00`), ancienneté relative (« il y a 12 jours »), durées « 45 min », « 1 h 05 ».
10. **Sélecteur de période** standard : semaine en cours, semaine dernière, mois en cours, mois dernier, 30 jours, 3 mois, 6 mois, 1 an, dates précises.

---

## 7. Ton et i18n

- **Vouvoiement** systématique. Phrases courtes et concrètes qui disent quoi faire : « Aucun résultat. Modifiez la recherche ou retirez le filtre. »
- Verbes d'action courts : « Enregistrer », « Créer », « Modifier… », « Encaisser ». Points de suspension quand l'action ouvre une étape de plus.
- Pas d'émojis, pas de « Oups ! », pas de points d'exclamation en série. Guillemets français « … ».
- Libellés métier exacts (« Total HT », « TVA 20 % », « PU HT »).
- Tous les textes passent par la traduction (`t('module:clé', 'repli')`), y compris les PDF. La langue est propre à chaque utilisateur et met à jour `<html lang>`.
- Un nom de marque unique et constant, écrit toujours de la même façon.

---

## 8. À faire / à ne pas faire

| À faire | À ne pas faire |
|---|---|
| Une seule couleur d'action (`#2563eb` par défaut) | Dégradé bleu-violet, boutons verts, orange ou roses selon les pages |
| Surfaces blanches + filet de 1 px | Néomorphisme, double ombre, ombre colorée sous un bouton |
| Rayons 4 / 6 / 8 px | Pilules, rayons de 12 à 20 px |
| Valeur de KPI en noir, icône illustrée de service à 28 px | Douze cartes de douze couleurs, carte violette avec icône blanche |
| En-tête : icône du module + titre | Icône au trait devant le titre en plus de celle de l'en-tête |
| `EmptyState` avec mascotte, titre et phrase d'aide | « Aucun élément. » seul en gris, ou grosse icône grise |
| Bouton « Imprimer » avec l'icône au trait `Print` | Bouton avec une icône illustrée |
| Une action principale par ligne + menu « … » | Cinq boutons de même poids sur chaque ligne |
| 3 à 5 onglets avec une phrase d'aide | Douze onglets sans explication |
| Champs à 16 px sur mobile, cibles de 44 px | Texte de 9 px, zoom iOS à chaque saisie |
| Garder logo, icônes et mascotte de l'application | Les remplacer par des icônes MUI génériques |
| « 1 500 FCFA », « 14/11/2026 » | « 1500 XAF », « 2026-11-14 », « $ » en dur |

---

## 9. Procédure pour appliquer le style à une application existante

1. **Audit** (sans rien changer).
   - Lister le thème actuel (couleurs, polices, rayons, ombres), les composants communs, la navigation et les pages les plus utilisées.
   - Repérer ce qui fait l'identité : nom, logo, icônes illustrées, mascotte, couleurs de marque. **Tout cela est conservé.** Le consigner dans le modèle « Identité de mon application » (fin de `references/identite-exemple.md`) ; s'il est déjà rempli par l'utilisateur, il fait foi.
   - Capturer l'avant : ordinateur 1440 px et mobile 390 px, sur 5 à 10 pages clés. Noter la hauteur des pages sur mobile.
2. **Jetons et thème.** Appliquer `references/theme-mui.md` (ou l'équivalent CSS/Tailwind). Garder la couleur d'action de l'application si elle a déjà un bleu de marque **(reco)** ; sinon `#2563eb`. Remplacer `PRIMARY` dans le thème en conséquence. Supprimer les dégradés et ombres colorées globales.
3. **Mise en page.** Créer une configuration de navigation unique (groupes métier, icône, libellé court, sous-pages, titres par regex du plus précis au plus général). Barre latérale, en-tête avec icône du module et titre, barre du bas mobile, BootShell.
4. **Pages.** Pour chaque page : en-tête avec une action principale ; KPI plats (et filtres rapides) ; recherche + FilterBar ; tableau dense ou liste mobile sur 2 lignes ; sections repliables ; états vides, chargement et erreur avec mascotte. Remplacer les valeurs codées en dur (rayons, ombres, couleurs) par les jetons.
5. **Identité.** À partir du modèle rempli à l'étape 1 : appliquer la palette d'illustration, le tableau module → icône et les poses de mascotte. Créer les icônes manquantes dans le même style (§ 5.2). Vérifier « une icône par titre » et « une mascotte par écran ».
6. **Logique UX.** Une action principale par étape, menus par rôle alignés sur l'API, onglets orientés tâche avec phrase d'aide, statuts partagés, formats locaux, vouvoiement.
7. **Vérification.**
   - Captures après, aux mêmes tailles (1440 et 390, plus 320 pour le débordement), en clair et en sombre. Comparer avant / après.
   - Mesurer la hauteur des pages mobiles, chercher tout débordement horizontal et tout texte sous 11 px.
   - Tester la navigation au clavier (`focus-visible`), les cibles tactiles et `prefers-reduced-motion`.
   - Faire la liste des écarts restants plutôt que de les cacher.

Travailler par petites étapes vérifiables : thème, puis mise en page, puis une page pilote validée, puis les autres pages.

---

## 10. Checklist finale

- [ ] Une seule couleur d'action ; les couleurs de statut ne servent qu'aux statuts.
- [ ] Aucun dégradé, néomorphisme, halo ni ombre colorée (rechercher dans le code les `boxShadow` qui contiennent `alpha(primary` ou une couleur vive).
- [ ] Rayons 4 / 6 / 8 px, pas de pilule.
- [ ] Inter 14 px, graisse forte 600, aucun texte sous 11 px sur mobile, champs à 16 px sur mobile.
- [ ] Boutons de 32 px, champs `small`, cellules `8px 12px`, cartes `14px 16px`.
- [ ] Navigation issue d'une seule configuration, groupée dans l'ordre du métier, sous-pages dépliées dans la section seulement.
- [ ] En-tête : icône du module + titre + une seule action contextuelle ; retour sur mobile.
- [ ] Barre du bas mobile masquée sur formulaires, détails et chat ; padding bas ajusté ; safe-areas respectées.
- [ ] KPI plats, valeur en noir ; tuiles cliquables = filtres avec `aria-pressed`.
- [ ] Tableaux denses sur ordinateur, listes sur 2 lignes sur mobile.
- [ ] Une icône illustrée par module, icônes au trait pour les actions, une icône par titre.
- [ ] Une mascotte par écran au maximum (hors pictogramme et avatar IA), toujours avec titre et phrase d'aide.
- [ ] États vides, chargement et erreur présents et compacts sur toutes les pages.
- [ ] Une action principale par ligne et par étape ; menus par rôle alignés sur l'API.
- [ ] 3 à 5 onglets orientés tâche, dans l'URL, avec une phrase d'aide.
- [ ] Montants avec espace insécable et devise de l'organisation ; dates JJ/MM/AAAA sans décalage UTC.
- [ ] Vouvoiement, libellés courts, aucun émoji, aucune valeur technique visible, tout traduit.
- [ ] Mode sombre vérifié (icônes illustrées sur pastille claire).
- [ ] Pas de débordement horizontal à 320 px ; `focus-visible` visible.
- [ ] Captures avant / après à 1440 et 390 px ; écarts restants listés.
