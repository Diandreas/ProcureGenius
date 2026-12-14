"""
Serializers for Patients app
"""
from rest_framework import serializers
from django.utils import timezone
from apps.accounts.models import Client, PrivilegeCardUsage
from .models import PatientVisit


class PatientSerializer(serializers.ModelSerializer):
    """
    Serializer for Client model when used as Patient
    """
    age = serializers.SerializerMethodField()
    full_name = serializers.CharField(source='name', read_only=True)
    visits_count = serializers.SerializerMethodField()
    last_visit_date = serializers.SerializerMethodField()
    
    class Meta:
        model = Client
        fields = [
            'id',
            'organization',
            'name',
            'full_name',
            'email',
            'phone',
            'address',
            'client_type',
            'patient_number',
            'date_of_birth',
            'age',
            'gender',
            'blood_type',
            'allergies',
            'chronic_conditions',
            'marital_status',
            'profession',
            'antecedents_medical',
            'antecedents_surgical',
            'antecedents_immuno_allergies',
            'antecedents_gyneco_obs',
            'antecedents_lifestyle',
            'antecedents_family',
            'emergency_contact_name',
            'emergency_contact_phone',
            'whatsapp',
            'registration_source',
            'referring_hospital',
            'has_privilege_card',
            'privilege_card_number',
            'privilege_card_assigned_at',
            'privilege_card_assigned_by',
            'is_active',
            'visits_count',
            'last_visit_date',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'patient_number', 'created_at', 'updated_at', 'privilege_card_assigned_by']

    def to_internal_value(self, data):
        """Un champ date laissé vide arrive en chaîne vide : on le lit comme « non renseigné »."""
        if isinstance(data, dict) and data.get('privilege_card_assigned_at') == '':
            data = data.copy()
            data['privilege_card_assigned_at'] = None
        return super().to_internal_value(data)

    def validate(self, attrs):
        """Une carte privilège sans numéro ne peut pas être suivie : on l'exige.

        On ne l'exige qu'au moment où la case est cochée : les fiches déjà
        enregistrées sans numéro restent modifiables, sinon on bloque le centre.
        """
        instance = getattr(self, 'instance', None)
        coche = attrs.get('has_privilege_card',
                          getattr(instance, 'has_privilege_card', False))
        deja_cochee = bool(getattr(instance, 'has_privilege_card', False))
        numero = attrs.get('privilege_card_number',
                           getattr(instance, 'privilege_card_number', '') or '')
        if coche and not deja_cochee and not str(numero).strip():
            raise serializers.ValidationError({
                'privilege_card_number':
                    "Le numéro de la carte est obligatoire quand « carte privilège » est coché."
            })
        return attrs
    
    def get_age(self, obj):
        """Calculate age from date of birth"""
        return obj.get_age()
    
    def get_visits_count(self, obj):
        """Get total number of visits"""
        return obj.visits.count() if hasattr(obj, 'visits') else 0
    
    def get_last_visit_date(self, obj):
        """Get date of last visit"""
        if hasattr(obj, 'visits'):
            last_visit = obj.visits.order_by('-arrived_at').first()
            if last_visit:
                return last_visit.arrived_at
        return None
    
    def create(self, validated_data):
        """Ensure client_type is set to patient"""
        if 'client_type' not in validated_data:
            validated_data['client_type'] = 'patient'
        return super().create(validated_data)


class PatientListSerializer(serializers.ModelSerializer):
    """
    Lightweight serializer for patient lists
    """
    age = serializers.SerializerMethodField()
    
    class Meta:
        model = Client
        fields = [
            'id',
            'name',
            'patient_number',
            'phone',
            'gender',
            'age',
            'has_privilege_card',
            'is_active',
            'created_at',
        ]
    
    def get_age(self, obj):
        return obj.get_age()


class PatientVisitSerializer(serializers.ModelSerializer):
    """
    Serializer for PatientVisit model
    """
    patient_name = serializers.CharField(source='patient.name', read_only=True)
    patient_number = serializers.CharField(source='patient.patient_number', read_only=True)
    doctor_name = serializers.SerializerMethodField()
    registered_by_name = serializers.SerializerMethodField()
    wait_time = serializers.IntegerField(source='wait_time_minutes', read_only=True)
    consultation_duration = serializers.IntegerField(source='consultation_duration_minutes', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    visit_type_display = serializers.CharField(source='get_visit_type_display', read_only=True)
    priority_display = serializers.CharField(source='get_priority_display', read_only=True)
    
    class Meta:
        model = PatientVisit
        fields = [
            'id',
            'organization',
            'visit_number',
            'patient',
            'patient_name',
            'patient_number',
            'visit_type',
            'visit_type_display',
            'status',
            'status_display',
            'priority',
            'priority_display',
            'chief_complaint',
            'notes',
            'assigned_doctor',
            'doctor_name',
            'registered_by',
            'registered_by_name',
            'consultation_invoice',
            'arrived_at',
            'consultation_started_at',
            'consultation_ended_at',
            'completed_at',
            'wait_time',
            'consultation_duration',
            'vitals_weight',
            'vitals_height',
            'vitals_temperature',
            'vitals_systolic',
            'vitals_diastolic',
            'vitals_blood_glucose',
            'vitals_spo2',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id', 'visit_number', 'created_at', 'updated_at',
            'consultation_started_at', 'consultation_ended_at', 'completed_at'
        ]
    
    def get_doctor_name(self, obj):
        if obj.assigned_doctor:
            return obj.assigned_doctor.get_full_name() or obj.assigned_doctor.username
        return None
    
    def get_registered_by_name(self, obj):
        if obj.registered_by:
            return obj.registered_by.get_full_name() or obj.registered_by.username
        return None


class PatientVisitListSerializer(serializers.ModelSerializer):
    """
    Lightweight serializer for visit lists
    """
    patient_name = serializers.CharField(source='patient.name', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    visit_type_display = serializers.CharField(source='get_visit_type_display', read_only=True)
    wait_time = serializers.IntegerField(source='wait_time_minutes', read_only=True)
    assigned_doctor_name = serializers.SerializerMethodField()
    next_step = serializers.SerializerMethodField()

    class Meta:
        model = PatientVisit
        fields = [
            'id',
            'visit_number',
            'patient',
            'patient_name',
            'visit_type',
            'visit_type_display',
            'status',
            'status_display',
            'priority',
            'chief_complaint',
            'assigned_doctor_name',
            'arrived_at',
            'wait_time',
            'next_step',
        ]

    def get_assigned_doctor_name(self, obj):
        d = obj.assigned_doctor
        return (d.get_full_name() or d.username) if d else None

    def get_next_step(self, obj):
        """Identifiants utiles pour l'action principale de la file d'attente."""
        out = {}
        try:
            c = obj.consultations.order_by('-consultation_date').first()
            if c:
                out['consultation_id'] = str(c.id)
                out['consultation_status'] = c.status
                p = c.prescriptions.filter(status__in=['pending', 'partially_filled']).order_by('-prescribed_date').first()
                if p:
                    out['prescription_id'] = str(p.id)
        except Exception:
            pass
        try:
            lo = obj.lab_orders.exclude(status='cancelled').order_by('-order_date').first()
            if lo:
                out['lab_order_id'] = str(lo.id)
        except Exception:
            pass
        try:
            io = obj.imaging_orders.exclude(status='cancelled').order_by('-order_date').first()
            if io:
                out['imaging_order_id'] = str(io.id)
        except Exception:
            pass
        return out


class CheckInSerializer(serializers.Serializer):
    """
    Serializer for patient check-in
    """
    patient_id = serializers.UUIDField()
    visit_type = serializers.ChoiceField(choices=PatientVisit.VISIT_TYPES, default='consultation')
    priority = serializers.ChoiceField(choices=PatientVisit.PRIORITY_CHOICES, default='routine')
    chief_complaint = serializers.CharField(required=False, allow_blank=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    assigned_doctor_id = serializers.UUIDField(required=False, allow_null=True)


from .models_care import PatientCareService

class PatientCareServiceSerializer(serializers.ModelSerializer):
    """
    Serializer for PatientCareService model
    """
    provided_by_name = serializers.SerializerMethodField()
    service_type_display = serializers.CharField(source='get_service_type_display', read_only=True)
    
    class Meta:
        model = PatientCareService
        fields = [
            'id',
            'patient',
            'service_product',
            'service_type',
            'service_type_display',
            'service_name',
            'service_category',
            'provided_by',
            'provided_by_name',
            'provided_at',
            'is_billed',
            'quantity',
            'notes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']
    
    def get_provided_by_name(self, obj):
        if obj.provided_by:
            return obj.provided_by.get_full_name() or obj.provided_by.username
        return None


class LabOrderHistorySerializer(serializers.Serializer):
    """Serializer for lab order history in patient detail"""
    id = serializers.UUIDField()
    order_number = serializers.CharField()
    order_date = serializers.DateTimeField()
    status = serializers.CharField()
    status_display = serializers.SerializerMethodField()
    priority = serializers.CharField()
    tests_count = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()

    def get_status_display(self, obj):
        return obj.get_status_display() if hasattr(obj, 'get_status_display') else obj.status

    def get_tests_count(self, obj):
        return obj.items.count() if hasattr(obj, 'items') else 0

    def get_items(self, obj):
        """Return simplified test items with descriptive results"""
        try:
            if not hasattr(obj, 'items'):
                return []
            items_list = []
            # Prefetch parameters if possible, though here it might be handled by caller
            for item in obj.items.all():
                try:
                    display_value = item.result_value
                    
                    # If numeric result exists but no text value
                    if not display_value and item.result_numeric is not None:
                        display_value = str(item.result_numeric)
                    
                    # Handle compound tests (voir paramètres)
                    if (display_value == 'voir paramètres' or not display_value) and hasattr(item, 'parameter_results') and item.parameter_results.exists():
                        abnormal_params = item.parameter_results.exclude(flag='N')
                        if abnormal_params.exists():
                            param_details = [f"{ap.parameter.name}: {ap.result_numeric if ap.result_numeric is not None else ap.result_text}" for ap in abnormal_params]
                            display_value = f"Anormal: {', '.join(param_details)}"
                        else:
                            display_value = "Résultats normaux"

                    items_list.append({
                        'id': str(item.id),
                        'test_name': item.lab_test.name if item.lab_test else '',
                        'result_value': display_value or '',
                        'is_abnormal': item.is_abnormal,
                    })
                except Exception:
                    continue
            return items_list
        except Exception:
            return []


class PharmacyDispensingHistorySerializer(serializers.Serializer):
    """Serializer for pharmacy dispensing history in patient detail"""
    id = serializers.UUIDField()
    dispensing_number = serializers.CharField()
    dispensed_at = serializers.DateTimeField()
    status = serializers.CharField()
    status_display = serializers.SerializerMethodField()
    dispensed_by_name = serializers.SerializerMethodField()
    medications_count = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()

    def get_status_display(self, obj):
        return obj.get_status_display() if hasattr(obj, 'get_status_display') else obj.status

    def get_dispensed_by_name(self, obj):
        if obj.dispensed_by:
            return obj.dispensed_by.get_full_name() or obj.dispensed_by.username
        return None

    def get_medications_count(self, obj):
        return obj.items.count() if hasattr(obj, 'items') else 0

    def get_items(self, obj):
        """Return simplified medication items"""
        try:
            if not hasattr(obj, 'items'):
                return []
            items_list = []
            for item in obj.items.all():
                try:
                    items_list.append({
                        'id': str(item.id),
                        'medication_name': item.medication.name if item.medication else '',
                        'quantity_dispensed': item.quantity_dispensed,
                        'dosage_instructions': item.dosage_instructions or '',
                    })
                except Exception:
                    continue
            return items_list
        except Exception:
            return []


class ConsultationHistorySerializer(serializers.Serializer):
    """Serializer for consultation history in patient detail"""
    id = serializers.UUIDField()
    consultation_number = serializers.CharField()
    consultation_date = serializers.DateTimeField()
    status = serializers.CharField()
    status_display = serializers.CharField(source='get_status_display', default='')
    doctor_name = serializers.SerializerMethodField()
    chief_complaint = serializers.CharField()
    diagnosis = serializers.CharField()
    treatment_plan = serializers.CharField()
    physical_examination = serializers.CharField()
    # Vitals
    temperature = serializers.DecimalField(max_digits=4, decimal_places=1, allow_null=True)
    blood_pressure_systolic = serializers.IntegerField(allow_null=True)
    blood_pressure_diastolic = serializers.IntegerField(allow_null=True)
    blood_pressure = serializers.CharField(allow_null=True)
    heart_rate = serializers.IntegerField(allow_null=True)
    oxygen_saturation = serializers.IntegerField(allow_null=True)
    respiratory_rate = serializers.IntegerField(allow_null=True)
    blood_glucose = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True)
    weight = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True)
    height = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True)
    # Related data
    prescriptions_data = serializers.SerializerMethodField()
    lab_orders_data = serializers.SerializerMethodField()

    def get_doctor_name(self, obj):
        if obj.doctor:
            return obj.doctor.get_full_name() or obj.doctor.username
        return None

    def get_prescriptions_data(self, obj):
        try:
            prescriptions = obj.prescriptions.prefetch_related('items').all()
            result = []
            for rx in prescriptions:
                items = [{
                    'medication_name': item.medication_name,
                    'dosage': item.dosage,
                    'frequency': item.frequency,
                    'duration': item.duration,
                } for item in rx.items.all()]
                result.append({
                    'prescription_number': rx.prescription_number,
                    'items': items,
                })
            return result
        except Exception:
            return []

    def get_lab_orders_data(self, obj):
        try:
            orders = obj.lab_orders.prefetch_related('items__lab_test').all()
            result = []
            for order in orders:
                tests = [{
                    'test_name': item.lab_test.name if item.lab_test else '',
                    'test_code': item.lab_test.test_code if item.lab_test else '',
                } for item in order.items.all()]
                result.append({
                    'order_number': order.order_number,
                    'status': order.status,
                    'tests': tests,
                })
            return result
        except Exception:
            return []


# ─── PatientFollowUp Serializer ───────────────────────────────────────────────
from .models_followup import PatientFollowUp


class PatientFollowUpSerializer(serializers.ModelSerializer):
    provided_by_name = serializers.SerializerMethodField()
    blood_pressure = serializers.CharField(read_only=True)

    class Meta:
        model = PatientFollowUp
        fields = [
            'id', 'patient', 'organization', 'provided_by', 'provided_by_name',
            'visit', 'follow_up_date',
            'chief_complaint', 'physical_examination', 'diagnosis',
            'evolution', 'treatment', 'notes',
            'temperature', 'blood_pressure_systolic', 'blood_pressure_diastolic',
            'blood_pressure', 'heart_rate', 'oxygen_saturation',
            'respiratory_rate', 'weight', 'blood_glucose',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'patient', 'organization', 'provided_by', 'blood_pressure', 'created_at', 'updated_at']

    def get_provided_by_name(self, obj):
        if obj.provided_by:
            return obj.provided_by.get_full_name() or obj.provided_by.username
        return None


class PrivilegeCardUsageSerializer(serializers.ModelSerializer):
    used_by_display = serializers.CharField(read_only=True)
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True, default=None)

    class Meta:
        model = PrivilegeCardUsage
        fields = [
            'id', 'card_holder', 'used_by_patient', 'used_by_name', 'used_by_relationship',
            'used_by_display', 'invoice', 'invoice_number', 'module', 'discount_amount', 'used_at',
        ]
        read_only_fields = fields
