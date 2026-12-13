"""Mises à jour à distance des écrans de l'app mobile (Capgo auto-hébergé).

L'app (plugin @capgo/capacitor-updater) envoie un POST à
/api/v1/app-updates/check/ à chaque retour au premier plan, avec notamment
`app_id`, `version_name` (version des écrans en cours) et `version_build`
(version native de l'APK/AAB). On lit media/app-updates/manifest.json,
écrit par frontend/scripts/app-update-bundle.mjs, et on répond :
- {"version", "url", "checksum"} si une version plus récente existe et que
  l'app native est assez récente pour elle (min_native) ;
- {"kind": "up_to_date", ...} sinon.
Le plugin vérifie le SHA-256 du zip avant de l'installer, et revient seul à la
version précédente si les nouveaux écrans ne démarrent pas.
"""
import json
import logging
import re

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

logger = logging.getLogger(__name__)

# procura.mirlab = identifiant définitif (Play Store, Firebase) ; l'ancien reste accepté.
APP_IDS = {'procura.mirlab', 'cloud.mirlab.procura'}
SAFE_FILE = re.compile(r'^procura-web-[0-9.]+\.zip$')


def _parse(version):
    """'1.261213.615' -> (1, 261213, 615) ; tout le reste -> None."""
    if not isinstance(version, str) or not re.fullmatch(r'\d+(\.\d+){0,3}', version.strip()):
        return None
    return tuple(int(x) for x in version.strip().split('.'))


def _up_to_date(message='Aucune nouvelle version'):
    return JsonResponse({'kind': 'up_to_date', 'error': 'no_new_version_available', 'message': message})


def _read_manifest():
    path = settings.MEDIA_ROOT / 'app-updates' / 'manifest.json'
    try:
        with open(path, encoding='utf-8') as f:
            m = json.load(f)
    except (OSError, ValueError):
        return None
    if not (_parse(m.get('version')) and SAFE_FILE.match(str(m.get('file', '')))
            and re.fullmatch(r'[0-9a-f]{64}', str(m.get('checksum', '')))):
        logger.error('app-updates/manifest.json invalide')
        return None
    return m


@csrf_exempt
@require_POST
def check_update(request):
    try:
        body = json.loads(request.body or b'{}')
    except ValueError:
        body = {}
    if not isinstance(body, dict) or body.get('app_id') not in APP_IDS:
        return _up_to_date('Application inconnue')

    manifest = _read_manifest()
    if not manifest:
        return _up_to_date()

    latest = _parse(manifest['version'])
    native_str = str(body.get('version_build', ''))
    native = _parse(native_str)
    name = str(body.get('version_name', ''))
    if name == 'builtin':
        # Écrans d'origine de l'AAB : leur version est notée dans le manifeste.
        builtin = manifest.get('builtin') if isinstance(manifest.get('builtin'), dict) else {}
        name = str(builtin.get(native_str, ''))
    current = _parse(name)  # inconnue -> None : on propose la dernière version
    min_native = _parse(str(manifest.get('min_native', ''))) or (0,)

    # App native trop ancienne pour ces écrans (plugin natif manquant) : on attend la mise à jour Google Play.
    if native is None or native < min_native:
        return _up_to_date('Mise à jour de l\'application requise')
    # Jamais de retour en arrière : seulement une version strictement plus récente.
    if current is not None and current >= latest:
        return _up_to_date()

    url = request.build_absolute_uri(f"{settings.MEDIA_URL}app-updates/{manifest['file']}")
    if url.startswith('http://') and not settings.DEBUG:
        url = 'https://' + url[len('http://'):]
    return JsonResponse({'version': manifest['version'], 'url': url, 'checksum': manifest['checksum']})
