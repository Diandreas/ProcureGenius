import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Table, TableHead, TableBody, TableRow, TableCell, Card, CardContent,
  CircularProgress, Alert, Button, Select, MenuItem, FormControl, InputLabel,
  ToggleButtonGroup, ToggleButton, Divider, Stack, useTheme, useMediaQuery, Tooltip,
  Collapse, ButtonBase, IconButton, ListSubheader,
} from '@mui/material';
import { Download as DownloadIcon, InfoOutlined as InfoIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import accountingAPI from '../../services/accountingAPI';
import useCurrency from '../../hooks/useCurrency';
import AccountingNav from './AccountingNav';

const KINDS = ['month', 'quarter', 'year'];

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

// Rayons sobres (px littéraux, indépendants de l'unité du thème)
const R_SURFACE = '6px';
const R_CONTROL = '4px';

const cardSx = (accent) => ({
  borderRadius: R_SURFACE, border: '1px solid', borderColor: 'divider', boxShadow: 'none', bgcolor: 'background.paper',
  borderTop: accent ? 3 : undefined, borderTopColor: accent,
});

/**
 * Carte simple, fond uni. `collapsible` (téléphone) : repliée par défaut,
 * l'en-tête cliquable affiche le titre et le montant clé (`summary`).
 */
function SectionCard({ title, subtitle, children, accent, collapsible = false, summary = null, toggleLabel }) {
  const [open, setOpen] = useState(false);
  if (collapsible) {
    return (
      <Card elevation={0} sx={cardSx(accent)}>
        <ButtonBase
          onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={toggleLabel}
          sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1.25, textAlign: 'left', justifyContent: 'flex-start' }}
        >
          <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
          {summary != null && (
            <Typography variant="body2" fontWeight={700} sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{summary}</Typography>
          )}
          <ExpandMoreIcon fontSize="small" color="action" sx={{ transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none' }} />
        </ButtonBase>
        <Collapse in={open} unmountOnExit>
          <Box sx={{ px: 1.5, pb: 1.5 }}>
            {subtitle && <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>{subtitle}</Typography>}
            {children}
          </Box>
        </Collapse>
      </Card>
    );
  }
  return (
    <Card elevation={0} sx={cardSx(accent)}>
      <CardContent sx={{ p: { xs: 1.5, md: 2 }, '&:last-child': { pb: { xs: 1.5, md: 2 } } }}>
        <Typography variant="subtitle2" fontWeight={700}>{title}</Typography>
        {subtitle && <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>{subtitle}</Typography>}
        {children}
      </CardContent>
    </Card>
  );
}

/** Tableau taux / base / TVA ; `extra` = lignes supplémentaires (avoirs, total). */
function RateTable({ rows, t, format, fmtRate, sign = 1, extra = null, emptyLabel }) {
  const cell = { px: { xs: 0.75, sm: 1.5 }, py: { xs: 0.5, sm: 0.75 }, fontSize: { xs: '0.78rem', sm: '0.85rem' } };
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" sx={{ minWidth: 260 }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ ...cell, fontWeight: 700 }}>{t('accounting:vatReport.rate')}</TableCell>
            <TableCell align="right" sx={{ ...cell, fontWeight: 700 }}>{t('accounting:vatReport.netBase')}</TableCell>
            <TableCell align="right" sx={{ ...cell, fontWeight: 700 }}>{t('accounting:vatReport.vat')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} sx={{ ...cell, color: 'text.secondary', fontStyle: 'italic' }}>{emptyLabel}</TableCell>
            </TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.rate}>
              <TableCell sx={cell}>{fmtRate(r.rate)}</TableCell>
              <TableCell align="right" sx={{ ...cell, whiteSpace: 'nowrap' }}>{format(sign * num(r.base))}</TableCell>
              <TableCell align="right" sx={{ ...cell, whiteSpace: 'nowrap' }}>{format(sign * num(r.vat))}</TableCell>
            </TableRow>
          ))}
          {extra}
        </TableBody>
      </Table>
    </Box>
  );
}

function TotalRow({ label, base, vat, format, strong = true }) {
  const cell = { px: { xs: 0.75, sm: 1.5 }, py: { xs: 0.5, sm: 0.75 }, fontSize: { xs: '0.78rem', sm: '0.85rem' }, fontWeight: strong ? 700 : 400, borderBottom: 'none' };
  return (
    <TableRow sx={{ bgcolor: strong ? 'action.hover' : 'transparent' }}>
      <TableCell sx={cell}>{label}</TableCell>
      <TableCell align="right" sx={{ ...cell, whiteSpace: 'nowrap' }}>{base == null ? '' : format(base)}</TableCell>
      <TableCell align="right" sx={{ ...cell, whiteSpace: 'nowrap' }}>{format(vat)}</TableCell>
    </TableRow>
  );
}

/** Une Kennzahl de l'UStVA : numéro, libellé, montant à saisir. */
function KzRow({ kz, label, value, tax }) {
  return (
    <Box display="flex" alignItems="center" gap={{ xs: 1, sm: 1.5 }} py={{ xs: 0.5, sm: 0.75 }} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ minWidth: { xs: 44, sm: 52 }, px: { xs: 0.75, sm: 1 }, py: { xs: 0.25, sm: 0.5 }, borderRadius: R_CONTROL, bgcolor: 'primary.main', color: 'primary.contrastText', textAlign: 'center', fontWeight: 700, fontSize: '0.8rem', flexShrink: 0 }}>
        {kz}
      </Box>
      <Box flex={1} minWidth={0}>
        <Typography variant="body2" sx={{ lineHeight: 1.3 }}>{label}</Typography>
        {tax && <Typography variant="caption" color="text.secondary">{tax}</Typography>}
      </Box>
      <Typography variant="body2" fontWeight={700} sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    </Box>
  );
}

export default function VatReport() {
  const { t, i18n } = useTranslation(['accounting', 'common']);
  const { format } = useCurrency();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const lang = (i18n.language || 'fr').slice(0, 2);

  const [kind, setKind] = useState(null);   // null = laisser le serveur choisir (fréquence de l'organisation)
  const [year, setYear] = useState(null);
  const [index, setIndex] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);

  const params = useMemo(() => (kind ? { period: kind, year, ...(kind !== 'year' ? { index } : {}) } : {}), [kind, year, index]);

  const load = useCallback((p) => {
    setLoading(true);
    accountingAPI.getVatReport(p)
      .then((r) => {
        setData(r.data);
        setError(null);
        const per = r.data.period || {};
        setKind((k) => k || per.kind);
        setYear((y) => y || per.year);
        setIndex((i) => i || per.index || 1);
      })
      .catch((err) => setError(err?.response?.data?.error || t('accounting:vatReport.loadError')))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    // Pas de second appel quand la période choisie par défaut par le serveur vient d'être reprise
    const p = data?.period;
    if (kind && p && p.kind === kind && p.year === year && (kind === 'year' || p.index === index)) return;
    load(params);
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeKind = (_, k) => {
    if (!k || k === kind) return;
    const now = new Date();
    // Dernière période écoulée du nouveau type
    if (k === 'year') { setYear(now.getFullYear() - 1); setIndex(null); }
    else if (k === 'quarter') {
      const q = Math.floor(now.getMonth() / 3) + 1;
      setYear(q === 1 ? now.getFullYear() - 1 : now.getFullYear()); setIndex(q === 1 ? 4 : q - 1);
    } else {
      const m = now.getMonth(); // 0 = janvier → décembre de l'an passé
      setYear(m === 0 ? now.getFullYear() - 1 : now.getFullYear()); setIndex(m === 0 ? 12 : m);
    }
    setKind(k);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await accountingAPI.exportVatReportCSV({ ...params, lang });
      const disposition = res.headers?.['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = match ? match[1] : 'vat-report.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      enqueueSnackbar(t('accounting:vatReport.exportError'), { variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const fmtRate = (r) => `${Number(r).toLocaleString(i18n.language, { maximumFractionDigits: 2 })} %`;
  const fmtDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const monthName = (m) => new Date(2000, m - 1, 1).toLocaleDateString(i18n.language, { month: 'long' });

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => thisYear - i);
  const fmtShortDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  // Téléphone : un seul sélecteur « période » (année + mois/trimestre), valeur "année-index"
  const periodOptions = useMemo(() => {
    if (kind === 'year') return years.map((y) => ({ value: String(y), label: String(y), group: null }));
    const now = new Date();
    const out = [];
    years.forEach((y) => {
      out.push({ header: String(y) });
      if (kind === 'quarter') {
        for (let q = 4; q >= 1; q -= 1) {
          if (y === thisYear && q > Math.floor(now.getMonth() / 3) + 1) continue;
          out.push({ value: `${y}-${q}`, label: t('accounting:vatReport.quarterLabel', { quarter: q, year: y }) });
        }
      } else {
        for (let m = 12; m >= 1; m -= 1) {
          if (y === thisYear && m > now.getMonth() + 1) continue;
          const label = new Date(y, m - 1, 1).toLocaleDateString(i18n.language, { month: 'short', year: 'numeric' });
          out.push({ value: `${y}-${m}`, label });
        }
      }
    });
    return out;
  }, [kind, thisYear, t, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps
  const periodValue = kind === 'year' ? String(year || '') : (year && index ? `${year}-${index}` : '');
  const periodKnown = periodOptions.some((o) => o.value === periodValue);
  const changePeriod = (v) => {
    const [y, i] = String(v).split('-').map(Number);
    setYear(y);
    if (kind !== 'year') setIndex(i);
  };

  const periodLabel = useMemo(() => {
    const p = data?.period;
    if (!p) return '';
    if (p.kind === 'year') return String(p.year);
    if (p.kind === 'quarter') return t('accounting:vatReport.quarterLabel', { quarter: p.index, year: p.year });
    return `${new Date(p.year, p.index - 1, 1).toLocaleDateString(i18n.language, { month: 'long' })} ${p.year}`;
  }, [data, t, i18n.language]);

  const payable = num(data?.payable);
  const isDE = data?.country === 'DE';
  const ustva = data?.ustva;
  const ca3 = data?.ca3;
  const status = data?.small_business ? 'none' : payable > 0 ? 'pay' : payable < 0 ? 'refund' : 'none';
  const statusColor = { pay: 'error.main', refund: 'success.main', none: 'text.secondary' }[status];
  const howToKey = isDE ? 'de' : data?.country === 'FR' ? 'fr' : 'generic';

  return (
    <Box p={{ xs: 1.5, sm: 2, md: 3 }} sx={{ maxWidth: 1200, mx: 'auto' }}>
      <AccountingNav title={t('accounting:vatReport.title')} subtitle={t('accounting:vatReport.subtitle')} />

      {/* ── Choix de la période ── */}
      {isMobile ? (
        /* Téléphone : type + période + export sur une seule ligne */
        <Box display="flex" gap={0.75} mb={1.25} alignItems="center">
          <Select
            size="small" value={kind || ''} onChange={(e) => changeKind(null, e.target.value)}
            inputProps={{ 'aria-label': t('accounting:vatReport.period') }}
            sx={{ flexShrink: 0, borderRadius: R_CONTROL, fontSize: '0.875rem', '& .MuiSelect-select': { py: 0.875, pl: 1.25 } }}
          >
            {KINDS.map((k) => <MenuItem key={k} value={k} dense>{t(`accounting:vatReport.kinds.${k}`)}</MenuItem>)}
          </Select>
          <Select
            size="small" value={periodKnown ? periodValue : ''} onChange={(e) => changePeriod(e.target.value)}
            inputProps={{ 'aria-label': t('accounting:vatReport.period') }}
            MenuProps={{ PaperProps: { sx: { maxHeight: 360, borderRadius: R_SURFACE } } }}
            sx={{ flex: 1, minWidth: 0, borderRadius: R_CONTROL, fontSize: '0.875rem', textTransform: 'capitalize', '& .MuiSelect-select': { py: 0.875, pl: 1.25 } }}
          >
            {periodOptions.map((o) => (o.header
              ? <ListSubheader key={`h${o.header}`} sx={{ lineHeight: '28px', fontSize: '0.75rem' }}>{o.header}</ListSubheader>
              : <MenuItem key={o.value} value={o.value} dense sx={{ textTransform: 'capitalize' }}>{o.label}</MenuItem>))}
          </Select>
          <Tooltip title={t('accounting:vatReport.exportCsv')}>
            <span>
              <IconButton
                size="small" onClick={handleExport} disabled={exporting || !data}
                aria-label={t('accounting:vatReport.exportCsv')}
                sx={{ width: 38, height: 38, borderRadius: R_CONTROL, border: '1px solid', borderColor: 'divider', color: 'primary.main' }}
              >
                {exporting ? <CircularProgress size={16} /> : <DownloadIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      ) : (
      <Box display="flex" gap={{ xs: 1, md: 1.5 }} mb={{ xs: 1.5, md: 2 }} alignItems="center" flexWrap="wrap">
        <ToggleButtonGroup size="small" exclusive value={kind} onChange={changeKind} sx={{ flexShrink: 0 }}>
          {KINDS.map((k) => (
            <ToggleButton key={k} value={k} sx={{ textTransform: 'none', px: 2, minHeight: 40, borderRadius: R_CONTROL }}>
              {t(`accounting:vatReport.kinds.${k}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        <FormControl size="small" sx={{ minWidth: 96, '& .MuiOutlinedInput-root': { borderRadius: R_CONTROL } }}>
          <InputLabel id="vat-year-label">{t('accounting:vatReport.year')}</InputLabel>
          <Select labelId="vat-year-label" label={t('accounting:vatReport.year')} value={year || ''} onChange={(e) => setYear(e.target.value)}>
            {years.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
          </Select>
        </FormControl>

        {kind === 'month' && (
          <FormControl size="small" sx={{ minWidth: 130, '& .MuiOutlinedInput-root': { borderRadius: R_CONTROL } }}>
            <InputLabel id="vat-month-label">{t('accounting:vatReport.month')}</InputLabel>
            <Select labelId="vat-month-label" label={t('accounting:vatReport.month')} value={index || ''} onChange={(e) => setIndex(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <MenuItem key={m} value={m} sx={{ textTransform: 'capitalize' }}>{monthName(m)}</MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        {kind === 'quarter' && (
          <FormControl size="small" sx={{ minWidth: 110, '& .MuiOutlinedInput-root': { borderRadius: R_CONTROL } }}>
            <InputLabel id="vat-quarter-label">{t('accounting:vatReport.quarter')}</InputLabel>
            <Select labelId="vat-quarter-label" label={t('accounting:vatReport.quarter')} value={index || ''} onChange={(e) => setIndex(e.target.value)}>
              {[1, 2, 3, 4].map((q) => <MenuItem key={q} value={q}>{t('accounting:vatReport.quarterShort', { quarter: q })}</MenuItem>)}
            </Select>
          </FormControl>
        )}

        <Box flex={1} />
        <Button
          variant="outlined" size="small" startIcon={exporting ? <CircularProgress size={16} /> : <DownloadIcon />}
          onClick={handleExport} disabled={exporting || !data} sx={{ whiteSpace: 'nowrap', textTransform: 'none', borderRadius: R_CONTROL }}
        >
          {t('accounting:vatReport.exportCsv')}
        </Button>
      </Box>
      )}

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: R_SURFACE }}>{error}</Alert>}
      {loading && !data && <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>}

      {data && (
        <Box sx={{ opacity: loading ? 0.5 : 1, transition: 'opacity .2s' }}>
          {data.small_business && (
            <Alert severity="info" sx={{ mb: 1.5, borderRadius: R_SURFACE }}>
              <Typography variant="body2" fontWeight={700}>{t(`accounting:vatReport.smallBusiness.${data.small_business_reason || 'small_business'}.title`)}</Typography>
              <Typography variant="body2">{t(`accounting:vatReport.smallBusiness.${data.small_business_reason || 'small_business'}.text`)}</Typography>
            </Alert>
          )}
          {(data.warnings || []).map((w) => (
            <Alert key={w.code} severity="warning" sx={{ mb: 1.5, borderRadius: R_SURFACE }}>{t(`accounting:vatReport.warnings.${w.code}`, { count: w.count, currency: data.currency })}</Alert>
          ))}

          {/* ── Résultat : à payer / remboursement ── */}
          <Card elevation={0} sx={{ borderRadius: R_SURFACE, border: '1px solid', borderColor: 'divider', boxShadow: 'none', mb: { xs: 1.25, md: 2 }, bgcolor: 'background.paper', borderLeft: { xs: 4, md: 6 }, borderLeftColor: { xs: statusColor, md: statusColor } }}>
            <CardContent sx={{ p: { xs: 1.25, md: 2 }, '&:last-child': { pb: { xs: 1.25, md: 2 } } }}>
              <Typography variant="caption" color="text.secondary" display="block" noWrap={isMobile} sx={{ lineHeight: 1.4, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {isMobile
                  ? `${fmtShortDate(data.period.start)} – ${fmtShortDate(data.period.end)}`
                  : `${t('accounting:vatReport.periodOf', { period: periodLabel })} · ${fmtDate(data.period.start)} – ${fmtDate(data.period.end)}`}
              </Typography>
              <Box display="flex" alignItems="baseline" justifyContent="space-between" gap={1.5} flexWrap="wrap" mt={0.25}>
                <Typography fontWeight={700} sx={{ fontSize: { xs: '0.95rem', md: '1.1rem' } }}>
                  {t(`accounting:vatReport.result.${status}`)}
                </Typography>
                <Typography noWrap sx={{ fontSize: { xs: '1.5rem', md: '2.1rem' }, fontWeight: 800, color: statusColor, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>
                  {format(Math.abs(payable))}
                </Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" mt={0.25} sx={{ fontSize: { xs: '0.75rem', md: '0.875rem' } }}>
                {t('accounting:vatReport.result.formula', { output: format(num(data.output_vat)), input: format(num(data.input_vat)) })}
              </Typography>
              {ustva && (isMobile ? (
                <Typography variant="caption" display="block" mt={0.5}>
                  <b>{t('accounting:vatReport.deadlineShort')} :</b> {fmtShortDate(ustva.deadline)}
                </Typography>
              ) : (
                <Typography variant="body2" mt={0.5}>
                  <b>{t('accounting:vatReport.deadline')}:</b> {fmtDate(ustva.deadline)}
                </Typography>
              ))}
              {ca3 && (isMobile ? (
                <Typography variant="caption" display="block" mt={0.5}>
                  <b>{t('accounting:vatReport.deadlineShort')} :</b> {fmtShortDate(ca3.deadline_from)} – {fmtShortDate(ca3.deadline_to)}
                </Typography>
              ) : (
                <Typography variant="body2" mt={0.5}>
                  <b>{t('accounting:vatReport.deadline')}:</b> {t('accounting:vatReport.ca3.window', { from: fmtDate(ca3.deadline_from), to: fmtDate(ca3.deadline_to) })}
                </Typography>
              ))}
            </CardContent>
          </Card>

          <Box display="grid" gridTemplateColumns={{ xs: '1fr', md: '1fr 1fr' }} gap={{ xs: 1, md: 2 }} mb={{ xs: 1, md: 2 }}>
            {/* ── TVA collectée ── */}
            <SectionCard
              accent="primary.main" collapsible={isMobile} toggleLabel={t('accounting:vatReport.toggleDetails')}
              summary={format(num(data.output_vat))}
              title={t('accounting:vatReport.output.title')}
              subtitle={t('accounting:vatReport.output.subtitle', { count: data.sales.invoice_count })}
            >
              <RateTable
                rows={data.sales.by_rate} t={t} format={format} fmtRate={fmtRate}
                emptyLabel={t('accounting:vatReport.noSales')}
                extra={(
                  <>
                    {data.credit_notes.count > 0 && (
                      <TotalRow
                        strong={false} format={format}
                        label={t('accounting:vatReport.output.creditNotes', { count: data.credit_notes.count })}
                        base={-num(data.credit_notes.base)} vat={-num(data.credit_notes.vat)}
                      />
                    )}
                    <TotalRow
                      format={format} label={t('accounting:vatReport.output.total')}
                      base={num(data.sales.base_total) - num(data.credit_notes.base)} vat={num(data.output_vat)}
                    />
                  </>
                )}
              />
            </SectionCard>

            {/* ── TVA déductible ── */}
            <SectionCard
              accent="secondary.main" collapsible={isMobile} toggleLabel={t('accounting:vatReport.toggleDetails')}
              summary={format(num(data.purchases.vat_total))}
              title={t('accounting:vatReport.input.title')}
              subtitle={data.purchases.deductible ? t('accounting:vatReport.input.subtitle') : t('accounting:vatReport.input.notDeductible')}
            >
              <Stack spacing={0.25} mb={1}>
                <Box display="flex" justifyContent="space-between" gap={1}>
                  <Typography variant="body2">{t('accounting:vatReport.input.purchaseOrders', { count: data.purchases.po_count })}</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ whiteSpace: 'nowrap' }}>{format(num(data.purchases.po_vat))}</Typography>
                </Box>
                <Box display="flex" justifyContent="space-between" gap={1}>
                  <Typography variant="body2">{t('accounting:vatReport.input.expenses', { count: data.purchases.expense_count })}</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ whiteSpace: 'nowrap' }}>{format(num(data.purchases.expense_vat))}</Typography>
                </Box>
              </Stack>
              <Divider sx={{ mb: 1 }} />
              <RateTable
                rows={data.purchases.by_rate} t={t} format={format} fmtRate={fmtRate}
                emptyLabel={t('accounting:vatReport.noPurchases')}
                extra={<TotalRow format={format} label={t('accounting:vatReport.input.total')} base={null} vat={num(data.purchases.vat_total)} />}
              />
            </SectionCard>
          </Box>

          {/* ── UStVA (Allemagne) ── */}
          {ustva && (
            <SectionCard accent="primary.main" collapsible={isMobile} toggleLabel={t('accounting:vatReport.toggleDetails')} summary={format(num(ustva.kz83))} title={t('accounting:vatReport.ustva.title')} subtitle={t('accounting:vatReport.ustva.subtitle')}>
              <Box mb={1.5}>
                <KzRow kz="81" label={t('accounting:vatReport.ustva.kz81')} value={format(ustva.kz81, 0)} tax={t('accounting:vatReport.ustva.taxLine', { amount: format(num(ustva.kz81_vat)) })} />
                <KzRow kz="86" label={t('accounting:vatReport.ustva.kz86')} value={format(ustva.kz86, 0)} tax={t('accounting:vatReport.ustva.taxLine', { amount: format(num(ustva.kz86_vat)) })} />
                {(ustva.kz35 !== 0 || num(ustva.kz36) !== 0) && (
                  <KzRow kz="35/36" label={t('accounting:vatReport.ustva.kz35')} value={format(ustva.kz35, 0)} tax={t('accounting:vatReport.ustva.taxLine', { amount: format(num(ustva.kz36)) })} />
                )}
                <KzRow kz="66" label={t('accounting:vatReport.ustva.kz66')} value={format(num(ustva.kz66))} />
                <KzRow kz="83" label={t('accounting:vatReport.ustva.kz83')} value={format(num(ustva.kz83))} />
              </Box>
              {num(ustva.tax_free_base) !== 0 && (
                <Alert severity="info" sx={{ mb: 1.5, borderRadius: R_SURFACE }}>{t('accounting:vatReport.ustva.taxFree', { amount: format(num(ustva.tax_free_base)) })}</Alert>
              )}
              <Typography variant="body2" mb={0.5}>
                <b>{t('accounting:vatReport.deadline')}:</b> {fmtDate(ustva.deadline)}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {t('accounting:vatReport.ustva.extension', { date: fmtDate(ustva.deadline_extended) })}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                {t('accounting:vatReport.ustva.rounding')}
              </Typography>
            </SectionCard>
          )}

          {/* ── CA3 (France) ── */}
          {ca3 && (
            <SectionCard accent="primary.main" collapsible={isMobile} toggleLabel={t('accounting:vatReport.toggleDetails')} summary={`${ca3.l25 > 0 ? `−${format(ca3.l25, 0)}` : format(ca3.l28, 0)} (${t('accounting:vatReport.ca3.rounded', { defaultValue: 'arrondi' })})`} title={t('accounting:vatReport.ca3.title')} subtitle={t('accounting:vatReport.ca3.subtitle')}>
              <Box mb={1.5}>
                <KzRow kz="A1" label={t('accounting:vatReport.ca3.a1')} value={format(ca3.a1, 0)} />
                {[['08', '20'], ['9B', '10'], ['09', '5.5']].map(([code, rate]) => (
                  (ca3.lines[code].base !== 0 || code === '08') && (
                    <KzRow key={code} kz={code} label={t('accounting:vatReport.ca3.rateLine', { rate: fmtRate(rate) })}
                      value={format(ca3.lines[code].base, 0)} tax={t('accounting:vatReport.ca3.taxLine', { amount: format(ca3.lines[code].vat, 0) })} />
                  )
                ))}
                {(ca3.other.base !== 0 || ca3.other.vat !== 0) && (
                  <KzRow kz="…" label={t('accounting:vatReport.ca3.other')} value={format(ca3.other.base, 0)}
                    tax={t('accounting:vatReport.ca3.taxLine', { amount: format(ca3.other.vat, 0) })} />
                )}
                <KzRow kz="16" label={t('accounting:vatReport.ca3.l16')} value={format(ca3.l16, 0)} />
                <KzRow kz="20" label={t('accounting:vatReport.ca3.l20')} value={format(ca3.l20, 0)} />
                <KzRow kz="23" label={t('accounting:vatReport.ca3.l23')} value={format(ca3.l23, 0)} />
                {ca3.l25 > 0
                  ? <KzRow kz="25" label={t('accounting:vatReport.ca3.l25')} value={format(ca3.l25, 0)} />
                  : <KzRow kz="28" label={t('accounting:vatReport.ca3.l28')} value={format(ca3.l28, 0)} />}
              </Box>
              {ca3.e2 !== 0 && (
                <Alert severity="info" sx={{ mb: 1.5, borderRadius: R_SURFACE }}>{t('accounting:vatReport.ca3.taxFree', { amount: format(ca3.e2, 0) })}</Alert>
              )}
              <Typography variant="body2" mb={0.5}>
                <b>{t('accounting:vatReport.deadline')}:</b> {t('accounting:vatReport.ca3.window', { from: fmtDate(ca3.deadline_from), to: fmtDate(ca3.deadline_to) })}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {t('accounting:vatReport.ca3.rounding')}
              </Typography>
            </SectionCard>
          )}

          {/* ── Que faire de ces chiffres ? ── */}
          <Box mt={{ xs: 1, md: 2 }}>
            <SectionCard collapsible={isMobile} toggleLabel={t('accounting:vatReport.toggleDetails')} title={t('accounting:vatReport.howTo.title')}>
              <Box display="flex" gap={1} alignItems="flex-start">
                <InfoIcon fontSize="small" color="action" sx={{ mt: 0.25 }} />
                <Typography variant="body2" color="text.secondary">
                  {t(`accounting:vatReport.howTo.${howToKey}`)}
                </Typography>
              </Box>
              <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                {t('accounting:vatReport.howTo.sources')}
              </Typography>
            </SectionCard>
          </Box>
        </Box>
      )}
    </Box>
  );
}
