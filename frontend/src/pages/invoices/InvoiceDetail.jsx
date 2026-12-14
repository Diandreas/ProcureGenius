import React, { useState, useEffect } from 'react';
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
  InputAdornment,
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
  NavigateBefore,
  NavigateNext,
  MoreVert,
  AttachMoney,
  Business,
  Loyalty,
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
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n/config';
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import { invoicesAPI } from '../../services/api';
import ProvenanceChips from '../../components/crm/ProvenanceChips';
import RelancesEnAttente from '../../components/crm/RelancesEnAttente';
import InvoiceCrmPanel from '../../components/crm/InvoiceCrmPanel';
import { getInvoiceStatusColor as getStatusColor, getInvoicePatientStatusLabel, formatDate, formatTime } from '../../utils/formatters';
import { formatCurrency as formatMoney } from '../../utils/currency';
import { MobileMoneyFields, referenceMobileMoney } from '../../components/invoices/AcompteFields';
import useCurrency from '../../hooks/useCurrency';
import { generateInvoicePDF, downloadPDF, openPDFInNewTab, TEMPLATE_TYPES } from '../../services/pdfService';
import PrintModal from '../../components/PrintModal';
import useCurrentUser from '../../hooks/useCurrentUser';

const UNIT_LABELS = {
  'piece': 'Pièce',
  'box': 'Boîte',
  'kg': 'Kilogramme',
  'l': 'Litre',
  'm': 'Mètre',
  'tablet': 'Comprimé',
  'capsule': 'Gélule',
  'blister': 'Plaquette',
  'vial': 'Flacon',
  'ampoule': 'Ampoule',
  'sachet': 'Sachet',
  'tube': 'Tube',
  'kit': 'Kit',
  'pack': 'Paquet',
  'roll': 'Rouleau',
  'set': 'Ensemble',
  'dozen': 'Douzaine',
  'g': 'Gramme',
  'mg': 'Milligramme',
  'ml': 'Millilitre',
  'cm': 'Centimètre'
};

// « Voir le patient » ouvre le dossier patient ; une facture de sous-traitance
// garde la fiche client.
const ficheClient = (inv) => (inv.is_subcontractor_invoice
  ? `/clients/${inv.client.id}` : `/healthcare/patients/${inv.client.id}`);

function InvoiceDetail() {
  const { t } = useTranslation(['invoices', 'common']);
  const { format: formatCurrency } = useCurrency();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useCurrentUser();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [anchorEl, setAnchorEl] = useState(null);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendEmailDialogOpen, setSendEmailDialogOpen] = useState(false);
  const [addItemDialogOpen, setAddItemDialogOpen] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(TEMPLATE_TYPES.CLASSIC);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Receipt Print Modal State
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [generatingReceipt, setGeneratingReceipt] = useState(false);
  const [encaisserDialogOpen, setEncaisserDialogOpen] = useState(false);
  const [encaisserSaving, setEncaisserSaving] = useState(false);
  const [encaisserPaymentMethod, setEncaisserPaymentMethod] = useState('cash');
  const [encaisserAmount, setEncaisserAmount] = useState('');
  // Mobile Money : opérateur + n° de transaction (obligatoire), pour rapprocher la caisse des relevés
  const [encaisserMomo, setEncaisserMomo] = useState({ operateur: 'mtn', reference: '' });
  const [encaisserTente, setEncaisserTente] = useState(false);
  // Date réelle du versement (un acompte peut avoir été reçu avant la saisie).
  const [encaisserDate, setEncaisserDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deletingPaymentId, setDeletingPaymentId] = useState(null);
  const [privilegeCardSaving, setPrivilegeCardSaving] = useState(false);
  const [associateCardDialogOpen, setAssociateCardDialogOpen] = useState(false);
  const [associateCardNumber, setAssociateCardNumber] = useState('');
  const [emailData, setEmailData] = useState({
    recipient_email: '',
    custom_message: ''
  });
  const [newItem, setNewItem] = useState({
    description: '',
    quantity: 1,
    unit_price: 0,
    product_reference: ''
  });

  // Factures voisines, pour passer de l'une a l'autre sans revenir a la liste
  const [voisines, setVoisines] = useState({ previous: null, next: null });

  useEffect(() => {
    if (id) {
      fetchInvoice();
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let annule = false;
    invoicesAPI.neighbors(id)
      .then((res) => { if (!annule) setVoisines(res.data || { previous: null, next: null }); })
      .catch(() => { if (!annule) setVoisines({ previous: null, next: null }); });
    return () => { annule = true; };
  }, [id]);

  // La liste va de la plus recente a la plus ancienne : « precedent » remonte
  // vers la plus recente, « suivant » descend vers la plus ancienne.
  const boutonNav = (sens, taille = 'medium') => {
    const voisine = sens === 'precedent' ? voisines.previous : voisines.next;
    const vide = sens === 'precedent' ? 'Aucune facture plus récente' : 'Aucune facture plus ancienne';
    const titre = voisine
      ? `Facture ${sens === 'precedent' ? 'précédente' : 'suivante'} — ${voisine.invoice_number}`
      : vide;
    return (
      <Tooltip title={titre}>
        <span>
          <IconButton
            size={taille}
            onClick={() => voisine && navigate(`/invoices/${voisine.id}`)}
            disabled={!voisine}
            sx={{ bgcolor: 'grey.100', '&:hover': { bgcolor: 'grey.200' } }}
          >
            {sens === 'precedent' ? <NavigateBefore /> : <NavigateNext />}
          </IconButton>
        </span>
      </Tooltip>
    );
  };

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

  const fetchInvoice = async () => {
    setLoading(true);
    try {
      const response = await invoicesAPI.get(id);
      setInvoice(response.data);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadInvoiceError'), { variant: 'error' });
      navigate('/invoices');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = () => {
    navigate(`/invoices/${id}/edit`);
  };

  const handleDelete = async () => {
    if (window.confirm(t('invoices:messages.deleteConfirmation'))) {
      try {
        await invoicesAPI.delete(id);
        enqueueSnackbar(t('invoices:messages.invoiceDeletedSuccess'), { variant: 'success' });
        navigate('/invoices');
      } catch (error) {
        enqueueSnackbar(t('invoices:messages.deleteError'), { variant: 'error' });
      }
    }
  };

  const handleSend = async () => {
    try {
      const response = await invoicesAPI.send(id);
      setInvoice(response.data.invoice || response.data);
      enqueueSnackbar(t('invoices:messages.invoiceSentSuccess'), { variant: 'success' });
      setSendDialogOpen(false);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.sendError'), { variant: 'error' });
    }
  };

  const handleTogglePrivilegeCard = async (enable, extra = {}) => {
    setPrivilegeCardSaving(true);
    try {
      const response = await invoicesAPI.togglePrivilegeCard(id, { enable, ...extra });
      setInvoice(response.data);
      enqueueSnackbar(
        enable ? 'Réduction carte privilège appliquée' : 'Réduction carte privilège annulée',
        { variant: 'success' }
      );
      setAssociateCardDialogOpen(false);
      setAssociateCardNumber('');
    } catch (error) {
      if (error.response?.status === 409 && error.response?.data?.needs_association) {
        setAssociateCardDialogOpen(true);
      } else {
        enqueueSnackbar(error.response?.data?.error || 'Erreur lors de la mise à jour de la carte privilège', { variant: 'error' });
      }
    } finally {
      setPrivilegeCardSaving(false);
    }
  };

  const handleConfirmAssociateCard = () => {
    handleTogglePrivilegeCard(true, {
      associate_card: true,
      privilege_card_number: associateCardNumber,
    });
  };

  const handleSendEmail = async () => {
    if (!emailData.recipient_email) {
      enqueueSnackbar(t('invoices:messages.emailRequired') || 'Email destinataire requis', { variant: 'error' });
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
      enqueueSnackbar(response.data.message || t('invoices:messages.emailSent') || 'Email envoyé avec succès', { variant: 'success' });
      setSendEmailDialogOpen(false);
      setEmailData({ recipient_email: '', custom_message: '' });
    } catch (error) {
      console.error('Error sending email:', error);
      enqueueSnackbar(
        error.response?.data?.error || t('invoices:messages.emailError') || 'Erreur lors de l\'envoi de l\'email',
        { variant: 'error' }
      );
    } finally {
      setSendingEmail(false);
    }
  };


  const handleAddItem = async () => {
    try {
      const response = await invoicesAPI.addItem(id, newItem);
      await fetchInvoice(); // Reload to get updated totals
      enqueueSnackbar(t('invoices:messages.itemAddedSuccess'), { variant: 'success' });
      setAddItemDialogOpen(false);
      setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '' });
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.addItemError'), { variant: 'error' });
    }
  };

  const handleGeneratePDF = async (action = 'download') => {
    setGeneratingPdf(true);
    try {
      const pdfBlob = await generateInvoicePDF(invoice, selectedTemplate);

      if (action === 'download') {
        downloadPDF(pdfBlob, `facture-${invoice.invoice_number}.pdf`);
        enqueueSnackbar(t('invoices:messages.pdfDownloadedSuccess'), { variant: 'success' });
      } else if (action === 'preview') {
        openPDFInNewTab(pdfBlob);
      } else if (action === 'print') {
        // Ouvrir le PDF dans une nouvelle fenêtre et déclencher l'impression
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const printWindow = window.open(pdfUrl, '_blank');

        if (printWindow) {
          printWindow.onload = () => {
            printWindow.print();
            // Libérer l'URL après impression
            setTimeout(() => URL.revokeObjectURL(pdfUrl), 100);
          };
          enqueueSnackbar(t('invoices:messages.printWindowOpened'), { variant: 'success' });
        } else {
          enqueueSnackbar(t('invoices:messages.cannotOpenPrintWindow'), { variant: 'error' });
        }
      }

      setPdfDialogOpen(false);
    } catch (error) {
      console.error('Error generating PDF:', error);
      enqueueSnackbar(t('invoices:messages.pdfGenerationError'), { variant: 'error' });
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePrintReceipt = async (action) => {
    setGeneratingReceipt(true);
    try {
      const response = await invoicesAPI.getReceiptPDF(id);
      const pdfBlob = response.data;
      const filename = `recu-${invoice.invoice_number}.pdf`;

      if (action === 'download') {
        const url = window.URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => window.URL.revokeObjectURL(url), 100);
      } else if (action === 'preview' || action === 'print') {
        const url = window.URL.createObjectURL(pdfBlob);
        const printWindow = window.open(url, '_blank');

        if (printWindow && action === 'print') {
          printWindow.onload = () => {
            printWindow.print();
          };
        }
      }

      setReceiptModalOpen(false);
    } catch (error) {
      console.error('Error printing receipt:', error);
      enqueueSnackbar('Erreur lors de la génération du reçu', { variant: 'error' });
    } finally {
      setGeneratingReceipt(false);
    }
  };

  const getStatusIcon = (status) => {
    const icons = {
      draft: <Edit color="action" />,
      sent: <Send color="info" />,
      paid: <CheckCircle color="success" />,
      overdue: <Warning color="error" />,
      cancelled: <Block color="error" />,
    };
    return icons[status] || null;
  };

  const isOverdue = () => {
    if (!invoice?.due_date || invoice.status === 'paid') return false;
    return new Date(invoice.due_date) < new Date() && invoice.status === 'sent';
  };

  const balanceDue = invoice ? parseFloat(invoice.balance_due ?? invoice.total_amount) || 0 : 0;
  const fmtMoney = (v) => formatMoney(v, invoice?.currency || 'XAF');
  const MODES_PAIEMENT = { cash: 'Espèces', mobile_money: 'Mobile Money', bank_transfer: 'Virement', check: 'Chèque', insurance: 'Assurance', credit_card: 'Carte', other: 'Autre' };
  const libelleMode = (p) => [MODES_PAIEMENT[p.payment_method] || p.payment_method, p.reference_number].filter(Boolean).join(' · ');
  // Même condition partout (desktop, mobile, sous-traitance) : il reste quelque chose à encaisser.
  const canEncaisser = !!invoice && invoice.status !== 'paid' && invoice.status !== 'cancelled' && invoice.status !== 'draft' && balanceDue > 0;

  const handleOpenEncaisser = () => {
    setEncaisserAmount(String(balanceDue));
    setEncaisserDate(new Date().toISOString().slice(0, 10));
    setEncaisserMomo({ operateur: 'mtn', reference: '' });
    setEncaisserTente(false);
    setEncaisserDialogOpen(true);
  };

  const handleEncaisser = async () => {
    const amount = parseFloat(encaisserAmount);
    if (!amount || amount <= 0) {
      enqueueSnackbar('Le montant doit être positif', { variant: 'warning' });
      return;
    }
    if (amount > balanceDue) {
      enqueueSnackbar(`Le montant dépasse le solde dû (${fmtMoney(balanceDue)})`, { variant: 'warning' });
      return;
    }
    if (encaisserPaymentMethod === 'mobile_money' && !encaisserMomo.reference.trim()) {
      setEncaisserTente(true);
      enqueueSnackbar('Indiquez le n° de transaction Mobile Money', { variant: 'warning' });
      return;
    }
    setEncaisserSaving(true);
    try {
      const response = await invoicesAPI.markPaid(id, {
        payment_method: encaisserPaymentMethod, amount, payment_date: encaisserDate || undefined,
        ...(encaisserPaymentMethod === 'mobile_money'
          ? { reference_number: referenceMobileMoney(encaisserMomo.operateur, encaisserMomo.reference) } : {}),
      });
      setInvoice(response.data);
      setEncaisserDialogOpen(false);
      enqueueSnackbar(
        amount < balanceDue ? 'Acompte enregistré' : 'Facture encaissée avec succès',
        { variant: 'success' }
      );
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || 'Erreur lors de l\'encaissement', { variant: 'error' });
    } finally {
      setEncaisserSaving(false);
    }
  };

  const handleDeletePayment = async (paymentId) => {
    setDeletingPaymentId(paymentId);
    try {
      const response = await invoicesAPI.deletePayment(id, paymentId);
      setInvoice(response.data);
      enqueueSnackbar('Paiement supprimé', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || 'Erreur lors de la suppression du paiement', { variant: 'error' });
    } finally {
      setDeletingPaymentId(null);
    }
  };

  const getDaysOverdue = () => {
    return 0;
  };

  const MobileInvoiceInfoCard = ({ invoice }) => (
    <Card sx={{
      mb: 1.5,
      borderRadius: 3,
      boxShadow: theme => theme.palette.mode === 'dark'
        ? '4px 4px 12px rgba(0,0,0,0.4), -2px -2px 10px rgba(255,255,255,0.05)'
        : '6px 6px 16px rgba(0,0,0,0.1), -4px -4px 12px rgba(255,255,255,0.9)',
      border: theme => `1px solid ${alpha(theme.palette.divider, 0.08)}`,
      overflow: 'hidden',
      transition: 'all 0.3s ease'
    }}>
      <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={1}>
          <Box flex={1} mr={1}>
            <Typography variant="h6" sx={{
              fontSize: '0.9rem',
              fontWeight: 700,
              mb: 0.25,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
              color: 'text.primary'
            }}>
              {invoice.title}
            </Typography>
            <Typography variant="caption" sx={{
              fontSize: '0.7rem',
              color: 'text.secondary',
              fontWeight: 500,
              letterSpacing: '0.02em'
            }}>
              {invoice.invoice_number}
            </Typography>
          </Box>
          <Chip
            icon={getStatusIcon(invoice.status)}
            label={getInvoicePatientStatusLabel(invoice)}
            color={getStatusColor(invoice.status)}
            size="small"
            sx={{
              fontSize: '0.65rem',
              height: 22,
              fontWeight: 600,
              '& .MuiChip-icon': { fontSize: '0.9rem' }
            }}
          />
        </Box>

        {invoice.description && (
          <Typography variant="body2" sx={{
            fontSize: '0.75rem',
            color: 'text.secondary',
            mb: 1,
            lineHeight: 1.4,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden'
          }}>
            {invoice.description}
          </Typography>
        )}

        <Divider sx={{ my: 1 }} />

        <Stack direction="row" spacing={0.5} justifyContent="center">
          <IconButton
            size="small"
            onClick={() => setPdfDialogOpen(true)}
            sx={{
              bgcolor: 'primary.50',
              color: 'primary.main',
              width: 32,
              height: 32,
              borderRadius: 1,
              '&:hover': {
                bgcolor: 'primary.main',
                color: 'white',
                transform: 'translateY(-2px)',
                boxShadow: '0 4px 8px rgba(25, 118, 210, 0.25)'
              },
              transition: 'all 0.2s'
            }}
          >
            <PictureAsPdf sx={{ fontSize: '1.1rem' }} />
          </IconButton>
          <Tooltip
            title={
              !invoice.client
                ? t('invoices:tooltips.noClientAssigned', 'Aucun client associé à cette facture')
                : !invoice.client?.email
                  ? t('invoices:tooltips.noClientEmail', 'Le client n\'a pas d\'adresse email')
                  : t('invoices:tooltips.sendEmail', 'Envoyer par e-mail')
            }
            arrow
          >
            <span>
              <IconButton
                size="small"
                onClick={() => {
                  const defaultMessage = t('invoices:dialogs.sendEmail.defaultMessage', {
                    name: invoice.client?.name || 'Client',
                    number: invoice.invoice_number
                  });
                  setEmailData({
                    recipient_email: invoice.client?.email || '',
                    custom_message: defaultMessage
                  });
                  setSendEmailDialogOpen(true);
                }}
                disabled={!invoice.client?.email}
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
          {isAdmin && (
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
          )}
          {invoice.status === 'draft' && (
            <IconButton
              size="small"
              onClick={() => setSendDialogOpen(true)}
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
    <Box p={{ xs: 1.5, sm: 2, md: 3 }}>
      {/* Navigation entre factures sur mobile : l'en-tête ci-dessous est masqué */}
      <Box sx={{
        mb: 1.5, display: { xs: 'flex', md: 'none' },
        alignItems: 'center', justifyContent: 'space-between', gap: 1,
      }}>
        {boutonNav('precedent', 'small')}
        <Typography variant="body2" color="text.secondary" noWrap sx={{ flex: 1, textAlign: 'center' }}>
          {invoice.invoice_number}
        </Typography>
        {boutonNav('suivant', 'small')}
      </Box>
      {/* Mobile : l'en-tête desktop est masqué, l'encaissement reste à portée de pouce */}
      {canEncaisser && (
        <Button
          fullWidth variant="contained" color="success" startIcon={<Payment />}
          onClick={handleOpenEncaisser}
          sx={{ mb: 1.5, display: { xs: 'flex', md: 'none' }, textTransform: 'none', fontWeight: 600 }}
        >
          Encaisser · {fmtMoney(balanceDue)}
        </Button>
      )}

      {/* Header - Caché sur mobile (géré par top navbar) */}
      <Box sx={{ mb: 3, display: { xs: 'none', md: 'flex' }, justifyContent: 'space-between', alignItems: 'center' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <IconButton
            onClick={() => navigate('/invoices')}
            sx={{
              bgcolor: 'grey.100',
              '&:hover': { bgcolor: 'grey.200' }
            }}
          >
            <ArrowBack />
          </IconButton>
          {boutonNav('precedent')}
          {boutonNav('suivant')}
          <Typography variant="h4" sx={{ fontSize: '1.4rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
            {invoice.invoice_number}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2 }}>
          {canEncaisser && (
            <Button
              variant="contained"
              color="success"
              startIcon={<Payment />}
              onClick={handleOpenEncaisser}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              Encaisser
            </Button>
          )}
          <Button
            data-testid="invoice-btn-open-pdf"
            variant="outlined"
            startIcon={<PictureAsPdf />}
            onClick={() => setPdfDialogOpen(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.generatePdf')}
          </Button>
          <Button
            variant="outlined"
            color="primary"
            startIcon={<Receipt />}
            onClick={() => setReceiptModalOpen(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Imprimer le reçu
          </Button>
          <Tooltip
            title={
              !invoice.client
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
                    custom_message: `Bonjour ${invoice.client?.name || 'Client'},

Veuillez trouver ci-joint votre facture ${invoice.invoice_number}.

Le PDF de votre facture est joint à cet email.

Pour toute question, n'hésitez pas à nous contacter.

Cordialement`
                  });
                  setSendEmailDialogOpen(true);
                }}
                disabled={!invoice.client?.email}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
              >
                {t('invoices:buttons.sendEmail')}
              </Button>
            </span>
          </Tooltip>
          {isAdmin && (
          <Button
            variant="outlined"
            startIcon={<Edit />}
            onClick={handleEdit}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.edit')}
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
            <MenuItem onClick={() => setAddItemDialogOpen(true)} disabled={invoice.status !== 'draft'}>
              <Add fontSize="small" sx={{ mr: 1 }} />
              {t('invoices:buttons.addItem')}
            </MenuItem>
            {isAdmin && (
              <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
                <Delete fontSize="small" sx={{ mr: 1 }} />
                {t('invoices:buttons.delete')}
              </MenuItem>
            )}
          </Menu>
        </Box>
      </Box>

      {isMobile ? (
        <Box>
          <MobileInvoiceInfoCard invoice={invoice} />

          {/* Client Info Mobile */}
          {invoice.client ? (
            <Card sx={{
              mb: 2,
              borderRadius: 3,
              boxShadow: theme => theme.palette.mode === 'dark'
                ? '4px 4px 12px rgba(0,0,0,0.4), -2px -2px 10px rgba(255,255,255,0.05)'
                : '6px 6px 16px rgba(0,0,0,0.1), -4px -4px 12px rgba(255,255,255,0.9)',
              border: theme => `1px solid ${alpha(theme.palette.divider, 0.08)}`,
              transition: 'all 0.3s ease'
            }}>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                  {invoice.is_subcontractor_invoice ? 'Laboratoire Sous-traitant' : t('invoices:labels.client')}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1.5 }}>
                  <Avatar sx={{ bgcolor: 'grey.100', color: 'text.secondary', width: 32, height: 32 }}>
                    {invoice.is_subcontractor_invoice ? <Business fontSize="small" /> : <Person fontSize="small" />}
                  </Avatar>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      {invoice.client.name || t('invoices:labels.clientWithoutName')}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                      {invoice.client.email || t('invoices:labels.noEmail')}
                    </Typography>
                  </Box>
                </Box>
                {!invoice.is_subcontractor_invoice && (
                  <Box sx={{ mb: 1.5 }}>
                    <ProvenanceChips patientId={invoice.client.id} dense />
                  </Box>
                )}
                {!invoice.is_subcontractor_invoice && (
                  <Stack spacing={1.5} sx={{ mb: 1.5 }}>
                    <RelancesEnAttente patientId={invoice.client.id} invoiceId={invoice.id} />
                    <InvoiceCrmPanel invoiceId={invoice.id} total={invoice.total_amount} />
                  </Stack>
                )}
                <Button
                  fullWidth
                  variant="outlined"
                  size="small"
                  onClick={() => navigate(ficheClient(invoice))}
                  sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.875rem' }}
                >
                  {t('invoices:buttons.viewClient')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card sx={{
              mb: 2,
              borderRadius: 3,
              boxShadow: theme => theme.palette.mode === 'dark'
                ? '4px 4px 12px rgba(0,0,0,0.4), -2px -2px 10px rgba(255,255,255,0.05)'
                : '6px 6px 16px rgba(0,0,0,0.1), -4px -4px 12px rgba(255,255,255,0.9)',
              border: '2px dashed',
              borderColor: 'warning.main',
              transition: 'all 0.3s ease'
            }}>
              <CardContent sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                  <Warning color="warning" fontSize="small" />
                  <Typography variant="body2" color="warning.main" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                    {invoice.is_subcontractor_invoice ? 'Aucun sous-traitant associé' : t('invoices:labels.noClientAssociated')}
                  </Typography>
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                  {invoice.is_subcontractor_invoice ? 'Cette facture n\'a pas de sous-traitant associé.' : t('invoices:labels.noClientDescription')}
                </Typography>
              </CardContent>
            </Card>
          )}

          {/* Financial Summary Mobile - Ultra Compact */}
          <Card sx={{
            mb: 1.5,
            borderRadius: '6px',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: 'none',
            overflow: 'hidden'
          }}>
            <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Stack spacing={0.75}>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary', fontWeight: 500 }}>
                    {t('invoices:labels.subtotal')}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: '0.85rem', color: 'text.primary', fontWeight: 700 }}>
                    {formatCurrency(invoice.subtotal || 0)}
                  </Typography>
                </Box>
                {invoice.tax_amount > 0 && (
                  <Box display="flex" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary', fontWeight: 500 }}>
                      {t('invoices:labels.taxes')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontSize: '0.85rem', color: 'text.primary', fontWeight: 700 }}>
                      {formatCurrency(invoice.tax_amount || 0)}
                    </Typography>
                  </Box>
                )}
                {invoice.global_discount_amount > 0 && (
                  <Box display="flex" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary', fontWeight: 500 }}>
                      {invoice.global_discount_label || 'Remise'}
                    </Typography>
                    <Typography variant="body2" sx={{ fontSize: '0.85rem', color: 'success.main', fontWeight: 700 }}>
                      −{formatCurrency(invoice.global_discount_amount)}
                    </Typography>
                  </Box>
                )}
                <Divider sx={{ borderColor: 'divider', my: 0.5 }} />
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.primary', fontWeight: 700 }}>
                    {t('invoices:labels.total')}
                  </Typography>
                  <Typography variant="h6" sx={{ fontSize: '1.1rem', color: 'text.primary', fontWeight: 800, letterSpacing: '-0.02em' }}>
                    {formatCurrency(invoice.total_amount || 0)}
                  </Typography>
                </Box>
              </Stack>
            </CardContent>
          </Card>

          {/* Items Table Mobile - Compact */}
          <Card sx={{
            mb: 1.5,
            borderRadius: 3,
            boxShadow: theme => theme.palette.mode === 'dark'
              ? '4px 4px 12px rgba(0,0,0,0.4), -2px -2px 10px rgba(255,255,255,0.05)'
              : '6px 6px 16px rgba(0,0,0,0.1), -4px -4px 12px rgba(255,255,255,0.9)',
            border: theme => `1px solid ${alpha(theme.palette.divider, 0.08)}`,
            transition: 'all 0.3s ease'
          }}>
            <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Typography variant="subtitle2" sx={{ fontSize: '0.85rem', fontWeight: 700, mb: 1, color: 'text.primary' }}>
                {t('invoices:labels.itemsCount', { count: invoice.items?.length || 0 })}
              </Typography>
              {invoice.items?.map((item, index) => (
                <Box key={index} sx={{
                  mb: 1,
                  pb: 1,
                  borderBottom: index < invoice.items.length - 1 ? '1px solid' : 'none',
                  borderColor: 'rgba(0,0,0,0.06)'
                }}>
                  <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.5}>
                    {item.product ? (
                      <Typography
                        variant="body2"
                        sx={{
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          color: 'primary.main',
                          cursor: 'pointer',
                          '&:hover': { textDecoration: 'underline' }
                        }}
                        onClick={() => navigate(`/products/${item.product}`)}
                      >
                        {item.product_reference || 'REF-?'}
                      </Typography>
                    ) : (
                      <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'primary.main' }}>
                        {item.product_reference || 'REF-?'}
                      </Typography>
                    )}
                    <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 700, color: 'text.primary' }}>
                      {formatCurrency(item.total_price)}
                    </Typography>
                  </Box>
                  <Typography variant="body2" sx={{
                    fontSize: '0.75rem',
                    color: 'text.secondary',
                    mb: 0.25,
                    display: '-webkit-box',
                    WebkitLineClamp: 1,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}>
                    {item.description}
                  </Typography>
                  <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.disabled' }}>
                    {item.quantity} {UNIT_LABELS[item.unit_of_measure] || item.unit_of_measure} × {formatCurrency(item.unit_price)}
                  </Typography>
                </Box>
              ))}
              {(!invoice.items || invoice.items.length === 0) && (
                <Box sx={{ textAlign: 'center', py: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                  <Typography color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                    {t('invoices:labels.noItems')}
                  </Typography>
                </Box>
              )}
            </CardContent>
          </Card>

          {/* Dates Mobile - Compact */}
          <Card sx={{
            mb: 1.5,
            borderRadius: 3,
            boxShadow: theme => theme.palette.mode === 'dark'
              ? '4px 4px 12px rgba(0,0,0,0.4), -2px -2px 10px rgba(255,255,255,0.05)'
              : '6px 6px 16px rgba(0,0,0,0.1), -4px -4px 12px rgba(255,255,255,0.9)',
            border: theme => `1px solid ${alpha(theme.palette.divider, 0.08)}`,
            transition: 'all 0.3s ease'
          }}>
            <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Typography variant="subtitle2" sx={{ fontSize: '0.85rem', fontWeight: 700, mb: 1, color: 'text.primary' }}>
                {t('invoices:labels.datesLabel')}
              </Typography>
              <Stack spacing={0.5}>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary' }}>
                    {t('invoices:labels.creationDate')}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    {/* Heure exacte : elle sert a departager les factures du
                        meme jour et a distinguer permanence et garde. */}
                    {formatDate(invoice.created_at)} à {formatTime(invoice.created_at)}
                  </Typography>
                </Box>

                {invoice.payment_date && (
                  <Box display="flex" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary' }}>
                      {t('invoices:labels.paymentDate')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'success.main' }}>
                      {formatDate(invoice.payment_date)}
                    </Typography>
                  </Box>
                )}
                {(invoice.sent_at || invoice.sent_date) && (
                  <Box display="flex" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'text.secondary' }}>
                      {t('invoices:labels.sentDateLabel', 'Date d\'envoi')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'info.main' }}>
                      {formatDate(invoice.sent_at || invoice.sent_date)}
                    </Typography>
                  </Box>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {/* Main Content */}
          <Grid item xs={12} md={8}>
            {/* Invoice Info */}
            <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent>
                <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                  {t('invoices:labels.generalInformation')}
                </Typography>
                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <Typography variant="h5" sx={{ mb: 2, fontWeight: 600 }}>
                      {invoice.title}
                    </Typography>
                  </Grid>
                  {invoice.description && (
                    <Grid item xs={12}>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          {t('invoices:labels.description')}
                        </Typography>
                        <Typography>{invoice.description}</Typography>
                      </Box>
                    </Grid>
                  )}
                </Grid>
              </CardContent>
            </Card>

            {/* Items Table */}
            <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600 }}>
                    {t('invoices:labels.billedItems')}
                  </Typography>
                  <Button
                    size="small"
                    startIcon={<Add />}
                    onClick={() => setAddItemDialogOpen(true)}
                    disabled={invoice.status !== 'draft'}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                  >
                    {t('invoices:buttons.addItem')}
                  </Button>
                </Box>
                <TableContainer component={Paper} sx={{ borderRadius: 2 }}>
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 600 }}>{t('invoices:columns.reference')}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{t('invoices:columns.description')}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>Unité</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.quantity')}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.unitPrice')}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.total')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {invoice.items?.map((item, index) => (
                        <TableRow key={index} hover>
                          <TableCell>
                            {item.product ? (
                              <Box
                                component="span"
                                sx={{
                                  cursor: 'pointer',
                                  color: 'primary.main',
                                  fontWeight: 600,
                                  '&:hover': {
                                    textDecoration: 'underline'
                                  }
                                }}
                                onClick={() => navigate(`/products/${item.product}`)}
                                title={t('invoices:tooltips.clickProductDetails')}
                              >
                                {item.product_reference || '-'}
                              </Box>
                            ) : (
                              item.product_reference || '-'
                            )}
                          </TableCell>
                          <TableCell>
                            {item.product ? (
                              <Box
                                component="span"
                                sx={{
                                  cursor: 'pointer',
                                  color: 'primary.main',
                                  '&:hover': {
                                    textDecoration: 'underline'
                                  }
                                }}
                                onClick={() => navigate(`/products/${item.product}`)}
                                title={t('invoices:tooltips.clickProductDetails')}
                              >
                                {item.description}
                              </Box>
                            ) : (
                              item.description
                            )}
                          </TableCell>
                          <TableCell>{UNIT_LABELS[item.unit_of_measure] || item.unit_of_measure}</TableCell>
                          <TableCell align="right">{item.quantity}</TableCell>
                          <TableCell align="right">{formatCurrency(item.unit_price)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600 }}>{formatCurrency(item.total_price)}</TableCell>
                        </TableRow>
                      ))}
                      {(!invoice.items || invoice.items.length === 0) && (
                        <TableRow>
                          <TableCell colSpan={5} align="center" sx={{ py: 3 }}>
                            <Typography color="text.secondary">
                              {t('invoices:labels.noItemsInInvoice')}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </CardContent>
            </Card>

            {/* Financial Summary */}
            <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent>
                <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                  {t('invoices:labels.financialSummary')}
                </Typography>
                {(() => {
                  const cells = 1 + (invoice.tax_amount > 0 ? 1 : 0) + (invoice.global_discount_amount > 0 ? 1 : 0) + 1;
                  const sm = Math.floor(12 / cells);
                  return (
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={sm}>
                    <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'primary.50', borderRadius: 1 }}>
                      <Typography variant="h4" color="primary" sx={{ fontWeight: 600 }}>
                        {formatCurrency(invoice.subtotal || 0)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t('invoices:labels.subtotal')}
                      </Typography>
                    </Box>
                  </Grid>
                  {invoice.tax_amount > 0 && (
                    <Grid item xs={12} sm={sm}>
                      <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'warning.50', borderRadius: 1 }}>
                        <Typography variant="h4" color="warning.main" sx={{ fontWeight: 600 }}>
                          {formatCurrency(invoice.tax_amount || 0)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t('invoices:labels.taxes')}
                        </Typography>
                      </Box>
                    </Grid>
                  )}
                  {invoice.global_discount_amount > 0 && (
                    <Grid item xs={12} sm={sm}>
                      <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'error.50', borderRadius: 1, border: '1px dashed', borderColor: 'error.light' }}>
                        <Typography variant="h4" color="error.main" sx={{ fontWeight: 600 }}>
                          −{formatCurrency(invoice.global_discount_amount)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                          {invoice.global_discount_label || 'Remise / Coupon'}
                        </Typography>
                      </Box>
                    </Grid>
                  )}
                  <Grid item xs={12} sm={sm}>
                    <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                      <Typography variant="h4" color="success.main" sx={{ fontWeight: 600 }}>
                        {formatCurrency(invoice.total_amount || 0)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t('invoices:labels.total')}
                      </Typography>
                    </Box>
                  </Grid>
                </Grid>
                  );
                })()}
              </CardContent>
            </Card>
          </Grid>

          {/* Sidebar */}
          <Grid item xs={12} md={4}>
            {/* Client Info */}
            {invoice.client ? (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                    {invoice.is_subcontractor_invoice ? 'Laboratoire Sous-traitant' : t('invoices:labels.client')}
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                    <Avatar sx={{ bgcolor: 'grey.100', color: 'text.secondary' }}>
                      {invoice.is_subcontractor_invoice ? <Business /> : <Person />}
                    </Avatar>
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                        {invoice.client.name || (invoice.is_subcontractor_invoice ? 'Sous-traitant sans nom' : t('invoices:labels.clientWithoutName'))}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {invoice.client.email || t('invoices:labels.noEmail')}
                      </Typography>
                    </Box>
                  </Box>
                  {!invoice.is_subcontractor_invoice && (
                    <Box sx={{ mb: 1.5 }}>
                      <ProvenanceChips patientId={invoice.client.id} dense />
                    </Box>
                  )}
                  {!invoice.is_subcontractor_invoice && (
                    <Stack spacing={1.5} sx={{ mb: 1.5 }}>
                      <RelancesEnAttente patientId={invoice.client.id} invoiceId={invoice.id} />
                      <InvoiceCrmPanel invoiceId={invoice.id} total={invoice.total_amount} />
                    </Stack>
                  )}
                  <Button
                    fullWidth
                    variant="outlined"
                    onClick={() => navigate(ficheClient(invoice))}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                    startIcon={<Person />}
                  >
                    {t('invoices:buttons.viewClient')}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)', border: '2px dashed', borderColor: 'warning.light' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                    <Avatar sx={{ bgcolor: 'warning.light' }}>
                      <Warning color="warning" />
                    </Avatar>
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 600, color: 'warning.main' }}>
                        {invoice.is_subcontractor_invoice ? 'Aucun sous-traitant associé' : t('invoices:labels.noClientLinked')}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {invoice.is_subcontractor_invoice ? 'Cette facture n\'a pas de sous-traitant' : t('invoices:labels.noClientLinkedMessage')}
                      </Typography>
                    </Box>
                  </Box>
                  {isAdmin && (
                  <Button
                    fullWidth
                    variant="outlined"
                    color="warning"
                    onClick={handleEdit}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                  >
                    {t('invoices:buttons.linkClient')}
                  </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Badge sous-traitance */}
            {invoice.is_subcontractor_invoice && (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)', border: '1px solid', borderColor: 'warning.light', bgcolor: 'warning.50' }}>
                <CardContent>
                  <Box display="flex" alignItems="center" gap={1} mb={1}>
                    <Business color="warning" />
                    <Typography variant="subtitle2" color="warning.dark" fontWeight={700}>
                      Facture sous-traitance
                    </Typography>
                    <Chip label={invoice.status === 'sent' ? 'En attente' : 'Encaissée'} size="small" color={invoice.status === 'sent' ? 'warning' : 'success'} />
                  </Box>
                  {invoice.subcontractor_name && (
                    <Typography variant="body2" color="text.secondary" mb={1}>
                      Labo : <strong>{invoice.subcontractor_name}</strong>
                    </Typography>
                  )}
                  {invoice.subcontractor_id && (
                    <Button
                      fullWidth
                      size="small"
                      variant="outlined"
                      color="warning"
                      startIcon={<Business />}
                      onClick={() => navigate(`/healthcare/laboratory/subcontractors/${invoice.subcontractor_id}`)}
                      sx={{ borderRadius: 2, textTransform: 'none', mt: 0.5 }}
                    >
                      Voir le sous-traitant
                    </Button>
                  )}
                  {canEncaisser && (
                    <Button
                      fullWidth
                      variant="contained"
                      color="success"
                      startIcon={<Payment />}
                      onClick={handleOpenEncaisser}
                      sx={{ borderRadius: 2, textTransform: 'none', mt: 1 }}
                    >
                      Encaisser maintenant
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Badge Carte Privilège */}
            {invoice.privilege_card_usage && (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)', border: '1px solid', borderColor: 'success.light', bgcolor: 'success.50' }}>
                <CardContent>
                  <Box display="flex" alignItems="center" gap={1} mb={1}>
                    <Loyalty color="success" />
                    <Typography variant="subtitle2" color="success.dark" fontWeight={700}>
                      Carte Privilège utilisée
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary">
                    Utilisée par : <strong>{invoice.privilege_card_usage.used_by_name}</strong>
                    {invoice.privilege_card_usage.used_by_relationship && (
                      <> ({invoice.privilege_card_usage.used_by_relationship})</>
                    )}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Réduction appliquée : <strong>{fmtMoney(invoice.privilege_card_usage.discount_amount)}</strong>
                  </Typography>
                  {invoice.privilege_card_toggle_available && (
                    <Button
                      size="small"
                      color="warning"
                      variant="outlined"
                      disabled={privilegeCardSaving}
                      onClick={() => handleTogglePrivilegeCard(false)}
                      sx={{ mt: 1.5, textTransform: 'none' }}
                    >
                      Annuler la réduction
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            {!invoice.privilege_card_usage && invoice.privilege_card_toggle_available && (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Box display="flex" alignItems="center" gap={1} mb={1}>
                    <Loyalty color="disabled" />
                    <Typography variant="subtitle2" fontWeight={700}>
                      Carte Privilège
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    Le patient s'est rappelé de sa carte privilège ? Vous pouvez appliquer la réduction sur cette facture.
                  </Typography>
                  <Button
                    size="small"
                    color="success"
                    variant="outlined"
                    disabled={privilegeCardSaving}
                    onClick={() => handleTogglePrivilegeCard(true)}
                    sx={{ textTransform: 'none' }}
                  >
                    Activer la carte privilège
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Dates */}
            <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent>
                <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                  {t('invoices:labels.importantDates')}
                </Typography>
                <List dense>
                  <ListItem>
                    <ListItemIcon>
                      <CalendarToday color="action" />
                    </ListItemIcon>
                    <ListItemText
                      primary={t('invoices:labels.creationDateLabel')}
                      secondary={`${formatDate(invoice.created_at)} à ${formatTime(invoice.created_at)}`}
                    />
                  </ListItem>

                  {invoice.payment_date && (
                    <ListItem>
                      <ListItemIcon>
                        <Payment color="success" />
                      </ListItemIcon>
                      <ListItemText
                        primary={t('invoices:labels.paymentDateLabel')}
                        secondary={formatDate(invoice.payment_date)}
                      />
                    </ListItem>
                  )}
                  {(invoice.sent_at || invoice.sent_date) && (
                    <ListItem>
                      <ListItemIcon>
                        <Send color="info" />
                      </ListItemIcon>
                      <ListItemText
                        primary={t('invoices:labels.sentDateLabel', 'Date d\'envoi')}
                        secondary={formatDate(invoice.sent_at || invoice.sent_date)}
                      />
                    </ListItem>
                  )}
                  <ListItem>
                    <ListItemIcon>
                      <Edit color="action" />
                    </ListItemIcon>
                    <ListItemText
                      primary={t('invoices:labels.lastUpdate')}
                      secondary={`${formatDate(invoice.updated_at)} à ${formatTime(invoice.updated_at)}`}
                    />
                  </ListItem>
                </List>
              </CardContent>
            </Card>

            {/* Payment Info */}
            {(invoice.status === 'paid' || invoice.payments?.length > 0) && (
              <Card sx={{ mb: 3, borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography variant="h6" sx={{ fontWeight: 600 }}>
                      {t('invoices:labels.paymentInfo')}
                    </Typography>
                    {balanceDue > 0 && (
                      <Chip
                        size="small"
                        color="warning"
                        label={`Solde dû : ${fmtMoney(balanceDue)}`}
                      />
                    )}
                  </Box>

                  {invoice.payments?.length > 0 ? (
                    <List dense>
                      {invoice.payments.map(p => {
                        const ageMinutes = (Date.now() - new Date(p.created_at).getTime()) / 60000;
                        const canDelete = ageMinutes <= 30;
                        return (
                          <ListItem
                            key={p.id}
                            secondaryAction={
                              <Tooltip title={canDelete ? 'Supprimer ce paiement' : "Ce paiement date de plus de 30 min, il ne peut plus être supprimé"}>
                                <span>
                                  <IconButton
                                    edge="end"
                                    size="small"
                                    color="error"
                                    disabled={!canDelete || deletingPaymentId === p.id}
                                    onClick={() => handleDeletePayment(p.id)}
                                  >
                                    {deletingPaymentId === p.id ? <CircularProgress size={16} /> : <Delete fontSize="small" />}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            }
                          >
                            <ListItemText
                              primary={`${balanceDue > 0 ? 'Acompte · ' : ''}${fmtMoney(p.amount)} — ${formatDate(p.payment_date)}`}
                              secondary={`${libelleMode(p)}${p.created_by_name ? ' · ' + p.created_by_name : ''}`}
                            />
                          </ListItem>
                        );
                      })}
                    </List>
                  ) : (
                    <List dense>
                      <ListItem>
                        <ListItemText
                          primary={t('invoices:labels.paymentMethod')}
                          secondary={(invoice.payment_method && (MODES_PAIEMENT[invoice.payment_method] || invoice.payment_method)) || t('invoices:labels.notSpecified')}
                        />
                      </ListItem>
                    </List>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Created By */}
            {invoice.created_by && (
              <Card sx={{ borderRadius: 2, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                    {t('invoices:labels.createdBy')}
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Avatar sx={{ bgcolor: 'primary.main' }}>
                      <Person />
                    </Avatar>
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                        {invoice.created_by.first_name} {invoice.created_by.last_name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {invoice.created_by.email}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            )}
          </Grid>
        </Grid>
      )}

      {/* Send Dialog */}
      <Dialog open={sendDialogOpen} onClose={() => setSendDialogOpen(false)}>
        <DialogTitle sx={{ fontWeight: 600 }}>{t('invoices:dialogs.sendInvoice')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('invoices:messages.sendInvoiceConfirm')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSendDialogOpen(false)} sx={{ borderRadius: 2, textTransform: 'none' }}>
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleSend}
            color="primary"
            variant="contained"
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.send')}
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
                <FormControl fullWidth>
                  <InputLabel>{t('invoices:fields.invoiceTemplate')}</InputLabel>
                  <Select
                    value={selectedTemplate}
                    onChange={(e) => setSelectedTemplate(e.target.value)}
                    label={t('invoices:fields.invoiceTemplate')}
                  >
                    <MenuItem value={TEMPLATE_TYPES.CLASSIC}>{t('invoices:templates.classic')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.MODERN}>{t('invoices:templates.modern')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.MINIMAL}>{t('invoices:templates.minimal')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.PROFESSIONAL}>{t('invoices:templates.professional')}</MenuItem>
                  </Select>
                </FormControl>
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
            sx={{ borderRadius: 2, textTransform: 'none' }}
          >
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            onClick={handleSendEmail}
            color="primary"
            variant="contained"
            disabled={!emailData.recipient_email || sendingEmail}
            startIcon={sendingEmail ? <CircularProgress size={20} /> : <Send />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {sendingEmail ? t('invoices:labels.sending') : t('invoices:dialogs.sendEmail.send')}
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
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddItemDialogOpen(false)}>{t('invoices:buttons.cancel')}</Button>
          <Button
            onClick={handleAddItem}
            variant="contained"
            disabled={!newItem.description || newItem.quantity <= 0}
          >
            {t('invoices:buttons.add')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* PDF Generation Dialog */}
      <Dialog open={pdfDialogOpen} onClose={() => setPdfDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('invoices:dialogs.generatePdf')}</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <FormControl fullWidth sx={{ mb: 3 }}>
              <InputLabel>{t('invoices:fields.invoiceTemplate')}</InputLabel>
              <Select
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value)}
                label={t('invoices:fields.invoiceTemplate')}
              >
                <MenuItem value={TEMPLATE_TYPES.CLASSIC}>{t('invoices:templates.classic')}</MenuItem>
                <MenuItem value={TEMPLATE_TYPES.MODERN}>{t('invoices:templates.modern')}</MenuItem>
                <MenuItem value={TEMPLATE_TYPES.MINIMAL}>{t('invoices:templates.minimal')}</MenuItem>
                <MenuItem value={TEMPLATE_TYPES.PROFESSIONAL}>{t('invoices:templates.professional')}</MenuItem>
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
            variant="outlined"
            disabled={generatingPdf}
            startIcon={<Receipt />}
          >
            {t('invoices:buttons.preview')}
          </Button>
          <Button
            data-testid="invoice-btn-print"
            onClick={() => handleGeneratePDF('print')}
            variant="outlined"
            color="secondary"
            disabled={generatingPdf}
            startIcon={<Print />}
          >
            {t('invoices:buttons.print')}
          </Button>
          <Button
            onClick={() => handleGeneratePDF('download')}
            variant="contained"
            disabled={generatingPdf}
            startIcon={generatingPdf ? <CircularProgress size={20} /> : <Download />}
          >
            {generatingPdf ? t('invoices:labels.generatingLabel') : t('invoices:buttons.download')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Receipt Print Modal */}
      <PrintModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        title="Reçu de Facture"
        loading={generatingReceipt}
        onPreview={() => handlePrintReceipt('preview')}
        onPrint={() => handlePrintReceipt('print')}
        onDownload={() => handlePrintReceipt('download')}
        helpText="Choisissez une action pour générer le reçu thermal"
      />

      {/* Dialog Encaisser — paiement total ou partiel */}
      <Dialog open={encaisserDialogOpen} onClose={() => setEncaisserDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Encaisser la facture</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Le montant peut être partiel : c'est alors un acompte, et le reste demeure dû sur
            la facture. Indiquez la date à laquelle l'argent a été reçu.
          </Typography>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
            <Typography variant="body2" color="text.secondary">Solde dû</Typography>
            <Typography variant="body2" fontWeight="700">
              {fmtMoney(balanceDue)}
            </Typography>
          </Box>

          <TextField
            fullWidth
            type="number"
            label="Montant à encaisser"
            value={encaisserAmount}
            onChange={e => setEncaisserAmount(e.target.value)}
            sx={{ mb: 2 }}
            InputProps={{ endAdornment: <InputAdornment position="end">{['XAF', 'XOF'].includes(invoice?.currency || 'XAF') ? 'FCFA' : invoice?.currency}</InputAdornment> }}
            helperText={
              parseFloat(encaisserAmount) > 0 && parseFloat(encaisserAmount) < balanceDue
                ? `Acompte — il restera ${fmtMoney(balanceDue - parseFloat(encaisserAmount))} à payer`
                : ''
            }
          />

          <TextField
            fullWidth
            type="date"
            label="Date du versement"
            value={encaisserDate}
            onChange={e => setEncaisserDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: new Date().toISOString().slice(0, 10) }}
            sx={{ mb: 2 }}
          />

          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>Mode de paiement</InputLabel>
            <Select
              value={encaisserPaymentMethod}
              label="Mode de paiement"
              onChange={e => setEncaisserPaymentMethod(e.target.value)}
            >
              <MenuItem value="cash">Espèces</MenuItem>
              <MenuItem value="mobile_money">Mobile Money</MenuItem>
              <MenuItem value="bank_transfer">Virement bancaire</MenuItem>
              <MenuItem value="check">Chèque</MenuItem>
              <MenuItem value="insurance">Assurance</MenuItem>
              <MenuItem value="other">Autre</MenuItem>
            </Select>
          </FormControl>

          {encaisserPaymentMethod === 'mobile_money' && (
            <Box sx={{ mb: 2 }}>
              <MobileMoneyFields
                size="medium"
                operateur={encaisserMomo.operateur}
                reference={encaisserMomo.reference}
                onChange={setEncaisserMomo}
                showError={encaisserTente}
              />
            </Box>
          )}

          {invoice?.payments?.length > 0 && (
            <>
              <Divider sx={{ mb: 1 }} />
              <Typography variant="subtitle2" gutterBottom>Paiements déjà enregistrés</Typography>
              <List dense>
                {invoice.payments.map(p => (
                  <ListItem key={p.id} disableGutters>
                    <ListItemText
                      primary={`${fmtMoney(p.amount)} — ${formatDate(p.payment_date)}`}
                      secondary={libelleMode(p)}
                    />
                  </ListItem>
                ))}
              </List>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEncaisserDialogOpen(false)}>Annuler</Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleEncaisser}
            disabled={encaisserSaving}
            startIcon={encaisserSaving ? <CircularProgress size={18} /> : <Payment />}
          >
            Confirmer l'encaissement
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialogue : associer une carte privilège au patient avant d'appliquer la réduction */}
      <Dialog open={associateCardDialogOpen} onClose={() => setAssociateCardDialogOpen(false)}>
        <DialogTitle>Associer une carte privilège</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {invoice?.client_name || 'Ce patient'} n'a pas encore de carte privilège associée à son dossier.
            Voulez-vous lui en associer une maintenant et appliquer la réduction sur cette facture ?
          </Typography>
          <TextField
            fullWidth
            label="Numéro de carte (optionnel)"
            value={associateCardNumber}
            onChange={(e) => setAssociateCardNumber(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAssociateCardDialogOpen(false)}>Annuler</Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleConfirmAssociateCard}
            disabled={privilegeCardSaving}
            startIcon={privilegeCardSaving ? <CircularProgress size={18} /> : <Loyalty />}
          >
            Associer et appliquer la réduction
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default InvoiceDetail;
