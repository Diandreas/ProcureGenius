import React, { useEffect, useRef, useState } from 'react';
import {
  Box, Container, Typography, Grid, Button, TextField, Alert, CircularProgress, Stack, useTheme,
} from '@mui/material';
import { EmailOutlined, WhatsApp, YouTube, Send, CheckCircleOutline } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import ReCAPTCHA from 'react-google-recaptcha';
import api from '../../services/api';
import usePageMeta from '../../hooks/usePageMeta';

// Clé publique reCAPTCHA v2. Absente (dev, ou déploiement sans captcha) :
// on n'affiche pas le widget — sinon il plante toute la page avec
// « Missing required parameters: sitekey » — et on n'exige pas de jeton.
// Le serveur reste seul juge : si RECAPTCHA_SECRET_KEY y est configurée,
// il refuse toujours un message sans jeton valide.
// Repli seulement si GET /contact/config/ est injoignable : le serveur est la source
// de vérité et n'active le captcha que si les DEUX clés (site + secrète) sont configurées.
const FALLBACK_RECAPTCHA_SITE_KEY = (import.meta.env.VITE_RECAPTCHA_SITE_KEY || '').trim();

const EMPTY_FORM = { name: '', email: '', subject: '', message: '' };

const cardSx = {
  p: 2.5,
  borderRadius: 1.5,
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
};

function ChannelIcon({ children }) {
  return (
    <Box sx={{
      width: 36, height: 36, borderRadius: 1, flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      bgcolor: 'action.hover', color: 'primary.main',
    }}>
      {children}
    </Box>
  );
}

export default function PublicSupport() {
  const theme = useTheme();
  const { t } = useTranslation(['public']);
  usePageMeta({ page: 'support', path: '/support' });
  const recaptchaRef = useRef(null);

  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState('');
  const [recaptchaSiteKey, setRecaptchaSiteKey] = useState(null); // null = configuration en cours

  useEffect(() => {
    let annule = false;
    api.get('/contact/config/')
      .then(({ data }) => {
        if (annule) return;
        const actif = Boolean(data?.captcha_enabled && data?.recaptcha_site_key);
        setRecaptchaSiteKey(actif ? data.recaptcha_site_key : '');
      })
      .catch(() => { if (!annule) setRecaptchaSiteKey(FALLBACK_RECAPTCHA_SITE_KEY); });
    return () => { annule = true; };
  }, []);

  const configLoading = recaptchaSiteKey === null;
  const captchaEnabled = Boolean(recaptchaSiteKey);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (configLoading) return;
    let recaptchaToken = '';
    if (captchaEnabled) {
      recaptchaToken = recaptchaRef.current?.getValue() || '';
      if (!recaptchaToken) {
        setFormError(t('public:support.form.recaptchaRequired'));
        return;
      }
    }

    setSending(true);
    try {
      await api.post('/contact/', {
        ...form,
        ...(recaptchaToken ? { recaptcha_token: recaptchaToken } : {}),
      });
      setSuccess(true);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormError(err.response?.data?.error || t('public:support.form.errorTitle'));
    } finally {
      recaptchaRef.current?.reset();
      setSending(false);
    }
  };

  return (
    <Box sx={{ width: '100%', py: { xs: 4, md: 6 } }}>
      <Container maxWidth="lg">
        {/* En-tête */}
        <Box sx={{ mb: { xs: 3, md: 4 }, maxWidth: 680 }}>
          <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'primary.main', mb: 1 }}>
            {t('public:support.badge')}
          </Typography>
          <Typography component="h1" sx={{ fontWeight: 800, fontSize: { xs: '1.75rem', md: '2.125rem' }, letterSpacing: '-0.02em', lineHeight: 1.2, mb: 1 }}>
            {t('public:support.title')}
          </Typography>
          <Typography color="text.secondary" sx={{ fontSize: '0.95rem', lineHeight: 1.6 }}>
            {t('public:support.intro')}
          </Typography>
        </Box>

        <Grid container spacing={{ xs: 2, md: 3 }} alignItems="flex-start">
          {/* Canaux de contact */}
          <Grid item xs={12} md={5}>
            <Stack spacing={2}>
              <Box sx={cardSx}>
                <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5 }}>
                  <ChannelIcon><EmailOutlined fontSize="small" /></ChannelIcon>
                  <Box>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('public:support.email.title')}</Typography>
                    <Typography color="text.secondary" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
                      {t('public:support.email.desc')}
                    </Typography>
                  </Box>
                </Box>
                <Button href="mailto:report.makeitreal@gmail.com" variant="outlined" fullWidth
                  sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>
                  report.makeitreal@gmail.com
                </Button>
              </Box>

              <Box sx={cardSx}>
                <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5 }}>
                  <ChannelIcon><WhatsApp fontSize="small" /></ChannelIcon>
                  <Box>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('public:support.whatsapp.title')}</Typography>
                    <Typography color="text.secondary" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
                      {t('public:support.whatsapp.desc')}
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr', lg: '1fr 1fr' }, gap: 1 }}>
                  <Button href="https://wa.me/237693427913" target="_blank" rel="noopener" variant="outlined"
                    sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>
                    +237 693 42 79 13
                  </Button>
                  <Button href="https://wa.me/447575894429" target="_blank" rel="noopener" variant="outlined"
                    sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>
                    +44 7575 894429
                  </Button>
                </Box>
              </Box>

              <Box sx={{ ...cardSx, bgcolor: 'transparent', display: 'flex', gap: 1.5 }}>
                <ChannelIcon><YouTube fontSize="small" /></ChannelIcon>
                <Box>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('public:support.youtube.title')}</Typography>
                  <Typography color="text.secondary" sx={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
                    {t('public:support.youtube.desc')}{' '}
                    <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{t('public:support.youtube.comingSoon')}</Box>
                  </Typography>
                </Box>
              </Box>
            </Stack>
          </Grid>

          {/* Formulaire */}
          <Grid item xs={12} md={7}>
            <Box sx={{ ...cardSx, p: { xs: 2.5, md: 3 } }}>
              <Typography component="h2" sx={{ fontWeight: 700, fontSize: '1.05rem', mb: 0.5 }}>
                {t('public:support.form.title')}
              </Typography>
              <Typography color="text.secondary" sx={{ fontSize: '0.85rem', mb: 2.5 }}>
                {t('public:support.form.subtitle')}
              </Typography>

              {success ? (
                <Box sx={{ textAlign: 'center', py: 4 }}>
                  <CheckCircleOutline sx={{ fontSize: 40, color: 'success.main', mb: 1 }} />
                  <Typography sx={{ fontWeight: 700, fontSize: '1rem', mb: 0.5 }}>{t('public:support.form.successTitle')}</Typography>
                  <Typography color="text.secondary" sx={{ fontSize: '0.875rem', mb: 2.5 }}>{t('public:support.form.successDesc')}</Typography>
                  <Button variant="outlined" onClick={() => setSuccess(false)} sx={{ borderRadius: 1, textTransform: 'none' }}>
                    {t('public:support.form.sendAnother')}
                  </Button>
                </Box>
              ) : (
                <Box component="form" onSubmit={handleSubmit}>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <TextField size="small" label={t('public:support.form.name')} name="name"
                        value={form.name} onChange={handleChange} required fullWidth autoComplete="name" />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField size="small" label={t('public:support.form.email')} name="email" type="email"
                        value={form.email} onChange={handleChange} required fullWidth autoComplete="email" />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField size="small" label={t('public:support.form.subject')} name="subject"
                        value={form.subject} onChange={handleChange} required fullWidth />
                    </Grid>
                    <Grid item xs={12}>
                      <TextField size="small" label={t('public:support.form.message')} name="message"
                        value={form.message} onChange={handleChange} required fullWidth multiline minRows={5}
                        placeholder={t('public:support.form.messagePlaceholder')} />
                    </Grid>

                    {captchaEnabled && (
                      <Grid item xs={12}>
                        <ReCAPTCHA ref={recaptchaRef} sitekey={recaptchaSiteKey} theme={theme.palette.mode === 'dark' ? 'dark' : 'light'} />
                      </Grid>
                    )}

                    {formError && (
                      <Grid item xs={12}>
                        <Alert severity="error">{formError}</Alert>
                      </Grid>
                    )}

                    <Grid item xs={12}>
                      <Button
                        type="submit"
                        variant="contained"
                        disableElevation
                        disabled={sending || configLoading}
                        startIcon={sending ? <CircularProgress size={16} color="inherit" /> : <Send fontSize="small" />}
                        sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600, px: 3 }}
                      >
                        {sending ? t('public:support.form.sending') : t('public:support.form.submit')}
                      </Button>
                    </Grid>
                  </Grid>
                </Box>
              )}
            </Box>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
}
