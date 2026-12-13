/**
 * Page publique (sans connexion) : comment supprimer son compte Procura.
 * Adresse communiquée à Google Play (politique « User Data ») :
 *   /account-deletion  (/en/account-deletion, /de/account-deletion)
 * ?done=1 : confirmation affichée après une suppression depuis l'application.
 */
import React, { useEffect } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, Container, Divider, Typography, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import usePageMeta from '../../hooks/usePageMeta';
import useLienPublic from '../../hooks/useLienPublic';

// Adresse déjà publiée dans la politique de confidentialité (PrivacyPolicy.jsx)
const PRIVACY_EMAIL = 'privacy@procuregenius.com';

export default function AccountDeletion() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const { t } = useTranslation(['public']);
  const lien = useLienPublic();
  const [params] = useSearchParams();
  const done = params.get('done') === '1';
  usePageMeta({ page: 'accountDeletion', path: '/account-deletion' });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const headingColor = isDark ? '#fff' : '#0f172a';
  const textColor = isDark ? 'rgba(255,255,255,0.72)' : '#374151';
  const cardBg = isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0';
  const accentColor = '#dc2626';

  const list = (key) => {
    const items = t(key, { returnObjects: true });
    return Array.isArray(items) ? items : [];
  };

  const card = (title, children) => (
    <Box sx={{ mb: 4, p: { xs: 2.5, md: 3.5 }, borderRadius: 3, bgcolor: cardBg, border: `1px solid ${borderColor}` }}>
      <Typography variant="h2" sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 700, mb: 2, color: headingColor }}>
        {title}
      </Typography>
      {children}
    </Box>
  );

  const textSx = { color: textColor, fontSize: '1rem', lineHeight: 1.8 };

  return (
    <Box sx={{ py: { xs: 6, md: 10 }, minHeight: '100vh' }}>
      <Container maxWidth="md">
        {done && (
          <Alert severity="success" sx={{ mb: 4 }}>{t('public:accountDeletion.done')}</Alert>
        )}

        <Box sx={{ mb: 5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
            <Box sx={{ p: 1.2, borderRadius: 2, bgcolor: `${accentColor}15`, display: 'flex' }}>
              <PersonRemoveIcon sx={{ color: accentColor, fontSize: 28 }} />
            </Box>
            <Chip label={t('public:accountDeletion.badge')} size="small" sx={{ fontWeight: 600 }} />
          </Box>
          <Typography variant="h1" sx={{
            fontSize: { xs: '2rem', md: '3rem' }, fontWeight: 800, mb: 2,
            letterSpacing: '-0.02em', color: headingColor, lineHeight: 1.1,
          }}>
            {t('public:accountDeletion.title')}
          </Typography>
          <Typography sx={textSx}>{t('public:accountDeletion.intro')}</Typography>
        </Box>

        <Divider sx={{ mb: 5, borderColor }} />

        {card(t('public:accountDeletion.howTitle'), (
          <>
            <Box component="ol" sx={{ pl: 3, m: 0, mb: 2 }}>
              {list('public:accountDeletion.howSteps').map((step) => (
                <Typography component="li" key={step} sx={{ ...textSx, mb: 0.5 }}>{step}</Typography>
              ))}
            </Box>
            <Typography sx={textSx}>{t('public:accountDeletion.howNoAccess')}</Typography>
          </>
        ))}

        {card(t('public:accountDeletion.deletedTitle'), (
          <Box component="ul" sx={{ pl: 3, m: 0 }}>
            {list('public:accountDeletion.deletedItems').map((item) => (
              <Typography component="li" key={item} sx={{ ...textSx, mb: 0.5 }}>{item}</Typography>
            ))}
          </Box>
        ))}

        {card(t('public:accountDeletion.keptTitle'), (
          <>
            <Box component="ul" sx={{ pl: 3, m: 0, mb: 2 }}>
              {list('public:accountDeletion.keptItems').map((item) => (
                <Typography component="li" key={item} sx={{ ...textSx, mb: 0.5 }}>{item}</Typography>
              ))}
            </Box>
            <Alert severity="warning">{t('public:accountDeletion.irreversible')}</Alert>
          </>
        ))}

        {card(t('public:accountDeletion.contactTitle'), (
          <>
            <Typography sx={{ ...textSx, mb: 2 }}>{t('public:accountDeletion.contactText')}</Typography>
            <Button
              component={RouterLink}
              to={lien('/support')}
              variant="contained"
              sx={{ minHeight: 44, mb: 2, width: { xs: '100%', sm: 'auto' } }}
            >
              {t('public:accountDeletion.contactButton')}
            </Button>
            <Typography sx={textSx}>
              {t('public:accountDeletion.emailText')} <strong>{PRIVACY_EMAIL}</strong>
            </Typography>
          </>
        ))}
      </Container>
    </Box>
  );
}
