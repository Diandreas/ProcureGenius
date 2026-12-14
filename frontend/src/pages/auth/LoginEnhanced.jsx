/**
 * Enhanced Login Component
 * Supports both email/password and Google OAuth authentication
 */
import React, { useState } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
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
import { login, googleLogin, clearError } from '../../store/slices/authSlice';
import AuthShell from '../../components/auth/AuthShell';
import { useTranslation } from 'react-i18next';

function LoginEnhanced() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { loading, error } = useSelector((state) => state.auth);
  const { t } = useTranslation(['auth', 'common']);

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await dispatch(login({
      username: formData.email,
      password: formData.password
    }));
    if (login.fulfilled.match(result)) {
      // Force full page reload to ensure all state is initialized properly
      // This ensures ModuleContext loads correct modules and menu updates
      const user = result.payload.user;
      const onboardingCompleted = user?.preferences?.onboarding_completed;

      if (onboardingCompleted === false) {
        window.location.href = '/onboarding';
      } else {
        window.location.href = '/dashboard';
      }
    }
  };

  // Fonction pour déterminer si l'onboarding est nécessaire
  const checkIfOnboardingNeeded = (userData) => {
    // 1. Vérifier si onboarding_completed n'est pas explicitement true
    if (userData.preferences?.onboarding_completed === true) {
      return false;
    }

    // 2. Vérifier si les informations essentielles sont vides
    const organization = userData.organization;

    // Si pas d'organisation, onboarding nécessaire
    if (!organization) {
      return true;
    }

    // Si le nom de l'organisation est vide ou générique, onboarding nécessaire
    if (!organization.name || organization.name.startsWith('Organization ')) {
      return true;
    }

    // 3. Vérifier les informations de l'utilisateur
    const user = userData;

    // Si le prénom ou nom est vide/générique, onboarding nécessaire
    if (!user.first_name || !user.last_name ||
      user.first_name === 'User' || user.last_name === 'User') {
      return true;
    }

    // 4. Si toutes les vérifications passent, pas besoin d'onboarding
    return false;
  };

  const handleGoogleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      const result = await dispatch(googleLogin(tokenResponse.access_token));
      if (googleLogin.fulfilled.match(result)) {
        const user = result.payload.user;

        // Vérifier si l'onboarding est nécessaire
        if (checkIfOnboardingNeeded(user)) {
          window.location.href = '/onboarding';
        } else {
          window.location.href = '/dashboard';
        }
      }
    },
    onError: () => {
      console.error('Login Failed');
    },
  });

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  return (
    <AuthShell
      mascotPose={error ? 'error' : 'happy'}
      title="Connexion"
      subtitle="Connectez-vous à votre espace Procura Santé."
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => dispatch(clearError())}>
          {error}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit} noValidate={false}>
        <Typography component="label" htmlFor="email" sx={{ display: 'block', fontSize: '0.8125rem', fontWeight: 500, mb: 0.5 }}>
          Adresse e-mail
        </Typography>
        <TextField
          required
          fullWidth
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="vous@clinique.cm"
          value={formData.email}
          onChange={handleChange}
          sx={{ mb: 2 }}
        />

        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', mb: 0.5 }}>
          <Typography component="label" htmlFor="password" sx={{ fontSize: '0.8125rem', fontWeight: 500 }}>
            Mot de passe
          </Typography>
          <Link component={RouterLink} to="/forgot-password" underline="hover" sx={{ fontSize: '0.75rem' }}>
            Mot de passe oublié ?
          </Link>
        </Box>
        <TextField
          required
          fullWidth
          name="password"
          type={showPassword ? 'text' : 'password'}
          id="password"
          autoComplete="current-password"
          value={formData.password}
          onChange={handleChange}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  onClick={togglePasswordVisibility}
                  edge="end"
                  size="small"
                >
                  {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />

        <Button
          type="submit"
          fullWidth
          variant="contained"
          size="large"
          sx={{ mt: 3 }}
          disabled={loading}
        >
          {loading ? <CircularProgress size={20} color="inherit" /> : 'Se connecter'}
        </Button>
      </Box>
    </AuthShell>
  );
}

export default LoginEnhanced;
