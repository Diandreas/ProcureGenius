import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Typography, Stack } from '@mui/material';
import { CheckCircleOutline as CheckIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../common/LanguageSwitcher';

const BRAND_POINTS = ['offline', 'currency', 'ai'];

/**
 * Cadre commun des pages d'authentification (connexion, inscription) :
 * panneau de marque sobre à gauche (ordinateur seulement), formulaire à droite.
 */
export default function AuthShell({ title, subtitle, children, footer, maxWidth = 400 }) {
  const { t } = useTranslation(['auth']);
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: 'background.paper' }}>
      {/* Panneau de marque */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: { md: 400, lg: 460 },
          flexShrink: 0,
          px: 5,
          py: 4,
          bgcolor: '#0f172a',
          color: '#e2e8f0',
        }}
      >
        <BrandMark dark />
        <Box>
          <Box
            component="img"
            src="/mascote/head.png"
            alt=""
            sx={{ width: 56, height: 56, borderRadius: '50%', bgcolor: '#fff', mb: 2.5, display: 'block' }}
          />
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3, color: '#fff', mb: 1 }}>
            {t('auth:shell.tagline')}
          </Typography>
          <Typography sx={{ fontSize: '0.9rem', color: '#94a3b8', mb: 3 }}>
            {t('auth:shell.subtagline')}
          </Typography>
          <Stack spacing={1.25}>
            {BRAND_POINTS.map((k) => (
              <Box key={k} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}>
                <CheckIcon sx={{ fontSize: 18, color: '#60a5fa', mt: '2px' }} />
                <Typography sx={{ fontSize: '0.875rem', color: '#cbd5e1' }}>
                  {t(`auth:shell.points.${k}`)}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>
        <Typography sx={{ fontSize: '0.75rem', color: '#64748b' }}>
          © {new Date().getFullYear()} Procura
        </Typography>
      </Box>

      {/* Formulaire */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: { xs: 'space-between', md: 'flex-end' },
            px: { xs: 2, sm: 3 },
            py: 1.5,
          }}
        >
          <Box sx={{ display: { xs: 'block', md: 'none' } }}>
            <BrandMark />
          </Box>
          <LanguageSwitcher />
        </Box>
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'center',
            px: { xs: 2.5, sm: 3 },
            pt: { xs: 2, sm: 0 },
            pb: { xs: 4, sm: 6 },
          }}
        >
          <Box sx={{ width: '100%', maxWidth }}>
            <Typography component="h1" sx={{ fontSize: { xs: '1.375rem', sm: '1.5rem' }, fontWeight: 700, color: 'text.primary', mb: 0.5 }}>
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                {subtitle}
              </Typography>
            )}
            {children}
            {footer && <Box sx={{ mt: 3 }}>{footer}</Box>}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function BrandMark({ dark = false }) {
  return (
    <Box
      component={RouterLink}
      to="/landing"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, textDecoration: 'none' }}
    >
      <Box component="img" src="/main.png" alt="" sx={{ width: 28, height: 28, objectFit: 'contain' }} />
      <Typography sx={{ fontWeight: 800, fontSize: '1.125rem', letterSpacing: -0.3, color: dark ? '#fff' : 'text.primary' }}>
        Procura
      </Typography>
    </Box>
  );
}

/** Séparateur « ou » entre Google et le formulaire. */
export function AuthDivider({ label }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', my: 2.5 }}>
      <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
      <Typography sx={{ px: 1.5, color: 'text.secondary', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
    </Box>
  );
}
