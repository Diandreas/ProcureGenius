/**
 * Onboarding allégé — 2 étapes, piloté par le PLAN (pas par une sélection
 * technique de modules que les utilisateurs ne comprennent pas).
 *   Étape 1 : Votre entreprise (nom requis, ville/logo/devise optionnels)
 *   Étape 2 : Votre formule (Gratuit / Pro essai 30j / Business essai 30j)
 * Le plan choisi débloque les modules côté backend (start-trial).
 * Le fiscal détaillé (NIU, TVA, NEQ…) est désormais dans les Paramètres.
 */
import React, { useState, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation, Trans } from 'react-i18next';
import {
  Box, Container, Button, Typography, TextField, Card, CardContent, Grid,
  FormControl, InputLabel, Select, MenuItem, Paper,
  Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import { CloudUpload, LocationOn, CheckCircle, Receipt, ShoppingCart, Inventory, Business, People, ExpandMore, Tune } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import api from '../../services/api';
import { PLAN_CHOISI_KEY, avecPrixSiege } from '../../data/pricingPlans';
import usePlansTarifs from '../../hooks/usePlansTarifs';
import { usePricingCurrency } from '../../utils/visitorCurrency';
import i18n from '../../i18n/config';

const steps = ['onboarding:setup.steps.company', 'onboarding:setup.steps.activity', 'onboarding:setup.steps.plan'];

const TAX_REGIONS = [
  { value: 'international', labelKey: 'onboarding:setup.taxRegions.international' },
  { value: 'cameroon', labelKey: 'onboarding:setup.taxRegions.cameroon' },
  { value: 'ohada', labelKey: 'onboarding:setup.taxRegions.ohada' },
  { value: 'eu', labelKey: 'onboarding:setup.taxRegions.eu' },
  { value: 'usa', labelKey: 'onboarding:setup.taxRegions.usa' },
  { value: 'canada', labelKey: 'onboarding:setup.taxRegions.canada' },
];

// Cas d'usage métier : on demande ce que l'utilisateur veut FAIRE (langage
// simple) et on en déduit les modules techniques. Evite d'exposer 11 modules.
const USE_CASES = [
  {
    id: 'sell',
    titleKey: 'onboarding:setup.useCases.sell.title',
    descKey: 'onboarding:setup.useCases.sell.desc',
    icon: <Receipt sx={{ fontSize: 24 }} />,
    color: '#2563eb',
    modules: ['clients', 'invoices', 'products'],
  },
  {
    id: 'buy',
    titleKey: 'onboarding:setup.useCases.buy.title',
    descKey: 'onboarding:setup.useCases.buy.desc',
    icon: <ShoppingCart sx={{ fontSize: 24 }} />,
    color: '#7c3aed',
    modules: ['suppliers', 'purchase-orders', 'contracts'],
  },
  {
    id: 'stock',
    titleKey: 'onboarding:setup.useCases.stock.title',
    descKey: 'onboarding:setup.useCases.stock.desc',
    icon: <Inventory sx={{ fontSize: 24 }} />,
    color: '#059669',
    modules: ['products'],
  },
  {
    id: 'all',
    titleKey: 'onboarding:setup.useCases.all.title',
    descKey: 'onboarding:setup.useCases.all.desc',
    icon: <Business sx={{ fontSize: 24 }} />,
    color: '#f59e0b',
    modules: ['clients', 'invoices', 'products', 'suppliers', 'purchase-orders', 'contracts', 'accounting', 'analytics'],
  },
];

// Déduit la liste de modules à partir des cas d'usage choisis.
const modulesFromUseCases = (ids) => {
  const set = new Set(['dashboard']); // toujours présent
  USE_CASES.filter((u) => ids.includes(u.id)).forEach((u) => u.modules.forEach((m) => set.add(m)));
  return Array.from(set);
};

// Formules en langage métier (pas de codes module). Le plan régit quotas,
// nombre d'utilisateurs et fonctionnalités premium.
const PLANS = [
  {
    code: 'free',
    nameKey: 'onboarding:setup.plans.free.name',
    tagKey: 'onboarding:setup.plans.free.tag',
    tagColor: 'text.secondary',
    seatsKey: 'onboarding:setup.plans.free.seats',
    featureKeys: ['onboarding:setup.plans.free.features.clientsProducts', 'onboarding:setup.plans.free.features.basicInvoicing', 'onboarding:setup.plans.free.features.dashboard'],
    ctaKey: 'onboarding:setup.plans.free.cta',
  },
  {
    code: 'pro',
    nameKey: 'onboarding:setup.plans.pro.name',
    tagKey: 'onboarding:setup.plans.pro.tag',
    tagColor: 'success.main',
    popular: true,
    seatsKey: 'onboarding:setup.plans.pro.seats',
    featureKeys: ['onboarding:setup.plans.pro.features.allFree', 'onboarding:setup.plans.pro.features.suppliersPo', 'onboarding:setup.plans.pro.features.accountingAiContracts'],
    ctaKey: 'onboarding:setup.plans.pro.cta',
  },
  {
    code: 'business',
    nameKey: 'onboarding:setup.plans.business.name',
    tagKey: 'onboarding:setup.plans.business.tag',
    tagColor: 'success.main',
    seatsKey: 'onboarding:setup.plans.business.seats',
    featureKeys: ['onboarding:setup.plans.business.features.fullAccounting', 'onboarding:setup.plans.business.features.eSourcing', 'onboarding:setup.plans.business.features.prioritySupport'],
    ctaKey: 'onboarding:setup.plans.business.cta',
  },
];

function OnboardingSetup() {
  const { enqueueSnackbar } = useSnackbar();
  const { t, i18n: i18nInstance } = useTranslation(['onboarding', 'common']);
  const lang = i18nInstance.language || 'fr';

  const reduxCompanyName = useSelector(
    (state) =>
      state?.settings?.companyName ||
      state?.auth?.user?.organization?.name ||
      state?.auth?.user?.organization_name ||
      ''
  );
  const registeredCompanyName = localStorage.getItem('onboarding_company_name') || '';
  const prefillName = reduxCompanyName || registeredCompanyName;

  const [activeStep, setActiveStep] = useState(0);
  const [selectedUseCases, setSelectedUseCases] = useState(['sell']); // au moins un
  // Prix d'un utilisateur supplémentaire lu dans Stripe, dans la monnaie du visiteur.
  const { siege } = usePlansTarifs();
  const { formatPrice } = usePricingCurrency();
  // Formule choisie sur la page Tarifs avant l'inscription, sinon Pro.
  const [selectedPlan, setSelectedPlan] = useState(() => {
    try {
      const choisi = sessionStorage.getItem(PLAN_CHOISI_KEY);
      return PLANS.some((p) => p.code === choisi) ? choisi : 'pro';
    } catch (_) {
      return 'pro';
    }
  });
  const [submitting, setSubmitting] = useState(false);

  const toggleUseCase = (id) => {
    setSelectedUseCases((prev) => {
      if (id === 'all') return prev.includes('all') ? [] : ['all'];
      const next = prev.filter((x) => x !== 'all'); // 'all' exclusif
      return next.includes(id) ? next.filter((x) => x !== id) : [...next, id];
    });
  };
  const [logoPreview, setLogoPreview] = useState(null);
  const [formData, setFormData] = useState({
    companyName: prefillName,
    address: '',
    logo: null,
    defaultCurrency: 'XAF',
    country: 'CM',
    language: ['en', 'de'].includes((i18n.language || 'fr').slice(0, 2)) ? (i18n.language || 'fr').slice(0, 2) : 'fr',
    // Champs optionnels (section repliee) — non bloquants.
    email: '',
    phone: '',
    website: '',
    brandColor: '#2563eb',
    taxRegion: 'international',
    taxNumber: '',
    bankName: '',
    bankAccount: '',
  });

  const handleChange = (field, value) => setFormData((p) => ({ ...p, [field]: value }));

  // Pays : fixe la devise, la TVA, le fuseau et le plan comptable (apps/core/countries.py).
  const [countries, setCountries] = useState([]);
  useEffect(() => {
    api.get('/accounts/countries/')
      .then((r) => setCountries(r.data.countries || []))
      .catch(() => setCountries([]));
  }, []);
  const countryInfo = countries.find((c) => c.code === formData.country);
  // Les noms de pays de l'API sont en français : dans une autre langue, on
  // affiche le nom localisé à partir du code ISO (repli sur le nom de l'API).
  const regionNames = useMemo(() => {
    try { return new Intl.DisplayNames([lang], { type: 'region' }); } catch { return null; }
  }, [lang]);
  const countryLabel = (c) => {
    if (lang.startsWith('fr') || !regionNames) return c.name;
    try { return regionNames.of(c.code) || c.name; } catch { return c.name; }
  };
  const ACCOUNTING_STANDARD_KEYS = {
    syscohada: 'onboarding:setup.company.accountingStandards.syscohada',
    pcg: 'onboarding:setup.company.accountingStandards.pcg',
    us_gaap: 'onboarding:setup.company.accountingStandards.us_gaap',
    skr03: 'onboarding:setup.company.accountingStandards.skr03',
  };
  const accountingStandardLabel = (std) => t(ACCOUNTING_STANDARD_KEYS[std] || 'onboarding:setup.company.accountingStandards.ca');
  const handleCountry = (code) => {
    const c = countries.find((x) => x.code === code);
    setFormData((p) => ({
      ...p, country: code,
      ...(c ? { defaultCurrency: c.currency, taxRegion: c.tax_region } : {}),
    }));
  };

  const handleLogoUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setFormData((p) => ({ ...p, logo: file }));
    const reader = new FileReader();
    reader.onloadend = () => setLogoPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const goToActivity = () => {
    if (!formData.companyName.trim()) {
      enqueueSnackbar(t('onboarding:setup.errors.companyNameRequired'), { variant: 'error' });
      return;
    }
    setActiveStep(1);
  };

  const goToPlan = () => {
    if (selectedUseCases.length === 0) {
      enqueueSnackbar(t('onboarding:setup.errors.chooseActivity'), { variant: 'error' });
      return;
    }
    setActiveStep(2);
  };

  // Finalise : enregistre les paramètres (sans modules — le plan s'en charge),
  // marque l'onboarding terminé, démarre l'essai/plan choisi, puis dashboard.
  const handleFinish = async () => {
    setSubmitting(true);
    try {
      // 1. Paramètres organisation (logo, devise). Région par défaut: à régler
      //    plus finement dans les Paramètres.
      const settings = new FormData();
      settings.append('company_name', formData.companyName);
      settings.append('default_currency', formData.defaultCurrency);
      if (formData.country) settings.append('country', formData.country);
      if (formData.logo) settings.append('company_logo', formData.logo);
      // Champs optionnels (section repliee) : envoyes seulement si renseignes.
      if (formData.address) settings.append('company_address', formData.address);
      if (formData.email) settings.append('company_email', formData.email);
      if (formData.phone) settings.append('company_phone', formData.phone);
      if (formData.website) settings.append('company_website', formData.website);
      if (formData.taxRegion) settings.append('tax_region', formData.taxRegion);
      if (formData.taxNumber) settings.append('company_tax_number', formData.taxNumber);
      await api.post('/accounts/organization/settings/', settings, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      // Modules déduits des cas d'usage choisis. L'assistant IA n'est rattaché
      // à aucun cas d'usage : sans cet ajout, l'étape 4 ci-dessous écrasait le
      // module que l'essai venait d'ouvrir, et un plan payant arrivait sans IA.
      const enabledModules = modulesFromUseCases(selectedUseCases);
      if (selectedPlan !== 'free' && !enabledModules.includes('ai-assistant')) {
        enabledModules.push('ai-assistant');
      }

      // Langue choisie : appliquée tout de suite + enregistrée comme préférence.
      try { i18n.changeLanguage(formData.language); } catch { /* ignore */ }

      // 2. Onboarding terminé + modules choisis.
      await api.put('/accounts/preferences/', {
        enabled_modules: enabledModules,
        preferred_language: formData.language,
        onboarding_completed: true,
        onboarding_data: {
          completed_at: new Date().toISOString(),
          company_name: formData.companyName,
          plan: selectedPlan,
          use_cases: selectedUseCases,
        },
      });

      // 3. Démarrer le plan/essai choisi (quotas, utilisateurs, premium).
      try {
        await api.post('/subscriptions/start-trial/', { plan_code: selectedPlan });
      } catch (e) {
        console.warn('start-trial:', e?.response?.data || e?.message);
      }

      // 4. Aligner les modules de l'organisation sur le choix d'usage
      //    (après start-trial, pour que la sélection d'usage prime).
      try {
        const orgModules = new FormData();
        orgModules.append('enabled_modules', JSON.stringify(enabledModules));
        await api.post('/accounts/organization/settings/', orgModules, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } catch (e) {
        console.warn('sync modules:', e?.response?.data || e?.message);
      }

      localStorage.removeItem('onboarding_company_name');
      window.location.href = '/dashboard';
    } catch (error) {
      const msg = error.response?.data?.error || error.response?.data?.detail || error.message || t('onboarding:setup.errors.unknown');
      enqueueSnackbar(t('onboarding:setup.errors.generic', { message: msg }), { variant: 'error' });
      setSubmitting(false);
    }
  };

  const progressPercent = Math.round(((activeStep + 1) / steps.length) * 100);

  return (
    <Box sx={{
      minHeight: '100vh', pb: { xs: 3, sm: 5 },
      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'background.default' : '#f8fafc'),
    }}>
      {/* Barre supérieure */}
      <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', mb: { xs: 2.5, sm: 4 } }}>
        <Container maxWidth="md" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 1.25 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box component="img" src="/main.png" alt="" sx={{ width: 26, height: 26, objectFit: 'contain' }} />
            <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: -0.3 }}>Procura</Typography>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, fontSize: '0.8rem' }}>
            {progressPercent}%
          </Typography>
        </Container>
      </Box>
      <Container maxWidth="md">
        {/* En-tête */}
        <Box sx={{ mb: 2.5 }}>
          <Typography component="h1" sx={{ fontWeight: 700, fontSize: { xs: '1.3rem', sm: '1.5rem' }, mb: 0.25 }}>
            {t('onboarding:setup.header.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('onboarding:setup.header.subtitle')}
          </Typography>
        </Box>

        {/* Progression en 3 segments */}
        <Box sx={{ mb: 2.5 }}>
          <Box sx={{ display: 'flex', gap: 0.75, mb: 0.75 }}>
            {steps.map((k, i) => (
              <Box key={k} sx={{ flex: 1, height: 4, borderRadius: '2px', bgcolor: i <= activeStep ? 'primary.main' : 'divider', transition: 'background-color .2s' }} />
            ))}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem', fontWeight: 500 }}>
            {t('onboarding:setup.progress', { current: activeStep + 1, total: steps.length, label: t(steps[activeStep]) })}
          </Typography>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 1.5, boxShadow: 'none', overflow: 'hidden' }}>
          <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
            {/* ── Étape 1 : Entreprise ── */}
            {activeStep === 0 && (
              <Box>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem', mb: 0.25 }}>{t('onboarding:setup.company.title')}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {t('onboarding:setup.company.subtitle')}
                </Typography>

                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <input accept="image/*" style={{ display: 'none' }} id="logo-upload" type="file" onChange={handleLogoUpload} />
                    <label htmlFor="logo-upload" style={{ display: 'inline-flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
                      <Box sx={{
                        width: 56, height: 56, border: '1px dashed',
                        borderColor: logoPreview ? 'primary.main' : 'divider', borderRadius: 1,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        overflow: 'hidden', bgcolor: logoPreview ? 'transparent' : 'action.hover', flexShrink: 0,
                      }}>
                        {logoPreview
                          ? <img src={logoPreview} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          : <CloudUpload sx={{ fontSize: 22, color: 'text.disabled' }} />}
                      </Box>
                      <Typography variant="body2" color="primary" sx={{ fontWeight: 600 }}>
                        {t('onboarding:setup.company.logoOptional')}
                      </Typography>
                    </label>
                  </Grid>

                  <Grid item xs={12} md={6}>
                    <TextField
                      required fullWidth size="small" label={t('onboarding:setup.company.companyName')}
                      value={formData.companyName}
                      onChange={(e) => handleChange('companyName', e.target.value)}
                      placeholder={t('onboarding:setup.company.companyNamePlaceholder')}
                      helperText={prefillName ? t('onboarding:setup.company.prefilled') : ''}
                    />
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>{t('onboarding:setup.company.country')}</InputLabel>
                      <Select value={formData.country} label={t('onboarding:setup.company.country')} onChange={(e) => handleCountry(e.target.value)}>
                        {(countries.length ? countries : [{ code: 'CM', name: 'Cameroun' }]).map((c) => (
                          <MenuItem key={c.code} value={c.code}>{countryLabel(c)}</MenuItem>
                        ))}
                      </Select>
                      {countryInfo && (
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5 }}>
                          {t('onboarding:setup.company.countryHint', {
                            rate: lang.startsWith('fr') ? String(countryInfo.vat_rate).replace('.', ',') : String(countryInfo.vat_rate),
                            standard: accountingStandardLabel(countryInfo.accounting_standard),
                          })}
                        </Typography>
                      )}
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <TextField
                      fullWidth size="small" label={t('onboarding:setup.company.address')}
                      value={formData.address}
                      onChange={(e) => handleChange('address', e.target.value)}
                      placeholder={t('onboarding:setup.company.addressPlaceholder')}
                      InputProps={{ startAdornment: <LocationOn sx={{ color: 'text.disabled', mr: 0.5, fontSize: 20 }} /> }}
                    />
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>{t('onboarding:setup.company.currency')}</InputLabel>
                      <Select value={formData.defaultCurrency} label={t('onboarding:setup.company.currency')} onChange={(e) => handleChange('defaultCurrency', e.target.value)}>
                        <MenuItem value="XAF">{t('onboarding:setup.company.currencies.XAF')}</MenuItem>
                        <MenuItem value="XOF">{t('onboarding:setup.company.currencies.XOF')}</MenuItem>
                        {countryInfo && !['XAF', 'XOF', 'EUR', 'USD', 'CAD'].includes(countryInfo.currency) && (
                          <MenuItem value={countryInfo.currency}>{countryInfo.currency}</MenuItem>
                        )}
                        <MenuItem value="EUR">{t('onboarding:setup.company.currencies.EUR')}</MenuItem>
                        <MenuItem value="USD">{t('onboarding:setup.company.currencies.USD')}</MenuItem>
                        <MenuItem value="CAD">{t('onboarding:setup.company.currencies.CAD')}</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>{t('onboarding:setup.company.language')}</InputLabel>
                      <Select
                        value={formData.language}
                        label={t('onboarding:setup.company.language')}
                        onChange={(e) => { handleChange('language', e.target.value); i18n.changeLanguage(e.target.value); }}
                      >
                        <MenuItem value="fr">Français</MenuItem>
                        <MenuItem value="en">English</MenuItem>
                        <MenuItem value="de">Deutsch</MenuItem>
                      </Select>
                      <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5 }}>
                        {t('onboarding:setup.company.languageHint')}
                      </Typography>
                    </FormControl>
                  </Grid>
                </Grid>

                {/* Plus d'informations — repliees, non envahissantes. Tout est
                    optionnel et modifiable plus tard dans les Parametres. */}
                <Accordion
                  disableGutters
                  elevation={0}
                  sx={{
                    mt: 2, border: '1px solid', borderColor: 'divider',
                    borderRadius: 1.5, '&:before': { display: 'none' },
                    bgcolor: 'transparent',
                  }}
                >
                  <AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Tune sx={{ fontSize: 18, color: 'text.secondary' }} />
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {t('onboarding:setup.company.moreInfo')} <Typography component="span" variant="caption" color="text.secondary">{t('onboarding:setup.company.optional')}</Typography>
                      </Typography>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails sx={{ px: 2, pb: 2 }}>
                    <Grid container spacing={2}>
                      <Grid item xs={12} sm={6}>
                        <TextField fullWidth size="small" label={t('onboarding:setup.company.email')} type="email"
                          value={formData.email} onChange={(e) => handleChange('email', e.target.value)}
                          placeholder={t('onboarding:setup.company.emailPlaceholder')} />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <TextField fullWidth size="small" label={t('onboarding:setup.company.phone')}
                          value={formData.phone} onChange={(e) => handleChange('phone', e.target.value)}
                          placeholder="+237 6XX XX XX XX" />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <TextField fullWidth size="small" label={t('onboarding:setup.company.website')}
                          value={formData.website} onChange={(e) => handleChange('website', e.target.value)}
                          placeholder="https://..." />
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>{t('onboarding:setup.company.taxRegion')}</InputLabel>
                          <Select value={formData.taxRegion} label={t('onboarding:setup.company.taxRegion')} onChange={(e) => handleChange('taxRegion', e.target.value)}>
                            {TAX_REGIONS.map((r) => <MenuItem key={r.value} value={r.value}>{t(r.labelKey)}</MenuItem>)}
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} sm={6}>
                        <TextField fullWidth size="small" label={t('onboarding:setup.company.taxNumber')}
                          value={formData.taxNumber} onChange={(e) => handleChange('taxNumber', e.target.value)} />
                      </Grid>
                    </Grid>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                      {t('onboarding:setup.company.editableLater')}
                    </Typography>
                  </AccordionDetails>
                </Accordion>
              </Box>
            )}

            {/* ── Étape 2 : Activité (cas d'usage → modules) ── */}
            {activeStep === 1 && (
              <Box>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem', mb: 0.25 }}>{t('onboarding:setup.activity.title')}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {t('onboarding:setup.activity.subtitle')}
                </Typography>

                <Grid container spacing={1.5}>
                  {USE_CASES.map((u) => {
                    const sel = selectedUseCases.includes(u.id);
                    return (
                      <Grid item xs={12} sm={6} key={u.id}>
                        <Paper
                          onClick={() => toggleUseCase(u.id)}
                          variant="outlined"
                          sx={{
                            p: 1.5, borderRadius: 1.5, cursor: 'pointer', height: '100%',
                            display: 'flex', alignItems: 'flex-start', gap: 1.25,
                            transition: 'border-color .15s, background-color .15s',
                            borderColor: sel ? 'primary.main' : 'divider',
                            outline: sel ? '1px solid' : 'none', outlineColor: 'primary.main', outlineOffset: -2,
                            bgcolor: sel ? 'rgba(37,99,235,0.04)' : 'background.paper',
                            '&:hover': { borderColor: sel ? 'primary.main' : 'text.disabled' },
                            position: 'relative',
                          }}
                        >
                          <Box sx={{
                            width: 36, height: 36, borderRadius: 1, flexShrink: 0,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: u.color,
                            bgcolor: `${u.color}14`, '& svg': { fontSize: 20 },
                            transition: 'all 0.18s',
                          }}>
                            {u.icon}
                          </Box>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', pr: 3 }}>{t(u.titleKey)}</Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
                              {t(u.descKey)}
                            </Typography>
                          </Box>
                          {sel && <CheckCircle sx={{ color: 'primary.main', fontSize: 18, position: 'absolute', top: 10, right: 10 }} />}
                        </Paper>
                      </Grid>
                    );
                  })}
                </Grid>
              </Box>
            )}

            {/* ── Étape 3 : Formule ── */}
            {activeStep === 2 && (
              <Box>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem', mb: 0.25 }}>{t('onboarding:setup.plan.title')}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, p: 1.25, mt: 1, mb: 2, borderRadius: 1, bgcolor: 'rgba(22,163,74,0.06)', border: '1px solid', borderColor: 'rgba(22,163,74,0.25)' }}>
                  <CheckCircle sx={{ color: 'success.main', fontSize: 20, mt: 0.2 }} />
                  <Typography variant="body2" color="text.secondary">
                    <Trans t={t} i18nKey="onboarding:setup.plan.trialNotice" components={{ strong: <strong /> }} />
                  </Typography>
                </Box>

                <Grid container spacing={2}>
                  {PLANS.map((p) => {
                    const sel = selectedPlan === p.code;
                    return (
                      <Grid item xs={12} sm={4} key={p.code}>
                        <Paper
                          onClick={() => setSelectedPlan(p.code)}
                          variant="outlined"
                          sx={{
                            p: 2, borderRadius: 1.5, cursor: 'pointer', height: '100%', position: 'relative',
                            transition: 'all 0.2s',
                            borderColor: sel ? 'primary.main' : 'divider',
                            outline: sel ? '1px solid' : 'none', outlineColor: 'primary.main', outlineOffset: -2,
                            bgcolor: sel ? 'rgba(37,99,235,0.04)' : 'background.paper',
                          }}
                        >
                          {p.popular && (
                            <Box sx={{ position: 'absolute', top: -10, right: 12, bgcolor: 'primary.main', color: '#fff', fontWeight: 700, fontSize: 11, px: 1, py: 0.25, borderRadius: 0.5 }}>
                              {t('onboarding:setup.plan.recommended')}
                            </Box>
                          )}
                          <Typography sx={{ fontWeight: 800, fontSize: '1.05rem' }}>{t(p.nameKey)}</Typography>
                          <Typography variant="caption" sx={{ color: p.tagColor, fontWeight: 700 }}>{t(p.tagKey)}</Typography>
                          <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.5, color: sel ? 'primary.main' : 'text.secondary' }}>
                            <People sx={{ fontSize: 16 }} />
                            <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '0.8rem' }}>{avecPrixSiege(t(p.seatsKey), formatPrice(siege.prix, siege.devise))}</Typography>
                          </Box>
                          <Box sx={{ mt: 1.25, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                            {p.featureKeys.map((f, i) => (
                              <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                <CheckCircle sx={{ fontSize: 15, color: sel ? 'primary.main' : 'text.disabled' }} />
                                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>{t(f)}</Typography>
                              </Box>
                            ))}
                          </Box>
                        </Paper>
                      </Grid>
                    );
                  })}
                </Grid>
              </Box>
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
          {activeStep === 0 && (
            <>
              <Button onClick={() => { setActiveStep(2); }} color="inherit" sx={{ color: 'text.secondary' }}>
                {t('onboarding:actions.skip')}
              </Button>
              <Button variant="contained" onClick={goToActivity} sx={{ minWidth: 140 }}>
                {t('onboarding:actions.continue')}
              </Button>
            </>
          )}
          {activeStep === 1 && (
            <>
              <Button onClick={() => setActiveStep(0)} variant="outlined" sx={{ minWidth: 100 }}>
                {t('onboarding:actions.back')}
              </Button>
              <Button variant="contained" onClick={goToPlan} sx={{ minWidth: 140 }}>
                {t('onboarding:actions.continue')}
              </Button>
            </>
          )}
          {activeStep === 2 && (
            <>
              <Button onClick={() => setActiveStep(1)} variant="outlined" disabled={submitting} sx={{ minWidth: 100 }}>
                {t('onboarding:actions.back')}
              </Button>
              <Button variant="contained" disableElevation onClick={handleFinish} disabled={submitting} sx={{ minWidth: 220, fontWeight: 700, textTransform: 'none' }}>
                {submitting ? t('onboarding:setup.activating') : t(PLANS.find((p) => p.code === selectedPlan)?.ctaKey || 'onboarding:setup.start')}
              </Button>
            </>
          )}
        </Box>
        {activeStep === 2 && (
          <Typography variant="caption" color="text.secondary" display="block" textAlign="center" sx={{ mt: 1.5 }}>
            {t('onboarding:setup.noCardRequired')}
          </Typography>
        )}
      </Container>
    </Box>
  );
}

export default OnboardingSetup;
