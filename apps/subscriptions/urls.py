"""
URL Configuration for Subscriptions API
"""
from django.urls import path
from . import api_views

app_name = 'subscriptions'

urlpatterns = [
    # Public endpoint - List plans
    path('plans/', api_views.list_plans, name='list_plans'),

    # Subscription status
    path('status/', api_views.get_subscription_status, name='get_subscription_status'),
    path('quotas/', api_views.get_quota_status, name='get_quota_status'),

    # Subscription management
    path('subscribe/', api_views.subscribe, name='subscribe'),
    path('start-trial/', api_views.start_trial, name='start_trial'),
    path('change-plan/', api_views.change_plan, name='change_plan'),
    path('cancel/', api_views.cancel_subscription, name='cancel_subscription'),

    # Payment history
    path('payments/', api_views.payment_history, name='payment_history'),

    # Feature access check
    path('features/<str:feature_name>/', api_views.check_feature_access, name='check_feature_access'),

    # Stripe
    path('stripe/create-checkout/', api_views.stripe_create_checkout, name='stripe_create_checkout'),
    path('manage-seats/', api_views.stripe_manage_seats, name='stripe_manage_seats'),
    path('stripe/confirm-session/', api_views.stripe_confirm_session, name='stripe_confirm_session'),
    path('stripe/webhook/', api_views.stripe_webhook, name='stripe_webhook'),
    path('stripe/portal/', api_views.stripe_portal, name='stripe_portal'),

    # Mobile Money (Fapshi : Orange Money, MTN MoMo)
    path('fapshi/initiate/', api_views.fapshi_initiate, name='fapshi_initiate'),
    path('fapshi/verify/', api_views.fapshi_verify, name='fapshi_verify'),
    path('fapshi/webhook/', api_views.fapshi_webhook, name='fapshi_webhook'),
]
