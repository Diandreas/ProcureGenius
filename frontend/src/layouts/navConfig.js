/**
 * Navigation Procura Santé : une seule source pour la barre latérale,
 * la barre du bas (mobile) et le titre de page affiché dans l'en-tête.
 *
 * Les modules sont regroupés par domaine, dans l'ordre du parcours patient :
 * Accueil & patients → Soins → Plateau technique → Pharmacie → Gestion → Paramètres.
 *
 * Champs d'une entrée :
 * - path      : route cible (aussi utilisée pour la surbrillance)
 * - moduleId  : module requis (voir ModuleContext) ; `anyModule` = l'un des modules suffit
 * - isCore    : toujours visible (pas de module requis)
 * - allowedUsernames / allowAdminRole : restriction par utilisateur
 * - iconSrc   : icône illustrée (public/icon) — la signature visuelle de l'application ;
 *               `Icon` (MUI) ne sert que de repli
 * - children  : sous-pages, dépliées seulement quand on est dans la section
 */
import {
  SpaceDashboardOutlined,
  AssignmentIndOutlined,
  PeopleAltOutlined,
  MedicalServicesOutlined,
  HotelOutlined,
  PregnantWomanOutlined,
  VaccinesOutlined,
  DescriptionOutlined,
  ScienceOutlined,
  ImageSearchOutlined,
  LocalPharmacyOutlined,
  Inventory2Outlined,
  ReceiptLongOutlined,
  AccountBalanceWalletOutlined,
  ConnectWithoutContactOutlined,
  InsightsOutlined,
  AccountBalanceOutlined,
  LocalShippingOutlined,
  ShoppingCartOutlined,
  FolderOutlined,
  ManageAccountsOutlined,
  SupportAgentOutlined,
  LocalOfferOutlined,
  SettingsOutlined,
  HelpOutlineOutlined,
} from '@mui/icons-material';

export const ACCOUNTING_USERNAMES = ['boris', 'ashley'];
export const ACCOUNTING_ROLES = ['admin', 'accountant'];

/** Comptabilité : Boris, Ashley, ou administrateur / comptable de l'établissement. */
export function canAccessAccounting(user) {
  if (!user) return false;
  return ACCOUNTING_USERNAMES.includes(user.username) || ACCOUNTING_ROLES.includes(user.role);
}

export const NAV_GROUPS = [
  {
    id: 'home',
    label: null,
    items: [
      { text: 'Tableau de bord', short: 'Aperçu', Icon: SpaceDashboardOutlined, iconSrc: '/icon/dashboard.png', path: '/dashboard', moduleId: 'dashboard' },
    ],
  },
  {
    id: 'reception',
    label: 'Accueil & patients',
    items: [
      { text: "Accueil et file d'attente", short: 'Accueil', Icon: AssignmentIndOutlined, iconSrc: '/icon/reception.svg', path: '/healthcare/visits', moduleId: 'visits' },
      { text: 'Patients', Icon: PeopleAltOutlined, iconSrc: '/icon/patient.svg', path: '/healthcare/patients', moduleId: 'patients' },
    ],
  },
  {
    id: 'care',
    label: 'Soins',
    items: [
      { text: 'Consultations', Icon: MedicalServicesOutlined, iconSrc: '/icon/consultation.svg', path: '/healthcare/consultations', moduleId: 'consultations' },
      { text: 'Hospitalisations', Icon: HotelOutlined, iconSrc: '/icon/hospitalization.svg', path: '/healthcare/hospitalizations', moduleId: 'consultations' },
      { text: 'Maternité', Icon: PregnantWomanOutlined, iconSrc: '/icon/maternity.svg', path: '/healthcare/maternity', moduleId: 'maternity' },
      { text: 'Vaccination', Icon: VaccinesOutlined, iconSrc: '/icon/vaccination.svg', path: '/healthcare/vaccination', moduleId: 'vaccination' },
      { text: 'Documents médicaux', short: 'Documents', Icon: DescriptionOutlined, iconSrc: '/icon/medical-document.svg', path: '/healthcare/medical-documents', moduleId: 'consultations' },
    ],
  },
  {
    id: 'technical',
    label: 'Plateau technique',
    items: [
      {
        text: 'Laboratoire', Icon: ScienceOutlined, iconSrc: '/icon/laboratory.svg', path: '/healthcare/laboratory', moduleId: 'laboratory', badge: true,
        children: [
          { text: 'Demandes', path: '/healthcare/laboratory/orders' },
          { text: 'Catalogue des examens', path: '/healthcare/laboratory/catalog' },
          { text: 'Bilans', path: '/healthcare/laboratory/panels' },
          { text: 'Prescripteurs', path: '/healthcare/laboratory/prescribers' },
          { text: 'Sous-traitance', path: '/healthcare/laboratory/subcontractors' },
          { text: 'Réactifs et contrôle qualité', path: '/healthcare/laboratory/opened-reagents' },
          { text: 'Statistiques', path: '/healthcare/laboratory/exam-stats' },
          { text: "Journal d'audit", path: '/healthcare/laboratory/audit-log' },
        ],
      },
      { text: 'Imagerie', Icon: ImageSearchOutlined, iconSrc: '/icon/imaging.svg', path: '/healthcare/imaging', moduleId: 'imaging', badge: true },
    ],
  },
  {
    id: 'pharmacy',
    label: 'Pharmacie',
    items: [
      { text: 'Dispensation', Icon: LocalPharmacyOutlined, iconSrc: '/icon/dispensing.svg', path: '/healthcare/pharmacy/dispensing', moduleId: 'pharmacy' },
      {
        text: 'Stock et lots', short: 'Stock', Icon: Inventory2Outlined, iconSrc: '/icon/product.png', path: '/products', anyModule: ['products', 'pharmacy'],
        children: [
          { text: 'Réception', path: '/products/reception' },
          { text: 'Inventaire', path: '/products/inventory' },
        ],
      },
    ],
  },
  {
    id: 'management',
    label: 'Gestion',
    items: [
      {
        text: 'Facturation', Icon: ReceiptLongOutlined, iconSrc: '/icon/bill.png', path: '/invoices', moduleId: 'invoices',
        children: [{ text: 'Tarifs des actes', path: '/invoices/service-rates' }],
      },
      { text: 'Soldes patients', short: 'Soldes', Icon: AccountBalanceWalletOutlined, iconSrc: '/icon/patient-account.svg', path: '/clients', moduleId: 'clients' },
      { text: 'Suivi patients', Icon: ConnectWithoutContactOutlined, iconSrc: '/icon/patient-followup.svg', path: '/crm', moduleId: 'crm' },
      {
        text: 'Analyses', Icon: InsightsOutlined, iconSrc: '/icon/analysis.png', path: '/healthcare/analytics/revenue', moduleId: 'dashboard', permission: 'can_view_analytics',
        matchPrefixes: ['/healthcare/analytics', '/inventory/analytics'],
        children: [
          { text: "Chiffre d'affaires", path: '/healthcare/analytics/revenue' },
          { text: 'Examens par statut', path: '/healthcare/analytics/exam-status' },
          { text: "Types d'examens", path: '/healthcare/analytics/exam-types' },
          { text: 'Prescripteurs', path: '/healthcare/analytics/prescribers' },
          { text: 'Stock', path: '/inventory/analytics' },
        ],
      },
      {
        text: 'Comptabilité', Icon: AccountBalanceOutlined, iconSrc: '/icon/accounting.svg', path: '/accounting', isCore: true,
        allowedUsernames: ACCOUNTING_USERNAMES, allowedRoles: ACCOUNTING_ROLES, // même règle que AccountingRoute et l'API (apps/accounting/views.py)
        children: [
          { text: 'Plan comptable', path: '/accounting/chart-of-accounts' },
          { text: 'Écritures', path: '/accounting/entries' },
          { text: 'Balance', path: '/accounting/reports/trial-balance' },
          { text: 'Grand livre', path: '/accounting/reports/general-ledger' },
          { text: 'Compte de résultat', path: '/accounting/reports/income-statement' },
          { text: 'Bilan', path: '/accounting/reports/balance-sheet' },
          { text: 'SIG', path: '/accounting/reports/sig' },
        ],
      },
      { text: 'Fournisseurs', Icon: LocalShippingOutlined, iconSrc: '/icon/supplier.png', path: '/suppliers', moduleId: 'suppliers' },
      {
        text: 'Achats', Icon: ShoppingCartOutlined, iconSrc: '/icon/purchase-order.svg', path: '/purchase-orders', moduleId: 'purchase-orders',
        children: [{ text: "Journal d'audit", path: '/purchase-orders/audit-log' }],
      },
    ],
  },
  {
    id: 'settings',
    label: 'Paramètres',
    items: [
      { text: 'Tarifs et catalogues PDF', short: 'Tarifs PDF', Icon: FolderOutlined, iconSrc: '/icon/documents-center.svg', path: '/admin/documents', isCore: true },
      { text: 'Utilisateurs et rôles', Icon: ManageAccountsOutlined, iconSrc: '/icon/user.png', path: '/settings/users', isCore: true, permission: 'can_manage_users' },
      // Une seule entrée : onglets « Mes tickets » / « Tous les tickets » (components/support/SupportTabs)
      { text: 'Support', Icon: SupportAgentOutlined, iconSrc: '/icon/support.png', path: '/support/my-tickets', isCore: true, matchPrefixes: ['/settings/support-tickets'] },
      { text: 'Coupons de réduction', Icon: LocalOfferOutlined, iconSrc: '/icon/coupon.svg', path: '/admin/coupons', isCore: true, allowedUsernames: ['boris'] },
      { text: 'Paramètres', Icon: SettingsOutlined, iconSrc: '/icon/setting.png', path: '/settings', isCore: true, permission: 'can_manage_settings', exact: true },
      { text: 'Aide', Icon: HelpOutlineOutlined, iconSrc: '/icon/help.svg', path: '/help', isCore: true },
    ],
  },
];

/** L'utilisateur peut-il voir cette entrée ? (mêmes règles qu'avant la refonte) */
export function isNavItemVisible(item, { user, userPermissions, hasModule }) {
  if (item.allowedUsernames) {
    if (!user) return false;
    const byName = item.allowedUsernames.includes(user.username);
    const byRole = (item.allowAdminRole && user.role === 'admin') || (item.allowedRoles || []).includes(user.role);
    if (!byName && !byRole) return false;
  }
  if (item.permission && !userPermissions?.[item.permission]) return false;
  if (item.isCore) return true;

  const modules = item.anyModule || [item.moduleId];
  const enabled = modules.filter((m) => hasModule(m));
  if (enabled.length === 0) return false;

  // Accès restreint par profil (si l'API le fournit)
  if (user?.email === 'admin@csj.cm') return true;
  if (user?.accessible_modules) {
    return enabled.some((m) => user.accessible_modules.includes(m));
  }
  if (userPermissions?.module_access && userPermissions.module_access.length > 0) {
    return enabled.some((m) => userPermissions.module_access.includes(m));
  }
  return true;
}

// ---------------------------------------------------------------------------
// Titre de page affiché dans l'en-tête : [motif, titre, section]
// Le premier motif qui correspond l'emporte : du plus précis au plus général.
// ---------------------------------------------------------------------------
const ID = '[^/]+';
const PAGE_TITLES = [
  ['^/dashboard$', 'Tableau de bord', null],

  ['^/healthcare/visits/new$', 'Nouvelle visite', 'Accueil & patients'],
  ['^/healthcare/visits', "Accueil et file d'attente", 'Accueil & patients'],
  ['^/healthcare/patients/new$', 'Nouveau patient', 'Accueil & patients'],
  [`^/healthcare/patients/${ID}/edit$`, 'Modifier le patient', 'Accueil & patients'],
  [`^/healthcare/patients/${ID}/privilege-card-usages$`, 'Carte privilège', 'Accueil & patients'],
  [`^/healthcare/patients/${ID}$`, 'Dossier patient', 'Accueil & patients'],
  ['^/healthcare/patients', 'Patients', 'Accueil & patients'],

  ['^/healthcare/consultations/new$', 'Nouvelle consultation', 'Soins'],
  [`^/healthcare/consultations/${ID}/edit$`, 'Consultation en cours', 'Soins'],
  [`^/healthcare/consultations/${ID}$`, 'Consultation', 'Soins'],
  ['^/healthcare/consultations', 'Consultations', 'Soins'],
  ['^/healthcare/hospitalizations/new$', 'Nouvelle admission', 'Soins'],
  [`^/healthcare/hospitalizations/${ID}/edit$`, 'Modifier le séjour', 'Soins'],
  [`^/healthcare/hospitalizations/${ID}$`, 'Séjour', 'Soins'],
  ['^/healthcare/hospitalizations', 'Hospitalisations', 'Soins'],
  ['^/healthcare/maternity/new$', 'Nouvelle grossesse', 'Soins'],
  [`^/healthcare/maternity/${ID}$`, 'Suivi de grossesse', 'Soins'],
  ['^/healthcare/maternity', 'Maternité', 'Soins'],
  ['^/healthcare/vaccination/catalog', 'Catalogue des vaccins', 'Soins'],
  ['^/healthcare/vaccination', 'Vaccination', 'Soins'],
  ['^/healthcare/medical-documents/new$', 'Nouveau document médical', 'Soins'],
  [`^/healthcare/medical-documents/${ID}/edit$`, 'Modifier le document', 'Soins'],
  ['^/healthcare/medical-documents', 'Documents médicaux', 'Soins'],

  ['^/healthcare/laboratory/new$', "Nouvelle demande d'analyses", 'Laboratoire'],
  ['^/healthcare/laboratory/orders', "Demandes d'analyses", 'Laboratoire'],
  ['^/healthcare/laboratory/catalog', 'Catalogue des examens', 'Laboratoire'],
  ['^/healthcare/laboratory/panels', 'Bilans', 'Laboratoire'],
  ['^/healthcare/laboratory/prescribers', 'Prescripteurs', 'Laboratoire'],
  ['^/healthcare/laboratory/subcontractors', 'Sous-traitance', 'Laboratoire'],
  ['^/healthcare/laboratory/opened-reagents', 'Réactifs et contrôle qualité', 'Laboratoire'],
  ['^/healthcare/laboratory/exam-stats', 'Statistiques des examens', 'Laboratoire'],
  ['^/healthcare/laboratory/audit-log', "Journal d'audit", 'Laboratoire'],
  [`^/healthcare/laboratory/${ID}/dispatch$`, 'Envoi en sous-traitance', 'Laboratoire'],
  [`^/healthcare/laboratory/${ID}$`, "Demande d'analyses", 'Laboratoire'],
  ['^/healthcare/laboratory$', 'Laboratoire', 'Plateau technique'],

  ['^/healthcare/imaging/new$', "Nouvel examen d'imagerie", 'Imagerie'],
  ['^/healthcare/imaging/orders', "Examens d'imagerie", 'Imagerie'],
  ['^/healthcare/imaging/catalog', 'Catalogue imagerie', 'Imagerie'],
  ['^/healthcare/imaging/subcontractors', 'Sous-traitance imagerie', 'Imagerie'],
  [`^/healthcare/imaging/${ID}$`, "Examen d'imagerie", 'Imagerie'],
  ['^/healthcare/imaging$', 'Imagerie', 'Plateau technique'],

  ['^/healthcare/pharmacy/dispense/new$', 'Nouvelle dispensation', 'Pharmacie'],
  [`^/healthcare/pharmacy/dispensing/${ID}$`, 'Dispensation', 'Pharmacie'],
  ['^/healthcare/pharmacy', 'Dispensations', 'Pharmacie'],
  ['^/products/new$', 'Nouveau produit', 'Pharmacie'],
  ['^/products/inventory', 'Inventaire', 'Pharmacie'],
  ['^/products/reception', 'Réception de stock', 'Pharmacie'],
  ['^/products/labels', 'Étiquettes', 'Pharmacie'],
  ['^/products/scan', 'Scanner un produit', 'Pharmacie'],
  [`^/products/${ID}/batches$`, 'Lots et péremptions', 'Pharmacie'],
  [`^/products/${ID}/edit$`, 'Modifier le produit', 'Pharmacie'],
  [`^/products/${ID}$`, 'Fiche produit', 'Pharmacie'],
  ['^/products$', 'Stock et lots', 'Pharmacie'],

  ['^/invoices/new$', 'Nouvelle facture', 'Gestion'],
  ['^/invoices/service-rates$', 'Tarifs des actes', 'Facturation'],
  [`^/invoices/${ID}/edit$`, 'Modifier la facture', 'Gestion'],
  [`^/invoices/${ID}$`, 'Facture', 'Gestion'],
  ['^/invoices', 'Facturation', 'Gestion'],
  ['^/clients/new$', 'Nouveau compte patient', 'Gestion'],
  [`^/clients/${ID}/edit$`, 'Modifier le compte patient', 'Gestion'],
  [`^/clients/${ID}$`, 'Compte patient', 'Gestion'],
  ['^/clients', 'Soldes patients', 'Gestion'],
  ['^/crm', 'Suivi patients', 'Gestion'],
  ['^/healthcare/analytics/revenue', "Chiffre d'affaires", 'Analyses'],
  ['^/healthcare/analytics/exam-status', 'Examens par statut', 'Analyses'],
  ['^/healthcare/analytics/exam-types', "Types d'examens", 'Analyses'],
  ['^/healthcare/analytics/prescribers', 'Prescripteurs', 'Analyses'],
  ['^/inventory/analytics', 'Analyse du stock', 'Analyses'],
  ['^/accounting/chart-of-accounts', 'Plan comptable', 'Comptabilité'],
  ['^/accounting/journals', 'Journaux', 'Comptabilité'],
  ['^/accounting/entries/new$', 'Nouvelle écriture', 'Comptabilité'],
  ['^/accounting/entries', 'Écritures', 'Comptabilité'],
  ['^/accounting/reports/trial-balance', 'Balance', 'Comptabilité'],
  ['^/accounting/reports/general-ledger', 'Grand livre', 'Comptabilité'],
  ['^/accounting/reports/income-statement', 'Compte de résultat', 'Comptabilité'],
  ['^/accounting/reports/balance-sheet', 'Bilan', 'Comptabilité'],
  ['^/accounting/reports/sig', 'Soldes intermédiaires de gestion', 'Comptabilité'],
  ['^/accounting', 'Comptabilité', 'Gestion'],
  ['^/suppliers/new$', 'Nouveau fournisseur', 'Gestion'],
  ['^/suppliers', 'Fournisseurs', 'Gestion'],
  ['^/purchase-orders/audit-log', "Journal d'audit des achats", 'Gestion'],
  ['^/purchase-orders/new$', 'Nouveau bon de commande', 'Gestion'],
  ['^/purchase-orders', 'Achats', 'Gestion'],

  ['^/settings/users', 'Utilisateurs et rôles', 'Paramètres'],
  ['^/settings/support-tickets', 'Support', 'Paramètres'],
  ['^/settings/import', 'Import de données', 'Paramètres'],
  ['^/settings/reports', 'Rapports hebdomadaires', 'Paramètres'],
  ['^/settings', 'Paramètres', null],
  ['^/admin/documents', 'Tarifs et catalogues PDF', 'Paramètres'],
  ['^/admin/coupons', 'Coupons de réduction', 'Paramètres'],
  ['^/support/my-tickets', 'Support', 'Paramètres'],
  ['^/support', 'Support', 'Paramètres'],
  ['^/help', 'Aide', null],
  ['^/ai-chat', 'Assistant IA', null],
  ['^/migration', 'Import de données', 'Paramètres'],
].map(([re, title, section]) => ({ re: new RegExp(re), title, section }));

// ---------------------------------------------------------------------------
// Icône illustrée du module courant (en-tête de page, cartes de module).
// Déduite de la navigation : l'entrée dont le chemin est le plus long préfixe gagne.
// ---------------------------------------------------------------------------
const EXTRA_ICONS = [
  ['/ai-chat', '/icon/ai-assistant.png'],
  ['/healthcare/analytics', '/icon/analysis.png'],
  ['/inventory/analytics', '/icon/analysis.png'],
  ['/settings/import', '/icon/migration.png'],
  ['/migration', '/icon/migration.png'],
  ['/settings/reports', '/icon/analysis.png'],
  ['/settings/support-tickets', '/icon/support.png'],
  ['/support', '/icon/support.png'],
  ['/integrations', '/icon/integration.png'],
];

let ICON_INDEX = null;
function buildIconIndex() {
  const idx = [];
  NAV_GROUPS.forEach((g) => g.items.forEach((item) => {
    if (!item.iconSrc) return;
    idx.push([item.path, item.iconSrc]);
    (item.matchPrefixes || []).forEach((pre) => idx.push([pre, item.iconSrc]));
    (item.children || []).forEach((c) => idx.push([c.path, item.iconSrc]));
  }));
  EXTRA_ICONS.forEach((e) => idx.push(e));
  // Le plus précis d'abord
  return idx.sort((a, b) => b[0].length - a[0].length);
}

/** Icône illustrée (public/icon) du module auquel appartient `pathname`, ou null. */
export function resolveModuleIcon(pathname) {
  if (!pathname) return null;
  if (!ICON_INDEX) ICON_INDEX = buildIconIndex();
  const hit = ICON_INDEX.find(([path]) => pathname === path || pathname.startsWith(`${path}/`) || pathname.startsWith(`${path}?`));
  return hit ? hit[1] : null;
}

export function resolvePageMeta(pathname) {
  const hit = PAGE_TITLES.find((p) => p.re.test(pathname));
  const iconSrc = resolveModuleIcon(pathname);
  return hit ? { title: hit.title, section: hit.section, iconSrc } : { title: 'Procura Santé', section: null, iconSrc };
}
