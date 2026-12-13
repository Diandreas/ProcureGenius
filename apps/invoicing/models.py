from django.db import models
from django.utils.translation import gettext_lazy as _
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.core.validators import MinValueValidator
from django.core.exceptions import ValidationError
import uuid
import qrcode
from io import BytesIO
from django.core.files.base import ContentFile
import base64

User = get_user_model()


class ProductCategory(models.Model):
    """Catégorie de produits"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='product_categories',
        null=True,
        blank=True,
        verbose_name=_("Organisation")
    )
    name = models.CharField(max_length=100, verbose_name=_("Nom"))
    slug = models.SlugField(max_length=100, unique=True, verbose_name=_("Slug"))
    description = models.TextField(blank=True, verbose_name=_("Description"))
    parent = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='children',
        verbose_name=_("Catégorie parente")
    )
    is_active = models.BooleanField(default=True, verbose_name=_("Actif"))
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Catégorie de produit")
        verbose_name_plural = _("Catégories de produits")
        ordering = ['name']
        unique_together = [['organization', 'slug']]

    def __str__(self):
        return self.name


class Warehouse(models.Model):
    """Entrepôt pour la gestion multi-warehouse"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='warehouses',
        null=True,
        blank=True,
        verbose_name=_("Organisation")
    )
    name = models.CharField(max_length=200, verbose_name=_("Nom"))
    code = models.CharField(max_length=50, unique=True, verbose_name=_("Code"))
    address = models.TextField(blank=True, verbose_name=_("Adresse"))
    city = models.CharField(max_length=100, blank=True, verbose_name=_("Ville"))
    province = models.CharField(max_length=100, blank=True, verbose_name=_("Province"))
    postal_code = models.CharField(max_length=20, blank=True, verbose_name=_("Code postal"))
    country = models.CharField(max_length=100, blank=True, default='', verbose_name=_("Pays"))
    is_active = models.BooleanField(default=True, verbose_name=_("Actif"))
    is_default = models.BooleanField(default=False, verbose_name=_("Entrepôt par défaut"))
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Entrepôt")
        verbose_name_plural = _("Entrepôts")
        ordering = ['name']
        unique_together = [['organization', 'code']]

    def __str__(self):
        return f"{self.name} ({self.code})"


class Product(models.Model):
    """Produit ou service facturable"""
    PRODUCT_TYPES = [
        ('physical', 'Produit physique'),
        ('service', 'Service'),
        ('digital', 'Produit numérique'),
    ]

    SOURCE_TYPES = [
        ('purchased', 'Acheté (fournisseur)'),
        ('manufactured', 'Fabriqué (maison)'),
        ('resale', 'Revente'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='products',
        null=True,
        blank=True,
        verbose_name=_("Organisation")
    )
    name = models.CharField(max_length=200, verbose_name="Nom")
    description = models.TextField(blank=True, verbose_name="Description")
    reference = models.CharField(max_length=50, unique=True, blank=True, verbose_name="Référence")
    # unique par organisation (contrainte en Meta) : deux boutiques peuvent vendre le même article EAN
    barcode = models.CharField(max_length=50, blank=True, null=True, db_index=True, verbose_name="Code-barres")

    product_type = models.CharField(max_length=20, choices=PRODUCT_TYPES, default='physical', verbose_name="Type")
    source_type = models.CharField(max_length=20, choices=SOURCE_TYPES, default='purchased', verbose_name="Source")
    category = models.ForeignKey(
        ProductCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='products',
        verbose_name=_("Catégorie")
    )
    supplier = models.ForeignKey('suppliers.Supplier', on_delete=models.SET_NULL, null=True, blank=True, related_name='products', verbose_name="Fournisseur")
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='products',
        verbose_name=_("Entrepôt principal")
    )

    # Prix
    price = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="Prix de vente")
    cost_price = models.DecimalField(max_digits=10, decimal_places=2, default=0, verbose_name="Prix d'achat")
    price_editable = models.BooleanField(
        default=False,
        verbose_name="Prix modifiable",
        help_text="Si activé, le prix peut être modifié lors de la création de facture"
    )
    
    # Stock (pour produits physiques)
    stock_quantity = models.IntegerField(default=0, verbose_name="Quantité en stock")
    low_stock_threshold = models.IntegerField(default=5, verbose_name="Seuil de stock bas")
    
    # Métadonnées
    is_active = models.BooleanField(default=True, verbose_name="Actif")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        verbose_name = "Produit"
        verbose_name_plural = "Produits"
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(fields=['organization', 'barcode'], condition=models.Q(barcode__isnull=False),
                                    name='product_barcode_unique_per_org'),
        ]
    
    def __str__(self):
        return self.name

    def clean(self):
        """Validation du produit selon son type"""
        super().clean()

        # Les services et produits digitaux ne doivent pas avoir de gestion de stock
        if self.product_type in ['service', 'digital']:
            self.stock_quantity = 0
            self.low_stock_threshold = 0
            self.warehouse = None
            # Les services sont toujours à prix libre (devis)
            self.price_editable = True

    def save(self, *args, **kwargs):
        # Convertir les chaînes vides en None pour éviter les erreurs d'unicité (barcode, reference)
        if self.barcode == '':
            self.barcode = None
        if self.reference == '':
            self.reference = None

        # Normaliser les champs liés au type AVANT toute génération/validation
        # (les services/digitaux ne gèrent pas de stock)
        if self.product_type in ['service', 'digital']:
            self.stock_quantity = 0
            self.low_stock_threshold = 0
            self.warehouse = None
            self.price_editable = True

        if not self.reference:
            self.reference = self._generate_unique_reference()

        super().save(*args, **kwargs)

    def _generate_unique_reference(self):
        """Génère une référence unique en évitant les collisions.

        `reference` est unique globalement : on incrémente jusqu'à trouver
        une valeur libre plutôt que de se baser sur le dernier numéro
        (qui peut entrer en collision en concurrence ou multi-organisation).
        """
        if self.product_type == 'physical':
            prefix = 'PRD'
        elif self.product_type == 'digital':
            prefix = 'DIG'
        else:
            prefix = 'SVC'

        # Point de départ : dernier numéro connu pour ce préfixe
        last_product = Product.objects.filter(
            reference__startswith=prefix
        ).order_by('-reference').first()
        next_number = 1
        if last_product and last_product.reference:
            try:
                next_number = int(last_product.reference[len(prefix):]) + 1
            except (ValueError, TypeError):
                next_number = 1

        # Avancer jusqu'à une référence réellement libre
        candidate = f"{prefix}{next_number:04d}"
        while Product.objects.filter(reference=candidate).exists():
            next_number += 1
            candidate = f"{prefix}{next_number:04d}"
        return candidate
    
    @property
    def is_low_stock(self):
        """Vérifie si le stock est bas"""
        return self.product_type == 'physical' and self.stock_quantity <= self.low_stock_threshold
    
    @property
    def is_out_of_stock(self):
        """Vérifie si le produit est en rupture"""
        return self.product_type == 'physical' and self.stock_quantity == 0
    
    @property
    def stock_status(self):
        """Retourne le statut du stock"""
        if self.product_type != 'physical':
            return 'unlimited'
        elif self.is_out_of_stock:
            return 'out'
        elif self.is_low_stock:
            return 'low'
        else:
            return 'good'

    @property
    def margin(self):
        """Calcule la marge bénéficiaire"""
        if self.cost_price > 0:
            return self.price - self.cost_price
        return 0

    @property
    def margin_percent(self):
        """Calcule le pourcentage de marge"""
        if self.cost_price > 0:
            return ((self.price - self.cost_price) / self.cost_price) * 100
        return 0

    def format_price(self):
        """Formate le prix selon la devise de l'organisation."""
        from apps.core.countries import org_currency
        from apps.core.currencies import format_currency
        return format_currency(self.price, org_currency(self.organization if self.organization_id else None))

    def sync_stock_from_batches(self):
        """Recalcule stock_quantity comme somme des lots actifs."""
        total = self.batches.filter(is_active=True).aggregate(
            total=models.Sum('current_quantity')
        )['total'] or 0
        self.stock_quantity = total
        self.save(update_fields=['stock_quantity'])

    def adjust_stock(self, quantity, movement_type, reference_type=None, reference_id=None, notes="", user=None, batch=None):
        """
        Ajuste le stock et crée un mouvement.
        Si un lot est fourni, la quantité est portée sur le lot et stock_quantity
        est recalculé depuis la somme des lots. Sinon, on ajuste directement
        stock_quantity (cas sans lot).
        """
        if self.product_type != 'physical':
            return None

        old_quantity = self.stock_quantity

        if batch:
            batch.current_quantity += quantity
            batch.save(update_fields=['current_quantity'])
            # Recalculer depuis les lots pour garder la cohérence
            self.sync_stock_from_batches()
        else:
            self.stock_quantity += quantity
            self.save(update_fields=['stock_quantity'])

        # Créer le mouvement
        movement = StockMovement.objects.create(
            product=self,
            batch=batch,
            movement_type=movement_type,
            quantity=quantity,
            quantity_before=old_quantity,
            quantity_after=self.stock_quantity,
            reference_type=reference_type,
            reference_id=reference_id,
            notes=notes,
            created_by=user
        )

        # Vérifier et envoyer alertes si nécessaire
        from .stock_alerts import check_stock_after_movement
        check_stock_after_movement(self)

        return movement


class ProductBatch(models.Model):
    """Lot de produit avec date de péremption"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='batches', verbose_name="Produit")
    batch_number = models.CharField(max_length=100, verbose_name="Numéro de lot")
    expiration_date = models.DateField(null=True, blank=True, verbose_name="Date de péremption")
    initial_quantity = models.IntegerField(default=0, verbose_name="Quantité initiale")
    current_quantity = models.IntegerField(default=0, verbose_name="Quantité actuelle")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.SET_NULL, null=True, blank=True, related_name='batches', verbose_name="Entrepôt")
    supplier_batch_reference = models.CharField(max_length=100, blank=True, verbose_name="Référence lot fournisseur")
    description = models.TextField(blank=True, verbose_name="Description du lot")

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Date de création")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Date de modification")
    is_active = models.BooleanField(default=True, verbose_name="Actif")
    notes = models.TextField(blank=True, verbose_name="Notes")

    class Meta:
        verbose_name = "Lot de produit"
        verbose_name_plural = "Lots de produits"
        ordering = ['expiration_date', 'created_at']
        unique_together = [['product', 'batch_number']]

    def __str__(self):
        return f"{self.product.name} - Lot {self.batch_number}"

    @property
    def is_expired(self):
        """Vérifie si le lot est périmé"""
        from django.utils import timezone
        if not self.expiration_date:
            return False
        return self.expiration_date < timezone.now().date()
        
    @property
    def is_expiring_soon(self):
        """Vérifie si le lot expire dans moins de 30 jours"""
        from django.utils import timezone
        from datetime import timedelta
        if not self.expiration_date:
            return False
        today = timezone.now().date()
        return today <= self.expiration_date <= today + timedelta(days=30)


class StockMovement(models.Model):
    """Historique des mouvements de stock"""
    MOVEMENT_TYPES = [
        ('reception', 'Réception (Bon de commande)'),
        ('sale', 'Vente (Facture)'),
        ('adjustment', 'Ajustement manuel'),
        ('return', 'Retour'),
        ('loss', 'Perte/Casse/Vol'),
        ('initial', 'Stock initial'),
    ]

    REFERENCE_TYPES = [
        ('purchase_order', 'Bon de commande'),
        ('invoice', 'Facture'),
        ('manual', 'Manuel'),
        ('loss_report', 'Rapport de perte'),
    ]

    LOSS_REASONS = [
        ('damaged', 'Produit endommagé'),
        ('expired', 'Produit périmé'),
        ('stolen', 'Vol'),
        ('lost', 'Perte/Égarement'),
        ('quality_issue', 'Problème de qualité'),
        ('other', 'Autre raison'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='stock_movements', verbose_name="Produit")
    batch = models.ForeignKey(ProductBatch, on_delete=models.SET_NULL, null=True, blank=True, related_name='movements', verbose_name="Lot")

    # Détails du mouvement
    movement_type = models.CharField(max_length=20, choices=MOVEMENT_TYPES, verbose_name="Type de mouvement")
    quantity = models.IntegerField(verbose_name="Quantité")  # Positif = entrée, Négatif = sortie
    quantity_before = models.IntegerField(verbose_name="Quantité avant")
    quantity_after = models.IntegerField(verbose_name="Quantité après")

    # Référence (PO, Facture, etc.)
    reference_type = models.CharField(max_length=20, choices=REFERENCE_TYPES, blank=True, null=True, verbose_name="Type de référence")
    reference_id = models.UUIDField(blank=True, null=True, verbose_name="ID de référence")
    reference_number = models.CharField(max_length=100, blank=True, verbose_name="Numéro de référence")

    # Détails sur les pertes (si movement_type='loss')
    loss_reason = models.CharField(max_length=20, choices=LOSS_REASONS, blank=True, null=True, verbose_name="Raison de la perte")
    loss_description = models.TextField(blank=True, verbose_name="Description détaillée de la perte")
    loss_value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, verbose_name="Valeur de la perte")

    # Informations supplémentaires
    notes = models.TextField(blank=True, verbose_name="Notes")
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Créé par")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Date")

    class Meta:
        verbose_name = "Mouvement de stock"
        verbose_name_plural = "Mouvements de stock"
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['product', '-created_at']),
            models.Index(fields=['reference_type', 'reference_id']),
        ]

    def __str__(self):
        direction = "+" if self.quantity > 0 else ""
        return f"{self.product.name} - {direction}{self.quantity} ({self.get_movement_type_display()})"

    @property
    def is_entry(self):
        """Vérifie si c'est une entrée de stock"""
        return self.quantity > 0

    @property
    def is_exit(self):
        """Vérifie si c'est une sortie de stock"""
        return self.quantity < 0

    @property
    def is_loss(self):
        """Vérifie si c'est une perte"""
        return self.movement_type == 'loss'

    @property
    def loss_reason_display(self):
        """Retourne le libellé de la raison de perte"""
        if self.loss_reason:
            return dict(self.LOSS_REASONS).get(self.loss_reason, '')
        return ''


class Invoice(models.Model):
    """Facture"""
    STATUS_CHOICES = [
        ('quote', _('Devis')),
        ('draft', _('Brouillon')),
        ('sent', _('Envoyée')),
        ('pending', _('En attente')),
        ('paid', _('Payée')),
        ('overdue', _('En retard')),
        ('cancelled', _('Annulée')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Unique PAR ORGANISATION (pas globalement, cf. Meta.unique_together) :
    # la séquence est désormais scopée par organisation, deux organisations
    # peuvent légitimement générer le même numéro sous le nouveau schéma.
    invoice_number = models.CharField(max_length=50, verbose_name=_("Numéro de facture"))
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft', verbose_name=_("Statut"))
    
    # Informations générales
    title = models.CharField(max_length=200, blank=True, default='', verbose_name=_("Titre"))
    description = models.TextField(blank=True, verbose_name=_("Description"))
    
    # Dates
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Date de création"))
    updated_at = models.DateTimeField(auto_now=True, verbose_name=_("Date de modification"))
    due_date = models.DateField(null=True, blank=True, verbose_name=_("Date d'échéance"))
    
    # Montants (simplifiés)
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Sous-total"))
    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0, verbose_name=_("Montant des taxes"))
    total_amount = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Montant total"))

    # Remise globale appliquée sur l'ensemble de la facture (en plus des
    # remises éventuelles par ligne). Peut être un pourcentage du sous-total
    # ou un montant fixe.
    DISCOUNT_TYPE_CHOICES = [
        ('percent', _('Pourcentage (%)')),
        ('amount', _('Montant fixe')),
    ]
    discount_type = models.CharField(
        max_length=10,
        choices=DISCOUNT_TYPE_CHOICES,
        default='percent',
        verbose_name=_("Type de remise"),
    )
    discount_value = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=0,
        verbose_name=_("Valeur de la remise"),
    )
    
    # Relations et informations supplémentaires
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name='created_invoices', verbose_name=_("Créé par"))
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='invoices',
        null=True,
        blank=True,
        verbose_name=_("Organisation")
    )
    client = models.ForeignKey('accounts.Client', on_delete=models.CASCADE, related_name='invoices', null=True, blank=True, verbose_name=_("Client"))
    contract = models.ForeignKey('contracts.Contract', on_delete=models.SET_NULL, null=True, blank=True, related_name='invoices', verbose_name=_("Contrat associé"))
    purchase_order = models.ForeignKey('purchase_orders.PurchaseOrder', on_delete=models.SET_NULL, related_name='invoices', null=True, blank=True, verbose_name=_("Bon de commande associé"))

    # Informations de facturation
    billing_address = models.TextField(blank=True, verbose_name=_("Adresse de facturation"))
    payment_terms = models.CharField(max_length=100, default="Net 30", verbose_name=_("Conditions de paiement"))
    payment_method = models.CharField(max_length=50, blank=True, verbose_name=_("Mode de paiement"))
    # Vide = devise de l'organisation, appliquée à la création (save)
    currency = models.CharField(max_length=3, blank=True, default='', verbose_name=_("Devise"))

    # Champs Devis
    valid_until = models.DateField(null=True, blank=True, verbose_name=_("Devis valable jusqu'au"))
    quote_terms = models.TextField(blank=True, verbose_name=_("Conditions du devis"))
    quote_discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0, verbose_name=_("Remise devis (%)"))
    converted_from_quote = models.BooleanField(default=False, verbose_name=_("Converti depuis un devis"))
    quote_accepted_at = models.DateTimeField(null=True, blank=True, verbose_name=_("Date d'acceptation du devis"))

    # Relance automatique
    last_reminder_sent_at = models.DateTimeField(null=True, blank=True, verbose_name=_("Dernière relance envoyée"))
    reminder_count = models.PositiveIntegerField(default=0, verbose_name=_("Nombre de relances envoyées"))
    next_reminder_date = models.DateField(null=True, blank=True, verbose_name=_("Prochaine relance prévue"))
    reminders_disabled = models.BooleanField(
        default=False,
        verbose_name=_("Relances automatiques désactivées pour cette facture")
    )

    class Meta:
        verbose_name = _("Facture")
        verbose_name_plural = _("Factures")
        ordering = ['-created_at']
        # Passage d'une unicité globale à une unicité PAR ORGANISATION
        # (numérotation désormais scopée par organisation) : migration sûre
        # rétroactivement, une contrainte globale unique implique trivialement
        # l'unicité par organisation pour les données déjà existantes.
        unique_together = [['organization', 'invoice_number']]

    def __str__(self):
        return f"{self.invoice_number} - {self.title}"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._old_status = self.status

    def save(self, *args, **kwargs):
        # Auto-populate organization : essaie le client, puis se rabat sur
        # l'organisation du créateur (created_by). Champ CRITIQUE : utilisé
        # par l'isolation multi-tenant, les relances automatiques, les avoirs
        # et la numérotation légale — une facture sans organization devient
        # invisible à toutes ces fonctionnalités. Découvert en prod : 134/147
        # factures historiques avaient organization=NULL (client sans org
        # renseignée) alors que created_by.organization était disponible.
        if not self.organization:
            if self.client and self.client.organization_id:
                self.organization = self.client.organization
            elif self.created_by_id:
                self.organization = self.created_by.organization

        if not self.currency:
            from apps.core.countries import org_currency
            self.currency = org_currency(self.organization)

        if not self.invoice_number:
            self.invoice_number = self.generate_invoice_number()

        is_new = self.pk is None
        super().save(*args, **kwargs)

        # Gestion des stocks (Batch/Lots) — les devis (quote) n'affectent jamais le stock
        if not is_new and self._old_status != self.status:
            # Brouillon -> Envoyée/Payée/En retard
            if self._old_status == 'draft' and self.status in ['sent', 'paid', 'overdue']:
                self._deduct_stock()

            # Envoyée/Payée -> Annulée/Brouillon
            elif self._old_status in ['sent', 'paid', 'overdue'] and self.status in ['cancelled', 'draft']:
                self._restore_stock()

        self._old_status = self.status

    def _deduct_stock(self):
        """Déduit le stock pour les articles liés à des produits physiques"""
        for item in self.items.all():
            if item.product and item.product.product_type == 'physical':
                item.product.adjust_stock(
                    quantity=-item.quantity,
                    movement_type='sale',
                    reference_type='invoice',
                    reference_id=self.id,
                    notes=f"Facture validée {self.invoice_number}",
                    user=self.created_by,
                    batch=item.batch
                )

    def _restore_stock(self):
        """Restaure le stock pour une facture annulée/brouillon"""
        for item in self.items.all():
            if item.product and item.product.product_type == 'physical':
                item.product.adjust_stock(
                    quantity=item.quantity,
                    movement_type='return',
                    reference_type='invoice',
                    reference_id=self.id,
                    notes=f"Facture annulée/révoquée {self.invoice_number}",
                    user=self.created_by,
                    batch=item.batch
                )

    def clean(self):
        """Validation de la facture"""
        from django.core.exceptions import ValidationError
        
        # Vérifier qu'une facture envoyée a au moins un élément
        if self.status in ['sent', 'paid'] and self.pk:
            if not self.has_items():
                raise ValidationError(
                    "Une facture doit avoir au moins un élément avant d'être envoyée."
                )
        
        # Vérifier que les montants sont cohérents
        if self.total_amount < 0:
            raise ValidationError("Le montant total ne peut pas être négatif.")
        
        # Vérifier la date d'échéance
        if self.due_date and hasattr(self, 'created_at') and self.created_at:
            if self.due_date < self.created_at.date():
                raise ValidationError("La date d'échéance ne peut pas être antérieure à la date de création.")
    
    @property
    def discount_amount(self):
        """Montant de la remise globale, calculé à partir du sous-total.

        - type 'percent' : pourcentage du sous-total
        - type 'amount'  : montant fixe (plafonné au sous-total)
        """
        from decimal import Decimal
        subtotal = self.subtotal or Decimal('0')
        value = self.discount_value or Decimal('0')
        if value <= 0 or subtotal <= 0:
            return Decimal('0')
        if self.discount_type == 'percent':
            amount = subtotal * (value / Decimal('100'))
        else:
            amount = value
        # Une remise ne peut pas dépasser le sous-total.
        return min(amount, subtotal)

    def recalculate_totals(self):
        """Recalcule les totaux basés sur les items et la remise globale.

        Le sous-total reflète les lignes (remises par ligne incluses). La remise
        globale réduit ensuite la base, puis les taxes sont ajoutées.

        TVA : si au moins une ligne porte un taux (TVA par ligne, ex. 19 % et 7 %
        en Allemagne), la TVA est recalculée à partir des lignes (cf. apps/invoicing/vat.py).
        Sinon (factures historiques, taux global) le montant fourni par l'appelant est conservé.
        """
        from decimal import Decimal
        from .vat import has_line_rates, compute_tax_amount
        items = list(self.items.all())
        self.subtotal = sum((item.total_price for item in items), Decimal('0'))
        fields = ['subtotal', 'total_amount']
        if has_line_rates(items):
            self.tax_amount = compute_tax_amount(items, self.subtotal, self.discount_amount)
            fields.append('tax_amount')
        self.total_amount = self.subtotal - self.discount_amount + (self.tax_amount or Decimal('0'))
        self.save(update_fields=fields)

    def adopt_legacy_rate_on_lines(self, exclude_pk=None):
        """Facture historique (TVA globale, lignes sans taux) qui reçoit une ligne avec un taux :
        on reporte d'abord le taux effectif sur les lignes existantes, sinon le recalcul à partir
        des lignes ferait disparaître la TVA déjà facturée."""
        from .vat import has_line_rates, derive_legacy_rate
        others = self.items.all()
        if exclude_pk is not None:
            others = others.exclude(pk=exclude_pk)
        others = list(others)
        if not others or has_line_rates(others):
            return
        rate = derive_legacy_rate(self.tax_amount, self.subtotal, self.discount_amount)
        if rate is not None:
            self.items.filter(pk__in=[i.pk for i in others]).update(tax_rate=rate)

    def generate_qr_code(self):
        """Génère un QR code pour la facture"""
        client_name = self.client.name if self.client else "Client non spécifié"
        qr_data = f"FACTURE-{self.invoice_number}-{self.total_amount}{self.currency}-{client_name}"
        qr = qrcode.QRCode(version=1, box_size=10, border=5)
        qr.add_data(qr_data)
        qr.make(fit=True)

        img = qr.make_image(fill_color="black", back_color="white")
        buffer = BytesIO()
        img.save(buffer, format='PNG')

        return base64.b64encode(buffer.getvalue()).decode()

    def generate_invoice_number(self):
        """Génère un numéro de facture ou devis unique.

        Séquentiel PAR ORGANISATION, SANS rupture ni remise à zéro mensuelle
        (continu sur l'année civile) : conforme à l'exigence légale
        (France/OHADA) de numérotation continue et sans trou par entité et
        par exercice. L'ancien schéma (FAC{année}{mois}{séq:4}) était une
        séquence GLOBALE partagée entre toutes les organisations et remise à
        zéro chaque mois — non conforme.

        Ne s'applique QU'AUX NOUVELLES factures : les numéros déjà attribués
        restent inchangés (enregistrements historiques immuables — un numéro
        déjà émis/envoyé à un client ne doit jamais être modifié). Le nouveau
        format (tirets, séquence sur 5 chiffres) est volontairement distinct
        visuellement de l'ancien, ce qui rend la transition auditable.
        """
        from datetime import datetime
        year = datetime.now().year
        prefix = "DEV" if self.status == 'quote' else "FAC"

        # self.created_by_id (colonne brute) plutôt que self.created_by : ce
        # dernier lève RelatedObjectDoesNotExist s'il est accédé sans requête
        # possible (FK non-nullable jamais renseignée), au lieu de simplement
        # renvoyer None comme on l'attendrait d'un attribut optionnel.
        organization = self.organization or (
            self.created_by.organization if self.created_by_id else None
        )

        # Devis appelés « Facture proforma » dans les Paramètres : numéros PRO-AAAA-xxxxx
        if self.status == 'quote' and organization:
            try:
                from apps.invoicing.richtext import get_quote_label
                if get_quote_label(organization) == 'proforma':
                    prefix = "PRO"
            except Exception:
                pass

        if organization:
            number_prefix = f"{prefix}-{year}-"
            last_doc = Invoice.objects.filter(
                organization=organization,
                invoice_number__startswith=number_prefix,
            ).order_by('-invoice_number').first()

            if last_doc:
                try:
                    next_number = int(last_doc.invoice_number[len(number_prefix):]) + 1
                except ValueError:
                    next_number = 1
            else:
                next_number = 1
            return f"{number_prefix}{next_number:05d}"

        # Repli : organisation indéterminable (ne devrait plus arriver en
        # pratique, `save()` la renseigne juste avant cet appel). Reprend
        # l'ancien schéma global par sécurité, plutôt que de planter.
        month = datetime.now().month
        old_prefix = f"{prefix}{year}{month:02d}"
        last_doc = Invoice.objects.filter(
            invoice_number__startswith=old_prefix
        ).order_by('-invoice_number').first()
        if last_doc:
            try:
                next_number = int(last_doc.invoice_number[-4:]) + 1
            except ValueError:
                next_number = 1
        else:
            next_number = 1
        return f"{old_prefix}{next_number:04d}"

    def convert_quote_to_draft(self):
        """Convertit un devis accepté en facture brouillon"""
        if self.status != 'quote':
            raise ValueError("Seul un devis peut être converti en facture.")
        self.status = 'draft'
        self.converted_from_quote = True
        self.quote_accepted_at = timezone.now()
        # Générer un nouveau numéro de facture (remplace le DEV par FAC)
        self.invoice_number = self.generate_invoice_number()
        self.save()
        return self
    
    def get_balance_due(self):
        """Calcule le solde restant à payer"""
        from decimal import Decimal
        total_payments = sum(Decimal(str(p.amount)) for p in self.payments.all())
        return Decimal(str(self.total_amount)) - total_payments

    def total_credited(self):
        """Somme des avoirs déjà émis sur cette facture (annulés exclus)."""
        from decimal import Decimal
        return sum(
            (cn.amount for cn in self.credit_notes.exclude(status='cancelled')),
            Decimal('0'),
        )

    def issue_credit_note(self, amount=None, reason='', user=None):
        """Émet un avoir (note de crédit) sur cette facture.

        Un avoir est un DOCUMENT légal distinct, numéroté et traçable — à la
        différence d'un simple passage au statut 'cancelled' qui ne laisse
        aucune trace remise au client. Réutilise l'extourne comptable et la
        restauration de stock déjà automatiques (signaux post_save) quand
        l'avoir couvre le solde total restant : on se contente de passer la
        facture en 'cancelled' et le reste suit tout seul.

        Args:
            amount: montant à créditer (défaut : solde restant creditable,
                    c-à-d total_amount - avoirs déjà émis).
            reason: motif (conservé sur l'avoir, apparaît sur le PDF).
            user: utilisateur à l'origine de l'émission.

        Returns:
            CreditNote créé.

        Raises:
            ValueError: statut non éligible, montant invalide ou dépassant
                        le solde creditable restant.
        """
        from decimal import Decimal

        if self.status not in ('sent', 'paid', 'overdue'):
            raise ValueError(
                "Seule une facture envoyée, payée ou en retard peut faire l'objet d'un avoir "
                f"(statut actuel : {self.get_status_display()})."
            )

        remaining = Decimal(str(self.total_amount)) - self.total_credited()
        if amount is None:
            amount = remaining
        else:
            amount = Decimal(str(amount))

        if amount <= 0:
            raise ValueError("Le montant de l'avoir doit être positif.")
        if amount > remaining:
            raise ValueError(
                f"Le montant de l'avoir ({amount}) dépasse le solde creditable restant ({remaining})."
            )

        credit_note = CreditNote.objects.create(
            organization=self.organization,
            invoice=self,
            credit_note_number=CreditNote.generate_number(self.organization),
            amount=amount,
            reason=reason,
            created_by=user,
        )

        # Ce nouvel avoir, combiné aux précédents, couvre-t-il la facture entière ?
        is_full_credit = self.total_credited() >= Decimal(str(self.total_amount))

        if is_full_credit and self.status != 'cancelled':
            # Bascule 'cancelled' -> déclenche automatiquement (signaux
            # existants) l'extourne comptable ET la restauration de stock.
            self.status = 'cancelled'
            self.save(update_fields=['status', 'updated_at'])
        elif not is_full_credit:
            # Avoir partiel : la facture reste active (sent/paid/overdue),
            # mais nécessite sa PROPRE écriture comptable (le signal existant
            # ne se déclenche que sur passage à 'cancelled').
            try:
                from apps.accounting.signals import create_credit_note_entry
                create_credit_note_entry(credit_note, user=user)
            except Exception:
                import logging
                logging.getLogger(__name__).exception(
                    "Échec écriture comptable pour avoir %s", credit_note.credit_note_number
                )

        return credit_note

    def get_payment_status(self):
        """Retourne le statut de paiement: unpaid, partial, paid"""
        from decimal import Decimal
        balance = self.get_balance_due()
        
        if balance <= Decimal('0'):
            return 'paid'
        elif balance < Decimal(str(self.total_amount)):
            return 'partial'
        else:
            return 'unpaid'

    def update_status_from_payments(self):
        """Met à jour le statut selon les paiements reçus"""
        payment_status = self.get_payment_status()
        
        if payment_status == 'paid':
            self.status = 'paid'
        elif payment_status == 'partial':
            # Garder le statut actuel si c'est 'sent' ou 'overdue'
            if self.status in ['draft', 'paid']:
                self.status = 'sent'
        # Ne rien changer si unpaid (garder sent/overdue/draft)
        
        self.save(update_fields=['status'])

    @property
    def is_overdue(self):
        """Vérifie si la facture est en retard"""
        from django.utils import timezone
        if self.status in ['paid', 'cancelled', 'draft']:
            return False
        return self.due_date < timezone.now().date()

    def update_overdue_status(self):
        """
        Met à jour automatiquement le statut en 'overdue' si la date d'échéance est dépassée.
        
        Returns:
            bool: True si le statut a été modifié, False sinon
        """
        from django.utils import timezone

        # Ne pas modifier si déjà payée, annulée, brouillon ou devis (un devis
        # n'est jamais "en retard" au sens facture — il a son propre cycle de
        # vie via `valid_until`/acceptation, cf. convert_quote_to_draft).
        if self.status in ['paid', 'cancelled', 'draft', 'quote']:
            return False

        if not self.due_date:
            return False

        # Vérifier si la date d'échéance est dépassée
        if self.due_date < timezone.now().date():
            if self.status != 'overdue':
                old_status = self.status
                self.status = 'overdue'
                self.save(update_fields=['status', 'updated_at'])
                return True
        elif self.status == 'overdue':
            # Si la facture n'est plus en retard (cas rare, mais possible si la date est modifiée)
            # Remettre en 'sent'
            self.status = 'sent'
            self.save(update_fields=['status', 'updated_at'])
            return True
        
        return False

    @property
    def days_overdue(self):
        """Nombre de jours de retard (0 si pas en retard)"""
        from django.utils import timezone
        if not self.is_overdue:
            return 0
        delta = timezone.now().date() - self.due_date
        return delta.days

    @property
    def days_until_due(self):
        """Nombre de jours avant échéance (négatif si en retard)"""
        from django.utils import timezone
        delta = self.due_date - timezone.now().date()
        return delta.days

    @property
    def items_count(self):
        """Nombre d'éléments dans la facture"""
        return self.items.count()

    @classmethod
    def create_with_items(cls, created_by, title, due_date, items_data, **kwargs):
        """
        Crée une facture avec plusieurs éléments en une seule opération
        
        Args:
            created_by: Utilisateur qui crée la facture
            title: Titre de la facture
            due_date: Date d'échéance
            items_data: Liste de dictionnaires avec les données des éléments
                        [{"service_code": "SVC-001", "description": "...", "quantity": 1, "unit_price": 100.00}, ...]
            **kwargs: Autres champs de la facture
            
        Returns:
            Invoice: La facture créée avec tous ses éléments
        """
        # Créer la facture principale
        invoice = cls.objects.create(
            created_by=created_by,
            title=title,
            due_date=due_date,
            subtotal=0,  # Sera recalculé
            total_amount=0,  # Sera recalculé
            **kwargs
        )
        
        # Ajouter tous les éléments
        for item_data in items_data:
            invoice.add_item(**item_data)
        
        # Recalculer les totaux finaux
        invoice.recalculate_totals()
        
        return invoice

    def clone_with_items(self, created_by=None, **override_fields):
        """
        Clone une facture avec tous ses éléments
        
        Args:
            created_by: Nouvel utilisateur créateur (optionnel)
            **override_fields: Champs à modifier dans la nouvelle facture
            
        Returns:
            Invoice: La nouvelle facture clonée
        """
        # Préparer les données de base
        clone_data = {
            'title': f"Copie de {self.title}",
            'description': self.description,
            'due_date': self.due_date,
            'billing_address': self.billing_address,
            'payment_terms': self.payment_terms,
            'payment_method': self.payment_method,
            'currency': self.currency,
            'client': self.client,
            'purchase_order': self.purchase_order,
            'created_by': created_by or self.created_by,
        }
        
        # Appliquer les surcharges
        clone_data.update(override_fields)
        
        # Préparer les données des éléments
        items_data = []
        for item in self.items.all():
            items_data.append({
                'service_code': item.service_code,
                'product_reference': item.product_reference,
                'description': item.description,
                'detailed_description': item.detailed_description,
                'quantity': item.quantity,
                'unit_price': item.unit_price,
                'unit_of_measure': item.unit_of_measure,
                'discount_percent': item.discount_percent,
                'tax_rate': item.tax_rate,
                'notes': item.notes,
            })
        
        # Créer la facture clonée
        return self.__class__.create_with_items(
            created_by=clone_data.pop('created_by'),
            title=clone_data.pop('title'),
            due_date=clone_data.pop('due_date'),
            items_data=items_data,
            **clone_data
        )

    @property
    def qr_code_data(self):
        """Retourne les données QR code encodées en base64"""
        return self.generate_qr_code()

    def add_item(self, service_code, description, quantity, unit_price, 
                 detailed_description="", unit_of_measure="unité", 
                 discount_percent=0, tax_rate=0, notes=""):
        """Ajoute un nouvel élément à la facture"""
        return InvoiceItem.objects.create(
            invoice=self,
            service_code=service_code,
            description=description,
            detailed_description=detailed_description,
            quantity=quantity,
            unit_price=unit_price,
            unit_of_measure=unit_of_measure,
            discount_percent=discount_percent,
            tax_rate=tax_rate,
            notes=notes
        )

    def remove_item(self, item_id):
        """Supprime un élément de la facture"""
        try:
            item = self.items.get(id=item_id)
            item.delete()
            self.recalculate_totals()
            return True
        except InvoiceItem.DoesNotExist:
            return False

    def clear_items(self):
        """Supprime tous les éléments de la facture"""
        self.items.all().delete()
        self.recalculate_totals()

    def duplicate_items_from(self, other_invoice):
        """Copie tous les éléments d'une autre facture"""
        for item in other_invoice.items.all():
            self.add_item(
                service_code=item.service_code,
                description=item.description,
                quantity=item.quantity,
                unit_price=item.unit_price,
                detailed_description=item.detailed_description,
                unit_of_measure=item.unit_of_measure,
                discount_percent=item.discount_percent,
                tax_rate=item.tax_rate,
                notes=item.notes
            )

    def get_items_count(self):
        """Retourne le nombre d'éléments dans la facture"""
        return self.items.count()

    def get_total_quantity(self):
        """Retourne la quantité totale de tous les éléments"""
        return sum(item.quantity for item in self.items.all())

    def has_items(self):
        """Vérifie si la facture a au moins un élément"""
        return self.items.exists()

    def get_items_by_service(self, service_code):
        """Retourne tous les éléments pour un service donné"""
        return self.items.filter(service_code=service_code)

    def format_amount(self, amount):
        """Formate un montant selon la devise de la facture (FCFA sans décimales, etc.)"""
        from apps.core.currencies import format_currency
        return format_currency(amount, self.currency or 'XAF')
    
    def can_be_edited(self):
        """Vérifie si la facture peut être modifiée"""
        return self.status in ['draft', 'sent']


class InvoiceReminderLog(models.Model):
    """Historique des relances (manuelles ou automatiques) envoyées pour une facture.

    Nommé volontairement différemment de l'ancien `InvoiceReminder` (référencé
    par du code mort et jamais défini dans ce fichier, cf. forms.py) pour
    éviter toute collision avec ce nom.
    """
    TRIGGER_CHOICES = [
        ('auto', _('Automatique')),
        ('manual', _('Manuelle')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(
        Invoice, on_delete=models.CASCADE, related_name='reminder_logs',
        verbose_name=_("Facture")
    )
    organization = models.ForeignKey(
        'accounts.Organization', on_delete=models.CASCADE,
        related_name='invoice_reminder_logs', null=True, blank=True,
        verbose_name=_("Organisation")
    )
    level = models.PositiveSmallIntegerField(verbose_name=_("Niveau de relance (1, 2, 3...)"))
    sent_to = models.EmailField(blank=True, verbose_name=_("Envoyé à"))
    triggered_by = models.CharField(
        max_length=10, choices=TRIGGER_CHOICES, default='auto',
        verbose_name=_("Déclenchée par")
    )
    success = models.BooleanField(default=True, verbose_name=_("Succès"))
    error_message = models.TextField(blank=True, verbose_name=_("Message d'erreur"))
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = _("Relance de facture")
        verbose_name_plural = _("Relances de factures")
        ordering = ['-sent_at']
        indexes = [
            models.Index(fields=['invoice', '-sent_at']),
            models.Index(fields=['organization', '-sent_at']),
        ]

    def __str__(self):
        status = 'OK' if self.success else 'échec'
        return f"Relance N{self.level} - {self.invoice.invoice_number} ({status})"


class CreditNote(models.Model):
    """Avoir (note de crédit) émis sur une facture.

    Document légal distinct de la facture d'origine : numéroté, traçable,
    imprimable, contrairement à un simple passage au statut 'cancelled' qui ne
    laissait auparavant aucune trace remise au client. Émis via
    `Invoice.issue_credit_note()` — voir ce point d'entrée pour la logique
    métier (comptabilité, stock, montants).

    Numérotation SÉQUENTIELLE PAR ORGANISATION (contrairement à la
    numérotation globale historique des factures FAC/DEV) : c'est du code
    neuf, autant le faire correctement dès le départ.
    """
    STATUS_CHOICES = [
        ('issued', _('Émis')),
        ('cancelled', _('Annulé')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # Unique PAR ORGANISATION (pas globalement) : la séquence redémarre à
    # 0001 pour chaque organisation, donc deux organisations peuvent
    # légitimement générer le même numéro "AV-2026-0001".
    credit_note_number = models.CharField(max_length=50, verbose_name=_("Numéro d'avoir"))
    organization = models.ForeignKey(
        'accounts.Organization', on_delete=models.CASCADE,
        related_name='credit_notes', null=True, blank=True,
        verbose_name=_("Organisation")
    )
    invoice = models.ForeignKey(
        Invoice, on_delete=models.PROTECT, related_name='credit_notes',
        verbose_name=_("Facture d'origine")
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Montant crédité"))
    reason = models.TextField(blank=True, verbose_name=_("Motif"))
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='issued', verbose_name=_("Statut"))
    created_by = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name='credit_notes_created',
        null=True, blank=True, verbose_name=_("Émis par")
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = _("Avoir")
        verbose_name_plural = _("Avoirs")
        ordering = ['-created_at']
        unique_together = [['organization', 'credit_note_number']]
        indexes = [
            models.Index(fields=['invoice', '-created_at']),
            models.Index(fields=['organization', '-created_at']),
        ]

    def __str__(self):
        return f"{self.credit_note_number} — {self.invoice.invoice_number} ({self.amount})"

    @classmethod
    def generate_number(cls, organization):
        """AV-{année}-{séquence sur 4 chiffres}, séquentiel PAR ORGANISATION."""
        from datetime import datetime
        year = datetime.now().year
        prefix = f"AV-{year}-"

        last = (
            cls.objects.filter(organization=organization, credit_note_number__startswith=prefix)
            .order_by('-credit_note_number')
            .first()
        )
        if last:
            try:
                next_number = int(last.credit_note_number[len(prefix):]) + 1
            except ValueError:
                next_number = 1
        else:
            next_number = 1
        return f"{prefix}{next_number:04d}"


class InvoiceItem(models.Model):
    """Article d'une facture"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='items', verbose_name=_("Facture"))
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='invoice_items',
        verbose_name=_("Produit"),
        help_text=_("Produit facturé (si applicable)")
    )
    batch = models.ForeignKey(
        'invoicing.ProductBatch',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='invoice_items',
        verbose_name=_("Lot"),
        help_text=_("Lot du produit (si géré par lots)")
    )
    
    # Informations service/produit
    service_code = models.CharField(max_length=100, verbose_name=_("Code service"), default="SVC-001")
    product_reference = models.CharField(max_length=100, blank=True, default="", verbose_name=_("Référence produit"), help_text=_("Référence manuelle si produit non lié"))
    description = models.CharField(max_length=500, verbose_name=_("Description"))
    detailed_description = models.TextField(blank=True, default="", verbose_name=_("Description détaillée"))
    quantity = models.PositiveIntegerField(validators=[MinValueValidator(1)], verbose_name=_("Quantité"))
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)], verbose_name=_("Prix unitaire"))
    total_price = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Prix total"))

    # Informations supplémentaires
    unit_of_measure = models.CharField(max_length=20, default="unité", verbose_name=_("Unité de mesure"))
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0, verbose_name=_("Remise (%)"))
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0, verbose_name=_("Taux de taxe (%)"))
    notes = models.TextField(blank=True, default="", verbose_name=_("Notes"))
    
    # Dates
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Article de facture")
        verbose_name_plural = _("Articles de facture")

    def __str__(self):
        return f"{self.service_code} - {self.description}"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._old_quantity = self.quantity if self.pk else 0
        self._old_batch = self.batch if self.pk else None
        
    def save(self, *args, **kwargs):
        from decimal import Decimal
        
        # Synchroniser product_reference si product défini
        if self.product:
            self.product_reference = self.product.reference
            if not self.description or self.description == "":
                self.description = self.product.name
        
        # Calcul avec remise
        base_total = self.quantity * self.unit_price
        discount_amount = base_total * (self.discount_percent / Decimal('100'))
        self.total_price = base_total - discount_amount

        is_new = self.pk is None
        
        # Check if invoice is already in a finalized state
        is_finalized = False
        if hasattr(self, 'invoice') and getattr(self, 'invoice_id', None):
            try:
                is_finalized = self.invoice.status in ['sent', 'paid', 'overdue']
            except Exception:
                pass

        # Ligne avec un taux de TVA ajoutée à une facture historique (TVA globale) : conserver la TVA existante
        if self.invoice_id and self.tax_rate and self.tax_rate > 0:
            self.invoice.adopt_legacy_rate_on_lines(exclude_pk=self.pk)

        super().save(*args, **kwargs)
        # Recalculer les totaux de la facture seulement si elle existe déjà
        if self.invoice_id:
            self.invoice.recalculate_totals()
            
        # Ajustement de stock si la facture est DÉJÀ finalisée
        if is_finalized and self.product and self.product.product_type == 'physical':
            # Si le lot a changé
            if getattr(self, '_old_batch', None) != self.batch and not is_new:
                # Restaurer sur l'ancien lot
                self.product.adjust_stock(
                    quantity=self._old_quantity,
                    movement_type='adjustment',
                    reference_type='invoice',
                    reference_id=self.invoice_id,
                    notes=f"Changement de lot ligne facture",
                    user=getattr(self.invoice, 'created_by', None),
                    batch=self._old_batch
                )
                # Déduire du nouveau lot
                self.product.adjust_stock(
                    quantity=-self.quantity,
                    movement_type='sale',
                    reference_type='invoice',
                    reference_id=self.invoice_id,
                    notes=f"Ligne facture modifiée",
                    user=getattr(self.invoice, 'created_by', None),
                    batch=self.batch
                )
            else:
                diff = self.quantity - self._old_quantity
                if diff != 0:
                    self.product.adjust_stock(
                        quantity=-diff,
                        movement_type='sale',
                        reference_type='invoice',
                        reference_id=self.invoice_id,
                        notes=f"Ajustement ligne facture",
                        user=getattr(self.invoice, 'created_by', None),
                        batch=self.batch
                    )

        self._old_quantity = self.quantity
        self._old_batch = self.batch

    def delete(self, *args, **kwargs):
        is_finalized = False
        if hasattr(self, 'invoice') and getattr(self, 'invoice_id', None):
            try:
                is_finalized = self.invoice.status in ['sent', 'paid', 'overdue']
            except Exception:
                pass
                
        if is_finalized and self.product and self.product.product_type == 'physical':
            self.product.adjust_stock(
                quantity=self.quantity,
                movement_type='return',
                reference_type='invoice',
                reference_id=self.invoice_id,
                notes=f"Ligne facture supprimée",
                user=getattr(self.invoice, 'created_by', None),
                batch=self.batch
            )
            
        super().delete(*args, **kwargs)

    @property
    def total_before_discount(self):
        """Retourne le total avant remise"""
        return self.quantity * self.unit_price

    @property
    def discount_amount(self):
        """Retourne le montant de la remise"""
        from decimal import Decimal
        return self.total_before_discount * (self.discount_percent / Decimal('100'))


# ====================================
# MODÈLES D'IMPRESSION
# ====================================

class PrintTemplate(models.Model):
    """Template d'impression configurable"""
    TEMPLATE_TYPES = [
        ('invoice', _('Facture')),
        ('purchase_order', _('Bon de commande')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='print_templates',
        verbose_name=_("Organisation"),
        null=True,  # Temporaire pour la migration
        blank=True
    )
    name = models.CharField(max_length=200, verbose_name=_("Nom du template"))
    template_type = models.CharField(max_length=20, choices=TEMPLATE_TYPES, verbose_name=_("Type"))
    is_default = models.BooleanField(default=False, verbose_name=_("Template par défaut"))

    # Configuration de l'en-tête
    header_logo = models.ImageField(upload_to='print_templates/logos/', blank=True, null=True, verbose_name=_("Logo"))
    header_company_name = models.CharField(max_length=200, default="ProcureGenius", verbose_name=_("Nom de l'entreprise"))
    header_address = models.TextField(blank=True, default="", verbose_name=_("Adresse"))
    header_phone = models.CharField(max_length=50, blank=True, default="", verbose_name=_("Téléphone"))
    header_email = models.EmailField(blank=True, default="", verbose_name=_("Email"))
    header_website = models.URLField(blank=True, default="", verbose_name=_("Site web"))

    # Configuration du footer
    footer_text = models.TextField(blank=True, default="", verbose_name=_("Texte du pied de page"))
    footer_conditions = models.TextField(blank=True, default="", verbose_name=_("Conditions générales"))

    # Configuration des couleurs
    primary_color = models.CharField(max_length=7, default="#0066cc", verbose_name=_("Couleur principale"))
    secondary_color = models.CharField(max_length=7, default="#00d4ff", verbose_name=_("Couleur secondaire"))
    text_color = models.CharField(max_length=7, default="#333333", verbose_name=_("Couleur du texte"))

    # Configuration de mise en page
    show_qr_code = models.BooleanField(default=True, verbose_name=_("Afficher le QR code"))
    qr_code_position = models.CharField(
        max_length=20,
        choices=[
            ('top-right', _('En haut à droite')),
            ('bottom-right', _('En bas à droite')),
            ('bottom-left', _('En bas à gauche')),
        ],
        default='bottom-right',
        verbose_name=_("Position du QR code")
    )

    # Dates
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Template d'impression")
        verbose_name_plural = _("Templates d'impression")
        ordering = ['template_type', 'name']

    def __str__(self):
        return f"{self.get_template_type_display()} - {self.name}"

    def save(self, *args, **kwargs):
        # S'assurer qu'il n'y a qu'un seul template par défaut par type et par organisation
        if self.is_default:
            PrintTemplate.objects.filter(
                organization=self.organization,
                template_type=self.template_type,
                is_default=True
            ).exclude(pk=self.pk).update(is_default=False)
        super().save(*args, **kwargs)


class PrintConfiguration(models.Model):
    """Configuration d'impression pour une organisation"""
    PAPER_SIZES = [
        ('A4', 'A4 (210 × 297 mm)'),
        ('LETTER', 'Letter (8.5 × 11 in)'),
        ('LEGAL', 'Legal (8.5 × 14 in)'),
    ]

    ORIENTATIONS = [
        ('portrait', _('Portrait')),
        ('landscape', _('Paysage')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='print_configurations',
        verbose_name=_("Organisation"),
        null=True,  # Temporaire pour la migration
        blank=True
    )
    name = models.CharField(max_length=200, default="Configuration par défaut", verbose_name=_("Nom de la configuration"))

    # Configuration papier
    paper_size = models.CharField(max_length=10, choices=PAPER_SIZES, default='A4', verbose_name=_("Taille du papier"))
    orientation = models.CharField(max_length=10, choices=ORIENTATIONS, default='portrait', verbose_name=_("Orientation"))

    # Marges (en mm)
    margin_top = models.PositiveIntegerField(default=20, verbose_name=_("Marge haute (mm)"))
    margin_bottom = models.PositiveIntegerField(default=20, verbose_name=_("Marge basse (mm)"))
    margin_left = models.PositiveIntegerField(default=20, verbose_name=_("Marge gauche (mm)"))
    margin_right = models.PositiveIntegerField(default=20, verbose_name=_("Marge droite (mm)"))

    # Configuration des polices
    font_family = models.CharField(
        max_length=50,
        choices=[
            ('Arial', 'Arial'),
            ('Helvetica', 'Helvetica'),
            ('Times New Roman', 'Times New Roman'),
            ('Roboto', 'Roboto'),
            ('Open Sans', 'Open Sans'),
        ],
        default='Arial',
        verbose_name=_("Police")
    )
    font_size_normal = models.PositiveIntegerField(default=10, verbose_name=_("Taille police normale"))
    font_size_small = models.PositiveIntegerField(default=8, verbose_name=_("Taille police petite"))
    font_size_large = models.PositiveIntegerField(default=14, verbose_name=_("Taille police grande"))

    # Configuration des numéros
    invoice_number_prefix = models.CharField(max_length=10, default="FAC-", verbose_name=_("Préfixe facture"))
    po_number_prefix = models.CharField(max_length=10, default="BC-", verbose_name=_("Préfixe bon de commande"))

    # Options d'impression
    include_duplicate_watermark = models.BooleanField(default=False, verbose_name=_("Filigrane duplicata"))
    include_page_numbers = models.BooleanField(default=True, verbose_name=_("Numéros de page"))
    include_total_pages = models.BooleanField(default=True, verbose_name=_("Total des pages"))

    is_default = models.BooleanField(default=False, verbose_name=_("Configuration par défaut"))

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Configuration d'impression")
        verbose_name_plural = _("Configurations d'impression")
        ordering = ['name']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        # S'assurer qu'il n'y a qu'une seule configuration par défaut par organisation
        if self.is_default:
            PrintConfiguration.objects.filter(
                organization=self.organization,
                is_default=True
            ).exclude(pk=self.pk).update(is_default=False)
        super().save(*args, **kwargs)


class PrintHistory(models.Model):
    """Historique des impressions"""
    DOCUMENT_TYPES = [
        ('invoice', _('Facture')),
        ('purchase_order', _('Bon de commande')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document_type = models.CharField(max_length=20, choices=DOCUMENT_TYPES, verbose_name=_("Type de document"))
    document_id = models.UUIDField(verbose_name=_("ID du document"))
    document_number = models.CharField(max_length=100, verbose_name=_("Numéro du document"))

    template_used = models.ForeignKey(PrintTemplate, on_delete=models.SET_NULL, null=True, verbose_name=_("Template utilisé"))
    configuration_used = models.ForeignKey(PrintConfiguration, on_delete=models.SET_NULL, null=True, verbose_name=_("Configuration utilisée"))

    printed_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, verbose_name=_("Imprimé par"))
    printed_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Date d'impression"))

    # Métadonnées d'impression
    print_format = models.CharField(max_length=20, default='PDF', verbose_name=_("Format d'impression"))
    file_size = models.PositiveIntegerField(null=True, blank=True, verbose_name=_("Taille du fichier (bytes)"))

    class Meta:
        verbose_name = _("Historique d'impression")
        verbose_name_plural = _("Historiques d'impression")
        ordering = ['-printed_at']

    def __str__(self):
        return f"{self.get_document_type_display()} {self.document_number} - {self.printed_at.strftime('%d/%m/%Y %H:%M')}"


class Payment(models.Model):
    """Paiement d'une facture"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    # Relations
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.CASCADE,
        related_name='payments',
        verbose_name=_("Facture")
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name='payments_created',
        verbose_name=_("Créé par")
    )
    
    # Informations de paiement
    amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        validators=[MinValueValidator(0)],
        verbose_name=_("Montant")
    )
    payment_date = models.DateField(verbose_name=_("Date de paiement"))
    payment_method = models.CharField(
        max_length=50,
        choices=[
            ('cash', _('Comptant')),
            ('orange_money', 'Orange Money'),
            ('mtn_momo', 'MTN Mobile Money'),
            ('wave', 'Wave'),
            ('mobile_money', _('Mobile Money (autre)')),
            ('check', _('Chèque')),
            ('credit_card', _('Carte de crédit')),
            ('bank_transfer', _('Virement bancaire')),
            ('paypal', _('PayPal')),
            ('other', _('Autre')),
        ],
        default='bank_transfer',
        verbose_name=_("Mode de paiement")
    )
    status = models.CharField(
        max_length=20,
        default='completed',
        verbose_name=_("Statut")
    )
    reference_number = models.CharField(
        max_length=100,
        blank=True,
        verbose_name=_("Numéro de référence")
    )
    notes = models.TextField(blank=True, verbose_name=_("Notes"))
    
    # Audit
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        verbose_name = _("Paiement")
        verbose_name_plural = _("Paiements")
        ordering = ['-payment_date', '-created_at']
        indexes = [
            models.Index(fields=['invoice', 'payment_date']),
            models.Index(fields=['payment_method']),
        ]
    
    def __str__(self):
        return f"Paiement {self.amount} pour {self.invoice.invoice_number}"
    
    def clean(self):
        """Validation du paiement"""
        from django.core.exceptions import ValidationError
        from decimal import Decimal
        
        # Vérifier que le montant ne dépasse pas le solde dû
        if self.invoice_id:
            balance_due = self.invoice.get_balance_due()
            # Si c'est une modification, exclure le paiement actuel du calcul
            if self.pk:
                balance_due += self.amount
            
            if self.amount > balance_due:
                raise ValidationError(
                    f"Le montant du paiement ({self.amount}) dépasse le solde dû ({balance_due})"
                )
    
    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)
        
        # Mettre à jour le statut de la facture après le paiement
        if self.invoice_id:
            self.invoice.update_status_from_payments()


class InventorySession(models.Model):
    """
    Inventaire physique : on compte le stock réel, l'écart avec le stock théorique devient un
    ajustement tracé (mouvement « adjustment » portant la référence de l'inventaire).
    Un inventaire se compte en plusieurs fois (brouillon), puis s'applique en une seule transaction.
    """
    STATUS = [('draft', 'En cours de comptage'), ('applied', 'Appliqué'), ('cancelled', 'Annulé')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey('accounts.Organization', on_delete=models.CASCADE, related_name='inventory_sessions')
    reference = models.CharField(max_length=50, verbose_name="Référence")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.SET_NULL, null=True, blank=True, related_name='inventories',
                                  verbose_name="Entrepôt (vide = tout le stock)")
    status = models.CharField(max_length=20, choices=STATUS, default='draft')
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='inventories_created')
    applied_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='inventories_applied')
    created_at = models.DateTimeField(auto_now_add=True)
    applied_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        unique_together = [('organization', 'reference')]
        verbose_name = "Inventaire"
        verbose_name_plural = "Inventaires"

    def __str__(self):
        return self.reference


class InventoryLine(models.Model):
    """Une ligne d'inventaire : un produit (ou un lot précis), stock attendu au départ et quantité comptée."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(InventorySession, on_delete=models.CASCADE, related_name='lines')
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='inventory_lines')
    batch = models.ForeignKey(ProductBatch, on_delete=models.SET_NULL, null=True, blank=True, related_name='inventory_lines')
    expected = models.IntegerField(verbose_name="Stock attendu (au début)")
    counted = models.IntegerField(null=True, blank=True, verbose_name="Quantité comptée")
    applied_delta = models.IntegerField(null=True, blank=True, verbose_name="Écart appliqué")
    counted_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    counted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['product__name']
        unique_together = [('session', 'product', 'batch')]
