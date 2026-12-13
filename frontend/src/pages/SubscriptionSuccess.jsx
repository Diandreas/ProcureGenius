import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Container, Typography, Button, CircularProgress, Chip, Stack } from '@mui/material';
import { CheckCircle, Rocket, HourglassTop, ErrorOutline } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import subscriptionAPI from '../services/subscriptionAPI';
import { isNativePlatform } from '../utils/platform';

// Vérification espacée (Fapshi limite payment-status à 6 requêtes/min par
// transaction ; le serveur met aussi en cache 10 s).
const POLL_INTERVAL_MS = 6000;
const MAX_POLLS = 20; // ~2 minutes, puis bouton « Vérifier à nouveau »
// Carte : dans l'app native, on arrive ici AVANT d'avoir payé (la page Stripe
// est ouverte dans un onglet in-app) : 24 s ne suffisaient pas.
const STRIPE_POLL_MS = 4000;
const STRIPE_MAX_POLLS = 30; // ~2 minutes

/**
 * Retour de paiement.
 * - Carte (Stripe) : ?session_id=cs_...  -> confirm-session
 * - Mobile Money (Fapshi) : ?provider=fapshi&ref=<référence> -> verify (côté
 *   serveur, auprès de Fapshi). Les paramètres de l'URL ne valent JAMAIS
 *   preuve de paiement : seul le serveur décide.
 */
const SubscriptionSuccess = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['subscription', 'common']);
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const provider = params.get('provider');
  const ref = params.get('ref');
  const isFapshi = provider === 'fapshi' && Boolean(ref);

  // 'checking' | 'pending' | 'success' | 'failed' | 'expired' | 'error'
  const [state, setState] = useState('checking');
  const [planName, setPlanName] = useState('');
  const [stopped, setStopped] = useState(false); // vérifications automatiques épuisées
  const polls = useRef(0);
  const timer = useRef(null);
  const alive = useRef(true);

  const loadPlanName = useCallback(async () => {
    try {
      const data = await subscriptionAPI.getStatus();
      if (alive.current) setPlanName(data?.subscription?.plan?.name || '');
    } catch { /* nom facultatif */ }
  }, []);

  const checkFapshi = useCallback(async () => {
    clearTimeout(timer.current);
    try {
      const res = await subscriptionAPI.verifyFapshiPayment(ref);
      if (!alive.current) return;
      if (res?.activated) {
        setState('success');
        loadPlanName();
        return;
      }
      if (res?.status === 'EXPIRED' || res?.status === 'ERROR') { setState('expired'); return; }
      // FAILED n'est pas définitif pour un lien de paiement (le client peut
      // réessayer sur la page Fapshi) : on l'affiche mais on continue de vérifier.
      setState(res?.status === 'FAILED' ? 'failed' : 'pending');
    } catch (err) {
      if (!alive.current) return;
      if (err?.response?.status === 404 || err?.response?.status === 400) { setState('error'); return; }
      setState('pending');
    }
    polls.current += 1;
    if (polls.current < MAX_POLLS) {
      timer.current = setTimeout(checkFapshi, POLL_INTERVAL_MS);
    } else {
      setStopped(true);
    }
  }, [ref, loadPlanName]);

  const checkStripe = useCallback(async () => {
    clearTimeout(timer.current);
    let activated = false;
    if (sessionId) {
      try {
        const res = await subscriptionAPI.confirmStripeSession(sessionId);
        activated = Boolean(res?.activated);
      } catch { /* le webhook peut encore activer : on vérifie le statut */ }
    }
    if (!activated) {
      try {
        const data = await subscriptionAPI.getStatus();
        const sub = data?.subscription;
        activated = Boolean(sub?.has_stripe_subscription && sub?.status === 'active');
      } catch { /* ignore */ }
    }
    if (!alive.current) return;
    if (activated) {
      setState('success');
      loadPlanName();
      return;
    }
    setState('pending');
    polls.current += 1;
    if (polls.current < STRIPE_MAX_POLLS) {
      timer.current = setTimeout(checkStripe, STRIPE_POLL_MS);
    } else {
      // Toujours en attente (pas une erreur) : bouton « Vérifier à nouveau ».
      setStopped(true);
    }
  }, [sessionId, loadPlanName]);

  const start = useCallback(() => {
    polls.current = 0;
    setStopped(false);
    setState('checking');
    if (isFapshi) checkFapshi(); else checkStripe();
  }, [isFapshi, checkFapshi, checkStripe]);

  useEffect(() => {
    alive.current = true;
    start();
    return () => { alive.current = false; clearTimeout(timer.current); };
  }, [start]);

  // App native : à la fermeture de l'onglet de paiement in-app, on revérifie
  // tout de suite (sans attendre la prochaine vérification espacée).
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (!isNativePlatform()) return undefined;
    let handle;
    let cancelled = false;
    import('@capacitor/browser')
      .then(({ Browser }) => Browser.addListener('browserFinished', () => {
        if (alive.current && stateRef.current !== 'success') start();
      }))
      .then((h) => { if (cancelled) h?.remove(); else handle = h; })
      .catch(() => { /* plugin indisponible */ });
    return () => { cancelled = true; handle?.remove(); };
  }, [start]);

  // Redirection automatique vers le tableau de bord après succès.
  useEffect(() => {
    if (state !== 'success') return undefined;
    const id = setTimeout(() => navigate('/dashboard'), 3500);
    return () => clearTimeout(id);
  }, [state, navigate]);

  const pollingStopped = state === 'pending' && stopped;
  const btnSx = { borderRadius: 2, fontWeight: 700, px: 4, py: 1.25, textTransform: 'none' };

  let content;
  if (state === 'checking') {
    content = (
      <>
        <CircularProgress size={64} sx={{ mb: 3 }} />
        <Typography variant="h6" fontWeight={700}>{t('subscription:success.checking')}</Typography>
      </>
    );
  } else if (state === 'success') {
    content = (
      <>
        <CheckCircle sx={{ fontSize: 80, color: '#10b981', mb: 2 }} />
        <Chip icon={<Rocket />} label={t('subscription:success.activatedChip')} color="success" sx={{ mb: 3, fontWeight: 700, fontSize: 14, px: 1 }} />
        <Typography variant="h4" fontWeight={800} gutterBottom>
          {t('subscription:success.welcome', { plan: planName || t('subscription:success.defaultPlan') })}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
          {t('subscription:success.activeText')}
        </Typography>
        {(ref || sessionId) && (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 3 }}>
            {t('subscription:success.reference', { ref: (ref || sessionId).slice(0, 24) })}
          </Typography>
        )}
        <Button variant="contained" size="large" onClick={() => navigate('/dashboard')}
          sx={{ ...btnSx, bgcolor: '#6366f1', '&:hover': { bgcolor: '#4f46e5' } }}>
          {t('subscription:success.goDashboard')}
        </Button>
      </>
    );
  } else {
    const failed = state === 'failed' || state === 'expired';
    const titleKey = {
      pending: 'pendingTitle', failed: 'failedTitle', expired: 'expiredTitle', error: 'errorTitle',
    }[state];
    const textKey = state === 'pending'
      ? (pollingStopped ? 'stillPendingText' : (isFapshi ? 'pendingTextMobileMoney' : 'pendingText'))
      : { failed: 'failedText', expired: 'expiredText', error: 'errorText' }[state];
    content = (
      <>
        {state === 'pending'
          ? <HourglassTop sx={{ fontSize: 72, color: '#f59e0b', mb: 2 }} />
          : <ErrorOutline sx={{ fontSize: 72, color: failed ? '#ef4444' : '#f59e0b', mb: 2 }} />}
        <Typography variant="h5" fontWeight={800} gutterBottom>{t(`subscription:success.${titleKey}`)}</Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>{t(`subscription:success.${textKey}`)}</Typography>
        {state === 'pending' && !pollingStopped && <CircularProgress size={28} sx={{ mb: 3 }} />}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center">
          {(state !== 'pending' || pollingStopped) && state !== 'expired' && (
            <Button variant="contained" onClick={start} sx={btnSx}>{t('subscription:success.checkAgain')}</Button>
          )}
          {(failed || state === 'error' || pollingStopped) && (
            <Button variant={state === 'expired' ? 'contained' : 'outlined'} onClick={() => navigate('/subscription/plans')} sx={btnSx}>
              {t('subscription:success.retryPayment')}
            </Button>
          )}
          <Button variant="text" onClick={() => navigate('/dashboard')} sx={btnSx}>
            {t('subscription:success.goDashboard')}
          </Button>
        </Stack>
        {ref && (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 3 }}>
            {t('subscription:success.reference', { ref: ref.slice(0, 24) })}
          </Typography>
        )}
      </>
    );
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f8fafc', display: 'flex', alignItems: 'center' }}>
      <Container maxWidth="sm">
        <Box textAlign="center" sx={{ p: { xs: 4, sm: 6 }, bgcolor: 'white', borderRadius: 4, boxShadow: '0 8px 32px rgba(0,0,0,0.08)' }}>
          {content}
        </Box>
      </Container>
    </Box>
  );
};

export default SubscriptionSuccess;
