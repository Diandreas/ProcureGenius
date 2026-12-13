import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Container, Typography, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';

/**
 * Page 404 - Page non trouvée
 */
function NotFound() {
  const { t } = useTranslation(['public']);
  return (
    <Container maxWidth="sm">
      <Box sx={{ py: { xs: 8, md: 12 }, textAlign: 'center' }}>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: 'primary.main', letterSpacing: 0.5, mb: 1 }}>
          404
        </Typography>
        <Typography component="h1" sx={{ fontSize: { xs: '1.5rem', sm: '1.75rem' }, fontWeight: 800, letterSpacing: '-0.02em', mb: 1 }}>
          {t('public:notFound.title')}
        </Typography>
        <Typography color="text.secondary" sx={{ fontSize: '0.95rem', mb: 3 }}>
          {t('public:notFound.message')}
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="center">
          <Button component={RouterLink} to="/" variant="contained" disableElevation
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600, px: 3 }}>
            {t('public:notFound.home')}
          </Button>
          <Button component={RouterLink} to="/support" variant="outlined"
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600, px: 3 }}>
            {t('public:notFound.support')}
          </Button>
        </Stack>
      </Box>
    </Container>
  );
}

export default NotFound;
