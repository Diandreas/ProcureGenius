/**
 * Zone de danger : suppression du compte (exigence Google Play « User Data »).
 *
 * GET  /accounts/delete-account/  -> { scope: 'organization' | 'user', requires_password }
 * POST /accounts/delete-account/  { password, confirm }
 *
 * Après suppression : déconnexion (authSlice) puis page publique /account-deletion?done=1.
 */
import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Alert, Box, Button, CircularProgress, Divider, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { DeleteForever as DeleteForeverIcon, WarningAmber as WarningIcon } from '@mui/icons-material';
import api from '../../services/api';
import { logout } from '../../store/slices/authSlice';
import { forgetOfflineUser, getStore } from '../../services/offline/store';

const CONFIRM_WORDS = ['SUPPRIMER', 'DELETE', 'LÖSCHEN', 'LOESCHEN'];

export default function DeleteAccountSection() {
  const { t } = useTranslation(['settings']);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const [scope, setScope] = useState(null);
  const [requiresPassword, setRequiresPassword] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let actif = true;
    api.get('/accounts/delete-account/')
      .then(({ data }) => {
        if (!actif) return;
        setScope(data.scope);
        setRequiresPassword(data.requires_password !== false);
      })
      .catch(() => {});
    return () => { actif = false; };
  }, []);

  const word = t('settings:deleteAccount.confirmWord');
  const confirmOk = CONFIRM_WORDS.includes(confirm.trim().toUpperCase());
  const canSubmit = confirmOk && (!requiresPassword || password.length > 0) && !loading;

  const handleDelete = async () => {
    setLoading(true);
    setError('');
    try {
      await api.post('/accounts/delete-account/', { password, confirm: confirm.trim().toUpperCase() });
      // Compte supprimé : on efface aussi les données hors ligne de l'appareil
      // (la déconnexion normale les garde pour le retour de l'utilisateur).
      try {
        const store = await getStore();
        if (store) await store.clear();
      } catch { /* stockage local indisponible : sans conséquence */ }
      forgetOfflineUser();
      await dispatch(logout());
      navigate('/account-deletion?done=1', { replace: true });
    } catch (e) {
      const code = e.response?.data?.code;
      setError(code === 'invalid_password'
        ? t('settings:deleteAccount.wrongPassword')
        : t('settings:deleteAccount.genericError'));
      setLoading(false);
    }
  };

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="subtitle2" color="error" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <WarningIcon fontSize="small" /> {t('settings:deleteAccount.title')}
      </Typography>
      <Divider sx={{ mb: 2, borderColor: 'error.light' }} />
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 }, borderColor: 'error.light', borderRadius: 2 }}>
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5, fontSize: '1.05rem' }}>
          {t('settings:deleteAccount.heading')}
        </Typography>
        {scope && (
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {scope === 'organization'
              ? t('settings:deleteAccount.scopeOrganization')
              : t('settings:deleteAccount.scopeUser')}
          </Typography>
        )}
        <Alert severity="warning" sx={{ mb: 2 }}>{t('settings:deleteAccount.irreversible')}</Alert>

        <Stack spacing={2}>
          {requiresPassword ? (
            <TextField
              fullWidth
              type="password"
              autoComplete="current-password"
              label={t('settings:deleteAccount.passwordLabel')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              inputProps={{ style: { minHeight: 28 } }}
            />
          ) : (
            <Alert severity="info">{t('settings:deleteAccount.googleNoPassword')}</Alert>
          )}
          <TextField
            fullWidth
            autoComplete="off"
            label={t('settings:deleteAccount.confirmLabel', { word })}
            placeholder={word}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            inputProps={{ autoCapitalize: 'characters', spellCheck: false, style: { minHeight: 28 } }}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Box>
            <Button
              variant="contained"
              color="error"
              startIcon={loading ? <CircularProgress size={18} color="inherit" /> : <DeleteForeverIcon />}
              onClick={handleDelete}
              disabled={!canSubmit}
              sx={{ minHeight: 44, width: { xs: '100%', sm: 'auto' }, fontWeight: 600 }}
            >
              {t('settings:deleteAccount.button')}
            </Button>
          </Box>
        </Stack>
      </Paper>
    </Box>
  );
}
