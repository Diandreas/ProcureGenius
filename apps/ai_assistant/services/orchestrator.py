"""
Orchestrateur IA — flux à DEUX appels LLM (cœur de la robustesse).

Principe directeur : l'IA ne devine jamais une réponse, elle répond sur la base
des données réellement récupérées.

  Appel 1 (planification / récupération)
      L'IA reçoit le message + les outils disponibles (registry) et décide
      QUELLES fonctions appeler pour récupérer les données utiles. tool_choice=auto.

  Exécution
      On exécute les tool_calls via le registry et on récupère les données réelles.

  Appel 2 (synthèse couplée aux données)
      On renvoie les résultats d'outils (rôle 'tool') + la question d'origine au
      LLM pour produire la réponse finale, analysée. Si l'appel 2 est indisponible
      (circuit breaker / erreur), on retombe sur un résumé déterministe.

Court-circuits (économie de tokens / sûreté) :
  - Pure statistique  -> réponse directe via StatsResponseService (désactivé : STATS_SHORTCUT_ENABLED).
  - Aucun tool_call   -> la réponse de l'appel 1 EST la réponse finale (1 seul appel).
  - Confirmation requise -> on s'arrête AVANT l'appel 2 et on renvoie un token
    de confirmation (PendingAction) ; l'action sera ré-exécutée après le choix
    explicite de l'utilisateur (voir services/confirmation.py).

Cet orchestrateur remplace la logique éparpillée de ChatView (détection par
mots-clés, concaténation manuelle des résultats) et le `process_user_request`
historique resté inutilisé.

----------------------------------------------------------------------------
MODE AGENT STREAMING (`run_stream`)

En plus du flux à 2 appels (`run`, conservé pour la compatibilité), l'orchestrateur
expose une boucle agentique streamée : le LLM enchaîne librement
narration -> appels d'outils -> lecture des résultats -> nouveaux appels, jusqu'à
produire la réponse finale (max AGENT_MAX_STEPS itérations). Chaque étape est
émise en temps réel sous forme d'événements consommés par la vue SSE
(ChatStreamView) puis par le frontend :

    {'type': 'status',     'message': str}                    # phase en cours
    {'type': 'text_delta', 'content': str}                    # texte au fil de l'eau
    {'type': 'thought',    'content': str}                    # le texte streamé était
                                                              # une narration -> timeline
    {'type': 'tool_start', 'id', 'name', 'label': str}        # début d'un outil
    {'type': 'tool_result','id', 'name', 'success', 'summary'}# fin d'un outil
    {'type': 'chart',      'chart': {...}}                    # graphique produit
    {'type': 'final',      'reply', 'tokens', 'steps', ...}   # TOUJOURS en dernier
                                                              # (consommé par la vue,
                                                              # jamais relayé au client)

Les résultats d'outils sont renvoyés au modèle au format natif Mistral
(message assistant avec tool_calls + messages role='tool'), ce qui permet le
chaînage : « cherche les stats -> génère le graphique -> commente-le ».
"""
from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


# Indices de contexte par page (améliore la pertinence — anti-gadget).
PAGE_HINTS = {
    "/dashboard": "L'utilisateur consulte son tableau de bord (vue d'ensemble de l'activité).",
    "/invoices": "L'utilisateur est sur la page Factures.",
    "/purchase-orders": "L'utilisateur est sur la page Bons de commande.",
    "/contracts": "L'utilisateur est sur la page Contrats.",
    "/products": "L'utilisateur est sur la page Produits / Stock.",
    "/clients": "L'utilisateur est sur la page Clients.",
    "/suppliers": "L'utilisateur est sur la page Fournisseurs.",
    # Démonstration publique (page d'accueil, visiteur sans compte) : voir public_demo.py.
    "/public-demo": (
        "MODE DÉMONSTRATION : vous répondez à un visiteur du site qui n'a pas encore de compte. "
        "Les données sont celles d'une entreprise FICTIVE de démonstration (fournitures de bureau "
        "à Douala, montants en FCFA) : présentez-les comme telles. Vous pouvez consulter, analyser et "
        "PRÉPARER UNE FACTURE : si on vous demande de faire, créer ou préparer une facture, appelle "
        "preview_invoice (client + articles), sans chercher le client avant ; la facture s'affiche "
        "à l'écran sous ta réponse. Dites alors en deux phrases au plus qu'elle est prête, donne le "
        "total TTC, et que pour la télécharger en PDF, l'envoyer au client par WhatsApp et la garder "
        "il suffit de créer un compte gratuit (une minute, un mois offert). Ne recopiez pas les lignes. "
        "Si on vous demande de modifier, supprimer ou envoyer autre chose, expliquez "
        "en une phrase que c'est possible après la création d'un compte gratuit. Répondez en 120 mots "
        "au plus, de façon concrète, avec des chiffres tirés des données. "
        "RÈGLE ABSOLUE : ne citez JAMAIS un nom de client, de produit ou de fournisseur, un numéro de "
        "facture, un montant ou une date qui ne figure pas dans les résultats des outils. Si les "
        "résultats ne contiennent qu'un total, donnez ce total sans inventer de détail. Si un outil "
        "renvoie une erreur, dites seulement que cette information n'est pas disponible pour le moment, "
        "sans AUCUN chiffre. Outils à utiliser : produits en rupture ou stock bas -> get_stock_alerts ; factures en retard "
        "ou impayées -> search_invoice avec status (overdue, sent) et limit 10 ; meilleurs clients -> "
        "get_client_stats (top_clients donne noms et montants) ; trésorerie à venir -> "
        "predict_cashflow ; chiffre d'affaires -> get_invoice_stats (totaux seulement, sans clients)."
    ),
}

# Descriptions de repli pour la synthèse déterministe (réutilise l'esprit des
# action_descriptions historiques de MistralService.chat).
_ACTION_LABELS = {
    "create_supplier": "fournisseur créé",
    "create_client": "client créé",
    "create_invoice": "facture créée",
    "create_purchase_order": "bon de commande créé",
    "create_product": "produit créé",
    "adjust_stock": "stock ajusté",
    "send_invoice": "facture envoyée",
    "send_purchase_order": "bon de commande envoyé",
}

# Questions de suivi suggérées, déterministes selon les outils appelés dans la
# réponse — zéro appel LLM supplémentaire. Standard chez les concurrents
# (Claude.ai, ChatGPT) : après une réponse, proposer 2-3 prolongements
# naturels au lieu de laisser l'utilisateur deviner quoi demander ensuite.
_FOLLOWUP_SUGGESTIONS = {
    # Statistiques / analytics
    "get_statistics": ["Comparer avec le mois précédent ?", "Générer un graphique ?"],
    "get_stats": ["Comparer avec le mois précédent ?", "Générer un graphique ?"],
    "get_invoice_stats": ["Voir le détail par client ?", "Quelles factures sont en retard ?"],
    "get_client_stats": ["Voir l'historique de facturation de ce client ?"],
    "get_supplier_stats": ["Voir les derniers bons de commande de ce fournisseur ?"],
    "get_product_stats": ["Voir l'évolution du stock de ce produit ?"],
    "get_stock_stats": ["Quels produits sont bientôt en rupture ?"],
    "analyze_business": ["Générer un graphique de cette analyse ?"],
    "business_overview": ["Quelles factures sont en retard ?", "Voir l'évolution du chiffre d'affaires sur 6 mois ?"],
    "predict_cashflow": ["Voir le détail des factures à venir ?"],
    "generate_visualization": ["Comparer sur une autre période ?"],

    # Factures / devis
    "create_invoice": ["Envoyer la facture par email ?", "Ajouter un article ?"],
    "create_quote": ["Envoyer le devis par email ?"],
    "get_latest_invoice": ["Envoyer un rappel de paiement ?"],
    "search_invoice": ["Préparer une relance pour ces factures ?"],
    "add_invoice_items": ["Envoyer la facture au client ?"],
    "convert_quote_to_invoice": ["Envoyer la facture au client ?"],
    "smart_reminder": ["Voir l'historique des relances de ce client ?"],
    "get_reminder_history": ["Préparer une relance pour ces factures ?"],

    # Fournisseurs
    "create_supplier": ["Créer un bon de commande pour ce fournisseur ?"],
    "search_supplier": ["Voir les statistiques de ce fournisseur ?"],
    "list_suppliers": ["Voir les statistiques d'un fournisseur en particulier ?"],

    # Clients
    "create_client": ["Créer une facture pour ce client ?"],
    "search_client": ["Voir l'historique de facturation de ce client ?"],
    "list_clients": ["Voir les statistiques d'un client en particulier ?"],

    # Bons de commande
    "create_purchase_order": ["Envoyer le bon de commande au fournisseur ?"],
    "add_po_items": ["Envoyer le bon de commande ?"],
    "three_way_match": ["Voir le détail des écarts ?"],

    # Stock / produits
    "adjust_stock": ["Voir les autres produits en stock bas ?"],
    "get_stock_alerts": ["Créer un bon de commande de réapprovisionnement ?", "Ajuster le stock d'un produit ?"],
    "create_product": ["Ajuster le stock initial de ce produit ?"],
    "search_product": ["Voir les statistiques de ce produit ?"],
    "verify_price": ["Mettre à jour le prix ?"],

    # Comptabilité
    "create_journal_entry": ["Voir le plan comptable ?"],
    "create_expense": ["Voir mes dépenses du mois ?"],
    "get_account_list": ["Créer une nouvelle écriture ?"],

    # Rapports
    "generate_report": ["Télécharger ce rapport ?"],
    "search_report": ["Générer un nouveau rapport ?"],
}


# --------------------------------------------------------------- i18n helpers
# Traductions des suggestions de suivi (clé = libellé français ci-dessus).
_FOLLOWUP_I18N = {
    "Comparer avec le mois précédent ?": ("Compare with the previous month?", "Mit dem Vormonat vergleichen?"),
    "Générer un graphique ?": ("Generate a chart?", "Ein Diagramm erstellen?"),
    "Voir le détail par client ?": ("See the breakdown by customer?", "Aufschlüsselung nach Kunden anzeigen?"),
    "Quelles factures sont en retard ?": ("Which invoices are overdue?", "Welche Rechnungen sind überfällig?"),
    "Voir l'historique de facturation de ce client ?": ("See this customer's invoice history?", "Rechnungsverlauf dieses Kunden anzeigen?"),
    "Voir les derniers bons de commande de ce fournisseur ?": ("See this supplier's latest purchase orders?", "Letzte Bestellungen bei diesem Lieferanten anzeigen?"),
    "Voir l'évolution du stock de ce produit ?": ("See this product's stock trend?", "Bestandsentwicklung dieses Produkts anzeigen?"),
    "Quels produits sont bientôt en rupture ?": ("Which products will soon be out of stock?", "Welche Produkte sind bald ausverkauft?"),
    "Générer un graphique de cette analyse ?": ("Generate a chart of this analysis?", "Ein Diagramm dieser Analyse erstellen?"),
    "Voir le détail des factures à venir ?": ("See the upcoming invoices?", "Anstehende Rechnungen anzeigen?"),
    "Comparer sur une autre période ?": ("Compare with another period?", "Mit einem anderen Zeitraum vergleichen?"),
    "Envoyer la facture par email ?": ("Send the invoice by email?", "Rechnung per E-Mail senden?"),
    "Ajouter un article ?": ("Add an item?", "Eine Position hinzufügen?"),
    "Envoyer le devis par email ?": ("Send the quote by email?", "Angebot per E-Mail senden?"),
    "Envoyer un rappel de paiement ?": ("Send a payment reminder?", "Eine Zahlungserinnerung senden?"),
    "Voir le PDF ?": ("See the PDF?", "PDF anzeigen?"),
    "Envoyer une relance sur ces factures ?": ("Prepare reminders for these invoices?", "Mahnungen für diese Rechnungen vorbereiten?"),
    "Préparer une relance pour ces factures ?": ("Prepare reminders for these invoices?", "Mahnungen für diese Rechnungen vorbereiten?"),
    "Envoyer la facture au client ?": ("Send the invoice to the customer?", "Rechnung an den Kunden senden?"),
    "Voir l'historique des relances de ce client ?": ("See this customer's reminder history?", "Mahnverlauf dieses Kunden anzeigen?"),
    "Créer un bon de commande pour ce fournisseur ?": ("Create a purchase order for this supplier?", "Bestellung bei diesem Lieferanten erstellen?"),
    "Voir les statistiques de ce fournisseur ?": ("See this supplier's statistics?", "Statistiken dieses Lieferanten anzeigen?"),
    "Voir les statistiques d'un fournisseur en particulier ?": ("See a specific supplier's statistics?", "Statistiken eines bestimmten Lieferanten anzeigen?"),
    "Créer une facture pour ce client ?": ("Create an invoice for this customer?", "Rechnung für diesen Kunden erstellen?"),
    "Voir les statistiques d'un client en particulier ?": ("See a specific customer's statistics?", "Statistiken eines bestimmten Kunden anzeigen?"),
    "Envoyer le bon de commande au fournisseur ?": ("Send the purchase order to the supplier?", "Bestellung an den Lieferanten senden?"),
    "Envoyer le bon de commande ?": ("Send the purchase order?", "Bestellung senden?"),
    "Voir le détail des écarts ?": ("See the discrepancies?", "Abweichungen anzeigen?"),
    "Voir les autres produits en stock bas ?": ("See other low-stock products?", "Weitere Produkte mit niedrigem Bestand anzeigen?"),
    "Créer un bon de commande de réapprovisionnement ?": ("Create a restocking purchase order?", "Eine Nachbestellung erstellen?"),
    "Ajuster le stock d'un produit ?": ("Adjust a product's stock?", "Bestand eines Produkts anpassen?"),
    "Voir l'évolution du chiffre d'affaires sur 6 mois ?": ("See the revenue trend over 6 months?", "Umsatzentwicklung der letzten 6 Monate anzeigen?"),
    "Ajuster le stock initial de ce produit ?": ("Adjust this product's initial stock?", "Anfangsbestand dieses Produkts anpassen?"),
    "Voir les statistiques de ce produit ?": ("See this product's statistics?", "Statistiken dieses Produkts anzeigen?"),
    "Mettre à jour le prix ?": ("Update the price?", "Preis aktualisieren?"),
    "Voir le plan comptable ?": ("See the chart of accounts?", "Kontenplan anzeigen?"),
    "Voir mes dépenses du mois ?": ("See this month's expenses?", "Ausgaben dieses Monats anzeigen?"),
    "Créer une nouvelle écriture ?": ("Create a new journal entry?", "Neue Buchung erstellen?"),
    "Télécharger ce rapport ?": ("Download this report?", "Diesen Bericht herunterladen?"),
    "Générer un nouveau rapport ?": ("Generate a new report?", "Einen neuen Bericht erstellen?"),
}


# Modules Procura requis par une suggestion (mêmes identifiants que
# apps.core.modules / tool_registry.required_module_for). Une suggestion n'est
# proposée que si TOUS ses modules sont activés : pas de « Créer un bon de
# commande » quand les achats ne font pas partie de l'offre.
_FOLLOWUP_MODULES = {
    "Voir les derniers bons de commande de ce fournisseur ?": ("suppliers", "purchase-orders"),
    "Créer un bon de commande pour ce fournisseur ?": ("suppliers", "purchase-orders"),
    "Créer un bon de commande de réapprovisionnement ?": ("suppliers", "purchase-orders"),
    "Envoyer le bon de commande au fournisseur ?": ("purchase-orders",),
    "Envoyer le bon de commande ?": ("purchase-orders",),
    "Voir le détail des écarts ?": ("purchase-orders",),
    "Voir les statistiques de ce fournisseur ?": ("suppliers",),
    "Voir les statistiques d'un fournisseur en particulier ?": ("suppliers",),
    "Quelles factures sont en retard ?": ("invoices",),
    "Voir le détail par client ?": ("invoices",),
    "Voir le détail des factures à venir ?": ("invoices",),
    "Envoyer la facture par email ?": ("invoices",),
    "Ajouter un article ?": ("invoices",),
    "Envoyer le devis par email ?": ("invoices",),
    "Envoyer un rappel de paiement ?": ("invoices",),
    "Envoyer une relance sur ces factures ?": ("invoices",),
    "Préparer une relance pour ces factures ?": ("invoices",),
    "Envoyer la facture au client ?": ("invoices",),
    "Voir l'historique des relances de ce client ?": ("invoices",),
    "Voir l'historique de facturation de ce client ?": ("invoices",),
    "Créer une facture pour ce client ?": ("invoices",),
    "Voir les statistiques d'un client en particulier ?": ("clients",),
    "Voir les autres produits en stock bas ?": ("products",),
    "Ajuster le stock d'un produit ?": ("products",),
    "Ajuster le stock initial de ce produit ?": ("products",),
    "Voir l'évolution du stock de ce produit ?": ("products",),
    "Quels produits sont bientôt en rupture ?": ("products",),
    "Voir les statistiques de ce produit ?": ("products",),
    "Mettre à jour le prix ?": ("products",),
    "Voir le plan comptable ?": ("accounting",),
    "Voir mes dépenses du mois ?": ("accounting",),
    "Créer une nouvelle écriture ?": ("accounting",),
}


def _followup_allowed(text: str, user_ctx: Optional[Dict[str, Any]]) -> bool:
    """La suggestion ne mène-t-elle pas vers un module désactivé ?

    Sans information de droits (`modules` absent ou None : tests, démo
    publique), aucun filtrage — même règle que tool_registry.permission_error.
    """
    modules = user_ctx.get("modules") if isinstance(user_ctx, dict) else None
    if not isinstance(modules, (list, tuple, set)):
        return True
    return all(m in modules for m in _FOLLOWUP_MODULES.get(text, ()))


# Mention obligatoire en tête d'un brouillon de relance (smart_reminder ne
# fait que PRÉPARER le texte : rien n'est envoyé).
DRAFT_LABELS = {
    "fr": "Brouillon — non envoyé, à relire avant envoi",
    "en": "Draft — not sent, please review before sending",
    "de": "Entwurf — nicht versendet, vor dem Versand bitte prüfen",
}
_DRAFT_MARKERS = ("non envoy", "pas été envoy", "not sent", "not been sent", "nicht versendet",
                  "nicht gesendet", "nicht verschickt")


def _drafts_generated(tool_results: List[Dict[str, Any]]) -> bool:
    for tr in tool_results or []:
        res = tr.get("result")
        if (tr.get("function") == "smart_reminder" and isinstance(res, dict) and res.get("success")
                and (res.get("data") or {}).get("drafts_only") and (res.get("data") or {}).get("emails_generated")):
            return True
    return False


def _with_draft_label(reply: str, tool_results: List[Dict[str, Any]], lang: Optional[str],
                      at_end: bool = False) -> str:
    """Garantit que la réponse présente les relances comme des BROUILLONS non
    envoyés (le modèle recopiait le texte sans le préciser)."""
    if not reply or not _drafts_generated(tool_results):
        return reply
    low = reply.lower()
    if any(m in low for m in _DRAFT_MARKERS):
        return reply
    label = f"**{DRAFT_LABELS.get(lang or 'fr', DRAFT_LABELS['fr'])}**"
    return f"{reply}\n\n{label}" if at_end else f"{label}\n\n{reply}"


# Réserves obligatoires ajoutées en fin de réponse quand le modèle les omet.
CASHFLOW_CAVEATS = {
    "fr": "Solde bancaire non connu de Procura : cette projection ne couvre que les créances et dettes "
          "enregistrées dans Procura.",
    "en": "Bank balance not known to Procura: this projection only covers the receivables and payables "
          "recorded in Procura.",
    "de": "Kontostand in Procura nicht bekannt: Diese Prognose umfasst nur die in Procura erfassten "
          "Forderungen und Verbindlichkeiten.",
}
_CASHFLOW_MARKERS = ("solde bancaire", "solde de trésorerie actuel", "bank balance", "kontostand",
                     "banksaldo", "bankguthaben")
VAT_NOTES = {
    "fr": "La TVA réellement due dépend de votre régime (débits ou encaissements) : à valider avec votre "
          "expert-comptable.",
    "en": "The VAT actually due depends on your scheme (invoice/accrual basis or cash basis): please check "
          "with your accountant.",
    "de": "Die tatsächlich geschuldete Umsatzsteuer hängt von Ihrer Besteuerungsart ab (Soll- oder "
          "Istversteuerung): bitte mit Ihrem Steuerberater abstimmen.",
}
_VAT_WORDS_RE = re.compile(r"\b(tva|vat|mwst|umsatzsteuer|ust)\b", re.IGNORECASE)
_VAT_REGIME_MARKERS = ("encaissement", "débits", "debits", "cash basis", "accrual", "invoice basis",
                       "istversteuerung", "sollversteuerung", "ist-", "soll-")


def _has_tool(tool_results: List[Dict[str, Any]], name: str) -> bool:
    return any(tr.get("function") == name and isinstance(tr.get("result"), dict)
               and tr["result"].get("success") for tr in tool_results or [])


_NUMBER_RE = re.compile(r"\d[\d\s\u00a0\u202f.,']*\d|\d")


def _mentions_vat_amount(reply: str, tool_results: List[Dict[str, Any]]) -> bool:
    """Vrai si la réponse cite un montant de TVA facturée renvoyé par get_statistics
    (« TTC » ou « VAT included » seuls ne déclenchent pas la réserve sur le régime)."""
    amounts = set()
    for tr in tool_results or []:
        if tr.get("function") != "get_statistics" or not isinstance(tr.get("result"), dict):
            continue
        data = tr["result"].get("data") or {}
        rev = ((data.get("stats") or {}).get("revenue") or {}) if isinstance(data, dict) else {}
        vat = rev.get("vat_invoiced") if isinstance(rev, dict) else None
        if vat:
            amounts.add(str(int(round(float(vat) * 100))))
            amounts.add(str(int(round(float(vat)))))
    if not amounts:
        return False
    found = {re.sub(r"\D", "", m.group(0)).lstrip("0") for m in _NUMBER_RE.finditer(reply or "")}
    return bool(amounts & found)


def _with_required_notes(reply: str, tool_results: List[Dict[str, Any]], lang: Optional[str],
                         at_end: bool = False) -> str:
    """Mention « brouillon » des relances, puis réserves obligatoires :
    - prévision de trésorerie : solde bancaire inconnu ;
    - TVA tirée des statistiques : TVA facturée, la TVA due dépend du régime."""
    reply = _with_draft_label(reply, tool_results, lang, at_end=at_end)
    if not reply:
        return reply
    lang = lang if lang in CASHFLOW_CAVEATS else "fr"
    low = reply.lower()
    notes = []
    if _has_tool(tool_results, "predict_cashflow") and not any(m in low for m in _CASHFLOW_MARKERS):
        notes.append(CASHFLOW_CAVEATS[lang])
    if (_has_tool(tool_results, "get_statistics") and _VAT_WORDS_RE.search(low)
            and _mentions_vat_amount(reply, tool_results)
            and not any(m in low for m in _VAT_REGIME_MARKERS)):
        notes.append(VAT_NOTES[lang])
    if notes:
        # Ajout en FIN (sans retoucher le texte : en streaming il est déjà affiché).
        reply = reply + "\n\n" + " ".join(f"_{n}_" for n in notes)
    return reply


def _translate_followup(text: str, lang: str) -> Optional[str]:
    if lang == "fr":
        return text
    pair = _FOLLOWUP_I18N.get(text)
    if not pair:
        return None
    return pair[0] if lang == "en" else pair[1]


# Messages d'interface (statuts SSE, timeline, confirmations) par langue.
_UI = {
    "fr": {
        "analysing": "Analyse de votre demande",
        "finalising": "Finalisation de la réponse",
        "reading_results": "Analyse des résultats",
        "confirmation_required": "Confirmation requise",
        "confirmation_expired": "Cette demande de confirmation a expiré ou a déjà été utilisée. Pouvez-vous reformuler votre demande ?",
        "cancelled": "Opération annulée.",
        "done": "Action exécutée.",
        "action_failed": "L'action n'a pas pu être exécutée : {error}",
        "no_answer": "Je n'ai pas de réponse à vous proposer pour le moment. Pouvez-vous reformuler votre demande ?",
        "partial": "Je n'ai pas pu rédiger la réponse complète. Voici les données récupérées :",
        "no_data": "Aucune donnée n'a pu être récupérée.",
        "failed_tool": "une information n'a pas pu être récupérée",
        "results": "{n} résultat{s}",
        "failure": "échec",
    },
    "en": {
        "analysing": "Analysing your request",
        "finalising": "Finalising the answer",
        "reading_results": "Analysing the results",
        "confirmation_required": "Confirmation required",
        "confirmation_expired": "This confirmation request has expired or was already used. Could you rephrase your request?",
        "cancelled": "Operation cancelled.",
        "done": "Done.",
        "action_failed": "The action could not be completed: {error}",
        "no_answer": "I don't have an answer for you right now. Could you rephrase your request?",
        "partial": "I could not write the full answer. Here is the data I retrieved:",
        "no_data": "No data could be retrieved.",
        "failed_tool": "some information could not be retrieved",
        "results": "{n} result{s}",
        "failure": "failed",
    },
    "de": {
        "analysing": "Ihre Anfrage wird analysiert",
        "finalising": "Antwort wird fertiggestellt",
        "reading_results": "Ergebnisse werden ausgewertet",
        "confirmation_required": "Bestätigung erforderlich",
        "confirmation_expired": "Diese Bestätigungsanfrage ist abgelaufen oder wurde bereits verwendet. Könnten Sie Ihre Anfrage neu formulieren?",
        "cancelled": "Vorgang abgebrochen.",
        "done": "Erledigt.",
        "action_failed": "Die Aktion konnte nicht ausgeführt werden: {error}",
        "no_answer": "Ich habe im Moment keine Antwort für Sie. Könnten Sie Ihre Anfrage neu formulieren?",
        "partial": "Ich konnte die vollständige Antwort nicht verfassen. Hier sind die abgerufenen Daten:",
        "no_data": "Es konnten keine Daten abgerufen werden.",
        "failed_tool": "einige Informationen konnten nicht abgerufen werden",
        "results": "{n} Ergebnis{s}",
        "failure": "fehlgeschlagen",
    },
}


def _ui(lang: Optional[str], key: str) -> str:
    table = _UI.get(lang or "fr", _UI["fr"])
    return table.get(key) or _UI["fr"][key]


def _fallback_message(lang: Optional[str]) -> str:
    from apps.ai_assistant.resilience import fallback_message
    return fallback_message(lang)


def _no_answer(lang: Optional[str]) -> str:
    return _ui(lang, "no_answer")


def _resolve_lang(message: str, history, user_ctx) -> str:
    from apps.ai_assistant.language import resolve_reply_language
    ctx = user_ctx if isinstance(user_ctx, dict) else {}
    return resolve_reply_language(message, history, ctx.get("ui_language"), ctx.get("org_language"))


def clean_ai_text(text: Optional[str], strip: bool = True) -> str:
    """Retire les emojis d'un texte IA SANS toucher à la typographie.

    `apps.core.text_utils.strip_emojis` supprime aussi l'espace avant « : ; ! ? »
    (typographie française) et écrase l'indentation des listes : ici on retire
    seulement l'emoji et l'espace qui le suit éventuellement.
    """
    if not text or not isinstance(text, str):
        return text or ""
    from apps.core.text_utils import _EMOJI_RE
    cleaned = _EMOJI_RE.sub(lambda m: "", text)
    if cleaned != text:
        # « 🟡 Client » -> « Client » : l'espace qui suivait l'emoji en début
        # de cellule / de ligne disparaît aussi.
        import re as _re
        cleaned = _re.sub(r"(^|\| |\n)[ \t]+(?=\S)", lambda m: m.group(1), cleaned)
    return cleaned.strip() if strip else cleaned


def _assistant_tool_message(content: str, tool_calls: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Message assistant natif Mistral (tool_calls) pour chaîner les outils."""
    import json as _json
    import uuid as _uuid
    assistant_tool_calls = []
    for tc in tool_calls:
        if not tc.get("id"):
            tc["id"] = _uuid.uuid4().hex[:9]
        assistant_tool_calls.append({
            "id": tc["id"],
            "type": "function",
            "function": {
                "name": tc.get("function", ""),
                "arguments": tc.get("arguments_json") or _json.dumps(tc.get("arguments", {}), ensure_ascii=False),
            },
        })
    return {"role": "assistant", "content": content or "", "tool_calls": assistant_tool_calls}


def _suggested_followups(tool_results: List[Dict[str, Any]], max_count: int = 3,
                         lang: str = "fr", user_ctx: Optional[Dict[str, Any]] = None) -> List[str]:
    """Suggestions de suivi déterministes à partir des outils réellement
    utilisés dans la réponse. Préserve l'ordre d'appel, déduplique, plafonne
    à `max_count`. Retourne une liste vide si aucun outil pertinent.
    Seuls les outils qui ont RÉUSSI comptent (pas de « Envoyer la facture ? »
    après un échec), les libellés suivent la langue de réponse, et une
    suggestion vers un module désactivé (bons de commande, fournisseurs...)
    n'est jamais proposée."""
    seen = set()
    suggestions: List[str] = []
    for tr in tool_results:
        name = tr.get("function", "")
        res = tr.get("result")
        if isinstance(res, dict) and not res.get("success", True):
            continue
        for raw in _FOLLOWUP_SUGGESTIONS.get(name, []):
            if not _followup_allowed(raw, user_ctx):
                continue
            suggestion = _translate_followup(raw, lang)
            if suggestion and suggestion not in seen:
                seen.add(suggestion)
                suggestions.append(suggestion)
            if len(suggestions) >= max_count:
                return suggestions
    return suggestions


# Nombre maximum d'itérations LLM de la boucle agentique (garde-fou tokens).
AGENT_MAX_STEPS = 6

# Le gabarit de StatsResponseService lit DashboardStatsView avec des clés qui ne
# correspondent plus (« Statistiques clients » répondait « 0 client(s) », la vue
# générale plantait) et il est en français seulement, avec emojis. L'outil
# get_statistics donne des chiffres justes : on laisse le modèle répondre.
STATS_SHORTCUT_ENABLED = False


def _agent_max_request_tokens() -> int:
    """Plafond de tokens consommables par UNE requête agentique.

    Garde-fou anti-emballement : sans cap, une boucle de 6 étapes qui renvoie à
    chaque tour le schéma des ~50 outils + un contexte qui grossit pourrait
    consommer ~60K tokens sur une seule requête (soit >50% du budget journalier
    org par défaut de 100K). Dès que le cumul dépasse ce plafond, on FORCE la
    synthèse finale (plus d'appels d'outils) : la boucle atterrit en douceur au
    lieu d'être tuée brutalement. Worst case réel par requête ≈ plafond + une
    dernière synthèse (~3K) ; avec 40K -> ~43K max.

    Configurable via settings.AI_MAX_REQUEST_TOKENS.
    """
    from django.conf import settings
    return int(getattr(settings, "AI_MAX_REQUEST_TOKENS", 40000))

# Addendum au prompt système en mode agent streaming : le modèle annonce ses
# étapes (narration visible dans la timeline) et enchaîne les outils librement.
AGENT_PROMPT_ADDENDUM = """

MÉTHODE (mode agent)
- Quand plusieurs étapes sont nécessaires, annoncez la prochaine en UNE phrase courte avant d'appeler les outils (ex. « Je recherche d'abord vos factures impayées. »). Pour une question simple, appelez directement l'outil sans phrase d'annonce.
- Appelez en une seule fois les outils indépendants dont vous avez besoin.
- Si un outil ne renvoie rien d'utile, essayez une autre approche avant de conclure.
- La réponse finale ne répète pas les annonces d'étapes."""

AGENT_PROMPT_ADDENDUM_EN = """

METHOD (agent mode)
- When several steps are needed, announce the next one in ONE short sentence before calling tools (e.g. "First I'm looking up your unpaid invoices."). For a simple question, call the tool directly without announcing it.
- Call the independent tools you need in a single turn.
- If a tool returns nothing useful, try another approach before concluding.
- The final answer does not repeat the step announcements."""

# Libellés affichés dans la timeline du frontend pendant l'exécution (fr/en/de).
_TOOL_LABELS = {
    "fr": {
        "get_statistics": "Récupération des statistiques",
        "get_stats": "Récupération des statistiques",
        "generate_visualization": "Génération du graphique",
        "analyze_business": "Analyse de l'activité",
        "business_overview": "Synthèse de votre activité",
        "predict_cashflow": "Prévision de trésorerie",
        "search_entity": "Recherche dans la base",
        "get_account_list": "Lecture du plan comptable",
        "create_journal_entry": "Écriture comptable",
        "create_expense": "Enregistrement de la dépense",
        "three_way_match": "Rapprochement facture / commande / réception",
        "smart_reminder": "Relances clients",
        "get_reminder_history": "Historique des relances",
        "get_stock_alerts": "Alertes de stock",
        "get_client_stats": "Statistiques clients",
        "verify_price": "Vérification du prix",
    },
    "en": {
        "get_statistics": "Fetching statistics",
        "get_stats": "Fetching statistics",
        "generate_visualization": "Generating the chart",
        "analyze_business": "Analysing the business",
        "business_overview": "Business overview",
        "predict_cashflow": "Cash flow forecast",
        "search_entity": "Searching the database",
        "get_account_list": "Reading the chart of accounts",
        "create_journal_entry": "Journal entry",
        "create_expense": "Recording the expense",
        "three_way_match": "Invoice / order / receipt matching",
        "smart_reminder": "Customer reminders",
        "get_reminder_history": "Reminder history",
        "get_stock_alerts": "Stock alerts",
        "get_client_stats": "Customer statistics",
        "verify_price": "Price check",
    },
    "de": {
        "get_statistics": "Statistiken abrufen",
        "get_stats": "Statistiken abrufen",
        "generate_visualization": "Diagramm erstellen",
        "analyze_business": "Geschäftsanalyse",
        "business_overview": "Geschäftsübersicht",
        "predict_cashflow": "Liquiditätsprognose",
        "search_entity": "Datenbanksuche",
        "get_account_list": "Kontenplan lesen",
        "create_journal_entry": "Buchung",
        "create_expense": "Ausgabe erfassen",
        "three_way_match": "Abgleich Rechnung / Bestellung / Wareneingang",
        "smart_reminder": "Kundenmahnungen",
        "get_reminder_history": "Mahnverlauf",
        "get_stock_alerts": "Bestandswarnungen",
        "get_client_stats": "Kundenstatistiken",
        "verify_price": "Preisprüfung",
    },
}

_ENTITY_LABELS = {
    "fr": {"supplier": "fournisseur", "suppliers": "fournisseurs", "client": "client", "clients": "clients",
           "invoice": "facture", "purchase_order": "bon de commande", "product": "produit",
           "stock": "stock", "journal_entry": "écriture comptable", "report": "rapport",
           "quote": "devis", "latest_invoice": "dernière facture", "invoice_items": "articles de facture",
           "po_items": "articles du bon de commande", "quote_to_invoice": "devis en facture"},
    "en": {"supplier": "supplier", "suppliers": "suppliers", "client": "customer", "clients": "customers",
           "invoice": "invoice", "purchase_order": "purchase order", "product": "product",
           "stock": "stock", "journal_entry": "journal entry", "report": "report",
           "quote": "quote", "latest_invoice": "latest invoice", "invoice_items": "invoice items",
           "po_items": "purchase order items", "quote_to_invoice": "quote to invoice"},
    "de": {"supplier": "Lieferant", "suppliers": "Lieferanten", "client": "Kunde", "clients": "Kunden",
           "invoice": "Rechnung", "purchase_order": "Bestellung", "product": "Produkt",
           "stock": "Bestand", "journal_entry": "Buchung", "report": "Bericht",
           "quote": "Angebot", "latest_invoice": "letzte Rechnung", "invoice_items": "Rechnungspositionen",
           "po_items": "Bestellpositionen", "quote_to_invoice": "Angebot in Rechnung"},
}

_VERBS = {
    "fr": [("search_", "Recherche"), ("get_", "Lecture"), ("list_", "Liste"),
           ("create_", "Préparation"), ("update_", "Modification"), ("delete_", "Suppression"),
           ("send_", "Envoi"), ("analyze_", "Analyse"), ("predict_", "Prévision"),
           ("generate_", "Génération"), ("adjust_", "Ajustement"), ("verify_", "Vérification"),
           ("add_", "Ajout"), ("convert_", "Conversion")],
    "en": [("search_", "Searching"), ("get_", "Reading"), ("list_", "Listing"),
           ("create_", "Preparing"), ("update_", "Updating"), ("delete_", "Deleting"),
           ("send_", "Sending"), ("analyze_", "Analysing"), ("predict_", "Forecasting"),
           ("generate_", "Generating"), ("adjust_", "Adjusting"), ("verify_", "Checking"),
           ("add_", "Adding"), ("convert_", "Converting")],
    "de": [("search_", "Suche"), ("get_", "Abruf"), ("list_", "Liste"),
           ("create_", "Vorbereitung"), ("update_", "Änderung"), ("delete_", "Löschung"),
           ("send_", "Versand"), ("analyze_", "Analyse"), ("predict_", "Prognose"),
           ("generate_", "Erstellung"), ("adjust_", "Anpassung"), ("verify_", "Prüfung"),
           ("add_", "Hinzufügen"), ("convert_", "Umwandlung")],
}


def _tool_label(name: str, args: Dict[str, Any], lang: str = "fr") -> str:
    """Libellé humain d'un appel d'outil, enrichi du paramètre clé."""
    lang = lang if lang in _TOOL_LABELS else "fr"
    label = _TOOL_LABELS[lang].get(name)
    if label is None:
        for prefix, verb in _VERBS[lang]:
            if name.startswith(prefix):
                rest = name[len(prefix):]
                entity = _ENTITY_LABELS[lang].get(rest, rest.replace("_", " "))
                label = f"{verb} : {entity}" if (entity and lang == "fr") else (f"{verb} {entity}" if entity else verb)
                break
        else:
            label = name.replace("_", " ").capitalize()

    subject = None
    if isinstance(args, dict):
        for key in ("query", "name", "client_name", "supplier_name", "product_name",
                    "invoice_number", "po_number", "concept"):
            value = args.get(key)
            if value and isinstance(value, str):
                subject = value
                break
    if subject:
        quote_open, quote_close = ("« ", " »") if lang == "fr" else (("„", "“") if lang == "de" else ("\"", "\""))
        label = f"{label} {quote_open}{subject[:60]}{quote_close}"
    return label


def _tool_result_summary(result: Dict[str, Any], lang: str = "fr") -> str:
    """Résumé court d'un résultat d'outil pour la timeline du frontend."""
    if not isinstance(result, dict):
        return ""
    if not result.get("success"):
        return clean_ai_text(result.get("error") or _ui(lang, "failure"))[:160]
    data = result.get("data")
    if isinstance(data, dict) and isinstance(data.get("items"), list):
        n = data.get("total_count") if isinstance(data.get("total_count"), int) else len(data["items"])
        plural = ("e" if lang == "de" else "s") if n > 1 else ""
        return _ui(lang, "results").format(n=n, s=plural)
    message = clean_ai_text(result.get("message") or "")
    # Première ligne seulement, sans balisage Markdown (les messages outils
    # peuvent être verbeux).
    first = message.split("\n", 1)[0].replace("**", "").lstrip("# ").strip()
    return first[:160]


@dataclass
class OrchestratorResult:
    """Résultat structuré renvoyé à la vue."""
    reply: str
    tool_results: List[Dict[str, Any]] = field(default_factory=list)
    charts: List[Dict[str, Any]] = field(default_factory=list)
    pending_action: Optional[Dict[str, Any]] = None   # représentation front d'un PendingAction
    tokens: int = 0
    success: bool = True
    used_tool_calls: List[Dict[str, Any]] = field(default_factory=list)
    suggested_followups: List[str] = field(default_factory=list)


class Orchestrator:
    """Point d'entrée unique de l'orchestration IA."""

    def __init__(self, provider=None, tool_registry=None):
        # Injection optionnelle pour les tests (provider/registry mockés).
        self._provider = provider
        self._registry = tool_registry

    # ------------------------------------------------------------- lazy deps
    @property
    def provider(self):
        if self._provider is None:
            from apps.ai_assistant.services.llm.provider import MistralProvider
            self._provider = MistralProvider()
        return self._provider

    @property
    def registry(self):
        if self._registry is None:
            from apps.ai_assistant.services.registry.tool_registry import registry
            self._registry = registry
        return self._registry

    def _system_prompt(self, page: Optional[str], lang: str = "fr") -> str:
        """Cœur STATIQUE du prompt (identique d'un appel à l'autre : cache de
        préfixe). Le contexte dynamique (organisation, devise, date, page,
        langue) est ajouté à la fin par `_build_messages`."""
        from apps.ai_assistant.prompts.system_prompt import get_system_prompt
        return get_system_prompt(lang)

    def _tools_for(self, user_ctx) -> List[Dict[str, Any]]:
        """Schémas d'outils visibles par le modèle, filtrés selon les droits."""
        try:
            return self.registry.to_mistral_tools(user_ctx=user_ctx)
        except TypeError:  # registres simplifiés (démo publique, tests)
            return self.registry.to_mistral_tools()

    # ------------------------------------------------------------- dispatch
    async def _dispatch(self, name: str, args: Dict[str, Any], user_ctx: Dict[str, Any],
                        lang: str):
        """Exécute (ou intercepte) UN appel d'outil demandé par le modèle.

        Retourne (result, pending) où `pending` est un PendingAction si une
        confirmation explicite de l'utilisateur est nécessaire.

        - Les paramètres réservés au circuit de confirmation (force_create...)
          fournis par le modèle sont retirés : seul le bouton de l'utilisateur
          peut les poser.
        - Les actions qui modifient, suppriment ou envoient sans gérer elles-
          mêmes la confirmation ne sont PAS exécutées : on renvoie un
          PendingAction (l'exécution aura lieu dans `run_confirmation`).
        """
        from apps.ai_assistant.services.confirmation import (
            build_action_confirmation, requires_confirmation,
        )
        from apps.ai_assistant.services.registry.tool_registry import (
            CONFIRMATION_ONLY_PARAMS, permission_error,
        )

        args = {k: v for k, v in (args or {}).items() if k not in CONFIRMATION_ONLY_PARAMS} \
            if isinstance(args, dict) else args

        if requires_confirmation(name):
            denied = permission_error(name, user_ctx)
            if denied:
                return {"success": False, "error": denied, "permission_denied": True}, None
            pending = build_action_confirmation(name, args if isinstance(args, dict) else {}, lang)
            result = {"success": False, "needs_confirmation": True, "gated": True,
                      "message": pending.summary}
            return result, pending

        result = await self.registry.call(name, args, user_ctx)
        if not isinstance(result, dict):
            result = {"success": False, "error": "invalid tool result"}
        pending = self._maybe_pending_action(name, args, result, lang)
        return result, pending

    # ------------------------------------------------------------------ run
    async def run(
        self,
        message: str,
        user_ctx: Dict[str, Any],
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        page: Optional[str] = None,
        user=None,
        lang: Optional[str] = None,
    ) -> OrchestratorResult:
        """Exécute le flux complet pour un message utilisateur (non streamé).

        Boucle agentique compacte (comme run_stream, sans événements) : le
        modèle peut enchaîner plusieurs outils (ex. chercher les produits PUIS
        préparer la facture). L'ancien flux à un seul tour d'outils s'arrêtait
        après la recherche et renvoyait le texte brut des outils.
        """
        conversation_history = conversation_history or []
        lang = lang or _resolve_lang(message, conversation_history, user_ctx)
        total_tokens = 0

        # 0) Court-circuit statistiques pures (désactivé par défaut, cf. STATS_SHORTCUT_ENABLED).
        stats_reply = await self._try_stats_shortcut(message, user, lang) if STATS_SHORTCUT_ENABLED else None
        if stats_reply:
            return OrchestratorResult(reply=stats_reply, tokens=0, success=True)

        messages = self._build_messages(message, conversation_history, page,
                                        lang=lang, user_ctx=user_ctx)
        tools = self._tools_for(user_ctx)
        max_request_tokens = _agent_max_request_tokens()
        tool_results: List[Dict[str, Any]] = []
        charts: List[Dict[str, Any]] = []
        used_tool_calls: List[Dict[str, Any]] = []

        for step_index in range(AGENT_MAX_STEPS):
            is_last = step_index == AGENT_MAX_STEPS - 1 or total_tokens >= max_request_tokens
            # Dernière étape : outils toujours décrits mais tool_choice="none".
            # Sans la liste d'outils, Mistral renvoyait quand même un appel
            # d'outil (l'historique en contient) et la réponse retombait sur
            # le résumé brut des outils.
            res = await _acomplete(self.provider, messages, tools=tools,
                                   tool_choice="none" if is_last else "auto")
            total_tokens += (res.get("usage") or {}).get("total_tokens", 0)

            if res.get("circuit_open") or not res.get("success"):
                reply = (_deterministic_summary(tool_results, lang) if tool_results
                         else _fallback_message(lang))
                return OrchestratorResult(
                    reply=reply, tool_results=tool_results, charts=charts, tokens=total_tokens,
                    success=True, used_tool_calls=used_tool_calls,
                    suggested_followups=_suggested_followups(tool_results, lang=lang, user_ctx=user_ctx),
                )

            tool_calls = None if is_last else res.get("tool_calls")
            content = clean_ai_text(res.get("content") or "")

            if not tool_calls:
                if not content or _looks_like_raw_json(content):
                    content = (_deterministic_summary(tool_results, lang) if tool_results
                               else _no_answer(lang))
                content = _with_required_notes(content, tool_results, lang)
                return OrchestratorResult(
                    reply=content, tool_results=tool_results, charts=charts, tokens=total_tokens,
                    success=True, used_tool_calls=used_tool_calls,
                    suggested_followups=_suggested_followups(tool_results, lang=lang, user_ctx=user_ctx),
                )

            used_tool_calls.extend(tool_calls)
            messages.append(_assistant_tool_message(content, tool_calls))

            for tc in tool_calls:
                name = tc.get("function", "")
                args = tc.get("arguments", {})
                result, pending = await self._dispatch(name, args, user_ctx, lang)
                tool_results.append({"tool_call_id": tc.get("id"), "function": name, "result": result})

                if pending is not None:
                    from apps.ai_assistant.services.confirmation import issue_token
                    token = issue_token(pending, user_ctx)
                    return OrchestratorResult(
                        reply=pending.summary,
                        tool_results=tool_results,
                        charts=charts,
                        pending_action=pending.to_frontend(token),
                        tokens=total_tokens,
                        success=True,
                        used_tool_calls=used_tool_calls,
                    )

                charts.extend(_extract_chart(result))
                messages.append({
                    "role": "tool", "name": name, "tool_call_id": tc["id"],
                    "content": _tool_message_content(result),
                })

        return OrchestratorResult(
            reply=_deterministic_summary(tool_results, lang), tool_results=tool_results,
            charts=charts, tokens=total_tokens, success=True, used_tool_calls=used_tool_calls,
            suggested_followups=_suggested_followups(tool_results, lang=lang, user_ctx=user_ctx),
        )

    # ------------------------------------------------------------ run_stream
    def run_stream(
        self,
        message: str,
        user_ctx: Dict[str, Any],
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        page: Optional[str] = None,
        user=None,
        lang: Optional[str] = None,
    ):
        """Boucle agentique streamée (générateur SYNCHRONE d'événements).

        Voir le protocole d'événements dans la docstring du module. L'événement
        'final' est toujours émis en dernier et porte tout ce qui doit être
        persisté (reply, steps, tool_results, charts, pending_action, tokens).
        """
        from asgiref.sync import async_to_sync

        conversation_history = conversation_history or []
        lang = lang or _resolve_lang(message, conversation_history, user_ctx)
        total_tokens = 0
        steps: List[Dict[str, Any]] = []          # trace persistée (timeline)
        all_tool_results: List[Dict[str, Any]] = []
        all_charts: List[Dict[str, Any]] = []

        def final(reply, pending_action=None, success=True):
            return {
                "type": "final",
                "reply": reply,
                "steps": steps,
                "tool_results": all_tool_results,
                "charts": all_charts,
                "pending_action": pending_action,
                "tokens": total_tokens,
                "success": success,
                "lang": lang,
                # Pas de suggestions si une confirmation est en attente (l'utilisateur
                # doit d'abord répondre oui/non, pas poser une nouvelle question).
                "suggested_followups": [] if pending_action else _suggested_followups(all_tool_results, lang=lang, user_ctx=user_ctx),
            }

        yield {"type": "status", "message": _ui(lang, "analysing")}

        # 0) Court-circuit statistiques pures (aucun appel LLM).
        stats_reply = self._try_stats_shortcut_sync(message, user, lang) if STATS_SHORTCUT_ENABLED else None
        if stats_reply:
            yield {"type": "text_delta", "content": stats_reply}
            yield final(stats_reply)
            return

        messages = self._build_messages(message, conversation_history, page, agent_mode=True,
                                        lang=lang, user_ctx=user_ctx)
        tools = self._tools_for(user_ctx)
        max_request_tokens = _agent_max_request_tokens()

        for step_index in range(AGENT_MAX_STEPS):
            # On force la synthèse (plus d'outils) à la dernière itération OU
            # quand le plafond de tokens de la requête est atteint : la boucle
            # atterrit proprement avec une réponse finale au lieu de boucler.
            budget_exhausted = total_tokens >= max_request_tokens
            is_last = step_index == AGENT_MAX_STEPS - 1 or budget_exhausted
            if budget_exhausted:
                yield {"type": "status", "message": _ui(lang, "finalising")}
            call_text_parts: List[str] = []
            llm_final = None

            for event in self.provider.stream(
                messages, tools=tools, tool_choice="none" if is_last else "auto"
            ):
                if event["type"] == "delta":
                    # Emojis retirés À LA SOURCE : le texte streamé est identique
                    # au texte persisté (plus de « saut » à la fin du flux).
                    piece = clean_ai_text(_content_to_text(event["content"]), strip=False)
                    if not piece:
                        continue
                    call_text_parts.append(piece)
                    yield {"type": "text_delta", "content": piece}
                elif event["type"] == "final":
                    event["content"] = _content_to_text(event.get("content"))
                    llm_final = event

            if llm_final is None:  # défensif : le provider émet toujours 'final'
                llm_final = {"success": False, "usage": {}, "content": ""}

            call_text = "".join(call_text_parts) or clean_ai_text(llm_final.get("content") or "")
            total_tokens += (llm_final.get("usage") or {}).get("total_tokens", 0)

            if llm_final.get("circuit_open") or not llm_final.get("success"):
                # LLM indisponible : message clair dans la langue de l'utilisateur,
                # suivi des données déjà récupérées s'il y en a.
                if call_text.strip() and not llm_final.get("circuit_open"):
                    yield final(call_text, success=True)
                    return
                reply = (_deterministic_summary(all_tool_results, lang) if all_tool_results
                         else _fallback_message(lang))
                yield {"type": "text_delta", "content": reply}
                yield final(reply, success=bool(all_tool_results) or bool(llm_final.get("circuit_open")))
                return

            tool_calls = None if is_last else llm_final.get("tool_calls")

            # Réponse finale : plus aucun outil demandé. Si le texte est vide mais
            # que des données ont été récupérées, résumé déterministe plutôt que rien.
            if not tool_calls:
                reply = call_text or (
                    _deterministic_summary(all_tool_results, lang) if all_tool_results
                    else _no_answer(lang)
                )
                if not call_text:
                    yield {"type": "text_delta", "content": reply}
                # Texte déjà streamé : la mention « brouillon » manquante est
                # ajoutée à la fin (le début est déjà affiché).
                labelled = _with_required_notes(reply, all_tool_results, lang, at_end=True)
                if labelled != reply:
                    yield {"type": "text_delta", "content": labelled[len(reply):]}
                    reply = labelled
                yield final(reply)
                return

            # Le texte streamé accompagnant des tool_calls est une narration :
            # le frontend le déplace dans la timeline.
            if call_text.strip():
                yield {"type": "thought", "content": call_text.strip()}
                steps.append({"kind": "thought", "content": call_text.strip()})

            # Message assistant au format natif Mistral (permet le chaînage).
            messages.append(_assistant_tool_message(call_text, tool_calls))

            # Exécution des outils, un à un, étapes visibles côté client.
            for tc in tool_calls:
                name = tc.get("function", "")
                args = tc.get("arguments", {})
                label = _tool_label(name, args, lang)
                yield {"type": "tool_start", "id": tc["id"], "name": name, "label": label}

                result, pending = async_to_sync(self._dispatch)(name, args, user_ctx, lang)
                all_tool_results.append({"tool_call_id": tc["id"], "function": name, "result": result})

                # Confirmation requise -> on suspend la boucle et on rend la main.
                if pending is not None:
                    from apps.ai_assistant.services.confirmation import issue_token
                    token = issue_token(pending, user_ctx)
                    summary = _ui(lang, "confirmation_required")
                    steps.append({
                        "kind": "tool", "name": name, "label": label,
                        "success": True, "summary": summary,
                    })
                    yield {"type": "tool_result", "id": tc["id"], "name": name,
                           "success": True, "summary": summary}
                    # Le récapitulatif est aussi streamé : l'écran affiche le texte
                    # au fil de l'eau comme pour toute autre réponse.
                    yield {"type": "text_delta", "content": pending.summary}
                    yield final(pending.summary, pending_action=pending.to_frontend(token))
                    return

                summary = _tool_result_summary(result, lang)
                success = bool(result.get("success"))
                steps.append({
                    "kind": "tool", "name": name, "label": label,
                    "success": success, "summary": summary,
                })
                yield {"type": "tool_result", "id": tc["id"], "name": name,
                       "success": success, "summary": summary}

                for chart in _extract_chart(result):
                    all_charts.append(chart)
                    yield {"type": "chart", "chart": chart}

                messages.append({
                    "role": "tool",
                    "name": name,
                    "tool_call_id": tc["id"],
                    "content": _tool_message_content(result),
                })

            yield {"type": "status", "message": _ui(lang, "reading_results")}

        # AGENT_MAX_STEPS épuisé sans synthèse : repli déterministe.
        reply = _deterministic_summary(all_tool_results, lang)
        yield {"type": "text_delta", "content": reply}
        yield final(reply)

    # --------------------------------------------------------- confirmation
    async def run_confirmation(
        self,
        token: str,
        choice: str,
        user_ctx: Dict[str, Any],
        extra_params: Optional[Dict[str, Any]] = None,
        lang: Optional[str] = None,
    ) -> OrchestratorResult:
        """Ré-exécute une action confirmée à partir d'un token signé + un choix.

        Le token est à usage unique et lié à l'utilisateur / l'organisation
        qui l'a reçu (cf. services/confirmation.py).
        """
        from apps.ai_assistant.services.confirmation import resolve_token

        lang = lang or "fr"
        resolved = resolve_token(token, choice, user_ctx=user_ctx)
        if resolved is None:
            return OrchestratorResult(reply=_ui(lang, "confirmation_expired"), success=False)

        if resolved.get("cancelled"):
            return OrchestratorResult(reply=_ui(lang, "cancelled"), success=True)

        params = {**resolved["params"], **(extra_params or {})}
        result = await self.registry.call(resolved["action"], params, user_ctx)
        if not isinstance(result, dict):
            result = {"success": False, "error": "invalid tool result"}

        tool_results = [{"function": resolved["action"], "result": result}]
        charts = _extract_chart(result) or []

        # Le handler peut encore demander un choix (ex. plusieurs clients
        # correspondent) : nouvelle confirmation au lieu d'un échec.
        pending = self._maybe_pending_action(resolved["action"], params, result, lang)
        if pending is not None:
            from apps.ai_assistant.services.confirmation import issue_token
            return OrchestratorResult(
                reply=pending.summary, tool_results=tool_results,
                pending_action=pending.to_frontend(issue_token(pending, user_ctx)), success=True,
            )

        if result.get("success"):
            reply = clean_ai_text(result.get("message") or "") or _ui(lang, "done")
        else:
            reply = _ui(lang, "action_failed").format(error=result.get("error") or "?")

        return OrchestratorResult(
            reply=reply, tool_results=tool_results, charts=charts, success=result.get("success", False),
            suggested_followups=_suggested_followups(tool_results, lang=lang, user_ctx=user_ctx) if result.get("success") else [],
        )

    # ------------------------------------------------------------- helpers
    def _build_messages(self, message, history, page, agent_mode=False, lang="fr", user_ctx=None):
        from apps.ai_assistant.prompts.system_prompt import build_context_block

        lang = lang or "fr"
        system = self._system_prompt(page, lang)
        if agent_mode:
            system += AGENT_PROMPT_ADDENDUM if lang == "fr" else AGENT_PROMPT_ADDENDUM_EN
        # Contexte dynamique TOUJOURS en dernier (cache de préfixe + consigne
        # de langue lue en dernier par le modèle).
        system += "\n\n" + build_context_block(user_ctx, lang, page_hint=_page_hint(page))
        msgs = [{"role": "system", "content": system}]
        for m in _compress_history(history):
            entry = {"role": m.get("role", "user"), "content": m.get("content") or ""}
            msgs.append(entry)
        msgs.append({"role": "user", "content": message})
        return msgs

    async def _try_stats_shortcut(self, message, user, lang="fr") -> Optional[str]:
        if user is None or (lang or "fr") != "fr":
            # Le raccourci produit un gabarit FRANÇAIS : on ne l'utilise que
            # pour une question en français.
            return None
        try:
            from asgiref.sync import sync_to_async
            from apps.ai_assistant.services.stats_response_service import StatsResponseService
            if not StatsResponseService.is_pure_stats_request(message):
                return None
            return await sync_to_async(StatsResponseService.generate_stats_response)(user, message)
        except Exception as exc:  # pragma: no cover - robustesse
            logger.warning("Court-circuit stats indisponible : %s", exc)
            return None

    def _try_stats_shortcut_sync(self, message, user, lang="fr") -> Optional[str]:
        """Variante synchrone du court-circuit stats (pour run_stream)."""
        if user is None or (lang or "fr") != "fr":
            return None
        try:
            from apps.ai_assistant.services.stats_response_service import StatsResponseService
            if not StatsResponseService.is_pure_stats_request(message):
                return None
            return StatsResponseService.generate_stats_response(user, message)
        except Exception as exc:  # pragma: no cover - robustesse
            logger.warning("Court-circuit stats indisponible : %s", exc)
            return None

    def _maybe_pending_action(self, name, args, result, lang="fr"):
        """Détecte les deux formes de confirmation renvoyées par les handlers."""
        if not isinstance(result, dict) or result.get("success"):
            return None

        from apps.ai_assistant.services.confirmation import build_creation_confirmation

        entity_type = result.get("entity_type")
        args = args if isinstance(args, dict) else {}

        # Forme 2 : doublons détectés / plusieurs candidats (prioritaire : un
        # handler peut renvoyer les deux indicateurs).
        if result.get("error") == "similar_entities_found":
            return build_creation_confirmation(
                name, args, entity_type, similar=result.get("similar_entities", []),
                result=result, lang=lang,
            )

        # Forme 1 : confirmation simple (force_create absent).
        if result.get("needs_confirmation"):
            return build_creation_confirmation(name, args, entity_type, similar=None,
                                               result=result, lang=lang)

        return None


# ----------------------------------------------------------------- module utils
def _page_hint(page: Optional[str]) -> str:
    if not page:
        return ""
    for prefix, hint in PAGE_HINTS.items():
        if page.startswith(prefix):
            return hint
    return ""


def _compress_history(history: List[Dict[str, Any]], max_recent: int = 8,
                      digest_chars_per_msg: int = 160, digest_max_chars: int = 2000) -> List[Dict[str, Any]]:
    """Garde les messages récents en entier + un digest des messages plus anciens.

    Avant : les conversations longues perdaient tout le contexte au-delà des
    8 derniers messages (« le client dont je te parlais » ne fonctionnait plus).
    Maintenant : les anciens échanges sont condensés en un message system compact
    (déterministe, zéro appel LLM) qui préserve les faits — noms, montants,
    décisions — sans faire exploser le budget tokens.
    """
    if len(history) <= max_recent:
        return history

    older, recent = history[:-max_recent], history[-max_recent:]

    lines: List[str] = []
    total = 0
    # On privilégie les plus récents des anciens messages si le digest déborde.
    for m in reversed(older):
        content = (m.get("content") or "").strip().replace("\n", " ")
        if not content:
            continue
        role = "Utilisateur" if m.get("role") == "user" else "Assistant"
        line = f"- {role} : {content[:digest_chars_per_msg]}"
        if total + len(line) > digest_max_chars:
            break
        lines.append(line)
        total += len(line)
    if not lines:
        return recent
    lines.reverse()

    digest = {
        "role": "system",
        "content": (
            "RAPPEL DU DÉBUT DE LA CONVERSATION (résumé automatique des messages "
            "plus anciens, du plus ancien au plus récent) :\n" + "\n".join(lines)
        ),
    }
    return [digest] + recent


def _extract_chart(result: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Extrait les spécifications de graphique d'un résultat d'outil.

    Contrat préservé : les charts vivent dans result['data'], soit directement
    ({chart_type, chart_data, chart_config}), soit dans data['charts'] (liste).
    """
    if not isinstance(result, dict):
        return []
    data = result.get("data")
    if not isinstance(data, dict):
        return []
    charts = []
    if data.get("chart_type") and data.get("chart_data") is not None:
        charts.append({
            "chart_type": data.get("chart_type"),
            "chart_title": data.get("chart_title", ""),
            "chart_data": data.get("chart_data"),
            "chart_config": data.get("chart_config", {}),
        })
    if isinstance(data.get("charts"), list):
        for c in data["charts"]:
            if isinstance(c, dict) and c.get("chart_type"):
                charts.append(c)
    return charts


def _tool_message_content(result: Dict[str, Any], max_chars: int = 6000) -> str:
    """Sérialise un résultat d'outil pour un message role='tool' (compact).

    On transmet message + données, sans les chart_data volumineux (déjà
    envoyés au front). Si c'est trop long, on réduit d'abord le nombre
    d'éléments des listes (le JSON reste valide et les totaux, placés hors des
    listes, restent visibles) avant toute coupe brute.
    """
    import json
    message = clean_ai_text(result.get("message") or "") or None
    if message and len(message) > 2500:
        message = message[:2500] + "…"
    for max_items in (25, 12, 6, 3):
        payload = {
            "success": result.get("success"),
            "message": message,
            "data": _truncate_data(result.get("data"), max_items=max_items),
            "error": result.get("error"),
        }
        text = json.dumps(payload, ensure_ascii=False, default=str)
        if len(text) <= max_chars:
            return text
    return text[:max_chars]


def _format_results_for_llm(tool_results: List[Dict[str, Any]]) -> str:
    import json
    lines = []
    for tr in tool_results:
        fn = tr.get("function", "?")
        res = tr.get("result", {})
        ok = res.get("success")
        # On transmet le message + les données (tronquées) — pas les specs de chart
        # volumineuses qui sont déjà gérées côté front.
        payload = {
            "success": ok,
            "message": res.get("message"),
            "data": _truncate_data(res.get("data")),
            "error": res.get("error"),
        }
        lines.append(f"[{fn}] " + json.dumps(payload, ensure_ascii=False, default=str)[:2000])
    return "\n".join(lines)


def _truncate_data(data, max_items: int = 20):
    """Évite d'envoyer des payloads énormes (et retire les chart_data lourds)."""
    if isinstance(data, dict):
        out = {}
        for k, v in data.items():
            if k in ("chart_data", "chart_config"):
                # Rien de recopiable : le modèle écrivait « <chart> » dans sa
                # réponse. Le graphique est affiché par l'interface.
                out["chart_displayed_to_user"] = True
            elif isinstance(v, list):
                out[k] = v[:max_items]
            else:
                out[k] = v
        return out
    if isinstance(data, list):
        return data[:max_items]
    return data


def _content_to_text(content) -> str:
    """Réponse du modèle -> texte.

    Certains modèles Mistral (raisonnement) renvoient le contenu en LISTE de
    morceaux ({type: "thinking"}, {type: "text", text: ...}) et non en chaîne :
    le code appelait alors .strip() sur une liste et la démo répondait
    « une erreur est survenue ». On garde le texte, on écarte la réflexion.
    """
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, (list, tuple)):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
                continue
            kind = item.get("type") if isinstance(item, dict) else getattr(item, "type", None)
            if kind in ("thinking", "reasoning"):
                continue
            text = item.get("text") if isinstance(item, dict) else getattr(item, "text", None)
            if isinstance(text, str):
                parts.append(text)
        return "".join(parts)
    text = getattr(content, "text", None)
    return text if isinstance(text, str) else str(content)


def _looks_like_raw_json(content: Optional[str]) -> bool:
    """Détecte une réponse qui n'est qu'un JSON brut recopié (pas de reformulation).

    Arrive surtout avec le modèle de repli (rate-limit) qui suit moins bien
    l'instruction de synthèse et recopie le blob de données au lieu de répondre.
    """
    content = _content_to_text(content)
    if not content:
        return False
    stripped = content.strip()
    if not (stripped.startswith("{") and stripped.endswith("}")):
        return False
    try:
        import json
        json.loads(stripped)
        return True
    except (ValueError, TypeError):
        return False


def _deterministic_summary(tool_results: List[Dict[str, Any]], lang: str = "fr") -> str:
    """Résumé de repli quand le modèle n'a pas pu rédiger la réponse.

    Reprend les messages des outils réussis (déjà rédigés pour l'utilisateur),
    sans symboles ✓/✗ ni détail technique des échecs.
    """
    parts = []
    failed = False
    for tr in tool_results:
        fn = tr.get("function", "")
        res = tr.get("result", {}) or {}
        if res.get("success"):
            message = clean_ai_text(res.get("message") or "")
            if message:
                parts.append(message)
            elif fn in _ACTION_LABELS and lang == "fr":
                parts.append(_ACTION_LABELS[fn].capitalize() + ".")
        else:
            failed = True
    if not parts:
        return _ui(lang, "no_data")
    lead = _ui(lang, "partial")
    body = "\n\n".join(parts)
    if failed:
        body += "\n\n(" + _ui(lang, "failed_tool") + ")"
    return f"{lead}\n\n{body}"


async def _acomplete(provider, messages, tools=None, tool_choice="auto"):
    """Appelle provider.complete dans un thread (le SDK Mistral est synchrone)."""
    from asgiref.sync import sync_to_async
    res = await sync_to_async(provider.complete)(
        messages=messages, tools=tools, tool_choice=tool_choice
    )
    # Contenu toujours rendu en texte (voir _content_to_text).
    if isinstance(res, dict) and "content" in res:
        res["content"] = _content_to_text(res.get("content"))
    return res


# Instance partagée (légère ; provider/registry construits paresseusement).
def get_orchestrator() -> Orchestrator:
    return Orchestrator()
