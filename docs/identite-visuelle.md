# Identité visuelle de Procura Santé

Ce guide fixe ce qui rend Procura Santé reconnaissable : sa marque, ses **icônes illustrées** et sa **mascotte**.
La refonte a rendu l'application plus sobre et plus compacte. Elle ne doit pas en faire une application MUI générique.
En cas de doute, appliquez la règle d'or ci-dessous.

> **Règle d'or : une interface sobre, signée par nos illustrations.**
> L'interface (cartes, tableaux, formulaires) reste neutre et dense.
> Les icônes illustrées et la mascotte apportent la personnalité, à des endroits précis et en petite quantité.

---

## 1. Marque

- **Nom** : « Procura Santé ». « Procura » est le nom de la mascotte, « Santé » désigne la gamme. On écrit toujours les deux mots, avec un « é » accentué. Pas de « PROCURA SANTE », pas de « Procura-Santé ».
- **Pictogramme** : le visage de la mascotte (`public/mascote/procura_avatar.png`) dans une pastille bleu clair `#d2e8fe`, coins de 6 px, contour 1 px.
  - Composants : `components/brand/BrandMark.jsx`, qui fournit `BrandMark` (pictogramme + nom + sous-titre facultatif) et `BrandAvatar` (pictogramme seul).
- **Logotype** : « Procura » dans la couleur du texte, « Santé » en bleu primaire. Sur fond foncé, « Santé » passe en `#93c5fd`.
- **Où le placer** :
  - en haut de la barre latérale, avec le nom de l'établissement en sous-titre ;
  - sur le panneau de marque des pages de connexion ;
  - en haut de la page sur mobile.
- **À ne pas faire** :
  - remplacer le pictogramme par une icône MUI (croix, hôpital…) ;
  - afficher le logo d'un établissement client à la place de la marque ;
  - déformer le pictogramme ou le recadrer autrement.

## 2. Couleurs

### Interface

| Rôle | Valeur | Usage |
|---|---|---|
| Primaire | `#2563eb` | Boutons principaux, liens, élément actif, focus. **Une seule couleur d'action.** |
| Texte | `#0f172a` / `#64748b` | Texte principal et texte secondaire (gris ardoise) |
| Bordures | `#e2e8f0` | Bordures de 1 px des cartes, tableaux et champs |
| Fond de page | `#f8fafc` | Fond de l'espace de travail |
| Surfaces | `#ffffff` | Cartes, barres, menus |
| États | succès, alerte, erreur MUI | Uniquement pour un **statut** (puce, message), jamais pour décorer |

### Palette des illustrations (icônes et marque)

| Rôle | Valeur |
|---|---|
| Contour bleu marine | `#063472` |
| Bleu | `#3182f3` |
| Bleu clair (pastilles) | `#d2e8fe` |
| Turquoise (accent) | `#14ac9d` |

- Le bleu marine `#063472` sert aussi de fond au panneau de marque de la page de connexion.
- Le bleu clair `#d2e8fe` sert de pastille derrière une icône ou l'avatar de la marque.
- On n'utilise jamais ces couleurs pour des boutons ou du texte courant.

**Interdits** : dégradés, néomorphisme, halos lumineux, ombres portées marquées. Seuls les menus et les boîtes de dialogue gardent une ombre légère.

## 3. Typographie

- **Police** : Inter, avec les polices système en repli.
- **Hiérarchie** :
  - titre de page (en-tête de l'application) : 16 px, graisse 600 ;
  - titre de section : 15 px, graisse 600 ;
  - libellé de KPI : 14 px, gris ;
  - valeur de KPI : 22 px, graisse 600, noir ;
  - texte courant : 14 px ;
  - texte secondaire : 12–13 px.
- **Casse** : majuscule en début de phrase seulement (« Catalogue des examens », pas « Catalogue Des Examens »). Les majuscules intégrales sont réservées aux étiquettes de groupe de la barre latérale.

## 4. Formes, bordures, densité

- **Rayons** : 4 px pour les boutons, champs et puces ; 6 px au maximum pour les cartes et pastilles. Pas de coins de 12 à 20 px.
- **Cartes** : plates, bordure de 1 px `#e2e8f0`, sans ombre. Au survol d'une carte cliquable, la bordure passe en bleu primaire.
- **Densité** :
  - boutons de 32 px de haut ;
  - champs en taille `small` ;
  - tableaux denses, avec une ligne d'en-tête grise ;
  - sur mobile, les tableaux deviennent des listes.

## 5. Icônes

Deux familles coexistent, chacune avec son rôle. **Ne les mélangez pas au même endroit.**

### 5.1 Icônes illustrées : la signature de l'application

Ce sont les fichiers `public/icon/*.png` et `public/icon/*.svg` : contour bleu marine épais, remplissage bleu et bleu clair, accent turquoise.

- **Composant** : `components/NavIcon.jsx` (`<NavIcon src="/icon/laboratory.svg" size={20} />`). En mode sombre, il pose l'icône sur une pastille claire.
- **Sources de vérité** :
  - `layouts/navConfig.js` (champ `iconSrc`) pour la navigation, et `resolveModuleIcon(pathname)` pour retrouver l'icône du module d'une page ;
  - `utils/moduleConfig.js` (`ModuleIconPaths`) pour l'icône de chaque module, par code.

**On les utilise pour** :

| Emplacement | Taille |
|---|---|
| Barre latérale (une icône par module, pas par sous-page) | 20 px |
| Barre du bas sur mobile et tiroir « Plus » | 20–22 px |
| Menu du profil (paramètres, aide, déconnexion) | 18 px |
| **En-tête de page** : icône du module à gauche du titre, déduite automatiquement de `navConfig` | 26 px |
| Cartes de module et cartes KPI d'un service (ex. « CA Laboratoire », « CA Imagerie ») | 28 px, en haut à droite |
| Raccourcis vers un module (QuickLink) | 22 px |
| Liste des modules dans Paramètres, fenêtre d'activation d'un module | 22–36 px |
| Promesses de la page de connexion, accueil, onboarding | 22–32 px, sur pastille `#d2e8fe` |

### 5.2 Petites icônes MUI au trait : l'outillage

Les icônes `@mui/icons-material` (variante *Outlined* de préférence) servent **uniquement aux actions en ligne** :

- dans un bouton (`startIcon`) : imprimer, ajouter, exporter ;
- dans une ligne de tableau : voir, modifier, télécharger, supprimer ;
- dans un champ : recherche, calendrier, afficher le mot de passe ;
- dans la barre d'en-tête : aide, signaler un problème, mode sombre ;
- en indicateur neutre d'une carte KPI générique (chiffre d'affaires, attente) : gris, 18 px.

Taille de 16 à 20 px, couleur héritée (gris ou primaire), jamais colorée pour décorer.

### 5.3 Règles

1. **Une icône par titre.** L'en-tête de l'application affiche déjà l'icône du module. N'ajoutez pas d'icône MUI devant le titre dans le corps de la page.
   - `PageHeader` accepte `iconSrc`, mais seulement pour une page sans en-tête d'application (impression, page publique…).
2. **Une icône illustrée = un module.** La même icône désigne toujours le même module, partout. Voir le tableau du § 9.
3. Pas d'icône illustrée répétée sur chaque ligne d'une liste ou d'un tableau. La liste est déjà dans le module : pas besoin de le rappeler sur chaque ligne.
4. Pas d'icône illustrée dans un bouton. Pas d'icône MUI pour représenter un module dans la navigation ou sur une carte de service.
5. **Nouvelle icône** : la dessiner dans le même style (contour `#063472`, bleu `#3182f3`, bleu clair `#d2e8fe`, turquoise `#14ac9d`, carré de 300 px, fond transparent), la déposer dans `public/icon/`, puis l'ajouter au tableau du § 9 et à `navConfig` ou `ModuleIconPaths`.

## 6. Mascotte

Procura est une professionnelle de santé à lunettes, en tailleur bleu. Les fichiers sont dans `public/mascote/`, le composant est `components/Mascot.jsx` (`<Mascot pose="reading" size={80} />`).

| Pose (`pose`) | Fichier | Où |
|---|---|---|
| `happy` | `Procura_happy.png` | Connexion, accueil, bienvenue |
| `reading` | `Procura_reading.png` | État vide : liste vide, aucun dossier |
| `thinking` | `Procura_thinking.png` | Recherche sans résultat, chargement long, activation d'un module, assistant IA qui réfléchit |
| `thumbup` | `Procura_thumbup.png` | Succès, « tout est traité » (salle d'attente vide, file du labo vide, rien à relancer) |
| `excited` | `Procura_excited.png` | Grande réussite, fin d'onboarding, accueil de l'assistant IA |
| `error` | `procura_error.png` | Erreur, échec de connexion, page introuvable |
| `main` | `main.png` | Présentation, aide, assistant IA |
| (avatar) | `procura_avatar.png` | Pictogramme de marque, avatar de l'assistant |

**Composants qui l'intègrent déjà** :

- `components/EmptyState.jsx` (pages générales : props `mascotPose`, `mascotSize`) ;
- `components/healthcare/HealthUI.jsx` → `EmptyState` (modules de santé : `mascot="reading|thinking|thumbup"`, `compact`, `mascot={false}` pour la masquer) ;
- `components/ErrorState.jsx` (pose `error`) ;
- `components/LoadingState.jsx` (pose `thinking`) ;
- `MascotSnackbar` ;
- `components/AI/*` (ThinkingAnimation, ChatMessage) ;
- `ModuleActivationDialog` ;
- `OnboardingWizard` ;
- `components/auth/AuthShell.jsx` (connexion : `happy`, ou `error` après un échec).

**Tailles** :

| Contexte | Taille |
|---|---|
| Panneau de connexion | 160–170 px |
| Page d'erreur | 112 px |
| État vide d'une page | 80–96 px |
| État vide dans une petite carte | 48 px |
| Bulle ou avatar dans une conversation | 20–32 px |

**Règles** :

1. **Une mascotte par écran au maximum.** Le pictogramme de la marque (barre latérale, haut de la page de connexion sur mobile) ne compte pas : c'est un logo, pas une apparition de la mascotte.
2. La mascotte **remplace** une illustration ou une grosse icône grise. Elle ne s'ajoute pas par-dessus.
3. Elle accompagne un message utile : titre court et phrase d'aide. Jamais en décoration seule, jamais dans un tableau rempli ni sur une carte KPI.
4. Animations : aucune dans l'interface de travail. Une animation douce (`float`) est tolérée sur l'onboarding et l'assistant IA.
5. Ne pas déformer, recolorer, recadrer ou mettre la mascotte sur un fond chargé.

## 7. Ton

- On **vouvoie** toujours : « Connectez-vous », « Modifiez la recherche ».
- Les phrases sont courtes et concrètes, et disent quoi faire : « Aucun patient trouvé. Modifiez la recherche ou retirez le filtre. »
- Les libellés sont en français, sans valeurs techniques visibles (`blood` → « Sang », `XAF` → « FCFA »).
- Pas de jargon ni de points d'exclamation en série. Pas de « Oups ! ».

## 8. À faire / à ne pas faire

| ✅ À faire | ❌ À ne pas faire |
|---|---|
| En-tête : icône illustrée du laboratoire + « Demandes d'analyses » | Icône MUI `Science` bleue devant le titre, en plus de l'icône de l'en-tête |
| Carte « CA Imagerie » avec `imaging.svg` à 28 px | Carte « CA Imagerie » sur fond violet avec une icône MUI blanche |
| Liste vide : `<EmptyState title="Aucun vaccin" description="Créez un premier vaccin pour commencer." />` (mascotte qui lit) | Texte gris « Aucun vaccin. » seul au milieu d'un tableau, ou grosse icône grise |
| File du labo vide : mascotte pouce levé, « Aucun prélèvement en attente » | Mascotte animée qui flotte dans chaque carte du tableau de bord |
| Bouton « Imprimer » avec l'icône MUI `Print` | Bouton avec une icône illustrée |
| Connexion : panneau bleu marine, mascotte `happy`, promesses avec icônes illustrées | Page de connexion générique sans mascotte, ou mascotte de dessin animé géante au-dessus du formulaire |
| Un seul bleu d'action `#2563eb` | Dégradé bleu-violet, boutons verts, orange et roses selon les pages |

## 9. Module → icône

| Module / page | Fichier (`public/icon/`) |
|---|---|
| Tableau de bord | `dashboard.png` |
| Accueil et file d'attente (visites) | `reception.svg` |
| Patients | `patient.svg` |
| Consultations | `consultation.svg` |
| Hospitalisations | `hospitalization.svg` |
| Maternité | `maternity.svg` |
| Vaccination | `vaccination.svg` |
| Documents médicaux | `medical-document.svg` |
| Laboratoire (et toutes ses sous-pages) | `laboratory.svg` |
| Imagerie | `imaging.svg` |
| Pharmacie : dispensation | `dispensing.svg` |
| Pharmacie (module, CA pro-pharmacie) | `pharmacy.svg` |
| Stock et lots, produits | `product.png` |
| Facturation | `bill.png` |
| Comptes patients | `patient-account.svg` |
| Suivi patients (CRM) | `patient-followup.svg` |
| Analyses et statistiques | `analysis.png` |
| Comptabilité | `accounting.svg` |
| Fournisseurs | `supplier.png` |
| Achats, bons de commande | `purchase-order.svg` |
| Centre de documents | `documents-center.svg` |
| Utilisateurs et rôles | `user.png` |
| Paramètres | `setting.png` |
| Support, tickets support | `support.png` |
| Mes tickets | `ticket.svg` |
| Coupons de réduction | `coupon.svg` |
| Aide | `help.svg` |
| Assistant IA | `ai-assistant.png` (visage de la mascotte) |
| Import de données | `migration.png` |
| Intégrations | `integration.png` |
| Contrats | `contract.png` |
| Déconnexion | `logout.png` |
