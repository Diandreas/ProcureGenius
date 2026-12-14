import React from 'react';
import { Box, Typography } from '@mui/material';

/** Avatar de la mascotte Procura, utilisé comme pictogramme de marque. */
export const BRAND_AVATAR = '/mascote/procura_avatar.png';

/**
 * Pictogramme de marque : visage de la mascotte Procura sur une pastille bleu clair
 * (#d2e8fe, palette des icônes). Voir docs/identite-visuelle.md.
 */
export function BrandAvatar({ size = 32, sx }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: '6px',
        bgcolor: '#d2e8fe',
        border: '1px solid',
        borderColor: 'rgba(6, 52, 114, 0.18)',
        overflow: 'hidden',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        ...sx,
      }}
    >
      <Box component="img" src={BRAND_AVATAR} alt="" aria-hidden="true" draggable={false}
        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
    </Box>
  );
}

/**
 * Marque « Procura Santé » : avatar de la mascotte + nom (+ sous-titre facultatif,
 * ex. nom de l'établissement). `dark` pour un fond foncé.
 */
export default function BrandMark({ subtitle, onClick, dark = false, size = 32 }) {
  return (
    <Box
      onClick={onClick}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, cursor: onClick ? 'pointer' : 'default', minWidth: 0 }}
    >
      <BrandAvatar size={size} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{
            fontWeight: 700,
            fontSize: '0.98rem',
            letterSpacing: '-0.01em',
            lineHeight: 1.2,
            color: dark ? '#fff' : 'text.primary',
            whiteSpace: 'nowrap',
          }}
        >
          Procura <Box component="span" sx={{ color: dark ? '#93c5fd' : 'primary.main' }}>Santé</Box>
        </Typography>
        {subtitle && (
          <Typography
            noWrap
            sx={{ fontSize: '0.72rem', color: dark ? '#94a3b8' : 'text.secondary', lineHeight: 1.3, maxWidth: 170 }}
          >
            {subtitle}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
