"""Tests du captcha du formulaire de contact.

Règle : les deux clés reCAPTCHA (site + secrète) sont configurées ensemble, ou
aucune. Le captcha n'est exigé que si les deux sont présentes ; avec une seule
clé, les messages sont acceptés (avertissement journalisé + check accounts.W001)
au lieu d'être tous refusés.
"""
from unittest import mock

from django.core import mail
from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.checks import verifier_cles_recaptcha

URL_CONTACT = '/api/v1/contact/'
URL_CONFIG = '/api/v1/contact/config/'
MESSAGE = {
    'name': 'Jean Test',
    'email': 'jean@example.com',
    'subject': 'Bonjour',
    'message': 'Un message de test.',
}

AUCUNE = {'RECAPTCHA_SITE_KEY': '', 'RECAPTCHA_SECRET_KEY': ''}
SECRETE_SEULE = {'RECAPTCHA_SITE_KEY': '', 'RECAPTCHA_SECRET_KEY': 'secret'}
SITE_SEULE = {'RECAPTCHA_SITE_KEY': 'site', 'RECAPTCHA_SECRET_KEY': ''}
LES_DEUX = {'RECAPTCHA_SITE_KEY': 'site', 'RECAPTCHA_SECRET_KEY': 'secret'}
GOOGLE = 'apps.accounts.auth_api_views.requests.post'


def _reponse_google(succes):
    reponse = mock.Mock()
    reponse.json.return_value = {'success': succes}
    return reponse


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class CaptchaContactTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        mail.outbox = []
        self.api = APIClient()

    def tearDown(self):
        cache.clear()

    def test_accepte_sans_captcha_si_cles_incompletes(self):
        for nom, cles in [('aucune', AUCUNE), ('secrete_seule', SECRETE_SEULE), ('site_seule', SITE_SEULE)]:
            with self.subTest(nom):
                cache.clear()
                mail.outbox = []
                with override_settings(**cles), mock.patch(GOOGLE) as post:
                    r = self.api.post(URL_CONTACT, MESSAGE, format='json')
                self.assertEqual(r.status_code, 200, r.data)
                post.assert_not_called()
                self.assertEqual(len(mail.outbox), 1)

    def test_refuse_sans_jeton_si_deux_cles(self):
        with override_settings(**LES_DEUX), mock.patch(GOOGLE) as post:
            r = self.api.post(URL_CONTACT, MESSAGE, format='json')
        self.assertEqual(r.status_code, 400)
        post.assert_not_called()
        self.assertEqual(len(mail.outbox), 0)

    def test_refuse_si_google_rejette(self):
        with override_settings(**LES_DEUX), mock.patch(GOOGLE, return_value=_reponse_google(False)):
            r = self.api.post(URL_CONTACT, {**MESSAGE, 'recaptcha_token': 'jeton'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(len(mail.outbox), 0)

    def test_accepte_si_google_valide(self):
        with override_settings(**LES_DEUX), mock.patch(GOOGLE, return_value=_reponse_google(True)) as post:
            r = self.api.post(URL_CONTACT, {**MESSAGE, 'recaptcha_token': 'jeton'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(post.call_args.kwargs['data'], {'secret': 'secret', 'response': 'jeton'})
        self.assertEqual(len(mail.outbox), 1)

    def test_champs_requis(self):
        with override_settings(**AUCUNE):
            r = self.api.post(URL_CONTACT, {**MESSAGE, 'message': ''}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_config_publique(self):
        cas = [
            ('aucune', AUCUNE, False, ''),
            ('secrete_seule', SECRETE_SEULE, False, ''),
            ('site_seule', SITE_SEULE, False, ''),
            ('les_deux', LES_DEUX, True, 'site'),
        ]
        for nom, cles, actif, cle_site in cas:
            with self.subTest(nom), override_settings(**cles):
                r = self.api.get(URL_CONFIG)
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json(), {'recaptcha_site_key': cle_site, 'captcha_enabled': actif})

    def test_config_publique_ignore_jeton_invalide(self):
        self.api.credentials(HTTP_AUTHORIZATION='Token jeton-invalide')
        with override_settings(**LES_DEUX):
            r = self.api.get(URL_CONFIG)
        self.assertEqual(r.status_code, 200)

    def test_check_systeme(self):
        for nom, cles, attendu in [
            ('aucune', AUCUNE, 0), ('secrete_seule', SECRETE_SEULE, 1),
            ('site_seule', SITE_SEULE, 1), ('les_deux', LES_DEUX, 0),
        ]:
            with self.subTest(nom), override_settings(**cles):
                avertissements = verifier_cles_recaptcha(None)
                self.assertEqual(len(avertissements), attendu)
                self.assertTrue(all(a.id == 'accounts.W001' for a in avertissements))
