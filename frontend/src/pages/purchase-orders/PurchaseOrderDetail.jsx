import React, { useState, useEffect, useRef } from 'react';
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
  Tabs,
  Tab,
  useMediaQuery,
  useTheme,
  Tooltip,
  Stack,
  LinearProgress,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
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
  PictureAsPdf,
  Info,
  Inventory,
  LocalShipping,
  Payment,
  Psychology,
  SearchOutlined,
  BugReport,
  OpenInNew,
  Refresh,
  TrendingDown,
  CheckCircleOutline,
  ErrorOutline,
} from '@mui/icons-material';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { aiChatAPI } from '../../services/api';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n/config';
import { purchaseOrdersAPI } from '../../services/api';
import { offlineData } from '../../services/offline/entities';
import { isOffline } from '../../services/offline';
import useOnline from '../../hooks/useOnline';
import OfflineBadge from '../../components/mobile/OfflineBadge';
import { settingsAPI } from '../../services/settingsAPI';
import { loadForAccount, saveForAccount } from '../../services/offline/orgCache';
import { getStatusColor, getStatusLabel, formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import useOrgTaxSettings from '../../hooks/useOrgTaxSettings';
import { generatePurchaseOrderPDF, downloadPDF, openPDFInNewTab, TEMPLATE_TYPES } from '../../services/pdfService';
import { useHeader } from '../../contexts/HeaderContext';
import usePdfViewer from '../../hooks/usePdfViewer';
import PdfViewerDialog from '../../components/pdf/PdfViewerDialog';
import { isNativePlatform } from '../../utils/platform';
import useSwipeTabs from '../../hooks/useSwipeTabs';

const IS_NATIVE = isNativePlatform();
import LoadingState from '../../components/LoadingState';
import ErrorState from '../../components/ErrorState';
import { NeumorphicPanel, neuShadows } from '../../components/neumorphic/NeumorphicList';
import { printPdfBlob } from '../../services/pdfPrint';

function PurchaseOrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useTranslation(['purchaseOrders', 'common', 'offline']);
  const online = useOnline();
  const { format: formatCurrency } = useCurrency();
  const { isCanada } = useOrgTaxSettings();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [purchaseOrder, setPurchaseOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0);
  const [anchorEl, setAnchorEl] = useState(null);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [addItemDialogOpen, setAddItemDialogOpen] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [sendEmailDialogOpen, setSendEmailDialogOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(TEMPLATE_TYPES.CLASSIC);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const pdfViewer = usePdfViewer();
  const [sendingEmail, setSendingEmail] = useState(false);
  const [settings, setSettings] = useState(null);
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

  // AI Panel state
  const [aiResults, setAiResults] = useState({});
  const [aiLoading, setAiLoading] = useState({});
  const [aiConversations, setAiConversations] = useState({});
  const [aiInputs, setAiInputs] = useState({});

  const { setPageHeader } = useHeader();

  // Actions serveur (PDF, e-mail, approbation, conversion...) : hors ligne,
  // bouton desactive + infobulle « Necessite une connexion » (pas masque).
  const needsOnline = (node, title = '') => (
    <Tooltip title={online ? title : t('offline:unavailable')} arrow>
      <span>{node}</span>
    </Tooltip>
  );

  useEffect(() => {
    // Changement de BC (ex. id provisoire remplace apres synchro) : on repart a zero
    setAiResults({});
    setAiConversations({});
    fetchPurchaseOrder();
  }, [id]);

  // Update Global Header
  useEffect(() => {
    if (purchaseOrder) {
      setPageHeader({
        title: isMobile ? purchaseOrder.po_number : '',
        showTitle: isMobile,
        actions: isMobile ? (
          <Stack direction="row" spacing={0.5}>
            {needsOnline(
            <IconButton
              onClick={() => setPdfDialogOpen(true)}
              disabled={!online}
              size="small"
              sx={{ color: 'primary.main' }}
            >
              <PictureAsPdf fontSize="small" />
            </IconButton>
            )}
            {needsOnline(
            <IconButton
              onClick={() => {
                const defaultMessage = t('purchaseOrders:dialogs.sendEmail.defaultMessage', {
                  name: purchaseOrder.supplier?.name || t('purchaseOrders:labels.supplier'),
                  number: purchaseOrder.po_number
                });
                setEmailData({
                  recipient_email: purchaseOrder.supplier?.email || '',
                  custom_message: defaultMessage
                });
                setSendEmailDialogOpen(true);
              }}
              disabled={!online || !purchaseOrder.supplier?.email}
              size="small"
              sx={{ color: 'info.main' }}
            >
              <Email fontSize="small" />
            </IconButton>
            )}
            <IconButton
              onClick={handleEdit}
              size="small"
              sx={{ color: 'grey.700' }}
            >
              <Edit fontSize="small" />
            </IconButton>
            {purchaseOrder.status === 'draft' && needsOnline(
              <IconButton
                onClick={() => setApproveDialogOpen(true)}
                disabled={!online}
                size="small"
                sx={{ color: 'success.main' }}
              >
                <Done fontSize="small" />
              </IconButton>
            )}
            <IconButton
              onClick={(e) => setAnchorEl(e.currentTarget)}
              size="small"
              sx={{ color: 'text.secondary' }}
            >
              <MoreVert fontSize="small" />
            </IconButton>
          </Stack>
        ) : null
      });
    }
    
    return () => setPageHeader(null);
  }, [purchaseOrder, isMobile, id, t, online]);

  // Charger les paramètres d'organisation pour détecter le format thermal
  useEffect(() => {
    const fetchSettings = async () => {
      // Hors ligne : derniers paramètres connus pour ce compte
      const cached = loadForAccount('settings_all');
      if (cached) setSettings(cached);
      try {
        const response = await settingsAPI.getAll();
        setSettings(response.data);
        saveForAccount('settings_all', response.data);
      } catch (error) {
        if (!cached) console.warn('Error loading settings:', error?.message);
      }
    };
    fetchSettings();
  }, []);

  const fetchPurchaseOrder = async () => {
    setLoading(true);
    try {
      const response = await offlineData.purchaseOrders.get(id);
      setPurchaseOrder(response.data);
      if (response.data.ai_insights) {
        setAiResults(response.data.ai_insights.results || {});
        setAiConversations(response.data.ai_insights.conversations || {});
      }
    } catch (error) {
      enqueueSnackbar(t('purchaseOrders:messages.loadingError'), { variant: 'error' });
      navigate('/purchase-orders');
    } finally {
      setLoading(false);
    }
  };

  const runAiAnalysis = async (type, isFollowUp = false) => {
    if (!isFollowUp) {
      setAiLoading(prev => ({ ...prev, [type]: true }));
    } else {
      setAiLoading(prev => ({ ...prev, [type]: true }));
      setAiResults(prev => ({ 
        ...prev, 
        [type]: (prev[type] || '') + `\n\n**${t('purchaseOrders:ai.you')}**\n${aiInputs[type]}`
      }));
    }

    const itemsList = purchaseOrder.items?.map(i =>
      t('purchaseOrders:ai.itemLine', { description: i.description, quantity: i.quantity, unitPrice: i.unit_price, total: i.total_price })
    ).join('\n') || t('purchaseOrders:ai.noItems');

    // Prompts envoyes a l'IA dans la langue de l'interface (la reponse suit la meme langue)
    const promptVars = {
      number: purchaseOrder.po_number,
      supplier: purchaseOrder.supplier?.name || t('purchaseOrders:ai.notDefined'),
      total: purchaseOrder.total_amount,
      deadline: purchaseOrder.required_date || t('purchaseOrders:ai.notDefinedDate'),
      status: purchaseOrder.status,
      items: itemsList,
    };

    const prompts = {
      anomalies: t('purchaseOrders:ai.prompts.anomalies', promptVars),
      advice: t('purchaseOrders:ai.prompts.advice', promptVars),
      market_price: t('purchaseOrders:ai.prompts.marketPrice', promptVars),
    };

    try {
      const payload = {
        message: isFollowUp ? aiInputs[type] : prompts[type],
        context_type: 'purchase_order',
        context_id: id,
      };

      if (aiConversations[type]) {
        payload.conversation_id = aiConversations[type];
      }

      const response = await aiChatAPI.sendMessage(payload);
      
      let rawReply = response.data?.ai_response || response.data?.response || response.data?.message?.content || response.data?.content || response.data;
      let reply = rawReply;
      if (typeof reply !== 'string') {
        reply = reply && typeof reply === 'object' && reply.content ? reply.content : JSON.stringify(reply, null, 2);
      }
      
      let newConversations = { ...aiConversations };
      if (response.data?.conversation_id) {
        newConversations[type] = response.data.conversation_id;
        setAiConversations(newConversations);
      }

      let newResults = { ...aiResults };
      if (isFollowUp) {
        newResults[type] = newResults[type] + `\n\n**${t('purchaseOrders:ai.assistant')}**\n${reply}`;
        setAiInputs(prev => ({ ...prev, [type]: '' }));
      } else {
        newResults[type] = reply;
      }
      setAiResults(newResults);

      // Persist in backend
      offlineData.purchaseOrders.update(id, {
        ai_insights: { results: newResults, conversations: newConversations } 
      }).catch(e => console.error('Failed to save AI insights:', e));

    } catch (error) {
      const errorMsg = t('purchaseOrders:ai.error', { message: error.response?.data?.error || error.message });
      if (isFollowUp) {
        setAiResults(prev => ({ ...prev, [type]: prev[type] + `\n\n*${errorMsg}*` }));
      } else {
        setAiResults(prev => ({ ...prev, [type]: errorMsg }));
      }
    } finally {
      setAiLoading(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleAiInputKeyPress = (e, type) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (aiInputs[type]?.trim() && online) {
        runAiAnalysis(type, true);
      }
    }
  };

  const handleEdit = () => {
    navigate(`/purchase-orders/${id}/edit`);
  };

  const handleDelete = async () => {
    if (window.confirm(t('purchaseOrders:messages.confirmDelete'))) {
      try {
        const wasOffline = isOffline();
        await offlineData.purchaseOrders.delete(id);
        if (wasOffline) {
          enqueueSnackbar(t('offline:deletedOffline'), { variant: 'info' });
        } else {
          enqueueSnackbar(t('purchaseOrders:messages.poDeletedSuccess'), { variant: 'success' });
        }
        navigate('/purchase-orders');
      } catch (error) {
        enqueueSnackbar(t('purchaseOrders:messages.deleteError'), { variant: 'error' });
      }
    }
  };

  const handleApprove = async () => {
    try {
      const response = await purchaseOrdersAPI.approve(id);
      setPurchaseOrder(response.data);
      enqueueSnackbar(t('purchaseOrders:messages.poApprovedSuccess'), { variant: 'success' });
      setApproveDialogOpen(false);
    } catch (error) {
      enqueueSnackbar(t('purchaseOrders:messages.approvalError'), { variant: 'error' });
    }
  };

  const handleConvertToInvoice = async () => {
    try {
      const response = await purchaseOrdersAPI.convertToInvoice(id);
      const invoiceId = response.data?.invoice?.id;
      enqueueSnackbar(
        response.data?.message || t('purchaseOrders:messages.convertedToInvoice'),
        { variant: 'success' }
      );
      await fetchPurchaseOrder();
      if (invoiceId) {
        navigate(`/invoices/${invoiceId}`);
      }
    } catch (error) {
      enqueueSnackbar(
        error.response?.data?.error || t('purchaseOrders:messages.convertToInvoiceError'),
        { variant: 'error' }
      );
    }
  };

  const handleAddItem = async () => {
    try {
      const response = await purchaseOrdersAPI.addItem(id, newItem);
      await fetchPurchaseOrder(); // Reload to get updated totals
      enqueueSnackbar(t('purchaseOrders:messages.itemAddedSuccess'), { variant: 'success' });
      setAddItemDialogOpen(false);
      setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '' });
    } catch (error) {
      enqueueSnackbar(t('purchaseOrders:messages.itemAddError'), { variant: 'error' });
    }
  };

  const handleSendEmail = async () => {
    if (!emailData.recipient_email) {
      enqueueSnackbar(t('purchaseOrders:messages.emailRequired'), { variant: 'error' });
      return;
    }

    setSendingEmail(true);
    try {
      // Récupérer la langue actuelle depuis i18n
      const currentLanguage = i18n.language || 'fr';
      const language = currentLanguage.split('-')[0]; // 'en-US' -> 'en'
      
      const response = await purchaseOrdersAPI.sendEmail(id, {
        recipient_email: emailData.recipient_email,
        custom_message: emailData.custom_message || undefined,
        template: selectedTemplate,
        language: language
      });
      setPurchaseOrder(response.data.purchase_order || response.data);
      enqueueSnackbar(response.data.message || t('purchaseOrders:messages.emailSent'), { variant: 'success' });
      setSendEmailDialogOpen(false);
      setEmailData({ recipient_email: '', custom_message: '' });
      await fetchPurchaseOrder(); // Refresh to show updated sent_at date
    } catch (error) {
      console.error('Error sending email:', error);
      enqueueSnackbar(
        error.response?.data?.error || t('purchaseOrders:messages.emailError'),
        { variant: 'error' }
      );
    } finally {
      setSendingEmail(false);
    }
  };

  const handleGeneratePDF = async (action = 'download') => {
    setGeneratingPdf(true);
    try {
      const pdfBlob = await generatePurchaseOrderPDF(purchaseOrder, selectedTemplate);

      const fname = t('purchaseOrders:pdf.fileName', { number: purchaseOrder.po_number });

      if (action === 'download') {
        await pdfViewer.download(pdfBlob, fname);
        enqueueSnackbar(t('purchaseOrders:messages.pdfDownloadedSuccess'), { variant: 'success' });
      } else if (action === 'preview') {
        pdfViewer.preview(pdfBlob, fname, t('purchaseOrders:pdf.viewerTitle', { number: purchaseOrder.po_number }));
      } else if (action === 'print') {
        if (IS_NATIVE) {
          pdfViewer.preview(pdfBlob, fname, t('purchaseOrders:pdf.viewerTitle', { number: purchaseOrder.po_number }));
        } else {
          // Impression sans popup (cadre cache sur ordinateur, visionneuse sur mobile)
          printPdfBlob(pdfBlob);
        }
      }

      setPdfDialogOpen(false);
    } catch (error) {
      console.error('Error generating PDF:', error);
      enqueueSnackbar(t('purchaseOrders:messages.pdfGenerationError'), { variant: 'error' });
    } finally {
      setGeneratingPdf(false);
    }
  };

  const getStatusIcon = (status) => {
    const icons = {
      draft: <Edit color="action" />,
      pending: <Schedule color="warning" />,
      approved: <CheckCircle color="success" />,
      sent: <Send color="info" />,
      received: <CheckCircle color="success" />,
      cancelled: <Block color="error" />,
    };
    return icons[status] || null;
  };

  // Onglets (icône seule sur mobile, icône + label desktop)
  const PO_TABS = [
    { icon: Info, label: t('purchaseOrders:tabs.general') },
    { icon: Inventory, label: t('purchaseOrders:tabs.items') },
    { icon: AttachMoney, label: t('purchaseOrders:tabs.financial') },
    { icon: Psychology, label: t('purchaseOrders:tabs.ai') },
  ];

  // Swipe entre onglets (mobile). AVANT tout return conditionnel (regle des hooks).
  const swipeHandlers = useSwipeTabs(activeTab, PO_TABS.length, setActiveTab, IS_NATIVE);

  if (loading) {
    return <LoadingState message={t('purchaseOrders:messages.loading', 'Chargement du bon de commande...')} />;
  }

  if (!purchaseOrder) {
    return (
      <ErrorState
        title={t('purchaseOrders:messages.poNotFound', 'Bon de commande non trouvé')}
        message={t('purchaseOrders:messages.poNotFoundDescription', 'Le bon de commande que vous recherchez n\'existe pas ou a été supprimé.')}
        showHome={false}
        onRetry={() => navigate('/purchase-orders')}
      />
    );
  }

  return (
    <Box sx={{
      p: 0,
      bgcolor: 'background.default'
    }}>
      {/* Header - Caché sur mobile (géré par top navbar) */}
      <Box sx={{ mb: 2, display: { xs: 'none', md: 'block' } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <IconButton onClick={() => navigate('/purchase-orders')} size="medium">
            <ArrowBack />
          </IconButton>
          <Box sx={{ flex: 1, minWidth: 'fit-content', display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="h4" fontWeight="bold">
              {purchaseOrder.po_number}
            </Typography>
            <OfflineBadge record={purchaseOrder} />
          </Box>
          <Chip
            icon={getStatusIcon(purchaseOrder.status)}
            label={getStatusLabel(purchaseOrder.status)}
            color={getStatusColor(purchaseOrder.status)}
            size="medium"
          />
          {(
            <>
              {needsOnline(
                <Button
                  variant="outlined"
                  startIcon={<PictureAsPdf />}
                  onClick={() => setPdfDialogOpen(true)}
                  disabled={!online}
                >
                  {t('purchaseOrders:buttons.generatePDF')}
                </Button>,
                t('purchaseOrders:tooltips.generatePDF')
              )}
              <Tooltip
                title={
                  !online
                    ? t('offline:unavailable')
                    : !purchaseOrder.supplier?.email
                    ? t('purchaseOrders:tooltips.noSupplierEmail', 'Le fournisseur n\'a pas d\'adresse email')
                    : t('purchaseOrders:tooltips.sendEmail')
                }
                arrow
              >
                <span>
                  <Button
                    variant="outlined"
                    startIcon={<Email />}
                    onClick={() => {
                      const defaultMessage = t('purchaseOrders:dialogs.sendEmail.defaultMessage', {
                        name: purchaseOrder.supplier?.name || t('purchaseOrders:labels.supplier'),
                        number: purchaseOrder.po_number
                      });
                      setEmailData({
                        recipient_email: purchaseOrder.supplier?.email || '',
                        custom_message: defaultMessage
                      });
                      setSendEmailDialogOpen(true);
                    }}
                    disabled={!online || !purchaseOrder.supplier?.email}
                  >
                    {t('purchaseOrders:buttons.sendEmail')}
                  </Button>
                </span>
              </Tooltip>
              <Tooltip title={t('purchaseOrders:tooltips.editPO')}>
                <IconButton
                  onClick={handleEdit}
                  sx={{
                    color: 'primary.main',
                    '&:hover': {
                      bgcolor: 'primary.light',
                      color: 'white',
                    }
                  }}
                >
                  <Edit />
                </IconButton>
              </Tooltip>
              {purchaseOrder.status === 'draft' && (
                needsOnline(
                  <Button
                    variant="contained"
                    startIcon={<Done />}
                    onClick={() => setApproveDialogOpen(true)}
                    disabled={!online}
                    color="success"
                  >
                    {t('purchaseOrders:buttons.approve')}
                  </Button>,
                  t('purchaseOrders:tooltips.approvePO')
                )
              )}
            </>
          )}
          <Tooltip title={t('common:buttons.moreActions')}>
            <IconButton onClick={(e) => setAnchorEl(e.currentTarget)}>
              <MoreVert />
            </IconButton>
          </Tooltip>
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={() => setAnchorEl(null)}
          >
            {isMobile && (
              <>
                {needsOnline(
                  <MenuItem onClick={() => setPdfDialogOpen(true)} disabled={!online}>
                    <PictureAsPdf fontSize="small" sx={{ mr: 1 }} />
                    {t('purchaseOrders:buttons.generatePDF')}
                  </MenuItem>
                )}
                <Tooltip
                  title={
                    !online
                      ? t('offline:unavailable')
                      : !purchaseOrder.supplier?.email
                      ? t('purchaseOrders:tooltips.noSupplierEmail', 'Le fournisseur n\'a pas d\'adresse email')
                      : ''
                  }
                  arrow
                  placement="left"
                >
                  <span>
                    <MenuItem
                      onClick={() => {
                        const defaultMessage = t('purchaseOrders:dialogs.sendEmail.defaultMessage', {
                          name: purchaseOrder.supplier?.name || t('purchaseOrders:labels.supplier'),
                          number: purchaseOrder.po_number
                        });
                        setEmailData({
                          recipient_email: purchaseOrder.supplier?.email || '',
                          custom_message: defaultMessage
                        });
                        setSendEmailDialogOpen(true);
                      }}
                      disabled={!online || !purchaseOrder.supplier?.email}
                    >
                      <Email fontSize="small" sx={{ mr: 1 }} />
                      {t('purchaseOrders:buttons.sendEmail')}
                    </MenuItem>
                  </span>
                </Tooltip>
                <MenuItem onClick={handleEdit}>
                  <Edit fontSize="small" sx={{ mr: 1 }} />
                  {t('purchaseOrders:buttons.edit')}
                </MenuItem>
                {purchaseOrder.status === 'draft' && needsOnline(
                  <MenuItem onClick={() => setApproveDialogOpen(true)} disabled={!online} sx={{ color: 'success.main' }}>
                    <Done fontSize="small" sx={{ mr: 1 }} />
                    {t('purchaseOrders:buttons.approve')}
                  </MenuItem>
                )}
                {['approved', 'sent', 'received'].includes(purchaseOrder.status) && needsOnline(
                  <MenuItem onClick={handleConvertToInvoice} disabled={!online} sx={{ color: 'primary.main' }}>
                    <Receipt fontSize="small" sx={{ mr: 1 }} />
                    {t('purchaseOrders:buttons.convertToInvoice')}
                  </MenuItem>
                )}
                <Divider />
              </>
            )}
            {needsOnline(
              <MenuItem onClick={() => setAddItemDialogOpen(true)} disabled={!online}>
                <Add fontSize="small" sx={{ mr: 1 }} />
                {t('purchaseOrders:buttons.addItem')}
              </MenuItem>
            )}
            <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
              <Delete fontSize="small" sx={{ mr: 1 }} />
              {t('purchaseOrders:buttons.delete')}
            </MenuItem>
          </Menu>
        </Box>
      </Box>

      {/* Actions Mobile - Affiché uniquement sur mobile */}
      <Box sx={{ mb: 2, display: { xs: 'flex', md: 'none' }, justifyContent: 'flex-end', gap: 1, alignItems: 'center' }}>
        <OfflineBadge record={purchaseOrder} compact />
        <Chip
          icon={getStatusIcon(purchaseOrder.status)}
          label={getStatusLabel(purchaseOrder.status)}
          color={getStatusColor(purchaseOrder.status)}
          size="small"
        />
        {needsOnline(
          <IconButton
            onClick={() => setPdfDialogOpen(true)}
            disabled={!online}
            size="small"
            sx={{ color: 'success.main' }}
          >
            <PictureAsPdf />
          </IconButton>,
          t('purchaseOrders:tooltips.generatePDF')
        )}
        <Tooltip
          title={
            !online
              ? t('offline:unavailable')
              : !purchaseOrder.supplier?.email
              ? t('purchaseOrders:tooltips.noSupplierEmail', 'Le fournisseur n\'a pas d\'adresse email')
              : t('purchaseOrders:tooltips.sendEmail')
          }
        >
          <span>
            <IconButton
              onClick={() => {
                const defaultMessage = t('purchaseOrders:dialogs.sendEmail.defaultMessage', {
                  name: purchaseOrder.supplier?.name || t('purchaseOrders:labels.supplier'),
                  number: purchaseOrder.po_number
                });
                setEmailData({
                  recipient_email: purchaseOrder.supplier?.email || '',
                  custom_message: defaultMessage
                });
                setSendEmailDialogOpen(true);
              }}
              disabled={!online || !purchaseOrder.supplier?.email}
              size="small"
              sx={{ color: 'info.main' }}
            >
              <Email />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t('purchaseOrders:tooltips.editPO')}>
          <IconButton
            onClick={handleEdit}
            size="small"
            sx={{ color: 'primary.main' }}
          >
            <Edit />
          </IconButton>
        </Tooltip>
        {purchaseOrder.status === 'draft' && needsOnline(
          <IconButton
            onClick={() => setApproveDialogOpen(true)}
            disabled={!online}
            size="small"
            sx={{ color: 'success.main' }}
          >
            <Done />
          </IconButton>,
          t('purchaseOrders:tooltips.approvePO')
        )}
        <Tooltip title={t('common:buttons.moreActions')}>
          <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small">
            <MoreVert />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Onglets segmentés neumorphiques (icônes seules sur mobile) */}
      <Box sx={{ mb: 2 }}>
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
          {PO_TABS.map((tab, idx) => {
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

      {/* Tab: General Information */}
      {activeTab === 0 && (
        <Grid container spacing={isMobile ? 1.5 : 2.5}>
          {/* Résumé compact — pleine largeur */}
          <Grid item xs={12}>
            <NeumorphicPanel accent="primary.main" sx={{ p: isMobile ? 1.5 : 2 }}>
              {/* Ligne 1 : Fournisseur + Dates + Créé par */}
              <Box sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 0,
                  borderRadius: 1.5,
                  overflow: 'hidden',
                  border: '1px solid',
                  borderColor: 'divider',
                  mb: (purchaseOrder.title || purchaseOrder.description) ? 1.5 : 0,
                }}>
                  {/* Fournisseur */}
                  <Box sx={{
                    flex: '1 1 200px',
                    p: 1.5,
                    borderRight: '1px solid',
                    borderColor: 'divider',
                    display: 'flex', flexDirection: 'column', gap: 0.5,
                  }}>
                    <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {t('purchaseOrders:labels.supplier')}
                    </Typography>
                    {purchaseOrder.supplier ? (
                      <Box
                        sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer' }}
                        onClick={() => navigate(`/suppliers/${purchaseOrder.supplier.id}`)}
                      >
                        <Avatar sx={{ bgcolor: 'primary.main', width: 26, height: 26, fontSize: '0.7rem' }}>
                          {purchaseOrder.supplier.name?.[0]?.toUpperCase()}
                        </Avatar>
                        <Box>
                          <Typography variant="body2" fontWeight={600} sx={{ color: 'primary.main', '&:hover': { textDecoration: 'underline' }, lineHeight: 1.2 }}>
                            {purchaseOrder.supplier.name}
                          </Typography>
                          {purchaseOrder.supplier.email && (
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>{purchaseOrder.supplier.email}</Typography>
                          )}
                        </Box>
                      </Box>
                    ) : (
                      <Typography variant="body2" color="text.disabled">—</Typography>
                    )}
                  </Box>

                  {/* Date création */}
                  <Box sx={{ flex: '0 1 140px', p: 1.5, borderRight: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 0.25 }}>
                      {t('purchaseOrders:labels.creationDate')}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>{formatDate(purchaseOrder.created_at)}</Typography>
                  </Box>

                  {/* Date requise */}
                  {purchaseOrder.required_date && (
                    <Box sx={{ flex: '0 1 140px', p: 1.5, borderRight: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 0.25 }}>
                        {t('purchaseOrders:labels.requiredDate')}
                      </Typography>
                      <Typography variant="body2" fontWeight={600} color="warning.main">{formatDate(purchaseOrder.required_date)}</Typography>
                    </Box>
                  )}

                  {/* Créé par */}
                  {purchaseOrder.created_by && (
                    <Box sx={{ flex: '0 1 160px', p: 1.5 }}>
                      <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 0.25 }}>
                        {t('purchaseOrders:labels.createdBy')}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                        <Avatar sx={{ bgcolor: 'secondary.main', width: 22, height: 22, fontSize: '0.6rem' }}>
                          {purchaseOrder.created_by.first_name?.[0]}{purchaseOrder.created_by.last_name?.[0]}
                        </Avatar>
                        <Typography variant="body2" fontWeight={500} sx={{ fontSize: '0.8rem' }}>
                          {purchaseOrder.created_by.first_name} {purchaseOrder.created_by.last_name}
                        </Typography>
                      </Box>
                    </Box>
                  )}
                </Box>

                {/* Description — seulement si présente, inline sous la fiche */}
                {(purchaseOrder.title || purchaseOrder.description) && (
                  <Box sx={{ px: 0.5 }}>
                    {purchaseOrder.title && (
                      <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.25, color: 'text.primary' }}>
                        {purchaseOrder.title}
                      </Typography>
                    )}
                    {purchaseOrder.description && (
                      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                        {purchaseOrder.description}
                      </Typography>
                    )}
                  </Box>
                )}
            </NeumorphicPanel>
          </Grid>

          {/* Articles — pleine largeur sous le résumé */}
          <Grid item xs={12}>
            <NeumorphicPanel sx={{ p: isMobile ? 2 : 2.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Inventory color="primary" fontSize="small" />
                    {t('purchaseOrders:labels.orderedItems')} ({purchaseOrder.items?.length || 0})
                  </Typography>
                  {needsOnline(
                    <Button
                      size="small"
                      startIcon={<Add />}
                      onClick={() => setAddItemDialogOpen(true)}
                      disabled={!online || purchaseOrder.status !== 'draft'}
                      sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
                    >
                      {t('purchaseOrders:buttons.addItem')}
                    </Button>
                  )}
                </Box>
                {isMobile ? (
                  <Stack spacing={1.5}>
                    {purchaseOrder.items?.map((item, index) => (
                      <Box key={index} sx={{
                        p: 1.5, borderRadius: 1.5,
                        bgcolor: theme => alpha(theme.palette.primary.main, 0.04),
                        border: '1px solid',
                        borderColor: theme => alpha(theme.palette.divider, 0.15),
                      }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                          <Typography variant="body2" fontWeight={600}>{item.description}</Typography>
                          <Typography variant="body2" fontWeight={700} color="primary.main">
                            {formatCurrency(item.total_price)}
                          </Typography>
                        </Box>
                        {item.product_reference && (
                          <Typography variant="caption" color="text.secondary">{item.product_reference}</Typography>
                        )}
                        <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.5 }}>
                          {item.quantity} × {formatCurrency(item.unit_price)}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                ) : (
                  <TableContainer sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow sx={{ bgcolor: 'grey.50' }}>
                          <TableCell sx={{ fontWeight: 600, fontSize: '0.75rem' }}>{t('purchaseOrders:columns.reference')}</TableCell>
                          <TableCell sx={{ fontWeight: 600, fontSize: '0.75rem' }}>{t('purchaseOrders:columns.description')}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600, fontSize: '0.75rem' }}>{t('purchaseOrders:columns.quantity')}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600, fontSize: '0.75rem' }}>{t('purchaseOrders:columns.unitPrice')}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600, fontSize: '0.75rem' }}>{t('purchaseOrders:columns.total')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {purchaseOrder.items?.map((item, index) => (
                          <TableRow key={index} hover>
                            <TableCell sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>{item.product_reference || '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.85rem', fontWeight: 500 }}>{item.description}</TableCell>
                            <TableCell align="right" sx={{ fontSize: '0.85rem' }}>{item.quantity}</TableCell>
                            <TableCell align="right" sx={{ fontSize: '0.85rem' }}>{formatCurrency(item.unit_price)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: '0.85rem', fontWeight: 700 }}>{formatCurrency(item.total_price)}</TableCell>
                          </TableRow>
                        ))}
                        {(!purchaseOrder.items || purchaseOrder.items.length === 0) && (
                          <TableRow>
                            <TableCell colSpan={5} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                              {t('purchaseOrders:labels.noItems')}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}

                {/* Totaux */}
                {purchaseOrder.items?.length > 0 && (
                  <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                    <Box sx={{ minWidth: 220 }}>
                      {purchaseOrder.tax_amount > 0 && (
                        <>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                            <Typography variant="body2" color="text.secondary">{t('purchaseOrders:labels.subtotal')}</Typography>
                            <Typography variant="body2">{formatCurrency(purchaseOrder.subtotal || 0)}</Typography>
                          </Box>
                          {isCanada ? (
                            <>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                                <Typography variant="body2" color="text.secondary">{t('purchaseOrders:tax.gstHst')}</Typography>
                                <Typography variant="body2">{formatCurrency(purchaseOrder.tax_gst_hst || 0)}</Typography>
                              </Box>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography variant="body2" color="text.secondary">{t('purchaseOrders:tax.qst')}</Typography>
                                <Typography variant="body2">{formatCurrency(purchaseOrder.tax_qst || 0)}</Typography>
                              </Box>
                            </>
                          ) : (
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                              <Typography variant="body2" color="text.secondary">{t('purchaseOrders:tax.vat')}</Typography>
                              <Typography variant="body2">{formatCurrency(purchaseOrder.tax_amount || 0)}</Typography>
                            </Box>
                          )}
                          <Divider sx={{ mb: 1 }} />
                        </>
                      )}
                      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                        <Typography variant="subtitle2" fontWeight={700}>{t('purchaseOrders:labels.total')}</Typography>
                        <Typography variant="subtitle2" fontWeight={700} color="primary.main">
                          {formatCurrency(purchaseOrder.total_amount || 0)}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                )}
            </NeumorphicPanel>
          </Grid>
        </Grid>
      )}

      {/* Tab: Items */}
      {activeTab === 1 && (
        <Box>
          <NeumorphicPanel sx={{ p: isMobile ? 2 : 3 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Inventory color="primary" />
                  {t('purchaseOrders:labels.orderedItems')}
                </Typography>
                {!isMobile && needsOnline(
                  <Button
                    size="small"
                    startIcon={<Add />}
                    onClick={() => setAddItemDialogOpen(true)}
                    disabled={!online || purchaseOrder.status !== 'draft'}
                  >
                    {t('purchaseOrders:buttons.addItem')}
                  </Button>
                )}
              </Box>
              {isMobile ? (
                // Mobile Card View
                <Box>
                  {purchaseOrder.items?.map((item, index) => (
                    <Card key={index} variant="outlined" sx={{ mb: 2 }}>
                      <CardContent>
                        <Typography variant="subtitle2" fontWeight="600" gutterBottom>
                          {item.description}
                        </Typography>
                        {item.product_reference && (
                          <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
                            {t('purchaseOrders:columns.reference')}: {item.product_reference}
                          </Typography>
                        )}
                        <Divider sx={{ my: 1 }} />
                        <Grid container spacing={1}>
                          <Grid item xs={4}>
                            <Typography variant="caption" color="text.secondary">
                              {t('purchaseOrders:columns.quantity')}
                            </Typography>
                            <Typography variant="body2" fontWeight="500">
                              {item.quantity}
                            </Typography>
                          </Grid>
                          <Grid item xs={4}>
                            <Typography variant="caption" color="text.secondary">
                              {t('purchaseOrders:columns.unitPrice')}
                            </Typography>
                            <Typography variant="body2" fontWeight="500">
                              {formatCurrency(item.unit_price)}
                            </Typography>
                          </Grid>
                          <Grid item xs={4}>
                            <Typography variant="caption" color="text.secondary">
                              {t('purchaseOrders:columns.total')}
                            </Typography>
                            <Typography variant="body2" fontWeight="600" color="primary.main">
                              {formatCurrency(item.total_price)}
                            </Typography>
                          </Grid>
                        </Grid>
                      </CardContent>
                    </Card>
                  ))}
                  {(!purchaseOrder.items || purchaseOrder.items.length === 0) && (
                    <Alert severity="info">
                      {t('purchaseOrders:labels.noItemsInPO')}
                    </Alert>
                  )}
                  {isMobile && purchaseOrder.status === 'draft' && (
                    <Tooltip title={online ? '' : t('offline:unavailable')} arrow>
                      <Box component="span" sx={{ display: 'block', mt: 2 }}>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<Add />}
                          onClick={() => setAddItemDialogOpen(true)}
                          disabled={!online}
                        >
                          {t('purchaseOrders:buttons.addItem')}
                        </Button>
                      </Box>
                    </Tooltip>
                  )}
                </Box>
              ) : (
                // Desktop Table View
                <TableContainer component={Paper} variant="outlined">
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell>{t('purchaseOrders:columns.reference')}</TableCell>
                        <TableCell>{t('purchaseOrders:columns.description')}</TableCell>
                        <TableCell align="right">{t('purchaseOrders:columns.quantity')}</TableCell>
                        <TableCell align="right">{t('purchaseOrders:columns.unitPrice')}</TableCell>
                        <TableCell align="right">{t('purchaseOrders:columns.total')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {purchaseOrder.items?.map((item, index) => (
                        <TableRow key={index}>
                          <TableCell>{item.product_reference || '-'}</TableCell>
                          <TableCell>{item.description}</TableCell>
                          <TableCell align="right">{item.quantity}</TableCell>
                          <TableCell align="right">{formatCurrency(item.unit_price)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600 }}>{formatCurrency(item.total_price)}</TableCell>
                        </TableRow>
                      ))}
                      {(!purchaseOrder.items || purchaseOrder.items.length === 0) && (
                        <TableRow>
                          <TableCell colSpan={5} align="center" sx={{ py: 3 }}>
                            <Typography color="text.secondary">
                              {t('purchaseOrders:labels.noItemsInPO')}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
          </NeumorphicPanel>
        </Box>
      )}

      {/* Tab: Financial Summary */}
      {activeTab === 2 && (
        <Box>
          <NeumorphicPanel accent="primary.main" sx={{ p: isMobile ? 2 : 3 }}>
              <Typography variant="h6" gutterBottom sx={{
                fontWeight: 700,
                mb: isMobile ? 2 : 3,
                color: 'primary.main'
              }}>
                {t('purchaseOrders:labels.financialSummary')}
              </Typography>
              <Grid container spacing={isMobile ? 2 : 3}>
                <Grid item xs={12} sm={4}>
                  <Box sx={{
                    textAlign: 'center',
                    p: isMobile ? 2 : 3,
                    borderRadius: 1.5,
                    background: theme => alpha(theme.palette.primary.main, 0.08),
                    border: '1px solid',
                    borderColor: theme => alpha(theme.palette.primary.main, 0.2),
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: theme => `0 12px 28px ${alpha(theme.palette.primary.main, 0.3)}`,
                      background: theme => alpha(theme.palette.primary.main, 0.12)
                    },
                    position: 'relative',
                    overflow: 'hidden',
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: 3,
                      background: theme => theme.palette.primary.main,
                      borderRadius: '3px 3px 0 0'
                    }
                  }}>
                    <AttachMoney sx={{
                      fontSize: isMobile ? 32 : 40,
                      color: 'primary.main',
                      mb: isMobile ? 1 : 1.5,
                      opacity: 0.9
                    }} />
                    <Typography variant={isMobile ? 'h5' : 'h4'} sx={{
                      fontWeight: 700,
                      mb: 1,
                      color: 'primary.main'
                    }}>
                      {formatCurrency(purchaseOrder.subtotal || 0)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                      {t('purchaseOrders:labels.subtotal')}
                    </Typography>
                  </Box>
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Box sx={{
                    textAlign: 'center',
                    p: isMobile ? 2 : 3,
                    borderRadius: 1.5,
                    background: theme => alpha(theme.palette.warning.main, 0.08),
                    border: '1px solid',
                    borderColor: theme => alpha(theme.palette.warning.main, 0.2),
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: theme => `0 12px 28px ${alpha(theme.palette.warning.main, 0.3)}`,
                      background: theme => alpha(theme.palette.warning.main, 0.12)
                    },
                    position: 'relative',
                    overflow: 'hidden',
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: 3,
                      background: theme => theme.palette.warning.main,
                      borderRadius: '3px 3px 0 0'
                    }
                  }}>
                    <Receipt sx={{
                      fontSize: isMobile ? 32 : 40,
                      color: 'warning.main',
                      mb: isMobile ? 1 : 1.5,
                      opacity: 0.9
                    }} />
                    <Typography variant={isMobile ? 'h5' : 'h4'} sx={{
                      fontWeight: 700,
                      mb: 1,
                      color: 'warning.main'
                    }}>
                      {formatCurrency(purchaseOrder.tax_amount || 0)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                      {isCanada ? t('purchaseOrders:labels.taxes') : t('purchaseOrders:tax.vat')}
                    </Typography>
                  </Box>
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Box sx={{
                    textAlign: 'center',
                    p: isMobile ? 2 : 3,
                    borderRadius: 1.5,
                    background: theme => alpha(theme.palette.success.main, 0.08),
                    border: '1px solid',
                    borderColor: theme => alpha(theme.palette.success.main, 0.2),
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: theme => `0 12px 28px ${alpha(theme.palette.success.main, 0.3)}`,
                      background: theme => alpha(theme.palette.success.main, 0.12)
                    },
                    position: 'relative',
                    overflow: 'hidden',
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: 3,
                      background: theme => theme.palette.success.main,
                      borderRadius: '3px 3px 0 0'
                    }
                  }}>
                    <Payment sx={{
                      fontSize: isMobile ? 32 : 40,
                      color: 'success.main',
                      mb: isMobile ? 1 : 1.5,
                      opacity: 0.9
                    }} />
                    <Typography variant={isMobile ? 'h5' : 'h4'} sx={{
                      fontWeight: 700,
                      mb: 1,
                      color: 'success.main'
                    }}>
                      {formatCurrency(purchaseOrder.total_amount || 0)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                      {t('purchaseOrders:labels.total')}
                    </Typography>
                  </Box>
                </Grid>
              </Grid>
          </NeumorphicPanel>
        </Box>
      )}

      {/* Tab: AI Analysis */}
      {activeTab === 3 && (
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t('purchaseOrders:ai.intro')}
          </Typography>
          <Grid container spacing={2}>
            {[
              {
                key: 'anomalies',
                icon: <BugReport sx={{ fontSize: 32, color: 'error.main' }} />,
                title: t('purchaseOrders:ai.anomaliesTitle'),
                subtitle: t('purchaseOrders:ai.anomaliesSubtitle'),
                color: 'error',
                btnLabel: t('purchaseOrders:ai.anomaliesButton'),
              },
              {
                key: 'advice',
                icon: <CheckCircleOutline sx={{ fontSize: 32, color: 'success.main' }} />,
                title: t('purchaseOrders:ai.adviceTitle'),
                subtitle: t('purchaseOrders:ai.adviceSubtitle'),
                color: 'success',
                btnLabel: t('purchaseOrders:ai.adviceButton'),
              },
              {
                key: 'market_price',
                icon: <TrendingDown sx={{ fontSize: 32, color: 'primary.main' }} />,
                title: t('purchaseOrders:ai.marketPriceTitle'),
                subtitle: t('purchaseOrders:ai.marketPriceSubtitle'),
                color: 'primary',
                btnLabel: t('purchaseOrders:ai.marketPriceButton'),
              },
            ].map(({ key, icon, title, subtitle, color, btnLabel }) => (
              <Grid item xs={12} key={key}>
                <Card sx={{
                  borderRadius: 1.5,
                  border: '1px solid',
                  borderColor: theme => alpha(theme.palette[color].main, 0.2),
                  boxShadow: 'none',
                }}>
                  <CardContent sx={{ p: isMobile ? 2 : 3 }}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: aiResults[key] ? 2 : 0 }}>
                      {icon}
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="subtitle1" fontWeight={700}>{title}</Typography>
                        <Typography variant="body2" color="text.secondary">{subtitle}</Typography>
                      </Box>
                      {needsOnline(
                        <Button
                          variant={aiResults[key] ? 'outlined' : 'contained'}
                          size="small"
                          color={color}
                          disabled={!online || aiLoading[key]}
                          startIcon={aiLoading[key] ? <CircularProgress size={16} /> : (aiResults[key] ? <Refresh fontSize="small" /> : null)}
                          onClick={() => runAiAnalysis(key)}
                          sx={{ minWidth: 130, flexShrink: 0 }}
                        >
                          {aiLoading[key] ? t('purchaseOrders:ai.analyzing') : (aiResults[key] ? t('purchaseOrders:ai.rerun') : btnLabel)}
                        </Button>
                      )}
                    </Box>

                    {aiLoading[key] && (
                      <LinearProgress color={color} sx={{ borderRadius: 1, mt: 1 }} />
                    )}

                    {aiResults[key] && (
                      <Box sx={{
                        mt: 2,
                        p: 2,
                        bgcolor: theme => alpha(theme.palette[color].main, 0.05),
                        borderRadius: 1.5,
                        borderLeft: '3px solid',
                        borderLeftColor: `${color}.main`,
                      }}>
                        <Box sx={{ 
                          '& p': { mt: 0, mb: 1, fontSize: '0.875rem', lineHeight: 1.6 },
                          '& a': { color: 'primary.main', textDecoration: 'none', fontWeight: 500 },
                          '& a:hover': { textDecoration: 'underline' },
                          '& ul, & ol': { mt: 0, mb: 1, pl: 3 },
                          '& li': { mb: 0.5, fontSize: '0.875rem' },
                          '& h3, & h4': { mt: 2, mb: 1, fontSize: '1rem', fontWeight: 600 },
                        }}>
                          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>
                            {String(aiResults[key] || '')}
                          </ReactMarkdown>
                        </Box>

                        <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
                          <TextField
                            fullWidth
                            size="small"
                            placeholder={t('purchaseOrders:ai.chatPlaceholder')}
                            value={aiInputs[key] || ''}
                            onChange={(e) => setAiInputs(prev => ({ ...prev, [key]: e.target.value }))}
                            onKeyPress={(e) => handleAiInputKeyPress(e, key)}
                            disabled={aiLoading[key]}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: 1 } }}
                          />
                          <IconButton 
                            color="primary" 
                            onClick={() => runAiAnalysis(key, true)}
                            disabled={!online || aiLoading[key] || !aiInputs[key]?.trim()}
                            sx={{ bgcolor: alpha(theme.palette.primary.main, 0.1), '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.2) } }}
                          >
                            {aiLoading[key] ? <CircularProgress size={24} /> : <Send />}
                          </IconButton>
                        </Box>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      )}

      </Box>
      {/* fin zone swipeable */}

      {/* Approve Dialog */}
      <Dialog open={approveDialogOpen} onClose={() => setApproveDialogOpen(false)}>
        <DialogTitle>{t('purchaseOrders:dialogs.approvePO')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('purchaseOrders:messages.confirmApprove')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApproveDialogOpen(false)}>{t('purchaseOrders:buttons.cancel')}</Button>
          <Button onClick={handleApprove} color="success" variant="contained" disabled={!online}>
            {t('purchaseOrders:buttons.approve')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Item Dialog */}
      <Dialog open={addItemDialogOpen} onClose={() => setAddItemDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('purchaseOrders:dialogs.addItem')}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('purchaseOrders:fields.productReference')}
                value={newItem.product_reference}
                onChange={(e) => setNewItem({ ...newItem, product_reference: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={t('purchaseOrders:fields.itemDescription')}
                required
                value={newItem.description}
                onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth
                label={t('purchaseOrders:fields.itemQuantity')}
                type="number"
                required
                value={newItem.quantity}
                onChange={(e) => setNewItem({ ...newItem, quantity: parseInt(e.target.value) || 1 })}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth
                label={t('purchaseOrders:fields.itemUnitPrice')}
                type="number"
                required
                value={newItem.unit_price}
                onChange={(e) => setNewItem({ ...newItem, unit_price: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddItemDialogOpen(false)}>{t('purchaseOrders:buttons.cancel')}</Button>
          <Button
            onClick={handleAddItem}
            variant="contained"
            disabled={!online || !newItem.description || newItem.quantity <= 0}
          >
            {t('purchaseOrders:buttons.add')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* PDF Generation Dialog */}
      <Dialog open={pdfDialogOpen} onClose={() => setPdfDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('purchaseOrders:dialogs.generatePDF')}</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            {settings?.paperSize === 'thermal_80' || settings?.paperSize === 'thermal_58' ? (
              <Alert severity="info" sx={{ mb: 2 }}>
                <Typography variant="body2">
                  {t('purchaseOrders:messages.thermalPrintingMode')}
                </Typography>
                <Typography variant="caption" display="block" sx={{ mt: 1 }}>
                  {t('purchaseOrders:messages.thermalFormat', { size: settings.paperSize === 'thermal_80' ? '80mm' : '58mm' })}
                </Typography>
              </Alert>
            ) : (
              <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>{t('purchaseOrders:labels.poTemplate')}</InputLabel>
                <Select
                  value={selectedTemplate}
                  onChange={(e) => setSelectedTemplate(e.target.value)}
                  label={t('purchaseOrders:labels.poTemplate')}
                >
                  <MenuItem value={TEMPLATE_TYPES.CLASSIC}>{t('purchaseOrders:templates.classic')}</MenuItem>
                  <MenuItem value={TEMPLATE_TYPES.MODERN}>{t('purchaseOrders:templates.modern')}</MenuItem>
                  <MenuItem value={TEMPLATE_TYPES.MINIMAL}>{t('purchaseOrders:templates.minimal')}</MenuItem>
                  <MenuItem value={TEMPLATE_TYPES.PROFESSIONAL}>{t('purchaseOrders:templates.professional')}</MenuItem>
                </Select>
              </FormControl>
            )}
            <Typography variant="body2" color="text.secondary">
              {t('purchaseOrders:messages.pdfStyleInfo')}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPdfDialogOpen(false)}>
            {t('purchaseOrders:buttons.cancel')}
          </Button>
          <Button
            onClick={() => handleGeneratePDF('preview')}
            variant={IS_NATIVE ? 'contained' : 'outlined'}
            disabled={!online || generatingPdf}
            startIcon={generatingPdf ? <CircularProgress size={20} /> : <PictureAsPdf />}
          >
            {t('purchaseOrders:buttons.preview')}
          </Button>
          {/* Imprimer + Telecharger masques sur mobile (apercu integre suffit). */}
          {!IS_NATIVE && (
            <Button
              onClick={() => handleGeneratePDF('print')}
              variant="outlined"
              disabled={!online || generatingPdf}
              startIcon={<Print />}
            >
              {t('purchaseOrders:buttons.print')}
            </Button>
          )}
          {!IS_NATIVE && (
            <Button
              onClick={() => handleGeneratePDF('download')}
              variant="contained"
              disabled={!online || generatingPdf}
              startIcon={generatingPdf ? <CircularProgress size={20} /> : <Download />}
            >
              {generatingPdf ? t('purchaseOrders:labels.generating') : t('purchaseOrders:buttons.download')}
            </Button>
          )}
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
          {t('purchaseOrders:dialogs.sendEmail.title')}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('purchaseOrders:dialogs.sendEmail.recipient')}
                  type="email"
                  value={emailData.recipient_email}
                  onChange={(e) => setEmailData({ ...emailData, recipient_email: e.target.value })}
                  required
                  helperText={t('purchaseOrders:dialogs.sendEmail.recipientHelp')}
                />
              </Grid>
              <Grid item xs={12}>
                <FormControl fullWidth>
                  <InputLabel>{t('purchaseOrders:labels.poTemplate')}</InputLabel>
                  <Select
                    value={selectedTemplate}
                    onChange={(e) => setSelectedTemplate(e.target.value)}
                    label={t('purchaseOrders:labels.poTemplate')}
                  >
                    <MenuItem value={TEMPLATE_TYPES.CLASSIC}>{t('purchaseOrders:templates.classic')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.MODERN}>{t('purchaseOrders:templates.modern')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.MINIMAL}>{t('purchaseOrders:templates.minimal')}</MenuItem>
                    <MenuItem value={TEMPLATE_TYPES.PROFESSIONAL}>{t('purchaseOrders:templates.professional')}</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('purchaseOrders:dialogs.sendEmail.message')}
                  multiline
                  rows={8}
                  value={emailData.custom_message}
                  onChange={(e) => setEmailData({ ...emailData, custom_message: e.target.value })}
                  helperText={t('purchaseOrders:dialogs.sendEmail.messageHelp')}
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
            {t('purchaseOrders:buttons.cancel')}
          </Button>
          <Button
            onClick={handleSendEmail}
            color="primary"
            variant="contained"
            disabled={!online || !emailData.recipient_email || sendingEmail}
            startIcon={sendingEmail ? <CircularProgress size={20} /> : <Send />}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {sendingEmail ? t('purchaseOrders:labels.sending') : t('purchaseOrders:dialogs.sendEmail.send')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Visionneuse PDF integree (apercu dans l'app) */}
      <PdfViewerDialog {...pdfViewer.dialogProps} />
    </Box>
  );
}

export default PurchaseOrderDetail;