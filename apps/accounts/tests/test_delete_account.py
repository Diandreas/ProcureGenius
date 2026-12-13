"""Tests de la suppression de compte (POST /api/v1/accounts/delete-account/).

Exigence Google Play « User Data » : l'utilisateur doit pouvoir supprimer son
compte depuis l'application.
"""
from datetime import date
from decimal import Decimal

import pytest
from django.core.cache import cache
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.accounts.models import Organization, CustomUser
from apps.accounting.models import Account, AccountingJournal, JournalEntry, JournalEntryLine
from apps.invoicing.models import Invoice, Payment
from apps.purchase_orders.models import PurchaseOrder
from apps.suppliers.models import Supplier

URL = '/api/v1/accounts/delete-account/'
PWD = 'S3cret-pass-123'


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


def make_user(org, username, password=PWD):
    return CustomUser.objects.create_user(
        username=username, email=f'{username}@example.com', password=password,
        organization=org, role='admin', first_name='Jean', last_name='Dupont',
    )


def auth_client(user):
    token, _ = Token.objects.get_or_create(user=user)
    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
    return api


def populate(org, user):
    """Données représentatives, dont des FK PROTECT (facture/paiement →
    utilisateur, BC → fournisseur, écriture → journal, ligne → compte)."""
    supplier = Supplier.objects.create(name='Fournisseur', organization=org)
    PurchaseOrder.objects.create(
        title='BC', created_by=user, supplier=supplier, status='draft',
        subtotal=Decimal('100'), total_amount=Decimal('100'),
    )
    PurchaseOrder.objects.create(
        title='BC sans fournisseur', created_by=user, status='draft',
        subtotal=Decimal('50'), total_amount=Decimal('50'),
    )
    inv = Invoice.objects.create(
        organization=org, created_by=user, status='sent',
        subtotal=Decimal('100'), total_amount=Decimal('100'), tax_amount=Decimal('0'),
        currency='EUR',
    )
    Payment.objects.create(
        invoice=inv, created_by=user, amount=Decimal('100'), payment_date=date(2026, 1, 1),
    )
    journal = AccountingJournal.objects.create(
        organization=org, code='VT', name='Ventes', journal_type='sales',
    )
    acc = Account.objects.create(organization=org, code='411000', name='Clients', account_type='asset')
    entry = JournalEntry.objects.create(
        organization=org, journal=journal, entry_number='VT-1', date=date(2026, 1, 1),
        description='x', status='posted', source='invoice',
    )
    JournalEntryLine.objects.create(entry=entry, account=acc, debit=Decimal('100'))
    return inv


@pytest.mark.django_db
class TestDeleteAccountValidation:
    def test_unauthenticated_401(self):
        r = APIClient().post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 401

    def test_wrong_password_400(self):
        org = Organization.objects.create(name='Org')
        user = make_user(org, 'alice')
        r = auth_client(user).post(URL, {'password': 'mauvais', 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 400
        assert r.json()['code'] == 'invalid_password'
        assert CustomUser.objects.filter(pk=user.pk, is_active=True).exists()
        assert Organization.objects.filter(pk=org.pk).exists()

    def test_missing_confirm_400(self):
        org = Organization.objects.create(name='Org')
        user = make_user(org, 'alice')
        r = auth_client(user).post(URL, {'password': PWD}, format='json')
        assert r.status_code == 400
        assert r.json()['code'] == 'confirm_required'
        r = auth_client(user).post(URL, {'password': PWD, 'confirm': 'oui'}, format='json')
        assert r.status_code == 400
        assert CustomUser.objects.filter(pk=user.pk).exists()

    def test_google_user_without_password_confirm_only(self):
        org = Organization.objects.create(name='Org')
        user = make_user(org, 'gg')
        user.set_unusable_password()
        user.save()
        r = auth_client(user).post(URL, {'confirm': 'DELETE'}, format='json')
        assert r.status_code == 200
        assert not CustomUser.objects.filter(pk=user.pk).exists()

    def test_get_scope(self):
        org = Organization.objects.create(name='Org')
        user = make_user(org, 'alice')
        r = auth_client(user).get(URL)
        assert r.status_code == 200
        assert r.json() == {'scope': 'organization', 'requires_password': True}
        make_user(org, 'bob')
        assert auth_client(user).get(URL).json()['scope'] == 'user'


@pytest.mark.django_db
class TestDeleteAccountScopes:
    def test_sole_user_deletes_organization_and_data(self):
        org = Organization.objects.create(name='Solo')
        user = make_user(org, 'solo')
        populate(org, user)
        # Une autre organisation ne doit pas être touchée
        other_org = Organization.objects.create(name='Autre')
        other_user = make_user(other_org, 'other')
        other_inv = populate(other_org, other_user)

        api = auth_client(user)
        r = api.post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 200, r.content
        assert r.json() == {'deleted': True, 'scope': 'organization'}

        assert not Organization.objects.filter(pk=org.pk).exists()
        assert not CustomUser.objects.filter(pk=user.pk).exists()
        assert not Invoice.objects.filter(organization_id=org.pk).exists()
        assert not Supplier.objects.filter(organization_id=org.pk).exists()
        assert not JournalEntry.objects.filter(organization_id=org.pk).exists()
        assert not PurchaseOrder.objects.filter(created_by_id=user.pk).exists()
        assert not Token.objects.filter(user_id=user.pk).exists()

        assert Organization.objects.filter(pk=other_org.pk).exists()
        assert Invoice.objects.filter(pk=other_inv.pk).exists()
        assert PurchaseOrder.objects.filter(created_by=other_user).count() == 2

        # L'ancien jeton ne fonctionne plus
        assert api.get(URL).status_code == 401

    def test_multi_user_org_only_user_removed(self):
        org = Organization.objects.create(name='Equipe')
        owner = make_user(org, 'owner')
        leaver = make_user(org, 'leaver')
        inv = populate(org, leaver)  # FK PROTECT → anonymisation

        api = auth_client(leaver)
        r = api.post(URL, {'password': PWD, 'confirm': 'LÖSCHEN'}, format='json')
        assert r.status_code == 200, r.content
        assert r.json() == {'deleted': True, 'scope': 'user'}

        assert Organization.objects.filter(pk=org.pk).exists()
        assert CustomUser.objects.filter(pk=owner.pk, is_active=True).exists()
        assert Invoice.objects.filter(pk=inv.pk).exists()

        leaver.refresh_from_db()
        assert leaver.is_active is False
        assert leaver.email == f'supprime-{leaver.pk}@procura.invalid'
        assert leaver.username == leaver.email
        assert leaver.first_name == '' and leaver.last_name == ''
        assert not leaver.has_usable_password()
        assert not Token.objects.filter(user=leaver).exists()
        assert api.get(URL).status_code == 401

    def test_multi_user_org_user_without_data_is_deleted(self):
        org = Organization.objects.create(name='Equipe')
        make_user(org, 'owner')
        leaver = make_user(org, 'leaver')
        r = auth_client(leaver).post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 200
        assert r.json()['scope'] == 'user'
        assert not CustomUser.objects.filter(pk=leaver.pk).exists()
        assert Organization.objects.filter(pk=org.pk).exists()


@pytest.mark.django_db
class TestDeleteAccountSafety:
    def test_cross_org_link_aborts_without_touching_other_org(self):
        """Un BC d'une autre organisation lié à un fournisseur de l'organisation
        supprimée : rien n'est supprimé (409), surtout pas le BC étranger."""
        org = Organization.objects.create(name='Solo')
        user = make_user(org, 'solo')
        supplier = Supplier.objects.create(name='Fournisseur A', organization=org)
        other_org = Organization.objects.create(name='Autre')
        other_user = make_user(other_org, 'other')
        foreign_po = PurchaseOrder.objects.create(
            title='BC étranger', created_by=other_user, supplier=supplier, status='draft',
            subtotal=Decimal('10'), total_amount=Decimal('10'),
        )
        r = auth_client(user).post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 409, r.content
        assert PurchaseOrder.objects.filter(pk=foreign_po.pk).exists()
        assert Organization.objects.filter(pk=org.pk).exists()
        assert Supplier.objects.filter(pk=supplier.pk).exists()
        assert CustomUser.objects.filter(pk=user.pk, is_active=True).exists()

    def test_po_approved_in_other_org_is_kept_user_anonymized(self):
        """Le seul membre a approuvé un BC d'une autre organisation : ce BC
        reste ; le compte est anonymisé au lieu d'être supprimé."""
        org = Organization.objects.create(name='Solo')
        user = make_user(org, 'solo')
        other_org = Organization.objects.create(name='Autre')
        other_user = make_user(other_org, 'other')
        other_supplier = Supplier.objects.create(name='Fournisseur B', organization=other_org)
        foreign_po = PurchaseOrder.objects.create(
            title='BC B', created_by=other_user, approved_by=user, supplier=other_supplier,
            status='approved', subtotal=Decimal('10'), total_amount=Decimal('10'),
        )
        r = auth_client(user).post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 200, r.content
        assert not Organization.objects.filter(pk=org.pk).exists()
        assert PurchaseOrder.objects.filter(pk=foreign_po.pk).exists()
        user.refresh_from_db()
        assert user.is_active is False
        assert user.email == f'supprime-{user.pk}@procura.invalid'

    def test_anonymized_user_personal_relations_purged(self):
        from apps.accounts.models import UserPreferences
        org = Organization.objects.create(name='Equipe')
        make_user(org, 'owner')
        leaver = make_user(org, 'leaver')
        populate(org, leaver)
        UserPreferences.objects.get_or_create(user=leaver)
        r = auth_client(leaver).post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 200
        assert not UserPreferences.objects.filter(user_id=leaver.pk).exists()

    def test_get_scope_does_not_consume_throttle(self):
        org = Organization.objects.create(name='Org')
        user = make_user(org, 'alice')
        api = auth_client(user)
        for _ in range(8):
            assert api.get(URL).status_code == 200
        r = api.post(URL, {'password': PWD, 'confirm': 'SUPPRIMER'}, format='json')
        assert r.status_code == 200
