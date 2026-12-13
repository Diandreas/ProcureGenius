// Modale d'incitation : s'affiche quand l'utilisateur clique sur un module
// verrouille (non inclus dans son plan). Propose de passer a un plan superieur.
// Mobile : bottom sheet ; sm+ : modale centree.

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent } from '@mui/material';
import { useTranslation } from 'react-i18next';
import UpsellContent, { useSheetDialogProps, SheetHandle } from './UpsellContent';

export default function UpgradeLockDialog({ open, moduleName, onClose }) {
  const navigate = useNavigate();
  const { t } = useTranslation('common');
  const { isMobile, dialogProps } = useSheetDialogProps('xs');

  return (
    <Dialog open={open} onClose={onClose} {...dialogProps}>
      {isMobile && <SheetHandle />}
      <DialogContent sx={{ px: { xs: 2.5, sm: 3 }, pt: { xs: 1.5, sm: 3.5 }, pb: { xs: 2.5, sm: 3 } }}>
        <UpsellContent
          badge={t('common:upgradeLock.badge')}
          title={moduleName ? t('common:upgradeLock.unlockModule', { moduleName }) : t('common:upgradeLock.premiumFeature')}
          description={t('common:upgradeLock.shortDescription')}
          onPrimary={() => { onClose?.(); navigate('/subscription/plans'); }}
          onSecondary={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
