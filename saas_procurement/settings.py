"""
Django settings for saas_procurement project.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables
load_dotenv()

# SECURITY WARNING: don't run with debug turned on in production!
# Défaut sûr : False. En dev, mettre DEBUG=True dans le .env.
DEBUG = os.getenv('DEBUG', 'False').lower() == 'true'

# SECURITY WARNING: keep the secret key used in production secret!
# En production (DEBUG=False), la clé DOIT venir de l'environnement — pas de
# fallback en dur (qui rendrait signatures de session/tokens prévisibles).
SECRET_KEY = os.getenv('SECRET_KEY')
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'django-insecure-dev-only-change-me'
    else:
        from django.core.exceptions import ImproperlyConfigured
        raise ImproperlyConfigured(
            "SECRET_KEY manquant : définissez-le dans le .env pour la production."
        )

# ALLOWED_HOSTS depuis l'environnement (liste séparée par des virgules).
# Défaut prod restreint au domaine + accès local (health checks internes).
ALLOWED_HOSTS = [h.strip() for h in os.getenv('ALLOWED_HOSTS', '').split(',') if h.strip()] or (
    ['localhost', '127.0.0.1'] if DEBUG
    else ['procura.mirlab.cloud', '127.0.0.1', 'localhost']
)

# Mistral AI Configuration
MISTRAL_API_KEY = os.getenv('MISTRAL_API_KEY', '')
MISTRAL_MODEL = os.getenv('MISTRAL_MODEL', 'mistral-large-latest')

# Web Push Notifications (VAPID)
VAPID_PUBLIC_KEY = os.getenv('VAPID_PUBLIC_KEY', '')
VAPID_PRIVATE_KEY = os.getenv('VAPID_PRIVATE_KEY', '')
VAPID_CLAIMS_EMAIL = os.getenv('VAPID_CLAIMS_EMAIL', 'admin@procura.app')

# Note: Tenant support désactivé pour SQLite en développement
# DATABASE_ROUTERS = (
#     'django_tenants.routers.TenantSyncRouter',
# )

# Application definition
TENANT_APPS = [
    # Tenant-specific apps
    'apps.purchase_orders',
    'apps.invoicing',
    'apps.suppliers',
    'apps.analytics',
    'apps.ai_assistant',
    'apps.integrations',
    'apps.core',
    'apps.e_sourcing',
    'apps.contracts',
    'apps.data_migration',
    'apps.reports',
    'apps.accounting',
]

SHARED_APPS = [
    # Django core apps
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django.contrib.sites',  # Requis pour django-allauth

    # Third party apps
    'rest_framework',
    'rest_framework.authtoken',
    'corsheaders',
    'django_filters',
    'crispy_forms',
    'crispy_bootstrap5',

    # Authentication avec Google OAuth
    'allauth',
    'allauth.account',
    'allauth.socialaccount',
    'allauth.socialaccount.providers.google',

    # 'import_export',
    # 'channels',
    # 'django_celery_beat',
    # 'django_celery_results',

    # Local shared apps
    'apps.accounts',
    'apps.subscriptions',  # Système d'abonnement (Free, Standard, Premium)
]

INSTALLED_APPS = list(SHARED_APPS) + [app for app in TENANT_APPS if app not in SHARED_APPS]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    # 'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.locale.LocaleMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'allauth.account.middleware.AccountMiddleware',  # Requis pour django-allauth
]

ROOT_URLCONF = 'saas_procurement.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
                'django.template.context_processors.i18n',
            ],
        },
    },
]

WSGI_APPLICATION = 'saas_procurement.wsgi.application'
ASGI_APPLICATION = 'saas_procurement.asgi.application'

# Database
# Si DATABASE_URL est défini (ex. PostgreSQL en production), on l'utilise.
# Sinon on retombe sur SQLite (dev/local) — rétro-compatible.
DATABASE_URL = os.getenv('DATABASE_URL', '').strip()
if DATABASE_URL:
    import dj_database_url
    DATABASES = {
        'default': dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=600,
            conn_health_checks=True,
        )
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
            # timeout : évite les « database is locked » sous accès concurrent
            # (notamment les handlers IA asynchrones qui écrivent via sync_to_async).
            'OPTIONS': {
                'timeout': 30,
            },
        }
    }

# Tenant configuration
TENANT_MODEL = "accounts.Tenant"
TENANT_DOMAIN_MODEL = "accounts.Domain"

# Redis configuration for Channels and Celery
REDIS_URL = os.getenv('REDIS_URL', 'redis://localhost:6379')

# Cache partagé Redis (indispensable au throttling DRF : sinon chaque worker
# gunicorn a son propre compteur LocMem et la limite est multipliée par le
# nombre de workers). Sert aussi au circuit breaker IA et à l'idempotence des
# webhooks Stripe. En dev sans Redis, on retombe sur LocMem.
if os.getenv('DISABLE_REDIS_CACHE', '').lower() == 'true':
    CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.redis.RedisCache',
            'LOCATION': REDIS_URL,
        }
    }

CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',
        'CONFIG': {
            "hosts": [REDIS_URL],
        },
    },
}

# Celery configuration
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = 'Africa/Douala'  # même fuseau que TIME_ZONE

# Celery Beat — tâches périodiques push notifications
from celery.schedules import crontab  # noqa: E402

CELERY_BEAT_SCHEDULE = {
    # Vérifications quotidiennes à 9h (heure de Toronto)
    'daily-push-checks': {
        'task': 'ai_assistant.daily_push_checks',
        'schedule': crontab(hour=9, minute=0),
    },
    # Résumé hebdo chaque lundi à 8h
    'weekly-push-summary': {
        'task': 'ai_assistant.weekly_push_summary',
        'schedule': crontab(hour=8, minute=0, day_of_week='monday'),
    },
    # Nettoyage hebdo des vieilles conversations IA (dimanche 3h)
    'cleanup-old-conversations': {
        'task': 'ai_assistant.cleanup_old_conversations',
        'schedule': crontab(hour=3, minute=0, day_of_week='sunday'),
    },
    # Moteur de notifications adaptatif (remplace toutes les tâches retention fixes)
    # Tourne chaque matin à 9h — analyse le profil réel de chaque utilisateur
    'smart-notifications': {
        'task': 'ai_assistant.smart_notifications',
        'schedule': crontab(hour=9, minute=30),
    },
    # Nettoyage des logs de notifications > 30 jours (dimanche 4h)
    'cleanup-notification-logs': {
        'task': 'ai_assistant.cleanup_notification_logs',
        'schedule': crontab(hour=4, minute=0, day_of_week='sunday'),
    },
}

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Custom user model
AUTH_USER_MODEL = 'accounts.CustomUser'

# Internationalization
LANGUAGE_CODE = 'fr'
TIME_ZONE = 'Africa/Douala'
USE_I18N = True
USE_TZ = True

LANGUAGES = [
    ('fr', 'Français'),
    ('en', 'English'),
    ('de', 'Deutsch'),
]

LOCALE_PATHS = [
    BASE_DIR / 'locale',
]

# Static files (CSS, JavaScript, Images)
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_DIRS = [
    BASE_DIR / 'static',
]

# Media files
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# Default primary key field type
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Django REST Framework
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 25,
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'ai_user': '100/hour',
        'ai_org': '500/hour',
        'ai_burst': '10/minute',
        # Anti brute-force sur les endpoints d'authentification publics.
        'auth_login': '10/minute',
        'auth_register': '10/hour',
        'auth_password': '5/hour',
        'contact': '5/hour',
    },
    # Derrière nginx, REMOTE_ADDR = 127.0.0.1 pour toutes les requêtes : sans
    # cela, AnonRateThrottle regrouperait TOUS les utilisateurs sur un seul
    # compteur. NUM_PROXIES=1 fait utiliser à DRF le dernier X-Forwarded-For
    # (posé par nginx) comme identité du client.
    'NUM_PROXIES': 1,
}

# CORS settings
CORS_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",  # Vite dev server
    "http://127.0.0.1:5173",
    "https://procura.mirhosty.com",
    "https://procura.mirlab.cloud",  # Front web en production
    # --- App mobile native (Capacitor) ---
    # Android sert la webview depuis https://localhost (androidScheme: 'https')
    "https://localhost",
    # iOS sert la webview depuis capacitor://localhost
    "capacitor://localhost",
]

CORS_ALLOW_CREDENTIALS = True

CORS_ALLOW_METHODS = [
    'DELETE',
    'GET',
    'OPTIONS',
    'PATCH',
    'POST',
    'PUT',
]

CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
    'idempotency-key',
]

# Crispy Forms
CRISPY_ALLOWED_TEMPLATE_PACKS = "bootstrap5"
CRISPY_TEMPLATE_PACK = "bootstrap5"

# Authentication configuration (allauth désactivé)
AUTHENTICATION_BACKENDS = [
    'django.contrib.auth.backends.ModelBackend',
]

LOGIN_URL = '/admin/login/'
LOGIN_REDIRECT_URL = '/'
LOGOUT_REDIRECT_URL = '/'

# Frontend URL (for email links — MUST be set in production via FRONTEND_URL env var)
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:3000')
if FRONTEND_URL == 'http://localhost:3000' and not os.getenv('DEBUG', 'True').lower() in ('1', 'true', 'yes'):
    import warnings
    warnings.warn(
        "FRONTEND_URL is not set! Email invitation links will point to localhost:3000. "
        "Set the FRONTEND_URL environment variable to your production URL.",
        stacklevel=2,
    )

# Email configuration
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = os.getenv('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(os.getenv('EMAIL_PORT', '587'))
EMAIL_USE_TLS = True
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD', '')
DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL', 'noreply@procura.mirlab.cloud')
# Boîte qui reçoit les messages du formulaire de contact et les demandes (suppression de compte…)
CONTACT_EMAIL = os.getenv('CONTACT_EMAIL', 'procura.mirlab@gmail.com')

# reCAPTCHA v2 du formulaire de contact public.
# Les DEUX clés doivent être configurées ensemble, ou aucune : le captcha n'est
# exigé que si les deux sont présentes (voir apps/accounts/captcha.py et le
# check système accounts.W001). La clé de site est servie au front par
# GET /api/v1/contact/config/ (source unique de vérité).
RECAPTCHA_SECRET_KEY = os.getenv('RECAPTCHA_SECRET_KEY', '')


def _lire_cle_env_frontend(nom):
    """Lit simplement une variable dans frontend/.env (si présent), sans dépendance."""
    chemin = BASE_DIR / 'frontend' / '.env'
    try:
        with open(chemin, encoding='utf-8') as fichier:
            for ligne in fichier:
                ligne = ligne.strip()
                if not ligne or ligne.startswith('#') or '=' not in ligne:
                    continue
                cle, valeur = ligne.split('=', 1)
                if cle.strip().removeprefix('export ').strip() == nom:
                    return valeur.strip().strip('"').strip("'")
    except OSError:
        pass
    return ''


# Repli (compatibilité) : si RECAPTCHA_SITE_KEY manque côté backend, on reprend
# la clé de site du front (VITE_RECAPTCHA_SITE_KEY, variable d'environnement
# puis frontend/.env) pour continuer d'exiger le captcha.
RECAPTCHA_SITE_KEY = (
    os.getenv('RECAPTCHA_SITE_KEY', '')
    or os.getenv('VITE_RECAPTCHA_SITE_KEY', '')
    or _lire_cle_env_frontend('VITE_RECAPTCHA_SITE_KEY')
)

# Mistral AI configuration
MISTRAL_API_KEY = os.getenv('MISTRAL_API_KEY', '')

# Google Cloud Speech-to-Text configuration
GOOGLE_CLOUD_PROJECT = os.getenv('GOOGLE_CLOUD_PROJECT', '')
GOOGLE_APPLICATION_CREDENTIALS = os.getenv(
    'GOOGLE_APPLICATION_CREDENTIALS',
    str(BASE_DIR / 'google_credentials' / 'service-account.json')
)

# Configuration pour Google Speech-to-Text
GOOGLE_SPEECH_CONFIG = {
    'language_code': 'fr-FR',  # Code de langue par défaut (français)
    'alternative_language_codes': ['en-US', 'en-CA'],  # Langues alternatives
    'sample_rate_hertz': 48000,  # Taux d'échantillonnage
    'enable_automatic_punctuation': True,  # Ponctuation automatique
    'model': 'default',  # Modèle de reconnaissance ('default', 'latest_long', 'latest_short')
    'use_enhanced': True,  # Utiliser le modèle amélioré si disponible
}

# PayPal configuration
PAYPAL_CLIENT_ID = os.getenv('PAYPAL_CLIENT_ID', '')
PAYPAL_CLIENT_SECRET = os.getenv('PAYPAL_CLIENT_SECRET', '')
PAYPAL_MODE = os.getenv('PAYPAL_MODE', 'sandbox')  # 'sandbox' or 'live'

# Stripe configuration (abonnements). Laisser vide en local désactive le paiement.
STRIPE_SECRET_KEY = os.getenv('STRIPE_SECRET_KEY', '')
STRIPE_PUBLISHABLE_KEY = os.getenv('STRIPE_PUBLISHABLE_KEY', '')
STRIPE_WEBHOOK_SECRET = os.getenv('STRIPE_WEBHOOK_SECRET', '')

# Mobile Money (Orange Money / MTN MoMo, XAF) via Fapshi. Clés du service
# Fapshi (dashboard.fapshi.com) : uniquement dans le .env du serveur, jamais
# dans le front. Sans FAPSHI_API_USER/FAPSHI_API_KEY, l'option est masquée.
FAPSHI_API_USER = os.getenv('FAPSHI_API_USER', '')
FAPSHI_API_KEY = os.getenv('FAPSHI_API_KEY', '')
# 'sandbox' (https://sandbox.fapshi.com, sans argent réel) ou 'live' (https://live.fapshi.com).
FAPSHI_ENV = os.getenv('FAPSHI_ENV', 'sandbox').strip().lower()
# Secret de webhook défini sur le service Fapshi : envoyé tel quel dans l'en-tête x-wh-secret.
FAPSHI_WEBHOOK_SECRET = os.getenv('FAPSHI_WEBHOOK_SECRET', '')
# Jours d'accès conservés après la fin d'une période payée par Mobile Money
# (pas de prélèvement automatique) avant le retour au plan gratuit.
FAPSHI_GRACE_DAYS = int(os.getenv('FAPSHI_GRACE_DAYS', '3'))
# Jours pendant lesquels un abonnement en retard de paiement (past_due) reste utilisable.
PAST_DUE_GRACE_DAYS = int(os.getenv('PAST_DUE_GRACE_DAYS', '7'))

# Durée de l'essai gratuit (sans carte bancaire) offert à l'inscription, en jours.
TRIAL_PERIOD_DAYS = int(os.getenv('TRIAL_PERIOD_DAYS', '30'))
# Plan dont les fonctionnalités sont débloquées pendant l'essai gratuit.
TRIAL_PLAN_CODE = os.getenv('TRIAL_PLAN_CODE', 'pro')

# Logging
# FileHandler ne crée pas son dossier parent : sur un checkout frais (logs/
# est gitignoré), la config plantait avec "Unable to configure handler
# 'file'". On le crée si besoin avant que LOGGING ne soit appliqué.
(BASE_DIR / 'logs').mkdir(parents=True, exist_ok=True)

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {
        'file': {
            'level': 'INFO',
            'class': 'logging.FileHandler',
            'filename': BASE_DIR / 'logs' / 'django.log',
        },
        'console': {
            'level': 'INFO',
            'class': 'logging.StreamHandler',
        },
    },
    'loggers': {
        'django': {
            'handlers': ['file', 'console'],
            'level': 'INFO',
            'propagate': True,
        },
        'apps': {
            'handlers': ['file', 'console'],
            'level': 'INFO',
            'propagate': True,
        },
    },
}

# Limites d'upload (garde-fou anti-DoS ; nginx a aussi client_max_body_size).
# 10 Mo en mémoire avant écriture disque ; les gros PDF/imports passent par du
# streaming côté handlers. Ajuster si des imports légitimes dépassent.
DATA_UPLOAD_MAX_MEMORY_SIZE = int(os.getenv('DATA_UPLOAD_MAX_MEMORY_SIZE', 10 * 1024 * 1024))
FILE_UPLOAD_MAX_MEMORY_SIZE = int(os.getenv('FILE_UPLOAD_MAX_MEMORY_SIZE', 10 * 1024 * 1024))

# Borne les envois SMTP synchrones (évite de bloquer un worker sur un SMTP lent).
EMAIL_TIMEOUT = int(os.getenv('EMAIL_TIMEOUT', 10))

# Security settings for production
if not DEBUG:
    SECURE_SSL_REDIRECT = True
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_BROWSER_XSS_FILTER = True
    X_FRAME_OPTIONS = 'DENY'
    # Cookies transmis uniquement en HTTPS (le front utilise TokenAuth, mais
    # l'admin Django et les sessions allauth reposent sur ces cookies).
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SESSION_COOKIE_HTTPONLY = True
    # Origines de confiance pour le CSRF (admin/allauth via HTTPS).
    CSRF_TRUSTED_ORIGINS = [
        o.strip() for o in os.getenv(
            'CSRF_TRUSTED_ORIGINS', 'https://procura.mirlab.cloud'
        ).split(',') if o.strip()
    ]

# ============================================================
# DJANGO-ALLAUTH CONFIGURATION
# ============================================================

# Authentication backends
AUTHENTICATION_BACKENDS = [
    # Django ModelBackend (email/password classique)
    'django.contrib.auth.backends.ModelBackend',
    # django-allauth backend (Google OAuth)
    'allauth.account.auth_backends.AuthenticationBackend',
]

# Site ID pour django.contrib.sites
SITE_ID = 1

# Configuration allauth générale
ACCOUNT_AUTHENTICATION_METHOD = 'email'  # Utiliser email au lieu de username
ACCOUNT_EMAIL_REQUIRED = True
ACCOUNT_USERNAME_REQUIRED = False
ACCOUNT_EMAIL_VERIFICATION = 'mandatory'  # Confirmation email obligatoire
ACCOUNT_EMAIL_CONFIRMATION_EXPIRE_DAYS = 3
ACCOUNT_LOGIN_ATTEMPTS_LIMIT = 5
ACCOUNT_LOGIN_ATTEMPTS_TIMEOUT = 300  # 5 minutes

# Redirection après login/logout
LOGIN_REDIRECT_URL = '/dashboard'
ACCOUNT_LOGOUT_REDIRECT_URL = '/login'
ACCOUNT_LOGOUT_ON_GET = False

# Configuration signup
ACCOUNT_SIGNUP_EMAIL_ENTER_TWICE = False
ACCOUNT_SIGNUP_PASSWORD_ENTER_TWICE = True
SOCIALACCOUNT_AUTO_SIGNUP = True  # Auto-signup pour Google OAuth

# Templates emails
ACCOUNT_EMAIL_SUBJECT_PREFIX = '[Procura] '

# Configuration Google OAuth
SOCIALACCOUNT_PROVIDERS = {
    'google': {
        'SCOPE': [
            'profile',
            'email',
        ],
        'AUTH_PARAMS': {
            'access_type': 'online',
        },
        'APP': {
            'client_id': os.getenv('GOOGLE_OAUTH_CLIENT_ID', ''),
            'secret': os.getenv('GOOGLE_OAUTH_CLIENT_SECRET', ''),
            'key': ''
        }
    }
}

# Adapter personnalisé pour gérer la création de UserPreferences et Organization
SOCIALACCOUNT_ADAPTER = 'apps.accounts.adapters.CustomSocialAccountAdapter'
ACCOUNT_ADAPTER = 'apps.accounts.adapters.CustomAccountAdapter'

# ============================================================
# VERSION (SHA git, écrit par le script de déploiement) — sert au healthcheck
# ============================================================
try:
    with open(BASE_DIR / 'version.txt', encoding='utf-8') as _vf:
        GIT_SHA = _vf.read().strip()
except OSError:
    GIT_SHA = ''

# ============================================================
# SENTRY (monitoring d'erreurs) — activé UNIQUEMENT si SENTRY_DSN est défini.
# Zéro effet en dev/tests (pas de DSN) ; free tier suffisant pour un solo dev.
# ============================================================
SENTRY_DSN = os.getenv('SENTRY_DSN', '')
if SENTRY_DSN:
    try:
        import sentry_sdk
        from sentry_sdk.integrations.django import DjangoIntegration
        sentry_sdk.init(
            dsn=SENTRY_DSN,
            integrations=[DjangoIntegration()],
            environment=os.getenv('SENTRY_ENVIRONMENT', 'production'),
            release=GIT_SHA or None,
            traces_sample_rate=float(os.getenv('SENTRY_TRACES_SAMPLE_RATE', '0.05')),
            send_default_pii=False,
        )
    except Exception as _exc:  # ne jamais casser le démarrage à cause du monitoring
        import logging
        logging.getLogger(__name__).warning("Sentry non initialisé : %s", _exc)