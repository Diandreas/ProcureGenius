import React, { memo } from 'react';
import { Box, ButtonBase, Typography, Button, useMediaQuery, useTheme } from '@mui/material';
import {
  WarningAmberOutlined, TrendingUp, Inventory2Outlined, PeopleOutline, ReceiptLongOutlined, LocalShippingOutlined,
  DocumentScanner, Assignment, ChevronRight,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useModules } from '../../contexts/ModuleContext';
import ProactiveConversationCard from '../AI/ProactiveConversationCard';
import { ASSISTANT_AVATAR } from './MessageBubble';
import { getStoredFirstName } from './chatUtils';

// Points de départ ancrés dans les données de l'entreprise, envoyés directement.
const STARTERS = [
  { id: 'overdue', icon: WarningAmberOutlined, module: 'invoices' },
  { id: 'revenue', icon: TrendingUp, module: 'invoices' },
  { id: 'createInvoice', icon: ReceiptLongOutlined, module: 'invoices' },
  { id: 'lowStock', icon: Inventory2Outlined, module: 'products' },
  { id: 'topClients', icon: PeopleOutline, module: 'clients' },
  { id: 'pendingPOs', icon: LocalShippingOutlined, module: 'purchase-orders' },
];

const ChatEmptyState = ({ onPick, onImport, onPendingImports, proactive = [], onAcceptProactive, onDismissProactive }) => {
  const { t } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  let hasModule = () => true;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const ctx = useModules();
    if (ctx?.hasModule) hasModule = ctx.hasModule;
  } catch { /* hors ModuleProvider (tests) */ }

  const firstName = getStoredFirstName();
  const starters = STARTERS.filter((s) => !s.module || hasModule(s.module)).slice(0, isMobile ? 4 : 6);

  return (
    <Box sx={{ maxWidth: 680, mx: 'auto', width: '100%', pt: { xs: 2, sm: 6 }, pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
        <Box component="img" src={ASSISTANT_AVATAR} alt="" aria-hidden sx={{ width: 40, height: 40, borderRadius: '50%', border: 1, borderColor: 'divider', bgcolor: 'background.paper', objectFit: 'cover' }} />
        <Typography component="h1" sx={{ fontWeight: 800, fontSize: { xs: '1.25rem', sm: '1.5rem' }, lineHeight: 1.25, letterSpacing: '-0.01em' }}>
          {firstName ? t('aiChat:chat.empty.titleNamed', { name: firstName }) : t('aiChat:chat.empty.title')}
        </Typography>
      </Box>
      <Typography sx={{ color: 'text.secondary', fontSize: '0.875rem', lineHeight: 1.55, mb: { xs: 2.5, sm: 3 }, maxWidth: 560 }}>
        {t('aiChat:chat.empty.subtitle')}
      </Typography>

      <Box
        component="ul"
        aria-label={t('aiChat:chat.empty.startersLabel')}
        sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}
      >
        {starters.map(({ id, icon: Icon }) => (
          <li key={id}>
            <ButtonBase
              onClick={() => onPick(t(`aiChat:chat.starters.${id}.prompt`))}
              sx={{
                width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 1.25,
                px: 1.5, py: 1.25, minHeight: 52,
                border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper',
                transition: 'border-color .15s, background-color .15s',
                '&:hover, &.Mui-focusVisible': { borderColor: 'primary.main', bgcolor: 'action.hover' },
              }}
            >
              <Icon sx={{ fontSize: 19, color: 'primary.main', flexShrink: 0 }} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: 'text.primary', lineHeight: 1.35 }}>
                  {t(`aiChat:chat.starters.${id}.label`)}
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', lineHeight: 1.35 }} noWrap>
                  {t(`aiChat:chat.starters.${id}.hint`)}
                </Typography>
              </Box>
              <ChevronRight sx={{ fontSize: 18, color: 'text.disabled' }} />
            </ButtonBase>
          </li>
        ))}
      </Box>

      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 2 }}>
        <Button size="small" startIcon={<DocumentScanner sx={{ fontSize: 17 }} />} onClick={onImport} sx={{ textTransform: 'none', color: 'text.secondary', borderRadius: 1, fontWeight: 500 }}>
          {t('aiChat:chatPage.importDocument')}
        </Button>
        <Button size="small" startIcon={<Assignment sx={{ fontSize: 17 }} />} onClick={onPendingImports} sx={{ textTransform: 'none', color: 'text.secondary', borderRadius: 1, fontWeight: 500 }}>
          {t('aiChat:chatPage.pendingImports')}
        </Button>
      </Box>

      {proactive.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <Typography component="h2" sx={{ fontWeight: 700, fontSize: '0.875rem', mb: 1 }}>
            {t('aiChat:chatPage.proactiveTitle')}
          </Typography>
          {proactive.map((conv) => (
            <ProactiveConversationCard key={conv.id} conversation={conv} onAccept={onAcceptProactive} onDismiss={onDismissProactive} />
          ))}
        </Box>
      )}
    </Box>
  );
};

export default memo(ChatEmptyState);
