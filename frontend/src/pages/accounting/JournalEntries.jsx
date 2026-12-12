import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Button, TextField, MenuItem, Select, FormControl,
  InputLabel, Table, TableHead, TableBody, TableRow, TableCell,
  TableContainer, Paper, Chip, IconButton, Tooltip, CircularProgress, Alert,
  Card, useMediaQuery, useTheme, Collapse, Badge, Menu, ListItemIcon, ListItemText,
  InputAdornment,
} from '@mui/material';
import {
  Add, Visibility, CheckCircle, Cancel, OpenInNew, FileDownload, MoreVert, FilterList, Search,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import accountingAPI from '../../services/accountingAPI';
import { useModules } from '../../contexts/ModuleContext';
import { formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import AccountingNav from './AccountingNav';

const STATUS_COLORS = { draft: 'default', posted: 'success', cancelled: 'error' };
// Libellés traduits au rendu : accounting:status.<status> et accounting:entries.source.<source>
const SOURCE_COLORS = {
  manual: 'default',
  invoice: 'primary',
  invoice_reversal: 'warning',
  payment: 'success',
  purchase_order: 'info',
};
// Date courte (jj/mm/aa). « AAAA-MM-JJ » est lu en heure locale : new Date('2026-03-01') serait
// interprété en UTC et afficherait la veille dans les fuseaux à l'ouest de Greenwich.
function shortDate(value, lang) {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' });
}
// Construit l'URL du document source pour navigation directe
function getSourceUrl(entry) {
  if (entry.source === 'invoice' || entry.source === 'invoice_reversal') {
    if (entry.source_invoice_id) return `/invoices/${entry.source_invoice_id}`;
    if (entry.reference) return `/invoices?search=${entry.reference}`;
  }
  if (entry.source === 'payment') {
    if (entry.source_invoice_id) return `/invoices/${entry.source_invoice_id}`;
  }
  if (entry.source === 'purchase_order') {
    return `/purchase-orders?search=${entry.reference || ''}`;
  }
  return null;
}

export default function JournalEntries() {
  const [entries, setEntries] = useState([]);
  const [journals, setJournals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ journal: '', status: '', start_date: '', end_date: '', search: '' });
  const [exporting, setExporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Menu d'actions d'une ligne (téléphone) : { anchor, entry }
  const [rowMenu, setRowMenu] = useState(null);
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { hasFeature } = useModules();
  const { format } = useCurrency();
  const { t, i18n } = useTranslation(['accounting', 'common']);
  const statusLabel = (status) => t(`accounting:status.${status}`);
  const sourceLabel = (source) => t(`accounting:entries.source.${source}`, { defaultValue: source });
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const activeFilterCount = ['journal', 'status', 'start_date', 'end_date'].filter((k) => filters[k]).length;
  const STATUS_DOT = { draft: 'text.disabled', posted: 'success.main', cancelled: 'error.main' };

  const load = (f = filters) => {
    setLoading(true);
    const params = {};
    if (f.journal) params.journal = f.journal;
    if (f.status) params.status = f.status;
    if (f.start_date) params.start_date = f.start_date;
    if (f.end_date) params.end_date = f.end_date;
    if (f.search) params.search = f.search;
    accountingAPI.getEntries(params)
      .then((r) => { setEntries(r.data); setError(null); })
      .catch(() => setError(t('accounting:entries.loadError')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    accountingAPI.getJournals().then((r) => setJournals(r.data));
    load();
  }, []);

  const setFilter = (key, value) => {
    const updated = { ...filters, [key]: value };
    setFilters(updated);
    load(updated);
  };

  const handlePost = async (id) => {
    try {
      await accountingAPI.postEntry(id);
      enqueueSnackbar(t('accounting:entries.posted'), { variant: 'success' });
      load();
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('accounting:entries.postError'), { variant: 'error' });
    }
  };

  const handleCancel = async (id) => {
    if (!window.confirm(t('accounting:entries.confirmCancel'))) return;
    try {
      await accountingAPI.cancelEntry(id);
      enqueueSnackbar(t('accounting:entries.cancelled'), { variant: 'warning' });
      load();
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('accounting:entries.cancelError'), { variant: 'error' });
    }
  };

  // Export FEC (écritures validées). Reprend la période des filtres si posée,
  // sinon l'année civile en cours (défaut backend).
  const handleExportFEC = async () => {
    setExporting(true);
    try {
      const params = {};
      if (filters.start_date) params.start = filters.start_date;
      if (filters.end_date) params.end = filters.end_date;
      const res = await accountingAPI.exportFEC(params);
      const disposition = res.headers?.['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = match ? match[1] : 'export_fec.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      enqueueSnackbar(t('accounting:entries.fecDownloaded'), { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || t('accounting:entries.fecError'), { variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box p={{ xs: 1.5, sm: 2, md: 3 }}>
      <AccountingNav
        title={t('accounting:entries.title')}
        subtitle={t('accounting:entries.subtitle', { count: entries.length })}
        action={
          <Box display="flex" gap={1}>
            {hasFeature('advanced_exports') && (
              <Tooltip title={t('accounting:entries.fecTooltip')}>
                <Button
                  variant="outlined"
                  startIcon={<FileDownload />}
                  size={isMobile ? 'small' : 'medium'}
                  onClick={handleExportFEC}
                  disabled={exporting}
                >
                  {exporting ? t('accounting:entries.exporting') : t('accounting:entries.exportFec')}
                </Button>
              </Tooltip>
            )}
            <Button
              variant="contained"
              startIcon={<Add />}
              size={isMobile ? 'small' : 'medium'}
              onClick={() => navigate('/accounting/entries/new')}
            >
              {isMobile ? t('accounting:entries.newShort') : t('accounting:entries.newEntry')}
            </Button>
          </Box>
        }
      />

      {/* Filtres : sur téléphone, recherche + bouton « Filtres » qui déplie le reste */}
      {(() => {
        const journalSelect = (
          <FormControl size="small" sx={{ flex: '1 1 140px', minWidth: 0 }}>
            <InputLabel>{t('accounting:common.journal')}</InputLabel>
            <Select value={filters.journal} onChange={(e) => setFilter('journal', e.target.value)} label={t('accounting:common.journal')}>
              <MenuItem value="">{t('accounting:common.all')}</MenuItem>
              {journals.map((j) => <MenuItem key={j.id} value={j.id}>{j.code} — {j.name}</MenuItem>)}
            </Select>
          </FormControl>
        );
        const statusSelect = (
          <FormControl size="small" sx={{ flex: '1 1 120px', minWidth: 0 }}>
            <InputLabel>{t('accounting:common.status')}</InputLabel>
            <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} label={t('accounting:common.status')}>
              <MenuItem value="">{t('accounting:common.all')}</MenuItem>
              <MenuItem value="draft">{statusLabel('draft')}</MenuItem>
              <MenuItem value="posted">{statusLabel('posted')}</MenuItem>
              <MenuItem value="cancelled">{statusLabel('cancelled')}</MenuItem>
            </Select>
          </FormControl>
        );
        const fromField = (
          <TextField size="small" type="date" label={t('accounting:common.from')} InputLabelProps={{ shrink: true }}
            value={filters.start_date} onChange={(e) => setFilter('start_date', e.target.value)}
            sx={{ flex: '1 1 130px', maxWidth: { sm: 170 }, minWidth: 0 }}
          />
        );
        const toField = (
          <TextField size="small" type="date" label={t('accounting:common.to')} InputLabelProps={{ shrink: true }}
            value={filters.end_date} onChange={(e) => setFilter('end_date', e.target.value)}
            sx={{ flex: '1 1 130px', maxWidth: { sm: 170 }, minWidth: 0 }}
          />
        );
        const searchField = (
          <TextField
            size="small" placeholder={t('accounting:entries.searchPlaceholder')}
            value={filters.search} onChange={(e) => setFilter('search', e.target.value)}
            sx={{ flex: '1 1 160px', minWidth: 0 }}
            InputProps={isMobile ? { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> } : undefined}
          />
        );
        if (!isMobile) {
          return (
            <Box display="flex" gap={1.5} mb={2} flexWrap="wrap">
              {searchField}{journalSelect}{statusSelect}{fromField}{toField}
            </Box>
          );
        }
        return (
          <Box mb={1.5}>
            <Box display="flex" gap={1} alignItems="center">
              {searchField}
              <Button
                variant={filtersOpen || activeFilterCount ? 'contained' : 'outlined'}
                color="primary"
                disableElevation
                onClick={() => setFiltersOpen((o) => !o)}
                aria-expanded={filtersOpen}
                startIcon={(
                  <Badge badgeContent={activeFilterCount} color="error" invisible={!activeFilterCount}
                    sx={{ '& .MuiBadge-badge': { fontSize: '0.6rem', height: 15, minWidth: 15 } }}>
                    <FilterList fontSize="small" />
                  </Badge>
                )}
                sx={{ flexShrink: 0, height: 40, textTransform: 'none', borderRadius: '10px' }}
              >
                {t('accounting:common.filters')}
              </Button>
            </Box>
            <Collapse in={filtersOpen} unmountOnExit>
              <Box display="grid" gridTemplateColumns="1fr 1fr" gap={1} mt={1}>
                {journalSelect}{statusSelect}{fromField}{toField}
              </Box>
            </Collapse>
          </Box>
        );
      })()}

      {loading && <Box display="flex" justifyContent="center" p={2.5}><CircularProgress /></Box>}
      {error && <Alert severity="error">{error}</Alert>}

      {!loading && !error && (
        isMobile ? (
          /* ── Vue mobile : lignes denses (2 lignes), toucher = détail, ⋮ = actions ── */
          entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" textAlign="center" py={4}>
              {t('accounting:entries.noEntries')}
            </Typography>
          ) : (
            <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', boxShadow: 'none', bgcolor: 'background.paper' }}>
              {entries.map((e, i) => (
                <Box
                  key={e.id}
                  display="flex"
                  alignItems="center"
                  sx={{ borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}
                >
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/accounting/entries/${e.id}`)}
                    onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); navigate(`/accounting/entries/${e.id}`); } }}
                    aria-label={`${t('accounting:entries.viewDetail')} ${e.entry_number}`}
                    sx={{ flex: 1, minWidth: 0, pl: 1.5, pr: 0.5, py: 0.875, minHeight: 52, cursor: 'pointer', '&:active': { bgcolor: 'action.hover' } }}
                  >
                    <Box display="flex" alignItems="center" gap={0.75}>
                      <Typography variant="caption" fontFamily="monospace" fontWeight={700} color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
                        {e.entry_number}
                      </Typography>
                      <Chip label={e.journal_code} size="small" variant="outlined"
                        sx={{ height: 18, fontSize: '0.65rem', '& .MuiChip-label': { px: 0.75 } }} />
                      <Box flex={1} />
                      <Typography variant="body2" fontWeight={700} noWrap sx={{ flexShrink: 0 }}>
                        {format(parseFloat(e.total_debit || 0))}
                      </Typography>
                    </Box>
                    <Box display="flex" alignItems="center" gap={0.75} mt={0.25}>
                      <Typography variant="caption" color="text.primary" noWrap sx={{ minWidth: 0, flex: 1 }}>
                        {e.description}
                        {e.reference && <Box component="span" sx={{ color: 'text.secondary' }}> · {e.reference}</Box>}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
                        {shortDate(e.date, i18n.language)}
                      </Typography>
                      <Tooltip title={statusLabel(e.status)}>
                        <Box
                          component="span"
                          role="img"
                          aria-label={statusLabel(e.status)}
                          sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STATUS_DOT[e.status] || 'text.disabled', flexShrink: 0 }}
                        />
                      </Tooltip>
                    </Box>
                  </Box>
                  <IconButton
                    aria-label={t('accounting:common.actions')}
                    onClick={(ev) => setRowMenu({ anchor: ev.currentTarget, entry: e })}
                    sx={{ width: 40, height: 40, mr: 0.25, flexShrink: 0, color: 'text.secondary' }}
                  >
                    <MoreVert fontSize="small" />
                  </IconButton>
                </Box>
              ))}
            </Card>
          )
        ) : (
          /* ── Vue desktop : tableau ── */
          <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', boxShadow: 'none', overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 700, '& .MuiTableBody-root .MuiTableCell-root': { py: 0.5 } }}>
              <TableHead>
                <TableRow sx={{ bgcolor: 'action.hover' }}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.entryNumber')}</strong></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.date')}</strong></TableCell>
                  <TableCell><strong>{t('accounting:common.description')}</strong></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.journal')}</strong></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.source')}</strong></TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.amount')}</strong></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.status')}</strong></TableCell>
                  <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}><strong>{t('accounting:common.actions')}</strong></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontFamily="monospace">{e.entry_number}</Typography>
                    </TableCell>
                    <TableCell>{formatDate(e.date)}</TableCell>
                    <TableCell>
                      <Typography variant="body2" noWrap sx={{ maxWidth: 340 }} title={e.reference ? `${e.description} · ${e.reference}` : e.description}>
                        {e.description}
                        {e.reference && <Typography component="span" variant="caption" color="text.secondary"> · {e.reference}</Typography>}
                      </Typography>
                    </TableCell>
                    <TableCell><Chip label={e.journal_code} size="small" variant="outlined" /></TableCell>
                    <TableCell>
                      {(() => {
                        const url = getSourceUrl(e);
                        return url ? (
                          <Chip
                            label={sourceLabel(e.source)}
                            size="small"
                            color={SOURCE_COLORS[e.source] || 'default'}
                            variant="outlined"
                            icon={<OpenInNew sx={{ fontSize: '0.75rem !important' }} />}
                            onClick={() => navigate(url)}
                            sx={{ cursor: 'pointer', fontSize: '0.7rem' }}
                          />
                        ) : (
                          <Chip label={sourceLabel(e.source)} size="small" variant="outlined" sx={{ fontSize: '0.7rem' }} />
                        );
                      })()}
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={600}>{format(parseFloat(e.total_debit || 0))}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={statusLabel(e.status)} size="small" color={STATUS_COLORS[e.status]} />
                    </TableCell>
                    <TableCell align="center">
                      <Tooltip title={t('accounting:entries.viewDetail')}>
                        <IconButton size="small" onClick={() => navigate(`/accounting/entries/${e.id}`)}>
                          <Visibility fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {e.status === 'draft' && (
                        <Tooltip title={t('accounting:entries.post')}>
                          <IconButton size="small" color="success" onClick={() => handlePost(e.id)}>
                            <CheckCircle fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                      {e.status === 'posted' && (
                        <Tooltip title={t('accounting:entries.cancelReversal')}>
                          <IconButton size="small" color="error" onClick={() => handleCancel(e.id)}>
                            <Cancel fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {entries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} align="center">
                      <Typography variant="body2" color="text.secondary" py={3}>{t('accounting:entries.noEntries')}</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )
      )}

      {/* Actions d'une écriture (téléphone) */}
      <Menu
        anchorEl={rowMenu?.anchor || null}
        open={!!rowMenu}
        onClose={() => setRowMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {rowMenu && (() => {
          const e = rowMenu.entry;
          const url = getSourceUrl(e);
          const close = () => setRowMenu(null);
          return [
            <MenuItem key="status" disabled sx={{ opacity: '1 !important', minHeight: 40 }}>
              <Chip label={statusLabel(e.status)} size="small" color={STATUS_COLORS[e.status]} />
              <Typography variant="caption" color="text.secondary" ml={1}>{sourceLabel(e.source)}</Typography>
            </MenuItem>,
            <MenuItem key="view" sx={{ minHeight: 44 }} onClick={() => { close(); navigate(`/accounting/entries/${e.id}`); }}>
              <ListItemIcon><Visibility fontSize="small" /></ListItemIcon>
              <ListItemText>{t('accounting:entries.viewDetail')}</ListItemText>
            </MenuItem>,
            url && (
              <MenuItem key="source" sx={{ minHeight: 44 }} onClick={() => { close(); navigate(url); }}>
                <ListItemIcon><OpenInNew fontSize="small" color={SOURCE_COLORS[e.source] && SOURCE_COLORS[e.source] !== 'default' ? SOURCE_COLORS[e.source] : 'inherit'} /></ListItemIcon>
                <ListItemText>{sourceLabel(e.source)}</ListItemText>
              </MenuItem>
            ),
            e.status === 'draft' && (
              <MenuItem key="post" sx={{ minHeight: 44 }} onClick={() => { close(); handlePost(e.id); }}>
                <ListItemIcon><CheckCircle fontSize="small" color="success" /></ListItemIcon>
                <ListItemText>{t('accounting:entries.post')}</ListItemText>
              </MenuItem>
            ),
            e.status === 'posted' && (
              <MenuItem key="cancel" sx={{ minHeight: 44, color: 'error.main' }} onClick={() => { close(); handleCancel(e.id); }}>
                <ListItemIcon><Cancel fontSize="small" color="error" /></ListItemIcon>
                <ListItemText>{t('accounting:entries.cancelReversal')}</ListItemText>
              </MenuItem>
            ),
          ].filter(Boolean);
        })()}
      </Menu>
    </Box>
  );
}
