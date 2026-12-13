"""
Stripe integration service for Procura subscriptions.
Handles checkout sessions, webhooks, and customer portal.
"""
import stripe
import logging
from django.conf import settings
from django.utils import timezone
from datetime import datetime, timedelta, timezone as dt_timezone


def _ts_to_datetime(ts):
    """Timestamp Stripe (epoch UTC) -> datetime aware.

    N'utilise PAS django.utils.timezone.utc (supprimé dans Django 5.0).
    """
    return datetime.fromtimestamp(ts, tz=dt_timezone.utc)

logger = logging.getLogger(__name__)

stripe.api_key = getattr(settings, 'STRIPE_SECRET_KEY', '')
# Version d'API figée explicitement (celle de stripe==7.14). Les webhooks, eux,
# arrivent dans la version de l'endpoint : les lectures ci-dessous tolèrent
# aussi le format « basil » (2025-03-31+), cf. _invoice_subscription_id.
STRIPE_API_VERSION = '2023-10-16'
stripe.api_version = STRIPE_API_VERSION

# Devises sans centimes chez Stripe : le montant est déjà en unités entières
# (3 500 FCFA = 3500, alors que 9 € = 900). Les diviser par 100 enregistrait
# un paiement de 3 500 FCFA comme 35.
DEVISES_SANS_CENTIMES = {
    'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF',
    'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
}


def montant_stripe(montant, devise):
    """Montant Stripe (plus petite unité) -> montant réel dans la devise."""
    montant = montant or 0
    return montant if (devise or '').upper() in DEVISES_SANS_CENTIMES else montant / 100


class StripeNotConfigured(ValueError):
    """Levée quand aucune clé Stripe n'est configurée (mode local / paiement off)."""


class StripeWebhookInvalid(Exception):
    """Webhook rejeté (signature ou JSON invalide) : 400, Stripe ne rejoue pas."""


def _id_of(value):
    """Id d'un champ Stripe qui peut être un id (str) ou un objet développé (expand)."""
    if not value:
        return ''
    if isinstance(value, str):
        return value
    try:
        return value.get('id') or ''
    except AttributeError:
        return str(getattr(value, 'id', '') or '')


def _invoice_subscription_id(invoice):
    """Abonnement d'une facture, ancien format (invoice.subscription) ou
    format 2025-03-31+ (invoice.parent.subscription_details.subscription)."""
    sub_id = _id_of(invoice.get('subscription'))
    if sub_id:
        return sub_id
    parent = invoice.get('parent') or {}
    details = parent.get('subscription_details') or {}
    return _id_of(details.get('subscription'))


def _invoice_payment_intent(invoice):
    """payment_intent d'une facture (absent du format 2025-03-31+)."""
    pi = _id_of(invoice.get('payment_intent'))
    if pi:
        return pi
    try:
        for p in ((invoice.get('payments') or {}).get('data') or []):
            pi = _id_of(((p.get('payment') or {}).get('payment_intent')))
            if pi:
                return pi
    except Exception:
        pass
    return ''


def _subscription_period(stripe_sub):
    """(début, fin) de période d'un abonnement Stripe en datetime aware, ou
    (None, None). Ancien format : à la racine ; 2025-03-31+ : sur les lignes."""
    start = stripe_sub.get('current_period_start')
    end = stripe_sub.get('current_period_end')
    if not (start and end):
        items = ((stripe_sub.get('items') or {}).get('data') or [])
        if items:
            start = start or items[0].get('current_period_start')
            end = end or items[0].get('current_period_end')
    return (
        _ts_to_datetime(start) if start else None,
        _ts_to_datetime(end) if end else None,
    )


def _minute_bucket():
    """Fenêtre d'une minute pour les clés d'idempotence (double clic)."""
    return int(timezone.now().timestamp() // 60)


class StripeService:

    @staticmethod
    def _ensure_configured():
        """Recharge la clé API et vérifie que Stripe est configuré.

        La clé est lue au moment de l'appel (et non seulement à l'import) afin de
        fonctionner même si les settings sont chargés après ce module.
        """
        key = getattr(settings, 'STRIPE_SECRET_KEY', '')
        stripe.api_key = key
        if not key:
            raise StripeNotConfigured(
                "Le paiement par carte n'est pas encore activé. "
                "Configurez STRIPE_SECRET_KEY pour activer les abonnements payants."
            )

    @staticmethod
    def get_or_create_customer(organization, user):
        """Get existing Stripe customer or create one."""
        from .models import Subscription
        sub = Subscription.objects.filter(organization=organization).first()
        if sub and sub.stripe_customer_id:
            return sub.stripe_customer_id

        customer = stripe.Customer.create(
            email=user.email,
            name=organization.name,
            metadata={'organization_id': str(organization.id)},
            idempotency_key=f"customer-{organization.id}-{_minute_bucket()}",
        )
        # Enregistré tout de suite : sinon chaque checkout abandonné créait un
        # nouveau client Stripe (l'id n'était connu qu'au webhook).
        if sub:
            sub.stripe_customer_id = customer.id
            sub.save(update_fields=['stripe_customer_id', 'updated_at'])
        return customer.id

    @staticmethod
    def create_checkout_session(organization, user, plan, billing_period, success_url, cancel_url, extra_seats=0):
        """Create a Stripe Checkout Session for the given plan (+ optional seats)."""
        StripeService._ensure_configured()
        price_id = (
            plan.stripe_price_id_yearly
            if billing_period == 'yearly'
            else plan.stripe_price_id_monthly
        )
        if not price_id:
            raise ValueError(f"No Stripe price configured for plan '{plan.code}' ({billing_period})")

        customer_id = StripeService.get_or_create_customer(organization, user)

        line_items = [{'price': price_id, 'quantity': 1}]

        # Sièges supplémentaires (facturés à la quantité).
        extra_seats = int(extra_seats or 0)
        seat_price_id = (
            plan.stripe_seat_price_id_yearly
            if billing_period == 'yearly'
            else plan.stripe_seat_price_id_monthly
        )
        if extra_seats > 0 and seat_price_id:
            line_items.append({'price': seat_price_id, 'quantity': extra_seats})

        session = stripe.checkout.Session.create(
            idempotency_key=(
                f"checkout-{organization.id}-{plan.code}-{billing_period}-{extra_seats}-{_minute_bucket()}"
            ),
            customer=customer_id,
            payment_method_types=['card'],
            line_items=line_items,
            mode='subscription',
            success_url=success_url + '?session_id={CHECKOUT_SESSION_ID}',
            cancel_url=cancel_url,
            metadata={
                'organization_id': str(organization.id),
                'plan_code': plan.code,
                'billing_period': billing_period,
                'extra_seats': str(extra_seats),
                'price_id': price_id,
            },
            subscription_data={
                'metadata': {
                    'organization_id': str(organization.id),
                    'plan_code': plan.code,
                    'extra_seats': str(extra_seats),
                }
            },
            allow_promotion_codes=True,
        )
        return session

    @staticmethod
    def set_seats(organization, total_extra_seats):
        """Met à jour le nombre de sièges supplémentaires sur l'abonnement Stripe
        existant (proratisé), et synchronise Subscription.extra_seats.

        total_extra_seats = nombre de sièges AU-DELÀ de ceux inclus dans le plan.
        """
        StripeService._ensure_configured()
        try:
            sub = organization.subscription
        except Exception:
            sub = None
        if not sub or not sub.stripe_subscription_id:
            raise ValueError("Aucun abonnement payant actif : passez à un plan payant pour ajouter des sièges.")

        plan = sub.plan
        seat_price_id = (
            plan.stripe_seat_price_id_yearly
            if sub.billing_period == 'yearly'
            else plan.stripe_seat_price_id_monthly
        )
        if not seat_price_id:
            raise ValueError("Sièges supplémentaires indisponibles pour ce plan.")

        total_extra_seats = max(0, int(total_extra_seats or 0))
        stripe_sub = stripe.Subscription.retrieve(sub.stripe_subscription_id)
        items = stripe_sub['items']['data']
        seat_item = next(
            (i for i in items
             if i['price']['id'] == seat_price_id or (i['price'].get('metadata') or {}).get('kind') == 'seat'),
            None,
        )

        if total_extra_seats == 0:
            if seat_item:
                stripe.SubscriptionItem.delete(seat_item['id'], proration_behavior='create_prorations')
        elif seat_item:
            stripe.SubscriptionItem.modify(seat_item['id'], quantity=total_extra_seats, proration_behavior='create_prorations')
        else:
            stripe.SubscriptionItem.create(
                subscription=sub.stripe_subscription_id,
                price=seat_price_id,
                quantity=total_extra_seats,
                proration_behavior='create_prorations',
            )

        sub.extra_seats = total_extra_seats
        sub.save(update_fields=['extra_seats'])
        return sub

    @staticmethod
    def change_plan(organization, new_plan, billing_period=None):
        """Bascule l'abonnement Stripe existant sur le prix du nouveau plan
        (proratisé) et synchronise l'abonnement local.

        Sans cette répercussion côté Stripe, un « changement de plan » local
        laissait Stripe facturer l'ancien prix : l'app affichait Business,
        Stripe encaissait Pro.
        """
        StripeService._ensure_configured()
        try:
            sub = organization.subscription
        except Exception:
            sub = None
        if not sub or not sub.stripe_subscription_id:
            raise ValueError("Aucun abonnement Stripe actif : passez par le paiement sécurisé.")

        period = billing_period or sub.billing_period
        new_price_id = (
            new_plan.stripe_price_id_yearly if period == 'yearly'
            else new_plan.stripe_price_id_monthly
        )
        if not new_price_id:
            raise ValueError(f"Aucun prix Stripe configuré pour le plan '{new_plan.code}' ({period}).")

        stripe_sub = stripe.Subscription.retrieve(sub.stripe_subscription_id)
        items = stripe_sub['items']['data']

        # Ligne « plan » = celle qui n'est pas une ligne de siège.
        seat_price_ids = {
            sub.plan.stripe_seat_price_id_monthly,
            sub.plan.stripe_seat_price_id_yearly,
        } if sub.plan else set()
        seat_price_ids.discard('')
        plan_item = next(
            (i for i in items
             if i['price']['id'] not in seat_price_ids
             and (i['price'].get('metadata') or {}).get('kind') != 'seat'),
            None,
        )
        if plan_item is None:
            raise ValueError("Ligne d'abonnement principale introuvable côté Stripe.")

        stripe.Subscription.modify(
            sub.stripe_subscription_id,
            idempotency_key=f"change-plan-{sub.stripe_subscription_id}-{new_price_id}-{_minute_bucket()}",
            items=[{'id': plan_item['id'], 'price': new_price_id}],
            proration_behavior='create_prorations',
            cancel_at_period_end=False,
            metadata={'plan_code': new_plan.code},
        )

        sub.plan = new_plan
        sub.billing_period = period
        sub.stripe_price_id = new_price_id
        sub.cancelled_at = None  # cancel_at_period_end=False ci-dessus
        sub.save()
        return sub

    @staticmethod
    def cancel_subscription(organization, immediately=False):
        """Annule l'abonnement côté Stripe.

        - immediately=False : `cancel_at_period_end=True` (reste actif jusqu'à la
          fin de période, puis se termine — comportement attendu in-app).
        - immediately=True : suppression immédiate.
        No-op si pas d'abonnement Stripe (essai/gratuit géré côté local).

        Une erreur Stripe est PROPAGÉE : l'avaler laissait l'app afficher
        « annulé » pendant que Stripe continuait de prélever.
        """
        from .models import Subscription
        sub = Subscription.objects.filter(organization=organization).first()
        if not sub or not sub.stripe_subscription_id:
            return sub
        StripeService._ensure_configured()
        try:
            if immediately:
                stripe.Subscription.delete(sub.stripe_subscription_id)
            else:
                stripe.Subscription.modify(sub.stripe_subscription_id, cancel_at_period_end=True)
        except Exception:
            logger.exception("Annulation Stripe impossible pour %s", sub.stripe_subscription_id)
            raise
        return sub

    @staticmethod
    def create_portal_session(organization, return_url):
        """Create a Stripe customer portal session.

        Lève ValueError (→ 400 côté API) si l'organisation n'a pas encore de
        client Stripe (pas d'abonnement payant) ou si Stripe refuse le client,
        plutôt qu'une 500 alarmante.
        """
        StripeService._ensure_configured()
        try:
            customer_id = organization.subscription.stripe_customer_id
        except Exception:
            customer_id = None

        if not customer_id:
            raise ValueError("Aucun abonnement payant : pas de client Stripe à gérer.")

        try:
            session = stripe.billing_portal.Session.create(
                customer=customer_id,
                return_url=return_url,
            )
        except stripe.error.InvalidRequestError as e:
            # Client introuvable / portail non configuré → traiter comme "rien à gérer"
            logger.warning(f"Stripe portal unavailable for customer {customer_id}: {e}")
            raise ValueError("Facturation indisponible pour le moment. Réessayez plus tard ou contactez le support.")
        return session

    @staticmethod
    def handle_webhook(payload, sig_header):
        """Process a Stripe webhook event (idempotent)."""
        from django.core.cache import cache

        StripeService._ensure_configured()
        webhook_secret = getattr(settings, 'STRIPE_WEBHOOK_SECRET', '')
        if not webhook_secret:
            raise StripeNotConfigured("STRIPE_WEBHOOK_SECRET non configuré.")
        try:
            event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
        except stripe.error.SignatureVerificationError as e:
            logger.error(f"Stripe webhook signature error: {e}")
            raise StripeWebhookInvalid("Signature invalide") from e
        except ValueError as e:
            logger.error(f"Stripe webhook payload invalide: {e}")
            raise StripeWebhookInvalid("Payload invalide") from e

        event_type = event['type']

        # Idempotence : Stripe rejoue les événements (retries, incidents réseau).
        # cache.add est atomique -> un event id déjà vu est ignoré sans retraiter
        # (sinon : paiements dupliqués dans l'historique, MRR faussé).
        # Le verrou est posé avant le traitement (deux livraisons simultanées ne
        # traitent pas deux fois) mais RETIRÉ si le traitement échoue : sinon le
        # rejeu de Stripe était ignoré comme doublon et l'événement perdu.
        event_id = event.get('id')
        cache_key = f"stripe_evt_{event_id}" if event_id else None
        if cache_key and not cache.add(cache_key, 1, timeout=3 * 24 * 3600):
            logger.info(f"Stripe webhook déjà traité, ignoré : {event_id} ({event_type})")
            return event_type

        logger.info(f"Stripe webhook received: {event_type}")

        try:
            obj = event['data']['object']
            if event_type == 'checkout.session.completed':
                StripeService._handle_checkout_completed(obj)
            elif event_type == 'invoice.payment_succeeded':
                StripeService._handle_payment_succeeded(obj)
            elif event_type == 'invoice.payment_failed':
                StripeService._handle_payment_failed(obj)
            elif event_type == 'customer.subscription.deleted':
                StripeService._handle_subscription_deleted(obj)
            elif event_type == 'customer.subscription.updated':
                StripeService._handle_subscription_updated(obj)
        except Exception:
            if cache_key:
                cache.delete(cache_key)
            raise

        return event_type

    @staticmethod
    def _handle_checkout_completed(session):
        from .models import SubscriptionPlan
        from apps.accounts.models import Organization

        metadata = session.get('metadata') or {}
        org_id = metadata.get('organization_id')
        plan_code = metadata.get('plan_code')
        billing_period = metadata.get('billing_period', 'monthly')

        if not org_id or not plan_code:
            logger.error("Missing metadata in checkout.session.completed")
            return

        try:
            organization = Organization.objects.get(id=org_id)
            plan = SubscriptionPlan.objects.get(code=plan_code)
        except Exception as e:
            logger.error(f"Stripe checkout: could not find org/plan: {e}")
            return

        # `subscription`/`customer` sont des objets quand la session a été lue
        # avec expand (confirm-session) : on n'en garde que l'id.
        stripe_sub_obj = session.get('subscription')
        stripe_sub_id = _id_of(stripe_sub_obj)
        customer_id = _id_of(session.get('customer'))
        devise = (session.get('currency') or 'eur').upper()
        amount = montant_stripe(session.get('amount_total', 0), devise)
        if billing_period not in ('monthly', 'yearly'):
            billing_period = 'monthly'

        # Determine period dates from Stripe subscription
        period_start = timezone.now()
        period_end = period_start + timedelta(days=365 if billing_period == 'yearly' else 30)

        if stripe_sub_id:
            try:
                stripe_sub = (
                    stripe_sub_obj if not isinstance(stripe_sub_obj, str)
                    else stripe.Subscription.retrieve(stripe_sub_id)
                )
                start, end = _subscription_period(stripe_sub)
                if start and end:
                    period_start, period_end = start, end
            except Exception as e:
                logger.warning(f"Stripe checkout: période introuvable pour {stripe_sub_id}: {e}")

        price_id = metadata.get('price_id') or (
            plan.stripe_price_id_yearly if billing_period == 'yearly' else plan.stripe_price_id_monthly
        ) or ''
        try:
            extra_seats = int(metadata.get('extra_seats', 0) or 0)
        except (TypeError, ValueError):
            extra_seats = 0

        # Récupère le lien de la facture PDF Stripe (nécessite un appel API : le
        # checkout.session ne porte que l'id de la facture, pas ses liens).
        invoice_pdf_url, invoice_hosted_url = '', ''
        invoice_id = _id_of(session.get('invoice'))
        if invoice_id:
            try:
                stripe_invoice = stripe.Invoice.retrieve(invoice_id)
                invoice_pdf_url = stripe_invoice.get('invoice_pdf') or ''
                invoice_hosted_url = stripe_invoice.get('hosted_invoice_url') or ''
            except Exception as e:
                logger.warning(f"Could not fetch Stripe invoice {invoice_id}: {e}")

        # Historique de paiement, dédupliqué sur la facture Stripe : l'événement
        # invoice.payment_succeeded porte la MÊME facture — sans clé commune, le
        # premier règlement était compté deux fois (webhook + confirm-session).
        from .billing import activate_paid_period
        sub, _payment, created = activate_paid_period(
            organization, plan, billing_period,
            provider='stripe',
            amount=amount,
            currency=devise,
            transaction_id=invoice_id or session.get('id') or '',
            period_start=period_start,
            period_end=period_end,
            extra_seats=extra_seats,
            subscription_fields={
                'stripe_customer_id': customer_id,
                'stripe_subscription_id': stripe_sub_id,
                'stripe_price_id': price_id,
            },
            payment_fields={'stripe_payment_intent_id': _id_of(session.get('payment_intent'))},
            invoice_pdf_url=invoice_pdf_url,
            invoice_hosted_url=invoice_hosted_url,
            send_receipt=False,
        )

        # Reçu par email — seulement pour un NOUVEAU paiement (dedup txn_id :
        # confirm-session ET le webhook appellent tous deux ce chemin pour le
        # premier règlement, un seul des deux doit envoyer le reçu), dans la
        # devise réellement payée (et non « EUR » en dur).
        if created:
            StripeService._send_receipt_email(sub, amount, devise, invoice_pdf_url, invoice_hosted_url)

        logger.info(f"Subscription activated: org={org_id} plan={plan_code}")

    @staticmethod
    def _handle_payment_succeeded(invoice):
        from .models import Subscription, SubscriptionPayment
        stripe_sub_id = _invoice_subscription_id(invoice)
        if not stripe_sub_id:
            return
        try:
            sub = Subscription.objects.get(stripe_subscription_id=stripe_sub_id)
            sub.status = 'active'
            # Refresh period
            stripe_sub = stripe.Subscription.retrieve(stripe_sub_id)
            start, end = _subscription_period(stripe_sub)
            if start and end:
                sub.current_period_start = start
                sub.current_period_end = end
            sub.save()
            # Dédupliqué sur l'id de facture Stripe (retries webhook + recouvrement
            # avec checkout.session.completed pour le premier règlement).
            txn_id = invoice.get('id') or ''
            invoice_pdf_url = invoice.get('invoice_pdf') or ''
            invoice_hosted_url = invoice.get('hosted_invoice_url') or ''
            payment_defaults = dict(
                amount=montant_stripe(invoice.get('amount_paid', 0), invoice.get('currency', 'eur')),
                currency=invoice.get('currency', 'eur').upper(),
                status='completed',
                payment_method='stripe',
                stripe_payment_intent_id=_invoice_payment_intent(invoice),
                period_start=sub.current_period_start,
                period_end=sub.current_period_end,
                invoice_pdf_url=invoice_pdf_url,
                invoice_hosted_url=invoice_hosted_url,
            )
            created = True
            if txn_id:
                payment, created = SubscriptionPayment.objects.get_or_create(
                    subscription=sub, transaction_id=txn_id, defaults=payment_defaults,
                )
            else:
                SubscriptionPayment.objects.create(subscription=sub, **payment_defaults)

            # Reçu par email — seulement pour un NOUVEAU paiement (created=True),
            # jamais sur un rejeu du webhook (même txn_id déjà traité).
            if created:
                StripeService._send_receipt_email(
                    sub, payment_defaults['amount'], payment_defaults['currency'],
                    invoice_pdf_url, invoice_hosted_url,
                )
        except Subscription.DoesNotExist:
            logger.warning(f"No subscription found for stripe_sub_id={stripe_sub_id}")

    @staticmethod
    def _send_receipt_email(sub, amount, currency, invoice_pdf_url='', invoice_hosted_url=''):
        """Envoie le reçu de paiement à l'admin de l'organisation (best-effort,
        ne doit jamais faire échouer le traitement du webhook)."""
        from .billing import send_receipt_email
        send_receipt_email(sub, amount, currency, invoice_pdf_url, invoice_hosted_url)

    @staticmethod
    def _handle_payment_failed(invoice):
        """Échec de prélèvement : statut past_due + notification aux admins.

        Sans ce handler, un client dont la carte échouait gardait silencieusement
        son accès (jusqu'au subscription.updated éventuel) et personne n'était
        prévenu — churn involontaire garanti.
        """
        from .models import Subscription, SubscriptionPayment
        stripe_sub_id = _invoice_subscription_id(invoice)
        if not stripe_sub_id:
            return
        try:
            sub = Subscription.objects.get(stripe_subscription_id=stripe_sub_id)
        except Subscription.DoesNotExist:
            logger.warning(f"No subscription found for stripe_sub_id={stripe_sub_id}")
            return

        sub.status = 'past_due'
        sub.save()

        # Trace de l'échec dans l'historique (dédupliquée par facture+tentative).
        txn_id = invoice.get('id') or ''
        attempt = invoice.get('attempt_count') or 1
        if txn_id:
            SubscriptionPayment.objects.get_or_create(
                subscription=sub,
                transaction_id=f"{txn_id}#fail{attempt}",
                defaults=dict(
                    amount=montant_stripe(invoice.get('amount_due', 0), invoice.get('currency', 'eur')),
                    currency=invoice.get('currency', 'eur').upper(),
                    status='failed',
                    payment_method='stripe',
                    stripe_payment_intent_id=_invoice_payment_intent(invoice),
                ),
            )

        # Prévenir les admins/managers (push + notification in-app).
        try:
            from apps.accounts.models import CustomUser
            from apps.ai_assistant.web_push_service import send_push_to_user
            admins = CustomUser.objects.filter(
                organization=sub.organization,
                role__in=['admin', 'manager'],
                is_active=True,
            )
            for admin in admins:
                send_push_to_user(
                    admin,
                    push_type='paiement_echoue',
                    title="Échec de paiement de votre abonnement",
                    body="Le prélèvement de votre abonnement a échoué. "
                         "Mettez à jour votre moyen de paiement pour conserver l'accès.",
                    url='/settings',
                    tag=f"payment-failed-{txn_id or stripe_sub_id}",
                )
        except Exception as e:
            logger.warning(f"Notification échec de paiement impossible : {e}")

        logger.warning(f"Paiement échoué : subscription={stripe_sub_id} org={sub.organization_id}")

    @staticmethod
    def _handle_subscription_deleted(stripe_sub):
        """Fin d'abonnement Stripe : retour au plan gratuit (modèle freemium).

        Laisser le statut à 'cancelled' bloquait TOUTE l'application
        (is_active_or_trial=False -> QuotaService refuse chaque action) au lieu
        de ramener l'organisation au plan gratuit comme à l'expiration d'essai.
        """
        from .models import Subscription
        stripe_sub_id = stripe_sub.get('id')
        try:
            sub = Subscription.objects.get(stripe_subscription_id=stripe_sub_id)
            sub.cancelled_at = sub.cancelled_at or timezone.now()
            # L'abonnement Stripe n'existe plus ; on garde le customer_id pour
            # faciliter une future re-souscription.
            sub.stripe_subscription_id = ''
            sub.stripe_price_id = ''
            sub.extra_seats = 0
            sub.save()
            if not sub.downgrade_to_free():
                sub.status = 'cancelled'
                sub.save(update_fields=['status', 'updated_at'])
            logger.info(f"Subscription ended, org back to free plan: {stripe_sub_id}")
        except Subscription.DoesNotExist:
            pass

    @staticmethod
    def _handle_subscription_updated(stripe_sub):
        from .models import Subscription, SubscriptionPlan
        stripe_sub_id = stripe_sub.get('id')
        try:
            sub = Subscription.objects.get(stripe_subscription_id=stripe_sub_id)
            stripe_status = stripe_sub.get('status')
            # - trialing -> active : on n'utilise pas les essais Stripe ; 'trial'
            #   exposait un client payant à expire_trials (trial_ends_at passé).
            # - canceled -> inchangé : customer.subscription.deleted ramène au
            #   plan gratuit ; 'cancelled' bloquait toute l'app en attendant.
            # - incomplete_expired : premier paiement jamais abouti -> gratuit.
            status_map = {
                'active': 'active',
                'trialing': 'active',
                'past_due': 'past_due',
                'unpaid': 'past_due',
                'paused': 'past_due',
            }
            if stripe_status == 'incomplete_expired':
                sub.stripe_subscription_id = ''
                sub.stripe_price_id = ''
                sub.extra_seats = 0
                sub.save()
                sub.downgrade_to_free()
                logger.info(f"Abonnement Stripe jamais payé (incomplete_expired) : {stripe_sub_id}")
                return
            sub.status = status_map.get(stripe_status, sub.status)

            # Synchronise les dates de période (source de vérité : Stripe).
            try:
                start, end = _subscription_period(stripe_sub)
                if start:
                    sub.current_period_start = start
                if end:
                    sub.current_period_end = end
            except Exception as e:
                logger.warning(f"Period sync failed for {stripe_sub_id}: {e}")

            # Annulation programmée depuis le portail Stripe -> tracée localement,
            # et effacée si elle est retirée (réactivation depuis le portail).
            if stripe_sub.get('cancel_at_period_end'):
                if not sub.cancelled_at:
                    sub.cancelled_at = timezone.now()
            elif stripe_status in ('active', 'trialing', 'past_due') and sub.cancelled_at:
                sub.cancelled_at = None

            items = (stripe_sub.get('items') or {}).get('data') or []
            all_seat_price_ids = set()

            # Synchronise le PLAN depuis le price de la ligne principale : un
            # changement de formule via le portail Stripe (upgrade/downgrade)
            # doit se refléter dans l'app, sinon les modules débloqués divergent
            # de ce qui est facturé.
            try:
                price_to_plan = {}
                for p in SubscriptionPlan.objects.filter(is_active=True):
                    for pid in (p.stripe_price_id_monthly, p.stripe_price_id_yearly):
                        if pid:
                            price_to_plan[pid] = (p, 'monthly' if pid == p.stripe_price_id_monthly else 'yearly')
                    for pid in (p.stripe_seat_price_id_monthly, p.stripe_seat_price_id_yearly):
                        if pid:
                            all_seat_price_ids.add(pid)
                for it in items:
                    price = it.get('price') or {}
                    pid = price.get('id')
                    if pid in price_to_plan and (price.get('metadata') or {}).get('kind') != 'seat':
                        new_plan, period = price_to_plan[pid]
                        if sub.plan_id != new_plan.id or sub.billing_period != period:
                            logger.info(
                                f"Plan sync Stripe: org={sub.organization_id} "
                                f"{sub.plan.code}/{sub.billing_period} -> {new_plan.code}/{period}"
                            )
                        sub.plan = new_plan
                        sub.billing_period = period
                        sub.stripe_price_id = pid
                        break
            except Exception as e:
                logger.warning(f"Plan sync failed for {stripe_sub_id}: {e}")

            # Synchronise les sièges payés depuis la quantité de la ligne "siège"
            # (ex. si l'utilisateur ajuste la quantité via le portail Stripe).
            try:
                plan = sub.plan
                seat_price_ids = {
                    plan.stripe_seat_price_id_monthly,
                    plan.stripe_seat_price_id_yearly,
                } if plan else set()
                seat_price_ids |= all_seat_price_ids
                seat_price_ids.discard('')
                seat_qty = 0
                for it in items:
                    price = it.get('price') or {}
                    is_seat = price.get('id') in seat_price_ids or (price.get('metadata') or {}).get('kind') == 'seat'
                    if is_seat:
                        seat_qty += int(it.get('quantity') or 0)
                if items:  # on ne touche extra_seats que si on a bien la liste des lignes
                    sub.extra_seats = seat_qty
            except Exception as e:
                logger.warning(f"Seat sync failed for {stripe_sub_id}: {e}")

            sub.save()
        except Subscription.DoesNotExist:
            pass
