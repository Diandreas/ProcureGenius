"""Paiement de facture rejoué (file hors ligne de l'app, double appui) : jamais enregistré deux fois."""
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Organization, CustomUser
from apps.core.modules import Modules
from apps.invoicing.models import Invoice


@pytest.fixture
def setup(db):
    org = Organization.objects.create(name='Org paiements')
    org.enabled_modules = [Modules.CLIENTS, Modules.INVOICES]
    org.save(update_fields=['enabled_modules'])
    user = CustomUser.objects.create_user(username='pay', email='pay@example.com', password='x', organization=org)
    invoice = Invoice.objects.create(
        invoice_number='T-0001', subtotal=Decimal('100'), total_amount=Decimal('100'),
        created_by=user, organization=org, status='sent',
    )
    api = APIClient()
    api.force_authenticate(user=user)
    return api, invoice


def _url(invoice):
    return f'/api/v1/invoices/{invoice.id}/payments/'


BODY = {'amount': '40.00', 'payment_date': '2026-12-12', 'payment_method': 'cash'}


def test_meme_cle_un_seul_paiement(setup):
    api, invoice = setup
    r1 = api.post(_url(invoice), BODY, format='json', HTTP_IDEMPOTENCY_KEY='cle-1')
    assert r1.status_code == 201, r1.data
    r2 = api.post(_url(invoice), BODY, format='json', HTTP_IDEMPOTENCY_KEY='cle-1')
    assert r2.status_code == 200
    assert r2['Idempotent-Replay'] == 'true'
    assert r2.data['payment']['id'] == r1.data['payment']['id']
    assert invoice.payments.count() == 1
    assert r2.data['balance_due'] == 60.0


def test_cles_differentes_deux_paiements(setup):
    api, invoice = setup
    assert api.post(_url(invoice), BODY, format='json', HTTP_IDEMPOTENCY_KEY='a').status_code == 201
    assert api.post(_url(invoice), BODY, format='json', HTTP_IDEMPOTENCY_KEY='b').status_code == 201
    assert invoice.payments.count() == 2


def test_sans_cle_comportement_inchange(setup):
    api, invoice = setup
    assert api.post(_url(invoice), BODY, format='json').status_code == 201
    assert api.post(_url(invoice), BODY, format='json').status_code == 201
    assert invoice.payments.count() == 2


def test_paiement_invalide_ne_consomme_pas_la_cle(setup):
    api, invoice = setup
    assert api.post(_url(invoice), {'amount': ''}, format='json', HTTP_IDEMPOTENCY_KEY='k').status_code == 400
    assert api.post(_url(invoice), BODY, format='json', HTTP_IDEMPOTENCY_KEY='k').status_code == 201
    assert invoice.payments.count() == 1
