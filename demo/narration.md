# Procura Santé : script de la vidéo de démonstration

> Fichier généré par `demo/tools/build_scenes.py` : modifiez le script Python, pas ce fichier.

Durée totale : **611 s (10:11)**, 18 scènes. Rythme visé : 2,4 mots par seconde (voix française ElevenLabs).
Public : cliniques, médecins, gestionnaires de centres de santé (Afrique francophone, FCFA). Ton : chaleureux et professionnel, en vouvoyant. Données 100 % fictives (Centre Médical Les Palmiers, Douala).

| # | Scène | Début | Durée | Mots |
|---|---|---|---|---|
| 01 | Introduction : le quotidien d'un centre de santé | 0:00 | 30 s | 68 |
| 02 | Tableau de bord et navigation | 0:30 | 38 s | 87 |
| 03 | Accueil et file d'attente | 1:08 | 35 s | 78 |
| 04 | Le dossier patient unique | 1:43 | 37 s | 82 |
| 05 | La consultation | 2:20 | 40 s | 83 |
| 06 | Laboratoire : de la demande au compte rendu | 3:00 | 48 s | 109 |
| 07 | Laboratoire : catalogue, sous-traitance et contrôle qualité | 3:48 | 30 s | 66 |
| 08 | Imagerie | 4:18 | 27 s | 59 |
| 09 | Pro-pharmacie : stock, lots et péremptions | 4:45 | 35 s | 78 |
| 10 | Pro-pharmacie : dispensation et vente au comptoir | 5:20 | 31 s | 68 |
| 11 | Maternité et vaccination | 5:51 | 36 s | 76 |
| 12 | Hospitalisation et documents médicaux | 6:27 | 30 s | 68 |
| 13 | Facturation, paiements et carte privilège | 6:57 | 33 s | 71 |
| 14 | Suivi patients : faire revenir vos patients | 7:30 | 53 s | 120 |
| 15 | Analyses et comptabilité | 8:23 | 36 s | 82 |
| 16 | L'assistant IA | 8:59 | 21 s | 46 |
| 17 | Sur mobile, hors ligne et en sécurité | 9:20 | 31 s | 70 |
| 18 | Conclusion | 9:51 | 20 s | 41 |

## Scène 01 : Introduction : le quotidien d'un centre de santé

- Début : 0:00, durée : 30 s (68 mots, environ 28,3 s de voix)
- Routes : `/login`, `/dashboard`
- Fichier voix : `demo/voix/scene_01.mp3`

**Voix off**

> Dans beaucoup de centres de santé, une journée ressemble encore à ceci : des registres papier, des patients qui attendent sans savoir quand ils passeront, des résultats d'analyses difficiles à retrouver, et une caisse qui ne correspond jamais tout à fait au stock. Procura Santé réunit tout cela dans un seul outil, pensé pour les cliniques d'Afrique francophone. Suivons ensemble une journée au Centre Médical Les Palmiers, à Douala.

**À l'écran**

1. Carton (problem) : « Le quotidien d'un centre de santé » / Des registres papier, des fiches qui se perdent / Des patients qui attendent sans savoir quand ils passeront / Des résultats d'analyses difficiles à retrouver / Une caisse qui ne correspond jamais tout à fait au stock (10,5 s)
2. Carton (intro) : « Tout votre centre de santé, dans un seul outil » (7 s)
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
5. Mettre en évidence « CA Laboratoire » (2,5 s)
6. Survoler « Accueil et file d'attente »
7. Survoler « Consultations »
8. Survoler « Laboratoire »
9. Survoler « Dispensation »
10. Survoler « Facturation »
11. Survoler « Suivi patients »
12. Survoler « Analyses »
13. Cliquer sur « Stock & Alertes » (3,5 s)
14. Cliquer sur « Laboratoire » (2,5 s)

## Scène 03 : Accueil et file d'attente

- Début : 1:08, durée : 35 s (78 mots, environ 32,5 s de voix)
- Routes : `/healthcare/visits`, `/healthcare/visits/new`
- Fichier voix : `demo/voix/scene_03.mp3`

**Voix off**

> Commençons par l'accueil. L'arrivée d'un patient s'enregistre en quelques secondes, avec le motif de sa visite. La file d'attente affiche chaque patient, l'étape où il se trouve, enregistrement, constantes, consultation, laboratoire ou pharmacie, et depuis combien de temps il attend. L'infirmière saisit les constantes au triage : la tension, la température, le poids. Ainsi, toute l'équipe sait qui attend, où, et depuis quand. Les patients passent dans le bon ordre, et l'accueil reste calme, même aux heures de pointe.

**À l'écran**

1. Menu latéral : « Accueil et file d'attente » (`/healthcare/visits`)
2. Mettre en évidence « Nouvelle visite » (1,6 s)
3. Ouvrir `/healthcare/visits/new`
4. Saisir « MANGA »
5. Mettre en évidence « Type de Visite » (1,8 s)
6. Ouvrir `/healthcare/visits`
7. Mettre en évidence « File d'attente » (3,5 s)
8. Mettre en évidence « Étape » (2 s)
9. Mettre en évidence « Attente » (2 s)
10. Cliquer sur « Constantes » (5,5 s)
11. Touche Escape
12. Mettre en évidence « En attente » (2,5 s)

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

- Début : 2:20, durée : 40 s (83 mots, environ 34,6 s de voix)
- Routes : `/healthcare/consultations`, `/healthcare/consultations/:id`
- Fichier voix : `demo/voix/scene_05.mp3`

**Voix off**

> Passons en consultation. Le médecin retrouve directement les constantes prises au triage. Il note les symptômes, l'examen clinique et son diagnostic, puis rédige l'ordonnance à partir de la liste des médicaments réellement disponibles en stock, ce qui évite d'envoyer le patient chercher ailleurs un produit que vous avez. S'il a besoin d'analyses ou d'une échographie, il les demande depuis la consultation : la demande part au laboratoire ou à l'imagerie, et la facture se prépare automatiquement. L'ordonnance s'imprime proprement, avec l'en-tête de votre centre.

**À l'écran**

1. Menu latéral : « Consultations » (`/healthcare/consultations`)
2. Mettre en évidence « Salle d'attente » (4 s)
3. Ouvrir la fiche `/healthcare/consultations/{ids.consultation}`
4. Mettre en évidence « TA: » (4,5 s)
5. Mettre en évidence « Examen physique » (3,5 s)
6. Mettre en évidence « Diagnostic » (4 s)
7. Défiler jusqu'à « Ordonnance »
8. Mettre en évidence « Ordonnance N° » (6 s)
9. Remonter en haut de la page
10. Mettre en évidence « Rapport » (3,5 s)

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
2. Mettre en évidence « Prix (XAF) » (4 s)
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
4. Mettre en évidence « Prescripteur : » (3 s)
5. Mettre en évidence « Compte rendu » (4,5 s)
6. Mettre en évidence « Imprimer le rapport » (3,5 s)
7. Défiler de 450 px

## Scène 09 : Pro-pharmacie : stock, lots et péremptions

- Début : 4:45, durée : 35 s (78 mots, environ 32,5 s de voix)
- Routes : `/products`, `/products/:id/batches`, `/products/reception`, `/products/inventory`
- Fichier voix : `demo/voix/scene_09.mp3`

**Voix off**

> Votre pharmacie devient une véritable pro-pharmacie. Chaque médicament est suivi par lot, avec sa date de péremption. Les produits en stock bas et les lots qui vont bientôt expirer sont signalés à temps, avant la rupture ou la perte. La réception d'une livraison se fait à l'écran, lot par lot, tout comme l'inventaire. Chaque entrée et chaque sortie sont tracées : vous savez à tout moment ce que vous avez, où cela se trouve, et ce que cela vaut.

**À l'écran**

1. Menu latéral : « Stock et lots » (`/products`)
2. Mettre en évidence « Stock bas » (3 s)
3. Mettre en évidence « Expire < 30j » (3 s)
4. Ouvrir la fiche `/products/{ids.product}/batches`, depuis la ligne « {label.product} »
5. Mettre en évidence « Péremption » (3,5 s)
6. Mettre en évidence « Jours restants » (3 s)
7. Ouvrir `/products/reception`
8. Mettre en évidence « N° de lot » (3,5 s)
9. Ouvrir `/products/inventory`
10. Mettre en évidence « Écart » (3,5 s)

## Scène 10 : Pro-pharmacie : dispensation et vente au comptoir

- Début : 5:20, durée : 31 s (68 mots, environ 28,3 s de voix)
- Routes : `/healthcare/pharmacy/dispensing`, `/healthcare/pharmacy/dispensing/:id`, `/healthcare/pharmacy/dispense/new`
- Fichier voix : `demo/voix/scene_10.mp3`

**Voix off**

> Au comptoir, le pharmacien délivre l'ordonnance prescrite par le médecin, ou fait une vente directe à un patient de passage. Le stock sort automatiquement, en commençant par les lots qui expirent le plus tôt, et la facture est créée au même moment. Résultat : la caisse et le stock restent d'accord, et les écarts de fin de mois disparaissent. Chaque dispensation reste consultable, avec ses lots et son montant.

**À l'écran**

1. Menu latéral : « Dispensation » (`/healthcare/pharmacy/dispensing`)
2. Mettre en évidence « Client comptoir » (3,5 s)
3. Ouvrir la fiche `/healthcare/pharmacy/dispensing/{ids.dispensing}`, depuis la ligne « {label.dispensing} »
4. Mettre en évidence « Médicaments dispensés » (5 s)
5. Mettre en évidence « Voir la facture » (2,5 s)
6. Ouvrir `/healthcare/pharmacy/dispense/new`
7. Mettre en évidence « Laisser vide pour une vente directe » (4 s)
8. Mettre en évidence « Lot / Péremption » (3,5 s)

## Scène 11 : Maternité et vaccination

- Début : 5:51, durée : 36 s (76 mots, environ 31,7 s de voix)
- Routes : `/healthcare/maternity`, `/healthcare/maternity/:id`, `/healthcare/vaccination/catalog`
- Fichier voix : `demo/voix/scene_11.mp3`

**Voix off**

> La maternité suit chaque grossesse, du début à la fin : les consultations prénatales, l'accouchement, le suivi post-natal, et le nouveau-né, avec son poids de naissance et ses premiers vaccins. Côté vaccination, le catalogue définit chaque vaccin et le calendrier de ses rappels. Les doses à venir remontent ensuite dans le suivi des patients, pour que les mamans soient prévenues et que personne n'oublie son rappel. Vous savez quelles futures mamans doivent revenir pour leur prochaine consultation.

**À l'écran**

1. Menu latéral : « Maternité » (`/healthcare/maternity`)
2. Ouvrir la fiche `/healthcare/maternity/{ids.maternity}`, depuis la ligne « {label.maternity} »
3. Mettre en évidence « Suivi prénatal (CPN) » (4,5 s)
4. Mettre en évidence « Accouchement » (3,5 s)
5. Mettre en évidence « Nouveau-né(s) » (3,5 s)
6. Mettre en évidence « Suivi post-natal » (3,5 s)
7. Menu latéral : « Vaccination » (`/healthcare/vaccination/catalog`)
8. Mettre en évidence « Population » (3 s)
9. Mettre en évidence « Pentavalent » (3,5 s)

## Scène 12 : Hospitalisation et documents médicaux

- Début : 6:27, durée : 30 s (68 mots, environ 28,3 s de voix)
- Routes : `/healthcare/hospitalizations`, `/healthcare/medical-documents`, `/healthcare/medical-documents/new`
- Fichier voix : `demo/voix/scene_12.mp3`

**Voix off**

> Les hospitalisations sont suivies de l'admission jusqu'à la sortie, avec le lit, le motif, le traitement et le résumé de sortie. Et les documents médicaux sont prêts en un clic : fiche de référence et de contre-référence, fiche de repos médical, fiche de soins infirmiers. Ils se remplissent à partir du dossier du patient et s'impriment avec l'en-tête du centre. Le patient repart avec un document clair et propre.

**À l'écran**

1. Menu latéral : « Hospitalisations » (`/healthcare/hospitalizations`)
2. Mettre en évidence « Lit » (3 s)
3. Mettre en évidence « Admis » (3,5 s)
4. Menu latéral : « Documents médicaux » (`/healthcare/medical-documents`)
5. Mettre en évidence « Référence & contre-référence » (2 s)
6. Mettre en évidence « Repos médical » (1,8 s)
7. Mettre en évidence « Soins infirmiers » (1,8 s)
8. Ouvrir `/healthcare/medical-documents/new`
9. Cliquer sur « main [role=combobox] » (5 s)
10. Touche Escape

## Scène 13 : Facturation, paiements et carte privilège

- Début : 6:57, durée : 33 s (71 mots, environ 29,6 s de voix)
- Routes : `/invoices`, `/invoices/:id`
- Fichier voix : `demo/voix/scene_13.mp3`

**Voix off**

> Consultations, analyses, imagerie et médicaments arrivent tous sur la facture du patient. Vous encaissez en espèces ou par mobile money, en une ou plusieurs fois, et le reste à payer est toujours à jour. Pour vos patients fidèles, la carte privilège applique automatiquement leurs remises, et chaque utilisation est enregistrée. Fini les oublis de facturation : ce qui a été fait est facturé. Les soldes restant dus sont visibles patient par patient.

**À l'écran**

1. Menu latéral : « Facturation » (`/invoices`)
2. Mettre en évidence « Cash » (2 s)
3. Mettre en évidence « Mobile Money » (2,5 s)
4. Mettre en évidence « Factures impayées » (2,5 s)
5. Ouvrir la fiche `/invoices/{ids.invoice}`
6. Mettre en évidence « Articles facturés » (3 s)
7. Mettre en évidence « Carte Privilège utilisée » (4,5 s)
8. Mettre en évidence « Informations de paiement » (3 s)

## Scène 14 : Suivi patients : faire revenir vos patients

- Début : 7:30, durée : 53 s (120 mots, environ 50,0 s de voix)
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

- Début : 8:23, durée : 36 s (82 mots, environ 34,2 s de voix)
- Routes : `/healthcare/analytics/revenue`, `/healthcare/analytics/exam-types`, `/healthcare/analytics/prescribers`, `/inventory/analytics`
- Fichier voix : `demo/voix/scene_15.mp3`

**Voix off**

> Pour piloter le centre, les analyses présentent le chiffre d'affaires par service et par période, les examens les plus demandés, l'activité de chaque prescripteur, ainsi que la rotation et la valeur du stock. Vous voyez ce qui marche et ce qui coûte. Et la comptabilité se remplit toute seule : chaque facture et chaque paiement génèrent leurs écritures, jusqu'à la balance, au compte de résultat et au bilan. Ces chiffres vous aident à décider : quel service développer, quel produit commander, quel partenaire remercier.

**À l'écran**

1. Ouvrir `/healthcare/analytics/revenue`
2. Mettre en évidence « Chiffre d'affaires total » (3,5 s)
3. Défiler de 380 px
4. Ouvrir `/healthcare/analytics/exam-types`
5. Laisser à l'écran 4.5 s
6. Ouvrir `/healthcare/analytics/prescribers`
7. Mettre en évidence « Commissions à payer » (3,5 s)
8. Mettre en évidence « Détail par prescripteur » (2,5 s)
9. Ouvrir `/inventory/analytics`
10. Mettre en évidence « Marge potentielle » (3,5 s)
11. Mettre en évidence « Repartition par categorie » (3,5 s)

## Scène 16 : L'assistant IA

- Début : 8:59, durée : 21 s (46 mots, environ 19,2 s de voix)
- Routes : `/ai-chat`
- Fichier voix : `demo/voix/scene_16.mp3`

**Voix off**

> Un assistant intelligent répond à vos questions en français : vos chiffres du mois, les produits en stock bas, un rapport à générer, ou un document scanné à importer. Il vous fait gagner de précieuses minutes chaque jour. Il s'appuie uniquement sur les données de votre centre.

**À l'écran**

1. Ouvrir `/ai-chat`
2. Mettre en évidence « Importer un document » (3 s)
3. Saisir « Quels produits sont en stock bas cette semaine ? »
4. Mettre en évidence « main textarea, main input[type=text] » (5 s)

## Scène 17 : Sur mobile, hors ligne et en sécurité

- Début : 9:20, durée : 31 s (70 mots, environ 29,2 s de voix)
- Routes : `/settings/users`, `/healthcare/laboratory/audit-log`, `/healthcare/visits (mobile)`, `/crm (mobile)`
- Fichier voix : `demo/voix/scene_17.mp3`

**Voix off**

> Côté sécurité, chaque utilisateur a son propre compte et son rôle, médecin, infirmière, laboratoire, pharmacie, accueil ou caisse, avec les droits qui vont avec. Les actions sensibles sont tracées. Et Procura Santé fonctionne aussi sur téléphone et sur tablette : il s'installe comme une application, et continue de travailler pendant une coupure de connexion. Les données saisies hors ligne sont envoyées dès que le réseau revient, sans rien perdre ni ressaisir.

**À l'écran**

1. Ouvrir `/settings/users`
2. Mettre en évidence « Rôle » (3,5 s)
3. Ouvrir `/healthcare/laboratory/audit-log`
4. Mettre en évidence « Utilisateur » (2,5 s)
5. Téléphone 390 x 844 : `/healthcare/visits` (4,5 s)
6. Défiler dans le téléphone
7. Téléphone 390 x 844 : `/crm` (5 s)
8. Retour à la vue bureau

## Scène 18 : Conclusion

- Début : 9:51, durée : 20 s (41 mots, environ 17,1 s de voix)
- Routes : `/dashboard`
- Fichier voix : `demo/voix/scene_18.mp3`

**Voix off**

> De l'accueil au suivi des patients, Procura Santé vous fait gagner du temps, sécurise vos recettes et améliore la prise en charge de vos patients. Contactez-nous dès aujourd'hui pour une démonstration dans votre centre. Votre équipe sera prête en quelques jours.

**À l'écran**

1. Ouvrir `/dashboard`
2. Laisser à l'écran 2.5 s
3. Carton (outro) : « Demandez votre démonstration » (17 s)
