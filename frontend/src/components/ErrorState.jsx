import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { Refresh, Home } from '@mui/icons-material';
import Mascot from './Mascot';
import { useNavigate } from 'react-router-dom';

/**
 * État d'erreur avec la mascotte Procura (pose « error »).
 * Voir docs/identite-visuelle.md.
 *
 * @param {string} title - Titre de l'erreur
 * @param {string} message - Message d'erreur
 * @param {function} onRetry - Callback pour réessayer
 * @param {boolean} showHome - Afficher le bouton retour à l'accueil
 */
function ErrorState({
  title = 'Une erreur est survenue',
  message = 'Nous rencontrons des difficultés techniques. Veuillez réessayer.',
  onRetry = null,
  showHome = true,
}) {
  const navigate = useNavigate();

  return (
    <Box
      sx={{
        px: 3,
        py: { xs: 4, sm: 5 },
        textAlign: 'center',
        bgcolor: 'background.paper',
        borderRadius: '6px',
        border: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1.5 }}>
        <Mascot pose="error" size={112} />
      </Box>

      <Typography component="h2" sx={{ fontSize: '1.125rem', fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, maxWidth: 460, mx: 'auto' }}>
        {message}
      </Typography>

      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap' }}>
        {onRetry && (
          <Button variant="contained" color="primary" startIcon={<Refresh />} onClick={onRetry}>
            Réessayer
          </Button>
        )}
        {showHome && (
          <Button variant="outlined" color="primary" startIcon={<Home />} onClick={() => navigate('/dashboard')}>
            Retour au tableau de bord
          </Button>
        )}
      </Box>
    </Box>
  );
}

export default ErrorState;
