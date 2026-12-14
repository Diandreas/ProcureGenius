#!/usr/bin/env python3
"""Identifiants des fiches de démonstration filmées par record_demo.js.

Lit la base de démo (seed_demo_sante) et écrit sur la sortie standard un JSON
{ cle: {"id": ..., "label": ...} } : l'enregistreur s'en sert pour ouvrir
toujours les mêmes dossiers fictifs (patient, demande d'analyses, grossesse...).

    ../venv-sante/bin/python demo/tools/demo_ids.py > /tmp/demo_ids.json
"""
import contextlib
import io
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'saas_procurement.settings')
os.chdir(ROOT)
with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
    import django
    django.setup()

from django.db.models import Count, Q  # noqa: E402
from apps.accounts.models import Organization, Client, PrivilegeCardUsage  # noqa: E402
from apps.consultations.models import Consultation  # noqa: E402
from apps.laboratory.models import LabOrder, SubcontractorLab  # noqa: E402
from apps.imaging.models import ImagingOrder  # noqa: E402
from apps.maternity.models import PregnancyRecord  # noqa: E402
from apps.pharmacy.models import PharmacyDispensing  # noqa: E402
from apps.invoicing.models import Product, Invoice  # noqa: E402
from apps.hospitalizations.models import Hospitalization  # noqa: E402

ORG = 'Centre Médical Les Palmiers'  # établissement fictif créé par seed_demo_sante
org = Organization.objects.get(name=ORG)


def name(client):
    return client.get_full_name() if hasattr(client, 'get_full_name') else str(client)


def entry(obj, label):
    return {'id': str(obj.pk), 'label': label} if obj else None


out = {}
pat = (Client.objects.filter(organization=org, client_type='patient')
       .exclude(registration_source='external')
       .annotate(n=Count('invoices')).order_by('-n').first())
out['patient'] = entry(pat, pat.name if pat else '')

c = (Consultation.objects.filter(organization=org, status='completed')
     .exclude(diagnosis='').order_by('-consultation_date').first())
out['consultation'] = entry(c, c.patient.name if c else '')

lab_qs = LabOrder.objects.filter(organization=org)
lab = (lab_qs.filter(items__lab_test__name__icontains='NFS', status__in=['completed', 'results_ready'])
       .annotate(n=Count('items')).order_by('status', '-n', '-order_date').first()
       or lab_qs.filter(status='results_ready').annotate(n=Count('items')).order_by('-n').first())
out['lab'] = entry(lab, lab.order_number if lab else '')

img = ImagingOrder.objects.filter(organization=org, status='results_delivered').first()
out['imaging'] = entry(img, img.order_number if img else '')

preg = (PregnancyRecord.objects.filter(organization=org, status='delivered').first()
        or PregnancyRecord.objects.filter(organization=org).order_by('lmp_date').first())
out['maternity'] = entry(preg, preg.patient.name if preg else '')

disp = (PharmacyDispensing.objects.filter(organization=org, status='dispensed', patient__isnull=False)
        .annotate(n=Count('items')).order_by('-n', '-dispensed_at').first())
out['dispensing'] = entry(disp, disp.dispensing_number if disp else '')

prod = (Product.objects.filter(organization=org, product_type='physical', reference__startswith='PALM-MED')
        .annotate(n=Count('batches')).order_by('-n', 'name').first())
out['product'] = entry(prod, prod.name if prod else '')

usage = PrivilegeCardUsage.objects.filter(organization=org, invoice__isnull=False).order_by('-id').first()
inv = usage.invoice if usage else (Invoice.objects.filter(organization=org, status='paid')
                                   .annotate(n=Count('items')).order_by('-n').first())
out['invoice'] = entry(inv, inv.invoice_number if inv else '')

# Facture patient avec un reste à encaisser (dialogue « Encaisser », bouton mobile « Encaisser · montant »)
dues = [i for i in Invoice.objects.filter(organization=org, client__isnull=False, status__in=['sent', 'overdue'])
        .exclude(total_amount=0).prefetch_related('payments')
        if i.get_balance_due() > 0]
due = max(dues, key=lambda i: (i.get_balance_due(), i.created_at), default=None)
out['invoice_due'] = entry(due, due.invoice_number if due else '')

# Séjour en cours (fiche séjour, « Faire sortir le patient ») : le plus ancien encore admis
hosp = (Hospitalization.objects.filter(organization=org, status='admitted').order_by('admission_date').first())
out['hospitalization'] = entry(hosp, hosp.patient.name if hosp else '')

sub = SubcontractorLab.objects.filter(organization=org).first()
out['sub'] = entry(sub, sub.name if sub else '')

print(json.dumps(out, ensure_ascii=False, indent=1))
