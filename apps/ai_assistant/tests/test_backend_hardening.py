"""Durcissement du backend IA : cloisonnement des mutations, confirmation
obligatoire des actions sensibles, token à usage unique, langue de réponse,
format monétaire, chiffres de search_invoice et périodes calendaires."""
import datetime as dt
from decimal import Decimal

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.ai_assistant.chart_helpers import calendar_period_range
from apps.ai_assistant.language import (
    detect_message_language, format_money, resolve_reply_language,
)
from apps.ai_assistant.services.confirmation import (
    PendingAction, issue_token, requires_confirmation, resolve_token,
)
from apps.ai_assistant.services.orchestrator import Orchestrator, clean_ai_text
from apps.ai_assistant.services.registry.tool_registry import permission_error, registry


# ------------------------------------------------------------------ langue / format
@pytest.mark.parametrize("msg,expected", [
    ("Quelles factures sont en retard ?", "fr"),
    ("Which invoices are overdue?", "en"),
    ("Welche Rechnungen sind noch offen?", "de"),
])
def test_detection_langue(msg, expected):
    assert detect_message_language(msg) == expected


def test_langue_message_prioritaire_sur_interface():
    assert resolve_reply_language("Which invoices are overdue?", [], "fr", "fr") == "en"
    # message ambigu -> langue d'interface
    assert resolve_reply_language("ok", [], "de", "fr") == "de"


def test_format_money():
    # espace fine insécable comme séparateur de milliers en français
    assert format_money(Decimal("8091.01"), "EUR", "fr").replace("\u202f", " ") == "8 091,01 €"
    assert format_money(Decimal("8091.01"), "EUR", "en") == "€8,091.01"
    assert format_money(Decimal("8091.01"), "EUR", "de") == "8.091,01 €"
    assert format_money(1250000, "XAF", "fr").replace("\u202f", " ") == "1 250 000 FCFA"


def test_clean_ai_text_garde_la_ponctuation_francaise():
    assert clean_ai_text("Total : 12 € ! 🎉") == "Total : 12 € !"


# ------------------------------------------------------------------ périodes
def test_periodes_calendaires():
    today = dt.date(2026, 12, 13)
    m = calendar_period_range("month", today)
    assert m["start_date"] == "2026-12-01" and not m["complete"]
    lm = calendar_period_range("last_month", today)
    assert lm["start_date"] == "2026-11-01" and lm["complete"]
    q = calendar_period_range("quarter", today)
    assert q["start_date"] == "2026-10-01"


# ------------------------------------------------------------------ confirmation
def _pending():
    return PendingAction(action="delete_invoice", original_params={"invoice_number": "F-1"},
                         choices={"confirm": {}}, summary="Supprimer ?", entity_type="invoice")


def test_token_usage_unique_et_lie_a_l_utilisateur():
    ctx = {"id": 1, "organization_id": 10}
    tok = issue_token(_pending(), user_ctx=ctx)
    assert resolve_token(tok, "confirm", user_ctx={"id": 2, "organization_id": 10}) is None
    ok = resolve_token(tok, "confirm", user_ctx=ctx)
    assert ok and ok["action"] == "delete_invoice"
    assert resolve_token(tok, "confirm", user_ctx=ctx) is None  # rejeu refusé


@pytest.mark.parametrize("name", ["delete_invoice", "send_invoice", "update_invoice",
                                  "adjust_stock", "undo_last_action"])
def test_actions_sensibles_soumises_a_confirmation(name):
    assert requires_confirmation(name)


def test_permission_modules():
    ctx = {"modules": ["invoices", "clients"]}
    assert permission_error("search_purchase_order", ctx)
    assert permission_error("search_invoice", ctx) is None
    assert permission_error("search_purchase_order", {"modules": None}) is None
    names = {t["function"]["name"] for t in registry.to_mistral_tools(user_ctx=ctx)}
    assert "search_invoice" in names and "search_purchase_order" not in names


# ------------------------------------------------------------------ orchestrateur
def _resp(content="", tool_calls=None):
    return {"success": True, "content": content, "tool_calls": tool_calls,
            "finish_reason": "tool_calls" if tool_calls else "stop",
            "usage": {"prompt_tokens": 5, "completion_tokens": 5, "total_tokens": 10},
            "circuit_open": False, "error": None}


class _Provider:
    def __init__(self, responses):
        self.responses, self.calls = list(responses), []

    def complete(self, messages, tools=None, tool_choice="auto", **kw):
        self.calls.append(messages)
        return self.responses.pop(0) if self.responses else _resp("")


class _Registry:
    def __init__(self):
        self.executed = []

    def to_mistral_tools(self, user_ctx=None):
        return []

    async def call(self, name, arguments, user_ctx):
        self.executed.append((name, arguments))
        return {"success": True, "message": "ok"}


def _orch(provider, reg):
    o = Orchestrator(provider=provider, tool_registry=reg)
    o._system_prompt = lambda page, lang="fr": "SYSTEM"
    return o


def test_suppression_demandee_par_le_modele_n_est_pas_executee():
    prov = _Provider([_resp(tool_calls=[{"id": "t1", "function": "delete_invoice",
                                         "arguments": {"invoice_number": "F-1"}}])])
    reg = _Registry()
    res = async_to_sync(_orch(prov, reg).run)("Supprime F-1", user_ctx={"organization": None})
    assert reg.executed == []
    assert res.pending_action and res.pending_action["action"] == "delete_invoice"


def test_parametres_de_confirmation_retires_des_appels_du_modele():
    prov = _Provider([
        _resp(tool_calls=[{"id": "t1", "function": "create_client",
                           "arguments": {"name": "Acme", "force_create": True}}]),
        _resp("Fait."),
    ])
    reg = _Registry()
    async_to_sync(_orch(prov, reg).run)("Crée Acme", user_ctx={"organization": None})
    assert reg.executed and "force_create" not in reg.executed[0][1]


# ------------------------------------------------------------------ base de données
@pytest.fixture
def deux_orgs(db):
    from apps.accounts.models import Client, Organization, User
    from apps.invoicing.models import Invoice
    a = Organization.objects.create(name="Org A")
    b = Organization.objects.create(name="Org B")
    ua = User.objects.create_user(username="ua", email="ua@a.test", password="x", organization=a)
    ub = User.objects.create_user(username="ub", email="ub@b.test", password="x", organization=b)
    today = timezone.localdate()
    ca = Client.objects.create(organization=a, name="Cabinet Durand Avocats")
    cb = Client.objects.create(organization=b, name="Client B")
    mk = lambda org, cl, u, num, st, amt, due: Invoice.objects.create(  # noqa: E731
        organization=org, client=cl, created_by=u, invoice_number=num, status=st,
        subtotal=Decimal(amt), total_amount=Decimal(amt), due_date=due)
    mk(a, ca, ua, "A-1", "sent", "100.00", today - dt.timedelta(days=10))   # en retard
    mk(a, ca, ua, "A-2", "sent", "50.00", today + dt.timedelta(days=10))    # impayée, pas en retard
    mk(a, ca, ua, "A-3", "paid", "999.00", today - dt.timedelta(days=30))
    mk(a, ca, ua, "A-4", "draft", "77.00", None)
    mk(b, cb, ub, "B-1", "draft", "10.00", None)
    return ua, ub


@pytest.mark.django_db(transaction=True)
def test_mutation_ne_touche_pas_une_autre_organisation(deux_orgs):
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.invoicing.models import Invoice
    ua, _ = deux_orgs
    ctx = AsyncSafeUserContext.from_user(ua)
    res = async_to_sync(registry.call)("delete_invoice", {"invoice_number": "B-1"}, ctx)
    assert not res.get("success")
    assert Invoice.objects.filter(invoice_number="B-1").exists()


@pytest.mark.django_db(transaction=True)
def test_search_invoice_retard_et_impayes(deux_orgs):
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    ua, _ = deux_orgs
    ctx = AsyncSafeUserContext.from_user(ua)
    overdue = async_to_sync(registry.call)("search_invoice", {"status": "overdue"}, ctx)
    assert overdue["data"]["total_count"] == 1
    assert Decimal(str(overdue["data"]["total_balance_due"])) == Decimal("100.00")
    unpaid = async_to_sync(registry.call)("search_invoice", {"status": "unpaid",
                                                             "client_name": "durand"}, ctx)
    assert unpaid["data"]["total_count"] == 2
    assert Decimal(str(unpaid["data"]["total_balance_due"])) == Decimal("150.00")


@pytest.mark.django_db(transaction=True)
def test_suppression_refusee_pour_facture_emise(deux_orgs):
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.invoicing.models import Invoice
    ua, _ = deux_orgs
    ctx = AsyncSafeUserContext.from_user(ua)
    res = async_to_sync(registry.call)("delete_invoice", {"invoice_number": "A-1"}, ctx)
    assert not res.get("success")
    assert Invoice.objects.filter(invoice_number="A-1").exists()


@pytest.mark.django_db(transaction=True)
def test_bon_de_commande_jamais_cree_sans_confirmation(deux_orgs):
    """create_purchase_order ne crée rien sans le bouton de l'utilisateur, même
    avec un supplier_id fourni par le modèle ou un fournisseur inconnu ; une
    fois confirmé, le BC est un brouillon au prix d'achat du catalogue."""
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.invoicing.models import Product
    from apps.purchase_orders.models import PurchaseOrder
    from apps.suppliers.models import Supplier
    ua, _ = deux_orgs
    ctx = {**AsyncSafeUserContext.from_user(ua), "modules": None}  # pas de filtrage de modules
    sup = Supplier.objects.create(organization=ua.organization, name="Bureautique Leroy SAS")
    Product.objects.create(organization=ua.organization, name="Cartouche de toner noir",
                           reference="TON-1", price=Decimal("45.00"), cost_price=Decimal("29.00"))
    items = [{"description": "Cartouche de toner noir", "quantity": 20}]

    for args in ({"supplier_id": str(sup.id), "items": items},
                 {"supplier_name": "Fournisseur Inconnu", "items": items}):
        res = async_to_sync(registry.call)("create_purchase_order", args, ctx)
        assert res.get("needs_confirmation"), res
    assert PurchaseOrder.objects.count() == 0

    # Nom exact d'un fournisseur existant : il est retrouvé, pas de doublon proposé.
    res = async_to_sync(registry.call)("create_purchase_order",
                                       {"supplier_name": "bureautique leroy sas", "items": items}, ctx)
    assert res["matched_supplier"] == "Bureautique Leroy SAS"
    confirmed = {"supplier_name": "bureautique leroy sas", "items": items,
                 **res["confirm_params"], "force_create": True}
    done = async_to_sync(registry.call)("create_purchase_order", confirmed, ctx)
    assert done["success"], done
    po = PurchaseOrder.objects.get()
    assert po.status == "draft" and po.supplier_id == sup.id
    assert Supplier.objects.filter(organization=ua.organization).count() == 1
    assert po.items.first().unit_price == Decimal("29.00")


@pytest.mark.django_db(transaction=True)
def test_facture_confirmee_reprend_le_prix_du_catalogue(deux_orgs):
    """Le modèle envoie parfois unit_price=0 : la ligne prend le prix catalogue
    et la facture est rattachée au client existant (pas de doublon)."""
    from apps.accounts.models import Client
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.invoicing.models import Invoice, Product
    ua, _ = deux_orgs
    ctx = {**AsyncSafeUserContext.from_user(ua), "modules": None}
    Product.objects.create(organization=ua.organization, name="Souris sans fil",
                           reference="SOU-1", price=Decimal("19.90"))
    args = {"client_name": "Durand", "items": [{"description": "Souris sans fil", "quantity": 2,
                                                "unit_price": 0}]}
    draft = async_to_sync(registry.call)("create_invoice", args, ctx)
    assert draft.get("needs_confirmation") and draft["matched_client"] == "Cabinet Durand Avocats"
    done = async_to_sync(registry.call)("create_invoice",
                                        {**args, **draft["confirm_params"], "force_create": True}, ctx)
    assert done["success"], done
    inv = Invoice.objects.get(id=done["data"]["id"])
    assert inv.items.first().unit_price == Decimal("19.90")
    assert Client.objects.filter(organization=ua.organization).count() == 1


@pytest.mark.django_db(transaction=True)
def test_produit_inconnu_sans_prix_pas_de_confirmation(deux_orgs):
    """Produit absent du catalogue et sans prix : on demande le prix au lieu
    de proposer une facture à 0."""
    from apps.ai_assistant._services_core import AsyncSafeUserContext
    from apps.invoicing.models import Invoice
    ua, _ = deux_orgs
    ctx = {**AsyncSafeUserContext.from_user(ua), "modules": None}
    before = Invoice.objects.count()
    res = async_to_sync(registry.call)("create_invoice", {
        "client_name": "Durand", "items": [{"description": "Imprimante laser couleur HP", "quantity": 3}]}, ctx)
    assert res["error"] == "missing_price" and not res.get("needs_confirmation")
    assert Invoice.objects.count() == before
