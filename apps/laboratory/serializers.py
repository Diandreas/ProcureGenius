"""
Serializers for Laboratory (LIMS) app
"""
from rest_framework import serializers
from decimal import Decimal, InvalidOperation
from .models import LabTestCategory, LabTest, LabOrder, LabOrderItem, LabTestParameter, LabResultValue, LabTestPanel, Prescriber, PrescriberCustomPrice, SubcontractorLab, SubcontractorContact, SubcontractorPrice, SubcontractorDefaultPrice, SubcontractorPatient, LabTestConsumable, LabAuditLog


class LabTestParameterSerializer(serializers.ModelSerializer):
    """Serializer for LabTestParameter — sub-parameters of a structured test"""

    class Meta:
        model = LabTestParameter
        fields = [
            'id', 'code', 'name', 'group_name', 'display_order', 'unit',
            'base_unit', 'conversion_factor',
            'value_type', 'decimal_places', 'is_required',
            'adult_ref_min_male', 'adult_ref_max_male',
            'adult_ref_min_female', 'adult_ref_max_female',
            'adult_ref_min_general', 'adult_ref_max_general',
            'child_ref_min', 'child_ref_max', 'child_age_max_years',
            'critical_low', 'critical_high',
        ]

    def to_representation(self, instance):
        """Convert base unit values to display unit values for output"""
        data = super().to_representation(instance)
        factor = instance.conversion_factor or Decimal('1.0')
        
        if factor != Decimal('1.0'):
            numeric_fields = [
                'adult_ref_min_male', 'adult_ref_max_male',
                'adult_ref_min_female', 'adult_ref_max_female',
                'adult_ref_min_general', 'adult_ref_max_general',
                'child_ref_min', 'child_ref_max',
                'critical_low', 'critical_high',
            ]
            for field in numeric_fields:
                if data.get(field) is not None:
                    # Convert to display unit
                    try:
                        val = Decimal(str(data[field]))
                        data[field] = val * factor
                    except (InvalidOperation, TypeError):
                        pass
        return data

    def to_internal_value(self, data):
        """Convert display unit values back to base unit values for storage"""
        # We need the factor from the data if it's being updated, 
        # or from the instance if it exists.
        factor = Decimal('1.0')
        if 'conversion_factor' in data:
            try:
                factor = Decimal(str(data['conversion_factor']))
            except (ValueError, InvalidOperation):
                pass
        elif self.instance:
            factor = self.instance.conversion_factor or Decimal('1.0')

        # First get the internal values normally
        internal_data = super().to_internal_value(data)

        if factor != Decimal('1.0'):
            numeric_fields = [
                'adult_ref_min_male', 'adult_ref_max_male',
                'adult_ref_min_female', 'adult_ref_max_female',
                'adult_ref_min_general', 'adult_ref_max_general',
                'child_ref_min', 'child_ref_max',
                'critical_low', 'critical_high',
            ]
            for field in numeric_fields:
                if internal_data.get(field) is not None:
                    # Convert back to base unit
                    internal_data[field] = internal_data[field] / factor
                    
        return internal_data


class LabResultValueSerializer(serializers.ModelSerializer):
    """Serializer for LabResultValue — measured value for a structured parameter"""
    parameter_code = serializers.CharField(source='parameter.code', read_only=True)
    parameter_name = serializers.CharField(source='parameter.name', read_only=True)
    parameter_unit = serializers.CharField(source='parameter.unit', read_only=True)
    parameter_group = serializers.CharField(source='parameter.group_name', read_only=True)

    class Meta:
        model = LabResultValue
        fields = [
            'id', 'parameter', 'parameter_code', 'parameter_name',
            'parameter_unit', 'parameter_group',
            'result_numeric', 'result_text', 'flag', 'entered_at',
        ]
        read_only_fields = ['id', 'entered_at']

    def to_representation(self, instance):
        """Convert base unit value to display unit value for output"""
        data = super().to_representation(instance)
        # Apply conversion from parameter
        factor = instance.parameter.conversion_factor or Decimal('1.0')
        if factor != Decimal('1.0') and data.get('result_numeric') is not None:
            try:
                val = Decimal(str(data['result_numeric']))
                data['result_numeric'] = val * factor
            except (InvalidOperation, TypeError):
                pass
        return data

    def to_internal_value(self, data):
        """Convert display unit value back to base unit value for storage"""
        # We need the parameter's conversion factor
        parameter_id = data.get('parameter')
        factor = Decimal('1.0')
        if parameter_id:
            try:
                param = LabTestParameter.objects.get(id=parameter_id)
                factor = param.conversion_factor or Decimal('1.0')
            except (LabTestParameter.DoesNotExist, ValueError):
                pass
        elif self.instance:
            factor = self.instance.parameter.conversion_factor or Decimal('1.0')

        internal_data = super().to_internal_value(data)

        if factor != Decimal('1.0') and internal_data.get('result_numeric') is not None:
            internal_data['result_numeric'] = internal_data['result_numeric'] / factor
                    
        return internal_data


class LabTestCategorySerializer(serializers.ModelSerializer):
    """Serializer for LabTestCategory"""
    tests_count = serializers.SerializerMethodField()
    
    class Meta:
        model = LabTestCategory
        fields = [
            'id',
            'organization',
            'name',
            'slug',
            'description',
            'is_active',
            'display_order',
            'tests_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_tests_count(self, obj):
        return obj.tests.filter(is_active=True).count()


class LabTestConsumableSerializer(serializers.ModelSerializer):
    """Consommable lié à un LabTest (lecture + écriture)"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_reference = serializers.CharField(source='product.reference', read_only=True)
    product_stock = serializers.SerializerMethodField()

    class Meta:
        model = LabTestConsumable
        fields = ['id', 'product', 'product_name', 'product_reference',
                  'product_stock', 'quantity_per_test', 'notes']

    def get_product_stock(self, obj):
        from django.db.models import Sum
        p = obj.product
        batch_stock = (
            p.batches.filter(status__in=['available', 'opened'])
            .aggregate(total=Sum('quantity_remaining'))['total'] or 0
        )
        return batch_stock if batch_stock > 0 else (p.stock_quantity or 0)


class LabTestSerializer(serializers.ModelSerializer):
    """Full serializer for LabTest"""
    category_name = serializers.CharField(source='category.name', read_only=True)
    sample_type_display = serializers.CharField(source='get_sample_type_display', read_only=True)
    container_type_display = serializers.CharField(source='get_container_type_display', read_only=True)
    has_parameters = serializers.BooleanField(read_only=True)
    parameters = LabTestParameterSerializer(source='active_parameters', many=True, read_only=True)
    # Consommable lié : nom + stock actuel (read-only, calculé)
    linked_product_name = serializers.SerializerMethodField()
    linked_product_stock = serializers.SerializerMethodField()
    # Nouveau système multi-consommables
    consumables = LabTestConsumableSerializer(many=True, read_only=True)

    class Meta:
        model = LabTest
        fields = [
            'id',
            'organization',
            'category',
            'category_name',
            'test_code',
            'name',
            'short_name',
            'description',
            'price',
            'operating_cost',
            'discount',
            'normal_range_male',
            'normal_range_female',
            'normal_range_child',
            'normal_range_general',
            'unit_of_measurement',
            'base_unit',
            'conversion_factor',
            'sample_type',
            'sample_type_display',
            'sample_volume',
            'container_type',
            'container_type_display',
            'fasting_required',
            'fasting_hours',
            'preparation_instructions',
            'estimated_turnaround_hours',
            'methodology',
            'is_active',
            'requires_approval',
            'use_large_layout',
            'show_on_new_page',
            'has_parameters',
            'parameters',
            'linked_product',
            'linked_product_name',
            'linked_product_stock',
            'consumables',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

    def get_linked_product_name(self, obj):
        if obj.linked_product:
            return obj.linked_product.name
        return None

    def get_linked_product_stock(self, obj):
        from django.db.models import Sum
        p = obj.linked_product
        if not p:
            return None
        batch_stock = (
            p.batches.filter(status__in=['available', 'opened'])
            .aggregate(total=Sum('quantity_remaining'))['total'] or 0
        )
        return max(p.stock_quantity or 0, batch_stock)


class LabTestListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for test lists"""
    category_name = serializers.CharField(source='category.name', read_only=True)
    has_parameters = serializers.BooleanField(read_only=True)
    linked_product_name = serializers.CharField(source='linked_product.name', read_only=True, default=None)
    linked_product_stock = serializers.SerializerMethodField()
    times_performed = serializers.SerializerMethodField()

    class Meta:
        model = LabTest
        fields = [
            'id',
            'test_code',
            'name',
            'short_name',
            'category',
            'category_name',
            'price',
            'discount',
            'sample_type',
            'fasting_required',
            'estimated_turnaround_hours',
            'is_active',
            'has_parameters',
            'linked_product',
            'linked_product_name',
            'linked_product_stock',
            'times_performed',
        ]

    def get_linked_product_stock(self, obj):
        p = obj.linked_product
        if not p:
            return None
        from django.db.models import Sum
        batch_stock = (
            p.batches.filter(status__in=['available', 'opened'])
            .aggregate(total=Sum('quantity_remaining'))['total'] or 0
        )
        return max(p.stock_quantity or 0, batch_stock)

    def get_times_performed(self, obj):
        """Nombre de fois que cet examen a été réalisé (commandes non annulées)."""
        return obj.order_items.exclude(lab_order__status='cancelled').count()


class LabOrderItemSerializer(serializers.ModelSerializer):
    """Serializer for LabOrderItem"""
    test_name = serializers.CharField(source='lab_test.name', read_only=True)
    test_code = serializers.CharField(source='lab_test.test_code', read_only=True)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    abnormality_type_display = serializers.CharField(source='get_abnormality_type_display', read_only=True)
    result_template = serializers.CharField(source='lab_test.result_template', read_only=True)
    normal_range_male = serializers.CharField(source='lab_test.normal_range_male', read_only=True)
    normal_range_female = serializers.CharField(source='lab_test.normal_range_female', read_only=True)
    normal_range_general = serializers.CharField(source='lab_test.normal_range_general', read_only=True)
    category_name = serializers.CharField(source='lab_test.category.name', read_only=True, default='')
    has_parameters = serializers.BooleanField(source='lab_test.has_parameters', read_only=True)
    lab_test_data = LabTestSerializer(source='lab_test', read_only=True)
    parameters = LabTestParameterSerializer(source='lab_test.active_parameters', many=True, read_only=True)
    parameter_results = LabResultValueSerializer(many=True, read_only=True)
    # Qui a preleve : affiche dans le recapitulatif des prelevements du detail
    sample_collected_by_name = serializers.CharField(
        source='sample_collected_by.get_full_name', read_only=True, default=None
    )

    class Meta:
        model = LabOrderItem
        fields = [
            'id',
            'lab_order',
            'lab_test',
            'lab_test_data',
            'test_name',
            'test_code',
            'price',
            'result_template',
            'normal_range_male',
            'normal_range_female',
            'normal_range_general',
            'category_name',
            'discount',
            'result_value',
            'result_numeric',
            'result_unit',
            'reference_range',
            'abnormality_type',
            'abnormality_type_display',
            'is_abnormal',
            'is_critical',
            'interpretation',
            'technician_notes',
            'sample_collected_at',
            'sample_collected_by',
            'sample_collected_by_name',
            'result_entered_at',
            'result_verified_at',
            'verified_by',
            'has_parameters',
            'parameters',
            'parameter_results',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at',
            'sample_collected_at', 'sample_collected_by',
            'result_entered_at', 'result_verified_at'
        ]

    def to_representation(self, instance):
        """Convert base unit value to display unit value for output"""
        data = super().to_representation(instance)
        # Apply conversion from test
        factor = instance.lab_test.conversion_factor or Decimal('1.0')
        if factor != Decimal('1.0') and data.get('result_numeric') is not None:
            try:
                val = Decimal(str(data['result_numeric']))
                data['result_numeric'] = val * factor
            except (InvalidOperation, TypeError):
                pass
        return data

    def to_internal_value(self, data):
        """Convert display unit value back to base unit value for storage"""
        # Note: If updating LabOrderItem directly, we might need back-conversion.
        # But results are mostly updated via EnterLabResultsView.
        # Still good to have for completeness.
        internal_data = super().to_internal_value(data)
        
        # We need the factor from the instance
        if self.instance and internal_data.get('result_numeric') is not None:
            factor = self.instance.lab_test.conversion_factor or Decimal('1.0')
            if factor != Decimal('1.0'):
                internal_data['result_numeric'] = internal_data['result_numeric'] / factor
                    
        return internal_data


class PrescriberCustomPriceSerializer(serializers.ModelSerializer):
    lab_test_name = serializers.CharField(source='nom_examen', read_only=True)
    exam_type_name = serializers.CharField(source='exam_type.name', read_only=True)

    class Meta:
        model = PrescriberCustomPrice
        fields = ['id', 'prescriber', 'lab_test', 'lab_test_name', 'exam_type', 'exam_type_name', 'custom_price', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate(self, data):
        lab_test = data.get('lab_test', getattr(self.instance, 'lab_test', None))
        exam_type = data.get('exam_type', getattr(self.instance, 'exam_type', None))
        if bool(lab_test) == bool(exam_type):
            raise serializers.ValidationError("Renseigner soit un test de laboratoire, soit un examen d'imagerie (pas les deux).")
        return data


class PrescriberSerializer(serializers.ModelSerializer):
    """Full serializer for Prescriber (admin CRUD)"""
    full_name = serializers.CharField(read_only=True)
    orders_count = serializers.SerializerMethodField()
    custom_prices = PrescriberCustomPriceSerializer(many=True, read_only=True)

    class Meta:
        model = Prescriber
        fields = [
            'id', 'first_name', 'last_name', 'full_name', 'specialty',
            'phone', 'email', 'clinic_name', 'address',
            'pricing_mode', 'commission_rate', 'show_on_report', 'is_active', 'notes',
            'orders_count', 'custom_prices', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_orders_count(self, obj):
        return obj.lab_orders.count()


class PrescriberListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for dropdowns and lists"""
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = Prescriber
        fields = ['id', 'full_name', 'first_name', 'last_name',
                  'specialty', 'clinic_name', 'pricing_mode', 'commission_rate',
                  'show_on_report', 'is_active']


class LabOrderSerializer(serializers.ModelSerializer):
    """Full serializer for LabOrder"""
    items = LabOrderItemSerializer(many=True, read_only=True)
    patient_name = serializers.CharField(source='patient.name', read_only=True)
    subcontractor_name = serializers.CharField(source='subcontractor.name', read_only=True, default=None)
    is_subcontracted = serializers.SerializerMethodField()
    patient_number = serializers.CharField(source='patient.patient_number', read_only=True)
    patient_gender = serializers.CharField(source='patient.gender', read_only=True)
    patient_age = serializers.SerializerMethodField()
    patient_date_of_birth = serializers.DateField(source='patient.date_of_birth', read_only=True, default=None)
    ordered_by_name = serializers.SerializerMethodField()
    sample_collected_by_name = serializers.CharField(source='sample_collected_by.get_full_name', read_only=True, default=None)
    # Mêmes noms que sur le PDF : l'équipe réglée dans Paramètres > Laboratoire, sinon le compte.
    results_entered_by_name = serializers.SerializerMethodField()
    results_verified_by_name = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    priority_display = serializers.CharField(source='get_priority_display', read_only=True)
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    tests_count = serializers.IntegerField(read_only=True)
    all_results_entered = serializers.BooleanField(read_only=True)
    lab_invoice = serializers.SerializerMethodField()
    diagnosed_by_name = serializers.SerializerMethodField()
    prescriber_name = serializers.SerializerMethodField()
    linked_imaging_orders = serializers.SerializerMethodField()
    prescriber_commission_rate = serializers.DecimalField(
        source='prescriber.commission_rate', max_digits=5, decimal_places=2,
        read_only=True, default=None
    )
    prescriber_pricing_mode = serializers.CharField(
        source='prescriber.pricing_mode', read_only=True, default=None
    )

    class Meta:
        model = LabOrder
        fields = [
            'id',
            'organization',
            'order_number',
            'patient',
            'patient_name',
            'patient_number',
            'patient_gender',
            'patient_age',
            'patient_date_of_birth',
            'visit',
            'order_date',
            'status',
            'status_display',
            'priority',
            'priority_display',
            'clinical_notes',
            'ordered_by',
            'ordered_by_name',
            'prescriber',
            'prescriber_name',
            'prescriber_commission_rate',
            'prescriber_pricing_mode',
            'sample_collected_at',
            'sample_collected_by',
            'sample_collected_by_name',
            'results_completed_at',
            'results_entered_by',
            'results_entered_by_name',
            'results_verified_by',
            'results_verified_by_name',
            'results_verified_at',
            'notification_sent',
            'notification_sent_at',
            'lab_invoice',
            'items',
            'total_price',
            'discount',
            'payment_method',
            'tests_count',
            'all_results_entered',
            'biologist_diagnosis',
            'subcontractor',
            'subcontractor_name',
            'is_subcontracted',
            'diagnosed_by_name',
            'diagnosed_at',
            'linked_imaging_orders',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id', 'order_number', 'created_at', 'updated_at',
            'sample_collected_at', 'results_completed_at',
            'notification_sent', 'notification_sent_at',
            'diagnosed_at'
        ]
    
    def _signataires(self, obj):
        # Une seule lecture des paramètres par requête, même pour une liste de demandes.
        from .signataires import signataires
        cache = self.context.setdefault('_signataires_labo', {})
        if obj.organization_id not in cache:
            cache[obj.organization_id] = signataires(obj.organization)
        return cache[obj.organization_id]

    def get_results_entered_by_name(self, obj):
        from .signataires import nom_compte
        if not obj.results_entered_by_id and not obj.results_completed_at:
            return None
        techniciens, _ = self._signataires(obj)
        return ', '.join(techniciens) if techniciens else nom_compte(obj.results_entered_by)

    def get_results_verified_by_name(self, obj):
        from .signataires import nom_compte
        if not obj.results_verified_by_id and not obj.results_verified_at:
            return None
        _, biologiste = self._signataires(obj)
        return biologiste or nom_compte(obj.results_verified_by)

    def get_is_subcontracted(self, obj):
        return obj.subcontractor_id is not None

    def get_patient_age(self, obj):
        if obj.patient:
            if obj.subcontractor_id:
                from apps.laboratory.models import SubcontractorPatient
                sub_patient = SubcontractorPatient.objects.filter(
                    client=obj.patient, 
                    subcontractor=obj.subcontractor_id
                ).first()
                if sub_patient:
                    return sub_patient.resolved_age
            return obj.patient.get_age()
        return None

    def get_diagnosed_by_name(self, obj):
        if obj.diagnosed_by:
            return obj.diagnosed_by.get_full_name() or obj.diagnosed_by.username
        return None
    
    def get_ordered_by_name(self, obj):
        if obj.ordered_by:
            return obj.ordered_by.get_full_name() or obj.ordered_by.username
        return None

    def get_lab_invoice(self, obj):
        if obj.lab_invoice:
            from apps.accounts.privilege_card import get_privilege_card_usage_display, is_privilege_card_toggle_available
            return {
                'id': str(obj.lab_invoice.id),
                'invoice_number': obj.lab_invoice.invoice_number,
                'status': obj.lab_invoice.status,
                'total_amount': str(obj.lab_invoice.total_amount),
                'privilege_card_usage': get_privilege_card_usage_display(obj.lab_invoice),
                'privilege_card_toggle_available': is_privilege_card_toggle_available(obj.lab_invoice),
            }
        return None

    def get_prescriber_name(self, obj):
        return str(obj.prescriber) if obj.prescriber else None

    def get_linked_imaging_orders(self, obj):
        return [
            {'id': str(io.id), 'order_number': io.order_number, 'status': io.status}
            for io in obj.linked_imaging_orders.all()
        ]


class LabOrderListItemSerializer(serializers.ModelSerializer):
    """Minimal item info for list view"""
    lab_test_name = serializers.CharField(source='nom_examen', read_only=True)
    sample_type = serializers.CharField(source='lab_test.sample_type', read_only=True)
    item_status = serializers.SerializerMethodField()

    class Meta:
        model = LabOrderItem
        fields = ['id', 'lab_test_name', 'sample_type', 'item_status']

    def get_item_status(self, obj):
        """État individuel du test : pending / collected / result_entered / verified"""
        if obj.result_verified_at:
            return 'verified'
        if obj.has_result:
            return 'result_entered'
        if obj.sample_collected_at:
            return 'collected'
        return 'pending'


class LabOrderListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for order lists"""
    patient_name = serializers.CharField(source='patient.name', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    priority_display = serializers.CharField(source='get_priority_display', read_only=True)
    tests_count = serializers.SerializerMethodField()
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    items = LabOrderListItemSerializer(many=True, read_only=True)
    subcontractor_name = serializers.CharField(source='subcontractor.name', read_only=True, default=None)
    is_subcontracted = serializers.SerializerMethodField()
    tests_progress = serializers.SerializerMethodField()
    first_collected_at = serializers.SerializerMethodField()
    progress_state = serializers.SerializerMethodField()

    def get_tests_count(self, obj):
        """Get count of items"""
        return obj.items.count() if hasattr(obj, 'items') else 0

    def get_is_subcontracted(self, obj):
        return obj.subcontractor_id is not None

    def get_tests_progress(self, obj):
        """
        Avancement de la commande au niveau de chaque test : combien sont
        prélevés / ont un résultat / sont validés, et le % de complétion
        (basé sur les tests validés) pour affichage dans la file d'attente.

        Un test est compté "prélevé" si `sample_collected_at` est renseigné
        OU s'il a déjà un résultat — en pratique, le personnel saute parfois
        le clic "Prélever" et saisit le résultat directement (confirmé sur
        la prod : ~75% des commandes déjà en cours/terminées n'ont AUCUN
        horodatage de prélèvement alors qu'elles ont bien des résultats).
        Avoir un résultat est la preuve qu'il a été prélevé, même sans clic.
        """
        items = list(obj.items.all())
        total = len(items)
        if total == 0:
            return {'total': 0, 'collected': 0, 'resulted': 0, 'verified': 0, 'percent': 0}
        collected = sum(1 for i in items if i.sample_collected_at or i.has_result)
        resulted = sum(1 for i in items if i.has_result)
        verified = sum(1 for i in items if i.result_verified_at)
        return {
            'total': total,
            'collected': collected,
            'resulted': resulted,
            'verified': verified,
            'percent': round(verified / total * 100),
        }

    def get_first_collected_at(self, obj):
        """
        Date du premier prélèvement réel. Repli sur la date de saisie du
        premier résultat si aucun item n'a d'horodatage de prélèvement
        (même raison que get_tests_progress) — None seulement si rien n'a
        ni été prélevé ni résulté.
        """
        items = list(obj.items.all())
        dates = [i.sample_collected_at for i in items if i.sample_collected_at]
        if dates:
            return min(dates)
        result_dates = [i.result_entered_at for i in items if i.result_entered_at]
        return min(result_dates) if result_dates else None

    # Ordre de progression, du moins au plus avancé.
    _STATE_RANK = ['not_started', 'partially_collected', 'ready_to_analyze', 'partially_resulted', 'awaiting_validation', 'validated']
    # Plancher garanti par le statut de la commande lui-même : certaines commandes
    # anciennes ont un `status` déjà avancé (sample_collected/in_progress/completed)
    # sans qu'AUCUN item n'ait de sample_collected_at ni de résultat renseigné —
    # confirmé sur la prod (ex: LAB-20260901-0005, status='sample_collected' mais
    # 0 item avec la moindre trace). Le calcul par item ne doit jamais faire
    # régresser l'état en dessous de ce que le statut affirme déjà.
    _STATUS_FLOOR = {
        'sample_collected': 'ready_to_analyze',
        'in_progress': 'ready_to_analyze',
        'completed': 'awaiting_validation',
        'results_ready': 'validated',
    }

    def get_progress_state(self, obj):
        """
        État réel de la commande, indépendant par test : `status` seul ne suffit
        plus une fois qu'un test peut avancer sans attendre les autres (ex: 11/12
        tests validés, 1 encore en attente de prélèvement -> `status` reste
        'pending', ce qui ne reflète plus la réalité). `delivered`/`cancelled`
        restent fiables tels quels et sont recopiés directement.
        """
        if obj.status in ('results_delivered', 'cancelled'):
            return obj.status
        progress = self.get_tests_progress(obj)
        total = progress['total']
        if total == 0:
            item_state = 'not_started'
        elif progress['collected'] == 0:
            item_state = 'not_started'
        elif progress['collected'] < total:
            item_state = 'partially_collected'
        elif progress['resulted'] == 0:
            item_state = 'ready_to_analyze'
        elif progress['resulted'] < total:
            item_state = 'partially_resulted'
        elif progress['verified'] < total:
            item_state = 'awaiting_validation'
        else:
            item_state = 'validated'

        floor_state = self._STATUS_FLOOR.get(obj.status)
        if floor_state and self._STATE_RANK.index(floor_state) > self._STATE_RANK.index(item_state):
            return floor_state
        return item_state

    class Meta:
        model = LabOrder
        fields = [
            'id',
            'order_number',
            'patient',
            'patient_name',
            'order_date',
            'first_collected_at',
            'status',
            'status_display',
            'progress_state',
            'priority',
            'priority_display',
            'tests_count',
            'tests_progress',
            'total_price',
            'notification_sent',
            'items',
            'subcontractor_name',
            'is_subcontracted',
        ]


class LabOrderCreateSerializer(serializers.Serializer):
    """Serializer for creating a lab order with tests and optional discounts"""
    patient_id = serializers.UUIDField()
    visit_id = serializers.UUIDField(required=False, allow_null=True)
    
    # We can accept test_ids as simple list or list of objects with discounts
    test_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False
    )
    
    # New preferred format: [{test_id: uuid, discount: decimal}]
    tests_data = serializers.ListField(
        child=serializers.DictField(),
        required=False
    )

    # Bilans (panels): [{panel_id: uuid, discount: decimal (optional)}]
    panels_data = serializers.ListField(
        child=serializers.DictField(),
        required=False
    )

    # Rapprochement avec le module Imagerie : on peut ajouter des examens
    # d'imagerie individuels depuis ce meme formulaire — cree une vraie
    # ImagingOrder liee, voir LabOrderCreateView.post.
    exam_type_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False
    )

    subcontractor_id = serializers.UUIDField(required=False, allow_null=True)
    prescriber_id = serializers.UUIDField(required=False, allow_null=True)

    # Carte privilège : si le patient l'a, précise qui l'a utilisée (par
    # défaut le titulaire lui-même) — un proche déjà enregistré ou un nom libre.
    privilege_card_used_by_patient_id = serializers.UUIDField(required=False, allow_null=True)
    privilege_card_used_by_name = serializers.CharField(required=False, allow_blank=True)
    privilege_card_used_by_relationship = serializers.CharField(required=False, allow_blank=True)

    priority = serializers.ChoiceField(
        choices=LabOrder.PRIORITY_CHOICES,
        default='routine'
    )
    clinical_notes = serializers.CharField(required=False, allow_blank=True)
    payment_method = serializers.ChoiceField(
        choices=[
            ('cash', 'Espèces'), 
            ('mobile_money', 'Mobile Money'),
            ('card', 'Carte Bancaire'),
            ('insurance', 'Assurance'),
            ('other', 'Autre')
        ],
        default='cash',
        required=False
    )

    def validate(self, data):
        if not any(data.get(k) for k in ('test_ids', 'tests_data', 'panels_data', 'exam_type_ids')):
            raise serializers.ValidationError("Either test_ids, tests_data, panels_data, or exam_type_ids is required")
        return data


class EnterResultsSerializer(serializers.Serializer):
    """Serializer for entering lab results.

    Each result dict may contain:
    - item_id (required)
    - result_value (optional text for simple tests or global comment)
    - parameter_values (optional list of {parameter_id, result_numeric, result_text}
      for compound/structured tests like NFS)
    """
    results = serializers.ListField(
        child=serializers.DictField(),
        help_text="List of result objects with item_id, result_value, and/or parameter_values"
    )
    biologist_diagnosis = serializers.CharField(
        required=False,
        allow_blank=True,
        help_text="Global diagnosis by the supervising biologist"
    )

    def validate_results(self, value):
        for result in value:
            if 'item_id' not in result:
                raise serializers.ValidationError("Each result must have an item_id")
            # result_value is now optional — parameter_values can be used instead
            if 'result_value' not in result and 'parameter_values' not in result:
                raise serializers.ValidationError(
                    "Each result must have either result_value or parameter_values"
                )
        return value


class LabTestPanelSerializer(serializers.ModelSerializer):
    """Serializer for LabTestPanel (bilans) — peut mélanger labo et imagerie"""
    tests_detail = LabTestListSerializer(source='tests', many=True, read_only=True)
    tests_count = serializers.SerializerMethodField()
    net_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    imaging_exam_types_detail = serializers.SerializerMethodField()
    imaging_exam_types_count = serializers.SerializerMethodField()

    class Meta:
        model = LabTestPanel
        fields = [
            'id', 'code', 'name', 'description',
            'price', 'discount', 'net_price',
            'tests', 'tests_detail', 'tests_count',
            'imaging_exam_types', 'imaging_exam_types_detail', 'imaging_exam_types_count',
            'is_active', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_tests_count(self, obj):
        return obj.tests.count()

    def get_imaging_exam_types_detail(self, obj):
        # Import tardif pour éviter tout risque de cycle au chargement des apps
        from apps.imaging.serializers import ImagingExamTypeSerializer
        return ImagingExamTypeSerializer(obj.imaging_exam_types.all(), many=True).data

    def get_imaging_exam_types_count(self, obj):
        return obj.imaging_exam_types.count()


# =============================================================================
# Subcontractor Serializers
# =============================================================================

class SubcontractorPriceSerializer(serializers.ModelSerializer):
    lab_test_name = serializers.CharField(source='nom_examen', read_only=True)
    lab_test_code = serializers.CharField(source='lab_test.test_code', read_only=True)
    lab_test_category = serializers.CharField(source='lab_test.category.name', read_only=True, default='')

    class Meta:
        model = SubcontractorPrice
        fields = [
            'id', 'subcontractor', 'lab_test', 'lab_test_name', 'lab_test_code',
            'lab_test_category', 'price', 'turnaround_days', 'is_active', 'notes',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class SubcontractorContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubcontractorContact
        fields = ['id', 'first_name', 'last_name', 'role', 'phone', 'email', 'is_primary']
        read_only_fields = ['id']


class SubcontractorLabSerializer(serializers.ModelSerializer):
    prices_count = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    header_image_url = serializers.SerializerMethodField()
    footer_image_url = serializers.SerializerMethodField()
    b2b_client_id = serializers.SerializerMethodField()
    contacts = SubcontractorContactSerializer(many=True, required=False)

    class Meta:
        model = SubcontractorLab
        fields = [
            'id', 'name', 'address', 'city', 'phone', 'fax', 'email', 'website',
            'logo', 'logo_url', 'header_image', 'header_image_url',
            'footer_image', 'footer_image_url', 'brand_color', 'header_text',
            'niu', 'rc_number', 'rccm_number', 'tax_number',
            'bank_name', 'bank_account',
            'is_active', 'prices_count', 'b2b_client_id', 'contacts',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_prices_count(self, obj):
        return obj.prices.filter(is_active=True).count()

    def to_internal_value(self, data):
        # Le formulaire envoie en multipart/form-data (upload de logo/entête/pied de
        # page) : 'contacts' y arrive alors comme une chaîne JSON, pas une liste.
        contacts_raw = data.get('contacts') if hasattr(data, 'get') else None
        if isinstance(contacts_raw, str):
            import json
            try:
                parsed = json.loads(contacts_raw)
            except (ValueError, TypeError):
                parsed = None
            if parsed is not None:
                data = data.copy()
                data['contacts'] = parsed
        return super().to_internal_value(data)

    def create(self, validated_data):
        contacts_data = validated_data.pop('contacts', [])
        subcontractor = super().create(validated_data)
        for contact_data in contacts_data:
            SubcontractorContact.objects.create(subcontractor=subcontractor, **contact_data)
        return subcontractor

    def update(self, instance, validated_data):
        contacts_data = validated_data.pop('contacts', None)
        subcontractor = super().update(instance, validated_data)
        if contacts_data is not None:
            # Remplace la liste des contacts (le frontend renvoie l'état complet à jour)
            subcontractor.contacts.all().delete()
            for contact_data in contacts_data:
                SubcontractorContact.objects.create(subcontractor=subcontractor, **contact_data)
        return subcontractor

    def get_b2b_client_id(self, obj):
        from apps.accounts.models import Client
        client = Client.objects.filter(
            organization=obj.organization, name=obj.name, client_type='b2b'
        ).first()
        return str(client.id) if client else None

    def get_logo_url(self, obj):
        if obj.logo:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None

    def get_header_image_url(self, obj):
        if obj.header_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.header_image.url)
            return obj.header_image.url
        return None

    def get_footer_image_url(self, obj):
        if obj.footer_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.footer_image.url)
            return obj.footer_image.url
        return None


class SubcontractorLabListSerializer(serializers.ModelSerializer):
    prices_count = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    primary_contact = serializers.SerializerMethodField()

    class Meta:
        model = SubcontractorLab
        fields = ['id', 'name', 'city', 'phone', 'email', 'brand_color', 'is_active', 'prices_count', 'logo_url', 'primary_contact']

    def get_prices_count(self, obj):
        return obj.prices.filter(is_active=True).count()

    def get_primary_contact(self, obj):
        contact = obj.contacts.filter(is_primary=True).first() or obj.contacts.first()
        if not contact:
            return None
        return {
            'name': f"{contact.first_name} {contact.last_name}".strip(),
            'role': contact.role,
            'phone': contact.phone,
        }

    def get_logo_url(self, obj):
        if obj.logo:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None


class SubcontractorDefaultPriceSerializer(serializers.ModelSerializer):
    test_code = serializers.CharField(source='lab_test.code', read_only=True)
    test_name = serializers.CharField(source='lab_test.name', read_only=True)
    category_name = serializers.CharField(source='lab_test.category.name', read_only=True)
    lab_test_id = serializers.UUIDField(source='lab_test.id', read_only=True)

    class Meta:
        model = SubcontractorDefaultPrice
        fields = ['id', 'lab_test_id', 'test_code', 'test_name', 'category_name', 'price', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SubcontractorPatientSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    subcontractor_name = serializers.CharField(source='subcontractor.name', read_only=True)
    client_id = serializers.UUIDField(source='client.id', read_only=True, default=None)
    resolved_age = serializers.SerializerMethodField()

    class Meta:
        model = SubcontractorPatient
        fields = [
            'id', 'subcontractor', 'subcontractor_name',
            'first_name', 'last_name', 'full_name',
            'date_of_birth', 'age', 'resolved_age', 'gender', 'phone', 'external_id',
            'client_id',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'subcontractor', 'created_at', 'updated_at']

    def get_resolved_age(self, obj):
        return obj.resolved_age


class SubcontractorPatientListSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    client_id = serializers.UUIDField(source='client.id', read_only=True, default=None)
    resolved_age = serializers.SerializerMethodField()

    class Meta:
        model = SubcontractorPatient
        fields = ['id', 'first_name', 'last_name', 'full_name', 'date_of_birth', 'age', 'resolved_age', 'gender', 'phone', 'external_id', 'client_id']

    def get_resolved_age(self, obj):
        return obj.resolved_age


class LabAuditLogSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()
    action_label = serializers.CharField(source='get_action_display', read_only=True)
    target_type_label = serializers.CharField(source='get_target_type_display', read_only=True)

    class Meta:
        model = LabAuditLog
        fields = [
            'id', 'timestamp', 'action', 'action_label',
            'target_type', 'target_type_label', 'target_id', 'target_name',
            'user_name', 'changes',
        ]

    def get_user_name(self, obj):
        if obj.user:
            return obj.user.get_full_name() or obj.user.email
        return 'Système'
