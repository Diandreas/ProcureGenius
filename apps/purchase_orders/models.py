from django.db import models
from django.utils.translation import gettext_lazy as _
from django.contrib.auth import get_user_model
from django.core.validators import MinValueValidator
from django.core.exceptions import ValidationError
import uuid
import qrcode
from io import BytesIO
import base64

User = get_user_model()


class PurchaseOrder(models.Model):
    """Bon de commande"""
    STATUS_CHOICES = [
        ('draft', _('Brouillon')),
        ('pending', _('En attente')),
        ('approved', _('Approuvé')),
        ('sent', _('Envoyé')),
        ('received', _('Reçu')),
        ('invoiced', _('Facturé')),
        ('cancelled', _('Annulé')),
    ]
    
    PRIORITY_CHOICES = [
        ('low', _('Faible')),
        ('normal', _('Normal')),
        ('high', _('Élevé')),
        ('urgent', _('Urgent')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    po_number = models.CharField(max_length=50, unique=True, verbose_name=_("Numéro de BC"))
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft', verbose_name=_("Statut"))
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default='normal', verbose_name=_("Priorité"))
    
    # Informations générales
    title = models.CharField(max_length=200, verbose_name=_("Titre"))
    description = models.TextField(blank=True, verbose_name=_("Description"))
    notes = models.TextField(blank=True, verbose_name=_("Notes internes"))
    
    # Dates
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Date de création"))
    updated_at = models.DateTimeField(auto_now=True, verbose_name=_("Date de modification"))
    required_date = models.DateField(null=True, blank=True, verbose_name=_("Date requise"))
    
    # Montants (simplifiés sans django-money)
    subtotal = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Sous-total"))
    tax_gst_hst = models.DecimalField(max_digits=14, decimal_places=2, default=0, verbose_name=_("TPS/TVH"))
    tax_qst = models.DecimalField(max_digits=14, decimal_places=2, default=0, verbose_name=_("TVQ"))
    total_amount = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Montant total"))
    
    # Relations et informations supplémentaires
    created_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name='created_pos', verbose_name=_("Créé par"))
    approved_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name='approved_pos', null=True, blank=True, verbose_name=_("Approuvé par"))
    supplier = models.ForeignKey('suppliers.Supplier', on_delete=models.PROTECT, null=True, blank=True, verbose_name=_("Fournisseur"))

    # Informations de livraison
    delivery_address = models.TextField(blank=True, verbose_name=_("Adresse de livraison"))
    expected_delivery_date = models.DateField(null=True, blank=True, verbose_name=_("Date de livraison prévue"))
    special_conditions = models.TextField(blank=True, verbose_name=_("Conditions spéciales"))
    shipping_cost = models.DecimalField(max_digits=10, decimal_places=2, default=0, verbose_name=_("Frais de livraison"))
    
    # AI Analysis retention
    ai_insights = models.JSONField(blank=True, null=True, verbose_name=_("Analyse IA (JSON)"))
    class Meta:
        verbose_name = _("Bon de commande")
        verbose_name_plural = _("Bons de commande")
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.po_number} - {self.title}"

    def save(self, *args, **kwargs):
        if not self.po_number:
            self.po_number = self.generate_po_number()
        super().save(*args, **kwargs)
    
    def recalculate_totals(self):
        """Recalcule les totaux basés sur les items"""
        items = self.items.all()
        self.subtotal = sum(item.total_price for item in items)
        self.total_amount = self.subtotal + self.tax_gst_hst + self.tax_qst + self.shipping_cost
        self.save(update_fields=['subtotal', 'total_amount'])

    def generate_qr_code(self):
        """Génère un QR code pour le bon de commande"""
        qr_data = f"BC-{self.po_number}-{self.total_amount}CAD-{self.supplier.name if self.supplier else 'N/A'}"
        qr = qrcode.QRCode(version=1, box_size=10, border=5)
        qr.add_data(qr_data)
        qr.make(fit=True)

        img = qr.make_image(fill_color="black", back_color="white")
        buffer = BytesIO()
        img.save(buffer, format='PNG')

        return base64.b64encode(buffer.getvalue()).decode()
    
    @property
    def is_overdue(self):
        """Vérifie si le BC est en retard par rapport à required_date"""
        from django.utils import timezone
        if self.status in ['received', 'cancelled'] or not self.required_date:
            return False
        return self.required_date < timezone.now().date()

    @property
    def days_overdue(self):
        """Nombre de jours de retard"""
        from django.utils import timezone
        if not self.is_overdue:
            return 0
        delta = timezone.now().date() - self.required_date
        return delta.days

    @property
    def items_count(self):
        """Nombre d'items dans le bon de commande"""
        return self.items.count()

    @property
    def related_invoices_count(self):
        """Nombre de factures liées à ce BC"""
        return self.invoices.count()

    def get_approval_status(self):
        """Retourne le statut d'approbation: pending, approved, not_required"""
        if self.status in ['draft']:
            return 'pending'
        elif self.approved_by is not None:
            return 'approved'
        else:
            return 'not_required'

    @property
    def qr_code_data(self):
        """Retourne les données QR code encodées en base64"""
        return self.generate_qr_code()

    @property
    def tax_amount(self):
        """Retourne le montant total des taxes"""
        return self.tax_gst_hst + self.tax_qst

    def generate_po_number(self):
        """Génère un numéro de BC unique"""
        from datetime import datetime
        year = datetime.now().year
        month = datetime.now().month

        # Trouve le prochain numéro disponible
        last_po = PurchaseOrder.objects.filter(
            po_number__startswith=f"BC{year}{month:02d}"
        ).order_by('-po_number').first()

        if last_po:
            try:
                last_number = int(last_po.po_number[-4:])
                next_number = last_number + 1
            except ValueError:
                next_number = 1
        else:
            next_number = 1

        return f"BC{year}{month:02d}{next_number:04d}"

    def receive_items(self, user=None):
        """
        Marque le bon de commande comme reçu et met à jour le stock des produits physiques

        Returns:
            dict: Résumé des mouvements de stock créés
        """
        if self.status == 'received':
            return {'error': 'Ce bon de commande a déjà été reçu'}

        from apps.invoicing.models import Product

        movements = []
        errors = []

        for item in self.items.all():
            try:
                # Utiliser FK product directement ou chercher par référence en fallback
                product = item.product
                if not product and item.product_reference:
                    product = Product.objects.filter(reference=item.product_reference).first()

                if product and product.product_type == 'physical':
                    from apps.invoicing.models import ProductBatch
                    # Chercher ou créer un lot pour cette réception
                    batch_number = f"REC-{self.po_number}-{item.id}"
                    batch, created = ProductBatch.objects.get_or_create(
                        product=product,
                        batch_number=batch_number,
                        defaults={
                            'initial_quantity': item.quantity,
                            'current_quantity': 0,
                        }
                    )
                    # Ajuster le stock via le lot
                    qty_to_add = item.quantity if created else max(0, item.quantity - (batch.current_quantity))
                    if qty_to_add > 0:
                        movement = product.adjust_stock(
                            quantity=qty_to_add,
                            movement_type='reception',
                            reference_type='purchase_order',
                            reference_id=self.id,
                            notes=f"Réception BC {self.po_number} - {item.description}",
                            user=user,
                            batch=batch,
                        )
                        if movement:
                            movements.append({
                                'product': product.name,
                                'quantity': qty_to_add,
                                'new_stock': product.stock_quantity
                            })
            except Exception as e:
                errors.append({
                    'item': item.description,
                    'error': str(e)
                })

        # Mettre à jour le statut
        self.status = 'received'
        self.save(update_fields=['status'])

        return {
            'success': True,
            'movements': movements,
            'errors': errors,
            'total_updated': len(movements)
        }

    def convert_to_invoice(self, user=None):
        """
        Crée une facture (brouillon) à partir de ce bon de commande.

        Reprend les lignes du BC (produit, description, quantité, prix unitaire),
        relie la facture au BC, et bascule le BC en statut 'invoiced'. Idempotent :
        si une facture existe déjà pour ce BC, on la renvoie sans en recréer.

        Returns:
            (Invoice, created: bool)
        """
        from apps.invoicing.models import Invoice, InvoiceItem

        existing = self.invoices.first()
        if existing:
            return existing, False

        organization = getattr(user, 'organization', None) if user else None

        invoice = Invoice.objects.create(
            title=self.title or f"Facture du BC {self.po_number}",
            description=self.description,
            status='draft',
            created_by=user or self.created_by,
            organization=organization,
            purchase_order=self,
            subtotal=self.subtotal or 0,
            tax_amount=self.tax_amount,
            total_amount=self.total_amount or 0,
            payment_terms="Net 30",
        )

        for item in self.items.all():
            InvoiceItem.objects.create(
                invoice=invoice,
                product=item.product,
                product_reference=item.product_reference or "",
                service_code=item.product_code or "ITEM",
                description=item.description,
                quantity=item.quantity,
                unit_price=item.unit_price,
                unit_of_measure=item.unit_of_measure,
            )

        invoice.recalculate_totals()

        # Le statut 'invoiced' est posé automatiquement via update_status_automatically,
        # appelé ci-dessous pour garder une seule source de vérité.
        self.update_status_automatically()
        return invoice, True

    def update_status_automatically(self):
        """
        Met à jour automatiquement les statuts 'received' et 'invoiced' basé sur les items et factures.
        
        Returns:
            bool: True si le statut a été modifié, False sinon
        """
        old_status = self.status
        
        # Ne pas modifier si déjà annulé
        if self.status == 'cancelled':
            return False
        
        # Vérifier si tous les items sont reçus
        all_items_received = all(
            item.quantity_received >= item.quantity
            for item in self.items.all()
        ) if self.items.exists() else False
        
        # Vérifier si une facture est liée
        has_invoice = self.invoices.exists()
        
        # Mettre à jour le statut
        if has_invoice and self.status != 'invoiced':
            # Si une facture est liée, marquer comme facturé
            self.status = 'invoiced'
            self.save(update_fields=['status', 'updated_at'])
            return True
        elif all_items_received and self.status not in ['received', 'invoiced']:
            # Si tous les items sont reçus, marquer comme reçu
            self.status = 'received'
            self.save(update_fields=['status', 'updated_at'])
            return True
        
        return False


class PurchaseOrderItem(models.Model):
    """Article d'un bon de commande"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name='items', verbose_name=_("Bon de commande"))
    product = models.ForeignKey(
        'invoicing.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='purchase_order_items',
        verbose_name=_("Produit")
    )

    # Informations produit
    product_reference = models.CharField(max_length=100, blank=True, default="", verbose_name=_("Référence produit"))
    product_code = models.CharField(max_length=100, blank=True, verbose_name=_("Code produit"))
    description = models.CharField(max_length=500, verbose_name=_("Description"))
    specifications = models.TextField(blank=True, verbose_name=_("Spécifications"))
    quantity = models.PositiveIntegerField(validators=[MinValueValidator(1)], verbose_name=_("Quantité"))
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)], verbose_name=_("Prix unitaire"))
    total_price = models.DecimalField(max_digits=14, decimal_places=2, verbose_name=_("Prix total"))

    # Informations supplémentaires
    unit_of_measure = models.CharField(max_length=20, default="unité", verbose_name=_("Unité de mesure"))
    expected_delivery_date = models.DateField(null=True, blank=True, verbose_name=_("Date de livraison prévue"))
    notes = models.TextField(blank=True, verbose_name=_("Notes"))

    # Suivi réception
    quantity_received = models.PositiveIntegerField(default=0, verbose_name=_("Quantité reçue"))

    # Dates
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Article de BC")
        verbose_name_plural = _("Articles de BC")

    def __str__(self):
        return f"{self.product_reference} - {self.description}"

    @property
    def product_name(self):
        """Libelle affiche (PDF) : nom du produit, sinon la description libre."""
        if self.product_id and getattr(self.product, 'name', None):
            return self.product.name
        return self.description

    def clean(self):
        """Validation de l'article de bon de commande"""
        super().clean()
        # product est optionnel — une description libre suffit pour un BdC fournisseur

    def save(self, *args, **kwargs):
        # Synchroniser avec product si défini
        if self.product:
            self.product_reference = self.product.reference
            if not self.description or self.description == "":
                self.description = self.product.name
            if not self.unit_price or self.unit_price == 0:
                self.unit_price = self.product.cost_price or self.product.price

        # Calculer le prix total AVANT la validation (car le champ est requis)
        self.total_price = self.quantity * self.unit_price

        # Validation avant sauvegarde
        self.full_clean()

        super().save(*args, **kwargs)
        # Recalculer les totaux du bon de commande
        self.purchase_order.recalculate_totals()

    @property
    def quantity_remaining(self):
        """Quantité restant à recevoir"""
        return self.quantity - self.quantity_received

    @property
    def is_fully_received(self):
        """Vérifie si l'item est entièrement reçu"""
        return self.quantity_received >= self.quantity

    @property
    def reception_progress(self):
        """Pourcentage de réception"""
        if self.quantity == 0:
            return 0
        return (self.quantity_received / self.quantity) * 100
