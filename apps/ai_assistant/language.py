"""
Langue de réponse de l'assistant et formatage des montants.

Ordre de résolution de la langue (cf. `resolve_reply_language`) :
  1. la langue du message lui-même (l'utilisateur qui écrit en anglais dans une
     interface en français veut une réponse en anglais) ;
  2. la langue des messages précédents de la conversation (« ok », « 12 »
     ne disent rien de la langue) ;
  3. la langue de l'interface envoyée par l'app (champ `lang` ou en-tête
     Accept-Language) ;
  4. la langue de l'organisation, puis le français.

La détection est volontairement simple (mots-outils fréquents) : zéro appel
réseau, zéro dépendance, et suffisante pour les trois langues de l'app.
"""
from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Iterable, Optional

SUPPORTED_LANGUAGES = ("fr", "en", "de")
DEFAULT_LANGUAGE = "fr"

LANGUAGE_NAMES = {
    # Nom de la langue, écrit dans la langue des instructions (FR / EN).
    "fr": {"fr": "français", "en": "French"},
    "en": {"fr": "anglais", "en": "English"},
    "de": {"fr": "allemand", "en": "German"},
}

# Mots-outils discriminants (minuscules, sans ponctuation). On évite les mots
# communs à plusieurs langues (« die » existe en anglais, « on » en français...).
_STOPWORDS = {
    "fr": {
        "le", "la", "les", "des", "du", "un", "une", "est", "sont", "et", "ou", "mes", "mon",
        "ma", "quel", "quelle", "quels", "quelles", "combien", "pour", "avec", "dans", "sur",
        "pas", "je", "j", "vous", "nous", "moi", "ce", "cette", "ces", "qui", "que", "quoi",
        "facture", "factures", "fais", "fait", "crée", "créer", "montre", "donne", "bonjour",
        "merci", "salut", "oui", "non", "mois", "dernier", "retard", "chiffre", "affaires",
        "clients", "doivent", "doit", "envoie", "relance", "devis", "stock", "au", "aux", "d",
        "l", "qu", "s", "n", "c", "très", "été", "à", "où", "après", "ça", "t", "il", "elle",
    },
    "en": {
        "the", "is", "are", "and", "or", "my", "what", "which", "who", "how", "much", "many",
        "for", "with", "in", "on", "of", "to", "me", "show", "give", "create", "make", "invoice",
        "invoices", "customer", "customers", "client", "clients", "last", "month", "this",
        "overdue", "revenue", "hello", "hi", "thanks", "thank", "you", "yes", "no", "please",
        "do", "does", "i", "we", "our", "top", "by", "low", "stock", "products", "owe", "send",
        "quote", "can", "could", "would", "should", "it", "an", "a", "from", "at", "as",
    },
    "de": {
        "der", "die", "das", "und", "oder", "ist", "sind", "mein", "meine", "meinen", "meiner",
        "welche", "welcher", "wie", "viel", "viele", "für", "mit", "im", "auf", "von", "zu",
        "mir", "zeig", "zeige", "erstelle", "rechnung", "rechnungen", "kunde", "kunden",
        "letzten", "monat", "dieser", "diesen", "überfällig", "überfällige", "umsatz", "hallo",
        "danke", "ja", "nein", "bitte", "ich", "wir", "unsere", "haben", "hat", "einen", "eine",
        "ein", "niedrigen", "lagerbestand", "produkte", "schulden", "insgesamt", "nicht",
        "guten", "tag", "angebot", "lieferant", "was", "wer", "sie", "es", "den", "dem", "des",
    },
}

# Lettres propres à une langue (indice fort).
_CHAR_HINTS = {
    "fr": re.compile(r"[éèêàçùœ]"),
    "de": re.compile(r"[äöüß]"),
}

_WORD_RE = re.compile(r"[a-zA-ZÀ-ÿœß]+")


def normalize_language(value: Optional[str]) -> Optional[str]:
    """'fr-FR,fr;q=0.9' / 'EN' / 'de_DE' -> 'fr' / 'en' / 'de' (None si inconnue)."""
    if not value or not isinstance(value, str):
        return None
    first = value.split(",")[0].strip().lower().replace("_", "-")
    code = first.split("-")[0][:2]
    return code if code in SUPPORTED_LANGUAGES else None


def detect_message_language(text: Optional[str]) -> Optional[str]:
    """Langue probable d'un message (fr/en/de) ou None si trop court / ambigu."""
    if not text or not isinstance(text, str):
        return None
    words = [w.lower() for w in _WORD_RE.findall(text[:600])]
    if not words:
        return None
    scores = {lang: 0.0 for lang in SUPPORTED_LANGUAGES}
    for w in words:
        for lang, stop in _STOPWORDS.items():
            if w in stop:
                scores[lang] += 1
    for lang, rx in _CHAR_HINTS.items():
        if rx.search(text):
            scores[lang] += 1.5
    ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
    (best, best_score), (_, second_score) = ranked[0], ranked[1]
    if best_score < 1:
        return None
    # Un seul mot reconnu ne suffit que s'il n'y a aucune concurrence.
    if best_score - second_score < 1 and best_score < 3:
        return None
    return best


def resolve_reply_language(message: Optional[str],
                           history: Optional[Iterable[dict]] = None,
                           ui_language: Optional[str] = None,
                           org_language: Optional[str] = None) -> str:
    """Langue dans laquelle l'assistant doit répondre (voir la docstring du module)."""
    detected = detect_message_language(message)
    if detected:
        return detected
    for m in reversed(list(history or [])):
        if isinstance(m, dict) and m.get("role") == "user":
            previous = detect_message_language(m.get("content"))
            if previous:
                return previous
    return normalize_language(ui_language) or normalize_language(org_language) or DEFAULT_LANGUAGE


# ----------------------------------------------------------------- montants
ZERO_DECIMAL_CURRENCIES = {"XAF", "XOF", "GNF", "KMF", "RWF", "BIF", "DJF", "JPY", "KRW", "UGX", "VND"}
_CURRENCY_LABELS = {"XAF": "FCFA", "XOF": "FCFA", "EUR": "€", "USD": "$", "GBP": "£", "CHF": "CHF",
                    "CAD": "$ CA", "MAD": "MAD", "TND": "TND", "NGN": "₦", "GHS": "GH₵"}


def currency_label(currency: Optional[str]) -> str:
    code = (currency or "").upper()
    return _CURRENCY_LABELS.get(code, code or "")


def currency_decimals(currency: Optional[str]) -> int:
    return 0 if (currency or "").upper() in ZERO_DECIMAL_CURRENCIES else 2


def format_money(amount, currency: Optional[str] = "EUR", lang: str = DEFAULT_LANGUAGE) -> str:
    """Montant lisible selon la devise ET la langue de réponse.

    fr : 1 234,56 €   ·  1 250 000 FCFA
    de : 1.234,56 €   ·  1.250.000 FCFA
    en : €1,234.56    ·  1,250,000 FCFA
    """
    try:
        value = Decimal(str(amount if amount is not None else 0))
    except (InvalidOperation, ValueError, TypeError):
        value = Decimal("0")
    decimals = currency_decimals(currency)
    raw = f"{value:,.{decimals}f}"  # 1,234.56 (format anglais)
    lang = lang if lang in SUPPORTED_LANGUAGES else DEFAULT_LANGUAGE
    if lang == "fr":
        raw = raw.replace(",", " ").replace(".", ",")
    elif lang == "de":
        raw = raw.replace(",", "\x00").replace(".", ",").replace("\x00", ".")
    label = currency_label(currency)
    if lang == "en" and label in ("€", "$", "£"):
        return f"{label}{raw}"
    return f"{raw} {label}".strip()
