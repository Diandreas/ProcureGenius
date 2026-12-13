import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Button, Table, TableHead, TableBody, TableRow, TableCell,
  TableContainer, Paper, Chip, CircularProgress, Alert, Card, CardContent,
  Grid, useMediaQuery, useTheme,
} from '@mui/material';
import { CheckCircle, Cancel, OpenInNew } from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import { formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import { getNeumorphicShadow } from '../../styles/neumorphism/mixins';
import AccountingNav from './AccountingNav';

const STATUS_COLORS = { draft: 'default', posted: 'success', cancelled: 'error' };
// Libellés traduits au rendu : accounting:status.<status> et accounting:entryDetail.source.<source>

function getSourceUrl(entry) {
  if (entry.source === 'invoice' || entry.source === 'invoice_reversal' || entry.source === 'payment') {
    if (entry.source_invoice_id) return `/invoices/${entry.source_invoice_id}`;
    if (entry.reference) return `/invoices?search=${entry.reference}`;
  }
  if (entry.source === 'purchase_order') {
    return `/purchase-orders?search=${entry.reference || ''}`;
  }
  return null;
}

export default function JournalEntryDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { format } = useCurrency();
  const { t } = useTranslation(['accounting', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isDark = theme.palette.mode === 'dark';
  const neu = getNeumorphicShadow(isDark ? 'dark' : 'light', 'soft');
  const [entry, setEntry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    accountingAPI.getEntry(id)
      .then((r) => { setEntry(r.data); setError(null); })
      .catch(() => setError(t('accounting:entryDetail.notFound')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [id]);

  const handlePost = async () => {
    try {
      await accountingAPI.postEntry(id);
      enqueueSnackbar(t('accounting:entries.posted'), { variant: 'success' });
      load();
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('accounting:common.error'), { variant: 'error' });
    }
  };

  const handleCancel = async () => {
    if (!window.confirm(t('accounting:entryDetail.confirmCancel'))) return;
    try {
      await accountingAPI.cancelEntry(id);
      enqueueSnackbar(t('accounting:entries.cancelled'), { variant: 'warning' });
      load();
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('accounting:common.error'), { variant: 'error' });
    }
  };

  return (
    <Box p={{ xs: 0.5, sm: 1.5 }} maxWidth={860}>
      <AccountingNav
        title={entry ? t('accounting:entryDetail.title', { number: entry.entry_number }) : t('accounting:entryDetail.defaultTitle')}
        subtitle={entry ? entry.description : ''}
        action={entry && <Chip label={t(`accounting:status.${entry.status}`)} color={STATUS_COLORS[entry.status]} />}
      />

      {loading && <Box display="flex" justifyContent="center" p={6}><CircularProgress /></Box>}
      {error && <Alert severity="error">{error}</Alert>}

      {entry && (
        <>
          <Card elevation={0} sx={{ border: 'none', borderRadius: 1.5, boxShadow: neu, mb: { xs: 1.5, sm: 2 } }}>
            <CardContent sx={{ p: { xs: 1.25, sm: 2 }, '&:last-child': { pb: { xs: 1.25, sm: 2 } }, '& .MuiTypography-body1': { fontSize: '0.875rem' } }}>
              <Grid container spacing={{ xs: 1, sm: 1.5 }}>
                <Grid item xs={6} sm={4}>
                  <Typography variant="caption" color="text.secondary">{t('accounting:common.journal')}</Typography>
                  <Typography variant="body1" fontWeight={600} noWrap title={`${entry.journal_code} — ${entry.journal_name}`}>{entry.journal_code} — {entry.journal_name}</Typography>
                </Grid>
                <Grid item xs={6} sm={4}>
                  <Typography variant="caption" color="text.secondary">{t('accounting:common.date')}</Typography>
                  <Typography variant="body1" fontWeight={600}>{formatDate(entry.date)}</Typography>
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Typography variant="caption" color="text.secondary">{t('accounting:common.source')}</Typography>
                  <Box display="flex" alignItems="center" gap={0.5} mt={0.25}>
                    <Typography variant="body1">{t(`accounting:entryDetail.source.${entry.source}`, { defaultValue: entry.source_display })}</Typography>
                    {getSourceUrl(entry) && (
                      <Chip
                        label={entry.reference || t('accounting:entryDetail.viewDocument')}
                        size="small"
                        variant="outlined"
                        color="primary"
                        icon={<OpenInNew sx={{ fontSize: '0.75rem !important' }} />}
                        onClick={() => navigate(getSourceUrl(entry))}
                        sx={{ cursor: 'pointer', fontSize: '0.7rem', ml: 0.5 }}
                      />
                    )}
                  </Box>
                </Grid>
                <Grid item xs={12} sm={8}>
                  <Typography variant="caption" color="text.secondary">{t('accounting:common.description')}</Typography>
                  <Typography variant="body1">{entry.description}</Typography>
                </Grid>
                {entry.reference && (
                  <Grid item xs={6} sm={4}>
                    <Typography variant="caption" color="text.secondary">{t('accounting:common.reference')}</Typography>
                    <Typography variant="body1" fontFamily="monospace">{entry.reference}</Typography>
                  </Grid>
                )}
                {entry.created_by_name && (
                  <Grid item xs={6} sm={4}>
                    <Typography variant="caption" color="text.secondary">{t('accounting:entryDetail.createdBy')}</Typography>
                    <Typography variant="body1">{entry.created_by_name}</Typography>
                  </Grid>
                )}
              </Grid>
            </CardContent>
          </Card>

          <Typography variant="subtitle2" fontWeight={600} mb={0.75}>{t('accounting:entryDetail.lines')}</Typography>
          {isMobile ? (
            /* ── Vue mobile : lignes denses sur 2 lignes dans une carte ── */
            <Paper variant="outlined" sx={{ borderRadius: 1.5, mb: 1.5, overflow: 'hidden' }}>
              {entry.lines.map((line, i) => {
                const debit = parseFloat(line.debit);
                const credit = parseFloat(line.credit);
                const isDebit = debit > 0;
                return (
                  <Box key={line.id} sx={{ borderTop: i ? 1 : 0, borderColor: 'divider', px: 1.25, py: 0.75 }}>
                    <Box display="flex" alignItems="baseline" gap={1}>
                      <Typography variant="body2" fontFamily="monospace" fontWeight={700} sx={{ flexShrink: 0 }}>{line.account_code}</Typography>
                      <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>{line.account_name}</Typography>
                      <Typography variant="body2" fontWeight={600} noWrap color={isDebit ? 'primary.main' : credit > 0 ? 'secondary.main' : 'text.disabled'}>
                        {isDebit ? format(debit) : credit > 0 ? format(credit) : '—'}
                        {(isDebit || credit > 0) && (
                          <Typography component="span" variant="caption" sx={{ ml: 0.5, fontWeight: 700 }}>
                            {isDebit ? t('accounting:trialBalance.debitShort') : t('accounting:trialBalance.creditShort')}
                          </Typography>
                        )}
                      </Typography>
                    </Box>
                    {line.description && (
                      <Typography variant="caption" color="text.secondary" display="block" noWrap>{line.description}</Typography>
                    )}
                  </Box>
                );
              })}
              <Box sx={{ borderTop: 1, borderColor: 'divider', bgcolor: 'action.hover', px: 1.25, py: 0.75, display: 'flex', gap: 1, alignItems: 'center' }}>
                <Typography variant="body2" fontWeight={700} sx={{ flex: 1 }}>{t('accounting:common.total')}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {t('accounting:common.debit')} <strong>{format(parseFloat(entry.total_debit))}</strong>
                  {' · '}{t('accounting:common.credit')} <strong>{format(parseFloat(entry.total_credit))}</strong>
                </Typography>
              </Box>
            </Paper>
          ) : (
            /* ── Vue desktop : tableau ── */
            <TableContainer component={Paper} elevation={0} sx={{ border: 'none', borderRadius: 1.5, boxShadow: neu, mb: 2, overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 560 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell><strong>{t('accounting:common.account')}</strong></TableCell>
                    <TableCell><strong>{t('accounting:common.description')}</strong></TableCell>
                    <TableCell align="right"><strong>{t('accounting:common.debit')}</strong></TableCell>
                    <TableCell align="right"><strong>{t('accounting:common.credit')}</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {entry.lines.map((line) => (
                    <TableRow key={line.id} hover>
                      <TableCell>
                        <Typography variant="body2" fontFamily="monospace">{line.account_code}</Typography>
                        <Typography variant="caption" color="text.secondary">{line.account_name}</Typography>
                      </TableCell>
                      <TableCell>{line.description || '—'}</TableCell>
                      <TableCell align="right">
                        {parseFloat(line.debit) > 0 ? (
                          <Typography variant="body2" fontWeight={600} color="primary.main">{format(parseFloat(line.debit))}</Typography>
                        ) : '—'}
                      </TableCell>
                      <TableCell align="right">
                        {parseFloat(line.credit) > 0 ? (
                          <Typography variant="body2" fontWeight={600} color="secondary.main">{format(parseFloat(line.credit))}</Typography>
                        ) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell colSpan={2}><strong>{t('accounting:common.total')}</strong></TableCell>
                    <TableCell align="right"><strong>{format(parseFloat(entry.total_debit))}</strong></TableCell>
                    <TableCell align="right"><strong>{format(parseFloat(entry.total_credit))}</strong></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          )}

          {entry.is_balanced ? (
            <Alert severity="success" sx={{ mb: 1.5, py: 0 }}>{t('accounting:entryDetail.balanced')} </Alert>
          ) : (
            <Alert severity="error" sx={{ mb: 1.5, py: 0 }}>
              {t('accounting:entryDetail.unbalanced', { debit: format(parseFloat(entry.total_debit)), credit: format(parseFloat(entry.total_credit)) })}
            </Alert>
          )}

          <Box display="flex" gap={1} flexWrap="wrap" sx={{ '& > *': { flex: { xs: '1 1 0', sm: '0 0 auto' } } }}>
            {entry.status === 'draft' && (
              <Button variant="contained" color="success" startIcon={<CheckCircle />} onClick={handlePost}>
                {t('accounting:entryDetail.postEntry')}
              </Button>
            )}
            {entry.status === 'posted' && (
              <Button variant="outlined" color="error" startIcon={<Cancel />} onClick={handleCancel}>
                {t('accounting:entries.cancelReversal')}
              </Button>
            )}
            <Button variant="outlined" onClick={() => navigate('/accounting/entries')}>
              {t('accounting:entryDetail.backToList')}
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
}
