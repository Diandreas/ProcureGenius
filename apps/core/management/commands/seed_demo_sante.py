"""
Jeu de donnees de DEMONSTRATION pour Procura Sante.

Cree un centre de sante 100 % fictif, « Centre Medical Les Palmiers »
(Douala, Cameroun, FCFA), avec son equipe, ~40 patients fictifs et environ
60 jours d'activite dans tous les modules : accueil/visites, consultations,
ordonnances, laboratoire (commandes a tous les statuts, resultats, bilans,
prescripteurs, sous-traitants, reactifs), imagerie, pro-pharmacie (stock,
lots, dispensations), maternite, vaccination, hospitalisations, documents
medicaux, facturation/paiements, cartes privilege, comptabilite et suivi
patients (CRM : provenances, campagnes, relances, passages).

Aucune donnee reelle : tous les noms, telephones et adresses e-mail sont
inventes. Les catalogues (examens, actes, tarifs) sont des catalogues types.

Usage :
    python manage.py migrate
    python manage.py seed_demo_sante            # cree la demo (ne fait rien si elle existe deja)
    python manage.py seed_demo_sante --reset    # supprime la demo puis la recree

Connexion : demo@procura-sante.example / Demo-Sante-2026!
(les comptes du personnel utilisent le meme mot de passe, voir STAFF ci-dessous).
"""
import random
import sys
import os
from datetime import datetime, time, timedelta, date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models.signals import pre_delete
from django.utils import timezone

ORG_NAME = 'Centre Médical Les Palmiers'
DEMO_EMAIL = 'demo@procura-sante.example'
DEMO_PASSWORD = 'Demo-Sante-2026!'
DAYS = 60

# (username/email local part, prenom, nom, role, titre)
STAFF = [
    ('dr.mbarga', 'Clarisse', 'Mbarga', 'doctor', 'Médecin généraliste'),
    ('dr.essomba', 'Paul', 'Essomba', 'doctor', 'Gynécologue-obstétricien'),
    ('dr.tchoumi', 'Yannick', 'Tchoumi', 'doctor', 'Pédiatre'),
    ('inf.bassa', 'Estelle', 'Ngo Bassa', 'nurse', 'Infirmière'),
    ('inf.fotso', 'Rodrigue', 'Fotso', 'nurse', 'Infirmier'),
    ('labo.kamga', 'Brice', 'Kamga', 'lab_tech', 'Technicien de laboratoire'),
    ('bio.ndongo', 'Mireille', 'Ndongo', 'biologist', 'Biologiste'),
    ('pharma.ekambi', 'Joëlle', 'Ekambi', 'pharmacist', 'Pharmacienne'),
    ('accueil.abena', 'Sandrine', 'Abena', 'receptionist', 'Accueil / caisse'),
    ('caisse.mvondo', 'Hervé', 'Mvondo', 'accountant', 'Caissier-comptable'),
]

FIRST_F = ['Aïcha', 'Brigitte', 'Carine', 'Diane', 'Émilienne', 'Flore', 'Grâce', 'Hortense', 'Irène',
           'Josiane', 'Laure', 'Mireille', 'Nadège', 'Odile', 'Pélagie', 'Rachel', 'Solange', 'Thérèse',
           'Vanessa', 'Yolande', 'Annick', 'Christelle']
FIRST_M = ['Alain', 'Bertrand', 'Cédric', 'Didier', 'Éric', 'Franck', 'Gaston', 'Hugues', 'Ivan',
           'Jules', 'Landry', 'Martial', 'Noël', 'Olivier', 'Patrice', 'Raoul', 'Serge', 'Thierry',
           'Valentin', 'William']
LAST = ['Atangana', 'Bekono', 'Dikoume', 'Ebongue', 'Fouda', 'Kotto', 'Manga', 'Moukoko', 'Ndjock',
        'Nguema', 'Njoya', 'Owona', 'Priso', 'Simo', 'Tagne', 'Yomba', 'Zambo', 'Ewane', 'Kuete',
        'Mbappe Ndoumbe', 'Eboa', 'Tchinda', 'Wandji', 'Ngassa', 'Mendo', 'Biyong', 'Elong', 'Nana']
QUARTIERS = ['Akwa', 'Bonapriso', 'Bonanjo', 'Deïdo', 'Bali', 'Makepe', 'Logbessou', 'Kotto',
             'Bonamoussadi', 'Ndokoti', 'Bépanda', 'PK14', 'Logpom', 'Cité des Palmiers']
PROFESSIONS = ['Commerçante', 'Enseignant', 'Étudiante', 'Chauffeur', 'Infirmière', 'Comptable',
               'Couturière', 'Mécanicien', 'Fonctionnaire', 'Retraité', 'Élève', 'Ingénieur',
               'Coiffeuse', 'Agent commercial', 'Sans emploi']

COMPLAINTS = [
    ('Fièvre et céphalées depuis 3 jours', 'Paludisme simple', 'B54'),
    ('Toux productive et fièvre', 'Infection respiratoire aiguë', 'J06.9'),
    ('Douleurs abdominales, brûlures épigastriques', 'Gastrite', 'K29.7'),
    ('Contrôle tension artérielle', 'Hypertension artérielle essentielle', 'I10'),
    ('Polyurie, soif intense', 'Diabète de type 2 déséquilibré', 'E11.9'),
    ('Brûlures mictionnelles', 'Infection urinaire basse', 'N39.0'),
    ('Diarrhée et vomissements', 'Gastro-entérite aiguë', 'A09'),
    ('Douleurs articulaires du genou', 'Gonarthrose', 'M17.9'),
    ('Fatigue, vertiges', 'Anémie à explorer', 'D64.9'),
    ('Démangeaisons cutanées', 'Dermatose prurigineuse', 'L29.9'),
    ('Bilan de santé annuel', 'Examen de santé sans anomalie', 'Z00.0'),
    ('Maux de gorge, déglutition douloureuse', 'Angine', 'J03.9'),
]

MEDICATIONS = [
    # nom, categorie, prix vente, prix achat, unite, seuil
    ('Paracétamol 500 mg - B/20', 'Antalgiques', 500, 300, 'box', 20),
    ('Paracétamol 1 g - B/8', 'Antalgiques', 800, 500, 'box', 20),
    ('Ibuprofène 400 mg - B/20', 'Antalgiques', 1000, 600, 'box', 10),
    ('Artéméther-Luméfantrine 80/480 - B/6', 'Antipaludiques', 2500, 1600, 'box', 15),
    ('Artésunate 60 mg injectable', 'Antipaludiques', 1500, 900, 'vial', 10),
    ('Quinine 300 mg - B/20', 'Antipaludiques', 1800, 1100, 'box', 5),
    ('Amoxicilline 500 mg - B/12', 'Antibiotiques', 1500, 900, 'box', 15),
    ('Amoxicilline-Acide clavulanique 1 g - B/12', 'Antibiotiques', 4500, 3000, 'box', 8),
    ('Ciprofloxacine 500 mg - B/10', 'Antibiotiques', 2000, 1200, 'box', 8),
    ('Azithromycine 500 mg - B/3', 'Antibiotiques', 3000, 1900, 'box', 6),
    ('Ceftriaxone 1 g injectable', 'Antibiotiques', 1500, 900, 'vial', 10),
    ('Métronidazole 500 mg - B/20', 'Antibiotiques', 1000, 600, 'box', 10),
    ('Oméprazole 20 mg - B/14', 'Digestifs', 1500, 900, 'box', 8),
    ('Phloroglucinol 80 mg - B/10', 'Digestifs', 2000, 1300, 'box', 6),
    ('SRO sachets - B/10', 'Digestifs', 1000, 550, 'box', 10),
    ('Amlodipine 5 mg - B/30', 'Cardiologie', 3500, 2200, 'box', 6),
    ('Losartan 50 mg - B/30', 'Cardiologie', 4500, 2900, 'box', 5),
    ('Metformine 850 mg - B/30', 'Diabétologie', 2500, 1500, 'box', 8),
    ('Glibenclamide 5 mg - B/30', 'Diabétologie', 2000, 1200, 'box', 5),
    ('Fer + Acide folique - B/30', 'Suppléments', 1500, 900, 'box', 10),
    ('Vitamine C 500 mg - B/20', 'Suppléments', 1000, 550, 'box', 8),
    ('Loratadine 10 mg - B/10', 'Allergologie', 1500, 900, 'box', 5),
    ('Salbutamol spray 100 µg', 'Pneumologie', 3500, 2300, 'bottle', 4),
    ('Sérum salé 0,9 % 500 ml', 'Solutés', 1200, 700, 'bottle', 20),
    ('Glucosé 5 % 500 ml', 'Solutés', 1200, 700, 'bottle', 15),
    ('Bétadine dermique 10 %', 'Antiseptiques', 3500, 2500, 'bottle', 3),
    ('Gants d\'examen - B/100', 'Consommables', 5000, 3500, 'box', 3),
    ('Seringue 5 ml', 'Consommables', 100, 50, 'piece', 100),
    ('Cathéter IV 22G', 'Consommables', 500, 300, 'piece', 30),
]

REAGENTS = [
    # nom, examen lie, tests par unite, prix achat
    ('Réactif Glycémie (GOD-PAP) 4x100 ml', 'BIO-GLU', 400, 45000),
    ('Réactif Créatinine 2x100 ml', 'BIO-CREAS', 200, 38000),
    ('TDR Paludisme - B/25', 'PARA-PALU', 25, 12500),
    ('Réactif CRP latex - 100 tests', 'BIO-CRP', 100, 30000),
    ('Bandelettes urinaires 10 paramètres - B/100', 'URO-CHIM', 100, 15000),
]

IMAGING = [
    # categorie, code, nom, modalite, prix
    ('Échographie', 'ECHO-ABD', 'Échographie abdominale', 'ultrasound', 15000),
    ('Échographie', 'ECHO-PELV', 'Échographie pelvienne', 'ultrasound', 15000),
    ('Échographie', 'ECHO-OBS', 'Échographie obstétricale', 'ultrasound', 12000),
    ('Échographie', 'ECHO-THY', 'Échographie thyroïdienne', 'ultrasound', 15000),
    ('Radiographie', 'RX-THX', 'Radiographie du thorax (face)', 'xray', 10000),
    ('Radiographie', 'RX-GEN', 'Radiographie du genou (2 incidences)', 'xray', 12000),
    ('Radiographie', 'RX-RACH', 'Radiographie du rachis lombaire', 'xray', 15000),
]

VACCINES = [
    # categorie, code, nom, population, prix, doses, intervalle
    ('PEV enfant', 'BCG', 'BCG', 'child', 0, 1, 0),
    ('PEV enfant', 'PENTA', 'Pentavalent (DTC-HepB-Hib)', 'child', 0, 3, 28),
    ('PEV enfant', 'ROR', 'Rougeole-Rubéole (RR)', 'child', 0, 2, 180),
    ('Adulte', 'HEPB', 'Hépatite B (adulte)', 'adult', 8000, 3, 30),
    ('Adulte', 'TYPH', 'Typhoïde (Typhim Vi)', 'adult', 12000, 1, 0),
    ('Femme enceinte', 'VAT', 'Antitétanique (VAT)', 'pregnant_woman', 2000, 2, 30),
    ('Voyageur', 'FJ', 'Fièvre jaune', 'traveler', 10000, 1, 0),
]


class Command(BaseCommand):
    help = "Crée le centre de démonstration fictif « Centre Médical Les Palmiers » avec ~60 jours d'activité."

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true',
                            help='Supprime le centre de démonstration existant puis le recrée.')
        parser.add_argument('--seed', type=int, default=2026, help='Graine aléatoire (défaut 2026).')

    # ------------------------------------------------------------------ utils
    def log(self, msg):
        self.stdout.write(msg)

    def dt(self, day, hour=9, minute=0):
        """Datetime locale (Africa/Douala) pour un jour donne."""
        return timezone.make_aware(datetime.combine(day, time(hour, minute)))

    def passe(self, when, marge=timedelta(minutes=10)):
        """Jamais d'horodatage dans le futur : ramene `when` a (maintenant - marge) au plus tard."""
        limite = timezone.localtime() - marge
        return when if when <= limite else limite

    def number(self, prefix, day):
        key = (prefix, day)
        self._counters[key] = self._counters.get(key, 0) + 1
        return f"{prefix}-{day.strftime('%Y%m%d')}-{self._counters[key]:04d}"

    @staticmethod
    def backdate(model, pk, **fields):
        model.objects.filter(pk=pk).update(**fields)

    # ------------------------------------------------------------------ main
    def handle(self, *args, **opts):
        # Aucun e-mail réel pendant la génération (alertes de stock bas, etc.).
        from django.test.utils import override_settings
        with override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'):
            self._handle(*args, **opts)

    def _handle(self, *args, **opts):
        from apps.accounts.models import Organization
        self.rng = random.Random(opts['seed'])
        self._counters = {}
        self.today = timezone.localdate()

        existing = Organization.objects.filter(name=ORG_NAME).first()
        if existing and not opts['reset']:
            self.log(self.style.WARNING(
                f"Le centre de démonstration existe déjà ({ORG_NAME}). "
                f"Rien n'a été modifié. Utilisez --reset pour le recréer."))
            self._ensure_demo_login(existing)
            return
        if existing:
            self._delete_org(existing)

        with transaction.atomic():
            self._setup_org()
            self._setup_users()
        call_command('setup_accounting', org_id=str(self.org.id), stdout=open(os.devnull, 'w'))
        with transaction.atomic():
            self._setup_catalogs()
        # Parametres structures (NFS, ionogramme...) : commandes catalogue existantes.
        for cmd in ('seed_structured_tests', 'seed_nfs_parameters'):
            try:
                call_command(cmd, stdout=open(os.devnull, 'w'))
            except Exception as exc:  # catalogue facultatif
                self.log(self.style.WARNING(f'  {cmd} ignoré : {exc}'))
        try:
            call_command('seed_health_packages', org_id=str(self.org.id), stdout=open(os.devnull, 'w'))
        except Exception as exc:
            self.log(self.style.WARNING(f'  seed_health_packages ignoré : {exc}'))
        with transaction.atomic():
            self._setup_stock()
            self._setup_patients()
            self._setup_crm_reference()
            self._simulate_history()
            self._simulate_today()
            self._setup_maternity()
            self._setup_hospitalizations()
            self._setup_documents()
            self._setup_crm_activity()
            self._refresh_patient_activity()

        self._summary()

    # ------------------------------------------------------------------ reset
    def _delete_org(self, org):
        from apps.invoicing import signals as inv_signals
        from apps.invoicing.models import Invoice
        from apps.accounts.models import Client
        self.log(self.style.WARNING(f'Suppression du centre de démonstration existant ({org.id})...'))
        pre_delete.disconnect(inv_signals.prevent_invoice_deletion, sender=Invoice)
        try:
            with transaction.atomic():
                self._purge_org_data(org)
        finally:
            pre_delete.connect(inv_signals.prevent_invoice_deletion, sender=Invoice)

    def _purge_org_data(self, org):
        """Supprime toutes les donnees rattachees a l'organisation de demo.

        Plusieurs cles etrangeres sont protegees (produits, comptes comptables...) :
        on supprime par passes successives jusqu'a ce que tout soit parti.
        """
        from django.apps import apps
        from django.db.models import ProtectedError, ForeignKey
        from django.db import IntegrityError
        from apps.accounts.models import Organization
        from apps.invoicing.models import StockMovement
        from apps.laboratory.models import LabAuditLog
        User = get_user_model()
        scoped = []
        for model in apps.get_models():
            for f in model._meta.concrete_fields:
                if isinstance(f, ForeignKey) and f.related_model is Organization and model not in (User,):
                    scoped.append((model, f.name))
        org_id = org.id
        StockMovement.objects.filter(product__organization=org).delete()
        for _ in range(8):
            remaining = 0
            for model, field in scoped:
                qs = model.objects.filter(**{field: org_id})
                if not qs.exists():
                    continue
                try:
                    with transaction.atomic():
                        qs.delete()
                except (ProtectedError, IntegrityError):
                    remaining += 1
            if not remaining:
                break
        User.objects.filter(organization=org).delete()
        org.delete()
        # Les signaux d'audit du labo journalisent la suppression en cascade : on purge.
        LabAuditLog.objects.filter(organization_id=org_id).delete()

    def _ensure_demo_login(self, org):
        User = get_user_model()
        u = User.objects.filter(username=DEMO_EMAIL).first()
        if u:
            u.set_password(DEMO_PASSWORD)
            u.is_active = True
            u.save()
            self.log(f'Mot de passe du compte {DEMO_EMAIL} réinitialisé.')

    # ------------------------------------------------------------------ org
    def _setup_org(self):
        from apps.accounts.models import Organization
        from apps.core.models import OrganizationSettings
        from apps.core.modules import get_all_controllable_modules
        from apps.subscriptions.models import SubscriptionPlan, Subscription

        # Achats/fournisseurs exclus : la démo est centrée sur le parcours patient.
        modules = sorted((set(get_all_controllable_modules()) - {'suppliers', 'purchase-orders'}) | {
            'dashboard', 'patients', 'clients', 'consultations', 'laboratory', 'imaging', 'maternity',
            'vaccination', 'pharmacy', 'products', 'invoices', 'analytics', 'crm', 'visits',
        })
        self.org = Organization.objects.create(name=ORG_NAME, subscription_type='enterprise',
                                               enabled_modules=modules)
        OrganizationSettings.objects.create(
            organization=self.org,
            company_name=ORG_NAME,
            company_address='Rue des Palmiers, Bonamoussadi, Douala - Cameroun',
            company_phone='+237 600 00 00 01',
            company_email='contact@palmiers-demo.example',
            company_website='',
            tax_region='cameroon',
            default_currency='XAF',
            language='fr',
            date_format='DD/MM/YYYY',
            time_format='24h',
            enable_tax_calculation=False,
            default_tax_rate=Decimal('0'),
            privilege_card_enabled=True,
            privilege_card_pharmacy_discount_percent=Decimal('10'),
            privilege_card_laboratory_discount_percent=Decimal('15'),
            privilege_card_consultation_discount_percent=Decimal('0'),
            privilege_card_imaging_discount_percent=Decimal('10'),
            stock_barcode_enabled=True,
            stock_reception_enabled=True,
            stock_inventory_enabled=True,
            lab_technician_names='Brice Kamga',
            lab_biologist_name='Dr Mireille Ndongo',
            brand_color='#2563eb',
        )
        try:
            call_command('populate_subscription_plans', stdout=open(os.devnull, 'w'))
        except Exception:
            pass
        plan = SubscriptionPlan.objects.filter(code='premium').first() or SubscriptionPlan.objects.first()
        if plan:
            now = timezone.now()
            Subscription.objects.create(
                organization=self.org, plan=plan, status='active', billing_period='yearly',
                current_period_start=now - timedelta(days=90), current_period_end=now + timedelta(days=275),
                payment_method='manual', notes='Abonnement de démonstration',
            )
        self.log(f'Organisation créée : {self.org.name}')

    def _setup_users(self):
        from apps.accounts.models import UserPreferences
        User = get_user_model()
        self.users = {}
        demo = User.objects.create_user(
            username=DEMO_EMAIL, email=DEMO_EMAIL, password=DEMO_PASSWORD,
            first_name='Nathalie', last_name='Demo', role='admin', organization=self.org,
            is_staff=True, email_verified=True, phone='+237 600 00 00 02',
        )
        self.users['admin'] = demo
        for login, first, last, role, title in STAFF:
            email = f'{login}@procura-sante.example'
            u = User.objects.create_user(
                username=email, email=email, password=DEMO_PASSWORD, first_name=first,
                last_name=last, role=role, organization=self.org, email_verified=True,
            )
            self.users[login] = u
        UserPreferences.objects.filter(user__organization=self.org).update(
            onboarding_completed=True, preferred_currency='XAF', preferred_language='fr')
        # Chaque rôle n'ouvre que ses modules : la page Utilisateurs et le menu
        # disent la même chose (module_access vide = aucune restriction).
        from apps.accounts.models import UserPermissions
        from apps.core.modules import get_default_modules_for_role
        for login, u in self.users.items():
            if u.role == 'admin':
                continue
            modules = get_default_modules_for_role(u.role, self.org)
            UserPermissions.objects.filter(user=u).update(
                module_access=modules,
                can_view_analytics=u.role == 'accountant',
                can_manage_settings=False, can_manage_users=False)
            UserPreferences.objects.filter(user=u).update(enabled_modules=modules)
        # Les signaux d'audit du laboratoire lisent l'utilisateur courant (thread-local).
        from apps.laboratory.signals import set_current_user
        set_current_user(demo)
        self.doctors = [self.users['dr.mbarga'], self.users['dr.essomba'], self.users['dr.tchoumi']]
        self.nurses = [self.users['inf.bassa'], self.users['inf.fotso']]
        self.log(f'{len(self.users)} comptes créés (mot de passe commun : {DEMO_PASSWORD})')

    # ------------------------------------------------------------------ catalogs
    def _setup_catalogs(self):
        from apps.invoicing.models import ProductCategory, Product, Warehouse
        from apps.laboratory.models import (LabTestCategory, LabTest, LabTestPanel, Prescriber,
                                            SubcontractorLab, SubcontractorContact, SubcontractorPrice)
        from apps.imaging.models import ImagingExamCategory, ImagingExamType
        from apps.vaccination.models import VaccineCategory, VaccineType

        cmd_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
            os.path.abspath(__file__))))), 'accounts', 'management', 'commands')
        sys.path.insert(0, cmd_dir)
        try:
            from julianna_tests_config import LAB_CATEGORIES, LAB_TESTS, MEDICAL_SERVICES
        finally:
            sys.path.remove(cmd_dir)

        org = self.org
        self.warehouse = Warehouse.objects.create(organization=org, name='Magasin principal',
                                                  code=f'PALM-{str(org.id)[:6].upper()}', city='Douala',
                                                  country='Cameroun', is_default=True)
        self.cats = {}
        for name, slug in [('Consultations', 'consultations'), ('Médicaments', 'medications'),
                           ('Tests Laboratoire', 'lab-tests'), ('Réactifs laboratoire', 'reagents'),
                           ('Hospitalisation', 'hospitalisation'), ('Petite Chirurgie', 'petite-chirurgie'),
                           ('ORL', 'orl'), ('Kit Prélèvement', 'kit-prelevement'), ('Soins', 'soins'),
                           ('Consommables', 'consommables')]:
            self.cats[name] = ProductCategory.objects.create(organization=org, name=name, slug=slug)

        self.services = {}
        for s in MEDICAL_SERVICES:
            cat = self.cats.get(s['category']) or self.cats['Soins']
            p = Product.objects.create(
                organization=org, name=s['name'], reference=f"PALM-{s['code']}", product_type='service',
                category=cat, price=Decimal(s['price']), cost_price=Decimal('0'),
                discount_exempt=s['category'] == 'Consultations', low_stock_threshold=0,
            )
            self.services[s['code']] = p
        extra = [('CONS-SPE', 'Consultation spécialiste', 'Consultations', 10000),
                 ('CONS-PED', 'Consultation pédiatrique', 'Consultations', 5000),
                 ('CPN', 'Consultation prénatale (CPN)', 'Consultations', 3000),
                 ('VACC-ACTE', 'Acte de vaccination', 'Soins', 1000),
                 ('ACCOUCH', 'Forfait accouchement voie basse', 'Hospitalisation', 60000)]
        for code, name, cat, price in extra:
            self.services[code] = Product.objects.create(
                organization=org, name=name, reference=f'PALM-{code}', product_type='service',
                category=self.cats[cat], price=Decimal(price), discount_exempt=cat == 'Consultations',
                low_stock_threshold=0)

        # Laboratoire
        lab_cats = {}
        for c in LAB_CATEGORIES:
            lab_cats[c['slug']] = LabTestCategory.objects.create(
                organization=org, name=c['name'], slug=c['slug'], display_order=c['order'])
        container_map = {'urine_24h': 'urine_cup', 'sterile': 'other', 'multiple': 'other'}
        valid_containers = {'edta', 'serum', 'citrate', 'heparin', 'fluoride', 'urine_cup', 'stool_cup', 'swab_kit', 'other'}
        self.lab_tests = {}
        for t in LAB_TESTS:
            container = container_map.get(t.get('container', 'other'), t.get('container', 'other'))
            if container not in valid_containers:
                container = 'other'
            self.lab_tests[t['code']] = LabTest.objects.create(
                organization=org, test_code=t['code'], name=t['name'],
                short_name=t.get('short_name', t['name'][:50]), category=lab_cats.get(t.get('category')),
                price=Decimal(t['price']), sample_type=t.get('sample_type', 'blood'),
                container_type=container, sample_volume=t.get('sample_volume', ''),
                fasting_required=t.get('fasting', False), fasting_hours=t.get('fasting_hours') or None,
                estimated_turnaround_hours=t.get('turnaround', 24),
                unit_of_measurement=t.get('unit', ''), normal_range_male=t.get('normal_male', ''),
                normal_range_female=t.get('normal_female', ''), normal_range_child=t.get('normal_child', ''),
                normal_range_general=t.get('normal_general', ''), methodology=t.get('methodology', ''),
                subcontract_price=Decimal(int(t['price'] * 0.6)),
            )
        panels = [
            ('BIL-PRENUP', 'Bilan prénuptial', ['HEM-GS', 'SERO-HIV', 'SERO-HBS', 'SERO-SYPH', 'HEM-ELPHB'], 25000),
            ('BIL-DIAB', 'Bilan diabète', ['BIO-GLU', 'HEM-HBA1C', 'BIO-CREAS', 'URO-CHIM'], 18000),
            ('BIL-LIPID', 'Bilan lipidique', ['BIO-CT', 'BIO-HDL', 'BIO-LDL', 'BIO-TG'], 15000),
            ('BIL-PRENAT', 'Bilan prénatal', ['HEM-NFS', 'HEM-GS', 'SERO-TOXO', 'SERO-RUBEO', 'SERO-HIV', 'SERO-HBS'], 30000),
            ('BIL-FIEVRE', 'Bilan fièvre', ['HEM-NFS', 'PARA-PALU', 'BIO-CRP'], 9000),
        ]
        self.panels = {}
        for code, name, codes, price in panels:
            p = LabTestPanel.objects.create(organization=org, code=code, name=name, price=Decimal(price))
            p.tests.set([self.lab_tests[c] for c in codes if c in self.lab_tests])
            self.panels[code] = p

        self.prescribers = [
            Prescriber.objects.create(organization=org, first_name=f, last_name=l, specialty=s, clinic_name=c,
                                      phone=ph, commission_rate=Decimal(cr))
            for f, l, s, c, ph, cr in [
                ('Arnaud', 'Ekotto', 'Médecin généraliste', 'Cabinet médical de Makepe (fictif)', '+237 600 10 00 01', 10),
                ('Sylvie', 'Mballa', 'Gynécologue', 'Clinique de la Rive (fictive)', '+237 600 10 00 02', 10),
                ('Joseph', 'Nkoulou', 'Interniste', 'Polyclinique du Wouri (fictive)', '+237 600 10 00 03', 5),
            ]
        ]
        self.subcontractors = []
        for name, city in [('Laboratoire Bio-Analyses Akwa (fictif)', 'Douala'),
                           ('Centre de Diagnostic du Littoral (fictif)', 'Douala')]:
            s = SubcontractorLab.objects.create(organization=org, name=name, city=city,
                                                phone='+237 600 20 00 0%d' % (len(self.subcontractors) + 1),
                                                email=f'contact{len(self.subcontractors) + 1}@labo-demo.example')
            SubcontractorContact.objects.create(subcontractor=s, first_name='Agathe', last_name='Mbia',
                                                role='Responsable', phone='+237 600 20 10 01', is_primary=True)
            for code in ['HEM-NFS', 'BIO-GLU', 'BIO-CREAS', 'SERO-HIV', 'HORM-TSH', 'HEM-HBA1C']:
                if code in self.lab_tests:
                    SubcontractorPrice.objects.create(subcontractor=s, lab_test=self.lab_tests[code],
                                                      price=Decimal(int(float(self.lab_tests[code].price) * 0.55)))
            self.subcontractors.append(s)

        # Imagerie
        img_cats = {}
        self.imaging = {}
        for cat, code, name, modality, price in IMAGING:
            if cat not in img_cats:
                img_cats[cat] = ImagingExamCategory.objects.create(organization=org, name=cat)
            self.imaging[code] = ImagingExamType.objects.create(
                organization=org, category=img_cats[cat], exam_code=code, name=name, modality=modality,
                price=Decimal(price), estimated_duration_minutes=20)

        # Vaccination
        vac_cats = {}
        self.vaccines = {}
        for cat, code, name, pop, price, doses, interval in VACCINES:
            if cat not in vac_cats:
                vac_cats[cat] = VaccineCategory.objects.create(organization=org, name=cat)
            self.vaccines[code] = VaccineType.objects.create(
                organization=org, category=vac_cats[cat], code=code, name=name, target_population=pop,
                is_billable=price > 0, price=Decimal(price), standard_doses_count=doses,
                dose_interval_days=interval or None)
        self.log(f'Catalogues : {len(self.lab_tests)} examens, {len(self.services)} actes, '
                 f'{len(self.imaging)} imageries, {len(self.vaccines)} vaccins')

    # ------------------------------------------------------------------ stock
    def _setup_stock(self):
        from apps.invoicing.models import Product, ProductBatch, ProductCategory
        from apps.laboratory.models import LabTestConsumable, ReagentQualityControl
        org = self.org
        admin = self.users['admin']
        self.meds = {}
        med_cat = self.cats['Médicaments']
        for i, (name, sub, price, cost, unit, threshold) in enumerate(MEDICATIONS, 1):
            cat = self.cats['Consommables'] if sub == 'Consommables' else med_cat
            p = Product.objects.create(
                organization=org, name=name, reference=f'PALM-MED-{i:03d}', product_type='physical',
                category=cat, warehouse=self.warehouse, price=Decimal(price), cost_price=Decimal(cost),
                base_unit=unit, sell_unit=unit, low_stock_threshold=threshold,
                description=sub, barcode=f'62{i:011d}',
            )
            # 1 a 2 lots ; quelques produits volontairement en stock bas / proche peremption
            nb = 2 if i % 3 else 1
            for b in range(nb):
                qty = self.rng.randint(threshold * 2, threshold * 6)
                if i in (6, 17, 23):
                    qty = max(1, threshold // 2)  # stock bas
                expiry = self.today + timedelta(days=self.rng.randint(240, 900))
                if i in (9, 21) and b == 0:
                    expiry = self.today + timedelta(days=self.rng.randint(15, 50))  # bientot perime
                batch = ProductBatch.objects.create(
                    organization=org, product=p, batch_number=f'L{self.today.year % 100}{i:03d}{b + 1}',
                    lot_number=f'FRN-{i:03d}-{b + 1}', quantity=qty, quantity_remaining=qty,
                    expiry_date=expiry, created_by=admin, status='available')
                self.backdate(ProductBatch, batch.pk, received_at=self.dt(self.today - timedelta(days=DAYS + 5 - b * 30), 10))
            self.meds[name] = Product.objects.get(pk=p.pk)

        self.reagents = {}
        for i, (name, test_code, tests, cost) in enumerate(REAGENTS, 1):
            p = Product.objects.create(
                organization=org, name=name, reference=f'PALM-REA-{i:03d}', product_type='physical',
                category=self.cats['Réactifs laboratoire'], warehouse=self.warehouse,
                price=Decimal(cost), cost_price=Decimal(cost), base_unit='box', sell_unit='box',
                low_stock_threshold=1, tests_per_unit=tests, description='Réactif laboratoire')
            opened = ProductBatch.objects.create(
                organization=org, product=p, batch_number=f'R{i:03d}A', quantity=1, quantity_remaining=1,
                expiry_date=self.today + timedelta(days=200), opened_at=timezone.now() - timedelta(days=self.rng.randint(3, 20)),
                opened_by=self.users['labo.kamga'], shelf_life_after_opening_days=60,
                tests_remaining=int(tests * self.rng.uniform(0.2, 0.8)), status='opened', created_by=admin)
            ProductBatch.objects.create(
                organization=org, product=p, batch_number=f'R{i:03d}B', quantity=2, quantity_remaining=2,
                expiry_date=self.today + timedelta(days=400), status='available', created_by=admin)
            if test_code in self.lab_tests:
                LabTestConsumable.objects.create(lab_test=self.lab_tests[test_code], product=p, quantity_per_test=Decimal('1'))
            ReagentQualityControl.objects.create(
                organization=org, batch=opened, performed_on=self.today - timedelta(days=self.rng.randint(1, 15)),
                performed_by=self.users['bio.ndongo'], control_type='control_serum',
                result='conform' if i != 4 else 'non_conform',
                notes='Contrôle à l\'ouverture du flacon' if i != 4 else 'Valeur hors limites, contrôle refait')
            self.reagents[test_code] = p
        self.log(f'Stock : {len(self.meds)} médicaments/consommables, {len(self.reagents)} réactifs')

    # ------------------------------------------------------------------ patients
    def _setup_patients(self):
        from apps.accounts.models import Client
        org = self.org
        self.patients = []
        used = set()
        rng = self.rng
        n = 42
        for i in range(n):
            female = i % 5 not in (1, 3)
            while True:
                first = rng.choice(FIRST_F if female else FIRST_M)
                last = rng.choice(LAST)
                if (first, last) not in used:
                    used.add((first, last))
                    break
            if i < 8:
                age = rng.randint(0, 12)  # enfants
            elif female and i < 18:
                age = rng.randint(20, 36)  # femmes en age de procreer
            else:
                age = rng.randint(18, 78)
            dob = self.today - timedelta(days=age * 365 + rng.randint(0, 364))
            # quelques anniversaires cette semaine pour le CRM
            if i in (11, 27):
                dob = date(self.today.year - age, self.today.month, min(28, self.today.day)) + timedelta(days=2)
                if dob > self.today:
                    dob = dob.replace(year=dob.year - 1)
            quartier = rng.choice(QUARTIERS)
            phone = f'+237 6{rng.randint(50, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)}'
            c = Client(
                organization=org, client_type='patient', name=f'{first} {last.upper()}',
                phone=phone, whatsapp=phone if rng.random() < 0.7 else '',
                email=f'patient{i + 1:02d}@exemple-patient.example' if rng.random() < 0.3 else '',
                address=f'{quartier}, Douala', date_of_birth=dob, gender='F' if female else 'M',
                blood_type=rng.choice(['O+', 'O+', 'A+', 'B+', 'AB+', 'O-', 'A-']),
                marital_status='single' if age < 25 else rng.choice(['married', 'married', 'single', 'widowed']),
                profession='Élève' if age < 18 else rng.choice(PROFESSIONS),
                allergies='Pénicilline' if i in (5, 19) else '',
                chronic_conditions={20: 'Hypertension artérielle', 21: 'Diabète de type 2', 30: 'Asthme',
                                    33: 'Hypertension artérielle, diabète de type 2'}.get(i, ''),
                emergency_contact_name=f'{rng.choice(FIRST_F + FIRST_M)} {last.upper()}',
                emergency_contact_phone=f'+237 6{rng.randint(50, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)}',
                has_privilege_card=i % 6 == 0,
                privilege_card_number=f'CP-PALM-{i + 1:04d}' if i % 6 == 0 else '',
                privilege_card_assigned_by=self.users['accueil.abena'] if i % 6 == 0 else None,
            )
            c._quartier = quartier
            c.save()
            created = self.dt(self.today - timedelta(days=rng.randint(5, DAYS + 150)), rng.randint(8, 16))
            if 30 <= i <= 39:
                created = self.dt(self.today - timedelta(days=rng.randint(100, 200)), rng.randint(8, 16))
            self.backdate(Client, c.pk, created_at=created,
                          privilege_card_assigned_at=created if c.has_privilege_card else None)
            c.created_at = created
            c._quartier = quartier
            self.patients.append(c)
        self.children = self.patients[:8]
        self.women = [p for p in self.patients[8:18] if p.gender == 'F']
        self.log(f'{len(self.patients)} patients fictifs créés')

    # ------------------------------------------------------------------ invoices
    def _invoice(self, patient, when, itype, lines, user, paid=True, method='cash', title=''):
        """lines: (description, qty, unit_price, product, service_code, service_type)"""
        from apps.invoicing.models import Invoice, InvoiceItem, Payment
        inv = Invoice(
            organization=self.org, client=patient, created_by=user, invoice_type=itype,
            title=title or {'healthcare_consultation': 'Consultation', 'healthcare_laboratory': 'Analyses laboratoire',
                            'healthcare_imaging': 'Imagerie', 'healthcare_pharmacy': 'Pharmacie',
                            'healthcare_maternity': 'Maternité', 'healthcare_vaccination': 'Vaccination'}.get(itype, 'Soins'),
            invoice_date=when.date(), due_date=when.date() + timedelta(days=7), subtotal=0, total_amount=0,
            status='draft', currency='XAF', payment_method=method,
        )
        inv._skip_stock_adjustment = True
        inv.save()
        for desc, qty, price, product, code, stype in lines:
            InvoiceItem.objects.create(
                invoice=inv, product=product, description=desc, quantity=Decimal(qty),
                unit_price=Decimal(price), total_price=Decimal(qty) * Decimal(price),
                service_code=code or '', service_type=stype or '', batch=None)
        inv.refresh_from_db()
        inv.recalculate_totals()
        inv.status = 'sent'
        inv._skip_stock_adjustment = True
        inv._old_status = 'sent'
        inv.save()
        if paid and inv.total_amount > 0:
            p = Payment(invoice=inv, created_by=user, amount=inv.total_amount, payment_date=when.date(),
                        payment_method=method, status='success',
                        reference_number=f'MOMO-{self.rng.randint(100000, 999999)}' if method == 'mobile_money' else '')
            p.save()
            self.backdate(Payment, p.pk, created_at=when + timedelta(minutes=5))
        self.backdate(Invoice, inv.pk, created_at=when)
        inv.refresh_from_db()
        self.invoices.append(inv)
        return inv

    def _method(self):
        return 'mobile_money' if self.rng.random() < 0.45 else 'cash'

    # ------------------------------------------------------------------ encounters
    def _visit(self, patient, when, vtype, status='completed', doctor=None, complaint='', priority='routine', vitals=None):
        from apps.patients.models import PatientVisit
        v = vitals or self._vitals(patient)
        visit = PatientVisit.objects.create(
            organization=self.org, visit_number=self.number('VIS', when.date()), patient=patient,
            visit_type=vtype, status=status, priority=priority, chief_complaint=complaint,
            vitals_weight=v['weight'], vitals_height=v['height'], vitals_temperature=v['temp'],
            vitals_systolic=v['sys'], vitals_diastolic=v['dia'], vitals_spo2=v['spo2'],
            assigned_doctor=doctor, registered_by=self.users['accueil.abena'], arrived_at=when,
            consultation_started_at=when + timedelta(minutes=25) if status not in ('registered', 'waiting_consultation') else None,
            consultation_ended_at=when + timedelta(minutes=45) if status == 'completed' else None,
            completed_at=when + timedelta(minutes=90) if status == 'completed' else None,
        )
        self.backdate(PatientVisit, visit.pk, created_at=when)
        return visit

    def _vitals(self, patient):
        rng = self.rng
        age = patient.get_age() or 30
        if age < 13:
            w = round(3.5 + age * 2.8 + rng.uniform(-1, 2), 1)
            h = round(50 + age * 6.5 + rng.uniform(-3, 3), 0)
        else:
            w = round(rng.uniform(52, 92), 1)
            h = round(rng.uniform(152, 186), 0)
        hta = 'Hypertension' in (patient.chronic_conditions or '')
        return {'weight': Decimal(str(w)), 'height': Decimal(str(h)),
                'temp': Decimal(str(round(rng.choice([36.6, 36.8, 37.0, 37.2, 38.1, 38.6, 39.2]), 1))),
                'sys': rng.randint(145, 170) if hta else rng.randint(105, 135),
                'dia': rng.randint(90, 105) if hta else rng.randint(65, 85),
                'spo2': rng.randint(95, 99), 'hr': rng.randint(64, 98), 'glu': Decimal(str(round(rng.uniform(0.8, 1.3), 2)))}

    def _consultation(self, patient, when, status='completed', visit=None, doctor=None, complaint=None):
        from apps.consultations.models import Consultation, Prescription, PrescriptionItem
        rng = self.rng
        age = patient.get_age() or 30
        if doctor is None:
            doctor = self.users['dr.tchoumi'] if age < 13 else rng.choice(self.doctors[:2] + [self.doctors[0]])
        cc, diag, icd = complaint or rng.choice(COMPLAINTS)
        if 'Hypertension' in (patient.chronic_conditions or '') and rng.random() < 0.6:
            cc, diag, icd = COMPLAINTS[3]
        if 'Diabète' in (patient.chronic_conditions or '') and rng.random() < 0.6:
            cc, diag, icd = COMPLAINTS[4]
        v = self._vitals(patient)
        done = status == 'completed'
        specialty = 'pediatrics' if doctor == self.users['dr.tchoumi'] else (
            'gynecology' if doctor == self.users['dr.essomba'] else 'general')
        fee_product = self.services['CONS-PED'] if specialty == 'pediatrics' else (
            self.services['CONS-SPE'] if specialty == 'gynecology' else self.services['CONS-MED'])
        c = Consultation(
            organization=self.org, consultation_number=self.number('CONS', when.date()), patient=patient,
            visit=visit, doctor=doctor, created_by=self.users['accueil.abena'], status=status,
            vitals_taken_by=rng.choice(self.nurses) if status not in ('waiting', 'vitals_pending') else None,
            vitals_taken_at=when + timedelta(minutes=10) if status not in ('waiting', 'vitals_pending') else None,
            completed_by=doctor if done else None, consultation_date=when,
            started_at=when + timedelta(minutes=25) if status in ('in_consultation', 'completed') else None,
            ended_at=when + timedelta(minutes=45) if done else None, fee=fee_product.price,
            temperature=v['temp'] if status not in ('waiting', 'vitals_pending') else None,
            blood_pressure_systolic=v['sys'] if status not in ('waiting', 'vitals_pending') else None,
            blood_pressure_diastolic=v['dia'] if status not in ('waiting', 'vitals_pending') else None,
            heart_rate=v['hr'] if status not in ('waiting', 'vitals_pending') else None,
            oxygen_saturation=v['spo2'] if status not in ('waiting', 'vitals_pending') else None,
            weight=v['weight'] if status not in ('waiting', 'vitals_pending') else None,
            height=v['height'] if status not in ('waiting', 'vitals_pending') else None,
            chief_complaint=cc,
            history_of_present_illness=f'{cc}. Pas d\'automédication rapportée.' if done else '',
            antecedents_medical=patient.chronic_conditions or 'RAS',
            physical_examination='Patient conscient, bien orienté. Examen cardio-pulmonaire normal.' if done else '',
            diagnosis=diag if done else '', diagnosis_codes=icd if done else '',
            treatment_plan='Traitement symptomatique, revoir si persistance.' if done else '',
            follow_up_required=done and rng.random() < 0.35,
            follow_up_date=(when.date() + timedelta(days=rng.choice([7, 14, 30]))) if done and rng.random() < 0.35 else None,
            specialty=specialty, practitioner_name=f'Dr {doctor.first_name} {doctor.last_name}',
            patient_instructions='Bien s\'hydrater, respecter la posologie.' if done else '',
        )
        c.save()
        self.backdate(Consultation, c.pk, created_at=when)
        inv = None
        if status != 'cancelled':
            inv = self._invoice(patient, when, 'healthcare_consultation',
                                [(fee_product.name, 1, fee_product.price, fee_product, fee_product.reference, None)],
                                self.users['accueil.abena'], paid=True, method=self._method())
            Consultation.objects.filter(pk=c.pk).update(consultation_invoice=inv)
            if visit:
                type(visit).objects.filter(pk=visit.pk).update(consultation_invoice=inv)
        rx = None
        if done:
            rx = Prescription.objects.create(
                organization=self.org, prescription_number=self.number('RX', when.date()), consultation=c,
                patient=patient, prescriber=doctor, created_user=doctor, prescribed_date=when,
                valid_until=when.date() + timedelta(days=30), status='pending')
            self.backdate(Prescription, rx.pk, created_at=when)
            picks = self._meds_for(diag)
            for med_name, dosage, freq, dur, qty in picks:
                PrescriptionItem.objects.create(
                    prescription=rx, medication=self.meds.get(med_name), dosage=dosage, frequency=freq,
                    duration=dur, route='oral', quantity_prescribed=qty, instructions='Après les repas')
        return c, rx, inv

    def _meds_for(self, diag):
        table = {
            'Paludisme simple': [('Artéméther-Luméfantrine 80/480 - B/6', '1 cp', '2 fois/jour', '3 jours', 1),
                                 ('Paracétamol 1 g - B/8', '1 cp', '3 fois/jour', '3 jours', 1)],
            'Infection respiratoire aiguë': [('Amoxicilline 500 mg - B/12', '1 gél', '3 fois/jour', '7 jours', 2),
                                             ('Paracétamol 500 mg - B/20', '1 cp', '3 fois/jour', '5 jours', 1)],
            'Gastrite': [('Oméprazole 20 mg - B/14', '1 gél', '1 fois/jour', '14 jours', 1),
                         ('Phloroglucinol 80 mg - B/10', '1 cp', 'si douleur', '5 jours', 1)],
            'Hypertension artérielle essentielle': [('Amlodipine 5 mg - B/30', '1 cp', '1 fois/jour', '30 jours', 1)],
            'Diabète de type 2 déséquilibré': [('Metformine 850 mg - B/30', '1 cp', '2 fois/jour', '30 jours', 2)],
            'Infection urinaire basse': [('Ciprofloxacine 500 mg - B/10', '1 cp', '2 fois/jour', '5 jours', 1)],
            'Gastro-entérite aiguë': [('SRO sachets - B/10', '1 sachet', 'après chaque selle', '3 jours', 1),
                                      ('Métronidazole 500 mg - B/20', '1 cp', '3 fois/jour', '5 jours', 1)],
            'Gonarthrose': [('Ibuprofène 400 mg - B/20', '1 cp', '2 fois/jour', '7 jours', 1)],
            'Anémie à explorer': [('Fer + Acide folique - B/30', '1 cp', '1 fois/jour', '30 jours', 1)],
            'Dermatose prurigineuse': [('Loratadine 10 mg - B/10', '1 cp', '1 fois/jour', '10 jours', 1)],
            'Angine': [('Amoxicilline-Acide clavulanique 1 g - B/12', '1 cp', '2 fois/jour', '6 jours', 1),
                       ('Paracétamol 1 g - B/8', '1 cp', '3 fois/jour', '3 jours', 1)],
        }
        return table.get(diag, [('Vitamine C 500 mg - B/20', '1 cp', '1 fois/jour', '10 jours', 1)])

    def _dispense(self, patient, when, items, rx=None, visit=None):
        """items: (Product, qty, dosage)"""
        from apps.pharmacy.models import PharmacyDispensing, DispensingItem
        pharma = self.users['pharma.ekambi']
        d = PharmacyDispensing.objects.create(
            organization=self.org, dispensing_number=self.number('DISP', when.date()), patient=patient,
            visit=visit, dispensed_at=when, status='pending', dispensed_by=pharma,
            counseling_provided=True, counseling_notes='Posologie expliquée au patient.')
        lines = []
        for prod, qty, dosage in items:
            prod.refresh_from_db()
            if prod.stock_quantity < qty:
                continue
            DispensingItem.objects.create(dispensing=d, medication=prod, quantity_dispensed=Decimal(qty),
                                          unit_cost=prod.cost_price or Decimal('0'), unit_price=prod.price,
                                          total_price=Decimal(qty) * prod.price, dosage_instructions=dosage)
            lines.append((prod.name, qty, prod.price, prod, prod.reference, None))
        if not lines:
            PharmacyDispensing.objects.filter(pk=d.pk).update(status='cancelled')
            return None
        # Vente au comptoir (sans patient) : toujours payée sur place (même tirage aléatoire conservé)
        paye = self.rng.random() < 0.92 or patient is None
        inv = self._invoice(patient, when, 'healthcare_pharmacy', lines, pharma, paid=paye,
                            method=self._method())
        PharmacyDispensing.objects.filter(pk=d.pk).update(status='dispensed', pharmacy_invoice=inv)
        self.backdate(PharmacyDispensing, d.pk, created_at=when)
        if rx is not None:
            from apps.consultations.models import Prescription
            rx.items.update(quantity_dispensed=models_F('quantity_prescribed'), is_dispensed=True)
            Prescription.objects.filter(pk=rx.pk).update(status='filled', pharmacy_dispensing=d)
        return d

    def _range(self, txt):
        try:
            txt = (txt or '').replace(',', '.').replace(' ', '')
            if '-' in txt:
                a, b = txt.split('-')[:2]
                return float(a), float(b)
        except Exception:
            pass
        return None

    def _lab_order(self, patient, when, codes, status, visit=None, prescriber=None, panel=None, paid=True):
        from apps.laboratory.models import LabOrder, LabOrderItem, LabResultValue
        rng = self.rng
        tech = self.users['labo.kamga']
        bio = self.users['bio.ndongo']
        tests = [self.lab_tests[c] for c in codes if c in self.lab_tests]
        if panel:
            tests = list(panel.tests.all())
        total = sum(t.price for t in tests) if not panel else panel.price
        collected = status in ('sample_collected', 'in_progress', 'completed', 'results_ready', 'results_delivered')
        resulted = status in ('completed', 'results_ready', 'results_delivered')
        verified = status in ('results_ready', 'results_delivered')
        o = LabOrder.objects.create(
            organization=self.org, order_number=self.number('LAB', when.date()), patient=patient, visit=visit,
            order_date=when, status=status, priority='urgent' if rng.random() < 0.15 else 'routine',
            clinical_notes='Fièvre à explorer' if 'PARA-PALU' in codes else '', total_price=total,
            payment_method=self._method(), ordered_by=self.users['accueil.abena'], prescriber=prescriber,
            sample_collected_at=when + timedelta(minutes=15) if collected else None,
            sample_collected_by=tech if collected else None,
            results_completed_at=when + timedelta(hours=3) if resulted else None,
            results_entered_by=tech if resulted else None,
            results_verified_by=bio if verified else None,
            results_verified_at=when + timedelta(hours=4) if verified else None,
            notification_sent=status == 'results_delivered',
            biologist_diagnosis='Résultats commentés au patient.' if verified else '',
            diagnosed_by=bio if verified else None, diagnosed_at=when + timedelta(hours=4) if verified else None,
        )
        self.backdate(LabOrder, o.pk, created_at=when)
        sex = patient.gender
        for t in tests:
            rv, rn, abn, flag = '', None, 'normal', False
            if resulted:
                rng_txt = t.normal_range_female if sex == 'F' else t.normal_range_male
                rr = self._range(rng_txt or t.normal_range_general)
                if rr:
                    lo, hi = rr
                    if rng.random() < 0.22:
                        val = hi * rng.uniform(1.1, 1.6) if rng.random() < 0.7 else lo * rng.uniform(0.6, 0.9)
                    else:
                        val = rng.uniform(lo, hi)
                    val = round(val, 2)
                    rn = Decimal(str(val))
                    rv = str(val)
                    if val > hi:
                        abn, flag = 'high', True
                    elif val < lo:
                        abn, flag = 'low', True
                elif t.test_code == 'PARA-PALU':
                    pos = rng.random() < 0.35
                    rv = 'Positif (Plasmodium falciparum, ++)' if pos else 'Négatif'
                    flag = pos
                    abn = 'high' if pos else 'normal'
                elif t.test_code == 'HEM-GS':
                    rv = rng.choice(['O Rhésus +', 'A Rhésus +', 'B Rhésus +', 'O Rhésus -'])
                else:
                    pos = rng.random() < 0.06
                    rv = 'Positif' if pos else 'Négatif'
                    flag = pos
                    abn = 'high' if pos else 'normal'
            item = LabOrderItem.objects.create(
                lab_order=o, lab_test=t, panel=panel, price=t.price if not panel else Decimal('0'),
                result_value=rv, result_numeric=rn, abnormality_type=abn, is_abnormal=flag,
                is_critical=False, sample_collected_at=when + timedelta(minutes=15) if collected else None,
                sample_collected_by=tech if collected else None,
                result_entered_at=when + timedelta(hours=3) if resulted else None,
                result_verified_at=when + timedelta(hours=4) if verified else None,
                verified_by=bio if verified else None,
                interpretation='Valeur à contrôler' if flag else '')
            if resulted:
                for prm in t.parameters.filter(is_active=True):
                    if prm.value_type != 'numeric':
                        LabResultValue.objects.create(order_item=item, parameter=prm,
                                                      result_text='Négatif', flag='N', entered_by=tech)
                        continue
                    lo = prm.adult_ref_min_female if sex == 'F' and prm.adult_ref_min_female is not None else (
                        prm.adult_ref_min_male if prm.adult_ref_min_male is not None else prm.adult_ref_min_general)
                    hi = prm.adult_ref_max_female if sex == 'F' and prm.adult_ref_max_female is not None else (
                        prm.adult_ref_max_male if prm.adult_ref_max_male is not None else prm.adult_ref_max_general)
                    if lo is None or hi is None:
                        continue
                    lo, hi = float(lo), float(hi)
                    out = rng.random() < 0.12
                    val = hi * rng.uniform(1.05, 1.3) if out else rng.uniform(lo, hi)
                    LabResultValue.objects.create(
                        order_item=item, parameter=prm, result_numeric=Decimal(str(round(val, prm.decimal_places or 1))),
                        flag='H' if out else 'N', entered_by=tech)
        if status != 'cancelled':
            lines = [(t.name, 1, t.price, None, t.test_code, 'laboratory') for t in tests] if not panel else \
                [(panel.name, 1, panel.price, None, panel.code, 'laboratory')]
            inv = self._invoice(patient, when, 'healthcare_laboratory', lines, self.users['accueil.abena'],
                                paid=paid, method=self._method())
            LabOrder.objects.filter(pk=o.pk).update(lab_invoice=inv)
        return o

    def _imaging_order(self, patient, when, code, status, visit=None, prescriber=None):
        from apps.imaging.models import ImagingOrder, ImagingOrderItem
        exam = self.imaging[code]
        done = status in ('results_ready', 'results_delivered')
        o = ImagingOrder.objects.create(
            organization=self.org, order_number=self.number('IMG', when.date()), patient=patient, visit=visit,
            order_date=when, status=status, total_price=exam.price, payment_method=self._method(),
            ordered_by=self.users['accueil.abena'], prescriber=prescriber,
            results_completed_at=when + timedelta(hours=2) if done else None,
            results_entered_by=self.users['dr.essomba'] if done else None,
            results_delivered_at=when + timedelta(hours=5) if status == 'results_delivered' else None,
        )
        self.backdate(ImagingOrder, o.pk, created_at=when)
        reports = {
            'ECHO-ABD': 'Foie de taille normale, échostructure homogène. Vésicule alithiasique. Reins sans dilatation. Conclusion : échographie abdominale normale.',
            'ECHO-PELV': 'Utérus antéversé de taille normale. Ovaires d\'aspect normal. Pas d\'épanchement. Conclusion : examen normal.',
            'ECHO-OBS': 'Grossesse monofœtale évolutive. Activité cardiaque présente. Biométrie conforme au terme. Placenta fundique.',
            'ECHO-THY': 'Thyroïde de taille normale. Nodule isoéchogène lobaire droit de 6 mm, TI-RADS 2.',
            'RX-THX': 'Champs pulmonaires clairs. Pas d\'opacité parenchymateuse. Index cardio-thoracique normal.',
            'RX-GEN': 'Pincement fémoro-tibial interne. Ostéophytes marginaux. Conclusion : gonarthrose débutante.',
            'RX-RACH': 'Discopathie L4-L5. Pas de lésion osseuse suspecte.',
        }
        ImagingOrderItem.objects.create(
            imaging_order=o, exam_type=exam, price=exam.price,
            report_text=reports.get(code, '') if done else '',
            performed_at=when + timedelta(minutes=40) if status != 'prescribed' else None,
            performed_by=self.users['dr.essomba'] if status != 'prescribed' else None,
            report_entered_at=when + timedelta(hours=2) if done else None,
            report_entered_by=self.users['dr.essomba'] if done else None)
        if status != 'cancelled':
            inv = self._invoice(patient, when, 'healthcare_imaging',
                                [(exam.name, 1, exam.price, None, exam.exam_code, 'imaging')],
                                self.users['accueil.abena'], paid=True, method=self._method())
            ImagingOrder.objects.filter(pk=o.pk).update(imaging_invoice=inv)
        return o

    def _vaccinate(self, patient, when, code, dose=1, pregnancy=None):
        from apps.vaccination.models import VaccinationRecord
        vt = self.vaccines[code]
        inv = None
        if vt.is_billable:
            inv = self._invoice(patient, when, 'healthcare_vaccination',
                                [(vt.name, 1, vt.price, None, vt.code, None)], self.users['inf.bassa'],
                                paid=True, method=self._method())
        nxt = when.date() + timedelta(days=vt.dose_interval_days) if vt.dose_interval_days and dose < vt.standard_doses_count else None
        r = VaccinationRecord.objects.create(
            organization=self.org, patient=patient, vaccine_type=vt, pregnancy=pregnancy, dose_number=dose,
            administered_date=when, administered_by=self.users['inf.bassa'],
            batch_number=f'VAC-{code}-{self.rng.randint(1000, 9999)}', next_dose_due_date=nxt, invoice=inv)
        self.backdate(VaccinationRecord, r.pk, created_at=when)
        return r

    # ------------------------------------------------------------------ history
    def _simulate_history(self):
        rng = self.rng
        self.invoices = []
        self.history = []  # (patient, when, kind)
        lab_status_pool = ['results_delivered'] * 6 + ['results_ready'] * 2 + ['completed', 'cancelled']
        for day_offset in range(DAYS, 0, -1):
            day = self.today - timedelta(days=day_offset)
            weekday = day.weekday()
            n = rng.randint(3, 6) if weekday < 5 else rng.randint(1, 3)
            if weekday == 6:
                n = rng.randint(0, 1)
            todays = rng.sample(self.patients, n)
            for patient in todays:
                if patient.created_at.date() > day:
                    continue
                idx = self.patients.index(patient)
                # Patients « à relancer » (dernière venue il y a 3 à 6 semaines) et
                # patients perdus de vue (aucune venue sur la période) pour le Suivi patients.
                if 30 <= idx <= 34 and day_offset < 22:
                    continue
                if 36 <= idx <= 39:
                    continue
                when = self.dt(day, rng.randint(8, 16), rng.choice([0, 10, 20, 30, 40, 50]))
                kind = rng.choices(['consult', 'lab', 'pharmacy', 'imaging'], weights=[55, 25, 12, 8])[0]
                if kind == 'consult':
                    visit = self._visit(patient, when, 'consultation', complaint='')
                    c, rx, _ = self._consultation(patient, when, 'completed', visit=visit)
                    type(visit).objects.filter(pk=visit.pk).update(chief_complaint=c.chief_complaint,
                                                                   assigned_doctor=c.doctor)
                    if rng.random() < 0.55:
                        codes = rng.choice([['HEM-NFS', 'PARA-PALU'], ['BIO-GLU', 'BIO-CREAS'], ['BACT-ECBU'],
                                            ['HEM-NFS', 'BIO-CRP'], ['BIO-GLU', 'HEM-HBA1C'], ['SERO-HBS', 'SERO-HIV']])
                        self._lab_order(patient, when + timedelta(minutes=50), codes,
                                        rng.choice(lab_status_pool), visit=visit)
                    if rng.random() < 0.12:
                        self._imaging_order(patient, when + timedelta(minutes=55),
                                            rng.choice(['ECHO-ABD', 'RX-THX', 'RX-GEN', 'ECHO-PELV']),
                                            rng.choice(['results_delivered', 'results_delivered', 'results_ready']),
                                            visit=visit)
                    if rx and rng.random() < 0.8:
                        items = [(self.meds[i.medication.name], int(i.quantity_prescribed), f'{i.dosage} {i.frequency}')
                                 for i in rx.items.all() if i.medication]
                        self._dispense(patient, when + timedelta(minutes=70), items, rx=rx, visit=visit)
                elif kind == 'lab':
                    visit = self._visit(patient, when, 'laboratory', complaint='Analyses sur prescription')
                    presc = rng.choice(self.prescribers) if rng.random() < 0.5 else None
                    if rng.random() < 0.3:
                        self._lab_order(patient, when, [], rng.choice(lab_status_pool[:-1]), visit=visit,
                                        prescriber=presc, panel=rng.choice(list(self.panels.values())))
                    else:
                        codes = rng.sample(['HEM-NFS', 'BIO-GLU', 'BIO-CREAS', 'BIO-CT', 'BIO-TG', 'HORM-TSH',
                                            'HORM-PSA', 'SERO-TOXO', 'BIO-UREE', 'BIO-AU', 'HEM-VS'], rng.randint(1, 4))
                        self._lab_order(patient, when, codes, rng.choice(lab_status_pool), visit=visit, prescriber=presc)
                elif kind == 'pharmacy':
                    meds = rng.sample(list(self.meds.values())[:25], rng.randint(1, 3))
                    self._dispense(patient, when, [(m, rng.randint(1, 2), 'Selon prescription externe') for m in meds])
                else:
                    visit = self._visit(patient, when, 'imaging', complaint='Examen d\'imagerie prescrit')
                    self._imaging_order(patient, when, rng.choice(list(self.imaging.keys())),
                                        rng.choice(['results_delivered', 'results_ready']), visit=visit,
                                        prescriber=rng.choice(self.prescribers) if rng.random() < 0.6 else None)
                self.history.append((patient, when, kind))
            # Ventes comptoir sans fiche patient
            if weekday < 6 and rng.random() < 0.4:
                when = self.dt(day, rng.randint(9, 18))
                m = rng.choice(list(self.meds.values())[:22])
                self._dispense(None, when, [(m, 1, 'Vente comptoir')])
        # Patients perdus de vue : une seule consultation il y a 2 à 3 mois.
        for p in self.patients[36:40]:
            when = self.dt(self.today - timedelta(days=rng.randint(65, 85)), 10, 30)
            visit = self._visit(p, when, 'consultation')
            self._consultation(p, when, 'completed', visit=visit)
        # Vaccinations (enfants PEV + adultes)
        for child in self.children:
            base = self.today - timedelta(days=rng.randint(30, DAYS))
            self._vaccinate(child, self.dt(base, 9), 'PENTA', dose=1)
            if rng.random() < 0.7:
                self._vaccinate(child, self.dt(base + timedelta(days=28), 9), 'PENTA', dose=2)
            if (child.get_age() or 0) >= 1 and rng.random() < 0.6:
                self._vaccinate(child, self.dt(base + timedelta(days=3), 10), 'ROR', dose=1)
        for adult in rng.sample(self.patients[18:], 7):
            when = self.dt(self.today - timedelta(days=rng.randint(3, DAYS)), 11)
            self._vaccinate(adult, when, rng.choice(['HEPB', 'TYPH', 'FJ']))
        # Sous-traitance : quelques commandes de laboratoires partenaires
        from apps.laboratory.models import SubcontractorPatient, LabOrder
        sub = self.subcontractors[0]
        for i, (f, l) in enumerate([('Rosine', 'Etame'), ('Gilbert', 'Mouelle'), ('Prisca', 'Ndedi')]):
            sp = SubcontractorPatient.objects.create(subcontractor=sub, first_name=f, last_name=l,
                                                     age=self.rng.randint(25, 60), gender='F' if i != 1 else 'M',
                                                     external_id=f'EXT-{100 + i}')
            ext_client = self._external_client(f, l)
            when = self.dt(self.today - timedelta(days=rng.randint(2, 20)), 10)
            o = self._lab_order(ext_client, when, ['HEM-NFS', 'BIO-GLU'], 'results_delivered', paid=False)
            LabOrder.objects.filter(pk=o.pk).update(subcontractor=sub, subcontractor_patient=sp)
        self.log(f'Historique : {len(self.history)} passages sur {DAYS} jours, {len(self.invoices)} factures')

    def _external_client(self, first, last):
        from apps.accounts.models import Client
        c = Client(organization=self.org, client_type='patient', name=f'{first} {last.upper()}',
                   registration_source='external', referring_hospital=self.subcontractors[0].name, gender='F')
        c.save()
        return c

    # ------------------------------------------------------------------ today
    def _simulate_today(self):
        """File d'attente du jour : visites a tous les stades du parcours."""
        rng = self.rng
        now = timezone.localtime()
        # Les heures d'arrivée suivent l'heure réelle de génération : la file
        # d'attente reste crédible quelle que soit l'heure de la démo.
        # Aucun horodatage (arrivée, consultation, labo, pharmacie) ne doit dépasser
        # l'heure de génération : la plage fait au moins 2 h 30, quitte à commencer
        # avant 07:00 si la démo est réinitialisée tôt le matin.
        span_end = now - timedelta(minutes=5)
        span_start = max(self.dt(self.today, 7, 0), span_end - timedelta(minutes=25 * (12 - 1)))
        if span_end - span_start < timedelta(minutes=150):
            span_start = span_end - timedelta(minutes=150)
        step = (span_end - span_start) / 11
        scenario = [
            ('completed', 'consultation', 'completed'),
            ('completed', 'consultation', 'completed'),
            ('at_pharmacy', 'consultation', 'completed'),
            ('waiting_pharmacy', 'consultation', 'completed'),
            ('waiting_results', 'laboratory', None),
            ('in_lab', 'laboratory', None),
            ('waiting_lab', 'consultation', 'completed'),
            ('in_consultation', 'consultation', 'in_consultation'),
            ('waiting_consultation', 'consultation', 'ready_for_doctor'),
            ('registered', 'consultation', 'vitals_pending'),
            ('registered', 'consultation', 'waiting'),
            ('registered', 'vaccination', None),
        ]
        pool = [p for i, p in enumerate(self.patients) if p not in self.children[:2] and not 30 <= i <= 39]
        chosen = rng.sample(pool, len(scenario) - 1) + [self.children[0]]
        for i, ((vstatus, vtype, cstatus), patient) in enumerate(zip(scenario, chosen)):
            when = span_start + step * i
            priority = 'urgent' if i in (7, 9) else 'routine'
            visit = self._visit(patient, when, vtype, status=vstatus, priority=priority,
                                complaint='Fièvre et céphalées' if vtype == 'consultation' else '')
            if cstatus:
                c, rx, _ = self._consultation(patient, when, cstatus, visit=visit)
                type(visit).objects.filter(pk=visit.pk).update(chief_complaint=c.chief_complaint,
                                                               assigned_doctor=c.doctor)
                if vstatus == 'at_pharmacy' and rx:
                    items = [(self.meds[it.medication.name], int(it.quantity_prescribed), it.dosage)
                             for it in rx.items.all() if it.medication]
                    self._dispense(patient, when + timedelta(minutes=60), items, rx=rx, visit=visit)
                if vstatus == 'waiting_lab':
                    self._lab_order(patient, when + timedelta(minutes=50), ['HEM-NFS', 'PARA-PALU'], 'pending', visit=visit)
            if vstatus == 'waiting_results':
                self._lab_order(patient, when, ['BIO-GLU', 'BIO-CREAS', 'BIO-UREE'], 'in_progress', visit=visit)
            if vstatus == 'in_lab':
                self._lab_order(patient, when, ['HEM-NFS', 'BIO-CRP'], 'sample_collected', visit=visit)
            if vtype == 'vaccination':
                pass
        # Resultats du jour prets / un imagerie prescrite
        p = rng.choice(self.patients[18:])
        self._lab_order(p, span_start + step, ['HORM-TSH', 'BIO-CT'], 'results_ready')
        self._imaging_order(rng.choice(self.patients[18:]), span_start + step * 4, 'ECHO-ABD', 'prescribed')
        self._imaging_order(rng.choice(self.women), span_start + step * 6, 'ECHO-OBS', 'in_progress')
        self.log('File d\'attente du jour créée')

    # ------------------------------------------------------------------ maternity
    def _setup_maternity(self):
        from apps.maternity.models import PregnancyRecord, PrenatalVisit, Delivery, Newborn, PostnatalVisit
        from apps.accounts.models import Client
        rng = self.rng
        gyneco = self.users['dr.essomba']
        women = self.women[:6]
        self.pregnancies = []
        for i, w in enumerate(women):
            weeks = [10, 18, 24, 31, 36, 41][i]
            lmp = self.today - timedelta(weeks=weeks)
            status = 'delivered' if i == 5 else 'ongoing'
            preg = PregnancyRecord.objects.create(
                organization=self.org, patient=w, lmp_date=lmp, expected_delivery_date=lmp + timedelta(days=280),
                gravidity=rng.randint(1, 4), parity=rng.randint(0, 2),
                risk_factors='Antécédent de césarienne' if i == 3 else ('HTA gravidique à surveiller' if i == 4 else ''),
                referring_doctor=gyneco, status=status)
            self.pregnancies.append(preg)
            nb_visits = max(1, min(5, weeks // 8))
            for k in range(nb_visits):
                ga = max(8, weeks - 1 - (nb_visits - 1 - k) * 6)
                vdate = lmp + timedelta(weeks=ga)
                if vdate > self.today:
                    continue
                when = self.dt(vdate, 10)
                inv = self._invoice(w, when, 'healthcare_maternity',
                                    [('Consultation prénatale (CPN)', 1, self.services['CPN'].price, self.services['CPN'], 'CPN', None)],
                                    gyneco, paid=True, method=self._method())
                PrenatalVisit.objects.create(
                    pregnancy=preg, visit_date=self.dt(vdate, 10), gestational_age_weeks=ga,
                    weight=Decimal(str(round(58 + ga * 0.35 + rng.uniform(-2, 2), 1))),
                    blood_pressure_systolic=rng.randint(105, 140 if i == 4 else 125),
                    blood_pressure_diastolic=rng.randint(65, 92 if i == 4 else 82),
                    fundal_height=Decimal(str(max(0, ga - 4))) if ga > 16 else None,
                    fetal_heart_rate=rng.randint(130, 155) if ga > 12 else None,
                    edema=i == 4 and k == nb_visits - 1, fetal_movements=ga > 20,
                    urine_test_results='Albumine : traces' if i == 4 else 'RAS', doctor=gyneco,
                    notes='Évolution satisfaisante.', next_visit_date=vdate + timedelta(weeks=4),
                    visit_invoice=inv)
            if i in (0, 1):
                self._lab_order(w, self.dt(lmp + timedelta(weeks=max(8, weeks - 2)), 9), [], 'results_delivered',
                                panel=self.panels['BIL-PRENAT'])
            if weeks >= 18:
                self._vaccinate(w, self.dt(lmp + timedelta(weeks=20), 11) if lmp + timedelta(weeks=20) <= self.today
                                else self.dt(self.today - timedelta(days=3), 11), 'VAT', dose=1, pregnancy=preg)
            if i == 5:
                ddate = self.today - timedelta(days=6)
                inv = self._invoice(w, self.dt(ddate, 4), 'healthcare_maternity',
                                    [('Forfait accouchement voie basse', 1, self.services['ACCOUCH'].price,
                                      self.services['ACCOUCH'], 'ACCOUCH', None)], gyneco, paid=True, method='mobile_money')
                hosp = self._hospitalize(w, self.dt(ddate - timedelta(days=1), 22), 'Travail à terme',
                                         'Accouchement eutocique', ddate + timedelta(days=2), bed='MAT-02')
                dlv = Delivery.objects.create(
                    pregnancy=preg, delivery_date=self.dt(ddate, 3, 40), delivery_type='vaginal',
                    labor_duration_hours=Decimal('7.5'), complications='',
                    attending_staff='Dr Paul Essomba, Estelle Ngo Bassa (sage-femme)',
                    mother_condition_after='Bon état général', hospitalization=hosp, delivery_invoice=inv)
                last = w.name.split(' ', 1)[1]
                baby = Client(organization=self.org, client_type='patient', name=f'Bébé {last}',
                              phone=w.phone, gender='M', date_of_birth=ddate, address=w.address)
                baby.save()
                nb = Newborn.objects.create(delivery=dlv, name=f'Bébé {last}', sex='M', birth_weight_grams=3250,
                                            birth_height_cm=Decimal('49.5'), head_circumference_cm=Decimal('34'),
                                            apgar_score_1min=8, apgar_score_5min=9, apgar_score_10min=10,
                                            condition_at_birth='Bonne', feeding_type='breast',
                                            birth_vaccinations='BCG, VPO 0', patient_record=baby)
                self._vaccinate(baby, self.dt(ddate + timedelta(days=1), 9), 'BCG')
                PostnatalVisit.objects.create(
                    delivery=dlv, newborn=nb, visit_date=self.dt(self.today - timedelta(days=1), 10), days_after_delivery=5,
                    mother_condition='Bonne involution utérine', mother_weight=Decimal('63.0'),
                    mother_blood_pressure_systolic=118, mother_blood_pressure_diastolic=76,
                    newborn_weight_grams=3300, feeding_status='breast', doctor=gyneco,
                    notes='Allaitement bien conduit.', next_visit_date=self.today + timedelta(days=35))
                PregnancyRecord.objects.filter(pk=preg.pk).update(status='delivered')
        self.log(f'Maternité : {len(self.pregnancies)} grossesses suivies')

    # ------------------------------------------------------------------ hospitalizations
    def _hospitalize(self, patient, admitted, reason, diagnosis, discharge=None, bed='A-01', status=None):
        from apps.hospitalizations.models import Hospitalization
        h = Hospitalization.objects.create(
            organization=self.org, patient=patient, admitting_doctor=self.users['dr.mbarga'],
            discharging_doctor=self.users['dr.mbarga'] if discharge else None, admission_date=admitted,
            discharge_date=self.dt(discharge, 11) if discharge else None, bed_number=bed,
            admission_reason=reason, diagnosis=diagnosis,
            treatment_during_stay='Réhydratation IV, antipaludique injectable, surveillance des constantes.',
            discharge_summary='Évolution favorable, sortie autorisée.' if discharge else '',
            follow_up_instructions='Contrôle en consultation dans 7 jours.' if discharge else '',
            next_appointment_date=(discharge + timedelta(days=7)) if discharge else None,
            status=status or ('discharged' if discharge else 'admitted'))
        self.backdate(Hospitalization, h.pk, created_at=admitted)
        return h

    def _setup_hospitalizations(self):
        rng = self.rng
        cases = [
            ('Paludisme grave avec vomissements', 'Paludisme grave', 2),
            ('Déshydratation sur gastro-entérite', 'Gastro-entérite aiguë sévère', 1),
            ('Crise hypertensive', 'HTA sévère', 3),
            ('Pneumopathie fébrile', 'Pneumopathie bactérienne', 4),
        ]
        for i, (reason, diag, los) in enumerate(cases):
            p = self.patients[20 + i * 3]
            adm_day = self.today - timedelta(days=rng.randint(8, 45))
            h = self._hospitalize(p, self.dt(adm_day, 14), reason, diag, adm_day + timedelta(days=los), bed=f'B-0{i + 1}')
            hj = self.services.get('HOSP-JOUR')
            self._invoice(p, self.dt(adm_day + timedelta(days=los), 11), 'healthcare_consultation',
                          [(hj.name, los, hj.price, hj, hj.reference, None),
                           (self.services['HOSP-CATH'].name, 1, self.services['HOSP-CATH'].price,
                            self.services['HOSP-CATH'], 'HOSP-CATH', None)],
                          self.users['caisse.mvondo'], paid=True, method=self._method(), title='Hospitalisation')
        # 2 patients actuellement hospitalises
        self._hospitalize(self.patients[35], self.dt(self.today - timedelta(days=1), 18),
                          'Fièvre persistante, altération de l\'état général', 'Paludisme grave (en cours)', bed='B-05')
        self._hospitalize(self.children[2], self.passe(self.dt(self.today, 7, 30), timedelta(hours=2)), 'Déshydratation modérée',
                          'Gastro-entérite aiguë', bed='PED-01')
        self.log('Hospitalisations créées')

    # ------------------------------------------------------------------ documents
    def _setup_documents(self):
        from apps.medical_documents.models import MedicalDocument
        from apps.consultations.models import Consultation
        rng = self.rng
        cons = list(Consultation.objects.filter(organization=self.org, status='completed').order_by('-consultation_date')[:12])
        docs = 0
        for i, c in enumerate(cons[:8]):
            kind = ['rest_note', 'referral', 'nursing_care', 'rest_note', 'referral_counter_referral',
                    'rest_note', 'nursing_care', 'referral'][i]
            d = c.consultation_date.date()
            kwargs = dict(organization=self.org, document_type=kind, patient=c.patient, consultation=c,
                          issued_by=c.doctor, issue_date=d, notes='')
            if kind == 'rest_note':
                days = rng.choice([2, 3, 5])
                kwargs.update(rest_start_date=d, rest_end_date=d + timedelta(days=days - 1), rest_days=days,
                              rest_reason=c.diagnosis or 'Raison médicale')
            elif kind in ('referral', 'referral_counter_referral'):
                kwargs.update(referred_to='Hôpital de district (fictif) - service de cardiologie',
                              referral_reason='Avis spécialisé', clinical_summary=c.chief_complaint,
                              exams_done='NFS, glycémie', provisional_diagnosis=c.diagnosis)
                if kind == 'referral_counter_referral':
                    kwargs.update(counter_referral_diagnosis=c.diagnosis,
                                  counter_referral_treatment='Traitement adapté',
                                  counter_referral_recommendations='Suivi au centre')
            else:
                kwargs.update(care_acts='Pansement simple, injection IM', vital_signs='TA 12/8, T 37,2 °C',
                              next_care_date=d + timedelta(days=2))
            md = MedicalDocument(**kwargs)
            md.document_number = self.number(MedicalDocument.PREFIX_BY_TYPE.get(kind, 'DOC'), d)
            md.save()
            self.backdate(MedicalDocument, md.pk, created_at=c.consultation_date)
            docs += 1
        self.log(f'{docs} documents médicaux créés')

    # ------------------------------------------------------------------ CRM
    def _setup_crm_reference(self):
        from apps.crm.services import origines_de, motifs_de
        from apps.crm.models import CRMCampaign, MonthlyReportSchedule
        self.origins = {o.code: o for o in origines_de(self.org)}
        self.reasons = {r.label: r for r in motifs_de(self.org)}
        admin = self.users['admin']
        self.campaigns = [
            CRMCampaign.objects.create(organization=self.org, name='Dépistage diabète à Makepe', kind='door_to_door',
                                       reason=self.reasons.get('Bilan de santé'), zone='Makepe',
                                       start_date=self.today - timedelta(days=50), end_date=self.today - timedelta(days=36),
                                       budget=Decimal('75000'), notes='Glycémie capillaire gratuite, flyers distribués.',
                                       is_active=False, created_by=admin),
            CRMCampaign.objects.create(organization=self.org, name='Facebook - Bilan prénuptial', kind='social',
                                       reason=self.reasons.get('Bilan de santé'), zone='Douala',
                                       start_date=self.today - timedelta(days=30), end_date=self.today + timedelta(days=15),
                                       budget=Decimal('40000'), notes='Publicité ciblée 20-35 ans.', created_by=admin),
            CRMCampaign.objects.create(organization=self.org, name='Journée hépatite B Bonamoussadi', kind='onsite',
                                       reason=self.reasons.get('Dépistage hépatite B'), zone='Bonamoussadi',
                                       start_date=self.today - timedelta(days=12), end_date=self.today - timedelta(days=10),
                                       budget=Decimal('60000'), notes='Dépistage AgHBs + vaccination.', created_by=admin),
        ]
        MonthlyReportSchedule.objects.create(organization=self.org, enabled=True,
                                             recipients='direction@palmiers-demo.example', day_of_month=1)

    def _setup_crm_activity(self):
        from apps.crm.models import PatientCRMProfile, ContactLog, PatientInteraction, InvoiceCRMInfo
        rng = self.rng
        origin_weights = [('word_of_mouth', 30), ('passing_by', 15), ('facebook', 14), ('whatsapp', 8),
                          ('doctor', 10), ('door_to_door', 6), ('campaign', 7), ('company', 4), ('already_came', 6)]
        codes = [c for c, _ in origin_weights if c in self.origins]
        weights = [w for c, w in origin_weights if c in self.origins]
        profiles = 0
        for i, p in enumerate(self.patients):
            if i % 9 == 4:
                continue  # quelques fiches sans provenance (segment « Sans provenance »)
            code = rng.choices(codes, weights=weights)[0]
            prof = PatientCRMProfile.objects.filter(patient=p).first() or PatientCRMProfile(organization=self.org, patient=p)
            prof.origin = self.origins[code]
            prof.quartier = p._quartier
            prof.recorded_by = self.users['accueil.abena']
            prof.created_by = self.users['accueil.abena']
            if code == 'word_of_mouth':
                prof.referred_by = rng.choice([x for x in self.patients if x != p])
            if code in ('campaign', 'door_to_door'):
                prof.campaign = self.campaigns[0] if code == 'door_to_door' else rng.choice(self.campaigns[1:])
            if code == 'facebook' and rng.random() < 0.5:
                prof.campaign = self.campaigns[1]
            if code == 'doctor':
                prof.detail = 'Dr Arnaud Ekotto (cabinet de Makepe)'
            prof.save()
            profiles += 1

        # Relances (WhatsApp / appels)
        staff = [self.users['accueil.abena'], self.users['caisse.mvondo'], self.users['admin']]
        reasons = list(self.reasons.values())
        logs = 0
        for k in range(46):
            p = rng.choice(self.patients)
            days_ago = rng.randint(0, 45)
            when = self.passe(self.dt(self.today - timedelta(days=days_ago), rng.randint(9, 17), rng.choice([0, 15, 30, 45])))
            outcome = rng.choices(['sent', 'agreed', 'callback', 'no_answer', 'declined'], weights=[25, 30, 15, 20, 10])[0]
            reason = rng.choice(reasons)
            camp = self.campaigns[2] if reason.label == 'Dépistage hépatite B' and rng.random() < 0.6 else None
            follow = None
            if outcome in ('agreed', 'callback'):
                follow = (when + timedelta(days=rng.randint(1, 10))).date()
            came = None
            if outcome == 'agreed' and days_ago > 5 and rng.random() < 0.55:
                later = when + timedelta(days=rng.randint(1, 5), hours=1)
                came = self._invoice(p, later, 'healthcare_laboratory',
                                     [(self.lab_tests['SERO-HBS'].name if reason.label == 'Dépistage hépatite B'
                                       else 'Bilan glycémie', 1, Decimal('3000'), None, 'CRM', 'laboratory')],
                                     self.users['accueil.abena'], paid=True, method=self._method())
            log = ContactLog.objects.create(
                organization=self.org, patient=p, channel=rng.choice(['whatsapp', 'whatsapp', 'call', 'visit']),
                reason=reason, campaign=camp, outcome=outcome,
                note={'no_answer': 'Pas de réponse, rappeler', 'declined': 'Ne souhaite pas venir pour le moment',
                      'callback': 'Rappeler en fin de semaine'}.get(outcome, ''),
                message=f'Bonjour {p.name.split()[0]}, le {ORG_NAME} vous rappelle votre suivi. Vous pouvez passer du lundi au samedi.',
                follow_up_date=follow, contacted_at=when, created_by=rng.choice(staff), came_invoice=came)
            self.backdate(ContactLog, log.pk, created_at=when)
            logs += 1

        # Passages sans facturation (renseignements, resultats...)
        lost = 0
        for k in range(30):
            days_ago = rng.randint(0, 40)
            when = self.passe(self.dt(self.today - timedelta(days=days_ago), rng.randint(8, 18), rng.choice([5, 25, 45])))
            reason = rng.choice(['information', 'information', 'results', 'appointment', 'payment', 'medication', 'complaint'])
            known = rng.random() < 0.6
            lost_reason = ''
            if reason in ('information', 'medication') and rng.random() < 0.45:
                lost_reason = rng.choice(['price', 'stock', 'wait', 'doctor'])
                lost += 1
            texts = {'information': 'Demande le prix du bilan prénuptial', 'results': 'Retrait de résultats',
                     'appointment': 'Prise de rendez-vous échographie', 'payment': 'Règlement du solde',
                     'medication': 'Cherche un médicament', 'complaint': 'Se plaint du temps d\'attente'}
            pi = PatientInteraction.objects.create(
                organization=self.org, patient=rng.choice(self.patients) if known else None,
                person_name='' if known else f'{rng.choice(FIRST_F + FIRST_M)} {rng.choice(LAST).upper()}',
                person_phone='' if known else f'+237 6{rng.randint(50, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)} {rng.randint(10, 99)}',
                kind='passage', reason=reason, text=texts[reason], lost_reason=lost_reason,
                occurred_at=when, created_by=self.users['accueil.abena'])
            self.backdate(PatientInteraction, pi.pk, created_at=when)
        for k in range(6):
            p = rng.choice(self.patients)
            when = self.passe(self.dt(self.today - timedelta(days=rng.randint(0, 30)), 15))
            pi = PatientInteraction.objects.create(organization=self.org, patient=p, kind='note',
                                                   text='Préfère être contacté(e) sur WhatsApp en fin de journée.',
                                                   occurred_at=when, created_by=self.users['admin'])
            self.backdate(PatientInteraction, pi.pk, created_at=when)

        # Infos CRM de factures : montee en gamme, controle prevu
        from apps.invoicing.models import Invoice
        lab_invs = [inv for inv in self.invoices if inv.invoice_type == 'healthcare_laboratory' and inv.client_id]
        for inv in rng.sample(lab_invs, min(10, len(lab_invs))):
            InvoiceCRMInfo.objects.create(organization=self.org, invoice=inv, upsold=True,
                                          came_for='Glycémie seule', planned_amount=Decimal('2000'),
                                          note='Convaincu(e) de faire le bilan complet', recorded_by=self.users['accueil.abena'])
        cons_invs = [inv for inv in self.invoices if inv.invoice_type == 'healthcare_consultation' and inv.client_id
                     and not hasattr(inv, 'crm_info')]
        for inv in rng.sample(cons_invs, min(14, len(cons_invs))):
            if InvoiceCRMInfo.objects.filter(invoice=inv).exists():
                continue
            InvoiceCRMInfo.objects.create(organization=self.org, invoice=inv,
                                          revisit_date=inv.invoice_date + timedelta(days=rng.choice([7, 14, 30])),
                                          note='Contrôle prévu', recorded_by=self.users['dr.mbarga'])
        # Cartes privilege : quelques utilisations
        from apps.accounts.models import PrivilegeCardUsage
        holders = [p for p in self.patients if p.has_privilege_card]
        for h in holders:
            invs = [inv for inv in self.invoices if inv.client_id == h.pk][:2]
            for inv in invs:
                u = PrivilegeCardUsage.objects.create(
                    organization=self.org, card_holder=h, used_by_patient=h, invoice=inv,
                    module={'healthcare_laboratory': 'laboratory', 'healthcare_pharmacy': 'pharmacy',
                            'healthcare_imaging': 'imaging'}.get(inv.invoice_type, 'consultation'),
                    discount_amount=(inv.total_amount * Decimal('0.10')).quantize(Decimal('1')))
                self.backdate(PrivilegeCardUsage, u.pk, used_at=inv.created_at)
        self.log(f'CRM : {profiles} provenances, {len(self.campaigns)} campagnes, {logs} relances, '
                 f'30 passages ({lost} repartis sans acheter)')

    def _refresh_patient_activity(self):
        from apps.accounts.models import Client
        from apps.invoicing.models import Invoice
        from django.db.models import Max
        for row in Invoice.objects.filter(organization=self.org, client__isnull=False).values('client').annotate(m=Max('created_at')):
            Client.objects.filter(pk=row['client']).update(last_activity_date=row['m'])

    def _summary(self):
        from apps.invoicing.models import Invoice
        from django.db.models import Sum
        tot = Invoice.objects.filter(organization=self.org).aggregate(s=Sum('total_amount'))['s'] or 0
        self.log(self.style.SUCCESS(
            f"\nCentre de démonstration prêt : {ORG_NAME}\n"
            f"  Factures : {Invoice.objects.filter(organization=self.org).count()} "
            f"({int(tot):,} FCFA)\n".replace(',', ' ') +
            f"  Connexion : {DEMO_EMAIL} / {DEMO_PASSWORD}"))


def models_F(name):
    from django.db.models import F
    return F(name)
