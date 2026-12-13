import json
import tempfile
from pathlib import Path

from django.test import TestCase, override_settings

SUM = 'a' * 64


class AppUpdatesTests(TestCase):
    url = '/api/v1/app-updates/check/'

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.media = Path(self.tmp.name)
        (self.media / 'app-updates').mkdir()
        self.override = override_settings(MEDIA_ROOT=self.media)
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        self.tmp.cleanup()

    def manifest(self, **kw):
        m = {'version': '1.261213.900', 'file': 'procura-web-1.261213.900.zip', 'checksum': SUM, 'min_native': '1.0.1'}
        m.update(kw)
        (self.media / 'app-updates' / 'manifest.json').write_text(json.dumps(m))

    def post(self, **kw):
        body = {'app_id': 'cloud.mirlab.procura', 'version_name': '1.261213.615', 'version_build': '1.0.1'}
        body.update(kw)
        return self.client.post(self.url, json.dumps(body), content_type='application/json').json()

    def test_newer_version_offered(self):
        self.manifest()
        r = self.post()
        self.assertEqual(r['version'], '1.261213.900')
        self.assertEqual(r['checksum'], SUM)
        self.assertTrue(r['url'].endswith('/media/app-updates/procura-web-1.261213.900.zip'))

    def test_builtin_gets_latest(self):
        self.manifest()
        self.assertEqual(self.post(version_name='builtin')['version'], '1.261213.900')

    def test_builtin_known_version_up_to_date(self):
        self.manifest(builtin={'1.0.1': '1.261213.900'})
        self.assertEqual(self.post(version_name='builtin')['kind'], 'up_to_date')
        self.manifest(version='1.261214.100', file='procura-web-1.261214.100.zip', builtin={'1.0.1': '1.261213.900'})
        self.assertEqual(self.post(version_name='builtin')['version'], '1.261214.100')

    def test_same_or_newer_is_up_to_date(self):
        self.manifest()
        self.assertEqual(self.post(version_name='1.261213.900')['kind'], 'up_to_date')
        self.assertEqual(self.post(version_name='1.261214.10')['kind'], 'up_to_date')

    def test_old_native_app_not_served(self):
        self.manifest(min_native='1.1.0')
        self.assertEqual(self.post()['kind'], 'up_to_date')

    def test_unknown_app_or_missing_manifest(self):
        self.assertEqual(self.post()['kind'], 'up_to_date')
        self.manifest()
        self.assertEqual(self.post(app_id='autre.app')['kind'], 'up_to_date')

    def test_invalid_manifest_rejected(self):
        self.manifest(file='../../settings.py')
        self.assertEqual(self.post()['kind'], 'up_to_date')

    def test_get_not_allowed(self):
        self.assertEqual(self.client.get(self.url).status_code, 405)
