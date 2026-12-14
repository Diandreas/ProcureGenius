from rest_framework import serializers
from django.db import models
from apps.suppliers.models import Supplier, SupplierCategory, SupplierProduct
from apps.purchase_orders.models import PurchaseOrder, PurchaseOrderItem
from apps.invoicing.models import Invoice, InvoiceItem, Product, StockMovement, ProductCategory, Warehouse, Payment
from apps.accounts.models import Client
from apps.core.serializer_mixins import ModuleAwareSerializerMixin
from django.contrib.auth import get_user_model

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """Serializer pour les utilisateurs"""
    full_name = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'full_name']
        read_only_fields = ['id']
    
    def get_full_name(self, obj):
        return obj.get_full_name() or obj.username


class SupplierCategorySerializer(serializers.ModelSerializer):
    """Serializer pour les catégories de fournisseurs"""
    class Meta:
        model = SupplierCategory
        fields = ['id', 'name', 'slug', 'description']


class SupplierSerializer(serializers.ModelSerializer):
    """Serializer pour les fournisseurs"""
    categories = SupplierCategorySerializer(many=True, read_only=True)
    category_ids = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=SupplierCategory.objects.all(),
        source='categories',
        write_only=True
    )
    performance_badge = serializers.SerializerMethodField()

    rating_details = serializers.SerializerMethodField()

    class Meta:
        model = Supplier
        fields = [
            'id', 'name', 'contact_person', 'email', 'phone',
            'address', 'city', 'province', 'status', 'rating',
            'is_local', 'is_minority_owned', 'is_woman_owned', 'is_indigenous',
            'categories', 'category_ids', 'performance_badge', 'rating_details',
            'last_activity_date', 'auto_inactive_since', 'is_manually_active',
            'created_at', 'updated_at', 'is_active'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'performance_badge',
            'rating_details', 'last_activity_date', 'auto_inactive_since', 'rating'
        ]

    def get_performance_badge(self, obj):
        return obj.get_performance_badge()

    def get_rating_details(self, obj):
        """Retourne les détails du calcul du rating"""
        try:
            from apps.suppliers.services import SupplierRatingService
            result = SupplierRatingService.calculate_rating(obj)
            return {
                'punctuality_score': result['punctuality_score'],
                'quality_score': result['quality_score'],
                'payment_score': result['payment_score'],
                'weights': result['details']
            }
        except Exception:
            return None


class SupplierProductSerializer(serializers.ModelSerializer):
    """Serializer pour la relation Fournisseur-Produit"""
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_reference = serializers.CharField(source='product.reference', read_only=True)
    product_price = serializers.DecimalField(
        source='product.price',
        max_digits=10,
        decimal_places=2,
        read_only=True
    )

    class Meta:
        model = SupplierProduct
        fields = [
            'id', 'supplier', 'supplier_name', 'product', 'product_name',
            'product_reference', 'product_price', 'supplier_reference',
            'supplier_price', 'lead_time_days', 'is_preferred', 'is_active',
            'notes', 'last_purchase_date', 'last_purchase_price',
            'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'supplier_name',
            'product_name', 'product_reference', 'product_price'
        ]

    def validate(self, attrs):
        """Valider qu'il n'y a pas déjà une relation pour ce couple supplier-product"""
        supplier = attrs.get('supplier')
        product = attrs.get('product')

        # Lors de la création (pas d'instance), vérifier l'unicité
        if not self.instance:
            if SupplierProduct.objects.filter(supplier=supplier, product=product).exists():
                raise serializers.ValidationError({
                    'non_field_errors': 'Cette relation fournisseur-produit existe déjà.'
                })

        return attrs


class ProductSerializer(ModuleAwareSerializerMixin, serializers.ModelSerializer):
    """Serializer pour les produits"""
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    margin = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    margin_percent = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    stock_status = serializers.CharField(read_only=True)
    is_low_stock = serializers.BooleanField(read_only=True)
    is_out_of_stock = serializers.BooleanField(read_only=True)
    is_expired = serializers.BooleanField(read_only=True)
    days_until_expiration = serializers.IntegerField(read_only=True, allow_null=True)
    price_editable = serializers.BooleanField(required=False, default=False)
    discount_exempt = serializers.BooleanField(required=False, default=False)
    reference = serializers.CharField(required=False, allow_blank=True)
    default_shelf_life_after_opening = serializers.IntegerField(required=False, allow_null=True)

    # Navigation IDs (for physical products)
    prev_product_id = serializers.SerializerMethodField()
    next_product_id = serializers.SerializerMethodField()

    # Lab consumable flag + liste des examens liés
    is_lab_consumable = serializers.SerializerMethodField()
    linked_lab_tests = serializers.SerializerMethodField()

    # Warehouse info
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    warehouse_location = serializers.SerializerMethodField()

    # Category (write accepts UUID, read returns nested object via to_representation)
    category = serializers.PrimaryKeyRelatedField(
        queryset=ProductCategory.objects.all(),
        required=False,
        allow_null=True
    )
    category_name = serializers.SerializerMethodField()

    def get_category_name(self, obj):
        return obj.category.name if obj.category else None

    # Le produit est-il suivi par lots ? (l'ecran de reception exige alors un
    # numero de lot et une peremption). `batches` est deja prefetch sur
    # list/retrieve : pas de requete supplementaire.
    has_batches = serializers.SerializerMethodField()

    def get_has_batches(self, obj):
        return len(obj.batches.all()) > 0

    # Statistiques
    total_invoices = serializers.SerializerMethodField()
    total_sales_amount = serializers.SerializerMethodField()
    unique_clients_count = serializers.SerializerMethodField()
    last_sale_date = serializers.SerializerMethodField()
    active_contracts_count = serializers.SerializerMethodField()

    # Supply lead time (now a real model field, writable)

    # Hide supplier fields if suppliers module is disabled
    module_dependent_fields = {
        'suppliers': ['supplier', 'supplier_name'],
    }

    COST_FIELDS = ['cost_price', 'margin', 'margin_percent', 'ordering_cost', 'holding_cost_percent']

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get('request')
        if request and hasattr(request, 'user') and request.user.is_authenticated:
            if request.user.role not in ('admin', 'manager'):
                for field in self.COST_FIELDS:
                    self.fields.pop(field, None)

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'reference', 'description', 'barcode',
            'product_type', 'source_type', 'category', 'category_name', 'supplier', 'supplier_name',
            'warehouse', 'warehouse_name', 'warehouse_code', 'warehouse_location',
            'price', 'cost_price', 'operating_cost', 'price_editable', 'discount_exempt', 'margin', 'margin_percent',
            'stock_quantity', 'low_stock_threshold', 'stock_status',
            'is_low_stock', 'is_out_of_stock', 'is_expired', 'days_until_expiration', 'is_active',
            'base_unit', 'sell_unit', 'conversion_factor',
            'ordering_cost', 'holding_cost_percent',
            'expiration_date', 'supply_lead_time_days', 'default_shelf_life_after_opening', 'storage_conditions', 'tests_per_unit', 'untracked_tests',
            'total_invoices', 'total_sales_amount', 'unique_clients_count',
            'last_sale_date', 'active_contracts_count',
            'created_at', 'updated_at',
            'prev_product_id', 'next_product_id',
            'is_lab_consumable',
            'linked_lab_tests',
            'has_batches',
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'margin', 'margin_percent',
            'stock_status', 'is_low_stock', 'is_out_of_stock', 'is_expired', 'days_until_expiration',
            'warehouse_name', 'warehouse_code', 'warehouse_location', 'category_name',
            'total_invoices', 'total_sales_amount', 'unique_clients_count',
            'last_sale_date', 'active_contracts_count',
            'prev_product_id', 'next_product_id', 'has_batches'
        ]

    def get_prev_product_id(self, obj):
        """Retourne l'ID du produit physique précédent — seulement en retrieve (détail)"""
        request = self.context.get('request')
        # Sur la liste, on évite les 2 requêtes SQL par produit
        if request and request.parser_context.get('kwargs', {}).get('pk') is None:
            return None
        if obj.product_type != 'physical':
            return None
        prev_prod = Product.objects.filter(
            organization=obj.organization,
            product_type='physical',
            is_active=True
        ).filter(
            models.Q(name__lt=obj.name) | models.Q(name=obj.name, id__lt=obj.id)
        ).order_by('-name', '-id').only('id').first()
        return prev_prod.id if prev_prod else None

    def get_next_product_id(self, obj):
        """Retourne l'ID du produit physique suivant — seulement en retrieve (détail)"""
        request = self.context.get('request')
        if request and request.parser_context.get('kwargs', {}).get('pk') is None:
            return None
        if obj.product_type != 'physical':
            return None
        next_prod = Product.objects.filter(
            organization=obj.organization,
            product_type='physical',
            is_active=True
        ).filter(
            models.Q(name__gt=obj.name) | models.Q(name=obj.name, id__gt=obj.id)
        ).order_by('name', 'id').only('id').first()
        return next_prod.id if next_prod else None

    def get_is_lab_consumable(self, obj):
        """True si ce produit est lié à au moins un test de laboratoire."""
        return obj.linked_lab_tests.exists()

    def get_linked_lab_tests(self, obj):
        """Liste des examens de labo qui utilisent ce produit comme consommable."""
        return [
            {
                'id': str(t.id),
                'name': t.name,
                'test_code': t.test_code,
                'category': t.category.name if t.category else None,
                'price': str(t.price),
            }
            for t in obj.linked_lab_tests.select_related('category').filter(is_active=True)
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Renvoyer le stock total (incluant lots) au lieu du stock_quantity brut
        if instance.product_type == 'physical':
            data['stock_quantity'] = instance.total_stock
        # Return category as nested object for frontend compatibility
        if instance.category_id:
            data['category'] = {
                'id': str(instance.category.id),
                'name': instance.category.name,
                'slug': instance.category.slug,
            }
        else:
            data['category'] = None
        return data

    def validate(self, attrs):
        """Validation des produits selon leur type"""
        product_type = attrs.get('product_type', getattr(self.instance, 'product_type', 'physical'))

        # Services/digital ne peuvent pas avoir de stock
        if product_type in ['service', 'digital']:
            # Force stock fields to 0 (required by model clean() validation)
            attrs['stock_quantity'] = 0
            attrs['low_stock_threshold'] = 0
            # Remove warehouse for services/digital if accidentally provided
            attrs.pop('warehouse', None)

        return attrs

    def update(self, instance, validated_data):
        # Le stock d'un produit physique ne bouge que par les lots et les
        # mouvements. Le formulaire produit renvoie toujours stock_quantity=0 :
        # l'accepter remettait le stock a zero a chaque enregistrement de la fiche.
        if instance.product_type == 'physical':
            validated_data.pop('stock_quantity', None)
        return super().update(instance, validated_data)

    def get_warehouse_location(self, obj):
        if obj.warehouse:
            return f"{obj.warehouse.city}, {obj.warehouse.province}"
        return None
        
    def get_total_invoices(self, obj):
        if hasattr(obj, '_total_invoices'):
            return obj._total_invoices
        return obj.invoice_items.values('invoice').distinct().count()

    def get_total_sales_amount(self, obj):
        if hasattr(obj, '_total_sales_amount'):
            return float(obj._total_sales_amount)
        from django.db.models import Sum
        total = obj.invoice_items.aggregate(Sum('total_price'))['total_price__sum']
        return float(total) if total else 0

    def get_unique_clients_count(self, obj):
        if hasattr(obj, '_unique_clients_count'):
            return obj._unique_clients_count
        return obj.invoice_items.values('invoice__client').distinct().count()

    def get_last_sale_date(self, obj):
        # Pas d'annotation pour last_sale_date (sous-requête complexe) — on garde la requête
        # mais on la rend légère avec only()
        last_item = obj.invoice_items.only('created_at').order_by('-created_at').first()
        return last_item.created_at if last_item else None

    def get_active_contracts_count(self, obj):
        if hasattr(obj, '_active_contracts_count'):
            return obj._active_contracts_count
        return obj.contract_items.filter(contract__status='active').count()


class StockMovementSerializer(serializers.ModelSerializer):
    """Serializer pour les mouvements de stock"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_reference = serializers.CharField(source='product.reference', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    movement_type_display = serializers.CharField(source='get_movement_type_display', read_only=True)
    reference_type_display = serializers.CharField(source='get_reference_type_display', read_only=True)
    loss_reason_display = serializers.CharField(read_only=True)
    is_entry = serializers.BooleanField(read_only=True)
    is_exit = serializers.BooleanField(read_only=True)
    is_loss = serializers.BooleanField(read_only=True)
    batch_number = serializers.SerializerMethodField()
    batch_expiry = serializers.SerializerMethodField()

    def get_batch_number(self, obj):
        return obj.batch.batch_number if obj.batch_id else None

    def get_batch_expiry(self, obj):
        return str(obj.batch.expiry_date) if obj.batch_id and obj.batch.expiry_date else None

    class Meta:
        model = StockMovement
        fields = [
            'id', 'product', 'product_name', 'product_reference',
            'batch', 'batch_number', 'batch_expiry',
            'movement_type', 'movement_type_display',
            'quantity', 'quantity_before', 'quantity_after',
            'reference_type', 'reference_type_display', 'reference_id', 'reference_number',
            'loss_reason', 'loss_reason_display', 'loss_description', 'loss_value',
            'notes', 'created_by', 'created_by_name', 'created_at',
            'is_entry', 'is_exit', 'is_loss'
        ]
        read_only_fields = [
            'id', 'created_at', 'product_name', 'product_reference',
            'batch_number', 'batch_expiry',
            'created_by_name', 'movement_type_display', 'reference_type_display',
            'loss_reason_display', 'is_entry', 'is_exit', 'is_loss'
        ]


class ClientSerializer(serializers.ModelSerializer):
    """Serializer pour les clients"""
    # Statistiques
    total_invoices = serializers.SerializerMethodField()
    total_sales_amount = serializers.SerializerMethodField()
    total_paid_amount = serializers.SerializerMethodField()
    total_outstanding = serializers.SerializerMethodField()
    last_invoice_date = serializers.SerializerMethodField()

    class Meta:
        model = Client
        fields = [
            'id', 'name', 'email', 'phone', 'address',
            'contact_person', 'tax_id', 'payment_terms', 'is_active',
            'has_privilege_card', 'privilege_card_number',
            'privilege_card_assigned_at',
            'privilege_card_assigned_by',
            'total_invoices', 'total_sales_amount', 'total_paid_amount',
            'total_outstanding', 'last_invoice_date',
            'last_activity_date', 'auto_inactive_since', 'is_manually_active',
            'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at',
            'total_invoices', 'total_sales_amount', 'total_paid_amount',
            'total_outstanding', 'last_invoice_date',
            'last_activity_date', 'auto_inactive_since'
        ]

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

    def validate_name(self, value):
        """Valider que le nom n'est pas vide"""
        if not value or not value.strip():
            raise serializers.ValidationError("Le nom du client est obligatoire.")
        return value.strip()
    
    def get_total_invoices(self, obj):
        return obj.invoices.count()
        
    def get_total_sales_amount(self, obj):
        from django.db.models import Sum
        total = obj.invoices.aggregate(Sum('total_amount'))['total_amount__sum']
        return float(total) if total else 0
        
    def _montants(self, obj):
        # Un seul calcul par client et par requete (paye et reste du viennent du meme passage).
        if not hasattr(obj, '_montants_cache'):
            from apps.invoicing.balances import montants_factures
            obj._montants_cache = montants_factures(obj.invoices.all())
        return obj._montants_cache

    def get_total_paid_amount(self, obj):
        # Factures soldees + acomptes recus sur les factures non soldees.
        return float(self._montants(obj)[0])
        
    def get_total_outstanding(self, obj):
        # Reste reellement du (total - paiements recus), comme la liste des factures
        # et l'ecran Sous-traitance : une facture reglee en partie ne compte que pour son solde.
        return float(self._montants(obj)[1])
        
    def get_last_invoice_date(self, obj):
        last_invoice = obj.invoices.order_by('-created_at').first()
        return last_invoice.created_at if last_invoice else None


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    """Serializer pour les items de bon de commande"""
    total_price = serializers.DecimalField(max_digits=15, decimal_places=2, read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)

    # Permettre la création de produit à la volée
    product_data = serializers.DictField(write_only=True, required=False, help_text="Données pour créer un nouveau produit si nécessaire")

    class Meta:
        model = PurchaseOrderItem
        fields = [
            'id', 'product', 'product_name', 'product_data', 'product_reference',
            'description', 'specifications', 'quantity', 'unit_of_measure',
            'unit_price', 'total_price'
        ]
        read_only_fields = ['id', 'total_price', 'product_name']

    def validate(self, attrs):
        """Valider qu'un produit est associé ou créé"""
        product = attrs.get('product')
        product_data = attrs.get('product_data')

        # Si ni product ni product_data fournis, erreur
        if not product and not product_data:
            raise serializers.ValidationError({
                'product': "Un produit doit être sélectionné ou créé. Fournissez 'product' ou 'product_data'."
            })

        # Si product_data fourni, créer le produit
        if product_data:
            from apps.invoicing.models import Product
            # Valider les champs requis pour créer un produit
            required_fields = ['name', 'price']
            missing_fields = [f for f in required_fields if f not in product_data]
            if missing_fields:
                raise serializers.ValidationError({
                    'product_data': f"Champs manquants pour créer un produit: {', '.join(missing_fields)}"
                })

            # Créer le produit
            try:
                product_data.setdefault('product_type', 'physical')
                product_data.setdefault('cost_price', product_data.get('price', 0))
                new_product = Product.objects.create(**product_data)
                attrs['product'] = new_product
                # Retirer product_data des attrs pour ne pas le sauvegarder
                attrs.pop('product_data', None)
            except Exception as e:
                raise serializers.ValidationError({
                    'product_data': f"Erreur lors de la création du produit: {str(e)}"
                })

        return attrs


class PurchaseOrderSerializer(ModuleAwareSerializerMixin, serializers.ModelSerializer):
    """Serializer pour les bons de commande"""
    items = PurchaseOrderItemSerializer(many=True, required=False)
    
    # Nested serializers pour read (affichage complet)
    supplier_detail = SupplierSerializer(source='supplier', read_only=True)
    created_by_detail = UserSerializer(source='created_by', read_only=True)
    
    # Champs simples pour rétrocompatibilité
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)

    # Hide supplier fields if suppliers module is disabled
    module_dependent_fields = {
        'suppliers': ['supplier', 'supplier_name', 'supplier_detail'],
    }

    class Meta:
        model = PurchaseOrder
        fields = [
            'id', 'po_number', 'title', 'description', 
            'supplier', 'supplier_name', 'supplier_detail',
            'status', 'priority', 'subtotal', 'tax_gst_hst', 'tax_qst',
            'total_amount', 'required_date', 'expected_delivery_date',
            'delivery_address', 'notes', 
            'created_by', 'created_by_name', 'created_by_detail',
            'created_at', 'updated_at', 'items'
        ]
        read_only_fields = [
            'id', 'po_number', 'subtotal', 'total_amount',
            'created_at', 'updated_at', 'created_by', 
            'supplier_name', 'created_by_name',
            'supplier_detail', 'created_by_detail'
        ]
    
    def to_representation(self, instance):
        """Surcharger pour renvoyer supplier et created_by comme objets complets"""
        representation = super().to_representation(instance)
        
        # Remplacer supplier par supplier_detail si disponible
        if representation.get('supplier_detail'):
            representation['supplier'] = representation.pop('supplier_detail')
        
        # Remplacer created_by par created_by_detail si disponible
        if representation.get('created_by_detail'):
            representation['created_by'] = representation.pop('created_by_detail')
        
        return representation

    def create(self, validated_data):
        from apps.purchase_orders.models import PurchaseOrderItem

        items_data = validated_data.pop('items', [])
        validated_data['created_by'] = self.context['request'].user

        # Initialiser les totaux à 0 (seront recalculés après)
        validated_data.setdefault('subtotal', 0)
        validated_data.setdefault('total_amount', 0)

        # Créer le bon de commande
        purchase_order = PurchaseOrder.objects.create(**validated_data)

        # Créer les items
        for item_data in items_data:
            PurchaseOrderItem.objects.create(purchase_order=purchase_order, **item_data)

        # Recalculer les totaux
        purchase_order.recalculate_totals()

        # NB : pas de log_create ici — apps/analytics/signals.py a déjà un
        # post_save(sender=PurchaseOrder) qui journalise la création (et
        # toute modification) automatiquement, quel que soit le chemin de
        # code ; un appel ici ferait doublon (vérifié : deux entrées créées
        # pour un seul appel API lors du test de bout en bout).

        return purchase_order

    def update(self, instance, validated_data):
        from apps.purchase_orders.models import PurchaseOrderItem

        items_data = validated_data.pop('items', None)

        # Mettre à jour le bon de commande
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # Mettre à jour les items si fournis
        if items_data is not None:
            instance.items.all().delete()
            for item_data in items_data:
                PurchaseOrderItem.objects.create(purchase_order=instance, **item_data)
            instance.recalculate_totals()

        # NB : pas de log_update ici, même raison que dans create() — le
        # signal post_save générique s'en charge déjà pour tout instance.save().

        return instance


class InvoiceItemSerializer(serializers.ModelSerializer):
    """Serializer pour les items de facture"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)

    class Meta:
        model = InvoiceItem
        fields = [
            'id', 'product', 'product_reference', 'product_name',
            'batch', 'batch_number',
            'description', 'quantity',
            'unit_price', 'discount_percent', 'discount_amount', 'total_price',
            'notes',
        ]
        read_only_fields = ['id', 'total_price', 'product_name', 'batch_number']
    
    def _facture_en_modification(self):
        """La facture en cours de modification, quand cette ligne est validée
        comme élément imbriqué d'une mise à jour de facture. None sinon."""
        parent = self.parent
        while parent is not None:
            candidate = getattr(parent, 'instance', None)
            if isinstance(candidate, Invoice) and candidate.pk:
                return candidate
            parent = getattr(parent, 'parent', None)
        return None

    def validate(self, attrs):
        """Valider la disponibilité du stock pour les produits physiques"""
        product = attrs.get('product')
        batch = attrs.get('batch')
        quantity = attrs.get('quantity', 1)

        # Modification d'une facture existante : ses lignes sont supprimées puis
        # recréées, donc chacune arrive ici comme neuve alors que sa quantité est
        # déjà sortie du stock. Le contrôle ne peut pas se faire ligne par ligne :
        # il est fait sur l'ensemble, dans InvoiceSerializer.validate().
        if self._facture_en_modification() is not None:
            return attrs
        
        # Vérifier le stock uniquement si un produit est lié
        if product and product.product_type == 'physical':
            # Si c'est une modification, prendre en compte la quantité précédente
            if self.instance:
                previous_quantity = self.instance.quantity
                stock_needed = quantity - previous_quantity
            else:
                stock_needed = quantity
            
            # Si un lot est spécifié, vérifier le stock du lot
            if batch:
                if batch.product != product:
                    raise serializers.ValidationError({"batch": "Le lot sélectionné n'appartient pas à ce produit."})
                
                if stock_needed > 0 and batch.quantity_remaining < stock_needed:
                    raise serializers.ValidationError({
                        'quantity': f"Stock de lot insuffisant ({batch.batch_number}). Disponible: {batch.quantity_remaining}, Demandé: {stock_needed}"
                    })
            # Sinon, vérifier le stock global
            elif stock_needed > 0 and product.total_stock < stock_needed:
                raise serializers.ValidationError({
                    'quantity': f"Stock global insuffisant. Disponible: {product.total_stock}, Demandé: {stock_needed}"
                })
        
        return attrs


class PaymentSerializer(serializers.ModelSerializer):
    """Serializer pour un paiement enregistré sur une facture (encaissement partiel ou total)"""
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True, default=None)

    class Meta:
        model = Payment
        fields = [
            'id', 'amount', 'payment_date', 'payment_method',
            'reference_number', 'transaction_id', 'notes', 'status',
            'exclude_from_cash_stats',
            'created_by', 'created_by_name', 'created_at',
        ]
        read_only_fields = ['id', 'created_by', 'created_by_name', 'created_at']


class InvoiceSerializer(ModuleAwareSerializerMixin, serializers.ModelSerializer):
    """Serializer pour les factures"""
    items = InvoiceItemSerializer(many=True, required=False)

    # Nested serializers pour read (affichage complet)
    # Détail client / créateur : calculé une fois par client (resp. utilisateur) et par requête.
    # En liste, ClientSerializer calcule des statistiques de facturation (plusieurs requêtes) :
    # sans ce cache, elles étaient recalculées pour chaque facture du même patient.
    client_detail = serializers.SerializerMethodField()
    created_by_detail = serializers.SerializerMethodField()

    def _cached_nested(self, key, instance, serializer_cls):
        if instance is None:
            return None
        cache = self.context.setdefault(key, {}) if isinstance(self.context, dict) else {}
        if instance.pk not in cache:
            cache[instance.pk] = serializer_cls(instance, context=self.context).data
        return cache[instance.pk]

    def get_client_detail(self, obj):
        return self._cached_nested('_client_detail_cache', obj.client, ClientSerializer)

    def get_created_by_detail(self, obj):
        return self._cached_nested('_created_by_detail_cache', obj.created_by, UserSerializer)

    # Champs simples pour rétrocompatibilité
    client_name = serializers.CharField(source='client.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    purchase_order_number = serializers.CharField(source='purchase_order.po_number', read_only=True, required=False)

    # Champs sous-traitance
    subcontractor_id = serializers.UUIDField(source='subcontractor.id', read_only=True, default=None)
    subcontractor_name = serializers.CharField(source='subcontractor.name', read_only=True, default=None)

    # Paiements partiels : historique + solde restant
    payments = PaymentSerializer(many=True, read_only=True)
    balance_due = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()

    def get_balance_due(self, obj):
        return obj.get_balance_due()

    def get_payment_status(self, obj):
        return obj.get_payment_status()

    privilege_card_usage = serializers.SerializerMethodField()

    def get_privilege_card_usage(self, obj):
        from apps.accounts.privilege_card import get_privilege_card_usage_display
        # En liste : une seule requête pour savoir quelles factures ont une carte privilège
        # (au lieu d'une requête par facture) ; le détail n'est lu que pour celles-là.
        if isinstance(self.context, dict) and getattr(self.parent, 'many', False):
            ids = self.context.get('_privilege_usage_invoice_ids')
            if ids is None:
                from apps.accounts.models import PrivilegeCardUsage
                ids = set(PrivilegeCardUsage.objects.filter(
                    organization_id=obj.organization_id, invoice__isnull=False,
                ).values_list('invoice_id', flat=True))
                self.context['_privilege_usage_invoice_ids'] = ids
            if obj.pk not in ids:
                return None
        return get_privilege_card_usage_display(obj)

    privilege_card_toggle_available = serializers.SerializerMethodField()

    def get_privilege_card_toggle_available(self, obj):
        """True si le personnel peut activer/annuler manuellement la carte
        privilège sur cette facture (paramètre d'organisation + type de
        facture éligible à la carte privilège)."""
        from apps.accounts.privilege_card import is_privilege_card_toggle_available
        # Mis en cache par organisation pour la durée de la requête : en liste, évite une
        # lecture d'OrganizationSettings par facture (le résultat ne dépend que de l'org et du type).
        from apps.accounts.privilege_card import get_module_for_invoice
        if not get_module_for_invoice(obj):
            return False
        cache = self.context.setdefault('_privilege_toggle_by_org', {}) if isinstance(self.context, dict) else {}
        if obj.organization_id not in cache:
            cache[obj.organization_id] = is_privilege_card_toggle_available(obj)
        return cache[obj.organization_id]

    # Hide fields for disabled modules
    module_dependent_fields = {
        'purchase-orders': ['purchase_order', 'purchase_order_number'],
    }

    class Meta:
        model = Invoice
        fields = [
            'id', 'invoice_number', 'title', 'description',
            'client', 'client_name', 'client_detail',
            'status', 'currency', 'subtotal', 'tax_amount',
            'total_amount', 'invoice_date', 'due_date', 'payment_method',
            'billing_address', 'payment_terms',
            'purchase_order', 'purchase_order_number',
            'created_by', 'created_by_name', 'created_by_detail',
            'is_subcontractor_invoice', 'subcontractor_id', 'subcontractor_name',
            'global_discount_type', 'global_discount_value', 'global_discount_label',
            'global_discount_amount',
            'payments', 'balance_due', 'payment_status', 'privilege_card_usage',
            'privilege_card_toggle_available',
            'created_at', 'updated_at', 'items'
        ]
        read_only_fields = [
            'id', 'invoice_number', 'subtotal', 'total_amount',
            'created_at', 'updated_at', 'created_by',
            'purchase_order_number', 'client_name', 'created_by_name',
            'client_detail', 'created_by_detail',
            'is_subcontractor_invoice', 'subcontractor_id', 'subcontractor_name',
            'global_discount_amount', 'payments', 'balance_due', 'payment_status',
            'privilege_card_usage', 'privilege_card_toggle_available',
        ]
    
    def to_representation(self, instance):
        """Surcharger pour renvoyer client et created_by comme objets complets"""
        representation = super().to_representation(instance)
        
        # Remplacer client par client_detail si disponible
        if representation.get('client_detail'):
            representation['client'] = representation.pop('client_detail')
        
        # Remplacer created_by par created_by_detail si disponible
        if representation.get('created_by_detail'):
            representation['created_by'] = representation.pop('created_by_detail')
        
        return representation

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        validated_data['created_by'] = self.context['request'].user

        # Initialiser les totaux à 0 (seront recalculés après)
        validated_data.setdefault('subtotal', 0)
        validated_data.setdefault('total_amount', 0)

        # Les factures sont créées directement en statut 'paid'
        validated_data['status'] = 'paid'

        # Créer la facture
        invoice = Invoice.objects.create(**validated_data)

        # Créer les items (le stock sera déduit dans InvoiceItem.save() car status != 'draft')
        for item_data in items_data:
            InvoiceItem.objects.create(invoice=invoice, **item_data)

        # Carte privilège : réduction automatique si le client en est titulaire, au taux
        # du type de facture (laboratoire, pharmacie... ou « autres produits et services »).
        if invoice.client_id:
            from apps.accounts.privilege_card import apply_privilege_card_discount, get_module_for_invoice
            module = get_module_for_invoice(invoice)
            if module:
                apply_privilege_card_discount(invoice, invoice.client, module)

        # Recalculer les totaux
        invoice.recalculate_totals()

        return invoice

    def validate(self, attrs):
        """Contrôle du stock sur la facture entière, à la modification.

        Ce qui compte n'est pas la quantité de chaque ligne mais l'ÉCART avec ce
        que la facture porte déjà : ces quantités sont déjà sorties du stock.
        Sur une facture encore en brouillon, rien n'est sorti, donc l'écart est
        la quantité complète.
        """
        attrs = super().validate(attrs)
        items_data = attrs.get('items')
        if self.instance is None or items_data is None:
            return attrs

        # Ce qui est deja sorti du stock par cette facture, et qui redeviendra
        # disponible quand ses lignes seront remplacees. Deux niveaux : par
        # produit (les lignes retirees rendent tout au produit) et par lot
        # precis (pour une demande visant ce meme lot).
        credit_produit, credit_lot = {}, {}
        if self.instance.status in ('paid', 'sent', 'overdue'):
            anciennes = self.instance.items.filter(
                product__isnull=False, product__product_type='physical'
            ).select_related('product', 'batch')
            for ligne in anciennes:
                credit_produit[ligne.product_id] = (
                    credit_produit.get(ligne.product_id, 0) + ligne.quantity)
                if ligne.batch_id:
                    cle_lot = (ligne.product_id, ligne.batch_id)
                    credit_lot[cle_lot] = credit_lot.get(cle_lot, 0) + ligne.quantity

        # Ce que la facture demandera apres modification, regroupe par produit
        # (et par lot quand la ligne en precise un).
        demande, references = {}, {}
        for donnees in items_data:
            produit = donnees.get('product')
            if not produit or produit.product_type != 'physical':
                continue
            lot = donnees.get('batch')
            cle = (produit.id, lot.id if lot else None)
            demande[cle] = demande.get(cle, 0) + int(donnees.get('quantity') or 0)
            references[cle] = (produit, lot)

        erreurs = []
        for cle, quantite in demande.items():
            produit, lot = references[cle]
            if lot is not None:
                disponible = lot.quantity_remaining + credit_lot.get((produit.id, lot.id), 0)
                if quantite > disponible:
                    erreurs.append(
                        "%s (lot %s) : il manque %s unité(s), disponible %s."
                        % (produit.name, lot.batch_number, quantite - disponible, disponible)
                    )
            else:
                disponible = produit.total_stock + credit_produit.get(produit.id, 0)
                if quantite > disponible:
                    erreurs.append(
                        "%s : il manque %s unité(s), disponible %s."
                        % (produit.name, quantite - disponible, disponible)
                    )
        if erreurs:
            raise serializers.ValidationError({'items': erreurs})

        return attrs

    def update(self, instance, validated_data):
        from django.db import transaction
        items_data = validated_data.pop('items', None)

        # Mettre à jour la facture
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if items_data is not None:
            with transaction.atomic():
                invoice_is_active = instance.status in ['paid', 'sent', 'overdue']

                if invoice_is_active:
                    # Calculer le diff de stock par produit (et par lot) avant de modifier
                    # old_stock_map : {(product_id, batch_id) -> quantité actuelle}
                    old_stock_map = {}
                    old_items_qs = instance.items.filter(
                        product__isnull=False,
                        product__product_type='physical'
                    ).select_related('product', 'batch')
                    for old_item in old_items_qs:
                        key = (old_item.product_id, old_item.batch_id)
                        old_stock_map[key] = old_stock_map.get(key, 0) + old_item.quantity

                # Supprimer les anciens items et créer les nouveaux
                instance._skip_stock_adjustment = True
                instance.items.all().delete()
                for item_data in items_data:
                    InvoiceItem.objects.create(invoice=instance, **item_data)
                del instance._skip_stock_adjustment

                if invoice_is_active:
                    # Calculer le nouveau stock par produit
                    new_stock_map = {}
                    new_items_qs = instance.items.filter(
                        product__isnull=False,
                        product__product_type='physical'
                    ).select_related('product', 'batch')
                    for new_item in new_items_qs:
                        key = (new_item.product_id, new_item.batch_id)
                        new_stock_map[key] = new_stock_map.get(key, 0) + new_item.quantity

                    # Collecter toutes les clés concernées
                    all_keys = set(old_stock_map.keys()) | set(new_stock_map.keys())

                    for key in all_keys:
                        product_id, batch_id = key
                        old_qty = old_stock_map.get(key, 0)
                        new_qty = new_stock_map.get(key, 0)
                        diff = new_qty - old_qty  # positif = plus de vente, négatif = retour

                        if diff == 0:
                            continue  # Aucun changement pour ce produit, on ne touche pas au stock

                        # Récupérer le produit (depuis old ou new)
                        item_ref = next(
                            (i for i in list(old_items_qs) + list(new_items_qs) if i.product_id == product_id),
                            None
                        )
                        if not item_ref:
                            continue

                        product = item_ref.product
                        # adjust_stock ecrit le lot lui-meme : on le lui passe
                        # au lieu de le modifier une seconde fois apres coup.
                        lot_concerne = item_ref.batch if batch_id else None
                        product.adjust_stock(
                            quantity=-diff,  # diff > 0 : sortie ; diff < 0 : retour
                            movement_type='sale' if diff > 0 else 'return',
                            reference_type='invoice',
                            reference_id=instance.id,
                            notes=f"Modification Facture {instance.invoice_number}",
                            user=instance.created_by,
                            batch=lot_concerne,
                        )

                # Carte privilège : réappliquée à chaque édition puisque les items
                # viennent d'être recréés à neuf (voir apply_privilege_card_discount,
                # idempotent — remplace le journal d'usage existant pour cette facture).
                if instance.client_id:
                    from apps.accounts.privilege_card import apply_privilege_card_discount, get_module_for_invoice
                    module = get_module_for_invoice(instance)
                    if module:
                        apply_privilege_card_discount(instance, instance.client, module)

                # Recalculer les totaux une seule fois à la fin
                instance.recalculate_totals()

        return instance


# Serializers pour ProductCategory et Warehouse
class ProductCategorySerializer(serializers.ModelSerializer):
    """Serializer pour les catégories de produits"""
    organization_name = serializers.CharField(source='organization.name', read_only=True)
    parent_name = serializers.CharField(source='parent.name', read_only=True)
    children_count = serializers.SerializerMethodField()

    class Meta:
        model = ProductCategory
        fields = [
            'id', 'organization', 'organization_name', 'name', 'slug',
            'description', 'parent', 'parent_name', 'children_count',
            'is_active', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_children_count(self, obj):
        return obj.children.count()


class WarehouseSerializer(serializers.ModelSerializer):
    """Serializer pour les entrepôts"""
    organization_name = serializers.CharField(source='organization.name', read_only=True)
    products_count = serializers.SerializerMethodField()

    class Meta:
        model = Warehouse
        fields = [
            'id', 'organization', 'organization_name', 'name', 'code',
            'address', 'city', 'province', 'postal_code', 'country',
            'is_active', 'products_count', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_products_count(self, obj):
        from apps.invoicing.models import Product
        return Product.objects.filter(warehouse=obj).count()


# Serializers pour les statistiques et tableaux de bord
class DashboardStatsSerializer(ModuleAwareSerializerMixin, serializers.Serializer):
    """Serializer pour les statistiques du tableau de bord"""
    total_suppliers = serializers.IntegerField(required=False)
    active_suppliers = serializers.IntegerField(required=False)
    total_purchase_orders = serializers.IntegerField(required=False)
    pending_purchase_orders = serializers.IntegerField(required=False)
    total_invoices = serializers.IntegerField(required=False)
    unpaid_invoices = serializers.IntegerField(required=False)
    total_revenue = serializers.DecimalField(max_digits=15, decimal_places=2, required=False)
    total_expenses = serializers.DecimalField(max_digits=15, decimal_places=2, required=False)
    
    # Hide stats for disabled modules
    module_dependent_fields = {
        'suppliers': ['total_suppliers', 'active_suppliers'],
        'purchase-orders': ['total_purchase_orders', 'pending_purchase_orders', 'total_expenses'],
        'invoices': ['total_invoices', 'unpaid_invoices', 'total_revenue'],
    }