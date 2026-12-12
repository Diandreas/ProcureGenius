import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  Chip,
  Avatar,
  CircularProgress,
  Alert,
  TextField,
  InputAdornment,
  Stack,
  FormControl,
  FormGroup,
  FormControlLabel,
  Checkbox,
  InputLabel,
  Select,
  MenuItem,
  IconButton,
  useMediaQuery,
  useTheme,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Search,
  FilterList,
  Receipt,
  Business,
  Person,
  AttachMoney,
  TrendingUp,
  Schedule,
  CheckCircle,
  Warning,
  Error,
  Description,
  PictureAsPdf,
  Print,
  Download,
  AutoAwesome,
  CloudUpload,
  Edit,
  Delete,
  Close,
  CalendarToday,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { fetchInvoices } from '../../store/slices/invoicesSlice';
import { formatDate } from '../../utils/formatters';
import { useHeader } from '../../contexts/HeaderContext';
import useCurrency from '../../hooks/useCurrency';
import PullToRefresh from '../../components/mobile/PullToRefresh';
import OfflineBadge from '../../components/mobile/OfflineBadge';
import { NeumorphicKpis, NeumorphicSearch, NeumorphicCard, neuShadows } from '../../components/neumorphic/NeumorphicList';
import EmptyState from '../../components/EmptyState';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import DateNavigator from '../../components/common/DateNavigator';
import Mascot from '../../components/Mascot';
import { generateInvoicesBulkReport, downloadPDF, openPDFInNewTab } from '../../services/pdfReportService';
import { generateInvoicePDF, openPDFInNewTab as openSinglePDF } from '../../services/pdfService';

function Invoices() {
  const { t } = useTranslation(['invoices', 'common']);
  const { format: formatCurrency } = useCurrency();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { setPageHeader } = useHeader();

  // Redux state
  const { invoices, loading, error } = useSelector((state) => state.invoices);

  // Local UI state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [quickFilter, setQuickFilter] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [reportConfigOpen, setReportConfigOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatedPdfBlob, setGeneratedPdfBlob] = useState(null);
  const [reportFilters, setReportFilters] = useState({
    dateStart: '',
    dateEnd: '',
    selectedInvoices: [],
  });

  useEffect(() => {
    dispatch(fetchInvoices());
  }, [dispatch]);

  // Pull-to-refresh : recharge les factures.
  const handleRefresh = useCallback(async () => {
    await dispatch(fetchInvoices());
  }, [dispatch]);

  const handleQuickFilterClick = (filterValue) => {
    if (quickFilter === filterValue) {
      setQuickFilter('');
    } else {
      setQuickFilter(filterValue);
    }
  };

  const handleGenerateReportClick = useCallback(() => {
    setReportConfigOpen(true);
  }, []);

  // Update global header via Context
  useEffect(() => {
    setPageHeader({
      title: t('invoices:title', 'Factures'),
      // Action pour le bouton mobile à gauche
      action: {
        label: t('navigation:topBar.new', 'Nouveau'),
        icon: <Receipt />,
        onClick: () => navigate('/invoices/new'),
        color: 'primary',
        variant: 'contained'
      },
      // Actions pour le desktop à droite
      actions: (
        <Stack direction="row" spacing={1.5} alignItems="center">
          {/* Importer une facture (scan/IA) puis personnaliser dans le formulaire */}
          <Button
            variant="outlined"
            color="primary"
            startIcon={<CloudUpload />}
            onClick={() => navigate('/ai-chat?action=scan&type=invoice')}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 600,
              px: { xs: 1.5, sm: 2.5 },
              display: { xs: 'none', sm: 'inline-flex' },
            }}
          >
            {t('invoices:buttons.import')}
          </Button>
          <Button
            variant="contained"
            color="primary"
            startIcon={<Receipt />}
            onClick={() => navigate('/invoices/new')}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 600,
              px: { xs: 1.5, sm: 3 },
              boxShadow: `0 8px 16px ${alpha(theme.palette.primary.main, 0.3)}`
            }}
          >
            {t('invoices:newInvoice')}
          </Button>
        </Stack>
      )
    });

    return () => setPageHeader({ title: '', actions: null });
  }, [t, navigate, theme.palette.primary.main, setPageHeader]);

  // Enregistrer la fonction de rapport dans la top nav bar
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('register-report-action', {
      detail: {
        onClick: handleGenerateReportClick,
        label: t('invoices:actions.generateReport', 'Rapport PDF'),
      }
    }));

    return () => {
      window.dispatchEvent(new CustomEvent('clear-report-action'));
    };
  }, [handleGenerateReportClick, t]);

  const handleConfigureReport = async () => {
    setReportConfigOpen(false);
    setGeneratingPdf(true);
    setReportDialogOpen(true);

    try {
      const pdfBlob = await generateInvoicesBulkReport({
        itemIds: reportFilters.selectedInvoices.length > 0 ? reportFilters.selectedInvoices : undefined,
        dateStart: reportFilters.dateStart || undefined,
        dateEnd: reportFilters.dateEnd || undefined,
        status: quickFilter || statusFilter || undefined,
      });
      setGeneratedPdfBlob(pdfBlob);
    } catch (error) {
      console.error('Error generating report:', error);
      enqueueSnackbar(t('invoices:messages.reportError', 'Erreur lors de la génération du rapport'), {
        variant: 'error',
      });
      setReportDialogOpen(false);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePdfAction = (action) => {
    if (!generatedPdfBlob) return;

    if (action === 'download') {
      downloadPDF(generatedPdfBlob, t('invoices:report.fileName', { timestamp: new Date().getTime() }));
      enqueueSnackbar(t('invoices:messages.pdfDownloadedSuccess', 'PDF téléchargé avec succès'), {
        variant: 'success',
      });
    } else if (action === 'preview') {
      openPDFInNewTab(generatedPdfBlob);
    } else if (action === 'print') {
      const pdfUrl = URL.createObjectURL(generatedPdfBlob);
      const printWindow = window.open(pdfUrl, '_blank');
      if (printWindow) {
        printWindow.onload = () => {
          printWindow.print();
          setTimeout(() => URL.revokeObjectURL(pdfUrl), 100);
        };
      }
      enqueueSnackbar(t('invoices:messages.printWindowOpened', 'Fenêtre d\'impression ouverte'), {
        variant: 'success',
      });
    }
    setReportDialogOpen(false);
  };

  const handleCloseDialog = () => {
    setReportDialogOpen(false);
    setGeneratedPdfBlob(null);
  };

  const filteredInvoices = invoices.filter(invoice => {
    const matchesSearch = !searchTerm ||
      invoice.invoice_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.client_name?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = !statusFilter || invoice.status === statusFilter;

    const matchesQuick = !quickFilter || (() => {
      if (quickFilter === 'paid') return invoice.status === 'paid';
      if (quickFilter === 'unpaid') return invoice.status === 'sent';
      if (quickFilter === 'overdue') return invoice.status === 'overdue';
      if (quickFilter === 'draft') return invoice.status === 'draft';
      return true;
    })();

    const matchesDate = !selectedDate || (() => {
      // Filtrer par date de facture (issue_date) ou date d'échéance (due_date)
      const invoiceDate = invoice.issue_date ? invoice.issue_date.split('T')[0] : null;
      const dueDate = invoice.due_date ? invoice.due_date.split('T')[0] : null;
      return invoiceDate === selectedDate || dueDate === selectedDate;
    })();

    return matchesSearch && matchesStatus && matchesQuick && matchesDate;
  });

  const getStatusColor = (status) => {
    const colors = {
      draft: 'default',
      sent: 'info',
      pending: 'warning',
      paid: 'success',
      overdue: 'error',
      cancelled: 'error'
    };
    return colors[status] || 'default';
  };

  const getStatusLabel = (status) => {
    const labels = {
      draft: t('invoices:status.draft'),
      sent: t('invoices:status.sent'),
      pending: t('invoices:status.pending'),
      paid: t('invoices:status.paid'),
      overdue: t('invoices:status.overdue'),
      cancelled: t('invoices:status.cancelled')
    };
    return labels[status] || status;
  };

  // Statistiques
  const totalInvoices = invoices.length;
  const paidInvoices = invoices.filter(i => i.status === 'paid').length;
  const unpaidInvoices = invoices.filter(i => i.status === 'sent').length;
  const overdueInvoices = invoices.filter(i => i.status === 'overdue').length;
  const draftInvoices = invoices.filter(i => i.status === 'draft').length;
  const totalAmount = invoices.reduce((sum, i) => sum + (parseFloat(i.total_amount) || 0), 0);

  const statusColorMap = { paid: '#10b981', sent: '#3b82f6', overdue: '#ef4444', draft: '#94a3b8', cancelled: '#94a3b8' };

  if (loading && invoices.length === 0) {
    return <LoadingState message={t('invoices:messages.loading', 'Chargement des factures...')} />;
  }

  if (error) {
    return (
      <ErrorState
        title={t('invoices:messages.loadingError', 'Erreur de chargement')}
        message={t('invoices:messages.loadingErrorDescription', 'Impossible de charger les factures. Veuillez réessayer.')}
        showHome={false}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <PullToRefresh onRefresh={handleRefresh}>
    <Box sx={{ maxWidth: 1400, mx: 'auto' }}>

      {/* KPI / Filtres rapides */}
      <NeumorphicKpis
        kpis={[
          { key: '', label: t('invoices:kpi.total'), value: formatCurrency(totalAmount), sub: t('invoices:kpi.invoiceCount', { count: totalInvoices }), color: '#2563eb' },
          { key: 'paid', label: t('invoices:kpi.paid'), value: paidInvoices, sub: t('invoices:kpi.paidSub'), color: '#10b981' },
          { key: 'unpaid', label: t('invoices:kpi.unpaid'), value: unpaidInvoices, sub: t('invoices:kpi.unpaidSub'), color: '#3b82f6' },
          { key: 'overdue', label: t('invoices:kpi.overdue'), value: overdueInvoices, sub: t('invoices:kpi.overdueSub'), color: '#ef4444' },
          { key: 'draft', label: t('invoices:kpi.drafts'), value: draftInvoices, sub: t('invoices:kpi.draftsSub'), color: '#94a3b8' },
        ]}
        activeKey={quickFilter}
        onSelect={handleQuickFilterClick}
      />

      {/* Recherche + filtre date */}
      <NeumorphicSearch
        value={searchTerm}
        onChange={setSearchTerm}
        placeholder={t('invoices:search.placeholderFull')}
        right={(
          <Box sx={{
            position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.75,
            minWidth: 44, minHeight: 44, px: { xs: selectedDate ? 1.25 : 0, sm: 1.5 }, borderRadius: 999, bgcolor: 'background.paper',
            boxShadow: (th) => selectedDate ? `inset 0 0 0 1.5px ${th.palette.primary.main}` : neuShadows.shadowInset(th),
          }}>
            <CalendarToday sx={{ fontSize: 17, color: selectedDate ? 'primary.main' : 'text.disabled' }} />
            <Box
              component="input"
              type="date"
              aria-label={t('invoices:filters.date', 'Date')}
              value={selectedDate || ''}
              onChange={(e) => setSelectedDate(e.target.value)}
              sx={{
                // Mobile : l'icône suffit (le champ invisible couvre la pastille) ; ordinateur : champ visible
                position: { xs: selectedDate ? 'static' : 'absolute', sm: 'static' },
                inset: 0, opacity: { xs: selectedDate ? 1 : 0, sm: 1 }, width: { xs: selectedDate ? 'auto' : '100%', sm: 'auto' },
                border: 'none', outline: 'none', bgcolor: 'transparent',
                fontSize: { xs: '16px', sm: '0.85rem' }, color: selectedDate ? 'text.primary' : 'text.disabled',
                fontFamily: 'inherit', cursor: 'pointer', colorScheme: theme.palette.mode,
              }}
            />
          </Box>
        )}
      />

      {(quickFilter || selectedDate) && (
        <Box sx={{ display: 'flex', gap: 1, mb: 1.25, flexWrap: 'wrap' }}>
          {quickFilter && (
            <Chip label={t('invoices:filters.chipStatus', { label: getStatusLabel(quickFilter === 'unpaid' ? 'sent' : quickFilter) })} onDelete={() => setQuickFilter('')} size="small" sx={{ fontWeight: 600 }} />
          )}
          {selectedDate && (
            <Chip label={t('invoices:filters.chipDate', { date: formatDate(selectedDate) })} onDelete={() => setSelectedDate('')} size="small" sx={{ fontWeight: 600 }} />
          )}
        </Box>
      )}

      {/* Grille de factures (cartes neumorphiques) */}
      {filteredInvoices.length === 0 ? (
        <EmptyState
          title={t('invoices:messages.noInvoices')}
          description={t('invoices:messages.noInvoicesDescription')}
          actionLabel={t('invoices:newInvoice')}
          onAction={() => navigate('/invoices/new')}
        />
      ) : (
        <Grid container spacing={{ xs: 0.75, sm: 1.5 }}>
          <AnimatePresence mode="popLayout">
            {filteredInvoices.map((invoice, index) => (
              <Grid item xs={12} sm={6} md={4} lg={3} key={invoice.id}>
                <NeumorphicCard
                  index={index}
                  accentColor={statusColorMap[invoice.status] || '#94a3b8'}
                  code={invoice.invoice_number}
                  status={{ label: getStatusLabel(invoice.status), color: statusColorMap[invoice.status] || '#94a3b8' }}
                  title={invoice.client_name || invoice.title || t('invoices:labels.invoiceFallback')}
                  subtitle={invoice.client_name && invoice.title ? invoice.title : null}
                  amount={formatCurrency(invoice.total_amount)}
                  badge={<OfflineBadge record={invoice} compact />}
                  footer={invoice.due_date ? t('invoices:labels.dueOn', { date: formatDate(invoice.due_date) }) : (invoice.issue_date ? formatDate(invoice.issue_date) : '')}
                  onClick={() => navigate(`/invoices/${invoice.id}`)}
                  actions={(
                    <>
                      <IconButton size="small" aria-label="PDF" onClick={async (e) => { e.stopPropagation(); try { const blob = await generateInvoicePDF(invoice); openSinglePDF(blob); } catch {} }}
                        sx={{ width: 30, height: 30, borderRadius: 2, color: 'text.disabled', '&:hover': { color: 'success.main', bgcolor: alpha('#10b981', 0.1) } }}>
                        <PictureAsPdf sx={{ fontSize: 16 }} />
                      </IconButton>
                      <IconButton size="small" aria-label={t('common:edit', 'Modifier')} onClick={(e) => { e.stopPropagation(); navigate(`/invoices/${invoice.id}/edit`); }}
                        sx={{ width: 30, height: 30, borderRadius: 2, color: 'text.disabled', '&:hover': { color: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.1) } }}>
                        <Edit sx={{ fontSize: 16 }} />
                      </IconButton>
                    </>
                  )}
                />
              </Grid>
            ))}
          </AnimatePresence>
        </Grid>
      )}


      {/* Configuration Dialog */}
      <Dialog open={reportConfigOpen} onClose={() => setReportConfigOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          <Box display="flex" alignItems="center" gap={1}>
            <PictureAsPdf color="error" />
            {t('invoices:report.title', 'Générer un Rapport de Factures')}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            {/* Période */}
            <Typography variant="subtitle2" gutterBottom fontWeight="bold">
               {t('invoices:report.period')}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: 'block' }}>
              {t('invoices:report.periodHelp')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
              <TextField
                label={t('invoices:report.dateStart')}
                type="date"
                value={reportFilters.dateStart}
                onChange={(e) => setReportFilters({ ...reportFilters, dateStart: e.target.value })}
                fullWidth
                size="small"
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: reportFilters.dateEnd || undefined }}
              />
              <TextField
                label={t('invoices:report.dateEnd')}
                type="date"
                value={reportFilters.dateEnd}
                onChange={(e) => setReportFilters({ ...reportFilters, dateEnd: e.target.value })}
                fullWidth
                size="small"
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: reportFilters.dateStart || undefined }}
              />
            </Stack>

            <Divider sx={{ my: 2 }} />

            {/* Sélection de factures */}
            <Box>
              <Typography variant="subtitle2" fontWeight="bold" gutterBottom>
                 {t('invoices:report.itemsToInclude')}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: 'block' }}>
                {reportFilters.selectedInvoices.length > 0
                  ? t('invoices:report.selectedCount', { count: reportFilters.selectedInvoices.length })
                  : t('invoices:report.allIncluded')}
              </Typography>

              <Box sx={{ maxHeight: 300, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1 }}>
                <FormControl component="fieldset" fullWidth>
                  <FormGroup>
                    {filteredInvoices.map((invoice) => (
                      <FormControlLabel
                        key={invoice.id}
                        control={
                          <Checkbox
                            checked={reportFilters.selectedInvoices.includes(invoice.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setReportFilters({
                                  ...reportFilters,
                                  selectedInvoices: [...reportFilters.selectedInvoices, invoice.id]
                                });
                              } else {
                                setReportFilters({
                                  ...reportFilters,
                                  selectedInvoices: reportFilters.selectedInvoices.filter(id => id !== invoice.id)
                                });
                              }
                            }}
                          />
                        }
                        label={
                          <Box>
                            <Typography variant="body2">{invoice.invoice_number}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {invoice.client_name || '-'} • {formatCurrency(invoice.total_amount)}
                            </Typography>
                          </Box>
                        }
                        sx={{ width: '100%', m: 0, py: 0.5 }}
                      />
                    ))}
                  </FormGroup>
                </FormControl>
              </Box>

              {filteredInvoices.length > 0 && (
                <Box sx={{ mt: 1, display: 'flex', gap: 1 }}>
                  <Button
                    size="small"
                    onClick={() => setReportFilters({ ...reportFilters, selectedInvoices: filteredInvoices.map(inv => inv.id) })}
                  >
                    {t('invoices:report.selectAll')}
                  </Button>
                  <Button
                    size="small"
                    onClick={() => setReportFilters({ ...reportFilters, selectedInvoices: [] })}
                  >
                    {t('invoices:report.deselectAll')}
                  </Button>
                </Box>
              )}
            </Box>

            <Alert severity="info" sx={{ mt: 2 }}>
              <Typography variant="caption">
                {reportFilters.selectedInvoices.length > 0
                  ? t('invoices:report.summarySelected', { count: reportFilters.selectedInvoices.length })
                  : t('invoices:report.summaryAll', { count: filteredInvoices.length })}
                {(reportFilters.dateStart || reportFilters.dateEnd) && t('invoices:report.forPeriod')}
                .
              </Typography>
            </Alert>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReportConfigOpen(false)}>
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleConfigureReport}
            variant="contained"
            color="success"
            startIcon={<PictureAsPdf />}
          >
            {t('invoices:report.generate')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* PDF Actions Dialog */}
      <Dialog open={reportDialogOpen} onClose={handleCloseDialog} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Box display="flex" alignItems="center" gap={1}>
            <PictureAsPdf color="error" />
            {t('invoices:dialogs.generatePdf', 'Générer un PDF du rapport')}
          </Box>
        </DialogTitle>
        <DialogContent>
          {generatingPdf ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', py: 2.5 }}>
              <CircularProgress size={60} sx={{ mb: 2 }} />
              <Typography variant="body1" color="text.secondary">
                {t('invoices:labels.generatingLabel', 'Génération du rapport en cours...')}
              </Typography>
            </Box>
          ) : generatedPdfBlob ? (
            <Box sx={{ py: 2 }}>
              <Alert severity="success" sx={{ mb: 2 }}>
                {t('invoices:messages.reportGenerated', 'Rapport généré avec succès ! Choisissez une action ci-dessous.')}
              </Alert>
              <Typography variant="body2" color="text.secondary">
                {t('invoices:messages.pdfGenerationHelpText', 'Vous pouvez prévisualiser, télécharger ou imprimer directement le rapport.')}
              </Typography>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog} disabled={generatingPdf}>
            {t('invoices:buttons.cancel', 'Annuler')}
          </Button>
          {generatedPdfBlob && (
            <>
              <Button
                onClick={() => handlePdfAction('preview')}
                variant="outlined"
                startIcon={<Description />}
              >
                {t('invoices:buttons.preview', 'Aperçu')}
              </Button>
              <Button
                onClick={() => handlePdfAction('print')}
                variant="outlined"
                color="secondary"
                startIcon={<Print />}
              >
                {t('invoices:buttons.print', 'Imprimer')}
              </Button>
              <Button
                onClick={() => handlePdfAction('download')}
                variant="contained"
                color="success"
                startIcon={<Download />}
              >
                {t('invoices:buttons.download', 'Télécharger')}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Box>
    </PullToRefresh>
  );
}

export default Invoices;
