"""
Tests du mécanisme de confirmation par token signé (services/confirmation.py).

Garantit que la confirmation d'actions sensibles repose sur un token signé +
un choix explicite, et NON sur une interprétation de langage naturel.
"""
import time
import pytest

from apps.ai_assistant.services.confirmation import (
    PendingAction,
    ConfirmationOption,
    issue_token,
    resolve_token,
    build_creation_confirmation,
)


def _sample_pending():
    return PendingAction(
        action="create_client",
        original_params={"name": "Acme", "email": "a@acme.com"},
        entity_type="client",
        summary="Créer ce client ?",
        choices={"force_create": {"force_create": True}},
        options=[ConfirmationOption("Créer", "force_create", "primary"),
                 ConfirmationOption("Annuler", "cancel", "danger")],
    )


def test_token_roundtrip_force_create():
    token = issue_token(_sample_pending())
    resolved = resolve_token(token, "force_create")
    assert resolved is not None
    assert resolved["action"] == "create_client"
    assert resolved["params"]["force_create"] is True
    assert resolved["params"]["name"] == "Acme"      # params d'origine conservés
    assert resolved["cancelled"] is False


def test_token_cancel():
    token = issue_token(_sample_pending())
    resolved = resolve_token(token, "cancel")
    assert resolved["cancelled"] is True


def test_token_invalid_signature_returns_none():
    assert resolve_token("not-a-valid-token", "force_create") is None


def test_token_tampered_returns_none():
    token = issue_token(_sample_pending())
    tampered = token[:-3] + ("AAA" if not token.endswith("AAA") else "BBB")
    assert resolve_token(tampered, "force_create") is None


def test_token_expired_returns_none():
    token = issue_token(_sample_pending())
    # max_age=0 => immédiatement expiré (>= 1s d'âge garanti)
    time.sleep(1.1)
    assert resolve_token(token, "force_create", max_age=1) is None


def test_frontend_representation_has_options_and_token():
    pending = _sample_pending()
    token = issue_token(pending)
    fe = pending.to_frontend(token)
    assert fe["token"] == token
    assert fe["action"] == "create_client"
    assert fe["summary"]
    assert [o["choice"] for o in fe["options"]] == ["force_create", "cancel"]


def test_build_creation_confirmation_with_similar():
    similar = [{"id": "1", "name": "Acme Corp"}, {"id": "2", "name": "Acme Corporation"}]
    pending = build_creation_confirmation("create_client", {"name": "Acme"}, "client", similar=similar)
    choices = [o.choice for o in pending.options]
    assert "use_existing" in choices and "force_create" in choices and "cancel" in choices

    token = issue_token(pending)
    resolved = resolve_token(token, "use_existing")
    assert resolved["params"]["use_existing"] is True
    assert resolved["params"]["existing_id"] == "1"


def test_build_creation_confirmation_without_similar():
    pending = build_creation_confirmation("create_client", {"name": "Acme"}, "client", similar=None)
    choices = [o.choice for o in pending.options]
    assert choices == ["force_create", "cancel"]


# --------------------------------------------------------------- récapitulatif chiffré
def _invoice_draft(items, currency="EUR", new_client=True, **extra):
    return {
        "needs_confirmation": True,
        "entity_type": "invoice",
        "matched_client": None if new_client else "Garage Fontaine",
        "confirm_params": {"items": items},
        "draft_data": {"client_name": "Garage Fontaine", "items": items, "currency": currency, **extra},
        "nested_previews": ([{"entity_type": "client", "status": "will_be_created",
                              "draft_data": {"name": "Garage Fontaine"}}] if new_client else []),
    }


ITEMS = [
    {"description": "Classeur A4", "quantity": 2, "unit_price": 3.5},
    {"description": "Agenda", "quantity": 1, "unit_price": 12.9},
]
CTX = {"id": 7, "organization_id": 3, "currency": "EUR",
       "default_tax_rate": 20, "vat_exempt_small_business": False}


def test_invoice_recap_totals_with_org_default_rate():
    pending = build_creation_confirmation("create_invoice", {"client_name": "Garage Fontaine"}, "invoice",
                                          result=_invoice_draft(ITEMS), lang="fr")
    fe = pending.to_frontend(issue_token(pending, CTX))
    recap = fe["recap"]
    assert recap["currency"] == "EUR"
    assert recap["party"] == {"role": "client", "name": "Garage Fontaine", "is_new": True}
    assert [(l["designation"], l["quantity"], l["unit_price"], l["line_total"]) for l in recap["lines"]] == [
        ("Classeur A4", 2.0, 3.5, 7.0), ("Agenda", 1.0, 12.9, 12.9)]
    assert recap["total_ht"] == 19.9
    assert recap["tax_rate"] == 20.0
    assert recap["tax_amount"] == 3.98
    assert recap["total_ttc"] == 23.88
    # details reste une liste de chaînes (rétro-compatible), avec la ligne de totaux
    assert all(isinstance(d, str) for d in fe["details"])
    assert fe["details"][-1] == "Total HT : 19,90 € · TVA 20 % : 3,98 € · Total TTC : 23,88 €"
    assert any("sera créé" in d for d in fe["details"])


def test_invoice_recap_signs_resolved_rate_on_lines():
    pending = build_creation_confirmation("create_invoice", {"client_name": "Garage Fontaine"}, "invoice",
                                          result=_invoice_draft(ITEMS), lang="fr")
    token = issue_token(pending, CTX)
    params = resolve_token(token, "force_create", user_ctx=CTX)["params"]
    assert [it["tax_rate"] for it in params["items"]] == [20.0, 20.0]


def test_recap_line_rate_and_explicit_rate_take_precedence():
    items = [{"description": "Livre", "quantity": 1, "unit_price": 10, "tax_rate": 5.5},
             {"description": "Stylo", "quantity": 4, "unit_price": 2.5}]
    pending = build_creation_confirmation("create_quote", {"client_name": "X", "tax_rate": 10}, "quote",
                                          result={"needs_confirmation": True, "party_is_new": True,
                                                  "draft_data": {"client_name": "X", "items": items,
                                                                 "currency": "EUR"}}, lang="en")
    recap = pending.to_frontend(issue_token(pending, CTX))["recap"]
    assert [l["tax_rate"] for l in recap["lines"]] == [5.5, 10.0]
    assert recap["tax_rate"] is None          # taux mixtes
    assert recap["tax_amount"] == 1.55        # 0,55 + 1,00
    assert recap["total_ttc"] == 21.55


def test_recap_vat_exempt_org_has_no_vat():
    ctx = {**CTX, "vat_exempt_small_business": True}
    pending = build_creation_confirmation("create_invoice", {"client_name": "Garage Fontaine"}, "invoice",
                                          result=_invoice_draft(ITEMS, new_client=False), lang="de")
    fe = pending.to_frontend(issue_token(pending, ctx))
    assert fe["recap"]["tax_amount"] == 0.0 and fe["recap"]["total_ttc"] == 19.9
    assert fe["recap"]["party"]["is_new"] is False
    assert fe["details"][-1].startswith("Gesamt netto: 19,90 €")


def test_recap_without_user_ctx_leaves_tax_unknown():
    pending = build_creation_confirmation("create_invoice", {"client_name": "Garage Fontaine"}, "invoice",
                                          result=_invoice_draft(ITEMS), lang="fr")
    recap = pending.to_frontend(issue_token(pending))["recap"]
    assert recap["total_ht"] == 19.9
    assert recap["tax_amount"] is None and recap["total_ttc"] is None


def test_recap_uses_org_settings_when_ctx_has_no_rate():
    class _Settings:
        default_tax_rate = 19
        vat_exempt_small_business = False
        default_currency = "EUR"

    class _Org:
        settings = _Settings()

    ctx = {"id": 1, "organization_id": 2, "organization": _Org()}
    pending = build_creation_confirmation(
        "create_invoice", {"client_name": "Client"}, "invoice",
        result={"needs_confirmation": True, "party_is_new": True,
                "draft_data": {"client_name": "Client", "items": [{"description": "Papier", "quantity": 10,
                                                                    "unit_price": 4}]}}, lang="fr")
    recap = pending.to_frontend(issue_token(pending, ctx))["recap"]
    assert recap["currency"] == "EUR"
    assert recap["party"]["role"] == "client"
    assert recap["tax_amount"] == 7.6 and recap["total_ttc"] == 47.6


def test_purchase_order_recap_shows_no_vat():
    """Le BC créé par l'assistant ne porte pas de TVA : la carte n'annonce que le HT."""
    class _Settings:
        default_tax_rate = 19
        vat_exempt_small_business = False
        default_currency = "EUR"

    class _Org:
        settings = _Settings()

    ctx = {"id": 1, "organization_id": 2, "organization": _Org()}
    pending = build_creation_confirmation(
        "create_purchase_order", {"supplier_name": "Fourn"}, "purchase_order",
        result={"needs_confirmation": True, "party_is_new": True, "matched_supplier": None,
                "draft_data": {"supplier_name": "Fourn", "items": [{"description": "Papier", "quantity": 10,
                                                                     "unit_price": 4}]}}, lang="fr")
    fe = pending.to_frontend(issue_token(pending, ctx))
    recap = fe["recap"]
    assert recap["party"]["role"] == "supplier"
    assert recap["total_ht"] == 40.0
    assert recap["tax_amount"] is None and recap["total_ttc"] is None
    assert not any("TVA" in d for d in fe["details"])


def test_non_document_confirmation_has_no_recap():
    pending = build_creation_confirmation("create_client", {"name": "Acme", "city": "Lyon"}, "client")
    fe = pending.to_frontend(issue_token(pending, CTX))
    assert "recap" not in fe
    assert "Ville : Lyon" in fe["details"]
