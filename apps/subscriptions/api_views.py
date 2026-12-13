"""
API Views for Subscription Management
"""
import logging

from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from django.utils.translation import gettext as _
from django.utils import timezone

from .models import SubscriptionPlan, Subscription, SubscriptionPayment
from .serializers import (
    SubscriptionPlanSerializer,
    SubscriptionSerializer,
    SubscriptionStatusSerializer,
    SubscribeRequestSerializer,
    ChangePlanSerializer,
    CancelSubscriptionSerializer,
    SubscriptionPaymentSerializer,
)
from .quota_service import QuotaService

logger = logging.getLogger(__name__)

BILLING_PERIODS = ('monthly', 'yearly')


def payment_providers():
    """Moyens de paiement réellement disponibles (le front masque les autres)."""
    from django.conf import settings
    from . import fapshi_service
    return {
        'stripe': bool(getattr(settings, 'STRIPE_SECRET_KEY', '')),
        'mobile_money': fapshi_service.is_configured(),
    }


@api_view(['GET'])
@authentication_classes([])  # public : un vieux jeton expiré ne doit pas renvoyer vers /login
@permission_classes([AllowAny])
def list_plans(request):
    """
    List all available subscription plans (public endpoint)

    GET /api/v1/subscriptions/plans/
    """
    from . import fapshi_service
    plans = list(SubscriptionPlan.objects.filter(is_active=True).order_by('sort_order'))
    data = SubscriptionPlanSerializer(plans, many=True).data
    # Prix Mobile Money en FCFA (formules en euros converties à la parité fixe).
    for plan, item in zip(plans, data):
        mm = fapshi_service.mobile_money_prices(plan)
        item['mobile_money_price_monthly'] = mm['monthly']
        item['mobile_money_price_yearly'] = mm['yearly']

    return Response({
        'plans': data,
        'payment_providers': payment_providers(),
    })


def _count_active_users(organization):
    """Nombre d'utilisateurs actifs dans l'organisation (pour le compteur de sièges)."""
    if not organization:
        return 0
    try:
        from apps.accounts.models import CustomUser
        return CustomUser.objects.filter(organization=organization, is_active=True).count()
    except Exception:
        return 0


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_subscription_status(request):
    """
    Get current subscription status including quotas and features

    GET /api/v1/subscriptions/status/

    Returns:
        - Current subscription details
        - All quota statuses
        - Feature access flags
        - Warnings (if any quotas are > 80%)
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get subscription
    subscription = QuotaService.get_subscription(organization)

    if not subscription:
        # Pas d'abonnement = plan gratuit par défaut (réponse 200 gracieuse,
        # pas une erreur 404 qui pollue la console et casse le front).
        free_features = {
            'has_ads': True, 'has_ai_assistant': False, 'has_purchase_orders': False,
            'has_suppliers': False, 'has_e_sourcing': False, 'has_contracts': False,
            'has_analytics': False, 'has_accounting': False,
        }
        return Response({
            'subscription': None,
            'plan_code': 'free',
            'quotas': {},
            'features': free_features,
            'seat_limit': 1,
            'included_users': 1,
            'extra_seats': 0,
            'active_users': _count_active_users(organization),
            'payment_providers': payment_providers(),
        })

    # Get quota status
    quota_status = QuotaService.get_quota_status(organization)

    # Get features
    features = QuotaService.get_plan_features(organization)

    # Generate warnings
    warnings = []
    for quota_type, quota_info in quota_status.items():
        if quota_info.get('percentage', 0) >= 80 and quota_info.get('limit') not in [None, -1]:
            warnings.append(
                f"{quota_type}: {quota_info['used']}/{quota_info['limit']} ({quota_info['percentage']:.0f}%)"
            )

    # Prepare response
    data = {
        'subscription': SubscriptionSerializer(subscription).data,
        'quotas': quota_status,
        'features': features,
        'seat_limit': subscription.seat_limit,
        'included_users': subscription.plan.included_users if subscription.plan else 1,
        'extra_seats': subscription.extra_seats or 0,
        'active_users': _count_active_users(organization),
        'payment_providers': payment_providers(),
    }

    if warnings:
        data['warnings'] = warnings

    return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_quota_status(request):
    """
    Get quota status only (lighter endpoint)

    GET /api/v1/subscriptions/quotas/
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    quota_status = QuotaService.get_quota_status(organization)

    return Response({'quotas': quota_status})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def subscribe(request):
    """
    Subscribe to a plan (create new subscription)

    POST /api/v1/subscriptions/subscribe/

    Body:
        {
            "plan_code": "pro",
            "billing_period": "monthly",
            "payment_method": "stripe",
            "paypal_subscription_id": "I-XXX..."  // Optional
        }
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if already has subscription
    if hasattr(organization, 'subscription'):
        return Response(
            {'error': _('Organization already has an active subscription. Use /change-plan/ instead.')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Validate request
    serializer = SubscribeRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data

    # Get plan
    try:
        plan = SubscriptionPlan.objects.get(code=data['plan_code'], is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response(
            {'error': _('Invalid plan code')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Verrou monétisation : un plan payant ne peut pas être auto-attribué sans
    # paiement. Seul le staff peut créer un abonnement payant « manuel »
    # (geste commercial). Le parcours normal passe par le checkout Stripe.
    if plan.price_monthly and plan.price_monthly > 0 and not request.user.is_staff:
        return Response(
            {
                'error': _('Ce plan est payant : utilisez le paiement sécurisé.'),
                'checkout_required': True,
            },
            status=status.HTTP_402_PAYMENT_REQUIRED,
        )

    # Create subscription
    subscription = Subscription.objects.create(
        organization=organization,
        plan=plan,
        billing_period=data['billing_period'],
        payment_method=data['payment_method'],
        paypal_subscription_id=data.get('paypal_subscription_id', ''),
    )

    return Response(
        {
            'message': _('Subscription created successfully'),
            'subscription': SubscriptionSerializer(subscription).data
        },
        status=status.HTTP_201_CREATED
    )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def start_trial(request):
    """
    Démarre un essai gratuit (sans carte) du palier choisi à l'inscription.

    POST /api/v1/subscriptions/start-trial/  { "plan_code": "pro" | "business" | "free" }

    - free : reste/repasse en plan gratuit
    - pro/business : essai de TRIAL_PERIOD_DAYS jours (status=trial), sans carte
    Refuse de toucher un abonnement déjà payant/actif via Stripe.

    Anti-abus : UN SEUL essai gratuit par organisation. Pendant l'essai en
    cours, on peut changer de palier (pro <-> business) mais la date de fin
    d'essai N'EST PAS repoussée. Une fois l'essai consommé (expiré ou passé au
    plan gratuit), tout nouvel essai est refusé — le passage à un plan payant
    se fait via Stripe.
    """
    from django.conf import settings as dj_settings
    from datetime import timedelta

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)

    plan_code = (request.data.get('plan_code') or 'free').lower()
    try:
        plan = SubscriptionPlan.objects.get(code=plan_code, is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response({'error': _('Invalid plan code')}, status=status.HTTP_400_BAD_REQUEST)

    sub = QuotaService.get_subscription(organization)
    # Ne pas écraser un abonnement déjà payé via Stripe
    if sub and getattr(sub, 'stripe_subscription_id', ''):
        return Response({'error': _('Un abonnement payant est déjà actif.')}, status=status.HTTP_400_BAD_REQUEST)
    # … ni une période déjà payée par Mobile Money (elle serait perdue).
    if sub and sub.has_paid_mobile_money_period:
        return Response({'error': _('Un abonnement payant est déjà actif.')}, status=status.HTTP_400_BAD_REQUEST)

    trial_days = getattr(dj_settings, 'TRIAL_PERIOD_DAYS', 30)
    now = timezone.now()

    if plan_code == 'free':
        new_status, ends = 'active', now + timedelta(days=365 * 10)
        trial_ends = sub.trial_ends_at if sub else None  # trace conservée (anti-abus)
    elif sub and sub.status == 'trial' and sub.trial_ends_at and sub.trial_ends_at > now:
        # Essai en cours : changement de palier autorisé, échéance inchangée.
        new_status, ends = 'trial', sub.trial_ends_at
        trial_ends = sub.trial_ends_at
    elif sub and sub.has_used_trial:
        # Essai déjà consommé : pas de second essai gratuit.
        return Response({
            'error': _("Votre organisation a déjà bénéficié d'un essai gratuit. "
                       "Souscrivez à un abonnement pour retrouver les fonctionnalités payantes."),
            'trial_already_used': True,
        }, status=status.HTTP_403_FORBIDDEN)
    else:
        new_status, ends = 'trial', now + timedelta(days=trial_days)
        trial_ends = ends

    if not sub:
        sub = Subscription(organization=organization)
    sub.plan = plan
    sub.status = new_status
    sub.billing_period = 'monthly'
    sub.current_period_start = now
    sub.current_period_end = ends
    sub.trial_ends_at = trial_ends
    sub.save()

    return Response({
        'message': _('Essai démarré') if new_status == 'trial' else _('Plan gratuit activé'),
        'subscription': SubscriptionSerializer(sub).data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def change_plan(request):
    """
    Change subscription plan (upgrade or downgrade)

    POST /api/v1/subscriptions/change-plan/

    Body:
        {
            "new_plan_code": "business",
            "billing_period": "yearly",  // Optional
            "immediately": false  // If true, changes immediately. If false, at end of period
        }
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get current subscription
    subscription = QuotaService.get_subscription(organization)

    if not subscription:
        return Response(
            {'error': _('No active subscription found. Use /subscribe/ instead.')},
            status=status.HTTP_404_NOT_FOUND
        )

    # Validate request
    serializer = ChangePlanSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data

    # Get new plan
    try:
        new_plan = SubscriptionPlan.objects.get(code=data['new_plan_code'], is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response(
            {'error': _('Invalid plan code')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if same plan
    if subscription.plan.code == new_plan.code:
        return Response(
            {'error': _('You are already on this plan')},
            status=status.HTTP_400_BAD_REQUEST
        )

    old_plan_name = subscription.plan.name
    is_paid_target = bool(new_plan.price_monthly and new_plan.price_monthly > 0)

    # ── Abonnement payé via Stripe : le changement DOIT être répercuté sur
    # Stripe (sinon l'app affiche le nouveau plan mais Stripe facture l'ancien).
    if subscription.stripe_subscription_id:
        from .stripe_service import StripeService
        try:
            if is_paid_target:
                subscription = StripeService.change_plan(
                    organization, new_plan, billing_period=data.get('billing_period'),
                )
            else:
                # Retour au gratuit = annulation en fin de période côté Stripe ;
                # le plan local basculera à la fin de période (webhook deleted).
                StripeService.cancel_subscription(organization, immediately=False)
                subscription.cancelled_at = timezone.now()
                subscription.save(update_fields=['cancelled_at', 'updated_at'])
                return Response({
                    'message': _('Votre abonnement prendra fin à la fin de la période en cours, '
                                 'puis votre compte passera au plan gratuit.'),
                    'subscription': SubscriptionSerializer(subscription).data,
                })
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            logger.exception("Stripe change_plan error")
            return Response(
                {'error': _('Le changement de plan a échoué côté paiement. Réessayez ou passez par le portail de facturation.')},
                status=status.HTTP_502_BAD_GATEWAY,
            )
    else:
        # ── Pas d'abonnement Stripe (essai / gratuit / manuel) : un plan payant
        # ne peut pas être attribué sans paiement (verrou monétisation).
        if is_paid_target and not request.user.is_staff:
            return Response(
                {
                    'error': _('Ce plan est payant : utilisez le paiement sécurisé.'),
                    'checkout_required': True,
                },
                status=status.HTTP_402_PAYMENT_REQUIRED,
            )

        # Période payée par Mobile Money : pas de prélèvement à arrêter, on
        # garde l'accès jusqu'à la fin de la période payée puis la commande
        # fapshi_reconcile repasse au gratuit.
        if not is_paid_target and subscription.has_paid_mobile_money_period:
            subscription.cancelled_at = timezone.now()
            subscription.save(update_fields=['cancelled_at', 'updated_at'])
            return Response({
                'message': _('Votre abonnement prendra fin à la fin de la période en cours, '
                             'puis votre compte passera au plan gratuit.'),
                'subscription': SubscriptionSerializer(subscription).data,
            })

        subscription.plan = new_plan
        if data.get('billing_period'):
            subscription.billing_period = data['billing_period']

        if data.get('immediately', False):
            from datetime import timedelta
            subscription.current_period_start = timezone.now()
            days = 30 if subscription.billing_period == 'monthly' else 365
            subscription.current_period_end = timezone.now() + timedelta(days=days)

        subscription.save()

    return Response({
        'message': _(f'Plan changed from {old_plan_name} to {new_plan.name}'),
        'subscription': SubscriptionSerializer(subscription).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def cancel_subscription(request):
    """
    Cancel subscription

    POST /api/v1/subscriptions/cancel/

    Body:
        {
            "immediately": false,  // If true, cancels immediately. If false, at end of period
            "reason": "Too expensive"  // Optional
        }
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get subscription
    subscription = QuotaService.get_subscription(organization)

    if not subscription:
        return Response(
            {'error': _('No active subscription found')},
            status=status.HTTP_404_NOT_FOUND
        )

    # Validate request
    serializer = CancelSubscriptionSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    immediately = data.get('immediately', False)

    # Annulation côté Stripe (cancel_at_period_end ou suppression immédiate).
    # Si Stripe refuse, on N'annule PAS localement : l'app afficherait
    # « annulé » pendant que Stripe continuerait de prélever.
    try:
        from .stripe_service import StripeService
        StripeService.cancel_subscription(organization, immediately=immediately)
    except Exception:
        logger.exception("Stripe cancel error (org=%s)", organization.id)
        return Response(
            {'error': _("L'annulation n'a pas pu être enregistrée auprès du service de paiement. "
                        "Réessayez dans quelques minutes ou passez par le portail de facturation.")},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    # Cancel subscription (statut local)
    subscription.cancel(immediately=immediately)

    # Save cancellation reason in notes
    if data.get('reason'):
        subscription.notes = f"Cancellation reason: {data['reason']}\n" + subscription.notes
        subscription.save()

    return Response({
        'message': _('Subscription cancelled successfully'),
        'cancelled_at': subscription.cancelled_at,
        'ends_at': subscription.current_period_end if not data.get('immediately') else subscription.cancelled_at,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def payment_history(request):
    """
    Get payment history for organization

    GET /api/v1/subscriptions/payments/
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get subscription
    subscription = QuotaService.get_subscription(organization)

    if not subscription:
        return Response(
            {'error': _('No active subscription found')},
            status=status.HTTP_404_NOT_FOUND
        )

    # Get payments
    payments = SubscriptionPayment.objects.filter(
        subscription=subscription
    ).order_by('-created_at')

    serializer = SubscriptionPaymentSerializer(payments, many=True)

    return Response({
        'payments': serializer.data
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_feature_access(request, feature_name):
    """
    Check if organization has access to a specific feature

    GET /api/v1/subscriptions/features/<feature_name>/

    Returns: {"has_access": true/false}
    """
    organization = request.user.organization

    if not organization:
        return Response(
            {'error': _('No organization found')},
            status=status.HTTP_400_BAD_REQUEST
        )

    has_access = QuotaService.check_feature_access(organization, feature_name)

    return Response({
        'feature': feature_name,
        'has_access': has_access,
    })


# ── Stripe Views ──────────────────────────────────────────────────────────────

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def stripe_create_checkout(request):
    """
    Create a Stripe Checkout Session and return the redirect URL.
    POST /api/v1/subscriptions/stripe/create-checkout/
    Body: { plan_code, billing_period }
    """
    from django.conf import settings
    from .stripe_service import StripeService

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)

    plan_code = request.data.get('plan_code')
    billing_period = request.data.get('billing_period') or 'monthly'
    try:
        extra_seats = max(0, int(request.data.get('extra_seats', 0) or 0))
    except (TypeError, ValueError):
        extra_seats = 0

    if not plan_code:
        return Response({'error': _('plan_code is required')}, status=status.HTTP_400_BAD_REQUEST)
    if billing_period not in BILLING_PERIODS:
        return Response({'error': _('Période de facturation invalide.')}, status=status.HTTP_400_BAD_REQUEST)

    # Déjà abonné via Stripe : un second checkout créerait un SECOND abonnement
    # (double prélèvement, l'ancien orphelin). Le changement passe par change-plan.
    existing = QuotaService.get_subscription(organization)
    if existing and existing.stripe_subscription_id:
        return Response(
            {'error': _('Un abonnement par carte est déjà actif : le changement de plan se fait sans nouveau paiement.'),
             'use_change_plan': True},
            status=status.HTTP_409_CONFLICT,
        )

    try:
        plan = SubscriptionPlan.objects.get(code=plan_code, is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response({'error': _('Plan not found')}, status=status.HTTP_404_NOT_FOUND)

    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    success_url = f"{frontend_url}/subscription/success"
    cancel_url = f"{frontend_url}/pricing"

    try:
        session = StripeService.create_checkout_session(
            organization=organization,
            user=request.user,
            plan=plan,
            billing_period=billing_period,
            success_url=success_url,
            cancel_url=cancel_url,
            extra_seats=extra_seats,
        )
        return Response({'checkout_url': session.url, 'session_id': session.id})
    except ValueError as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as e:
        # Sans cette trace, le journal ne montrait que « Internal Server Error »
        # et la cause renvoyée par Stripe était perdue.
        logger.exception("Création de la session Stripe impossible (plan %s, %s)", plan_code, billing_period)
        return Response(
            {'error': _('Le paiement par carte est momentanément indisponible. Réessayez plus tard.')},
            status=status.HTTP_502_BAD_GATEWAY,
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def stripe_manage_seats(request):
    """
    Ajuste le nombre de sièges supplémentaires (au-delà des inclus) sur
    l'abonnement payant existant, proratisé.
    POST /api/v1/subscriptions/manage-seats/   Body: { extra_seats: int }
    """
    from .stripe_service import StripeService

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)

    try:
        extra_seats = max(0, int(request.data.get('extra_seats', 0) or 0))
    except (TypeError, ValueError):
        return Response({'error': _('extra_seats invalide')}, status=status.HTTP_400_BAD_REQUEST)

    try:
        sub = StripeService.set_seats(organization, extra_seats)
        return Response({
            'success': True,
            'extra_seats': sub.extra_seats,
            'seat_limit': sub.seat_limit,
        })
    except ValueError as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception("Mise à jour des sièges Stripe impossible (org=%s)", organization.id)
        return Response(
            {'error': _('La mise à jour des sièges a échoué côté paiement. Réessayez plus tard.')},
            status=status.HTTP_502_BAD_GATEWAY,
        )


@api_view(['POST', 'GET'])
@permission_classes([IsAuthenticated])
def stripe_confirm_session(request):
    """
    Active l'abonnement de façon synchrone après un paiement réussi, à partir
    du session_id Stripe — sans dépendre du webhook (fiabilité + redirection).

    POST/GET /api/v1/subscriptions/stripe/confirm-session/?session_id=cs_...
    """
    import stripe
    from django.conf import settings
    from .stripe_service import StripeService

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)

    session_id = request.data.get('session_id') or request.query_params.get('session_id')
    if not session_id:
        return Response({'error': 'session_id requis'}, status=status.HTTP_400_BAD_REQUEST)

    key = getattr(settings, 'STRIPE_SECRET_KEY', '')
    if not key:
        return Response({'error': 'Stripe non configuré'}, status=status.HTTP_400_BAD_REQUEST)
    stripe.api_key = key

    try:
        session = stripe.checkout.Session.retrieve(session_id, expand=['subscription'])
    except Exception:
        logger.warning("confirm-session : session Stripe %s introuvable", session_id)
        return Response({'error': 'Session introuvable'}, status=status.HTTP_404_NOT_FOUND)

    # Sécurité : la session doit appartenir à l'organisation de l'utilisateur
    # (une session sans metadata n'est pas la nôtre).
    sess_org = (session.get('metadata') or {}).get('organization_id')
    if not sess_org or str(sess_org) != str(organization.id):
        return Response({'error': 'Session non autorisée'}, status=status.HTTP_403_FORBIDDEN)

    # Activer seulement si le paiement est confirmé
    if session.get('payment_status') in ('paid', 'no_payment_required') and session.get('status') == 'complete':
        try:
            # Réutilise la logique d'activation du webhook (idempotente)
            StripeService._handle_checkout_completed(session)
        except Exception:
            logger.exception("confirm-session : activation échouée (session %s)", session_id)
            return Response({'activated': False, 'error': 'Activation échouée'},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response({'activated': True})

    return Response({'activated': False, 'payment_status': session.get('payment_status')})


@api_view(['POST'])
@permission_classes([AllowAny])
def stripe_webhook(request):
    """
    Receive and process Stripe webhook events.
    POST /api/v1/subscriptions/stripe/webhook/
    """
    from .stripe_service import StripeService, StripeNotConfigured, StripeWebhookInvalid

    payload = request.body
    sig_header = request.META.get('HTTP_STRIPE_SIGNATURE', '')

    # 400 uniquement pour une requête invalide (signature, JSON) : Stripe ne la
    # rejoue pas. Une erreur de NOTRE traitement renvoie 500 pour que Stripe
    # réessaie (il rejoue pendant 3 jours).
    try:
        event_type = StripeService.handle_webhook(payload, sig_header)
        return Response({'received': True, 'event': event_type})
    except StripeNotConfigured:
        logger.error("Webhook Stripe reçu mais STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET absents")
        return Response({'error': 'not configured'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except StripeWebhookInvalid:
        return Response({'error': 'invalid payload'}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception("Traitement du webhook Stripe en échec")
        return Response({'error': 'processing error'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def stripe_portal(request):
    """
    Create a Stripe customer portal session.
    GET /api/v1/subscriptions/stripe/portal/
    """
    from django.conf import settings
    from .stripe_service import StripeService

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)

    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    return_url = f"{frontend_url}/settings"

    try:
        session = StripeService.create_portal_session(organization, return_url)
        return Response({'portal_url': session.url})
    except ValueError as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception("Portail Stripe indisponible (org=%s)", organization.id)
        return Response(
            {'error': _('La facturation est momentanément indisponible. Réessayez plus tard.')},
            status=status.HTTP_502_BAD_GATEWAY,
        )


# ── Mobile Money (Fapshi : Orange Money, MTN MoMo) ───────────────────────────

def _fapshi_payload(payment):
    sub = Subscription.objects.filter(organization=payment.organization).first()
    return {
        'ref': payment.external_id,
        'status': payment.status,
        'activated': bool(payment.activated_at),
        'plan_code': payment.plan.code,
        'billing_period': payment.billing_period,
        'amount': payment.amount,
        'currency': payment.currency,
        'medium': payment.medium,
        'period_end': payment.period_end,
        'subscription': SubscriptionSerializer(sub).data if sub and payment.activated_at else None,
    }


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def fapshi_initiate(request):
    """
    Crée un paiement Mobile Money et renvoie le lien de paiement Fapshi.
    POST /api/v1/subscriptions/fapshi/initiate/
    Body: { plan_code, billing_cycle | billing_period }   (tout montant envoyé est IGNORÉ)
    """
    from . import fapshi_service

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)
    if not fapshi_service.is_configured():
        return Response({'error': _("Le paiement Mobile Money n'est pas disponible."), 'disabled': True},
                        status=status.HTTP_503_SERVICE_UNAVAILABLE)

    plan_code = (request.data.get('plan_code') or '').lower()
    billing_period = request.data.get('billing_cycle') or request.data.get('billing_period') or 'monthly'
    if billing_period not in BILLING_PERIODS:
        return Response({'error': _('Période de facturation invalide.')}, status=status.HTTP_400_BAD_REQUEST)
    try:
        plan = SubscriptionPlan.objects.get(code=plan_code, is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response({'error': _('Plan not found')}, status=status.HTTP_404_NOT_FOUND)

    try:
        payment = fapshi_service.initiate_subscription_payment(
            organization, request.user, plan, billing_period,
        )
    except ValueError as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    except fapshi_service.FapshiNotConfigured:
        return Response({'error': _("Le paiement Mobile Money n'est pas disponible."), 'disabled': True},
                        status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except fapshi_service.FapshiError:
        return Response(
            {'error': _('Le service Mobile Money ne répond pas. Réessayez dans quelques instants.')},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    return Response({
        'payment_url': payment.payment_link,
        'ref': payment.external_id,
        'amount': payment.amount,
        'currency': payment.currency,
    })


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def fapshi_verify(request):
    """
    Vérifie un paiement Mobile Money auprès de Fapshi (côté serveur) et active
    l'abonnement s'il est confirmé. Ne se fie jamais aux paramètres de l'URL de retour.
    GET /api/v1/subscriptions/fapshi/verify/?ref=<externalId>
    """
    from . import fapshi_service
    from .models import FapshiPayment

    organization = request.user.organization
    if not organization:
        return Response({'error': _('No organization found')}, status=status.HTTP_400_BAD_REQUEST)
    ref = request.query_params.get('ref') or request.data.get('ref') or ''
    if not ref or not fapshi_service.EXTERNAL_ID_RE.match(ref):
        return Response({'error': _('Référence de paiement invalide.')}, status=status.HTTP_400_BAD_REQUEST)
    payment = FapshiPayment.objects.filter(external_id=ref, organization=organization).select_related('plan').first()
    if not payment:
        return Response({'error': _('Paiement introuvable.')}, status=status.HTTP_404_NOT_FOUND)

    if fapshi_service.is_configured():
        try:
            payment = fapshi_service.refresh_payment(payment)
        except (fapshi_service.FapshiError, ValueError):
            # On renvoie l'état connu ; le front réessaie (et le cron rattrape).
            payment.refresh_from_db()
            data = _fapshi_payload(payment)
            data['check_failed'] = True
            return Response(data)
    return Response(_fapshi_payload(payment))


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def fapshi_webhook(request):
    """
    Webhook Fapshi (SUCCESSFUL / FAILED / EXPIRED).
    POST /api/v1/subscriptions/fapshi/webhook/

    Le corps n'est PAS signé : il sert seulement à savoir quelle transaction
    re-vérifier via GET /payment-status/{transId}. Si FAPSHI_WEBHOOK_SECRET est
    défini, l'en-tête x-wh-secret doit lui être égal (comparaison à temps constant).
    Fapshi ne rejoue pas les webhooks : on répond 200 même si la vérification
    échoue (la commande fapshi_reconcile rattrape).
    """
    import hmac
    from django.conf import settings
    from . import fapshi_service

    secret = getattr(settings, 'FAPSHI_WEBHOOK_SECRET', '') or ''
    authenticated = False
    if secret:
        received = request.META.get('HTTP_X_WH_SECRET', '') or ''
        if not hmac.compare_digest(received.encode('utf-8'), secret.encode('utf-8')):
            logger.warning("Webhook Fapshi rejeté : x-wh-secret absent ou invalide")
            return Response({'error': 'forbidden'}, status=status.HTTP_403_FORBIDDEN)
        authenticated = True

    if not fapshi_service.is_configured():
        return Response({'received': True, 'ignored': 'not configured'})

    body = request.data if isinstance(request.data, dict) else {}
    payment = fapshi_service.find_payment_for_webhook(body)
    if not payment:
        logger.info("Webhook Fapshi pour une transaction inconnue : %s", str(body.get('transId', ''))[:64])
        return Response({'received': True, 'ignored': 'unknown transaction'})

    try:
        # Sans secret, n'importe qui peut appeler ce webhook avec un transId
        # connu : on garde alors la limite de 10 s par transaction (sinon des
        # appels en rafale épuisent le quota Fapshi de 6 requêtes/min et
        # bloquent la vérification légitime du client).
        payment = fapshi_service.refresh_payment(payment, force=authenticated)
    except (fapshi_service.FapshiError, ValueError):
        logger.warning("Webhook Fapshi : vérification de %s impossible, rattrapage par le cron", payment.external_id)
        return Response({'received': True, 'verified': False})
    return Response({'received': True, 'status': payment.status, 'activated': bool(payment.activated_at)})
