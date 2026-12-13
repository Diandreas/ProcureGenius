"""
Services IA avancés — Features game-changer pour PME
- Devis (create_quote, convert_quote_to_invoice)
- Vérification prix marché (web search Mistral + historique interne)
- Cash flow prédictif + actions correctives
- 3-Way Matching automatique
- Relances intelligentes automatiques
"""
import logging
import re
from typing import Dict, Any, List, Optional
from decimal import Decimal
from datetime import datetime, timedelta, date
from django.utils import timezone
from django.db.models import Sum, Avg, Q, F, Count
from asgiref.sync import sync_to_async

logger = logging.getLogger(__name__)

# En dessous de ce solde (devise de l'organisation), une relance reste au plus
# « ferme » : pas de mise en demeure ni de menace de contentieux pour une
# petite somme.
_SMALL_REMINDER_AMOUNTS = {'default': 150, 'XOF': 100000, 'XAF': 100000, 'GNF': 1500000}

# Numéro de facture dans un texte libre (« FA-2026-0008 », « F2026-12 »...).
INVOICE_NUMBER_RE = re.compile(r'\b[A-Z]{1,6}-?\d{2,4}(?:-\d{1,6})+\b|\b[A-Z]{1,6}-\d{3,8}\b', re.IGNORECASE)


def _resolve_invoice_refs(organization, invoice_ref):
    """Factures de l'organisation désignées par `invoice_ref` (un ou plusieurs numéros).

    Correspondance exacte (sans casse) d'abord, puis partielle si elle ne
    désigne qu'une facture (« 0008 »). Synchrone. Renvoie
    {'invoices': [...], 'not_found': [...]}.
    """
    from apps.invoicing.models import Invoice
    refs = [m.group(0) for m in INVOICE_NUMBER_RE.finditer(invoice_ref or '')]
    if not refs:
        refs = [r for r in re.split(r'[\s,;]+|\bet\b|\band\b', invoice_ref or '') if r.strip()]
    base = Invoice.objects.filter(organization=organization).select_related('client')
    found, not_found, seen = [], [], set()
    for ref in dict.fromkeys(r.strip() for r in refs):
        inv = base.filter(invoice_number__iexact=ref).first()
        if inv is None:
            partial = list(base.filter(invoice_number__icontains=ref)[:2])
            inv = partial[0] if len(partial) == 1 else None
        if inv is None:
            not_found.append(ref)
        elif inv.pk not in seen:
            seen.add(inv.pk)
            found.append(inv)
    return {'invoices': found, 'not_found': not_found}


def _not_overdue_note(inv, today, user_context):
    """Phrase expliquant pourquoi une facture désignée n'est pas à relancer."""
    from apps.ai_assistant._services_core import _money
    if inv.status == 'paid':
        return f"La facture {inv.invoice_number} ({inv.client.name if inv.client else 'N/A'}) est déjà payée."
    if inv.status in ('draft', 'cancelled', 'quote'):
        label = {'draft': 'un brouillon', 'cancelled': 'annulée', 'quote': 'un devis'}[inv.status]
        return f"La facture {inv.invoice_number} est {label} : elle ne peut pas être relancée."
    due = inv.due_date.strftime('%d/%m/%Y') if inv.due_date else 'non renseignée'
    balance = _money(float(inv.get_balance_due() or 0), user_context)
    return (f"La facture {inv.invoice_number} ({inv.client.name if inv.client else 'N/A'}, "
            f"solde {balance}) n'est pas encore échue (échéance : {due}) : pas de relance à ce stade.")


# Prévision de trésorerie : au-delà de ce retard, une créance est incertaine
# (présentée à part, non comptée comme une entrée certaine).
UNCERTAIN_OVERDUE_DAYS = 60


class AdvancedAIActions:
    """Actions IA avancées — déléguées depuis ActionExecutor"""

    # ──────────────────────────────────────────────
    # 1. DEVIS (QUOTE)
    # ──────────────────────────────────────────────

    async def create_quote(self, params: Dict, user_context: Dict) -> Dict:
        """
        Crée un devis (facture en status 'quote').
        Le devis est éditable manuellement et convertible en facture.
        """
        from apps.invoicing.models import Invoice, InvoiceItem, Product
        from apps.accounts.models import Client
        from .entity_matcher import entity_matcher

        try:
            @sync_to_async
            def create_quote_sync():
                organization = user_context.get('organization')
                from apps.ai_assistant._services_core import _match_clients

                # ── Trouver ou créer le client ──
                client_name = params.get('client_name', '')
                client = None
                client_created = False

                client_id = (params.get('use_existing_client_id')
                             or (params.get('existing_id') if params.get('use_existing') else None)
                             or params.get('client_id'))
                candidates = []
                if not client_id and client_name and not params.get('force_create_client'):
                    candidates = _match_clients(organization, client_name)

                # ── Confirmation AVANT création (le devis n'était jamais confirmé) ──
                if not params.get('force_create'):
                    if len(candidates) > 1:
                        return {
                            'success': False, 'error': 'similar_entities_found', 'ambiguous': True,
                            'query': client_name, 'entity_type': 'client',
                            'similar_entities': [{'id': str(c.id), 'name': c.name, 'email': c.email or ''}
                                                 for c in candidates[:3]],
                            'message': f"Plusieurs clients correspondent à « {client_name} ».",
                        }
                    matched = candidates[0] if candidates else None
                    from apps.ai_assistant._services_core import _price_items, _missing_price_result
                    priced_items, missing = _price_items(organization, params.get('items', []))
                    if missing:
                        return _missing_price_result(missing, 'le devis')
                    confirm = {'use_existing_client_id': str(matched.id)} if matched else {}
                    if priced_items:
                        confirm['items'] = priced_items
                    draft = {
                        'success': False,
                        'needs_confirmation': True,
                        'entity_type': 'quote',
                        'confirm_params': confirm,
                        'matched_client': matched.name if matched else None,
                        'party_is_new': bool(client_name) and not matched and not client_id,
                        'draft_data': {
                            'client_name': matched.name if matched else client_name,
                            'items': priced_items or params.get('items', []),
                            'currency': user_context.get('currency') or None,
                            'tax_rate': params.get('tax_rate'),
                        },
                        'message': "Devis préparé, en attente de votre confirmation.",
                    }
                    return draft

                if not client_id and len(candidates) == 1:
                    client_id = str(candidates[0].id)

                if client_id:
                    client = Client.objects.get(id=client_id, organization=organization)
                elif client_name:
                    similar = []
                    if similar:
                        client = similar[0][0]
                    else:
                        # Client n'a qu'un champ `name` (company_name, first_name et
                        # last_name n'existent pas : la création échouait en silence).
                        client = Client.objects.create(
                            organization=organization,
                            name=client_name,
                            email=params.get('client_email', '') or '',
                            phone=params.get('client_phone', '') or '',
                        )
                        client_created = True

                # ── Dates ──
                due_date = params.get('due_date')
                valid_until = params.get('valid_until')
                if due_date and isinstance(due_date, str):
                    for fmt in ['%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y']:
                        try:
                            due_date = datetime.strptime(due_date, fmt).date()
                            break
                        except ValueError:
                            continue
                    else:
                        due_date = (datetime.now() + timedelta(days=30)).date()
                else:
                    due_date = (datetime.now() + timedelta(days=30)).date()

                if valid_until and isinstance(valid_until, str):
                    for fmt in ['%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y']:
                        try:
                            valid_until = datetime.strptime(valid_until, fmt).date()
                            break
                        except ValueError:
                            continue
                    else:
                        valid_until = (datetime.now() + timedelta(days=30)).date()
                elif not valid_until:
                    validity_days = params.get('validity_days', 30)
                    valid_until = (datetime.now() + timedelta(days=int(validity_days))).date()

                # ── Calcul montants ──
                from apps.ai_assistant.language import format_money
                currency = user_context.get('currency') or ''
                items_data = [dict(it) for it in (params.get('items') or []) if isinstance(it, dict)]
                # Prix absent de la demande : prix de vente du produit du catalogue
                # (sinon le devis sortait à 0). Résolu AVANT le calcul des totaux.
                for it in items_data:
                    lookup = it.get('product_name') or it.get('description')
                    product = None
                    if lookup:
                        product = (Product.objects.filter(organization=organization, name__iexact=lookup).first()
                                   or Product.objects.filter(organization=organization,
                                                             name__icontains=lookup).first())
                    it['_product'] = product
                    if product is not None and not it.get('unit_price') and product.price:
                        it['unit_price'] = float(product.price)
                # TVA PAR LIGNE, même règle que la carte de confirmation
                # (services/confirmation.compute_recap) et que create_invoice :
                # taux de la ligne, sinon taux du document, sinon 0 en franchise,
                # sinon taux par défaut de l'organisation.
                def _rate(value):
                    try:
                        return Decimal(str(value)) if value not in (None, '') else None
                    except Exception:
                        return None

                doc_rate = _rate(params.get('tax_rate'))
                if doc_rate is None:
                    try:
                        from apps.core.countries import org_tax_rate
                        if getattr(organization.settings, 'vat_exempt_small_business', False):
                            # Franchise en base : pas de TVA (comme la carte de confirmation).
                            doc_rate = Decimal('0')
                        else:
                            doc_rate = Decimal(str(org_tax_rate(organization, fallback=0) or 0))
                    except Exception:
                        doc_rate = Decimal('0')
                tax_rate = doc_rate  # taux du document (devis sans ligne, montant global)

                def _line_discount(item):
                    return _rate(item.get('discount_percent')) or Decimal('0')

                discount = _rate(params.get('discount_percent')) or Decimal('0')

                # ── Créer le devis ──
                from django.contrib.auth import get_user_model
                User = get_user_model()
                user = User.objects.get(id=user_context['id'])

                quote = Invoice(
                    status='quote',
                    title=params.get('title', f"Devis pour {client_name}"),
                    description=params.get('description', ''),
                    due_date=due_date,
                    subtotal=Decimal('0'),
                    tax_amount=Decimal('0'),
                    total_amount=Decimal('0'),
                    created_by=user,
                    client=client,
                    payment_terms=params.get('payment_terms', 'Net 30'),
                    currency=params.get('currency') or '',  # vide = devise de l'organisation (Invoice.save)
                    valid_until=valid_until,
                    quote_terms=params.get('quote_terms', ''),
                    quote_discount_percent=discount,
                    # Remise globale portée par le document : recalculate_totals
                    # la répartit au prorata pour la TVA (comme la carte).
                    discount_type='percent',
                    discount_value=discount,
                )
                quote.save()

                # ── Ajouter les items (chacun avec son taux de TVA) ──
                created_items = []
                for item_data in items_data:
                    desc = item_data.get('description', 'Article')
                    qty = Decimal(str(item_data.get('quantity', 1)))
                    price = Decimal(str(item_data.get('unit_price', 0)))
                    line_rate = _rate(item_data.get('tax_rate'))
                    line_rate = line_rate if line_rate is not None else doc_rate

                    product = item_data.get('_product')
                    if product is not None and not item_data.get('description'):
                        desc = product.name

                    inv_item = InvoiceItem.objects.create(
                        invoice=quote,
                        product=product,
                        description=desc,
                        quantity=qty,
                        unit_price=price,
                        tax_rate=line_rate,
                        discount_percent=_line_discount(item_data),
                    )
                    created_items.append({
                        'description': desc,
                        'quantity': float(qty),
                        'unit_price': float(price),
                        'tax_rate': float(line_rate),
                        'total': float(inv_item.total_price),
                    })

                if created_items:
                    # Totaux depuis les lignes : TVA = somme des TVA par ligne
                    # (apps/invoicing/vat.py), remise globale incluse.
                    quote.refresh_from_db()
                    quote.recalculate_totals()
                elif params.get('amount'):
                    # Devis sans ligne (montant global) : taux du document.
                    base = Decimal(str(params['amount']))
                    quote.subtotal = base
                    net = base - quote.discount_amount
                    quote.tax_amount = (net * tax_rate / 100).quantize(Decimal('0.01'))
                    quote.total_amount = net + quote.tax_amount
                    quote.save(update_fields=['subtotal', 'tax_amount', 'total_amount'])
                total = quote.total_amount
                subtotal = quote.subtotal
                tax_amount = quote.tax_amount

                return {
                    'success': True,
                    'message': (
                        f"Devis **{quote.invoice_number}** créé pour **{client.name if client else client_name}** : "
                        f"**{format_money(quote.total_amount, quote.currency or currency)} TTC** "
                        f"(HT {format_money(quote.subtotal - quote.discount_amount, quote.currency or currency)}, "
                        f"TVA {format_money(quote.tax_amount, quote.currency or currency)}), "
                        f"{len(created_items)} article(s), valable jusqu'au {valid_until.strftime('%d/%m/%Y')}. "
                        f"Vous pouvez le modifier depuis la page Devis ; une fois accepté, il se convertit en facture."
                    ),
                    'data': {
                        'entity_type': 'quote',
                        'id': str(quote.id),
                        'quote_number': quote.invoice_number,
                        'client': client_name,
                        'total': float(total),
                        'valid_until': valid_until.strftime('%Y-%m-%d'),
                        'items': created_items,
                        'client_created': client_created,
                        'status': 'quote',
                    }
                }

            return await create_quote_sync()

        except Exception as e:
            logger.error(f"Erreur création devis: {e}", exc_info=True)
            return {'success': False, 'error': "Le devis n'a pas pu être créé."}

    async def convert_quote_to_invoice(self, params: Dict, user_context: Dict) -> Dict:
        """Convertit un devis accepté en facture brouillon"""
        from apps.invoicing.models import Invoice

        try:
            @sync_to_async
            def convert_sync():
                organization = user_context.get('organization')
                quote_ref = params.get('quote_number') or params.get('quote_id') or params.get('invoice_number')

                if not quote_ref:
                    # Chercher le dernier devis
                    quote = Invoice.objects.filter(
                        created_by__organization=organization,
                        status='quote'
                    ).order_by('-created_at').first()
                else:
                    quote = Invoice.objects.filter(
                        Q(invoice_number__icontains=quote_ref) | Q(id__startswith=quote_ref),
                        created_by__organization=organization,
                        status='quote'
                    ).first()

                if not quote:
                    return {
                        'success': False,
                        'message': f"❌ Aucun devis trouvé{f' avec la référence {quote_ref}' if quote_ref else ''}."
                    }

                old_number = quote.invoice_number
                quote.convert_quote_to_draft()

                return {
                    'success': True,
                    'message': (
                        f"✅ Devis **{old_number}** converti en facture **{quote.invoice_number}** !\n\n"
                        f"Statut : brouillon (modifiable avant envoi).\n"
                        f"💰 Montant : **{quote.total_amount} {quote.currency}**\n"
                        f"👤 Client : **{quote.client.name if quote.client else 'N/A'}**\n\n"
                        f""
                    ),
                    'data': {
                        'entity_type': 'invoice',
                        'id': str(quote.id),
                        'old_quote_number': old_number,
                        'new_invoice_number': quote.invoice_number,
                        'total': float(quote.total_amount),
                        'status': 'draft',
                    }
                }

            return await convert_sync()

        except Exception as e:
            logger.error(f"Erreur conversion devis: {e}", exc_info=True)
            return {'success': False, 'error': "La conversion du devis n'a pas pu aboutir."}

    # ──────────────────────────────────────────────
    # 2. VÉRIFICATION PRIX MARCHÉ
    # ──────────────────────────────────────────────

    async def verify_price(self, params: Dict, user_context: Dict) -> Dict:
        """
        Vérifie un prix par rapport à :
        1. L'historique interne (derniers achats/ventes)
        2. Le marché (via web search Mistral)
        """
        from apps.invoicing.models import InvoiceItem, Product
        from apps.purchase_orders.models import PurchaseOrderItem

        try:
            if not params.get('product_name'):
                return {
                    'success': True,
                    'message': "Veuillez spécifier le nom d'un produit et son prix pour utiliser la vérification interne avancée.",
                    'data': {'entity_type': 'price_verification', 'skipped': True}
                }

            @sync_to_async
            def check_internal_price():
                organization = user_context.get('organization')
                product_name = params.get('product_name', '')
                current_price = Decimal(str(params.get('price', 0)))
                context_type = params.get('context', 'purchase')  # 'purchase' ou 'sale'

                result = {
                    'product_name': product_name,
                    'current_price': float(current_price),
                    'context': context_type,
                    'internal_history': [],
                    'alerts': [],
                }

                # ── Historique achats (PO items) ──
                po_items = PurchaseOrderItem.objects.filter(
                    purchase_order__created_by__organization=organization,
                    description__icontains=product_name,
                ).order_by('-purchase_order__created_at')[:10]

                purchase_prices = []
                for item in po_items:
                    purchase_prices.append({
                        'date': item.purchase_order.created_at.strftime('%d/%m/%Y'),
                        'price': float(item.unit_price),
                        'supplier': item.purchase_order.supplier.name if item.purchase_order.supplier else 'N/A',
                        'quantity': float(item.quantity),
                    })
                    result['internal_history'].append(
                        f"📦 {item.purchase_order.created_at.strftime('%d/%m')} — "
                        f"{float(item.unit_price)}€ chez {item.purchase_order.supplier.name if item.purchase_order.supplier else 'N/A'}"
                    )

                # ── Historique ventes (factures) ──
                inv_items = InvoiceItem.objects.filter(
                    invoice__created_by__organization=organization,
                    description__icontains=product_name,
                    invoice__status__in=['sent', 'paid'],
                ).order_by('-invoice__created_at')[:10]

                sale_prices = []
                for item in inv_items:
                    sale_prices.append({
                        'date': item.invoice.created_at.strftime('%d/%m/%Y'),
                        'price': float(item.unit_price),
                        'client': item.invoice.client.name if item.invoice.client else 'N/A',
                    })

                # ── Analyse ──
                if context_type == 'purchase' and purchase_prices:
                    avg_purchase = sum(p['price'] for p in purchase_prices) / len(purchase_prices)
                    last_price = purchase_prices[0]['price'] if purchase_prices else 0
                    deviation = ((float(current_price) - avg_purchase) / avg_purchase * 100) if avg_purchase else 0

                    result['average_price'] = round(avg_purchase, 2)
                    result['last_price'] = last_price
                    result['deviation_percent'] = round(deviation, 1)

                    if deviation > 15:
                        result['alerts'].append(
                            f"Prix supérieur de {round(deviation)} % à votre moyenne d'achat ({round(avg_purchase, 2)}€)"
                        )
                    elif deviation < -15:
                        result['alerts'].append(
                            f"Prix inférieur de {round(abs(deviation))} % à votre moyenne d'achat ({round(avg_purchase, 2)}€)"
                        )

                if context_type == 'sale' and purchase_prices:
                    avg_cost = sum(p['price'] for p in purchase_prices) / len(purchase_prices)
                    margin = ((float(current_price) - avg_cost) / avg_cost * 100) if avg_cost else 0
                    result['cost_price'] = round(avg_cost, 2)
                    result['margin_percent'] = round(margin, 1)

                    if margin < 10:
                        result['alerts'].append(
                            f"⚠️ Marge faible : {round(margin, 1)}% seulement (coût moyen: {round(avg_cost, 2)}€)"
                        )
                    elif margin < 0:
                        result['alerts'].append(
                            f"Vente à perte : prix de vente {current_price} mais le coût moyen est {round(avg_cost, 2)}€"
                        )

                # ── Produit en catalogue ──
                product = Product.objects.filter(
                    organization=organization,
                    name__icontains=product_name
                ).first()
                if product:
                    result['catalog_price'] = float(product.selling_price) if hasattr(product, 'selling_price') and product.selling_price else None
                    result['catalog_cost'] = float(product.cost_price) if hasattr(product, 'cost_price') and product.cost_price else None

                return result

            internal = await check_internal_price()

            # ── Recherche web via Mistral ──
            web_result = await self._search_market_price(
                params.get('product_name', ''),
                float(params.get('price', 0))
            )

            # ── Construire la réponse ──
            lines = [f"## 🔍 Vérification prix — {internal['product_name']}\n"]
            lines.append(f"**Prix vérifié :** {internal['current_price']}€\n")

            if internal['internal_history']:
                lines.append("### 📊 Historique interne")
                for h in internal['internal_history'][:5]:
                    lines.append(f"  {h}")
                if internal.get('average_price'):
                    lines.append(f"\n  **Moyenne :** {internal['average_price']}€ | "
                                 f"**Dernier :** {internal.get('last_price', 'N/A')}€ | "
                                 f"**Écart :** {internal.get('deviation_percent', 0)}%")
            else:
                lines.append("### 📊 Historique interne\n  _Aucun historique trouvé pour ce produit._")

            if web_result:
                lines.append(f"\n### 🌐 Prix marché (recherche web)\n{web_result}")

            if internal['alerts']:
                lines.append("\n### ⚡ Alertes")
                for alert in internal['alerts']:
                    lines.append(f"  {alert}")

            return {
                'success': True,
                'message': '\n'.join(lines),
                'data': {
                    'entity_type': 'price_verification',
                    **internal,
                    'web_search': web_result,
                }
            }

        except Exception as e:
            logger.error(f"Erreur vérification prix: {e}", exc_info=True)
            return {'success': False, 'message': f"Erreur lors de la vérification : {str(e)}"}

    async def _search_market_price(self, product_name: str, current_price: float) -> Optional[str]:
        """Utilise Mistral web search pour vérifier le prix sur le marché"""
        import os
        from django.conf import settings

        try:
            api_key = getattr(settings, 'MISTRAL_API_KEY', os.getenv('MISTRAL_API_KEY'))
            if not api_key:
                return None

            # Support mistralai v2.0+, v1.0+ and older versions
            try:
                from mistralai.client import Mistral
                client = Mistral(api_key=api_key)
            except ImportError:
                try:
                    from mistralai import Mistral
                    client = Mistral(api_key=api_key)
                except ImportError:
                    # Fallback for older versions of mistralai (v0.x)
                    from mistralai.client import MistralClient
                    client = MistralClient(api_key=api_key)

            response = client.chat.complete(
                model="mistral-large-latest",
                messages=[{
                    "role": "user",
                    "content": (
                        f"Quel est le prix moyen de '{product_name}' sur le marché en 2026 ? "
                        f"Le prix proposé est {current_price}€. "
                        f"Réponds en 3-4 lignes max : fourchette de prix constatée, "
                        f"et si {current_price}€ est dans la norme ou non. "
                        f"Format markdown."
                    )
                }],
                tools=[{"type": "web_search"}],
                tool_choice="auto",
            )

            if response and response.choices:
                return response.choices[0].message.content
            return None

        except Exception as e:
            # Ne JAMAIS exposer le détail technique (ex. erreurs de validation
            # Pydantic de l'outil web) à l'utilisateur final : message générique.
            logger.warning(f"Web search prix échouée: {e}")
            return "_Recherche web indisponible pour le moment._"

    # ──────────────────────────────────────────────
    # 3. CASH FLOW PRÉDICTIF
    # ──────────────────────────────────────────────

    async def predict_cashflow(self, params: Dict, user_context: Dict) -> Dict:
        """
        Prédit le cash flow sur 30/60/90 jours en analysant :
        - Factures clients dues (entrées prévues)
        - PO fournisseurs à payer (sorties engagées)
        - Historique des retards de paiement
        - Tendances de CA
        """
        from apps.invoicing.models import Invoice
        from apps.purchase_orders.models import PurchaseOrder

        try:
            @sync_to_async
            def compute_cashflow():
                organization = user_context.get('organization')
                horizon_days = int(params.get('horizon_days', 60))
                from django.utils import timezone as dj_tz
                from apps.invoicing.overdue import OPEN_INVOICE_STATUSES
                from apps.ai_assistant._services_core import _money
                today = dj_tz.localdate()
                horizon_date = today + timedelta(days=horizon_days)

                # Réserve affichée en tête et dans les données : Procura ne
                # connaît pas le solde bancaire.
                caveat = ("Solde bancaire non connu de Procura : cette projection ne couvre que les "
                          "créances et dettes enregistrées dans Procura.")

                # ── Entrées prévues : factures clients non soldées ──
                # - échéance dans l'horizon (ou déjà passée) ;
                # - les retards de plus de UNCERTAIN_OVERDUE_DAYS jours sont des
                #   créances INCERTAINES : présentées à part, pas comptées comme
                #   des entrées certaines.
                unpaid_invoices = Invoice.objects.filter(
                    organization=organization,
                    status__in=OPEN_INVOICE_STATUSES,
                ).select_related('client')

                expected_income = []
                uncertain_income = []
                total_income = Decimal('0')
                uncertain_total = Decimal('0')
                overdue_total = Decimal('0')
                overdue_invoices = []
                beyond_horizon_total = Decimal('0')

                for inv in unpaid_invoices:
                    balance = inv.get_balance_due()
                    if balance <= 0:
                        continue
                    days_overdue = (today - inv.due_date).days if inv.due_date and inv.due_date < today else 0
                    entry = {
                        'invoice': inv.invoice_number,
                        'client': inv.client.name if inv.client else 'N/A',
                        'amount': float(balance),
                        'due_date': inv.due_date.strftime('%d/%m/%Y') if inv.due_date else 'N/A',
                        'days_overdue': days_overdue,
                        'status': inv.status,
                    }
                    if days_overdue > UNCERTAIN_OVERDUE_DAYS:
                        uncertain_total += balance
                        uncertain_income.append(entry)
                        continue
                    if inv.due_date and inv.due_date > horizon_date:
                        beyond_horizon_total += balance
                        continue
                    total_income += balance
                    expected_income.append(entry)
                    if days_overdue > 0:
                        overdue_total += balance
                        overdue_invoices.append(entry)

                # ── Sorties engagées : PO non reçus/payés ──
                # Uniquement si le module bons de commande est activé (mêmes
                # règles que les autres outils : pas de données d'un module coupé).
                modules = user_context.get('modules') if isinstance(user_context, dict) else None
                po_enabled = not isinstance(modules, (list, tuple, set)) or 'purchase-orders' in modules
                pending_pos = PurchaseOrder.objects.filter(
                    created_by__organization=organization,
                    status__in=['draft', 'pending', 'approved', 'sent'],
                ).select_related('supplier') if po_enabled else PurchaseOrder.objects.none()

                expected_expenses = []
                total_expenses = Decimal('0')

                for po in pending_pos:
                    if po.required_date and po.required_date > horizon_date:
                        continue
                    entry = {
                        'po_number': po.po_number,
                        'supplier': po.supplier.name if po.supplier else 'N/A',
                        'amount': float(po.total_amount),
                        'due_date': po.required_date.strftime('%d/%m/%Y') if po.required_date else 'N/A',
                        'status': po.get_status_display(),
                    }
                    total_expenses += po.total_amount
                    expected_expenses.append(entry)

                # ── CA moyen mensuel (tendance) ──
                three_months_ago = today - timedelta(days=90)
                paid_last_3m = Invoice.objects.filter(
                    organization=organization,
                    status='paid',
                    created_at__gte=three_months_ago,
                ).aggregate(total=Sum('total_amount'))['total'] or Decimal('0')
                monthly_avg_revenue = paid_last_3m / 3

                # ── Projection semaine par semaine ──
                weeks = []

                def _due(e):
                    return datetime.strptime(e['due_date'], '%d/%m/%Y').date()

                for week_num in range(horizon_days // 7 + 1):
                    week_start = today + timedelta(weeks=week_num)
                    week_end = week_start + timedelta(days=6)

                    # Les retards récents (<= 60 jours) sont comptés dans la 1re
                    # semaine (à encaisser au plus vite).
                    week_income = sum(
                        e['amount'] for e in expected_income
                        if e.get('due_date') != 'N/A' and (
                            week_start <= _due(e) <= week_end
                            or (week_num == 0 and _due(e) < today))
                    )
                    week_expenses = sum(
                        e['amount'] for e in expected_expenses
                        if e.get('due_date') != 'N/A' and week_start <= _due(e) <= week_end
                    )

                    net = week_income - week_expenses
                    weeks.append({
                        'period': f"Sem. {week_start.strftime('%d/%m')} — {week_end.strftime('%d/%m')}",
                        'income': round(week_income, 2),
                        'expenses': round(week_expenses, 2),
                        'net': round(net, 2),
                        'status': "",
                    })

                # ── Actions recommandées ──
                actions = []
                to_chase = sorted(overdue_invoices + uncertain_income, key=lambda x: x['amount'], reverse=True)[:3]
                for inv in to_chase:
                    actions.append({
                        'type': 'reminder',
                        'priority': 'high',
                        'message': f"Relancer {inv['client']} : {_money(inv['amount'], user_context)} en retard de {inv['days_overdue']} jours",
                        'invoice': inv['invoice'],
                    })

                if float(total_expenses) > float(total_income):
                    deferrable_pos = sorted(expected_expenses, key=lambda x: x['amount'], reverse=True)[:2]
                    for po in deferrable_pos:
                        actions.append({
                            'type': 'defer_po',
                            'priority': 'medium',
                            'message': f"Décaler le BC {po['po_number']} ({po['supplier']}) : {_money(po['amount'], user_context)}",
                            'po_number': po['po_number'],
                        })

                # ── Construire la réponse ──
                m = lambda v: _money(v, user_context)
                net_total = float(total_income - total_expenses)
                lines = [
                    f"**Prévision de trésorerie sur {horizon_days} jours**",
                    f"{caveat} (À MENTIONNER OBLIGATOIREMENT dans la réponse.)\n",
                    "| Indicateur | Montant |",
                    "|---|---|",
                    f"| Entrées attendues (factures à échéance dans les {horizon_days} jours, dont retards de 60 jours au plus) | +{m(total_income)} |",
                    f"| dont factures déjà en retard (60 jours au plus) | {m(overdue_total)} ({len(overdue_invoices)} factures) |",
                ]
                if po_enabled:
                    lines.append(f"| Sorties engagées (bons de commande non reçus) | -{m(total_expenses)} |")
                lines += [
                    f"| Solde net projeté (hors créances incertaines) | {m(net_total)} |",
                    f"| Créances incertaines (retard de plus de {UNCERTAIN_OVERDUE_DAYS} jours, NON comptées) | {m(uncertain_total)} ({len(uncertain_income)} factures) |",
                    f"| CA encaissé moyen par mois (3 derniers mois) | {m(monthly_avg_revenue)} |",
                    "",
                ]
                if not po_enabled:
                    lines.append("Sorties : module bons de commande non activé, aucune dépense engagée n'est connue de Procura.")

                if weeks:
                    lines.append("**Projection hebdomadaire** (les retards de 60 jours au plus sont comptés en 1re semaine)")
                    lines.append("| Période | Entrées | Sorties | Net |")
                    lines.append("|---|---|---|---|")
                    for w in weeks[:8]:
                        lines.append(f"| {w['period']} | +{m(w['income'])} | -{m(w['expenses'])} | {m(w['net'])} |")

                if uncertain_income:
                    lines.append(f"\n**Créances incertaines, présentées à part ({len(uncertain_income)})** : "
                                 f"retard de plus de {UNCERTAIN_OVERDUE_DAYS} jours, encaissement non garanti")
                    for inv in sorted(uncertain_income, key=lambda x: x['days_overdue'], reverse=True)[:5]:
                        lines.append(f"- {inv['client']} : {m(inv['amount'])}, retard de {inv['days_overdue']} jours ({inv['invoice']})")

                if overdue_invoices:
                    lines.append(f"\n**Factures en retard de 60 jours au plus ({len(overdue_invoices)})**")
                    for inv in sorted(overdue_invoices, key=lambda x: x['days_overdue'], reverse=True)[:5]:
                        lines.append(f"- {inv['client']} : {m(inv['amount'])}, retard de {inv['days_overdue']} jours ({inv['invoice']})")

                if actions:
                    lines.append("\n**Actions recommandées**")
                    for i, a in enumerate(actions, 1):
                        lines.append(f"{i}. {a['message']}")

                return {
                    'success': True,
                    'message': '\n'.join(lines),
                    'data': {
                        'entity_type': 'cashflow_prediction',
                        'horizon_days': horizon_days,
                        'bank_balance_known': False,
                        'caveat': caveat,
                        'total_income': float(total_income),
                        'total_expenses': float(total_expenses),
                        'purchase_orders_included': po_enabled,
                        'balance': net_total,
                        'overdue_total': float(overdue_total),
                        'overdue_count': len(overdue_invoices),
                        'uncertain_total': float(uncertain_total),
                        'uncertain_count': len(uncertain_income),
                        'uncertain_threshold_days': UNCERTAIN_OVERDUE_DAYS,
                        'uncertain_income': uncertain_income[:10],
                        'beyond_horizon_total': float(beyond_horizon_total),
                        'monthly_avg_revenue': float(monthly_avg_revenue),
                        'weeks': weeks,
                        'actions': actions,
                        'expected_income': expected_income[:10],
                        'expected_expenses': expected_expenses[:10],
                    }
                }

            return await compute_cashflow()

        except Exception as e:
            logger.error(f"Erreur prédiction cashflow: {e}", exc_info=True)
            return {'success': False, 'message': f"Erreur lors de la prédiction : {str(e)}"}

    # ──────────────────────────────────────────────
    # 4. 3-WAY MATCHING
    # ──────────────────────────────────────────────

    async def three_way_match(self, params: Dict, user_context: Dict) -> Dict:
        """
        Compare facture fournisseur vs PO vs réception pour détecter :
        - Écarts de montants
        - Quantités non conformes
        - Doublons de factures
        - Prix anormaux
        """
        from apps.invoicing.models import Invoice, InvoiceItem
        from apps.purchase_orders.models import PurchaseOrder, PurchaseOrderItem

        try:
            @sync_to_async
            def match_sync():
                organization = user_context.get('organization')
                invoice_ref = params.get('invoice_number') or params.get('invoice_id')
                anomalies = []
                matches = []

                # ── Mode 1 : Vérifier une facture spécifique ──
                if invoice_ref:
                    invoice = Invoice.objects.filter(
                        Q(invoice_number__icontains=invoice_ref) | Q(id__startswith=invoice_ref),
                        created_by__organization=organization,
                    ).select_related('client', 'purchase_order').first()

                    if not invoice:
                        return {
                            'success': False,
                            'message': f"❌ Facture '{invoice_ref}' non trouvée."
                        }

                    # Chercher le PO associé
                    po = invoice.purchase_order
                    if not po and invoice.client:
                        # Chercher un PO avec montant similaire
                        po = PurchaseOrder.objects.filter(
                            created_by__organization=organization,
                            total_amount__range=(
                                float(invoice.total_amount) * Decimal('0.9'),
                                float(invoice.total_amount) * Decimal('1.1'),
                            ),
                        ).order_by('-created_at').first()

                    if po:
                        # Comparaison montants
                        amount_diff = float(invoice.total_amount) - float(po.total_amount)
                        if abs(amount_diff) > 0.01:
                            pct = (amount_diff / float(po.total_amount) * 100) if po.total_amount else 0
                            anomalies.append({
                                'type': 'amount_mismatch',
                                'severity': 'high' if abs(pct) > 5 else 'medium',
                                'message': f"Écart de montant : Facture {float(invoice.total_amount):,.2f}€ vs PO {float(po.total_amount):,.2f}€ (différence: {amount_diff:+,.2f}€ / {pct:+.1f}%)",
                            })

                        # Comparaison items (quantités)
                        inv_items = list(invoice.items.all())
                        po_items = list(po.items.all())

                        if len(inv_items) != len(po_items):
                            anomalies.append({
                                'type': 'item_count_mismatch',
                                'severity': 'medium',
                                'message': f"Nombre d'articles différent : Facture {len(inv_items)} vs PO {len(po_items)}",
                            })

                        matches.append({
                            'invoice': invoice.invoice_number,
                            'po': po.po_number,
                            'invoice_amount': float(invoice.total_amount),
                            'po_amount': float(po.total_amount),
                            'status': po.get_status_display(),
                        })

                # ── Mode 2 : Scanner toutes les factures récentes pour doublons ──
                else:
                    recent_invoices = Invoice.objects.filter(
                        created_by__organization=organization,
                        created_at__gte=timezone.now() - timedelta(days=90),
                    ).select_related('client').order_by('-created_at')

                    # Détection doublons (même montant, même client, même période)
                    seen = {}
                    for inv in recent_invoices:
                        key = f"{inv.client_id}_{float(inv.total_amount)}"
                        if key in seen:
                            other = seen[key]
                            days_apart = abs((inv.created_at - other.created_at).days)
                            if days_apart < 15:
                                anomalies.append({
                                    'type': 'potential_duplicate',
                                    'severity': 'high',
                                    'message': (
                                        f"Doublon potentiel : {inv.invoice_number} et {other.invoice_number} — "
                                        f"même client, même montant ({float(inv.total_amount):,.2f}€), "
                                        f"à {days_apart} jours d'écart"
                                    ),
                                })
                        else:
                            seen[key] = inv

                    # Factures sans PO associé (achats non contrôlés)
                    unmatched = Invoice.objects.filter(
                        created_by__organization=organization,
                        purchase_order__isnull=True,
                        status__in=['sent', 'paid'],
                    ).count()

                    if unmatched > 0:
                        anomalies.append({
                            'type': 'unmatched_invoices',
                            'severity': 'low',
                            'message': f"{unmatched} facture(s) sans bon de commande associé",
                        })

                # ── Construire la réponse ──
                if not anomalies and not invoice_ref:
                    return {
                        'success': True,
                        'message': "✅ **Aucune anomalie détectée** sur les 90 derniers jours. Tout est conforme !",
                        'data': {'entity_type': 'three_way_match', 'anomalies': [], 'status': 'clean'}
                    }

                lines = ["## 🔍 Résultat du contrôle 3-Way Matching\n"]

                if matches:
                    lines.append("### 📋 Correspondances trouvées")
                    for m in matches:
                        lines.append(
                            f"  - Facture **{m['invoice']}** ↔ PO **{m['po']}** "
                            f"({m['invoice_amount']:,.2f}€ vs {m['po_amount']:,.2f}€)"
                        )

                if anomalies:
                    high = [a for a in anomalies if a['severity'] == 'high']
                    medium = [a for a in anomalies if a['severity'] == 'medium']
                    low = [a for a in anomalies if a['severity'] == 'low']

                    if high:
                        lines.append(f"\n### 🔴 Anomalies critiques ({len(high)})")
                        for a in high:
                            lines.append(f"  - {a['message']}")
                    if medium:
                        lines.append(f"\n### 🟡 Anomalies moyennes ({len(medium)})")
                        for a in medium:
                            lines.append(f"  - {a['message']}")
                    if low:
                        lines.append(f"\n### 🟢 Points d'attention ({len(low)})")
                        for a in low:
                            lines.append(f"  - {a['message']}")
                else:
                    lines.append("\n✅ Aucune anomalie détectée pour cette facture.")

                return {
                    'success': True,
                    'message': '\n'.join(lines),
                    'data': {
                        'entity_type': 'three_way_match',
                        'anomalies': anomalies,
                        'matches': matches,
                        'anomaly_count': len(anomalies),
                        'high_severity_count': len([a for a in anomalies if a['severity'] == 'high']),
                    }
                }

            return await match_sync()

        except Exception as e:
            logger.error(f"Erreur 3-way matching: {e}", exc_info=True)
            return {'success': False, 'message': f"Erreur : {str(e)}"}

    # ──────────────────────────────────────────────
    # 5. RELANCES INTELLIGENTES
    # ──────────────────────────────────────────────

    async def smart_reminder(self, params: Dict, user_context: Dict) -> Dict:
        """
        Gère les relances intelligentes :
        - Liste les factures en retard
        - Génère des emails de relance adaptés au niveau de retard
        - Enregistre l'historique de relance
        """
        from apps.invoicing.models import Invoice

        try:
            @sync_to_async
            def process_reminders():
                organization = user_context.get('organization')
                action = params.get('action', 'list')  # 'list', 'generate', 'send_all'
                min_days = int(params.get('min_days_overdue', 0))
                invoice_ref = params.get('invoice_number')
                client_ref = (params.get('client_name') or '').strip()
                from django.utils import timezone as dj_tz
                from apps.invoicing.overdue import overdue_q, is_invoice_overdue
                from apps.ai_assistant._services_core import _money, _match_clients
                today = dj_tz.localdate()

                # ── Récupérer les factures en retard ──
                # Même définition que les rapports (échéance dépassée, non
                # soldée, statuts sent/pending/overdue) et TOUJOURS limitée à
                # l'organisation (FK organization, pas le créateur).
                if organization is None:
                    return {'success': False, 'error': "Organisation inconnue."}
                overdue_filter = Q(organization=organization) & overdue_q(today)
                # Un numéro de facture explicite PRIME sur le client : le
                # modèle reprenait le client de la conversation (« Cabinet
                # Durand ») en plus du numéro d'une facture d'un autre client
                # et le double filtre ne trouvait rien. On retrouve la ou les
                # factures par leur numéro, on ignore client_name / min_days
                # pour elles et on signale l'écart de client.
                notes = []
                explicit_numbers = []
                if invoice_ref:
                    explicit = _resolve_invoice_refs(organization, invoice_ref)
                    if explicit['not_found'] and not explicit['invoices']:
                        return {
                            'success': False,
                            'error': f"Facture {', '.join(explicit['not_found'])} introuvable.",
                        }
                    explicit_numbers = [inv.invoice_number for inv in explicit['invoices']]
                    for ref in explicit['not_found']:
                        notes.append(f"Facture {ref} introuvable.")
                    not_overdue = [inv for inv in explicit['invoices']
                                   if not is_invoice_overdue(inv, today)]
                    for inv in not_overdue:
                        notes.append(_not_overdue_note(inv, today, user_context))
                    if client_ref:
                        wanted = {c.id for c in _match_clients(organization, client_ref)}
                        for inv in explicit['invoices']:
                            if inv.client_id and inv.client_id not in wanted:
                                notes.append(
                                    f"La facture {inv.invoice_number} est au nom de "
                                    f"{inv.client.name} (et non de « {client_ref} ») : "
                                    f"le brouillon est préparé pour {inv.client.name}.")
                    overdue_filter &= Q(pk__in=[inv.pk for inv in explicit['invoices']])
                    min_days = 0
                elif client_ref:
                    overdue_filter &= Q(client__in=_match_clients(organization, client_ref))

                overdue = (Invoice.objects.filter(overdue_filter).select_related('client')
                           .prefetch_related('reminder_logs').order_by('due_date'))
                currency = (user_context.get('currency') or '').upper()
                small_amount = _SMALL_REMINDER_AMOUNTS.get(currency, _SMALL_REMINDER_AMOUNTS['default'])

                if min_days > 0:
                    cutoff = today - timedelta(days=min_days)
                    overdue = overdue.filter(due_date__lt=cutoff)

                invoices_data = []
                for inv in overdue:
                    days_late = (today - inv.due_date).days if inv.due_date else 0
                    balance = inv.get_balance_due()

                    # Déterminer le niveau de relance
                    if days_late <= 7:
                        level = 1
                        level_name = "Rappel amical"
                        tone = "poli"
                    elif days_late <= 21:
                        level = 2
                        level_name = "Relance ferme"
                        tone = "ferme"
                    elif days_late <= 45:
                        level = 3
                        level_name = "Mise en demeure"
                        tone = "formel"
                    else:
                        level = 4
                        level_name = "Pré-contentieux"
                        tone = "juridique"

                    # Relances RÉELLEMENT envoyées : l'historique d'envoi
                    # (InvoiceReminderLog réussis), pas le compteur
                    # `reminder_count`, qui a pu être gonflé (anciens
                    # brouillons comptés comme envois, données de test).
                    sent_logs = [log for log in inv.reminder_logs.all() if log.success]
                    sent_count = len(sent_logs)
                    last_sent = max((log.sent_at for log in sent_logs), default=None)

                    # Pas de mise en demeure ni d'ultimatum sans relance
                    # préalable : les modèles de niveau 3-4 écrivent « malgré
                    # nos précédentes relances ». Première relance : ton
                    # amical ou ferme au plus ; ensuite un niveau de plus par
                    # relance envoyée. Petit montant : jamais au-delà du ton ferme.
                    max_level = min(4, sent_count + 2)
                    if float(balance or 0) < small_amount:
                        max_level = min(max_level, 2)
                    if level > max_level:
                        level = max_level
                        level_name, tone = {1: ("Rappel amical", "poli"), 2: ("Relance ferme", "ferme"),
                                            3: ("Mise en demeure", "formel")}[level]

                    invoices_data.append({
                        'invoice_number': inv.invoice_number,
                        'client': inv.client.name if inv.client else 'N/A',
                        'client_email': inv.client.email if inv.client else '',
                        'amount': float(balance),
                        'due_date': inv.due_date.strftime('%d/%m/%Y') if inv.due_date else 'N/A',
                        'days_late': days_late,
                        'level': level,
                        'level_name': level_name,
                        'tone': tone,
                        'reminder_count': sent_count,
                        'previous_reminders_sent': sent_count,
                        'last_reminder': dj_tz.localtime(last_sent).strftime('%d/%m/%Y') if last_sent else 'Jamais',
                    })

                if not invoices_data:
                    if explicit_numbers:
                        return {
                            'success': True,
                            'message': ' '.join(notes) + " Aucune relance à préparer.",
                            'data': {'entity_type': 'smart_reminder', 'overdue_count': 0,
                                     'invoice_numbers': explicit_numbers, 'sent': 0},
                        }
                    return {
                        'success': True,
                        'message': "Aucune facture en retard : toutes les factures échues sont réglées.",
                        'data': {'entity_type': 'smart_reminder', 'overdue_count': 0}
                    }
                notes_text = ('\n' + ' '.join(notes) + '\n') if notes else ''

                total_overdue = round(sum(i['amount'] for i in invoices_data), 2)
                for inv in invoices_data:
                    inv['amount_display'] = _money(inv['amount'], user_context)

                # ── Mode liste ──
                if action == 'list':
                    lines = [
                        f"**{len(invoices_data)} facture(s) en retard — total dû : {_money(total_overdue, user_context)}**\n"
                        + notes_text,
                        "| Client | Facture | Solde dû | Échéance | Retard | Niveau | Relances |",
                        "|---|---|---|---|---|---|---|",
                    ]
                    for inv in sorted(invoices_data, key=lambda x: x['amount'], reverse=True):
                        lines.append(
                            f"| {inv['client']} | {inv['invoice_number']} | "
                            f"{inv['amount_display']} | {inv['due_date']} | {inv['days_late']} j | "
                            f"{inv['level_name']} | {inv['reminder_count']} |"
                        )

                    return {
                        'success': True,
                        'message': '\n'.join(lines),
                        'data': {
                            'entity_type': 'smart_reminder',
                            'overdue_count': len(invoices_data),
                            'total_overdue': total_overdue,
                            'currency': user_context.get('currency'),
                            'invoices': invoices_data,
                        }
                    }

                # ── Mode génération d'emails ──
                # Ce mode PRÉPARE des brouillons : aucun email n'est envoyé, on ne
                # touche donc PAS aux compteurs de relance (reminder_count,
                # last_reminder_sent_at), qui indiquaient à tort des relances
                # « envoyées » — et sur des factures d'autres organisations
                # portant le même numéro (UPDATE non filtré par organisation).
                elif action in ('generate', 'send_all'):
                    country = (user_context.get('country') or '').upper()
                    emails = [self._generate_reminder_email(inv, country=country) for inv in invoices_data]

                    lines = [
                        f"**{len(emails)} brouillon(s) de relance préparé(s) — non envoyés.** "
                        f"Total concerné : {_money(total_overdue, user_context)}. "
                        "Commencez votre réponse par la mention « Brouillon — non envoyé, à relire avant envoi » "
                        "(traduite dans la langue de réponse), puis recopiez la ligne Client, l'objet et le texte de chaque "
                        "brouillon (3 au plus) : l'utilisateur les copie dans sa messagerie, l'assistant ne peut "
                        "pas les envoyer (ne proposez pas de les envoyer). Le nombre de relances déjà envoyées "
                        "est indiqué pour chaque facture : s'il vaut 0, ne parlez d'aucune relance précédente.\n"
                        + (("Remarque à reprendre en une phrase courte après le brouillon : " + notes_text)
                           if notes_text else ''),
                    ]
                    for email, inv in zip(emails, invoices_data):
                        sent = inv['previous_reminders_sent']
                        history = (f"Relances déjà envoyées : {sent} (dernière le {inv['last_reminder']})"
                                   if sent else "Relances déjà envoyées : aucune (première relance)")
                        lines.append(f"---\n**Client :** {inv['client']} — facture {inv['invoice_number']}, "
                                     f"solde {inv['amount_display']}, {inv['days_late']} jours de retard\n"
                                     f"**À :** {email['to']}\n**Objet :** {email['subject']}\n"
                                     f"_{history} — ton : {inv['level_name'].lower()}_\n\n{email['body']}\n")

                    return {
                        'success': True,
                        'message': '\n'.join(lines),
                        'data': {
                            'entity_type': 'smart_reminder',
                            'emails_generated': len(emails),
                            'drafts_only': True,
                            'sent': 0,
                            'emails': emails,
                            'invoices': [{k: inv[k] for k in ('invoice_number', 'client', 'amount',
                                                               'amount_display', 'days_late', 'level',
                                                               'level_name', 'previous_reminders_sent')}
                                         for inv in invoices_data],
                            'notes': notes,
                        }
                    }

                return {'success': False, 'error': "Action non reconnue : utilisez 'list' ou 'generate'."}

            return await process_reminders()

        except Exception as e:
            logger.error(f"Erreur relances: {e}", exc_info=True)
            return {'success': False, 'error': "Les relances n'ont pas pu être préparées."}

    def _generate_reminder_email(self, invoice_data: Dict, country: str = '') -> Dict:
        """Génère un email de relance adapté au niveau de retard.

        Les références juridiques françaises (art. L441-10, indemnité de 40 €)
        ne sont citées que pour une organisation française.
        """
        client = invoice_data['client']
        amount = invoice_data.get('amount_display') or f"{invoice_data['amount']:,.2f}"
        inv_num = invoice_data['invoice_number']
        due_date = invoice_data['due_date']
        days_late = invoice_data['days_late']
        level = invoice_data['level']

        if level == 1:
            subject = f"Rappel — Facture {inv_num} arrivée à échéance"
            body = (
                f"Bonjour,\n\n"
                f"Sauf erreur de notre part, la facture **{inv_num}** d'un montant de **{amount}** "
                f"arrivée à échéance le **{due_date}** n'a pas encore été réglée.\n\n"
                f"Nous vous remercions de bien vouloir procéder au règlement dans les meilleurs délais.\n\n"
                f"Si le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\n"
                f"Cordialement"
            )
        elif level == 2:
            subject = f"Relance — Facture {inv_num} en retard de {days_late} jours"
            body = (
                f"Bonjour,\n\n"
                f"Nous nous permettons de vous relancer concernant la facture **{inv_num}** "
                f"d'un montant de **{amount}**, échue depuis le **{due_date}** "
                f"soit **{days_late} jours de retard**.\n\n"
                f"Merci de procéder au règlement sous **7 jours**. "
                f"En cas de difficulté, contactez-nous pour convenir d'un échéancier.\n\n"
                f"Cordialement"
            )
        elif level == 3:
            subject = f"MISE EN DEMEURE — Facture {inv_num} impayée ({days_late} jours)"
            body = (
                f"Madame, Monsieur,\n\n"
                f"Malgré nos précédentes relances, la facture **{inv_num}** d'un montant de "
                f"**{amount}** reste impayée depuis **{days_late} jours** (échéance : {due_date}).\n\n"
                f"**La présente vaut mise en demeure de payer** conformément aux conditions générales "
                f"de vente. Sans règlement sous 8 jours, nous nous réservons le droit d'appliquer "
                + ("les pénalités de retard prévues par la loi (article L441-10 du Code de commerce).\n\n"
                   if country == 'FR' else "les pénalités de retard prévues au contrat.\n\n") +
                f"Nous restons à votre disposition pour tout règlement amiable.\n\n"
                f"Veuillez agréer nos salutations distinguées."
            )
        else:
            subject = f"DERNIÈRE RELANCE AVANT PROCÉDURE — Facture {inv_num}"
            body = (
                f"Madame, Monsieur,\n\n"
                f"La facture **{inv_num}** de **{amount}** est impayée depuis **{days_late} jours**.\n\n"
                f"Sans réponse de votre part sous **48 heures**, nous transmettrons ce dossier "
                f"à notre service contentieux pour recouvrement"
                + (", avec application de :\n- Pénalités de retard (taux BCE + 10 points)\n"
                   "- Indemnité forfaitaire de recouvrement de 40 €\n\n" if country == 'FR'
                   else ", avec application des pénalités de retard prévues au contrat.\n\n") +
                f"Nous privilégions un règlement amiable et restons joignables.\n\n"
                f"Veuillez agréer nos salutations distinguées."
            )

        return {
            'to': invoice_data.get('client_email', client),
            'client': client,
            'subject': subject,
            'body': body,
            'level': level,
            'invoice_number': inv_num,
            'amount': amount,
        }
