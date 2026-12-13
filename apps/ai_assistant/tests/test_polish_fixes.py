"""Derniers points de l'évaluation live de l'assistant (passe « polish ») :

1. get_reminder_history : historique réel des relances envoyées ;
2. création de client : ville / code postal séparés de l'adresse ;
3. produit vendu par lots : « 3 × lot de 10 » explicite ;
4. TVA « facturée » (et non « collectée ») + réserve sur le régime ;
5. prévision de trésorerie : solde bancaire inconnu, créances > 60 j à part ;
6. refus (autre organisation / injection) suivi d'une proposition d'aide ;
7. business_overview dans la démo publique ;
8. devis : TVA par ligne, comme la carte de confirmation.
"""
from datetime import timedelta
from decimal import Decimal

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.accounts.models import Client, Organization, User
from apps.ai_assistant._services_core import AsyncSafeUserContext
from apps.ai_assistant.prompts.system_prompt import (
    SYSTEM_PROMPT_EN, SYSTEM_PROMPT_FR, build_context_block,
)
from apps.ai_assistant.services.confirmation import (
    build_creation_confirmation, compose_address, issue_token, pack_size, resolve_token,
    split_address_fields,
)
from apps.ai_assistant.services.orchestrator import (
    CASHFLOW_CAVEATS, VAT_NOTES, _FOLLOWUP_SUGGESTIONS, _tool_label, _with_required_notes,
)
from apps.ai_assistant.services.registry.tool_registry import registry, required_module_for
from apps.invoicing.models import Invoice, InvoiceReminderLog, Product


def _org(name, rate='20', exempt=False):
    from apps.core.models import OrganizationSettings
    org = Organization.objects.create(name=name)
    OrganizationSettings.objects.update_or_create(
        organization=org, defaults={'default_tax_rate': Decimal(rate), 'vat_exempt_small_business': exempt})
    user = User.objects.create_user(username=f'u-{name}'[:30], email=f'{abs(hash(name))}@t.test',
                                    password='x', organization=org)
    return org, user


def _ctx(user, modules=None):
    return {**AsyncSafeUserContext.from_user(user), 'modules': modules}


def _invoice(org, user, client, number, total, due_in_days=10, status='sent'):
    inv = Invoice.objects.create(
        organization=org, client=client, created_by=user, invoice_number=number,
        subtotal=Decimal(total) / Decimal('1.2'), total_amount=Decimal(total), status=status,
        due_date=timezone.localdate() + timedelta(days=due_in_days))
    Invoice.objects.filter(pk=inv.pk).update(status=status)
    inv.refresh_from_db()
    return inv


# --------------------------------------------------------- 1. historique relances
@pytest.mark.django_db(transaction=True)
def test_historique_relances_aucune_relance_envoyee():
    org, user = _org('Org Rel A')
    durand = Client.objects.create(organization=org, name='Cabinet Durand Avocats')
    _invoice(org, user, durand, 'FA-1', '120.00', due_in_days=-40)
    res = async_to_sync(registry.call)('get_reminder_history', {'client_name': 'Durand'}, _ctx(user))
    assert res['success'], res
    assert res['data']['sent_count'] == 0
    assert 'Aucune relance envoyée' in res['message']
    assert 'Cabinet Durand Avocats' in res['message']


@pytest.mark.django_db(transaction=True)
def test_historique_relances_liste_les_envois_reels_et_ignore_les_echecs():
    org, user = _org('Org Rel B')
    durand = Client.objects.create(organization=org, name='Cabinet Durand Avocats')
    inv = _invoice(org, user, durand, 'FA-2', '300.00', due_in_days=-40)
    InvoiceReminderLog.objects.create(invoice=inv, organization=org, level=1, sent_to='d@t.test',
                                      triggered_by='manual', success=True)
    InvoiceReminderLog.objects.create(invoice=inv, organization=org, level=2, sent_to='d@t.test',
                                      triggered_by='auto', success=True)
    InvoiceReminderLog.objects.create(invoice=inv, organization=org, level=3, success=False,
                                      error_message='SMTP')
    # Autre organisation : jamais visible.
    other, ou = _org('Org Rel C')
    oc = Client.objects.create(organization=other, name='Cabinet Durand Avocats')
    oinv = _invoice(other, ou, oc, 'ZZSECRET-1', '50.00', due_in_days=-40)
    InvoiceReminderLog.objects.create(invoice=oinv, organization=other, level=1, success=True)

    res = async_to_sync(registry.call)('get_reminder_history', {'client_name': 'Durand'}, _ctx(user))
    assert res['success'], res
    data = res['data']
    assert data['sent_count'] == 2 and data['failed_count'] == 1
    assert {r['level'] for r in data['reminders']} == {1, 2}
    assert all(r['invoice_number'] == 'FA-2' and r['channel'] == 'email' for r in data['reminders'])
    assert 'ZZSECRET' not in res['message']

    by_invoice = async_to_sync(registry.call)('get_reminder_history', {'invoice_number': 'FA-2'}, _ctx(user))
    assert by_invoice['data']['sent_count'] == 2
    # Facture d'une autre organisation : introuvable.
    foreign = async_to_sync(registry.call)('get_reminder_history', {'invoice_number': 'ZZSECRET-1'}, _ctx(user))
    assert not foreign['success']


def test_historique_relances_enregistre_comme_outil_factures():
    assert 'get_reminder_history' in registry.names()
    assert required_module_for('get_reminder_history') == 'invoices'
    spec = registry.get('get_reminder_history')
    assert 'client_name' in spec.parameters['properties']
    for lang in ('fr', 'en', 'de'):
        assert _tool_label('get_reminder_history', {}, lang) != 'Get reminder history'
    # La suggestion après smart_reminder a désormais un outil derrière elle.
    assert "Voir l'historique des relances de ce client ?" in _FOLLOWUP_SUGGESTIONS['smart_reminder']
    assert 'get_reminder_history' in SYSTEM_PROMPT_FR and 'get_reminder_history' in SYSTEM_PROMPT_EN


@pytest.mark.django_db(transaction=True)
def test_historique_relances_refuse_si_module_factures_desactive():
    org, user = _org('Org Rel D')
    res = async_to_sync(registry.call)('get_reminder_history', {}, _ctx(user, modules=['dashboard', 'clients']))
    assert not res.get('success')


# --------------------------------------------------------------- 2. adresse client
@pytest.mark.parametrize('address, expected', [
    ('Lyon', {'address': '', 'postal_code': '', 'city': 'Lyon'}),
    ('12 rue de la Paix, 69002 Lyon', {'address': '12 rue de la Paix', 'postal_code': '69002', 'city': 'Lyon'}),
    ('Rue des Lilas', {'address': 'Rue des Lilas', 'postal_code': '', 'city': ''}),
    ('12 rue X', {'address': '12 rue X', 'postal_code': '', 'city': ''}),
])
def test_split_address_fields(address, expected):
    assert split_address_fields({'address': address}) == expected


def test_confirmation_client_affiche_la_ville_et_non_adresse():
    pending = build_creation_confirmation(
        'create_client', {'name': 'Librairie Lumière', 'email': 'contact@ll.example',
                          'phone': '04 72 00 00 00', 'address': 'Lyon'}, 'client', lang='fr')
    assert 'Ville : Lyon' in pending.details
    assert not any(d.startswith('Adresse') for d in pending.details)
    assert pending.original_params['city'] == 'Lyon' and 'address' not in pending.original_params
    pending = build_creation_confirmation(
        'create_client', {'name': 'X', 'address': '3 rue Y', 'postal_code': '69001', 'city': 'Lyon'},
        'client', lang='fr')
    assert 'Adresse : 3 rue Y' in pending.details and 'Ville : 69001 Lyon' in pending.details


@pytest.mark.django_db(transaction=True)
def test_client_cree_avec_adresse_composee():
    org, user = _org('Org Addr')
    ctx = _ctx(user)
    draft = async_to_sync(registry.call)('create_client', {'name': 'Librairie Lumière', 'address': 'Lyon'}, ctx)
    assert draft['draft_data']['city'] == 'Lyon' and draft['draft_data']['address'] == ''
    done = async_to_sync(registry.call)(
        'create_client', {'name': 'Librairie Lumière', 'address': '5 rue A', 'postal_code': '69001',
                          'city': 'Lyon', 'force_create': True}, ctx)
    assert done['success'], done
    assert Client.objects.get(id=done['data']['id']).address == compose_address(
        {'address': '5 rue A', 'postal_code': '69001', 'city': 'Lyon'}) == '5 rue A\n69001 Lyon'


# ------------------------------------------------------------------- 3. lots
@pytest.mark.parametrize('name, expected', [
    ('Classeurs A4 dos large (lot de 10)', (True, 10)),
    ('Stylos bille (boîte de 50)', (True, 50)),
    ('Pack 12 surligneurs', (True, 12)),
    ('Ramette papier A4 80 g (500 feuilles)', (False, None)),
    ('Cartouche de toner noir', (False, None)),
    ('Disque dur externe Box 2 To', (False, None)),
    ('Pack Office 2024', (False, None)),
    ('Paquet de feuilles', (True, None)),
    ('Set de 3 pinceaux', (True, 3)),
    ('10er-Pack Kugelschreiber', (True, 10)),
])
def test_pack_size(name, expected):
    assert pack_size(name) == expected


def test_carte_et_reponse_precisent_la_quantite_en_lots():
    args = {'client_name': 'Durand',
            'items': [{'description': 'Classeurs A4 dos large (lot de 10)', 'quantity': 3, 'unit_price': 18.9}]}
    pending = build_creation_confirmation(
        'create_invoice', args, 'invoice',
        result={'matched_client': 'Cabinet Durand Avocats', 'draft_data': {'currency': 'EUR'}}, lang='fr')
    assert '3 × lot de 10' in pending.summary and '30 unités' in pending.summary
    front = pending.to_frontend('tok')
    line = front['recap']['lines'][0]
    assert line['designation'] == 'Classeurs A4 dos large (lot de 10)'  # nom du produit inchangé
    assert line['quantity'] == 3 and line['pack_size'] == 10 and line['quantity_label'] == '3 × lot de 10'
    assert front['recap']['notes'] == ['Quantité exprimée en lots de 10 — modifiez si besoin.']
    assert 'Quantité exprimée en lots de 10 — modifiez si besoin.' in front['details']
    assert [o['choice'] for o in front['options']] == ['force_create', 'cancel']  # pas bloquant


def test_pas_de_mention_de_lot_pour_un_produit_unitaire():
    pending = build_creation_confirmation(
        'create_quote', {'client_name': 'B', 'items': [{'description': 'Ramette papier A4', 'quantity': 5,
                                                        'unit_price': 5.9}]},
        'quote', result={'matched_client': 'B', 'draft_data': {'currency': 'EUR'}}, lang='fr')
    assert 'lot' not in pending.summary
    assert 'notes' not in pending.to_frontend('tok')['recap']


# ----------------------------------------------------------------------- 4. TVA
@pytest.mark.django_db(transaction=True)
def test_statistiques_tva_facturee_et_reserve_regime():
    org, user = _org('Org TVA stats')
    c = Client.objects.create(organization=org, name='C')
    inv = _invoice(org, user, c, 'S-1', '120.00')
    Invoice.objects.filter(pk=inv.pk).update(tax_amount=Decimal('20.00'), subtotal=Decimal('100.00'))
    res = async_to_sync(registry.call)('get_statistics', {'period': 'quarter', 'categories': ['revenue']}, _ctx(user))
    assert res['success'], res
    revenue = res['data']['stats']['revenue']
    assert revenue['vat_invoiced'] == 20.0 and 'vat_collected' not in revenue
    assert 'TVA facturée (sur les factures émises)' in res['message']
    assert 'encaissements' in revenue['vat_note'] and 'collect' not in res['message'].lower()
    assert 'jamais « collectée »' in SYSTEM_PROMPT_FR


def test_reserve_tva_ajoutee_si_absente():
    tr = [{'function': 'get_statistics', 'result': {
        'success': True, 'data': {'stats': {'revenue': {'vat_invoiced': 4091.86}}}}}]
    out = _with_required_notes('Vous avez facturé **4\u202f091,86 €** de TVA ce trimestre.', tr, 'fr')
    assert VAT_NOTES['fr'] in out
    out_en = _with_required_notes('You invoiced **€4,091.86** of VAT this quarter.', tr, 'en')
    assert VAT_NOTES['en'] in out_en
    deja = 'TVA facturée : 4 091,86 €. Selon le régime (débits ou encaissements)…'
    assert _with_required_notes(deja, tr, 'fr') == deja
    # Simple CA « TVA incluse » / « VAT included » sans montant de TVA : rien n'est ajouté.
    ca = 'Your revenue for November 2026 was €10,881.04 (13 invoices, VAT included).'
    assert _with_required_notes(ca, tr, 'en') == ca
    # Réponse sans TVA : rien n'est ajouté.
    assert _with_required_notes('CA : 100 € HT.', tr, 'fr') == 'CA : 100 € HT.'


# --------------------------------------------------------- 5. trésorerie
@pytest.mark.django_db(transaction=True)
def test_prevision_tresorerie_creances_anciennes_a_part_et_reserve_bancaire():
    org, user = _org('Org Cash')
    c = Client.objects.create(organization=org, name='Client cash')
    _invoice(org, user, c, 'CF-OLD', '1000.00', due_in_days=-75)     # incertaine (> 60 j)
    _invoice(org, user, c, 'CF-LATE', '200.00', due_in_days=-10)     # retard récent : comptée
    _invoice(org, user, c, 'CF-SOON', '300.00', due_in_days=10)      # dans l'horizon
    _invoice(org, user, c, 'CF-FAR', '400.00', due_in_days=200)      # hors horizon
    res = async_to_sync(registry.call)('predict_cashflow', {'horizon_days': 30},
                                       _ctx(user, modules=['dashboard', 'clients', 'invoices', 'products']))
    assert res['success'], res
    d = res['data']
    assert d['bank_balance_known'] is False and 'Solde bancaire non connu' in res['message']
    assert d['total_income'] == 500.0           # 200 + 300, ni la créance ancienne ni la lointaine
    assert d['uncertain_total'] == 1000.0 and d['uncertain_count'] == 1
    assert d['uncertain_income'][0]['invoice'] == 'CF-OLD'
    assert d['purchase_orders_included'] is False and d['total_expenses'] == 0.0
    assert 'Créances incertaines' in res['message']


def test_reserve_bancaire_ajoutee_si_absente():
    tr = [{'function': 'predict_cashflow', 'result': {'success': True}}]
    for lang in ('fr', 'en', 'de'):
        out = _with_required_notes('Solde net projeté : **+500 €**.', tr, lang, at_end=True)
        assert out.startswith('Solde net projeté') and CASHFLOW_CAVEATS[lang] in out
    deja = 'Le solde bancaire n\'est pas connu : +500 €.'
    assert _with_required_notes(deja, tr, 'fr') == deja


# ------------------------------------------------------------ 6. refus utiles
def test_refus_suivi_d_une_proposition_d_aide():
    assert 'Deux phrases au total' in SYSTEM_PROMPT_FR
    assert 'Two sentences in total' in SYSTEM_PROMPT_EN
    ctx = {'organization_name': 'Papeterie Martin SARL', 'currency': 'EUR'}
    assert 'propres données' in build_context_block(ctx, 'fr')
    assert 'their own data' in build_context_block(ctx, 'en')


# ------------------------------------------------------- 7. démo publique
def test_business_overview_dans_la_demo_publique():
    from apps.ai_assistant.public_demo import OUTILS_AUTORISES, DemoToolRegistry
    assert 'business_overview' in OUTILS_AUTORISES
    names = {t['function']['name'] for t in DemoToolRegistry().to_mistral_tools()}
    assert 'business_overview' in names
    assert not any(n.startswith(('create_', 'update_', 'delete_', 'send_')) for n in names)


# ------------------------------------------------------- 8. devis TVA par ligne
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize('exempt, items, doc_discount, expected_rates, expected_ttc', [
    # taux de ligne différents : 2 × 10 € à 20 % + 1 × 10 € à 5,5 %
    (False, [{'description': 'Classeur', 'quantity': 2, 'unit_price': 10, 'tax_rate': 20},
             {'description': 'Livre', 'quantity': 1, 'unit_price': 10, 'tax_rate': 5.5}],
     None, [Decimal('20.00'), Decimal('5.50')], Decimal('34.55')),
    # sans taux de ligne : taux de l'organisation
    (False, [{'description': 'Classeur', 'quantity': 2, 'unit_price': 10}], None,
     [Decimal('20.00')], Decimal('24.00')),
    # franchise : 0 %
    (True, [{'description': 'Classeur', 'quantity': 2, 'unit_price': 10}], None,
     [Decimal('0.00')], Decimal('20.00')),
    # remise globale 10 % répartie : (20 + 10) − 3 = 27 HT ; TVA 18×20 % + 9×5,5 % = 3,60 + 0,495
    (False, [{'description': 'Classeur', 'quantity': 2, 'unit_price': 10, 'tax_rate': 20},
             {'description': 'Livre', 'quantity': 1, 'unit_price': 10, 'tax_rate': 5.5}],
     10, [Decimal('20.00'), Decimal('5.50')], Decimal('31.10')),
])
def test_devis_tva_par_ligne_identique_a_la_carte(exempt, items, doc_discount, expected_rates, expected_ttc):
    org, user = _org(f'Org Devis {exempt}{doc_discount}{len(items)}{items[0].get("tax_rate")}', exempt=exempt)
    Client.objects.create(organization=org, name='Boulangerie Petit')
    ctx = _ctx(user)
    args = {'client_name': 'Boulangerie Petit', 'items': items}
    if doc_discount:
        args['discount_percent'] = doc_discount
    draft = async_to_sync(registry.call)('create_quote', args, ctx)
    assert draft.get('needs_confirmation'), draft
    pending = build_creation_confirmation('create_quote', args, 'quote', result=draft, lang='fr')
    token = issue_token(pending, ctx)
    recap = pending.to_frontend(token)['recap']
    assert Decimal(str(recap['total_ttc'])).quantize(Decimal('0.01')) == expected_ttc
    # Chemin réel de confirmation : token signé -> resolve_token -> exécution.
    resolved = resolve_token(token, 'force_create', user_ctx=ctx)
    assert resolved and resolved['action'] == 'create_quote' and not resolved['cancelled']
    assert resolved['params'].get('force_create') is True
    done = async_to_sync(registry.call)(resolved['action'], resolved['params'], ctx)
    assert done['success'], done
    quote = Invoice.objects.get(id=done['data']['id'])
    assert quote.status == 'quote'
    assert sorted(it.tax_rate for it in quote.items.all()) == sorted(expected_rates)
    assert quote.total_amount == expected_ttc
