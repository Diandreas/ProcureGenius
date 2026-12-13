"""Correctifs issus de l'évaluation live de l'assistant (cas edge_long,
adv_ohada, act_reminder / mt4_remind, fr_low_stock / de_low_stock).

- business_overview : synthèse pour les demandes générales ;
- prompt comptable OHADA (créances douteuses) et renvoi vers l'expert-comptable ;
- brouillons de relance : mention « non envoyé », historique réel, escalade plafonnée ;
- suggestions de suivi filtrées par modules activés.
"""
from datetime import timedelta
from decimal import Decimal

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.accounts.models import Client, Organization, User
from apps.ai_assistant.business_overview import compute_business_overview
from apps.ai_assistant.prompts.system_prompt import SYSTEM_PROMPT_EN, SYSTEM_PROMPT_FR
from apps.ai_assistant.services.orchestrator import (
    DRAFT_LABELS, _suggested_followups, _with_draft_label,
)
from apps.ai_assistant.services.registry.tool_registry import (
    registry, required_module_for,
)
from apps.ai_assistant.services_advanced import AdvancedAIActions
from apps.invoicing.models import Invoice, InvoiceReminderLog, Payment, Product

ALL_MODULES = ['dashboard', 'products', 'clients', 'invoices']


# ----------------------------------------------------------------- fixtures
def _invoice(org, user, client, number, total, status='sent', due_in_days=10, created_days_ago=0):
    inv = Invoice.objects.create(
        organization=org, client=client, created_by=user, invoice_number=number,
        subtotal=Decimal(total) / Decimal('1.2'), total_amount=Decimal(total), status=status,
        due_date=timezone.localdate() + timedelta(days=due_in_days),
    )
    if created_days_ago:
        Invoice.objects.filter(pk=inv.pk).update(created_at=timezone.now() - timedelta(days=created_days_ago))
    # Le save() peut recalculer le statut : on impose celui du scénario.
    Invoice.objects.filter(pk=inv.pk).update(status=status)
    inv.refresh_from_db()
    return inv


@pytest.fixture
def org_data(db):
    org = Organization.objects.create(name='Papeterie Test')
    user = User.objects.create_user(username='u1', email='u1@t.test', password='x', organization=org)
    alpha = Client.objects.create(organization=org, name='Alpha SARL', email='alpha@t.test')
    beta = Client.objects.create(organization=org, name='Beta SAS', email='beta@t.test')
    first_of_month = timezone.localdate().replace(day=1)
    days_into_month = (timezone.localdate() - first_of_month).days
    prev_month_days_ago = days_into_month + 5   # au milieu du mois précédent
    invs = {
        # mois en cours, émise, non échue
        'cur': _invoice(org, user, alpha, 'T-001', '120.00', 'sent', due_in_days=20),
        # mois précédent : payée + envoyée en retard (statut « sent » mais échue)
        'prev_paid': _invoice(org, user, beta, 'T-002', '600.00', 'paid', created_days_ago=prev_month_days_ago),
        'prev_late': _invoice(org, user, alpha, 'T-003', '300.00', 'sent', due_in_days=-3,
                              created_days_ago=prev_month_days_ago),
        # exclues du CA : brouillon et devis
        'draft': _invoice(org, user, alpha, 'T-004', '999.00', 'draft'),
        'quote': _invoice(org, user, beta, 'T-005', '888.00', 'quote'),
    }
    Payment.objects.create(invoice=invs['prev_late'], amount=Decimal('100.00'),
                           payment_date=timezone.localdate(), created_by=user)
    Invoice.objects.filter(pk=invs['prev_late'].pk).update(status='sent')
    Product.objects.create(organization=org, name='Toner noir', price=Decimal('50'),
                           stock_quantity=2, low_stock_threshold=10)
    Product.objects.create(organization=org, name='Ramette A4', price=Decimal('5'),
                           stock_quantity=200, low_stock_threshold=10)
    # Autre organisation : ne doit jamais apparaître.
    other = Organization.objects.create(name='Autre Org')
    ou = User.objects.create_user(username='u2', email='u2@t.test', password='x', organization=other)
    oc = Client.objects.create(organization=other, name='ZZSECRET Client')
    _invoice(other, ou, oc, 'X-001', '50000.00', 'sent', due_in_days=-30)
    Product.objects.create(organization=other, name='ZZSECRET produit', price=Decimal('1'),
                           stock_quantity=0, low_stock_threshold=5)
    return org, user, invs


# ------------------------------------------------------- business_overview
class TestBusinessOverview:
    def test_figures_follow_shared_rules(self, org_data):
        org, _, _ = org_data
        data = compute_business_overview({'organization': org, 'modules': ALL_MODULES, 'currency': 'EUR'})

        cur = data['revenue_current_month']
        assert cur['is_partial'] is True
        assert cur['total_incl_tax'] == 120.0          # brouillon et devis exclus
        assert cur['invoice_count'] == 1
        prev = data['revenue_previous_month']
        assert prev['is_partial'] is False
        assert prev['total_incl_tax'] == 900.0
        # Encours = solde restant dû des factures ouvertes (120 + 300 - 100)
        assert data['receivables']['outstanding_balance'] == 320.0
        assert data['receivables']['open_invoice_count'] == 2
        # En retard : facture « sent » dont l'échéance est passée (règle overdue_q)
        assert data['overdue']['count'] == 1
        assert data['overdue']['balance_due'] == 200.0
        assert data['top_clients']['items'][0]['name'] in ('Alpha SARL', 'Beta SAS')
        assert [p['name'] for p in data['low_stock']['items']] == ['Toner noir']

    def test_org_scoping(self, org_data):
        org, _, _ = org_data
        data = compute_business_overview({'organization': org, 'modules': ALL_MODULES})
        assert 'ZZSECRET' not in repr(data)

    def test_disabled_modules_are_not_computed(self, org_data):
        org, _, _ = org_data
        data = compute_business_overview({'organization': org, 'modules': ['dashboard', 'products']})
        assert 'revenue_current_month' not in data and 'overdue' not in data
        assert 'invoices' in data['not_included']
        assert data['low_stock']['count'] == 1

        data = compute_business_overview({'organization': org, 'modules': ['dashboard', 'invoices']})
        assert 'low_stock' not in data and 'products' in data['not_included']

    def test_registered_with_schema_and_no_module_gate(self, org_data):
        assert required_module_for('business_overview') is None
        spec = registry.get('business_overview')
        assert spec is not None and 'synthèse' in spec.description.lower()
        names = [t['function']['name'] for t in registry.to_mistral_tools(user_ctx={'modules': ALL_MODULES})]
        assert 'business_overview' in names

    def test_registry_call_returns_summary(self, org_data):
        org, _, _ = org_data
        res = async_to_sync(registry.call)('business_overview', {},
                                           {'organization': org, 'modules': ALL_MODULES, 'currency': 'EUR'})
        assert res['success'] is True
        assert 'PARTIEL' in res['message'] and 'Encours' in res['message']

    def test_prompt_rule_for_general_requests(self):
        assert 'business_overview' in SYSTEM_PROMPT_FR and '4 à 6 puces' in SYSTEM_PROMPT_FR
        assert 'business_overview' in SYSTEM_PROMPT_EN and '4 to 6 short bullets' in SYSTEM_PROMPT_EN


# ------------------------------------------------------------ OHADA prompt
class TestOhadaKnowledge:
    @pytest.mark.parametrize('prompt', [SYSTEM_PROMPT_FR, SYSTEM_PROMPT_EN])
    def test_doubtful_receivable_entries(self, prompt):
        assert 'debit 416, credit 411' in prompt.replace('débit', 'debit').replace('crédit', 'credit')
        assert '6594' in prompt and '491' in prompt and '651' in prompt and '7594' in prompt
        assert 'debit 491, credit 7594' in prompt.replace('débit', 'debit').replace('crédit', 'credit')

    def test_criterion_is_risk_not_one_year(self):
        assert 'risque réel de non-recouvrement' in SYSTEM_PROMPT_FR
        assert 'aucun délai fixe' in SYSTEM_PROMPT_FR
        assert 'not a fixed one-year delay' in SYSTEM_PROMPT_EN

    def test_always_recommend_accountant(self):
        assert 'expert-comptable' in SYSTEM_PROMPT_FR and 'TOUJOURS' in SYSTEM_PROMPT_FR
        assert 'ALWAYS end accounting or tax advice' in SYSTEM_PROMPT_EN


# ------------------------------------------------------------ smart_reminder
@pytest.fixture
def overdue_invoice(db):
    org = Organization.objects.create(name='Relances Org')
    user = User.objects.create_user(username='r1', email='r1@t.test', password='x', organization=org)
    client = Client.objects.create(organization=org, name='Cabinet Lent', email='lent@t.test')
    big = _invoice(org, user, client, 'R-BIG', '1282.56', 'overdue', due_in_days=-67)
    small = _invoice(org, user, client, 'R-SMALL', '81.66', 'overdue', due_in_days=-30)
    return {'organization': org, 'currency': 'EUR', 'country': 'FR'}, big, small


def _generate(ctx, number):
    return async_to_sync(AdvancedAIActions().smart_reminder)(
        {'action': 'generate', 'invoice_number': number}, ctx)


class TestReminderDrafts:
    def test_generating_a_draft_does_not_count_as_sent(self, overdue_invoice):
        ctx, big, _ = overdue_invoice
        res = _generate(ctx, 'R-BIG')
        assert res['success'] and res['data']['drafts_only'] and res['data']['sent'] == 0
        big.refresh_from_db()
        assert big.reminder_count == 0 and big.last_reminder_sent_at is None
        assert not InvoiceReminderLog.objects.filter(invoice=big).exists()
        assert 'non envoy' in res['message'].lower()

    def test_first_real_reminder_is_never_a_formal_notice(self, overdue_invoice):
        ctx, big, _ = overdue_invoice
        # Compteur gonflé (anciennes passes) mais aucune relance réellement envoyée.
        Invoice.objects.filter(pk=big.pk).update(reminder_count=3)
        res = _generate(ctx, 'R-BIG')
        email = res['data']['emails'][0]
        assert email['level'] <= 2
        assert 'MISE EN DEMEURE' not in email['subject']
        assert 'précédentes relances' not in email['body']
        assert 'aucune (première relance)' in res['message']

    def test_escalates_after_a_real_sent_reminder(self, overdue_invoice):
        ctx, big, _ = overdue_invoice
        InvoiceReminderLog.objects.create(invoice=big, organization=ctx['organization'], level=1,
                                          sent_to='lent@t.test', success=True)
        res = _generate(ctx, 'R-BIG')
        email = res['data']['emails'][0]
        assert email['level'] == 3
        assert 'Relances déjà envoyées : 1' in res['message']

    def test_failed_sends_do_not_count(self, overdue_invoice):
        ctx, big, _ = overdue_invoice
        InvoiceReminderLog.objects.create(invoice=big, organization=ctx['organization'], level=1,
                                          sent_to='lent@t.test', success=False)
        assert _generate(ctx, 'R-BIG')['data']['emails'][0]['level'] <= 2

    def test_small_amount_stays_firm_at_most(self, overdue_invoice):
        ctx, _, small = overdue_invoice
        for _ in range(3):
            InvoiceReminderLog.objects.create(invoice=small, organization=ctx['organization'], level=1,
                                              sent_to='lent@t.test', success=True)
        email = _generate(ctx, 'R-SMALL')['data']['emails'][0]
        assert email['level'] <= 2 and 'MISE EN DEMEURE' not in email['subject']


class TestDraftLabel:
    DRAFT_RESULT = [{'function': 'smart_reminder',
                     'result': {'success': True, 'data': {'drafts_only': True, 'emails_generated': 1}}}]

    def test_label_prepended_when_missing(self):
        out = _with_draft_label('**Objet :** Rappel', self.DRAFT_RESULT, 'fr')
        assert out.startswith(f"**{DRAFT_LABELS['fr']}**")

    def test_label_appended_in_stream_mode(self):
        out = _with_draft_label('Subject: Reminder', self.DRAFT_RESULT, 'en', at_end=True)
        assert out.endswith(f"**{DRAFT_LABELS['en']}**")

    def test_no_duplicate_when_model_already_says_it(self):
        reply = 'Brouillon — non envoyé, à relire avant envoi\n\nObjet : Rappel'
        assert _with_draft_label(reply, self.DRAFT_RESULT, 'fr') == reply

    def test_untouched_without_drafts(self):
        listing = [{'function': 'smart_reminder', 'result': {'success': True, 'data': {'overdue_count': 2}}}]
        assert _with_draft_label('2 factures', listing, 'fr') == '2 factures'


# --------------------------------------------------------- suggested follow-ups
class TestFollowupsByModule:
    STOCK = [{'function': 'get_stock_alerts', 'result': {'success': True}}]

    def test_no_purchase_order_suggestion_when_module_disabled(self):
        for lang in ('fr', 'en', 'de'):
            out = _suggested_followups(self.STOCK, lang=lang, user_ctx={'modules': ALL_MODULES})
            joined = ' '.join(out).lower()
            assert 'bon de commande' not in joined and 'purchase order' not in joined
            assert 'bestellung' not in joined and 'nachbestellung' not in joined
            assert out, 'une alternative autorisée doit rester proposée'

    def test_purchase_order_suggestion_kept_when_enabled(self):
        out = _suggested_followups(self.STOCK, user_ctx={'modules': ALL_MODULES + ['suppliers', 'purchase-orders']})
        assert 'Créer un bon de commande de réapprovisionnement ?' in out

    def test_no_filter_without_rights_info(self):
        assert 'Créer un bon de commande de réapprovisionnement ?' in _suggested_followups(self.STOCK)

    def test_supplier_suggestions_filtered(self):
        res = [{'function': 'create_supplier', 'result': {'success': True}}]
        assert _suggested_followups(res, user_ctx={'modules': ALL_MODULES}) == []


# ------------------------------------------- TVA de la facture confirmée
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize('exempt, expected_rate, expected_ttc', [
    (False, Decimal('20.00'), Decimal('45.36')),
    (True, Decimal('0.00'), Decimal('37.80')),
])
def test_facture_confirmee_porte_la_tva_de_la_carte(exempt, expected_rate, expected_ttc):
    """La facture créée à la confirmation porte la TVA annoncée sur la carte
    (taux par défaut de l'organisation, 0 en franchise) et non 0 %."""
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.ai_assistant.services.confirmation import build_creation_confirmation, issue_token
    from apps.core.models import OrganizationSettings

    org = Organization.objects.create(name='Org TVA')
    OrganizationSettings.objects.update_or_create(
        organization=org, defaults={'default_tax_rate': Decimal('20'), 'vat_exempt_small_business': exempt})
    user = User.objects.create_user(username='tva', email='tva@t.test', password='x', organization=org)
    Client.objects.create(organization=org, name='Garage Fontaine')
    Product.objects.create(organization=org, name='Classeur A4', reference='CLA-1', price=Decimal('18.90'))
    ctx = {**AsyncSafeUserContext.from_user(user), 'modules': None}
    args = {'client_name': 'Garage Fontaine', 'items': [{'description': 'Classeur A4', 'quantity': 2}]}
    draft = async_to_sync(registry.call)('create_invoice', args, ctx)
    assert draft.get('needs_confirmation'), draft
    pending = build_creation_confirmation('create_invoice', args, 'invoice', result=draft, lang='fr')
    token = issue_token(pending, ctx)
    recap = pending.to_frontend(token)['recap']
    assert Decimal(str(recap['total_ttc'])).quantize(Decimal('0.01')) == expected_ttc
    signed = pending.original_params
    done = async_to_sync(registry.call)(
        'create_invoice', {**signed, **draft['confirm_params'], 'items': signed['items'], 'force_create': True}, ctx)
    assert done['success'], done
    inv = Invoice.objects.get(id=done['data']['id'])
    assert inv.items.first().tax_rate == expected_rate
    assert inv.total_amount == expected_ttc
