import React, { useState } from 'react';
import { Box, IconButton, Typography, Tooltip } from '@mui/material';
import { Close } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import useFestive from '../../hooks/useFestive';
import { disableFestive } from '../../utils/season';

// Bandeau des fetes (une ligne, sobre). La croix masque bandeau, neige et
// bonnet de la mascotte jusqu'a la saison suivante.

export default function FestiveBanner({ sx }) {
  const { t } = useTranslation('common');
  const season = useFestive();
  const [hidden, setHidden] = useState(false);
  if (!season || hidden) return null;

  const isNewYear = season.kind === 'nouvelAn';
  const title = isNewYear
    ? t('festive.newYearTitle', { year: season.year, defaultValue: 'Bonne année {{year}} !' })
    : t('festive.christmasTitle', { defaultValue: 'Joyeuses fêtes !' });
  const text = isNewYear
    ? t('festive.newYearText', { defaultValue: 'Merci pour votre confiance. Toute l’équipe Procura vous souhaite une excellente année.' })
    : t('festive.christmasText', { defaultValue: 'Toute l’équipe Procura vous souhaite de belles fêtes de fin d’année.' });

  return (
    <Box
      role="note"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        px: 1.5,
        py: 0.75,
        mb: 1.25,
        borderRadius: '6px',
        border: '1px solid',
        borderColor: isNewYear ? 'rgba(180, 140, 40, 0.35)' : 'rgba(190, 30, 45, 0.25)',
        background: isNewYear
          ? 'linear-gradient(90deg, rgba(212, 175, 55, 0.10), rgba(212, 175, 55, 0.02))'
          : 'linear-gradient(90deg, rgba(190, 30, 45, 0.07), rgba(22, 120, 70, 0.04))',
        ...sx,
      }}
    >
      <Box
        component="img"
        src="/mascote/head_noel.png"
        alt=""
        sx={{ width: 30, height: 30, borderRadius: '50%', flexShrink: 0, bgcolor: 'background.paper' }}
      />
      <Box sx={{ minWidth: 0, flex: 1 }} title={`${title} ${text}`}>
        <Typography component="span" sx={{ fontWeight: 700, fontSize: '0.85rem', color: isNewYear ? '#8a6a12' : '#a3192b', mr: 0.75 }}>
          {title}
        </Typography>
        <Typography component="span" sx={{ fontSize: '0.8rem', color: 'text.secondary', display: { xs: 'none', sm: 'inline' } }}>
          {text}
        </Typography>
      </Box>
      <Tooltip title={t('festive.hide', { defaultValue: 'Masquer les décorations de fêtes' })}>
        <IconButton
          size="small"
          aria-label={t('festive.hide', { defaultValue: 'Masquer les décorations de fêtes' })}
          onClick={() => { setHidden(true); disableFestive(); }}
          sx={{ width: 32, height: 32, borderRadius: 1, flexShrink: 0 }}
        >
          <Close sx={{ fontSize: 16 }} />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
