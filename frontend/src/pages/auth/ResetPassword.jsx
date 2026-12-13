// Page "Reinitialiser le mot de passe" : ouverte via le lien email
// /reset-password?token=...&email=... -> POST /auth/reset-password/.

import React, { useState } from 'react';
import { Link as RouterLink, useSearchParams, useNavigate } from 'react-router-dom';
import {
  Box, TextField, Button, Alert, CircularProgress, InputAdornment, IconButton,
} from '@mui/material';
import { Visibility, VisibilityOff } from '@mui/icons-material';
import { useTranslation, Trans } from 'react-i18next';
import { authAPI } from '../../services/api';
import AuthShell from '../../components/auth/AuthShell';
import { BackToLogin } from './ForgotPassword';

export default function ResetPassword() {
  const { t } = useTranslation(['auth', 'common']);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const email = params.get('email') || '';

  const [pwd, setPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const invalidLink = !token || !email;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (pwd.length < 8) { setError(t('auth:resetPassword.page.passwordMinLength')); return; }
    if (pwd !== confirm) { setError(t('auth:resetPassword.page.passwordsMismatch')); return; }
    setLoading(true);
    try {
      await authAPI.resetPassword({ email, token, new_password: pwd });
      setDone(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(err?.response?.data?.error || t('auth:resetPassword.page.invalidOrExpired'));
    } finally {
      setLoading(false);
    }
  };

  const subtitle = !invalidLink && !done
    ? <Trans t={t} i18nKey="auth:resetPassword.page.forAccount" values={{ email }} components={{ strong: <strong /> }} />
    : null;

  return (
    <AuthShell
      title={t('auth:resetPassword.page.title')}
      subtitle={subtitle}
      footer={<BackToLogin label={t('auth:resetPassword.page.backToLogin')} />}
    >
      {invalidLink ? (
        <Box sx={{ mt: 2 }}>
          <Alert severity="error">{t('auth:resetPassword.page.invalidLink')}</Alert>
          <Button
            component={RouterLink}
            to="/forgot-password"
            fullWidth
            variant="outlined"
            sx={{ mt: 2, py: 1, fontWeight: 600, textTransform: 'none', borderRadius: 1 }}
          >
            {t('auth:login.forgotPassword')}
          </Button>
        </Box>
      ) : done ? (
        <Alert severity="success" sx={{ mt: 2 }}>{t('auth:resetPassword.page.success')}</Alert>
      ) : (
        <Box component="form" onSubmit={handleSubmit}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField
            fullWidth
            required
            size="small"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            label={t('auth:resetPassword.page.newPassword')}
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            autoFocus
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    edge="end"
                    aria-label={t(show ? 'auth:shell.hidePassword' : 'auth:shell.showPassword')}
                    onClick={() => setShow(!show)}
                  >
                    {show ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
            sx={{ mb: 2 }}
          />
          <TextField
            fullWidth
            required
            size="small"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            label={t('auth:resetPassword.page.confirmPassword')}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button
            type="submit"
            fullWidth
            variant="contained"
            disableElevation
            disabled={loading}
            sx={{ mt: 2, py: 1.1, fontWeight: 600, textTransform: 'none', borderRadius: 1 }}
          >
            {loading ? <CircularProgress size={20} sx={{ color: 'white' }} /> : t('auth:resetPassword.page.submit')}
          </Button>
        </Box>
      )}
    </AuthShell>
  );
}
