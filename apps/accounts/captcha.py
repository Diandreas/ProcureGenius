"""
Configuration du reCAPTCHA v2 du formulaire de contact public.

Règle : les deux clés (RECAPTCHA_SITE_KEY et RECAPTCHA_SECRET_KEY) sont
configurées ensemble, ou aucune. Le captcha n'est exigé que si les DEUX sont
présentes. Avec une seule clé, on n'exige pas de captcha (sinon, avec seulement
la clé secrète, le front ne pourrait jamais envoyer de jeton et tous les
messages seraient refusés) et on journalise un avertissement ; le check système
accounts.W001 le signale aussi au démarrage.
"""
from django.conf import settings

MESSAGE_CLES_INCOMPLETES = (
    "Captcha du formulaire de contact : configurez les deux clés ensemble "
    "(RECAPTCHA_SITE_KEY et RECAPTCHA_SECRET_KEY), ou aucune. Avec seulement "
    "la clé secrète, tous les messages seraient refusés."
)


def cles_recaptcha():
    """Retourne (cle_site, cle_secrete), chaînes éventuellement vides."""
    cle_site = (getattr(settings, 'RECAPTCHA_SITE_KEY', '') or '').strip()
    cle_secrete = (getattr(settings, 'RECAPTCHA_SECRET_KEY', '') or '').strip()
    return cle_site, cle_secrete


def captcha_actif():
    """Vrai seulement si les deux clés sont configurées."""
    cle_site, cle_secrete = cles_recaptcha()
    return bool(cle_site and cle_secrete)


def cles_incompletes():
    """Vrai si exactement une des deux clés est configurée."""
    cle_site, cle_secrete = cles_recaptcha()
    return bool(cle_site) != bool(cle_secrete)
