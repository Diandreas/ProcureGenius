import React, { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  TextField,
  Button,
  Typography,
  Alert,
  CircularProgress,
  Link,
  InputAdornment,
  IconButton,
} from '@mui/material';
import { Visibility, VisibilityOff } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { login, googleLogin, clearError } from '../../store/slices/authSlice';
import AuthShell from '../../components/auth/AuthShell';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';

const checkIfOnboardingNeeded = (userData) => {
  if (userData.preferences?.onboarding_completed === true) return false;
  const organization = userData.organization;
  if (!organization) return true;
  if (!organization.name || organization.name.startsWith('Organization ')) return true;
  if (!userData.first_name || !userData.last_name ||
    userData.first_name === 'User' || userData.last_name === 'User') return true;
  return false;
};

function LoginEnhanced() {
  const dispatch = useDispatch();
  const { loading, error } = useSelector((state) => state.auth);
  const { t } = useTranslation(['auth', 'common']);

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await dispatch(login({ username: formData.email, password: formData.password }));
    if (login.fulfilled.match(result)) {
      const user = result.payload.user;
      window.location.href = user?.preferences?.onboarding_completed === false ? '/onboarding' : '/dashboard';
    }
  };

  // `arg` = access_token (web) ou { idToken, accessToken } (natif).
  const onGoogleToken = async (arg) => {
    const result = await dispatch(googleLogin(arg));
    if (googleLogin.fulfilled.match(result)) {
      window.location.href = checkIfOnboardingNeeded(result.payload.user) ? '/onboarding' : '/dashboard';
    }
  };

  return (
    <AuthShell
      title={t('auth:login.welcomeBack')}
      subtitle={t('auth:login.subtitle')}
      footer={
        <>
          <Typography variant="body2" align="center" color="text.secondary">
            {t('auth:login.noAccount')}{' '}
            <Link component={RouterLink} to="/register" underline="hover" sx={{ fontWeight: 600 }}>
              {t('auth:login.signUp')}
            </Link>
          </Typography>
          <Typography align="center" sx={{ mt: 1, fontSize: '0.8rem' }}>
            <Link component={RouterLink} to="/pricing" underline="hover" color="text.secondary">
              {t('auth:login.viewPricing')}
            </Link>
          </Typography>
        </>
      }
    >
      {error && (
        <Alert severity="error" onClose={() => dispatch(clearError())} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <GoogleAuthButton
        label={t('auth:login.google')}
        dividerLabel={t('auth:login.or')}
        onToken={onGoogleToken}
        onError={(e) => e && console.error('Google:', e?.message || e)}
        disabled={loading}
      />

      <Box component="form" onSubmit={handleSubmit} noValidate={false}>
        <TextField
          required
          fullWidth
          size="small"
          id="email"
          label={t('auth:login.email')}
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          value={formData.email}
          onChange={handleChange}
          sx={{ mb: 2 }}
        />
        <TextField
          required
          fullWidth
          size="small"
          name="password"
          label={t('auth:login.password')}
          type={showPassword ? 'text' : 'password'}
          id="password"
          autoComplete="current-password"
          value={formData.password}
          onChange={handleChange}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  edge="end"
                  aria-label={t(showPassword ? 'auth:shell.hidePassword' : 'auth:shell.showPassword')}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
        <Box sx={{ textAlign: 'right', mt: 1 }}>
          <Link component={RouterLink} to="/forgot-password" underline="hover" sx={{ fontSize: '0.8rem', fontWeight: 500 }}>
            {t('auth:login.forgotPassword')}
          </Link>
        </Box>
        <Button
          type="submit"
          fullWidth
          variant="contained"
          disableElevation
          disabled={loading}
          sx={{ mt: 2, py: 1.1, fontWeight: 600, textTransform: 'none', borderRadius: 1 }}
        >
          {loading ? <CircularProgress size={20} sx={{ color: 'white' }} /> : t('auth:login.signIn')}
        </Button>
      </Box>
    </AuthShell>
  );
}

export default LoginEnhanced;
