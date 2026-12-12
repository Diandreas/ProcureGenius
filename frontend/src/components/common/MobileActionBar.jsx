import React from 'react';
import { Box } from '@mui/material';

/**
 * Barre d'actions collée en bas de l'écran sur téléphone et tablette
 * (zone du pouce : action principale toujours visible, même quand la page
 * défile ou que le clavier est ouvert). Masquée sur ordinateur, où les
 * actions restent dans l'en-tête de la page.
 *
 * Utilisation : la placer en DERNIER enfant de la page.
 *   <MobileActionBar>
 *     <Button variant="outlined">Annuler</Button>
 *     <Button variant="contained">Enregistrer</Button>
 *   </MobileActionBar>
 */
export default function MobileActionBar({ children, sx = {} }) {
  return (
    <Box
      sx={{
        display: { xs: 'flex', md: 'none' },
        position: 'sticky',
        bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
        zIndex: 5,
        mt: 1.5,
        gap: 1,
        p: 1,
        borderRadius: 2.5,
        bgcolor: 'background.paper',
        boxShadow: (th) => (th.palette.mode === 'light'
          ? '0 6px 24px rgba(15,23,42,0.12), 0 0 0 1px rgba(15,23,42,0.07)'
          : '0 6px 24px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08)'),
        '& > *': { flex: 1, minHeight: 44 },
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}
