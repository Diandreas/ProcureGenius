"""
Outil IA `business_overview` : synthèse de la situation de l'entreprise.

Utilisé pour les demandes générales (« où en suis-je ? », « j'aimerais
comprendre ma situation ») auxquelles l'assistant ne répondait que par un seul
indicateur. Un seul appel renvoie les chiffres clés, avec les MÊMES règles que
les autres outils :

  - chiffre d'affaires = factures émises (devis, brouillons et annulées
    exclus), TTC et HT, par mois civil de création (comme get_statistics et le
    tableau de bord) ; le mois en cours est signalé comme partiel ;
  - encours = solde restant dû des factures émises non soldées
    (OPEN_INVOICE_STATUSES), échues ou non ;
  - en retard = règle partagée apps/invoicing/overdue.py (overdue_q) ;
  - meilleurs clients = CA facturé depuis le 1er janvier ;
  - stock bas = StockAlertService (produits physiques actifs).

Toujours limité à l'organisation de l'utilisateur, et chaque bloc n'est
calculé que si le module correspondant est activé pour le compte (les modules
désactivés sont listés dans `not_included`).
"""
from __future__ import annotations

import calendar
import logging
from typing import Any, Dict

from asgiref.sync import sync_to_async

logger = logging.getLogger(__name__)

TOP_CLIENTS = 3
LOW_STOCK_LISTED = 5


def _module_enabled(user_context: Dict[str, Any], module: str) -> bool:
    """Même convention que tool_registry.permission_error : sans liste de
    modules dans le contexte (tests, démo), pas de restriction."""
    modules = user_context.get('modules') if isinstance(user_context, dict) else None
    return not isinstance(modules, (list, tuple, set)) or module in modules


def compute_business_overview(user_context: Dict[str, Any], today=None) -> Dict[str, Any]:
    """Calcul synchrone (à appeler dans un sync_to_async). Retourne le dict `data`."""
    from django.db.models import Count, DecimalField, Sum, Value
    from django.db.models.functions import Coalesce
    from django.utils import timezone

    from apps.ai_assistant.chart_helpers import calendar_period_range
    from apps.invoicing.overdue import OPEN_INVOICE_STATUSES, overdue_q

    organization = user_context.get('organization')
    if organization is None:
        raise ValueError("Organisation inconnue.")
    today = today or timezone.localdate()
    data: Dict[str, Any] = {
        'entity_type': 'business_overview',
        'as_of': today.isoformat(),
        'currency': (user_context.get('currency') or '').upper() or None,
        'not_included': [],
    }

    if _module_enabled(user_context, 'invoices'):
        from apps.invoicing.models import Invoice

        invoices = Invoice.objects.filter(organization=organization)
        billed = invoices.exclude(status__in=['quote', 'draft', 'cancelled'])

        def month_revenue(period: str) -> Dict[str, Any]:
            info = calendar_period_range(period, today=today)
            agg = billed.filter(created_at__gte=info['start'], created_at__lt=info['end']).aggregate(
                ttc=Sum('total_amount'), ht=Sum('subtotal'), n=Count('id'))
            return {
                'period_label': info['label'],
                'period_start': info['start_date'],
                'period_end': info['end_date'],
                'total_incl_tax': round(float(agg['ttc'] or 0), 2),
                'total_excl_tax': round(float(agg['ht'] or 0), 2),
                'invoice_count': agg['n'] or 0,
            }

        current = month_revenue('month')
        current['is_partial'] = True
        current['days_elapsed'] = today.day
        current['days_in_month'] = calendar.monthrange(today.year, today.month)[1]
        previous = month_revenue('last_month')
        previous['is_partial'] = False
        data['revenue_current_month'] = current
        data['revenue_previous_month'] = previous

        zero = Value(0, output_field=DecimalField(max_digits=15, decimal_places=2))
        open_rows = list(
            invoices.filter(status__in=OPEN_INVOICE_STATUSES)
            .annotate(paid_sum=Coalesce(Sum('payments__amount'), zero))
            .values('id', 'total_amount', 'paid_sum', 'due_date', 'status')
        )
        overdue_ids = set(invoices.filter(overdue_q(today)).values_list('id', flat=True))

        def balance(row):
            return max(float(row['total_amount'] or 0) - float(row['paid_sum'] or 0), 0.0)

        overdue_rows = [r for r in open_rows if r['id'] in overdue_ids]
        data['receivables'] = {
            'open_invoice_count': len(open_rows),
            'outstanding_balance': round(sum(balance(r) for r in open_rows), 2),
            'definition': "solde restant dû des factures émises non soldées, échues ou non",
        }
        data['overdue'] = {
            'count': len(overdue_rows),
            'balance_due': round(sum(balance(r) for r in overdue_rows), 2),
            'oldest_days_overdue': max(((today - r['due_date']).days for r in overdue_rows if r['due_date']),
                                       default=0),
            'definition': "échéance dépassée et non soldée",
        }

        year_start = calendar_period_range('year', today=today)
        top = (billed.filter(created_at__gte=year_start['start'], created_at__lt=year_start['end'])
               .exclude(client__isnull=True)
               .values('client__name')
               .annotate(total=Sum('total_amount'), n=Count('id'))
               .order_by('-total')[:TOP_CLIENTS])
        data['top_clients'] = {
            'period_label': year_start['label'],
            'period_start': year_start['start_date'],
            'period_end': year_start['end_date'],
            'basis': "CA TTC facturé",
            'items': [{'name': r['client__name'], 'total_incl_tax': round(float(r['total'] or 0), 2),
                       'invoice_count': r['n']} for r in top],
        }
    else:
        data['not_included'].append('invoices')

    if _module_enabled(user_context, 'products'):
        from apps.invoicing.stock_alerts import StockAlertService

        low = sorted(StockAlertService.check_low_stock_products(organization),
                     key=lambda p: (p.stock_quantity, p.name))
        data['low_stock'] = {
            'count': len(low),
            'out_of_stock_count': sum(1 for p in low if p.stock_quantity <= 0),
            'items': [{'name': p.name, 'reference': p.reference or '', 'stock_quantity': p.stock_quantity,
                       'low_stock_threshold': p.low_stock_threshold} for p in low[:LOW_STOCK_LISTED]],
        }
    else:
        data['not_included'].append('products')

    return data


def _summary_message(data: Dict[str, Any], user_context: Dict[str, Any]) -> str:
    from apps.ai_assistant._services_core import _money

    def money(v):
        return _money(v, user_context)

    lines = [
        f"Synthèse au {data['as_of']}. FORMAT OBLIGATOIRE DE LA RÉPONSE : 4 à 6 puces courtes reprenant "
        "TOUS les points ci-dessous, sans en omettre aucun, meilleurs clients compris (une question précise de l'utilisateur se traite dans la première puce, "
        "les autres puces restent obligatoires), en signalant que le mois en cours est partiel, puis "
        "une dernière phrase avec UNE suggestion d'action concrète :"
    ]
    cur = data.get('revenue_current_month')
    prev = data.get('revenue_previous_month')
    if cur:
        lines.append(f"- CA {cur['period_label']} (mois en cours, PARTIEL : {cur['days_elapsed']} jours sur "
                     f"{cur['days_in_month']}) : {money(cur['total_incl_tax'])} TTC, {cur['invoice_count']} facture(s)")
    if prev:
        lines.append(f"- CA {prev['period_label']} (mois complet) : {money(prev['total_incl_tax'])} TTC, "
                     f"{prev['invoice_count']} facture(s)")
    rec = data.get('receivables')
    if rec:
        lines.append(f"- Encours clients : {money(rec['outstanding_balance'])} sur "
                     f"{rec['open_invoice_count']} facture(s) non soldée(s)")
    od = data.get('overdue')
    if od:
        lines.append(f"- En retard : {od['count']} facture(s), {money(od['balance_due'])}"
                     + (f" (la plus ancienne : {od['oldest_days_overdue']} jours)" if od['count'] else ""))
    top = data.get('top_clients')
    if top and top['items']:
        names = ", ".join(f"{c['name']} ({money(c['total_incl_tax'])})" for c in top['items'])
        lines.append(f"- Meilleurs clients ({top['period_label']}) : {names}")
    low = data.get('low_stock')
    if low is not None:
        if low['count']:
            names = ", ".join(f"{p['name']} ({p['stock_quantity']}/{p['low_stock_threshold']})"
                              for p in low['items'])
            lines.append(f"- Stock bas : {low['count']} produit(s) — {names}")
        else:
            lines.append("- Stock bas : aucun produit")
    return "\n".join(lines)


async def business_overview(params: Dict[str, Any], user_context: Dict[str, Any]) -> Dict[str, Any]:
    """Handler ActionExecutor / registre : synthèse de l'activité."""
    try:
        data = await sync_to_async(compute_business_overview)(user_context)
    except ValueError as exc:
        return {'success': False, 'error': str(exc)}
    except Exception as exc:  # pragma: no cover - robustesse runtime
        logger.exception("business_overview: %s", exc)
        return {'success': False, 'error': "La synthèse de l'activité n'a pas pu être calculée."}
    return {'success': True, 'message': _summary_message(data, user_context), 'data': data}
