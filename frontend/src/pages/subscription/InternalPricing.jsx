import React, { useEffect, useState } from 'react';
import {
  Box, Container, Typography, Button, Grid, Chip,
  Stack, Divider, CircularProgress, ToggleButtonGroup, ToggleButton, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField, useMediaQuery,
} from '@mui/material';
import { Check, Close, ArrowForward, OpenInNew, Bolt, WarningAmber } from '@mui/icons-material';
import { alpha, useTheme } from '@mui/material/styles';
import { useSnackbar } from 'notistack';
import { useTranslation, Trans } from 'react-i18next';
import subscriptionAPI from '../../services/subscriptionAPI';
import { avecPrixSiege } from '../../data/pricingPlans';
import usePlansTarifs, { traduirePlan, nomPlan } from '../../hooks/usePlansTarifs';
import { usePricingCurrency, memeMonnaie, formatPriceCurrency } from '../../utils/visitorCurrency';
import usePaiementFormule from '../../hooks/usePaiementFormule';
import PaymentMethodDialog from '../../components/subscription/PaymentMethodDialog';
import MobileMoneyBadges, { MobileMoneyPriceLine } from '../../components/subscription/MobileMoneyBadges';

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
  const theme = useTheme();
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  const [mobilePlan, setMobilePlan] = useState(null);   // plan affiche sur mobile
  const [showAllFeatures, setShowAllFeatures] = useState(false);
  const MOBILE_FEATURES = 5;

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

  // Sur mobile : un seul plan affiche (selecteur segmente). Par defaut, le plan
  // superieur au plan courant (ou le plan courant s'il est deja au sommet).
  const defaultMobilePlan = (() => {
    const codes = PLANS.map((p) => p.code);
    const idx = codes.indexOf(current);
    if (idx === -1) return codes.includes('pro') ? 'pro' : codes[0];
    return codes[Math.min(idx + 1, codes.length - 1)];
  })();
  const shownMobilePlan = mobilePlan && PLANS.some((p) => p.code === mobilePlan) ? mobilePlan : defaultMobilePlan;
  const visiblePlans = isPhone ? PLANS.filter((p) => p.code === shownMobilePlan) : PLANS;

  const priceOf = (plan) => billing === 'yearly' ? plan.priceYearly : plan.priceMonthly;

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 3 } }}>
      {/* Mon abonnement (plan courant + annulation in-app) */}
      {isPaidPlan && sub && (
        <Box sx={{
          mb: { xs: 1.5, md: 2 }, px: { xs: 1.5, sm: 2 }, py: { xs: 1.25, sm: 1.5 }, borderRadius: 1.5, bgcolor: 'background.paper',
          boxShadow: 'var(--shadow-md)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5,
        }}>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t('subscription:internalPricing.mySubscription')}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
              <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.05rem', sm: '1.2rem' } }}>{nomPlan(t, sub.plan?.code || current, sub.plan?.name || current)}</Typography>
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
              <Button variant="contained" size="small" onClick={renewMobileMoney} disableElevation
                sx={{ minHeight: 40, textTransform: 'none', fontWeight: 700, bgcolor: GOLD, color: '#0f172a', '&:hover': { bgcolor: '#d97706' } }}>
                {t('subscription:internalPricing.renew')}
              </Button>
            )}
            {!cancelScheduled && (
              <Button variant="outlined" color="inherit" size="small" onClick={() => setCancelOpen(true)}
                sx={{ minHeight: 40, textTransform: 'none', fontWeight: 600, color: 'text.secondary', borderColor: 'divider' }}>
                {t('subscription:internalPricing.cancelSubscription')}
              </Button>
            )}
          </Stack>
        </Box>
      )}

      <Box sx={{ textAlign: 'center', mb: { xs: 1.25, md: 2 } }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 800, mb: 0.5, fontSize: { xs: '1.1rem', md: '1.4rem' } }}>{t('subscription:internalPricing.title')}</Typography>
        <Typography color="text.secondary" sx={{ mb: annuelDisponible ? 1.25 : 0, fontSize: { xs: '0.8rem', md: '0.875rem' }, lineHeight: 1.4 }}>
          {t('subscription:internalPricing.subtitle')}
        </Typography>
        {annuelDisponible && (
        <ToggleButtonGroup
          exclusive value={billing} onChange={(_, v) => v && setBilling(v)} size="small"
          sx={{ bgcolor: 'background.paper', borderRadius: 1.5, p: 0.25, boxShadow: 'var(--shadow-sm)' }}
        >
          <ToggleButton value="monthly" sx={{ border: 0, borderRadius: '4px !important', px: 3, textTransform: 'none', fontWeight: 700 }}>{t('subscription:billing.monthly')}</ToggleButton>
          <ToggleButton value="yearly" sx={{ border: 0, borderRadius: '4px !important', px: 3, textTransform: 'none', fontWeight: 700 }}>
            {t('subscription:billing.yearly')} <Chip label="−20%" size="small" color="success" sx={{ ml: 1, height: 18, fontSize: '0.65rem', fontWeight: 700 }} />
          </ToggleButton>
        </ToggleButtonGroup>
        )}
        <MobileMoneyBadges moyensPaiement={moyensPaiement} sx={{ mt: 1.25 }} />
      </Box>

      {/* Mobile : selecteur de plan segmente, un seul plan affiche */}
      {isPhone && (
        <ToggleButtonGroup
          exclusive fullWidth size="small" value={shownMobilePlan}
          onChange={(_, v) => { if (v) { setMobilePlan(v); setShowAllFeatures(false); } }}
          aria-label={t('subscription:internalPricing.planSelector')}
          sx={{ mb: 1.25, bgcolor: 'background.paper' }}
        >
          {PLANS.map((plan) => (
            <ToggleButton
              key={plan.code} value={plan.code}
              sx={{ minHeight: 40, px: 0.5, textTransform: 'none', fontWeight: 700, fontSize: '0.78rem', lineHeight: 1.2, flexDirection: 'column', gap: 0.25 }}
            >
              {plan.name}
              {current === plan.code && <Box component="span" sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: GOLD }} />}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}

      <Grid container spacing={{ xs: 1.5, md: 2 }} justifyContent="center" alignItems="stretch">
        {visiblePlans.map((plan) => {
          const isCurrent = current === plan.code;
          const featured = plan.code === 'pro';
          const price = priceOf(plan);
          const allFeatureCount = plan.features.length + plan.missing.length;
          const truncate = isPhone && !showAllFeatures && allFeatureCount > MOBILE_FEATURES;
          const shownFeatures = truncate ? plan.features.slice(0, MOBILE_FEATURES) : plan.features;
          const shownMissing = truncate ? plan.missing.slice(0, Math.max(0, MOBILE_FEATURES - plan.features.length)) : plan.missing;
          return (
            <Grid item xs={12} sm={6} md={3} key={plan.code}>
              <Box sx={{
                height: '100%', display: 'flex', flexDirection: 'column', p: { xs: 1.75, md: 2 }, borderRadius: 1.5,
                position: 'relative', overflow: 'visible',
                bgcolor: featured ? NAVY : 'background.paper',
                color: featured ? '#fff' : 'text.primary',
                border: isCurrent ? `2px solid ${GOLD}` : (featured ? 'none' : '1px solid'),
                borderColor: isCurrent ? GOLD : 'divider',
                boxShadow: featured ? `0 20px 50px -16px ${alpha(BLUE, 0.45)}` : 'var(--shadow-md)',
              }}>
                {plan.badge && (
                  <Typography sx={{ fontSize: 10.5, letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 700, color: GOLD, mb: 0.5, lineHeight: '16px' }}>
                    {plan.badge}
                  </Typography>
                )}
                {!plan.badge && <Box sx={{ height: 16, mb: 0.5, display: { xs: 'none', sm: 'block' } }} />}

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontFamily: '"Fraunces", Georgia, serif', fontSize: { xs: 20, md: 22 }, fontWeight: 600, lineHeight: 1.2 }}>{plan.name}</Typography>
                  {isCurrent && <Chip label={t('subscription:internalPricing.currentPlan')} size="small" sx={{ ml: 'auto', fontWeight: 700, bgcolor: alpha(GOLD, 0.18), color: featured ? '#fff' : '#9a6500' }} />}
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 0.75, mb: 0.5 }}>
                  {price === null ? (
                    <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{t('subscription:price.onQuote')}</Typography>
                  ) : price === 0 ? (
                    <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{t('subscription:price.free')}</Typography>
                  ) : (
                    <>
                      <Typography sx={{ fontFamily: '"Fraunces", serif', fontSize: memeMonnaie(currency, plan.currency) ? 26 : 24, fontWeight: 600, lineHeight: 1, whiteSpace: 'nowrap' }}>{formatPrice(price, plan.currency)}</Typography>
                      <Typography sx={{ fontSize: 13, color: featured ? 'rgba(255,255,255,0.6)' : 'text.secondary' }}>{billing === 'monthly' ? t('subscription:price.perMonth') : t('subscription:price.perYear')}</Typography>
                    </>
                  )}
                </Box>
                {moyensPaiement?.mobile_money && price > 0 && (
                  <MobileMoneyPriceLine
                    amount={billing === 'yearly' ? plan.mobileMoneyYearly : plan.mobileMoneyMonthly}
                    periode={billing}
                    hideAmount={memeMonnaie(currency, 'XAF')}
                    color={featured ? '#fde68a' : '#b45309'}
                    sx={{ mb: 1 }}
                  />
                )}
                {!memeMonnaie(currency, plan.currency) && price !== null && price > 0 && (
                  <Typography sx={{ fontSize: 12, mt: -0.5, mb: 1, color: featured ? 'rgba(255,255,255,0.6)' : 'text.secondary' }}>
                    {t(billing === 'monthly' ? 'subscription:price.billedMonthly' : 'subscription:price.billedYearly', { amount: formatPriceCurrency(price, plan.currency) })}
                  </Typography>
                )}

                <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: featured ? 'rgba(255,255,255,0.72)' : 'text.secondary', mb: 1.25, minHeight: { xs: 0, md: 38 } }}>
                  {plan.tagline}
                </Typography>

                <Button
                  fullWidth disableElevation
                  disabled={isCurrent || busy === plan.code || planEnCours === plan.code}
                  onClick={() => handleCTA(plan)}
                  endIcon={(busy === plan.code || planEnCours === plan.code) ? <CircularProgress size={16} color="inherit" /> : (plan.code === 'enterprise' ? <OpenInNew sx={{ fontSize: 16 }} /> : <ArrowForward sx={{ fontSize: 16 }} />)}
                  sx={{
                    py: 0.75, minHeight: 40, mb: 1.5, borderRadius: 1, textTransform: 'none', fontWeight: 700, fontSize: 14,
                    ...(featured
                      ? { bgcolor: GOLD, color: '#0f172a', '&:hover': { bgcolor: '#d97706' } }
                      : { bgcolor: BLUE, color: '#fff', '&:hover': { bgcolor: '#1d4ed8' } }),
                    '&.Mui-disabled': { bgcolor: alpha('#94a3b8', 0.3), color: featured ? 'rgba(255,255,255,0.6)' : 'text.disabled' },
                  }}
                >
                  {isCurrent ? t('subscription:internalPricing.yourPlan') : (busy === plan.code || planEnCours === plan.code) ? t('subscription:redirecting') : plan.cta}
                </Button>

                <Stack spacing={0.6} sx={{ flex: 1 }}>
                  {shownFeatures.map((f, i) => (
                    <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                      <Check sx={{ fontSize: 16, color: featured ? GOLD : '#10b981', mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 12.5, lineHeight: 1.4, color: featured ? 'rgba(255,255,255,0.9)' : 'text.primary' }}>{avecPrixSiege(f, formatPrice(plan.seatPrice, plan.currency))}</Typography>
                    </Box>
                  ))}
                  {shownMissing.map((f, i) => (
                    <Box key={`m${i}`} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', opacity: 0.5 }}>
                      <Close sx={{ fontSize: 16, mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 12.5, lineHeight: 1.4, textDecoration: 'line-through' }}>{f}</Typography>
                    </Box>
                  ))}
                </Stack>
                {isPhone && allFeatureCount > MOBILE_FEATURES && (
                  <Button
                    size="small" onClick={() => setShowAllFeatures((v) => !v)}
                    sx={{ alignSelf: 'flex-start', mt: 0.75, ml: -0.75, minHeight: 36, textTransform: 'none', fontWeight: 600, color: featured ? GOLD : 'primary.main' }}
                  >
                    {showAllFeatures
                      ? t('subscription:internalPricing.showLessFeatures')
                      : t('subscription:internalPricing.showAllFeatures', { count: allFeatureCount })}
                  </Button>
                )}
              </Box>
            </Grid>
          );
        })}
      </Grid>

      <Alert severity="info" sx={{ mt: { xs: 1.5, md: 2 }, borderRadius: 1.5, py: 0, fontSize: { xs: '0.75rem', md: '0.8125rem' }, '& .MuiAlert-icon': { py: 0.75 }, '& .MuiAlert-message': { py: 0.75 } }}>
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
          <Alert severity="warning" sx={{ mt: 2, borderRadius: 1.5 }}>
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
          <Alert severity="warning" sx={{ borderRadius: 1.5, mb: 2 }}>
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
