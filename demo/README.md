# Vidéo de démonstration Procura Santé

Ce dossier contient tout ce qu'il faut pour produire la vidéo de présentation de Procura Santé : environ 10 minutes, 18 scènes, destinée aux cliniques, aux médecins et aux gestionnaires de centres de santé. Toutes les données affichées sont **fictives** : Centre Médical Les Palmiers, Douala, montants en FCFA.

| Fichier | Rôle |
|---|---|
| `narration.md` | Texte de la voix off et liste des plans, scène par scène. À lire et à relire. |
| `scenes.json` | Même contenu en version machine. Pour chaque scène : `id`, `title`, `start`, `duration`, `routes`, `actions`, `narration`, `voice_file`. L'enregistreur Playwright le suit. |
| `tools/build_scenes.py` | **Source unique** du script. Il génère `scenes.json` et `narration.md`. |
| `tools/demo_ids.py` | Choisit dans la base de démo les fiches fictives filmées (patient, demande d'analyses, grossesse, facture…). |
| `record_demo.js` | Enregistreur Node + Playwright : pilote l'application et capture la vidéo 1920 x 1080. |
| `assemble.sh` | Assemblage ffmpeg : MP4 H.264, sous-titres `.srt`, pose des voix. |
| `procura_sante_demo.srt` | Sous-titres français générés depuis `scenes.json` (versionnés). |
| `voix/scene_XX.mp3` | Voix ElevenLabs, un fichier par scène, à déposer vous-même (non versionnées). |
| `out/` | Capture brute et fichiers intermédiaires (non versionnés, voir `.gitignore`). |

## 1. Modifier le texte ou le minutage

Ne modifiez pas `narration.md` ni `scenes.json` à la main : ces deux fichiers sont régénérés. Modifiez la liste `SCENES` dans `tools/build_scenes.py`, puis lancez :

```bash
python3 demo/tools/build_scenes.py
```

Le script recalcule le début de chaque scène et affiche, pour chacune, le nombre de mots et la durée de parole estimée. Il compte 2,4 mots par seconde, le débit d'une voix française ElevenLabs à vitesse normale. Une ligne `ATTENTION` apparaît dans deux cas :

- le texte est trop long pour sa scène, c'est-à-dire qu'il dépasse la durée moins une seconde ;
- le texte est trop court, sous 85 % de la durée, ce qui laisse un blanc.

## 2. Préparer l'application

Les détails sont dans `../DEMO_SANTE.md`.

```bash
cd /chemin/vers/procura-sante
../venv-sante/bin/python manage.py migrate
../venv-sante/bin/python manage.py seed_demo_sante --reset   # À relancer JUSTE avant d'enregistrer : la file du jour suit l'heure réelle.
# Backend sur 8001, frontend sur 3001 (proxy /api vers 8001) :
EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend ../venv-sante/bin/python manage.py runserver 127.0.0.1:8001 --noreload
cd frontend && VITE_PORT=3001 VITE_PROXY_TARGET=http://127.0.0.1:8001 npx vite --port 3001
```

Le compte de démo est `demo@procura-sante.example`, mot de passe `Demo-Sante-2026!`. Ces valeurs sont aussi dans `scenes.json` → `login`.

Avant d'enregistrer : relancez `seed_demo_sante --reset` (la file d'attente du jour suit l'heure réelle), puis ouvrez une fois l'application dans un navigateur pour que Vite prépare ses modules ; sinon les premières pages peuvent s'afficher vides (l'enregistreur recharge alors la page).

## 3. Enregistrer la vidéo

```bash
node demo/record_demo.js                 # toute la vidéo (10 min 11 s de tournage)
node demo/record_demo.js --only 06,07    # essai sur quelques scènes
```

Le script lit `scenes.json`, lance `tools/demo_ids.py` avec `../venv-sante/bin/python` (variable `DEMO_PYTHON` pour un autre interpréteur, ou `DEMO_IDS` pour un fichier JSON déjà prêt), puis :

- ouvre Chromium en **1440 x 810 rendu x4/3** : chaque image fait 1920 x 1080 pixels réels, le texte reste net et l'interface garde sa mise en page « bureau » ;
- capture les images horodatées par le *screencast* de Chromium (`out/frames/`, `out/frames.json`). L'option `--engine recordvideo` utilise à la place `recordVideo` de Playwright, en fenêtre 1920 x 1080 (interface plus petite, image plus compressée) → `out/demo_raw.webm` ;
- se connecte à l'écran (saisie filmée), puis joue chaque scène à un rythme humain : curseur visible qui se déplace en douceur, onde au clic, défilement progressif, saisie lettre par lettre, cadre bleu de 2 px (`#2563eb`, coins de 6 px) autour de l'élément commenté ;
- affiche au début de chaque scène un bandeau discret en bas à gauche : numéro, titre et **icône illustrée du module** (`public/icon/`, champ `icon` de la scène) ;
- ouvre et ferme la vidéo sur des cartons conformes à `docs/identite-visuelle.md` : mascotte `Procura_happy`, logo Procura Santé, rangée d'icônes illustrées ; conclusion sur fond bleu marine `#063472` avec les coordonnées (à remplacer : `contact@procura-sante.example`, `+237 6XX XX XX XX`, `www.procura-sante.example`, dans la scène 18 de `tools/build_scenes.py`) ;
- montre la scène 17 dans une maquette de téléphone : l'application réelle en 390 x 844 dans un cadre ;
- **cale chaque scène sur son horaire** : l'horloge de chaque scène part de `start` ; les pauses sont raccourcies si les actions débordent, et l'image est tenue jusqu'à la fin si elles finissent plus tôt. Les débuts réels sont écrits dans `out/timeline.json` (décalage habituel : moins de 10 ms).

Comportement en cas d'imprévu :

- **libellé introuvable** : l'action est passée, notée dans `out/record.log` et dans `timeline.json` (`skipped`), et le tournage continue ;
- **page vide ou session expirée** : la page est rechargée, ou la connexion refaite, sans arrêter le tournage ;
- **durée atteinte** : les actions restantes de la scène sont passées.

Types d'actions : voir l'en-tête de `tools/build_scenes.py` (`goto`, `nav`, `open`, `click`, `hover`, `highlight`, `scroll`, `type`, `press`, `login`, `title_card`, `phone`…). Les cibles sont des textes visibles de l'interface, cherchés d'abord dans la zone principale, puis dans les fenêtres et menus ouverts.

Remarques sur le contenu filmé :

- **Scène 14 (Suivi patients)** : onglets « À faire aujourd'hui », « Patients », « Relances et campagnes », « Statistiques ». Le bouton WhatsApp ouvre seulement l'aperçu du message, rien n'est envoyé.
- **Scène 15** : la comptabilité n'est pas filmée, le compte de démo n'y a pas accès (`AccountingRoute`). La voix off la mentionne, l'image reste sur les analyses.
- **Scène 16** : la question est tapée mais pas envoyée (pas de clé Mistral en local).

## 4. Ajouter les voix ElevenLabs

1. Dans ElevenLabs, choisissez une voix française, féminine ou masculine, posée et chaleureuse. Gardez la même voix et les mêmes réglages pour toutes les scènes. Les réglages conseillés sont stabilité vers 50 %, similarité vers 75 % et vitesse 1,0.
2. Pour chaque scène de `narration.md`, copiez le paragraphe **Voix off** (le texte entre guillemets), ou le champ `narration` de `scenes.json`, et générez l'audio.
3. Enregistrez chaque fichier sous `demo/voix/scene_XX.mp3`, où `XX` est l'identifiant à deux chiffres de la scène : `scene_01.mp3`, `scene_02.mp3`, …, `scene_18.mp3`. Le chemin attendu est aussi dans `voice_file` de chaque scène.
4. Si un fichier dure plus longtemps que la scène, raccourcissez le texte ou allongez `duration` dans `tools/build_scenes.py`, puis régénérez les fichiers et réenregistrez la vidéo. Une voix un peu plus courte que la scène convient : l'assemblage laisse un silence à la fin.

Prononciation : ElevenLabs lit correctement « FCFA » et « CPN ». Si un sigle est mal lu, écrivez-la autrement dans le texte, par exemple « èf cé èf a ». Faites-le seulement dans le texte envoyé à ElevenLabs.

## 5. Assembler

```bash
bash demo/assemble.sh            # MP4 muet + sous-titres, et version avec voix si demo/voix/ existe
bash demo/assemble.sh --burn     # en plus : sous-titres incrustés
bash demo/assemble.sh --force    # réencoder la vidéo même si elle est déjà à jour
VIDEO_OUT=/chemin/sortie bash demo/assemble.sh
```

Le script (ffmpeg dans `/usr/bin/ffmpeg`, variable `FFMPEG` sinon) :

1. convertit la capture en **MP4 H.264 1080p, 30 i/s** (`procura_sante_demo.mp4`), calée sur le début de la scène 01 et coupée à la durée totale. Avec `--engine recordvideo`, le début est retrouvé grâce à l'écran noir posé avant la scène 01 (`blackdetect`) ;
2. génère `demo/procura_sante_demo.srt` à partir des textes et des horaires de `scenes.json` (blocs de 2 lignes de 42 caractères au plus) ;
3. si des fichiers `demo/voix/scene_XX.mp3` existent, pose chacun au début de sa scène + 0,3 s (`adelay`), les mélange (`amix`), normalise le volume (`loudnorm`, -16 LUFS) et produit `procura_sante_demo_voix.mp4` (AAC 192 kb/s). Une voix plus longue que sa scène est signalée et coupée ; un fichier absent laisse un silence.

Quand la vidéo est déjà à jour, elle est réutilisée : après avoir déposé les voix, relancer `assemble.sh` ne prend que quelques secondes.

Les vidéos, les voix et les fichiers intermédiaires sont lourds : ils sont exclus par `demo/.gitignore`.
