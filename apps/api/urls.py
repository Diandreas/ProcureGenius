from django.urls import path, include
from apps.core import app_updates
from . import views_stock
from rest_framework.routers import DefaultRouter
from apps.accounts.auth_api_views import ThrottledObtainAuthToken
from . import views
from . import quick_create_views
from . import views_settings
from . import views_whatsapp
from . import views_onboarding
from apps.accounts import api_views as accounts_api_views
from apps.accounts import auth_api_views
from apps.accounts import account_deletion
from apps.analytics import tracking as analytics_tracking

app_name = 'api'

# Router automatique pour ViewSets
router = DefaultRouter()
router.register(r'suppliers', views.SupplierViewSet)
router.register(r'supplier-categories', views.SupplierCategoryViewSet)
router.register(r'supplier-products', views.SupplierProductViewSet)
router.register(r'products', views.ProductViewSet)
router.register(r'product-batches', views.ProductBatchViewSet)
router.register(r'product-categories', views.ProductCategoryViewSet)
router.register(r'warehouses', views.WarehouseViewSet)
router.register(r'clients', views.ClientViewSet)
router.register(r'purchase-orders', views.PurchaseOrderViewSet)
router.register(r'invoices', views.InvoiceViewSet)
router.register(r'payments', views.PaymentViewSet, basename='payments')

# Settings and Print Templates
router.register(r'settings', views_settings.OrganizationSettingsViewSet, basename='settings')
router.register(r'print-templates', views_settings.PrintTemplateViewSet, basename='print-templates')
router.register(r'print-configurations', views_settings.PrintConfigurationViewSet, basename='print-configurations')

urlpatterns = [
    # Envoi des factures par WhatsApp (avant router.urls) + lien public signé vers le PDF
    path('invoices/<uuid:pk>/whatsapp-link/', views_whatsapp.invoice_whatsapp_link, name='invoice_whatsapp_link'),
    path('public/invoice-pdf/<str:token>/', views_whatsapp.public_invoice_pdf, name='public_invoice_pdf'),
    # Price History (before router.urls to avoid conflict)
    path('purchase-orders/items/price-history/', views.PriceHistoryView.as_view(), name='price-history'),

    # Authentication - Enhanced
    path('auth/token/', ThrottledObtainAuthToken.as_view(), name='api_token_auth'),
    path('auth/register/', auth_api_views.api_register, name='api_register'),
    path('auth/login/', auth_api_views.api_login, name='api_login'),
    path('auth/logout/', auth_api_views.api_logout, name='api_logout'),
    path('auth/verify-email/', auth_api_views.api_verify_email, name='api_verify_email'),
    path('auth/forgot-password/', auth_api_views.api_forgot_password, name='api_forgot_password'),
    path('auth/reset-password/', auth_api_views.api_reset_password, name='api_reset_password'),
    path('auth/google/', auth_api_views.api_google_login, name='api_google_login'),
    path('auth/change-password/', auth_api_views.api_change_password, name='api_change_password'),
    path('contact/', auth_api_views.api_contact, name='api_contact'),
    path('contact/config/', auth_api_views.api_contact_config, name='api_contact_config'),

    # Accounts & User management APIs
    path('accounts/profile/', accounts_api_views.api_profile, name='api_profile'),
    path('accounts/preferences/', accounts_api_views.api_user_preferences, name='api_user_preferences'),
    path('accounts/modules/', accounts_api_views.api_user_modules, name='api_user_modules'),
    path('accounts/profile-types/', accounts_api_views.api_profile_types, name='api_profile_types'),
    path('accounts/organization/settings/', accounts_api_views.api_organization_settings, name='api_organization_settings'),
    path('accounts/countries/', accounts_api_views.api_countries, name='api_countries'),
    # Suppression de compte (Google Play User Data policy / RGPD)
    path('accounts/delete-account/', account_deletion.api_delete_account, name='api_delete_account'),
    # Outils de stock : scan, inventaires physiques, réception
    path('stock/scan/', views_stock.scan, name='stock_scan'),
    path('stock/assign-barcode/', views_stock.assign_barcode, name='stock_assign_barcode'),
    path('stock/inventories/', views_stock.inventories, name='stock_inventories'),
    path('stock/inventories/<uuid:pk>/', views_stock.inventory_detail, name='stock_inventory_detail'),
    path('stock/inventories/<uuid:pk>/count/', views_stock.inventory_count, name='stock_inventory_count'),
    path('stock/inventories/<uuid:pk>/apply/', views_stock.inventory_apply, name='stock_inventory_apply'),
    path('stock/inventories/<uuid:pk>/cancel/', views_stock.inventory_cancel, name='stock_inventory_cancel'),
    path('stock/receive/', views_stock.receive, name='stock_receive'),
    path('accounts/organization/users/', accounts_api_views.api_organization_users, name='api_organization_users'),
    path('accounts/organization/users/<uuid:user_id>/', accounts_api_views.api_organization_user_detail, name='api_organization_user_detail'),
    path('accounts/organization/users/<uuid:user_id>/permissions/', accounts_api_views.api_user_permissions, name='api_user_permissions'),
    path('accounts/email-config/', accounts_api_views.email_config, name='email_config'),
    path('accounts/email-config/test/', accounts_api_views.email_config_test, name='email_config_test'),
    path('accounts/email-config/verify/', accounts_api_views.email_config_verify, name='email_config_verify'),

    # Router URLs
    path('', include(router.urls)),

    # Custom API endpoints
    path('dashboard/stats/', views.DashboardStatsView.as_view(), name='dashboard-stats'),
    path('dashboard/recent/', views.RecentActivityView.as_view(), name='recent-activity'),

    # Onboarding endpoints
    path('onboarding/check-actions/', views_onboarding.OnboardingActionsCheckView.as_view(), name='onboarding-check-actions'),

    # Quick Create endpoints (avec détection de doublons)
    path('quick-create/client/', quick_create_views.quick_create_client, name='quick-create-client'),
    path('quick-create/supplier/', quick_create_views.quick_create_supplier, name='quick-create-supplier'),
    path('quick-create/product/', quick_create_views.quick_create_product, name='quick-create-product'),

    # AI Assistant endpoints
    path('ai/', include('apps.ai_assistant.api_urls')),

    # E-Sourcing endpoints
    path('e-sourcing/', include('apps.e_sourcing.urls')),

    # Contracts endpoints
    path('contracts/', include('apps.contracts.urls')),

    # Data Migration endpoints
    path('migration/', include('apps.data_migration.urls')),

    # Reports endpoints
    path('reports/', include('apps.reports.urls')),

    # Analytics - Dashboard amélioré
    path('analytics/', include('apps.analytics.api_urls')),

    # Tracking visiteurs anonymes (public, sans auth) — ping JS depuis la landing
    path('track/', analytics_tracking.track_visit, name='track_visit'),

    # Subscriptions - Plans, quotas, billing
    path('subscriptions/', include('apps.subscriptions.urls')),

    # Mises à jour à distance des écrans de l'app mobile (public, appelé par le plugin Capgo)
    path('app-updates/check/', app_updates.check_update, name='app_updates_check'),

    # Core - Currencies and system utilities
    path('core/', include('apps.core.api_urls')),

    # Keep existing endpoints if they exist
    # path('integrations/', include('apps.integrations.api_urls')),
]