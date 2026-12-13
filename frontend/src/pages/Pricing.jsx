import React, { useState } from 'react';
import {
  Container, Grid, Box, Typography, Button,
  Table, TableBody, TableCell, TableHead, TableRow,
  useTheme, useMediaQuery,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Check, Close, WhatsApp, NorthEast,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';
import { PLAN_CHOISI_KEY, avecPrixSiege, nomDevise } from '../data/pricingPlans';
import usePlansTarifs, { traduirePlan } from '../hooks/usePlansTarifs';
import usePageMeta from '../hooks/usePageMeta';
import { usePricingCurrency, memeMonnaie, formatPriceCurrency } from '../utils/visitorCurrency';
import usePaiementFormule from '../hooks/usePaiementFormule';
import PaymentMethodDialog from '../components/subscription/PaymentMethodDialog';
import MobileMoneyBadges, { MobileMoneyPriceLine } from '../components/subscription/MobileMoneyBadges';

// ── Style sobre, aligné sur l'app et la landing ─────────────────────────────
// Un seul bleu primaire, des gris, bordures 1px, pas de dégradé ni d'accent orange.
// Titres en Inter (police de l'app), graisse 700-800. Aucun emoji.
// Carte « Pro » mise en avant en marine profond, CTA bleu.
const BLUE = '#2563eb';       // bleu primaire de l'app
const BLUE_DARK = '#1d4ed8';
const NAVY = '#0f172a';       // fond de la carte mise en avant (slate-900)

// Lignes du comparatif : codes stables, libellés traduits au rendu
// (subscription:pricing.comparison.rows / .values).
const COMPARISON = [
  { key: 'invoicesPerMonth', free: '30', pro: 'unlimited', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'clients', free: '20', pro: 'unlimited', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'products', free: '50', pro: 'unlimited', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'purchaseOrders', free: false, pro: 'unlimited', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'suppliers', free: false, pro: 'unlimited', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'accounting', free: false, pro: true, business: true, enterprise: true },
  { key: 'aiAssistant', free: false, pro: 'aiPerMonth', business: 'unlimited', enterprise: 'unlimited' },
  { key: 'contracts', free: false, pro: true, business: true, enterprise: true },
  { key: 'eSourcing', free: false, pro: false, business: true, enterprise: true },
  { key: 'advancedAnalytics', free: false, pro: true, business: true, enterprise: true },
  { key: 'adFree', free: false, pro: true, business: true, enterprise: true },
  { key: 'prioritySupport', free: false, pro: false, business: true, enterprise: true },
];
const COMPARISON_VALUES = ['unlimited', 'aiPerMonth'];

const CellValue = ({ value, pal }) => {
  const { t } = useTranslation(['subscription', 'common']);
  if (value === true) return <Check sx={{ color: BLUE, fontSize: 17, verticalAlign: 'middle' }} />;
  if (value === false) return <Close sx={{ color: pal.faint, opacity: 0.5, fontSize: 17, verticalAlign: 'middle' }} />;
  const text = COMPARISON_VALUES.includes(value) ? t(`subscription:pricing.comparison.values.${value}`) : value;
  return <Typography sx={{ fontSize: 13, fontWeight: 500, color: pal.title }}>{text}</Typography>;
};

const Pricing = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['subscription', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [choixPeriode, setBilling] = useState('monthly');
  const { currency, formatPrice } = usePricingCurrency();
  // Prix lus dans Stripe (via le serveur) ; l'annuel n'existe que si Stripe en a un.
  const { plans: plansTarifs, annuelDisponible, siege, moyensPaiement } = usePlansTarifs();
  const PLANS = plansTarifs.map((p) => traduirePlan(t, p));
  const billing = annuelDisponible ? choixPeriode : 'monthly';
  const deviseFacturation = siege.devise;
  // Visiteur dont la monnaie diffère de celle de facturation : équivalent indicatif.
  const enDevise = !memeMonnaie(currency, deviseFacturation);
  const prix = (montant, devise = deviseFacturation) => formatPrice(montant, devise);
  const facture = (montant, devise = deviseFacturation) => formatPriceCurrency(montant, devise);

  usePageMeta({ page: 'pricing', path: '/pricing' });

  // Paiement : Mobile Money (Orange Money, MTN MoMo) et/ou carte.
  const { payer, dialogProps, planEnCours } = usePaiementFormule({
    moyensPaiement,
    onError: (err, methode) => {
      // Déjà abonné par carte : le changement de formule se fait in-app (sans nouveau paiement).
      if (err?.response?.status === 409 && err?.response?.data?.use_change_plan) {
        navigate('/subscription/plans');
        return;
      }
      console.error('Checkout error:', err);
      alert(err?.code === 'no_payment_method'
        ? t('subscription:payment.unavailable')
        : (err?.response?.data?.error || t(methode === 'mobile_money' ? 'subscription:payment.mobileMoneyError' : 'subscription:pricing.checkoutError')));
    },
  });

  const getPrice = (plan) => {
    if (plan.priceMonthly === null) return null;
    if (plan.priceMonthly === 0) return 0;
    return billing === 'monthly' ? plan.priceMonthly : plan.priceYearly;
  };

  const handleCTA = (plan) => {
    const token = localStorage.getItem('authToken') || localStorage.getItem('access_token');
    if (plan.code === 'free' || (!token && plan.code !== 'enterprise')) {
      // Visiteur sans compte : on l'envoie créer son compte (pas vers la
      // connexion, qu'il ne peut pas utiliser), en retenant le plan choisi.
      try { sessionStorage.setItem(PLAN_CHOISI_KEY, plan.code); } catch (_) { /* mode privé */ }
      navigate('/register');
      return;
    }
    if (plan.code === 'enterprise') {
      window.open(`https://wa.me/237693427913?text=${encodeURIComponent(t('subscription:enterpriseWhatsappMessage'))}`, '_blank');
      return;
    }
    payer(plan, billing);
  };

  // Palette sobre qui suit le thème clair / sombre (comme la landing).
  const isDark = theme.palette.mode === 'dark';
  const pal = isDark ? {
    bg: 'rgba(255,255,255,0.02)', bgSection: 'rgba(255,255,255,0.04)', card: 'rgba(255,255,255,0.04)', title: '#f1f5f9',
    body: 'rgba(241,245,249,0.68)', faint: 'rgba(241,245,249,0.5)', border: 'rgba(255,255,255,0.08)',
    featured: '#0b1220', featuredBorder: alpha(BLUE, 0.6),
  } : {
    bg: '#ffffff', bgSection: '#f8fafc', card: '#ffffff', title: '#0f172a',
    body: '#475569', faint: '#64748b', border: '#e2e8f0',
    featured: NAVY, featuredBorder: NAVY,
  };
  const eyebrow = {
    display: 'block', fontSize: '0.75rem', fontWeight: 700,
    letterSpacing: '0.08em', textTransform: 'uppercase', color: BLUE, mb: 1,
  };
  const h2 = {
    fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, color: pal.title,
    fontSize: { xs: '1.4rem', md: '1.75rem' },
  };
  const btnBase = { textTransform: 'none', fontWeight: 600, borderRadius: 1, boxShadow: 'none' };
  const btnPrimary = { ...btnBase, bgcolor: BLUE, color: '#fff', '&:hover': { bgcolor: BLUE_DARK, boxShadow: 'none' } };
  const btnSecondary = {
    ...btnBase, border: `1px solid ${isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1'}`, color: pal.title,
    '&:hover': { borderColor: BLUE, bgcolor: alpha(BLUE, isDark ? 0.1 : 0.04) },
  };

  return (
    <Box sx={{ minHeight: '100vh', color: pal.title }}>

      {/* ── En-tête ───────────────────────────────────────────────────────── */}
      <Container maxWidth="lg" sx={{ pt: { xs: 1, md: 3 }, pb: { xs: 3, md: 4 } }}>
        <Grid container spacing={{ xs: 2, md: 4 }} alignItems="flex-end">
          <Grid item xs={12} md={7}>
            <Typography sx={eyebrow}>{t('subscription:pricing.eyebrow')}</Typography>
            <Typography variant="h1" sx={{
              fontWeight: 800, fontSize: { xs: '1.75rem', sm: '2.1rem', md: '2.5rem' },
              lineHeight: 1.15, letterSpacing: '-0.025em', color: pal.title,
            }}>
              <Trans
                t={t}
                i18nKey="subscription:pricing.heroTitle"
                components={{ br: <> </>, accent: <Box component="span" sx={{ color: BLUE }} /> }}
              />
            </Typography>
          </Grid>
          <Grid item xs={12} md={5}>
            <Typography sx={{ fontSize: { xs: '0.95rem', md: '1rem' }, lineHeight: 1.6, color: pal.body }}>
              {t('subscription:pricing.intro')}
            </Typography>
            {enDevise && (
              <Typography sx={{ fontSize: 12.5, mt: 0.75, color: pal.faint }}>
                {t(moyensPaiement?.mobile_money ? 'subscription:pricing.indicativePricesMobileMoney' : 'subscription:pricing.indicativePrices', {
                  currency: currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency,
                  billingCurrency: t(`subscription:currencyNames.${deviseFacturation}`, { defaultValue: nomDevise(deviseFacturation) }),
                })}
              </Typography>
            )}

            {/* Bascule mensuel / annuel (seulement si Stripe a des prix annuels) */}
            {annuelDisponible && (
            <Box sx={{ display: 'inline-flex', mt: 2, p: '3px', border: `1px solid ${pal.border}`, borderRadius: 1, bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#f1f5f9' }}>
              {[['monthly', t('subscription:billing.monthly')], ['yearly', t('subscription:billing.yearly')]].map(([val, label]) => (
                <Box
                  key={val}
                  onClick={() => setBilling(val)}
                  sx={{
                    px: 2, py: 0.6, borderRadius: 0.75, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                    transition: 'all .2s',
                    bgcolor: billing === val ? (isDark ? 'rgba(255,255,255,0.08)' : '#fff') : 'transparent',
                    border: `1px solid ${billing === val ? pal.border : 'transparent'}`,
                    color: billing === val ? pal.title : pal.faint,
                  }}
                >
                  {label}{val === 'yearly' && <Box component="span" sx={{ color: BLUE, ml: 0.75, fontWeight: 700 }}>−20%</Box>}
                </Box>
              ))}
            </Box>
            )}
          </Grid>
        </Grid>
      </Container>

      {/* ── Cartes des formules ───────────────────────────────────────────── */}
      <Container maxWidth="lg" sx={{ pb: { xs: 4, md: 6 } }}>
        <MobileMoneyBadges moyensPaiement={moyensPaiement} sx={{ mb: 2 }} />
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' },
            gap: { xs: 1.5, md: 2 },
            alignItems: 'stretch',
          }}
        >
          {PLANS.map((plan) => {
            const price = getPrice(plan);
            const featured = plan.code === 'pro';
            const muted = featured ? 'rgba(255,255,255,0.65)' : pal.faint;
            return (
              <Box
                key={plan.code}
                sx={{
                  position: 'relative', p: { xs: 2.5, md: 2.5 }, display: 'flex', flexDirection: 'column',
                  borderRadius: 1.5,
                  border: `1px solid ${featured ? pal.featuredBorder : pal.border}`,
                  bgcolor: featured ? pal.featured : pal.card,
                  color: featured ? '#fff' : pal.title,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1, minHeight: 22 }}>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 700 }}>{plan.name}</Typography>
                  {plan.badge && (
                    <Typography sx={{
                      fontSize: 10.5, letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 700,
                      px: 0.75, py: 0.25, borderRadius: 0.75, whiteSpace: 'nowrap',
                      color: featured ? '#bfdbfe' : BLUE,
                      bgcolor: featured ? alpha(BLUE, 0.3) : alpha(BLUE, isDark ? 0.18 : 0.08),
                    }}>
                      {plan.badge}
                    </Typography>
                  )}
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mb: 0.5, minHeight: 40 }}>
                  {price === null ? (
                    <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.02em' }}>{t('subscription:price.onQuote')}</Typography>
                  ) : price === 0 ? (
                    <Typography sx={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.02em' }}>{t('subscription:price.free')}</Typography>
                  ) : (
                    <>
                      <Typography sx={{ fontSize: enDevise ? '1.5rem' : '1.9rem', fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1, whiteSpace: 'nowrap' }}>{prix(price, plan.currency)}</Typography>
                      <Typography sx={{ fontSize: 13, color: muted }}>
                        {billing === 'monthly' ? t('subscription:price.perMonth') : t('subscription:price.perYear')}
                      </Typography>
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
                {(billing === 'yearly' || enDevise) && (
                <Box sx={{ mb: price > 0 ? 1 : { xs: 0, lg: 1 }, minHeight: { lg: 18 } }}>
                  {billing === 'yearly' && price !== null && price > 0 && (
                    <Typography sx={{ fontSize: 12, color: featured ? '#93c5fd' : BLUE, fontWeight: 600 }}>
                      {t('subscription:pricing.yearlyEquivalent', { monthly: prix(price / 12, plan.currency), saved: prix(plan.priceMonthly * 12 - price, plan.currency) })}
                    </Typography>
                  )}
                  {enDevise && price !== null && price > 0 && (
                    <Typography sx={{ fontSize: 12, mt: 0.25, color: muted }}>
                      {t(billing === 'monthly' ? 'subscription:price.billedMonthly' : 'subscription:price.billedYearly', { amount: facture(price, plan.currency) })}
                    </Typography>
                  )}
                </Box>
                )}

                <Typography sx={{ fontSize: 13, lineHeight: 1.5, color: featured ? 'rgba(255,255,255,0.72)' : pal.body, mb: 2, minHeight: { lg: 39 } }}>
                  {plan.tagline}
                </Typography>

                <Button
                  fullWidth
                  disableElevation
                  disabled={planEnCours === plan.code}
                  onClick={() => handleCTA(plan)}
                  endIcon={plan.code === 'enterprise' ? <WhatsApp sx={{ fontSize: 16 }} /> : <NorthEast sx={{ fontSize: 15 }} />}
                  sx={{
                    fontSize: 13.5, py: 0.9, mb: 2,
                    ...(featured ? btnPrimary : btnSecondary),
                  }}
                >
                  {planEnCours === plan.code ? t('subscription:redirecting') : plan.cta}
                </Button>

                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, pt: 2, borderTop: `1px solid ${featured ? 'rgba(255,255,255,0.12)' : pal.border}` }}>
                  {plan.features.map((f, i) => (
                    <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                      <Check sx={{ fontSize: 16, color: featured ? '#93c5fd' : BLUE, mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 13, lineHeight: 1.4 }}>{avecPrixSiege(f, prix(plan.seatPrice, plan.currency))}</Typography>
                    </Box>
                  ))}
                  {plan.missing.map((f, i) => (
                    <Box key={`m-${i}`} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', opacity: 0.45 }}>
                      <Close sx={{ fontSize: 16, mt: '1px', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 13, lineHeight: 1.4, textDecoration: 'line-through' }}>{f}</Typography>
                    </Box>
                  ))}
                </Box>
              </Box>
            );
          })}
        </Box>
      </Container>

      {/* ── Bandeau Afrique ───────────────────────────────────────────────── */}
      <Box sx={{ bgcolor: pal.bg, borderTop: `1px solid ${pal.border}`, borderBottom: `1px solid ${pal.border}`, py: { xs: 4, md: 5 } }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 2, md: 4 }} alignItems="center">
            <Grid item xs={12} md={8}>
              <Typography sx={eyebrow}>{t('subscription:pricing.africa.eyebrow')}</Typography>
              <Typography sx={{ ...h2, fontSize: { xs: '1.2rem', md: '1.4rem' }, mb: 1 }}>
                {t('subscription:pricing.africa.title')}
              </Typography>
              <Typography sx={{ fontSize: 14, lineHeight: 1.6, color: pal.body }}>
                {t('subscription:pricing.africa.body')}
              </Typography>
            </Grid>
            <Grid item xs={12} md={4} sx={{ textAlign: { md: 'right' } }}>
              <Button
                disableElevation
                startIcon={<WhatsApp />}
                onClick={() => window.open('https://wa.me/237693427913', '_blank')}
                sx={{ ...btnPrimary, fontSize: 14, px: 2.5, py: 1 }}
              >
                {t('subscription:pricing.africa.talkToAdvisor')}
              </Button>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* ── Tableau comparatif ────────────────────────────────────────────── */}
      {!isMobile && (
        <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
          <Typography sx={{ ...h2, mb: 0.5 }}>{t('subscription:pricing.comparison.title')}</Typography>
          <Typography sx={{ fontSize: 14, color: pal.body, mb: 2.5 }}>
            {t('subscription:pricing.comparison.subtitle')}
          </Typography>
          <Box sx={{ border: `1px solid ${pal.border}`, borderRadius: 1.5, overflow: 'hidden', bgcolor: pal.card }}>
            <Table size="small" sx={{ '& td, & th': { py: 1.1, borderColor: pal.border } }}>
              <TableHead>
                <TableRow sx={{ bgcolor: pal.bgSection }}>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, width: '34%', color: pal.faint, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {t('subscription:pricing.comparison.feature')}
                  </TableCell>
                  {PLANS.map((p) => (
                    <TableCell key={p.code} align="center" sx={{ fontWeight: 700, fontSize: 14, color: p.code === 'pro' ? BLUE : pal.title }}>
                      {p.name}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {COMPARISON.map((row) => (
                  <TableRow key={row.key} sx={{ '&:last-child td': { borderBottom: 'none' } }}>
                    <TableCell sx={{ fontWeight: 500, fontSize: 13.5, color: pal.title }}>{t(`subscription:pricing.comparison.rows.${row.key}`)}</TableCell>
                    <TableCell align="center"><CellValue value={row.free} pal={pal} /></TableCell>
                    <TableCell align="center" sx={{ bgcolor: alpha(BLUE, isDark ? 0.08 : 0.03) }}><CellValue value={row.pro} pal={pal} /></TableCell>
                    <TableCell align="center"><CellValue value={row.business} pal={pal} /></TableCell>
                    <TableCell align="center"><CellValue value={row.enterprise} pal={pal} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        </Container>
      )}

      {/* ── Contact ───────────────────────────────────────────────────────── */}
      <Box sx={{ borderTop: { xs: 'none', md: `1px solid ${pal.border}` } }}>
      <Container maxWidth="md" sx={{ py: { xs: 4, md: 6 }, textAlign: 'center' }}>
        <Typography sx={{ ...h2, mb: 1 }}>
          {t('subscription:pricing.contact.title')}
        </Typography>
        <Typography sx={{ fontSize: 14.5, color: pal.body, mb: 2.5 }}>
          {t('subscription:pricing.contact.subtitle')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button
            disableElevation
            startIcon={<WhatsApp />}
            onClick={() => window.open('https://wa.me/237693427913', '_blank')}
            sx={{ ...btnPrimary, fontSize: 14, px: 2.5, py: 1 }}
          >
            WhatsApp
          </Button>
          <Button
            disableElevation
            onClick={() => { window.location.href = 'mailto:procura.mirlab@gmail.com'; }}
            sx={{ ...btnSecondary, fontSize: 14, px: 2.5, py: 1 }}
          >
            {t('subscription:pricing.contact.email')}
          </Button>
        </Box>
      </Container>
      </Box>

      <PaymentMethodDialog
        {...dialogProps}
        amountLabel={(() => {
          const p = PLANS.find((x) => x.code === dialogProps.planCode);
          const yearly = dialogProps.periode === 'yearly';
          const price = p ? (yearly ? p.priceYearly : p.priceMonthly) : null;
          if (!p || !price) return '';
          return `${facture(price, p.currency)} ${yearly ? t('subscription:price.perYear') : t('subscription:price.perMonth')}`;
        })()}
      />
    </Box>
  );
};

export default Pricing;
