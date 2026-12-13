import React, { useState, useEffect } from 'react';
import {
  Box, Typography, TextField, Select, MenuItem, FormControl, InputLabel,
  Table, TableHead, TableBody, TableRow, TableCell, TableContainer,
  Paper, Chip, CircularProgress, Alert, Button, Accordion,
  AccordionSummary, AccordionDetails, useMediaQuery, useTheme,
} from '@mui/material';
import { ExpandMore, FilterList } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import { formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import { getNeumorphicShadow } from '../../styles/neumorphism/mixins';
import AccountingNav from './AccountingNav';

export default function GeneralLedger() {
  const today = new Date().toISOString().slice(0, 10);
  const firstDay = new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10);
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(today);
  const [accountId, setAccountId] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { format } = useCurrency();
  const { t } = useTranslation(['accounting', 'common']);

  useEffect(() => {
    accountingAPI.getAccounts({ active: 'true' }).then((r) => setAccounts(r.data));
    load();
  }, []);

  const load = () => {
    setLoading(true);
    const params = { start_date: start, end_date: end };
    if (accountId) params.account_id = accountId;
    accountingAPI.getGeneralLedger(params)
      .then((r) => { setData(r.data); setError(null); })
      .catch(() => setError(t('accounting:ledger.loadError')))
      .finally(() => setLoading(false));
  };

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isDark = theme.palette.mode === 'dark';
  const neu = getNeumorphicShadow(isDark ? 'dark' : 'light', 'soft');
  const [showFilters, setShowFilters] = useState(false);

  return (
    <Box p={{ xs: 0.5, sm: 1.5 }}>
      <AccountingNav title={t('accounting:ledger.title')} subtitle={isMobile ? "" : t('accounting:ledger.subtitle')} />

      {/* Mobile : barre filtres sur une ligne (période + bouton) */}
      {isMobile && (
        <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {formatDate(start)} → {formatDate(end)}
            {accountId && ` · ${accounts.find((a) => a.id === accountId)?.code || ''}`}
          </Typography>
          <Button
            size="small"
            variant={showFilters ? 'contained' : 'outlined'}
            startIcon={<FilterList fontSize="small" />}
            onClick={() => setShowFilters(!showFilters)}
            sx={{ minHeight: 40, flexShrink: 0 }}
            aria-expanded={showFilters}
          >
            {t('accounting:common.filters')}
          </Button>
        </Box>
      )}

      {(showFilters || !isMobile) && (
        <Box 
          sx={{ 
            display: 'flex',
            gap: isMobile ? 1 : 1.5,
            mb: 1.5,
            flexWrap: isMobile ? 'wrap' : 'nowrap',
            pt: 0.5,
            p: isMobile ? 1.25 : undefined,
            border: isMobile ? 1 : 0,
            borderColor: 'divider',
            borderRadius: 1.5,
          }}
        >
          <TextField size="small" type="date" label={t('accounting:common.from')} InputLabelProps={{ shrink: true }}
            value={start} onChange={(e) => setStart(e.target.value)} sx={{ flex: isMobile ? '1 1 0' : undefined, minWidth: 0 }} />
          <TextField size="small" type="date" label={t('accounting:common.to')} InputLabelProps={{ shrink: true }}
            value={end} onChange={(e) => setEnd(e.target.value)} sx={{ flex: isMobile ? '1 1 0' : undefined, minWidth: 0 }} />
          <FormControl size="small" sx={{ minWidth: isMobile ? '100%' : 260 }}>
            <InputLabel>{t('accounting:ledger.accountOptional')}</InputLabel>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} label={t('accounting:ledger.accountOptional')}>
              <MenuItem value="">{t('accounting:ledger.allAccounts')}</MenuItem>
              {accounts.map((a) => <MenuItem key={a.id} value={a.id}>{a.code} — {a.name}</MenuItem>)}
            </Select>
          </FormControl>
          <Button variant="contained" onClick={load} disabled={loading} fullWidth={isMobile}>
            {loading ? <CircularProgress size={20} /> : t('accounting:common.refresh')}
          </Button>
        </Box>
      )}

      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {data && data.accounts.length === 0 && (
        <Alert severity="info" sx={{ mb: 1.5 }}>{t('accounting:ledger.noMovement')}</Alert>
      )}

      {/* Mobile : une carte, comptes repliables, lignes denses sur 2 lignes */}
      {isMobile && data && data.accounts.length > 0 && (
        <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
          {data.accounts.map((acc, ai) => {
            const solde = parseFloat(acc.solde);
            return (
              <Accordion
                key={acc.account_id}
                defaultExpanded={data.accounts.length === 1}
                disableGutters
                elevation={0}
                square
                TransitionProps={{ unmountOnExit: true }}
                sx={{ borderTop: ai ? 1 : 0, borderColor: 'divider', '&:before': { display: 'none' } }}
              >
                <AccordionSummary
                  expandIcon={<ExpandMore fontSize="small" />}
                  sx={{ px: 1.25, minHeight: 48, '& .MuiAccordionSummary-content': { my: 0.75, minWidth: 0 } }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                      <Typography variant="body2" fontFamily="monospace" fontWeight={700} sx={{ flexShrink: 0 }}>{acc.code}</Typography>
                      <Typography variant="body2" fontWeight={600} noWrap sx={{ flex: 1, minWidth: 0 }}>{acc.name}</Typography>
                      <Typography variant="body2" fontWeight={700} noWrap color={solde >= 0 ? 'success.main' : 'error.main'}>
                        {solde >= 0 ? '+' : ''}{format(solde)}
                      </Typography>
                    </Box>
                    <Typography variant="caption" color="text.secondary" display="block" noWrap>
                      {t('accounting:common.debit')} {format(parseFloat(acc.total_debit))} · {t('accounting:common.credit')} {format(parseFloat(acc.total_credit))}
                    </Typography>
                  </Box>
                </AccordionSummary>
                <AccordionDetails sx={{ p: 0 }}>
                  {acc.movements.map((mv, i) => {
                    const isDebit = parseFloat(mv.debit) > 0;
                    return (
                      <Box key={i} sx={{ borderTop: 1, borderColor: 'divider', px: 1.25, py: 0.75, bgcolor: 'background.default' }}>
                        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                          <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>{mv.description}</Typography>
                          <Typography variant="body2" fontWeight={700} noWrap color={isDebit ? 'primary.main' : 'secondary.main'}>
                            {format(parseFloat(isDebit ? mv.debit : mv.credit))}
                            <Typography component="span" variant="caption" sx={{ ml: 0.5, fontWeight: 700 }}>
                              {isDebit ? t('accounting:trialBalance.debitShort') : t('accounting:trialBalance.creditShort')}
                            </Typography>
                          </Typography>
                        </Box>
                        <Typography variant="caption" color="text.secondary" display="block" noWrap>
                          {formatDate(mv.date)} · <Box component="span" fontFamily="monospace">{mv.entry_number}</Box> · {mv.journal}
                          {mv.reference ? ` · ${mv.reference}` : ''}
                        </Typography>
                      </Box>
                    );
                  })}
                </AccordionDetails>
              </Accordion>
            );
          })}
        </Paper>
      )}

      {!isMobile && data && data.accounts.map((acc) => (
        <Accordion 
          key={acc.account_id} 
          defaultExpanded={data.accounts.length === 1}
          elevation={0}
          TransitionProps={{ unmountOnExit: true }}
          sx={{
            border: 'none',
            boxShadow: neu,
            bgcolor: 'background.paper',
            mb: 1,
            borderRadius: '6px !important',
            overflow: 'hidden',
            '&:before': { display: 'none' }
          }}
        >
          <AccordionSummary 
            expandIcon={<ExpandMore />}
            sx={{ 
              px: isMobile ? 1.5 : 2,
              '& .MuiAccordionSummary-content': { m: 0 }
            }}
          >
            <Box sx={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', width: '100%', gap: isMobile ? 1 : 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography fontFamily="monospace" fontWeight={700} sx={{ bgcolor: alpha(theme.palette.primary.main, 0.1), px: 0.8, py: 0.2, borderRadius: 1, fontSize: '0.9rem' }}>
                  {acc.code}
                </Typography>
                <Typography fontWeight={600} noWrap sx={{ maxWidth: isMobile ? 180 : 'none' }}>
                  {acc.name}
                </Typography>
              </Box>
              
              <Box sx={{ 
                ml: isMobile ? 0 : 'auto', 
                display: 'flex', 
                gap: isMobile ? 1 : 3, 
                justifyContent: isMobile ? 'space-between' : 'flex-end',
                width: isMobile ? '100%' : 'auto',
                borderTop: isMobile ? `1px solid ${theme.palette.divider}` : 'none',
                pt: isMobile ? 1 : 0
              }}>
                <Box textAlign={isMobile ? "left" : "right"}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem', display: 'block' }}>{t('accounting:common.debit')}</Typography>
                  <Typography variant="body2" color="primary.main" fontWeight={700}>{format(parseFloat(acc.total_debit))}</Typography>
                </Box>
                <Box textAlign={isMobile ? "left" : "right"}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem', display: 'block' }}>{t('accounting:common.credit')}</Typography>
                  <Typography variant="body2" color="secondary.main" fontWeight={700}>{format(parseFloat(acc.total_credit))}</Typography>
                </Box>
                <Box textAlign={isMobile ? "right" : "right"}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem', display: 'block' }}>{t('accounting:common.balance')}</Typography>
                  <Typography variant="body2" fontWeight={800}
                    color={parseFloat(acc.solde) >= 0 ? 'success.main' : 'error.main'}>
                    {parseFloat(acc.solde) >= 0 ? '+' : ''}{format(parseFloat(acc.solde))}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'action.hover' }}>
                      <TableCell><strong>{t('accounting:common.date')}</strong></TableCell>
                      <TableCell><strong>{t('accounting:common.entryNumber')}</strong></TableCell>
                      <TableCell><strong>{t('accounting:common.journal')}</strong></TableCell>
                      <TableCell><strong>{t('accounting:common.description')}</strong></TableCell>
                      <TableCell><strong>{t('accounting:common.reference')}</strong></TableCell>
                      <TableCell align="right"><strong>{t('accounting:common.debit')}</strong></TableCell>
                      <TableCell align="right"><strong>{t('accounting:common.credit')}</strong></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {acc.movements.map((mv, i) => (
                      <TableRow key={i} hover>
                        <TableCell>{formatDate(mv.date)}</TableCell>
                        <TableCell><Typography variant="body2" fontFamily="monospace">{mv.entry_number}</Typography></TableCell>
                        <TableCell><Chip label={mv.journal} size="small" variant="outlined" /></TableCell>
                        <TableCell><Typography variant="body2" noWrap sx={{ maxWidth: 200 }}>{mv.description}</Typography></TableCell>
                        <TableCell>{mv.reference || '—'}</TableCell>
                        <TableCell align="right">{parseFloat(mv.debit) > 0 ? format(parseFloat(mv.debit)) : '—'}</TableCell>
                        <TableCell align="right">{parseFloat(mv.credit) > 0 ? format(parseFloat(mv.credit)) : '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}
