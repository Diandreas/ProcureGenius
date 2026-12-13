import React, { useState, useEffect } from 'react';
import {
  Box, Typography, TextField, Table, TableHead, TableBody, TableRow, TableCell,
  TableContainer, Paper, Chip, CircularProgress, Alert, Button,
  useMediaQuery, useTheme, Collapse, ButtonBase, IconButton,
} from '@mui/material';
import { ExpandMore, ChevronRight, Refresh } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import useCurrency from '../../hooks/useCurrency';
import { getNeumorphicShadow } from '../../styles/neumorphism/mixins';
import AccountingNav from './AccountingNav';

// Libellés des types traduits au rendu : accounting:accountTypesShort.<type>
const TYPE_COLORS = {
  asset: 'primary', liability: 'warning', equity: 'secondary', revenue: 'success', expense: 'error',
};
const TYPE_ORDER = ['asset', 'liability', 'equity', 'revenue', 'expense'];
const num = (v) => parseFloat(v) || 0;

export default function TrialBalance() {
  const today = new Date().toISOString().slice(0, 10);
  const firstDay = new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10);
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Mobile : classes repliées par défaut, total de la classe visible dans l'en-tête
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const toggleGroup = (type) => setOpenGroups((prev) => {
    const next = new Set(prev);
    if (next.has(type)) next.delete(type); else next.add(type);
    return next;
  });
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

  const groups = data ? [...TYPE_ORDER, ...new Set(data.rows.map((r) => r.account_type).filter((k) => !TYPE_ORDER.includes(k)))]
    .map((type) => [type, data.rows.filter((r) => r.account_type === type)])
    .filter(([, list]) => list.length > 0) : [];

  // Solde net affiché avec son sens (D = débiteur, C = créditeur)
  const renderBalance = (debit, credit, bold = false) => {
    const net = num(debit) - num(credit);
    if (net === 0) return <Typography variant="body2" color="text.secondary">—</Typography>;
    const isDebit = net > 0;
    return (
      <Typography variant="body2" noWrap fontWeight={bold ? 700 : 600} color={isDebit ? 'primary.main' : 'secondary.main'}>
        {format(Math.abs(net))}
        <Typography component="span" variant="caption" sx={{ ml: 0.5, fontWeight: 700 }}>
          {isDebit ? t('accounting:trialBalance.debitShort') : t('accounting:trialBalance.creditShort')}
        </Typography>
      </Typography>
    );
  };

  return (
    <Box p={{ xs: 0.5, sm: 1.5 }}>
      <AccountingNav title={t('accounting:trialBalance.title')} subtitle={t('accounting:trialBalance.subtitle')} />

      {/* Filtres */}
      <Box display="flex" gap={1} mb={1.5} alignItems="center" pt={0.5}>
        <TextField
          size="small" type="date" label={t('accounting:common.from')} InputLabelProps={{ shrink: true }}
          value={start} onChange={(e) => setStart(e.target.value)}
          sx={{ flex: '1 1 0', minWidth: 0, maxWidth: 180 }}
        />
        <TextField
          size="small" type="date" label={t('accounting:common.to')} InputLabelProps={{ shrink: true }}
          value={end} onChange={(e) => setEnd(e.target.value)}
          sx={{ flex: '1 1 0', minWidth: 0, maxWidth: 180 }}
        />
        {isMobile ? (
          <IconButton color="primary" onClick={load} disabled={loading} aria-label={t('accounting:common.refresh')}
            sx={{ width: 40, height: 40, flexShrink: 0, border: 1, borderColor: 'divider', borderRadius: 1 }}>
            {loading ? <CircularProgress size={18} /> : <Refresh fontSize="small" />}
          </IconButton>
        ) : (
          <Button variant="contained" onClick={load} disabled={loading} sx={{ whiteSpace: 'nowrap' }}>
            {loading ? <CircularProgress size={20} /> : t('accounting:common.refresh')}
          </Button>
        )}
      </Box>

      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}

      {data && (
        <>
          <Box mb={1.5} sx={{ '& .MuiAlert-root': { py: 0, alignItems: 'center' }, '& .MuiAlert-icon': { py: 0.75 } }}>
            {data.is_balanced ? (
              <Alert severity="success">{t('accounting:trialBalance.balanced', { amount: format(parseFloat(data.total_debit)) })}</Alert>
            ) : (
              <Alert severity="error">
                {t('accounting:trialBalance.unbalanced', { debit: format(parseFloat(data.total_debit)), credit: format(parseFloat(data.total_credit)) })}
              </Alert>
            )}
          </Box>

          {isMobile ? (
            /* ── Vue mobile : une carte, classes repliables, lignes denses sur 2 lignes ── */
            <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
              {groups.map(([type, list], gi) => {
                const open = openGroups.has(type);
                const gDebit = list.reduce((s2, r) => s2 + num(r.solde_debiteur), 0);
                const gCredit = list.reduce((s2, r) => s2 + num(r.solde_crediteur), 0);
                return (
                  <Box key={type} sx={{ borderTop: gi ? 1 : 0, borderColor: 'divider' }}>
                    <ButtonBase onClick={() => toggleGroup(type)} aria-expanded={open}
                      sx={{ width: '100%', minHeight: 44, px: 1.25, gap: 1, justifyContent: 'flex-start', bgcolor: 'action.hover' }}>
                      {open ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
                      <Typography variant="body2" fontWeight={700} noWrap sx={{ textAlign: 'left' }}>
                        {t(`accounting:accountTypeSections.${type}`, { defaultValue: typeLabel(type) })}
                      </Typography>
                      <Chip label={list.length} size="small" color={TYPE_COLORS[type] || 'default'} variant="outlined" sx={{ height: 20, fontSize: '0.7rem' }} />
                      <Box ml="auto">{renderBalance(gDebit, gCredit, true)}</Box>
                    </ButtonBase>
                    <Collapse in={open} unmountOnExit>
                      {list.map((row) => (
                        <Box key={row.account_id} sx={{ borderTop: 1, borderColor: 'divider', px: 1.25, py: 0.75 }}>
                          <Box display="flex" alignItems="baseline" gap={1}>
                            <Typography variant="body2" fontFamily="monospace" fontWeight={700} sx={{ flexShrink: 0 }}>{row.code}</Typography>
                            <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>{row.name}</Typography>
                            {renderBalance(row.solde_debiteur, row.solde_crediteur)}
                          </Box>
                          <Typography variant="caption" color="text.secondary" display="block" noWrap>
                            {t('accounting:common.debit')} {format(num(row.total_debit))} · {t('accounting:common.credit')} {format(num(row.total_credit))}
                          </Typography>
                        </Box>
                      ))}
                    </Collapse>
                  </Box>
                );
              })}
              {/* Total */}
              <Box sx={{ borderTop: 2, borderColor: 'primary.main', px: 1.25, py: 0.75, display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="body2" fontWeight={700} sx={{ flex: 1 }}>{t('accounting:trialBalance.total')}</Typography>
                <Box textAlign="right">
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ lineHeight: 1.2 }}>
                    {t('accounting:common.debit')} <strong>{format(num(data.total_debit))}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ lineHeight: 1.2 }}>
                    {t('accounting:common.credit')} <strong>{format(num(data.total_credit))}</strong>
                  </Typography>
                </Box>
              </Box>
            </Paper>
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
