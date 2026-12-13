import React from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Box, Typography,
  Chip, CircularProgress, Stack,
} from '@mui/material';
import { PhoneIphone, CreditCard, ArrowForward } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { OperatorChip } from './MobileMoneyBadges';
import { fcfa } from '../../hooks/usePaiementFormule';

const GOLD = '#f59e0b';
const BLUE = '#2563eb';

/**
 * Choix du moyen de paiement d'une formule : Mobile Money (Orange Money,
 * MTN MoMo via Fapshi) et/ou carte bancaire (Stripe). Mobile Money passe en
 * premier et « recommandé » quand la formule est facturée en FCFA.
 */
export default function PaymentMethodDialog({
  open, onClose, onChoose, planName, amountLabel, mobileMoney, mobileMoneyAmount, periode, card, preferMobile, busy,
}) { // planCode / periode (usePaiementFormule) : ignorés ici
  const { t } = useTranslation(['subscription', 'common']);

  const options = [];
  if (mobileMoney) {
    options.push({
      key: 'mobile_money',
      icon: <PhoneIphone />,
      color: GOLD,
      title: t('subscription:payment.mobileMoney'),
      hint: t('subscription:payment.mobileMoneyHint'),
      note: t('subscription:payment.mobileMoneyNoAutoRenew'),
      amount: mobileMoneyAmount ? `${fcfa(mobileMoneyAmount)} ${periode === 'yearly' ? t('subscription:payment.perYearShort') : t('subscription:payment.perMonthShort')}` : null,
      brands: true,
      recommended: preferMobile,
    });
  }
  if (card) {
    options.push({
      key: 'card',
      icon: <CreditCard />,
      color: BLUE,
      title: t('subscription:payment.card'),
      hint: t('subscription:payment.cardHint'),
      amount: amountLabel || null,
      recommended: !preferMobile,
    });
  }
  if (!preferMobile) options.reverse();

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, pb: 0.5 }}>{t('subscription:payment.chooseTitle')}</DialogTitle>
      <DialogContent>
        {planName && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {planName}
          </Typography>
        )}
        <Stack spacing={1.5}>
          {options.map((o) => (
            <Box
              key={o.key}
              component="button"
              type="button"
              disabled={Boolean(busy)}
              onClick={() => onChoose(o.key)}
              sx={{
                textAlign: 'left', cursor: busy ? 'default' : 'pointer', width: '100%',
                display: 'flex', gap: 1.5, alignItems: 'flex-start', p: 2, borderRadius: 1.5,
                border: '1px solid', borderColor: o.recommended ? o.color : 'divider',
                bgcolor: o.recommended ? alpha(o.color, 0.06) : 'background.paper',
                color: 'text.primary', font: 'inherit',
                transition: 'border-color .15s, background-color .15s',
                '&:hover': busy ? {} : { borderColor: o.color, bgcolor: alpha(o.color, 0.1) },
              }}
            >
              <Box sx={{ color: o.color, mt: '2px' }}>{o.icon}</Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{o.title}</Typography>
                  {o.recommended && (
                    <Chip size="small" label={t('subscription:payment.recommended')}
                      sx={{ height: 20, fontSize: 11, fontWeight: 700, bgcolor: alpha(o.color, 0.18) }} />
                  )}
                </Box>
                {o.brands && (
                  <Box sx={{ display: 'flex', gap: 0.5, mt: 0.75 }}><OperatorChip op="orange" size="sm" /><OperatorChip op="mtn" size="sm" /></Box>
                )}
                {o.amount && (
                  <Typography sx={{ fontWeight: 800, fontSize: 17, mt: 0.75, color: o.color === GOLD ? '#b45309' : BLUE }}>{o.amount}</Typography>
                )}
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{o.hint}</Typography>
                {o.note && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{o.note}</Typography>
                )}
              </Box>
              <Box sx={{ alignSelf: 'center', color: 'text.secondary' }}>
                {busy === o.key ? <CircularProgress size={18} /> : <ArrowForward fontSize="small" />}
              </Box>
            </Box>
          ))}
        </Stack>
      </DialogContent>
      {/* Encoche / barre de gestes (app native, mobile) : bouton hors de la zone système. */}
      <DialogActions sx={{ px: 3, pb: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
        <Button onClick={onClose} disabled={Boolean(busy)}>{t('common:buttons.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
