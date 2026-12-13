/**
 * Subscription API Service
 * Handles all subscription-related API calls
 */
import api from './api';
import { isNativePlatform } from '../utils/platform';

/**
 * Ouvre une page de paiement externe (Stripe Checkout, Fapshi).
 * - Web : redirection classique (retour sur /subscription/success).
 * - App native (Capacitor) : une navigation externe de la WebView part dans
 *   le navigateur système, où l'utilisateur n'est pas connecté, et l'app
 *   restait figée sur « redirection… ». On ouvre un onglet in-app
 *   (@capacitor/browser) et l'appelant suit la vérification DANS l'app.
 * Retourne true si la page a été ouverte dans l'app (pas de redirection).
 */
const ouvrirPagePaiement = async (url) => {
  if (isNativePlatform()) {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url });
      return true;
    } catch { /* plugin indisponible : redirection classique */ }
  }
  window.location.href = url;
  return false;
};

const subscriptionAPI = {
  /**
   * Get all available subscription plans (public endpoint)
   */
  getPlans: async () => {
    const response = await api.get('/subscriptions/plans/');
    return response.data;
  },

  /**
   * Get current subscription status including quotas and features
   */
  getStatus: async () => {
    const response = await api.get('/subscriptions/status/');
    return response.data;
  },

  /**
   * Get quota status only (lighter endpoint)
   */
  getQuotas: async () => {
    const response = await api.get('/subscriptions/quotas/');
    return response.data;
  },

  /**
   * Subscribe to a plan
   * @param {Object} data - Subscription data
   * @param {string} data.plan_code - Plan code (free, pro, business, enterprise)
   * @param {string} data.billing_period - Billing period (monthly, yearly)
   * @param {string} data.payment_method - Payment method (stripe, paypal, etc.)
   * @param {string} data.paypal_subscription_id - PayPal subscription ID (optional)
   */
  subscribe: async (data) => {
    const response = await api.post('/subscriptions/subscribe/', data);
    return response.data;
  },

  /**
   * Change subscription plan
   * @param {Object} data - Change plan data
   * @param {string} data.new_plan_code - New plan code
   * @param {string} data.billing_period - Billing period (optional)
   * @param {boolean} data.immediately - Change immediately or at end of period
   */
  changePlan: async (data) => {
    const response = await api.post('/subscriptions/change-plan/', data);
    return response.data;
  },

  /**
   * Cancel subscription
   * @param {Object} data - Cancellation data
   * @param {boolean} data.immediately - Cancel immediately or at end of period
   * @param {string} data.reason - Cancellation reason (optional)
   */
  cancel: async (data) => {
    const response = await api.post('/subscriptions/cancel/', data);
    return response.data;
  },

  /**
   * Get payment history
   */
  getPaymentHistory: async () => {
    const response = await api.get('/subscriptions/payments/');
    return response.data;
  },

  /**
   * Check if organization has access to a specific feature
   * @param {string} featureName - Feature name (ai_assistant, e_sourcing, etc.)
   */
  checkFeatureAccess: async (featureName) => {
    const response = await api.get(`/subscriptions/features/${featureName}/`);
    return response.data;
  },

  // ── Stripe ────────────────────────────────────────────────────────────────

  /**
   * Create a Stripe Checkout session and redirect to Stripe.
   * @param {string} planCode - Plan code (pro, business)
   * @param {string} billingPeriod - 'monthly' | 'yearly'
   */
  createStripeCheckout: async (planCode, billingPeriod = 'monthly', extraSeats = 0) => {
    const response = await api.post('/subscriptions/stripe/create-checkout/', {
      plan_code: planCode,
      billing_period: billingPeriod,
      extra_seats: extraSeats,
    });
    const data = { ...response.data };
    if (data.checkout_url) {
      data.openedInApp = await ouvrirPagePaiement(data.checkout_url);
    }
    return data;
  },

  /**
   * Ajuste le nombre de sièges supplémentaires (au-delà des inclus) sur
   * l'abonnement payant existant (proratisé via Stripe).
   */
  manageSeats: async (extraSeats) => {
    const response = await api.post('/subscriptions/manage-seats/', { extra_seats: extraSeats });
    return response.data;
  },

  /**
   * Démarre un essai (sans carte) du palier choisi, ou repasse en gratuit.
   */
  startTrial: async (planCode) => {
    const response = await api.post('/subscriptions/start-trial/', { plan_code: planCode });
    return response.data;
  },

  /**
   * Confirme et active l'abonnement après paiement, à partir du session_id.
   * Fiable même si le webhook n'est pas (encore) configuré.
   */
  confirmStripeSession: async (sessionId) => {
    const response = await api.post('/subscriptions/stripe/confirm-session/', { session_id: sessionId });
    return response.data;
  },

  // ── Mobile Money (Fapshi : Orange Money, MTN MoMo) ────────────────────────

  /**
   * Crée un paiement Mobile Money et redirige vers la page de paiement Fapshi.
   * Le montant est calculé par le serveur à partir de la formule.
   * @param {string} planCode - Plan code (pro, business)
   * @param {string} billingPeriod - 'monthly' | 'yearly'
   */
  createFapshiCheckout: async (planCode, billingPeriod = 'monthly') => {
    const response = await api.post('/subscriptions/fapshi/initiate/', {
      plan_code: planCode,
      billing_cycle: billingPeriod,
    });
    const data = { ...response.data };
    if (data.payment_url) {
      data.openedInApp = await ouvrirPagePaiement(data.payment_url);
    }
    return data;
  },

  /**
   * Vérifie (côté serveur, auprès de Fapshi) un paiement Mobile Money par sa référence.
   */
  verifyFapshiPayment: async (ref) => {
    const response = await api.get('/subscriptions/fapshi/verify/', { params: { ref } });
    return response.data;
  },

  /**
   * Open Stripe customer portal (manage billing, cancel, etc.)
   */
  openStripePortal: async () => {
    const response = await api.get('/subscriptions/stripe/portal/');
    if (response.data.portal_url) {
      window.location.href = response.data.portal_url;
    }
    return response.data;
  },
};

export default subscriptionAPI;
