import React, { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslation } from 'react-i18next';
import '@lottiefiles/dotlottie-wc';
import {
  Box,
  Typography,
  Button,
  Container,
  Grid,
  Stack,
  useTheme,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  AutoAwesome,
  Receipt,
  Inventory,
  People,
  TrendingUp,
  DocumentScanner,
  Psychology,
  Speed,
  ArrowForward,
  PlayArrow,
  NotificationsActive,
  SmartToy,
  Lock,
  CreditCardOff,
  Gavel,
  SupportAgent,
  WifiOff,
  Payments,
  ExpandMore,
} from '@mui/icons-material';
import { trackVisit } from '../services/tracking';
import { usePricingCurrency, memeMonnaie } from '../utils/visitorCurrency';
import usePlansTarifs from '../hooks/usePlansTarifs';
import usePageMeta from '../hooks/usePageMeta';
import LiveAIDemo from '../components/landing/LiveAIDemo';
import useLienPublic from '../hooks/useLienPublic';

// Enregistrer les plugins GSAP une seule fois (côté client).
gsap.registerPlugin(ScrollTrigger, useGSAP);

// Couleur unique d'accent : le bleu primaire de l'app.
const PRIMARY = '#2563eb';
const PRIMARY_DARK = '#1d4ed8';

// Monnaie du visiteur : voir utils/visitorCurrency.js (partagé avec la page Tarifs).

// ═════════════════════════════════════════════════════════════════
// MAIN LANDING COMPONENT
// ═════════════════════════════════════════════════════════════════
export default function Landing() {
  const { t } = useTranslation('landing');
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const { currency, formatPrice } = usePricingCurrency();
  const { plans: formules } = usePlansTarifs();
  const planPro = formules.find((p) => p.code === 'pro') || {};

  // La landing suit le thème de l'app (clair / sombre). Une petite palette de
  // jetons sobre : un seul bleu d'accent, des gris, pas de dégradés.
  const isDark = theme.palette.mode === 'dark';
  const pal = isDark ? {
    bg: '#0f172a',
    bgSection: '#111b2e',
    card: '#16223b',
    title: '#f1f5f9',
    body: 'rgba(241,245,249,0.68)',
    faint: 'rgba(241,245,249,0.5)',
    border: 'rgba(255,255,255,0.08)',
    tile: alpha(PRIMARY, 0.18),
    tileIcon: '#93c5fd',
  } : {
    bg: '#ffffff',
    bgSection: '#f8fafc',
    card: '#ffffff',
    title: '#0f172a',
    body: '#475569',
    faint: '#64748b',
    border: '#e2e8f0',
    tile: alpha(PRIMARY, 0.08),
    tileIcon: PRIMARY,
  };

  // ─── Styles partagés (sobres, compacts) ───
  const sectionPy = { xs: 5, md: 8 };
  const eyebrow = {
    display: 'block', fontSize: '0.75rem', fontWeight: 700,
    letterSpacing: '0.08em', textTransform: 'uppercase', color: PRIMARY, mb: 1,
  };
  const h2 = {
    fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, color: pal.title,
    fontSize: { xs: '1.6rem', md: '2.125rem' },
  };
  const accent = { color: PRIMARY };
  const lead = { color: pal.body, fontSize: { xs: '0.95rem', md: '1.05rem' }, lineHeight: 1.6 };
  const card = {
    bgcolor: pal.card, border: `1px solid ${pal.border}`, borderRadius: 1.5,
    transition: 'border-color 0.2s',
  };
  const tileSx = (size = 40) => ({
    width: size, height: size, borderRadius: 1, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    bgcolor: pal.tile, color: pal.tileIcon,
    '& svg': { fontSize: size * 0.5 },
  });
  const btnPrimary = {
    bgcolor: PRIMARY, color: '#fff', textTransform: 'none', fontWeight: 600,
    borderRadius: 1, boxShadow: 'none',
    '&:hover': { bgcolor: PRIMARY_DARK, boxShadow: 'none' },
  };
  const btnSecondary = {
    textTransform: 'none', fontWeight: 600, borderRadius: 1,
    borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1',
    color: pal.title,
    '&:hover': { borderColor: PRIMARY, bgcolor: alpha(PRIMARY, isDark ? 0.1 : 0.04) },
  };
  const sectionBorder = { borderTop: `1px solid ${pal.border}` };

  const scrollToDemo = () => {
    document.getElementById('essai-ia')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => document.querySelector('#essai-ia input')?.focus({ preventScroll: true }), 650);
  };

  // Tracking visiteur anonyme : une vue de page à l'arrivée sur la landing.
  useEffect(() => {
    trackVisit('/');
  }, []);

  // Handle hash scroll
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const element = document.getElementById(id);
      if (element) setTimeout(() => element.scrollIntoView({ behavior: 'smooth' }), 300);
    }
  }, [location.hash]);

  // Titre du hero : statique et complet (pas d'effet machine à écrire, pas de
  // saut de mise en page). Le mot mis en avant est le premier de la liste.
  const possibleWords = t('hero.words', { returnObjects: true });
  const heroWord = (Array.isArray(possibleWords) && possibleWords[0]) || 'entreprise';

  // SEO : titre + meta description/OG/Twitter, alignés sur la langue active.
  usePageMeta({ page: 'home', path: '/landing' });
  const lien = useLienPublic();

  // ─── Animations GSAP : entrée discrète du hero + révélations au scroll ───
  const pageRef = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();

    // Respect de prefers-reduced-motion : pas d'animation, tout est visible.
    mm.add('(prefers-reduced-motion: reduce)', () => {
      gsap.set('.hero-left, .hero-right, .gsap-reveal', { clearProps: 'all', opacity: 1, y: 0 });
    });

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
      tl.from('.hero-left', { opacity: 0, y: 16, duration: 0.5 })
        .from('.hero-right', { opacity: 0, y: 16, duration: 0.5 }, '-=0.35');

      gsap.set('.gsap-reveal', { opacity: 0, y: 16 });
      ScrollTrigger.batch('.gsap-reveal', {
        start: 'top 90%',
        once: true,
        onEnter: (batch) => gsap.to(batch, {
          opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', stagger: 0.06, overwrite: true,
        }),
      });
      ScrollTrigger.refresh();
    });

    return () => mm.revert();
  }, { scope: pageRef });

  const trustItems = [
    { icon: <CreditCardOff />, text: t('hero.trust1') },
    { icon: <Lock />, text: t('hero.trust2') },
    { icon: <Gavel />, text: t('hero.trust3') },
  ];

  return (
    <Box ref={pageRef} sx={{ bgcolor: pal.bg, color: pal.title, minHeight: '100vh', overflowX: 'hidden' }}>

      {/* ─── Hero ────────────────────────────────────────────── */}
      <Box className="hero-section" sx={{ pt: { xs: 10, md: 14 }, pb: { xs: 5, md: 8 } }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 3, md: 6 }} alignItems="flex-start">
            <Grid item xs={12} md={6}>
              <Box className="hero-left">
                <Typography sx={{ ...eyebrow, display: 'inline-flex', alignItems: 'center', gap: 0.75, mb: { xs: 1, md: 2 } }}>
                  <AutoAwesome sx={{ fontSize: 15 }} />
                  {t('hero.badge')}
                </Typography>

                <Typography variant="h1" sx={{
                  fontWeight: 800,
                  fontSize: { xs: '1.85rem', sm: '2.5rem', md: '2.9rem' },
                  lineHeight: 1.12,
                  letterSpacing: '-0.025em',
                  color: pal.title,
                  mb: { xs: 1.5, md: 2.5 },
                }}>
                  {t('hero.titleStart')}
                  <Box component="span" sx={accent}>{heroWord}</Box>
                </Typography>

                <Typography sx={{
                  ...lead,
                  display: { xs: 'none', sm: 'block' }, // sur téléphone, la démo parle d'elle-même
                  mb: { xs: 0, md: 3.5 },
                  maxWidth: 480,
                }}>
                  {t('hero.subtitle')}
                </Typography>

                <Box sx={{ display: { xs: 'none', md: 'block' } }}>
                  <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mb: 3 }}>
                    <Button
                      variant="contained"
                      endIcon={<ArrowForward />}
                      onClick={() => navigate('/register')}
                      disableElevation
                      sx={{ ...btnPrimary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}
                    >
                      {t('hero.ctaPrimary')}
                    </Button>
                    <Button
                      variant="outlined"
                      startIcon={<PlayArrow />}
                      className="hero-cta-demo"
                      onClick={scrollToDemo}
                      sx={{ ...btnSecondary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}
                    >
                      {t('hero.ctaSecondary')}
                    </Button>
                  </Box>

                  {/* Réassurance honnête (pas de faux chiffres) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', columnGap: 2.5, rowGap: 1, flexWrap: 'wrap' }}>
                    {trustItems.map((it, i) => (
                      <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: pal.body }}>
                        <Box sx={{ color: pal.faint, display: 'flex', '& svg': { fontSize: 16 } }}>{it.icon}</Box>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 500 }}>{it.text}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Box>
            </Grid>

            <Grid item xs={12} md={6}>
              <Box className="hero-right" id="essai-ia" sx={{ position: 'relative', scrollMarginTop: '96px' }}>
                {/* Mascotte Procura — accent de marque, discret */}
                <Box
                  component="img"
                  src="/mascote/Procura_thumbup.png"
                  alt=""
                  sx={{
                    position: 'absolute', top: -40, right: -18, width: 64,
                    zIndex: 2, pointerEvents: 'none',
                    display: { xs: 'none', lg: 'block' },
                  }}
                />
                {/* La démo en direct : le visiteur fait une facture avec l'IA, sans compte. */}
                <Box sx={{ position: 'relative', zIndex: 1 }}>
                  <LiveAIDemo variant="hero" />
                </Box>

                {/* Téléphone : bouton d'inscription et réassurance sous la démo */}
                <Box sx={{ display: { xs: 'block', md: 'none' }, mt: 2 }}>
                  <Button fullWidth variant="contained" endIcon={<ArrowForward />} disableElevation
                    onClick={() => navigate('/register')}
                    sx={{ ...btnPrimary, fontSize: '0.95rem', py: 1.2 }}>
                    {t('hero.ctaPrimary')}
                  </Button>
                  <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, flexWrap: 'wrap', mt: 1.25 }}>
                    {trustItems.slice(0, 2).map((it, i) => (
                      <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: pal.body }}>
                        <Box sx={{ color: pal.faint, display: 'flex', '& svg': { fontSize: 15 } }}>{it.icon}</Box>
                        <Typography sx={{ fontSize: '0.76rem', fontWeight: 500 }}>{it.text}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Box>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* ─── Différenciateurs terrain ─────────────────────────── */}
      <Box sx={{ py: { xs: 3.5, md: 4 }, bgcolor: pal.bgSection, ...sectionBorder, borderBottom: `1px solid ${pal.border}` }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 2.5, md: 3 }}>
            {[
              { icon: <WifiOff />, title: t('trust.offline.title'), desc: t('trust.offline.desc') },
              { icon: <Payments />, title: t('trust.currency.title'), desc: t('trust.currency.desc') },
              { icon: <Gavel />, title: t('trust.ohada.title'), desc: t('trust.ohada.desc') },
              { icon: <SupportAgent />, title: t('trust.support.title'), desc: t('trust.support.desc') },
            ].map((s, i) => (
              <Grid item xs={12} sm={6} md={3} key={i}>
                <Box className="gsap-reveal" sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
                  <Box sx={tileSx(36)}>{s.icon}</Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.92rem', color: pal.title, lineHeight: 1.3 }}>
                      {s.title}
                    </Typography>
                    <Typography sx={{ color: pal.body, fontSize: '0.8rem', mt: 0.25, lineHeight: 1.45 }}>
                      {s.desc}
                    </Typography>
                  </Box>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      {/* ─── Comment ça marche — guidé par la mascotte ───────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bg }}>
        <Container maxWidth="lg">
          <Box className="gsap-reveal" sx={{ textAlign: 'center', mb: { xs: 3, md: 5 } }}>
            <Typography sx={eyebrow}>{t('howItWorks.eyebrow')}</Typography>
            <Typography variant="h2" sx={h2}>
              {t('howItWorks.titleStart')}{' '}
              <Box component="span" sx={accent}>{t('howItWorks.titleHighlight')}</Box>.
            </Typography>
          </Box>

          <Grid container spacing={{ xs: 2, md: 3 }}>
            {[
              { img: '/mascote/Procura_thinking.png', step: '01', title: t('howItWorks.step1.title'), desc: t('howItWorks.step1.desc') },
              { img: '/mascote/Procura_reading.png', step: '02', title: t('howItWorks.step2.title'), desc: t('howItWorks.step2.desc') },
              { img: '/mascote/Procura_thumbup.png', step: '03', title: t('howItWorks.step3.title'), desc: t('howItWorks.step3.desc') },
            ].map((s, i) => (
              <Grid item xs={12} md={4} key={i}>
                <Box className="gsap-reveal" sx={{ ...card, height: '100%', p: { xs: 2, md: 2.5 }, display: 'flex', gap: 2, alignItems: 'center' }}>
                  <Box component="img" src={s.img} alt={s.title} sx={{ width: { xs: 64, md: 76 }, flexShrink: 0 }} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em', color: PRIMARY, mb: 0.25 }}>
                      {s.step}
                    </Typography>
                    <Typography sx={{ fontWeight: 700, fontSize: '1rem', color: pal.title, mb: 0.5, lineHeight: 1.3 }}>
                      {s.title}
                    </Typography>
                    <Typography sx={{ color: pal.body, fontSize: '0.86rem', lineHeight: 1.55 }}>
                      {s.desc}
                    </Typography>
                  </Box>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      {/* ─── Features ─────────────────────────────────────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bgSection, ...sectionBorder }}>
        <Container maxWidth="lg">
          <Box className="gsap-reveal" sx={{ textAlign: 'center', mb: { xs: 3, md: 5 } }}>
            <Typography sx={eyebrow}>{t('platform.badge')}</Typography>
            <Typography variant="h2" sx={{ ...h2, mb: 1.5 }}>
              {t('platform.titleStart')}{' '}
              <Box component="span" sx={accent}>{t('platform.titleHighlight')}</Box>{' '}
              {t('platform.titleEnd')}
            </Typography>
            <Typography sx={{ ...lead, maxWidth: 580, mx: 'auto' }}>
              {t('platform.subtitle')}
            </Typography>
          </Box>

          <Grid container spacing={{ xs: 1.5, md: 2 }}>
            {[
              { icon: <SmartToy />, title: t('platform.features.ai.title'), description: t('platform.features.ai.desc') },
              { icon: <Receipt />, title: t('platform.features.invoices.title'), description: t('platform.features.invoices.desc') },
              { icon: <Inventory />, title: t('platform.features.inventory.title'), description: t('platform.features.inventory.desc') },
              { icon: <People />, title: t('platform.features.suppliers.title'), description: t('platform.features.suppliers.desc') },
              { icon: <DocumentScanner />, title: t('platform.features.ocr.title'), description: t('platform.features.ocr.desc') },
              { icon: <TrendingUp />, title: t('platform.features.analytics.title'), description: t('platform.features.analytics.desc') },
            ].map((f, i) => (
              <Grid item xs={12} sm={6} md={4} key={i}>
                <Box className="gsap-reveal" sx={{
                  ...card, height: '100%', p: { xs: 2, md: 2.5 },
                  display: 'flex', flexDirection: { xs: 'row', sm: 'column' }, gap: { xs: 1.5, sm: 0 },
                  '&:hover': { borderColor: alpha(PRIMARY, 0.4) },
                }}>
                  <Box sx={{ ...tileSx(36), mb: { xs: 0, sm: 1.5 } }}>{f.icon}</Box>
                  <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ color: pal.title, fontWeight: 700, fontSize: '0.98rem', mb: 0.5 }}>
                    {f.title}
                  </Typography>
                  <Typography sx={{ color: pal.body, fontSize: '0.86rem', lineHeight: 1.55 }}>
                    {f.description}
                  </Typography>
                  </Box>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      {/* ─── Interface Showcase ───────────────────────────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bg, ...sectionBorder }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 3, md: 6 }} alignItems="center">
            <Grid item xs={12} md={5}>
              <Box className="gsap-reveal" sx={{
                borderRadius: 1.5, overflow: 'hidden',
                aspectRatio: { xs: '16 / 10', md: 'auto' },
                '& img': { height: { xs: '100%', md: 'auto' }, objectFit: 'cover', objectPosition: 'center 35%' },
                border: `1px solid ${pal.border}`,
                boxShadow: isDark ? 'none' : '0 1px 3px rgba(15,23,42,0.06)',
              }}>
                <img src="/procura.png" alt={t('interface.imageAlt')} style={{ width: '100%', display: 'block' }} />
              </Box>
            </Grid>
            <Grid item xs={12} md={7}>
              <div className="gsap-reveal">
                <Typography sx={eyebrow}>{t('interface.badge')}</Typography>
                <Typography variant="h2" sx={{ ...h2, mb: 1.5 }}>
                  {t('interface.title')}
                </Typography>
                <Typography sx={{ ...lead, mb: 3 }}>
                  {t('interface.desc')}
                </Typography>
                <Button
                  variant="outlined"
                  endIcon={<ArrowForward />}
                  onClick={() => navigate('/register')}
                  sx={{ ...btnSecondary, px: 2.5, py: 1 }}
                >
                  {t('interfaceCta')}
                </Button>
              </div>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* ─── AI Showcase ──────────────────────────────────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bgSection, ...sectionBorder }} id="demo-section">
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 3, md: 6 }} alignItems="center">
            <Grid item xs={12} md={5}>
              <div className="gsap-reveal">
                <Typography sx={eyebrow}>{t('aiShowcase.badge')}</Typography>
                <Typography variant="h2" sx={{ ...h2, mb: 1.5 }}>
                  {t('aiShowcase.titleStart')}{' '}
                  <Box component="span" sx={accent}>{t('aiShowcase.titleHighlight')}</Box>
                </Typography>
                <Typography sx={{ ...lead, mb: 3 }}>
                  {t('aiShowcase.subtitle')}
                </Typography>

                <Stack spacing={2}>
                  {[
                    { icon: <Psychology />, title: t('platform.features.ai.title'), desc: t('platform.features.ai.desc') },
                    { icon: <Speed />, title: t('aiShowcase.oneClick.title'), desc: t('aiShowcase.oneClick.desc') },
                    { icon: <NotificationsActive />, title: t('aiShowcase.alerts.title'), desc: t('aiShowcase.alerts.desc') },
                  ].map((item, i) => (
                    <Box key={i} sx={{ display: 'flex', gap: 1.5 }}>
                      <Box sx={tileSx(36)}>{item.icon}</Box>
                      <Box>
                        <Typography sx={{ color: pal.title, fontWeight: 700, fontSize: '0.95rem', mb: 0.25 }}>
                          {item.title}
                        </Typography>
                        <Typography sx={{ color: pal.body, fontSize: '0.86rem', lineHeight: 1.55 }}>
                          {item.desc}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Stack>
              </div>
            </Grid>
            <Grid item xs={12} md={7}>
              <div className="gsap-reveal">
                <Box sx={{ ...card, overflow: 'hidden', height: { xs: 240, md: 340 } }}>
                  <dotlottie-wc
                    src="https://lottie.host/ea0ff272-a2d1-4a4d-a09d-b9d190ae1244/nTY70f1Nfx.lottie"
                    style={{ width: '100%', height: '100%', display: 'block' }}
                    autoplay loop
                  />
                </Box>
                <Box sx={{ textAlign: 'center', mt: 2 }}>
                  <Button variant="contained" disableElevation endIcon={<ArrowForward />}
                    onClick={scrollToDemo}
                    sx={{ ...btnPrimary, px: 2.5, py: 1 }}>
                    {t('hero.ctaSecondary')}
                  </Button>
                </Box>
              </div>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* ─── Pricing ──────────────────────────────────────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bg, ...sectionBorder }} id="pricing-section">
        <Container maxWidth="md">
          <Box className="gsap-reveal" sx={{ textAlign: 'center' }}>
            <Typography sx={eyebrow}>{t('pricingTeaser.badge')}</Typography>
            <Typography variant="h2" sx={{ ...h2, mb: 1.5 }}>
              {t('pricingTeaser.titleStart')}{' '}
              <Box component="span" sx={accent}>{t('pricingTeaser.titleHighlight')}</Box>
            </Typography>
            <Typography sx={{ ...lead, maxWidth: 560, mx: 'auto' }}>
              {/* Prix Pro en FCFA, ou équivalent indicatif hors zone CFA */}
              {t('pricingTeaser.subtitle', { price: formatPrice(planPro.priceMonthly, planPro.currency) })}
            </Typography>
            {!memeMonnaie(currency, planPro.currency) && (
              <Typography sx={{ mt: 1, color: pal.faint, fontSize: '0.8rem' }}>
                {t('pricingTeaser.currencyNote', { currency: ['XAF', 'XOF'].includes(currency) ? 'FCFA' : currency, billingCurrency: t(`subscription:currencyNames.${planPro.currency}`, { defaultValue: planPro.currency }) })}
              </Typography>
            )}
            <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap', mt: 3 }}>
              <Button variant="contained" disableElevation onClick={() => navigate(lien('/pricing'))}
                sx={{ ...btnPrimary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}>
                {t('pricingTeaser.viewPricing')}
              </Button>
              <Button variant="outlined" onClick={() => navigate('/register')}
                sx={{ ...btnSecondary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}>
                {t('pricingTeaser.tryFree')}
              </Button>
            </Box>
          </Box>
        </Container>
      </Box>

      {/* ─── FAQ — lève les objections avant l'inscription ────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bgSection, ...sectionBorder }} id="faq-section">
        <Container maxWidth="md">
          <Box className="gsap-reveal" sx={{ textAlign: 'center', mb: { xs: 3, md: 4 } }}>
            <Typography sx={eyebrow}>{t('faq.eyebrow')}</Typography>
            <Typography variant="h2" sx={h2}>
              {t('faq.titleStart')}{' '}
              <Box component="span" sx={accent}>{t('faq.titleHighlight')}</Box>
            </Typography>
          </Box>
          <div className="gsap-reveal">
            {[1, 2, 3, 4, 5].map((n) => (
              <Accordion
                key={n}
                disableGutters
                elevation={0}
                sx={{
                  bgcolor: pal.card,
                  border: `1px solid ${pal.border}`,
                  borderRadius: '6px !important',
                  mb: 1,
                  '&:before': { display: 'none' },
                  '&.Mui-expanded': { borderColor: alpha(PRIMARY, 0.35) },
                }}
              >
                <AccordionSummary expandIcon={<ExpandMore sx={{ color: pal.faint }} />} sx={{ px: 2, minHeight: 48 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: '0.93rem', color: pal.title }}>
                    {t(`faq.q${n}`)}
                  </Typography>
                </AccordionSummary>
                <AccordionDetails sx={{ px: 2, pt: 0, pb: 2 }}>
                  <Typography sx={{ color: pal.body, fontSize: '0.88rem', lineHeight: 1.6 }}>
                    {t(`faq.a${n}`)}
                  </Typography>
                </AccordionDetails>
              </Accordion>
            ))}
            <Box sx={{ textAlign: 'center', mt: 2 }}>
              <Button
                variant="text"
                endIcon={<ArrowForward />}
                onClick={() => navigate('/help/faq')}
                sx={{ textTransform: 'none', fontWeight: 600, color: PRIMARY, borderRadius: 1 }}
              >
                {t('faq.seeAll')}
              </Button>
            </Box>
          </div>
        </Container>
      </Box>

      {/* ─── Final CTA ────────────────────────────────────────── */}
      <Box sx={{ py: sectionPy, bgcolor: pal.bg, ...sectionBorder }}>
        <Container maxWidth="sm">
          <Box className="gsap-reveal" sx={{ textAlign: 'center' }}>
            <Box
              component="img"
              src="/mascote/Procura_excited.png"
              alt="Procura"
              sx={{ display: 'block', mx: 'auto', width: { xs: 72, md: 88 }, mb: 1.5 }}
            />
            <Typography variant="h2" sx={{ ...h2, mb: 1.5 }}>
              {t('finalCta.titleStart')}{' '}
              <Box component="span" sx={accent}>{t('finalCta.titleHighlight')}</Box>{t('finalCta.questionMark')}
            </Typography>
            <Typography sx={{ ...lead, mb: 3, maxWidth: 460, mx: 'auto' }}>
              {t('finalCta.subtitle')}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Button
                variant="contained"
                endIcon={<ArrowForward />}
                onClick={() => navigate('/register')}
                disableElevation
                sx={{ ...btnPrimary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}
              >
                {t('finalCta.start')}
              </Button>
              <Button
                variant="outlined"
                onClick={() => navigate('/login')}
                sx={{ ...btnSecondary, px: 2.5, py: 1.1, fontSize: '0.95rem' }}
              >
                {t('finalCta.login')}
              </Button>
            </Box>
          </Box>
        </Container>
      </Box>

    </Box>
  );
}
