import React, { useEffect, useState } from 'react';
import { Box, Container, Typography, Button, CircularProgress } from '@mui/material';
import { CheckCircleOutline } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import subscriptionAPI from '../services/subscriptionAPI';

const SubscriptionSuccess = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['public']);
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let redirectTimer;
    const activate = async () => {
      try {
        // Activer l'abonnement de façon synchrone (sans dépendre du webhook)
        if (sessionId) {
          try { await subscriptionAPI.confirmStripeSession(sessionId); } catch { /* le webhook prendra le relais */ }
        }
        const data = await subscriptionAPI.getStatus();
        setStatus(data);
      } catch {
        // ignore
      } finally {
        setLoading(false);
        // Redirection automatique vers le dashboard après un court instant
        redirectTimer = setTimeout(() => navigate('/dashboard'), 2500);
      }
    };
    activate();
    return () => clearTimeout(redirectTimer);
  }, [sessionId, navigate]);

  const planName = status?.subscription?.plan?.name || t('public:subscriptionSuccess.defaultPlan');

  return (
    <Box sx={{ py: { xs: 6, md: 10 } }}>
      <Container maxWidth="sm">
        <Box
          sx={{
            p: { xs: 3, sm: 4 },
            textAlign: 'center',
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1.5,
          }}
        >
          {loading ? (
            <Box sx={{ py: 4 }}><CircularProgress size={32} /></Box>
          ) : (
            <>
              <CheckCircleOutline sx={{ fontSize: 40, color: 'success.main', mb: 1.5 }} />
              <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'success.main', mb: 0.5 }}>
                {t('public:subscriptionSuccess.badge')}
              </Typography>
              <Typography component="h1" sx={{ fontSize: { xs: '1.375rem', sm: '1.5rem' }, fontWeight: 700, mb: 1 }}>
                {t('public:subscriptionSuccess.title', { plan: planName })}
              </Typography>
              <Typography color="text.secondary" sx={{ fontSize: '0.9rem', lineHeight: 1.6, mb: 2.5 }}>
                {t('public:subscriptionSuccess.desc')}
              </Typography>
              <Button
                variant="contained"
                disableElevation
                onClick={() => navigate('/dashboard')}
                sx={{ borderRadius: 1, fontWeight: 600, textTransform: 'none', px: 3 }}
              >
                {t('public:subscriptionSuccess.cta')}
              </Button>
              <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 2 }}>
                {t('public:subscriptionSuccess.redirecting')}
              </Typography>
              {sessionId && (
                <Typography sx={{ fontSize: '0.7rem', color: 'text.disabled', mt: 0.5 }}>
                  {t('public:subscriptionSuccess.reference', { ref: sessionId.slice(0, 20) })}
                </Typography>
              )}
            </>
          )}
        </Box>
      </Container>
    </Box>
  );
};

export default SubscriptionSuccess;
