import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  Tabs,
  Tab,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Search,
  FilterList,
  Receipt,
  Business,
  PersonOutline,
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
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { fetchInvoices } from '../../store/slices/invoicesSlice';
import { formatDate, formatTime } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import useCurrentUser from '../../hooks/useCurrentUser';
import { joursImpayee, getInvoiceStatusLabel, getInvoiceStatusColor } from '../../utils/formatters';
import AnniversairesDuJour from '../../components/crm/AnniversairesDuJour';
import EmptyState from '../../components/EmptyState';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import { generateInvoicesBulkReport, downloadPDF, openPDFInNewTab } from '../../services/pdfReportService';

// Reste dû d'une facture ; une facture à 0 FCFA (ex. dispensation gratuite) n'est pas « à encaisser ».
const resteDu = (i) => parseFloat(i.balance_due ?? i.total_amount) || 0;
const estAEncaisser = (i) => !['paid', 'cancelled', 'draft'].includes(i.status) && resteDu(i) > 0;

function Invoices() {
  const { t } = useTranslation(['invoices', 'common']);
  const { format: formatCurrency } = useCurrency();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // Redux state
  const { invoices, loading, error } = useSelector((state) => state.invoices);

  // Local UI state
  const [showFilters, setShowFilters] = useState(false);
  const [quickFilter, setQuickFilter] = useState('');

  const [searchParams, setSearchParams] = useSearchParams();

  const toLocalDateStr = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const parseLocalDate = (str) => { const [y, m, d] = str.split('-').map(Number); return new Date(y, m - 1, d); };
  const getTodayStr = () => toLocalDateStr(new Date());

  const { user: currentUser } = useCurrentUser();
  // Deux onglets : « À encaisser » (par défaut pour l'accueil et la caisse) et « Caisse du jour ».
  const vueParDefaut = ['receptionist', 'accountant'].includes(currentUser?.role) ? 'a-encaisser' : 'jour';
  const vue = searchParams.get('vue') || vueParDefaut;
  const searchTerm = searchParams.get('search') || '';
  const statusFilter = searchParams.get('status') || '';
  const startDate = searchParams.get('startDate') || getTodayStr();
  const endDate = searchParams.get('endDate') || getTodayStr();

  const updateParam = (key, value) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };
  const setDateRange = (start, end) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (start) next.set('startDate', start); else next.delete('startDate');
      if (end) next.set('endDate', end); else next.delete('endDate');
      return next;
    }, { replace: true });
  };
  const setSearchTerm = (v) => updateParam('search', v);
  const setStatusFilter = (v) => updateParam('status', v);
  const setStartDate = (v) => updateParam('startDate', v);
  const setEndDate = (v) => updateParam('endDate', v);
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
      downloadPDF(generatedPdfBlob, `rapport-factures-${new Date().getTime()}.pdf`);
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

    const matchesVue = vue !== 'a-encaisser' || estAEncaisser(invoice);

    const matchesQuick = !quickFilter || (() => {
      if (quickFilter === 'paid') return invoice.status === 'paid';
      if (quickFilter === 'cancelled') return invoice.status === 'cancelled';
      if (quickFilter === 'unpaid') return invoice.status !== 'paid' && invoice.status !== 'cancelled';
      return true;
    })();

    const matchesDate = (() => {
      // Les factures impayées peuvent dater de n'importe quel jour : la liste les
      // affiche toutes, indépendamment de la plage de date sélectionnée (qui ne
      // sert plus qu'aux statistiques du jour dans ce mode).
      if (quickFilter === 'unpaid' || vue === 'a-encaisser') return true;
      const createdAt = invoice.created_at ? invoice.created_at.split('T')[0] : null;
      if (!createdAt) return true;
      if (startDate && createdAt < startDate) return false;
      if (endDate && createdAt > endDate) return false;
      return true;
    })();

    return matchesSearch && matchesStatus && matchesQuick && matchesDate && matchesVue;
  }).sort((a, b) => (vue === 'a-encaisser'
    // À encaisser : les plus anciennes d'abord (ce sont elles qu'il faut relancer)
    ? (a.created_at || '').localeCompare(b.created_at || '')
    : 0));

  const getStatusColor = (status, invoice) => (invoice && status !== 'paid' && status !== 'cancelled' && resteDu(invoice) <= 0 ? 'default' : getInvoiceStatusColor(status));
  // Facture patient au comptant : pas d'échéance à 30 jours, on compte depuis quand elle est impayée.
  const getStatusLabel = (status, invoice) => {
    if (invoice && ['sent', 'overdue', 'partially_paid'].includes(status) && resteDu(invoice) <= 0) return 'Rien à encaisser';
    if (invoice && (status === 'sent' || status === 'overdue' || status === 'partially_paid')) {
      const j = joursImpayee(invoice);
      const base = status === 'partially_paid' || (invoice.payments || []).some((p) => p.status === 'success') ? 'Acompte versé' : 'Impayée';
      return j > 0 ? `${base} depuis ${j} j` : `${base} aujourd'hui`;
    }
    return getInvoiceStatusLabel(status);
  };

  // Statistiques
  const totalInvoices = invoices.length;
  const totalAmount = invoices.reduce((sum, i) => sum + (parseFloat(i.total_amount) || 0), 0);

  // Montants réellement encaissés, rattachés au JOUR OÙ L'ARGENT A ÉTÉ REÇU
  // (payment_date d'un Payment), pas au jour de création de la facture — une
  // facture créée un jour peut être encaissée (en partie ou en totalité) un
  // autre jour. On combine deux sources :
  // - les paiements explicites (Payment), datés de leur payment_date ;
  // - les anciennes factures payées directement à la création (jamais passées
  //   par un encaissement explicite, donc sans ligne Payment) : leur montant
  //   total compte comme encaissé le jour de création de la facture.
  const allCollections = invoices.flatMap(inv => {
    // Paiements exceptionnels (régularisations rétroactives) : on les exclut
    // volontairement des totaux du jour, tout en les laissant visibles sur la facture.
    const realPayments = (inv.payments || []).filter(p => p.status === 'success' && !p.exclude_from_cash_stats);
    if (realPayments.length > 0) {
      return realPayments.map(p => ({
        amount: parseFloat(p.amount) || 0,
        date: p.payment_date,
        method: p.payment_method,
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
      }));
    }
    if (inv.status === 'paid') {
      return [{
        amount: parseFloat(inv.total_amount) || 0,
        date: inv.created_at ? inv.created_at.split('T')[0] : null,
        method: inv.payment_method,
        invoiceId: inv.id,
        invoiceNumber: inv.invoice_number,
      }];
    }
    return [];
  });

  const collectionsInRange = allCollections.filter(c => {
    if (!c.date) return true;
    if (startDate && c.date < startDate) return false;
    if (endDate && c.date > endDate) return false;
    return true;
  });

  const cashAmount = collectionsInRange
    .filter(c => c.method === 'cash' || !c.method)
    .reduce((sum, c) => sum + c.amount, 0);
  const mobileAmount = collectionsInRange
    .filter(c => c.method === 'mobile_money')
    .reduce((sum, c) => sum + c.amount, 0);
  const filteredPaidTotal = collectionsInRange
    .reduce((sum, c) => sum + c.amount, 0);

  // Factures non soldées (impayées ou partiellement payées), toutes périodes confondues
  const unpaidInvoices = invoices.filter(estAEncaisser);
  const unpaidCount = unpaidInvoices.length;
  const unpaidTotal = unpaidInvoices.reduce(
    (sum, i) => sum + (parseFloat(i.balance_due ?? i.total_amount) || 0), 0
  );

  const InvoiceCard = ({ invoice, index }) => {
    const statusColor = invoice.status === 'paid' ? '#10b981'
      : invoice.status === 'sent' ? '#2563eb'
      : invoice.status === 'overdue' ? '#ef4444'
      : invoice.status === 'cancelled' ? '#9ca3af'
      : '#f59e0b';

    // ── VUE MOBILE : ligne compacte ──────────────────────────────────────────
    if (isMobile) {
      return (
        <motion.div initial={false}>
          <Box
            onClick={() => navigate(`/invoices/${invoice.id}`)}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: 1.5,
              py: 1.25,
              borderRadius: 1.5,
              mb: 1,
              cursor: 'pointer',
              bgcolor: 'background.paper',
              border: '1px solid', borderColor: 'divider',
              borderLeft: `4px solid ${statusColor}`,
              transition: 'all 0.2s',
              '&:active': { transform: 'scale(0.98)', opacity: 0.9 },
            }}
          >
            {/* Colonne gauche : N° + date */}
            <Box sx={{ minWidth: 0, flex: '0 0 auto', width: 115 }}>
              <Typography variant="caption" fontWeight={700} color="primary.main" sx={{ fontSize: '0.72rem', display: 'block', lineHeight: 1.2 }}>
                {invoice.invoice_number}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                {formatDate(invoice.created_at)} à {formatTime(invoice.created_at)}
              </Typography>
            </Box>

            {/* Colonne centre : client + titre */}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {invoice.client_name && (
                <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {invoice.client_name}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                {invoice.title}
              </Typography>
              <Chip
                // Carte étroite : « Impayée · 55 j » (sinon le nombre de jours est coupé)
                label={getStatusLabel(invoice.status, invoice).replace(' depuis ', ' · ')}
                size="small"
                color={getStatusColor(invoice.status, invoice)}
                sx={{ fontSize: '0.6rem', height: 16, mt: 0.3, '& .MuiChip-label': { px: 0.75 } }}
              />
            </Box>

            {/* Colonne droite : montant */}
            <Box sx={{ flex: '0 0 auto', textAlign: 'right' }}>
              <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                {formatCurrency(invoice.total_amount)}
              </Typography>
              {invoice.payment_method === 'mobile_money' && (
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.62rem' }}>Mobile</Typography>
              )}
              {(!invoice.payment_method || invoice.payment_method === 'cash') && invoice.status === 'paid' && (
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.62rem' }}>Espèces</Typography>
              )}
            </Box>
          </Box>
        </motion.div>
      );
    }

    // ── VUE DESKTOP : card existante ─────────────────────────────────────────
    return (
      <motion.div initial={false} style={{ height: '100%' }}>
        <Card
          onClick={() => navigate(`/invoices/${invoice.id}`)}
          sx={{ cursor: 'pointer', height: '100%', borderLeft: `3px solid ${statusColor}`, '&:hover': { borderColor: 'primary.main' } }}
        >
          <CardContent sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', gap: 1.5, mb: 1.5 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5, color: 'primary.main', fontSize: '0.95rem' }}>
                  {invoice.invoice_number}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                  {invoice.title}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 600, fontSize: '1.25rem' }}>
                {formatCurrency(invoice.total_amount)}
              </Typography>
            </Box>

            <Stack spacing={0.75}>
              {invoice.client_name && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <PersonOutline sx={{ fontSize: 16, color: 'text.secondary' }} />
                  <Typography variant="body2" sx={{ fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {invoice.client_name}
                  </Typography>
                </Box>
              )}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <Schedule sx={{ fontSize: 16, color: 'text.secondary' }} />
                <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>{formatDate(invoice.created_at)} à {formatTime(invoice.created_at)}</Typography>
              </Box>
            </Stack>

            <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Chip label={getStatusLabel(invoice.status, invoice)} size="small" color={getStatusColor(invoice.status, invoice)} sx={{ fontSize: '0.7rem', height: 20 }} />
            </Box>
          </CardContent>
        </Card>
      </motion.div>
    );
  };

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
    <Box sx={{ p: isMobile ? 2 : 3 }}>
      {/* Rappel : anniversaires du jour à souhaiter (Suivi patients) */}
      <AnniversairesDuJour />

      {/* Onglets : ce qu'il reste à encaisser / la caisse du jour */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        <Tabs value={vue} onChange={(_, v) => updateParam('vue', v)} variant={isMobile ? 'fullWidth' : 'standard'}
          sx={{ minHeight: 40, '& .MuiTab-root': { minHeight: 40, textTransform: 'none', fontWeight: 600 } }}>
          <Tab value="a-encaisser" label={`À encaisser (${unpaidCount})`} />
          <Tab value="jour" label="Caisse du jour" />
        </Tabs>
      </Box>

      {vue === 'a-encaisser' ? (
        <Card sx={{ mb: 2 }}>
          <CardContent sx={{ p: isMobile ? 1.5 : 2, '&:last-child': { pb: isMobile ? 1.5 : 2 } }}>
            <Typography variant="body2" color="text.secondary">Reste à encaisser</Typography>
            <Typography sx={{ fontSize: '1.375rem', fontWeight: 600 }}>{formatCurrency(unpaidTotal)}</Typography>
            <Typography variant="caption" color="text.secondary">
              {unpaidCount} facture{unpaidCount > 1 ? 's' : ''} non soldée{unpaidCount > 1 ? 's' : ''}, toutes dates confondues, de la plus ancienne à la plus récente.
            </Typography>
          </CardContent>
        </Card>
      ) : (
      <Box sx={{ mb: 3 }}>
        <Grid container spacing={isMobile ? 1.5 : 2}>
          {/* Caisse du jour */}
          <Grid item xs={12} md={8}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: isMobile ? 1.5 : 2 }}>
                <Typography component="h3" sx={{ fontSize: '0.9375rem', fontWeight: 600, mb: 1.5 }}>
                  Caisse {startDate === endDate ? 'du jour' : 'de la période'}
                </Typography>
                <Grid container spacing={1.5}>
                  {[
                    ['Espèces', cashAmount],
                    ['Mobile Money', mobileAmount],
                    ['Total encaissé', filteredPaidTotal],
                  ].map(([libelle, montant]) => (
                    <Grid item xs={12} sm={4} key={libelle}>
                      <Box sx={{ p: 1.5, borderRadius: 1, border: '1px solid', borderColor: 'divider' }}>
                        <Typography variant="body2" color="text.secondary">{libelle}</Typography>
                        <Typography sx={{ fontSize: '1.25rem', fontWeight: 600, mt: 0.25 }}>{formatCurrency(montant)}</Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </CardContent>
            </Card>
          </Grid>

          {/* Nombre de factures et navigation par jour */}
          <Grid item xs={12} md={4}>
            <Card sx={{ height: '100%' }}>
              <CardContent sx={{ p: isMobile ? 1.5 : 2, textAlign: 'center' }}>
                <Typography sx={{ fontSize: '1.375rem', fontWeight: 600 }}>{filteredInvoices.length}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {startDate === endDate ? 'Factures émises ce jour' : 'Factures émises sur la période'}
                </Typography>
                <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 1.5 }}>
                  <Button size="small" variant="outlined" onClick={() => {
                    const d = parseLocalDate(startDate); d.setDate(d.getDate() - 1);
                    const s2 = toLocalDateStr(d); setDateRange(s2, s2);
                  }} sx={{ minWidth: 'auto', px: 1, textTransform: 'none' }}>‹ Préc.</Button>
                  <Button size="small"
                    variant={startDate === getTodayStr() && endDate === getTodayStr() ? 'contained' : 'outlined'}
                    onClick={() => { const td = getTodayStr(); setDateRange(td, td); }}
                    sx={{ minWidth: 'auto', px: 1.5, textTransform: 'none' }}>Aujourd'hui</Button>
                  <Button size="small" variant="outlined" onClick={() => {
                    const d = parseLocalDate(endDate); d.setDate(d.getDate() + 1);
                    const s2 = toLocalDateStr(d); setDateRange(s2, s2);
                  }} sx={{ minWidth: 'auto', px: 1, textTransform: 'none' }}>Suiv. ›</Button>
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  {startDate === endDate ? formatDate(startDate) : `${formatDate(startDate)} → ${formatDate(endDate)}`}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Encaissements de la période (avec lien vers chaque facture) */}
        {collectionsInRange.length > 0 && (
          <Card sx={{ mt: 2 }}>
            <CardContent sx={{ p: isMobile ? 1.5 : 2 }}>
              <Typography component="h3" sx={{ fontSize: '0.9375rem', fontWeight: 600, mb: 1 }}>
                Encaissements {startDate === endDate ? 'du jour' : 'de la période'} ({collectionsInRange.length})
              </Typography>
              <Stack spacing={0.25}>
                {collectionsInRange
                  .slice()
                  .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
                  .map((c, idx) => (
                    <Box
                      key={idx}
                      onClick={() => c.invoiceId && navigate(`/invoices/${c.invoiceId}`)}
                      sx={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1,
                        px: 1, py: 0.75, borderRadius: 1, cursor: c.invoiceId ? 'pointer' : 'default',
                        '&:hover': c.invoiceId ? { bgcolor: 'action.hover' } : {},
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="body2" fontWeight={600}>{c.invoiceNumber || '—'}</Typography>
                        {startDate !== endDate && (
                          <Typography variant="caption" color="text.secondary">{formatDate(c.date)}</Typography>
                        )}
                        <Chip
                          label={c.method === 'mobile_money' ? 'Mobile Money' : c.method === 'cash' || !c.method ? 'Espèces' : c.method}
                          size="small" variant="outlined"
                        />
                      </Stack>
                      <Typography variant="body2" fontWeight={600}>{formatCurrency(c.amount)}</Typography>
                    </Box>
                  ))}
              </Stack>
            </CardContent>
          </Card>
        )}
        {filteredInvoices.length > 0 && (
          <Typography component="h3" sx={{ fontSize: '0.9375rem', fontWeight: 600, mt: 3 }}>
            Factures émises {startDate === endDate ? 'ce jour' : 'sur la période'}
          </Typography>
        )}
      </Box>
      )}

      {/* Recherche et filtres */}
      <Card sx={{ mb: 2 }}>
        <CardContent sx={{ p: isMobile ? 1.5 : 2 }}>
          <Stack spacing={2}>
            <Box sx={{
              display: 'flex',
              gap: 1,
              flexWrap: 'wrap',
              alignItems: 'stretch',
            }}>
              <TextField
                id="manual-input-search-invoices"
                size="small"
                placeholder={t('invoices:search.placeholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  flex: '1 1 auto',
                  minWidth: isMobile ? 'calc(100% - 140px)' : '200px',
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2,
                    transition: 'all 0.3s ease',
                    '&:hover': {
                      boxShadow: theme => alpha(theme.palette.primary.main, 0.1) + ' 0px 0px 0px 2px',
                    },
                    '&.Mui-focused': {
                      boxShadow: theme => alpha(theme.palette.primary.main, 0.2) + ' 0px 0px 0px 3px',
                    }
                  }
                }}
              />
              <IconButton
                onClick={() => setShowFilters(!showFilters)}
                sx={{
                  bgcolor: showFilters ? 'primary.main' : 'transparent',
                  color: showFilters ? 'white' : 'inherit',
                  borderRadius: 2,
                  minWidth: 40,
                  height: 40,
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  boxShadow: showFilters
                    ? theme => `0 4px 12px ${alpha(theme.palette.primary.main, 0.4)}`
                    : 'none',
                  '&:hover': {
                    bgcolor: showFilters ? 'primary.dark' : 'action.hover',
                    transform: 'scale(1.05)',
                  },
                  '&:active': {
                    transform: 'scale(0.95)',
                  }
                }}
              >
                <FilterList />
              </IconButton>
            </Box>

            {showFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
              >
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControl fullWidth size="small">
                      <InputLabel>{t('invoices:filters.statusLabel')}</InputLabel>
                      <Select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        label={t('invoices:filters.statusLabel')}
                        sx={{
                          borderRadius: 2,
                          transition: 'all 0.3s ease',
                          '&:hover': {
                            boxShadow: theme => alpha(theme.palette.primary.main, 0.1) + ' 0px 0px 0px 2px',
                          },
                        }}
                      >
                        <MenuItem value="">{t('invoices:filters.all')}</MenuItem>
                        <MenuItem value="draft">{t('invoices:status.draft')}</MenuItem>
                        <MenuItem value="sent">{t('invoices:status.sent')}</MenuItem>
                        <MenuItem value="paid">{t('invoices:status.paid')}</MenuItem>
                        <MenuItem value="overdue">{t('invoices:status.overdue')}</MenuItem>
                        <MenuItem value="cancelled">{t('invoices:status.cancelled')}</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <TextField
                        size="small"
                        type="date"
                        label="Du"
                        value={startDate}
                        onChange={(e) => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value); }}
                        InputLabelProps={{ shrink: true }}
                        sx={{ width: 150 }}
                      />
                      <TextField
                        size="small"
                        type="date"
                        label="Au"
                        value={endDate}
                        onChange={(e) => { setEndDate(e.target.value); if (e.target.value < startDate) setStartDate(e.target.value); }}
                        InputLabelProps={{ shrink: true }}
                        sx={{ width: 150 }}
                      />
                      <Button size="small" variant="outlined" onClick={() => {
                        const d = new Date(); const wd = d.getDay();
                        const mon = new Date(d); mon.setDate(d.getDate() - (wd === 0 ? 6 : wd - 1));
                        const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
                        setDateRange(toLocalDateStr(mon), toLocalDateStr(sun));
                      }} sx={{ fontSize: '0.7rem', textTransform: 'none' }}>Cette semaine</Button>
                    </Box>
                  </Grid>
                </Grid>
              </motion.div>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Invoices Grid */}
      {filteredInvoices.length === 0 ? (
        <EmptyState
          title={t('invoices:messages.noInvoices')}
          description={t('invoices:messages.noInvoicesDescription')}
          actionLabel={t('invoices:newInvoice')}
          onAction={() => navigate('/invoices/new')}
        />
      ) : isMobile ? (
        /* Mobile : liste compacte sans grid */
        <Box sx={{ mt: 1 }}>
            {filteredInvoices.map((invoice, index) => (
              <InvoiceCard key={invoice.id} invoice={invoice} index={index} />
            ))}
        </Box>
      ) : (
        /* Desktop : grille de cards */
        <Grid container spacing={3}>
            {filteredInvoices.map((invoice, index) => (
              <Grid item xs={12} sm={6} md={4} lg={3} key={invoice.id}>
                <InvoiceCard invoice={invoice} index={index} />
              </Grid>
            ))}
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
              📅 Période (optionnel)
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: 'block' }}>
              Filtrer par période - laisser vide pour tout inclure
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
              <TextField
                label="Date de début"
                type="date"
                value={reportFilters.dateStart}
                onChange={(e) => setReportFilters({ ...reportFilters, dateStart: e.target.value })}
                fullWidth
                size="small"
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: reportFilters.dateEnd || undefined }}
              />
              <TextField
                label="Date de fin"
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
                📋 Factures à inclure
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: 'block' }}>
                {reportFilters.selectedInvoices.length > 0
                  ? `${reportFilters.selectedInvoices.length} facture(s) sélectionnée(s)`
                  : 'Toutes les factures filtrées seront incluses'}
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
                    Tout sélectionner
                  </Button>
                  <Button
                    size="small"
                    onClick={() => setReportFilters({ ...reportFilters, selectedInvoices: [] })}
                  >
                    Tout désélectionner
                  </Button>
                </Box>
              )}
            </Box>

            <Alert severity="info" sx={{ mt: 2 }}>
              <Typography variant="caption">
                {reportFilters.selectedInvoices.length > 0
                  ? `Un rapport sera généré avec ${reportFilters.selectedInvoices.length} facture(s) sélectionnée(s)`
                  : `Un rapport sera généré avec toutes les factures (${filteredInvoices.length})`}
                {(reportFilters.dateStart || reportFilters.dateEnd) && ' pour la période spécifiée'}
                .
              </Typography>
            </Alert>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReportConfigOpen(false)}>
            Annuler
          </Button>
          <Button
            onClick={handleConfigureReport}
            variant="contained"
            color="success"
            startIcon={<PictureAsPdf />}
          >
            Générer le Rapport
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
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', py: 4 }}>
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
  );
}

export default Invoices;
