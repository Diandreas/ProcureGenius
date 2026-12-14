import React from 'react';
import { Box, useTheme } from '@mui/material';

/**
 * Icône illustrée de la navigation (public/icon/*.png|svg).
 * En mode sombre, les contours bleu marine disparaissent sur fond foncé :
 * l'icône est posée sur une pastille claire, discrète.
 *
 * @param {string} src   - chemin de l'icône (ex. "/icon/patient.svg")
 * @param {number} size  - taille en px (défaut 20)
 * @param {elementType} fallback - icône MUI si `src` est absent
 */
function NavIcon({ src, size = 20, fallback: Fallback, sx = {} }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  if (!src) {
    return Fallback ? <Fallback sx={{ fontSize: size, ...sx }} /> : null;
  }

  const img = (
    <Box
      component="img"
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      sx={{ width: size, height: size, display: 'block', objectFit: 'contain', flexShrink: 0, ...(isDark ? {} : sx) }}
    />
  );

  if (!isDark) return img;

  return (
    <Box
      component="span"
      sx={{
        width: size + 4,
        height: size + 4,
        m: '-2px',
        borderRadius: '6px',
        bgcolor: '#eef4ff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...sx,
      }}
    >
      {img}
    </Box>
  );
}

export default NavIcon;
