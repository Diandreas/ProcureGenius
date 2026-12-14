"""
Module configuration and access control for ProcureGenius
Defines available modules, profile types, and access helpers
"""

from django.utils.translation import gettext_lazy as _


# Module Constants
class Modules:
    """Available modules in the system"""
    DASHBOARD = 'dashboard'
    SUPPLIERS = 'suppliers'
    PURCHASE_ORDERS = 'purchase-orders'
    INVOICES = 'invoices'
    PRODUCTS = 'products'
    CLIENTS = 'clients'
    # E_SOURCING = 'e-sourcing'  # Removed
    # CONTRACTS = 'contracts'    # Removed
    ANALYTICS = 'analytics'
    
    # Healthcare modules
    PATIENTS = 'patients'
    CONSULTATIONS = 'consultations'
    LABORATORY = 'laboratory'
    IMAGING = 'imaging'
    MATERNITY = 'maternity'
    VACCINATION = 'vaccination'
    PHARMACY = 'pharmacy'
    CRM = 'crm'  # « Suivi patients » : provenance, campagnes, relances

    # Always available to admins (not controllable by profiles)
    AI_ASSISTANT = 'ai-assistant'
    INTEGRATIONS = 'integrations'
    DATA_MIGRATION = 'data-migration'


# Module Metadata
MODULE_METADATA = {
    Modules.DASHBOARD: {
        'name': _('Tableau de bord'),
        'description': _('Vue d\'ensemble et statistiques'),
        'icon': 'dashboard',
        'always_enabled': False,
    },
    Modules.SUPPLIERS: {
        'name': _('Fournisseurs'),
        'description': _('Gestion des fournisseurs'),
        'icon': 'business',
        'always_enabled': False,
    },
    Modules.PURCHASE_ORDERS: {
        'name': _('Bons de commande'),
        'description': _('Création et suivi des commandes'),
        'icon': 'shopping_cart',
        'always_enabled': False,
    },
    Modules.INVOICES: {
        'name': _('Factures'),
        'description': _('Gestion de la facturation'),
        'icon': 'receipt',
        'always_enabled': False,
    },
    Modules.PRODUCTS: {
        'name': _('Produits'),
        'description': _('Catalogue produits'),
        'icon': 'inventory',
        'always_enabled': False,
    },
    Modules.CLIENTS: {
        'name': _('Clients'),
        'description': _('Gestion des clients'),
        'icon': 'people',
        'always_enabled': False,
    },
    # Modules.E_SOURCING: {
    #     'name': _('E-Sourcing'),
    #     'description': _('Appels d\'offres et enchères'),
    #     'icon': 'gavel',
    #     'always_enabled': False,
    # },
    # Modules.CONTRACTS: {
    #     'name': _('Contrats'),
    #     'description': _('Gestion des contrats'),
    #     'icon': 'description',
    #     'always_enabled': False,
    # },
    Modules.ANALYTICS: {
        'name': _('Analytics'),
        'description': _('Rapports et analyses'),
        'icon': 'analytics',
        'always_enabled': False,
    },
    # Healthcare modules
    Modules.PATIENTS: {
        'name': _('Patients'),
        'description': _('Gestion des patients'),
        'icon': 'person',
        'always_enabled': False,
    },
    Modules.CONSULTATIONS: {
        'name': _('Consultations'),
        'description': _('Consultations médicales'),
        'icon': 'medical_services',
        'always_enabled': False,
    },
    Modules.LABORATORY: {
        'name': _('Laboratoire'),
        'description': _('Gestion LIMS'),
        'icon': 'science',
        'always_enabled': False,
    },
    Modules.IMAGING: {
        'name': _('Imagerie'),
        'description': _('Radiologie, échographie, scanner, IRM'),
        'icon': 'medical_information',
        'always_enabled': False,
    },
    Modules.MATERNITY: {
        'name': _('Maternité'),
        'description': _('Suivi prénatal, accouchement, nouveau-né, suivi post-natal'),
        'icon': 'pregnant_woman',
        'always_enabled': False,
    },
    Modules.VACCINATION: {
        'name': _('Vaccination'),
        'description': _('Catalogue de vaccins, historique patient et vaccination anténatale'),
        'icon': 'vaccines',
        'always_enabled': False,
    },
    Modules.PHARMACY: {
        'name': _('Pharmacie'),
        'description': _('Dispensation de médicaments'),
        'icon': 'local_pharmacy',
        'always_enabled': False,
    },
    Modules.CRM: {
        'name': _('Suivi patients'),
        'description': _('Provenance des patients, campagnes, porte-à-porte et relances'),
        'icon': 'groups',
        'always_enabled': False,
    },
}

# Admin-only modules (always available)
ADMIN_MODULES = [
    Modules.AI_ASSISTANT,
    Modules.INTEGRATIONS,
    Modules.DATA_MIGRATION,
]


# Profile Type Definitions
class ProfileTypes:
    """Subscription profile types"""
    FREE = 'free'
    BILLING = 'billing'
    PROCUREMENT = 'procurement'
    PROFESSIONAL = 'professional'
    STRATEGIC = 'strategic'
    ENTERPRISE = 'enterprise'
    HEALTHCARE = 'healthcare'  # New healthcare profile


# Profile to Module Mapping
PROFILE_MODULES = {
    ProfileTypes.FREE: [
        Modules.DASHBOARD,
        Modules.PRODUCTS,
        Modules.CLIENTS,
    ],
    ProfileTypes.BILLING: [
        Modules.DASHBOARD,
        Modules.INVOICES,
        Modules.CLIENTS,
        Modules.PRODUCTS,
    ],
    ProfileTypes.PROCUREMENT: [
        Modules.DASHBOARD,
        Modules.SUPPLIERS,
        Modules.PURCHASE_ORDERS,
        Modules.PRODUCTS,
    ],
    ProfileTypes.PROFESSIONAL: [
        Modules.DASHBOARD,
        Modules.SUPPLIERS,
        Modules.PURCHASE_ORDERS,
        Modules.INVOICES,
        Modules.PRODUCTS,
        Modules.CLIENTS,
    ],
    ProfileTypes.STRATEGIC: [
        Modules.DASHBOARD,
        Modules.SUPPLIERS,
        Modules.PURCHASE_ORDERS,
        Modules.PRODUCTS,
        # Modules.E_SOURCING,
        # Modules.CONTRACTS,
        Modules.ANALYTICS,
    ],
    ProfileTypes.ENTERPRISE: [
        Modules.DASHBOARD,
        Modules.SUPPLIERS,
        Modules.PURCHASE_ORDERS,
        Modules.INVOICES,
        Modules.PRODUCTS,
        Modules.CLIENTS,
        # Modules.E_SOURCING,
        # Modules.CONTRACTS,
        Modules.ANALYTICS,
    ],
    ProfileTypes.HEALTHCARE: [
        Modules.DASHBOARD,
        Modules.PATIENTS,
        Modules.CLIENTS,  # Nécessaire pour la facturation des patients
        Modules.CONSULTATIONS,
        Modules.LABORATORY,
        Modules.IMAGING,
        Modules.MATERNITY,
        Modules.VACCINATION,
        Modules.PHARMACY,
        Modules.PRODUCTS,
        Modules.INVOICES,
        Modules.ANALYTICS,
    ],
}

# Profile Metadata
PROFILE_METADATA = {
    ProfileTypes.FREE: {
        'name': _('Gratuit'),
        'description': _('Pour démarrer - Gestion basique'),
        'features': [
            _('Catalogue produits'),
            _('Gestion clients'),
            _('Tableau de bord'),
        ],
    },
    ProfileTypes.BILLING: {
        'name': _('Facturation'),
        'description': _('Focalisé sur la facturation'),
        'features': [
            _('Gestion des factures'),
            _('Clients et produits'),
            _('Rapports financiers'),
        ],
    },
    ProfileTypes.PROCUREMENT: {
        'name': _('Achats'),
        'description': _('Gestion des achats'),
        'features': [
            _('Fournisseurs'),
            _('Bons de commande'),
            _('Catalogue produits'),
        ],
    },
    ProfileTypes.PROFESSIONAL: {
        'name': _('Professionnel'),
        'description': _('Opérations complètes'),
        'features': [
            _('Tous les modules opérationnels'),
            _('Achats et facturation'),
            _('Gestion complète'),
        ],
    },
    ProfileTypes.STRATEGIC: {
        'name': _('Stratégique'),
        'description': _('Sourcing stratégique'),
        'features': [
            # _('E-Sourcing avancé'),
            # _('Gestion des contrats'),
            _('Analytics et rapports'),
        ],
    },
    ProfileTypes.ENTERPRISE: {
        'name': _('Entreprise'),
        'description': _('Plateforme complète'),
        'features': [
            _('Tous les modules'),
            _('Fonctionnalités avancées'),
            _('Support prioritaire'),
        ],
    },
    ProfileTypes.HEALTHCARE: {
        'name': _('Santé'),
        'description': _('Solution LIMS + HMS + Pharmacie'),
        'features': [
            _('Gestion des patients'),
            _('Laboratoire (LIMS)'),
            _('Pharmacie'),
            _('Consultations médicales'),
            _('Facturation patients'),
        ],
    },
}


# Module Dependencies (if module A requires module B to be enabled)
MODULE_DEPENDENCIES = {
    Modules.PURCHASE_ORDERS: [Modules.SUPPLIERS],
    Modules.CRM: [Modules.PATIENTS],
    # Modules.E_SOURCING: [Modules.SUPPLIERS],
    # Modules.CONTRACTS: [Modules.SUPPLIERS],
}


# Modules proposés par défaut pour chaque rôle (point de départ, modifiable
# utilisateur par utilisateur dans Paramètres > Utilisateurs et rôles).
# Sert à la création d'un compte (signals) et au jeu de démonstration.
_CLINIQUE = [Modules.DASHBOARD, 'visits', Modules.PATIENTS]
ROLE_DEFAULT_MODULES = {
    'admin': None,  # None = tous les modules de l'organisation
    'manager': None,
    'buyer': [Modules.DASHBOARD, Modules.SUPPLIERS, Modules.PURCHASE_ORDERS, Modules.PRODUCTS],
    'accountant': [Modules.DASHBOARD, Modules.PATIENTS, Modules.INVOICES, Modules.CLIENTS,
                   Modules.ANALYTICS],
    'viewer': [Modules.DASHBOARD],
    'doctor': _CLINIQUE + [Modules.CONSULTATIONS, Modules.LABORATORY, Modules.IMAGING,
                           Modules.MATERNITY, Modules.VACCINATION],
    'nurse': _CLINIQUE + [Modules.CONSULTATIONS, Modules.MATERNITY, Modules.VACCINATION,
                          Modules.LABORATORY],
    'lab_tech': [Modules.DASHBOARD, Modules.PATIENTS, Modules.LABORATORY],
    'biologist': [Modules.DASHBOARD, Modules.PATIENTS, Modules.LABORATORY, Modules.IMAGING],
    'pharmacist': [Modules.DASHBOARD, Modules.PATIENTS, Modules.PHARMACY, Modules.PRODUCTS],
    'receptionist': _CLINIQUE + [Modules.INVOICES, Modules.CLIENTS, Modules.CRM],
}


def get_default_modules_for_role(role, organization=None):
    """Modules par défaut d'un rôle, limités aux modules actifs de l'organisation."""
    org_modules = organization.get_available_modules() if organization else None
    modules = ROLE_DEFAULT_MODULES.get(role, [Modules.DASHBOARD])
    if modules is None:
        return list(org_modules or get_all_controllable_modules())
    if org_modules:
        modules = [m for m in modules if m in org_modules]
    return list(modules)


def get_modules_for_profile(profile_type):
    """Get list of modules available for a profile type"""
    return PROFILE_MODULES.get(profile_type, [Modules.DASHBOARD])


def get_all_controllable_modules():
    """Get all modules that can be controlled by profiles"""
    return [module for module in MODULE_METADATA.keys()]


def get_module_metadata(module_code):
    """Get metadata for a specific module"""
    return MODULE_METADATA.get(module_code, {})


def validate_module_dependencies(enabled_modules):
    """
    Validate that all dependencies are met for enabled modules
    Returns tuple (is_valid, missing_dependencies)
    """
    missing = []
    for module in enabled_modules:
        if module in MODULE_DEPENDENCIES:
            required = MODULE_DEPENDENCIES[module]
            for req in required:
                if req not in enabled_modules:
                    missing.append({
                        'module': module,
                        'requires': req,
                    })
    
    return len(missing) == 0, missing


def get_user_accessible_modules(user):
    """
    Get modules accessible to a user based on:
    1. Organization's enabled modules
    2. User's individual module access (from permissions)
    3. User's role
    """
    if not user or not user.is_authenticated:
        return []
    
    # Superusers get everything
    if user.is_superuser:
        return get_all_controllable_modules() + ADMIN_MODULES
    
    # Start with organization's modules
    if user.organization:
        org_modules = user.organization.enabled_modules or []
    else:
        org_modules = [Modules.DASHBOARD]
    
    # Filter by user's individual permissions
    try:
        user_permissions = user.permissions
        user_modules = user_permissions.module_access or []

        # Si l'utilisateur n'a pas de restrictions individuelles (liste vide),
        # utiliser tous les modules de l'organisation
        if not user_modules:
            accessible = org_modules
        else:
            # Sinon, faire l'intersection (restriction)
            accessible = list(set(org_modules) & set(user_modules))
    except:
        # If no permissions set, use org modules
        accessible = org_modules
    
    # Admins get admin modules
    if user.role == 'admin':
        accessible.extend(ADMIN_MODULES)
    
    # Always include dashboard
    # if Modules.DASHBOARD not in accessible:
    #     accessible.append(Modules.DASHBOARD)
    
    return list(set(accessible))


def user_has_module_access(user, module_code):
    """Check if user has access to a specific module"""
    accessible_modules = get_user_accessible_modules(user)
    return module_code in accessible_modules




# ---------------------------------------------------------------------------
# Permissions fines : ce qu'un utilisateur peut FAIRE dans chaque module.
#
# Les roles (admin, nurse, receptionist...) restent utiles comme point de
# depart, mais ils ne definissent plus les droits : on choisit explicitement,
# module par module, les actions autorisees. Stocke dans
# UserPermissions.module_permissions sous la forme
#   {"laboratory": ["view", "create", "validate"], "patients": ["view"]}
# ---------------------------------------------------------------------------

ACTION_LABELS = {
    'view': 'Consulter',
    'create': 'Créer',
    'edit': 'Modifier',
    'delete': 'Supprimer',
    'validate': 'Valider',
    'collect': 'Prélever',
    'dispense': 'Dispenser',
    'approve': 'Approuver',
    'payment': 'Encaisser',
    'cancel': 'Annuler',
    'adjust_stock': 'Ajuster le stock',
    'export': 'Exporter',
    'amounts': 'Voir les montants',
}

MODULE_ACTIONS = {
    Modules.DASHBOARD: ['view'],
    Modules.PATIENTS: ['view', 'create', 'edit', 'delete', 'export'],
    Modules.CONSULTATIONS: ['view', 'create', 'edit', 'delete'],
    Modules.LABORATORY: ['view', 'create', 'edit', 'delete', 'collect', 'validate'],
    Modules.IMAGING: ['view', 'create', 'edit', 'delete', 'validate'],
    Modules.PHARMACY: ['view', 'create', 'edit', 'dispense', 'adjust_stock'],
    Modules.MATERNITY: ['view', 'create', 'edit', 'delete'],
    Modules.CRM: ['view', 'create', 'edit', 'export', 'amounts'],
    Modules.VACCINATION: ['view', 'create', 'edit', 'delete'],
    # 'visits' est utilise comme identifiant de module (il figure bien dans
    # enabled_modules) mais n'a pas de constante dans Modules : on le cite en clair.
    'visits': ['view', 'create', 'edit', 'delete'],
    Modules.INVOICES: ['view', 'create', 'edit', 'delete', 'payment', 'cancel', 'export'],
    Modules.PRODUCTS: ['view', 'create', 'edit', 'delete', 'adjust_stock', 'export'],
    Modules.CLIENTS: ['view', 'create', 'edit', 'delete', 'export'],
    Modules.SUPPLIERS: ['view', 'create', 'edit', 'delete'],
    Modules.PURCHASE_ORDERS: ['view', 'create', 'edit', 'delete', 'approve'],
    Modules.ANALYTICS: ['view', 'export'],
}


def get_module_actions(module_code):
    """Actions disponibles pour un module (au minimum : consulter)."""
    return MODULE_ACTIONS.get(module_code, ['view'])


def get_permission_catalog(organization=None):
    """
    Catalogue des permissions proposables, limite aux modules reellement
    actifs pour l'organisation. Sert a construire l'interface : le frontend
    et le backend partagent ainsi la meme source de verite.
    """
    codes = list(MODULE_ACTIONS.keys())
    if organization is not None:
        actifs = set(organization.get_available_modules() or [])
        codes = [c for c in codes if c in actifs]

    # Certains identifiants de module n'ont pas d'entree dans MODULE_METADATA
    # (ex: 'visits') : sans libellé de repli, l'interface affichait l'identifiant brut.
    LIBELLES_DE_REPLI = {'visits': 'Visites', 'analytics': 'Analyses'}

    catalogue = []
    for code in codes:
        meta = MODULE_METADATA.get(code, {})
        catalogue.append({
            'module': code,
            'name': str(meta.get('name') or LIBELLES_DE_REPLI.get(code, code)),
            'category': meta.get('category', 'other'),
            'actions': [
                {'value': a, 'label': ACTION_LABELS.get(a, a)}
                for a in get_module_actions(code)
            ],
        })
    return catalogue


def user_can(user, module_code, action):
    """
    Verifie une action precise dans un module.

    Retrocompatibilite : un utilisateur qui n'a pas encore de permissions fines
    (module_permissions vide) mais qui a acces au module garde tous les droits
    dessus — sinon la mise en place des permissions fines retirerait d'un coup
    des droits a tout le monde en production.
    """
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    if not user_has_module_access(user, module_code):
        return False

    perms = getattr(user, 'permissions', None)
    fines = getattr(perms, 'module_permissions', None) if perms else None
    if not fines:
        return True
    actions = fines.get(module_code)
    if actions is None:
        return True
    return action in actions
