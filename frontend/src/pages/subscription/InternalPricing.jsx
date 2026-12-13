import React, { useEffect, useState } from 'react';
import {
  Box, Container, Typography, Button, Grid, Chip,
  Stack, CircularProgress, ToggleButtonGroup, ToggleButton, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField,
} from '@mui/material';
import { Check, Close, ArrowForward, OpenInNew, WarningAmber } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useSnackbar } from 'notistack';
import { useTranslation, Trans } from 'react-i18next';
import subscriptionAPI from '../../services/subscriptionAPI';
import { avecPrixSiege } from '../../data/pricingPlans';
import usePlansTarifs, { traduirePlan, nomPlan } from '../../hooks/usePlansTarifs';
import { usePricingCurrency, memeMonnaie, formatPriceCurrency } from '../../utils/visitorCurrency';
import usePaiementFormule from '../../hooks/usePaiementFormule';
import PaymentMethodDialog from '../../components/subscription/PaymentMethodDialog';

const BLUE = '#2563eb';
const NAVY = '#0b1f4d';
const GOLD = '#f59e0b';

// Pricing interne (utilisateur connecté) — MÊME contenu que la page publique
// (data/pricingPlans), avec checkout Stripe direct et mise en avant du plan courant.
export default function InternalPricing() {
  const { enqueueSnackbar } = useSnackbar();
  const { t, i18n } = useTranslation(['subscription', 'common']);
  const [current, setCurrent] = useState('free');
  const [choixPeriode, setBilling] = useState('monthly');
  const { currency, formatPrice } = usePricingCurrency();
  // Prix lus dans Stripe ; l'annuel n'est proposé que si Stripe en a un.
  const { plans: plansTarifs, annuelDisponible, moyensPaiement } = usePlansTarifs();
  const PLANS = plansTarifs.map((p) => traduirePlan(t, p));
  const billing = annuelDisponible ? choixPeriode : 'monthly';
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [confirmPlan, setConfirmPlan] = useState(null); // downgrade a confirmer
  const [subStatus, setSubStatus] = useState(null);     // statut complet (annulation, dates)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Rang des plans pour detecter un downgrade.
  const RANK = { free: 0, pro: 1, business: 2, enterprise: 3 };
  const isDowngrade = (target) => (RANK[target] ?? 0) < (RANK[current] ?? 0);

  const loadStatus = async () => {
    const status = await subscriptionAPI.getStatus().catch(() => null);
    setSubStatus(status);
    setCurrent(status?.subscription?.plan?.code || status?.plan_code || 'free');
  };

  useEffect(() => {
    (async () => {
      try { await loadStatus(); } finally { setLoading(false); }
    })();
  }, []);

  const sub = subStatus?.subscription || null;
  const hasStripeSub = Boolean(sub?.has_stripe_subscription);
  const paidMobileMoney = Boolean(sub?.has_paid_mobile_money_period);
  const isPaidPlan = current === 'pro' || current === 'business';

  // Paiement d'une formule : Mobile Money (Orange/MTN) et/ou carte.
  const { payer, dialogProps, planEnCours } = usePaiementFormule({
    moyensPaiement,
    onError: (err, methode) => {
      const data = err?.response?.data || {};
      if (err?.code === 'no_payment_method') {
        enqueueSnackbar(t('subscription:payment.unavailable'), { variant: 'error' });
        return;
      }
      if (data.use_change_plan) { loadStatus(); }
      enqueueSnackbar(
        data.error || data.detail || t(methode === 'mobile_money' ? 'subscription:payment.mobileMoneyError' : 'subscription:internalPricing.checkoutError'),
        { variant: 'error' },
      );
    },
  });
  const cancelScheduled = Boolean(sub?.cancelled_at) && sub?.status !== 'cancelled';
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString(({ en: 'en-GB', de: 'de-DE' }[String(i18n.language || 'fr').slice(0, 2)] || 'fr-FR'), { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

  const confirmCancel = async () => {
    setCancelling(true);
    try {
      const res = await subscriptionAPI.cancel({ immediately: false, reason: cancelReason });
      enqueueSnackbar(t('subscription:internalPricing.cancelledSuccess', { date: fmtDate(res?.ends_at) }), { variant: 'success' });
      setCancelOpen(false);
      setCancelReason('');
      await loadStatus();
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('subscription:internalPricing.cancelError'), { variant: 'error' });
    } finally {
      setCancelling(false);
    }
  };

  // Execute reellement le changement de plan (apres confirmation si downgrade).
  const doChangePlan = async (plan) => {
    if (plan.code === 'free') {
      setBusy('free');
      try {
        if (hasStripeSub || paidMobileMoney) {
          // Abonnement payé : fin à l'échéance (Stripe annule en fin de période,
          // Mobile Money n'est simplement pas renouvelé), puis plan gratuit.
          const res = await subscriptionAPI.changePlan({ new_plan_code: 'free' });
          enqueueSnackbar(res?.message || t('subscription:payment.planChanged'), { variant: 'success' });
          await loadStatus();
        } else {
          await subscriptionAPI.startTrial('free');
          enqueueSnackbar(t('subscription:internalPricing.freeActivated'), { variant: 'success' });
          setCurrent('free');
        }
      } catch (err) {
        enqueueSnackbar(err?.response?.data?.error || t('subscription:internalPricing.actionFailed'), { variant: 'error' });
      } finally { setBusy(null); }
      return;
    }
    if (plan.code === 'enterprise') {
      window.open(`https://wa.me/237693427913?text=${encodeURIComponent(t('subscription:enterpriseWhatsappMessage'))}`, '_blank');
      return;
    }
    if (hasStripeSub) {
      // Déjà abonné par carte : changement proratisé sur l'abonnement existant
      // (un nouveau checkout créerait un second abonnement facturé en double).
      setBusy(plan.code);
      try {
        await subscriptionAPI.changePlan({ new_plan_code: plan.code, billing_period: billing });
        enqueueSnackbar(t('subscription:payment.planChanged'), { variant: 'success' });
        await loadStatus();
      } catch (err) {
        enqueueSnackbar(err?.response?.data?.error || t('subscription:internalPricing.actionFailed'), { variant: 'error' });
      } finally { setBusy(null); }
      return;
    }
    payer(plan, billing);
  };

  // Renouvellement manuel d'une période Mobile Money (pas de prélèvement automatique).
  const renewMobileMoney = () => {
    const plan = PLANS.find((p) => p.code === current);
    if (plan) payer(plan, sub?.billing_period === 'yearly' && annuelDisponible ? 'yearly' : 'monthly');
  };

  const handleCTA = (plan) => {
    if (plan.code === current) return;
    // Downgrade : on previent l'utilisateur des privileges perdus avant d'agir.
    if (isDowngrade(plan.code)) {
      setConfirmPlan(plan);
      return;
    }
    doChangePlan(plan);
  };

  const priceOf = (plan) => billing === 'yearly' ? plan.priceYearly : plan.priceMonthly;

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 3 } }}>
      {/* Mon abonnement (plan courant + annulation in-app) */}
      {isPaidPlan && sub && (
        <Box sx={{
          mb: 4, p: { xs: 2, sm: 2.5 }, borderRadius: 3, bgcolor: 'background.paper',
          boxShadow: 'var(--shadow-md)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2,
        }}>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t('subscription:internalPricing.mySubscription')}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
              <Typography sx={{ fontWeight: 800, fontSize: '1.2rem' }}>{nomPlan(t, sub.plan?.code || current, sub.plan?.name || current)}</Typography>
              {sub.is_trial && <Chip size="small" color="success" label={t('subscription:internalPricing.trialDays', { days: sub.trial_days_remaining })} />}
              {cancelScheduled && <Chip size="small" color="warning" label={t('subscription:internalPricing.cancelScheduled')} />}
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {cancelScheduled
                ? t('subscription:internalPricing.activeUntilNotRenewed', { date: fmtDate(sub.current_period_end) })
                : sub.payment_method === 'fapshi'
                  ? t('subscription:internalPricing.paidUntilMobileMoney', { date: fmtDate(sub.current_period_end) })
                  : t('subscription:internalPricing.nextRenewal', { date: fmtDate(sub.current_period_end) })}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {sub.payment_method === 'fapshi' && !sub.is_trial && moyensPaiement.mobile_money && (
              <Button variant="contained" onClick={renewMobileMoney} disableElevation
                sx={{ textTransform: 'none', fontWeight: 700, bgcolor: GOLD, color: '#0f172a', '&:hover': { bgcolor: '#d97706' } }}>
                {t('subscription:internalPricing.renew')}
              </Button>
            )}
            {!cancelScheduled && (
              <Button variant="outlined" color="inherit" onClick={() => setCancelOpen(true)}
                sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary', borderColor: 'divider' }}>
                {t('subscription:internalPricing.cancelSubscription')}
              </Button>
            )}
          </Stack>
        </Box>
      )}

      <Box sx={{ textAlign: 'center', mb: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 800, mb: 1 }}>{t('subscription:internalPricing.title')}</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          {t('subscription:internalPricing.subtitle')}
        </Typography>
        {annuelDisponible && (
        <ToggleButtonGroup
          exclusive value={billing} onChange={(_, v) => v && setBilling(v)} size="small"
          sx={{ bgcolor: 'background.paper', borderRadius: 999, p: 0.5, boxShadow: 'var(--shadow-sm)' }}
        >
          <ToggleButton value="monthly" sx={{ border: 0, borderRadius: '999px !important', px: 3, textTransform: 'none', fontWeight: 700 }}>{t('subscription:billing.monthly')}</ToggleButton>
          <ToggleButton value="yearly" sx={{ border: 0, borderRadius: '999px !important', px: 3, textTransform: 'none', fontWeight: 700 }}>
            {t('subscription:billing.yearly')} <Chip label="−20%" size="small" color="success" sx={{ ml: 1, height: 18, fontSize: '0.65rem', fontWeight: 700 }} />
          </ToggleButton>
        </ToggleButtonGroup>
        )}
      </Box>

      <Grid container spacing={3} justifyContent="center" alignItems="stretch">
        {PLANS.map((plan) => {
          const isCurrent = current === plan.code;
          const featured = plan.code === 'pro';
          const price = priceOf(plan);
          return (
            <Grid item xs={12} sm={6} md={3} key={plan.code}>
              <Box sx={{
                height: '100%', display: 'flex', flexDirection: 'column', p: 3, borderRadius: 4,
                position: 'relative', overflow: 'visible',
                bgcolor: featured ? NAVY : 'background.paper',
                color: featured ? '#fff' : 'text.primary',
                border: isCurrent ? `2px solid ${GOLD}` : (featured ? 'none' : '1px solid'),
                borderColor: isCurrent ? GOLD : 'divider',
                boxShadow: featured ? `0 20px 50px -16px ${alpha(BLUE, 0.45)}` : 'var(--shadow-md)',
              }}>
                {plan.badge && (
                  <Typography sx={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 700, color: GOLD, mb: 1.5 }}>
                    {plan.badge}
                  </Typography>
                )}
                {!plan.badge && <Box sx={{ height: 24, mb: 1.5 }} />}

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontFamily: '"Fraunces", Georgia, serif', fontSize: 24, fontWeight: 600 }}>{plan.name}</Typography>
                  {isCurrent && <Chip label={t('subscription:internalPricing.currentPlan')} size="small" sx={{ ml: 'auto', fontWeight: 700, bgcolor: alpha(GOLD, 0.18), color: featured ? '#fff' : '#9a6500' }} />}
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 1.5, mb: 1 }}>
                  {price === null ? (
                    <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: 30, fontWeight: 600 }}>{t('subscription:price.onQuote')}</Typography>
                  ) : price === 0 ? (
                    <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: 30, fontWeight: 600 }}>{t('subscription:price.free')}</Typography>
                  ) : (
                    <>
                      <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: memeMonnaie(currency, plan.currency) ? 30 : 28, fontWeight: 600, lineHeight: 1, whiteSpace: 'nowrap' }}>{formatPrice(price, plan.currency)}</Typography>
                      <Typography sx={{ fontSize: 13, color: featured ? 'rgba(255,255,255,0.6)' : 'text.secondary' }}>{billing === 'monthly' ? t('subscription:price.perMonth') : t('subscription:price.perYear')}</Typography>
                    </>
                  )}
                </Box>
                {!memeMonnaie(currency, plan.currency) && price !== null && price > 0 && (
                  <Typography sx={{ fontSize: 12, mt: -0.5, mb: 1, color: featured ? 'rgba(255,255,255,0.6)' : 'text.secondary' }}>
                    {t(billing === 'monthly' ? 'subscription:price.billedMonthly' : 'subscription:price.billedYearly', { amount: formatPriceCurrency(price, plan.currency) })}
                  </Typography>
                )}

                <Typography sx={{ fontSize: 13.5, lineHeight: 1.5, color: featured ? 'rgba(255,255,255,0.72)' : 'text.secondary', mb: 2.5, minHeight: 44 }}>
                  {plan.tagline}
                </Typography>

                <Button
                  fullWidth disableElevation
                  disabled={isCurrent || busy === plan.code || planEnCours === plan.code}
                  onClick={() => handleCTA(plan)}
                  endIcon={(busy === plan.code || planEnCours === plan.code) ? <CircularProgress size={16} color="inherit" /> : (plan.code === 'enterprise' ? <OpenInNew sx={{ fontSize: 16 }} /> : <ArrowForward sx={{ fontSize: 16 }} />)}
                  sx={{
                    py: 1.25, mb: 2.5, borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 14.5,
                    ...(featured
                      ? { bgcolor: GOLD, color: '#0f172a', '&:hover': { bgcolor: '#d97706' } }
                      : { bgcolor: BLUE, color: '#fff', '&:hover': { bgcolor: '#1d4ed8' } }),
                    '&.Mui-disabled': { bgcolor: alpha('#94a3b8', 0.3), color: featured ? 'rgba(255,255,255,0.6)' : 'text.disabled' },
                  }}
                >
                  {isCurrent ? t('subscription:internalPricing.yourPlan') : (busy === plan.code || planEnCours === plan.code) ? t('subscription:redirecting') : plan.cta}
                </Button>

                <Stack spacing={1.1} sx={{ flex: 1 }}>
                  {plan.features.map((f, i) => (
                    <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                      <Check sx={{ fontSize: 17, color: featured ? GOLD : '#10b981', mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 13, color: featured ? 'rgba(255,255,255,0.9)' : 'text.primary' }}>{avecPrixSiege(f, formatPrice(plan.seatPrice, plan.currency))}</Typography>
                    </Box>
                  ))}
                  {plan.missing.map((f, i) => (
                    <Box key={`m${i}`} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', opacity: 0.5 }}>
                      <Close sx={{ fontSize: 17, mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 13, textDecoration: 'line-through' }}>{f}</Typography>
                    </Box>
                  ))}
                </Stack>
              </Box>
            </Grid>
          );
        })}
      </Grid>

      <Alert severity="info" sx={{ mt: 4, borderRadius: 2 }}>
        {moyensPaiement.mobile_money
          ? t('subscription:internalPricing.securePaymentMobileMoney')
          : t('subscription:internalPricing.securePayment')}
      </Alert>

      <PaymentMethodDialog
        {...dialogProps}
        amountLabel={(() => {
          const p = PLANS.find((x) => x.code === dialogProps.planCode);
          const yearly = dialogProps.periode === 'yearly';
          const price = p ? (yearly ? p.priceYearly : p.priceMonthly) : null;
          if (!p || !price) return '';
          return `${formatPriceCurrency(price, p.currency)} ${yearly ? t('subscription:price.perYear') : t('subscription:price.perMonth')}`;
        })()}
      />

      {/* Confirmation de downgrade : on liste les privileges perdus. */}
      <Dialog open={Boolean(confirmPlan)} onClose={() => setConfirmPlan(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: 700 }}>
          <WarningAmber sx={{ color: GOLD }} /> {t('subscription:internalPricing.downgrade.title')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            <Trans t={t} i18nKey="subscription:internalPricing.downgrade.losingAccess" values={{ plan: confirmPlan?.name }} components={{ strong: <strong /> }} />
          </Typography>
          <Stack spacing={0.75}>
            {(confirmPlan?.missing || []).map((f, i) => (
              <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Close sx={{ fontSize: 16, color: 'error.main' }} />
                <Typography variant="body2">{f}</Typography>
              </Box>
            ))}
            {(!confirmPlan?.missing || confirmPlan.missing.length === 0) && (
              <Typography variant="body2" color="text.secondary">
                {t('subscription:internalPricing.downgrade.quotasReduced', { plan: confirmPlan?.name })}
              </Typography>
            )}
          </Stack>
          <Alert severity="warning" sx={{ mt: 2, borderRadius: 2 }}>
            {t('subscription:internalPricing.downgrade.dataKept')}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirmPlan(null)}>{t('common:buttons.cancel')}</Button>
          <Button
            variant="contained" color="warning"
            onClick={() => { const p = confirmPlan; setConfirmPlan(null); doChangePlan(p); }}
          >
            {t('subscription:internalPricing.downgrade.confirm', { plan: confirmPlan?.name })}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Annulation in-app (retention + raison) */}
      <Dialog open={cancelOpen} onClose={cancelling ? undefined : () => setCancelOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{t('subscription:internalPricing.cancelDialog.title')}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ borderRadius: 2, mb: 2 }}>
            <Trans t={t} i18nKey="subscription:internalPricing.cancelDialog.warning" values={{ date: fmtDate(sub?.current_period_end) }} components={{ strong: <strong /> }} />
          </Alert>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t('subscription:internalPricing.cancelDialog.reasonPrompt')}
          </Typography>
          <TextField
            fullWidth multiline minRows={2} size="small" placeholder={t('subscription:internalPricing.cancelDialog.reasonPlaceholder')}
            value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCancelOpen(false)} disabled={cancelling} variant="contained" sx={{ textTransform: 'none' }}>
            {t('subscription:internalPricing.cancelDialog.keep')}
          </Button>
          <Button onClick={confirmCancel} disabled={cancelling} color="error" sx={{ textTransform: 'none' }}>
            {cancelling ? t('subscription:internalPricing.cancelDialog.cancelling') : t('subscription:internalPricing.cancelDialog.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
}
