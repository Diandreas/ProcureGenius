/**
 * Documentation du centre d'aide — Procura Santé (français).
 * Contenu rédigé pour un centre de santé : accueil, soins, laboratoire,
 * pharmacie, facturation, suivi des patients et paramètres.
 * Les icônes de catégorie sont des illustrations de /public/icon (charte graphique).
 */

export const documentationCategories = [
  { id: 'getting-started', title: 'Démarrage', description: 'Premiers pas dans Procura Santé', iconSrc: '/icon/dashboard.png', icon: 'Rocket', color: '#2563eb' },
  { id: 'reception', title: 'Accueil et patients', description: "Enregistrer un patient, gérer la file d'attente", iconSrc: '/icon/reception.svg', icon: 'People', color: '#2563eb' },
  { id: 'care', title: 'Soins', description: 'Consultations, maternité, vaccination, documents', iconSrc: '/icon/consultation.svg', icon: 'People', color: '#2563eb' },
  { id: 'laboratory', title: 'Laboratoire et imagerie', description: 'Demandes, résultats, réactifs, sous-traitance', iconSrc: '/icon/laboratory.svg', icon: 'Inventory', color: '#2563eb' },
  { id: 'pharmacy', title: 'Pharmacie et stock', description: 'Dispensation, lots, péremptions, inventaire', iconSrc: '/icon/pharmacy.svg', icon: 'Inventory', color: '#2563eb' },
  { id: 'billing', title: 'Facturation et caisse', description: 'Encaisser, acomptes, Mobile Money, soldes patients', iconSrc: '/icon/bill.png', icon: 'Receipt', color: '#2563eb' },
  { id: 'followup', title: 'Suivi patients et analyses', description: "Relances, indicateurs, chiffre d'affaires", iconSrc: '/icon/patient-followup.svg', icon: 'Lightbulb', color: '#2563eb' },
  { id: 'settings', title: 'Paramètres et comptes', description: 'Établissement, utilisateurs et rôles, support', iconSrc: '/icon/setting.png', icon: 'Settings', color: '#2563eb' },
];

export const documentationArticles = [
  // DÉMARRAGE
  {
    id: 'getting-started-intro',
    category: 'getting-started',
    title: 'Bienvenue sur Procura Santé',
    content: `
# Bienvenue sur Procura Santé

Procura Santé est le logiciel de gestion de votre centre de santé : du passage à l'accueil jusqu'à l'encaissement, en passant par les soins, le laboratoire et la pharmacie.

## Le parcours d'un patient

1. **Accueil** : le patient est enregistré (ou retrouvé) puis placé dans la file d'attente.
2. **Soins** : le médecin ou l'infirmier ouvre la consultation, prescrit des examens ou des médicaments.
3. **Plateau technique** : le laboratoire et l'imagerie reçoivent les demandes et saisissent les résultats.
4. **Pharmacie** : les médicaments prescrits sont dispensés et sortis du stock.
5. **Caisse** : les actes sont facturés et encaissés (espèces ou Mobile Money).

## Ce que vous voyez dépend de votre rôle

Chaque compte a un rôle (médecin, infirmier, laborantin, pharmacien, accueil, comptable, administrateur). Le menu n'affiche que les modules utiles à ce rôle : un médecin ne voit pas la caisse, un caissier ne voit pas les dossiers de consultation.

## Par où commencer ?

- Administrateur : vérifiez les informations de l'établissement dans **Paramètres**, puis créez les comptes du personnel dans **Utilisateurs et rôles**.
- Accueil : ouvrez **Accueil et file d'attente**.
- Soignants : ouvrez **Consultations**.
`,
    keywords: ['démarrage', 'introduction', 'bienvenue', 'commencer', 'parcours', 'rôle'],
    relatedTopics: ['getting-started-navigation', 'getting-started-dashboard'],
  },
  {
    id: 'getting-started-navigation',
    category: 'getting-started',
    title: "Se repérer dans l'interface",
    content: `
# Se repérer dans l'interface

## Le menu de gauche

Les modules sont regroupés par étape du parcours : **Accueil & patients**, **Soins**, **Plateau technique**, **Pharmacie**, **Gestion** et **Paramètres**. Cliquez sur la flèche à côté d'un module pour voir ses sous-pages (par exemple Laboratoire > Demandes).

## La barre d'en-tête

- Le titre de la page en cours.
- Le bouton **Signaler un problème** pour écrire au support.
- Votre compte (profil, déconnexion).

## Sur téléphone

La barre du bas donne accès aux modules les plus utilisés. Le bouton rond en bas à droite propose les actions rapides (nouveau patient, nouvelle visite, etc.).

## Page introuvable

Si vous ouvrez une adresse qui n'existe pas, une page « Page introuvable » vous propose de revenir au tableau de bord.
`,
    keywords: ['menu', 'navigation', 'interface', 'mobile', 'téléphone'],
    relatedTopics: ['getting-started-intro', 'getting-started-dashboard'],
  },
  {
    id: 'getting-started-dashboard',
    category: 'getting-started',
    title: 'Lire le tableau de bord',
    content: `
# Lire le tableau de bord

Le tableau de bord résume l'activité du centre sur la période choisie (aujourd'hui, 7 jours, 30 jours…).

## Les onglets

- **Activité** : patients reçus, consultations, examens, dispensations.
- **Revenus** : chiffre d'affaires par service (consultations, laboratoire, imagerie, pharmacie, maternité, vaccination). Visible uniquement par les comptes autorisés à voir les analyses.
- **Patients** : nouveaux patients, patients revenus au moins 2 fois.
- Les autres onglets détaillent le laboratoire et la pharmacie.

## Bon à savoir

Les montants sont affichés en FCFA, sans décimales. Les dates des graphiques sont au format JJ/MM.
`,
    keywords: ['tableau de bord', 'indicateurs', 'kpi', 'activité', 'revenus'],
    relatedTopics: ['followup-analytics'],
  },

  // ACCUEIL ET PATIENTS
  {
    id: 'reception-patient',
    category: 'reception',
    title: 'Enregistrer un nouveau patient',
    content: `
# Enregistrer un nouveau patient

1. Ouvrez **Patients** puis cliquez sur **Nouveau patient**.
2. Renseignez au minimum le nom, le prénom, le sexe, la date de naissance (JJ/MM/AAAA) et un numéro de téléphone.
3. Enregistrez : un numéro de dossier est attribué automatiquement.

## Éviter les doublons

Avant de créer un patient, recherchez-le par nom ou par téléphone. Un patient déjà venu a déjà un dossier : il suffit de lui créer une nouvelle visite.
`,
    keywords: ['patient', 'nouveau patient', 'dossier', 'enregistrer', 'doublon'],
    relatedTopics: ['reception-queue'],
  },
  {
    id: 'reception-queue',
    category: 'reception',
    title: "Gérer la file d'attente",
    content: `
# Gérer la file d'attente

La page **Accueil et file d'attente** liste les visites du jour avec leur statut : en attente, en consultation, terminée.

1. Cliquez sur **Nouvelle visite**, choisissez le patient et le motif.
2. Le patient apparaît dans la file avec son heure d'arrivée et son temps d'attente.
3. Le soignant prend la visite en charge depuis la file ; le statut se met à jour pour tout le monde.

## Conseil

Surveillez le temps d'attente affiché : il permet de repérer les patients qui attendent depuis trop longtemps.
`,
    keywords: ["file d'attente", 'visite', 'accueil', 'attente', 'arrivée'],
    relatedTopics: ['reception-patient', 'care-consultation'],
  },

  // SOINS
  {
    id: 'care-consultation',
    category: 'care',
    title: 'Réaliser une consultation',
    content: `
# Réaliser une consultation

1. Depuis la file d'attente ou **Consultations**, ouvrez la consultation du patient.
2. Saisissez les constantes (tension, température, poids…), le motif, l'examen clinique et le diagnostic.
3. Prescrivez si besoin des **examens de laboratoire**, de l'**imagerie** ou des **médicaments** : les demandes sont transmises directement au service concerné.
4. Terminez la consultation : les actes sont prêts à être facturés à la caisse.
`,
    keywords: ['consultation', 'constantes', 'diagnostic', 'prescription', 'ordonnance'],
    relatedTopics: ['laboratory-orders', 'pharmacy-dispensing', 'billing-collect'],
  },
  {
    id: 'care-maternity-vaccination',
    category: 'care',
    title: 'Maternité et vaccination',
    content: `
# Maternité et vaccination

## Maternité
Suivez les consultations prénatales (CPN), les accouchements et le suivi post-natal. Chaque grossesse a son propre suivi dans le dossier de la patiente.

## Vaccination
Enregistrez les vaccins administrés (vaccin, lot, date). Les prochains rappels apparaissent dans le suivi des patients pour pouvoir relancer les familles.

## Documents médicaux
Certificats, comptes rendus et ordonnances sont regroupés dans **Documents médicaux** et imprimables en PDF.
`,
    keywords: ['maternité', 'grossesse', 'cpn', 'accouchement', 'vaccin', 'rappel', 'certificat'],
    relatedTopics: ['followup-relances'],
  },

  // LABORATOIRE
  {
    id: 'laboratory-orders',
    category: 'laboratory',
    title: "Traiter une demande d'examen",
    content: `
# Traiter une demande d'examen

1. Ouvrez **Laboratoire > Demandes** : les demandes prescrites en consultation y arrivent automatiquement.
2. Enregistrez le prélèvement, puis saisissez les résultats. Les valeurs hors normes sont signalées.
3. Validez : le compte rendu est disponible en PDF et visible dans le dossier du patient.

## Sous-traitance
Un examen que le centre ne réalise pas peut être envoyé à un laboratoire partenaire (**Sous-traitance**). Son coût est suivi pour calculer la marge.

## Catalogue et bilans
Le **Catalogue des examens** contient les prix et les valeurs de référence ; les **Bilans** regroupent plusieurs examens vendus ensemble.
`,
    keywords: ['laboratoire', 'examen', 'résultat', 'prélèvement', 'sous-traitance', 'bilan'],
    relatedTopics: ['laboratory-reagents', 'care-consultation'],
  },
  {
    id: 'laboratory-reagents',
    category: 'laboratory',
    title: 'Réactifs ouverts et contrôle qualité',
    content: `
# Réactifs ouverts et contrôle qualité

La page **Réactifs et contrôle qualité** suit les flacons de réactifs ouverts : date d'ouverture, stabilité après ouverture et date limite d'utilisation.

- Un réactif dont la stabilité est dépassée est signalé : ne l'utilisez plus.
- Enregistrez vos contrôles qualité pour garder une trace en cas d'audit.

## Imagerie
Les demandes d'échographie et de radiographie arrivent dans **Imagerie**. Le compte rendu saisi est rattaché au dossier du patient.
`,
    keywords: ['réactif', 'contrôle qualité', 'stabilité', 'imagerie', 'échographie', 'radiographie'],
    relatedTopics: ['laboratory-orders'],
  },

  // PHARMACIE
  {
    id: 'pharmacy-dispensing',
    category: 'pharmacy',
    title: 'Dispenser des médicaments',
    content: `
# Dispenser des médicaments

1. Ouvrez **Dispensation** : les ordonnances issues des consultations y apparaissent.
2. Vérifiez les quantités, choisissez le lot (le lot qui expire en premier est proposé), puis validez.
3. Le stock est décrémenté automatiquement et la dispensation est ajoutée à la facture du patient.

Vous pouvez aussi faire une vente directe sans ordonnance.
`,
    keywords: ['pharmacie', 'dispensation', 'ordonnance', 'médicament', 'vente'],
    relatedTopics: ['pharmacy-stock'],
  },
  {
    id: 'pharmacy-stock',
    category: 'pharmacy',
    title: 'Stock, lots et péremptions',
    content: `
# Stock, lots et péremptions

La page **Stock et lots** liste les médicaments, consommables et réactifs. Les filtres par type permettent d'afficher une seule famille.

- **Réception** : enregistrez une livraison (produit, lot, date de péremption, quantité, dépôt).
- **Inventaire** : comptez le stock réel et corrigez les écarts.
- Les produits en stock bas et les lots proches de la péremption sont signalés en haut de la page.

## Dépôts
Si le centre a plusieurs lieux de stockage (pharmacie, laboratoire, réserve), chaque lot est rattaché à un dépôt.

## Les actes ne sont pas du stock
Les prix des consultations et actes se gèrent dans **Facturation > Tarifs des actes**.
`,
    keywords: ['stock', 'lot', 'péremption', 'inventaire', 'réception', 'dépôt', 'rupture'],
    relatedTopics: ['pharmacy-dispensing', 'billing-rates'],
  },

  // FACTURATION
  {
    id: 'billing-collect',
    category: 'billing',
    title: 'Encaisser un patient',
    content: `
# Encaisser un patient

La page **Facturation** s'ouvre sur l'onglet **À encaisser** : la liste des factures qui ne sont pas encore payées, de la plus ancienne à la plus récente, avec le reste à encaisser.

1. Ouvrez la facture du patient.
2. Cliquez sur **Encaisser** (sur téléphone, le bouton est en bas de l'écran).
3. Choisissez le mode de paiement :
   - **Espèces** ;
   - **Mobile Money** : choisissez l'opérateur (MTN MoMo ou Orange Money) et saisissez le **numéro de transaction** reçu par SMS. Il est obligatoire et imprimé sur le reçu.
4. Validez puis imprimez le reçu.

## Statuts d'une facture
- **À encaisser** : rien n'a encore été payé.
- **Acompte versé** : le patient a payé une partie.
- **En retard** : l'échéance est dépassée.
- **Payée**.
`,
    keywords: ['encaisser', 'paiement', 'caisse', 'mobile money', 'momo', 'orange money', 'reçu', 'espèces'],
    relatedTopics: ['billing-deposit', 'billing-cashbox'],
  },
  {
    id: 'billing-deposit',
    category: 'billing',
    title: 'Acomptes et soldes patients',
    content: `
# Acomptes et soldes patients

## Prendre un acompte
Un patient peut payer une partie de sa facture (par exemple avant une hospitalisation). Saisissez le montant reçu à la création de la facture ou lors de l'encaissement : la facture passe à « Acompte versé » et le reste dû est calculé.

## Soldes patients
La page **Soldes patients** liste les patients qui doivent encore de l'argent au centre : montant restant dû, nombre de factures impayées et ancienneté. Le bouton **Voir les factures** ouvre directement leurs factures à encaisser.
`,
    keywords: ['acompte', 'solde', 'reste dû', 'impayé', 'dette'],
    relatedTopics: ['billing-collect', 'followup-relances'],
  },
  {
    id: 'billing-cashbox',
    category: 'billing',
    title: 'Caisse du jour',
    content: `
# Caisse du jour

L'onglet **Caisse du jour** de la page Facturation récapitule les encaissements de la journée : **Espèces**, **Mobile Money** et **Total encaissé**, ainsi que les factures émises ce jour.

Utilisez-le à la fermeture pour comparer le total avec le contenu de la caisse.
`,
    keywords: ['caisse', 'clôture', 'journée', 'encaissements', 'total'],
    relatedTopics: ['billing-collect'],
  },
  {
    id: 'billing-rates',
    category: 'billing',
    title: 'Tarifs des actes',
    content: `
# Tarifs des actes

**Facturation > Tarifs des actes** liste les prix des consultations, soins et actes. Cliquez sur **Nouvel acte** pour en ajouter un, ou ouvrez un acte pour modifier son prix.

Les nouveaux tarifs s'appliquent aux factures créées ensuite ; les factures déjà émises ne changent pas.

Les catalogues imprimables (grille tarifaire, catalogue des examens) se trouvent dans **Tarifs et catalogues PDF**.
`,
    keywords: ['tarif', 'prix', 'acte', 'consultation', 'grille tarifaire'],
    relatedTopics: ['billing-collect', 'pharmacy-stock'],
  },

  // SUIVI ET ANALYSES
  {
    id: 'followup-relances',
    category: 'followup',
    title: 'Relancer les patients',
    content: `
# Relancer les patients

**Suivi patients** rassemble les patients à recontacter : contrôles prévus, rappels de vaccins, résultats à remettre, factures impayées.

- Chaque relance indique le motif et le moyen de contact (appel, SMS).
- Notez le résultat de l'appel pour que vos collègues sachent où en est le suivi.
`,
    keywords: ['relance', 'suivi', 'rappel', 'sms', 'appel', 'crm'],
    relatedTopics: ['billing-deposit', 'care-maternity-vaccination'],
  },
  {
    id: 'followup-analytics',
    category: 'followup',
    title: "Analyses et chiffre d'affaires",
    content: `
# Analyses et chiffre d'affaires

Le menu **Analyses** (réservé aux comptes autorisés) propose :

- **Chiffre d'affaires** par service et par période ;
- **Examens par statut** et **Types d'examens** ;
- **Prescripteurs** : examens prescrits par médecin ;
- **Stock** : rotation et valeur du stock.

## Comptabilité
La **Comptabilité** (administrateurs et comptables) génère automatiquement les écritures à partir des factures et des paiements : plan comptable, grand livre, balance, compte de résultat et bilan.
`,
    keywords: ['analyse', "chiffre d'affaires", 'statistiques', 'prescripteur', 'comptabilité'],
    relatedTopics: ['getting-started-dashboard'],
  },

  // PARAMÈTRES
  {
    id: 'settings-facility',
    category: 'settings',
    title: "Informations de l'établissement",
    content: `
# Informations de l'établissement

Dans **Paramètres > Établissement**, renseignez le nom du centre de santé, l'adresse, le téléphone et le logo. Ces informations apparaissent sur les factures, reçus et comptes rendus.

La devise par défaut est le franc CFA (FCFA). Le taux de TVA par défaut est 0 % : les actes médicaux sont généralement exonérés.
`,
    keywords: ['paramètres', 'établissement', 'logo', 'adresse', 'devise', 'tva'],
    relatedTopics: ['settings-users'],
  },
  {
    id: 'settings-users',
    category: 'settings',
    title: 'Utilisateurs et rôles',
    content: `
# Utilisateurs et rôles

**Utilisateurs et rôles** (administrateurs) permet de créer les comptes du personnel.

1. Cliquez sur **Nouvel utilisateur**, saisissez le nom et l'adresse e-mail.
2. Choisissez le rôle : les modules accessibles sont cochés automatiquement selon le rôle (par exemple, Pharmacien : pharmacie et stock).
3. Ajustez si besoin les modules et les droits (voir les analyses, gérer les paramètres).

## Support
Le bouton **Signaler un problème** de l'en-tête crée un ticket. Vos tickets sont suivis dans **Support** ; les administrateurs y voient aussi tous les tickets de l'établissement.
`,
    keywords: ['utilisateur', 'rôle', 'droits', 'permissions', 'compte', 'support', 'ticket'],
    relatedTopics: ['settings-facility'],
  },
];

// Fonction de recherche dans la documentation
export const searchDocumentation = (query) => {
  if (!query || query.trim() === '') {
    return [];
  }

  const searchTerms = query.toLowerCase().split(' ');

  const results = documentationArticles.map(article => {
    let score = 0;
    const searchableText = `
      ${article.title}
      ${article.content}
      ${article.keywords.join(' ')}
    `.toLowerCase();

    // Calcul du score de pertinence
    searchTerms.forEach(term => {
      if (article.title.toLowerCase().includes(term)) {
        score += 10; // Titre = haute priorité
      }
      if (article.keywords.some(keyword => keyword.includes(term))) {
        score += 5; // Mots-clés = priorité moyenne
      }
      const contentMatches = (searchableText.match(new RegExp(term, 'g')) || []).length;
      score += contentMatches; // Contenu = basse priorité
    });

    return {
      article,
      score,
    };
  })
  .filter(result => result.score > 0)
  .sort((a, b) => b.score - a.score)
  .slice(0, 10) // Top 10 résultats
  .map(result => result.article);

  return results;
};

// Fonction pour obtenir les articles liés
export const getRelatedArticles = (articleId) => {
  const article = documentationArticles.find(a => a.id === articleId);
  if (!article || !article.relatedTopics) {
    return [];
  }

  return article.relatedTopics
    .map(topicId => documentationArticles.find(a => a.id === topicId))
    .filter(Boolean);
};

// Fonction pour obtenir les articles par catégorie
export const getArticlesByCategory = (categoryId) => {
  return documentationArticles.filter(article => article.category === categoryId);
};

// Fonction pour obtenir une catégorie par ID
export const getCategoryById = (categoryId) => {
  return documentationCategories.find(cat => cat.id === categoryId);
};

// Fonction pour obtenir un article par ID
export const getArticleById = (articleId) => {
  return documentationArticles.find(article => article.id === articleId);
};
