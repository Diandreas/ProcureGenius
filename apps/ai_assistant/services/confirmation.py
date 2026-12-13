"""
Confirmation d'actions sensibles par TOKEN SIGNÉ (round-trip structuré).

Remplace l'ancienne détection par mots-clés ('ok'/'oui'/'non') et l'heuristique
sur les clés du dict, qui étaient la principale source de bugs de l'orchestration.

Principe :
  - Quand l'IA veut exécuter une action sensible (création/suppression) ou qu'un
    doublon potentiel est détecté, l'Orchestrator émet un PendingAction sérialisé
    en token signé (django.core.signing, avec TTL).
  - Le front affiche des options explicites (ex: "Utiliser l'existant" /
    "Créer quand même" / "Annuler") portant chacune un `choice`.
  - Le front renvoie {token, choice} : aucune interprétation de langage naturel.
  - L'Orchestrator vérifie la signature + le TTL, fusionne les paramètres du choix,
    et ré-exécute l'action via le registry.
"""
from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional

from django.core import signing

logger = logging.getLogger(__name__)

SALT = "ai_assistant.pending_action"
DEFAULT_MAX_AGE = 1800  # 30 minutes


@dataclass
class ConfirmationOption:
    """Une option présentée à l'utilisateur (bouton)."""
    label: str
    choice: str                       # 'use_existing' | 'force_create' | 'cancel' | ...
    variant: str = "default"          # hint UI: 'primary' | 'default' | 'danger'


@dataclass
class PendingAction:
    """Action en attente de confirmation utilisateur."""
    action: str
    original_params: Dict[str, Any]
    entity_type: Optional[str] = None
    summary: str = ""
    # choices : par choix, les params supplémentaires à fusionner avant ré-exécution
    choices: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    options: List[ConfirmationOption] = field(default_factory=list)

    # ------------------------------------------------------------ (de)sérialisation
    # Lignes de récapitulatif (« Client : … », « Total : … ») affichées sous le
    # résumé. Champ ajouté au contrat `needs_confirmation` (rétro-compatible).
    details: List[str] = field(default_factory=list)
    # Récapitulatif chiffré d'une facture / d'un devis / d'un bon de commande
    # (lignes, total HT, TVA, total TTC, devise, tiers). Brut à la construction
    # (taux de TVA explicites seulement) ; complété avec le taux par défaut de
    # l'organisation quand le contexte utilisateur est connu (`to_token`).
    recap: Dict[str, Any] = field(default_factory=dict)
    _org_defaults: Dict[str, Any] = field(default_factory=dict, repr=False, compare=False)

    def to_token(self, max_age: int = DEFAULT_MAX_AGE, user_ctx: Optional[Dict[str, Any]] = None) -> str:  # noqa: ARG002 (TTL appliqué à la lecture)
        if self.recap and user_ctx is not None:
            self._org_defaults = _org_tax_defaults(user_ctx)
            self._sign_line_rates()
        payload = {
            "action": self.action,
            "original_params": self.original_params,
            "entity_type": self.entity_type,
            "choices": self.choices,
            # Usage unique (anti double-clic / rejeu) et lié à l'utilisateur et
            # à l'organisation qui ont reçu la demande de confirmation.
            "jti": uuid.uuid4().hex,
        }
        uid, org = _ctx_identity(user_ctx)
        if uid is not None:
            payload["uid"] = uid
        if org is not None:
            payload["org"] = org
        return signing.dumps(payload, salt=SALT)

    def computed_recap(self) -> Optional[Dict[str, Any]]:
        """Récapitulatif chiffré (montants calculés), ou None hors facture/devis/BC."""
        if not self.recap:
            return None
        return compute_recap(self.recap, self._org_defaults)

    def _sign_line_rates(self) -> None:
        """Reporte le taux de TVA résolu sur les lignes signées (facture / devis)
        sans taux explicite : le document créé à la confirmation porte ainsi la
        TVA affichée sur la carte (et non 0 %)."""
        if self.action not in ("create_invoice", "create_quote"):
            return
        recap = self.computed_recap() or {}
        items = self.original_params.get("items")
        lines = recap.get("lines") or []
        if not isinstance(items, list) or len(items) != len(lines):
            return
        signed = []
        for item, line in zip(items, lines):
            if isinstance(item, dict) and item.get("tax_rate") in (None, "") and line.get("tax_rate") is not None:
                item = {**item, "tax_rate": line["tax_rate"]}
            signed.append(item)
        self.original_params = {**self.original_params, "items": signed}

    def to_frontend(self, token: str) -> Dict[str, Any]:
        """Représentation envoyée au front dans `needs_confirmation`.

        `details` reste une liste de chaînes (rétro-compatible) ; pour une
        facture / un devis / un BC, une ligne de totaux y est ajoutée et le
        détail structuré est fourni dans `recap` (lignes, HT, TVA, TTC, devise).
        """
        details = list(self.details)
        recap = self.computed_recap()
        if recap and recap.get("totals_line"):
            details.append(recap.pop("totals_line"))
        for note in (recap or {}).get("notes") or []:
            if note not in details:
                details.append(note)
        data = {
            "token": token,
            "action": self.action,
            "entity_type": self.entity_type,
            "summary": self.summary,
            "details": details,
            "options": [asdict(o) for o in self.options],
        }
        if recap:
            data["recap"] = recap
        return data


def _ctx_identity(user_ctx: Optional[Dict[str, Any]]):
    if not isinstance(user_ctx, dict):
        return None, None
    uid = user_ctx.get("id")
    org = user_ctx.get("organization_id") or getattr(user_ctx.get("organization"), "id", None)
    return (str(uid) if uid is not None else None), (str(org) if org is not None else None)


def issue_token(pending: PendingAction, user_ctx: Optional[Dict[str, Any]] = None) -> str:
    """Émet le token signé pour une action en attente."""
    return pending.to_token(user_ctx=user_ctx)


def _consume_once(jti: str, max_age: int) -> bool:
    """True la première fois qu'un jti est présenté, False ensuite (rejeu)."""
    try:
        from django.core.cache import cache
        return bool(cache.add(f"ai_confirm_jti:{jti}", 1, max_age + 60))
    except Exception:  # cache indisponible : on ne bloque pas l'utilisateur
        logger.warning("Cache indisponible : contrôle d'usage unique du token ignoré.")
        return True


def resolve_token(token: str, choice: str, max_age: int = DEFAULT_MAX_AGE,
                  user_ctx: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    """Vérifie le token et retourne l'action + les params fusionnés pour le choix donné.

    Retour :
        {'action': str, 'params': dict, 'entity_type': str|None, 'cancelled': bool}
        ou None si le token est invalide, expiré, déjà utilisé, ou émis pour un
        autre utilisateur / une autre organisation.
    """
    try:
        payload = signing.loads(token, salt=SALT, max_age=max_age)
    except signing.SignatureExpired:
        logger.info("PendingAction token expiré.")
        return None
    except signing.BadSignature:
        logger.warning("PendingAction token invalide (signature).")
        return None

    uid, org = _ctx_identity(user_ctx)
    if payload.get("uid") is not None and uid is not None and payload["uid"] != uid:
        logger.warning("PendingAction token présenté par un autre utilisateur.")
        return None
    if payload.get("org") is not None and org is not None and payload["org"] != org:
        logger.warning("PendingAction token présenté depuis une autre organisation.")
        return None
    if payload.get("jti") and not _consume_once(payload["jti"], max_age):
        logger.info("PendingAction token déjà utilisé.")
        return None

    if choice == "cancel":
        return {
            "action": payload.get("action"),
            "params": {},
            "entity_type": payload.get("entity_type"),
            "cancelled": True,
        }

    original = payload.get("original_params") or {}
    choice_params = (payload.get("choices") or {}).get(choice, {}) or {}
    merged = {**original, **choice_params}

    return {
        "action": payload.get("action"),
        "params": merged,
        "entity_type": payload.get("entity_type"),
        "cancelled": False,
    }




# ------------------------------------------------------------- adresse (client)
import re as _re

_STREET_WORDS_RE = _re.compile(
    r"\b(rue|avenue|av\.?|bd|boulevard|chemin|place|all[ée]e|impasse|route|quai|cours|lieu-dit|"
    r"zone|z\.?i\.?|z\.?a\.?|bp|parc|r[ée]sidence|lotissement|"
    r"street|st\.|road|rd\.?|lane|stra(ss|ß)e|weg|platz|gasse)\b", _re.IGNORECASE)
_POSTAL_CITY_RE = _re.compile(r"(?:^|[,\n]\s*)(\d{4,5})\s+([^\d,\n][^,\n]*?)\s*$")


def split_address_fields(params: Dict[str, Any]) -> Dict[str, str]:
    """Sépare l'adresse saisie en rue / code postal / ville.

    Le modèle envoyait souvent la seule ville dans `address` (« Lyon »), affichée
    « Adresse : Lyon ». Règles :
      - `city` / `postal_code` explicites : conservés ;
      - « 12 rue X, 69002 Lyon » -> rue « 12 rue X », code postal, ville ;
      - adresse sans chiffre ni virgule, de 4 mots au plus (« Lyon »,
        « Saint-Étienne ») -> c'est une ville.
    """
    params = params if isinstance(params, dict) else {}
    street = str(params.get("address") or "").strip()
    postal = str(params.get("postal_code") or params.get("zip_code") or "").strip()
    city = str(params.get("city") or "").strip()
    if street and not city:
        m = _POSTAL_CITY_RE.search(street)
        if m:
            postal = postal or m.group(1)
            city = m.group(2).strip()
            street = street[:m.start()].strip(" ,\n")
        elif (not any(ch.isdigit() for ch in street) and "," not in street and len(street.split()) <= 4
              and not _STREET_WORDS_RE.search(street)):
            city, street = street, ""
    return {"address": street, "postal_code": postal, "city": city}


def compose_address(fields: Dict[str, str]) -> str:
    """Adresse unique (champ `address` du client) : « rue\ncode postal ville »."""
    locality = " ".join(p for p in (fields.get("postal_code"), fields.get("city")) if p)
    return "\n".join(p for p in (fields.get("address"), locality) if p)

# ------------------------------------------------------------- totaux (recap)
def _dec(value: Any):
    from decimal import Decimal, InvalidOperation
    if value in (None, ""):
        return None
    try:
        d = Decimal(str(value).replace(",", ".").strip())
    except (InvalidOperation, ValueError, TypeError):
        return None
    return d if d.is_finite() else None


def _num(value: Any) -> float:
    return float(value)


def _org_tax_defaults(user_ctx: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Taux de TVA par défaut, régime de franchise et devise de l'organisation.

    Lit d'abord les clés pré-calculées du contexte (sûres en async), puis les
    réglages de l'organisation (relation déjà chargée par AsyncSafeUserContext ;
    toute erreur, y compris un accès base interdit en async, est ignorée).
    """
    ctx = user_ctx if isinstance(user_ctx, dict) else {}
    out: Dict[str, Any] = {
        "default_tax_rate": ctx.get("default_tax_rate"),
        "vat_exempt": ctx.get("vat_exempt_small_business"),
        "currency": ctx.get("currency"),
    }
    if out["default_tax_rate"] is None or out["vat_exempt"] is None:
        org = ctx.get("organization")
        try:
            st = org.settings if org is not None else None
        except Exception:  # pas de réglages / accès base impossible ici
            st = None
        if st is not None:
            if out["default_tax_rate"] is None:
                out["default_tax_rate"] = getattr(st, "default_tax_rate", None)
            if out["vat_exempt"] is None:
                out["vat_exempt"] = getattr(st, "vat_exempt_small_business", None)
            out["currency"] = out["currency"] or getattr(st, "default_currency", None) or None
    return out


def _build_doc_recap(action: str, params: Dict[str, Any], draft: Dict[str, Any],
                     party: Optional[Dict[str, Any]], lang: str) -> Dict[str, Any]:
    """Récapitulatif brut (sans taux par défaut) d'une facture / d'un devis / d'un BC."""
    items = draft.get("items") or params.get("items") or []
    doc_rate = _dec(params.get("tax_rate"))
    if doc_rate is None:
        doc_rate = _dec(draft.get("tax_rate"))
    lines = []
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        name = (it.get("description") or it.get("product_name") or it.get("name")
                or it.get("product_reference") or "")
        qty = _dec(it.get("quantity"))
        price = _dec(it.get("unit_price") if it.get("unit_price") not in (None, "") else it.get("price"))
        rate = _dec(it.get("tax_rate"))
        disc = _dec(it.get("discount_percent"))
        lines.append({
            "designation": str(name)[:120],
            "quantity": str(qty if qty is not None else 1),
            "unit_price": str(price) if price is not None else None,
            "tax_rate": str(rate) if rate is not None else None,
            "discount_percent": str(disc) if disc is not None else None,
        })
    return {
        "action": action,
        "lang": lang,
        "currency": draft.get("currency") or params.get("currency") or None,
        "doc_tax_rate": str(doc_rate) if doc_rate is not None else None,
        "discount_percent": str(_dec(params.get("discount_percent")) or "") or None,
        "party": party,
        "lines": lines,
    }



# ------------------------------------------------------- conditionnement (lots)
# « lot / pack / paquet » : nombre direct accepté (« Pack 12 surligneurs ») ;
# autres contenants : connecteur obligatoire (« boîte de 50 »), sinon « Box 2 To »
# (disque dur) passerait pour un lot de 2.
_PACK_N_RE = _re.compile(
    r"\b(?:lot|pack|paquet|packung)s?\s*(?:de|d'|of|mit|à|a|x)?\s*(\d+)\b"
    r"|\b(?:bo[iî]te|carton|sachet|coffret|set|box|karton|schachtel)s?\s*(?:de|d'|of|mit|à|x)\s*(\d+)\b"
    r"|\b(\d+)\s*(?:er)?[- ]?(?:pack|set)\b",
    _re.IGNORECASE)
# Mot seul (sans nombre) : « lot », « paquet » ; « pack » seul désigne souvent une
# offre groupée (« Pack Office ») et non un conditionnement.
_PACK_WORD_RE = _re.compile(r"\b(?:lot|paquet|packung)s?\b", _re.IGNORECASE)


def pack_size(designation: Any):
    """Conditionnement d'un produit d'après son nom : (True, 10) pour « … (lot de 10) »,
    (True, None) pour un lot sans nombre, (False, None) sinon."""
    text = str(designation or "")
    m = _PACK_N_RE.search(text)
    if m:
        try:
            n = int(m.group(1) or m.group(2) or m.group(3))
        except (TypeError, ValueError):
            n = None
        if n and n > 1:
            return True, n
    if _PACK_WORD_RE.search(text):
        return True, None
    return False, None


def _fmt_qty(value: Any) -> str:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return str(value)
    return str(int(f)) if f.is_integer() else f"{f:g}"


def pack_texts(lines: List[Dict[str, Any]], lang: str) -> Dict[str, List[str]]:
    """Mentions à afficher quand une ligne porte sur un produit vendu par lots :
    `summary` (réponse de l'assistant) et `notes` (carte), dédoublonnées."""
    t = _t(lang)
    summary, notes = [], []
    for line in lines or []:
        is_pack, n = pack_size(line.get("designation"))
        if not is_pack:
            continue
        q = _fmt_qty(line.get("quantity", 1))
        name = line.get("designation") or ""
        if n:
            label = t["pack_qty"].format(q=q, n=n)
            try:
                units = _fmt_qty(float(line.get("quantity", 1)) * n)
            except (TypeError, ValueError):
                units = None
            summary.append(t["pack_summary"].format(name=name, label=label, units=units) if units
                           else f"{name} : {label}.")
            note = t["pack_note"].format(n=n)
        else:
            summary.append(t["pack_summary_generic"].format(name=name, q=q))
            note = t["pack_note_generic"]
        if note not in notes:
            notes.append(note)
    return {"summary": summary, "notes": notes}

def compute_recap(raw: Dict[str, Any], org_defaults: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Montants d'un récapitulatif : quantité × PU HT par ligne, total HT, TVA, TTC.

    Taux de TVA d'une ligne : taux de la ligne, sinon taux du document
    (paramètre `tax_rate`), sinon taux par défaut de l'organisation (0 si
    l'organisation relève de la franchise en base) — comme le formulaire de
    facture et le devis créé par l'assistant. La TVA suit apps/invoicing/vat.py :
    somme des TVA par ligne (remise globale répartie au prorata), arrondie.
    """
    from decimal import Decimal
    from apps.invoicing.vat import compute_tax_amount, round_amount

    org_defaults = org_defaults or {}
    lang = raw.get("lang") or "fr"
    t = _t(lang)
    currency = raw.get("currency") or org_defaults.get("currency") or None
    exempt = bool(org_defaults.get("vat_exempt"))
    fallback = _dec(raw.get("doc_tax_rate"))
    if fallback is None:
        fallback = Decimal("0") if exempt else _dec(org_defaults.get("default_tax_rate"))
    # Bon de commande : le BC créé par l'assistant ne porte pas de TVA (total =
    # sous-total HT, cf. ActionExecutor.create_purchase_order) ; afficher une
    # TVA et un TTC ferait annoncer un montant différent du document créé.
    is_po = raw.get("action") == "create_purchase_order"

    lines_out, vat_items = [], []
    subtotal = Decimal("0")
    missing = False
    for line in raw.get("lines") or []:
        qty = _dec(line.get("quantity"))
        qty = qty if qty is not None else Decimal("1")
        price = _dec(line.get("unit_price"))
        if price is None or price <= 0:
            missing = True
        price = price if price is not None else Decimal("0")
        disc = _dec(line.get("discount_percent")) or Decimal("0")
        total = round_amount(qty * price * (Decimal("100") - disc) / Decimal("100"))
        rate = None if is_po else _dec(line.get("tax_rate"))
        rate = rate if (rate is not None or is_po) else fallback
        subtotal += total
        vat_items.append({"total_price": total, "tax_rate": rate or Decimal("0")})
        line_out = {
            "designation": line.get("designation") or "",
            "quantity": _num(qty),
            "unit_price": _num(price),
            "line_total": _num(total),
            "tax_rate": _num(rate) if rate is not None else None,
        }
        is_pack, n = pack_size(line_out["designation"])
        if is_pack:
            # Produit vendu par lots : la quantité est un nombre de lots.
            line_out["pack_size"] = n
            if n:
                line_out["quantity_label"] = t["pack_qty"].format(q=_fmt_qty(qty), n=n)
        lines_out.append(line_out)

    doc_disc = _dec(raw.get("discount_percent")) or Decimal("0")
    discount = round_amount(subtotal * doc_disc / Decimal("100")) if doc_disc > 0 else Decimal("0")
    total_ht = subtotal - discount
    rates = {l["tax_rate"] for l in lines_out}
    tax_known = None not in rates and bool(lines_out)
    tax = compute_tax_amount(vat_items, subtotal, discount) if tax_known else None
    total_ttc = total_ht + tax if tax is not None else None
    single_rate = next(iter(rates)) if len(rates) == 1 else None

    out: Dict[str, Any] = {
        "currency": currency,
        "party": raw.get("party"),
        "lines": lines_out,
        "subtotal": _num(subtotal),
        "discount_amount": _num(discount),
        "total_ht": _num(total_ht),
        "tax_rate": single_rate,
        "tax_amount": _num(tax) if tax is not None else None,
        "total_ttc": _num(total_ttc) if total_ttc is not None else None,
        "vat_exempt": exempt,
        "missing_prices": missing,
    }
    notes = pack_texts(lines_out, lang)["notes"]
    if notes:
        out["notes"] = notes
    if lines_out and currency:
        from apps.ai_assistant.language import format_money
        fm = lambda v: format_money(v, currency, lang)  # noqa: E731
        parts = [t["totals_ht"].format(amount=fm(total_ht))]
        if tax is not None:
            rate_txt = (f"{single_rate:g}".replace(".", "," if lang != "en" else ".")
                        if single_rate is not None else "")
            parts.append((t["totals_vat_rate"].format(rate=rate_txt) if rate_txt else t["totals_vat"])
                         + f" {fm(tax)}")
            parts.append(t["totals_ttc"].format(amount=fm(total_ttc)))
        out["totals_line"] = " · ".join(parts)
    return out

# ----------------------------------------------------------------------- helpers
# Libellés localisés (fr / en / de) des récapitulatifs de confirmation.
_T = {
    "fr": {
        "entity": {"client": "le client", "supplier": "le fournisseur", "product": "le produit",
                   "invoice": "la facture", "quote": "le devis", "purchase_order": "le bon de commande",
                   "report": "le rapport", "journal_entry": "l'écriture"},
        "noun": {"client": "client", "supplier": "fournisseur", "product": "produit",
                 "invoice": "facture", "quote": "devis", "purchase_order": "bon de commande"},
        "create": "Créer", "confirm": "Confirmer", "cancel": "Annuler", "delete": "Supprimer",
        "send": "Envoyer", "use": "Utiliser {name}", "new": "Nouveau {noun} « {name} »",
        "create_anyway": "Créer quand même",
        "create_invoice": "Créer une facture pour {party} ?",
        "create_quote": "Créer un devis pour {party} ?",
        "create_purchase_order": "Créer un bon de commande pour {party} ?",
        "create_entity": "Créer {entity} {name} ?",
        "party_existing": "{label} : {name} (déjà enregistré)",
        "party_new": "{label} : {name} — n'existe pas encore, il sera créé",
        "client_label": "Client", "supplier_label": "Fournisseur",
        "similar": "{noun_cap} proche déjà enregistré : {names}. Utiliser l'existant ou créer un nouveau {noun} ?",
        "ambiguous": "Plusieurs {noun}s correspondent à « {name} ». Lequel voulez-vous utiliser ?",
        "due": "Échéance : {date}", "total": "Montant HT indiqué : {amount}",
        "delete_q": "Supprimer {entity} {ref} ? Cette action est définitive.",
        "send_invoice": "Envoyer la facture {ref} par email{to} ?",
        "send_purchase_order": "Envoyer le bon de commande {ref} par email{to} ?",
        "to": " à {email}",
        "update_q": "Modifier {entity} {ref} ?",
        "adjust_stock": "{verb} {qty} unité(s) au stock de {ref} ?",
        "adjust_add": "Ajouter", "adjust_remove": "Retirer",
        "create_expense": "Enregistrer la dépense « {ref} » ?",
        "create_journal_entry": "Passer l'écriture comptable « {ref} » ?",
        "add_items": "Ajouter {n} article(s) à {entity} {ref} ?",
        "convert_quote_to_invoice": "Convertir le devis {ref} en facture ?",
        "undo_last_action": "Annuler votre dernière action ?",
        "generic": "Confirmer l'action « {action} » ?",
        "field": "{field} : {value}",
        "latest": "le plus récent",
        "excl_tax": "HT",
        "totals_ht": "Total HT : {amount}", "totals_vat_rate": "TVA {rate} % :", "totals_vat": "TVA :",
        "totals_ttc": "Total TTC : {amount}",
        "pack_qty": "{q} × lot de {n}",
        "pack_summary": "{name} : {label}, soit {units} unités.",
        "pack_summary_generic": "{name} : {q} lot(s).",
        "pack_note": "Quantité exprimée en lots de {n} — modifiez si besoin.",
        "pack_note_generic": "Quantité exprimée en lots (conditionnement du produit) — modifiez si besoin.",
        "pack_edit": "Modifiez la quantité si vous vouliez des unités.",
        "labels": {"contact_person": "Contact", "address": "Adresse",
                   "email": "Email", "phone": "Téléphone", "city": "Ville", "price": "Prix",
                   "reference": "Référence"},
    },
    "en": {
        "entity": {"client": "customer", "supplier": "supplier", "product": "product",
                   "invoice": "invoice", "quote": "quote", "purchase_order": "purchase order",
                   "report": "report", "journal_entry": "journal entry"},
        "noun": {"client": "customer", "supplier": "supplier", "product": "product",
                 "invoice": "invoice", "quote": "quote", "purchase_order": "purchase order"},
        "create": "Create", "confirm": "Confirm", "cancel": "Cancel", "delete": "Delete",
        "send": "Send", "use": "Use {name}", "new": "New {noun} \"{name}\"",
        "create_anyway": "Create anyway",
        "create_invoice": "Create an invoice for {party}?",
        "create_quote": "Create a quote for {party}?",
        "create_purchase_order": "Create a purchase order for {party}?",
        "create_entity": "Create {entity} {name}?",
        "party_existing": "{label}: {name} (existing)",
        "party_new": "{label}: {name} — does not exist yet, it will be created",
        "client_label": "Customer", "supplier_label": "Supplier",
        "similar": "A similar {noun} already exists: {names}. Use it or create a new {noun}?",
        "ambiguous": "Several {noun}s match \"{name}\". Which one should I use?",
        "due": "Due date: {date}", "total": "Amount (excl. tax): {amount}",
        "delete_q": "Delete {entity} {ref}? This cannot be undone.",
        "send_invoice": "Send invoice {ref} by email{to}?",
        "send_purchase_order": "Send purchase order {ref} by email{to}?",
        "to": " to {email}",
        "update_q": "Update {entity} {ref}?",
        "adjust_stock": "{verb} {qty} unit(s) for {ref}?",
        "adjust_add": "Add", "adjust_remove": "Remove",
        "create_expense": "Record the expense \"{ref}\"?",
        "create_journal_entry": "Post the journal entry \"{ref}\"?",
        "add_items": "Add {n} item(s) to {entity} {ref}?",
        "convert_quote_to_invoice": "Convert quote {ref} into an invoice?",
        "undo_last_action": "Undo your last action?",
        "generic": "Confirm the action \"{action}\"?",
        "field": "{field}: {value}",
        "latest": "latest",
        "excl_tax": "excl. tax",
        "totals_ht": "Total excl. tax: {amount}", "totals_vat_rate": "VAT {rate}%:", "totals_vat": "VAT:",
        "totals_ttc": "Total incl. tax: {amount}",
        "pack_qty": "{q} × pack of {n}",
        "pack_summary": "{name}: {label}, i.e. {units} units.",
        "pack_summary_generic": "{name}: {q} pack(s).",
        "pack_note": "Quantity expressed in packs of {n} — edit if needed.",
        "pack_note_generic": "Quantity expressed in packs (product packaging) — edit if needed.",
        "pack_edit": "Change the quantity if you meant single units.",
        "labels": {"contact_person": "Contact", "address": "Address",
                   "email": "Email", "phone": "Phone", "city": "City", "price": "Price",
                   "reference": "Reference"},
    },
    "de": {
        "entity": {"client": "den Kunden", "supplier": "den Lieferanten", "product": "das Produkt",
                   "invoice": "die Rechnung", "quote": "das Angebot", "purchase_order": "die Bestellung",
                   "report": "den Bericht", "journal_entry": "die Buchung"},
        "noun": {"client": "Kunde", "supplier": "Lieferant", "product": "Produkt",
                 "invoice": "Rechnung", "quote": "Angebot", "purchase_order": "Bestellung"},
        "create": "Erstellen", "confirm": "Bestätigen", "cancel": "Abbrechen", "delete": "Löschen",
        "send": "Senden", "use": "{name} verwenden", "new": "Neu: {noun} „{name}“",
        "create_anyway": "Trotzdem erstellen",
        "create_invoice": "Rechnung für {party} erstellen?",
        "create_quote": "Angebot für {party} erstellen?",
        "create_purchase_order": "Bestellung bei {party} erstellen?",
        "create_entity": "{entity} {name} erstellen?",
        "party_existing": "{label}: {name} (bereits vorhanden)",
        "party_new": "{label}: {name} — noch nicht vorhanden, wird angelegt",
        "client_label": "Kunde", "supplier_label": "Lieferant",
        "similar": "Ähnlicher Eintrag ({noun}) vorhanden: {names}. Diesen verwenden oder neu anlegen?",
        "ambiguous": "Mehrere Einträge ({noun}) passen zu „{name}“. Welchen möchten Sie verwenden?",
        "due": "Fällig am: {date}", "total": "Betrag (netto): {amount}",
        "delete_q": "{entity} {ref} löschen? Dies kann nicht rückgängig gemacht werden.",
        "send_invoice": "Rechnung {ref} per E-Mail senden{to}?",
        "send_purchase_order": "Bestellung {ref} per E-Mail senden{to}?",
        "to": " an {email}",
        "update_q": "{entity} {ref} ändern?",
        "adjust_stock": "{qty} Einheit(en) beim Bestand von {ref} {verb}?",
        "adjust_add": "hinzufügen", "adjust_remove": "entfernen",
        "create_expense": "Ausgabe „{ref}“ erfassen?",
        "create_journal_entry": "Buchung „{ref}“ erfassen?",
        "add_items": "{n} Position(en) zu {entity} {ref} hinzufügen?",
        "convert_quote_to_invoice": "Angebot {ref} in eine Rechnung umwandeln?",
        "undo_last_action": "Ihre letzte Aktion rückgängig machen?",
        "generic": "Aktion „{action}“ bestätigen?",
        "field": "{field}: {value}",
        "latest": "das letzte",
        "excl_tax": "netto",
        "totals_ht": "Gesamt netto: {amount}", "totals_vat_rate": "MwSt. {rate} %:", "totals_vat": "MwSt.:",
        "totals_ttc": "Gesamt brutto: {amount}",
        "pack_qty": "{q} × Packung à {n}",
        "pack_summary": "{name}: {label}, also {units} Stück.",
        "pack_summary_generic": "{name}: {q} Packung(en).",
        "pack_note": "Menge in Packungen à {n} angegeben — bei Bedarf ändern.",
        "pack_note_generic": "Menge in Packungen angegeben (Verpackungseinheit) — bei Bedarf ändern.",
        "pack_edit": "Ändern Sie die Menge, falls Sie Einzelstücke meinten.",
        "labels": {"contact_person": "Ansprechpartner", "address": "Adresse",
                   "email": "E-Mail", "phone": "Telefon", "city": "Ort", "price": "Preis",
                   "reference": "Referenz"},
    },
}

# Actions sensibles SANS confirmation propre dans leur handler : l'orchestrateur
# les intercepte et demande la confirmation AVANT toute exécution.
GATED_ACTIONS = {
    "delete_supplier", "delete_invoice", "delete_purchase_order", "delete_client", "delete_product",
    "send_invoice", "send_purchase_order",
    "update_supplier", "update_invoice", "update_purchase_order", "update_client", "update_product",
    "adjust_stock", "create_journal_entry", "create_expense",
    "add_invoice_items", "add_po_items", "convert_quote_to_invoice", "undo_last_action",
}


def requires_confirmation(action: str) -> bool:
    """Vrai pour toute action qui modifie, supprime ou envoie quelque chose sans
    gérer elle-même la confirmation (cf. GATED_ACTIONS)."""
    name = action or ""
    return name in GATED_ACTIONS or name.startswith(("delete_", "send_", "update_", "adjust_"))


def _t(lang: Optional[str]) -> Dict[str, Any]:
    return _T.get(lang or "fr", _T["fr"])


def _entity_of(action: str) -> Optional[str]:
    for key in ("purchase_order", "invoice", "quote", "client", "supplier", "product", "report"):
        if key in (action or ""):
            return key
    if (action or "") == "add_po_items":
        return "purchase_order"
    if "journal" in (action or ""):
        return "journal_entry"
    return None


def _ref(params: Dict[str, Any], lang: str) -> str:
    for key in ("invoice_number", "po_number", "quote_number", "client_name", "supplier_name",
                "product_name", "product_reference", "name", "description", "invoice_id",
                "po_id", "client_id", "supplier_id", "product_id"):
        value = params.get(key)
        if value not in (None, ""):
            return str(value)[:80]
    return _t(lang)["latest"]


def _item_lines(items: Any, currency: Optional[str] = None, lang: str = "fr") -> List[str]:
    """« 2 × Souris sans fil » (+ « — 19,90 € HT » quand le prix est connu)."""
    lines = []
    if isinstance(items, list):
        for it in items[:8]:
            if not isinstance(it, dict):
                continue
            name = it.get("description") or it.get("product_name") or it.get("name") or it.get("product_reference")
            if not name:
                continue
            qty = it.get("quantity", 1)
            try:
                qty = int(qty) if float(qty).is_integer() else qty
            except (TypeError, ValueError):
                pass
            line = f"{qty} × {name}"
            try:
                price = float(it.get("unit_price") or 0)
            except (TypeError, ValueError):
                price = 0
            if price > 0 and currency:
                from apps.ai_assistant.language import format_money
                line += f" — {format_money(price, currency, lang)} {_t(lang)['excl_tax']}"
            lines.append(line)
    return lines


def _human_date(value: Any, lang: str) -> str:
    """« 2027-01-12 » -> « 12/01/2027 » (fr), « 12 Jan 2027 » (en, sans ambiguïté), « 12.01.2027 » (de)."""
    from datetime import date as _date
    try:
        d = _date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return str(value)
    if lang == "en":
        months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        return f"{d.day} {months[d.month - 1]} {d.year}"
    if lang == "de":
        return d.strftime("%d.%m.%Y")
    return d.strftime("%d/%m/%Y")


def build_action_confirmation(action: str, params: Dict[str, Any], lang: str = "fr") -> PendingAction:
    """PendingAction pour une action sensible interceptée AVANT exécution."""
    t = _t(lang)
    entity = _entity_of(action)
    entity_label = t["entity"].get(entity, "") if entity else ""
    ref = _ref(params or {}, lang)
    details: List[str] = []
    variant = "primary"
    confirm_label = t["confirm"]

    if action.startswith("delete_"):
        summary = t["delete_q"].format(entity=entity_label, ref=ref)
        variant, confirm_label = "danger", t["delete"]
    elif action in ("send_invoice", "send_purchase_order"):
        email = params.get("recipient_email")
        summary = t[action].format(ref=ref, to=t["to"].format(email=email) if email else "")
        confirm_label = t["send"]
    elif action.startswith("update_"):
        summary = t["update_q"].format(entity=entity_label, ref=ref)
        skip = {"invoice_number", "invoice_id", "po_number", "po_id", "client_id", "supplier_id",
                "product_id", "product_reference"}
        for key, value in (params or {}).items():
            if key in skip or value in (None, "") or isinstance(value, (dict, list)):
                continue
            if key in ("name", "client_name", "supplier_name", "product_name") and str(value) == ref:
                continue
            details.append(t["field"].format(field=key, value=str(value)[:80]))
    elif action == "adjust_stock":
        verb = t["adjust_remove"] if params.get("adjustment_type") == "remove" else t["adjust_add"]
        summary = t["adjust_stock"].format(verb=verb, qty=params.get("quantity", "?"), ref=ref)
        if params.get("reason"):
            details.append(str(params["reason"])[:120])
    elif action in ("create_expense", "create_journal_entry"):
        summary = t[action].format(ref=str(params.get("description") or ref)[:80])
        if params.get("amount") not in (None, ""):
            details.append(t["field"].format(field="Montant" if lang == "fr" else "Amount",
                                             value=params.get("amount")))
    elif action in ("add_invoice_items", "add_po_items"):
        items = params.get("items") or []
        summary = t["add_items"].format(n=len(items) if isinstance(items, list) else 1,
                                        entity=entity_label, ref=ref)
        details.extend(_item_lines(items))
    elif action in ("convert_quote_to_invoice", "undo_last_action"):
        summary = t[action].format(ref=params.get("quote_number") or t["latest"])
    else:
        summary = t["generic"].format(action=action)

    return PendingAction(
        action=action,
        original_params=dict(params or {}),
        entity_type=entity,
        summary=summary,
        details=details,
        choices={"confirm": {}},
        options=[
            ConfirmationOption(confirm_label, "confirm", variant),
            ConfirmationOption(t["cancel"], "cancel", "default" if variant == "danger" else "danger"),
        ],
    )


def build_creation_confirmation(action: str, params: Dict[str, Any], entity_type: str,
                                similar: Optional[List[Dict[str, Any]]] = None,
                                result: Optional[Dict[str, Any]] = None,
                                lang: str = "fr") -> PendingAction:
    """Construit un PendingAction standard pour une création avec doublons potentiels.

    - Si `similar` est fourni (doublons / ambiguïté) : propose d'utiliser
      chacun des existants (au plus 3), de créer quand même, ou d'annuler.
    - Sinon (simple confirmation de création) : récapitulatif (client existant
      ou à créer, articles, échéance) + Créer / Annuler.

    `result` est la réponse du handler (draft_data, nested_previews,
    matched_client, confirm_params) ; `confirm_params` sont fusionnés dans les
    paramètres signés (ex. l'id du client existant retrouvé, pour ne pas créer
    un doublon à la confirmation).
    """
    t = _t(lang)
    result = result or {}
    params = {**(params or {}), **(result.get("confirm_params") or {})}
    noun = t["noun"].get(entity_type, entity_type or "")
    draft = result.get("draft_data") if isinstance(result.get("draft_data"), dict) else {}
    details: List[str] = []
    recap: Dict[str, Any] = {}

    if similar:
        query = (params.get("client_name") or params.get("supplier_name") or params.get("name")
                 or result.get("query") or "")
        names = ", ".join(s.get("name", "?") for s in similar[:3])
        if result.get("ambiguous"):
            summary = t["ambiguous"].format(noun=noun, name=query)
        else:
            summary = t["similar"].format(noun=noun, noun_cap=noun[:1].upper() + noun[1:], names=names)
        # Pour une facture / un devis / un BC, l'entité existante choisie est
        # transmise sous le nom de paramètre que le handler comprend.
        id_key = {"client": "use_existing_client_id", "supplier": "use_existing_supplier_id"}.get(entity_type)
        parent_action = action not in ("create_client", "create_supplier", "create_product")
        options: List[ConfirmationOption] = []
        choices: Dict[str, Dict[str, Any]] = {}
        for idx, cand in enumerate(similar[:3]):
            choice = "use_existing" if idx == 0 else f"use_existing_{idx}"
            extra = {"use_existing": True, "existing_id": cand.get("id")}
            if parent_action and id_key:
                extra[id_key] = cand.get("id")
                extra["force_create"] = True
            choices[choice] = extra
            options.append(ConfirmationOption(t["use"].format(name=cand.get("name", "?")), choice,
                                              "primary" if idx == 0 else "default"))
        new_params = {"force_create": True}
        if parent_action and entity_type in ("client", "supplier"):
            new_params[f"force_create_{entity_type}"] = True
        choices["force_create"] = new_params
        new_label = (t["new"].format(noun=noun, name=query) if query else t["create_anyway"])
        options.append(ConfirmationOption(new_label, "force_create", "default"))
        options.append(ConfirmationOption(t["cancel"], "cancel", "danger"))
    else:
        if action in ("create_invoice", "create_quote", "create_purchase_order"):
            is_po = action == "create_purchase_order"
            label = t["supplier_label"] if is_po else t["client_label"]
            matched = result.get("matched_client") or result.get("matched_supplier")
            party = (matched or draft.get("supplier_name") or draft.get("client_name")
                     or params.get("supplier_name") or params.get("client_name") or "?")
            summary = t[action].format(party=party)
            nested_new = any(isinstance(n, dict) and n.get("status") == "will_be_created"
                             for n in (result.get("nested_previews") or []))
            is_new = not matched and bool(nested_new or result.get("party_is_new"))
            if matched:
                details.append(t["party_existing"].format(label=label, name=matched))
            elif is_new:
                details.append(t["party_new"].format(label=label, name=party))
            recap = _build_doc_recap(
                action, params, draft,
                {"role": "supplier" if is_po else "client", "name": party, "is_new": is_new}, lang)
            # Produit vendu par lots (« Classeurs A4 (lot de 10) ») : la réponse
            # précise « 3 × lot de 10 » pour lever l'ambiguïté (sans bloquer).
            packs = pack_texts(recap.get("lines") or [], lang)
            if packs["summary"]:
                summary += "\n\n" + " ".join(packs["summary"]) + " " + t["pack_edit"]
            details.extend(_item_lines(draft.get("items") or params.get("items"),
                                       draft.get("currency"), lang))
            if draft.get("due_date"):
                details.append(t["due"].format(date=_human_date(draft["due_date"], lang)))
        else:
            name = params.get("name") or params.get("product_name") or draft.get("name") or ""
            summary = t["create_entity"].format(entity=t["entity"].get(entity_type, noun), name=name).replace("  ", " ")
            summary = summary[:1].upper() + summary[1:]
            if action in ("create_client", "create_supplier"):
                # Ville / code postal sur leur propre ligne (et non « Adresse : Lyon »).
                addr = split_address_fields(params)
                params = {k: v for k, v in params.items() if k not in ("address", "city", "postal_code")}
                params.update({k: v for k, v in addr.items() if v})
            for key in ("contact_person", "email", "phone", "address", "city", "price", "reference"):
                if params.get(key):
                    value = params[key]
                    if key == "city" and params.get("postal_code"):
                        value = f"{params['postal_code']} {value}"
                    details.append(t["field"].format(field=t["labels"][key], value=value))
        options = [
            ConfirmationOption(t["create"], "force_create", "primary"),
            ConfirmationOption(t["cancel"], "cancel", "danger"),
        ]
        choices = {"force_create": {"force_create": True}}

    return PendingAction(
        action=action,
        original_params=params,
        entity_type=entity_type,
        summary=summary,
        details=details,
        choices=choices,
        options=options,
        recap=recap,
    )
