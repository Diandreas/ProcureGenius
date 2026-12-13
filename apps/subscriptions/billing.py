"""
Activation d'une période payée, commune à tous les moyens de paiement
(Stripe, Mobile Money via Fapshi).

Un seul endroit décide de ce qu'« activer un plan payé » veut dire : plan,
statut actif, dates de période, moyen de paiement, annulation programmée
remise à zéro, ligne d'historique de paiement dédupliquée et reçu par email
envoyé une seule fois.
"""
import logging

from django.db import transaction

logger = logging.getLogger(__name__)


def send_receipt_email(sub, amount, currency, invoice_pdf_url='', invoice_hosted_url=''):
    """Envoie le reçu de paiement à l'admin de l'organisation (best-effort,
    ne doit jamais faire échouer le traitement d'un paiement)."""
    try:
        from apps.core.email_utils import send_subscription_receipt_email
        admin = sub.organization.users.filter(role='admin', is_active=True).first()
        if admin and admin.email:
            send_subscription_receipt_email(
                admin, sub.organization, sub.plan.name, amount, currency,
                invoice_pdf_url=invoice_pdf_url, invoice_hosted_url=invoice_hosted_url,
            )
    except Exception as e:
        logger.warning(f"Receipt email failed for subscription {sub.id}: {e}")


def activate_paid_period(
    organization, plan, billing_period, *,
    provider, amount, currency, transaction_id,
    period_start, period_end,
    extra_seats=None, subscription_fields=None, payment_fields=None,
    invoice_pdf_url='', invoice_hosted_url='', send_receipt=True,
):
    """Active (ou prolonge) l'abonnement de l'organisation pour une période payée.

    - provider : 'stripe' | 'fapshi' (devient Subscription.payment_method)
    - transaction_id : clé de déduplication de l'historique (facture Stripe,
      transId Fapshi). Un même transaction_id ne crée qu'UNE ligne et un seul reçu.
    - subscription_fields : champs propres au fournisseur (ids Stripe…)
    - payment_fields : champs supplémentaires de SubscriptionPayment

    Retourne (subscription, payment, created).
    """
    from .models import Subscription, SubscriptionPayment

    with transaction.atomic():
        sub = (
            Subscription.objects.select_for_update()
            .filter(organization=organization).first()
        )
        if sub is None:
            sub = Subscription(organization=organization)
        sub.plan = plan
        sub.status = 'active'
        sub.billing_period = billing_period if billing_period in ('monthly', 'yearly') else 'monthly'
        sub.payment_method = provider
        sub.current_period_start = period_start
        sub.current_period_end = period_end
        # Réabonnement : une annulation programmée antérieure ne vaut plus.
        sub.cancelled_at = None
        if extra_seats is not None:
            sub.extra_seats = max(0, int(extra_seats or 0))
        for field, value in (subscription_fields or {}).items():
            setattr(sub, field, value)
        sub.save()

        defaults = dict(
            amount=amount,
            currency=(currency or 'EUR').upper(),
            status='completed',
            payment_method=provider,
            period_start=period_start,
            period_end=period_end,
            invoice_pdf_url=invoice_pdf_url or '',
            invoice_hosted_url=invoice_hosted_url or '',
        )
        defaults.update(payment_fields or {})
        if transaction_id:
            payment, created = SubscriptionPayment.objects.get_or_create(
                subscription=sub, transaction_id=transaction_id, defaults=defaults,
            )
        else:
            payment, created = SubscriptionPayment.objects.create(subscription=sub, **defaults), True

    # Reçu par email — seulement pour un NOUVEAU paiement, après validation de
    # la transaction englobante (un SMTP lent ne doit pas garder les verrous,
    # et aucun reçu ne part pour une activation annulée par un rollback).
    if created and send_receipt:
        amount_, currency_ = defaults['amount'], defaults['currency']
        transaction.on_commit(lambda: send_receipt_email(
            sub, amount_, currency_, invoice_pdf_url, invoice_hosted_url,
        ))

    logger.info(
        "Période payée activée : org=%s plan=%s période=%s fournisseur=%s txn=%s",
        organization.id, plan.code, billing_period, provider, transaction_id,
    )
    return sub, payment, created
