"""Relance d'une facture précise en conversation multi-tours.

Bug : après une conversation sur le Cabinet Durand Avocats, « Envoie une
relance pour la facture FA-2026-0008 » (facture du Cabinet médical des
Brotteaux) n'aboutissait qu'à « elle appartient à Brotteaux (et non Cabinet
Durand Avocats), voulez-vous que je prépare une relance ? ». Le modèle
reprenait le client de la conversation, et smart_reminder filtrait à la fois
sur ce client ET sur le numéro : aucun résultat.

Règle : un numéro de facture explicite prime toujours sur le client ; l'écart
est signalé, le brouillon est préparé, rien n'est envoyé.
"""
from datetime import timedelta
from decimal import Decimal

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.accounts.models import Client, Organization, User
from apps.ai_assistant.prompts.system_prompt import SYSTEM_PROMPT_EN, SYSTEM_PROMPT_FR
from apps.ai_assistant.services_advanced import AdvancedAIActions, _resolve_invoice_refs
from apps.invoicing.models import Invoice, InvoiceReminderLog


def _invoice(org, client, number, total, due_in_days, status='sent'):
    inv = Invoice.objects.create(
        organization=org, client=client, invoice_number=number,
        created_by=User.objects.filter(organization=org).first(),
        subtotal=Decimal(total) / Decimal('1.2'), total_amount=Decimal(total), status=status,
        due_date=timezone.localdate() + timedelta(days=due_in_days))
    Invoice.objects.filter(pk=inv.pk).update(status=status)
    inv.refresh_from_db()
    return inv


@pytest.fixture
def data(db):
    org = Organization.objects.create(name='Papeterie MT')
    User.objects.create_user(username='mt1', email='mt1@t.test', password='x', organization=org)
    durand = Client.objects.create(organization=org, name='Cabinet Durand Avocats', email='d@t.test')
    brotteaux = Client.objects.create(organization=org, name='Cabinet médical des Brotteaux',
                                      email='b@t.test')
    inv = {
        'durand': _invoice(org, durand, 'FA-2026-0003', '1776.72', -74),
        'brot': _invoice(org, brotteaux, 'FA-2026-0008', '1282.56', -67, status='overdue'),
        'brot2': _invoice(org, brotteaux, 'FA-2026-0016', '540.00', -20),
        'future': _invoice(org, brotteaux, 'FA-2026-0020', '300.00', 15),
        'paid': _invoice(org, durand, 'FA-2026-0021', '300.00', -15, status='paid'),
    }
    # Autre organisation, même numéro : jamais visible.
    other = Organization.objects.create(name='Autre org')
    User.objects.create_user(username='mt2', email='mt2@t.test', password='x', organization=other)
    oc = Client.objects.create(organization=other, name='Cabinet Durand Avocats')
    _invoice(other, oc, 'FA-2026-0008', '9999.00', -67)
    ctx = {'organization': org, 'currency': 'EUR', 'country': 'FR'}
    return ctx, inv


def _remind(ctx, **params):
    return async_to_sync(AdvancedAIActions().smart_reminder)({'action': 'generate', **params}, ctx)


class TestExplicitInvoiceWins:
    def test_invoice_number_with_conversation_client_drafts_for_the_real_client(self, data):
        ctx, inv = data
        res = _remind(ctx, invoice_number='FA-2026-0008', client_name='Cabinet Durand Avocats')
        assert res['success'], res
        assert res['data']['emails_generated'] == 1 and res['data']['sent'] == 0
        draft = res['data']['invoices'][0]
        assert draft['invoice_number'] == 'FA-2026-0008'
        assert draft['client'] == 'Cabinet médical des Brotteaux'
        assert draft['amount_display'].replace(' ', ' ').replace('\xa0', ' ') == '1 282,56 €'
        assert draft['days_late'] == 67
        # Aucune relance envoyée : niveau plafonné (pas de mise en demeure).
        assert draft['level'] <= 2
        assert 'MISE EN DEMEURE' not in res['data']['emails'][0]['subject']
        # L'écart de client est signalé, sans bloquer.
        assert any('Brotteaux' in n and 'Durand' in n for n in res['data']['notes'])
        assert 'Cabinet médical des Brotteaux' in res['message']
        assert '9999' not in res['message']

    def test_drafting_never_sends_nor_touches_counters(self, data):
        ctx, inv = data
        Invoice.objects.filter(pk=inv['brot'].pk).update(reminder_count=2)
        _remind(ctx, invoice_number='FA-2026-0008', client_name='Durand')
        inv['brot'].refresh_from_db()
        assert inv['brot'].reminder_count == 2
        assert inv['brot'].last_reminder_sent_at is None
        assert not InvoiceReminderLog.objects.filter(invoice=inv['brot']).exists()

    def test_min_days_filter_does_not_hide_an_explicit_invoice(self, data):
        ctx, _ = data
        res = _remind(ctx, invoice_number='FA-2026-0016', min_days_overdue=60)
        assert res['success'] and res['data']['emails_generated'] == 1

    def test_several_invoice_numbers(self, data):
        ctx, _ = data
        res = _remind(ctx, invoice_number='FA-2026-0008 et FA-2026-0016')
        assert {i['invoice_number'] for i in res['data']['invoices']} == {'FA-2026-0008', 'FA-2026-0016'}

    def test_exact_number_is_preferred_over_partial_match(self, data):
        ctx, inv = data
        refs = _resolve_invoice_refs(ctx['organization'], 'fa-2026-0008')
        assert [i.pk for i in refs['invoices']] == [inv['brot'].pk]

    def test_not_yet_due_invoice_explains_instead_of_saying_all_paid(self, data):
        ctx, _ = data
        res = _remind(ctx, invoice_number='FA-2026-0020')
        assert res['success']
        assert "pas encore échue" in res['message']
        assert 'toutes les factures échues sont réglées' not in res['message']

    def test_paid_invoice(self, data):
        ctx, _ = data
        res = _remind(ctx, invoice_number='FA-2026-0021')
        assert 'déjà payée' in res['message']

    def test_unknown_invoice(self, data):
        ctx, _ = data
        res = _remind(ctx, invoice_number='FA-2026-9999')
        assert not res['success'] and 'introuvable' in res['error']

    def test_client_only_still_filters_by_client(self, data):
        ctx, _ = data
        res = _remind(ctx, client_name='Durand')
        assert [i['invoice_number'] for i in res['data']['invoices']] == ['FA-2026-0003']


def test_prompt_and_schema_say_invoice_number_wins():
    assert 'prime toujours sur le client' in SYSTEM_PROMPT_FR
    assert 'always wins over the customer' in SYSTEM_PROMPT_EN
    from apps.ai_assistant.services.registry.tool_registry import registry
    spec = registry.get('smart_reminder')
    assert 'Prime sur client_name' in spec.parameters['properties']['invoice_number']['description']
    assert 'envoie' in spec.description.lower()
