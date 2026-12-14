"""
API Views for Consultations app
"""
from rest_framework import generics, status, filters
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django_filters.rest_framework import DjangoFilterBackend
from django.utils import timezone
from datetime import timedelta
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from .services import ConsultationPDFGenerator
from .permissions import CanModifyConsultation
import logging

logger = logging.getLogger(__name__)

from apps.accounts.models import Client
from apps.patients.models import PatientVisit
from apps.invoicing.models import Product
from apps.laboratory.models import LabTest, LabOrder, LabOrderItem
from .models import Consultation, Prescription, PrescriptionItem
from .serializers import (
    ConsultationSerializer,
    ConsultationListSerializer,
    VitalSignsSerializer,
    PrescriptionSerializer,
    PrescriptionListSerializer,
    PrescriptionCreateSerializer,
)


# =============================================================================
# Consultation Views
# =============================================================================

class ConsultationListCreateView(generics.ListCreateAPIView):
    """List all consultations or create a new one"""
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['doctor', 'patient', 'follow_up_required']
    search_fields = ['consultation_number', 'patient__name', 'diagnosis', 'chief_complaint']
    ordering_fields = ['consultation_date', 'created_at']
    ordering = ['-consultation_date']

    def create(self, request, *args, **kwargs):
        return super().create(request, *args, **kwargs)
    
    def get_queryset(self):
        queryset = Consultation.objects.filter(
            organization=self.request.user.organization
        ).select_related('patient', 'doctor', 'visit')
        
        # Filter by date
        date = self.request.query_params.get('date')
        if date:
            queryset = queryset.filter(consultation_date__date=date)
        
        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            queryset = queryset.filter(consultation_date__date__gte=start_date)
        if end_date:
            queryset = queryset.filter(consultation_date__date__lte=end_date)

        # Today only
        today_only = self.request.query_params.get('today', 'false')
        if today_only.lower() == 'true':
            queryset = queryset.filter(consultation_date__date=timezone.localdate())
        
        return queryset
    
    def get_serializer_class(self):
        if self.request.method == 'GET':
            return ConsultationListSerializer
        return ConsultationSerializer
    
    def perform_create(self, serializer):
        # Auto-assign doctor if current user is a doctor
        doctor = None
        if self.request.user.role == 'doctor':
            doctor = self.request.user
        
        serializer.save(
            organization=self.request.user.organization,
            doctor=doctor,
            created_by=self.request.user
        )


_ANTECEDENT_FIELDS = [
    'antecedents_medical', 'antecedents_surgical',
    'antecedents_immuno_allergies', 'antecedents_gyneco_obs',
    'antecedents_lifestyle', 'antecedents_family',
]


class ConsultationDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update, or delete a consultation"""
    serializer_class = ConsultationSerializer
    permission_classes = [IsAuthenticated, CanModifyConsultation]

    def get_queryset(self):
        return Consultation.objects.filter(
            organization=self.request.user.organization
        ).select_related('patient', 'doctor').prefetch_related('prescriptions')

    def perform_update(self, serializer):
        instance = serializer.save()
        # Sync non-empty antecedents back to the patient record (bypass Client.save() validation)
        update_data = {
            f: getattr(instance, f)
            for f in _ANTECEDENT_FIELDS
            if getattr(instance, f)
        }
        if update_data:
            from apps.accounts.models import Client
            Client.objects.filter(pk=instance.patient_id).update(**update_data)


# =============================================================================
# Fin de consultation : demandes d'examens et orientation de la visite
# =============================================================================

def creer_demandes_prescrites(consultation, user):
    """Crée la demande de labo et la demande d'imagerie à partir des examens
    cochés pendant la consultation (prescribed_lab_tests / prescribed_imaging_exam_types).
    Les examens déjà couverts par une demande existante ne sont pas recréés."""
    from decimal import Decimal
    visit = consultation.visit
    org = consultation.organization

    # Laboratoire
    deja = set(
        LabOrderItem.objects.filter(lab_order__in=consultation.lab_orders.exclude(status='cancelled'))
        .values_list('lab_test_id', flat=True)
    )
    a_creer = [t for t in consultation.prescribed_lab_tests.all() if t.id not in deja]
    if a_creer:
        commande = LabOrder.objects.create(
            organization=org, patient=consultation.patient, visit=visit,
            ordered_by=consultation.doctor or user, priority='routine',
            clinical_notes=(consultation.diagnosis or consultation.chief_complaint or '')[:500],
        )
        total = Decimal('0')
        remise = Decimal('0')
        for test in a_creer:
            prix = test.price or Decimal('0')
            r = getattr(test, 'discount', None) or Decimal('0')
            LabOrderItem.objects.create(lab_order=commande, lab_test=test, price=prix, discount=r)
            total += prix
            remise += r
        commande.total_price = total
        commande.discount = remise
        commande.save(update_fields=['total_price', 'discount'])
        consultation.lab_orders.add(commande)

    # Imagerie
    try:
        from apps.imaging.models import ImagingOrder, ImagingOrderItem
    except ImportError:  # module imagerie absent
        return
    examens = list(consultation.prescribed_imaging_exam_types.all())
    if examens:
        filtre = ImagingOrder.objects.filter(organization=org, patient=consultation.patient).exclude(status='cancelled')
        filtre = filtre.filter(visit=visit) if visit else filtre.filter(order_date__date=timezone.localdate())
        deja_img = set(ImagingOrderItem.objects.filter(imaging_order__in=filtre).values_list('exam_type_id', flat=True))
        examens = [e for e in examens if e.id not in deja_img]
    if examens:
        commande = ImagingOrder.objects.create(
            organization=org, patient=consultation.patient, visit=visit,
            ordered_by=consultation.doctor or user, priority='routine',
            clinical_notes=(consultation.diagnosis or consultation.chief_complaint or '')[:500],
        )
        total = Decimal('0')
        remise = Decimal('0')
        for ex in examens:
            prix = ex.price or Decimal('0')
            r = getattr(ex, 'discount', None) or Decimal('0')
            ImagingOrderItem.objects.create(imaging_order=commande, exam_type=ex, price=prix, discount=r)
            total += prix
            remise += r
        commande.total_price = total
        commande.discount = remise
        commande.save(update_fields=['total_price', 'discount'])


def orienter_visite(consultation):
    """Fait avancer la visite liée : labo, pharmacie ou visite terminée."""
    visit = consultation.visit
    if not visit or visit.status in ('completed', 'cancelled', 'no_show'):
        return
    visit.end_consultation()
    a_labo = consultation.lab_orders.exclude(status__in=['results_ready', 'results_delivered', 'cancelled']).exists()
    a_imagerie = visit.imaging_orders.exclude(status__in=['results_ready', 'results_delivered', 'cancelled']).exists() \
        if hasattr(visit, 'imaging_orders') else False
    a_ordonnance = consultation.prescriptions.filter(status__in=['pending', 'partially_filled']).exists()
    if a_labo or a_imagerie:
        visit.send_to_lab()
    elif a_ordonnance:
        visit.send_to_pharmacy()
    else:
        visit.complete_visit()


class UpdateVitalSignsView(APIView):
    """Update only vital signs for a consultation"""
    permission_classes = [IsAuthenticated]
    
    def patch(self, request, pk):
        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Check permission if completed
        if consultation.status == 'completed' and consultation.completed_by != request.user:
            return Response(
                {'error': 'Seul la personne qui a terminé cette consultation peut la modifier.'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        serializer = VitalSignsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        # Update only provided vital signs
        for field, value in serializer.validated_data.items():
            setattr(consultation, field, value)
        
        consultation.save()
        
        return Response(ConsultationSerializer(consultation).data)


class StartConsultationView(APIView):
    """
    Start a consultation from a patient visit
    Creates the consultation record and updates visit status
    """
    permission_classes = [IsAuthenticated]
    
    def post(self, request, visit_id):
        try:
            visit = PatientVisit.objects.get(
                id=visit_id,
                organization=request.user.organization
            )
        except PatientVisit.DoesNotExist:
            return Response(
                {'error': 'Visit not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Check if consultation already exists for this visit
        existing = Consultation.objects.filter(visit=visit).first()
        if existing:
            return Response(
                {'error': 'Consultation already exists for this visit', 
                 'consultation_id': str(existing.id)},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create consultation
        doctor = request.user if request.user.role == 'doctor' else None
        
        consultation = Consultation.objects.create(
            organization=request.user.organization,
            patient=visit.patient,
            visit=visit,
            doctor=doctor,
            chief_complaint=visit.chief_complaint,
        )
        
        # Update visit status
        visit.start_consultation(doctor=doctor)
        
        return Response(
            ConsultationSerializer(consultation).data,
            status=status.HTTP_201_CREATED
        )


class EndConsultationView(APIView):
    """End consultation and update visit status"""
    permission_classes = [IsAuthenticated]
    
    def post(self, request, pk):
        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # ✅ VALIDATION: Si facture existe, elle doit être payée avant de terminer
        if consultation.consultation_invoice:
            if consultation.consultation_invoice.status != 'paid':
                return Response(
                    {
                        'error': 'La facture doit être payée avant de terminer la consultation',
                        'invoice_number': consultation.consultation_invoice.invoice_number,
                        'invoice_status': consultation.consultation_invoice.status,
                        'invoice_id': str(consultation.consultation_invoice.id)
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

        # Demandes d'examens prescrites + orientation de la visite
        creer_demandes_prescrites(consultation, request.user)
        orienter_visite(consultation)

        # Marquer comme terminé si pas déjà fait
        if consultation.status != 'completed':
            consultation.complete_consultation(user=request.user)

        # Auto-create invoice for consultation
        if not consultation.consultation_invoice:
            try:
                from apps.invoicing.models import Invoice, InvoiceItem
                from datetime import timedelta
                
                # Default consultation fee (can be configured per organization)
                consultation_fee = 5000  # XAF - default fee
                
                # Create invoice
                invoice = Invoice.objects.create(
                    created_by=request.user,
                    client=consultation.patient,
                    title=f"Consultation médicale - {consultation.consultation_number}",
                    description=f"Consultation du {consultation.consultation_date.strftime('%d/%m/%Y')}",
                    due_date=timezone.now().date() + timedelta(days=30),
                    subtotal=consultation_fee,
                    total_amount=consultation_fee,
                    status='sent',
                    currency='XAF',
                )
                
                # Add consultation as invoice item
                InvoiceItem.objects.create(
                    invoice=invoice,
                    service_code='CONSULT',
                    description=f"Consultation médicale - Dr. {consultation.doctor.get_full_name() if consultation.doctor else 'N/A'}",
                    quantity=1,
                    unit_price=consultation_fee,
                    total_price=consultation_fee,
                )
                
                # Link invoice to consultation
                consultation.consultation_invoice = invoice
                consultation.save(update_fields=['consultation_invoice'])
                
            except Exception as e:
                # Don't fail consultation end if invoice creation fails
                logger.error(f"Error creating consultation invoice: {e}", exc_info=True)
        
        return Response(ConsultationSerializer(consultation).data)


class GenerateConsultationInvoiceView(APIView):
    """Generate invoice for consultation (manual trigger)"""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        from apps.healthcare.invoice_services import ConsultationInvoiceService

        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        try:
            invoice = ConsultationInvoiceService.generate_invoice(consultation)
            return Response({
                'message': 'Facture créée avec succès',
                'invoice_id': str(invoice.id),
                'invoice_number': invoice.invoice_number,
                'total_amount': float(invoice.total_amount)
            }, status=status.HTTP_201_CREATED)
        except ValueError as e:
            return Response({
                'error': str(e)
            }, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({
                'error': f"Erreur lors de la création de facture: {str(e)}"
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


# =============================================================================
# Workflow & Queue Management Views
# =============================================================================

class TakeVitalsView(APIView):
    """
    Infirmier prend les paramètres vitaux d'un patient
    Transitions: waiting -> ready_for_doctor
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Check permission if completed
        if consultation.status == 'completed' and consultation.completed_by != request.user:
            return Response(
                {'error': 'Seul la personne qui a terminé cette consultation peut la modifier.'},
                status=status.HTTP_403_FORBIDDEN
            )

        # Validate user role
        if request.user.role not in ['nurse', 'doctor']:
            return Response(
                {'error': 'Seuls les infirmiers et médecins peuvent prendre les paramètres vitaux'},
                status=status.HTTP_403_FORBIDDEN
            )

        # Validate vitals data
        serializer = VitalSignsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Take vitals
        consultation.take_vitals(
            nurse_user=request.user,
            vitals_data=serializer.validated_data
        )

        return Response(
            ConsultationSerializer(consultation).data,
            status=status.HTTP_200_OK
        )


class StartConsultationWorkflowView(APIView):
    """
    Médecin démarre la consultation
    Transitions: ready_for_doctor -> in_consultation
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Validate user role
        if request.user.role not in ('doctor', 'admin') and not request.user.is_superuser:
            return Response(
                {'error': 'Seuls les médecins peuvent démarrer une consultation'},
                status=status.HTTP_403_FORBIDDEN
            )

        # Démarre la consultation (heure de début) et passe la visite « En consultation »
        if consultation.status != 'completed':
            consultation.start_consultation(
                doctor_user=request.user if request.user.role == 'doctor' else None)

        return Response(
            ConsultationSerializer(consultation).data,
            status=status.HTTP_200_OK
        )


class CompleteConsultationWorkflowView(APIView):
    """
    Terminer la consultation
    Transitions: in_consultation -> completed
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            consultation = Consultation.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Terminer la consultation, créer les demandes d'examens prescrites
        # et faire avancer la visite (labo, pharmacie ou visite terminée)
        consultation.complete_consultation(user=request.user)
        try:
            creer_demandes_prescrites(consultation, request.user)
        except Exception as e:  # la consultation reste terminée
            logger.error(f"Création des demandes d'examens impossible : {e}", exc_info=True)
        orienter_visite(consultation)

        return Response(
            ConsultationSerializer(consultation).data,
            status=status.HTTP_200_OK
        )


class ConsultationQueueView(APIView):
    """
    Obtenir la file d'attente des consultations
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        date_param = request.query_params.get('date')
        if date_param:
            from datetime import datetime
            date = datetime.strptime(date_param, '%Y-%m-%d').date()
        else:
            date = timezone.now().date()

        queue = Consultation.get_queue(
            organization=request.user.organization,
            date=date
        )

        # Group by status
        waiting = queue.filter(status='waiting')
        vitals_pending = queue.filter(status='vitals_pending')
        ready_for_doctor = queue.filter(status='ready_for_doctor')

        return Response({
            'date': date,
            'total_in_queue': queue.count(),
            'waiting': ConsultationListSerializer(waiting, many=True).data,
            'vitals_pending': ConsultationListSerializer(vitals_pending, many=True).data,
            'ready_for_doctor': ConsultationListSerializer(ready_for_doctor, many=True).data,
        })


class NextPatientView(APIView):
    """
    Obtenir le prochain patient à traiter selon le rôle
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        role = request.user.role
        if role not in ['nurse', 'doctor']:
            return Response(
                {'error': 'Non autorisé'},
                status=status.HTTP_403_FORBIDDEN
            )

        next_patient = Consultation.get_next_patient(
            organization=request.user.organization,
            for_role=role
        )

        if next_patient:
            return Response(ConsultationSerializer(next_patient).data)
        else:
            return Response(
                {'message': 'Aucun patient en attente'},
                status=status.HTTP_204_NO_CONTENT
            )


# =============================================================================
# Prescription Views
# =============================================================================

class PrescriptionListView(generics.ListAPIView):
    """List all prescriptions"""
    serializer_class = PrescriptionListSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['status', 'patient', 'prescriber']
    ordering_fields = ['prescribed_date', 'created_at']
    ordering = ['-prescribed_date']
    
    def get_queryset(self):
        queryset = Prescription.objects.filter(
            organization=self.request.user.organization
        ).select_related('patient', 'prescriber').prefetch_related('items__medication')
        
        # Pending prescriptions only (for pharmacy view)
        pending_only = self.request.query_params.get('pending', 'false')
        if pending_only.lower() == 'true':
            queryset = queryset.filter(status__in=['pending', 'partially_filled'])
        
        # Prescriptions du jour (ordonnances à délivrer)
        if self.request.query_params.get('today', 'false').lower() == 'true':
            queryset = queryset.filter(prescribed_date__date=timezone.localdate())

        # Not expired
        valid_only = self.request.query_params.get('valid', 'false')
        if valid_only.lower() == 'true':
            queryset = queryset.filter(valid_until__gte=timezone.now().date())
        
        return queryset


class PrescriptionDetailView(generics.RetrieveAPIView):
    """Retrieve a prescription with all items"""
    serializer_class = PrescriptionSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        return Prescription.objects.filter(
            organization=self.request.user.organization
        ).select_related('patient', 'prescriber', 'consultation').prefetch_related('items__medication')


class PrescriptionCreateView(APIView):
    """Create a prescription with items"""
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        serializer = PrescriptionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        
        # Get patient
        try:
            patient = Client.objects.get(
                id=data['patient_id'],
                organization=request.user.organization,
                client_type__in=['patient', 'both']
            )
        except Client.DoesNotExist:
            return Response(
                {'error': 'Patient not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Get consultation if provided
        consultation = None
        if data.get('consultation_id'):
            try:
                consultation = Consultation.objects.get(
                    id=data['consultation_id'],
                    organization=request.user.organization
                )
            except Consultation.DoesNotExist:
                pass
        
        # Check permission if consultation is completed
        if consultation and consultation.status == 'completed' and consultation.completed_by != request.user:
            return Response(
                {'error': 'La consultation est terminée. Seul celui qui l\'a terminée peut y ajouter une ordonnance.'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Calculate valid_until
        valid_until = (timezone.now() + timedelta(days=data.get('valid_days', 30))).date()
        
        # Chaque « Enregistrer » renvoie l'ordonnance complete : on remplace celle de la
        # consultation tant que la pharmacie ne l'a pas delivree, au lieu d'en creer une de plus.
        prescription = None
        if consultation:
            existante = consultation.prescriptions.filter(
                pharmacy_dispensing__isnull=True, status='pending'
            ).order_by('-created_at').first()
            if existante and not existante.items.filter(quantity_dispensed__gt=0).exists():
                existante.items.all().delete()
                existante.notes = data.get('notes', existante.notes)
                existante.save(update_fields=['notes'])
                prescription = existante

        # Create prescription
        prescription = prescription or Prescription.objects.create(
            organization=request.user.organization,
            patient=patient,
            consultation=consultation,
            prescriber=request.user if request.user.role == 'doctor' else None,
            created_user=request.user,
            valid_until=valid_until,
            notes=data.get('notes', ''),
        )
        
        # Create prescription items
        for item_data in data['items']:
            medication = None
            medication_name = item_data.get('medication_name', '')
            
            if item_data.get('medication_id'):
                try:
                    medication = Product.objects.get(
                        id=item_data['medication_id'],
                        organization=request.user.organization
                    )
                    medication_name = medication.name
                except Product.DoesNotExist:
                    pass
            
            PrescriptionItem.objects.create(
                prescription=prescription,
                medication=medication,
                medication_name=medication_name,
                dosage=item_data.get('dosage', ''),
                frequency=item_data.get('frequency', ''),
                duration=item_data.get('duration', ''),
                route=item_data.get('route', 'oral'),
                quantity_prescribed=item_data['quantity_prescribed'],
                instructions=item_data.get('instructions', ''),
                notes=item_data.get('notes', ''),
            )
        
        return Response(
            PrescriptionSerializer(prescription).data,
            status=status.HTTP_201_CREATED
        )


class PrescriptionCancelView(APIView):
    """Cancel a prescription"""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            prescription = Prescription.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Prescription.DoesNotExist:
            return Response(
                {'error': 'Prescription not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Check permission if consultation is completed
        consultation = prescription.consultation
        if consultation and consultation.status == 'completed' and consultation.completed_by != request.user:
            return Response(
                {'error': 'La consultation est terminée. Seul celui qui l\'a terminée peut annuler cette ordonnance.'},
                status=status.HTTP_403_FORBIDDEN
            )

        if prescription.status not in ['pending', 'partially_filled']:
            return Response(
                {'error': 'Cannot cancel prescription in current status'},
                status=status.HTTP_400_BAD_REQUEST
            )

        prescription.status = 'cancelled'
        prescription.save()

        return Response(PrescriptionSerializer(prescription).data)


class CreateLabOrderView(APIView):
    """Create a lab order for a consultation"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """
        Create lab order with items
        Expected payload:
        {
            "consultation_id": "uuid",
            "patient_id": "uuid",
            "tests": ["test_id1", "test_id2", ...],
            "priority": "routine",
            "clinical_notes": "..."
        }
        """
        try:
            patient_id = request.data.get('patient_id')
            consultation_id = request.data.get('consultation_id')
            tests = request.data.get('tests', [])
            priority = request.data.get('priority', 'routine')
            clinical_notes = request.data.get('clinical_notes', '')

            if not patient_id or not tests:
                return Response(
                    {'error': 'patient_id and tests are required'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Get patient
            patient = Client.objects.get(
                id=patient_id,
                organization=request.user.organization
            )

            # Get consultation if provided
            consultation = None
            if consultation_id:
                consultation = Consultation.objects.get(
                    id=consultation_id,
                    organization=request.user.organization
                )

            # Check permission if consultation is completed
            if consultation and consultation.status == 'completed' and consultation.completed_by != request.user:
                return Response(
                    {'error': 'La consultation est terminée. Seul celui qui l\'a terminée peut y ajouter des examens.'},
                    status=status.HTTP_403_FORBIDDEN
                )

            # Create lab order
            lab_order = LabOrder.objects.create(
                organization=request.user.organization,
                patient=patient,
                visit=consultation.visit if consultation else None,
                ordered_by=request.user,
                priority=priority,
                clinical_notes=clinical_notes
            )

            # Create lab order items and calculate total
            total_price = 0
            for test_id in tests:
                try:
                    lab_test = LabTest.objects.get(
                        id=test_id,
                        organization=request.user.organization
                    )
                    LabOrderItem.objects.create(
                        lab_order=lab_order,
                        lab_test=lab_test,
                        price=lab_test.price
                    )
                    total_price += lab_test.price
                except LabTest.DoesNotExist:
                    pass

            # Update total price
            lab_order.total_price = total_price
            lab_order.save()

            # Link to consultation if provided
            if consultation:
                consultation.lab_orders.add(lab_order)

            # Serialize response
            from apps.laboratory.serializers import LabOrderSerializer
            return Response(
                LabOrderSerializer(lab_order).data,
                status=status.HTTP_201_CREATED
            )

        except Client.DoesNotExist:
            return Response(
                {'error': 'Patient not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        except Consultation.DoesNotExist:
            return Response(
                {'error': 'Consultation not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


# =============================================================================
# Patient Medical History
# =============================================================================

class PatientMedicalHistoryView(APIView):
    """Get complete medical history for a patient"""
    permission_classes = [IsAuthenticated]
    
    def get(self, request, patient_id):
        try:
            patient = Client.objects.get(
                id=patient_id,
                organization=request.user.organization,
                client_type__in=['patient', 'both']
            )
        except Client.DoesNotExist:
            return Response(
                {'error': 'Patient not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Get consultations
        consultations = Consultation.objects.filter(
            patient=patient
        ).order_by('-consultation_date').select_related('doctor')[:20]
        
        # Get prescriptions
        prescriptions = Prescription.objects.filter(
            patient=patient
        ).order_by('-prescribed_date').prefetch_related('items')[:20]
        
        # Patient allergies and chronic conditions
        patient_info = {
            'id': str(patient.id),
            'name': patient.name,
            'patient_number': patient.patient_number,
            'date_of_birth': patient.date_of_birth,
            'age': patient.get_age(),
            'gender': patient.gender,
            'blood_type': patient.blood_type,
            'allergies': patient.allergies,
            'chronic_conditions': patient.chronic_conditions,
        }
        
        # Statistics
        stats = {
            'total_consultations': Consultation.objects.filter(patient=patient).count(),
            'total_prescriptions': Prescription.objects.filter(patient=patient).count(),
            'total_visits': patient.visits.count() if hasattr(patient, 'visits') else 0,
        }
        
        return Response({
            'patient': patient_info,
            'statistics': stats,
            'recent_consultations': ConsultationListSerializer(consultations, many=True).data,
            'recent_prescriptions': PrescriptionListSerializer(prescriptions, many=True).data,
        })


class TodayConsultationsView(APIView):
    """Get today's consultations summary"""
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        today = timezone.now().date()
        consultations = Consultation.objects.filter(
            organization=request.user.organization,
            consultation_date__date=today
        ).select_related('patient', 'doctor')
        
        # Group by doctor if user is admin/manager
        by_doctor = {}
        for c in consultations:
            doctor_name = c.doctor.get_full_name() if c.doctor else 'Non assigné'
            if doctor_name not in by_doctor:
                by_doctor[doctor_name] = 0
            by_doctor[doctor_name] += 1
        
        return Response({
            'total': consultations.count(),
            'follow_ups_due': consultations.filter(follow_up_required=True).count(),
            'by_doctor': by_doctor,
            'recent': ConsultationListSerializer(
                consultations.order_by('-consultation_date')[:10],
                many=True
            ).data,
        })


class PrescriptionPDFView(APIView):
    """Generate PDF for prescription"""
    permission_classes = [IsAuthenticated]
    
    def get(self, request, pk):
        try:
            prescription = Prescription.objects.get(
                id=pk,
                organization=request.user.organization
            )
        except Prescription.DoesNotExist:
            return Response({'error': 'Prescription not found'}, status=status.HTTP_404_NOT_FOUND)
            
        service = ConsultationPDFGenerator()
        try:
            pdf_buffer = service.generate_prescription_pdf(
                prescription,
                template_type=request.query_params.get('template', 'classic'),
                language=request.query_params.get('lang', 'fr')
            )
            
            filename = f"prescription_{prescription.patient.name}_{prescription.created_at.date()}.pdf"
            response = HttpResponse(pdf_buffer.getvalue(), content_type='application/pdf')
            
            if request.query_params.get('download', 'true') == 'false':
                 response['Content-Disposition'] = f'inline; filename="{filename}"'
            else:
                 response['Content-Disposition'] = f'attachment; filename="{filename}"'
            
            return response
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PatientHistoryPDFView(APIView):
    """Generate PDF for patient medical history"""
    permission_classes = [IsAuthenticated]
    
    def get(self, request, patient_id):
        try:
            patient = Client.objects.get(
                id=patient_id,
                organization=request.user.organization,
                client_type__in=['patient', 'both']
            )
        except Client.DoesNotExist:
            return Response({'error': 'Patient not found'}, status=status.HTTP_404_NOT_FOUND)
            
        consultations = Consultation.objects.filter(
            patient=patient
        ).order_by('-consultation_date').select_related('doctor').prefetch_related('prescriptions__items')
        
        service = ConsultationPDFGenerator()
        try:
            pdf_buffer = service.generate_history_pdf(
                patient,
                consultations,
                template_type=request.query_params.get('template', 'classic'),
                language=request.query_params.get('lang', 'fr')
            )
            
            filename = f"medical_history_{patient.patient_number}.pdf"
            response = HttpResponse(pdf_buffer.getvalue(), content_type='application/pdf')
            
            if request.query_params.get('download', 'true') == 'false':
                 response['Content-Disposition'] = f'inline; filename="{filename}"'
            else:
                 response['Content-Disposition'] = f'attachment; filename="{filename}"'
            
            return response
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)



# ---------------------------------------------------------------------------
# Consultation adaptee a la specialite
# ---------------------------------------------------------------------------

def texte_brut(html):
    """Resultat saisi dans l'editeur riche : on garde le texte, sans balises ni commentaires."""
    import re
    from html import unescape
    from django.utils.html import strip_tags
    t = re.sub(r'<!--.*?-->', ' ', html or '', flags=re.S)
    t = re.sub(r'<\s*(br|/p|/div|/li|/tr)\s*/?>', '\n', t, flags=re.I)
    t = unescape(strip_tags(t))
    return '\n'.join(ligne.strip() for ligne in t.splitlines() if ligne.strip())


def nombre(valeur):
    """5.0000 -> '5', 0.2500 -> '0.25' ; vide si pas de valeur."""
    if valeur is None:
        return ''
    texte = format(valeur, 'f')
    return texte.rstrip('0').rstrip('.') if '.' in texte else texte


class ConsultationPatientContextView(APIView):
    """
    Ce qu'il faut savoir sur le patient en ouvrant la consultation : identite, allergies,
    derniere visite, historique des constantes (courbes), derniere fiche de chaque
    specialite (pour reprendre DDR, facteurs de risque...), vaccins a faire.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, patient_id):
        patient = get_object_or_404(Client, id=patient_id, organization=request.user.organization)
        exclure = request.query_params.get('exclude')
        consultations = Consultation.objects.filter(
            organization=request.user.organization, patient=patient
        ).exclude(status='cancelled').order_by('consultation_date')
        if exclure:
            consultations = consultations.exclude(id=exclure)

        mesures, derniere_par_specialite = [], {}
        for c in consultations:
            mesures.append({
                'date': c.consultation_date,
                'tas': c.blood_pressure_systolic, 'tad': c.blood_pressure_diastolic,
                'fc': c.heart_rate, 'temperature': c.temperature, 'poids': c.weight,
                'taille': c.height, 'pc': (c.specialty_data or {}).get('pediatrie', {}).get('pc'),
            })
            if c.specialty_data:
                derniere_par_specialite[c.specialty or 'general'] = {
                    'date': c.consultation_date, 'donnees': c.specialty_data,
                }
        derniere = consultations.last()

        vaccins = []
        try:
            from apps.vaccination.models import VaccinationRecord
            for v in VaccinationRecord.objects.filter(patient=patient).order_by('-administered_date')[:40]:
                vaccins.append({
                    'vaccin': str(v.vaccine_type) + (' (dose %s)' % v.dose_number if v.dose_number else ''),
                    'date': getattr(v, 'administered_date', None),
                    'prochaine_dose': getattr(v, 'next_dose_due_date', None),
                })
        except Exception:
            vaccins = []

        naissance = getattr(patient, 'date_of_birth', None)
        return Response({
            'historique': self._historique(consultations),
            'labo': self._labo(request, patient),
            'imagerie': self._imagerie(request, patient),
            'patient': {
                'id': str(patient.id), 'nom': patient.name,
                'sexe': getattr(patient, 'gender', '') or '',
                'date_naissance': naissance,
                'allergies': getattr(patient, 'antecedents_immuno_allergies', '') or '',
            },
            'derniere_visite': {
                'date': derniere.consultation_date, 'diagnostic': derniere.diagnosis,
                'motif': derniere.chief_complaint, 'specialite': derniere.get_specialty_display(),
            } if derniere else None,
            'nombre_consultations': consultations.count(),
            'mesures': mesures,
            'derniere_par_specialite': derniere_par_specialite,
            'vaccins': vaccins,
        })

    @staticmethod
    def _historique(consultations):
        """Les consultations precedentes, de la plus recente a la plus ancienne, avec l'ordonnance."""
        sortie = []
        for c in consultations.select_related('patient').prefetch_related('prescriptions__items').order_by('-consultation_date')[:15]:
            ordo = next((p for p in c.prescriptions.all() if p.status != 'cancelled'), None)
            sortie.append({
                'id': str(c.id), 'date': c.consultation_date, 'specialite': c.get_specialty_display(),
                'praticien': c.practitioner_name or (c.doctor.get_full_name() if c.doctor_id else ''),
                'motif': c.chief_complaint, 'diagnostic': c.diagnosis, 'examen': c.physical_examination,
                'resume_specialite': (c.specialty_data or {}).get('resume', ''),
                'traitement': c.treatment_plan,
                'constantes': {'ta': c.blood_pressure, 'temperature': c.temperature, 'poids': c.weight, 'fc': c.heart_rate},
                'ordonnance': [{
                    'medication_id': str(i.medication_id) if i.medication_id else None, 'medication_name': i.medication_name,
                    'dosage': i.dosage, 'frequency': i.frequency, 'duration': i.duration, 'instructions': i.instructions,
                    'quantity': i.quantity_prescribed,
                } for i in ordo.items.all()] if ordo else [],
                'a_revoir_le': c.follow_up_date,
            })
        return sortie

    @staticmethod
    def _labo(request, patient):
        """Les dernieres demandes de labo avec leurs resultats ; les valeurs anormales sont signalees."""
        from apps.laboratory.models import LabOrder
        commandes = (LabOrder.objects.filter(organization=request.user.organization, patient=patient)
                     .exclude(status='cancelled').order_by('-order_date')
                     .prefetch_related('items__lab_test', 'items__parameter_results__parameter')[:12])
        sortie = []
        for o in commandes:
            examens = []
            for i in o.items.all():
                params = [{
                    'nom': r.parameter.name, 'valeur': texte_brut(r.result_text) or nombre(r.result_numeric),
                    'unite': r.parameter.unit, 'flag': r.flag or '',
                } for r in i.parameter_results.all() if (r.result_text or r.result_numeric is not None)]
                valeur = texte_brut(i.result_value)
                if valeur == 'voir paramètres':
                    valeur = ''
                if not valeur and i.result_numeric is not None:
                    valeur = nombre(i.result_numeric)
                examens.append({
                    'nom': i.lab_test.name, 'code': i.lab_test.test_code, 'valeur': valeur, 'unite': i.result_unit,
                    'reference': i.reference_range, 'anormal': bool(i.is_abnormal) or any(p['flag'] in ('H', 'L', 'H*', 'L*') for p in params),
                    'critique': bool(i.is_critical), 'interpretation': texte_brut(i.interpretation), 'parametres': params,
                    'resultat_saisi': bool(valeur or params),
                })
            sortie.append({
                'id': str(o.id), 'numero': o.order_number, 'date': o.order_date, 'statut': o.get_status_display(),
                'diagnostic_biologiste': o.biologist_diagnosis, 'examens': examens,
            })
        return sortie

    @staticmethod
    def _imagerie(request, patient):
        """Les derniers comptes rendus d'imagerie."""
        try:
            from apps.imaging.models import ImagingOrder
        except Exception:
            return []
        sortie = []
        for o in (ImagingOrder.objects.filter(organization=request.user.organization, patient=patient)
                  .order_by('-order_date').prefetch_related('items__exam_type')[:8]):
            for i in o.items.all():
                sortie.append({'date': o.order_date, 'examen': i.exam_type.name if i.exam_type_id else '',
                               'statut': o.get_status_display(), 'compte_rendu': texte_brut(i.report_text)[:600]})
        return sortie


class PractitionerNamesView(APIView):
    """Noms de medecins deja saisis (avec la specialite la plus frequente) pour l'autocompletion."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from collections import Counter
        compte = Counter(
            Consultation.objects.filter(organization=request.user.organization)
            .exclude(practitioner_name='').values_list('practitioner_name', 'specialty')
        )
        par_nom = {}
        for (nom, spe), n in compte.most_common():
            par_nom.setdefault(nom, spe)
        return Response([{'nom': n, 'specialite': s} for n, s in par_nom.items()])


class SimilarPrescriptionsView(APIView):
    """
    Ordonnances deja faites au centre pour un diagnostic proche : le medecin reprend
    celle qui convient au lieu de tout retaper. Aucune ordonnance n'est inventee.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        terme = (request.query_params.get('diagnostic') or '').strip()
        if len(terme) < 3:
            return Response([])
        ordos = (Prescription.objects.filter(
            organization=request.user.organization, consultation__diagnosis__icontains=terme
        ).exclude(status='cancelled').select_related('consultation').prefetch_related('items').order_by('-created_at')[:60])
        vues, resultat = set(), []
        for p in ordos:
            items = [{
                'medication_id': str(i.medication_id) if i.medication_id else None,
                'medication_name': i.medication_name, 'dosage': i.dosage, 'frequency': i.frequency,
                'duration': i.duration, 'instructions': i.instructions, 'quantity': i.quantity_prescribed,
            } for i in p.items.all()]
            cle = tuple(sorted(x['medication_name'].lower() for x in items))
            if not items or cle in vues:
                continue
            vues.add(cle)
            resultat.append({'date': p.created_at, 'diagnostic': p.consultation.diagnosis[:120] if p.consultation else '', 'items': items})
            if len(resultat) >= 5:
                break
        return Response(resultat)


class ConsultationPhotoView(APIView):
    """Ajouter (POST multipart : image, moment, zone, notes) ou retirer (DELETE ?photo=<id>) une photo."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        from .models import ConsultationPhoto
        from .serializers import ConsultationPhotoSerializer
        consultation = get_object_or_404(Consultation, id=pk, organization=request.user.organization)
        fichier = request.FILES.get('image')
        if not fichier:
            return Response({'error': 'Aucune photo envoyée'}, status=status.HTTP_400_BAD_REQUEST)
        if not (fichier.content_type or '').startswith('image/'):
            return Response({'error': 'Le fichier doit être une image'}, status=status.HTTP_400_BAD_REQUEST)
        if fichier.size > 8 * 1024 * 1024:
            return Response({'error': 'Photo trop lourde (8 Mo maximum)'}, status=status.HTTP_400_BAD_REQUEST)
        photo = ConsultationPhoto.objects.create(
            consultation=consultation, image=fichier,
            moment=request.data.get('moment') or 'avant',
            zone=(request.data.get('zone') or '')[:60], notes=(request.data.get('notes') or '')[:255],
            created_by=request.user,
        )
        return Response(ConsultationPhotoSerializer(photo).data, status=status.HTTP_201_CREATED)

    def delete(self, request, pk):
        from .models import ConsultationPhoto
        photo = get_object_or_404(ConsultationPhoto, id=request.query_params.get('photo'), consultation_id=pk,
                                  consultation__organization=request.user.organization)
        photo.image.delete(save=False)
        photo.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ConsultationPrescriptionClearView(APIView):
    """Le medecin a retire tous les medicaments : on supprime l'ordonnance non delivree de la consultation."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        consultation = get_object_or_404(Consultation, id=pk, organization=request.user.organization)
        supprimees = 0
        for p in consultation.prescriptions.filter(pharmacy_dispensing__isnull=True, status='pending'):
            if not p.items.filter(quantity_dispensed__gt=0).exists():
                p.delete()
                supprimees += 1
        return Response({'supprimees': supprimees})


class DoctorListView(APIView):
    """Médecins de l'établissement (choix facultatif du médecin à l'accueil)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.accounts.models import CustomUser
        medecins = CustomUser.objects.filter(
            organization=request.user.organization, role='doctor', is_active=True
        ).order_by('last_name', 'first_name')
        return Response([
            {'id': str(u.id), 'name': u.get_full_name() or u.username} for u in medecins
        ])
