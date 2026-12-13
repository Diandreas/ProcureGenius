from decimal import Decimal
from rest_framework import serializers
from apps.suppliers.models import Supplier, SupplierCategory, SupplierProduct
from apps.purchase_orders.models import PurchaseOrder, PurchaseOrderItem
from apps.invoicing.models import Invoice, InvoiceItem, Product, StockMovement, ProductCategory, Warehouse, ProductBatch
from apps.accounts.models import Client
from apps.core.serializer_mixins import ModuleAwareSerializerMixin
from django.contrib.auth import get_user_model

User = get_user_model()


def _sanitize_decimal_fields(instance, field_names):
    """Remplace par 0 les décimaux corrompus (NaN/Infinity) avant sérialisation.

    PostgreSQL accepte 'NaN' dans une colonne numeric, mais DRF lève alors
    `decimal.InvalidOperation` au moment du quantize, ce qui fait planter toute
    la liste (ex. liste produits inaccessible). On neutralise ces valeurs.
    """
    for field in field_names:
        try:
            value = getattr(instance, field, None)
            if isinstance(value, Decimal) and not value.is_finite():
                setattr(instance, field, Decimal('0'))
        except Exception:
            continue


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


class ProductBatchSerializer(serializers.ModelSerializer):
    """Serializer pour les lots de produits"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    is_expired = serializers.BooleanField(read_only=True)
    is_expiring_soon = serializers.BooleanField(read_only=True)

    class Meta:
        model = ProductBatch
        fields = [
            'id', 'product', 'product_name', 'batch_number', 'expiration_date',
            'initial_quantity', 'current_quantity', 'warehouse', 'warehouse_name',
            'warehouse_code', 'supplier_batch_reference', 'description', 'created_at',
            'updated_at', 'is_active', 'notes', 'is_expired', 'is_expiring_soon'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'current_quantity',
            'is_expired', 'is_expiring_soon', 'warehouse_name', 'warehouse_code'
        ]
        extra_kwargs = {
            'warehouse': {'required': False, 'allow_null': True},
            'expiration_date': {'required': False, 'allow_null': True},
            'description': {'required': False, 'allow_blank': True},
        }


class ProductSerializer(ModuleAwareSerializerMixin, serializers.ModelSerializer):
    """Serializer pour les produits"""
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    margin = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    margin_percent = serializers.DecimalField(max_digits=5, decimal_places=2, read_only=True)
    stock_status = serializers.CharField(read_only=True)
    is_low_stock = serializers.BooleanField(read_only=True)
    is_out_of_stock = serializers.BooleanField(read_only=True)
    price_editable = serializers.SerializerMethodField(read_only=True)
    
    # Warehouse info
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    warehouse_code = serializers.CharField(source='warehouse.code', read_only=True)
    warehouse_location = serializers.SerializerMethodField()
    
    # Statistiques
    total_invoices = serializers.SerializerMethodField()
    total_sales_amount = serializers.SerializerMethodField()
    unique_clients_count = serializers.SerializerMethodField()
    last_sale_date = serializers.SerializerMethodField()
    active_contracts_count = serializers.SerializerMethodField()
    batches = ProductBatchSerializer(many=True, read_only=True)
    ai_insights = serializers.SerializerMethodField()
    
    # Hide supplier fields if suppliers module is disabled
    module_dependent_fields = {
        'suppliers': ['supplier', 'supplier_name'],
    }

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'reference', 'description', 'barcode',
            'product_type', 'source_type', 'supplier', 'supplier_name',
            'warehouse', 'warehouse_name', 'warehouse_code', 'warehouse_location',
            'price', 'cost_price', 'price_editable', 'margin', 'margin_percent',
            'stock_quantity', 'low_stock_threshold', 'stock_status',
            'is_low_stock', 'is_out_of_stock', 'is_active',
            'total_invoices', 'total_sales_amount', 'unique_clients_count',
            'last_sale_date', 'active_contracts_count', 'batches',
            'ai_insights', 'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'margin', 'margin_percent',
            'stock_status', 'is_low_stock', 'is_out_of_stock',
            'warehouse_name', 'warehouse_code', 'warehouse_location',
            'total_invoices', 'total_sales_amount', 'unique_clients_count',
            'last_sale_date', 'active_contracts_count', 'ai_insights', 'price_editable'
        ]
        extra_kwargs = {
            'warehouse': {'required': False, 'allow_null': True},
            'stock_quantity': {'required': False},
            'low_stock_threshold': {'required': False},
        }

    def get_ai_insights(self, obj):
        """Génère des insights rapides pour ce produit"""
        insights = []
        
        # Insight de marge
        if obj.cost_price and obj.cost_price > 0 and obj.price > 0:
            margin_pct = (obj.price - obj.cost_price) / obj.price * 100
            if margin_pct < 15:
                insights.append({
                    'type': 'warning',
                    'label': 'Marge Faible',
                    'text': f'Marge faible ({margin_pct:.1f}%). Revoyez le prix.'
                })
            elif margin_pct > 40:
                insights.append({
                    'type': 'success',
                    'label': 'Produit Star',
                    'text': f'Excellente marge ({margin_pct:.1f}%).'
                })
        
        # Insight de stock
        if obj.product_type == 'physical':
            if obj.stock_quantity == 0:
                insights.append({
                    'type': 'error',
                    'label': 'Rupture',
                    'text': 'Stock épuisé.'
                })
            elif obj.is_low_stock:
                insights.append({
                    'type': 'warning',
                    'label': 'Stock Bas',
                    'text': f'Plus que {obj.stock_quantity} unités.'
                })
                
        return insights
    
    def to_representation(self, instance):
        """Surcharger pour gérer price_editable de manière sécurisée"""
        # Neutraliser d'éventuels décimaux corrompus (NaN/Infinity) qui feraient
        # planter la sérialisation de toute la liste de produits.
        _sanitize_decimal_fields(instance, ['price', 'cost_price'])
        representation = super().to_representation(instance)
        # S'assurer que price_editable est toujours présent même si le champ n'existe pas
        if 'price_editable' not in representation:
            representation['price_editable'] = False
        return representation
    
    def get_price_editable(self, obj):
        """Retourne price_editable si le champ existe, sinon False par défaut"""
        try:
            # Vérifier si le champ existe dans le modèle en utilisant getattr avec une valeur par défaut
            # Cela évite toute erreur si le champ n'existe pas encore en DB
            return getattr(obj, 'price_editable', False)
        except Exception:
            # En cas d'erreur quelconque, retourner False
            return False
    
    def validate(self, attrs):
        """Validation stricte des produits selon leur type"""
        product_type = attrs.get('product_type', getattr(self.instance, 'product_type', 'physical'))

        # Services/digital ne peuvent pas avoir de stock
        if product_type in ['service', 'digital']:
            if attrs.get('stock_quantity', 0) != 0:
                raise serializers.ValidationError({
                    'stock_quantity': 'Les services/produits digitaux ne gèrent pas de stock'
                })
            if attrs.get('low_stock_threshold', 0) != 0:
                raise serializers.ValidationError({
                    'low_stock_threshold': 'Les services/produits digitaux ne gèrent pas de stock'
                })
            if attrs.get('warehouse'):
                raise serializers.ValidationError({
                    'warehouse': 'Pas de warehouse pour services/digitaux'
                })

        # Les produits physiques peuvent avoir un warehouse optionnel au niveau produit
        # la gestion se déplace vers les lots (ProductBatch)
        elif product_type == 'physical':
            pass

        return attrs

    def get_warehouse_location(self, obj):
        if obj.warehouse:
            return f"{obj.warehouse.city}, {obj.warehouse.province}"
        return None
        
    def get_total_invoices(self, obj):
        return obj.invoice_items.values('invoice').distinct().count()
        
    def get_total_sales_amount(self, obj):
        from django.db.models import Sum
        total = obj.invoice_items.aggregate(Sum('total_price'))['total_price__sum']
        return float(total) if total else 0
        
    def get_unique_clients_count(self, obj):
        return obj.invoice_items.values('invoice__client').distinct().count()
        
    def get_last_sale_date(self, obj):
        last_item = obj.invoice_items.order_by('-created_at').first()
        return last_item.created_at if last_item else None
        
    def get_active_contracts_count(self, obj):
        return obj.contract_items.filter(contract__status='active').count()


class StockMovementSerializer(serializers.ModelSerializer):
    """Serializer pour les mouvements de stock"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_reference = serializers.CharField(source='product.reference', read_only=True)
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    movement_type_display = serializers.CharField(source='get_movement_type_display', read_only=True)
    reference_type_display = serializers.CharField(source='get_reference_type_display', read_only=True)
    loss_reason_display = serializers.CharField(read_only=True)
    is_entry = serializers.BooleanField(read_only=True)
    is_exit = serializers.BooleanField(read_only=True)
    is_loss = serializers.BooleanField(read_only=True)

    class Meta:
        model = StockMovement
        fields = [
            'id', 'product', 'product_name', 'product_reference',
            'batch', 'batch_number',
            'movement_type', 'movement_type_display',
            'quantity', 'quantity_before', 'quantity_after',
            'reference_type', 'reference_type_display', 'reference_id', 'reference_number',
            'loss_reason', 'loss_reason_display', 'loss_description', 'loss_value',
            'notes', 'created_by', 'created_by_name', 'created_at',
            'is_entry', 'is_exit', 'is_loss'
        ]
        read_only_fields = [
            'id', 'created_at', 'product_name', 'product_reference', 'batch_number',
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
        
    def get_total_paid_amount(self, obj):
        from django.db.models import Sum
        total = obj.invoices.filter(status='paid').aggregate(Sum('total_amount'))['total_amount__sum']
        return float(total) if total else 0
        
    def get_total_outstanding(self, obj):
        from django.db.models import Sum
        total = obj.invoices.filter(status__in=['sent', 'overdue']).aggregate(Sum('total_amount'))['total_amount__sum']
        return float(total) if total else 0
        
    def get_last_invoice_date(self, obj):
        last_invoice = obj.invoices.order_by('-created_at').first()
        return last_invoice.created_at if last_invoice else None


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    """Serializer pour les items de bon de commande"""
    total_price = serializers.DecimalField(max_digits=15, decimal_places=2, read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    # product_reference est optionnel en saisie libre (pas de produit catalogue)
    product_reference = serializers.CharField(required=False, allow_blank=True, default='')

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
        """
        product est optionnel : une description libre suffit pour un BdC fournisseur.
        La normalisation vers le catalogue se fait à l'arrivage.
        Si product_data est fourni (legacy), on tente de créer le produit.
        """
        product = attrs.get('product')
        product_data = attrs.get('product_data')
        description = attrs.get('description', '').strip()

        # Valider qu'au minimum une description est présente
        if not product and not product_data and not description:
            raise serializers.ValidationError({
                'description': "Une description est obligatoire si aucun produit du catalogue n'est sélectionné."
            })

        # Si product_data fourni, tenter de créer ou récupérer le produit
        if product_data:
            from apps.invoicing.models import Product
            required_fields = ['name', 'price']
            missing_fields = [f for f in required_fields if f not in product_data]
            if missing_fields:
                raise serializers.ValidationError({
                    'product_data': f"Champs manquants pour créer un produit: {', '.join(missing_fields)}"
                })
            try:
                product_data.setdefault('product_type', 'physical')
                product_data.setdefault('cost_price', product_data.get('price', 0))
                new_product = Product.objects.create(**product_data)
                attrs['product'] = new_product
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
    # Total des taxes (TVA, ou TPS/TVH + TVQ au Canada) pour l'affichage
    tax_amount = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)

    # Hide supplier fields if suppliers module is disabled
    module_dependent_fields = {
        'suppliers': ['supplier', 'supplier_name', 'supplier_detail'],
    }

    class Meta:
        model = PurchaseOrder
        fields = [
            'id', 'po_number', 'title', 'description', 
            'supplier', 'supplier_name', 'supplier_detail',
            'status', 'priority', 'subtotal', 'tax_gst_hst', 'tax_qst', 'tax_amount',
            'total_amount', 'required_date', 'expected_delivery_date',
            'delivery_address', 'notes', 'ai_insights',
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

        return instance


class InvoiceItemSerializer(serializers.ModelSerializer):
    """Serializer pour les items de facture"""
    product_name = serializers.CharField(source='product.name', read_only=True)
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)

    class Meta:
        model = InvoiceItem
        fields = [
            'id', 'product', 'product_reference', 'product_name', 'batch', 'batch_number', 'description', 'detailed_description', 'quantity',
            'unit_price', 'discount_percent', 'tax_rate', 'total_price'
        ]
        read_only_fields = ['id', 'total_price', 'product_name', 'batch_number']

    def validate_tax_rate(self, value):
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError("Le taux de TVA doit être compris entre 0 et 100.")
        return value
    
    def validate(self, attrs):
        """Valider la disponibilité du stock pour les produits physiques"""
        product = attrs.get('product')
        batch = attrs.get('batch')
        quantity = attrs.get('quantity', 1)
        
        # Vérifier le stock uniquement si un produit est lié
        if product and product.product_type == 'physical':
            # Si c'est une modification, prendre en compte la quantité précédente
            if self.instance:
                previous_quantity = self.instance.quantity
                stock_needed = quantity - previous_quantity
            else:
                stock_needed = quantity
            
            # Vérifier si le stock est suffisant (au niveau du lot ou du produit)
            if stock_needed > 0:
                if batch:
                    if batch.current_quantity < stock_needed:
                        raise serializers.ValidationError({
                            'quantity': f"Stock insuffisant dans le lot {batch.batch_number}. Disponible: {batch.current_quantity}, Demandé: {stock_needed}"
                        })
                else:
                    if product.stock_quantity < stock_needed:
                        raise serializers.ValidationError({
                            'quantity': f"Stock insuffisant. Disponible: {product.stock_quantity}, Demandé: {stock_needed}"
                        })
        
        return attrs


class CreditNoteSerializer(serializers.ModelSerializer):
    """Serializer pour les avoirs (notes de crédit)"""
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)

    class Meta:
        from apps.invoicing.models import CreditNote
        model = CreditNote
        fields = [
            'id', 'credit_note_number', 'invoice', 'amount', 'reason',
            'status', 'created_by', 'created_by_name', 'created_at',
        ]
        read_only_fields = [
            'id', 'credit_note_number', 'invoice', 'status',
            'created_by', 'created_by_name', 'created_at',
        ]


class PaymentSerializer(serializers.ModelSerializer):
    """Serializer pour les paiements de factures"""
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    balance_after = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        from apps.invoicing.models import Payment
        model = Payment
        fields = [
            'id', 'invoice', 'amount', 'payment_date', 'payment_method',
            'reference_number', 'notes', 'created_by', 'created_by_name',
            'balance_after', 'can_delete', 'created_at',
        ]
        read_only_fields = ['id', 'created_at', 'created_by', 'created_by_name', 'balance_after', 'can_delete']

    def get_can_delete(self, obj):
        from django.utils import timezone
        from datetime import timedelta
        return (timezone.now() - obj.created_at) <= timedelta(minutes=30)

    def get_balance_after(self, obj):
        """Solde restant après ce paiement (calculé à la volée)"""
        from decimal import Decimal
        invoice = obj.invoice
        # Paiements jusqu'à et incluant celui-ci, triés par date
        payments = invoice.payments.filter(
            payment_date__lte=obj.payment_date,
            created_at__lte=obj.created_at,
        )
        total_paid = sum(Decimal(str(p.amount)) for p in payments)
        return float(max(Decimal(str(invoice.total_amount)) - total_paid, Decimal('0')))

    def validate_amount(self, value):
        from decimal import Decimal
        if value <= 0:
            raise serializers.ValidationError("Le montant doit être supérieur à 0.")
        return value

    def validate(self, attrs):
        invoice = attrs.get('invoice') or (self.instance.invoice if self.instance else None)
        amount = attrs.get('amount', self.instance.amount if self.instance else None)
        if invoice and amount:
            from decimal import Decimal
            balance = invoice.get_balance_due()
            if self.instance:
                balance += Decimal(str(self.instance.amount))
            if Decimal(str(amount)) > balance + Decimal('0.01'):
                raise serializers.ValidationError({
                    'amount': f"Montant ({amount}) supérieur au solde dû ({balance:.2f})."
                })
        return attrs


class InvoiceSerializer(ModuleAwareSerializerMixin, serializers.ModelSerializer):
    """Serializer pour les factures"""
    items = InvoiceItemSerializer(many=True, required=False)
    
    # Nested serializers pour read (affichage complet)
    client_detail = ClientSerializer(source='client', read_only=True)
    created_by_detail = UserSerializer(source='created_by', read_only=True)
    
    # Champs simples pour rétrocompatibilité
    client_name = serializers.CharField(source='client.name', read_only=True)
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    purchase_order_number = serializers.CharField(source='purchase_order.po_number', read_only=True, required=False)
    discount_amount = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)

    # Hide fields for disabled modules
    module_dependent_fields = {
        'purchase-orders': ['purchase_order', 'purchase_order_number'],
        'clients': ['client', 'client_name', 'client_detail'],
    }

    class Meta:
        model = Invoice
        fields = [
            'id', 'invoice_number', 'title', 'description',
            'client', 'client_name', 'client_detail',
            'contract',
            'status', 'currency', 'subtotal', 'tax_amount',
            'discount_type', 'discount_value', 'discount_amount',
            'total_amount', 'due_date', 'payment_method',
            'billing_address', 'payment_terms',
            'purchase_order', 'purchase_order_number',
            'created_by', 'created_by_name', 'created_by_detail',
            'created_at', 'updated_at', 'items'
        ]
        read_only_fields = [
            'id', 'invoice_number', 'subtotal', 'total_amount',
            'discount_amount',
            'created_at', 'updated_at', 'created_by',
            'purchase_order_number', 'client_name', 'created_by_name',
            'client_detail', 'created_by_detail'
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

    def validate_description(self, value):
        """Description en texte enrichi : on ne garde que la mise en forme sûre."""
        from apps.invoicing.richtext import sanitize_html, looks_like_html
        return sanitize_html(value) if looks_like_html(value) else (value or '')

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        validated_data['created_by'] = self.context['request'].user

        # Initialiser les totaux à 0 (seront recalculés après)
        validated_data.setdefault('subtotal', 0)
        validated_data.setdefault('total_amount', 0)

        # Petite entreprise exonérée (Kleinunternehmer § 19 UStG, franchise en base) : jamais de TVA
        if self._org_vat_exempt():
            validated_data['tax_amount'] = Decimal('0')
            for item_data in items_data:
                item_data['tax_rate'] = Decimal('0')

        # Créer la facture
        invoice = Invoice.objects.create(**validated_data)

        # Créer les items
        for item_data in items_data:
            InvoiceItem.objects.create(invoice=invoice, **item_data)

        # Recalculer les totaux
        invoice.recalculate_totals()

        return invoice

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)

        # Petite entreprise exonérée : jamais de TVA (montant et taux des lignes forcés à 0).
        # Uniquement quand les montants sont modifiés : un simple changement de statut ne touche
        # pas une facture émise avant le passage au régime des petites entreprises.
        if (items_data is not None or 'tax_amount' in validated_data) and self._org_vat_exempt():
            validated_data['tax_amount'] = Decimal('0')
            for item_data in items_data or []:
                item_data['tax_rate'] = Decimal('0')

        # Mettre à jour la facture
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # Mettre à jour les items si fournis
        if items_data is not None:
            # Supprimer les anciens items
            instance.items.all().delete()

            # Créer les nouveaux items
            for item_data in items_data:
                InvoiceItem.objects.create(invoice=instance, **item_data)

            # Recalculer les totaux (la TVA est recalculée à partir des taux des lignes)
            instance.recalculate_totals()
        elif 'tax_amount' in validated_data:
            # TVA modifiée sans les lignes : total = sous-total − remise + TVA (sous-total inchangé)
            instance.total_amount = instance.subtotal - instance.discount_amount + instance.tax_amount
            instance.save(update_fields=['total_amount'])

        return instance

    def _org_vat_exempt(self):
        """Vrai si l'organisation de l'utilisateur relève du régime des petites entreprises (pas de TVA)."""
        from apps.invoicing.vat import is_small_business_exempt
        from apps.core.models import OrganizationSettings
        request = self.context.get('request')
        org = getattr(getattr(request, 'user', None), 'organization', None)
        if org is None and self.instance is not None:
            org = self.instance.organization
        if org is None:
            return False
        return is_small_business_exempt(OrganizationSettings.objects.filter(organization=org).first())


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
        read_only_fields = ['id', 'organization', 'slug', 'created_at', 'updated_at']

    def get_children_count(self, obj):
        return obj.children.count()

    def create(self, validated_data):
        from django.utils.text import slugify
        import uuid
        name = validated_data.get('name', '')
        base_slug = slugify(name)
        slug = base_slug
        # Garantir l'unicité du slug
        counter = 1
        while ProductCategory.objects.filter(slug=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1
        validated_data['slug'] = slug
        return super().create(validated_data)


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
        read_only_fields = ['id', 'organization', 'created_at', 'updated_at']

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