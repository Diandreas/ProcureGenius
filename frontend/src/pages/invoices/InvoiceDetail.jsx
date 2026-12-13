import React, { useState, useEffect, useRef } from 'react';
import { getPaymentMethods, paymentMethodLabel } from '../../constants/paymentMethods';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  Chip,
  Avatar,
  Divider,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  CircularProgress,
  Alert,
  IconButton,
  Menu,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  Stack,
  useMediaQuery,
  useTheme,
  Tooltip,
  alpha,
} from '@mui/material';
import {
  Edit,
  Delete,
  Print,
  Email,
  CheckCircle,
  Schedule,
  Warning,
  Block,
  ArrowBack,
  MoreVert,
  AttachMoney,
  Business,
  Person,
  CalendarToday,
  Receipt,
  Add,
  Remove,
  Download,
  Send,
  Done,
  Payment,
  PictureAsPdf,
  Description,
  WhatsApp,
  ChevronRight,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n/config';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import api, { invoicesAPI } from '../../services/api';
import { offlineData } from '../../services/offline/entities';
import { isOffline, newUuid } from '../../services/offline';
import useOnline from '../../hooks/useOnline';
import OfflineBadge from '../../components/mobile/OfflineBadge';
import { getStatusColor, getStatusLabel, formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import { generateInvoicePDF, downloadPDF, openPDFInNewTab, TEMPLATE_TYPES } from '../../services/pdfService';
import { printInvoice, preparePrint, defaultPrintFormat, PRINT_FORMATS } from '../../services/printService';
import MobileActionBar from '../../components/common/MobileActionBar';
import { useHeader } from '../../contexts/HeaderContext';
import usePdfViewer from '../../hooks/usePdfViewer';
import PdfViewerDialog from '../../components/pdf/PdfViewerDialog';
import { isNativePlatform } from '../../utils/platform';
import { sanitizeHtml, isRichTextEmpty } from '../../utils/richText';
import useVatSettings from '../../hooks/useVatSettings';
import VatRateSelect from '../../components/invoices/VatRateSelect';
import { computeVat, exemptionMentionKey, formatRate, hasLineRates, toNumber, LEGAL_MENTION_DEFAULTS } from '../../utils/vat';

const IS_NATIVE = isNativePlatform();
import { NeumorphicPanel, neuShadows } from '../../components/neumorphic/NeumorphicList';

function InvoiceDetail() {
  const { t } = useTranslation(['invoices', 'common', 'offline']);
  const { format: formatCurrency } = useCurrency();
  const online = useOnline();
  // Actions qui exigent le serveur : desactivees hors ligne, avec une infobulle
  const onlineOnly = (node, key) => (online ? node : (
    <Tooltip key={key} title={t('offline:unavailable')}><span>{node}</span></Tooltip>
  ));
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [anchorEl, setAnchorEl] = useState(null);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendEmailDialogOpen, setSendEmailDialogOpen] = useState(false);
  const [markPaidDialogOpen, setMarkPaidDialogOpen] = useState(false);
  const [addItemDialogOpen, setAddItemDialogOpen] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  // Le modèle de facture se choisit une fois dans Paramètres > Impression.
  const selectedTemplate = null;
  // Format d'impression : reglage « Taille du papier » de l'organisation, modifiable ici
  const [printFormat, setPrintFormat] = useState(defaultPrintFormat);
  const [printing, setPrinting] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const pdfViewer = usePdfViewer();
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailData, setEmailData] = useState({
    recipient_email: '',
    custom_message: ''
  });
  const [paymentData, setPaymentData] = useState({
    payment_date: new Date().toISOString().split('T')[0],
    payment_method: '',
    notes: ''
  });

  // Paiements
  const [payments, setPayments] = useState([]);
  const [paymentsInfo, setPaymentsInfo] = useState(null); // { total_amount, total_paid, balance_due, payment_status }
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [newPayment, setNewPayment] = useState({
    amount: '',
    payment_date: new Date().toISOString().split('T')[0],
    payment_method: 'cash',
    reference_number: '',
    notes: '',
  });
  const [savingPayment, setSavingPayment] = useState(false);
  // Une cle d'idempotence par ouverture du dialogue de paiement : un double
  // appui sur « Enregistrer » n'enregistre jamais deux fois le meme paiement
  const paymentIdemKey = useRef(newUuid());
  const openAddPayment = () => {
    paymentIdemKey.current = newUuid();
    setAddPaymentOpen(true);
  };
  const [newItem, setNewItem] = useState({
    description: '',
    quantity: 1,
    unit_price: 0,
    product_reference: ''
  });

  // TVA : ventilation par taux (obligatoire en Allemagne) et mention des petites entreprises exonérées
  const vatSettings = useVatSettings();
  const vatRateOptions = vatSettings.vatRates.length ? vatSettings.vatRates : [toNumber(vatSettings.defaultTaxRate), 0];
  const invoiceTax = toNumber(invoice?.tax_amount);
  const showExemptMention = vatSettings.vatExempt && !(invoiceTax > 0);
  const vatBreakdown = invoice && !showExemptMention
    ? computeVat(invoice.items || [], invoice.subtotal, invoice.discount_amount).breakdown
    : [];
  const invoiceHasLineRates = hasLineRates(invoice?.items || []);
  // Taux proposé pour une ligne ajoutée : taux commun des lignes existantes, sinon taux par défaut
  const defaultNewLineRate = () => {
    if (vatSettings.vatExempt) return 0;
    const items = invoice?.items || [];
    if (invoiceHasLineRates) {
      const first = toNumber(items[0]?.tax_rate);
      if (items.every((it) => toNumber(it.tax_rate) === first)) return first;
    }
    return toNumber(vatSettings.defaultTaxRate);
  };

  const renderTaxRows = (labelSx, valueSx, mb) => {
    if (vatBreakdown.length > 0) {
      return vatBreakdown.map((g) => (
        <React.Fragment key={g.rate}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.25 }}>
            <Typography sx={{ ...labelSx, color: 'text.secondary' }}>{t('invoices:vat.netAtRate', { rate: formatRate(g.rate, i18n.language) })}</Typography>
            <Typography sx={{ ...valueSx, fontWeight: 500 }}>{formatCurrency(g.base)}</Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb }}>
            <Typography sx={{ ...labelSx, color: 'text.secondary' }}>{t('invoices:vat.vatAtRate', { rate: formatRate(g.rate, i18n.language) })}</Typography>
            <Typography sx={{ ...valueSx, fontWeight: 600 }}>{formatCurrency(g.vat)}</Typography>
          </Box>
        </React.Fragment>
      ));
    }
    return (
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb }}>
        <Typography sx={{ ...labelSx, color: 'text.secondary' }}>{showExemptMention ? t('invoices:vat.exemptShort') : t('invoices:labels.taxes')}</Typography>
        <Typography sx={{ ...valueSx, fontWeight: 600 }}>{formatCurrency(invoice.tax_amount || 0)}</Typography>
      </Box>
    );
  };

  const renderExemptMention = (fontSize) => {
    if (!showExemptMention) return null;
    const key = exemptionMentionKey(vatSettings.country);
    return (
      <Typography sx={{ mt: 1, fontSize, fontStyle: 'italic', color: 'text.secondary', textAlign: 'right' }}>
        {t(key, { defaultValue: LEGAL_MENTION_DEFAULTS[key] })}
      </Typography>
    );
  };

  const { setPageHeader } = useHeader();

  useEffect(() => {
    if (id) {
      fetchInvoice();
    }
  }, [id]);

  // Logo pret pour l'impression (memorise sur l'appareil)
  useEffect(() => { preparePrint(); }, []);

  // ?pdf=1 (lien de l'assistant IA) : ouvre l'aperçu PDF une fois la facture chargee
  const pdfRequested = new URLSearchParams(location.search).get('pdf') === '1';
  useEffect(() => {
    if (pdfRequested && invoice && !loading) {
      navigate(location.pathname, { replace: true });
      handleGeneratePDF('preview');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfRequested, invoice, loading]);

  // Update Global Header
  useEffect(() => {
    if (invoice) {
      setPageHeader({
        title: isMobile ? invoice.invoice_number : '',
        showTitle: isMobile,
        actions: isMobile ? (
          <Stack direction="row" spacing={0.25}>
            <IconButton onClick={handleEdit} size="small" sx={{ color: 'text.secondary' }}>
              <Edit sx={{ fontSize: 18 }} />
            </IconButton>
            <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small" sx={{ color: 'text.secondary' }}>
              <MoreVert sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>
        ) : null
      });
    }
    
    return () => setPageHeader(null);
  }, [invoice, isMobile, id, t]);

  // Ouvrir le modal d'email si demandé depuis la navigation
  useEffect(() => {
    if (location.state?.openEmailDialog && invoice) {
      setSendEmailDialogOpen(true);
      if (location.state?.recipientEmail) {
        setEmailData(prev => ({ ...prev, recipient_email: location.state.recipientEmail }));
      } else if (invoice.client?.email) {
        setEmailData(prev => ({ ...prev, recipient_email: invoice.client.email }));
      }
      // Nettoyer le state pour éviter de rouvrir le modal à chaque render
      navigate(location.pathname, { replace: true });
    }
  }, [invoice, location.state, navigate]);

  const fetchInvoice = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const response = await offlineData.invoices.get(id);
      setInvoice(response.data);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadInvoiceError'), { variant: 'error' });
      navigate('/invoices');
    } finally {
      setLoading(false);
    }
  };

  const fetchPayments = async () => {
    try {
      const response = await offlineData.invoices.payments(id);
      setPayments(response.data.payments || []);
      setPaymentsInfo({
        total_amount: response.data.total_amount,
        total_paid: response.data.total_paid,
        balance_due: response.data.balance_due,
        payment_status: response.data.payment_status,
      });
    } catch (error) {
      // silently fail — payments section won't show
    }
  };

  useEffect(() => {
    if (id) fetchPayments();
  }, [id]);

  // Apres une synchro (meme id) : les paiements en attente sont partis, on recharge
  useEffect(() => {
    // Rechargement discret (sans ecran de chargement)
    const onSynced = () => { if (id) { fetchInvoice({ silent: true }); fetchPayments(); } };
    window.addEventListener('procura-offline-synced', onSynced);
    return () => window.removeEventListener('procura-offline-synced', onSynced);
  }, [id]);

  const handleAddPayment = async () => {
    if (!newPayment.amount || parseFloat(newPayment.amount) <= 0) {
      enqueueSnackbar(t('invoices:payments.invalidAmount'), { variant: 'error' });
      return;
    }
    setSavingPayment(true);
    try {
      const result = await offlineData.invoices.addPayment(id, {
        amount: parseFloat(newPayment.amount),
        payment_date: newPayment.payment_date,
        payment_method: newPayment.payment_method,
        reference_number: newPayment.reference_number || undefined,
        notes: newPayment.notes || undefined,
      }, { idempotencyKey: paymentIdemKey.current });
      if (result?.queued) {
        // Enregistre sur l'appareil : seul le paiement change, la facture reste en cache
        await fetchPayments();
        enqueueSnackbar(t('offline:paymentQueued'), { variant: 'info' });
      } else {
        await Promise.all([fetchInvoice(), fetchPayments()]);
        enqueueSnackbar(t('invoices:payments.saved'), { variant: 'success' });
      }
      setAddPaymentOpen(false);
      paymentIdemKey.current = newUuid();
      setNewPayment({
        amount: '',
        payment_date: new Date().toISOString().split('T')[0],
        payment_method: 'cash',
        reference_number: '',
        notes: '',
      });
    } catch (error) {
      enqueueSnackbar(error.response?.data?.amount?.[0] || error.response?.data?.non_field_errors?.[0] || t('invoices:payments.saveError'), { variant: 'error' });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId) => {
    if (isOffline()) { enqueueSnackbar(t('offline:unavailable'), { variant: 'info' }); return; }
    if (!window.confirm(t('invoices:payments.deleteConfirm'))) return;
    try {
      await invoicesAPI.deletePayment(id, paymentId);
      await Promise.all([fetchInvoice(), fetchPayments()]);
      enqueueSnackbar(t('invoices:payments.deleted'), { variant: 'success' });
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.deleteError'), { variant: 'error' });
    }
  };


  const handleEdit = () => {
    navigate(`/invoices/${id}/edit`);
  };

  const handleDelete = async () => {
    if (window.confirm(t('invoices:messages.deleteConfirmation'))) {
      try {
        const wasOffline = isOffline();
        await offlineData.invoices.delete(id);
        if (wasOffline) enqueueSnackbar(t('offline:deletedOffline'), { variant: 'info' });
        else enqueueSnackbar(t('invoices:messages.invoiceDeletedSuccess'), { variant: 'success' });
        navigate('/invoices');
      } catch (error) {
        enqueueSnackbar(t('invoices:messages.deleteError'), { variant: 'error' });
      }
    }
  };

  const handleSend = async () => {
    try {
      const response = await invoicesAPI.markSent(id);
      setInvoice(response.data.invoice || response.data);
      enqueueSnackbar(t('invoices:messages.markedSent', { defaultValue: 'Facture marquée comme envoyée' }), { variant: 'success' });
      setSendDialogOpen(false);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.sendError'), { variant: 'error' });
    }
  };

  const handleConvertQuote = async () => {
    try {
      const response = await invoicesAPI.convertQuote(id);
      setInvoice(response.data.invoice || response.data);
      enqueueSnackbar(response.data.message || t('invoices:messages.quoteConverted'), { variant: 'success' });
      await fetchInvoice();
    } catch (error) {
      enqueueSnackbar(error.response?.data?.error || t('invoices:messages.quoteConvertError'), { variant: 'error' });
    }
  };

  // Envoi par WhatsApp : ouvre la conversation du client avec le message prêt et le lien
  // vers le PDF (lien « cliquer pour discuter » officiel, aucune automatisation).
  const handleSendWhatsApp = async () => {
    // Ouvrir la fenêtre tout de suite (sinon le navigateur bloque l'ouverture après l'attente)
    const fenetre = isNativePlatform() ? null : window.open('', '_blank');
    try {
      const { data } = await api.get(`/invoices/${id}/whatsapp-link/`);
      const url = `https://wa.me/${data.phone || ''}?text=${encodeURIComponent(data.message)}`;
      if (fenetre) fenetre.location.href = url; else window.open(url, '_blank');
      if (!data.has_phone) {
        enqueueSnackbar(t('invoices:messages.whatsappNoPhone', 'Le client n\'a pas de numéro : choisissez le contact dans WhatsApp.'), { variant: 'info' });
      }
    } catch (error) {
      if (fenetre) fenetre.close();
      enqueueSnackbar(t('invoices:messages.whatsappError', 'Impossible de préparer le message WhatsApp.'), { variant: 'error' });
    }
  };

  const handleSendEmail = async () => {
    if (!emailData.recipient_email) {
      enqueueSnackbar(t('invoices:messages.emailRequired'), { variant: 'error' });
      return;
    }

    setSendingEmail(true);
    try {
      // Récupérer la langue actuelle depuis i18n
      const currentLanguage = i18n.language || 'fr';
      const language = currentLanguage.split('-')[0]; // 'en-US' -> 'en'
      
      const response = await invoicesAPI.sendEmail(id, {
        recipient_email: emailData.recipient_email,
        custom_message: emailData.custom_message || undefined,
        template: selectedTemplate,
        language: language
      });
      setInvoice(response.data.invoice || response.data);
      enqueueSnackbar(response.data.message || t('invoices:messages.emailSent'), { variant: 'success' });
      setSendEmailDialogOpen(false);
      setEmailData({ recipient_email: '', custom_message: '' });
    } catch (error) {
      console.error('Error sending email:', error);
      enqueueSnackbar(
        error.response?.data?.error || t('invoices:messages.emailError'),
        { variant: 'error' }
      );
    } finally {
      setSendingEmail(false);
    }
  };

  const handleMarkPaid = async () => {
    try {
      const response = await invoicesAPI.markPaid(id, paymentData);
      setInvoice(response.data);
      enqueueSnackbar(t('invoices:messages.invoiceMarkedPaidSuccess'), { variant: 'success' });
      setMarkPaidDialogOpen(false);
      setPaymentData({ payment_date: new Date().toISOString().split('T')[0], payment_method: '', notes: '' });
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.markPaidError'), { variant: 'error' });
    }
  };

  const handleAddItem = async () => {
    try {
      const response = await invoicesAPI.addItem(id, {
        ...newItem,
        tax_rate: vatSettings.vatExempt ? 0 : toNumber(newItem.tax_rate ?? defaultNewLineRate()),
      });
      await fetchInvoice(); // Reload to get updated totals
      enqueueSnackbar(t('invoices:messages.itemAddedSuccess'), { variant: 'success' });
      setAddItemDialogOpen(false);
      setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '' });
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.addItemError'), { variant: 'error' });
    }
  };

  // Impression directe (HTML dans la page : sans popup, marche hors ligne,
  // sur iPhone et Android ; app native -> visionneuse PDF du systeme).
  const handlePrint = async (format = printFormat) => {
    if (!invoice || printing) return;
    setPrinting(true);
    try {
      await printInvoice({
        invoice,
        format,
        payments: paymentsInfo,
        getPdf: () => generateInvoicePDF(invoice, selectedTemplate),
      });
      setPdfDialogOpen(false);
    } catch (error) {
      console.error('Impression :', error);
      enqueueSnackbar(t('invoices:print.error', 'Impression impossible. Essayez « Télécharger le PDF ».'), { variant: 'error' });
    } finally {
      setPrinting(false);
    }
  };

  const handleGeneratePDF = async (action = 'download') => {
    setGeneratingPdf(true);
    try {
      const pdfBlob = await generateInvoicePDF(invoice, selectedTemplate);

      const fname = t('invoices:pdf.fileName', { number: invoice.invoice_number });

      if (action === 'download') {
        await pdfViewer.download(pdfBlob, fname);
        enqueueSnackbar(t('invoices:messages.pdfDownloadedSuccess'), { variant: 'success' });
      } else if (action === 'preview') {
        // Visionneuse integree (dans l'app), avec Telecharger/Partager.
        pdfViewer.preview(pdfBlob, fname, t('invoices:pdf.viewerTitle', { number: invoice.invoice_number }));
      }

      setPdfDialogOpen(false);
    } catch (error) {
      console.error('Error generating PDF:', error);
      enqueueSnackbar(t('invoices:messages.pdfGenerationError'), { variant: 'error' });
    } finally {
      setGeneratingPdf(false);
    }
  };

  const getStatusIcon = (status) => {
    const icons = {
      draft: <Edit color="action" />,
      sent: <Send color="info" />,
      pending: <Schedule color="warning" />,
      paid: <CheckCircle color="success" />,
      overdue: <Warning color="error" />,
      cancelled: <Block color="error" />,
    };
    return icons[status] || null;
  };

  const isOverdue = () => {
    if (!invoice?.due_date || invoice.status === 'paid') return false;
    return new Date(invoice.due_date) < new Date() && ['sent', 'pending'].includes(invoice.status);
  };

  const getDaysOverdue = () => {
    if (!isOverdue()) return 0;
    const today = new Date();
    const dueDate = new Date(invoice.due_date);
    return Math.floor((today - dueDate) / (1000 * 60 * 60 * 24));
  };

  const MobileInvoiceInfoCard = ({ invoice }) => (
    <Card sx={{
      mb: 1.5,
      borderRadius: 1.5,
      border: 'none',
      boxShadow: theme => theme.palette.mode === 'light'
        ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
        : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
    }} elevation={0}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Box display="flex" justifyContent="space-between" alignItems="center">
          <Box flex={1} mr={1} minWidth={0}>
            {invoice.title && (
              <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.2, mb: 0.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {invoice.title}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem' }}>
              {invoice.invoice_number}
            </Typography>
            <OfflineBadge record={invoice} compact />
          </Box>
          <Chip
            icon={getStatusIcon(isOverdue() ? 'overdue' : invoice.status)}
            label={isOverdue() ? t('invoices:labels.daysOverdue', { days: getDaysOverdue() }) : getStatusLabel(invoice.status)}
            color={isOverdue() ? 'error' : getStatusColor(invoice.status)}
            size="small"
            sx={{ fontSize: '0.6875rem', height: 22, fontWeight: 600, '& .MuiChip-icon': { fontSize: '0.9rem' }, flexShrink: 0 }}
          />
        </Box>

        {invoice.description && !isRichTextEmpty(invoice.description) && (
          <Typography
            component="div"
            variant="body2"
            color="text.secondary"
            sx={{ fontSize: '0.8rem', mt: 0.75, lineHeight: 1.45, '& p': { m: 0 }, '& ul, & ol': { my: 0.25, pl: 2.5 }, '& h3': { fontSize: '0.9rem', my: 0.5 } }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(invoice.description) }}
          />
        )}

        <Stack direction="row" spacing={0.5} justifyContent="center" sx={{ display: 'none' }}>
          <IconButton size="small">
            <PictureAsPdf sx={{ fontSize: '1.1rem' }} />
          </IconButton>
          <Tooltip
            title={
              !invoice.client
                ? t('invoices:tooltips.noClientAssigned', 'Aucun client associé à cette facture')
                : !invoice.client?.email
                  ? t('invoices:tooltips.noClientEmail', 'Le client n\'a pas d\'adresse email')
                  : t('invoices:tooltips.sendEmail', 'Envoyer par email')
            }
            arrow
          >
            <span>
              <IconButton
                size="small"
                onClick={() => {
                  const defaultMessage = t('invoices:dialogs.sendEmail.defaultMessage', {
                    name: invoice.client?.name || t('invoices:labels.client'),
                    number: invoice.invoice_number
                  });
                  setEmailData({
                    recipient_email: invoice.client?.email || '',
                    custom_message: defaultMessage
                  });
                  setSendEmailDialogOpen(true);
                }}
                disabled={!online || !invoice.client?.email}
                sx={{
                  bgcolor: invoice.client?.email ? 'info.50' : 'grey.100',
                  color: invoice.client?.email ? 'info.main' : 'grey.400',
                  width: 32,
                  height: 32,
                  borderRadius: 1,
                  '&:hover': invoice.client?.email ? {
                    bgcolor: 'info.main',
                    color: 'white',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 8px rgba(25, 118, 210, 0.25)'
                  } : {},
                  transition: 'all 0.2s'
                }}
              >
                <Email sx={{ fontSize: '1.1rem' }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title={t('invoices:buttons.sendWhatsApp', 'Envoyer par WhatsApp')} arrow>
            <IconButton
              size="small"
              onClick={handleSendWhatsApp}
              sx={{
                bgcolor: '#e7f8ee', color: '#1faa53', width: 32, height: 32, borderRadius: 1,
                '&:hover': { bgcolor: '#25d366', color: 'white', transform: 'translateY(-2px)' },
                transition: 'all 0.2s',
              }}
            >
              <WhatsApp sx={{ fontSize: '1.1rem' }} />
            </IconButton>
          </Tooltip>
          <IconButton
            size="small"
            onClick={handleEdit}
            sx={{
              bgcolor: 'grey.100',
              color: 'grey.700',
              width: 32,
              height: 32,
              borderRadius: 1,
              '&:hover': {
                bgcolor: 'grey.700',
                color: 'white',
                transform: 'translateY(-2px)',
                boxShadow: '0 4px 8px rgba(100, 100, 100, 0.25)'
              },
              transition: 'all 0.2s'
            }}
          >
            <Edit sx={{ fontSize: '1.1rem' }} />
          </IconButton>
          {invoice.status === 'quote' && (
            <Button
              size="small"
              variant="contained"
              startIcon={<Receipt sx={{ fontSize: '1.1rem' }} />}
              onClick={handleConvertQuote}
              disabled={!online}
              sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
            >
              {t('invoices:buttons.convertToInvoice')}
            </Button>
          )}
          {invoice.status === 'draft' && (
            <IconButton
              size="small"
              onClick={() => setSendDialogOpen(true)}
              disabled={!online}
              sx={{
                bgcolor: 'success.50',
                color: 'success.main',
                width: 32,
                height: 32,
                borderRadius: 1,
                '&:hover': {
                  bgcolor: 'success.main',
                  color: 'white',
                  transform: 'translateY(-2px)',
                  boxShadow: '0 4px 8px rgba(46, 125, 50, 0.25)'
              },
              transition: 'all 0.2s'
            }}
          >
            <Send sx={{ fontSize: '1.1rem' }} />
          </IconButton>
          )}
          {(['sent', 'pending'].includes(invoice.status) || isOverdue()) && (
            <IconButton
              size="small"
              onClick={() => setMarkPaidDialogOpen(true)}
              disabled={!online}
              sx={{
                bgcolor: 'warning.50',
                color: 'warning.main',
                width: 32,
                height: 32,
                borderRadius: 1,
                '&:hover': {
                  bgcolor: 'warning.main',
                  color: 'white',
                  transform: 'translateY(-2px)',
                  boxShadow: '0 4px 8px rgba(255, 152, 0, 0.25)'
                },
                transition: 'all 0.2s'
              }}
            >
              <Payment sx={{ fontSize: '1.1rem' }} />
            </IconButton>
          )}
        </Stack>
      </CardContent>
    </Card>
  );

  if (loading) {
    return <LoadingState message={t('invoices:messages.loading', 'Chargement de la facture...')} />;
  }

  if (!invoice) {
    return (
      <ErrorState
        title={t('invoices:messages.invoiceNotFound', 'Facture non trouvée')}
        message={t('invoices:messages.invoiceNotFoundDescription', 'La facture que vous recherchez n\'existe pas ou a été supprimée.')}
        showHome={false}
        onRetry={() => navigate('/invoices')}
      />
    );
  }

  const actualStatus = isOverdue() ? 'overdue' : invoice.status;

  return (
    <Box>
      {/* Header neumorphique - Caché sur mobile (géré par top navbar) */}
      <Box sx={{
        mb: 1.5, display: { xs: 'none', md: 'flex' }, justifyContent: 'space-between', alignItems: 'center',
        gap: 2, px: 2, py: 1.25, borderRadius: 1.5, bgcolor: 'background.paper', position: 'relative', overflow: 'hidden',
        boxShadow: theme => theme.palette.mode === 'light'
          ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
          : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
      }}>
        <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, bgcolor: theme => (theme.palette[getStatusColor(invoice.status)] || {}).main || theme.palette.grey[400] }} />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
          <IconButton
            onClick={() => navigate('/invoices')}
            sx={{ borderRadius: 1, bgcolor: theme => alpha(theme.palette.action.hover, 0.6), '&:hover': { bgcolor: 'action.selected' } }}
          >
            <ArrowBack />
          </IconButton>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="h4" sx={{ fontSize: '1.3rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                {invoice.invoice_number}
              </Typography>
              <OfflineBadge record={invoice} compact />
              <Chip label={getStatusLabel(invoice.status)} color={getStatusColor(invoice.status)} size="small" sx={{ fontWeight: 700 }} />
            </Box>
            <Typography sx={{ color: 'text.secondary', fontSize: '0.85rem', mt: 0.25 }}>
              {invoice.client?.name || invoice.title || '—'}
              {invoice.total_amount != null && <Box component="span" sx={{ ml: 1.5, fontWeight: 700, color: 'text.primary' }}>{formatCurrency(invoice.total_amount)}</Box>}
            </Typography>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <Button
              variant="contained"
              disableElevation
              startIcon={printing ? <CircularProgress size={16} color="inherit" /> : <Print />}
              onClick={() => handlePrint()}
              disabled={printing}
              sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
            >
              {t('invoices:buttons.print')}
            </Button>
            <Button
              variant="outlined"
              startIcon={<PictureAsPdf />}
              onClick={() => setPdfDialogOpen(true)}
              sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
            >
              {t('invoices:buttons.generatePdf')}
            </Button>
            <Tooltip
              title={
                !online
                  ? t('offline:unavailable')
                  : !invoice.client
                  ? t('invoices:tooltips.noClientAssigned', 'Aucun client associé à cette facture')
                  : !invoice.client?.email
                    ? t('invoices:tooltips.noClientEmail', 'Le client n\'a pas d\'adresse email')
                    : ''
              }
              arrow
            >
              <span>
                <Button
                  variant="outlined"
                  startIcon={<Email />}
                  onClick={() => {
                    setEmailData({
                      recipient_email: invoice.client?.email || '',
                      custom_message: t('invoices:dialogs.sendEmail.defaultMessage', {
                        name: invoice.client?.name || t('invoices:labels.client'),
                        number: invoice.invoice_number
                      })
                    });
                    setSendEmailDialogOpen(true);
                  }}
                  disabled={!online || !invoice.client?.email}
                  sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
                >
                  {t('invoices:buttons.sendEmail')}
                </Button>
              </span>
            </Tooltip>
            <Button
              variant="outlined"
              startIcon={<WhatsApp />}
              onClick={handleSendWhatsApp}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, color: '#1faa53', borderColor: '#25d366', '&:hover': { borderColor: '#1faa53', bgcolor: '#e7f8ee' } }}
            >
              {t('invoices:buttons.sendWhatsApp', 'WhatsApp')}
            </Button>
            <Button
              variant="outlined"
              startIcon={<Edit />}
              onClick={handleEdit}
              sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
            >
              {t('invoices:buttons.edit')}
            </Button>
            {(['sent', 'pending'].includes(invoice.status) || isOverdue()) && onlineOnly(
              <Button
                variant="contained"
                startIcon={<Payment />}
                onClick={() => setMarkPaidDialogOpen(true)}
                disabled={!online}
                color="success"
                sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
              >
                {t('invoices:buttons.markPaid')}
              </Button>
            )}
            <IconButton
              onClick={(e) => setAnchorEl(e.currentTarget)}
              sx={{
                bgcolor: 'grey.100',
                '&:hover': { bgcolor: 'grey.200' }
              }}
            >
              <MoreVert />
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={() => setAnchorEl(null)}
            >
              <MenuItem onClick={() => { setPdfDialogOpen(true); setAnchorEl(null); }}>
                <PictureAsPdf fontSize="small" sx={{ mr: 1, color: 'primary.main' }} />
                {t('invoices:buttons.generatePdf')}
              </MenuItem>
              {onlineOnly(
                <MenuItem
                  disabled={!online || !invoice.client?.email}
                  onClick={() => {
                    setEmailData({ recipient_email: invoice.client?.email || '', custom_message: '' });
                    setSendEmailDialogOpen(true);
                    setAnchorEl(null);
                  }}
                >
                  <Email fontSize="small" sx={{ mr: 1, color: 'info.main' }} />
                  {t('invoices:buttons.sendEmail')}
                </MenuItem>,
                'email'
              )}
              {onlineOnly(
                <MenuItem disabled={!online} onClick={() => { setAnchorEl(null); handleSendWhatsApp(); }}>
                  <WhatsApp fontSize="small" sx={{ mr: 1, color: '#25d366' }} />
                  {t('invoices:buttons.sendWhatsApp', 'Envoyer par WhatsApp')}
                </MenuItem>,
                'whatsapp'
              )}
              {(['sent', 'pending'].includes(invoice.status) || isOverdue()) && onlineOnly(
                <MenuItem disabled={!online} onClick={() => { setMarkPaidDialogOpen(true); setAnchorEl(null); }}>
                  <Payment fontSize="small" sx={{ mr: 1, color: 'success.main' }} />
                  {t('invoices:buttons.markPaid')}
                </MenuItem>,
                'markPaid'
              )}
              <MenuItem onClick={() => { openAddPayment(); setAnchorEl(null); }}>
                <Add fontSize="small" sx={{ mr: 1, color: 'success.main' }} />
                {t('invoices:payments.addPayment')}
              </MenuItem>
              <Divider />
              {onlineOnly(
                <MenuItem onClick={() => { setAddItemDialogOpen(true); setAnchorEl(null); }} disabled={!online || invoice.status !== 'draft'}>
                  <Add fontSize="small" sx={{ mr: 1 }} />
                  {t('invoices:buttons.addItem')}
                </MenuItem>,
                'addItem'
              )}
              <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
                <Delete fontSize="small" sx={{ mr: 1 }} />
                {t('invoices:buttons.delete')}
              </MenuItem>
            </Menu>
          </Box>
      </Box>

      {isMobile ? (
        <Box>
          {/* Hero compact */}
          <NeumorphicPanel accent={(theme.palette[getStatusColor(invoice.status)] || {}).main} sx={{ mb: 1, p: 1.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontFamily: 'monospace', fontSize: '0.72rem', color: 'text.secondary', fontWeight: 700 }}>{invoice.invoice_number}</Typography>
                  <OfflineBadge record={invoice} compact />
                </Box>
                {invoice.title && <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', mt: 0.25, lineHeight: 1.25 }}>{invoice.title}</Typography>}
              </Box>
              <Chip
                icon={getStatusIcon(isOverdue() ? 'overdue' : invoice.status)}
                label={isOverdue() ? t('invoices:labels.daysOverdue', { days: getDaysOverdue() }) : getStatusLabel(invoice.status)}
                color={isOverdue() ? 'error' : getStatusColor(invoice.status)}
                size="small"
                sx={{ fontSize: '0.6875rem', height: 22, fontWeight: 700, flexShrink: 0, '& .MuiChip-icon': { fontSize: '0.9rem' } }}
              />
            </Box>
            <Typography sx={{ fontWeight: 800, fontSize: '1.45rem', mt: 0.5, lineHeight: 1.2, letterSpacing: '-0.02em' }}>{formatCurrency(invoice.total_amount || 0)}</Typography>
            {invoice.client?.name && <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>{invoice.client.name}</Typography>}
          </NeumorphicPanel>

          {/* Articles */}
          <NeumorphicPanel sx={{ mb: 1, p: 1.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.25 }}>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('invoices:labels.itemsCount', { count: invoice.items?.length || 0 })}</Typography>
              {invoice.status === 'draft' && (
                onlineOnly(<IconButton size="small" color="primary" disabled={!online} onClick={() => setAddItemDialogOpen(true)} sx={{ p: 0.4, boxShadow: th => neuShadows.shadowInset(th), borderRadius: 1 }}><Add fontSize="small" /></IconButton>)
              )}
            </Box>
            {invoice.items?.map((item, index) => (
              <Box key={index} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, py: 0.85, borderBottom: index < invoice.items.length - 1 ? th => `1px solid ${alpha(th.palette.divider, 0.5)}` : 'none' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: item.product ? 'primary.main' : 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    onClick={() => item.product && navigate(`/products/${item.product}`)}>
                    {item.description}
                  </Typography>
                  <Typography sx={{ fontSize: '0.6875rem', color: 'text.disabled' }}>
                    {item.quantity} × {formatCurrency(item.unit_price)}
                    {invoiceHasLineRates && ` · ${t('invoices:vat.rateShort', { rate: formatRate(item.tax_rate, i18n.language) })}`}
                  </Typography>
                  {item.detailed_description && (
                    <Typography sx={{ fontSize: '0.7rem', color: 'text.secondary', whiteSpace: 'pre-line' }}>{item.detailed_description}</Typography>
                  )}
                </Box>
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatCurrency(item.total_price)}</Typography>
              </Box>
            ))}
            {(!invoice.items || invoice.items.length === 0) && (
              <Typography sx={{ textAlign: 'center', py: 1.5, color: 'text.secondary', fontSize: '0.78rem' }}>{t('invoices:labels.noItems')}</Typography>
            )}
            <Box sx={{ mt: 1.25, p: 1.5, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>{t('invoices:labels.subtotal')}</Typography>
                <Typography sx={{ fontSize: '0.78rem', fontWeight: 600 }}>{formatCurrency(invoice.subtotal || 0)}</Typography>
              </Box>
              {(invoice.discount_amount || 0) > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography sx={{ fontSize: '0.75rem', color: 'error.main' }}>{t('invoices:discount.title')}{invoice.discount_type === 'percent' ? ` (${invoice.discount_value}%)` : ''}</Typography>
                  <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: 'error.main' }}>−{formatCurrency(invoice.discount_amount || 0)}</Typography>
                </Box>
              )}
              {renderTaxRows({ fontSize: '0.75rem' }, { fontSize: '0.78rem' }, 0.75)}
              <Divider sx={{ mb: 0.75 }} />
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.82rem' }}>{t('invoices:labels.total')}</Typography>
                <Typography sx={{ fontWeight: 800, fontSize: '1.1rem', color: 'primary.main' }}>{formatCurrency(invoice.total_amount || 0)}</Typography>
              </Box>
              {renderExemptMention('0.7rem')}
            </Box>
          </NeumorphicPanel>

          {/* Paiements */}
          <NeumorphicPanel sx={{ mb: 1, p: 1.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.25 }}>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('invoices:payments.received')}</Typography>
              <IconButton size="small" color="primary" onClick={openAddPayment} sx={{ p: 0.4, boxShadow: th => neuShadows.shadowInset(th), borderRadius: 1 }}><Add fontSize="small" /></IconButton>
            </Box>
            {paymentsInfo && (
              <Stack direction="row" spacing={1} sx={{ mb: 1.25 }}>
                {[
                  { label: t('invoices:payments.total'), value: paymentsInfo.total_amount, color: 'primary.main' },
                  { label: t('invoices:payments.paid'), value: paymentsInfo.total_paid, color: 'success.main' },
                  { label: t('invoices:payments.balance'), value: paymentsInfo.balance_due, color: paymentsInfo.balance_due <= 0 ? 'success.main' : 'error.main' },
                ].map((b) => (
                  <Box key={b.label} sx={{ flex: 1, p: 1, borderRadius: 1.5, textAlign: 'center', boxShadow: th => neuShadows.shadowInset(th) }}>
                    <Typography sx={{ fontSize: '0.6875rem', color: 'text.secondary', textTransform: 'uppercase', display: 'block' }}>{b.label}</Typography>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.72rem', color: b.color }}>{formatCurrency(b.value)}</Typography>
                  </Box>
                ))}
              </Stack>
            )}
            {payments.length === 0 ? (
              <Typography sx={{ textAlign: 'center', py: 1, color: 'text.secondary', fontSize: '0.75rem' }}>{t('invoices:payments.none')}</Typography>
            ) : (
              <Stack spacing={0.75}>
                {payments.map((p) => (
                  <Box key={p.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 0.9, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: '0.72rem', fontWeight: 600 }}>{formatDate(p.payment_date)} · {paymentMethodLabel(p.payment_method, t)}</Typography>
                      {p.reference_number && <Typography sx={{ fontSize: '0.6875rem', color: 'text.secondary' }}>{p.reference_number}</Typography>}
                    </Box>
                    {p._pending && <Chip size="small" color={p._failed ? 'error' : 'warning'} variant="outlined" label={t(p._failed ? 'offline:status.failed' : 'offline:status.pending')} sx={{ height: 18, fontSize: '0.58rem', fontWeight: 700 }} />}
                    <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: p._pending ? 'text.secondary' : 'success.main', whiteSpace: 'nowrap' }}>{formatCurrency(p.amount)}</Typography>
                    {!p._pending && p.can_delete && onlineOnly(<IconButton size="small" color="error" disabled={!online} onClick={() => handleDeletePayment(p.id)} sx={{ p: 0.25 }}><Delete sx={{ fontSize: '0.9rem' }} /></IconButton>)}
                  </Box>
                ))}
              </Stack>
            )}
          </NeumorphicPanel>

          {/* Client */}
          {invoice.client ? (
            <NeumorphicPanel sx={{ mb: 1, p: 1.5 }}>
              <Box role="link" aria-label={t('invoices:buttons.viewClient')} onClick={() => navigate(`/clients/${invoice.client.id}`)}
                sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 44, cursor: 'pointer' }}>
                <Avatar sx={{ bgcolor: 'secondary.main', width: 34, height: 34 }}><Business fontSize="small" /></Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.88rem' }}>{invoice.client.name || t('invoices:labels.clientWithoutName')}</Typography>
                  <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{invoice.client.email || t('invoices:labels.noEmail')}</Typography>
                </Box>
                <ChevronRight sx={{ color: 'text.disabled' }} />
              </Box>
            </NeumorphicPanel>
          ) : (
            <NeumorphicPanel accent="#f59e0b" sx={{ mb: 1, p: 1.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Warning color="warning" fontSize="small" />
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: 'warning.main' }}>{t('invoices:labels.noClientAssociated')}</Typography>
              </Box>
            </NeumorphicPanel>
          )}

          {/* Contrat */}
          {invoice.contract && (
            <NeumorphicPanel sx={{ mb: 1, p: 1.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.25 }}>
                <Avatar sx={{ bgcolor: 'primary.light', width: 34, height: 34 }}><Description fontSize="small" /></Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '0.88rem' }}>{invoice.contract_title || t('invoices:labels.contractAssociated', 'Contrat associé')}</Typography>
                  <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>{invoice.contract_number}</Typography>
                </Box>
              </Box>
              <Button fullWidth variant="outlined" size="small" onClick={() => navigate(`/contracts/${invoice.contract}`)} sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>{t('invoices:buttons.viewContract', 'Voir le contrat')}</Button>
            </NeumorphicPanel>
          )}

          {/* Dates */}
          <NeumorphicPanel sx={{ mb: 1, p: 1.5 }}>
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1 }}>{t('invoices:labels.datesLabel')}</Typography>
            <Stack spacing={0.6}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>{t('invoices:labels.creationDate')}</Typography><Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>{formatDate(invoice.created_at)}</Typography></Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>{t('invoices:labels.issueDate')}</Typography><Typography sx={{ fontSize: '0.75rem', fontWeight: 600 }}>{formatDate(invoice.issue_date)}</Typography></Box>
              {invoice.due_date && <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>{t('invoices:labels.dueDateShort')}</Typography><Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: isOverdue() ? 'error.main' : 'success.main' }}>{formatDate(invoice.due_date)}</Typography></Box>}
              {invoice.payment_date && <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>{t('invoices:labels.paymentDate')}</Typography><Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'success.main' }}>{formatDate(invoice.payment_date)}</Typography></Box>}
            </Stack>
          </NeumorphicPanel>

          {/* Actions principales, a portee de pouce */}
          <MobileActionBar>
            <Button variant="outlined" startIcon={printing ? <CircularProgress size={16} /> : <Print />} onClick={() => handlePrint()} disabled={printing}>
              {t('invoices:buttons.print')}
            </Button>
            {paymentsInfo && Number(paymentsInfo.balance_due) > 0 ? (
              <Button variant="contained" disableElevation startIcon={<Payment />} onClick={openAddPayment}>
                {t('invoices:print.collect', 'Encaisser')}
              </Button>
            ) : (
              <Button variant="contained" disableElevation startIcon={<PictureAsPdf />} onClick={() => setPdfDialogOpen(true)}>
                PDF
              </Button>
            )}
          </MobileActionBar>
        </Box>

      ) : (
        <Grid container spacing={1.5}>
          {/* ── Colonne principale ─────────────────────────────────────── */}
          <Grid item xs={12} md={8}>
            {/* Articles */}
            <NeumorphicPanel sx={{ mb: 1.5, p: 0 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.25 }}>
                <Box>
                  <Typography sx={{ fontWeight: 700, fontSize: '1rem' }}>{t('invoices:labels.billedItems')}</Typography>
                  {invoice.title && <Typography sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>{invoice.title}</Typography>}
                </Box>
                {onlineOnly(
                  <Button size="small" startIcon={<Add />} onClick={() => setAddItemDialogOpen(true)} disabled={!online || invoice.status !== 'draft'}
                    sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>
                    {t('invoices:buttons.addItem')}
                  </Button>
                )}
              </Box>
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small" sx={{ '& td, & th': { borderColor: theme => alpha(theme.palette.divider, 0.5) } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('invoices:columns.reference')}</TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('invoices:columns.description')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase' }}>{t('invoices:columns.quantity')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase' }}>{t('invoices:columns.unitPrice')}</TableCell>
                      {invoiceHasLineRates && (
                        <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase' }}>{t('invoices:vat.rateColumn')}</TableCell>
                      )}
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.72rem', color: 'text.secondary', textTransform: 'uppercase' }}>{t('invoices:columns.total')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {invoice.items?.map((item, index) => (
                      <TableRow key={index} hover>
                        <TableCell sx={{ fontSize: '0.82rem' }}>
                          {item.product ? (
                            <Box component="span" onClick={() => navigate(`/products/${item.product}`)} sx={{ cursor: 'pointer', color: 'primary.main', fontWeight: 600, '&:hover': { textDecoration: 'underline' } }}>{item.product_reference || '-'}</Box>
                          ) : (item.product_reference || '-')}
                        </TableCell>
                        <TableCell sx={{ fontSize: '0.82rem' }}>
                          {item.product ? (
                            <Box component="span" onClick={() => navigate(`/products/${item.product}`)} sx={{ cursor: 'pointer', color: 'primary.main', '&:hover': { textDecoration: 'underline' } }}>{item.description}</Box>
                          ) : item.description}
                          {item.detailed_description && (
                            <Box sx={{ fontSize: '0.74rem', color: 'text.secondary', whiteSpace: 'pre-line', mt: 0.25 }}>{item.detailed_description}</Box>
                          )}
                        </TableCell>
                        <TableCell align="right" sx={{ fontSize: '0.82rem' }}>{item.quantity}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{formatCurrency(item.unit_price)}</TableCell>
                        {invoiceHasLineRates && (
                          <TableCell align="right" sx={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{formatRate(item.tax_rate, i18n.language)}{' '}%</TableCell>
                        )}
                        <TableCell align="right" sx={{ fontSize: '0.85rem', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatCurrency(item.total_price)}</TableCell>
                      </TableRow>
                    ))}
                    {(!invoice.items || invoice.items.length === 0) && (
                      <TableRow><TableCell colSpan={5} align="center" sx={{ py: 3, color: 'text.secondary' }}>{t('invoices:labels.noItemsInInvoice')}</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </Box>
              <Box sx={{ px: 2, py: 1.5 }}>
                <Box sx={{ ml: 'auto', maxWidth: 340, px: 2, py: 1.5, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography sx={{ fontSize: '0.82rem', color: 'text.secondary' }}>{t('invoices:labels.subtotal')}</Typography>
                    <Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>{formatCurrency(invoice.subtotal || 0)}</Typography>
                  </Box>
                  {(invoice.discount_amount || 0) > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
                      <Typography sx={{ fontSize: '0.82rem', color: 'error.main' }}>{t('invoices:discount.title')}{invoice.discount_type === 'percent' ? ` (${invoice.discount_value}%)` : ''}</Typography>
                      <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, color: 'error.main' }}>−{formatCurrency(invoice.discount_amount || 0)}</Typography>
                    </Box>
                  )}
                  {renderTaxRows({ fontSize: '0.82rem' }, { fontSize: '0.85rem' }, 1)}
                  <Divider sx={{ mb: 1 }} />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Typography sx={{ fontWeight: 700 }}>{t('invoices:labels.total')}</Typography>
                    <Typography sx={{ fontWeight: 800, fontSize: '1.3rem', color: 'primary.main', letterSpacing: '-0.02em' }}>{formatCurrency(invoice.total_amount || 0)}</Typography>
                  </Box>
                  {renderExemptMention('0.78rem')}
                </Box>
              </Box>
            </NeumorphicPanel>

            {/* Paiements */}
            <NeumorphicPanel sx={{ mb: 1.5 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.25 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem' }}>{t('invoices:payments.received')}</Typography>
                <Button size="small" variant="contained" startIcon={<Add />} onClick={openAddPayment}
                  sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>{t('invoices:buttons.add')}</Button>
              </Box>
              {paymentsInfo && (
                <Grid container spacing={1} sx={{ mb: 1.25 }}>
                  {[
                    { label: t('invoices:payments.invoiceTotal'), value: paymentsInfo.total_amount, color: 'primary.main' },
                    { label: t('invoices:payments.alreadyPaid'), value: paymentsInfo.total_paid, color: 'success.main' },
                    { label: t('invoices:payments.remainingBalance'), value: paymentsInfo.balance_due, color: paymentsInfo.balance_due <= 0 ? 'success.main' : 'error.main' },
                  ].map((b) => (
                    <Grid item xs={4} key={b.label}>
                      <Box sx={{ px: 1.5, py: 1, borderRadius: 1.5, textAlign: 'center', boxShadow: th => neuShadows.shadowInset(th) }}>
                        <Typography sx={{ fontSize: '0.6875rem', color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.03em', display: 'block' }}>{b.label}</Typography>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: b.color }}>{formatCurrency(b.value)}</Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              )}
              {payments.length === 0 ? (
                <Box sx={{ textAlign: 'center', py: 3, borderRadius: 1.5, boxShadow: th => neuShadows.shadowInset(th) }}>
                  <Payment sx={{ fontSize: '2rem', color: 'text.disabled', mb: 0.5 }} />
                  <Typography color="text.secondary" variant="body2">{t('invoices:payments.none')}</Typography>
                </Box>
              ) : (
                <Table size="small" sx={{ '& td, & th': { borderColor: th => alpha(th.palette.divider, 0.5) } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.6875rem', color: 'text.secondary' }}>{t('invoices:payments.columns.date')}</TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.6875rem', color: 'text.secondary' }}>{t('invoices:payments.columns.method')}</TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.6875rem', color: 'text.secondary' }}>{t('invoices:payments.columns.reference')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.6875rem', color: 'text.secondary' }}>{t('invoices:payments.columns.amount')}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id} hover>
                        <TableCell sx={{ fontSize: '0.8rem' }}>{formatDate(p.payment_date)}</TableCell>
                        <TableCell sx={{ fontSize: '0.8rem' }}>{paymentMethodLabel(p.payment_method, t)}</TableCell>
                        <TableCell sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>{p.reference_number || '—'}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '0.85rem', fontWeight: 700, color: p._pending ? 'text.secondary' : 'success.main' }}>{formatCurrency(p.amount)}</TableCell>
                        <TableCell align="right" sx={{ py: 0.5 }}>
                          {p._pending ? (
                            <Chip size="small" color={p._failed ? 'error' : 'warning'} variant="outlined" label={t(p._failed ? 'offline:status.failed' : 'offline:status.pending')} sx={{ height: 20, fontSize: '0.6875rem', fontWeight: 700 }} />
                          ) : (
                            <Tooltip title={!online ? t('offline:unavailable') : p.can_delete ? t('invoices:payments.deleteTooltip') : t('invoices:payments.deleteLocked')}>
                              <span><IconButton size="small" color="error" onClick={() => handleDeletePayment(p.id)} disabled={!online || !p.can_delete}><Delete fontSize="small" /></IconButton></span>
                            </Tooltip>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </NeumorphicPanel>
          </Grid>

          {/* ── Sidebar ────────────────────────────────────────────────── */}
          <Grid item xs={12} md={4}>
            {invoice.client ? (
              <NeumorphicPanel sx={{ mb: 1.5 }}>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1 }}>{t('invoices:labels.client')}</Typography>
                {/* Toute la ligne ouvre la fiche client (au lieu d'un bouton en plus) */}
                <Box role="link" tabIndex={0} title={t('invoices:buttons.viewClient')}
                  onClick={() => navigate(`/clients/${invoice.client.id}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/clients/${invoice.client.id}`); }}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mx: -1, px: 1, py: 0.75, borderRadius: 1.5, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}>
                  <Avatar sx={{ bgcolor: 'secondary.main', width: 34, height: 34 }}><Business fontSize="small" /></Avatar>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.92rem' }}>{invoice.client.name || t('invoices:labels.clientWithoutName')}</Typography>
                    <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{invoice.client.email || t('invoices:labels.noEmail')}</Typography>
                  </Box>
                  <ChevronRight sx={{ color: 'text.disabled' }} />
                </Box>
              </NeumorphicPanel>
            ) : (
              <NeumorphicPanel accent="#f59e0b" sx={{ mb: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                  <Warning color="warning" />
                  <Typography sx={{ fontWeight: 700, fontSize: '0.92rem', color: 'warning.main' }}>{t('invoices:labels.noClientLinked')}</Typography>
                </Box>
                <Button fullWidth variant="outlined" color="warning" size="small" onClick={handleEdit} sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>{t('invoices:buttons.linkClient')}</Button>
              </NeumorphicPanel>
            )}

            {invoice.contract && (
              <NeumorphicPanel sx={{ mb: 1.5 }}>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1.5 }}>{t('invoices:labels.contract', 'Contrat')}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
                  <Avatar sx={{ bgcolor: 'primary.light', width: 38, height: 38 }}><Description fontSize="small" /></Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.92rem' }}>{invoice.contract_title || t('invoices:labels.contractAssociated', 'Contrat associé')}</Typography>
                    <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>{invoice.contract_number || '-'}</Typography>
                  </Box>
                </Box>
                <Button fullWidth variant="outlined" size="small" onClick={() => navigate(`/contracts/${invoice.contract}`)} startIcon={<Description />} sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}>{t('invoices:buttons.viewContract', 'Voir le contrat')}</Button>
              </NeumorphicPanel>
            )}

            <NeumorphicPanel sx={{ mb: 1.5 }}>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1 }}>{t('invoices:labels.importantDates')}</Typography>
              <Stack spacing={0.75}>
                {[
                  { icon: <CalendarToday sx={{ fontSize: 17 }} color="action" />, label: t('invoices:labels.creationDateLabel'), value: formatDate(invoice.created_at) },
                  { icon: <Send sx={{ fontSize: 17 }} color="info" />, label: t('invoices:labels.issueDateLabel'), value: formatDate(invoice.issue_date) },
                  ...(invoice.due_date ? [{ icon: <Schedule sx={{ fontSize: 17 }} color={isOverdue() ? 'error' : 'warning'} />, label: t('invoices:labels.dueDateLabel'), value: formatDate(invoice.due_date), warn: isOverdue() }] : []),
                  ...(invoice.payment_date ? [{ icon: <Payment sx={{ fontSize: 17 }} color="success" />, label: t('invoices:labels.paymentDateLabel'), value: formatDate(invoice.payment_date) }] : []),
                ].map((d, i) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    {d.icon}
                    <Box sx={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>{d.label}</Typography>
                      <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: d.warn ? 'error.main' : 'text.primary' }}>{d.value}</Typography>
                    </Box>
                  </Box>
                ))}
                {isOverdue() && (
                  <Typography sx={{ fontSize: '0.72rem', color: 'error.main', textAlign: 'right' }}>{t('invoices:messages.overdueMessage', { days: getDaysOverdue() })}</Typography>
                )}
              </Stack>
            </NeumorphicPanel>

            {invoice.created_by && (
              <NeumorphicPanel>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', mb: 1 }}>{t('invoices:labels.createdBy')}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Avatar sx={{ bgcolor: 'primary.main', width: 38, height: 38 }}><Person fontSize="small" /></Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.92rem' }}>{invoice.created_by.first_name} {invoice.created_by.last_name}</Typography>
                    <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{invoice.created_by.email}</Typography>
                  </Box>
                </Box>
              </NeumorphicPanel>
            )}
          </Grid>
        </Grid>

      )}

      {/* Send Dialog */}
      <Dialog open={sendDialogOpen} onClose={() => setSendDialogOpen(false)}>
        <DialogTitle sx={{ fontWeight: 600 }}>{t('invoices:dialogs.sendInvoice')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('invoices:messages.sendChoice', { defaultValue: 'Comment transmettez-vous cette facture au client ? Une fois envoyée, elle ne pourra plus être modifiée.' })}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 3, pb: 2 }}>
          <Button onClick={() => setSendDialogOpen(false)} sx={{ borderRadius: 1, textTransform: 'none' }}>
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleSend}
            disabled={!online}
            variant="outlined"
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.markSent', { defaultValue: 'Marquer comme envoyée' })}
          </Button>
          <Button
            onClick={() => {
              setSendDialogOpen(false);
              setEmailData({
                recipient_email: invoice.client?.email || '',
                custom_message: t('invoices:dialogs.sendEmail.defaultMessage', {
                  name: invoice.client?.name || t('invoices:labels.client'),
                  number: invoice.invoice_number,
                }),
              });
              setSendEmailDialogOpen(true);
            }}
            disabled={!online}
            color="primary"
            variant="contained"
            startIcon={<Email />}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.sendByEmail', { defaultValue: 'Envoyer par e-mail…' })}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Send Email Dialog */}
      <Dialog 
        open={sendEmailDialogOpen} 
        onClose={() => setSendEmailDialogOpen(false)} 
        maxWidth="md" 
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Email sx={{ color: 'primary.main' }} />
          {t('invoices:dialogs.sendEmail.title')}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('invoices:dialogs.sendEmail.recipient')}
                  type="email"
                  value={emailData.recipient_email}
                  onChange={(e) => setEmailData({ ...emailData, recipient_email: e.target.value })}
                  required
                  helperText={t('invoices:dialogs.sendEmail.recipientHelp')}
                />
              </Grid>
              <Grid item xs={12}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{t('invoices:messages.templateFromSettings', 'Modèle de facture : celui choisi dans Paramètres > Impression.')}</Typography>
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('invoices:dialogs.sendEmail.message')}
                  multiline
                  rows={8}
                  value={emailData.custom_message}
                  onChange={(e) => setEmailData({ ...emailData, custom_message: e.target.value })}
                  helperText={t('invoices:dialogs.sendEmail.messageHelp')}
                  sx={{
                    '& .MuiInputBase-root': {
                      fontFamily: 'monospace',
                      fontSize: '0.875rem'
                    }
                  }}
                />
              </Grid>
            </Grid>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button 
            onClick={() => {
              setSendEmailDialogOpen(false);
              setEmailData({ recipient_email: '', custom_message: '' });
            }} 
            sx={{ borderRadius: 1, textTransform: 'none' }}
          >
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleSendEmail}
            color="primary"
            variant="contained"
            disabled={!online || !emailData.recipient_email || sendingEmail}
            startIcon={sendingEmail ? <CircularProgress size={20} /> : <Send />}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {sendingEmail ? t('invoices:labels.sending') : t('invoices:dialogs.sendEmail.send')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Mark Paid Dialog */}
      <Dialog open={markPaidDialogOpen} onClose={() => setMarkPaidDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('invoices:dialogs.markPaid')}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:fields.paymentDate')}
                type="date"
                value={paymentData.payment_date}
                onChange={(e) => setPaymentData({ ...paymentData, payment_date: e.target.value })}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:fields.paymentMethod')}
                value={paymentData.payment_method}
                onChange={(e) => setPaymentData({ ...paymentData, payment_method: e.target.value })}
                placeholder={t('invoices:fields.paymentMethodPlaceholder')}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:fields.notes')}
                multiline
                rows={3}
                value={paymentData.notes}
                onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
                placeholder={t('invoices:fields.notesPlaceholder')}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMarkPaidDialogOpen(false)}>{t('invoices:buttons.cancel')}</Button>
          <Button
            onClick={handleMarkPaid}
            disabled={!online}
            variant="contained"
            color="success"
          >
            {t('invoices:buttons.markPaid')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Item Dialog */}
      <Dialog open={addItemDialogOpen} onClose={() => setAddItemDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('invoices:dialogs.addItem')}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:fields.productReference')}
                value={newItem.product_reference}
                onChange={(e) => setNewItem({ ...newItem, product_reference: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:columns.description')}
                required
                value={newItem.description}
                onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth
                label={t('invoices:columns.quantity')}
                type="number"
                required
                value={newItem.quantity}
                onChange={(e) => setNewItem({ ...newItem, quantity: parseInt(e.target.value) || 1 })}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth
                label={t('invoices:columns.unitPrice')}
                type="number"
                required
                value={newItem.unit_price}
                onChange={(e) => setNewItem({ ...newItem, unit_price: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            <Grid item xs={12}>
              {vatSettings.vatExempt ? (
                <Alert severity="info">{t('invoices:vat.exemptInfo')}</Alert>
              ) : (
                <VatRateSelect
                  value={newItem.tax_rate ?? defaultNewLineRate()}
                  onChange={(rate) => setNewItem((prev) => ({ ...prev, tax_rate: rate }))}
                  rates={vatRateOptions}
                  label={t('invoices:vat.lineRate')}
                  size="medium"
                />
              )}
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddItemDialogOpen(false)}>{t('invoices:buttons.cancel')}</Button>
          <Button
            onClick={handleAddItem}
            variant="contained"
            disabled={!online || !newItem.description || newItem.quantity <= 0}
          >
            {t('invoices:buttons.add')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Payment Dialog */}
      <Dialog open={addPaymentOpen} onClose={() => setAddPaymentOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Payment sx={{ color: 'success.main' }} />
          {t('invoices:payments.dialogTitle')}
        </DialogTitle>
        <DialogContent>
          {paymentsInfo && paymentsInfo.balance_due > 0 && (
            <Alert severity="info" sx={{ mb: 2, mt: 1 }}>
              {t('invoices:payments.remainingToPay')} <strong>{formatCurrency(paymentsInfo.balance_due)}</strong>
            </Alert>
          )}
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label={t('invoices:payments.amount')}
                type="number"
                required
                value={newPayment.amount}
                onChange={(e) => setNewPayment({ ...newPayment, amount: e.target.value })}
                inputProps={{ min: 0.01, step: 0.01 }}
                helperText={paymentsInfo ? t('invoices:payments.maxAmount', { amount: formatCurrency(paymentsInfo.balance_due) }) : ''}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label={t('invoices:payments.paymentDate')}
                type="date"
                required
                value={newPayment.payment_date}
                onChange={(e) => setNewPayment({ ...newPayment, payment_date: e.target.value })}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12}>
              <FormControl fullWidth required>
                <InputLabel>{t('invoices:labels.paymentMethod')}</InputLabel>
                <Select
                  value={newPayment.payment_method}
                  onChange={(e) => setNewPayment({ ...newPayment, payment_method: e.target.value })}
                  label={t('invoices:labels.paymentMethod')}
                >
                  {getPaymentMethods(t).map((m) => (
                    <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:payments.referenceNumber')}
                value={newPayment.reference_number}
                onChange={(e) => setNewPayment({ ...newPayment, reference_number: e.target.value })}
                placeholder={t('invoices:payments.referencePlaceholder')}
                helperText={t('invoices:payments.optional')}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('invoices:fields.notes')}
                multiline
                rows={2}
                value={newPayment.notes}
                onChange={(e) => setNewPayment({ ...newPayment, notes: e.target.value })}
                placeholder={t('invoices:payments.notesPlaceholder')}
                helperText={t('invoices:payments.optional')}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAddPaymentOpen(false)} sx={{ borderRadius: 1, textTransform: 'none' }}>
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleAddPayment}
            variant="contained"
            color="success"
            disabled={savingPayment || !newPayment.amount || parseFloat(newPayment.amount) <= 0}
            startIcon={savingPayment ? <CircularProgress size={18} /> : <CheckCircle />}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {savingPayment ? t('invoices:labels.savingLabel') : t('invoices:payments.save')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* PDF Generation Dialog */}
      <Dialog open={pdfDialogOpen} onClose={() => setPdfDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('invoices:dialogs.generatePdf')}</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{t('invoices:messages.templateFromSettings', 'Modèle de facture : celui choisi dans Paramètres > Impression.')}</Typography>
            <FormControl fullWidth sx={{ mb: 2 }}>
              <InputLabel>{t('invoices:print.format', "Format d'impression")}</InputLabel>
              <Select
                value={printFormat}
                onChange={(e) => setPrintFormat(e.target.value)}
                label={t('invoices:print.format', "Format d'impression")}
              >
                {PRINT_FORMATS.map((f) => (
                  <MenuItem key={f} value={f}>{t(`invoices:print.formats.${f}`, f)}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="body2" color="text.secondary">
              {t('invoices:messages.pdfGenerationHelpText')}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPdfDialogOpen(false)}>
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={() => handleGeneratePDF('preview')}
            variant={IS_NATIVE ? 'contained' : 'outlined'}
            disabled={generatingPdf}
            startIcon={generatingPdf ? <CircularProgress size={20} /> : <Receipt />}
          >
            {t('invoices:buttons.preview')}
          </Button>
          {/* Imprimer : partout (app native -> visionneuse du systeme, qui imprime).
              Telecharger masque dans l'app native : l'apercu propose deja
              Telecharger et Partager. */}
          <Button
            onClick={() => handlePrint()}
            variant="outlined"
            color="secondary"
            disabled={printing}
            startIcon={printing ? <CircularProgress size={18} /> : <Print />}
          >
            {t('invoices:buttons.print')}
          </Button>
          {!IS_NATIVE && (
            <Button
              onClick={() => handleGeneratePDF('download')}
              variant="contained"
              disabled={generatingPdf}
              startIcon={generatingPdf ? <CircularProgress size={20} /> : <Download />}
            >
              {generatingPdf ? t('invoices:labels.generatingLabel') : t('invoices:buttons.download')}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Visionneuse PDF integree (apercu dans l'app) */}
      <PdfViewerDialog {...pdfViewer.dialogProps} />
    </Box>
  );
}

export default InvoiceDetail;