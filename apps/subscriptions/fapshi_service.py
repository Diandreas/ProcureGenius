"""
Paiement des abonnements par Mobile Money (Orange Money, MTN MoMo — XAF) via Fapshi.

Docs : https://docs.fapshi.com/en/api-reference/getting-started

Principes de sécurité :
- les identifiants (apiuser/apikey) restent côté serveur (settings depuis l'env) ;
- le montant est TOUJOURS calculé ici à partir du plan, jamais reçu du client ;
- le statut d'un paiement vient TOUJOURS de GET /payment-status/{transId} avec
  nos identifiants : ni le corps d'un webhook ni l'URL de retour ne suffisent ;
- un paiement n'active l'abonnement qu'une fois (verrou de ligne +
  activated_at + OneToOne vers SubscriptionPayment) ;
- les transitions de statut sont monotones (un SUCCESSFUL ne redescend jamais).

Fapshi ne prélève pas automatiquement : une période payée se termine à
current_period_end ; la commande `fapshi_reconcile` relance les vérifications
(webhooks non rejoués par Fapshi) et ramène au gratuit après le délai de grâce.
"""
import logging
import math
from decimal import Decimal, InvalidOperation
import re
import uuid
from datetime import timedelta

import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone

logger = logging.getLogger(__name__)

BASE_URLS = {
    'sandbox': 'https://sandbox.fapshi.com',
    'live': 'https://live.fapshi.com',
}
REQUEST_TIMEOUT = 30  # secondes
MIN_AMOUNT = 100      # XAF, minimum Fapshi pour un encaissement
LINK_LIFETIME = timedelta(hours=24)
# Fapshi limite GET /payment-status à 6 requêtes/min par transId.
STATUS_MIN_INTERVAL = timedelta(seconds=10)

# Le SDK officiel valide transId en ^[a-zA-Z0-9]{8,10}$ ; on reste un peu plus
# large pour ne pas casser si le format évolue, mais sans aucun caractère qui
# permettrait de sortir du chemin de l'URL.
TRANS_ID_RE = re.compile(r'^[A-Za-z0-9]{4,64}$')
EXTERNAL_ID_RE = re.compile(r'^[A-Za-z0-9\-_]{1,100}$')

FINAL_STATUSES = {'SUCCESSFUL', 'EXPIRED'}
KNOWN_STATUSES = {'CREATED', 'PENDING', 'SUCCESSFUL', 'FAILED', 'EXPIRED'}


class FapshiNotConfigured(Exception):
    """Mobile Money désactivé : FAPSHI_API_USER / FAPSHI_API_KEY absents."""


class FapshiError(Exception):
    """Erreur d'appel à l'API Fapshi (HTTP 4xx/5xx, réseau, réponse invalide)."""

    def __init__(self, message, status_code=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code

    @property
    def is_network_error(self):
        return self.status_code is None


# ── Configuration ────────────────────────────────────────────────────────────

def is_configured():
    return bool(getattr(settings, 'FAPSHI_API_USER', '') and getattr(settings, 'FAPSHI_API_KEY', ''))


def get_env():
    env = (getattr(settings, 'FAPSHI_ENV', 'sandbox') or 'sandbox').strip().lower()
    return env if env in BASE_URLS else 'sandbox'


def get_base_url():
    return BASE_URLS[get_env()]


def _ensure_configured():
    if not is_configured():
        raise FapshiNotConfigured(
            "Le paiement Mobile Money n'est pas activé "
            "(FAPSHI_API_USER et FAPSHI_API_KEY non configurés)."
        )


# ── Client HTTP bas niveau ───────────────────────────────────────────────────

def _request(method, path, payload=None):
    """Appel authentifié à l'API Fapshi. Retourne le JSON décodé.

    GET : jamais de corps (Fapshi rejette un GET avec body).
    """
    _ensure_configured()
    headers = {
        'apiuser': settings.FAPSHI_API_USER,
        'apikey': settings.FAPSHI_API_KEY,
        'Content-Type': 'application/json',
    }
    kwargs = {'headers': headers, 'timeout': REQUEST_TIMEOUT}
    if method.upper() != 'GET' and payload is not None:
        kwargs['json'] = payload
    url = f"{get_base_url()}{path}"
    try:
        resp = requests.request(method.upper(), url, **kwargs)
    except requests.RequestException as e:
        logger.warning("Fapshi %s %s : erreur réseau (%s)", method, path, e.__class__.__name__)
        raise FapshiError("Service Mobile Money injoignable.") from e

    try:
        data = resp.json()
    except ValueError:
        data = None

    if resp.status_code != 200:
        message = (data or {}).get('message') if isinstance(data, dict) else None
        logger.warning("Fapshi %s %s : HTTP %s (%s)", method, path, resp.status_code, message or '')
        raise FapshiError(message or f"Erreur Fapshi (HTTP {resp.status_code})", status_code=resp.status_code)
    if data is None:
        raise FapshiError("Réponse Fapshi illisible.", status_code=resp.status_code)
    return data


def initiate_pay(amount, external_id, user_id, redirect_url='', email='', message=''):
    """POST /initiate-pay -> {'link', 'transId', 'dateInitiated', ...}."""
    amount = int(amount)
    if amount < MIN_AMOUNT:
        raise ValueError(f"Montant Mobile Money minimum : {MIN_AMOUNT} XAF.")
    if not EXTERNAL_ID_RE.match(external_id or ''):
        raise ValueError("externalId invalide.")
    payload = {'amount': amount, 'externalId': external_id}
    if user_id and EXTERNAL_ID_RE.match(user_id):
        payload['userId'] = user_id
    if redirect_url:
        payload['redirectUrl'] = redirect_url
    if email and '@' in email:
        payload['email'] = email
    if message:
        payload['message'] = message[:200]
    data = _request('POST', '/initiate-pay', payload)
    if not isinstance(data, dict) or not data.get('link') or not data.get('transId'):
        raise FapshiError("Réponse initiate-pay incomplète.", status_code=200)
    return data


def payment_status(trans_id):
    """GET /payment-status/{transId} -> objet Transaction."""
    if not TRANS_ID_RE.match(trans_id or ''):
        raise ValueError("transId invalide.")
    data = _request('GET', f'/payment-status/{trans_id}')
    if not isinstance(data, dict):
        raise FapshiError("Réponse payment-status invalide.", status_code=200)
    return data


def expire_pay(trans_id):
    """POST /expire-pay : invalide un lien de paiement encore ouvert."""
    if not TRANS_ID_RE.match(trans_id or ''):
        raise ValueError("transId invalide.")
    return _request('POST', '/expire-pay', {'transId': trans_id})


def transactions_for_user(user_id):
    """GET /transaction/{userId} -> liste de Transaction."""
    if not EXTERNAL_ID_RE.match(user_id or ''):
        raise ValueError("userId invalide.")
    data = _request('GET', f'/transaction/{user_id}')
    return data if isinstance(data, list) else []


# ── Logique métier ───────────────────────────────────────────────────────────

# Parité fixe euro / franc CFA (BEAC) : 1 EUR = 655,957 XAF.
EUR_TO_XAF = Decimal('655.957')
XAF_ROUNDING = 100  # prix Mobile Money arrondis à la centaine de FCFA supérieure


def xaf_price(price, currency):
    """Prix en FCFA (entier) d'un tarif, ou None s'il ne peut pas être payé en Mobile Money.

    - XAF / XOF : le montant tel quel (arrondi à l'unité supérieure) ;
    - EUR : converti à la parité fixe, arrondi à la centaine supérieure
      (5,30 EUR -> 3 500 FCFA) ;
    - autre devise ou tarif nul : None.
    """
    try:
        price = Decimal(str(price or 0))
    except (InvalidOperation, ValueError):
        return None
    if price <= 0:
        return None
    cur = (currency or '').upper()
    if cur in ('XAF', 'XOF'):
        amount = int(math.ceil(price))
    elif cur == 'EUR':
        amount = int(math.ceil(price * EUR_TO_XAF / XAF_ROUNDING)) * XAF_ROUNDING
    else:
        return None
    return amount if amount >= MIN_AMOUNT else None


def mobile_money_prices(plan):
    """{'monthly': int|None, 'yearly': int|None} : prix FCFA affichés et encaissés via Fapshi."""
    yearly = plan.price_yearly if getattr(plan, 'yearly_available', True) else None
    return {
        'monthly': xaf_price(plan.price_monthly, plan.currency),
        'yearly': xaf_price(yearly, plan.currency) if yearly else None,
    }


def compute_amount(plan, billing_period):
    """Montant XAF entier dû pour le plan et la période — calculé côté serveur."""
    if billing_period not in ('monthly', 'yearly'):
        raise ValueError("Période de facturation invalide.")
    price = plan.price_yearly if billing_period == 'yearly' else plan.price_monthly
    if not price or price <= 0:
        raise ValueError("Aucun tarif payant pour ce plan et cette période.")
    amount = xaf_price(price, plan.currency)
    if amount is None:
        if (plan.currency or '').upper() not in ('XAF', 'XOF', 'EUR'):
            raise ValueError("Le paiement Mobile Money n'est pas disponible pour cette devise.")
        raise ValueError(f"Montant Mobile Money minimum : {MIN_AMOUNT} XAF.")
    return amount


def fapshi_user_id(organization):
    return f"org-{organization.id}"


def _new_external_id():
    return f"sub-{uuid.uuid4().hex[:20]}"


def _redirect_url(external_id):
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000').rstrip('/')
    return f"{frontend_url}/subscription/success?provider=fapshi&ref={external_id}"


def initiate_subscription_payment(organization, user, plan, billing_period):
    """Crée (ou réutilise) un paiement Mobile Money et retourne le FapshiPayment
    portant le lien de paiement Fapshi."""
    from .models import FapshiPayment, Subscription

    _ensure_configured()
    amount = compute_amount(plan, billing_period)

    sub = Subscription.objects.filter(organization=organization).first()
    if sub and sub.stripe_subscription_id:
        # Sinon : abonnement Stripe récurrent + période Mobile Money = double facturation.
        raise ValueError(
            "Un abonnement par carte est déjà actif : changez de plan depuis la "
            "facturation, ou annulez-le avant de payer par Mobile Money."
        )

    # Réutilise un lien encore valide pour le même achat (double clic, retour arrière) :
    # chaque initiate-pay crée une transaction distincte chez Fapshi.
    reusable = (
        FapshiPayment.objects.filter(
            organization=organization, plan=plan, billing_period=billing_period,
            amount=amount, status__in=[FapshiPayment.STATUS_CREATED, FapshiPayment.STATUS_PENDING],
            activated_at__isnull=True, created_at__gt=timezone.now() - (LINK_LIFETIME - timedelta(hours=1)),
        )
        .exclude(trans_id__isnull=True).exclude(payment_link='')
        .order_by('-created_at').first()
    )
    if reusable:
        return reusable

    external_id = _new_external_id()
    payment = FapshiPayment.objects.create(
        organization=organization,
        initiated_by=user if getattr(user, 'pk', None) else None,
        plan=plan,
        billing_period=billing_period,
        amount=amount,
        currency='XAF',
        external_id=external_id,
        fapshi_user_id=fapshi_user_id(organization),
        status=FapshiPayment.STATUS_CREATED,
    )
    period_label = 'annuel' if billing_period == 'yearly' else 'mensuel'
    try:
        data = initiate_pay(
            amount=amount,
            external_id=external_id,
            user_id=payment.fapshi_user_id,
            redirect_url=_redirect_url(external_id),
            email=getattr(user, 'email', '') or '',
            message=f"Abonnement Procura {plan.name} ({period_label})",
        )
    except FapshiError as e:
        # Un lien perdu (timeout) n'engage aucun argent : le client ne l'a pas
        # vu. On trace l'échec ; un nouvel essai créera une nouvelle référence.
        payment.status = FapshiPayment.STATUS_ERROR
        payment.error_message = (e.message or '')[:500]
        payment.save(update_fields=['status', 'error_message', 'updated_at'])
        raise

    payment.trans_id = str(data['transId'])
    payment.payment_link = data['link']
    payment.save(update_fields=['trans_id', 'payment_link', 'updated_at'])
    logger.info("Fapshi : paiement initié org=%s plan=%s %s XAF ref=%s trans=%s",
                organization.id, plan.code, amount, external_id, payment.trans_id)
    return payment


def _next_status(current, new):
    """Transition monotone : un SUCCESSFUL est acquis ; EXPIRED est final sauf
    si l'argent est finalement reçu ; FAILED peut encore réussir (un lien de
    paiement se retente jusqu'à expiration)."""
    if new not in KNOWN_STATUSES:
        return current
    if current == 'SUCCESSFUL':
        return current
    if new == 'SUCCESSFUL':
        return new
    if current == 'EXPIRED':
        return current
    return new


def refresh_payment(payment, force=False):
    """Interroge Fapshi (payment-status) et applique le résultat.

    Retourne le FapshiPayment à jour. Active l'abonnement si — et seulement si —
    Fapshi confirme SUCCESSFUL avec le bon montant et la bonne référence.
    `force=False` respecte la limite de 6 requêtes/min par transId.
    """
    from .models import FapshiPayment

    if not payment.trans_id:
        return payment
    if payment.status == FapshiPayment.STATUS_SUCCESSFUL and payment.activated_at:
        return payment
    now = timezone.now()
    if not force and payment.last_checked_at and now - payment.last_checked_at < STATUS_MIN_INTERVAL:
        return payment

    try:
        data = payment_status(payment.trans_id)
    except FapshiError as e:
        FapshiPayment.objects.filter(pk=payment.pk).update(last_checked_at=now, error_message=(e.message or '')[:500])
        payment.last_checked_at = now
        if e.status_code in (400, 404):
            logger.warning("Fapshi : transaction %s inconnue (%s)", payment.trans_id, e.status_code)
        raise
    return apply_status(payment, data)


def apply_status(payment, data):
    """Applique une réponse payment-status (obtenue par NOUS auprès de Fapshi)."""
    from .models import FapshiPayment

    remote_status = str(data.get('status') or '').upper()
    remote_trans = str(data.get('transId') or payment.trans_id)
    remote_external = data.get('externalId')
    try:
        remote_amount = int(data.get('amount'))
    except (TypeError, ValueError):
        remote_amount = None

    mismatch = None
    if remote_trans != payment.trans_id:
        mismatch = f"transId {remote_trans} != {payment.trans_id}"
    elif remote_external is not None and str(remote_external) != payment.external_id:
        mismatch = f"externalId {remote_external} != {payment.external_id}"
    elif remote_status == 'SUCCESSFUL' and remote_amount != payment.amount:
        mismatch = f"montant {remote_amount} != {payment.amount}"
    elif remote_status == 'SUCCESSFUL' and remote_external is None:
        mismatch = "externalId absent de la réponse"

    with transaction.atomic():
        locked = FapshiPayment.objects.select_for_update().get(pk=payment.pk)
        locked.last_checked_at = timezone.now()
        if mismatch:
            locked.error_message = f"Incohérence Fapshi : {mismatch}"[:500]
            locked.save(update_fields=['last_checked_at', 'error_message', 'updated_at'])
            logger.error("Fapshi : paiement %s NON activé — %s", locked.external_id, mismatch)
            return locked
        locked.status = _next_status(locked.status, remote_status)
        locked.medium = str(data.get('medium') or locked.medium or '')[:30]
        locked.financial_trans_id = str(data.get('financialTransId') or locked.financial_trans_id or '')[:100]
        locked.payer_name = str(data.get('payerName') or locked.payer_name or '')[:200]
        locked.date_confirmed = str(data.get('dateConfirmed') or locked.date_confirmed or '')[:40]
        try:
            if data.get('revenue') is not None:
                locked.revenue = int(data.get('revenue'))
        except (TypeError, ValueError):
            pass
        locked.error_message = ''
        locked.save()

        if locked.status == FapshiPayment.STATUS_SUCCESSFUL and not locked.activated_at:
            _activate_locked(locked)
    return locked


def _activate_locked(payment):
    """Active/prolonge l'abonnement pour un paiement verrouillé (select_for_update)
    confirmé SUCCESSFUL. Appelé une seule fois par paiement (activated_at)."""
    from .billing import activate_paid_period
    from .models import Subscription

    now = timezone.now()
    days = 365 if payment.billing_period == 'yearly' else 30
    # Verrou sur l'abonnement AVANT de lire la fin de période : deux paiements
    # distincts de la même organisation confirmés en même temps (deux liens
    # payés, webhook + verify) liraient sinon la même date de fin et l'un des
    # deux prolongements serait perdu (payé mais non crédité).
    sub = Subscription.objects.select_for_update().filter(organization=payment.organization).first()
    if sub and sub.stripe_subscription_id:
        # Lien Mobile Money payé APRÈS la souscription d'un abonnement par carte
        # (le garde-fou d'initiate ne vaut qu'au moment de la création du lien).
        # Activer écraserait l'abonnement Stripe, qui continuerait de prélever :
        # on N'active PAS, on trace pour remboursement / crédit manuel.
        payment.error_message = (
            "Paiement reçu alors qu'un abonnement par carte est actif : "
            "non appliqué, à rembourser ou créditer manuellement."
        )
        payment.save(update_fields=['error_message', 'updated_at'])
        logger.error("Fapshi : paiement %s (org=%s) reçu avec un abonnement Stripe actif — NON appliqué",
                     payment.external_id, payment.organization_id)
        return
    start = now
    # Renouvellement anticipé du même plan : on prolonge à partir de la fin de
    # la période déjà payée au lieu de perdre les jours restants.
    if (
        sub and sub.payment_method == 'fapshi' and sub.plan_id == payment.plan_id
        and sub.billing_period == payment.billing_period
        and sub.status in ('active', 'past_due')
        and sub.current_period_end and sub.current_period_end > now
    ):
        start = sub.current_period_end
    end = start + timedelta(days=days)

    _sub, sub_payment, _created = activate_paid_period(
        payment.organization, payment.plan, payment.billing_period,
        provider='fapshi',
        amount=payment.amount,
        currency=payment.currency or 'XAF',
        transaction_id=f"fapshi-{payment.trans_id}",
        period_start=start,
        period_end=end,
        # Les sièges supplémentaires ne sont vendus que par abonnement Stripe.
        extra_seats=0,
        payment_fields={
            'notes': (
                f"Mobile Money ({payment.medium or 'opérateur inconnu'}) — "
                f"réf. {payment.external_id}"
                + (f", opérateur {payment.financial_trans_id}" if payment.financial_trans_id else '')
            ),
        },
    )
    payment.activated_at = now
    payment.period_start = start
    payment.period_end = end
    payment.subscription_payment = sub_payment
    payment.save(update_fields=['activated_at', 'period_start', 'period_end', 'subscription_payment', 'updated_at'])
    logger.info("Fapshi : abonnement activé org=%s plan=%s jusqu'au %s (trans=%s)",
                payment.organization_id, payment.plan.code, end.date(), payment.trans_id)


def find_payment_for_webhook(body):
    """Retrouve notre paiement à partir du corps (non fiable) d'un webhook.
    Le corps sert UNIQUEMENT à savoir quelle transaction re-vérifier."""
    from .models import FapshiPayment

    if not isinstance(body, dict):
        return None
    trans_id = str(body.get('transId') or '')
    if trans_id and TRANS_ID_RE.match(trans_id):
        p = FapshiPayment.objects.filter(trans_id=trans_id).first()
        if p:
            return p
    external_id = str(body.get('externalId') or '')
    if external_id and EXTERNAL_ID_RE.match(external_id):
        return FapshiPayment.objects.filter(external_id=external_id).exclude(trans_id__isnull=True).first()
    return None
