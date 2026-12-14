"""
Healthcare Analytics Views
Provides detailed analytics for laboratory exams, consultations, and healthcare services
"""
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.db.models import Count, Sum, Avg, Q, Max, Min, Case, When, Value, CharField, IntegerField, DecimalField, F, ExpressionWrapper, DurationField
from django.db.models.functions import ExtractYear, TruncDate, TruncWeek, TruncMonth, TruncYear
from django.utils import timezone
from datetime import date, timedelta, datetime, time
from apps.laboratory.models import LabOrder, LabOrderItem, Prescriber, SubcontractorLab
from apps.consultations.models import Consultation
from apps.accounts.models import Client
from apps.invoicing.models import Invoice, InvoiceItem



class CanViewRevenue(IsAuthenticated):
    """Chiffre d'affaires et prescripteurs : réservé aux comptes autorisés à voir les analyses
    (permission can_view_analytics, administrateurs et superutilisateurs)."""
    message = "Les analyses financières sont réservées aux comptes autorisés."

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        u = request.user
        if u.is_superuser or getattr(u, 'role', None) == 'admin':
            return True
        perms = getattr(u, 'permissions', None)
        return bool(getattr(perms, 'can_view_analytics', False))

class ExamStatusByPatientView(APIView):
    """
    Get exam status analytics grouped by patient
    Query params: start_date, end_date, patient_id, status
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        queryset = LabOrder.objects.filter(organization=organization)

        # Apply filters
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')
        patient_id = request.GET.get('patient_id')
        status = request.GET.get('status')

        if start_date:
            queryset = queryset.filter(order_date__date__gte=start_date)
        if end_date:
            # order_date est un DateTimeField : __date__lte évite de couper à minuit
            # et d'exclure toute la dernière journée de la période.
            queryset = queryset.filter(order_date__date__lte=end_date)
        if patient_id:
            queryset = queryset.filter(patient_id=patient_id)
        if status:
            queryset = queryset.filter(status=status)

        # Summary stats by status
        by_status = queryset.values('status').annotate(count=Count('id')).order_by('-count')

        summary = {
            'total_orders': queryset.count(),
            'by_status': list(by_status)
        }

        # By patient aggregation
        by_patient = queryset.values(
            'patient__id',
            'patient__name'
        ).annotate(
            total_exams=Count('id'),
            pending=Count('id', filter=Q(status__in=['pending', 'sample_collected', 'received'])),
            analyzing=Count('id', filter=Q(status='analyzing')),
            completed=Count('id', filter=Q(status__in=['results_entered', 'verified', 'results_delivered'])),
            last_exam_date=Max('order_date')
        ).order_by('-total_exams')[:50]  # Limit to top 50 patients

        # Format patient data
        patient_data = []
        for p in by_patient:
            patient_data.append({
                'patient_id': str(p['patient__id']),
                'patient_name': p['patient__name'],
                'total_exams': p['total_exams'],
                'pending': p['pending'],
                'analyzing': p['analyzing'],
                'completed': p['completed'],
                'last_exam_date': p['last_exam_date'].strftime('%Y-%m-%d') if p['last_exam_date'] else None
            })

        return Response({
            'summary': summary,
            'by_patient': patient_data
        })


class ExamTypesByPeriodView(APIView):
    """
    Get exam types analytics by time period
    Query params: period (day/week/month/year), start_date, end_date, patient_id
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.db.models.functions import Coalesce
        from collections import defaultdict
        organization = request.user.organization
        period = request.GET.get('period', 'week')

        # Base queryset: tous les examens non annulés
        # (pas de filtre sur la facture — sinon les commandes sans facture payée disparaissent)
        queryset = LabOrderItem.objects.filter(
            lab_order__organization=organization,
        ).exclude(lab_order__status='cancelled')

        # Apply filters
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')
        patient_id = request.GET.get('patient_id')
        exam_filter = request.GET.get('exam_filter')  # 'exam', 'panel', 'all'

        if start_date:
            queryset = queryset.filter(lab_order__order_date__date__gte=start_date)
        if end_date:
            # __date__lte (pas juste __lte) : order_date est un DateTimeField, un lte nu
            # sur une simple date coupe à minuit et exclut toute la dernière journée.
            queryset = queryset.filter(lab_order__order_date__date__lte=end_date)
        if patient_id:
            queryset = queryset.filter(lab_order__patient_id=patient_id)
        if exam_filter == 'panel':
            queryset = queryset.filter(panel__isnull=False)
        elif exam_filter == 'exam':
            queryset = queryset.filter(panel__isnull=True)

        # Le "count" reste sur TOUS les examens (volume réel, y compris non facturés).
        by_test_count = queryset.values(
            'lab_test__name', 'lab_test__test_code'
        ).annotate(count=Count('id')).order_by('-count')

        by_category_count = queryset.values(
            'lab_test__category__name'
        ).annotate(count=Count('id')).order_by('-count')

        trunc_func = {
            'day': TruncDate,
            'week': TruncWeek,
            'month': TruncMonth,
            'year': TruncYear
        }.get(period, TruncWeek)

        timeline_count = queryset.annotate(
            period_date=trunc_func('lab_order__order_date')
        ).values('period_date').annotate(count=Count('id')).order_by('period_date')

        # Le "revenue" ne compte que les examens dont la facture est payée, pour rester
        # cohérent avec le CA Laboratoire affiché ailleurs (source unique = factures payées).
        # LabOrderItem.price/panel_price est un prix catalogue : une remise ou un tarif
        # négocié appliqué sur la facture n'y est pas répercuté. On répartit donc le
        # montant RÉELLEMENT facturé (Invoice.total_amount) sur ses examens au prorata
        # de leur prix catalogue, pour que la somme du tableau retombe exactement sur
        # le CA Laboratoire (paiements réels), pas sur la somme des prix catalogue.
        effective_price = Coalesce(
            'panel_price',
            'price',
            output_field=DecimalField(max_digits=12, decimal_places=2),
        )
        paid_items = list(
            queryset.filter(lab_order__lab_invoice__status='paid')
            .annotate(_eff=effective_price)
            .select_related('lab_test', 'lab_test__category', 'lab_order')
        )

        items_by_invoice = defaultdict(list)
        for item in paid_items:
            items_by_invoice[item.lab_order.lab_invoice_id].append(item)

        invoice_totals = dict(
            Invoice.objects.filter(id__in=items_by_invoice.keys()).values_list('id', 'total_amount')
        )

        def period_key(order_date):
            d = order_date.date() if hasattr(order_date, 'date') else order_date
            if period == 'day':
                return d
            if period == 'month':
                return d.replace(day=1)
            if period == 'year':
                return d.replace(month=1, day=1)
            return d - timedelta(days=d.weekday())  # week (lundi)

        revenue_by_test = defaultdict(float)
        revenue_by_category = defaultdict(float)
        revenue_by_period = defaultdict(float)

        for inv_id, items in items_by_invoice.items():
            list_sum = sum(float(i._eff or 0) for i in items)
            inv_total = float(invoice_totals.get(inv_id) or 0)
            factor = (inv_total / list_sum) if list_sum > 0 else 0
            for i in items:
                item_revenue = float(i._eff or 0) * factor
                revenue_by_test[(i.lab_test.name, i.lab_test.test_code or 'N/A')] += item_revenue
                cat_name = i.lab_test.category.name if i.lab_test.category else 'Non Catégorisé'
                revenue_by_category[cat_name] += item_revenue
                revenue_by_period[period_key(i.lab_order.order_date)] += item_revenue

        # Format timeline data
        # period_date vient d'un Trunc*() Django sur un DateTimeField (USE_TZ=True) :
        # c'est un datetime aware, pas un date — il faut le normaliser en date pour
        # matcher les clés de revenue_by_period (calculées via period_key() en Python).
        timeline_data = []
        for t in timeline_count:
            pd = t['period_date']
            pd_key = pd.date() if hasattr(pd, 'date') else pd
            timeline_data.append({
                'date': pd.strftime('%Y-%m-%d') if pd else None,
                'count': t['count'],
                'revenue': round(revenue_by_period.get(pd_key, 0), 2)
            })

        total_items = queryset.count()
        total_orders = queryset.values('lab_order').distinct().count()

        return Response({
            'period': period,
            'start_date': start_date,
            'end_date': end_date,
            'total_items': total_items,
            'total_orders': total_orders,
            'by_test_type': [{
                'test_name': item['lab_test__name'],
                'test_code': item['lab_test__test_code'] or 'N/A',
                'count': item['count'],
                'revenue': round(revenue_by_test.get((item['lab_test__name'], item['lab_test__test_code'] or 'N/A'), 0), 2)
            } for item in by_test_count],
            'by_category': [{
                'category': item['lab_test__category__name'] or 'Non Catégorisé',
                'count': item['count'],
                'revenue': round(revenue_by_category.get(item['lab_test__category__name'] or 'Non Catégorisé', 0), 2)
            } for item in by_category_count],
            'timeline': timeline_data
        })


class DemographicAnalysisView(APIView):
    """
    Get demographic analysis of patients (consultations + labo + pharmacie) by gender and age groups.
    Query params: start_date, end_date
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')

        from apps.pharmacy.models import PharmacyDispensing

        # Collecter les IDs de tous les patients ayant eu une interaction dans la période
        lab_qs = LabOrder.objects.filter(organization=organization, subcontractor_patient__isnull=True)
        consult_qs = Consultation.objects.filter(organization=organization, status='completed')
        pharma_qs = PharmacyDispensing.objects.filter(
            organization=organization, status='dispensed', patient__isnull=False
        )
        # Factures PAYÉES hors avoirs et hors sous-traitance reçue
        invoice_qs = Invoice.objects.filter(
            organization=organization, status='paid', client__isnull=False
        ).exclude(invoice_type='credit_note').exclude(is_subcontractor_invoice=True)

        if start_date:
            lab_qs = lab_qs.filter(order_date__date__gte=start_date)
            consult_qs = consult_qs.filter(consultation_date__date__gte=start_date)
            pharma_qs = pharma_qs.filter(dispensed_at__date__gte=start_date)
            invoice_qs = invoice_qs.filter(created_at__date__gte=start_date)
        if end_date:
            lab_qs = lab_qs.filter(order_date__date__lte=end_date)
            consult_qs = consult_qs.filter(consultation_date__date__lte=end_date)
            pharma_qs = pharma_qs.filter(dispensed_at__date__lte=end_date)
            invoice_qs = invoice_qs.filter(created_at__date__lte=end_date)

        patient_ids = (
            set(lab_qs.values_list('patient_id', flat=True)) |
            set(consult_qs.values_list('patient_id', flat=True)) |
            set(pharma_qs.values_list('patient_id', flat=True)) |
            set(invoice_qs.values_list('client_id', flat=True))
        )

        # Requêtes démographiques sur les patients uniques
        from apps.accounts.models import Client
        patients_qs = Client.objects.filter(id__in=patient_ids)

        # Par genre
        by_gender = patients_qs.filter(
            gender__isnull=False
        ).exclude(gender='').exclude(gender='Non spécifié').values('gender').annotate(
            count=Count('id')
        ).order_by('-count')

        gender_data = [
            {'gender': g['gender'], 'count': g['count']}
            for g in by_gender
        ]

        # Par tranche d'âge
        current_year = date.today().year
        patients_with_age = patients_qs.filter(
            date_of_birth__isnull=False
        ).annotate(
            age=current_year - ExtractYear('date_of_birth'),
            age_group=Case(
                When(age__lt=12, then=Value('0-11 ans (Enfants)')),
                When(age__lt=18, then=Value('12-17 ans (Adolescents)')),
                When(age__lt=25, then=Value('18-24 ans (Jeunes adultes)')),
                When(age__lt=50, then=Value('25-49 ans (Adultes)')),
                When(age__lt=65, then=Value('50-64 ans (Adultes matures)')),
                default=Value('65+ ans (Seniors)'),
                output_field=CharField()
            )
        )

        by_age_group = patients_with_age.values('age_group').annotate(
            count=Count('id')
        ).order_by('age_group')

        age_group_data = [
            {'age_group': a['age_group'], 'count': a['count']}
            for a in by_age_group
        ]

        # Genre × âge
        by_gender_and_age = patients_with_age.filter(
            gender__isnull=False
        ).exclude(gender='').exclude(gender='Non spécifié').values(
            'gender', 'age_group'
        ).annotate(count=Count('id')).order_by('gender', 'age_group')

        gender_age_data = [
            {'gender': ga['gender'], 'age_group': ga['age_group'], 'count': ga['count']}
            for ga in by_gender_and_age
        ]

        return Response({
            'total_patients': len(patient_ids),
            'by_gender': gender_data,
            'by_age_group': age_group_data,
            'by_gender_and_age': gender_age_data
        })


class RevenueAnalyticsView(APIView):
    """
    Get revenue analytics (by module, service, product)
    Query params: start_date, end_date, group_by
    """
    permission_classes = [CanViewRevenue]

    def get(self, request):
        organization = request.user.organization

        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')

        # Laboratory module stats
        lab_queryset = LabOrder.objects.filter(organization=organization)
        if start_date:
            lab_queryset = lab_queryset.filter(order_date__date__gte=start_date)
        if end_date:
            lab_queryset = lab_queryset.filter(order_date__date__lte=end_date)

        lab_stats = lab_queryset.aggregate(
            count=Count('id'),
            revenue=Sum('total_price'),
            avg_amount=Avg('total_price')
        )

        # Consultation module stats — uniquement les consultations avec facture payée
        consultation_queryset = Consultation.objects.filter(
            organization=organization,
            status='completed',
            consultation_invoice__status='paid'
        )
        if start_date:
            consultation_queryset = consultation_queryset.filter(consultation_date__date__gte=start_date)
        if end_date:
            consultation_queryset = consultation_queryset.filter(consultation_date__date__lte=end_date)

        consultation_stats = consultation_queryset.aggregate(
            count=Count('id'),
            revenue=Sum('fee'),
            avg_amount=Avg('fee')
        )

        # By service (lab categories)
        item_queryset = LabOrderItem.objects.filter(lab_order__organization=organization)
        if start_date:
            item_queryset = item_queryset.filter(lab_order__order_date__date__gte=start_date)
        if end_date:
            item_queryset = item_queryset.filter(lab_order__order_date__date__lte=end_date)

        by_service = item_queryset.values('lab_test__category__name').annotate(
            count=Count('id'),
            revenue=Sum('price'),
            avg_amount=Avg('price')
        ).order_by('-revenue')[:10]

        service_data = []
        for s in by_service:
            service_data.append({
                'service': s['lab_test__category__name'] or 'Non Catégorisé',
                'count': s['count'],
                'revenue': float(s['revenue']) if s['revenue'] else 0,
                'avg_amount': float(s['avg_amount']) if s['avg_amount'] else 0
            })

        # Top products (lab tests)
        top_products = item_queryset.values('lab_test__name').annotate(
            count=Count('id'),
            revenue=Sum('price')
        ).order_by('-revenue')[:10]

        product_data = []
        for p in top_products:
            product_data.append({
                'product_name': p['lab_test__name'],
                'count': p['count'],
                'revenue': float(p['revenue']) if p['revenue'] else 0
            })

        return Response({
            'by_module': [
                {
                    'module': 'laboratory',
                    'count': lab_stats['count'] or 0,
                    'revenue': float(lab_stats['revenue']) if lab_stats['revenue'] else 0,
                    'avg_amount': float(lab_stats['avg_amount']) if lab_stats['avg_amount'] else 0
                },
                {
                    'module': 'consultation',
                    'count': consultation_stats['count'] or 0,
                    'revenue': float(consultation_stats['revenue']) if consultation_stats['revenue'] else 0,
                    'avg_amount': float(consultation_stats['avg_amount']) if consultation_stats['avg_amount'] else 0
                }
            ],
            'by_service': service_data,
            'top_products': product_data
        })


class HealthcareDashboardStatsView(APIView):
    """
    Get quick dashboard stats for healthcare module
    Supports date range filtering via start_date and end_date params
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        today = date.today()

        # Get date range from params (defaults to last 30 days)
        start_date_str = request.query_params.get('start_date')
        end_date_str = request.query_params.get('end_date')

        if start_date_str and end_date_str:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d').date()
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d').date()
        else:
            start_date = today - timedelta(days=30)
            end_date = today

        # Base queryset for date range
        range_queryset = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date
        )

        # Today's exams (using order_date__date)
        exams_today = LabOrder.objects.filter(
            organization=organization,
            order_date__date=today
        ).count()

        # This week's exams (using __date__gte to compare dates correctly)
        week_ago = today - timedelta(days=7)
        exams_week = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=week_ago
        ).count()

        # Exams in selected period
        exams_period = range_queryset.count()

        # Pending results DANS la période (pas all-time)
        pending_results = range_queryset.filter(
            status__in=['pending', 'sample_collected', 'received', 'analyzing']
        ).count()

        # Completed exams in period
        completed_period = range_queryset.filter(
            status__in=['completed', 'results_entered', 'verified', 'results_delivered', 'results_ready']
        ).count()

        # Average exam amount — basé sur les factures labo payées dans la période
        from apps.invoicing.models import Invoice as InvoiceModel
        avg_amount_agg = InvoiceModel.objects.filter(
            organization=organization,
            invoice_type='healthcare_laboratory',
            status='paid',
            created_at__date__gte=start_date,
            created_at__date__lte=end_date
        ).aggregate(avg=Avg('total_amount'))
        avg_amount = avg_amount_agg['avg']

        return Response({
            'exams_today': exams_today,
            'exams_week': exams_week,
            'exams_month': exams_period,
            'pending_results': pending_results,
            'completed_month': completed_period,
            'avg_exam_amount': float(avg_amount) if avg_amount else 0,
            'period_start': start_date.isoformat(),
            'period_end': end_date.isoformat()
        })


class ActivityIndicatorsView(APIView):
    """
    Get activity indicators for healthcare dashboard
    Supports period parameter: day, week, month
    Query params: start_date, end_date, period
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        today = date.today()

        # Get period parameter
        period = request.GET.get('period', 'month')

        # Calculate date range based on period
        if period == 'day':
            start_date = today
            end_date = today
        elif period == 'week':
            start_date = today - timedelta(days=7)
            end_date = today
        else:  # month
            start_date = today - timedelta(days=30)
            end_date = today

        # Allow custom date range override
        start_date_str = request.GET.get('start_date')
        end_date_str = request.GET.get('end_date')

        if start_date_str:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d').date()
        if end_date_str:
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d').date()

        from apps.patients.models import PatientVisit
        from apps.invoicing.models import InvoiceItem, Invoice as InvoiceModel

        # ===== INDICATEURS D'ACTIVITÉ ET DE VOLUME =====

        # N°1: Consultations PAYÉES
        # = nombre d'items "Consultation Médecin" dans toutes les factures payées
        # (cherche dans product__name, product__category__name, et description pour les items sans produit lié)
        from apps.invoicing.models import Invoice as InvoiceModel, InvoiceItem as InvoiceItemModel
        from django.db.models import Q as DQ

        paid_base = InvoiceModel.objects.filter(
            organization=organization,
            status='paid',
            created_at__date__gte=start_date,
            created_at__date__lte=end_date,
        )

        consult_items_qs = InvoiceItemModel.objects.filter(
            invoice__in=paid_base
        ).filter(
            DQ(product__category__name__iexact="Consultations") |
            DQ(description__icontains="Consultation M")
        )

        num_consultations = consult_items_qs.count()

        # Timeline : date de la facture
        consultations_timeline = consult_items_qs.annotate(
            period_date=TruncDate('invoice__created_at')
        ).values('period_date').annotate(
            count=Count('id')
        ).order_by('period_date')

        # Queryset consultations (pour calculs de durée/attente)
        consultations_queryset = Consultation.objects.filter(
            organization=organization,
            consultation_date__date__gte=start_date,
            consultation_date__date__lte=end_date,
            status='completed',
        )

        from apps.accounts.models import Client

        # N°2: Base nouveaux patients = patients créés dans le système sur la période.
        # Le filtre "patients réellement reçus sur la période" est appliqué plus bas
        # pour garantir la cohérence avec le KPI "Patients (période)".
        created_patients_qs = Client.objects.filter(
            organization=organization,
            client_type='patient',
            created_at__date__gte=start_date,
            created_at__date__lte=end_date
        )

        # N°3: Actes de laboratoire sur la période
        lab_orders_count = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date
        ).count()

        # Actes pharmacie (dispensings) sur la période
        try:
            from apps.pharmacy.models import PharmacyDispensing
            pharmacy_count = PharmacyDispensing.objects.filter(
                organization=organization,
                dispensed_at__date__gte=start_date,
                dispensed_at__date__lte=end_date,
                status='dispensed'
            ).count()
        except Exception:
            pharmacy_count = 0

        # Actes médicaux = pharmacie ordonnance + soins divers (hors consultations et labo comptés séparément)
        total_medical_acts = pharmacy_count

        # ===== INDICATEURS DE PERFORMANCE =====

        # N°4: Temps d'attente moyen — UNIQUEMENT consultations avec visite liée ayant arrived_at
        # (pas de fallback biaisé sur created_at)
        consults_with_wait = Consultation.objects.filter(
            organization=organization,
            consultation_date__date__gte=start_date,
            consultation_date__date__lte=end_date,
            status='completed',
            started_at__isnull=False,
            visit__arrived_at__isnull=False
        ).select_related('visit').only('started_at', 'visit__arrived_at')

        wait_times = []
        for c in consults_with_wait:
            if c.visit and c.visit.arrived_at and c.started_at:
                delta_minutes = (c.started_at - c.visit.arrived_at).total_seconds() / 60
                if 0 <= delta_minutes <= 480:  # garde-fou: max 8h, ignore valeurs aberrantes
                    wait_times.append(delta_minutes)

        avg_wait_time = sum(wait_times) / len(wait_times) if wait_times else 0

        # N°5: Durée moyenne de consultation (started_at → ended_at) — consultations terminées
        consultations_with_duration = consultations_queryset.filter(
            started_at__isnull=False,
            ended_at__isnull=False
        )
        consultation_durations = []
        for consult in consultations_with_duration:
            if consult.duration_minutes is not None and 0 < consult.duration_minutes <= 300:
                consultation_durations.append(consult.duration_minutes)

        avg_consultation_duration = sum(consultation_durations) / len(consultation_durations) if consultation_durations else 0

        # ===== INDICATEURS FINANCIERS — SOURCE UNIQUE : factures PAYÉES =====
        # Le CA est toujours calculé depuis Invoice.status='paid' pour cohérence

        paid_invoices = InvoiceModel.objects.filter(
            organization=organization,
            status='paid',
            created_at__date__gte=start_date,
            created_at__date__lte=end_date
        ).exclude(invoice_type='credit_note')

        # CA total toutes activités confondues
        total_revenue_agg = paid_invoices.aggregate(total=Sum('total_amount'))
        total_revenue = float(total_revenue_agg['total'] or 0)

        # CA Jour (Permanence 08h01-17h00) / CA Nuit (Garde 17h01-08h00)
        # basé sur l'heure locale (fuseau de l'organisation) de création de la facture payée.
        DAY_START, DAY_END = time(8, 1), time(17, 0)
        day_revenue = 0.0
        night_revenue = 0.0
        day_invoices_count = 0
        night_invoices_count = 0
        for inv in paid_invoices.values('created_at', 'total_amount'):
            local_time = timezone.localtime(inv['created_at']).time()
            amount = float(inv['total_amount'] or 0)
            if DAY_START <= local_time <= DAY_END:
                day_revenue += amount
                day_invoices_count += 1
            else:
                night_revenue += amount
                night_invoices_count += 1

        # Répartition par mode de paiement.
        # Le mode reel se lit sur la facture elle-meme : la table Payment n'est
        # quasiment pas alimentee ici (une poignee de lignes), l'encaissement se
        # fait en enregistrant directement la facture comme payee.
        revenue_by_payment_method = {
            row['payment_method'] or 'unknown': float(row['total'] or 0)
            for row in paid_invoices.values('payment_method').annotate(total=Sum('total_amount'))
        }
        mobile_money_revenue = revenue_by_payment_method.get('mobile_money', 0.0)
        mobile_money_count = paid_invoices.filter(payment_method='mobile_money').count()
        cash_revenue = revenue_by_payment_method.get('cash', 0.0)

        # CA consultation = items "Consultation Médecin" dans toutes les factures payées
        consultation_revenue = float(InvoiceItem.objects.filter(
            invoice__in=paid_invoices
        ).filter(
            Q(product__category__name__iexact="Consultations") |
            Q(description__icontains="Consultation M")
        ).aggregate(total=Sum('total_price'))['total'] or 0)

        # CA labo = toutes les factures healthcare_laboratory payées
        lab_invoices_paid = paid_invoices.filter(invoice_type='healthcare_laboratory')
        lab_revenue = float(lab_invoices_paid.aggregate(total=Sum('total_amount'))['total'] or 0)

        # Décomposition labo : examens vs kits de prélèvement
        # NOTE : on ne matche que sur "kit" (spécifique aux frais de kit) et non sur
        # "prélèvement" seul, qui apparaît aussi dans le nom de vrais examens
        # (ex: "MYCOPLASME (Prélèvement génital)") et les ferait compter à tort ici.
        lab_items_all = InvoiceItem.objects.filter(invoice__in=lab_invoices_paid)
        kit_revenue = float(lab_items_all.filter(
            Q(product__name__icontains='kit') |
            Q(product__category__name__icontains='kit') |
            Q(description__icontains='kit')
        ).aggregate(total=Sum('total_price'))['total'] or 0)
        exams_revenue = lab_revenue - kit_revenue

        # CA sous-traitance = montants réels des factures liées (pas le prix théorique des ordres)
        subcontract_orders = LabOrder.objects.filter(
            organization=organization,
            subcontractor__isnull=False,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
        )
        subcontract_count = subcontract_orders.count()
        sub_invoice_ids = subcontract_orders.exclude(
            lab_invoice__isnull=True
        ).values_list('lab_invoice_id', flat=True).distinct()
        subcontract_revenue = float(InvoiceModel.objects.filter(
            id__in=sub_invoice_ids).aggregate(total=Sum('total_amount'))['total'] or 0)

        # Stats par sous-traitant
        # NB : .order_by() est indispensable AVANT .distinct(). LabOrder a un
        # ordering par defaut (['-order_date']) que Django ajoute alors au SELECT
        # du DISTINCT : on dedoublonnait donc sur (nom, date de commande) et non
        # sur le nom seul -> un sous-traitant avec 34 commandes ressortait en 34
        # lignes identiques dans le tableau du tableau de bord.
        per_subcontractor = []
        sub_names = (subcontract_orders
                     .order_by()
                     .values_list('subcontractor__name', flat=True)
                     .distinct())
        for sub_name in sub_names:
            sub_orders = subcontract_orders.filter(subcontractor__name=sub_name)
            sub_inv_ids = sub_orders.exclude(lab_invoice__isnull=True).values_list('lab_invoice_id', flat=True).distinct()
            sub_revenue = float(InvoiceModel.objects.filter(id__in=sub_inv_ids).aggregate(total=Sum('total_amount'))['total'] or 0)
            per_subcontractor.append({
                'name': sub_name,
                'revenue': sub_revenue,
                'count': sub_orders.count(),
            })
        per_subcontractor.sort(key=lambda x: x['revenue'], reverse=True)

        pharmacy_revenue = float(paid_invoices.filter(
            invoice_type='healthcare_pharmacy'
        ).aggregate(total=Sum('total_amount'))['total'] or 0)

        # CA Pro-pharmacie "pur" : factures payées ne contenant QUE des articles pharmacie
        # (aucun acte de consultation/labo/soins sur la même facture ce jour-là).
        PHARMACY_CATS = ['medicaments', 'consommables laboratoire', 'materiel medical']
        pharmacy_cat_q = Q()
        for cat in PHARMACY_CATS:
            pharmacy_cat_q |= Q(product__category__name__icontains=cat)

        standard_paid = paid_invoices.filter(invoice_type='standard')
        standard_with_items = InvoiceItem.objects.filter(invoice__in=standard_paid).values_list('invoice_id', flat=True)
        standard_with_non_pharmacy_item = InvoiceItem.objects.filter(
            invoice__in=standard_paid
        ).exclude(pharmacy_cat_q).values_list('invoice_id', flat=True)
        pure_pharmacy_standard_revenue = float(standard_paid.filter(
            id__in=standard_with_items
        ).exclude(id__in=standard_with_non_pharmacy_item).aggregate(total=Sum('total_amount'))['total'] or 0)

        pharmacy_only_revenue = pharmacy_revenue + pure_pharmacy_standard_revenue

        other_revenue = float(paid_invoices.filter(
            invoice_type__in=['standard', 'healthcare_services']
        ).aggregate(total=Sum('total_amount'))['total'] or 0)

        # Moyennes par acte
        avg_consultation_cost = consultation_revenue / num_consultations if num_consultations > 0 else 0
        avg_lab_cost = lab_revenue / lab_orders_count if lab_orders_count > 0 else 0

        total_acts_count = num_consultations + lab_orders_count
        avg_cost_per_act = total_revenue / total_acts_count if total_acts_count > 0 else 0

        # Timeline du CA (basée sur les factures payées)
        revenue_timeline_qs = paid_invoices.annotate(
            period_date=TruncDate('created_at')
        ).values('period_date').annotate(
            revenue=Sum('total_amount')
        ).order_by('period_date')

        revenue_timeline = [
            {'date': item['period_date'].strftime('%Y-%m-%d'), 'revenue': float(item['revenue'] or 0)}
            for item in revenue_timeline_qs
        ]

        # ── Patients — même logique que PatientActivityView (source de vérité) ──
        # SOURCE 1 : factures validées (paid/sent/overdue), hors avoirs et sous-traitance reçue
        from collections import defaultdict as _dd
        try:
            from apps.pharmacy.models import PharmacyDispensing as PD
        except Exception:
            PD = None

        _patient_days = _dd(set)  # pid → {date, ...}

        validated_invoices = InvoiceModel.objects.filter(
            organization=organization,
            status__in=['paid', 'sent', 'overdue'],
            created_at__date__gte=start_date,
            created_at__date__lte=end_date,
            client__isnull=False,
        ).exclude(invoice_type='credit_note').exclude(is_subcontractor_invoice=True)

        for inv in validated_invoices.values('client_id', 'created_at'):
            raw_dt = inv['created_at']
            d = raw_dt.date() if hasattr(raw_dt, 'date') else raw_dt
            _patient_days[str(inv['client_id'])].add(d)

        # SOURCE 2 : LabOrders de nos propres patients (hors sous-traitance reçue)
        for lo in LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
            patient__isnull=False,
            subcontractor_patient__isnull=True,
        ).values('patient_id', 'order_date'):
            raw_dt = lo['order_date']
            d = raw_dt.date() if hasattr(raw_dt, 'date') else raw_dt
            _patient_days[str(lo['patient_id'])].add(d)

        # SOURCE 3 : PharmacyDispensing
        if PD is not None:
            try:
                for ph in PD.objects.filter(
                    organization=organization,
                    dispensed_at__date__gte=start_date,
                    dispensed_at__date__lte=end_date,
                    patient__isnull=False,
                ).values('patient_id', 'dispensed_at'):
                    raw_dt = ph['dispensed_at']
                    d = raw_dt.date() if hasattr(raw_dt, 'date') else raw_dt
                    _patient_days[str(ph['patient_id'])].add(d)
            except Exception:
                pass

        received_patient_ids = set(_patient_days.keys())
        total_patients = len(received_patient_ids)

        # Coût moyen — dénominateur = patients avec facture validée (cohérent avec tab Patients)
        _cost_agg = validated_invoices.aggregate(
            total=Sum('total_amount'),
            unique=Count('client_id', distinct=True),
        )
        _billed = _cost_agg['unique'] or 0
        _rev_for_avg = float(_cost_agg['total'] or 0)
        avg_cost_per_patient = round(_rev_for_avg / _billed, 2) if _billed else 0

        # Nouveaux patients = créés sur la période ET présents dans received_patient_ids
        new_patients_qs = created_patients_qs.filter(id__in=received_patient_ids)
        new_patients_count = new_patients_qs.count()
        new_patients_timeline = new_patients_qs.annotate(
            period_date=TruncDate('created_at')
        ).values('period_date').annotate(
            count=Count('id')
        ).order_by('period_date')

        # Patients récurrents = ≥ 2 jours d'activité distincts sur la période
        recurring_patients = sum(1 for days in _patient_days.values() if len(days) >= 2)

        # Timeline patients actifs par jour (via factures validées)
        patients_timeline_qs = validated_invoices.annotate(
            period_date=TruncDate('created_at')
        ).values('period_date').annotate(
            count=Count('client', distinct=True)
        ).order_by('period_date')

        patients_timeline = [
            {'date': item['period_date'].strftime('%Y-%m-%d'), 'count': item['count']}
            for item in patients_timeline_qs
        ]

        # ── Hospitalisation ──
        from apps.hospitalizations.models import Hospitalization

        hosp_period_qs = Hospitalization.objects.filter(
            organization=organization,
            admission_date__date__gte=start_date,
            admission_date__date__lte=end_date,
        )
        hospitalized_patients_count = hosp_period_qs.values('patient_id').distinct().count()

        stay_days = [
            (discharge - admit).total_seconds() / 86400
            for admit, discharge in hosp_period_qs.filter(
                discharge_date__isnull=False
            ).values_list('admission_date', 'discharge_date')
        ]
        avg_stay_days = round(sum(stay_days) / len(stay_days), 1) if stay_days else 0

        # Lits occupés = snapshot actuel (indépendant de la période sélectionnée)
        beds_occupied = Hospitalization.objects.filter(
            organization=organization, status='admitted'
        ).exclude(bed_number='').values('bed_number').distinct().count()

        # ── CA Encaissé (base caisse) ──
        # total_revenue ci-dessus est en date de FACTURATION (created_at) — cohérent
        # pour "combien d'activité ce mois", mais une facture de sous-traitance
        # facturée fin juillet et réellement réglée début août ne compte alors que
        # dans le CA de juillet. Le recap "encaissements" de la page Factures
        # répond à une question différente ("combien reçu en caisse ce mois") en
        # utilisant la date de PAIEMENT. On réplique ici la même logique hybride :
        # - si la facture a au moins un Payment réussi et non exclu, on compte CES
        #   paiements, datés par payment_date (peu importe la date de la facture) ;
        # - sinon (factures historiquement marquées payées dès la création, sans
        #   ligne Payment — la majorité des cas), on compte le montant total de la
        #   facture, daté par sa date de création (created_at), faute de mieux.
        from apps.invoicing.models import Payment as PaymentModel

        invoices_with_real_payment_ids = PaymentModel.objects.filter(
            invoice__organization=organization,
            status='success',
            exclude_from_cash_stats=False,
        ).values_list('invoice_id', flat=True).distinct()

        # Pas de filtre sur le statut de la facture : un paiement encaisse est de
        # l'argent recu, que la facture soit soldee ou non. Exiger
        # invoice__status='paid' faisait disparaitre les reglements partiels
        # (ex: 25 000 F recus le 05/09 sur une facture de 38 000 F restee
        # 'overdue') alors qu'ils sont bien passes en caisse.
        paiements_periode = PaymentModel.objects.filter(
            invoice__organization=organization,
            status='success',
            exclude_from_cash_stats=False,
            payment_date__gte=start_date,
            payment_date__lte=end_date,
        ).exclude(invoice__invoice_type='credit_note')

        payments_collected = paiements_periode.aggregate(t=Sum('amount'))['t'] or 0

        # Part de ces encaissements qui porte sur des factures non soldees :
        # c'est ce qui explique un ecart entre la caisse et le CA des factures
        # payees, donc on l'expose explicitement plutot que de le laisser deviner.
        partial_payments_revenue = float(
            paiements_periode.exclude(invoice__status='paid')
            .aggregate(t=Sum('amount'))['t'] or 0
        )
        # Nombre de FACTURES concernees (plusieurs versements peuvent porter
        # sur la meme facture), c'est ce que l'utilisateur ira verifier.
        partial_payments_count = (paiements_periode.exclude(invoice__status='paid')
                                  .values('invoice_id').distinct().count())

        invoices_without_payment_collected = InvoiceModel.objects.filter(
            organization=organization,
            status='paid',
            created_at__date__gte=start_date,
            created_at__date__lte=end_date,
        ).exclude(invoice_type='credit_note').exclude(
            id__in=invoices_with_real_payment_ids
        ).aggregate(t=Sum('total_amount'))['t'] or 0

        collected_revenue = float(payments_collected) + float(invoices_without_payment_collected)

        return Response({
            'period': period,
            'start_date': start_date.isoformat(),
            'end_date': end_date.isoformat(),

            'activity_volume': {
                'consultations': {
                    'total': num_consultations,
                    'timeline': [
                        {'date': item['period_date'].strftime('%Y-%m-%d'), 'count': item['count']}
                        for item in consultations_timeline
                    ]
                },
                'new_patients': {
                    'total': new_patients_count,
                    'timeline': [
                        {'date': item['period_date'].strftime('%Y-%m-%d'), 'count': item['count']}
                        for item in new_patients_timeline
                    ]
                },
                'medical_acts': {
                    'total': total_medical_acts,
                    'consultations': num_consultations,
                    'lab_orders': lab_orders_count,
                    'pharmacy': pharmacy_count,
                }
            },

            'performance': {
                'avg_wait_time_minutes': round(avg_wait_time, 1),
                'avg_consultation_duration_minutes': round(avg_consultation_duration, 1),
                'total_visits_tracked': len(wait_times)
            },

            'financial': {
                'total_revenue': round(total_revenue, 2),
                'collected_revenue': round(collected_revenue, 2),
                'partial_payments_revenue': round(partial_payments_revenue, 2),
                'partial_payments_count': partial_payments_count,
                'mobile_money_revenue': round(mobile_money_revenue, 2),
                'mobile_money_count': mobile_money_count,
                'cash_revenue': round(cash_revenue, 2),
                'revenue_by_payment_method': {
                    k: round(v, 2) for k, v in revenue_by_payment_method.items()
                },
                'day_revenue': round(day_revenue, 2),
                'night_revenue': round(night_revenue, 2),
                'day_invoices_count': day_invoices_count,
                'night_invoices_count': night_invoices_count,
                'consultation_revenue': round(consultation_revenue, 2),
                'lab_revenue': round(lab_revenue, 2),
                'lab_exams_revenue': round(exams_revenue, 2),
                'lab_kit_revenue': round(kit_revenue, 2),
                'subcontract_revenue': round(subcontract_revenue, 2),
                'subcontract_count': subcontract_count,
                'subcontract_by_lab': per_subcontractor,
                'pharmacy_revenue': round(pharmacy_revenue, 2),
                'pharmacy_only_revenue': round(pharmacy_only_revenue, 2),
                'other_revenue': round(other_revenue, 2),
                'avg_consultation_cost': round(avg_consultation_cost, 2),
                'avg_lab_cost': round(avg_lab_cost, 2),
                'avg_cost_per_act': round(avg_cost_per_act, 2),
                'avg_cost_per_patient': avg_cost_per_patient,
                'revenue_timeline': revenue_timeline
            },

            'patients': {
                'total': total_patients,
                'recurring': recurring_patients,
                'timeline': patients_timeline,
            },

            'hospitalization': {
                'patients_count': hospitalized_patients_count,
                'avg_stay_days': avg_stay_days,
                'beds_occupied': beds_occupied,
            }
        })


class EnhancedRevenueAnalyticsView(APIView):
    """
    Enhanced revenue analytics with daily/weekly/monthly aggregation
    Filters: period (day/week/month), start_date, end_date, invoice_type
    IMPORTANT: Only counts PAID invoices (status='paid')
    """
    permission_classes = [CanViewRevenue]

    def get(self, request):
        organization = request.user.organization
        period = request.GET.get('period', 'day')  # day, week, month
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')
        invoice_type = request.GET.get('invoice_type')  # optional filter

        # Base queryset: ONLY paid invoices — exclude credit notes
        invoices = Invoice.objects.filter(
            organization=organization,
            status='paid'
        ).exclude(invoice_type='credit_note')

        if start_date:
            invoices = invoices.filter(created_at__date__gte=start_date)
        if end_date:
            invoices = invoices.filter(created_at__date__lte=end_date)
        if invoice_type:
            invoices = invoices.filter(invoice_type=invoice_type)

        # Total revenue across ALL activities
        total_stats = invoices.aggregate(
            total_revenue=Sum('total_amount'),
            total_invoices=Count('id'),
            avg_invoice_amount=Avg('total_amount')
        )

        # Répartition CA par activité réelle — via les items pour toutes les factures
        # Les factures standard regroupent médicaments, soins, consultations → on décompose par catégorie d'item
        # Mapping catégorie → activité normalisée
        CAT_TO_ACTIVITY = {
            'consultations':             'healthcare_consultation',
            'soins infirmiers':          'healthcare_services',
            'actes medicaux':            'healthcare_services',
            'chirurgie':                 'healthcare_services',
            'hospitalisation':           'healthcare_services',
            'surveillance':              'healthcare_services',
            'autres services':           'healthcare_services',
            'medicaments':               'healthcare_pharmacy',
            'consommables laboratoire':  'healthcare_pharmacy',
            'materiel medical':          'healthcare_pharmacy',
        }
        # Consultation détectée aussi via nom produit/description (items sans catégorie)
        CONSULT_KEYWORDS = ['consultation']

        activity_acc = {}

        def _add_activity(act, rev, cnt=1):
            if act not in activity_acc:
                activity_acc[act] = {'revenue': 0.0, 'count': 0}
            activity_acc[act]['revenue'] += float(rev or 0)
            activity_acc[act]['count'] += int(cnt or 0)

        # Factures healthcare_* directes (labo, pharmacie, services) → montant total de la facture.
        # Depuis novembre 2026, un bilan mixte est facture UNE seule fois : la facture
        # porte le type « laboratoire » mais contient aussi des lignes d'imagerie.
        # On les retire du laboratoire et on les rend a l'imagerie, sinon le chiffre
        # d'affaires de l'imagerie — et donc la part du medecin — serait sous-evalue.
        from apps.invoicing.models import InvoiceItem as _Ligne
        imagerie_sur_autres_factures = _Ligne.objects.filter(
            invoice__in=invoices, service_type='imaging'
        ).exclude(invoice__invoice_type='healthcare_imaging').aggregate(
            s=Sum('total_price')
        )['s'] or 0

        for inv_type in ['healthcare_laboratory', 'healthcare_imaging', 'healthcare_maternity', 'healthcare_vaccination', 'healthcare_pharmacy', 'healthcare_services']:
            agg = invoices.filter(invoice_type=inv_type).aggregate(
                rev=Sum('total_amount'), cnt=Count('id')
            )
            rev = float(agg['rev'] or 0)
            if inv_type == 'healthcare_laboratory':
                rev -= float(imagerie_sur_autres_factures)
            elif inv_type == 'healthcare_imaging':
                rev += float(imagerie_sur_autres_factures)
            if rev:
                _add_activity(inv_type, rev, agg['cnt'] or 0)

        # Tous les items des factures healthcare_consultation + standard → décomposer par catégorie.
        # Accumulé à PART (decomp_acc) et non dans activity_acc : ces deux invoice_type sont les
        # SEULS à jamais passer par cette décomposition, alors que 'healthcare_pharmacy' et
        # 'healthcare_services' reçoivent AUSSI une contribution directe (facture entière) juste
        # au-dessus. Mélanger les deux dans le même dict avant la correction de remise ci-dessous
        # faussait discountable_items_total (il incluait alors du CA pharmacie/services qui n'avait
        # rien à voir avec decomp_inv_total), et la mise à l'échelle rognait à tort le CA direct —
        # d'où un total par activité qui ne recollait plus au CA brut.
        decomp_acc = {}

        def _add_decomp(act, rev, cnt=1):
            if act not in decomp_acc:
                decomp_acc[act] = {'revenue': 0.0, 'count': 0}
            decomp_acc[act]['revenue'] += float(rev or 0)
            decomp_acc[act]['count'] += int(cnt or 0)

        all_items = InvoiceItem.objects.filter(
            invoice__in=invoices.filter(
                invoice_type__in=['healthcare_consultation', 'standard']
            )
        ).select_related('product__category')

        for item in all_items:
            cat_name = (
                item.product.category.name if item.product and item.product.category else None
            ) or ''
            cat_lower = cat_name.strip().lower()
            prod_name = (
                (item.product.name if item.product else None) or item.description or ''
            ).lower()

            # Détecter consultation : catégorie exacte "Consultations" OU description "Consultation M"
            is_consult = (cat_lower == 'consultations') or ('consultation m' in prod_name)
            if is_consult:
                _add_decomp('healthcare_consultation', item.total_price)
                continue

            # Mapper via catégorie
            matched = None
            for key, act in CAT_TO_ACTIVITY.items():
                if key in cat_lower:
                    matched = act
                    break
            if matched:
                _add_decomp(matched, item.total_price)
            else:
                # Catégorie inconnue → propharmacie comptoir
                _add_decomp('standard', item.total_price)

        # Correction des remises au niveau facture : si la somme des items discountables
        # dépasse le montant réel payé, on redistribue proportionnellement.
        # IMPORTANT : healthcare_consultation est discount_exempt → son montant ne change jamais.
        # La remise ne s'applique qu'aux catégories discountables (pharmacie, soins, divers),
        # et uniquement à l'intérieur de decomp_acc (donc jamais au CA direct labo/imagerie/
        # pharmacie/services agrégé plus haut).
        consult_revenue = decomp_acc.get('healthcare_consultation', {}).get('revenue', 0.0)
        decomp_inv_total = float(
            invoices.filter(invoice_type__in=['healthcare_consultation', 'standard'])
            .aggregate(t=Sum('total_amount'))['t'] or 0
        )
        # Sous-total discountable = total facture - part consultation (qui reste intacte)
        discountable_inv_total = decomp_inv_total - consult_revenue
        discountable_items_total = sum(
            v['revenue'] for k, v in decomp_acc.items() if k != 'healthcare_consultation'
        )
        if discountable_items_total > 0 and abs(discountable_items_total - discountable_inv_total) > 0.01:
            scale = discountable_inv_total / discountable_items_total
            for k in decomp_acc:
                if k != 'healthcare_consultation':
                    decomp_acc[k]['revenue'] *= scale

        # Fusionner la décomposition (corrigée) dans le total par activité, en s'additionnant à
        # une éventuelle contribution directe déjà présente (ex: healthcare_pharmacy alimenté à
        # la fois par les factures de type pharmacie directes ET par les items médicaments des
        # factures 'standard').
        for act, v in decomp_acc.items():
            _add_activity(act, v['revenue'], v['count'])

        # Sous-traitance labo : informationnel uniquement (INCLUSE dans CA Labo healthcare_laboratory)
        # On ne l'ajoute PAS à activity_acc pour éviter le double comptage
        sub_qs = LabOrder.objects.filter(
            organization=organization,
            subcontractor__isnull=False,
        )
        if start_date:
            sub_qs = sub_qs.filter(order_date__date__gte=start_date)
        if end_date:
            sub_qs = sub_qs.filter(order_date__date__lte=end_date)
        sub_inv_ids = sub_qs.exclude(lab_invoice__isnull=True).values_list('lab_invoice_id', flat=True).distinct()
        subcontract_rev = float(Invoice.objects.filter(id__in=sub_inv_ids).aggregate(t=Sum('total_amount'))['t'] or 0)
        subcontract_cnt = sub_qs.count()

        by_activity = sorted(
            [{'invoice_type': act, 'revenue': round(v['revenue'], 2), 'count': v['count'],
              'avg_amount': round(v['revenue'] / v['count'], 2) if v['count'] else 0}
             for act, v in activity_acc.items() if v['revenue'] > 0],
            key=lambda x: x['revenue'], reverse=True
        )

        # Time-based aggregation
        trunc_func = {
            'day': TruncDate,
            'week': TruncWeek,
            'month': TruncMonth
        }.get(period, TruncDate)

        timeline = invoices.annotate(
            period_date=trunc_func('created_at')
        ).values('period_date').annotate(
            revenue=Sum('total_amount'),
            count=Count('id')
        ).order_by('period_date')

        # Libellés français pour chaque type d'activité
        ACTIVITY_LABELS_FR = {
            'healthcare_consultation': 'Consultation médicale',
            'healthcare_laboratory':   'Laboratoire',
            'healthcare_imaging':      'Imagerie médicale',
            'healthcare_maternity':    'Maternité',
            'healthcare_vaccination':  'Vaccination',
            'healthcare_pharmacy':     'Pharmacie / médicaments',
            'healthcare_services':     'Soins / Petite chirurgie / Hospitalisation',
            'standard':                'Vente comptoir / Divers',
            'subcontracting':          'Sous-traitance Labo',
        }

        # Format response
        return Response({
            'period': period,
            'date_range': {
                'start': start_date,
                'end': end_date
            },
            'total_stats': {
                'total_revenue': float(total_stats['total_revenue'] or 0),
                'total_invoices': total_stats['total_invoices'],
                'avg_invoice_amount': float(total_stats['avg_invoice_amount'] or 0)
            },
            'by_activity': [{
                'activity_type': item['invoice_type'],
                'activity_label': ACTIVITY_LABELS_FR.get(item['invoice_type'], item['invoice_type']),
                'revenue': float(item['revenue'] or 0),
                'count': item['count'],
                'avg_amount': float(item['avg_amount'] or 0)
            } for item in by_activity],
            # Sous-traitance : sous-ensemble du CA Laboratoire (déjà inclus, pas additif)
            'subcontracting_info': {
                'revenue': subcontract_rev,
                'count': subcontract_cnt,
                'label': 'Sous-traitance Labo (incluse dans CA Laboratoire)',
            },
            'timeline': [{
                'date': item['period_date'].strftime('%Y-%m-%d') if hasattr(item['period_date'], 'strftime') else str(item['period_date']),
                'revenue': float(item['revenue'] or 0),
                'count': item['count']
            } for item in timeline]
        })


class ServiceRevenueAnalyticsView(APIView):
    """
    Analyze revenue by service/product category with time-based evolution
    Query params: start_date, end_date, period (day/week/month), service_id, category_id
    """
    permission_classes = [CanViewRevenue]

    def _lab_revenue_by_category(self, organization, start_date, end_date, period):
        """
        Pour healthcare_laboratory : on passe par InvoiceItem des factures labo payées.
        Cela garantit que la somme des catégories = total de la facture (kit prélèvement
        et bilans forfaitaires inclus), contrairement à LabOrderItem qui ne couvre que
        les tests individuels.
        """
        # InvoiceItem des factures labo payées
        inv_qs = InvoiceItem.objects.filter(
            invoice__organization=organization,
            invoice__invoice_type='healthcare_laboratory',
            invoice__status='paid',
        ).exclude(invoice__invoice_type='credit_note')
        if start_date:
            inv_qs = inv_qs.filter(invoice__created_at__date__gte=start_date)
        if end_date:
            inv_qs = inv_qs.filter(invoice__created_at__date__lte=end_date)

        # Total = somme de tous les InvoiceItem (tests + kit prélèvement + bilans)
        total_revenue = float(inv_qs.aggregate(t=Sum('total_price'))['t'] or 0)

        # Par catégorie de produit
        # - Items liés à un product → product__category__name
        # - Items sans product (bilans forfaitaires description-only) → 'Bilans forfaitaires'
        by_cat = inv_qs.values(
            'product__category__id', 'product__category__name'
        ).annotate(
            revenue=Sum('total_price'),
            count=Count('id'),
        ).order_by('-revenue')

        categories_data = []
        for c in by_cat:
            rev = float(c['revenue'] or 0)
            cat_name = c['product__category__name']
            if not cat_name:
                cat_name = 'Bilans forfaitaires' if c['product__category__id'] is None else 'Non catégorisé'
            categories_data.append({
                'category_id': str(c['product__category__id']) if c['product__category__id'] else None,
                'category_name': cat_name,
                'revenue': rev,
                'count': c['count'] or 0,
                'transactions': c['count'] or 0,
                'unique_services': 0,
                'revenue_percent': round(rev / total_revenue * 100, 1) if total_revenue > 0 else 0,
            })

        # Par service (InvoiceItem.description ou product.name)
        by_service = inv_qs.values(
            'product__id', 'product__name', 'product__category__name', 'description'
        ).annotate(
            revenue=Sum('total_price'),
            count=Count('id'),
        ).order_by('-revenue')[:50]

        services_data = []
        for s in by_service:
            rev = float(s['revenue'] or 0)
            name = s['product__name'] or s['description'] or 'N/A'
            services_data.append({
                'service_id': str(s['product__id']) if s['product__id'] else None,
                'service_name': name,
                'product_type': 'lab_test',
                'category': s['product__category__name'] or 'Non catégorisé',
                'revenue': rev,
                'count': s['count'] or 0,
                'transactions': s['count'] or 0,
                'avg_price': round(rev / s['count'], 2) if s['count'] else 0,
                'revenue_percent': round(rev / total_revenue * 100, 1) if total_revenue > 0 else 0,
            })

        # Timeline
        trunc_func = {'day': TruncDate, 'week': TruncWeek, 'month': TruncMonth}.get(period, TruncMonth)
        timeline_qs = inv_qs.annotate(
            period_date=trunc_func('invoice__created_at')
        ).values('period_date').annotate(
            revenue=Sum('total_price'), count=Count('id')
        ).order_by('period_date')
        timeline_data = [
            {
                'date': t['period_date'].strftime('%Y-%m-%d') if hasattr(t['period_date'], 'strftime') else str(t['period_date']),
                'revenue': float(t['revenue'] or 0),
                'count': t['count'] or 0,
            }
            for t in timeline_qs
        ]

        return total_revenue, categories_data, services_data, timeline_data

    def get(self, request):
        organization = request.user.organization
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')
        period = request.GET.get('period', 'month')
        service_id = request.GET.get('service_id')
        category_id = request.GET.get('category_id')
        invoice_type_filter = request.GET.get('invoice_type')  # ex: 'healthcare_laboratory'
        include_standard = request.GET.get('include_standard') == 'true'

        # === Cas spécial : labo — InvoiceItem.product est null, on passe par LabOrderItem ===
        if invoice_type_filter == 'healthcare_laboratory':
            total_revenue, categories_data, services_data, timeline_data = self._lab_revenue_by_category(
                organization, start_date, end_date, period
            )
            return Response({
                'total_revenue': total_revenue,
                'total_transactions': sum(c['count'] for c in categories_data),
                'by_service': services_data,
                'by_category': categories_data,
                'timeline': timeline_data,
                'period': period,
                'filters': {'categories': [], 'selected_service_id': service_id, 'selected_category_id': category_id},
            })

        # Base queryset: invoice items from paid invoices (hors avoirs)
        queryset = InvoiceItem.objects.filter(
            invoice__organization=organization,
            invoice__status='paid'
        ).exclude(invoice__invoice_type='credit_note')

        if start_date:
            queryset = queryset.filter(invoice__created_at__date__gte=start_date)
        if end_date:
            queryset = queryset.filter(invoice__created_at__date__lte=end_date)
        if service_id:
            queryset = queryset.filter(product_id=service_id)
        if category_id:
            queryset = queryset.filter(product__category_id=category_id)

        # Mapping catégories → type d'activité (pour décomposer les factures standard)
        PHARMACY_CATS = ['medicaments', 'consommables laboratoire', 'materiel medical']
        SERVICES_CATS = ['soins infirmiers', 'actes medicaux', 'chirurgie', 'hospitalisation', 'surveillance', 'autres services']

        if invoice_type_filter == 'healthcare_consultation':
            # Consultation : items contenant "consultation" dans toutes les factures
            queryset = queryset.filter(
                Q(product__category__name__iexact="Consultations") |
                Q(description__icontains="Consultation M")
            )
        elif invoice_type_filter == 'healthcare_pharmacy':
            # Pro-pharmacie : factures healthcare_pharmacy + items médicaments/matériel dans standard
            cat_q = Q()
            for cat in PHARMACY_CATS:
                cat_q |= Q(product__category__name__icontains=cat)
            if include_standard:
                queryset = queryset.filter(
                    Q(invoice__invoice_type='healthcare_pharmacy') |
                    (Q(invoice__invoice_type='standard') & cat_q)
                )
            else:
                queryset = queryset.filter(invoice__invoice_type='healthcare_pharmacy')
        elif invoice_type_filter == 'healthcare_services':
            # Soins : factures healthcare_services + items soins/actes dans standard
            cat_q = Q()
            for cat in SERVICES_CATS:
                cat_q |= Q(product__category__name__icontains=cat)
            if include_standard:
                queryset = queryset.filter(
                    Q(invoice__invoice_type='healthcare_services') |
                    (Q(invoice__invoice_type='standard') & cat_q)
                ).exclude(
                    Q(product__category__name__iexact='Consultations') |
                    Q(description__icontains='Consultation M')
                )
            else:
                queryset = queryset.filter(invoice__invoice_type='healthcare_services')
        elif invoice_type_filter == 'standard':
            # Propharmacie : items sans catégorie connue dans standard
            all_known_cats = PHARMACY_CATS + SERVICES_CATS + ['consultations']
            cat_q = Q()
            for cat in all_known_cats:
                cat_q |= Q(product__category__name__icontains=cat)
            queryset = queryset.filter(
                invoice__invoice_type='standard'
            ).filter(product__isnull=False).exclude(cat_q).exclude(
                Q(product__category__name__iexact='Consultations') |
                Q(description__icontains='Consultation M')
            )
        elif invoice_type_filter:
            queryset = queryset.filter(invoice__invoice_type=invoice_type_filter)

        # === Revenue by service/product ===
        by_service = queryset.values(
            'product__id', 'product__name', 'product__product_type',
            'product__category__name'
        ).annotate(
            revenue=Sum('total_price'),
            count=Sum('quantity'),
            transactions=Count('id'),
            avg_price=Avg('unit_price')
        ).order_by('-revenue')

        services_data = []
        total_revenue = 0
        for s in by_service:
            rev = float(s['revenue'] or 0)
            total_revenue += rev
            services_data.append({
                'service_id': str(s['product__id']),
                'service_name': s['product__name'] or 'N/A',
                'product_type': s['product__product_type'] or 'N/A',
                'category': s['product__category__name'] or 'Non catégorisé',
                'revenue': rev,
                'count': s['count'] or 0,
                'transactions': s['transactions'],
                'avg_price': float(s['avg_price'] or 0),
            })

        # Add percentage
        for s in services_data:
            s['revenue_percent'] = round(s['revenue'] / total_revenue * 100, 1) if total_revenue > 0 else 0

        # === Revenue by category ===
        by_category = queryset.values(
            'product__category__id', 'product__category__name'
        ).annotate(
            revenue=Sum('total_price'),
            count=Sum('quantity'),
            transactions=Count('id'),
            unique_services=Count('product', distinct=True)
        ).order_by('-revenue')

        categories_data = []
        for c in by_category:
            rev = float(c['revenue'] or 0)
            categories_data.append({
                'category_id': str(c['product__category__id']) if c['product__category__id'] else None,
                'category_name': c['product__category__name'] or 'Non catégorisé',
                'revenue': rev,
                'count': c['count'] or 0,
                'transactions': c['transactions'],
                'unique_services': c['unique_services'],
                'revenue_percent': round(rev / total_revenue * 100, 1) if total_revenue > 0 else 0
            })

        # === Timeline for selected service/category ===
        trunc_func = {
            'day': TruncDate,
            'week': TruncWeek,
            'month': TruncMonth
        }.get(period, TruncMonth)

        timeline_qs = queryset
        if service_id:
            timeline_qs = timeline_qs.filter(product_id=service_id)
        if category_id:
            timeline_qs = timeline_qs.filter(product__category_id=category_id)

        timeline = timeline_qs.annotate(
            period_date=trunc_func('invoice__created_at')
        ).values('period_date').annotate(
            revenue=Sum('total_price'),
            count=Sum('quantity')
        ).order_by('period_date')

        timeline_data = []
        for t in timeline:
            timeline_data.append({
                'date': t['period_date'].strftime('%Y-%m-%d') if hasattr(t['period_date'], 'strftime') else str(t['period_date']),
                'revenue': float(t['revenue'] or 0),
                'count': t['count'] or 0
            })

        # === Available categories for filter ===
        from apps.invoicing.models import ProductCategory
        available_categories = ProductCategory.objects.filter(
            organization=organization,
            is_active=True
        ).values('id', 'name').order_by('name')

        return Response({
            'total_revenue': total_revenue,
            'total_transactions': queryset.count(),
            'by_service': services_data[:50],
            'by_category': categories_data,
            'timeline': timeline_data,
            'period': period,
            'filters': {
                'categories': [{'id': str(c['id']), 'name': c['name']} for c in available_categories],
                'selected_service_id': service_id,
                'selected_category_id': category_id,
            }
        })


class LabOrdersStatusWidgetView(APIView):
    """
    Widget data for Lab Orders Status dashboard widget.
    Returns totals, revenue, critical results, avg turnaround, and status breakdown.
    Query params: period (last_7_days | last_30_days | last_90_days)
    Read-only — does not modify any data.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        period = request.GET.get('period', 'last_30_days')
        start_date_param = request.GET.get('start_date')
        end_date_param = request.GET.get('end_date')

        # Use explicit date range if provided, else fall back to period
        if start_date_param:
            try:
                start_date_val = date.fromisoformat(start_date_param)
            except (ValueError, AttributeError):
                start_date_val = date.today() - timedelta(days=30)
        else:
            period_days = {'last_7_days': 7, 'last_30_days': 30, 'last_90_days': 90}
            days = period_days.get(period, 30)
            start_date_val = date.today() - timedelta(days=days)

        end_date_val = None
        if end_date_param:
            try:
                end_date_val = date.fromisoformat(end_date_param)
            except (ValueError, AttributeError):
                end_date_val = None

        orders = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date_val
        )
        if end_date_val:
            orders = orders.filter(order_date__date__lte=end_date_val)

        total_orders = orders.count()
        # CA = uniquement les factures labo PAYÉES (cohérence avec onglet Revenus)
        # Une facture peut couvrir plusieurs LabOrder (lab_invoice est un FK côté LabOrder) :
        # on dé-duplique les factures avant de sommer, sinon un même montant est compté
        # une fois par commande rattachée à la facture.
        revenue = Invoice.objects.filter(
            lab_orders__in=orders,
            status='paid'
        ).distinct().aggregate(total=Sum('total_amount'))['total'] or 0

        # Critical: items flagged is_critical
        # Build base item filter matching the same date range
        item_date_filter = Q(lab_order__organization=organization, lab_order__order_date__date__gte=start_date_val)
        if end_date_val:
            item_date_filter &= Q(lab_order__order_date__date__lte=end_date_val)

        critical_results = LabOrderItem.objects.filter(item_date_filter, is_critical=True).count()

        # Avg turnaround: (result_entered_at - order_date) in hours for completed items
        avg_turnaround_hours = None
        try:
            avg_result = LabOrderItem.objects.filter(
                item_date_filter,
                result_entered_at__isnull=False
            ).annotate(
                turnaround=ExpressionWrapper(
                    F('result_entered_at') - F('lab_order__order_date'),
                    output_field=DurationField()
                )
            ).aggregate(avg=Avg('turnaround'))

            if avg_result['avg']:
                avg_turnaround_hours = round(avg_result['avg'].total_seconds() / 3600, 1)
        except Exception:
            # Fallback: calculate in Python (compatible with all DB backends)
            items = LabOrderItem.objects.filter(
                item_date_filter,
                result_entered_at__isnull=False
            ).select_related('lab_order').values_list('result_entered_at', 'lab_order__order_date')
            durations = [
                (r - o).total_seconds() / 3600
                for r, o in items if r and o and r >= o
            ]
            if durations:
                avg_turnaround_hours = round(sum(durations) / len(durations), 1)

        # Status breakdown
        status_list = ['pending', 'sample_collected', 'in_progress', 'completed',
                       'results_ready', 'results_delivered', 'cancelled']
        by_status = {s: orders.filter(status=s).count() for s in status_list}

        # === Per-test-type turnaround breakdown ===
        by_test_type = []
        try:
            items_qs = LabOrderItem.objects.filter(
                item_date_filter,
            ).select_related('lab_test', 'lab_test__category')

            # Group by test
            from django.db.models import Subquery, OuterRef
            test_groups = items_qs.values(
                'lab_test__name', 'lab_test__test_code', 'lab_test__category__name',
                'lab_test__estimated_turnaround_hours'
            ).annotate(
                count=Count('id'),
            ).order_by('-count')

            for tg in test_groups:
                test_name = tg['lab_test__name']
                test_code = tg['lab_test__test_code']
                category = tg['lab_test__category__name'] or 'Non classé'
                estimated = tg['lab_test__estimated_turnaround_hours'] or 24
                count = tg['count']

                # Calculate avg turnaround in Python (SQLite-compatible)
                completed_items = items_qs.filter(
                    lab_test__name=test_name,
                    lab_test__test_code=test_code,
                    result_entered_at__isnull=False,
                ).values_list('result_entered_at', 'lab_order__order_date')

                durations = [
                    (r - o).total_seconds() / 3600
                    for r, o in completed_items if r and o and r >= o
                ]
                avg_hours = round(sum(durations) / len(durations), 1) if durations else None

                # Overdue = items where actual turnaround > estimated
                overdue_count = sum(1 for d in durations if d > estimated)

                variance = round(avg_hours - estimated, 1) if avg_hours is not None else None

                by_test_type.append({
                    'test_name': test_name,
                    'test_code': test_code,
                    'category': category,
                    'count': count,
                    'completed_count': len(durations),
                    'avg_turnaround_hours': avg_hours,
                    'estimated_turnaround_hours': estimated,
                    'overdue_count': overdue_count,
                    'variance_hours': variance,
                })
        except Exception:
            pass  # Graceful fallback — by_test_type stays empty

        return Response({
            'success': True,
            'data': {
                'laboratory': {
                    'total_orders': total_orders,
                    'revenue': float(revenue),
                    'critical_results': critical_results,
                    'avg_turnaround_hours': avg_turnaround_hours,
                    'by_status': by_status,
                    'by_test_type': by_test_type,
                }
            }
        })


class LabStageTimingView(APIView):
    """
    Average time spent at each stage of a lab order lifecycle:
      - En attente  : order_date → sample_collected_at
      - Prélevé     : sample_collected_at → results_completed_at
      - Résultats   : results_completed_at → results_verified_at
      - Total       : order_date → results_verified_at  (fully completed orders only)
    Query params: start_date, end_date
    """
    permission_classes = [IsAuthenticated]

    def _avg_hours(self, queryset, field_start, field_end):
        """Return average hours between two DateTimeField columns."""
        durations = []
        for obj in queryset:
            t_start = getattr(obj, field_start)
            t_end = getattr(obj, field_end)
            if t_start and t_end and t_end >= t_start:
                durations.append((t_end - t_start).total_seconds() / 3600)
        if not durations:
            return None, 0
        return round(sum(durations) / len(durations), 2), len(durations)

    def get(self, request):
        organization = request.user.organization
        today = date.today()
        start_date_str = request.GET.get('start_date')
        end_date_str = request.GET.get('end_date')
        start_date = datetime.strptime(start_date_str, '%Y-%m-%d').date() if start_date_str else today - timedelta(days=30)
        end_date = datetime.strptime(end_date_str, '%Y-%m-%d').date() if end_date_str else today

        base_qs = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
        )

        # Stage 1: En attente → Prélevé (order_date → sample_collected_at)
        stage1_qs = base_qs.filter(sample_collected_at__isnull=False)
        avg_pending_to_collected, count1 = self._avg_hours(stage1_qs, 'order_date', 'sample_collected_at')

        # Stage 2: Prélevé → Résultats saisis (sample_collected_at → results_completed_at)
        stage2_qs = base_qs.filter(sample_collected_at__isnull=False, results_completed_at__isnull=False)
        avg_collected_to_results, count2 = self._avg_hours(stage2_qs, 'sample_collected_at', 'results_completed_at')

        # Stage 3: Résultats saisis → Validé (results_completed_at → results_verified_at)
        stage3_qs = base_qs.filter(results_completed_at__isnull=False, results_verified_at__isnull=False)
        avg_results_to_validated, count3 = self._avg_hours(stage3_qs, 'results_completed_at', 'results_verified_at')

        # Total turnaround: order_date → results_verified_at (fully completed orders)
        fully_done_qs = base_qs.filter(results_verified_at__isnull=False)
        avg_total_turnaround, count_total = self._avg_hours(fully_done_qs, 'order_date', 'results_verified_at')

        return Response({
            'start_date': start_date.isoformat(),
            'end_date': end_date.isoformat(),
            'total_orders': base_qs.count(),
            'stages': [
                {
                    'key': 'pending_to_collected',
                    'label': 'En attente → Prélevé',
                    'avg_hours': avg_pending_to_collected,
                    'count': count1,
                },
                {
                    'key': 'collected_to_results',
                    'label': 'Prélevé → Résultats saisis',
                    'avg_hours': avg_collected_to_results,
                    'count': count2,
                },
                {
                    'key': 'results_to_validated',
                    'label': 'Résultats saisis → Validé',
                    'avg_hours': avg_results_to_validated,
                    'count': count3,
                },
                {
                    'key': 'total_turnaround',
                    'label': 'Délai total (En attente → Validé)',
                    'avg_hours': avg_total_turnaround,
                    'count': count_total,
                },
            ]
        })


class PrescriberAnalyticsView(APIView):
    """
    GET /analytics/healthcare/prescribers/
    Query params: start_date, end_date, period (day/week/month), prescriber_id
    Returns per-prescriber stats: patient count, revenue, % share, commission amount
    """
    permission_classes = [CanViewRevenue]

    def get(self, request):
        from decimal import Decimal
        organization = request.user.organization
        period = request.GET.get('period', 'month')
        start_date = request.GET.get('start_date')
        end_date = request.GET.get('end_date')
        prescriber_id = request.GET.get('prescriber_id')

        queryset = LabOrder.objects.filter(
            organization=organization,
            prescriber__isnull=False,
        ).exclude(status='cancelled')

        if start_date:
            queryset = queryset.filter(order_date__date__gte=start_date)
        if end_date:
            queryset = queryset.filter(order_date__date__lte=end_date)
        if prescriber_id:
            queryset = queryset.filter(prescriber_id=prescriber_id)

        # Per-prescriber aggregation
        by_prescriber_qs = queryset.values(
            'prescriber__id',
            'prescriber__first_name',
            'prescriber__last_name',
            'prescriber__clinic_name',
            'prescriber__commission_rate',
            'prescriber__pricing_mode',
        ).annotate(
            patient_count=Count('patient', distinct=True),
            orders_count=Count('id'),
            total_revenue=Sum('total_price'),
        ).order_by('-orders_count')

        # Grand total revenue for % share calculation
        grand_total = queryset.aggregate(t=Sum('total_price'))['t'] or Decimal('0')

        rows = []
        for row in by_prescriber_qs:
            revenue = row['total_revenue'] or Decimal('0')
            pricing_mode = row.get('prescriber__pricing_mode') or 'commission'
            share_pct = float(revenue / grand_total * 100) if grand_total else 0

            if pricing_mode == 'subcontract':
                # Prescripteur sous-traitant : tarif négocié, aucun reversement.
                commission_amount = Decimal('0.00')
                commission_rate = None
            elif pricing_mode == 'custom_price':
                # Prescripteur "prix libre" : le dû n'est pas un %, c'est la somme
                # (prix facturé au patient − prix catalogue normal) sur les tests
                # individuels (les bilans/panels gardent leur forfait, non concernés).
                prescriber_orders = queryset.filter(prescriber_id=row['prescriber__id'])
                due_agg = LabOrderItem.objects.filter(
                    lab_order__in=prescriber_orders, panel__isnull=True
                ).aggregate(due=Sum(F('price') - F('lab_test__price')))
                commission_amount = (due_agg['due'] or Decimal('0')).quantize(Decimal('0.01'))
                commission_rate = None
            else:
                rate = row['prescriber__commission_rate'] or Decimal('0')
                commission_amount = (revenue * rate / Decimal('100')).quantize(Decimal('0.01'))
                commission_rate = float(row['prescriber__commission_rate'] or 0)

            rows.append({
                'prescriber_id': str(row['prescriber__id']),
                'prescriber_name': f"Dr {row['prescriber__last_name']} {row['prescriber__first_name']}",
                'clinic_name': row['prescriber__clinic_name'],
                'pricing_mode': pricing_mode,
                'commission_rate': commission_rate,
                'patient_count': row['patient_count'],
                'orders_count': row['orders_count'],
                'total_revenue': float(revenue),
                'commission_amount': float(commission_amount),
                'revenue_share_pct': round(share_pct, 2),
            })

        # Timeline aggregated by period
        trunc_map = {'day': TruncDate, 'week': TruncWeek, 'month': TruncMonth}
        trunc_func = trunc_map.get(period, TruncMonth)
        timeline = (
            queryset
            .annotate(period_date=trunc_func('order_date'))
            .values('period_date')
            .annotate(orders_count=Count('id'), revenue=Sum('total_price'))
            .order_by('period_date')
        )

        return Response({
            'period': period,
            'grand_total_revenue': float(grand_total),
            'by_prescriber': rows,
            'timeline': [
                {
                    'date': t['period_date'].strftime('%Y-%m-%d') if t['period_date'] else None,
                    'orders_count': t['orders_count'],
                    'revenue': float(t['revenue'] or 0),
                }
                for t in timeline
            ],
        })


class SubcontractorStatsView(APIView):
    """
    GET /analytics/healthcare/subcontractors/
    Statistiques de sous-traitance : CA, volume, top examens par sous-traitant.
    Params: start_date, end_date, subcontractor_id
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = request.user.organization
        start_date_str = request.GET.get('start_date')
        end_date_str = request.GET.get('end_date')
        subcontractor_id = request.GET.get('subcontractor_id')

        today = date.today()
        start_date = datetime.strptime(start_date_str, '%Y-%m-%d').date() if start_date_str else today - timedelta(days=30)
        end_date = datetime.strptime(end_date_str, '%Y-%m-%d').date() if end_date_str else today

        # Base: commandes sous-traitées sur la période
        orders = LabOrder.objects.filter(
            organization=organization,
            subcontractor__isnull=False,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
        ).select_related('subcontractor', 'lab_invoice')

        if subcontractor_id:
            orders = orders.filter(subcontractor_id=subcontractor_id)

        # Stats globales
        total_orders = orders.count()
        total_patients = orders.values('patient').distinct().count()

        # CA sous-traitance : utiliser le FK lab_invoice (posé lors de la création du batch)
        # plutôt qu'une recherche par nom de client (fragile).
        # On agrège par invoice unique pour éviter de compter plusieurs fois la même facture batch.
        invoice_ids = list(
            orders.exclude(lab_invoice__isnull=True)
            .values_list('lab_invoice_id', flat=True)
            .distinct()
        )
        batch_invoices = Invoice.objects.filter(id__in=invoice_ids)
        # Ce qui a REELLEMENT ete encaisse sur ces factures : total facture moins
        # le solde restant. Une facture reglee a moitie compte donc pour sa moitie,
        # alors qu'avant elle comptait pour zero tant qu'elle n'etait pas soldee.
        paid_revenue = float(sum(
            float(f.total_amount or 0) - float(f.get_balance_due() or 0)
            for f in batch_invoices
        ))

        # Ce que les sous-traitants nous doivent. Une dette n'est pas un chiffre de
        # periode : on la calcule sur TOUT l'historique, sinon un impaye de juillet
        # disparait de l'ecran alors qu'il est toujours du. On additionne les soldes
        # positifs ; les trop-percus sont comptes a part pour ne pas masquer une dette.
        toutes_factures = Invoice.objects.filter(id__in=LabOrder.objects.filter(
            organization=organization, subcontractor__isnull=False
        ).exclude(lab_invoice__isnull=True).values_list('lab_invoice_id', flat=True).distinct())
        if subcontractor_id:
            toutes_factures = Invoice.objects.filter(id__in=LabOrder.objects.filter(
                organization=organization, subcontractor_id=subcontractor_id
            ).exclude(lab_invoice__isnull=True).values_list('lab_invoice_id', flat=True).distinct())

        soldes = [float(f.get_balance_due() or 0) for f in toutes_factures]
        pending_revenue = float(sum(s for s in soldes if s > 0))
        credit_revenue = float(-sum(s for s in soldes if s < 0))

        # Stats par sous-traitant
        per_sub = []
        subcontractors = SubcontractorLab.objects.filter(
            organization=organization,
            is_active=True
        )
        if subcontractor_id:
            subcontractors = subcontractors.filter(id=subcontractor_id)

        for sub in subcontractors:
            sub_orders = orders.filter(subcontractor=sub)
            sub_count = sub_orders.count()
            # Reste du par ce sous-traitant, sur tout l'historique : calcule AVANT
            # le filtre ci-dessous, pour qu'un sous-traitant sans commande recente
            # mais avec une dette reste visible.
            sub_due = float(sum(
                max(float(f.get_balance_due() or 0), 0.0)
                for f in Invoice.objects.filter(id__in=LabOrder.objects.filter(
                    organization=organization, subcontractor=sub
                ).exclude(lab_invoice__isnull=True)
                 .values_list('lab_invoice_id', flat=True).distinct())
            ))
            if sub_count == 0 and sub_due == 0:
                continue
            sub_invoice_ids = list(
                sub_orders.exclude(lab_invoice__isnull=True)
                .values_list('lab_invoice_id', flat=True)
                .distinct()
            )
            sub_invoices = Invoice.objects.filter(id__in=sub_invoice_ids)
            # Encaisse reellement sur la periode, acomptes compris.
            sub_revenue = float(sum(
                float(f.total_amount or 0) - float(f.get_balance_due() or 0)
                for f in sub_invoices
            ))
            sub_patients = sub_orders.values('patient').distinct().count()

            # Top examens pour ce sous-traitant
            top_tests = (
                LabOrderItem.objects.filter(lab_order__in=sub_orders)
                .values('lab_test__name', 'lab_test__test_code')
                .annotate(count=Count('id'))
                .order_by('-count')[:5]
            )

            # Statuts des ordres
            status_breakdown = {
                s['status']: s['count']
                for s in sub_orders.values('status').annotate(count=Count('id'))
            }

            per_sub.append({
                'id': str(sub.id),
                'name': sub.name,
                'phone': sub.phone,
                'orders_count': sub_count,
                'patients_count': sub_patients,
                'revenue_paid': sub_revenue,
                'amount_due': sub_due,
                'status_breakdown': status_breakdown,
                'top_tests': [
                    {'name': t['lab_test__name'], 'code': t['lab_test__test_code'], 'count': t['count']}
                    for t in top_tests
                ],
            })

        per_sub.sort(key=lambda x: x['revenue_paid'], reverse=True)

        return Response({
            'period': {'start': start_date.isoformat(), 'end': end_date.isoformat()},
            'summary': {
                'total_orders': total_orders,
                'total_patients': total_patients,
                'revenue_paid': paid_revenue,
                'revenue_pending': pending_revenue,
                'revenue_credit': credit_revenue,
            },
            'by_subcontractor': per_sub,
        })


class PatientActivityView(APIView):
    """
    Patient activity by day and by activity type.
    Source of truth: invoice items (categorized by product category + invoice_type)
    + Consultation model + LabOrder model (for subcontracting).

    Category → activity mapping:
      consultation : invoice_type='healthcare_consultation'
                     OR category icontains 'consultation' or 'acte médical'
                     OR Consultation model record
      labo         : invoice_type='healthcare_laboratory'
                     OR category icontains 'consommable labo'
                     OR LabOrder model record
      pharmacie    : category icontains 'medicament' or 'materiel medical'
                     OR invoice_type='healthcare_pharmacy'
                     OR PharmacyDispensing record
      soins        : category icontains 'soin' or 'surveillance' or 'hospitalisation'
                     OR invoice_type='healthcare_services'
      sous_traitance: LabOrder.subcontractor_id IS NOT NULL
    """
    permission_classes = [IsAuthenticated]

    # Category name fragments → activity (case-insensitive)
    CAT_MAP = [
        ('consultation',   ['consultation', 'acte m', 'actes m']),
        ('labo',           ['consommable labo', 'laboratoire', 'autres services']),
        ('pharmacie',      ['medicament', 'materiel medical', 'mat\u00e9riel m\u00e9dical']),
        ('soins',          ['soin', 'surveillance', 'hospitali']),
    ]
    # invoice_type → activity (takes priority over category)
    TYPE_MAP = {
        'healthcare_consultation': 'consultation',
        'healthcare_laboratory':   'labo',
        'healthcare_pharmacy':     'pharmacie',
        'healthcare_services':     'soins',
    }

    @staticmethod
    def _cat_to_activity(cat_name, inv_type, cat_map, type_map):
        if inv_type in type_map:
            return type_map[inv_type]
        if not cat_name:
            return None
        low = cat_name.lower()
        for activity, fragments in cat_map:
            if any(f in low for f in fragments):
                return activity
        return None

    def get(self, request):
        organization = request.user.organization
        start_date_str = request.GET.get('start_date')
        end_date_str = request.GET.get('end_date')

        from apps.pharmacy.models import PharmacyDispensing
        from collections import defaultdict
        from apps.invoicing.models import InvoiceItem

        today = date.today()
        try:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d').date() if start_date_str else (today - timedelta(days=30))
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d').date() if end_date_str else today
        except (ValueError, TypeError):
            start_date = today - timedelta(days=30)
            end_date = today

        patient_days = defaultdict(lambda: {
            'labo': False, 'consultation': False,
            'pharmacie': False, 'soins': False, 'sous_traitance': False,
            'patient_name': '', 'patient_id': None,
        })

        def upsert(day_str, patient_id, patient_name, activity):
            key = (day_str, str(patient_id))
            patient_days[key][activity] = True
            if not patient_days[key]['patient_name']:
                patient_days[key]['patient_name'] = patient_name
            patient_days[key]['patient_id'] = str(patient_id)

        # ── SOURCE 1 : Invoice items VALIDÉES (paid OU sent) — source de vérité principale ──
        # Exclut brouillons non émis, avoirs, factures sous-traitance reçues (patients externes)
        items = InvoiceItem.objects.filter(
            invoice__organization=organization,
            invoice__created_at__date__gte=start_date,
            invoice__created_at__date__lte=end_date,
            invoice__client__isnull=False,
            invoice__status__in=['paid', 'sent', 'overdue'],
        ).exclude(
            invoice__invoice_type='credit_note'
        ).exclude(
            invoice__is_subcontractor_invoice=True
        ).values(
            'invoice__created_at',
            'invoice__client_id',
            'invoice__client__name',
            'invoice__invoice_type',
            'product__category__name',
        )

        for item in items:
            activity = self._cat_to_activity(
                item['product__category__name'],
                item['invoice__invoice_type'],
                self.CAT_MAP,
                self.TYPE_MAP,
            )
            if activity is None:
                continue
            raw_dt = item['invoice__created_at']
            d = raw_dt.date().isoformat() if hasattr(raw_dt, 'date') else str(raw_dt)[:10]
            upsert(d, item['invoice__client_id'], item['invoice__client__name'] or 'Inconnu', activity)

        # ── SOURCE 2 : LabOrder — NOS patients seulement (exclut sous-traitance reçue) ──
        # subcontractor_patient__isnull=True = c'est notre patient (pas un patient d'un autre labo)
        for lo in LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
            patient__isnull=False,
            subcontractor_patient__isnull=True,
        ).values('order_date', 'patient_id', 'subcontractor_id', 'patient__name'):
            raw_dt = lo['order_date']
            d = raw_dt.date().isoformat() if hasattr(raw_dt, 'date') else str(raw_dt)[:10]
            upsert(d, lo['patient_id'], lo['patient__name'] or 'Inconnu', 'labo')
            if lo.get('subcontractor_id'):
                # Notre patient, mais examen envoyé à un sous-traitant externe
                upsert(d, lo['patient_id'], lo['patient__name'] or 'Inconnu', 'sous_traitance')

        # ── SOURCE 3 : PharmacyDispensing (OTC sans facture patient) ──
        for ph in PharmacyDispensing.objects.filter(
            organization=organization,
            dispensed_at__date__gte=start_date,
            dispensed_at__date__lte=end_date,
            patient__isnull=False,
        ).values('dispensed_at', 'patient_id', 'patient__name'):
            raw_dt = ph['dispensed_at']
            d = raw_dt.date().isoformat() if hasattr(raw_dt, 'date') else str(raw_dt)[:10]
            upsert(d, ph['patient_id'], ph['patient__name'] or 'Inconnu', 'pharmacie')

        # ── Sous-traitance reçue : analyses de patients externes (pas nos patients) ──
        analyses_recues_qs = LabOrder.objects.filter(
            organization=organization,
            order_date__date__gte=start_date,
            order_date__date__lte=end_date,
            subcontractor_patient__isnull=False,
        )
        analyses_recues = analyses_recues_qs.count()
        # Group by external lab name (SubcontractorLab.name)
        analyses_recues_by_source = list(
            analyses_recues_qs
            .values('subcontractor_patient__subcontractor__name')
            .annotate(count=Count('id'))
            .order_by('-count')
        )

        # --- Build patient_details list ---
        patient_details = []
        for (day_str, pid), info in sorted(patient_days.items()):
            patient_details.append({
                'date': day_str,
                'patient_id': info['patient_id'],
                'patient_name': info['patient_name'],
                'consultation': info['consultation'],
                'labo': info['labo'],
                'pharmacie': info['pharmacie'],
                'soins': info['soins'],
                'sous_traitance': info['sous_traitance'],
            })

        # --- Build daily aggregates ---
        daily = defaultdict(lambda: {'total_patients': set(), 'labo': set(), 'consultation': set(),
                                      'pharmacie': set(), 'soins': set(), 'sous_traitance': set()})
        for (day_str, pid), info in patient_days.items():
            daily[day_str]['total_patients'].add(pid)
            for act in ('labo', 'consultation', 'pharmacie', 'soins', 'sous_traitance'):
                if info[act]:
                    daily[day_str][act].add(pid)

        # Fill every day in range (even with 0)
        all_days = []
        cur = start_date
        while cur <= end_date:
            d = cur.isoformat()
            entry = daily.get(d, {})
            all_days.append({
                'date': d,
                'total': len(entry.get('total_patients', set())),
                'consultation': len(entry.get('consultation', set())),
                'labo': len(entry.get('labo', set())),
                'pharmacie': len(entry.get('pharmacie', set())),
                'soins': len(entry.get('soins', set())),
                'sous_traitance': len(entry.get('sous_traitance', set())),
            })
            cur += timedelta(days=1)

        total_unique = len(set(pid for (_, pid) in patient_days.keys()))

        # Average cost per patient — all invoices except credit notes and subcontracting
        from django.db.models import Sum, Count as DCount
        rev_qs = Invoice.objects.filter(
            organization=organization,
            status__in=['paid', 'sent', 'overdue'],
            created_at__date__gte=start_date,
            created_at__date__lte=end_date,
            client__isnull=False,
        ).exclude(invoice_type='credit_note').exclude(is_subcontractor_invoice=True)

        rev_agg = rev_qs.aggregate(
            total=Sum('total_amount'),
            unique_patients=DCount('client_id', distinct=True),
        )
        total_revenue = float(rev_agg['total'] or 0)
        billed_patients = rev_agg['unique_patients'] or 0
        avg_cost_per_patient = round(total_revenue / billed_patients, 2) if billed_patients else 0

        return Response({
            'period': {'start': start_date.isoformat(), 'end': end_date.isoformat()},
            'daily_counts': all_days,
            'patient_details': patient_details,
            'total_unique_patients': total_unique,
            'avg_cost_per_patient': avg_cost_per_patient,
            'total_revenue_excl_sub': total_revenue,
            'billed_patients': billed_patients,
            'analyses_recues': analyses_recues,
            'analyses_recues_by_source': analyses_recues_by_source,
        })
