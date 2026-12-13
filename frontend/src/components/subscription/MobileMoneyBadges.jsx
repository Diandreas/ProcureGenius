import React from 'react';
import { Box, Typography } from '@mui/material';
import { CreditCard } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { fcfa } from '../../hooks/usePaiementFormule';

const ORANGE = '#ff7900';
const MTN = '#ffcc00';

/** Pastille « Orange Money » / « MTN MoMo » aux couleurs des opérateurs. */
export function OperatorChip({ op, size = 'md' }) {
  const small = size === 'sm';
  const isOrange = op === 'orange';
  return (
    <Box component="span" sx={{
      display: 'inline-flex', alignItems: 'center', gap: 0.5, px: small ? 0.75 : 1, py: small ? 0.1 : 0.25,
      borderRadius: 1, fontWeight: 800, fontSize: small ? 10.5 : 12, lineHeight: 1.6, whiteSpace: 'nowrap',
      bgcolor: isOrange ? ORANGE : MTN, color: isOrange ? '#fff' : '#1a1a1a',
    }}>
      {isOrange ? 'Orange Money' : 'MTN MoMo'}
    </Box>
  );
}

/**
 * hideAmount : le prix affiché est déjà en FCFA, on n'indique que les opérateurs.
 *
 * Ligne sous le prix d'une formule : « ou 3 500 FCFA / mois par Mobile Money »
 * avec les pastilles des opérateurs. Rien si Mobile Money n'est pas disponible.
 */
export function MobileMoneyPriceLine({ amount, periode = 'monthly', color, hideAmount = false, sx }) {
  const { t } = useTranslation(['subscription']);
  if (!amount) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', ...sx }}>
      <Typography component="span" sx={{ fontSize: 12.5, fontWeight: 600, color }}>
        {hideAmount ? t('subscription:payment.payableWith') : t('subscription:payment.mobileMoneyLine', {
          amount: fcfa(amount),
          period: periode === 'yearly' ? t('subscription:payment.perYearShort') : t('subscription:payment.perMonthShort'),
        })}
      </Typography>
      <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
        <OperatorChip op="orange" size="sm" />
        <OperatorChip op="mtn" size="sm" />
      </Box>
    </Box>
  );
}

/** Bandeau « Moyens de paiement acceptés » au-dessus des formules. */
export default function MobileMoneyBadges({ moyensPaiement, sx }) {
  const { t } = useTranslation(['subscription']);
  if (!moyensPaiement?.mobile_money && !moyensPaiement?.stripe) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, flexWrap: 'wrap', ...sx }}>
      <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', fontWeight: 600 }}>
        {t('subscription:payment.methodsTitle')} :
      </Typography>
      {moyensPaiement?.mobile_money && (<><OperatorChip op="orange" /><OperatorChip op="mtn" /></>)}
      {moyensPaiement?.stripe && (
        <Box component="span" sx={{
          display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.25, borderRadius: 1,
          border: '1px solid', borderColor: 'divider', fontSize: 12, fontWeight: 700, color: 'text.primary',
        }}>
          <CreditCard sx={{ fontSize: 15 }} /> {t('subscription:payment.methodCard')}
        </Box>
      )}
    </Box>
  );
}
