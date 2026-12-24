# Exemple d'identité : Procura et Procura Santé

Cet exemple concret montre comment les deux applications d'origine ont appliqué le système d'identité. Il sert de modèle : **ne pas copier la marque Procura dans une autre application**, mais remplir le modèle en fin de document avec l'identité de l'application visée.

## 1. Les deux applications

| | Procura | Procura Santé |
|---|---|---|
| Métier | Achats, facturation, comptabilité | Clinique : accueil, soins, labo, pharmacie, facturation |
| Bleu d'action | `#2563eb` | `#2563eb` |
| Fond de page | `#f4f6fa` | `#f8fafc` |
| Barre latérale | 240 px, flottante (marge 8, rayon 8) | 248 px |
| Barre du haut | flottante, 48 / 56 px, porte le titre de page | 56 px, icône du module + section + titre |
| Barre du bas mobile | 2 onglets + bouton IA central (tête de mascotte) + 2 onglets + « Plus » | 4 entrées + « Plus » |
| Accent secondaire | doré `#f59e0b` (boucle d'oreille de la mascotte), très peu utilisé | turquoise `#14ac9d`, dans les illustrations seulement |
| Panneau de connexion | `#0f172a` | `#063472` (marine de la marque) |
| Padding du contenu | `{xs: 10px, sm: 16px}` | `{xs: 12px, sm: 20px, md: 24px}` |
| Puce de statut | pastille 0.6875rem, 700, MAJUSCULES, point de 6 px | puce de 22 px, 0.72rem, 500, casse de phrase (version retenue dans le skill) |
| Ombre des dialogues | `0 20px 60px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.08)` | ombre flottante des menus |

## 2. Marque

- Nom : toujours « Procura Santé », avec « é ». « Procura » est la mascotte, « Santé » la gamme.
- Pictogramme : `/mascote/procura_avatar.png` sur une pastille `#d2e8fe`, coins de 6 px, contour 1 px `rgba(6,52,114,0.18)`.
- Logotype : « Procura » en couleur du texte (700, 0.98rem, -0.01em), « Santé » en `primary.main`. Sur fond foncé, « Santé » en `#93c5fd`, sous-titre en `#94a3b8`.
- Emplacements : haut de la barre latérale (sous-titre = nom de l'établissement), panneau de connexion, haut de page sur mobile.

## 3. Palette d'illustration (4 couleurs)

| Rôle | Valeur | Usage |
|---|---|---|
| Contour | `#063472` (marine) | Trait principal de 14 sur 300, fond du panneau de connexion |
| Masse principale | `#3182f3` (bleu) | Corps des objets |
| Surface claire | `#d2e8fe` (bleu clair) | Pastilles, fonds d'icône, surfaces claires |
| Accent | `#14ac9d` (turquoise) | 1 ou 2 petits détails : bulle, croix médicale, centre d'horloge |

Exemple réel complet (`laboratory.svg`, mis en forme) :

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">
  <defs>
    <clipPath id="f"><path d="M126,48 V112 L52,230 Q40,264 78,264 H222 Q260,264 248,230 L174,112 V48 Z"/></clipPath>
  </defs>
  <!-- fond blanc de la fiole -->
  <path d="M126,48 V112 L52,230 Q40,264 78,264 H222 Q260,264 248,230 L174,112 V48 Z" fill="#ffffff"/>
  <!-- liquide : remplissage partiel par clipPath, surface en vague -->
  <path clip-path="url(#f)" d="M30,186 C70,170 100,200 150,186 C200,172 230,200 270,186 V280 H30 Z" fill="#3182f3"/>
  <path clip-path="url(#f)" d="M30,186 C70,170 100,200 150,186 C200,172 230,200 270,186" fill="none"
        stroke="#063472" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- contour principal (14) puis bouchon -->
  <path d="M126,48 V112 L52,230 Q40,264 78,264 H222 Q260,264 248,230 L174,112 V48 Z" fill="none"
        stroke="#063472" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="104" y="26" width="92" height="26" rx="12" fill="#3182f3"
        stroke="#063472" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
  <!-- accent turquoise : petites bulles, traits de 7 à 8 -->
  <circle cx="122" cy="226" r="13" fill="#14ac9d" stroke="#063472" stroke-width="8"/>
  <circle cx="180" cy="214" r="9" fill="#14ac9d" stroke="#063472" stroke-width="7"/>
  <circle cx="152" cy="150" r="9" fill="#14ac9d" stroke="#063472" stroke-width="7"/>
</svg>
```

Autres motifs : patient = buste bleu (cercle + dôme) et croix turquoise ; accueil = buste et horloge sur pastille bleu clair.

## 4. Tableau module → icône (Procura Santé)

Fichiers dans `frontend/public/icon/`. Les PNG sont les originaux ; les SVG ont été dessinés ensuite dans le même style. Groupes de navigation, dans l'ordre du parcours : Accueil & patients, Soins, Plateau technique, Pharmacie, Gestion, Paramètres.

| Module | Fichier |
|---|---|
| Tableau de bord | `dashboard.png` |
| Accueil et file d'attente | `reception.svg` |
| Patients | `patient.svg` |
| Consultations | `consultation.svg` |
| Hospitalisations | `hospitalization.svg` |
| Maternité | `maternity.svg` |
| Vaccination | `vaccination.svg` |
| Documents médicaux | `medical-document.svg` |
| Laboratoire (et toutes ses sous-pages) | `laboratory.svg` |
| Imagerie | `imaging.svg` |
| Dispensation | `dispensing.svg` |
| Pharmacie | `pharmacy.svg` |
| Stock et lots | `product.png` |
| Facturation | `bill.png` |
| Soldes patients (comptes) | `patient-account.svg` |
| Suivi patients (CRM) | `patient-followup.svg` |
| Analyses | `analysis.png` |
| Comptabilité | `accounting.svg` |
| Fournisseurs | `supplier.png` |
| Achats | `purchase-order.svg` |
| Tarifs et catalogues PDF (centre de documents) | `documents-center.svg` |
| Utilisateurs et rôles | `user.png` |
| Paramètres | `setting.png` |
| Support | `support.png` |
| Mes tickets (fichier prêt, pas encore branché dans la navigation) | `ticket.svg` |
| Coupons | `coupon.svg` |
| Aide | `help.svg` |
| Assistant IA | `ai-assistant.png` |
| Import | `migration.png` |
| Intégrations | `integration.png` |
| Contrats | `contract.png` |
| Déconnexion | `logout.png` |

Tailles d'usage : barre latérale 20 px ; barre du bas et tiroir « Plus » 20–22 px ; menu du profil 18 px ; en-tête de page 26 px ; cartes de module et KPI de service 28 px ; raccourcis 22 px ; paramètres et activation de module 22–36 px ; connexion et onboarding 22–32 px sur pastille `#d2e8fe`.

## 5. Mascotte

Procura est une professionnelle de santé à lunettes, en tailleur bleu. Fichiers dans `frontend/public/mascote/`.

| Pose | Fichier | Usage |
|---|---|---|
| `happy` | `Procura_happy.png` | Connexion, accueil, bienvenue |
| `reading` | `Procura_reading.png` | Liste vide |
| `thinking` | `Procura_thinking.png` | Recherche sans résultat, chargement long, activation d'un module, IA qui réfléchit |
| `thumbup` | `Procura_thumbup.png` | Tout est traité (file vide, rien à relancer) |
| `excited` | `Procura_excited.png` | Grande réussite, fin d'onboarding, accueil de l'IA |
| `error` | `procura_error.png` | Erreur, échec de connexion, 404 |
| `main` | `main.png` | Présentation, aide, IA |
| avatar | `procura_avatar.png` | Pictogramme de marque, avatar de l'IA |

Composants qui l'intègrent : `EmptyState`, `ErrorState`, `LoadingState`, `MascotSnackbar`, assistant IA, dialogue d'activation de module, onboarding, page de connexion.

## 6. Exemple de restructuration : CRM « Suivi patients »

Avant : nombreux onglets et réglages dispersés. Après : 4 onglets, chacun avec une phrase d'aide, réglages dans une seule fenêtre, exports dans un seul menu.

| Onglet | Phrase d'aide |
|---|---|
| À faire aujourd'hui (défaut) | Les patients à contacter aujourd'hui : un message WhatsApp ou un appel, et la relance est notée. |
| Patients | Tous les patients suivis, avec recherche et filtres, et les passages notés au comptoir. |
| Relances et campagnes | Vos campagnes (porte-à-porte, réseaux, dépistages) et ce que rapportent les relances. |
| Statistiques | Les chiffres du centre sur la période de votre choix. |

« À faire aujourd'hui » commence par 4 chiffres du jour cliquables (À relancer maintenant, À rappeler, Vaccins à rappeler, Anniversaires), puis 3 familles de listes : « À relancer », « Prévention et attentions », « Fiches à compléter ». Le motif de relance est proposé selon la liste ; des modèles de message utilisent `{nom}` et `{centre}`.

## 7. Exemple de file pilotée par le parcours (accueil)

| Étape du patient | Action principale |
|---|---|
| Arrivé | selon le motif : « Vacciner », « Demande labo », « Délivrer » ou « Constantes » |
| Attente médecin / en consultation | « Consulter » ou « Voir la consultation » |
| Attente labo / résultats | « Voir la demande labo » ou « Voir l'imagerie » |
| Attente pharmacie | « Délivrer » |
| À la pharmacie | « Encaisser » |

Un seul bouton principal par ligne, puis un menu « Plus d'actions ». Priorité : « Urgence vitale » (ton erreur), « Urgent » (ton alerte), sinon texte gris « Normale ». Tri : urgences d'abord, puis ordre d'arrivée. Rafraîchissement toutes les 60 s. Visites terminées repliables.

---

# Modèle : identité de mon application

Recopier et remplir ce bloc avant d'appliquer le style. L'IA doit **conserver** tout ce qui est rempli ici.

```markdown
## Identité de <nom de l'application>

### Marque
- Nom exact (orthographe, accents, casse) :
- Ce que l'application fait, en une phrase :
- Logo ou pictogramme existant (chemin) :
- Logotype en deux temps ? (ex. « Procura » + « Santé » en primaire) :
- Emplacements de la marque : barre latérale / connexion / mobile

### Couleurs
- Bleu (ou couleur) d'action unique : #______  (sinon #2563eb)
- Palette d'illustration :
  - contour : #______
  - masse principale : #______
  - surface claire (pastilles) : #______
  - accent (petits détails) : #______
- Fond du panneau de connexion : #______

### Icônes illustrées
- Dossier des icônes :
- Style existant (contour, épaisseur, remplissages) :
| Module | Fichier | Existe ? |
|---|---|---|
|  |  | oui / à créer |

### Mascotte (facultatif)
- Description (qui, quel style) :
- Dossier :
| Pose | Fichier | Usage |
|---|---|---|
| joyeuse |  | connexion, bienvenue |
| lecture |  | liste vide |
| réflexion |  | recherche sans résultat, chargement |
| pouce levé |  | tout est traité |
| erreur |  | erreur, 404 |
| avatar |  | pictogramme, assistant |

### Métier et navigation
- Groupes de navigation, dans l'ordre du parcours métier :
- Rôles et modules visibles par rôle :
- Statuts métier (clé → libellé → ton) :
- Écran le plus utilisé au quotidien (à soigner en premier) :

### Langue et formats
- Langues :
- Devise par défaut et position du symbole :
- Format de date :
- Vouvoiement ou tutoiement :
```
