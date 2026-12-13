// Garde de fonctionnalité : affiche le contenu si le plan inclut la feature,
// sinon une carte d'upsell (réservé Business). Empêche l'accès direct par URL.

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Paper, CircularProgress } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useModules } from '../../contexts/ModuleContext';
import UpsellContent from './UpsellContent';

export default function FeatureGate({ feature, title, description, children }) {
  const navigate = useNavigate();
  const { t } = useTranslation('common');
  const { hasFeature, loading } = useModules();

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  }
  if (hasFeature(feature)) return children;

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/dashboard');
  };

  return (
    <Box sx={{ px: { xs: 2, sm: 3 }, py: { xs: 3, md: 8 } }}>
      <Paper
        elevation={0}
        sx={{
          maxWidth: 520, mx: 'auto', p: { xs: 2.5, sm: 4 },
          borderRadius: '8px', border: '1px solid', borderColor: 'divider',
          boxShadow: '0 12px 32px -16px rgba(15, 23, 42, 0.16)',
        }}
      >
        <UpsellContent
          badge={t('common:featureGate.badge')}
          title={title || t('common:featureGate.defaultTitle')}
          description={description || t('common:featureGate.shortDescription')}
          onPrimary={() => navigate('/subscription/plans')}
          onSecondary={goBack}
          secondaryLabel={t('common:featureGate.back')}
        />
      </Paper>
    </Box>
  );
}
