"""« Marquer comme envoyée » : change le statut sans envoyer d'e-mail."""
from decimal import Decimal
from unittest import mock

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Organization, CustomUser
from apps.core.modules import Modules
from apps.invoicing.models import Invoice


@pytest.fixture
def setup(db):
    org = Organization.objects.create(name='Org envoi')
    org.enabled_modules = [Modules.CLIENTS, Modules.INVOICES]
    org.save(update_fields=['enabled_modules'])
    user = CustomUser.objects.create_user(username='env', email='env@example.com', password='x', organization=org)
    invoice = Invoice.objects.create(
        invoice_number='T-0100', subtotal=Decimal('50'), total_amount=Decimal('50'),
        created_by=user, organization=org, status='draft',
    )
    api = APIClient()
    api.force_authenticate(user=user)
    return api, invoice


def test_marquer_envoyee_sans_email(setup):
    api, invoice = setup
    with mock.patch('apps.api.services.email_service.InvoiceEmailService.send_invoice_email') as send:
        r = api.post(f'/api/v1/invoices/{invoice.id}/send/', {'mark_only': True}, format='json')
    assert r.status_code == 200, r.data
    send.assert_not_called()
    invoice.refresh_from_db()
    assert invoice.status == 'sent'


def test_envoi_email_appelle_le_service(setup):
    api, invoice = setup
    with mock.patch('apps.api.services.email_service.InvoiceEmailService.send_invoice_email',
                    return_value={'success': True, 'message': 'ok'}) as send:
        r = api.post(f'/api/v1/invoices/{invoice.id}/send/', {'recipient_email': 'c@example.com'}, format='json')
    assert r.status_code == 200, r.data
    send.assert_called_once()
