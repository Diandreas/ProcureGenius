"""
Définition UNIQUE d'une facture « en retard ».

Le statut `overdue` n'est qu'un indicateur mis en cache (recalculé par la
commande planifiée `send_invoice_reminders` ou au `save()`) : s'il n'a pas
tourné, une facture envoyée dont l'échéance est passée reste `sent`. Compter
`status='overdue'` sous-estimait donc les retards (rapport PDF : 3 factures,
alors que 9 avaient dépassé leur échéance).

Règle métier : une facture est en retard quand elle est encore ouverte
(envoyée, en attente ou déjà marquée en retard) ET que sa date d'échéance est
antérieure à aujourd'hui. Utilisé par les rapports PDF et par l'assistant IA
pour que les deux donnent les mêmes chiffres.
"""
from django.db.models import Q
from django.utils import timezone

# Statuts d'une facture émise et non soldée (brouillon, devis, payée et
# annulée exclus).
OPEN_INVOICE_STATUSES = ('sent', 'pending', 'overdue')


def overdue_q(today=None, prefix=''):
    """Q() des factures en retard (utilisable dans .filter() / Count(filter=))."""
    today = today or timezone.localdate()
    return Q(**{
        f'{prefix}status__in': OPEN_INVOICE_STATUSES,
        f'{prefix}due_date__lt': today,
    })


def overdue_invoices(queryset, today=None):
    """Restreint un QuerySet de factures aux factures en retard."""
    return queryset.filter(overdue_q(today))


def is_invoice_overdue(invoice, today=None):
    """Même règle pour un objet déjà chargé (rapports qui travaillent en mémoire)."""
    today = today or timezone.localdate()
    due_date = getattr(invoice, 'due_date', None)
    return bool(
        due_date
        and getattr(invoice, 'status', None) in OPEN_INVOICE_STATUSES
        and due_date < today
    )
