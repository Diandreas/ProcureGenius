import React, { useState, useEffect } from 'react';
import {
  Box, Typography, TextField, Table, TableHead, TableBody, TableRow, TableCell,
  TableContainer, Paper, Chip, CircularProgress, Alert, Button, Card, CardContent,
  Stack, useMediaQuery, useTheme,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import useCurrency from '../../hooks/useCurrency';
import { getNeumorphicShadow } from '../../styles/neumorphism/mixins';
import AccountingNav from './AccountingNav';

// Libellés des types traduits au rendu : accounting:accountTypesShort.<type>
const TYPE_COLORS = {
  asset: 'primary', liability: 'warning', equity: 'secondary', revenue: 'success', expense: 'error',
};

export default function TrialBalance() {
  const today = new Date().toISOString().slice(0, 10);
  const firstDay = new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10);
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { format } = useCurrency();
  const { t } = useTranslation(['accounting', 'common']);
  const typeLabel = (type) => t(`accounting:accountTypesShort.${type}`);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isDark = theme.palette.mode === 'dark';
  const neu = getNeumorphicShadow(isDark ? 'dark' : 'light', 'soft');

  const load = () => {
    setLoading(true);
    accountingAPI.getTrialBalance({ start_date: start, end_date: end })
      .then((r) => { setData(r.data); setError(null); })
      .catch(() => setError(t('accounting:trialBalance.loadError')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <Box p={{ xs: 2, sm: 3 }}>
      <AccountingNav title={t('accounting:trialBalance.title')} subtitle={t('accounting:trialBalance.subtitle')} />

      {/* Filtres */}
      <Box display="flex" gap={1.5} mb={2} alignItems="center" flexWrap="wrap">
        <TextField
          size="small" type="date" label={t('accounting:common.from')} InputLabelProps={{ shrink: true }}
          value={start} onChange={(e) => setStart(e.target.value)}
          sx={{ flex: '1 1 130px', maxWidth: 180 }}
        />
        <TextField
          size="small" type="date" label={t('accounting:common.to')} InputLabelProps={{ shrink: true }}
          value={end} onChange={(e) => setEnd(e.target.value)}
          sx={{ flex: '1 1 130px', maxWidth: 180 }}
        />
        <Button variant="contained" onClick={load} disabled={loading} sx={{ whiteSpace: 'nowrap' }}>
          {loading ? <CircularProgress size={20} /> : t('accounting:common.refresh')}
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {data && (
        <>
          <Box mb={2}>
            {data.is_balanced ? (
              <Alert severity="success">{t('accounting:trialBalance.balanced', { amount: format(parseFloat(data.total_debit)) })}</Alert>
            ) : (
              <Alert severity="error">
                {t('accounting:trialBalance.unbalanced', { debit: format(parseFloat(data.total_debit)), credit: format(parseFloat(data.total_credit)) })}
              </Alert>
            )}
          </Box>

          {isMobile ? (
            /* ── Vue mobile : cartes ── */
            <Stack spacing={1.5}>
              {data.rows.map((row) => (
                <Card key={row.account_id} elevation={0} sx={{ border: 'none', borderRadius: 1.5, bgcolor: 'background.paper', boxShadow: neu }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={1}>
                      <Box>
                        <Typography variant="caption" fontFamily="monospace" fontWeight={700} color="text.secondary">
                          {row.code}
                        </Typography>
                        <Typography variant="body2" fontWeight={600} sx={{ lineHeight: 1.3 }}>
                          {row.name}
                        </Typography>
                      </Box>
                      <Chip
                        label={typeLabel(row.account_type)}
                        size="small"
                        color={TYPE_COLORS[row.account_type] || 'default'}
                        sx={{ ml: 1, flexShrink: 0 }}
                      />
                    </Box>
                    <Box
                      display="grid"
                      gridTemplateColumns="1fr 1fr"
                      gap={1}
                      sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1 }}
                    >
                      <Box>
                        <Typography variant="caption" color="text.secondary">{t('accounting:common.debit')}</Typography>
                        <Typography variant="body2">{format(parseFloat(row.total_debit))}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">{t('accounting:common.credit')}</Typography>
                        <Typography variant="body2">{format(parseFloat(row.total_credit))}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">{t('accounting:trialBalance.debitBalance')}</Typography>
                        <Typography variant="body2" color="primary.main" fontWeight={parseFloat(row.solde_debiteur) > 0 ? 700 : 400}>
                          {parseFloat(row.solde_debiteur) > 0 ? format(parseFloat(row.solde_debiteur)) : '—'}
                        </Typography>
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">{t('accounting:trialBalance.creditBalance')}</Typography>
                        <Typography variant="body2" color="secondary.main" fontWeight={parseFloat(row.solde_crediteur) > 0 ? 700 : 400}>
                          {parseFloat(row.solde_crediteur) > 0 ? format(parseFloat(row.solde_crediteur)) : '—'}
                        </Typography>
                      </Box>
                    </Box>
                  </CardContent>
                </Card>
              ))}
              {/* Total */}
              <Card elevation={0} sx={{ border: 'none', borderRadius: 1.5, boxShadow: neu, borderTop: 3, borderTopColor: 'primary.main', bgcolor: 'action.hover' }}>
                <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                  <Typography variant="body2" fontWeight={700} mb={1}>{t('accounting:trialBalance.total')}</Typography>
                  <Box display="grid" gridTemplateColumns="1fr 1fr" gap={1}>
                    <Box>
                      <Typography variant="caption" color="text.secondary">{t('accounting:common.debit')}</Typography>
                      <Typography variant="body2" fontWeight={700}>{format(parseFloat(data.total_debit))}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">{t('accounting:common.credit')}</Typography>
                      <Typography variant="body2" fontWeight={700}>{format(parseFloat(data.total_credit))}</Typography>
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            </Stack>
          ) : (
            /* ── Vue desktop : tableau avec scroll ── */
            <TableContainer
              component={Paper}
              elevation={0}
              sx={{ border: 'none', borderRadius: 1.5, boxShadow: neu, overflowX: 'auto' }}
            >
              <Table size="small" sx={{ minWidth: 650 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.code')}</strong></TableCell>
                    <TableCell><strong>{t('accounting:common.label')}</strong></TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.type')}</strong></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.totalDebit')}</strong></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.totalCredit')}</strong></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:trialBalance.debitBalanceHeader')}</strong></TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:trialBalance.creditBalanceHeader')}</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.rows.map((row) => (
                    <TableRow key={row.account_id} hover>
                      <TableCell>
                        <Typography variant="body2" fontFamily="monospace" fontWeight={600}>{row.code}</Typography>
                      </TableCell>
                      <TableCell>{row.name}</TableCell>
                      <TableCell>
                        <Chip label={typeLabel(row.account_type)} size="small" color={TYPE_COLORS[row.account_type] || 'default'} />
                      </TableCell>
                      <TableCell align="right">{format(parseFloat(row.total_debit))}</TableCell>
                      <TableCell align="right">{format(parseFloat(row.total_credit))}</TableCell>
                      <TableCell align="right">
                        {parseFloat(row.solde_debiteur) > 0 ? (
                          <Typography variant="body2" color="primary.main" fontWeight={600}>{format(parseFloat(row.solde_debiteur))}</Typography>
                        ) : '—'}
                      </TableCell>
                      <TableCell align="right">
                        {parseFloat(row.solde_crediteur) > 0 ? (
                          <Typography variant="body2" color="secondary.main" fontWeight={600}>{format(parseFloat(row.solde_crediteur))}</Typography>
                        ) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell colSpan={3}><strong>{t('accounting:trialBalance.total')}</strong></TableCell>
                    <TableCell align="right"><strong>{format(parseFloat(data.total_debit))}</strong></TableCell>
                    <TableCell align="right"><strong>{format(parseFloat(data.total_credit))}</strong></TableCell>
                    <TableCell /><TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </>
      )}
    </Box>
  );
}
