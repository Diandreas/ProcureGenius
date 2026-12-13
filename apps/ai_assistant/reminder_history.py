"""
Outil IA `get_reminder_history` : historique des relances réellement ENVOYÉES.

Répond à la suggestion « Voir l'historique des relances de ce client ? »
proposée après `smart_reminder`. Lecture seule, limitée à l'organisation de
l'utilisateur, à partir de `InvoiceReminderLog` (relances manuelles ou
automatiques journalisées à l'envoi).

Règles :
  - seules les relances journalisées avec succès comptent comme envoyées ; les
    tentatives en échec sont comptées à part ;
  - un brouillon préparé par `smart_reminder` n'est PAS une relance envoyée
    (il n'est jamais journalisé) ;
  - aucune relance trouvée -> le résultat le dit explicitement
    (`sent_count` = 0), pour que l'assistant réponde « aucune relance envoyée ».
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List

from asgiref.sync import sync_to_async

logger = logging.getLogger(__name__)

MAX_LISTED = 20

SCHEMA = {
    "description": "Historique des relances de paiement réellement ENVOYÉES (email, manuelles ou "
                   "automatiques) pour un client ou une facture : date, facture, niveau de relance. "
                   "À utiliser pour « historique des relances », « ai-je déjà relancé ce client ? », "
                   "« combien de relances pour la facture X ? ». Les brouillons préparés par "
                   "smart_reminder n'y figurent pas (ils ne sont pas envoyés).",
    "parameters": {
        "type": "object",
        "properties": {
            "client_name": {"type": "string", "description": "Nom (même partiel) du client"},
            "invoice_number": {"type": "string", "description": "Numéro de facture (ex. FA-2026-0008)"},
            "limit": {"type": "integer", "description": "Nombre de relances listées (défaut 20)"},
        },
        "required": [],
    },
}


def compute_reminder_history(params: Dict[str, Any], user_context: Dict[str, Any]) -> Dict[str, Any]:
    """Calcul synchrone (à appeler dans un sync_to_async). Retourne le résultat de l'outil."""
    from django.db.models import Q

    from apps.ai_assistant._services_core import _match_clients
    from apps.invoicing.models import Invoice, InvoiceReminderLog

    organization = user_context.get('organization') if isinstance(user_context, dict) else None
    if organization is None:
        return {'success': False, 'error': "Organisation inconnue."}
    params = params if isinstance(params, dict) else {}
    client_name = str(params.get('client_name') or '').strip()
    invoice_number = str(params.get('invoice_number') or '').strip()
    try:
        limit = max(1, min(int(params.get('limit') or MAX_LISTED), 50))
    except (TypeError, ValueError):
        limit = MAX_LISTED

    # Factures de l'organisation (champ organization, ou créateur de l'org pour
    # les factures historiques sans organisation renseignée).
    invoices = Invoice.objects.filter(Q(organization=organization)
                                      | Q(organization__isnull=True, created_by__organization=organization))
    scope: Dict[str, Any] = {}

    if invoice_number:
        invoice = (invoices.filter(invoice_number__iexact=invoice_number).first()
                   or invoices.filter(invoice_number__icontains=invoice_number).first())
        if invoice is None:
            return {'success': False, 'error': f"Aucune facture « {invoice_number} » dans votre organisation."}
        invoices = invoices.filter(pk=invoice.pk)
        scope['invoice_number'] = invoice.invoice_number
        if invoice.client_id:
            scope['client'] = invoice.client.name
    elif client_name:
        candidates = _match_clients(organization, client_name)
        if not candidates:
            return {'success': False, 'error': f"Aucun client « {client_name} » dans votre organisation."}
        if len(candidates) > 1:
            names = ", ".join(c.name for c in candidates[:5])
            return {
                'success': False,
                'ambiguous': True,
                'error': f"Plusieurs clients correspondent à « {client_name} » : {names}. Précisez lequel.",
                'data': {'candidates': [c.name for c in candidates[:5]]},
            }
        client = candidates[0]
        invoices = invoices.filter(client=client)
        scope['client'] = client.name

    logs = (InvoiceReminderLog.objects
            .filter(invoice__in=invoices)
            .select_related('invoice', 'invoice__client')
            .order_by('-sent_at'))
    sent = [lg for lg in logs if lg.success]
    failed_count = sum(1 for lg in logs if not lg.success)

    items: List[Dict[str, Any]] = []
    for lg in sent[:limit]:
        items.append({
            'date': lg.sent_at.date().isoformat() if lg.sent_at else None,
            'invoice_number': lg.invoice.invoice_number,
            'client': lg.invoice.client.name if lg.invoice.client_id else None,
            'level': lg.level,
            'channel': 'email',
            'sent_to': lg.sent_to or None,
            'triggered_by': lg.triggered_by,  # 'auto' | 'manual'
        })

    who = scope.get('invoice_number') or scope.get('client') or "votre organisation"
    if not sent:
        message = (f"Aucune relance envoyée pour {who} (historique des relances vide"
                   + (f" ; {failed_count} tentative(s) en échec" if failed_count else "")
                   + "). Les brouillons préparés par l'assistant ne sont pas des relances envoyées.")
    else:
        last = items[0]
        lines = [f"{len(sent)} relance(s) envoyée(s) pour {who}"
                 + (f" ({failed_count} tentative(s) en échec non comptées)" if failed_count else "")
                 + f". Dernière : {last['date']} ({last['invoice_number']}, niveau {last['level']})."]
        for it in items:
            mode = "automatique" if it['triggered_by'] == 'auto' else "manuelle"
            lines.append(f"- {it['date']} : {it['invoice_number']}"
                         + (f" ({it['client']})" if it['client'] and not scope.get('client') else "")
                         + f", relance n°{it['level']} par email, {mode}")
        if len(sent) > limit:
            lines.append(f"- et {len(sent) - limit} autre(s)")
        message = "\n".join(lines)

    return {
        'success': True,
        'message': message,
        'data': {
            'entity_type': 'reminder_history',
            'scope': scope or {'organization': True},
            'sent_count': len(sent),
            'failed_count': failed_count,
            'reminders': items,
        },
    }


async def get_reminder_history(params: Dict[str, Any], user_context: Dict[str, Any]) -> Dict[str, Any]:
    """Handler ActionExecutor / registre."""
    try:
        return await sync_to_async(compute_reminder_history)(params, user_context)
    except Exception as exc:  # pragma: no cover - robustesse runtime
        logger.exception("get_reminder_history: %s", exc)
        return {'success': False, 'error': "L'historique des relances n'a pas pu être lu."}
