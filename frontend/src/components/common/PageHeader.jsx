import React from 'react';
import { Box, Typography } from '@mui/material';
import NavIcon from '../NavIcon';

/**
 * En-tête de page standard Procura Santé.
 * Titre (et sous-titre) à gauche, action principale à droite.
 * Sur mobile, les actions passent sous le titre.
 *
 * <PageHeader
 *   title="Patients"
 *   subtitle="42 dossiers"
 *   actions={<Button variant="contained">Nouveau patient</Button>}
 * />
 *
 * `iconSrc` : icône illustrée du module (public/icon), 28 px, à gauche du titre.
 * À n'utiliser que si la page n'est pas déjà titrée par l'en-tête de l'application
 * (qui affiche l'icône du module) : une icône par titre, jamais deux.
 */
export default function PageHeader({ title, subtitle, actions, overline, iconSrc, sx }) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: { xs: 'flex-start', sm: 'center' },
        justifyContent: 'space-between',
        flexDirection: { xs: 'column', sm: 'row' },
        gap: { xs: 1.25, sm: 2 },
        mb: { xs: 2, sm: 2.5 },
        ...sx,
      }}
    >
      <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.25 }}>
        {iconSrc && <NavIcon src={iconSrc} size={28} />}
        <Box sx={{ minWidth: 0 }}>
        {overline && (
          <Typography variant="overline" color="text.secondary" sx={{ display: 'block', lineHeight: 1.6 }}>
            {overline}
          </Typography>
        )}
        {title && (
          <Typography component="h2" sx={{ fontSize: { xs: '1.125rem', sm: '1.25rem' }, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3 }}>
            {title}
          </Typography>
        )}
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {subtitle}
          </Typography>
        )}
        </Box>
      </Box>
      {actions && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', flexShrink: 0 }}>
          {actions}
        </Box>
      )}
    </Box>
  );
}
