import React from 'react';
import { Box, Container, Typography, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { RocketLaunch, AutoAwesome, Code } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import usePageMeta from '../../hooks/usePageMeta';

const PRIMARY = '#2563eb';

export default function Documentation() {
  const { t } = useTranslation(['public']);
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  usePageMeta({ page: 'documentation', path: '/documentation' });

  const pal = isDark
    ? { title: '#f1f5f9', body: 'rgba(241,245,249,0.68)', card: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.08)', tile: alpha(PRIMARY, 0.18), tileIcon: '#93c5fd' }
    : { title: '#0f172a', body: '#475569', card: '#ffffff', border: '#e2e8f0', tile: alpha(PRIMARY, 0.08), tileIcon: PRIMARY };

  const sections = [
    { key: 'quickStart', icon: <RocketLaunch /> },
    { key: 'aiManual', icon: <AutoAwesome /> },
    { key: 'apiReference', icon: <Code /> },
  ];

  return (
    <Box sx={{ pt: { xs: 1, md: 3 }, pb: { xs: 5, md: 8 } }}>
      <Container maxWidth="lg">
        <Typography variant="h1" sx={{
          fontWeight: 800, fontSize: { xs: '1.75rem', sm: '2.1rem', md: '2.5rem' },
          lineHeight: 1.15, letterSpacing: '-0.025em', color: pal.title, mb: 1.5,
        }}>
          {t('public:documentation.title')}
        </Typography>
        <Typography sx={{ fontSize: { xs: '0.95rem', md: '1.05rem' }, lineHeight: 1.6, color: pal.body, mb: { xs: 3, md: 4 }, maxWidth: 720 }}>
          {t('public:documentation.intro')}
        </Typography>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: { xs: 1.5, md: 2 } }}>
          {sections.map((s) => (
            <Box key={s.key} sx={{ bgcolor: pal.card, p: 2.5, borderRadius: 1.5, border: `1px solid ${pal.border}` }}>
              <Box sx={{
                width: 36, height: 36, borderRadius: 1, mb: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'center',
                bgcolor: pal.tile, color: pal.tileIcon, '& svg': { fontSize: 18 },
              }}>
                {s.icon}
              </Box>
              <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', color: pal.title, mb: 0.75 }}>{t(`public:documentation.${s.key}.title`)}</Typography>
              <Typography sx={{ fontSize: 14, lineHeight: 1.6, color: pal.body }}>{t(`public:documentation.${s.key}.desc`)}</Typography>
            </Box>
          ))}
        </Box>
      </Container>
    </Box>
  );
}
