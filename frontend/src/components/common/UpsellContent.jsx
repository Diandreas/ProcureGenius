// Contenu d'incitation partage (modale de module verrouille + garde de
// fonctionnalite) : mascotte, badge de formule, titre, phrase, 3 avantages,
// CTA "Voir les formules" et bouton secondaire.
// Exporte aussi les helpers "bottom sheet" mobile utilises par les modales.

import React from 'react';
import {
  Box, Typography, Button, Chip, useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { Lock, CheckRounded, ArrowForward } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import Mascot from '../Mascot';

export const BRAND_BLUE = '#2563eb';
export const SOFT_BLUE = 'rgba(37, 99, 235, 0.08)';

// Props de Dialog : bottom sheet sur xs, modale centree sur sm+.
export function useSheetDialogProps(maxWidth = 'xs') {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true });
  return {
    isMobile,
    dialogProps: {
      fullWidth: true,
      maxWidth: isMobile ? false : maxWidth,
      sx: isMobile ? { '& .MuiDialog-container': { alignItems: 'flex-end' } } : undefined,
      PaperProps: {
        elevation: 0,
        sx: isMobile
          ? {
            m: 0,
            width: '100%',
            maxWidth: '100%',
            maxHeight: '92vh',
            borderRadius: '16px 16px 0 0',
            pb: 'env(safe-area-inset-bottom)',
          }
          : {
            borderRadius: '8px',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.18)',
          },
      },
    },
  };
}

// Petite barre de prise affichee en haut du bottom sheet (mobile).
export function SheetHandle() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.25, pb: 0.5 }} aria-hidden="true">
      <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'grey.300' }} />
    </Box>
  );
}

// Liste de lignes avec icone de validation.
export function CheckList({ items, dense = false }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'flex', flexDirection: 'column', gap: dense ? 1 : 1.25 }}>
      {items.map((label, index) => (
        <Box component="li" key={index} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}>
          <Box sx={{
            width: 20, height: 20, flexShrink: 0, mt: '1px', borderRadius: '6px',
            bgcolor: SOFT_BLUE, color: BRAND_BLUE,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <CheckRounded sx={{ fontSize: 14 }} />
          </Box>
          <Typography variant="body2" sx={{ color: 'text.primary', fontSize: 14, lineHeight: 1.45 }}>
            {label}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

const buttonSx = { minHeight: 44, textTransform: 'none', fontWeight: 600, borderRadius: '8px' };

export default function UpsellContent({
  title,
  description,
  badge,
  onPrimary,
  onSecondary,
  primaryLabel,
  secondaryLabel,
}) {
  const { t } = useTranslation('common');
  const benefits = [
    t('common:upgradeLock.benefits.trial'),
    t('common:upgradeLock.benefits.noCard'),
    t('common:upgradeLock.benefits.dataKept'),
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <Box sx={{ position: 'relative', mb: 2 }}>
        <Box sx={{
          width: 104, height: 104, borderRadius: '50%', bgcolor: SOFT_BLUE,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Mascot pose="excited" size={84} sx={{ mx: 'auto' }} />
        </Box>
        <Box sx={{
          position: 'absolute', right: 0, bottom: 2, width: 30, height: 30, borderRadius: '50%',
          bgcolor: BRAND_BLUE, color: '#fff', border: '3px solid', borderColor: 'background.paper',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Lock sx={{ fontSize: 14 }} />
        </Box>
      </Box>

      {badge && (
        <Chip
          label={badge}
          size="small"
          sx={{
            mb: 1.5, height: 24, borderRadius: '6px', fontSize: 12, fontWeight: 600,
            bgcolor: SOFT_BLUE, color: BRAND_BLUE,
          }}
        />
      )}

      <Typography component="h2" sx={{ fontSize: { xs: 19, sm: 20 }, fontWeight: 700, lineHeight: 1.3, color: 'text.primary', mb: 0.75 }}>
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: 14, lineHeight: 1.55, maxWidth: 380 }}>
          {description}
        </Typography>
      )}

      <Box sx={{
        width: '100%', mt: 2.5, p: 2, textAlign: 'left', borderRadius: '8px',
        border: '1px solid', borderColor: 'divider', bgcolor: 'action.hover',
      }}>
        <CheckList items={benefits} />
      </Box>

      <Box sx={{ width: '100%', mt: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Button
          fullWidth variant="contained" disableElevation endIcon={<ArrowForward />}
          onClick={onPrimary}
          sx={{ ...buttonSx, bgcolor: BRAND_BLUE, '&:hover': { bgcolor: '#1d4ed8' } }}
        >
          {primaryLabel || t('common:upgradeLock.seePlans')}
        </Button>
        {onSecondary && (
          <Button fullWidth onClick={onSecondary} sx={{ ...buttonSx, color: 'text.secondary', fontWeight: 500 }}>
            {secondaryLabel || t('common:upgradeLock.later')}
          </Button>
        )}
      </Box>
    </Box>
  );
}
