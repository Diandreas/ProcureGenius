from rest_framework import serializers
from .models import PregnancyRecord, PrenatalVisit, Delivery, Newborn, PostnatalVisit
from apps.accounts.models import Client, CustomUser
from apps.vaccination.serializers import VaccinationRecordSerializer


class PatientBasicSerializer(serializers.ModelSerializer):
    class Meta:
        model = Client
        fields = ['id', 'name', 'phone', 'email', 'date_of_birth', 'gender']


class UserBasicSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomUser
        fields = ['id', 'first_name', 'last_name', 'email']


class NewbornSerializer(serializers.ModelSerializer):
    class Meta:
        model = Newborn
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'updated_at']


class PostnatalVisitSerializer(serializers.ModelSerializer):
    doctor_details = UserBasicSerializer(source='doctor', read_only=True)
    newborn_details = NewbornSerializer(source='newborn', read_only=True)
    consultation_number = serializers.CharField(source='consultation.consultation_number', read_only=True, default=None)

    class Meta:
        model = PostnatalVisit
        fields = '__all__'
        read_only_fields = ['id', 'visit_invoice', 'consultation', 'created_at', 'updated_at']


class DeliverySerializer(serializers.ModelSerializer):
    newborns = NewbornSerializer(many=True, read_only=True)
    postnatal_visits = PostnatalVisitSerializer(many=True, read_only=True)
    hospitalization_status = serializers.CharField(source='hospitalization.status', read_only=True, default=None)
    hospitalization_number = serializers.CharField(source='hospitalization.id', read_only=True, default=None)

    class Meta:
        model = Delivery
        fields = '__all__'
        read_only_fields = ['id', 'delivery_invoice', 'created_at', 'updated_at']


class PrenatalVisitSerializer(serializers.ModelSerializer):
    doctor_details = UserBasicSerializer(source='doctor', read_only=True)
    consultation_number = serializers.CharField(source='consultation.consultation_number', read_only=True, default=None)

    class Meta:
        model = PrenatalVisit
        fields = '__all__'
        read_only_fields = ['id', 'visit_invoice', 'consultation', 'created_at', 'updated_at']


def _prochaine_cpn(obj):
    last = obj.prenatal_visits.order_by('-visit_date').first()
    return last.next_visit_date if last and last.next_visit_date else None


def _vaccins_en_retard(obj):
    """Doses de vaccin (ex. VAT) prévues pendant la grossesse et dépassées, sans dose faite depuis."""
    from django.utils import timezone
    aujourd_hui = timezone.localdate()
    out = []
    try:
        records = list(obj.vaccination_records.select_related('vaccine_type').order_by('administered_date'))
    except Exception:
        return out
    for r in records:
        if not r.next_dose_due_date or r.next_dose_due_date >= aujourd_hui:
            continue
        faite = any(x.vaccine_type_id == r.vaccine_type_id and x.administered_date > r.administered_date for x in records)
        if not faite:
            out.append({
                'vaccine': r.vaccine_type.name if r.vaccine_type else '',
                'dose': (r.dose_number or 0) + 1 if r.dose_number else None,
                'due_date': r.next_dose_due_date.isoformat(),
                'days_late': (aujourd_hui - r.next_dose_due_date).days,
            })
    return out


class PregnancyRecordListSerializer(serializers.ModelSerializer):
    """Version allégée pour les listes"""
    patient_details = PatientBasicSerializer(source='patient', read_only=True)
    last_visit_date = serializers.SerializerMethodField()
    has_delivered = serializers.SerializerMethodField()
    next_visit_date = serializers.SerializerMethodField()
    overdue_vaccines = serializers.SerializerMethodField()

    class Meta:
        model = PregnancyRecord
        fields = [
            'id', 'patient', 'patient_details', 'lmp_date', 'expected_delivery_date',
            'gravidity', 'parity', 'status', 'last_visit_date', 'has_delivered', 'created_at',
            'next_visit_date', 'overdue_vaccines',
        ]

    def get_next_visit_date(self, obj):
        return _prochaine_cpn(obj)

    def get_overdue_vaccines(self, obj):
        return _vaccins_en_retard(obj) if obj.status == 'ongoing' else []

    def get_last_visit_date(self, obj):
        last = obj.prenatal_visits.order_by('-visit_date').first()
        return last.visit_date if last else None

    def get_has_delivered(self, obj):
        return hasattr(obj, 'delivery')


class PregnancyRecordSerializer(serializers.ModelSerializer):
    """Version complète pour le détail — inclut tout l'historique"""
    patient_details = PatientBasicSerializer(source='patient', read_only=True)
    referring_doctor_details = UserBasicSerializer(source='referring_doctor', read_only=True)
    prenatal_visits = PrenatalVisitSerializer(many=True, read_only=True)
    delivery = DeliverySerializer(read_only=True)
    next_visit_date = serializers.SerializerMethodField()
    overdue_vaccines = serializers.SerializerMethodField()

    def get_next_visit_date(self, obj):
        return _prochaine_cpn(obj)

    def get_overdue_vaccines(self, obj):
        return _vaccins_en_retard(obj) if obj.status == 'ongoing' else []
    vaccination_records = VaccinationRecordSerializer(many=True, read_only=True)

    class Meta:
        model = PregnancyRecord
        fields = '__all__'
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']
