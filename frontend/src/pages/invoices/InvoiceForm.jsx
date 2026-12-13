import React, { useState, useEffect, useRef } from 'react';
import { getPaymentMethods } from '../../constants/paymentMethods';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  TextField,
  Autocomplete,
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
  IconButton,
  Chip,
  Divider,
  CircularProgress,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Stack,
  Collapse,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  ArrowBack,
  Save,
  Add,
  Edit,
  Delete,
  Search,
  Business,
  AttachMoney,
  Receipt,
  Send,
  Description,
  Close,
  Tune,
  ExpandMore,
  ExpandLess,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import { invoicesAPI, clientsAPI, productsAPI, contractsAPI } from '../../services/api';
import { offlineData } from '../../services/offline/entities';
import { queueSettleInvoice } from '../../services/offline';
import { clearDemoInvoice, loadDemoInvoice } from '../../utils/demoInvoiceDraft';
import { formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import QuickCreateDialog from '../../components/common/QuickCreateDialog';
import { clientFields, getProductFields, serviceFields } from '../../config/quickCreateFields';
import ProductSelectionDialog from '../../components/invoices/ProductSelectionDialog';
import VatRateSelect from '../../components/invoices/VatRateSelect';
import useVatSettings from '../../hooks/useVatSettings';
import { computeVat, deriveLegacyRate, formatRate, hasLineRates, roundMoney, toNumber } from '../../utils/vat';
import RichTextEditor from '../../components/common/RichTextEditor';
import { textToHtml, isRichTextEmpty } from '../../utils/richText';

function InvoiceForm() {
  const { t, i18n } = useTranslation(['invoices', 'common']);
  const { format: formatCurrency } = useCurrency();
  // TVA par ligne : taux proposés selon le pays de l'organisation (ex. 19 %, 7 %, 0 % en Allemagne)
  const vatSettings = useVatSettings();
  const vatExempt = vatSettings.vatExempt; // petite entreprise exonérée : jamais de TVA
  const vatRateOptions = vatSettings.vatRates.length ? vatSettings.vatRates : [toNumber(vatSettings.defaultTaxRate), 0];
  // Dernier taux appliqué à toutes les lignes (ou taux effectif d'une ancienne facture) :
  // sert de taux par défaut des nouvelles lignes, sinon le taux par défaut de l'organisation.
  const [bulkRate, setBulkRate] = useState(null);
  const defaultLineRate = vatExempt ? 0 : (bulkRate ?? toNumber(vatSettings.defaultTaxRate));
  const emptyItem = () => ({
    description: '', detailed_description: '', quantity: 1, unit_price: 0, product_reference: '', product: null, batch: null, batch_number: '',
    discount_percent: 0, tax_rate: defaultLineRate,
  });
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isEdit = Boolean(id);
  const clientIdFromUrl = searchParams.get('clientId');
  const contractIdFromUrl = searchParams.get('contractId');

  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [productsLoadError, setProductsLoadError] = useState(false);
  const [contracts, setContracts] = useState([]);
  const [items, setItems] = useState([]);
  // Options avancees repliees par defaut (formulaire minimal et fluide).
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    client: null,
    contract: null,
    issue_date: new Date().toISOString().split('T')[0],
    due_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +30 jours
    discount_type: 'percent',
    discount_value: 0,
    status: 'paid',
    payment_method: '',
  });

  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItemIndex, setEditingItemIndex] = useState(-1);
  const [newItem, setNewItem] = useState({
    description: '',
    detailed_description: '',
    quantity: 1,
    unit_price: 0,
    product_reference: '',
    product: null,
    batch: null,
    batch_number: ''
  });

  // Quick Create states
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [serviceDialogOpen, setServiceDialogOpen] = useState(false);

  useEffect(() => {
    fetchClients();
    fetchProducts();
    fetchContracts();
  }, []);

  useEffect(() => {
    if (isEdit && id) {
      fetchInvoice();
    }
  }, [id, isEdit]);

  // Facture préparée dans la démo IA de la page d'accueil (avant l'inscription) : pré-remplissage
  const fromDemo = searchParams.get('from') === 'demo';
  useEffect(() => {
    if (!fromDemo || isEdit) return;
    const demo = loadDemoInvoice();
    if (!demo) return;
    const demoRate = demo.tax_rate ?? null;
    if (demoRate !== null) setBulkRate(toNumber(demoRate));
    setItems((demo.items || []).map((l) => ({
      product: null,
      batch: null,
      description: l.description,
      product_reference: '',
      quantity: l.quantity,
      unit_price: l.unit_price,
      total_price: l.total,
      tax_rate: demoRate !== null ? toNumber(demoRate) : defaultLineRate,
    })));
    setFormData((prev) => ({
      ...prev,
      title: prev.title || t('invoices:form.demoTitle', { name: demo.client?.name || '' }).trim(),
      status: 'sent',
    }));
    enqueueSnackbar(t('invoices:messages.demoPrefilled'), { variant: 'info' });
  }, [fromDemo, isEdit]);

  // Titre et description remplis automatiquement à partir des éléments de la
  // facture (comme sur le logiciel du Centre Julianna) : on n'a plus besoin de
  // les saisir. Seulement en création, jamais par-dessus un texte tapé à la
  // main (on reprend la main si l'utilisateur vide le champ).
  const titleTouched = useRef(false);
  const descriptionTouched = useRef(false);
  useEffect(() => {
    if (isEdit || fromDemo) return;
    const names = [...new Set(items.map((i) => (i.description || '').trim()).filter(Boolean))];
    const title = names.slice(0, 3).join(', ') + (names.length > 3 ? ` (+${names.length - 3})` : '');
    const description = textToHtml(items
      .filter((i) => (i.description || '').trim())
      .map((i) => `${i.quantity} × ${i.description}`)
      .join('\n'));
    setFormData((prev) => ({
      ...prev,
      title: titleTouched.current ? prev.title : title,
      description: descriptionTouched.current ? prev.description : description,
    }));
  }, [items, isEdit, fromDemo]);

  const handleTitleChange = (e) => {
    const value = e.target.value;
    titleTouched.current = value.trim() !== '';
    setFormData((prev) => ({ ...prev, title: value }));
  };
  // Éditeur de texte enrichi : seule une saisie de l'utilisateur bloque le remplissage auto.
  const handleDescriptionChange = (html, source) => {
    if (source === 'user') descriptionTouched.current = !isRichTextEmpty(html);
    setFormData((prev) => (prev.description === html ? prev : { ...prev, description: html }));
  };

  // Pre-select client from URL
  useEffect(() => {
    if (clientIdFromUrl && clients.length > 0 && !formData.client && !isEdit) {
      const client = clients.find(c => c.id === clientIdFromUrl);
      if (client) {
        setFormData(prev => ({ ...prev, client }));
        enqueueSnackbar(t('invoices:messages.clientPreselected', { name: client.name }), { variant: 'info' });
      }
    }
  }, [clientIdFromUrl, clients, formData.client, isEdit]);

  // Pre-select contract from URL
  useEffect(() => {
    if (contractIdFromUrl && contracts.length > 0 && !formData.contract && !isEdit) {
      const contract = contracts.find(c => String(c.id) === String(contractIdFromUrl));
      if (contract) {
        setFormData(prev => ({ ...prev, contract }));
        enqueueSnackbar(t('invoices:messages.contractPreselected', { title: contract.title }), { variant: 'info' });
      }
    }
  }, [contractIdFromUrl, contracts, formData.contract, isEdit]);

  const fetchClients = async () => {
    try {
      const response = await offlineData.clients.list();
      const raw = response.data.results || response.data || [];
      // Déduplique par id au cas où l'API renverrait des doublons
      const seen = new Set();
      const unique = raw.filter(c => { if (seen.has(c.id)) return false; seen.add(c.id); return true; });
      setClients(unique);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadClientsError'), { variant: 'error' });
    }
  };

  const fetchProducts = async () => {
    try {
      const response = await offlineData.products.list();
      // Supporter réponse paginée (results) ou tableau direct
      const data = response.data;
      setProducts(Array.isArray(data) ? data : (data.results || []));
      setProductsLoadError(false);
    } catch (error) {
      setProductsLoadError(true);
      enqueueSnackbar(t('invoices:messages.loadProductsError'), { variant: 'error' });
    }
  };

  const fetchContracts = async () => {
    try {
      const response = await contractsAPI.list();
      setContracts(response.data.results || []);
    } catch (error) {
      console.error('Error loading contracts:', error);
    }
  };

  const fetchInvoice = async () => {
    setLoading(true);
    try {
      const response = await offlineData.invoices.get(id);
      const invoice = response.data;
      setFormData({
        title: invoice.title || '',
        description: textToHtml(invoice.description || ''),
        client: invoice.client,
        contract: invoice.contract,
        issue_date: invoice.issue_date ? invoice.issue_date.split('T')[0] : new Date().toISOString().split('T')[0],
        due_date: invoice.due_date ? invoice.due_date.split('T')[0] : '',
        discount_type: invoice.discount_type || 'percent',
        discount_value: invoice.discount_value || 0,
        status: invoice.status || 'paid',
        payment_method: invoice.payment_method || '',
      });
      // Montants reçus en chaînes ("100.00") : conversion en nombres pour les calculs
      let loadedItems = (invoice.items || []).map((item) => ({
        ...item,
        quantity: toNumber(item.quantity),
        unit_price: toNumber(item.unit_price),
        total_price: toNumber(item.total_price),
        discount_percent: toNumber(item.discount_percent),
        tax_rate: toNumber(item.tax_rate),
      }));
      // Ancienne facture (taux global, lignes sans taux) : on reporte le taux effectif sur chaque
      // ligne pour que l'enregistrement ne modifie pas les montants.
      if (!hasLineRates(loadedItems)) {
        const legacyRate = deriveLegacyRate(invoice.tax_amount, invoice.subtotal, invoice.discount_amount);
        if (legacyRate !== null) {
          loadedItems = loadedItems.map((item) => ({ ...item, tax_rate: legacyRate }));
          setBulkRate(legacyRate);
        }
      }
      setItems(loadedItems);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadInvoiceFormError'), { variant: 'error' });
      navigate('/invoices');
    } finally {
      setLoading(false);
    }
  };

  const calculateSubtotal = () => {
    const subtotal = items.reduce((sum, item) => sum + toNumber(item.total_price), 0);
    return isNaN(subtotal) ? 0 : subtotal;
  };

  // Remise globale : pourcentage du sous-total ou montant fixe (plafonné au sous-total)
  const calculateDiscount = () => {
    const subtotal = calculateSubtotal();
    const value = parseFloat(formData.discount_value) || 0;
    if (value <= 0 || subtotal <= 0) return 0;
    const discount = formData.discount_type === 'percent'
      ? (subtotal * value) / 100
      : value;
    return Math.min(discount, subtotal);
  };

  // TVA par ligne : base = total de la ligne − sa part de la remise globale ; TVA = base × taux
  // (même règle que le serveur, cf. utils/vat.js). Petite entreprise exonérée : pas de TVA.
  const calculateVat = () => {
    if (vatExempt) return { taxAmount: 0, breakdown: [] };
    return computeVat(items, calculateSubtotal(), calculateDiscount());
  };

  const calculateTaxAmount = () => calculateVat().taxAmount;

  const calculateTotal = () => {
    const total = calculateSubtotal() - calculateDiscount() + calculateTaxAmount();
    return isNaN(total) ? 0 : roundMoney(total);
  };

  // Taux commun à toutes les lignes (null si les taux diffèrent)
  const commonLineRate = () => {
    if (items.length === 0) return defaultLineRate;
    const first = toNumber(items[0].tax_rate);
    return items.every((it) => toNumber(it.tax_rate) === first) ? first : null;
  };

  // « Appliquer ce taux à toutes les lignes » (utilisateurs à taux unique)
  const applyRateToAllLines = (rate) => {
    const r = rate === '' ? 0 : toNumber(rate);
    setBulkRate(r);
    setItems((prev) => prev.map((it) => ({ ...it, tax_rate: r })));
  };

  const taxLabel = () => {
    if (vatExempt) return t('invoices:vat.exemptShort');
    const { breakdown } = calculateVat();
    const withVat = breakdown.filter((g) => g.rate > 0);
    if (breakdown.length > 1) return t('invoices:vat.mixedRates');
    const rate = withVat.length === 1 ? withVat[0].rate : (commonLineRate() ?? 0);
    return t('invoices:labels.vatRate', { rate: formatRate(rate, i18n.language) });
  };

  // Ventilation par taux (affichée dès qu'il y a plusieurs taux)
  const renderVatBreakdown = () => {
    if (vatExempt) return null;
    const { breakdown } = calculateVat();
    if (breakdown.length < 2) return null;
    return (
      <Box sx={{ mt: 1.5, px: 0.5 }}>
        {breakdown.map((g) => (
          <Box key={g.rate} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {t('invoices:vat.breakdownLine', { rate: formatRate(g.rate, i18n.language), base: formatCurrency(g.base) })}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{formatCurrency(g.vat)}</Typography>
          </Box>
        ))}
      </Box>
    );
  };

  // Contrôle « taux pour toutes les lignes » (remplace l'ancien champ de taux unique)
  const renderBulkVatControl = (size = 'small') => {
    if (vatExempt) {
      return (
        <Alert severity="info" sx={{ mt: 1.5, borderRadius: 2 }}>{t('invoices:vat.exemptInfo')}</Alert>
      );
    }
    const common = commonLineRate();
    return (
      <Box sx={{ mt: 1.5 }}>
        <VatRateSelect
          value={common ?? defaultLineRate}
          onChange={applyRateToAllLines}
          rates={vatRateOptions}
          label={t('invoices:vat.applyToAll')}
          size={size}
        />
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, px: 0.5 }}>
          {common === null ? t('invoices:vat.mixedRatesHint') : t('invoices:vat.applyToAllHint')}
        </Typography>
      </Box>
    );
  };

  // Quick Create handlers
  const handleClientCreated = (result) => {
    enqueueSnackbar(result.message || t('common:messages.clientCreatedSuccess'), { variant: 'success' });
    // Ajouter le nouveau client à la liste
    setClients(prev => [...prev, result.data]);
    // Sélectionner automatiquement le nouveau client
    setFormData(prev => ({ ...prev, client: result.data }));
    fetchClients(); // Rafraîchir la liste complète
  };

  const handleProductCreated = (result) => {
    enqueueSnackbar(result.message || t('common:messages.productCreatedSuccess'), { variant: 'success' });
    // Ajouter le nouveau produit à la liste
    setProducts(prev => [...prev, result.data]);
    // Pré-remplir le formulaire d'item avec ce produit
    setNewItem(prev => ({
      ...prev,
      product: result.data,
      product_reference: result.data.reference || '',
      description: result.data.name,
      unit_price: parseFloat(result.data.price) || 0
    }));
    fetchProducts(); // Rafraîchir la liste complète
  };

  const handleAddItem = () => {
    // Coercition : les champs peuvent être vides ('') pendant la saisie mobile.
    const qty = parseFloat(newItem.quantity);
    const unitPrice = parseFloat(newItem.unit_price);
    if (!newItem.description || !(qty > 0) || !(unitPrice > 0)) {
      enqueueSnackbar(t('invoices:messages.fillAllRequiredFields'), { variant: 'error' });
      return;
    }

    const lineDiscount = toNumber(newItem.discount_percent);
    const item = {
      ...newItem,
      quantity: qty,
      unit_price: unitPrice,
      discount_percent: lineDiscount,
      total_price: roundMoney(qty * unitPrice * (1 - lineDiscount / 100)),
      tax_rate: vatExempt ? 0 : toNumber(newItem.tax_rate),
    };

    if (editingItemIndex >= 0) {
      const updatedItems = [...items];
      updatedItems[editingItemIndex] = item;
      setItems(updatedItems);
      setEditingItemIndex(-1);
    } else {
      setItems(prev => [...prev, item]);
    }

    setNewItem(emptyItem());
    setItemDialogOpen(false);
  };

  const handleEditItem = (index) => {
    const item = items[index];
    if (!item) return;
    // S'assurer de récupérer l'objet produit complet pour l'Autocomplete si possible
    const fullProduct = typeof item.product === 'string' || typeof item.product === 'number'
      ? products.find(p => p.id === item.product)
      : item.product;

    setNewItem({
      ...item,
      product: fullProduct || item.product,
      batch: typeof item.batch === 'string' || typeof item.batch === 'number' && fullProduct?.batches
        ? fullProduct.batches.find(b => b.id === item.batch)
        : item.batch
    });
    setEditingItemIndex(index);
    setItemDialogOpen(true);
  };

  const handleDeleteItem = (index) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleProductSelect = (product) => {
    if (product) {
      setNewItem(prev => ({
        ...prev,
        product: product,
        description: product.name,
        unit_price: product.price || 0,
        product_reference: product.reference || ''
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (items.length === 0) {
      enqueueSnackbar(t('invoices:messages.addAtLeastOneItem'), { variant: 'error' });
      return;
    }

    setLoading(true);
    try {
      const subtotal = calculateSubtotal();
      const taxAmount = calculateTaxAmount();
      const totalAmount = calculateTotal();

      const payload = {
        ...formData,
        client: formData.client ? formData.client.id : null,
        contract: formData.contract ? formData.contract.id : null,
        items: items.map(item => ({
          product: (item.product && item.product.id) ? item.product.id : item.product,
          batch: (item.batch && item.batch.id) ? item.batch.id : item.batch,
          description: item.description,
          detailed_description: item.detailed_description || '',
          quantity: item.quantity,
          unit_price: item.unit_price,
          product_reference: item.product_reference,
          discount_percent: toNumber(item.discount_percent),
          tax_rate: vatExempt ? 0 : toNumber(item.tax_rate),
          total_price: item.total_price
        })),
        subtotal: subtotal || 0,
        tax_amount: roundMoney(taxAmount || 0),
        total_amount: totalAmount || 0,
        discount_type: formData.discount_type || 'percent',
        discount_value: parseFloat(formData.discount_value) || 0
      };

      let targetId = id;
      if (isEdit) {
        await offlineData.invoices.update(id, payload);
        enqueueSnackbar(t('invoices:messages.invoiceUpdatedSuccess'), { variant: 'success' });
      } else {
        const res = await offlineData.invoices.create(payload);
        targetId = res?.data?.id || null;
        enqueueSnackbar(t('invoices:messages.invoiceCreatedSuccess'), { variant: 'success' });

        // Facture creee en "Payee" -> on enregistre automatiquement le paiement
        // du montant total (encaissement au comptant), sauf si deja paye cote serveur.
        if (targetId && res?.data?._offline) {
          // Enregistree sur l'appareil (pas de reseau) : envoi et paiement a la synchro
          if (formData.status === 'paid' && (totalAmount || 0) > 0) {
            await queueSettleInvoice(targetId, {
              payment_date: new Date().toISOString().split('T')[0],
              payment_method: formData.payment_method || 'cash',
            });
          }
          enqueueSnackbar(t('invoices:messages.offlineSaved'), { variant: 'info' });
        } else if (targetId && formData.status === 'paid' && (totalAmount || 0) > 0) {
          try {
            await invoicesAPI.addPayment(targetId, {
              amount: totalAmount,
              payment_date: new Date().toISOString().split('T')[0],
              payment_method: formData.payment_method || 'cash',
            });
          } catch (payErr) {
            console.warn('paiement auto:', payErr?.response?.data || payErr?.message);
          }
        }

        // Rétention phase 1 : déclencher la demande push après la 1ère facture
        if (!localStorage.getItem('first_invoice_created')) {
          localStorage.setItem('first_invoice_created', 'true');
          window.dispatchEvent(new CustomEvent('first-invoice-created'));
        }
      }

      if (fromDemo && !isEdit) clearDemoInvoice(); // la facture de la démo est maintenant dans le compte

      // Rediriger vers le détail de la facture (et non l'index)
      navigate(targetId ? `/invoices/${targetId}` : '/invoices');
    } catch (error) {
      console.error('Erreur API:', error);
      console.error('Response data:', error.response?.data);

      let errorMessage = isEdit ? t('invoices:messages.updateError') : t('invoices:messages.creationError');

      // Afficher les erreurs de validation détaillées
      if (error.response?.data) {
        const errors = error.response.data;
        if (typeof errors === 'object') {
          const errorDetails = Object.entries(errors)
            .map(([field, messages]) => `${field}: ${Array.isArray(messages) ? messages.join(', ') : messages}`)
            .join(' | ');
          errorMessage = `${errorMessage}: ${errorDetails}`;
        } else if (typeof errors === 'string') {
          errorMessage = `${errorMessage}: ${errors}`;
        }
      }

      enqueueSnackbar(errorMessage, { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const MobileItemCard = ({ item, index }) => (
    <Card sx={{
      mb: 1.25,
      borderRadius: 1,
      background: 'rgba(255, 255, 255, 0.9)',
      backdropFilter: 'blur(12px)',
      border: '1px solid rgba(255, 255, 255, 0.3)',
      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
      '&:hover': {
        transform: 'translateY(-1px)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
        borderColor: 'primary.main',
        background: 'rgba(255, 255, 255, 0.95)'
      }
    }}>
      <CardContent sx={{ p: 1.5 }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={0.75}>
          <Box>
            <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
              {item.product_reference || t('invoices:labels.notAvailable')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.75rem', lineHeight: 1.4 }}>
              {item.description}
            </Typography>
            {item.detailed_description && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'pre-line', fontSize: '0.7rem' }}>
                {item.detailed_description}
              </Typography>
            )}
          </Box>
          <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
            {formatCurrency(item.total_price)}
          </Typography>
        </Box>
        <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem', lineHeight: 1.4 }}>
            {item.quantity} × {formatCurrency(item.unit_price)}
            {!vatExempt && ` · ${t('invoices:vat.rateShort', { rate: formatRate(item.tax_rate, i18n.language) })}`}
          </Typography>
          <Stack direction="row" spacing={0.5}>
            <IconButton
              size="small"
              onClick={() => handleEditItem(index)}
              sx={{
                bgcolor: 'rgba(66, 66, 66, 0.08)',
                color: 'text.secondary',
                width: 26,
                height: 26,
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                '&:hover': {
                  bgcolor: 'secondary.main',
                  color: 'white',
                  transform: 'scale(1.1)',
                  boxShadow: '0 2px 8px rgba(66, 66, 66, 0.3)'
                }
              }}
            >
              <Edit fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              onClick={() => handleDeleteItem(index)}
              sx={{
                bgcolor: 'rgba(211, 47, 47, 0.08)',
                color: 'error.main',
                width: 26,
                height: 26,
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                '&:hover': {
                  bgcolor: 'error.main',
                  color: 'white',
                  transform: 'scale(1.1)',
                  boxShadow: '0 2px 8px rgba(211, 47, 47, 0.3)'
                }
              }}
            >
              <Delete fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );

  if (loading && isEdit) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 } }}>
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
          <Typography variant="h4" sx={{ fontSize: isMobile ? '1.5rem' : '2rem', fontWeight: 600 }}>
            {isEdit ? t('invoices:editInvoice') : t('invoices:newInvoice')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button
            variant="outlined"
            onClick={() => navigate('/invoices')}
            size={isMobile ? 'small' : 'medium'}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            variant="contained"
            startIcon={<Save />}
            onClick={handleSubmit}
            disabled={loading}
            size={isMobile ? 'small' : 'medium'}
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {loading ? t('invoices:labels.savingLabel') : t('invoices:buttons.save')}
          </Button>
        </Box>
      </Box>

      {/* Actions Mobile - Affiché uniquement sur mobile */}
      <Box sx={{ mb: 2, display: { xs: 'flex', md: 'none' }, justifyContent: 'space-between', alignItems: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            startIcon={<ArrowBack />}
            onClick={() => navigate('/invoices')}
            size="small"
          >
            {t('common:buttons.back', 'Retour')}
          </Button>
          <Typography variant="h6" noWrap sx={{ flex: 1, ml: 1 }}>
            {isEdit ? t('invoices:editInvoice') : t('invoices:newInvoice')}
          </Typography>
        </Stack>
        {/* Sur mobile : actions compactes en icônes pour libérer la barre */}
        <Stack direction="row" spacing={1} alignItems="center">
          <IconButton
            onClick={() => navigate('/invoices')}
            size="small"
            aria-label={t('invoices:buttons.cancel')}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}
          >
            <Close fontSize="small" />
          </IconButton>
          <IconButton
            onClick={handleSubmit}
            disabled={loading}
            size="small"
            aria-label={t('invoices:buttons.save')}
            sx={{ bgcolor: 'primary.main', color: '#fff', borderRadius: 2, '&:hover': { bgcolor: 'primary.dark' }, '&.Mui-disabled': { bgcolor: 'action.disabledBackground' } }}
          >
            {loading ? <CircularProgress size={18} color="inherit" /> : <Save fontSize="small" />}
          </IconButton>
        </Stack>
      </Box>
      <Box sx={{ px: isMobile ? 2 : 0 }}>
      <form onSubmit={handleSubmit}>
        {isMobile ? (
          <Box>
            {/* Bouton "Plus d'options" : le formulaire reste minimal par defaut
                (Client -> Articles -> Total). Les details sont replies ici. */}
            <Button
              fullWidth
              variant="outlined"
              onClick={() => setShowAdvanced((v) => !v)}
              startIcon={<Tune />}
              endIcon={showAdvanced ? <ExpandLess /> : <ExpandMore />}
              sx={{ mb: 2, borderRadius: 2, textTransform: 'none', justifyContent: 'space-between', color: 'text.secondary', borderColor: 'divider' }}
            >
              {showAdvanced ? t('invoices:form.hideOptions') : t('invoices:form.moreOptions')}
            </Button>

            {/* Basic Information Mobile (replie) */}
            <Collapse in={showAdvanced} unmountOnExit>
            <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                  {t('invoices:labels.generalInformation')}
                </Typography>
                <Stack spacing={2}>
                  <TextField
                    fullWidth
                    label={t('invoices:labels.invoiceTitleField')}
                    value={formData.title}
                    onChange={handleTitleChange}
                    size="small"
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />
                  <RichTextEditor
                    label={t('invoices:labels.description')}
                    value={formData.description}
                    onChange={handleDescriptionChange}
                    minHeight={80}
                  />
                  <Grid container spacing={1}>
                    <Grid item xs={formData.status === 'paid' ? 12 : 6}>
                      <TextField
                        fullWidth
                        label={t('invoices:fields.issueDate')}
                        type="date"
                        value={formData.issue_date}
                        onChange={(e) => setFormData({ ...formData, issue_date: e.target.value })}
                        InputLabelProps={{ shrink: true }}
                        size="small"
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                    </Grid>
                    {formData.status !== 'paid' && (
                      <Grid item xs={6}>
                        <TextField
                          fullWidth
                          label={t('invoices:labels.dueDateLabel')}
                          type="date"
                          value={formData.due_date}
                          onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                          InputLabelProps={{ shrink: true }}
                          size="small"
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                    )}
                  </Grid>
                </Stack>
              </CardContent>
            </Card>
            </Collapse>

            {/* Client Selection Mobile */}
            <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                    {t('invoices:labels.client')}
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={() => setClientDialogOpen(true)}
                    sx={{
                      bgcolor: 'primary.main',
                      color: 'white',
                      '&:hover': { bgcolor: 'primary.dark' },
                      width: 28,
                      height: 28
                    }}
                  >
                    <Add fontSize="small" />
                  </IconButton>
                </Box>
                <Autocomplete
                  options={clients}
                  getOptionLabel={(option) => option.name || ''}
                  value={formData.client}
                  onChange={(event, newValue) => {
                    setFormData({ ...formData, client: newValue });
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={t('invoices:fields.selectClient')}
                      size="small"
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                  )}
                />

                {showAdvanced && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                    {t('invoices:labels.contract')}
                  </Typography>
                  <Autocomplete
                    options={contracts}
                    getOptionLabel={(option) => option.contract_number || option.title || ''}
                    value={formData.contract}
                    onChange={(event, newValue) => {
                      setFormData({ ...formData, contract: newValue });
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={t('invoices:fields.linkContract')}
                        size="small"
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                    )}
                  />
                </Box>
                )}

                {formData.client && (
                  <Box sx={{ mt: 1.5, p: 1.5, bgcolor: 'grey.50', borderRadius: 1 }}>
                    <Typography variant="body2" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                      {formData.client.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                      {formData.client.email}
                    </Typography>
                  </Box>
                )}
              </CardContent>
            </Card>

            {/* Items Mobile */}
            <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                    {t('invoices:labels.billedItems')}
                  </Typography>
                  <Button
                    variant="contained"
                    startIcon={<Add />}
                    onClick={() => {
                      setNewItem(emptyItem());
                      setEditingItemIndex(-1);
                      setItemDialogOpen(true);
                    }}
                    size="small"
                    sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
                  >
                    {t('invoices:buttons.add')}
                  </Button>
                </Box>
                {items.map((item, index) => (
                  <MobileItemCard key={index} item={item} index={index} />
                ))}
                {items.length === 0 && (
                  <Typography color="text.secondary" sx={{ fontSize: '0.875rem', textAlign: 'center', py: 2 }}>
                    {t('invoices:messages.noItemsAddedMessage')}
                  </Typography>
                )}
              </CardContent>
            </Card>

            {/* Financial Summary Mobile */}
            <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                  {t('invoices:labels.financialSummary')}
                </Typography>
                <Grid container spacing={1}>
                  <Grid item xs={4}>
                    <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'primary.50', borderRadius: 1 }}>
                      <Typography variant="h6" color="primary" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                        {formatCurrency(calculateSubtotal())}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                        {t('invoices:labels.subtotal')}
                      </Typography>
                    </Box>
                  </Grid>
                  <Grid item xs={4}>
                    <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'warning.50', borderRadius: 1 }}>
                      <Typography variant="h6" color="warning.main" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                        {formatCurrency(calculateTaxAmount())}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                        {taxLabel()}
                      </Typography>
                    </Box>
                  </Grid>
                  <Grid item xs={4}>
                    <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'success.50', borderRadius: 1 }}>
                      <Typography variant="h6" color="success.main" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                        {formatCurrency(calculateTotal())}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                        {t('invoices:labels.totalTTC')}
                      </Typography>
                    </Box>
                  </Grid>
                </Grid>
                {renderVatBreakdown()}
                {vatExempt && renderBulkVatControl('small')}
                <Collapse in={showAdvanced} unmountOnExit>
                {!vatExempt && renderBulkVatControl('small')}
                {/* Encart Remise dédié (mobile) */}
                <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, border: '1px dashed', borderColor: 'divider', bgcolor: 'action.hover' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
                    <AttachMoney sx={{ fontSize: 18 }} color="action" />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{t('invoices:discount.title')}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <FormControl size="small" sx={{ minWidth: 104 }}>
                      <InputLabel>{t('invoices:discount.type')}</InputLabel>
                      <Select
                        value={formData.discount_type}
                        label={t('invoices:discount.type')}
                        onChange={(e) => setFormData({ ...formData, discount_type: e.target.value })}
                        sx={{ borderRadius: 2 }}
                      >
                        <MenuItem value="percent">%</MenuItem>
                        <MenuItem value="amount">{t('invoices:discount.amount')}</MenuItem>
                      </Select>
                    </FormControl>
                    <TextField
                      fullWidth
                      label={formData.discount_type === 'percent' ? t('invoices:discount.valuePercent') : t('invoices:discount.valueAmount')}
                      type="number"
                      value={formData.discount_value}
                      onChange={(e) => setFormData({ ...formData, discount_value: parseFloat(e.target.value) || 0 })}
                      inputProps={{ min: 0, step: 0.01 }}
                      size="small"
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                  </Box>
                  {calculateDiscount() > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1, px: 0.5 }}>
                      <Typography variant="body2" color="error.main">{t('invoices:discount.applied')}</Typography>
                      <Typography variant="body2" color="error.main" fontWeight={600}>
                        −{formatCurrency(calculateDiscount())}
                      </Typography>
                    </Box>
                  )}
                </Box>
                </Collapse>
              </CardContent>
            </Card>

            {/* Status Mobile (replie) */}
            <Collapse in={showAdvanced} unmountOnExit>
            <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
              <CardContent sx={{ p: 2 }}>
                <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                  {t('common:labels.status')}
                </Typography>
                <Stack spacing={1.5}>
                  <FormControl fullWidth size="small">
                    <InputLabel>{t('invoices:labels.invoiceStatusField')}</InputLabel>
                    <Select
                      value={formData.status}
                      label={t('invoices:labels.invoiceStatusField')}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      sx={{ borderRadius: 2 }}
                    >
                      <MenuItem value="quote">{t('invoices:status.quote')}</MenuItem>
                      <MenuItem value="draft">{t('invoices:status.draft')}</MenuItem>
                      <MenuItem value="sent">{t('invoices:status.sent')}</MenuItem>
                      <MenuItem value="pending">{t('invoices:status.pending')}</MenuItem>
                      <MenuItem value="paid">{t('invoices:status.paid')}</MenuItem>
                      <MenuItem value="cancelled">{t('invoices:status.cancelled')}</MenuItem>
                    </Select>
                  </FormControl>
                  {formData.status === 'paid' && (
                  <FormControl fullWidth size="small">
                    <InputLabel>{t('invoices:labels.paymentMethod')}</InputLabel>
                    <Select
                      value={formData.payment_method || ''}
                      label={t('invoices:labels.paymentMethod')}
                      onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                      sx={{ borderRadius: 2 }}
                    >
                      <MenuItem value="">{t('invoices:paymentMethods.none')}</MenuItem>
                      {getPaymentMethods(t).map((m) => (
                        <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  )}
                </Stack>
              </CardContent>
            </Card>
            </Collapse>
          </Box>
        ) : (
          <Grid container spacing={3}>
            {/* Left Column */}
            <Grid item xs={12} md={8}>
              {/* Basic Information */}
              <Card sx={{ mb: 3, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                    {t('invoices:labels.generalInformation')}
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12}>
                      <TextField
                        fullWidth
                        label={t('invoices:labels.invoiceTitleField')}
                        value={formData.title}
                        onChange={handleTitleChange}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                    </Grid>
                    <Grid item xs={12}>
                      <RichTextEditor
                        label={t('invoices:labels.description')}
                        value={formData.description}
                        onChange={handleDescriptionChange}
                        placeholder={t('invoices:labels.descriptionRichHint', 'Description (gras, listes, titres…)')}
                      />
                    </Grid>
                    <Grid item xs={12} sm={formData.status === 'paid' ? 12 : 6}>
                      <TextField
                        fullWidth
                        label={t('invoices:fields.issueDate')}
                        type="date"
                        value={formData.issue_date}
                        onChange={(e) => setFormData({ ...formData, issue_date: e.target.value })}
                        InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                    </Grid>
                    {formData.status !== 'paid' && (
                      <Grid item xs={12} sm={6}>
                        <TextField
                          fullWidth
                          label={t('invoices:labels.dueDateLabel')}
                          type="date"
                          value={formData.due_date}
                          onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                          InputLabelProps={{ shrink: true }}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                    )}
                  </Grid>
                </CardContent>
              </Card>

              {/* Items */}
              <Card sx={{ mb: 3, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6" sx={{ fontWeight: 600 }}>
                      {t('invoices:labels.items')}
                    </Typography>
                    <Button
                      variant="contained"
                      startIcon={<Add />}
                      onClick={() => {
                        setNewItem(emptyItem());
                        setEditingItemIndex(-1);
                        setItemDialogOpen(true);
                      }}
                      sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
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
                          <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.quantity')}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.unitPrice')}</TableCell>
                          {!vatExempt && (
                            <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:vat.rateColumn')}</TableCell>
                          )}
                          <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.total')}</TableCell>
                          <TableCell align="center" sx={{ fontWeight: 600 }}>{t('invoices:columns.actions')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {items.map((item, index) => (
                          <TableRow key={index} hover>
                            <TableCell>{item.product_reference || '-'}</TableCell>
                            <TableCell>
                              {item.description}
                              {item.detailed_description && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'pre-line', mt: 0.25 }}>
                                  {item.detailed_description}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell align="right">{item.quantity}</TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatCurrency(item.unit_price)}</TableCell>
                            {!vatExempt && (
                              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatRate(item.tax_rate, i18n.language)}{' '}%</TableCell>
                            )}
                            <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatCurrency(item.total_price)}</TableCell>
                            <TableCell align="center">
                              <Stack direction="row" spacing={1} justifyContent="center">
                                <IconButton
                                  size="small"
                                  onClick={() => handleEditItem(index)}
                                  sx={{
                                    bgcolor: 'secondary.light',
                                    color: 'secondary.contrastText',
                                    '&:hover': { bgcolor: 'secondary.main' }
                                  }}
                                >
                                  <Edit fontSize="small" />
                                </IconButton>
                                <IconButton
                                  size="small"
                                  onClick={() => handleDeleteItem(index)}
                                  sx={{
                                    bgcolor: 'error.light',
                                    color: 'error.contrastText',
                                    '&:hover': { bgcolor: 'error.main' }
                                  }}
                                >
                                  <Delete fontSize="small" />
                                </IconButton>
                              </Stack>
                            </TableCell>
                          </TableRow>
                        ))}
                        {items.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={vatExempt ? 6 : 7} align="center" sx={{ py: 3 }}>
                              <Typography color="text.secondary">
                                {t('invoices:messages.noItemsDesktopMessage')}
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
              <Card sx={{ borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                    {t('invoices:labels.financialSummary')}
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={3}>
                      <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'primary.50', borderRadius: 1 }}>
                        <Typography variant="h5" color="primary" sx={{ fontWeight: 600 }}>
                          {formatCurrency(calculateSubtotal())}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t('invoices:labels.subtotal')}
                        </Typography>
                      </Box>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'warning.50', borderRadius: 1 }}>
                        <Typography variant="h5" color="warning.main" sx={{ fontWeight: 600 }}>
                          {formatCurrency(calculateTaxAmount())}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {taxLabel()}
                        </Typography>
                      </Box>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                        <Typography variant="h5" color="success.main" sx={{ fontWeight: 600 }}>
                          {formatCurrency(calculateTotal())}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t('invoices:labels.totalTTC')}
                        </Typography>
                      </Box>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      {/* Taux pour toutes les lignes (remplace l'ancien taux unique) */}
                      <Box sx={{ mt: -1.5 }}>{renderBulkVatControl('medium')}</Box>
                    </Grid>
                  </Grid>
                  {renderVatBreakdown()}

                  {/* Encart Remise dédié (desktop) */}
                  <Box sx={{ mt: 2, p: 2, borderRadius: 2, border: '1px dashed', borderColor: 'divider', bgcolor: 'action.hover' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                      <AttachMoney fontSize="small" color="action" />
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{t('invoices:discount.title')}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
                        — {t('invoices:discount.subtitle')}
                      </Typography>
                    </Box>
                    <Grid container spacing={2} sx={{ alignItems: 'center' }}>
                      <Grid item xs={12} sm={3}>
                        <FormControl fullWidth size="small">
                          <InputLabel>{t('invoices:discount.type')}</InputLabel>
                          <Select
                            value={formData.discount_type}
                            label={t('invoices:discount.type')}
                            onChange={(e) => setFormData({ ...formData, discount_type: e.target.value })}
                            sx={{ borderRadius: 2 }}
                          >
                            <MenuItem value="percent">{t('invoices:discount.percent')}</MenuItem>
                            <MenuItem value="amount">{t('invoices:discount.amount')}</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} sm={3}>
                        <TextField
                          fullWidth size="small"
                          label={formData.discount_type === 'percent' ? t('invoices:discount.valuePercent') : t('invoices:discount.valueAmount')}
                          type="number"
                          value={formData.discount_value}
                          onChange={(e) => setFormData({ ...formData, discount_value: parseFloat(e.target.value) || 0 })}
                          inputProps={{ min: 0, step: 0.01 }}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                      {calculateDiscount() > 0 && (
                        <Grid item xs={12} sm={6}>
                          <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: 1 }}>
                            <Typography variant="body2" color="text.secondary">{t('invoices:discount.applied')} :</Typography>
                            <Typography variant="h6" color="error.main" sx={{ fontWeight: 600 }}>
                              −{formatCurrency(calculateDiscount())}
                            </Typography>
                          </Box>
                        </Grid>
                      )}
                    </Grid>
                  </Box>
                </CardContent>
              </Card>
            </Grid>

            {/* Right Column */}
            <Grid item xs={12} md={4}>
              {/* Client Selection */}
              <Card sx={{ mb: 3, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6" sx={{ fontWeight: 600 }}>
                      {t('invoices:labels.client')}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => setClientDialogOpen(true)}
                      sx={{
                        bgcolor: 'primary.main',
                        color: 'white',
                        '&:hover': { bgcolor: 'primary.dark' }
                      }}
                    >
                      <Add />
                    </IconButton>
                  </Box>
                  <Autocomplete
                    options={clients}
                    getOptionLabel={(option) => option.name || ''}
                    value={formData.client}
                    onChange={(event, newValue) => {
                      setFormData({ ...formData, client: newValue });
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={t('invoices:fields.selectClient')}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        InputProps={{
                          ...params.InputProps,
                          startAdornment: <Business sx={{ mr: 1, color: 'action.active' }} />,
                        }}
                      />
                    )}
                    renderOption={(props, option) => {
                      const { key, ...otherProps } = props;
                      return (
                        <Box component="li" key={key} {...otherProps}>
                          <Business sx={{ mr: 2, color: 'action.active' }} />
                          <Box>
                            <Typography variant="body1">{option.name}</Typography>
                            <Typography variant="body2" color="text.secondary">
                              {option.email}
                            </Typography>
                          </Box>
                        </Box>
                      );
                    }}
                  />

                  <Box sx={{ mt: 3, mb: 2 }}>
                    <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
                      {t('invoices:labels.contract')}
                    </Typography>
                    <Autocomplete
                      options={contracts}
                      getOptionLabel={(option) => {
                        const num = option.contract_number ? `(${option.contract_number}) ` : '';
                        return `${num}${option.title || ''}`;
                      }}
                      value={formData.contract}
                      onChange={(event, newValue) => {
                        setFormData({ ...formData, contract: newValue });
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label={t('invoices:fields.selectContract')}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          InputProps={{
                            ...params.InputProps,
                            startAdornment: <Description sx={{ mr: 1, color: 'action.active' }} />,
                          }}
                        />
                      )}
                      renderOption={(props, option) => {
                        const { key, ...otherProps } = props;
                        return (
                          <Box component="li" key={key} {...otherProps}>
                            <Description sx={{ mr: 2, color: 'action.active' }} />
                            <Box>
                              <Typography variant="body1">{option.title}</Typography>
                              <Typography variant="body2" color="text.secondary">
                                {option.contract_number} | {option.status}
                              </Typography>
                            </Box>
                          </Box>
                        );
                      }}
                    />
                  </Box>

                  {formData.client && (
                    <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600 }}>
                        {formData.client.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {formData.client.email}
                      </Typography>
                      {formData.client.phone && (
                        <Typography variant="body2" color="text.secondary">
                          {formData.client.phone}
                        </Typography>
                      )}
                    </Box>
                  )}
                </CardContent>
              </Card>

              {/* Status + Paiement */}
              <Card sx={{ borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent>
                  <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                    {t('invoices:labels.statusAndPayment')}
                  </Typography>
                  <Stack spacing={2}>
                    <FormControl fullWidth>
                      <InputLabel>{t('invoices:labels.invoiceStatusField')}</InputLabel>
                      <Select
                        value={formData.status}
                        label={t('invoices:labels.invoiceStatusField')}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        sx={{ borderRadius: 2 }}
                      >
                        <MenuItem value="quote">{t('invoices:status.quote')}</MenuItem>
                        <MenuItem value="draft">{t('invoices:status.draft')}</MenuItem>
                        <MenuItem value="sent">{t('invoices:status.sent')}</MenuItem>
                        <MenuItem value="pending">{t('invoices:status.pending')}</MenuItem>
                        <MenuItem value="paid">{t('invoices:status.paid')}</MenuItem>
                        <MenuItem value="cancelled">{t('invoices:status.cancelled')}</MenuItem>
                      </Select>
                    </FormControl>
                    {formData.status === 'paid' && (
                    <FormControl fullWidth>
                      <InputLabel>{t('invoices:labels.paymentMethod')}</InputLabel>
                      <Select
                        value={formData.payment_method || ''}
                        label={t('invoices:labels.paymentMethod')}
                        onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                        sx={{ borderRadius: 2 }}
                      >
                        <MenuItem value="">{t('invoices:paymentMethods.none')}</MenuItem>
                        {getPaymentMethods(t).map((m) => (
                          <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    )}
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        )}
      </form>

      {/* Add/Edit Item Dialog with Product/Service Distinction */}
      <ProductSelectionDialog
        open={itemDialogOpen}
        onClose={() => setItemDialogOpen(false)}
        products={products}
        productsLoadError={productsLoadError}
        newItem={newItem}
        setNewItem={setNewItem}
        onAddItem={handleAddItem}
        onCreateProduct={() => setProductDialogOpen(true)}
        onCreateService={() => setServiceDialogOpen(true)}
        editingItemIndex={editingItemIndex}
        showVat
        showDetails
        vatRates={vatRateOptions}
        vatExempt={vatExempt}
      />

      {/* Quick Create Dialogs */}
      <QuickCreateDialog
        open={clientDialogOpen}
        onClose={() => setClientDialogOpen(false)}
        onSuccess={handleClientCreated}
        entityType="client"
        fields={clientFields}
        createFunction={clientsAPI.quickCreate}
        title={t('invoices:dialogs.quickCreateClient')}
      />

      <QuickCreateDialog
        open={productDialogOpen}
        onClose={() => setProductDialogOpen(false)}
        onSuccess={handleProductCreated}
        entityType="product"
        fields={getProductFields([], null)}
        createFunction={productsAPI.quickCreate}
        title={t('invoices:dialogs.quickCreateProduct')}
      />

      {/* Modal dedie SERVICE (sans stock ni fournisseur) */}
      <QuickCreateDialog
        open={serviceDialogOpen}
        onClose={() => setServiceDialogOpen(false)}
        onSuccess={handleProductCreated}
        entityType="product"
        fields={serviceFields}
        createFunction={productsAPI.quickCreate}
        contextData={{ product_type: 'service', source_type: 'manufactured' }}
        title={t('invoices:dialogs.quickCreateService')}
      />
      </Box>
    </Box>
  );
}

export default InvoiceForm;