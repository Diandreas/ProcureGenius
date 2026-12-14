#!/usr/bin/env python3
"""Source unique du script de la démo Procura Santé.

Génère demo/scenes.json (lu par l'enregistreur Playwright) et demo/narration.md
(texte de la voix off) à partir de la liste SCENES ci-dessous.

    python3 demo/tools/build_scenes.py

Après une modification du texte, relancez ce script : il recalcule les débuts de
scène et signale les textes trop longs ou trop courts pour leur durée
(rythme visé : 2,4 mots par seconde, voix française ElevenLabs).
"""
import json
import re
from pathlib import Path

DEMO = Path(__file__).resolve().parent.parent
WPS = 2.4  # mots par seconde visés
VIEWPORT = {"width": 1440, "height": 810}  # 16:9, rendu x4/3 = 1920 x 1080
DSF = round(1920 / 1440, 4)
VIDEO = {"width": 1920, "height": 1080}

# Types d'actions comprises par l'enregistreur (demo/record_demo.js) :
#   goto {route}                       ouvre la route sans recharger la page (navigation de l'application)
#   nav {text, route}                  désigne l'entrée du menu latéral portant ce texte, puis ouvre la route
#   open {route, text?}                désigne la ligne portant ce texte dans la liste, puis ouvre la fiche
#                                      ({ids.x} / {label.x} : fiches fictives choisies par tools/demo_ids.py)
#   wait {ms}                          pause
#   click {text | selector}            clic sur l'élément visible portant ce texte (zone principale d'abord)
#   hover {text | selector, ms}        amène le curseur sur l'élément
#   highlight {text | selector, ms}    encadre l'élément (cadre bleu #2563eb de 2 px) pendant ms
#        options communes : exact, nth, scope ("main" par défaut, "nav", "any"),
#        closest (sélecteur CSS du conteneur à encadrer), point ("left" ou "center")
#   scroll {y | to: text}  scroll_top  défilement doux
#   type {selector | text, value}      saisie lettre par lettre (données fictives uniquement)
#   press {key}                        touche du clavier
#   login {email, password}            connexion filmée
#   title_card {variant, title, ...}   carton plein écran : problem, intro (mascotte), outro (fond bleu marine)
#   phone {route, title, points}       maquette de téléphone 390 x 844 (vue mobile réelle dans un cadre)
#   phone_scroll {y}  phone_hide       défilement dans le téléphone, retour au bureau
# Une scène peut aussi porter "icon" (icône illustrée du module, affichée dans le bandeau
# de titre) et "lower_third": False (pas de bandeau, pour les cartons).
# Les textes sont ceux de l'interface au moment de l'écriture : si un libellé change,
# l'enregistreur passe l'action et continue (voir README).

SCENES = [
    {
        "id": "01", "title": "Introduction : le quotidien d'un centre de santé", "duration": 30,
        "lower_third": False,
        "routes": ["/login", "/dashboard"],
        "actions": [
            {"type": "title_card", "variant": "problem", "title": "Le quotidien d'un centre de santé", "subtitle": "Ce que vivent encore beaucoup d'équipes, chaque jour.", "lines": [
                {"icon": "/icon/medical-document.svg", "text": "Des registres papier, des fiches qui se perdent"},
                {"icon": "/icon/reception.svg", "text": "Des patients qui attendent sans savoir quand ils passeront"},
                {"icon": "/icon/laboratory.svg", "text": "Des résultats d'analyses difficiles à retrouver"},
                {"icon": "/icon/bill.png", "text": "Une caisse qui ne correspond jamais tout à fait au stock"},
            ], "first_line_ms": 800, "line_ms": 2200, "ms": 10500},
            {"type": "title_card", "variant": "intro", "mascot": "Procura_happy", "title": "Tout votre centre de santé, dans un seul outil", "subtitle": "Le logiciel de gestion des cliniques et centres de santé d'Afrique francophone.", "foot": "Démonstration : Centre Médical Les Palmiers, Douala (données fictives)", "ms": 7000},
            {"type": "login", "email": "demo@procura-sante.example", "password": "Demo-Sante-2026!"},
            {"type": "wait", "ms": 1500},
        ],
        "narration": (
            "Dans beaucoup de centres de santé, une journée ressemble encore à ceci : des registres papier, "
            "des patients qui attendent sans savoir quand ils passeront, des résultats d'analyses difficiles "
            "à retrouver, et une caisse qui ne correspond jamais tout à fait au stock. Procura Santé réunit "
            "tout cela dans un seul outil, pensé pour les cliniques d'Afrique francophone. Suivons ensemble "
            "une journée au Centre Médical Les Palmiers, à Douala."
        ),
    },
    {
        "id": "02", "title": "Tableau de bord et navigation", "duration": 38,
        "icon": "/icon/dashboard.png",
        "routes": ["/dashboard"],
        "actions": [
            {"type": "wait", "ms": 1500},
            {"type": "highlight", "text": "Activité de la période", "ms": 2500},
            {"type": "highlight", "text": "Patients uniques", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 2800},
            {"type": "highlight", "text": "Chiffre d'affaires", "exact": True, "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3000},
            {"type": "highlight", "text": "CA Laboratoire", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 2500},
            {"type": "hover", "text": "Accueil et file d'attente", "scope": "nav", "point": "left", "ms": 1300},
            {"type": "hover", "text": "Consultations", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "hover", "text": "Laboratoire", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "hover", "text": "Dispensation", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "hover", "text": "Facturation", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "hover", "text": "Suivi patients", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "hover", "text": "Analyses", "scope": "nav", "point": "left", "ms": 1200},
            {"type": "click", "text": "Stock & Alertes", "ms": 3500},
            {"type": "click", "text": "Laboratoire", "exact": True, "ms": 2500},
        ],
        "narration": (
            "Dès la connexion, le tableau de bord vous donne l'essentiel de la journée : le nombre de "
            "patients reçus, le chiffre d'affaires en francs CFA, les examens en cours et les alertes de "
            "stock. À gauche, le menu suit le parcours du patient : l'accueil, la clinique, le laboratoire, "
            "la pharmacie et le stock, la facturation, le suivi des patients, puis le pilotage. Chaque "
            "membre de l'équipe ne voit que les modules dont il a besoin, rien de plus. Tout est en "
            "français, et les montants sont en FCFA."
        ),
    },
    {
        "id": "03", "title": "Accueil et file d'attente", "duration": 35,
        "icon": "/icon/reception.svg",
        "routes": ["/healthcare/visits", "/healthcare/visits/new"],
        "actions": [
            {"type": "nav", "text": "Accueil et file d'attente", "route": "/healthcare/visits"},
            {"type": "highlight", "text": "Nouvelle visite", "closest": "button, a", "ms": 1600},
            {"type": "goto", "route": "/healthcare/visits/new"},
            {"type": "type", "selector": "main input", "value": "MANGA", "delay": 110, "ms": 1800},
            {"type": "highlight", "text": "Type de Visite", "closest": ".MuiFormControl-root", "ms": 1800},
            {"type": "goto", "route": "/healthcare/visits"},
            {"type": "highlight", "text": "File d'attente", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3500},
            {"type": "highlight", "text": "Étape", "exact": True, "closest": "th", "ms": 2000},
            {"type": "highlight", "text": "Attente", "exact": True, "closest": "th", "ms": 2000},
            {"type": "click", "text": "Constantes", "closest": "button", "ms": 5500},
            {"type": "press", "key": "Escape", "ms": 600},
            {"type": "highlight", "text": "En attente", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 2500},
        ],
        "narration": (
            "Commençons par l'accueil. L'arrivée d'un patient s'enregistre en quelques secondes, avec le "
            "motif de sa visite. La file d'attente affiche chaque patient, l'étape où il se trouve, "
            "enregistrement, constantes, consultation, laboratoire ou pharmacie, et depuis combien de temps "
            "il attend. L'infirmière saisit les constantes au triage : la tension, la température, le poids. "
            "Ainsi, toute l'équipe sait qui attend, où, et depuis quand. Les patients passent dans le bon "
            "ordre, et l'accueil reste calme, même aux heures de pointe."
        ),
    },
    {
        "id": "04", "title": "Le dossier patient unique", "duration": 37,
        "icon": "/icon/patient.svg",
        "routes": ["/healthcare/patients", "/healthcare/patients/:id"],
        "actions": [
            {"type": "nav", "text": "Patients", "route": "/healthcare/patients"},
            {"type": "type", "selector": "main input", "value": "BEKONO", "delay": 120, "settle": True, "ms": 1500},
            {"type": "open", "text": "{label.patient}", "route": "/healthcare/patients/{ids.patient}"},
            {"type": "highlight", "text": "PAT-", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3000},
            {"type": "highlight", "text": "Aucune allergie connue", "ms": 2000},
            {"type": "highlight", "text": "Parcours :", "ms": 2800},
            {"type": "scroll", "y": 520, "ms": 1200},
            {"type": "highlight", "text": "Derniers paramètres vitaux", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 2500},
            {"type": "highlight", "text": "Ordonnances récentes", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3200},
            {"type": "click", "text": "Chronologie", "closest": "[role=tab]", "ms": 2500},
            {"type": "click", "text": "Examens labo", "closest": "[role=tab]", "ms": 3500},
            {"type": "scroll_top"},
        ],
        "narration": (
            "Chaque patient possède un dossier unique, que vous retrouvez par son nom, son numéro de "
            "téléphone ou son numéro de dossier. Vous y voyez son identité, ses antécédents et ses "
            "allergies, l'historique de ses visites, ses consultations, ses examens de laboratoire et "
            "d'imagerie, ses ordonnances et ses factures. Finies les fiches cartonnées perdues ou illisibles "
            ": le médecin dispose de tout l'historique au moment de la consultation, et l'accueil retrouve "
            "un patient en un instant, même s'il n'est pas venu depuis des mois."
        ),
    },
    {
        "id": "05", "title": "La consultation", "duration": 40,
        "icon": "/icon/consultation.svg",
        "routes": ["/healthcare/consultations", "/healthcare/consultations/:id"],
        "actions": [
            {"type": "nav", "text": "Consultations", "route": "/healthcare/consultations"},
            {"type": "highlight", "text": "Salle d'attente", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 4000},
            {"type": "open", "route": "/healthcare/consultations/{ids.consultation}"},
            {"type": "highlight", "text": "TA:", "closest": ".MuiStack-root, div", "ms": 4500},
            {"type": "highlight", "text": "Examen physique", "closest": ".MuiPaper-root, .MuiCard-root, div", "ms": 3500},
            {"type": "highlight", "text": "Diagnostic", "exact": True, "closest": "div", "ms": 4000},
            {"type": "scroll", "to": "Ordonnance", "ms": 600},
            {"type": "highlight", "text": "Ordonnance N°", "closest": ".MuiPaper-root, .MuiCard-root, div", "ms": 6000},
            {"type": "scroll_top"},
            {"type": "highlight", "text": "Rapport", "exact": True, "closest": "button", "ms": 3500},
        ],
        "narration": (
            "Passons en consultation. Le médecin retrouve directement les constantes prises au triage. Il "
            "note les symptômes, l'examen clinique et son diagnostic, puis rédige l'ordonnance à partir de "
            "la liste des médicaments réellement disponibles en stock, ce qui évite d'envoyer le patient "
            "chercher ailleurs un produit que vous avez. S'il a besoin d'analyses ou d'une échographie, il "
            "les demande depuis la consultation : la demande part au laboratoire ou à l'imagerie, et la "
            "facture se prépare automatiquement. L'ordonnance s'imprime proprement, avec l'en-tête de votre "
            "centre."
        ),
    },
    {
        "id": "06", "title": "Laboratoire : de la demande au compte rendu", "duration": 48,
        "icon": "/icon/laboratory.svg",
        "routes": ["/healthcare/laboratory", "/healthcare/laboratory/:id", "/healthcare/laboratory/audit-log"],
        "actions": [
            {"type": "nav", "text": "Laboratoire", "route": "/healthcare/laboratory"},
            {"type": "highlight", "text": "En attente prélèvement", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 1800},
            {"type": "highlight", "text": "Résultats à traiter", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 1800},
            {"type": "open", "route": "/healthcare/laboratory/{ids.lab}"},
            {"type": "highlight", "text": "En attente", "exact": True, "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3000},
            {"type": "click", "text": "Documents", "exact": True, "closest": "button", "ms": 1200},
            {"type": "highlight", "text": "Étiquettes des tubes", "scope": "any", "closest": "li, [role=menuitem]", "ms": 2600},
            {"type": "press", "key": "Escape", "ms": 400},
            {"type": "scroll", "to": "NUMÉRATION FORMULE SANGUINE (NFS)", "ms": 800},
            {"type": "highlight", "text": "GLOBULES ROUGES", "closest": "tr, div", "ms": 2500},
            {"type": "highlight", "text": "HCT", "exact": True, "closest": "tr", "ms": 3000},
            {"type": "highlight", "text": "Plage réf.", "exact": True, "nth": 1, "closest": "th, td", "ms": 2200},
            {"type": "scroll_top"},
            {"type": "highlight", "text": "Valider", "exact": True, "closest": "button", "ms": 3000},
            {"type": "goto", "route": "/healthcare/laboratory/audit-log"},
            {"type": "highlight", "text": "Modifications", "exact": True, "closest": "th", "ms": 4000},
        ],
        "narration": (
            "Au laboratoire, chaque demande suit un circuit clair : la demande, le prélèvement, l'analyse, "
            "la validation, puis la remise du résultat. Le tableau de bord montre ce qui attend à chaque "
            "étape. Le technicien imprime les étiquettes des tubes pour éviter toute erreur "
            "d'identification, puis saisit les résultats paramètre par paramètre, par exemple pour une "
            "numération formule sanguine, avec les valeurs de référence à côté de chaque ligne. Les valeurs "
            "anormales ressortent immédiatement. La biologiste valide ensuite chaque résultat, et le compte "
            "rendu en PDF, à l'en-tête du centre, est prêt à être remis au patient ou transmis au médecin "
            "prescripteur. Chaque modification est conservée dans le journal du laboratoire."
        ),
    },
    {
        "id": "07", "title": "Laboratoire : catalogue, sous-traitance et contrôle qualité", "duration": 30,
        "icon": "/icon/laboratory.svg",
        "routes": ["/healthcare/laboratory/catalog", "/healthcare/laboratory/prescribers", "/healthcare/laboratory/subcontractors", "/healthcare/laboratory/opened-reagents"],
        "actions": [
            {"type": "goto", "route": "/healthcare/laboratory/catalog"},
            {"type": "highlight", "text": "Prix (XAF)", "closest": "th", "ms": 4000},
            {"type": "goto", "route": "/healthcare/laboratory/prescribers"},
            {"type": "highlight", "text": "Taux (%)", "closest": "th", "ms": 4000},
            {"type": "goto", "route": "/healthcare/laboratory/subcontractors"},
            {"type": "highlight", "text": "Tarifs", "exact": True, "closest": ".MuiCard-root, .MuiPaper-root", "ms": 4500},
            {"type": "goto", "route": "/healthcare/laboratory/opened-reagents"},
            {"type": "highlight", "text": "À utiliser avant", "closest": "th", "ms": 3000},
            {"type": "highlight", "text": "contrôle qualité non conforme", "closest": ".MuiAlert-root, div", "ms": 3500},
        ],
        "narration": (
            "Vous gérez votre catalogue d'examens, vos bilans et vos tarifs, y compris des prix particuliers "
            "pour certains prescripteurs. Les examens que vous ne réalisez pas sur place partent chez un "
            "laboratoire partenaire : Procura Santé suit l'envoi, le prix d'achat, et le retour du résultat "
            "dans le dossier du patient. Enfin, le suivi des réactifs ouverts et de leurs lots vous aide à "
            "tenir votre contrôle qualité."
        ),
    },
    {
        "id": "08", "title": "Imagerie", "duration": 27,
        "icon": "/icon/imaging.svg",
        "routes": ["/healthcare/imaging", "/healthcare/imaging/:id"],
        "actions": [
            {"type": "nav", "text": "Imagerie", "route": "/healthcare/imaging"},
            {"type": "highlight", "text": "partage des honoraires", "ms": 3500},
            {"type": "open", "text": "{label.imaging}", "route": "/healthcare/imaging/{ids.imaging}"},
            {"type": "highlight", "text": "Prescripteur :", "ms": 3000},
            {"type": "highlight", "text": "Compte rendu", "exact": True, "closest": ".MuiFormControl-root, div", "ms": 4500},
            {"type": "highlight", "text": "Imprimer le rapport", "closest": "button", "ms": 3500},
            {"type": "scroll", "y": 450, "ms": 2000},
        ],
        "narration": (
            "Pour l'imagerie, échographie ou radiographie, la demande arrive du médecin avec le contexte "
            "clinique. Le compte rendu se rédige directement dans le dossier et s'imprime pour le patient. "
            "Et la répartition des honoraires entre le centre et le praticien est calculée pour vous, examen "
            "par examen, sans tableur à côté. Les examens sous-traités sont suivis de la même manière."
        ),
    },
    {
        "id": "09", "title": "Pro-pharmacie : stock, lots et péremptions", "duration": 35,
        "icon": "/icon/product.png",
        "routes": ["/products", "/products/:id/batches", "/products/reception", "/products/inventory"],
        "actions": [
            {"type": "nav", "text": "Stock et lots", "route": "/products"},
            {"type": "highlight", "text": "Stock bas", "exact": True, "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3000},
            {"type": "highlight", "text": "Expire < 30j", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3000},
            {"type": "open", "text": "{label.product}", "route": "/products/{ids.product}/batches"},
            {"type": "highlight", "text": "Péremption", "exact": True, "closest": "th", "ms": 3500},
            {"type": "highlight", "text": "Jours restants", "closest": "th", "ms": 3000},
            {"type": "goto", "route": "/products/reception"},
            {"type": "highlight", "text": "N° de lot", "exact": True, "closest": "th", "ms": 3500},
            {"type": "goto", "route": "/products/inventory"},
            {"type": "highlight", "text": "Écart", "exact": True, "closest": "th", "ms": 3500},
        ],
        "narration": (
            "Votre pharmacie devient une véritable pro-pharmacie. Chaque médicament est suivi par lot, avec "
            "sa date de péremption. Les produits en stock bas et les lots qui vont bientôt expirer sont "
            "signalés à temps, avant la rupture ou la perte. La réception d'une livraison se fait à l'écran, "
            "lot par lot, tout comme l'inventaire. Chaque entrée et chaque sortie sont tracées : vous savez "
            "à tout moment ce que vous avez, où cela se trouve, et ce que cela vaut."
        ),
    },
    {
        "id": "10", "title": "Pro-pharmacie : dispensation et vente au comptoir", "duration": 31,
        "icon": "/icon/dispensing.svg",
        "routes": ["/healthcare/pharmacy/dispensing", "/healthcare/pharmacy/dispensing/:id", "/healthcare/pharmacy/dispense/new"],
        "actions": [
            {"type": "nav", "text": "Dispensation", "route": "/healthcare/pharmacy/dispensing"},
            {"type": "highlight", "text": "Client comptoir", "closest": "tr", "ms": 3500},
            {"type": "open", "text": "{label.dispensing}", "route": "/healthcare/pharmacy/dispensing/{ids.dispensing}"},
            {"type": "highlight", "text": "Médicaments dispensés", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 5000},
            {"type": "highlight", "text": "Voir la facture", "closest": "button, a", "ms": 2500},
            {"type": "goto", "route": "/healthcare/pharmacy/dispense/new"},
            {"type": "highlight", "text": "Laisser vide pour une vente directe", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 4000},
            {"type": "highlight", "text": "Lot / Péremption", "closest": "th", "ms": 3500},
        ],
        "narration": (
            "Au comptoir, le pharmacien délivre l'ordonnance prescrite par le médecin, ou fait une vente "
            "directe à un patient de passage. Le stock sort automatiquement, en commençant par les lots qui "
            "expirent le plus tôt, et la facture est créée au même moment. Résultat : la caisse et le stock "
            "restent d'accord, et les écarts de fin de mois disparaissent. Chaque dispensation reste "
            "consultable, avec ses lots et son montant."
        ),
    },
    {
        "id": "11", "title": "Maternité et vaccination", "duration": 36,
        "icon": "/icon/maternity.svg",
        "routes": ["/healthcare/maternity", "/healthcare/maternity/:id", "/healthcare/vaccination/catalog"],
        "actions": [
            {"type": "nav", "text": "Maternité", "route": "/healthcare/maternity"},
            {"type": "open", "text": "{label.maternity}", "route": "/healthcare/maternity/{ids.maternity}"},
            {"type": "highlight", "text": "Suivi prénatal (CPN)", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 4500},
            {"type": "highlight", "text": "Accouchement", "exact": True, "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3500},
            {"type": "highlight", "text": "Nouveau-né(s)", "closest": "div", "ms": 3500},
            {"type": "highlight", "text": "Suivi post-natal", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3500},
            {"type": "nav", "text": "Vaccination", "route": "/healthcare/vaccination/catalog"},
            {"type": "highlight", "text": "Population", "exact": True, "closest": "th", "ms": 3000},
            {"type": "highlight", "text": "Pentavalent", "closest": "tr", "ms": 3500},
        ],
        "narration": (
            "La maternité suit chaque grossesse, du début à la fin : les consultations prénatales, "
            "l'accouchement, le suivi post-natal, et le nouveau-né, avec son poids de naissance et ses "
            "premiers vaccins. Côté vaccination, le catalogue définit chaque vaccin et le calendrier de ses "
            "rappels. Les doses à venir remontent ensuite dans le suivi des patients, pour que les mamans "
            "soient prévenues et que personne n'oublie son rappel. Vous savez quelles futures mamans doivent "
            "revenir pour leur prochaine consultation."
        ),
    },
    {
        "id": "12", "title": "Hospitalisation et documents médicaux", "duration": 30,
        "icon": "/icon/hospitalization.svg",
        "routes": ["/healthcare/hospitalizations", "/healthcare/medical-documents", "/healthcare/medical-documents/new"],
        "actions": [
            {"type": "nav", "text": "Hospitalisations", "route": "/healthcare/hospitalizations"},
            {"type": "highlight", "text": "Lit", "exact": True, "closest": "th", "ms": 3000},
            {"type": "highlight", "text": "Admis", "exact": True, "nth": 1, "closest": "tr", "ms": 3500},
            {"type": "nav", "text": "Documents médicaux", "route": "/healthcare/medical-documents"},
            {"type": "highlight", "text": "Référence & contre-référence", "nth": 0, "ms": 2000},
            {"type": "highlight", "text": "Repos médical", "nth": 0, "ms": 1800},
            {"type": "highlight", "text": "Soins infirmiers", "nth": 0, "ms": 1800},
            {"type": "goto", "route": "/healthcare/medical-documents/new"},
            {"type": "click", "selector": "main [role=combobox]", "ms": 5000},
            {"type": "press", "key": "Escape", "ms": 600},
        ],
        "narration": (
            "Les hospitalisations sont suivies de l'admission jusqu'à la sortie, avec le lit, le motif, le "
            "traitement et le résumé de sortie. Et les documents médicaux sont prêts en un clic : fiche de "
            "référence et de contre-référence, fiche de repos médical, fiche de soins infirmiers. Ils se "
            "remplissent à partir du dossier du patient et s'impriment avec l'en-tête du centre. Le patient "
            "repart avec un document clair et propre."
        ),
    },
    {
        "id": "13", "title": "Facturation, paiements et carte privilège", "duration": 33,
        "icon": "/icon/bill.png",
        "routes": ["/invoices", "/invoices/:id"],
        "actions": [
            {"type": "nav", "text": "Facturation", "route": "/invoices"},
            {"type": "highlight", "text": "Cash", "exact": True, "closest": ".MuiPaper-root, .MuiCard-root, div", "ms": 2000},
            {"type": "highlight", "text": "Mobile Money", "exact": True, "closest": ".MuiPaper-root, .MuiCard-root, div", "ms": 2500},
            {"type": "highlight", "text": "Factures impayées", "ms": 2500},
            {"type": "open", "route": "/invoices/{ids.invoice}"},
            {"type": "highlight", "text": "Articles facturés", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3000},
            {"type": "highlight", "text": "Carte Privilège utilisée", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 4500},
            {"type": "highlight", "text": "Informations de paiement", "closest": ".MuiPaper-root, .MuiCard-root", "ms": 3000},
        ],
        "narration": (
            "Consultations, analyses, imagerie et médicaments arrivent tous sur la facture du patient. Vous "
            "encaissez en espèces ou par mobile money, en une ou plusieurs fois, et le reste à payer est "
            "toujours à jour. Pour vos patients fidèles, la carte privilège applique automatiquement leurs "
            "remises, et chaque utilisation est enregistrée. Fini les oublis de facturation : ce qui a été "
            "fait est facturé. Les soldes restant dus sont visibles patient par patient."
        ),
    },
    {
        "id": "14", "title": "Suivi patients : faire revenir vos patients", "duration": 53,
        "icon": "/icon/patient-followup.svg",
        "routes": ["/crm", "/crm?onglet=patients", "/crm?onglet=relances", "/crm?onglet=stats"],
        "actions": [
            {"type": "nav", "text": "Suivi patients", "route": "/crm"},
            {"type": "highlight", "text": "À faire aujourd'hui", "exact": True, "closest": "button, [role=tab]", "ms": 2000},
            {"type": "highlight", "text": "À relancer maintenant", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3000},
            {"type": "click", "text": "Prévention et attentions", "ms": 2500},
            {"type": "click", "text": "Fiches à compléter", "ms": 2000},
            {"type": "click", "text": "À relancer", "exact": True, "ms": 1200},
            {"type": "click", "selector": "main button[aria-label=WhatsApp]", "ms": 1500},
            {"type": "highlight", "text": "Aperçu", "scope": "dialog", "closest": ".MuiPaper-root", "ms": 2800},
            {"type": "press", "key": "Escape", "ms": 500},
            {"type": "click", "text": "Patients", "exact": True, "closest": "button, [role=tab]", "ms": 4000},
            {"type": "click", "text": "Relances et campagnes", "closest": "button, [role=tab]", "ms": 2000},
            {"type": "highlight", "text": "Rentabilité", "exact": True, "closest": "th", "ms": 3000},
            {"type": "click", "text": "Statistiques", "exact": True, "closest": "button, [role=tab]", "ms": 3000},
            {"type": "click", "text": "Équipe et caisse", "ms": 3500},
            {"type": "click", "text": "Provenance et fidélité", "ms": 3000},
        ],
        "narration": (
            "Soigner, c'est aussi assurer le suivi. Le module Suivi patients vous aide à faire revenir vos "
            "patients au bon moment. Chaque matin, l'onglet « À faire aujourd'hui » vous donne trois listes "
            "simples : les patients à relancer, la prévention, avec les vaccins dus et les anniversaires de "
            "la semaine, et les fiches à compléter. Un clic prépare le message WhatsApp, et la relance est "
            "notée. L'onglet Patients regroupe toute votre patientèle, avec la recherche, les filtres et le "
            "parcours de chacun. Relances et campagnes présente vos actions de terrain, comme un dépistage "
            "ou une campagne dans un quartier, et ce qu'elles rapportent. Enfin, les statistiques montrent "
            "la vue d'ensemble, le travail de l'équipe et la caisse, et d'où viennent vos nouveaux patients."
        ),
    },
    {
        "id": "15", "title": "Analyses et comptabilité", "duration": 36,
        "icon": "/icon/analysis.png",
        "routes": ["/healthcare/analytics/revenue", "/healthcare/analytics/exam-types", "/healthcare/analytics/prescribers", "/inventory/analytics"],
        "actions": [
            {"type": "goto", "route": "/healthcare/analytics/revenue"},
            {"type": "highlight", "text": "Chiffre d'affaires total", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3500},
            {"type": "scroll", "y": 380, "ms": 3500},
            {"type": "goto", "route": "/healthcare/analytics/exam-types"},
            {"type": "wait", "ms": 4500},
            {"type": "goto", "route": "/healthcare/analytics/prescribers"},
            {"type": "highlight", "text": "Commissions à payer", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3500},
            {"type": "highlight", "text": "Détail par prescripteur", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 2500},
            {"type": "goto", "route": "/inventory/analytics"},
            {"type": "highlight", "text": "Marge potentielle", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3500},
            {"type": "highlight", "text": "Repartition par categorie", "closest": ".MuiCard-root, .MuiPaper-root", "ms": 3500},
        ],
        "narration": (
            "Pour piloter le centre, les analyses présentent le chiffre d'affaires par service et par "
            "période, les examens les plus demandés, l'activité de chaque prescripteur, ainsi que la "
            "rotation et la valeur du stock. Vous voyez ce qui marche et ce qui coûte. Et la comptabilité se "
            "remplit toute seule : chaque facture et chaque paiement génèrent leurs écritures, jusqu'à la "
            "balance, au compte de résultat et au bilan. Ces chiffres vous aident à décider : quel service "
            "développer, quel produit commander, quel partenaire remercier."
        ),
    },
    {
        "id": "16", "title": "L'assistant IA", "duration": 21,
        "icon": "/icon/ai-assistant.png",
        "routes": ["/ai-chat"],
        "actions": [
            {"type": "goto", "route": "/ai-chat"},
            {"type": "highlight", "text": "Importer un document", "closest": "button", "ms": 3000},
            {"type": "type", "selector": "main textarea, main input[type=text]", "value": "Quels produits sont en stock bas cette semaine ?", "delay": 60, "ms": 2500},
            {"type": "highlight", "selector": "main textarea, main input[type=text]", "closest": ".MuiPaper-root, form, div", "ms": 5000},
        ],
        "narration": (
            "Un assistant intelligent répond à vos questions en français : vos chiffres du mois, les "
            "produits en stock bas, un rapport à générer, ou un document scanné à importer. Il vous fait "
            "gagner de précieuses minutes chaque jour. Il s'appuie uniquement sur les données de votre "
            "centre."
        ),
    },
    {
        "id": "17", "title": "Sur mobile, hors ligne et en sécurité", "duration": 31,
        "icon": "/icon/user.png",
        "routes": ["/settings/users", "/healthcare/laboratory/audit-log", "/healthcare/visits (mobile)", "/crm (mobile)"],
        "actions": [
            {"type": "goto", "route": "/settings/users"},
            {"type": "highlight", "text": "Rôle", "exact": True, "closest": "th", "ms": 3500},
            {"type": "goto", "route": "/healthcare/laboratory/audit-log"},
            {"type": "highlight", "text": "Utilisateur", "exact": True, "closest": "th", "ms": 2500},
            {"type": "phone", "route": "/healthcare/visits", "title": "Sur téléphone et tablette", "points": [
                {"text": "S'installe comme une application"},
                {"text": "Continue de fonctionner sans connexion"},
                {"text": "Envoie les saisies dès que le réseau revient"},
            ], "ms": 4500},
            {"type": "phone_scroll", "y": 420, "ms": 3000},
            {"type": "phone", "route": "/crm", "ms": 5000},
            {"type": "phone_hide", "always": True},
        ],
        "narration": (
            "Côté sécurité, chaque utilisateur a son propre compte et son rôle, médecin, infirmière, "
            "laboratoire, pharmacie, accueil ou caisse, avec les droits qui vont avec. Les actions sensibles "
            "sont tracées. Et Procura Santé fonctionne aussi sur téléphone et sur tablette : il s'installe "
            "comme une application, et continue de travailler pendant une coupure de connexion. Les données "
            "saisies hors ligne sont envoyées dès que le réseau revient, sans rien perdre ni ressaisir."
        ),
    },
    {
        "id": "18", "title": "Conclusion", "duration": 20,
        "lower_third": False,
        "routes": ["/dashboard"],
        "actions": [
            {"type": "goto", "route": "/dashboard"},
            {"type": "wait", "ms": 2500},
            {"type": "title_card", "variant": "outro", "navy": True, "mascot": "Procura_happy", "title": "Demandez votre démonstration", "subtitle": "De l'accueil au suivi des patients, Procura Santé fait gagner du temps à toute votre équipe.", "contact": ["contact@procura-sante.example", "+237 6XX XX XX XX", "www.procura-sante.example"], "foot": "Données de démonstration fictives", "ms": 17000, "keep": True},
        ],
        "narration": (
            "De l'accueil au suivi des patients, Procura Santé vous fait gagner du temps, sécurise vos "
            "recettes et améliore la prise en charge de vos patients. Contactez-nous dès aujourd'hui pour "
            "une démonstration dans votre centre. Votre équipe sera prête en quelques jours."
        ),
    },
]


def words(text):
    return len(re.findall(r"[\wÀ-ÿ'’-]+", text))


def build():
    start = 0
    out, warnings = [], []
    for s in SCENES:
        n = words(s["narration"])
        est = round(n / WPS, 1)
        if est > s["duration"] - 1 or est < 0.85 * s["duration"]:
            warnings.append(f"scène {s['id']} : {n} mots, environ {est} s pour {s['duration']} s prévues")
        out.append({
            "id": s["id"], "title": s["title"], "start": start, "duration": s["duration"],
            "icon": s.get("icon"), "lower_third": s.get("lower_third", True),
            "routes": s["routes"], "actions": s["actions"], "narration": s["narration"],
            "words": n, "estimated_speech_seconds": est, "voice_file": f"voix/scene_{s['id']}.mp3",
        })
        start += s["duration"]
    doc = {
        "title": "Procura Santé : démonstration produit",
        "base_url": "http://127.0.0.1:3001",
        "viewport": VIEWPORT, "device_scale_factor": DSF, "video_size": VIDEO, "words_per_second": WPS,
        "login": {"email": "demo@procura-sante.example", "password": "Demo-Sante-2026!"},
        "total_duration": start, "scenes": out,
    }
    (DEMO / "scenes.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_markdown(doc)
    return doc, warnings


def fmt(sec):
    return f"{sec // 60}:{sec % 60:02d}"


def target(a):
    return a.get("text", a.get("selector", ""))


def describe(a):
    t = a["type"]
    ms = f" ({a['ms'] / 1000:g} s)".replace(".", ",") if a.get("ms") else ""
    if t == "goto":
        return f"Ouvrir `{a['route']}`"
    if t == "nav":
        return f"Menu latéral : « {a['text']} » (`{a['route']}`)"
    if t == "open":
        return f"Ouvrir la fiche `{a['route']}`" + (f", depuis la ligne « {a['text']} »" if a.get("text") else "")
    if t == "wait":
        return f"Laisser à l'écran {a['ms'] / 1000:g} s"
    if t == "click":
        return f"Cliquer sur « {target(a)} »{ms}"
    if t == "hover":
        return f"Survoler « {target(a)} »"
    if t == "highlight":
        return f"Mettre en évidence « {target(a)} »{ms}"
    if t == "scroll":
        return f"Défiler jusqu'à « {a['to']} »" if "to" in a else f"Défiler de {a['y']} px"
    if t == "scroll_top":
        return "Remonter en haut de la page"
    if t == "type":
        return f"Saisir « {a['value']} »"
    if t == "title_card":
        extra = "".join(f" / {l['text']}" for l in a.get("lines", []))
        return f"Carton ({a.get('variant', 'intro')}) : « {a['title']} »{extra}{ms}"
    if t == "login":
        return f"Se connecter avec `{a['email']}` (saisie filmée)"
    if t == "press":
        return f"Touche {a['key']}"
    if t == "phone":
        return f"Téléphone 390 x 844 : `{a['route']}`{ms}"
    if t == "phone_scroll":
        return "Défiler dans le téléphone"
    if t == "phone_hide":
        return "Retour à la vue bureau"
    return t


def write_markdown(doc):
    L = [
        "# Procura Santé : script de la vidéo de démonstration",
        "",
        "> Fichier généré par `demo/tools/build_scenes.py` : modifiez le script Python, pas ce fichier.",
        "",
        f"Durée totale : **{doc['total_duration']} s ({fmt(doc['total_duration'])})**, "
        f"{len(doc['scenes'])} scènes. Rythme visé : {str(WPS).replace('.', ',')} mots par seconde (voix française ElevenLabs).",
        "Public : cliniques, médecins, gestionnaires de centres de santé (Afrique francophone, FCFA). "
        "Ton : chaleureux et professionnel, en vouvoyant. Données 100 % fictives (Centre Médical Les Palmiers, Douala).",
        "",
        "| # | Scène | Début | Durée | Mots |",
        "|---|---|---|---|---|",
    ]
    for s in doc["scenes"]:
        L.append(f"| {s['id']} | {s['title']} | {fmt(s['start'])} | {s['duration']} s | {s['words']} |")
    L.append("")
    for s in doc["scenes"]:
        L += [
            f"## Scène {s['id']} : {s['title']}",
            "",
            f"- Début : {fmt(s['start'])}, durée : {s['duration']} s ({s['words']} mots, environ {str(s['estimated_speech_seconds']).replace('.', ',')} s de voix)",
            f"- Routes : {', '.join('`' + r + '`' for r in s['routes'])}",
            f"- Fichier voix : `demo/{s['voice_file']}`",
            "",
            "**Voix off**",
            "",
            "> " + s["narration"],
            "",
            "**À l'écran**",
            "",
        ]
        L += [f"{i}. {describe(a)}" for i, a in enumerate(s["actions"], 1)]
        L.append("")
    (DEMO / "narration.md").write_text("\n".join(L), encoding="utf-8")


if __name__ == "__main__":
    doc, warnings = build()
    print(f"{len(doc['scenes'])} scènes, {doc['total_duration']} s")
    for s in doc["scenes"]:
        print(f"  {s['id']} {s['duration']:>3} s  {s['words']:>3} mots  ~{s['estimated_speech_seconds']:>5} s  {s['title']}")
    for w in warnings:
        print("ATTENTION", w)
