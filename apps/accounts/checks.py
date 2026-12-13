"""Checks système de l'app accounts."""
from django.core.checks import Warning, register

from .captcha import MESSAGE_CLES_INCOMPLETES, cles_incompletes


@register()
def verifier_cles_recaptcha(app_configs, **kwargs):
    if cles_incompletes():
        return [Warning(MESSAGE_CLES_INCOMPLETES, id='accounts.W001')]
    return []
