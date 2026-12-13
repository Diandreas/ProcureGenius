"""
Modèles pour le système d'abonnement ProcureGenius
3 plans: Free (gratuit avec pub), Standard (12€/mois), Premium (199€/mois)
"""
from django.db import models
from django.utils.translation import gettext_lazy as _
from django.utils import timezone
from datetime import timedelta
import uuid


class SubscriptionPlan(models.Model):
    """
    Plan d'abonnement disponible
    3 plans: free, standard, premium
    """

    PLAN_CHOICES = [
        ('free', _('Libre')),
        ('pro', _('Pro')),
        ('business', _('Business')),
        ('enterprise', _('Enterprise')),
        # legacy
        ('standard', _('Standard')),
        ('premium', _('Premium')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Identification
    code = models.CharField(
        max_length=50,
        unique=True,
        choices=PLAN_CHOICES,
        verbose_name=_("Code du plan")
    )

    name = models.CharField(
        max_length=100,
        verbose_name=_("Nom du plan")
    )

    description = models.TextField(
        verbose_name=_("Description")
    )

    # Tarification
    price_monthly = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0,
        verbose_name=_("Prix mensuel (€)")
    )

    price_yearly = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0,
        verbose_name=_("Prix annuel (€)")
    )

    currency = models.CharField(
        max_length=3,
        default='EUR',
        verbose_name=_("Devise")
    )

    # Quotas
    max_invoices_per_month = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Factures max/mois")
    )

    max_clients = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Clients maximum")
    )

    max_products = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Produits maximum")
    )

    max_purchase_orders_per_month = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Bons de commande max/mois")
    )

    max_suppliers = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Fournisseurs maximum")
    )

    max_storage_mb = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Stockage max (MB)")
    )

    max_ai_requests_per_month = models.IntegerField(
        null=True,
        blank=True,
        verbose_name=_("Requêtes IA max/mois")
    )

    # Sièges utilisateurs
    included_users = models.IntegerField(
        default=1,
        verbose_name=_("Utilisateurs inclus")
    )

    extra_user_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=5,
        verbose_name=_("Prix par utilisateur supplémentaire")
    )

    # Fonctionnalités
    has_ads = models.BooleanField(
        default=False,
        verbose_name=_("Afficher publicités")
    )

    has_ai_assistant = models.BooleanField(
        default=False,
        verbose_name=_("Assistant IA")
    )

    has_purchase_orders = models.BooleanField(
        default=False,
        verbose_name=_("Bons de commande")
    )

    has_suppliers = models.BooleanField(
        default=False,
        verbose_name=_("Fournisseurs")
    )

    has_e_sourcing = models.BooleanField(
        default=False,
        verbose_name=_("E-Sourcing")
    )

    has_contracts = models.BooleanField(
        default=False,
        verbose_name=_("Contrats")
    )

    has_analytics = models.BooleanField(
        default=False,
        verbose_name=_("Analytics avancés")
    )

    has_accounting = models.BooleanField(
        default=False,
        verbose_name=_("Comptabilité")
    )

    # Configuration
    trial_days = models.IntegerField(
        default=0,
        verbose_name=_("Jours d'essai gratuit")
    )

    is_active = models.BooleanField(
        default=True,
        verbose_name=_("Actif")
    )

    sort_order = models.IntegerField(
        default=0,
        verbose_name=_("Ordre d'affichage")
    )

    # Stripe Price IDs
    stripe_price_id_monthly = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Price ID mensuel")
    )
    stripe_price_id_yearly = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Price ID annuel")
    )
    # Prix Stripe par siège supplémentaire (facturation par quantité, +X€/siège)
    stripe_seat_price_id_monthly = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Price ID siège mensuel")
    )
    stripe_seat_price_id_yearly = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Price ID siège annuel")
    )

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Plan d'abonnement")
        verbose_name_plural = _("Plans d'abonnement")
        ordering = ['sort_order', 'price_monthly']

    def __str__(self):
        return f"{self.name} - {self.price_monthly} {self.currency}/mois"


class Subscription(models.Model):
    """
    Abonnement actif d'une organisation
    """

    STATUS_CHOICES = [
        ('trial', _('Période d\'essai')),
        ('active', _('Actif')),
        ('past_due', _('Paiement en retard')),
        ('cancelled', _('Annulé')),
        ('expired', _('Expiré')),
    ]

    BILLING_PERIOD_CHOICES = [
        ('monthly', _('Mensuel')),
        ('yearly', _('Annuel')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Relations
    organization = models.OneToOneField(
        'accounts.Organization',
        on_delete=models.CASCADE,
        related_name='subscription',
        verbose_name=_("Organisation")
    )

    plan = models.ForeignKey(
        SubscriptionPlan,
        on_delete=models.PROTECT,
        related_name='subscriptions',
        verbose_name=_("Plan")
    )

    # Sièges supplémentaires achetés (au-delà des included_users du plan).
    extra_seats = models.IntegerField(
        default=0,
        verbose_name=_("Sièges supplémentaires payés")
    )

    # Statut
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='trial',
        verbose_name=_("Statut")
    )

    # Période de facturation
    billing_period = models.CharField(
        max_length=10,
        choices=BILLING_PERIOD_CHOICES,
        default='monthly',
        verbose_name=_("Période de facturation")
    )

    # Dates importantes
    started_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name=_("Date de début")
    )

    trial_ends_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=_("Fin de la période d'essai")
    )

    # Suivi des relances d'essai par email (évite les doublons si le cron
    # tourne plusieurs fois le même jour ou est relancé).
    trial_reminder_7d_sent = models.BooleanField(
        default=False, verbose_name=_("Relance essai J-7 envoyée")
    )
    trial_reminder_1d_sent = models.BooleanField(
        default=False, verbose_name=_("Relance essai J-1 envoyée")
    )

    current_period_start = models.DateTimeField(
        verbose_name=_("Début période actuelle")
    )

    current_period_end = models.DateTimeField(
        verbose_name=_("Fin période actuelle")
    )

    cancelled_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=_("Date d'annulation")
    )

    # Début du retard de paiement (statut past_due) : l'accès reste ouvert
    # pendant PAST_DUE_GRACE_DAYS jours, le temps que Stripe relance la carte
    # ou que le client renouvelle par Mobile Money. Tenu à jour par save().
    past_due_since = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=_("En retard de paiement depuis")
    )

    # Paiement
    payment_method = models.CharField(
        max_length=50,
        choices=[
            ('stripe', 'Stripe'),
            ('fapshi', _('Mobile Money (Fapshi)')),
            ('paypal', 'PayPal'),
            ('credit_card', _('Carte de crédit')),
            ('bank_transfer', _('Virement bancaire')),
            ('manual', _('Manuel (admin)')),
        ],
        # 'manual' et non 'stripe' : un essai ou un plan gratuit n'a pas de
        # moyen de paiement ; l'ancien défaut faisait croire au front que
        # chaque abonnement était géré par Stripe.
        default='manual',
        verbose_name=_("Méthode de paiement")
    )

    paypal_subscription_id = models.CharField(
        max_length=255,
        blank=True,
        verbose_name=_("ID abonnement PayPal")
    )

    # Stripe
    stripe_customer_id = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Customer ID")
    )
    stripe_subscription_id = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Subscription ID")
    )
    stripe_price_id = models.CharField(
        max_length=255, blank=True, verbose_name=_("Stripe Price ID actuel")
    )

    # Compteurs d'utilisation mensuelle (réinitialisés le 1er du mois)
    invoices_this_month = models.IntegerField(
        default=0,
        verbose_name=_("Factures ce mois")
    )

    purchase_orders_this_month = models.IntegerField(
        default=0,
        verbose_name=_("BC ce mois")
    )

    ai_requests_this_month = models.IntegerField(
        default=0,
        verbose_name=_("Requêtes IA ce mois")
    )

    # Métadonnées
    notes = models.TextField(
        blank=True,
        verbose_name=_("Notes")
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Abonnement")
        verbose_name_plural = _("Abonnements")

    def __str__(self):
        return f"{self.organization.name} - {self.plan.name} ({self.status})"

    def save(self, *args, **kwargs):
        """Auto-calculer current_period lors de la création si non fourni.

        On ne force plus le statut ni les dates lorsqu'ils sont déjà renseignés
        explicitement par l'appelant (cf. `start_for_new_organization`), afin de
        garder une seule source de vérité pour la logique d'essai.
        """
        # NB : `self._state.adding` et non `not self.pk` — la PK UUID étant
        # générée par défaut à l'instanciation, `self.pk` est TOUJOURS rempli
        # avant le premier save() et l'auto-remplissage ne s'exécutait jamais
        # (IntegrityError sur current_period_start pour tout appelant qui ne
        # fournissait pas les dates explicitement).
        if self._state.adding and self.current_period_start is None:
            # Création sans dates explicites : on déduit du plan.
            self.current_period_start = timezone.now()
            if self.plan.trial_days > 0:
                self.trial_ends_at = timezone.now() + timedelta(days=self.plan.trial_days)
                self.current_period_end = self.trial_ends_at
                self.status = 'trial'
            else:
                days = 30 if self.billing_period == 'monthly' else 365
                self.current_period_end = timezone.now() + timedelta(days=days)
                self.status = 'active'

        # Suivi du retard de paiement (délai de grâce, cf. is_active_or_trial).
        if self.status == 'past_due':
            if not self.past_due_since:
                self.past_due_since = timezone.now()
        else:
            self.past_due_since = None
        update_fields = kwargs.get('update_fields')
        if update_fields is not None and 'status' in update_fields and 'past_due_since' not in update_fields:
            kwargs['update_fields'] = list(update_fields) + ['past_due_since']

        super().save(*args, **kwargs)

        # Synchroniser subscription_type ET les modules débloqués dans Organization.
        # Source de vérité unique : PLAN_MODULES (apps.core.modules).
        from apps.core.modules import get_modules_for_plan
        self.organization.subscription_type = self.plan.code
        self.organization.enabled_modules = get_modules_for_plan(self.plan.code)
        self.organization.save(update_fields=['subscription_type', 'enabled_modules'])

    @property
    def is_trial(self):
        """Vérifie si en période d'essai"""
        return self.status == 'trial' and self.trial_ends_at and self.trial_ends_at > timezone.now()

    @property
    def seat_limit(self):
        """Nombre total d'utilisateurs autorisés = inclus dans le plan + sièges achetés."""
        included = self.plan.included_users if self.plan else 1
        return (included or 1) + (self.extra_seats or 0)

    @property
    def trial_days_remaining(self):
        """Jours restants d'essai"""
        if self.trial_ends_at:
            delta = self.trial_ends_at - timezone.now()
            return max(0, delta.days)
        return 0

    @property
    def is_active_or_trial(self):
        """Vérifie si actif ou en essai.

        Un abonnement en retard de paiement (past_due) reste utilisable pendant
        PAST_DUE_GRACE_DAYS jours : bloquer toute l'application dès le premier
        échec de carte, alors que Stripe relance pendant plusieurs jours,
        coupait des clients qui allaient payer.
        """
        if self.status in ['trial', 'active']:
            return True
        if self.status == 'past_due':
            from django.conf import settings
            grace = getattr(settings, 'PAST_DUE_GRACE_DAYS', 7)
            # save() renseigne toujours past_due_since ; une valeur absente
            # (mise à jour en masse via .update()) ne doit pas valoir un délai
            # de grâce sans fin.
            if not self.past_due_since:
                return False
            return timezone.now() < self.past_due_since + timedelta(days=grace)
        return False

    @property
    def has_stripe_subscription(self):
        """Abonnement récurrent actif chez Stripe (portail, changement proratisé)."""
        return bool(self.stripe_subscription_id)

    @property
    def has_paid_mobile_money_period(self):
        """Période payée par Mobile Money (Fapshi) encore en cours."""
        return bool(
            self.payment_method == 'fapshi'
            and self.plan_id and self.plan.price_monthly and self.plan.price_monthly > 0
            and self.status in ('active', 'past_due')
            and self.current_period_end and self.current_period_end > timezone.now()
        )

    def check_quota(self, quota_type):
        """
        Vérifie si un quota spécifique est atteint
        Returns: (bool: can_proceed, int: used, int: limit)
        """
        if quota_type == 'invoices':
            used = self.invoices_this_month
            limit = self.plan.max_invoices_per_month
        elif quota_type == 'purchase_orders':
            used = self.purchase_orders_this_month
            limit = self.plan.max_purchase_orders_per_month
        elif quota_type == 'ai_requests':
            used = self.ai_requests_this_month
            limit = self.plan.max_ai_requests_per_month
        elif quota_type == 'clients':
            from apps.accounts.models import Client
            used = Client.objects.filter(organization=self.organization).count()
            limit = self.plan.max_clients
        elif quota_type == 'suppliers':
            from apps.suppliers.models import Supplier
            used = Supplier.objects.filter(organization=self.organization).count()
            limit = self.plan.max_suppliers
        elif quota_type == 'products':
            from apps.invoicing.models import Product
            used = Product.objects.filter(organization=self.organization).count()
            limit = self.plan.max_products
        else:
            return True, 0, 0

        # Garde-fou : si la fonctionnalité associée n'est pas incluse dans le plan,
        # le quota est verrouillé (0 autorisé) quelle que soit la valeur en base.
        # Évite qu'un `None`/`-1` mal configuré n'ouvre un accès illimité (ex. IA
        # ou Bons de commande sur le plan gratuit).
        feature_gate = {
            'purchase_orders': 'has_purchase_orders',
            'ai_requests': 'has_ai_assistant',
            'suppliers': 'has_suppliers',
        }.get(quota_type)
        if feature_gate and not getattr(self.plan, feature_gate, False):
            return False, used, 0

        if limit is None or limit == -1:
            # Illimité
            return True, used, -1

        can_proceed = used < limit
        return can_proceed, used, limit

    def increment_usage(self, quota_type):
        """Incrémente le compteur d'utilisation et alerte si proche de la limite.

        Incrément atomique en base (F()) : deux requêtes simultanées ne peuvent
        plus s'écraser mutuellement (le `+= 1` en mémoire perdait des comptages
        sous concurrence).
        """
        from django.db.models import F

        field_map = {
            'invoices': 'invoices_this_month',
            'purchase_orders': 'purchase_orders_this_month',
            'ai_requests': 'ai_requests_this_month',
        }
        field = field_map.get(quota_type)
        if not field:
            return

        type(self).objects.filter(pk=self.pk).update(
            **{field: F(field) + 1}, updated_at=timezone.now()
        )
        self.refresh_from_db(fields=[field])

        # Déclencher alerte quota si > 90%
        try:
            can_proceed, used, limit = self.check_quota(quota_type)
            if limit and limit > 0 and (used / limit) >= 0.9:
                from apps.ai_assistant.push_triggers import push_quota_alert
                # Envoyer l'alerte à tous les admins/managers
                from apps.accounts.models import CustomUser
                admins = CustomUser.objects.filter(
                    organization=self.organization, 
                    role__in=['admin', 'manager'],
                    is_active=True
                )
                for admin in admins:
                    push_quota_alert(admin, quota_type, used, limit)
        except Exception:
            pass

    def reset_monthly_quotas(self):
        """Réinitialise les quotas mensuels (appelé par tâche cron)"""
        self.invoices_this_month = 0
        self.purchase_orders_this_month = 0
        self.ai_requests_this_month = 0
        self.save(update_fields=['invoices_this_month', 'purchase_orders_this_month', 'ai_requests_this_month'])

    @classmethod
    def start_for_new_organization(cls, organization):
        """
        Crée l'abonnement initial d'une nouvelle organisation.

        Stratégie « essai sans carte » : on débloque les fonctionnalités du plan
        d'essai (TRIAL_PLAN_CODE, ex. Pro) pendant TRIAL_PERIOD_DAYS jours, sans
        demander de carte. À l'expiration, `downgrade_to_free()` ramène au plan
        gratuit tant que l'utilisateur n'a pas payé via Stripe.

        Retombe proprement sur le plan gratuit si le plan d'essai n'existe pas.
        """
        from django.conf import settings

        trial_days = getattr(settings, 'TRIAL_PERIOD_DAYS', 30)
        trial_code = getattr(settings, 'TRIAL_PLAN_CODE', 'pro')

        trial_plan = cls._safe_get_plan(trial_code) if trial_days > 0 else None
        if trial_plan:
            return cls.objects.create(
                organization=organization,
                plan=trial_plan,
                billing_period='monthly',
                status='trial',
                trial_ends_at=timezone.now() + timedelta(days=trial_days),
                current_period_start=timezone.now(),
                current_period_end=timezone.now() + timedelta(days=trial_days),
            )

        free_plan = cls._safe_get_plan('free')
        if not free_plan:
            return None
        return cls.objects.create(
            organization=organization,
            plan=free_plan,
            billing_period='monthly',
            status='active',
            current_period_start=timezone.now(),
            current_period_end=timezone.now() + timedelta(days=365 * 10),
        )

    @staticmethod
    def _safe_get_plan(code):
        try:
            return SubscriptionPlan.objects.get(code=code, is_active=True)
        except SubscriptionPlan.DoesNotExist:
            return None

    def downgrade_to_free(self):
        """Ramène l'abonnement au plan gratuit (essai expiré, sans paiement).

        `trial_ends_at` est volontairement CONSERVÉ : c'est la trace qu'un essai
        a déjà été consommé (anti-abus : sans cela, un utilisateur pouvait
        relancer un essai gratuit à l'infini via /start-trial/).
        """
        free_plan = self._safe_get_plan('free')
        if not free_plan:
            return False
        self.plan = free_plan
        self.status = 'active'
        self.current_period_start = timezone.now()
        self.current_period_end = timezone.now() + timedelta(days=365 * 10)
        self.save(update_fields=[
            'plan', 'status',
            'current_period_start', 'current_period_end', 'updated_at',
        ])
        return True

    @property
    def has_used_trial(self):
        """Un essai gratuit a-t-il déjà été entamé pour cette organisation ?"""
        return self.trial_ends_at is not None

    def renew_period(self):
        """Renouvelle la période d'abonnement"""
        if self.billing_period == 'monthly':
            self.current_period_start = self.current_period_end
            self.current_period_end = self.current_period_end + timedelta(days=30)
        else:  # yearly
            self.current_period_start = self.current_period_end
            self.current_period_end = self.current_period_end + timedelta(days=365)

        self.status = 'active'
        self.save()

    def cancel(self, immediately=False):
        """Annule l'abonnement"""
        self.cancelled_at = timezone.now()

        if immediately:
            self.status = 'cancelled'
            self.current_period_end = timezone.now()
        # Sinon, reste actif jusqu'à la fin de la période

        self.save()


class SubscriptionPayment(models.Model):
    """
    Historique des paiements d'abonnement
    """

    STATUS_CHOICES = [
        ('pending', _('En attente')),
        ('completed', _('Réussi')),
        ('success', _('Réussi (legacy)')),
        ('failed', _('Échoué')),
        ('refunded', _('Remboursé')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    subscription = models.ForeignKey(
        Subscription,
        on_delete=models.CASCADE,
        related_name='payments',
        verbose_name=_("Abonnement")
    )

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        verbose_name=_("Montant")
    )

    currency = models.CharField(
        max_length=3,
        default='EUR',
        verbose_name=_("Devise")
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending',
        verbose_name=_("Statut")
    )

    payment_method = models.CharField(
        max_length=50,
        verbose_name=_("Méthode de paiement")
    )

    transaction_id = models.CharField(
        max_length=255,
        blank=True,
        verbose_name=_("ID de transaction")
    )

    paypal_order_id = models.CharField(
        max_length=255,
        blank=True,
        verbose_name=_("ID commande PayPal")
    )

    stripe_payment_intent_id = models.CharField(
        max_length=255,
        blank=True,
        verbose_name=_("Stripe Payment Intent ID")
    )

    period_start = models.DateTimeField(
        null=True, blank=True,
        verbose_name=_("Début de période couverte")
    )

    period_end = models.DateTimeField(
        null=True, blank=True,
        verbose_name=_("Fin de période couverte")
    )

    notes = models.TextField(
        blank=True,
        verbose_name=_("Notes")
    )

    invoice_pdf_url = models.URLField(
        max_length=500,
        blank=True,
        verbose_name=_("Lien facture PDF (Stripe)")
    )

    invoice_hosted_url = models.URLField(
        max_length=500,
        blank=True,
        verbose_name=_("Lien page facture (Stripe)")
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Paiement d'abonnement")
        verbose_name_plural = _("Paiements d'abonnement")
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.subscription.organization.name} - {self.amount} {self.currency} - {self.status}"


class FapshiPayment(models.Model):
    """
    Paiement Mobile Money (Orange Money / MTN MoMo) via Fapshi pour un abonnement.

    Créé AVANT l'appel à Fapshi avec un external_id unique, puis complété avec le
    transId renvoyé. Le statut n'est jamais pris dans le corps d'un webhook ni
    dans l'URL de retour : il vient toujours de GET /payment-status/{transId}.
    activated_at + subscription_payment (OneToOne) garantissent qu'un paiement
    n'active (ou ne prolonge) l'abonnement qu'une seule fois.
    """

    STATUS_CREATED = 'CREATED'
    STATUS_PENDING = 'PENDING'
    STATUS_SUCCESSFUL = 'SUCCESSFUL'
    STATUS_FAILED = 'FAILED'
    STATUS_EXPIRED = 'EXPIRED'
    STATUS_ERROR = 'ERROR'  # local : l'appel initiate-pay a échoué

    STATUS_CHOICES = [
        (STATUS_CREATED, _('Créé')),
        (STATUS_PENDING, _('En cours')),
        (STATUS_SUCCESSFUL, _('Réussi')),
        (STATUS_FAILED, _('Échoué')),
        (STATUS_EXPIRED, _('Expiré')),
        (STATUS_ERROR, _('Erreur à la création')),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        'accounts.Organization', on_delete=models.CASCADE,
        related_name='fapshi_payments', verbose_name=_("Organisation"),
    )
    initiated_by = models.ForeignKey(
        'accounts.CustomUser', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name=_("Initié par"),
    )
    plan = models.ForeignKey(
        SubscriptionPlan, on_delete=models.PROTECT,
        related_name='fapshi_payments', verbose_name=_("Plan"),
    )
    billing_period = models.CharField(
        max_length=10, choices=Subscription.BILLING_PERIOD_CHOICES,
        default='monthly', verbose_name=_("Période"),
    )
    amount = models.PositiveIntegerField(verbose_name=_("Montant (XAF)"))
    currency = models.CharField(max_length=3, default='XAF', verbose_name=_("Devise"))
    external_id = models.CharField(
        max_length=100, unique=True, verbose_name=_("Référence interne (externalId)"),
    )
    fapshi_user_id = models.CharField(max_length=100, blank=True, verbose_name=_("userId Fapshi"))
    trans_id = models.CharField(
        max_length=64, unique=True, null=True, blank=True,
        verbose_name=_("Identifiant de transaction Fapshi (transId)"),
    )
    status = models.CharField(
        max_length=12, choices=STATUS_CHOICES, default=STATUS_CREATED,
        db_index=True, verbose_name=_("Statut"),
    )
    medium = models.CharField(
        max_length=30, blank=True,
        verbose_name=_("Opérateur (mobile money = MTN, orange money = Orange)"),
    )
    financial_trans_id = models.CharField(
        max_length=100, blank=True, verbose_name=_("Référence opérateur"),
    )
    payer_name = models.CharField(max_length=200, blank=True, verbose_name=_("Nom du payeur"))
    revenue = models.IntegerField(null=True, blank=True, verbose_name=_("Montant net (après frais)"))
    payment_link = models.URLField(max_length=500, blank=True, verbose_name=_("Lien de paiement"))
    error_message = models.CharField(max_length=500, blank=True, verbose_name=_("Dernière erreur"))
    last_checked_at = models.DateTimeField(null=True, blank=True, verbose_name=_("Dernière vérification"))
    date_confirmed = models.CharField(max_length=40, blank=True, verbose_name=_("Date de confirmation Fapshi"))
    activated_at = models.DateTimeField(null=True, blank=True, verbose_name=_("Abonnement activé le"))
    period_start = models.DateTimeField(null=True, blank=True, verbose_name=_("Début de période payée"))
    period_end = models.DateTimeField(null=True, blank=True, verbose_name=_("Fin de période payée"))
    subscription_payment = models.OneToOneField(
        SubscriptionPayment, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='fapshi_payment', verbose_name=_("Paiement d'abonnement"),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("Paiement Mobile Money (Fapshi)")
        verbose_name_plural = _("Paiements Mobile Money (Fapshi)")
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['organization', 'status'], name='fapshi_org_status_idx'),
            models.Index(fields=['status', 'created_at'], name='fapshi_status_created_idx'),
        ]

    def __str__(self):
        return f"{self.external_id} - {self.amount} {self.currency} - {self.status}"

    @property
    def is_final(self):
        return self.status in (self.STATUS_SUCCESSFUL, self.STATUS_EXPIRED, self.STATUS_ERROR)
