"""Tests des corrections Stripe (diagnostic des paiements). Stripe est mocké :
aucun appel réseau. Tests Django (TestCase), exécutés aussi par pytest."""
from datetime import timedelta
from unittest.mock import patch, MagicMock

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Organization, CustomUser
from apps.subscriptions.models import Subscription, SubscriptionPayment, SubscriptionPlan
from apps.subscriptions.serializers import SubscriptionSerializer
from apps.subscriptions.stripe_service import StripeService, _invoice_subscription_id

STRIPE_ON = dict(STRIPE_SECRET_KEY='sk_test_dummy', STRIPE_WEBHOOK_SECRET='whsec_dummy',
                 FRONTEND_URL='https://app.example.test')


class StripeBase(TestCase):
    def setUp(self):
        cache.clear()
        self.free = SubscriptionPlan.objects.create(
            code='free', name='Libre', description='Gratuit', price_monthly=0, currency='XAF',
        )
        self.pro = SubscriptionPlan.objects.create(
            code='pro', name='Pro', description='Pro', price_monthly=3500, price_yearly=35000,
            currency='XAF', stripe_price_id_monthly='price_pro_m', stripe_price_id_yearly='price_pro_y',
        )
        self.business = SubscriptionPlan.objects.create(
            code='business', name='Business', description='Business', price_monthly=10000,
            currency='XAF', stripe_price_id_monthly='price_biz_m',
        )
        self.org = Organization.objects.create(name='Org Stripe')
        self.user = CustomUser.objects.create_user(
            username='stripe-admin', email='admin@stripe.test', password='x-pass-123',
            organization=self.org, role='admin',
        )
        now = timezone.now()
        self.sub = Subscription.objects.create(
            organization=self.org, plan=self.pro, status='trial', billing_period='monthly',
            trial_ends_at=now - timedelta(days=1),
            current_period_start=now - timedelta(days=31), current_period_end=now - timedelta(days=1),
        )
        self.api = APIClient()
        self.api.force_authenticate(user=self.user)

    def ts(self, delta_days=0):
        return int((timezone.now() + timedelta(days=delta_days)).timestamp())


@override_settings(**STRIPE_ON)
class CheckoutCompletedTests(StripeBase):
    def session(self, **over):
        s = {
            'id': 'cs_test_1',
            'metadata': {'organization_id': str(self.org.id), 'plan_code': 'pro',
                         'billing_period': 'monthly', 'extra_seats': '0', 'price_id': 'price_pro_m'},
            # Objet développé (expand=['subscription']) comme dans confirm-session.
            'subscription': {'id': 'sub_123', 'object': 'subscription',
                             'current_period_start': self.ts(0), 'current_period_end': self.ts(30)},
            'customer': {'id': 'cus_123', 'object': 'customer'},
            'currency': 'xaf', 'amount_total': 3500, 'invoice': 'in_1', 'payment_intent': None,
            'payment_status': 'paid', 'status': 'complete',
        }
        s.update(over)
        return s

    @patch('apps.subscriptions.stripe_service.StripeService._send_receipt_email')
    @patch('apps.subscriptions.stripe_service.stripe.Invoice.retrieve',
           return_value={'invoice_pdf': 'https://pay.stripe.com/x.pdf', 'hosted_invoice_url': 'https://pay.stripe.com/x'})
    @patch('apps.subscriptions.stripe_service.stripe.Subscription.retrieve')
    def test_expanded_session_stores_ids_and_xaf_amount(self, sub_retrieve, _inv, receipt):
        self.sub.cancelled_at = timezone.now()
        self.sub.save()
        StripeService._handle_checkout_completed(self.session())
        sub_retrieve.assert_not_called()  # l'objet développé suffit

        self.sub.refresh_from_db()
        self.assertEqual(self.sub.stripe_subscription_id, 'sub_123')
        self.assertEqual(self.sub.stripe_customer_id, 'cus_123')
        self.assertEqual(self.sub.stripe_price_id, 'price_pro_m')
        self.assertEqual((self.sub.status, self.sub.payment_method), ('active', 'stripe'))
        self.assertIsNone(self.sub.cancelled_at)
        self.assertGreater(self.sub.current_period_end, timezone.now() + timedelta(days=29))

        pay = SubscriptionPayment.objects.get(transaction_id='in_1')
        self.assertEqual((int(pay.amount), pay.currency), (3500, 'XAF'))  # pas 35, pas EUR
        receipt.assert_called_once()
        self.assertEqual(receipt.call_args.args[1:3], (3500, 'XAF'))

        # confirm-session + webhook : une seule ligne, un seul reçu.
        StripeService._handle_checkout_completed(self.session())
        self.assertEqual(SubscriptionPayment.objects.filter(transaction_id='in_1').count(), 1)
        receipt.assert_called_once()

    @patch('apps.subscriptions.stripe_service.StripeService._send_receipt_email')
    @patch('apps.subscriptions.stripe_service.stripe.Invoice.retrieve', return_value={})
    def test_price_id_derived_when_metadata_missing(self, _inv, _receipt):
        session = self.session(subscription='', customer='cus_9')
        del session['metadata']['price_id']
        session['metadata']['billing_period'] = 'yearly'
        StripeService._handle_checkout_completed(session)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.stripe_price_id, 'price_pro_y')
        self.assertEqual(self.sub.stripe_customer_id, 'cus_9')


@override_settings(**STRIPE_ON)
class CheckoutViewTests(StripeBase):
    url = '/api/v1/subscriptions/stripe/create-checkout/'

    def test_existing_stripe_subscription_gets_409(self):
        self.sub.stripe_subscription_id = 'sub_live'
        self.sub.save()
        with patch('apps.subscriptions.stripe_service.stripe.checkout.Session.create') as create:
            resp = self.api.post(self.url, {'plan_code': 'business'}, format='json')
        self.assertEqual(resp.status_code, 409)
        self.assertTrue(resp.data['use_change_plan'])
        create.assert_not_called()

    def test_invalid_billing_period_rejected(self):
        resp = self.api.post(self.url, {'plan_code': 'pro', 'billing_period': 'weekly'}, format='json')
        self.assertEqual(resp.status_code, 400)

    @patch('apps.subscriptions.stripe_service.stripe.checkout.Session.create')
    @patch('apps.subscriptions.stripe_service.stripe.Customer.create', return_value=MagicMock(id='cus_new'))
    def test_customer_saved_and_idempotency_key_sent(self, cust_create, sess_create):
        sess_create.return_value = MagicMock(url='https://checkout.stripe.com/c', id='cs_1')
        resp = self.api.post(self.url, {'plan_code': 'pro', 'billing_period': 'monthly'}, format='json')
        self.assertEqual(resp.status_code, 200, resp.data)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.stripe_customer_id, 'cus_new')
        kwargs = sess_create.call_args.kwargs
        self.assertTrue(kwargs['idempotency_key'].startswith(f'checkout-{self.org.id}-pro-monthly-'))
        self.assertEqual(kwargs['metadata']['price_id'], 'price_pro_m')
        self.assertIn('idempotency_key', cust_create.call_args.kwargs)

    @patch('apps.subscriptions.stripe_service.stripe.checkout.Session.create', side_effect=Exception('sk_test_secret boom'))
    @patch('apps.subscriptions.stripe_service.stripe.Customer.create', return_value=MagicMock(id='cus_new'))
    def test_stripe_error_not_leaked(self, _c, _s):
        resp = self.api.post(self.url, {'plan_code': 'pro'}, format='json')
        self.assertEqual(resp.status_code, 502)
        self.assertNotIn('boom', str(resp.data))

    @patch('stripe.checkout.Session.retrieve')
    def test_confirm_session_without_metadata_forbidden(self, retrieve):
        retrieve.return_value = {'id': 'cs_x', 'metadata': {}, 'payment_status': 'paid', 'status': 'complete'}
        resp = self.api.post('/api/v1/subscriptions/stripe/confirm-session/', {'session_id': 'cs_x'}, format='json')
        self.assertEqual(resp.status_code, 403)


@override_settings(**STRIPE_ON)
class WebhookTests(StripeBase):
    url = '/api/v1/subscriptions/stripe/webhook/'

    def event(self, evt_id='evt_1'):
        return {'id': evt_id, 'type': 'customer.subscription.deleted', 'data': {'object': {'id': 'sub_x'}}}

    def test_failed_processing_returns_500_and_retry_is_processed(self):
        with patch('stripe.Webhook.construct_event', return_value=self.event()), \
                patch.object(StripeService, '_handle_subscription_deleted', side_effect=RuntimeError('db down')):
            resp = APIClient().post(self.url, b'{}', content_type='application/json', HTTP_STRIPE_SIGNATURE='t=1')
        self.assertEqual(resp.status_code, 500)
        self.assertNotIn('db down', str(resp.data))

        with patch('stripe.Webhook.construct_event', return_value=self.event()), \
                patch.object(StripeService, '_handle_subscription_deleted') as handler:
            resp = APIClient().post(self.url, b'{}', content_type='application/json', HTTP_STRIPE_SIGNATURE='t=1')
            self.assertEqual(resp.status_code, 200)
            handler.assert_called_once()  # le rejeu n'est plus ignoré comme doublon
            # … mais un vrai doublon après succès l'est.
            APIClient().post(self.url, b'{}', content_type='application/json', HTTP_STRIPE_SIGNATURE='t=1')
            handler.assert_called_once()

    def test_bad_signature_400(self):
        import stripe
        with patch('stripe.Webhook.construct_event',
                   side_effect=stripe.error.SignatureVerificationError('bad', 'sig')):
            resp = APIClient().post(self.url, b'{}', content_type='application/json', HTTP_STRIPE_SIGNATURE='x')
        self.assertEqual(resp.status_code, 400)

    @override_settings(STRIPE_WEBHOOK_SECRET='')
    def test_missing_secret_503(self):
        resp = APIClient().post(self.url, b'{}', content_type='application/json')
        self.assertEqual(resp.status_code, 503)


@override_settings(**STRIPE_ON)
class InvoiceAndSubscriptionSyncTests(StripeBase):
    def setUp(self):
        super().setUp()
        self.sub.status = 'active'
        self.sub.payment_method = 'stripe'
        self.sub.stripe_subscription_id = 'sub_live'
        self.sub.save()

    def test_basil_invoice_format_is_understood(self):
        invoice = {
            'id': 'in_basil', 'amount_paid': 3500, 'currency': 'xaf',
            'parent': {'subscription_details': {'subscription': 'sub_live'}},
            'payments': {'data': [{'payment': {'payment_intent': 'pi_basil'}}]},
        }
        self.assertEqual(_invoice_subscription_id(invoice), 'sub_live')
        stripe_sub = {'items': {'data': [{'current_period_start': self.ts(0), 'current_period_end': self.ts(30)}]}}
        with patch('apps.subscriptions.stripe_service.stripe.Subscription.retrieve', return_value=stripe_sub), \
                patch.object(StripeService, '_send_receipt_email'):
            StripeService._handle_payment_succeeded(invoice)
        pay = SubscriptionPayment.objects.get(transaction_id='in_basil')
        self.assertEqual((int(pay.amount), pay.stripe_payment_intent_id), (3500, 'pi_basil'))
        self.sub.refresh_from_db()
        self.assertGreater(self.sub.current_period_end, timezone.now() + timedelta(days=29))

    def test_status_mapping(self):
        StripeService._handle_subscription_updated({'id': 'sub_live', 'status': 'trialing'})
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'active')
        StripeService._handle_subscription_updated({'id': 'sub_live', 'status': 'canceled'})
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'active')  # attend customer.subscription.deleted

    def test_cancel_flag_set_then_cleared(self):
        StripeService._handle_subscription_updated({'id': 'sub_live', 'status': 'active', 'cancel_at_period_end': True})
        self.sub.refresh_from_db()
        self.assertIsNotNone(self.sub.cancelled_at)
        StripeService._handle_subscription_updated({'id': 'sub_live', 'status': 'active', 'cancel_at_period_end': False})
        self.sub.refresh_from_db()
        self.assertIsNone(self.sub.cancelled_at)

    def test_incomplete_expired_downgrades(self):
        StripeService._handle_subscription_updated({'id': 'sub_live', 'status': 'incomplete_expired'})
        self.sub.refresh_from_db()
        self.assertEqual((self.sub.plan.code, self.sub.stripe_subscription_id), ('free', ''))

    def test_past_due_keeps_access_during_grace(self):
        self.sub.status = 'past_due'
        self.sub.save()
        self.assertIsNotNone(self.sub.past_due_since)
        self.assertTrue(self.sub.is_active_or_trial)
        Subscription.objects.filter(pk=self.sub.pk).update(past_due_since=timezone.now() - timedelta(days=8))
        self.sub.refresh_from_db()
        self.assertFalse(self.sub.is_active_or_trial)
        self.sub.status = 'active'
        self.sub.save(update_fields=['status'])
        self.sub.refresh_from_db()
        self.assertIsNone(self.sub.past_due_since)

    def test_cancel_stripe_failure_does_not_cancel_locally(self):
        with patch('apps.subscriptions.stripe_service.stripe.Subscription.modify', side_effect=Exception('down')):
            resp = self.api.post('/api/v1/subscriptions/cancel/', {}, format='json')
        self.assertEqual(resp.status_code, 502)
        self.sub.refresh_from_db()
        self.assertIsNone(self.sub.cancelled_at)

    def test_serializer_flags(self):
        data = SubscriptionSerializer(self.sub).data
        self.assertTrue(data['has_stripe_subscription'])
        self.assertFalse(data['has_paid_mobile_money_period'])


class NonStripeCancelTests(StripeBase):
    @override_settings(STRIPE_SECRET_KEY='')
    def test_cancel_trial_without_stripe_config(self):
        resp = self.api.post('/api/v1/subscriptions/cancel/', {}, format='json')
        self.assertEqual(resp.status_code, 200)

    def test_new_subscription_not_marked_stripe(self):
        org = Organization.objects.create(name='Neuve')
        sub = Subscription.start_for_new_organization(org)
        self.assertNotEqual(sub.payment_method, 'stripe')
        self.assertFalse(SubscriptionSerializer(sub).data['has_stripe_subscription'])
