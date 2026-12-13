import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  IconButton,
  Chip,
  Avatar,
  Divider,
  Grid,
  Stack,
  Rating,
  CircularProgress,
  Alert,
  Tabs,
  Tab,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  useMediaQuery,
  useTheme,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  ArrowBack,
  Edit,
  Delete,
  Person,
  Email,
  Phone,
  LocationOn,
  Business,
  Star,
  AttachMoney,
  ShoppingCart,
  Inventory,
  CalendarToday,
  TrendingUp,
  Info,
  CheckCircle,
  Block,
  Assessment,
  Add,
  ReceiptLong,
  Inventory2,
  PictureAsPdf,
  Receipt,
  Print,
  Download,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import { suppliersAPI } from '../../services/api';
import { offlineData } from '../../services/offline/entities';
import { isOffline } from '../../services/offline';
import useOnline from '../../hooks/useOnline';
import OfflineBadge from '../../components/mobile/OfflineBadge';
import reportsAPI from '../../services/reportsAPI';
import { getStatusColor, getStatusLabel, formatDate, parseRating } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import { useHeader } from '../../contexts/HeaderContext';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import { generateSupplierReportPDF, downloadPDF, openPDFInNewTab } from '../../services/pdfReportService';
import usePdfViewer from '../../hooks/usePdfViewer';
import PdfViewerDialog from '../../components/pdf/PdfViewerDialog';
import { isNativePlatform } from '../../utils/platform';
import useSwipeTabs from '../../hooks/useSwipeTabs';

const IS_NATIVE = isNativePlatform();
import { NeumorphicPanel, neuShadows } from '../../components/neumorphic/NeumorphicList';
import { printPdfBlob } from '../../services/pdfPrint';

function SupplierDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useTranslation(['suppliers', 'common', 'offline']);
  const online = useOnline();
  const { format: formatCurrency } = useCurrency();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [supplier, setSupplier] = useState(null);
  const [statistics, setStatistics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0);
  const pdfViewer = usePdfViewer();
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatedPdfBlob, setGeneratedPdfBlob] = useState(null);

  const { setHeaderConfig } = useHeader();

  useEffect(() => {
    setStatistics(null);
    fetchSupplier();
    fetchStatistics();
  }, [id]);

  // Statistiques : chargees au retour du reseau si elles manquent
  useEffect(() => {
    if (online && supplier && !statistics) fetchStatistics();
  }, [online]);

  // Global Header Integration
  useEffect(() => {
    if (isMobile && supplier) {
      setHeaderConfig({
        title: supplier.name,
        showBackButton: true,
        onBack: () => navigate('/suppliers'),
        rightActions: [
          {
            icon: <PictureAsPdf />,
            onClick: () => setPdfDialogOpen(true),
            label: t('suppliers:actions.downloadPdf')
          },
          {
            icon: <Edit />,
            onClick: () => navigate(`/suppliers/${id}/edit`),
            label: t('suppliers:actions.edit')
          },
          {
            icon: <Delete />,
            onClick: handleDelete,
            label: t('suppliers:actions.delete'),
            color: 'error'
          }
        ]
      });
    }

    return () => {
      if (isMobile) {
        setHeaderConfig(null);
      }
    };
  }, [isMobile, supplier, id, t]);

  const fetchSupplier = async () => {
    setLoading(true);
    try {
      const response = await offlineData.suppliers.get(id);
      setSupplier(response.data);
    } catch (error) {
      enqueueSnackbar(t('suppliers:messages.loadingError'), { variant: 'error' });
      navigate('/suppliers');
    } finally {
      setLoading(false);
    }
  };

  const fetchStatistics = async () => {
    // Hors ligne : pas d'appel (statistiques calculees par le serveur)
    if (isOffline()) return;
    try {
      const response = await suppliersAPI.getStatistics(id);
      setStatistics(response.data);
    } catch (error) {
      console.error('Error loading supplier statistics:', error);
    }
  };

  const handleDelete = async () => {
    if (window.confirm(t('suppliers:messages.deleteConfirmation', { name: supplier.name }))) {
      try {
        const wasOffline = isOffline();
        await offlineData.suppliers.delete(id);
        if (wasOffline) {
          enqueueSnackbar(t('offline:deletedOffline'), { variant: 'info' });
        } else {
          enqueueSnackbar(t('suppliers:messages.supplierDeleted'), { variant: 'success' });
        }
        navigate('/suppliers');
      } catch (error) {
        enqueueSnackbar(t('suppliers:messages.deleteError'), { variant: 'error' });
      }
    }
  };

  const handleGenerateReport = async (format = 'pdf') => {
    try {
      enqueueSnackbar(t('suppliers:messages.reportGenerating', { format: format.toUpperCase() }), { variant: 'info' });

      const response = await reportsAPI.generateSupplierReport(id, format);
      const report = response.data;

      if (report.status === 'completed') {
        enqueueSnackbar(t('suppliers:messages.reportGenerated'), { variant: 'success' });

        // Télécharger automatiquement
        const downloadResponse = await reportsAPI.download(report.id);
        const url = window.URL.createObjectURL(new Blob([downloadResponse.data]));
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', report.file_name || `rapport_${id}.${format}`);
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        enqueueSnackbar(t('suppliers:messages.reportInProgress'), { variant: 'info' });
      }
    } catch (error) {
      console.error('Error generating report:', error);
      enqueueSnackbar(t('suppliers:messages.reportError'), { variant: 'error' });
    }
  };

  // Générer automatiquement le PDF quand le dialogue s'ouvre
  useEffect(() => {
    if (pdfDialogOpen && supplier && !generatedPdfBlob && !generatingPdf) {
      const generatePDF = async () => {
        setGeneratingPdf(true);
        try {
          const pdfBlob = await generateSupplierReportPDF(supplier);
          setGeneratedPdfBlob(pdfBlob);
        } catch (error) {
          console.error('Error generating PDF:', error);
          enqueueSnackbar(t('suppliers:messages.pdfError', 'Erreur lors de la génération du PDF'), { variant: 'error' });
          setPdfDialogOpen(false);
        } finally {
          setGeneratingPdf(false);
        }
      };
      generatePDF();
    }
  }, [pdfDialogOpen, supplier, generatedPdfBlob, generatingPdf]);

  const handlePdfAction = async (action) => {
    if (!generatedPdfBlob) return;
    const fname = t('suppliers:report.supplierFileName', { name: supplier.name });

    if (action === 'download') {
      await pdfViewer.download(generatedPdfBlob, fname);
      enqueueSnackbar(t('suppliers:messages.reportPdfDownloaded'), { variant: 'success' });
    } else if (action === 'preview') {
      pdfViewer.preview(generatedPdfBlob, fname, t('suppliers:report.supplierViewerTitle', { name: supplier.name }));
      return;
    } else if (action === 'print') {
      if (IS_NATIVE) {
        pdfViewer.preview(generatedPdfBlob, fname, t('suppliers:report.supplierViewerTitle', { name: supplier.name }));
        return;
      }
      // Impression sans popup (cadre cache sur ordinateur, visionneuse sur mobile)
      printPdfBlob(generatedPdfBlob);
    }
    setPdfDialogOpen(false);
    setGeneratedPdfBlob(null);
  };

  const handleClosePdfDialog = () => {
    setPdfDialogOpen(false);
    setGeneratedPdfBlob(null);
  };

  // Onglets (icône seule sur mobile, icône + label desktop)
  const SUPPLIER_TABS = [
    { icon: Info, label: t('suppliers:tabs.info') },
    { icon: ShoppingCart, label: t('suppliers:tabs.orders') },
    { icon: Inventory, label: t('suppliers:tabs.products') },
  ];

  // Swipe entre onglets (mobile). AVANT tout return conditionnel (regle des hooks).
  const swipeHandlers = useSwipeTabs(activeTab, SUPPLIER_TABS.length, setActiveTab, IS_NATIVE);

  if (loading) {
    return <LoadingState message={t('suppliers:messages.loading', 'Chargement du fournisseur...')} />;
  }

  if (!supplier) {
    return (
      <ErrorState
        title={t('suppliers:messages.supplierNotFound', 'Fournisseur non trouvé')}
        message={t('suppliers:messages.supplierNotFoundDescription', 'Le fournisseur que vous recherchez n\'existe pas ou a été supprimé.')}
        showHome={false}
        onRetry={() => navigate('/suppliers')}
      />
    );
  }

  return (
    <Box sx={{
      p: 0,
      bgcolor: 'background.default'
    }}>
      {/* Header - Simple back button on desktop */}
      <Box sx={{ mb: isMobile ? 1 : 2, display: { xs: 'none', md: 'block' } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <IconButton onClick={() => navigate('/suppliers')} size="medium">
            <ArrowBack />
          </IconButton>
          <Typography variant="h4" fontWeight="bold">
            {supplier.name}
          </Typography>
          <OfflineBadge record={supplier} />
        </Box>
      </Box>


      {/* Quick Actions - More compact */}
      <Box sx={{ mb: 2, px: isMobile ? 2 : 0 }}>
        <Stack direction={isMobile ? "column" : "row"} spacing={1}>
          <Button
            fullWidth
            variant="contained"
            size="small"
            startIcon={<Add />}
            onClick={() => navigate(`/purchase-orders/new?supplier=${id}`)}
            sx={{
              borderRadius: 1,
              textTransform: 'none',
              fontWeight: 600,
              py: 1,
              bgcolor: 'primary.main',
              boxShadow: 'none',
              '&:hover': { bgcolor: 'primary.dark', boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)' }
            }}
          >
            {t('suppliers:actions.newPurchaseOrder')}
          </Button>
          <Button
            fullWidth
            variant="contained"
            size="small"
            startIcon={<Inventory2 />}
            onClick={() => navigate(`/products/new?supplier=${id}`)}
            sx={{
              borderRadius: 1,
              textTransform: 'none',
              fontWeight: 600,
              py: 1,
              bgcolor: 'success.main',
              boxShadow: 'none',
              '&:hover': { bgcolor: 'success.dark', boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)' }
            }}
          >
            {t('suppliers:actions.addProducts')}
          </Button>
          {!isMobile && (
            <Tooltip title={online ? '' : t('offline:unavailable')}>
            <Box component="span" sx={{ display: 'flex', flex: 1 }}>
            <Button
              fullWidth
              variant="contained"
              size="small"
              startIcon={<Assessment />}
              disabled={!online}
              onClick={() => handleGenerateReport('pdf')}
              sx={{
                borderRadius: 1,
                textTransform: 'none',
                fontWeight: 600,
                py: 1,
                bgcolor: 'warning.main',
                color: 'white',
                boxShadow: 'none',
                '&:hover': { bgcolor: 'warning.dark', boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)' }
              }}
            >
              {t('suppliers:actions.generateReport')}
            </Button>
            </Box>
            </Tooltip>
          )}
        </Stack>
      </Box>

      {/* Onglets segmentés neumorphiques (icônes seules sur mobile) */}
      <Box sx={{ px: isMobile ? 2 : 0, mb: isMobile ? 1.5 : 3 }}>
        <Box
          sx={{
            display: 'flex',
            gap: isMobile ? 0.5 : 1,
            p: isMobile ? 0.5 : 0.75,
            borderRadius: 1.5,
            boxShadow: th => neuShadows.shadowInset(th),
            bgcolor: 'background.default',
            overflowX: 'auto',
            '&::-webkit-scrollbar': { display: 'none' },
            scrollbarWidth: 'none',
          }}
        >
          {SUPPLIER_TABS.map((tab, idx) => {
            const TabIcon = tab.icon;
            const selected = activeTab === idx;
            return (
              <Tooltip key={idx} title={isMobile ? tab.label : ''} arrow disableHoverListener={!isMobile}>
                <Box
                  component="button"
                  type="button"
                  onClick={() => setActiveTab(idx)}
                  aria-label={tab.label}
                  aria-selected={selected}
                  sx={{
                    flex: isMobile ? '0 0 auto' : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: isMobile ? 0 : 0.75,
                    minWidth: isMobile ? 44 : 0,
                    px: isMobile ? 0 : 2,
                    py: isMobile ? 1 : 1.1,
                    border: 'none',
                    cursor: 'pointer',
                    borderRadius: 1.5,
                    fontFamily: 'inherit',
                    fontSize: '0.82rem',
                    fontWeight: selected ? 700 : 500,
                    whiteSpace: 'nowrap',
                    color: selected ? 'primary.main' : 'text.secondary',
                    bgcolor: selected ? 'background.paper' : 'transparent',
                    boxShadow: selected ? (th => neuShadows.shadowRaisedSm(th)) : 'none',
                    transition: 'all 0.2s ease',
                    '&:hover': { color: selected ? 'primary.main' : 'text.primary' },
                  }}
                >
                  <TabIcon sx={{ fontSize: isMobile ? 20 : 18, color: selected ? 'primary.main' : 'inherit' }} />
                  {!isMobile && tab.label}
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      </Box>

      {/* Zone de contenu des onglets : swipe horizontal sur mobile */}
      <Box {...swipeHandlers}>

      {/* Tab: Informations */}
      {activeTab === 0 && (
        <Box sx={{ px: isMobile ? 2 : 0 }}>
          <Grid container spacing={isMobile ? 1.5 : 2.5}>
            {/* Colonne principale */}
            <Grid item xs={12} md={8}>
              {/* Hero fournisseur */}
              <NeumorphicPanel accent="primary.main" sx={{ mb: isMobile ? 1.5 : 2.5, p: { xs: 2, sm: 2.5 } }}>
                <Box sx={{ display: 'flex', gap: 2 }}>
                  <Avatar sx={{ width: { xs: 60, sm: 84 }, height: { xs: 60, sm: 84 }, bgcolor: 'primary.main', borderRadius: 1.5, fontSize: { xs: '1.6rem', sm: '2.2rem' }, fontWeight: 800, flexShrink: 0 }}>
                    {supplier.name?.charAt(0)?.toUpperCase() || '?'}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.05rem', sm: '1.4rem' }, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {supplier.name}
                        </Typography>
                        <Box sx={{ display: { xs: 'flex', md: 'none' }, flexShrink: 0 }}>
                          <OfflineBadge record={supplier} compact />
                        </Box>
                      </Box>
                      {/* Actions mobile */}
                      <Stack direction="row" spacing={0.5} sx={{ display: { xs: 'flex', md: 'none' }, flexShrink: 0 }}>
                        <IconButton size="small" onClick={() => setPdfDialogOpen(true)} sx={{ color: 'success.main' }}><PictureAsPdf fontSize="small" /></IconButton>
                        <IconButton size="small" onClick={() => navigate(`/suppliers/${id}/edit`)} sx={{ color: 'primary.main' }}><Edit fontSize="small" /></IconButton>
                        <IconButton size="small" onClick={handleDelete} sx={{ color: 'error.main' }}><Delete fontSize="small" /></IconButton>
                      </Stack>
                    </Box>
                    {parseRating(supplier.rating) > 0 && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.5 }}>
                        <Rating value={parseRating(supplier.rating)} readOnly size="small" precision={0.1} />
                        <Typography sx={{ fontWeight: 700, fontSize: '0.85rem' }}>{parseRating(supplier.rating).toFixed(1)}/5</Typography>
                        {supplier.rating_details && (
                          <Chip label={t('suppliers:labels.autoCalculated')} size="small" variant="outlined" sx={{ height: 18, fontSize: '0.62rem' }} />
                        )}
                      </Box>
                    )}
                    <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: 'wrap', gap: 0.5 }}>
                      <Chip label={getStatusLabel(supplier.status)} color={getStatusColor(supplier.status)} size="small" sx={{ fontWeight: 600, height: 22, fontSize: '0.7rem' }} />
                      {supplier.is_local && <Chip label={t('suppliers:labels.local')} size="small" color="success" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />}
                      {supplier.is_minority_owned && <Chip label={t('suppliers:labels.minorityOwned')} size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />}
                      {supplier.is_woman_owned && <Chip label={t('suppliers:labels.womanOwned')} size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />}
                      {supplier.is_indigenous && <Chip label={t('suppliers:labels.indigenousOwned')} size="small" variant="outlined" sx={{ height: 22, fontSize: '0.7rem' }} />}
                    </Stack>
                  </Box>
                </Box>
              </NeumorphicPanel>

              {/* Coordonnées */}
              <NeumorphicPanel sx={{ mb: isMobile ? 1.5 : 2.5, p: { xs: 1.75, sm: 2.25 } }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', mb: 1.5 }}>{t('suppliers:tabs.info')}</Typography>
                <Grid container spacing={1.25}>
                  {[
                    { show: !!supplier.contact_person, icon: Person, label: t('suppliers:labels.contactPerson'), value: supplier.contact_person },
                    { show: !!supplier.email, icon: Email, label: t('suppliers:labels.email'), value: supplier.email },
                    { show: !!supplier.phone, icon: Phone, label: t('suppliers:labels.phone'), value: supplier.phone },
                    { show: !!(supplier.address || supplier.city || supplier.province), icon: LocationOn, label: t('suppliers:labels.address'), value: [supplier.address, supplier.city, supplier.province].filter(Boolean).join(', '), full: true },
                  ].filter(f => f.show).map((f, i) => {
                    const FIcon = f.icon;
                    return (
                      <Grid item xs={12} sm={f.full ? 12 : 6} key={i}>
                        <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', p: 1.25, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
                          <FIcon sx={{ fontSize: 18, color: 'primary.main', mt: 0.25, flexShrink: 0 }} />
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem', fontWeight: 600 }}>{f.label}</Typography>
                            <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', wordBreak: 'break-word' }}>{f.value}</Typography>
                          </Box>
                        </Box>
                      </Grid>
                    );
                  })}
                </Grid>
              </NeumorphicPanel>

              {/* Performance financière */}
              {statistics?.financial_stats && (
                <NeumorphicPanel sx={{ p: { xs: 1.75, sm: 2.25 } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                    <TrendingUp sx={{ color: 'success.main', fontSize: 20 }} />
                    <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('suppliers:labels.performance', 'Performance')}</Typography>
                  </Box>
                  <Grid container spacing={1.25}>
                    {[
                      { label: t('suppliers:labels.totalSpent'), value: formatCurrency(statistics.financial_stats.total_spent || 0), color: 'success.main' },
                      { label: t('suppliers:labels.orders'), value: statistics.financial_stats.total_orders || 0, color: 'primary.main' },
                      { label: t('suppliers:labels.averageValue'), value: formatCurrency(statistics.financial_stats.average_order_value || 0), color: 'info.main' },
                    ].map((s, i) => (
                      <Grid item xs={4} key={i}>
                        <Box sx={{ p: 1.5, borderRadius: 1.5, textAlign: 'center', boxShadow: th => neuShadows.shadowInset(th) }}>
                          <Typography sx={{ fontWeight: 800, fontSize: { xs: '0.9rem', sm: '1.1rem' }, color: s.color, lineHeight: 1.1 }}>{s.value}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem' }}>{s.label}</Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </NeumorphicPanel>
              )}
              {!statistics && !online && (
                <Typography variant="caption" color="text.disabled" sx={{ display: 'block', px: 0.5 }}>
                  {t('suppliers:labels.performance', 'Performance')} — {t('offline:unavailable')}
                </Typography>
              )}
            </Grid>

            {/* Sidebar */}
            <Grid item xs={12} md={4}>
              {/* Détail notation */}
              {supplier?.rating_details && (
                <NeumorphicPanel sx={{ mb: isMobile ? 1.5 : 2.5, p: { xs: 1.75, sm: 2.25 } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                    <Star sx={{ color: 'warning.main', fontSize: 20 }} />
                    <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('suppliers:labels.ratingDetails')}</Typography>
                  </Box>
                  <Stack spacing={1}>
                    {[
                      { label: t('suppliers:labels.punctuality'), score: supplier.rating_details.punctuality_score, weight: supplier.rating_details.weights.punctuality_weight },
                      { label: t('suppliers:labels.quality'), score: supplier.rating_details.quality_score, weight: supplier.rating_details.weights.quality_weight },
                      { label: t('suppliers:labels.payment'), score: supplier.rating_details.payment_score, weight: supplier.rating_details.weights.payment_weight },
                    ].map((r, i) => (
                      <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 1.25, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
                        <Box>
                          <Typography sx={{ fontWeight: 600, fontSize: '0.82rem' }}>{r.label}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6875rem' }}>{Math.round(r.weight * 100)}% {t('suppliers:labels.ofScore', 'du score')}</Typography>
                        </Box>
                        <Typography sx={{ fontWeight: 800, color: 'warning.main', fontSize: '0.95rem' }}>{r.score}/5</Typography>
                      </Box>
                    ))}
                  </Stack>
                </NeumorphicPanel>
              )}

              {/* Diversité */}
              <NeumorphicPanel sx={{ mb: isMobile ? 1.5 : 2.5, p: { xs: 1.75, sm: 2.25 } }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', mb: 1.5 }}>{t('suppliers:labels.diversity')}</Typography>
                <Stack spacing={1}>
                  {[
                    { ok: supplier.is_local, label: t('suppliers:labels.localSupplier') },
                    { ok: supplier.is_minority_owned, label: t('suppliers:labels.minorityOwned') },
                    { ok: supplier.is_woman_owned, label: t('suppliers:labels.womanOwned') },
                    { ok: supplier.is_indigenous, label: t('suppliers:labels.indigenousOwned') },
                  ].map((d, i) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {d.ok ? <CheckCircle sx={{ fontSize: 18 }} color="success" /> : <Block sx={{ fontSize: 18 }} color="disabled" />}
                      <Typography sx={{ fontSize: '0.82rem', color: d.ok ? 'text.primary' : 'text.secondary', fontWeight: d.ok ? 600 : 400 }}>{d.label}</Typography>
                    </Box>
                  ))}
                </Stack>
              </NeumorphicPanel>

              {/* Catégories */}
              {supplier.categories && supplier.categories.length > 0 && (
                <NeumorphicPanel sx={{ mb: isMobile ? 1.5 : 2.5, p: { xs: 1.75, sm: 2.25 } }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', mb: 1.5 }}>{t('suppliers:labels.categories')}</Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {supplier.categories.map((category, i) => (
                      <Chip key={i} label={typeof category === 'string' ? category : category.name} size="small" sx={{ height: 24, fontSize: '0.72rem' }} />
                    ))}
                  </Box>
                </NeumorphicPanel>
              )}

              {/* Dates */}
              <NeumorphicPanel sx={{ p: { xs: 1.75, sm: 2.25 } }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                  <CalendarToday sx={{ color: 'text.secondary', fontSize: 18 }} />
                  <Typography sx={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('suppliers:labels.systemInfo')}</Typography>
                </Box>
                <Stack spacing={1.25}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="caption" color="text.secondary">{t('suppliers:labels.createdOn')}</Typography>
                    <Typography sx={{ fontWeight: 600, fontSize: '0.82rem' }}>{formatDate(supplier.created_at)}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="caption" color="text.secondary">{t('suppliers:labels.modifiedOn')}</Typography>
                    <Typography sx={{ fontWeight: 600, fontSize: '0.82rem' }}>{formatDate(supplier.updated_at)}</Typography>
                  </Box>
                </Stack>
              </NeumorphicPanel>
            </Grid>
          </Grid>
        </Box>
      )}

      {/* Tab: Commandes */}
      {activeTab === 1 && (
        <Box sx={{ px: isMobile ? 2 : 0 }}>
          <NeumorphicPanel accent="primary.main" sx={{ p: { xs: 1.75, sm: 2.5 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <ShoppingCart sx={{ color: 'primary.main', fontSize: 22 }} />
              <Typography sx={{ fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.1rem' } }}>
                {t('suppliers:labels.purchaseOrders')}
              </Typography>
            </Box>
            {statistics?.purchase_orders?.recent && statistics.purchase_orders.recent.length > 0 ? (
              <>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                  {t('suppliers:labels.totalOrders', { count: statistics.purchase_orders.total_count })}
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {statistics.purchase_orders.recent.map((po) => (
                    <Box
                      key={po.id}
                      onClick={() => navigate(`/purchase-orders/${po.id}`)}
                      sx={{
                        p: 1.5, borderRadius: 1.5, cursor: 'pointer',
                        boxShadow: th => neuShadows.shadowRaisedSm(th),
                        display: 'flex', alignItems: 'center', gap: 1.5,
                        transition: 'transform 0.15s',
                        '&:hover': { transform: 'translateY(-2px)' },
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {po.po_number} — {po.title || t('suppliers:labels.purchaseOrders')}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatDate(po.created_at)}
                        </Typography>
                      </Box>
                      <Chip label={getStatusLabel(po.status)} color={getStatusColor(po.status)} size="small" sx={{ height: 22, fontSize: '0.6875rem', fontWeight: 600 }} />
                      <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                        {formatCurrency(po.total_amount || 0)}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              </>
            ) : (
              <Alert severity="info" sx={{ borderRadius: 1.5 }}>{!statistics && !online ? t('offline:unavailable') : t('suppliers:labels.noOrders')}</Alert>
            )}
          </NeumorphicPanel>
        </Box>
      )}

      {/* Tab: Produits */}
      {activeTab === 2 && (
        <Box sx={{ px: isMobile ? 2 : 0 }}>
          <NeumorphicPanel accent="info.main" sx={{ p: { xs: 1.75, sm: 2.5 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
              <Inventory sx={{ color: 'info.main', fontSize: 22 }} />
              <Typography sx={{ fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.1rem' } }}>
                {t('suppliers:labels.topProducts')}
              </Typography>
            </Box>
            {statistics?.top_products && statistics.top_products.length > 0 ? (
              <>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                  {t('suppliers:labels.totalProducts', { count: statistics.top_products.length })}
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {statistics.top_products.map((p, i) => (
                    <Box
                      key={p.product_reference || i}
                      sx={{
                        p: 1.5, borderRadius: 1.5,
                        boxShadow: th => neuShadows.shadowRaisedSm(th),
                        display: 'flex', alignItems: 'center', gap: 1.5,
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.description || p.product_reference || '—'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t('suppliers:labels.quantityOrdered', 'Qté commandée')}: {p.total_quantity || 0}
                          {p.order_count ? ` • ${p.order_count} ${t('suppliers:labels.orders')}` : ''}
                        </Typography>
                      </Box>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                        {formatCurrency(p.total_value || 0)}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              </>
            ) : (
              <Alert severity="info" sx={{ borderRadius: 1.5 }}>{!statistics && !online ? t('offline:unavailable') : t('suppliers:labels.noProducts')}</Alert>
            )}
          </NeumorphicPanel>
        </Box>
      )}

      </Box>
      {/* fin zone swipeable */}

      {/* PDF Dialog - Génération automatique */}
      <Dialog open={pdfDialogOpen} onClose={handleClosePdfDialog} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Box display="flex" alignItems="center" gap={1}>
            <PictureAsPdf color="error" />
            {t('suppliers:pdf.title', 'Rapport PDF Fournisseur')}
          </Box>
        </DialogTitle>
        <DialogContent>
          {generatingPdf ? (
            <Box display="flex" flexDirection="column" alignItems="center" gap={2} py={3}>
              <CircularProgress size={40} />
              <Typography variant="body2" color="text.secondary">
                {t('suppliers:pdf.generating')}
              </Typography>
            </Box>
          ) : generatedPdfBlob ? (
            <Alert severity="success" sx={{ mb: 2 }}>
              {t('suppliers:pdf.ready', 'Le rapport PDF est prêt. Choisissez une action:')}
            </Alert>
          ) : (
            <Alert severity="info" sx={{ mb: 2 }}>
              {t('suppliers:pdf.description', 'Génération du rapport PDF...')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClosePdfDialog}>
            {t('common:buttons.cancel', 'Annuler')}
          </Button>
          <Button
            onClick={() => handlePdfAction('preview')}
            variant={IS_NATIVE ? 'contained' : 'outlined'}
            disabled={generatingPdf || !generatedPdfBlob}
            startIcon={<Receipt />}
          >
            {t('common:buttons.preview', 'Aperçu')}
          </Button>
          {!IS_NATIVE && (
            <Button
              onClick={() => handlePdfAction('print')}
              variant="outlined"
              color="secondary"
              disabled={generatingPdf || !generatedPdfBlob}
              startIcon={<Print />}
            >
              {t('common:buttons.print', 'Imprimer')}
            </Button>
          )}
          {!IS_NATIVE && (
            <Button
              onClick={() => handlePdfAction('download')}
              variant="contained"
              disabled={generatingPdf || !generatedPdfBlob}
              startIcon={<Download />}
            >
              {t('common:buttons.download', 'Télécharger')}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Visionneuse PDF integree (apercu dans l'app) */}
      <PdfViewerDialog {...pdfViewer.dialogProps} />
    </Box>
  );
}

export default SupplierDetail;
