from decimal import Decimal
"""Tests du paiement Mobile Money (Fapshi). Aucun appel réseau : requests est mocké.

Tests Django (TestCase) : exécutés par `manage.py test apps.subscriptions`
comme par pytest.
"""
from datetime import timedelta
from unittest.mock import patch, MagicMock

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Organization, CustomUser
from apps.subscriptions.models import (
    FapshiPayment, Subscription, SubscriptionPayment, SubscriptionPlan,
)

FAPSHI_ON = dict(
    FAPSHI_API_USER='test-user', FAPSHI_API_KEY='test-key', FAPSHI_ENV='sandbox',
    FAPSHI_WEBHOOK_SECRET='', FRONTEND_URL='https://app.example.test',
)
REQUEST = 'apps.subscriptions.fapshi_service.requests.request'
RECEIPT = 'apps.core.email_utils.send_subscription_receipt_email'


def http(data, status=200):
    resp = MagicMock()
    resp.status_code = status
    resp.json.return_value = data
    return resp


class FapshiBase(TestCase):
    def setUp(self):
        self.free = SubscriptionPlan.objects.create(
            code='free', name='Libre', description='Gratuit', price_monthly=0, currency='XAF',
        )
        self.pro = SubscriptionPlan.objects.create(
            code='pro', name='Pro', description='Pro', price_monthly=3500, price_yearly=35000,
            currency='XAF', has_ai_assistant=True, has_purchase_orders=True, has_suppliers=True,
        )
        self.business = SubscriptionPlan.objects.create(
            code='business', name='Business', description='Business', price_monthly=10000,
            currency='XAF',
        )
        self.org = Organization.objects.create(name='Org Mobile Money')
        self.user = CustomUser.objects.create_user(
            username='mm-admin', email='admin@mm.test', password='x-pass-123',
            organization=self.org, role='admin',
        )
        now = timezone.now()
        self.sub = Subscription.objects.create(
            organization=self.org, plan=self.pro, status='trial', billing_period='monthly',
            trial_ends_at=now + timedelta(days=5),
            current_period_start=now, current_period_end=now + timedelta(days=5),
        )
        self.api = APIClient()
        self.api.force_authenticate(user=self.user)

    def initiate(self, trans_id='abc123XYZ', **body):
        payload = {'plan_code': 'pro', 'billing_cycle': 'monthly'}
        payload.update(body)
        with patch(REQUEST, return_value=http({
            'message': 'Request successful', 'link': f'https://checkout.fapshi.com/pay/{trans_id}',
            'transId': trans_id, 'dateInitiated': '2026-12-13',
        })) as req:
            resp = self.api.post('/api/v1/subscriptions/fapshi/initiate/', payload, format='json')
        return resp, req

    def status_data(self, payment, status='SUCCESSFUL', **overrides):
        data = {
            'transId': payment.trans_id, 'status': status, 'medium': 'orange money',
            'serviceName': 'Procura', 'transType': 'Collection', 'amount': payment.amount,
            'revenue': payment.amount - 105, 'payerName': 'Jean', 'email': 'admin@mm.test',
            'externalId': payment.external_id, 'userId': payment.fapshi_user_id,
            'financialTransId': 'OM123456', 'dateInitiated': '2026-12-13', 'dateConfirmed': '2026-12-13',
        }
        data.update(overrides)
        return data


@override_settings(FAPSHI_API_USER='', FAPSHI_API_KEY='')
class FapshiDisabledTests(FapshiBase):
    def test_missing_keys_disable_the_feature(self):
        resp = self.api.get('/api/v1/subscriptions/plans/')
        self.assertFalse(resp.data['payment_providers']['mobile_money'])
        status_resp = self.api.get('/api/v1/subscriptions/status/')
        self.assertFalse(status_resp.data['payment_providers']['mobile_money'])

        with patch(REQUEST) as req:
            resp = self.api.post('/api/v1/subscriptions/fapshi/initiate/',
                                 {'plan_code': 'pro', 'billing_cycle': 'monthly'}, format='json')
        self.assertEqual(resp.status_code, 503)
        self.assertTrue(resp.data['disabled'])
        req.assert_not_called()
        self.assertFalse(FapshiPayment.objects.exists())


@override_settings(**FAPSHI_ON)
class FapshiInitiateTests(FapshiBase):
    def test_flag_enabled_with_keys(self):
        resp = self.api.get('/api/v1/subscriptions/plans/')
        self.assertTrue(resp.data['payment_providers']['mobile_money'])

    def test_amount_computed_server_side_and_client_amount_ignored(self):
        resp, req = self.initiate(amount=100, price=1)  # montant falsifié par le client
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data['amount'], 3500)
        self.assertEqual(resp.data['payment_url'], 'https://checkout.fapshi.com/pay/abc123XYZ')

        method, url = req.call_args.args
        kwargs = req.call_args.kwargs
        self.assertEqual((method, url), ('POST', 'https://sandbox.fapshi.com/initiate-pay'))
        self.assertEqual(kwargs['json']['amount'], 3500)
        self.assertEqual(kwargs['headers']['apiuser'], 'test-user')
        self.assertEqual(kwargs['headers']['apikey'], 'test-key')
        self.assertTrue(kwargs['timeout'])
        ref = resp.data['ref']
        self.assertEqual(kwargs['json']['externalId'], ref)
        self.assertEqual(
            kwargs['json']['redirectUrl'],
            f'https://app.example.test/subscription/success?provider=fapshi&ref={ref}',
        )
        self.assertRegex(kwargs['json']['userId'], r'^[A-Za-z0-9\-_]{1,100}$')

        p = FapshiPayment.objects.get(external_id=ref)
        self.assertEqual((p.amount, p.trans_id, p.status), (3500, 'abc123XYZ', 'CREATED'))
        self.assertIsNone(p.activated_at)
        # Rien n'est activé tant que Fapshi n'a pas confirmé.
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'trial')

    @override_settings(FAPSHI_ENV='live')
    def test_yearly_amount_and_live_url(self):
        resp, req = self.initiate(billing_cycle='yearly')
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(req.call_args.args[1], 'https://live.fapshi.com/initiate-pay')
        self.assertEqual(req.call_args.kwargs['json']['amount'], 35000)

    def test_same_purchase_reuses_open_link(self):
        first, _ = self.initiate()
        second, req = self.initiate(trans_id='zzz999ZZZ')
        self.assertEqual(first.data['ref'], second.data['ref'])
        req.assert_not_called()
        self.assertEqual(FapshiPayment.objects.count(), 1)

    def test_invalid_period_and_unsupported_currency_rejected(self):
        resp, req = self.initiate(billing_cycle='weekly')
        self.assertEqual(resp.status_code, 400)
        self.pro.currency = 'USD'
        self.pro.save()
        resp, req = self.initiate()
        self.assertEqual(resp.status_code, 400)
        req.assert_not_called()

    def test_eur_plan_converted_to_xaf(self):
        from apps.subscriptions import fapshi_service as fs
        self.assertEqual(fs.xaf_price(Decimal('5.30'), 'EUR'), 3500)   # 3 476,57 -> 3 500
        self.assertEqual(fs.xaf_price(Decimal('15.00'), 'EUR'), 9900)  # 9 839,36 -> 9 900
        self.assertEqual(fs.xaf_price(Decimal('3500'), 'XAF'), 3500)
        self.assertIsNone(fs.xaf_price(0, 'EUR'))
        self.assertIsNone(fs.xaf_price(10, 'USD'))
        self.pro.currency = 'EUR'
        self.pro.price_monthly = Decimal('5.30')
        self.pro.save()
        self.assertEqual(fs.compute_amount(self.pro, 'monthly'), 3500)

    def test_plans_list_exposes_mobile_money_price(self):
        self.pro.currency = 'EUR'
        self.pro.price_monthly = Decimal('5.30')
        self.pro.save()
        resp = self.client.get('/api/v1/subscriptions/plans/')
        pro = next(p for p in resp.json()['plans'] if p['code'] == self.pro.code)
        self.assertEqual(pro['mobile_money_price_monthly'], 3500)

    def test_refused_when_card_subscription_active(self):
        self.sub.stripe_subscription_id = 'sub_live_1'
        self.sub.save()
        resp, req = self.initiate()
        self.assertEqual(resp.status_code, 400)
        req.assert_not_called()

    def test_fapshi_error_is_reported_without_leaking(self):
        with patch(REQUEST, return_value=http({'message': 'Invalid API credentials'}, status=403)):
            resp = self.api.post('/api/v1/subscriptions/fapshi/initiate/',
                                 {'plan_code': 'pro', 'billing_cycle': 'monthly'}, format='json')
        self.assertEqual(resp.status_code, 502)
        self.assertNotIn('credentials', str(resp.data))
        self.assertEqual(FapshiPayment.objects.get().status, 'ERROR')


@override_settings(**FAPSHI_ON)
class FapshiVerifyTests(FapshiBase):
    def setUp(self):
        super().setUp()
        resp, _ = self.initiate()
        self.payment = FapshiPayment.objects.get(external_id=resp.data['ref'])

    def verify(self, data):
        FapshiPayment.objects.filter(pk=self.payment.pk).update(last_checked_at=None)
        with patch(REQUEST, return_value=http(data)) as req:
            resp = self.api.get('/api/v1/subscriptions/fapshi/verify/', {'ref': self.payment.external_id})
        return resp, req

    def test_verify_activates_exactly_once(self):
        with patch(RECEIPT) as receipt:
            with self.captureOnCommitCallbacks(execute=True):
                resp, req = self.verify(self.status_data(self.payment))
            self.assertEqual(resp.status_code, 200)
            self.assertTrue(resp.data['activated'])
            self.assertEqual(req.call_args.args, ('GET', 'https://sandbox.fapshi.com/payment-status/abc123XYZ'))
            self.assertNotIn('json', req.call_args.kwargs)  # jamais de corps sur un GET

            self.sub.refresh_from_db()
            self.assertEqual((self.sub.plan.code, self.sub.status, self.sub.payment_method),
                             ('pro', 'active', 'fapshi'))
            first_end = self.sub.current_period_end
            self.assertGreater(first_end, timezone.now() + timedelta(days=29))

            with self.captureOnCommitCallbacks(execute=True):
                resp, req = self.verify(self.status_data(self.payment))
            # Paiement déjà activé : plus aucun appel à Fapshi, aucune prolongation.
            req.assert_not_called()
            self.sub.refresh_from_db()
            self.assertEqual(self.sub.current_period_end, first_end)

        pay = SubscriptionPayment.objects.get(subscription=self.sub)
        self.assertEqual((int(pay.amount), pay.currency, pay.payment_method, pay.status),
                         (3500, 'XAF', 'fapshi', 'completed'))
        receipt.assert_called_once()
        self.assertEqual(receipt.call_args.args[4], 'XAF')
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.subscription_payment_id, pay.id)
        self.assertEqual(self.payment.medium, 'orange money')

    def test_amount_or_reference_mismatch_does_not_activate(self):
        resp, _ = self.verify(self.status_data(self.payment, amount=100))
        self.assertFalse(resp.data['activated'])
        resp, _ = self.verify(self.status_data(self.payment, externalId='sub-autre'))
        self.assertFalse(resp.data['activated'])
        resp, _ = self.verify({k: v for k, v in self.status_data(self.payment).items() if k != 'externalId'})
        self.assertFalse(resp.data['activated'])
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'trial')
        self.assertFalse(SubscriptionPayment.objects.exists())

    def test_pending_then_failed_then_success(self):
        resp, _ = self.verify(self.status_data(self.payment, status='PENDING'))
        self.assertEqual(resp.data['status'], 'PENDING')
        resp, _ = self.verify(self.status_data(self.payment, status='FAILED'))
        self.assertEqual(resp.data['status'], 'FAILED')
        self.assertFalse(resp.data['activated'])
        # Un lien de paiement se retente : FAILED -> SUCCESSFUL est accepté.
        resp, _ = self.verify(self.status_data(self.payment))
        self.assertTrue(resp.data['activated'])

    def test_success_never_goes_back(self):
        self.verify(self.status_data(self.payment))
        self.payment.refresh_from_db()
        from apps.subscriptions.fapshi_service import apply_status
        apply_status(self.payment, self.status_data(self.payment, status='FAILED'))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, 'SUCCESSFUL')

    def test_status_polling_is_throttled(self):
        self.verify(self.status_data(self.payment, status='PENDING'))
        with patch(REQUEST) as req:
            self.api.get('/api/v1/subscriptions/fapshi/verify/', {'ref': self.payment.external_id})
        req.assert_not_called()

    def test_other_organization_cannot_verify(self):
        other = Organization.objects.create(name='Autre')
        intruder = CustomUser.objects.create_user(
            username='intrus', email='i@x.test', password='x-pass-123', organization=other,
        )
        client = APIClient()
        client.force_authenticate(user=intruder)
        with patch(REQUEST) as req:
            resp = client.get('/api/v1/subscriptions/fapshi/verify/', {'ref': self.payment.external_id})
        self.assertEqual(resp.status_code, 404)
        req.assert_not_called()

    def test_early_renewal_extends_from_period_end(self):
        self.verify(self.status_data(self.payment))
        self.sub.refresh_from_db()
        first_end = self.sub.current_period_end
        resp, _ = self.initiate(trans_id='def456UVW')
        renewal = FapshiPayment.objects.get(external_id=resp.data['ref'])
        self.assertNotEqual(renewal.pk, self.payment.pk)
        FapshiPayment.objects.filter(pk=renewal.pk).update(last_checked_at=None)
        with patch(REQUEST, return_value=http(self.status_data(renewal))):
            self.api.get('/api/v1/subscriptions/fapshi/verify/', {'ref': renewal.external_id})
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.current_period_end, first_end + timedelta(days=30))
        self.assertEqual(SubscriptionPayment.objects.filter(subscription=self.sub).count(), 2)


@override_settings(**FAPSHI_ON)
class FapshiWebhookTests(FapshiBase):
    url = '/api/v1/subscriptions/fapshi/webhook/'

    def setUp(self):
        super().setUp()
        resp, _ = self.initiate()
        self.payment = FapshiPayment.objects.get(external_id=resp.data['ref'])
        self.anon = APIClient()

    def test_forged_success_body_with_real_failed_status_does_not_activate(self):
        forged = self.status_data(self.payment, status='SUCCESSFUL')
        with patch(REQUEST, return_value=http(self.status_data(self.payment, status='FAILED'))) as req:
            resp = self.anon.post(self.url, forged, format='json')
        self.assertEqual(resp.status_code, 200)
        req.assert_called_once()  # le statut a été re-vérifié chez Fapshi
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, 'FAILED')
        self.assertIsNone(self.payment.activated_at)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'trial')
        self.assertFalse(SubscriptionPayment.objects.exists())

    def test_duplicate_webhook_is_idempotent(self):
        body = self.status_data(self.payment)
        with patch(RECEIPT) as receipt:
            for _ in range(3):
                with self.captureOnCommitCallbacks(execute=True):
                    with patch(REQUEST, return_value=http(body)):
                        resp = self.anon.post(self.url, body, format='json')
                self.assertEqual(resp.status_code, 200)
        self.assertEqual(SubscriptionPayment.objects.filter(subscription=self.sub).count(), 1)
        receipt.assert_called_once()
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.payment_method, 'fapshi')

    def test_unknown_transaction_ignored(self):
        with patch(REQUEST) as req:
            resp = self.anon.post(self.url, {'transId': 'unknown99', 'status': 'SUCCESSFUL'}, format='json')
        self.assertEqual(resp.status_code, 200)
        req.assert_not_called()

    @override_settings(FAPSHI_WEBHOOK_SECRET='s3cr3t-wh')
    def test_webhook_secret_enforced(self):
        body = self.status_data(self.payment)
        with patch(REQUEST, return_value=http(body)) as req:
            resp = self.anon.post(self.url, body, format='json')
            self.assertEqual(resp.status_code, 403)
            resp = self.anon.post(self.url, body, format='json', HTTP_X_WH_SECRET='wrong')
            self.assertEqual(resp.status_code, 403)
            req.assert_not_called()
            resp = self.anon.post(self.url, body, format='json', HTTP_X_WH_SECRET='s3cr3t-wh')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data['activated'])

    def test_unauthenticated_webhook_flood_is_throttled(self):
        # Sans secret configuré : des webhooks en rafale ne doivent pas épuiser
        # le quota payment-status de Fapshi (6/min par transaction).
        body = self.status_data(self.payment, status='PENDING')
        with patch(REQUEST, return_value=http(body)) as req:
            for _ in range(5):
                resp = self.anon.post(self.url, body, format='json')
                self.assertEqual(resp.status_code, 200)
        self.assertEqual(req.call_count, 1)

    @override_settings(FAPSHI_WEBHOOK_SECRET='s3cr3t-wh')
    def test_authenticated_webhook_bypasses_throttle(self):
        FapshiPayment.objects.filter(pk=self.payment.pk).update(last_checked_at=timezone.now())
        body = self.status_data(self.payment)
        with patch(REQUEST, return_value=http(body)) as req:
            resp = self.anon.post(self.url, body, format='json', HTTP_X_WH_SECRET='s3cr3t-wh')
        req.assert_called_once()
        self.assertTrue(resp.data['activated'])

    def test_fapshi_down_still_answers_200(self):
        import requests as real_requests
        with patch(REQUEST, side_effect=real_requests.Timeout()):
            resp = self.anon.post(self.url, self.status_data(self.payment), format='json')
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.data['verified'])


@override_settings(**FAPSHI_ON)
class FapshiLifecycleTests(FapshiBase):
    def test_reconcile_recovers_lost_webhook(self):
        resp, _ = self.initiate()
        payment = FapshiPayment.objects.get(external_id=resp.data['ref'])
        FapshiPayment.objects.filter(pk=payment.pk).update(created_at=timezone.now() - timedelta(minutes=10))
        with patch(REQUEST, return_value=http(self.status_data(payment))), \
                patch('apps.subscriptions.management.commands.fapshi_reconcile.time.sleep'):
            call_command('fapshi_reconcile', stdout=MagicMock())
        payment.refresh_from_db()
        self.assertIsNotNone(payment.activated_at)

    def test_reconcile_expires_old_links(self):
        resp, _ = self.initiate()
        payment = FapshiPayment.objects.get(external_id=resp.data['ref'])
        FapshiPayment.objects.update(created_at=timezone.now() - timedelta(hours=30))
        with patch(REQUEST, return_value=http(self.status_data(payment, status='CREATED'))) as req, \
                patch('apps.subscriptions.management.commands.fapshi_reconcile.time.sleep'):
            call_command('fapshi_reconcile', stdout=MagicMock())
        req.assert_called_once()  # une dernière vérification avant de clore
        self.assertEqual(FapshiPayment.objects.get().status, 'EXPIRED')

    def test_reconcile_last_check_recovers_success_before_expiring(self):
        resp, _ = self.initiate()
        payment = FapshiPayment.objects.get(external_id=resp.data['ref'])
        FapshiPayment.objects.update(created_at=timezone.now() - timedelta(hours=30),
                                     last_checked_at=timezone.now())
        with patch(REQUEST, return_value=http(self.status_data(payment))), \
                patch('apps.subscriptions.management.commands.fapshi_reconcile.time.sleep'):
            call_command('fapshi_reconcile', stdout=MagicMock())
        payment.refresh_from_db()
        self.assertEqual(payment.status, 'SUCCESSFUL')
        self.assertIsNotNone(payment.activated_at)

    def test_reconcile_keeps_old_link_open_when_fapshi_down(self):
        import requests as real_requests
        self.initiate()
        FapshiPayment.objects.update(created_at=timezone.now() - timedelta(hours=30))
        with patch(REQUEST, side_effect=real_requests.Timeout()):
            call_command('fapshi_reconcile', stdout=MagicMock())
        self.assertEqual(FapshiPayment.objects.get().status, 'CREATED')

    def test_two_paid_links_both_credited(self):
        # Deux liens payés pour le même plan : les deux périodes s'additionnent.
        r1, _ = self.initiate(trans_id='aaa111BBB')
        p1 = FapshiPayment.objects.get(external_id=r1.data['ref'])
        FapshiPayment.objects.filter(pk=p1.pk).update(status='FAILED')  # force un 2e lien
        r2, _ = self.initiate(trans_id='ccc222DDD')
        p2 = FapshiPayment.objects.get(external_id=r2.data['ref'])
        self.assertNotEqual(p1.pk, p2.pk)
        from apps.subscriptions.fapshi_service import apply_status
        apply_status(p1, self.status_data(p1))
        apply_status(p2, self.status_data(p2))
        self.sub.refresh_from_db()
        self.assertGreater(self.sub.current_period_end, timezone.now() + timedelta(days=59))

    def test_link_paid_after_card_subscription_is_not_applied(self):
        resp, _ = self.initiate()
        payment = FapshiPayment.objects.get(external_id=resp.data['ref'])
        # Entre-temps, l'organisation a souscrit par carte.
        Subscription.objects.filter(pk=self.sub.pk).update(
            stripe_subscription_id='sub_card', status='active', plan=self.business,
            payment_method='stripe',
        )
        from apps.subscriptions.fapshi_service import apply_status
        updated = apply_status(payment, self.status_data(payment))
        self.assertEqual(updated.status, 'SUCCESSFUL')
        self.assertIsNone(updated.activated_at)
        self.assertIn('carte', updated.error_message)
        self.sub.refresh_from_db()
        self.assertEqual((self.sub.plan.code, self.sub.stripe_subscription_id), ('business', 'sub_card'))
        self.assertFalse(SubscriptionPayment.objects.exists())

    def test_past_due_without_start_date_has_no_endless_grace(self):
        Subscription.objects.filter(pk=self.sub.pk).update(status='past_due', past_due_since=None)
        self.sub.refresh_from_db()
        self.assertFalse(self.sub.is_active_or_trial)

    def _paid_sub(self, end):
        self.sub.status = 'active'
        self.sub.payment_method = 'fapshi'
        self.sub.current_period_start = end - timedelta(days=30)
        self.sub.current_period_end = end
        self.sub.save()

    def test_ended_period_goes_past_due_then_free(self):
        self._paid_sub(timezone.now() - timedelta(days=1))
        call_command('fapshi_reconcile', stdout=MagicMock())
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.status, 'past_due')
        self.assertTrue(self.sub.is_active_or_trial)  # accès conservé pendant la grâce

        Subscription.objects.filter(pk=self.sub.pk).update(current_period_end=timezone.now() - timedelta(days=5))
        call_command('fapshi_reconcile', stdout=MagicMock())
        self.sub.refresh_from_db()
        self.assertEqual((self.sub.plan.code, self.sub.status), ('free', 'active'))

    def test_paid_period_protected_from_start_trial_free(self):
        self._paid_sub(timezone.now() + timedelta(days=20))
        resp = self.api.post('/api/v1/subscriptions/start-trial/', {'plan_code': 'free'}, format='json')
        self.assertEqual(resp.status_code, 400)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.plan.code, 'pro')

    def test_change_to_free_schedules_end_of_paid_period(self):
        self._paid_sub(timezone.now() + timedelta(days=20))
        resp = self.api.post('/api/v1/subscriptions/change-plan/', {'new_plan_code': 'free'}, format='json')
        self.assertEqual(resp.status_code, 200, resp.data)
        self.sub.refresh_from_db()
        self.assertEqual(self.sub.plan.code, 'pro')
        self.assertIsNotNone(self.sub.cancelled_at)

    def test_upgrade_requires_payment(self):
        self._paid_sub(timezone.now() + timedelta(days=20))
        resp = self.api.post('/api/v1/subscriptions/change-plan/', {'new_plan_code': 'business'}, format='json')
        self.assertEqual(resp.status_code, 402)
