"""
Commande planifiée Mobile Money (Fapshi) — toutes les 10 minutes :
    python manage.py fapshi_reconcile

1. Rattrapage des paiements : Fapshi n'envoie qu'UN webhook par événement,
   sans nouvel essai. Les paiements encore CREATED/PENDING (ou FAILED : un
   lien de paiement peut être retenté jusqu'à expiration) de moins de 25 h
   sont revérifiés via GET /payment-status ; au-delà, ils sont marqués EXPIRED.
2. Fin des périodes payées : Mobile Money ne prélève pas automatiquement.
   Une période échue passe en « past_due » (bandeau « renouveler », accès
   conservé), puis au plan gratuit après FAPSHI_GRACE_DAYS jours.
"""
import time
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.subscriptions import fapshi_service
from apps.subscriptions.models import FapshiPayment, Subscription


class Command(BaseCommand):
    help = "Revérifie les paiements Mobile Money en attente et clôt les périodes Mobile Money échues."

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help="N'écrit rien.")
        parser.add_argument('--limit', type=int, default=200, help="Paiements revérifiés au maximum.")

    def handle(self, *args, **options):
        dry_run = options['dry_run']
        self._reconcile_payments(dry_run, options['limit'])
        self._close_periods(dry_run)

    def _reconcile_payments(self, dry_run, limit):
        if not fapshi_service.is_configured():
            self.stdout.write("Fapshi non configuré : pas de rattrapage des paiements.")
            return
        now = timezone.now()
        open_statuses = [FapshiPayment.STATUS_CREATED, FapshiPayment.STATUS_PENDING, FapshiPayment.STATUS_FAILED]
        base = FapshiPayment.objects.filter(
            status__in=open_statuses, activated_at__isnull=True, trans_id__isnull=False,
        )

        # Liens de plus de 25 h : une DERNIÈRE vérification avant de les clore.
        # Les marquer EXPIRED à l'aveugle perdait un paiement réussi juste avant
        # l'expiration dont le webhook et les vérifications précédentes avaient
        # échoué (Fapshi indisponible) : plus personne ne le revérifiait.
        stale = list(base.filter(created_at__lt=now - timedelta(hours=25)).order_by('created_at')[:limit])
        count_expired = 0
        for payment in stale:
            if dry_run:
                self.stdout.write(f"[dry-run] dernière vérification puis EXPIRED : {payment.external_id}")
                continue
            try:
                updated = fapshi_service.refresh_payment(payment, force=True)
            except fapshi_service.FapshiError as e:
                if e.status_code not in (400, 404):
                    # Fapshi injoignable : on réessaiera au prochain passage.
                    self.stdout.write(self.style.WARNING(f"{payment.external_id} : vérification impossible ({e})"))
                    continue
                updated = payment  # transaction inconnue chez Fapshi
            except ValueError:
                updated = payment
            if updated.activated_at or updated.status == FapshiPayment.STATUS_SUCCESSFUL:
                continue
            FapshiPayment.objects.filter(
                pk=payment.pk, activated_at__isnull=True,
                status__in=open_statuses,
            ).update(status=FapshiPayment.STATUS_EXPIRED, updated_at=timezone.now())
            count_expired += 1
            time.sleep(0.2)
        if count_expired:
            self.stdout.write(f"{count_expired} paiement(s) de plus de 25 h marqué(s) EXPIRED.")

        pending = base.filter(
            created_at__gte=now - timedelta(hours=25),
            created_at__lt=now - timedelta(minutes=3),
        ).order_by('created_at')[:limit]
        checked = activated = 0
        for payment in pending:
            if dry_run:
                self.stdout.write(f"[dry-run] vérifierait {payment.external_id} ({payment.status})")
                continue
            try:
                updated = fapshi_service.refresh_payment(payment)
            except (fapshi_service.FapshiError, ValueError) as e:
                self.stdout.write(self.style.WARNING(f"{payment.external_id} : vérification impossible ({e})"))
                continue
            checked += 1
            if updated.activated_at:
                activated += 1
            time.sleep(0.2)  # reste loin des limites de Fapshi
        self.stdout.write(self.style.SUCCESS(f"{checked} paiement(s) revérifié(s), {activated} activation(s)."))

    def _close_periods(self, dry_run):
        now = timezone.now()
        grace = timedelta(days=getattr(settings, 'FAPSHI_GRACE_DAYS', 3))
        ended = Subscription.objects.filter(
            payment_method='fapshi', status__in=['active', 'past_due'],
            current_period_end__lt=now,
        ).exclude(plan__code='free').select_related('organization', 'plan')

        for sub in ended:
            label = f"{sub.organization.name} ({sub.plan.code})"
            # Non-renouvellement demandé (cancelled_at) : pas de délai de grâce.
            if sub.cancelled_at or sub.current_period_end + grace < now:
                if dry_run:
                    self.stdout.write(f"[dry-run] retour au gratuit : {label}")
                    continue
                if sub.downgrade_to_free():
                    sub.cancelled_at = None
                    sub.save(update_fields=['cancelled_at', 'updated_at'])
                    self.stdout.write(self.style.WARNING(f"Période Mobile Money échue, retour au gratuit : {label}"))
            elif sub.status != 'past_due':
                if dry_run:
                    self.stdout.write(f"[dry-run] à renouveler : {label}")
                    continue
                sub.status = 'past_due'
                sub.save(update_fields=['status', 'updated_at'])
                self.stdout.write(f"Période Mobile Money échue, à renouveler : {label}")
