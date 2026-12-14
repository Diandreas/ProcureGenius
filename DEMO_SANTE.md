# Démo Procura Santé : données fictives et lancement local

Cette page explique comment lancer l'application sur un poste de développement avec un centre de santé **100 % fictif**, « Centre Médical Les Palmiers » (Douala, FCFA). Elle sert à préparer une démo ou une vidéo de présentation.

## 1. Installer et préparer la base

```bash
# Backend (Python 3.11+). mistralai doit être en version 1.x (l'import `from mistralai import Mistral`).
python -m venv --system-site-packages ../venv-sante
../venv-sante/bin/pip install -r requirements.txt "mistralai>=1.0,<2"
../venv-sante/bin/python manage.py migrate          # base SQLite locale : db.sqlite3 (ignorée par git)

# Données de démonstration (environ 30 s)
../venv-sante/bin/python manage.py seed_demo_sante          # ne fait rien si la démo existe déjà
../venv-sante/bin/python manage.py seed_demo_sante --reset  # supprime la démo puis la recrée

# Frontend
cd frontend && npm install
```

La commande `seed_demo_sante` (dans `apps/core/management/commands/`) crée :

- l'organisation avec tous les modules santé activés et un abonnement actif ;
- 11 comptes : l'administrateur de démo, 3 médecins, 2 infirmiers, un technicien de labo, une biologiste, une pharmacienne, l'accueil et la caisse ;
- les catalogues : 79 examens de laboratoire, les bilans, les actes, l'imagerie, les vaccins, les médicaments (avec leurs lots) et les réactifs ;
- environ 40 patients fictifs et 60 jours d'activité : visites, consultations, ordonnances, laboratoire (tous les statuts, avec résultats), imagerie, dispensations, maternité, vaccination, hospitalisations, documents médicaux, factures et paiements, cartes privilège, écritures comptables et suivi patients (provenances, campagnes, relances, passages) ;
- la file d'attente du jour, calée sur l'heure à laquelle la commande est lancée. **Relancez `--reset` juste avant d'enregistrer une démo.**

Aucun e-mail n'est envoyé pendant la génération.

## 2. Connexion

| Compte | E-mail | Mot de passe |
|---|---|---|
| Administrateur de démo | `demo@procura-sante.example` | `Demo-Sante-2026!` |
| Personnel (ex. médecin) | `dr.mbarga@procura-sante.example` | `Demo-Sante-2026!` |

Les autres comptes du personnel sont listés dans `STAFF`, en haut de la commande.

## 3. Lancer une deuxième instance à côté d'une autre (ports 8001 / 3001)

`vite.config.js` accepte deux variables facultatives. Sans elles, rien ne change : le frontend tourne sur le port 3000 et appelle le backend sur le port 8000.

- `VITE_PORT` : port du serveur Vite.
- `VITE_PROXY_TARGET` : backend vers lequel Vite redirige `/api`. Le navigateur appelle alors `/api` sur la même origine, donc sans souci de CORS.

```bash
EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend \
  ../venv-sante/bin/python manage.py runserver 127.0.0.1:8001
cd frontend && VITE_PORT=3001 VITE_PROXY_TARGET=http://127.0.0.1:8001 npx vite --port 3001
```

`EMAIL_BACKEND` est lu dans l'environnement (par défaut : SMTP). La valeur `console` affiche les e-mails dans le terminal au lieu de les envoyer.
