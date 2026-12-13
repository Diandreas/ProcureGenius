// Page "Mot de passe oublie" : saisie de l'email -> le backend envoie un lien
// de reinitialisation (POST /auth/forgot-password/). Pour des raisons de
// securite, le backend repond toujours pareil que l'email existe ou non.

import React, { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, TextField, Button, Typography, Alert, CircularProgress, Link } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { authAPI } from '../../services/api';
import AuthShell from '../../components/auth/AuthShell';

export function BackToLogin({ label }) {
  return (
    <Typography align="center" sx={{ fontSize: '0.875rem' }}>
      <Link
        component={RouterLink}
        to="/login"
        underline="hover"
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}
      >
        <ArrowBack sx={{ fontSize: 16 }} /> {label}
      </Link>
    </Typography>
  );
}

export default function ForgotPassword() {
  const { t } = useTranslation(['auth', 'common']);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email) { setError(t('auth:forgotPassword.page.emailRequired')); return; }
    setLoading(true);
    try {
      await authAPI.forgotPassword(email.trim().toLowerCase());
      setDone(true);
    } catch (err) {
      setError(err?.response?.data?.error || t('auth:forgotPassword.page.genericError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t('auth:forgotPassword.page.title')}
      subtitle={t('auth:forgotPassword.page.intro')}
      footer={<BackToLogin label={t('auth:forgotPassword.page.backToLogin')} />}
    >
      {done ? (
        <Alert severity="success">{t('auth:forgotPassword.page.sent')}</Alert>
      ) : (
        <Box component="form" onSubmit={handleSubmit}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField
            fullWidth
            required
            size="small"
            type="email"
            name="email"
            autoComplete="email"
            label={t('auth:forgotPassword.page.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
          <Button
            type="submit"
            fullWidth
            variant="contained"
            disableElevation
            disabled={loading}
            sx={{ mt: 2, py: 1.1, fontWeight: 600, textTransform: 'none', borderRadius: 1 }}
          >
            {loading ? <CircularProgress size={20} sx={{ color: 'white' }} /> : t('auth:forgotPassword.page.sendLink')}
          </Button>
        </Box>
      )}
    </AuthShell>
  );
}
