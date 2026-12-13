"""
Suppression de compte (exigence Google Play « User Data » / RGPD art. 17).

POST /api/v1/accounts/delete-account/
Body : { "password": "...", "confirm": "SUPPRIMER" }   (ou "DELETE" / "LÖSCHEN")

  - Utilisateur seul membre actif de son organisation : l'organisation et
    toutes ses données sont supprimées (cascades), puis le compte.
  - Sinon : seul le compte est supprimé ; si des clés étrangères PROTECT
    l'empêchent (factures créées, bons de commande…), le compte est désactivé
    et anonymisé.

Les jetons d'authentification sont invalidés. Une ligne d'audit est écrite
sans donnée personnelle (identifiants techniques uniquement).
"""
import logging

from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from .models import CustomUser

logger = logging.getLogger('procura.account_deletion')

CONFIRM_WORDS = {'SUPPRIMER', 'DELETE', 'LÖSCHEN', 'LOESCHEN'}
_MAX_DEPTH = 25


class AccountDeletionThrottle(UserRateThrottle):
    """Limite les tentatives (mot de passe) par utilisateur authentifié."""
    scope = 'auth_password'


class _ForeignOrganizationObject(Exception):
    """Un objet protégé appartient à une autre organisation : on abandonne."""


def _delete_with_protected(obj, org_id, depth=0):
    """Supprime `obj` ; si des FK PROTECT bloquent, supprime d'abord les objets
    protecteurs (s'ils appartiennent à la même organisation), puis réessaie."""
    if depth > _MAX_DEPTH:
        raise RuntimeError('account deletion: protected chain too deep')
    for _attempt in range(50):
        try:
            with transaction.atomic():
                obj.delete()
            return
        except ProtectedError as exc:
            for protected in list(exc.protected_objects):
                owner = getattr(protected, 'organization_id', None)
                if owner is not None and org_id is not None and str(owner) != str(org_id):
                    raise _ForeignOrganizationObject() from exc
                _delete_with_protected(protected, org_id, depth + 1)
    raise RuntimeError('account deletion: could not resolve protected objects')


def _invalidate_tokens(user):
    from rest_framework.authtoken.models import Token
    Token.objects.filter(user=user).delete()


def _anonymize_user(user):
    """Désactive et anonymise le compte (quand la suppression est impossible)."""
    placeholder = f'supprime-{user.pk}@procura.invalid'
    user.is_active = False
    user.email = placeholder
    user.username = placeholder
    user.first_name = ''
    user.last_name = ''
    if hasattr(user, 'phone'):
        user.phone = ''
    if hasattr(user, 'company'):
        user.company = ''
    user.set_unusable_password()
    user.save()
    # Données personnelles annexes (allauth : e-mails, comptes Google liés)
    try:
        from allauth.account.models import EmailAddress
        EmailAddress.objects.filter(user=user).delete()
    except Exception:  # pragma: no cover - allauth absent
        pass
    try:
        from allauth.socialaccount.models import SocialAccount
        SocialAccount.objects.filter(user=user).delete()
    except Exception:  # pragma: no cover
        pass


def _delete_or_anonymize_user(user, org_id=None):
    """Retourne 'deleted' ou 'anonymized'.

    org_id=None (portée « user ») : suppression simple, sans toucher aux
    données partagées de l'organisation ; anonymisation si FK PROTECT.
    org_id renseigné (portée « organization ») : les objets protégés restants
    (ex. bons de commande, qui n'ont pas de FK organisation) sont supprimés
    aussi, sauf s'ils appartiennent à une autre organisation.
    """
    _invalidate_tokens(user)
    try:
        with transaction.atomic():
            fresh = CustomUser.objects.get(pk=user.pk)
            if org_id is None:
                fresh.delete()
            else:
                _delete_with_protected(fresh, org_id)
        return 'deleted'
    except (ProtectedError, IntegrityError, _ForeignOrganizationObject):
        user = CustomUser.objects.get(pk=user.pk)
        _anonymize_user(user)
        return 'anonymized'


def _check_password_and_confirm(user, data):
    confirm = str(data.get('confirm', '') or '').strip().upper()
    if confirm not in CONFIRM_WORDS:
        return 'confirm_required'
    if user.has_usable_password():
        password = data.get('password', '') or ''
        if not password or not user.check_password(password):
            return 'invalid_password'
    return None


def get_deletion_scope(user):
    org = getattr(user, 'organization', None)
    if org is None:
        return 'user'
    others = CustomUser.objects.filter(organization=org, is_active=True).exclude(pk=user.pk)
    return 'user' if others.exists() else 'organization'


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
@throttle_classes([AccountDeletionThrottle])
def api_delete_account(request):
    """GET : renvoie la portée de la suppression (pour l'interface).
    POST : supprime le compte (voir docstring du module)."""
    user = request.user

    if request.method == 'GET':
        return Response({
            'scope': get_deletion_scope(user),
            'requires_password': user.has_usable_password(),
        })

    error = _check_password_and_confirm(user, request.data)
    if error == 'confirm_required':
        return Response(
            {'error': 'Confirmation requise : tapez SUPPRIMER.', 'code': error},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if error == 'invalid_password':
        return Response(
            {'error': 'Mot de passe incorrect.', 'code': error},
            status=status.HTTP_400_BAD_REQUEST,
        )

    scope = get_deletion_scope(user)
    user_id = user.pk
    org_id = user.organization_id

    try:
        with transaction.atomic():
            if scope == 'organization':
                org = user.organization
                # Tous les comptes de l'organisation (dont les membres désactivés)
                members = list(CustomUser.objects.filter(organization=org).exclude(pk=user_id))
                _delete_with_protected(org, org_id)
                for member in members:
                    _delete_or_anonymize_user(member, org_id)
                result = _delete_or_anonymize_user(user, org_id)
            else:
                result = _delete_or_anonymize_user(user)
    except _ForeignOrganizationObject:
        logger.error('account_deletion aborted (foreign protected object) user_id=%s org_id=%s',
                     user_id, org_id)
        return Response(
            {'error': 'Suppression impossible automatiquement. Contactez le support.',
             'code': 'deletion_blocked'},
            status=status.HTTP_409_CONFLICT,
        )
    except Exception:
        logger.exception('account_deletion failed user_id=%s org_id=%s', user_id, org_id)
        return Response(
            {'error': 'Erreur lors de la suppression du compte. Contactez le support.',
             'code': 'deletion_failed'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    logger.info('account_deletion done scope=%s user=%s user_id=%s org_id=%s',
                scope, result, user_id, org_id)
    return Response({'deleted': True, 'scope': scope})
