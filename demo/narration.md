# Procura Santé : script de la vidéo de démonstration

> Fichier généré par `demo/tools/build_scenes.py` : modifiez le script Python, pas ce fichier.

Durée totale : **616 s (10:16)**, 18 scènes. Rythme visé : 2,4 mots par seconde (voix française ElevenLabs).
Public : cliniques, médecins, gestionnaires de centres de santé (Afrique francophone, FCFA). Ton : chaleureux et professionnel, en vouvoyant. Données 100 % fictives (Centre Médical Les Palmiers, Douala).

| # | Scène | Début | Durée | Mots |
|---|---|---|---|---|
| 01 | Introduction : le quotidien d'un centre de santé | 0:00 | 30 s | 68 |
| 02 | Tableau de bord et navigation | 0:30 | 38 s | 87 |
| 03 | Accueil et file d'attente | 1:08 | 35 s | 74 |
| 04 | Le dossier patient unique | 1:43 | 37 s | 82 |
| 05 | La consultation | 2:20 | 40 s | 85 |
| 06 | Laboratoire : de la demande au compte rendu | 3:00 | 48 s | 109 |
| 07 | Laboratoire : catalogue, sous-traitance et contrôle qualité | 3:48 | 30 s | 66 |
| 08 | Imagerie | 4:18 | 27 s | 59 |
| 09 | Pharmacie : stock, lots et péremptions | 4:45 | 35 s | 79 |
| 10 | Pharmacie : ordonnances et vente au comptoir | 5:20 | 31 s | 72 |
| 11 | Maternité et vaccination | 5:51 | 36 s | 75 |
| 12 | Hospitalisation et documents médicaux | 6:27 | 30 s | 68 |
| 13 | Facturation, caisse et soldes patients | 6:57 | 38 s | 78 |
| 14 | Suivi patients : faire revenir vos patients | 7:35 | 53 s | 120 |
| 15 | Analyses et comptabilité | 8:28 | 36 s | 82 |
| 16 | L'assistant IA | 9:04 | 21 s | 46 |
| 17 | Sur mobile, hors ligne et en sécurité | 9:25 | 31 s | 70 |
| 18 | Conclusion | 9:56 | 20 s | 41 |

## Scène 01 : Introduction : le quotidien d'un centre de santé

- Début : 0:00, durée : 30 s (68 mots, environ 28,3 s de voix)
- Routes : `/login`, `/dashboard`
- Fichier voix : `demo/voix/scene_01.mp3`

**Voix off**

> Dans beaucoup de centres de santé, une journée ressemble encore à ceci : des registres papier, des patients qui attendent sans savoir quand ils passeront, des résultats d'analyses difficiles à retrouver, et une caisse qui ne correspond jamais tout à fait au stock. Procura Santé réunit tout cela dans un seul outil, pensé pour les cliniques d'Afrique francophone. Suivons ensemble une journée au Centre Médical Les Palmiers, à Douala.

**À l'écran**

1. Carton (problem) : « Le quotidien d'un centre de santé » / Des registres papier, des fiches qui se perdent / Des patients qui attendent sans savoir quand ils passeront / Des résultats d'analyses difficiles à retrouver / Une caisse qui ne correspond jamais tout à fait au stock (10,5 s)
2. Carton (intro) : « Tout votre centre de santé, dans un seul outil » (6,5 s)
3. Se connecter avec `demo@procura-sante.example` (saisie filmée)
4. Laisser à l'écran 1.5 s

## Scène 02 : Tableau de bord et navigation

- Début : 0:30, durée : 38 s (87 mots, environ 36,2 s de voix)
- Routes : `/dashboard`
- Fichier voix : `demo/voix/scene_02.mp3`

**Voix off**

> Dès la connexion, le tableau de bord vous donne l'essentiel de la journée : le nombre de patients reçus, le chiffre d'affaires en francs CFA, les examens en cours et les alertes de stock. À gauche, le menu suit le parcours du patient : l'accueil, la clinique, le laboratoire, la pharmacie et le stock, la facturation, le suivi des patients, puis le pilotage. Chaque membre de l'équipe ne voit que les modules dont il a besoin, rien de plus. Tout est en français, et les montants sont en FCFA.

**À l'écran**

1. Laisser à l'écran 1.5 s
2. Mettre en évidence « Activité de la période » (2,5 s)
3. Mettre en évidence « Patients uniques » (2,8 s)
4. Mettre en évidence « Chiffre d'affaires » (3 s)
5. Mettre en évidence « CA Consultations » (1,3 s)
6. Mettre en évidence « CA Pharmacie » (1,2 s)
7. Survoler « Accueil et file d'attente »
8. Survoler « Consultations »
9. Survoler « Laboratoire »
10. Survoler « Dispensation »
11. Survoler « Facturation »
12. Survoler « Suivi patients »
13. Survoler « Analyses »
14. Cliquer sur « Stock & Alertes » (3,5 s)
15. Cliquer sur « Laboratoire » (2,5 s)

## Scène 03 : Accueil et file d'attente

- Début : 1:08, durée : 35 s (74 mots, environ 30,8 s de voix)
- Routes : `/healthcare/visits`, `/healthcare/visits/new`
- Fichier voix : `demo/voix/scene_03.mp3`

**Voix off**

> Commençons par l'accueil. L'arrivée d'un patient s'enregistre en quelques secondes, avec le motif de sa visite et sa priorité. La file d'attente affiche les urgences d'abord, puis les patients par ordre d'arrivée, avec l'étape où chacun se trouve et un seul bouton pour l'étape suivante. L'infirmière saisit les constantes au triage : le poids, la température, la tension. Le patient passe alors en attente du médecin. Toute l'équipe sait qui attend, où, et depuis quand.

**À l'écran**

1. Menu latéral : « Accueil et file d'attente » (`/healthcare/visits`)
2. Mettre en évidence « Nouvelle visite » (1,2 s)
3. Ouvrir `/healthcare/visits/new`
4. Saisir « MANGA »
5. Touche Escape
6. Mettre en évidence « Motif de venue » (1,3 s)
7. Mettre en évidence « Urgence vitale » (1,5 s)
8. Ouvrir `/healthcare/visits`
9. Mettre en évidence « Urgences d'abord, puis par ordre d'arrivée » (2,6 s)
10. Mettre en évidence « Étape » (1,3 s)
11. Cliquer sur « Constantes » (0,7 s)
12. Saisir « 64 »
13. Saisir « 38.6 »
14. Saisir « 125 »
15. Saisir « 80 »
16. Cliquer sur « Enregistrer et envoyer au médecin » (1,2 s)
17. Mettre en évidence « Constantes enregistrées » (2,4 s)

## Scène 04 : Le dossier patient unique

- Début : 1:43, durée : 37 s (82 mots, environ 34,2 s de voix)
- Routes : `/healthcare/patients`, `/healthcare/patients/:id`
- Fichier voix : `demo/voix/scene_04.mp3`

**Voix off**

> Chaque patient possède un dossier unique, que vous retrouvez par son nom, son numéro de téléphone ou son numéro de dossier. Vous y voyez son identité, ses antécédents et ses allergies, l'historique de ses visites, ses consultations, ses examens de laboratoire et d'imagerie, ses ordonnances et ses factures. Finies les fiches cartonnées perdues ou illisibles : le médecin dispose de tout l'historique au moment de la consultation, et l'accueil retrouve un patient en un instant, même s'il n'est pas venu depuis des mois.

**À l'écran**

1. Menu latéral : « Patients » (`/healthcare/patients`)
2. Saisir « BEKONO »
3. Ouvrir la fiche `/healthcare/patients/{ids.patient}`, depuis la ligne « {label.patient} »
4. Mettre en évidence « PAT- » (3 s)
5. Mettre en évidence « Aucune allergie connue » (2 s)
6. Mettre en évidence « Parcours : » (2,8 s)
7. Défiler de 520 px
8. Mettre en évidence « Derniers paramètres vitaux » (2,5 s)
9. Mettre en évidence « Ordonnances récentes » (3,2 s)
10. Cliquer sur « Chronologie » (2,5 s)
11. Cliquer sur « Examens labo » (3,5 s)
12. Remonter en haut de la page

## Scène 05 : La consultation

- Début : 2:20, durée : 40 s (85 mots, environ 35,4 s de voix)
- Routes : `/healthcare/consultations`, `/healthcare/consultations/:id`
- Fichier voix : `demo/voix/scene_05.mp3`

**Voix off**

> Passons en consultation. Dans la salle d'attente, le médecin prend en charge le patient suivant et retrouve directement les constantes prises au triage. Il note les symptômes, l'examen clinique et son diagnostic, puis rédige l'ordonnance à partir des médicaments réellement disponibles en stock. S'il prescrit des analyses ou une échographie, il lui suffit de terminer la consultation : les demandes partent au laboratoire ou à l'imagerie, et le patient est orienté vers le labo, la pharmacie ou la caisse. L'ordonnance s'imprime avec l'en-tête de votre centre.

**À l'écran**

1. Menu latéral : « Consultations » (`/healthcare/consultations`)
2. Mettre en évidence « Salle d'attente » (3 s)
3. Mettre en évidence « Prendre en charge » (2,2 s)
4. Ouvrir la fiche `/healthcare/consultations/{ids.consultation}`
5. Mettre en évidence « TA: » (3,5 s)
6. Mettre en évidence « Examen physique » (3 s)
7. Mettre en évidence « Diagnostic » (3,5 s)
8. Défiler jusqu'à « Ordonnance »
9. Mettre en évidence « Ordonnance N° » (5,5 s)
10. Remonter en haut de la page
11. Mettre en évidence « Rapport » (3 s)

## Scène 06 : Laboratoire : de la demande au compte rendu

- Début : 3:00, durée : 48 s (109 mots, environ 45,4 s de voix)
- Routes : `/healthcare/laboratory`, `/healthcare/laboratory/:id`, `/healthcare/laboratory/audit-log`
- Fichier voix : `demo/voix/scene_06.mp3`

**Voix off**

> Au laboratoire, chaque demande suit un circuit clair : la demande, le prélèvement, l'analyse, la validation, puis la remise du résultat. Le tableau de bord montre ce qui attend à chaque étape. Le technicien imprime les étiquettes des tubes pour éviter toute erreur d'identification, puis saisit les résultats paramètre par paramètre, par exemple pour une numération formule sanguine, avec les valeurs de référence à côté de chaque ligne. Les valeurs anormales ressortent immédiatement. La biologiste valide ensuite chaque résultat, et le compte rendu en PDF, à l'en-tête du centre, est prêt à être remis au patient ou transmis au médecin prescripteur. Chaque modification est conservée dans le journal du laboratoire.

**À l'écran**

1. Menu latéral : « Laboratoire » (`/healthcare/laboratory`)
2. Mettre en évidence « En attente prélèvement » (1,8 s)
3. Mettre en évidence « Résultats à traiter » (1,8 s)
4. Ouvrir la fiche `/healthcare/laboratory/{ids.lab}`
5. Mettre en évidence « En attente » (3 s)
6. Cliquer sur « Documents » (1,2 s)
7. Mettre en évidence « Étiquettes des tubes » (2,6 s)
8. Touche Escape
9. Défiler jusqu'à « NUMÉRATION FORMULE SANGUINE (NFS) »
10. Mettre en évidence « GLOBULES ROUGES » (2,5 s)
11. Mettre en évidence « HCT » (3 s)
12. Mettre en évidence « Plage réf. » (2,2 s)
13. Remonter en haut de la page
14. Mettre en évidence « Valider » (3 s)
15. Ouvrir `/healthcare/laboratory/audit-log`
16. Mettre en évidence « Modifications » (4 s)

## Scène 07 : Laboratoire : catalogue, sous-traitance et contrôle qualité

- Début : 3:48, durée : 30 s (66 mots, environ 27,5 s de voix)
- Routes : `/healthcare/laboratory/catalog`, `/healthcare/laboratory/prescribers`, `/healthcare/laboratory/subcontractors`, `/healthcare/laboratory/opened-reagents`
- Fichier voix : `demo/voix/scene_07.mp3`

**Voix off**

> Vous gérez votre catalogue d'examens, vos bilans et vos tarifs, y compris des prix particuliers pour certains prescripteurs. Les examens que vous ne réalisez pas sur place partent chez un laboratoire partenaire : Procura Santé suit l'envoi, le prix d'achat, et le retour du résultat dans le dossier du patient. Enfin, le suivi des réactifs ouverts et de leurs lots vous aide à tenir votre contrôle qualité.

**À l'écran**

1. Ouvrir `/healthcare/laboratory/catalog`
2. Mettre en évidence « Prix (FCFA) » (4 s)
3. Ouvrir `/healthcare/laboratory/prescribers`
4. Mettre en évidence « Taux (%) » (4 s)
5. Ouvrir `/healthcare/laboratory/subcontractors`
6. Mettre en évidence « Tarifs » (4,5 s)
7. Ouvrir `/healthcare/laboratory/opened-reagents`
8. Mettre en évidence « À utiliser avant » (3 s)
9. Mettre en évidence « contrôle qualité non conforme » (3,5 s)

## Scène 08 : Imagerie

- Début : 4:18, durée : 27 s (59 mots, environ 24,6 s de voix)
- Routes : `/healthcare/imaging`, `/healthcare/imaging/:id`
- Fichier voix : `demo/voix/scene_08.mp3`

**Voix off**

> Pour l'imagerie, échographie ou radiographie, la demande arrive du médecin avec le contexte clinique. Le compte rendu se rédige directement dans le dossier et s'imprime pour le patient. Et la répartition des honoraires entre le centre et le praticien est calculée pour vous, examen par examen, sans tableur à côté. Les examens sous-traités sont suivis de la même manière.

**À l'écran**

1. Menu latéral : « Imagerie » (`/healthcare/imaging`)
2. Mettre en évidence « partage des honoraires » (3,5 s)
3. Ouvrir la fiche `/healthcare/imaging/{ids.imaging}`, depuis la ligne « {label.imaging} »
4. Mettre en évidence « Radiographie » (3 s)
5. Mettre en évidence « Compte rendu » (4,5 s)
6. Mettre en évidence « Imprimer le compte rendu » (3 s)
7. Mettre en évidence « Prescrire à nouveau » (2,5 s)

## Scène 09 : Pharmacie : stock, lots et péremptions

- Début : 4:45, durée : 35 s (79 mots, environ 32,9 s de voix)
- Routes : `/products`, `/products/:id/batches`, `/products/reception`, `/products/inventory`
- Fichier voix : `demo/voix/scene_09.mp3`

**Voix off**

> Le stock de la pharmacie est suivi avec précision : médicaments, consommables et réactifs, filtrés par type. Chaque produit est suivi par lot, avec sa date de péremption. Les produits en stock bas et les lots qui vont bientôt expirer sont signalés à temps. La réception d'une livraison se fait lot par lot, tout comme l'inventaire. Chaque entrée et chaque sortie sont tracées : vous savez à tout moment ce que vous avez, dans quel dépôt, et ce que cela vaut.

**À l'écran**

1. Menu latéral : « Stock et lots » (`/products`)
2. Mettre en évidence « Type : » (1,8 s)
3. Cliquer sur « Médicaments » (1,5 s)
4. Mettre en évidence « Stock bas » (2,2 s)
5. Mettre en évidence « Expire < 30j » (2,2 s)
6. Ouvrir la fiche `/products/{ids.product}/batches`, depuis la ligne « {label.product} »
7. Mettre en évidence « Péremption » (3 s)
8. Mettre en évidence « Jours restants » (2,5 s)
9. Ouvrir `/products/reception`
10. Mettre en évidence « N° de lot » (3 s)
11. Ouvrir `/products/inventory`
12. Mettre en évidence « Écart » (3 s)

## Scène 10 : Pharmacie : ordonnances et vente au comptoir

- Début : 5:20, durée : 31 s (72 mots, environ 30,0 s de voix)
- Routes : `/healthcare/pharmacy/dispensing`, `/healthcare/pharmacy/dispense/new?prescription=…`, `/healthcare/pharmacy/dispensing/:id`
- Fichier voix : `demo/voix/scene_10.mp3`

**Voix off**

> Au comptoir, le pharmacien retrouve les ordonnances du jour à délivrer. Un clic, et la dispensation est pré-remplie : le patient, les médicaments, et les lots qui expirent le plus tôt. Il peut aussi faire une vente directe à un client de passage. À la validation, le stock sort automatiquement et la facture part à la caisse. Résultat : la caisse et le stock restent d'accord, et les écarts de fin de mois disparaissent.

**À l'écran**

1. Menu latéral : « Dispensation » (`/healthcare/pharmacy/dispensing`)
2. Mettre en évidence « Ordonnances à délivrer » (3 s)
3. Cliquer sur « Délivrer » (0,3 s)
4. Mettre en évidence « Ordonnance RX- » (2,8 s)
5. Mettre en évidence « Lot / péremption » (2,4 s)
6. Mettre en évidence « Laisser vide pour une vente directe » (2,4 s)
7. Cliquer sur « Valider la dispensation » (0,2 s)
8. Mettre en évidence « La facture est transmise à la caisse » (2,2 s)
9. Mettre en évidence « Médicaments délivrés » (3 s)

## Scène 11 : Maternité et vaccination

- Début : 5:51, durée : 36 s (75 mots, environ 31,2 s de voix)
- Routes : `/healthcare/maternity`, `/healthcare/maternity/:id`, `/healthcare/vaccination`, `/healthcare/vaccination/catalog`
- Fichier voix : `demo/voix/scene_11.mp3`

**Voix off**

> La maternité suit chaque grossesse, du début à la fin : le terme en semaines, les consultations prénatales et la prochaine CPN, l'accouchement, le suivi post-natal, et le nouveau-né, avec son poids de naissance et ses premiers vaccins. Côté vaccination, la page d'accueil liste les rappels en retard ou dus dans la semaine : un clic pour relancer la famille par WhatsApp, un autre pour vacciner. Le catalogue définit chaque vaccin et le calendrier de ses rappels.

**À l'écran**

1. Menu latéral : « Maternité » (`/healthcare/maternity`)
2. Mettre en évidence « Prochaine CPN » (2,6 s)
3. Ouvrir la fiche `/healthcare/maternity/{ids.maternity}`, depuis la ligne « {label.maternity} »
4. Mettre en évidence « Suivi prénatal (CPN) » (3 s)
5. Mettre en évidence « Accouchement » (2,5 s)
6. Mettre en évidence « Nouveau-né(s) » (2,5 s)
7. Menu latéral : « Vaccination » (`/healthcare/vaccination`)
8. Mettre en évidence « Rappels dus » (2,8 s)
9. Mettre en évidence « Relancer » (1,8 s)
10. Mettre en évidence « Vacciner » (1,5 s)
11. Cliquer sur « Catalogue des vaccins » (0,3 s)
12. Mettre en évidence « Pentavalent » (2,8 s)

## Scène 12 : Hospitalisation et documents médicaux

- Début : 6:27, durée : 30 s (68 mots, environ 28,3 s de voix)
- Routes : `/healthcare/hospitalizations`, `/healthcare/hospitalizations/:id`, `/healthcare/medical-documents`
- Fichier voix : `demo/voix/scene_12.mp3`

**Voix off**

> Les hospitalisations sont suivies de l'admission jusqu'à la sortie, avec le lit, le motif et le traitement. Le jour de la sortie, un clic suffit : résumé, ordonnance, consignes et prochain rendez-vous, et le bon de sortie est prêt en PDF. Les documents médicaux sont prêts en un clic : référence et contre-référence, repos médical, soins infirmiers. Ils se remplissent à partir du dossier et s'impriment avec l'en-tête du centre.

**À l'écran**

1. Menu latéral : « Hospitalisations » (`/healthcare/hospitalizations`)
2. Mettre en évidence « Lit » (1,8 s)
3. Ouvrir la fiche `/healthcare/hospitalizations/{ids.hospitalization}`, depuis la ligne « {label.hospitalization} »
4. Mettre en évidence « Séjour » (2,4 s)
5. Cliquer sur « Faire sortir le patient » (0,9 s)
6. Mettre en évidence « Ordonnance de sortie » (3,2 s)
7. Touche Escape
8. Menu latéral : « Documents médicaux » (`/healthcare/medical-documents`)
9. Mettre en évidence « Référence & contre-référence » (1,8 s)
10. Mettre en évidence « Repos médical » (1,6 s)
11. Mettre en évidence « Soins infirmiers » (1,6 s)

## Scène 13 : Facturation, caisse et soldes patients

- Début : 6:57, durée : 38 s (78 mots, environ 32,5 s de voix)
- Routes : `/invoices`, `/invoices?vue=a-encaisser`, `/invoices/:id`, `/clients`
- Fichier voix : `demo/voix/scene_13.mp3`

**Voix off**

> Consultations, analyses, imagerie et médicaments arrivent tous sur la facture du patient. La caisse du jour sépare les espèces et le mobile money. L'onglet « À encaisser » donne le reste à encaisser, les factures les plus anciennes d'abord, et depuis combien de jours chacune attend. Vous encaissez en une ou plusieurs fois ; en mobile money, l'opérateur et le numéro de transaction sont obligatoires, et imprimés sur le reçu. Enfin, les soldes patients montrent qui doit combien, et depuis quand.

**À l'écran**

1. Menu latéral : « Facturation » (`/invoices`)
2. Mettre en évidence « Espèces » (1,6 s)
3. Mettre en évidence « Mobile Money » (1,6 s)
4. Cliquer sur « À encaisser » (0,5 s)
5. Mettre en évidence « Reste à encaisser » (2 s)
6. Mettre en évidence « Impayée depuis » (1,8 s)
7. Ouvrir la fiche `/invoices/{ids.invoice_due}`
8. Cliquer sur « Encaisser » (0,6 s)
9. Cliquer sur « Espèces » (0,3 s)
10. Cliquer sur « Mobile Money » (0,3 s)
11. Saisir « MP261214.0931 »
12. Mettre en évidence « Opérateur » (2,4 s)
13. Touche Escape
14. Menu latéral : « Soldes patients » (`/clients`)
15. Mettre en évidence « Plus ancienne impayée » (2 s)
16. Mettre en évidence « Reste dû » (2 s)

## Scène 14 : Suivi patients : faire revenir vos patients

- Début : 7:35, durée : 53 s (120 mots, environ 50,0 s de voix)
- Routes : `/crm`, `/crm?onglet=patients`, `/crm?onglet=relances`, `/crm?onglet=stats`
- Fichier voix : `demo/voix/scene_14.mp3`

**Voix off**

> Soigner, c'est aussi assurer le suivi. Le module Suivi patients vous aide à faire revenir vos patients au bon moment. Chaque matin, l'onglet « À faire aujourd'hui » vous donne trois listes simples : les patients à relancer, la prévention, avec les vaccins dus et les anniversaires de la semaine, et les fiches à compléter. Un clic prépare le message WhatsApp, et la relance est notée. L'onglet Patients regroupe toute votre patientèle, avec la recherche, les filtres et le parcours de chacun. Relances et campagnes présente vos actions de terrain, comme un dépistage ou une campagne dans un quartier, et ce qu'elles rapportent. Enfin, les statistiques montrent la vue d'ensemble, le travail de l'équipe et la caisse, et d'où viennent vos nouveaux patients.

**À l'écran**

1. Menu latéral : « Suivi patients » (`/crm`)
2. Mettre en évidence « À faire aujourd'hui » (2 s)
3. Mettre en évidence « À relancer maintenant » (3 s)
4. Cliquer sur « Prévention et attentions » (2,5 s)
5. Cliquer sur « Fiches à compléter » (2 s)
6. Cliquer sur « À relancer » (1,2 s)
7. Cliquer sur « main button[aria-label=WhatsApp] » (1,5 s)
8. Mettre en évidence « Aperçu » (2,8 s)
9. Touche Escape
10. Cliquer sur « Patients » (4 s)
11. Cliquer sur « Relances et campagnes » (2 s)
12. Mettre en évidence « Rentabilité » (3 s)
13. Cliquer sur « Statistiques » (3 s)
14. Cliquer sur « Équipe et caisse » (3,5 s)
15. Cliquer sur « Provenance et fidélité » (3 s)

## Scène 15 : Analyses et comptabilité

- Début : 8:28, durée : 36 s (82 mots, environ 34,2 s de voix)
- Routes : `/healthcare/analytics/revenue`, `/healthcare/analytics/prescribers`, `/accounting`, `/accounting/entries`, `/accounting/reports/income-statement`
- Fichier voix : `demo/voix/scene_15.mp3`

**Voix off**

> Pour piloter le centre, les analyses présentent le chiffre d'affaires par service et par période, les examens les plus demandés, l'activité de chaque prescripteur, ainsi que la rotation et la valeur du stock. Vous voyez ce qui marche et ce qui coûte. Et la comptabilité se remplit toute seule : chaque facture et chaque paiement génèrent leurs écritures, jusqu'à la balance, au compte de résultat et au bilan. Ces chiffres vous aident à décider : quel service développer, quel produit commander, quel partenaire remercier.

**À l'écran**

1. Ouvrir `/healthcare/analytics/revenue`
2. Mettre en évidence « Chiffre d'affaires total » (2,8 s)
3. Défiler de 380 px
4. Ouvrir `/healthcare/analytics/prescribers`
5. Mettre en évidence « Commissions à payer » (2,6 s)
6. Menu latéral : « Comptabilité » (`/accounting`)
7. Mettre en évidence « Total des recettes » (2,4 s)
8. Ouvrir `/accounting/entries`
9. Mettre en évidence « Vente — » (2,6 s)
10. Mettre en évidence « Encaissement — » (2,4 s)
11. Mettre en évidence « Source » (1,6 s)
12. Ouvrir `/accounting/reports/income-statement`
13. Laisser à l'écran 2.5 s

## Scène 16 : L'assistant IA

- Début : 9:04, durée : 21 s (46 mots, environ 19,2 s de voix)
- Routes : `/ai-chat`
- Fichier voix : `demo/voix/scene_16.mp3`

**Voix off**

> Un assistant intelligent répond à vos questions en français : vos chiffres du mois, les produits en stock bas, un rapport à générer, ou un document scanné à importer. Il vous fait gagner de précieuses minutes chaque jour. Il s'appuie uniquement sur les données de votre centre.

**À l'écran**

1. Ouvrir `/ai-chat`
2. Mettre en évidence « Importer un document » (2,2 s)
3. Mettre en évidence « Stock pharmacie » (2,2 s)
4. Saisir « Quels produits sont en stock bas cette semaine ? »
5. Mettre en évidence « main textarea, main input[type=text] » (4 s)

## Scène 17 : Sur mobile, hors ligne et en sécurité

- Début : 9:25, durée : 31 s (70 mots, environ 29,2 s de voix)
- Routes : `/settings/users`, `/healthcare/laboratory/audit-log`, `/healthcare/visits (mobile)`, `/invoices/:id (mobile)`
- Fichier voix : `demo/voix/scene_17.mp3`

**Voix off**

> Côté sécurité, chaque utilisateur a son propre compte et son rôle, médecin, infirmière, laboratoire, pharmacie, accueil ou caisse, avec les droits qui vont avec. Les actions sensibles sont tracées. Et Procura Santé fonctionne aussi sur téléphone et sur tablette : il s'installe comme une application, et continue de travailler pendant une coupure de connexion. Les données saisies hors ligne sont envoyées dès que le réseau revient, sans rien perdre ni ressaisir.

**À l'écran**

1. Préparer hors champ l'écran de téléphone `/healthcare/visits`
2. Préparer hors champ l'écran de téléphone `/invoices/{ids.invoice_due}`
3. Ouvrir `/settings/users`
4. Mettre en évidence « Rôle » (3,5 s)
5. Ouvrir `/healthcare/laboratory/audit-log`
6. Mettre en évidence « Utilisateur » (2,5 s)
7. Téléphone 390 x 844 : `/healthcare/visits` (5,5 s)
8. Défiler dans le téléphone
9. Téléphone 390 x 844 : `/invoices/{ids.invoice_due}` (8 s)
10. Retour à la vue bureau

## Scène 18 : Conclusion

- Début : 9:56, durée : 20 s (41 mots, environ 17,1 s de voix)
- Routes : `/dashboard`
- Fichier voix : `demo/voix/scene_18.mp3`

**Voix off**

> De l'accueil au suivi des patients, Procura Santé vous fait gagner du temps, sécurise vos recettes et améliore la prise en charge de vos patients. Contactez-nous dès aujourd'hui pour une démonstration dans votre centre. Votre équipe sera prête en quelques jours.

**À l'écran**

1. Ouvrir `/dashboard`
2. Laisser à l'écran 2.5 s
3. Carton (outro) : « Demandez votre démonstration » (17 s)
