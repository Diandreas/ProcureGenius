import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { Add } from '@mui/icons-material';
import Mascot from './Mascot';

/**
 * État vide Procura Santé, avec la mascotte (voir docs/identite-visuelle.md).
 *
 * @param {string} title - Titre de l'état vide
 * @param {string} description - Description
 * @param {string} mascotPose - Pose : 'reading' (liste vide, défaut), 'thinking' (recherche sans résultat),
 *                              'thumbup' (tout est traité), 'error' (erreur)
 * @param {number} mascotSize - Taille de la mascotte (défaut 96 ; 64 dans une carte compacte)
 * @param {string} actionLabel - Libellé du bouton d'action
 * @param {function} onAction - Action du bouton
 * @param {node} children - Contenu personnalisé
 */
function EmptyState({
  title = 'Aucune donnée disponible',
  description = "Il n'y a rien à afficher pour le moment.",
  mascotPose = 'reading',
  mascotSize = 96,
  actionLabel = null,
  onAction = null,
  children = null,
  sx = {},
}) {
  return (
    <Box
      sx={{
        px: 3,
        py: { xs: 3.5, sm: 4.5 },
        textAlign: 'center',
        bgcolor: 'background.paper',
        borderRadius: '6px',
        border: '1px dashed',
        borderColor: 'divider',
        ...sx,
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1.5 }}>
        <Mascot pose={mascotPose} size={mascotSize} />
      </Box>

      <Typography component="h3" sx={{ fontSize: '1rem', fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>

      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 440, mx: 'auto' }}>
          {description}
        </Typography>
      )}

      {children}

      {actionLabel && onAction && (
        <Button variant="contained" color="primary" startIcon={<Add />} onClick={onAction} sx={{ mt: 2 }}>
          {actionLabel}
        </Button>
      )}
    </Box>
  );
}

export default EmptyState;
