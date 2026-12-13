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

from django.db import IntegrityError, models, router, transaction
from django.db.models.deletion import Collector, ProtectedError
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

    def allow_request(self, request, view):
        # Le GET (portée affichée à chaque ouverture des Paramètres) ne doit
        # pas consommer le quota partagé avec le changement de mot de passe.
        if request.method in ('GET', 'HEAD', 'OPTIONS'):
            return True
        return super().allow_request(request, view)


class _ForeignOrganizationObject(Exception):
    """Un objet à supprimer appartient à une autre organisation : on abandonne."""


def _has_org_field(model):
    return any(f.attname == 'organization_id' for f in model._meta.concrete_fields)


def _owner_org_ids(obj):
    """Organisations auxquelles `obj` est rattaché : son champ organization,
    sinon celles des objets liés directement par FK (ex. bon de commande →
    fournisseur / créateur, paiement → facture, ligne d'écriture → écriture)."""
    owners = set()
    direct = getattr(obj, 'organization_id', None)
    if direct is not None:
        owners.add(str(direct))
    if _has_org_field(type(obj)):
        return owners
    for field in obj._meta.concrete_fields:
        if not isinstance(field, models.ForeignKey):
            continue
        if getattr(obj, field.attname, None) is None:
            continue
        if not _has_org_field(field.related_model):
            continue
        related = field.related_model._base_manager.filter(
            **{field.target_field.attname: getattr(obj, field.attname)}).first()
        rel_org = getattr(related, 'organization_id', None)
        if rel_org is not None:
            owners.add(str(rel_org))
    return owners


def _ensure_same_org(obj, org_id):
    if org_id is None:
        return
    if _owner_org_ids(obj) - {str(org_id)}:
        raise _ForeignOrganizationObject()


def _ensure_collected_same_org(collector, org_id):
    """Garde-fou : aucune cascade ne doit atteindre une autre organisation."""
    if org_id is None:
        return
    for _model, instances in collector.data.items():
        for inst in instances:
            owner = getattr(inst, 'organization_id', None)
            if owner is not None and str(owner) != str(org_id):
                raise _ForeignOrganizationObject()
    for qs in collector.fast_deletes:
        model = getattr(qs, 'model', None)
        if model is None or not _has_org_field(model):
            continue
        if qs.exclude(organization_id=org_id).exclude(organization_id__isnull=True).exists():
            raise _ForeignOrganizationObject()


def _delete_with_protected(obj, org_id, depth=0):
    """Supprime `obj` ; si des FK PROTECT bloquent, supprime d'abord les objets
    protecteurs (s'ils appartiennent à la même organisation), puis réessaie.
    Avant chaque suppression, vérifie qu'aucun objet emporté par cascade
    n'appartient à une autre organisation."""
    if depth > _MAX_DEPTH:
        raise RuntimeError('account deletion: protected chain too deep')
    for _attempt in range(50):
        try:
            with transaction.atomic():
                collector = Collector(using=router.db_for_write(type(obj), instance=obj))
                collector.collect([obj])
                _ensure_collected_same_org(collector, org_id)
                collector.delete()
            return
        except ProtectedError as exc:
            for protected in list(exc.protected_objects):
                # Déjà emporté par la suppression d'un objet précédent
                if not type(protected)._base_manager.filter(pk=protected.pk).exists():
                    continue
                _ensure_same_org(protected, org_id)
                _delete_with_protected(protected, org_id, depth + 1)
    raise RuntimeError('account deletion: could not resolve protected objects')


def _cancel_stripe_subscription(stripe_subscription_id):
    """Annule immédiatement l'abonnement Stripe (après commit de la suppression)."""
    if not stripe_subscription_id:
        return
    try:
        from apps.subscriptions.stripe_service import StripeService, stripe
        StripeService._ensure_configured()
        stripe.Subscription.delete(stripe_subscription_id)
    except Exception:
        logger.warning('account_deletion: Stripe subscription cancel failed (sub=%s)',
                       stripe_subscription_id)


def _purge_personal_relations(user):
    """Compte anonymisé : supprime les données rattachées à la personne
    (FK CASCADE vers l'utilisateur : conversations IA, préférences, connexions
    tierces…), ce qu'aurait fait une suppression complète."""
    for rel in user._meta.related_objects:
        if not (rel.many_to_one or rel.one_to_one):
            continue
        if rel.on_delete is not models.CASCADE:
            continue
        try:
            with transaction.atomic():
                rel.related_model._base_manager.filter(**{rel.field.name: user}).delete()
        except (ProtectedError, IntegrityError):
            logger.warning('account_deletion: could not purge %s for user_id=%s',
                           rel.related_model._meta.label, user.pk)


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
    _purge_personal_relations(user)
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
                try:
                    stripe_sub_id = org.subscription.stripe_subscription_id or ''
                except Exception:
                    stripe_sub_id = ''
                _delete_with_protected(org, org_id)
                # Plus de facturation pour une organisation supprimée
                transaction.on_commit(lambda: _cancel_stripe_subscription(stripe_sub_id))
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
