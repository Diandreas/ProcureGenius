import React, { useState } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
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
  FormControlLabel,
  Checkbox,
} from '@mui/material';
import { Visibility, VisibilityOff, CheckCircle } from '@mui/icons-material';
import { setAuthenticated, googleLogin } from '../../store/slices/authSlice';
import { getAnonId } from '../../services/tracking';
import api from '../../services/api';
import AuthShell from '../../components/auth/AuthShell';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';

function Register() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { t } = useTranslation(['auth', 'common']);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
    organizationName: '',
    acceptTerms: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleChange = (e) => {
    const { name, value, checked } = e.target;
    setFormData({ ...formData, [name]: name === 'acceptTerms' ? checked : value });
  };

  const validateForm = () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      setError(t('auth:register.validation.emailInvalid'));
      return false;
    }
    if (formData.password.length < 8) {
      setError(t('auth:register.validation.passwordMinLength'));
      return false;
    }
    if (formData.password !== formData.confirmPassword) {
      setError(t('auth:register.validation.passwordsMismatch'));
      return false;
    }
    if (!formData.acceptTerms) {
      setError(t('auth:register.validation.termsRequired'));
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!validateForm()) return;
    setLoading(true);
    try {
      const response = await api.post('/auth/register/', {
        email: formData.email,
        password: formData.password,
        first_name: formData.firstName,
        last_name: formData.lastName,
        organization_name: formData.organizationName,
        anon_id: getAnonId(), // relie la visite anonyme au compte (conversion)
      });
      if (response.data.token) {
        localStorage.setItem('authToken', response.data.token);
        if (formData.organizationName) {
          localStorage.setItem('onboarding_company_name', formData.organizationName);
        }
        if (response.data.user) localStorage.setItem('user', JSON.stringify(response.data.user));
        dispatch(setAuthenticated({ token: response.data.token, user: response.data.user }));
        // Nouveau compte : on va DIRECTEMENT a l'onboarding (pas de rebond par
        // le dashboard qui re-verifie ensuite l'etat d'onboarding).
        window.location.replace('/onboarding');
      } else {
        setSuccess(true);
        setTimeout(() => navigate('/login?registered=true'), 2000);
      }
    } catch (err) {
      const errors = err.response?.data;
      if (errors?.email) setError(Array.isArray(errors.email) ? errors.email[0] : errors.email);
      else if (errors?.password) setError(Array.isArray(errors.password) ? errors.password[0] : errors.password);
      else if (errors?.error) setError(errors.error);
      else if (errors?.non_field_errors) setError(errors.non_field_errors[0]);
      else setError(t('auth:register.messages.error'));
    } finally {
      setLoading(false);
    }
  };

  // `arg` = access_token (web) ou { idToken, accessToken } (natif).
  const onGoogleToken = async (arg) => {
    setLoading(true);
    try {
      const payload = await dispatch(googleLogin(arg)).unwrap();
      // Rechargement complet pour que le check onboarding de App.jsx se rejoue.
      const completed = payload?.user?.preferences?.onboarding_completed === true;
      window.location.href = completed ? '/dashboard' : '/onboarding';
    } catch (err) {
      setError(err || t('auth:register.messages.error'));
      setLoading(false);
    }
  };

  if (success) {
    return (
      <AuthShell title={t('auth:shell.successTitle')}>
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
          <CheckCircle color="success" />
          <Typography variant="body2" color="text.secondary">
            {t('auth:shell.successBody', { email: formData.email })}
          </Typography>
        </Box>
      </AuthShell>
    );
  }

  const field = { fullWidth: true, size: 'small', required: true, onChange: handleChange };
  const pwdAdornment = {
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
  };

  return (
    <AuthShell
      title={t('auth:shell.registerTitle')}
      subtitle={t('auth:shell.registerSubtitle')}
      maxWidth={460}
      footer={
        <Typography variant="body2" align="center" color="text.secondary">
          {t('auth:register.haveAccount')}{' '}
          <Link component={RouterLink} to="/login" underline="hover" sx={{ fontWeight: 600 }}>
            {t('auth:register.signIn')}
          </Link>
        </Typography>
      }
    >
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <GoogleAuthButton
        label={t('auth:login.google')}
        dividerLabel={t('auth:login.or')}
        onToken={onGoogleToken}
        onError={() => setError(t('auth:register.messages.serverError'))}
        disabled={loading}
      />

      <Box component="form" onSubmit={handleSubmit}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField {...field} id="firstName" name="firstName" label={t('auth:register.firstName')}
            autoComplete="given-name" value={formData.firstName} />
          <TextField {...field} id="lastName" name="lastName" label={t('auth:register.lastName')}
            autoComplete="family-name" value={formData.lastName} />
          <TextField {...field} id="email" name="email" type="email" label={t('auth:register.email')}
            autoComplete="email" value={formData.email} sx={{ gridColumn: '1 / -1' }} />
          <TextField {...field} id="organizationName" name="organizationName" label={t('auth:register.companyName')}
            autoComplete="organization" value={formData.organizationName} sx={{ gridColumn: '1 / -1' }} />
          <TextField {...field} id="password" name="password" label={t('auth:register.password')}
            type={showPassword ? 'text' : 'password'} autoComplete="new-password"
            value={formData.password} InputProps={pwdAdornment} />
          <TextField {...field} id="confirmPassword" name="confirmPassword" label={t('auth:register.confirmPassword')}
            type={showPassword ? 'text' : 'password'} autoComplete="new-password"
            value={formData.confirmPassword} />
        </Box>
        <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 0.75 }}>
          {t('auth:login.validation.passwordMinLength')}
        </Typography>

        <FormControlLabel
          sx={{ mt: 1.5, alignItems: 'flex-start', mr: 0 }}
          control={
            <Checkbox
              size="small"
              name="acceptTerms"
              checked={formData.acceptTerms}
              onChange={handleChange}
              sx={{ pt: 0.25 }}
            />
          }
          label={
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8125rem' }}>
              {t('auth:register.termsAgree')}{' '}
              <Link component={RouterLink} to="/terms" target="_blank" underline="hover">
                {t('auth:register.termsLink')}
              </Link>{' '}
              {t('auth:register.and')}{' '}
              <Link component={RouterLink} to="/privacy" target="_blank" underline="hover">
                {t('auth:register.privacyLink')}
              </Link>
            </Typography>
          }
        />

        <Button
          type="submit"
          fullWidth
          variant="contained"
          disableElevation
          disabled={loading}
          sx={{ mt: 2, py: 1.1, fontWeight: 600, textTransform: 'none', borderRadius: 1 }}
        >
          {loading ? <CircularProgress size={20} sx={{ color: 'white' }} /> : t('auth:shell.createAccount')}
        </Button>
      </Box>
    </AuthShell>
  );
}

export default Register;
