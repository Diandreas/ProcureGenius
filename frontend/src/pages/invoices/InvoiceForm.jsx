import React, { useState, useEffect } from 'react';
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
  Popper,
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
  CheckCircle,
  LocalOffer,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import api, { invoicesAPI, clientsAPI, productsAPI } from '../../services/api';
import { settingsAPI } from '../../services/settingsAPI';
import { buildInvoiceGroup, enqueueGroup } from '../../db/offlineDb';
import { isOfflineError } from '../../services/syncEngine';
import { formatDate } from '../../utils/formatters';
import useCurrency from '../../hooks/useCurrency';
import QuickCreateDialog from '../../components/common/QuickCreateDialog';
import QuickClientCreateModal from '../healthcare/laboratory/components/QuickClientCreateModal';
import { clientFields, getProductFields } from '../../config/quickCreateFields';
import ProductSelectionDialog from '../../components/invoices/ProductSelectionDialog';
import ProvenanceChips from '../../components/crm/ProvenanceChips';
import RelancesEnAttente from '../../components/crm/RelancesEnAttente';
import InvoiceCrmPanel, { INFO_VIDE } from '../../components/crm/InvoiceCrmPanel';
import crmAPI from '../../services/crmAPI';
import AcompteFields, { ACOMPTE_VIDE, referenceMobileMoney } from '../../components/invoices/AcompteFields';
import dayjs from 'dayjs';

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

function InvoiceForm() {
  const { t } = useTranslation(['invoices', 'common']);
  const { format: formatCurrency } = useCurrency();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isEdit = Boolean(id);
  const [crmInfo, setCrmInfo] = useState(INFO_VIDE);
  const [relanceLiee, setRelanceLiee] = useState('');
  const [acompte, setAcompte] = useState(ACOMPTE_VIDE);
  const clientIdFromUrl = searchParams.get('clientId');

  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [items, setItems] = useState([]);
  const [privilegeCardSettings, setPrivilegeCardSettings] = useState({ enabled: false, pharmacyDiscountPercent: 0 });

  // Coupon state
  const [couponCode, setCouponCode] = useState('');
  const [couponStatus, setCouponStatus] = useState(null); // null | 'loading' | 'valid' | 'invalid'
  const [couponInfo, setCouponInfo] = useState(null); // { discount_amount, label, discount_type, discount_value }
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    client: null,
    tax_rate: 0,
    status: 'paid', // Default to paid
    payment_method: 'cash', // Default to cash
    invoice_date: new Date().toISOString().split('T')[0],
    global_discount_type: 'fixed',
    global_discount_value: 0,
    global_discount_label: '',
    global_discount_is_surcharge: false,
  });

  // Génère titre et description automatiquement à partir des items (seulement en création)
  const autoUpdateTitleDescription = (updatedItems) => {
    if (isEdit) return;
    if (updatedItems.length === 0) {
      setFormData(prev => ({ ...prev, title: '', description: '' }));
      return;
    }
    const names = [...new Set(updatedItems.map(i => i.description).filter(Boolean))];
    const title = names.slice(0, 3).join(', ') + (names.length > 3 ? ` (+${names.length - 3})` : '');
    const description = updatedItems
      .map(i => `${i.quantity} × ${i.description}`)
      .join('\n');
    setFormData(prev => ({ ...prev, title, description }));
  };

  const PAYMENT_METHODS = [
    { value: 'cash', label: 'Espèces' },
    { value: 'mobile_money', label: 'Mobile Money' }
  ];

  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItemIndex, setEditingItemIndex] = useState(-1);
  const [newItem, setNewItem] = useState({
    description: '',
    quantity: 1,
    unit_price: 0,
    product_reference: '',
    product: null,
    unit_of_measure: 'piece',
    batch: null
  });

  // Quick Create states
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [productDialogOpen, setProductDialogOpen] = useState(false);

  useEffect(() => {
    fetchClients();
    fetchProducts();
    settingsAPI.getAll().then(res => {
      setPrivilegeCardSettings({
        enabled: !!res.data.privilegeCardEnabled,
        // Facture créée ici = type « vente » : taux « autres produits et services ».
        pharmacyDiscountPercent: parseFloat(res.data.privilegeCardOtherDiscountPercent) || 0,
      });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (isEdit && id) {
      fetchInvoice();
    }
  }, [id, isEdit]);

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

  const fetchClients = async () => {
    try {
      const response = await clientsAPI.list();
      setClients(response.data.results || []);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadClientsError'), { variant: 'error' });
    }
  };

  const fetchProducts = async () => {
    try {
      const response = await productsAPI.list({ page_size: 1000 });
      setProducts(response.data.results || []);
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadProductsError'), { variant: 'error' });
    }
  };

  const fetchInvoice = async () => {
    setLoading(true);
    try {
      const response = await invoicesAPI.get(id);
      const invoice = response.data;
      setFormData({
        title: invoice.title || '',
        description: invoice.description || '',
        client: invoice.client,
        invoice_date: invoice.invoice_date || (invoice.created_at ? invoice.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
        tax_rate: invoice.tax_rate !== undefined ? invoice.tax_rate : 0,
        status: invoice.status || 'paid',
        payment_method: invoice.payment_method || 'cash',
        global_discount_type: invoice.global_discount_type || 'fixed',
        global_discount_value: parseFloat(invoice.global_discount_value) || 0,
        global_discount_label: invoice.global_discount_label || '',
        global_discount_is_surcharge: !!invoice.global_discount_is_surcharge,
      });
      setItems(invoice.items || []);

      // Détecter coupon déjà appliqué via le label "Coupon XXXX — ..."
      if (invoice.global_discount_label && invoice.global_discount_label.startsWith('Coupon ')) {
        const match = invoice.global_discount_label.match(/^Coupon\s+(\S+)/);
        if (match) {
          setCouponCode(match[1]);
          setCouponStatus('valid');
          setCouponInfo({
            discount_amount: Math.abs(parseFloat(invoice.global_discount_amount) || 0),
            label: invoice.global_discount_label.replace(/^Coupon\s+\S+\s*—\s*/, ''),
            discount_type: 'fixed',
            discount_value: parseFloat(invoice.global_discount_value) || 0,
            is_surcharge: !!invoice.global_discount_is_surcharge,
          });
        }
      }
    } catch (error) {
      enqueueSnackbar(t('invoices:messages.loadInvoiceFormError'), { variant: 'error' });
      navigate('/invoices');
    } finally {
      setLoading(false);
    }
  };

  const calculateSubtotal = () => {
    const subtotal = items.reduce((sum, item) => sum + (item.total_price || 0), 0);
    return isNaN(subtotal) ? 0 : subtotal;
  };

  const calculateTaxAmount = () => {
    const taxRate = formData.tax_rate || 0;
    const subtotal = calculateSubtotal();
    const taxAmount = (subtotal * taxRate) / 100;
    return isNaN(taxAmount) ? 0 : taxAmount;
  };

  // Positif = remise (retirée du total), négatif = majoration (ajoutée au total)
  const calculateDiscountAmount = () => {
    const subtotal = calculateSubtotal();
    const value = parseFloat(formData.global_discount_value) || 0;
    if (value <= 0) return 0;
    const isSurcharge = !!formData.global_discount_is_surcharge;
    let magnitude;
    if (formData.global_discount_type === 'percent') {
      const pct = isSurcharge ? value : Math.min(value, 100);
      magnitude = Math.round((subtotal * pct / 100) * 100) / 100;
    } else {
      magnitude = isSurcharge ? value : Math.min(value, subtotal);
    }
    return isSurcharge ? -magnitude : magnitude;
  };

  // Carte Privilège : uniquement sur les produits de catégorie "Médicaments"
  // (miroir de is_medication_item côté backend, apps/accounts/privilege_card.py).
  const MEDICATION_CATEGORY_NAMES = ['medicaments', 'médicaments', 'medicament', 'médicament'];
  const isMedicationItem = (item) => MEDICATION_CATEGORY_NAMES.includes(
    (item.product?.category_name || '').trim().toLowerCase()
  );

  const privilegeCardDiscount = () => {
    if (!privilegeCardSettings.enabled || !formData.client?.has_privilege_card) return 0;
    // Toutes les lignes sont éligibles depuis le 16/10/2026.
    const medicationTotal = items.reduce((sum, item) => sum + (item.total_price || 0), 0);
    return Math.round(medicationTotal * privilegeCardSettings.pharmacyDiscountPercent) / 100;
  };

  const calculateTotal = () => {
    const subtotal = calculateSubtotal();
    const taxAmount = calculateTaxAmount();
    const discount = calculateDiscountAmount();
    const total = subtotal + taxAmount - discount - privilegeCardDiscount();
    return isNaN(total) ? 0 : Math.max(total, 0);
  };

  // Coupon : en édition → applique direct sur la facture (persistant). En création → valide + applique localement.
  const validateCoupon = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    setCouponStatus('loading');
    setCouponInfo(null);
    try {
      if (isEdit && id) {
        // Mode édition : appliquer directement sur la facture en base
        const res = await api.post('/documents/coupons/apply/', { code, invoice_id: id });
        const data = res.data;
        setCouponStatus('valid');
        setCouponInfo({
          discount_amount: data.discount_amount,
          label: (data.coupon_label || '').replace(/^Coupon\s+\S+\s*[-—]\s*/, ''),
        });
        // Recharger la facture pour refléter le nouveau total
        await fetchInvoice();
        enqueueSnackbar(`Coupon appliqué — remise de ${data.discount_amount} FCFA. Total mis à jour.`, { variant: 'success' });
      } else {
        // Mode création : valider et appliquer dans le formulaire (persisté à la création)
        const subtotal = calculateSubtotal();
        const res = await api.post('/documents/coupons/validate/', { code, invoice_amount: subtotal });
        const data = res.data;
        if (data.valid) {
          setCouponStatus('valid');
          setCouponInfo(data);
          setFormData(prev => ({
            ...prev,
            global_discount_type: 'fixed',
            global_discount_value: data.discount_amount || 0,
            global_discount_label: `Coupon ${code}${data.label ? ' — ' + data.label : ''}`,
            global_discount_is_surcharge: !!data.is_surcharge,
          }));
        } else {
          setCouponStatus('invalid');
          setCouponInfo({ error: data.error });
        }
      }
    } catch (e) {
      setCouponStatus('invalid');
      setCouponInfo({ error: e.response?.data?.detail || e.response?.data?.error || 'Coupon introuvable ou invalide.' });
    }
  };

  const clearCoupon = async () => {
    setCouponCode('');
    setCouponStatus(null);
    setCouponInfo(null);
    setFormData(prev => ({
      ...prev,
      global_discount_type: 'fixed',
      global_discount_value: 0,
      global_discount_label: '',
      global_discount_is_surcharge: false,
    }));
    // En édition : persister immédiatement le retrait de la remise
    if (isEdit && id) {
      try {
        await invoicesAPI.update(id, {
          global_discount_type: 'fixed',
          global_discount_value: 0,
          global_discount_label: '',
        });
        await fetchInvoice();
        enqueueSnackbar('Remise retirée. Total mis à jour.', { variant: 'info' });
      } catch (e) {
        enqueueSnackbar('Erreur lors du retrait de la remise', { variant: 'error' });
      }
    }
  };

  // Quick Create handlers
  const handleClientCreated = (result) => {
    // result est soit l'objet data directement (depuis QuickClientCreateModal), soit {data, message} (depuis QuickCreateDialog)
    const newClient = result.data || result;
    
    // Ajouter le nouveau client à la liste
    setClients(prev => [...prev, newClient]);
    // Sélectionner automatiquement le nouveau client
    setFormData(prev => ({ ...prev, client: newClient }));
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
    if (!newItem.description || newItem.quantity <= 0 || newItem.unit_price < 0) {
      enqueueSnackbar(t('invoices:messages.fillAllRequiredFields'), { variant: 'error' });
      return;
    }

    const item = {
      ...newItem,
      total_price: newItem.quantity * newItem.unit_price,
    };

    let updatedItems;
    if (editingItemIndex >= 0) {
      updatedItems = [...items];
      updatedItems[editingItemIndex] = item;
      setItems(updatedItems);
      setEditingItemIndex(-1);
    } else {
      updatedItems = [...items, item];
      setItems(updatedItems);
    }
    autoUpdateTitleDescription(updatedItems);

    setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '', product: null, unit_of_measure: 'piece' });
    setItemDialogOpen(false);
  };

  const handleEditItem = (index) => {
    const item = items[index];
    setNewItem(item);
    setEditingItemIndex(index);
    setItemDialogOpen(true);
  };

  const handleDeleteItem = (index) => {
    const updatedItems = items.filter((_, i) => i !== index);
    setItems(updatedItems);
    autoUpdateTitleDescription(updatedItems);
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
    if (e) e.preventDefault();

    if (!formData.title.trim()) {
      enqueueSnackbar(t('invoices:messages.enterTitleRequired'), { variant: 'error' });
      return;
    }

    if (!formData.client) {
      enqueueSnackbar('Veuillez sélectionner un client ou créer un patient (obligatoire)', { variant: 'warning' });
      return;
    }

    if (items.length === 0) {
      enqueueSnackbar(t('invoices:messages.addAtLeastOneItem'), { variant: 'error' });
      return;
    }

    const montantAcompte = !isEdit && acompte.actif ? (parseFloat(acompte.montant) || 0) : 0;
    if (!isEdit && acompte.actif) {
      if (montantAcompte <= 0) {
        enqueueSnackbar("Indiquez le montant de l'acompte", { variant: 'warning' });
        return;
      }
      if (montantAcompte >= calculateTotal()) {
        enqueueSnackbar("L'acompte couvre toute la facture : désactivez l'acompte, la facture sera payée.", { variant: 'warning' });
        return;
      }
      if (acompte.mode === 'mobile_money' && !(acompte.reference || '').trim()) {
        enqueueSnackbar('Indiquez le n° de transaction Mobile Money de l\'acompte', { variant: 'warning' });
        return;
      }
      if (!acompte.date) {
        enqueueSnackbar("Indiquez la date du versement de l'acompte", { variant: 'warning' });
        return;
      }
    }

    setLoading(true);
    let payload; // visible dans le catch (enregistrement hors ligne)
    try {
      const subtotal = calculateSubtotal();
      const taxAmount = calculateTaxAmount();
      const totalAmount = calculateTotal();

      const discountAmount = calculateDiscountAmount();

      payload = {
        ...formData,
        client: formData.client ? formData.client.id : null,
        items: items.map(item => ({
          description: item.description,
          quantity: item.quantity,
          unit_price: item.unit_price,
          product_reference: item.product_reference,
          product: item.product?.id || (typeof item.product === 'string' ? item.product : null),
          batch: item.batch?.id || (typeof item.batch === 'string' ? item.batch : null),
          discount_amount: parseFloat(item.discount_amount) || 0,
          discount_percent: parseFloat(item.discount_percent) || 0,
          notes: item.notes || '',
        })),
        subtotal: subtotal || 0,
        tax_amount: taxAmount || 0,
        total_amount: totalAmount || 0,
        global_discount_type: formData.global_discount_type || 'fixed',
        global_discount_value: parseFloat(formData.global_discount_value) || 0,
        global_discount_label: formData.global_discount_label || '',
        global_discount_amount: discountAmount
      };
      // Avec un acompte, la facture est « à régler » : l'acompte en est le premier paiement.
      if (montantAcompte > 0) payload.status = 'sent';

      if (isEdit) {
        await invoicesAPI.update(id, payload);
        enqueueSnackbar(t('invoices:messages.invoiceUpdatedSuccess'), { variant: 'success' });
        navigate(`/invoices/${id}`);
      } else {
        const response = await invoicesAPI.create(payload);
        const invoiceId = response.data.id;
        if (montantAcompte > 0) {
          try {
            await invoicesAPI.markPaid(invoiceId, {
              amount: montantAcompte, payment_date: acompte.date, payment_method: acompte.mode,
              ...(acompte.mode === 'mobile_money' ? { reference_number: referenceMobileMoney(acompte.operateur, acompte.reference) } : {}),
              notes: 'Acompte',
            });
          } catch (e) {
            enqueueSnackbar("Facture créée, mais l'acompte n'a pas pu être enregistré : ajoutez-le depuis la facture (« Encaisser »).", { variant: 'warning' });
          }
        }
        // Suivi patients : n'empêche jamais la facture si l'enregistrement échoue.
        if (crmInfo.upsold || crmInfo.came_for || crmInfo.note || crmInfo.revisit_date) {
          await crmAPI.saveInvoiceInfoAfterCreate(invoiceId, {
            upsold: crmInfo.upsold, came_for: crmInfo.came_for, note: crmInfo.note,
            revisit_date: crmInfo.revisit_date || null,
            planned_amount: crmInfo.planned_amount === '' ? null : crmInfo.planned_amount,
          });
        }
        if (relanceLiee) await crmAPI.linkContactToInvoice(relanceLiee, invoiceId);
        enqueueSnackbar(t('invoices:messages.invoiceCreatedSuccess'), { variant: 'success' });
        navigate(`/invoices/${invoiceId}`);
      }
    } catch (error) {
      if (isOfflineError(error)) {
        const group = buildInvoiceGroup({ isNew: !isEdit, id, payload });
        await enqueueGroup(group);
        enqueueSnackbar('Facture enregistrée hors ligne. Synchronisation automatique dès reconnexion.', { variant: 'info' });
        navigate('/invoices');
        return;
      }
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
              {item.product_reference || 'N/A'} {item.batch && (
                <Chip 
                  label={`Lot: ${item.batch.batch_number}`} 
                  size="small" 
                  sx={{ height: 16, fontSize: '0.6rem', ml: 1 }} 
                />
              )}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.75rem', lineHeight: 1.4 }}>
              {item.description}
            </Typography>
            {formData.client?.has_privilege_card && item.product && (
              <Chip size="small" color="success" label="Carte privilège" sx={{ height: 16, fontSize: '0.6rem', mt: 0.5 }} />
            )}
          </Box>
          <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '-0.01em' }}>
            {formatCurrency(item.total_price)}
          </Typography>
        </Box>
        <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.75}>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem', lineHeight: 1.4 }}>
            {item.quantity} {UNIT_LABELS[item.unit_of_measure] || item.unit_of_measure} × {formatCurrency(item.unit_price)}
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
            id="manual-btn-save-invoice"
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
            {t('common:back')}
          </Button>
          <Typography variant="h6" noWrap sx={{ flex: 1, ml: 1 }}>
            {isEdit ? t('invoices:editInvoice') : t('invoices:newInvoice')}
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            onClick={() => navigate('/invoices')}
            size="small"
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {t('invoices:buttons.cancel')}
          </Button>
          <Button
            variant="contained"
            startIcon={<Save />}
            onClick={handleSubmit}
            disabled={loading}
            size="small"
            sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
          >
            {loading ? t('invoices:labels.savingLabel') : t('invoices:buttons.save')}
          </Button>
        </Stack>
      </Box>
      <Box sx={{ px: isMobile ? 2 : 0 }}>
        <form onSubmit={handleSubmit}>
          {isMobile ? (
            <Box>
              {/* Basic Information Mobile */}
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
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      required
                      size="small"
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    <TextField
                      fullWidth
                      label={t('invoices:labels.description')}
                      multiline
                      rows={2}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      size="small"
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    {/* Dates hidden for cleaner UI, handled in background */}
                  </Stack>
                </CardContent>
              </Card>

              {/* Client Selection Mobile */}
              <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent sx={{ p: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                    <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                      Patient / Client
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
                        label="Sélectionner un client/patient *"
                        required
                        size="small"
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                    )}
                    PopperComponent={(popperProps) => (
                      <Popper {...popperProps} style={{ ...popperProps.style, zIndex: 1300 }}>
                        {popperProps.children}
                      </Popper>
                    )}
                  />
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
                  {formData.client?.id && (
                    <>
                    <Box sx={{ mt: 1.5 }}>
                        <ProvenanceChips patientId={formData.client.id} masquerSiRenseigne dense />
                      </Box>
                      <Box sx={{ mt: 1.5 }}>
                        <RelancesEnAttente patientId={formData.client.id} value={relanceLiee} onChange={setRelanceLiee} invoiceId={isEdit ? id : undefined} />
                      </Box>
                      <Box sx={{ mt: 1.5 }}>
                          <InvoiceCrmPanel invoiceId={isEdit ? id : undefined} value={crmInfo} onChange={setCrmInfo} total={calculateTotal()} />
                      </Box>
                    </>
                  )}
                  {formData.client?.has_privilege_card && (
                    <Alert severity="success" sx={{ mt: 1.5, fontSize: '0.8rem' }}>
                      Carte Privilège active — {privilegeCardSettings.pharmacyDiscountPercent}% appliqué automatiquement sur toute la facture.
                    </Alert>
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
                        setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '', product: null, unit_of_measure: 'piece' });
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

              {/* Discount Section Mobile */}
              <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent sx={{ p: 2 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                    Remise globale
                  </Typography>
                  <Stack spacing={1.5}>
                    {/* Coupon code input */}
                    <Stack direction="row" spacing={1} alignItems="center">
                      <TextField
                        size="small"
                        label="Code coupon"
                        placeholder="Ex: 4829"
                        value={couponCode}
                        onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponStatus(null); }}
                        onKeyDown={(e) => e.key === 'Enter' && validateCoupon()}
                        disabled={couponStatus === 'valid'}
                        inputProps={{ style: { fontFamily: 'monospace', fontWeight: 700, letterSpacing: '0.05em' } }}
                        sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        InputProps={{
                          startAdornment: <LocalOffer sx={{ fontSize: 16, color: 'text.disabled', mr: 0.5 }} />,
                          endAdornment: couponStatus === 'valid'
                            ? <CheckCircle sx={{ color: 'success.main', fontSize: 18 }} />
                            : null,
                        }}
                      />
                      {couponStatus !== 'valid' ? (
                        <Button size="small" variant="outlined" onClick={validateCoupon}
                          disabled={!couponCode.trim() || couponStatus === 'loading'}
                          sx={{ borderRadius: 2, minWidth: 72, whiteSpace: 'nowrap' }}>
                          {couponStatus === 'loading' ? <CircularProgress size={14} /> : 'Valider'}
                        </Button>
                      ) : (
                        <Button size="small" color="error" onClick={clearCoupon} sx={{ borderRadius: 2, minWidth: 72 }}>
                          Retirer
                        </Button>
                      )}
                    </Stack>
                    {couponStatus === 'invalid' && (
                      <Alert severity="error" sx={{ py: 0.5, borderRadius: 2 }}>{couponInfo?.error}</Alert>
                    )}
                    {couponStatus === 'valid' && couponInfo && (
                      <Alert severity="success" icon={<CheckCircle fontSize="small" />} sx={{ py: 0.5, borderRadius: 2 }}>
                        Coupon appliqué — remise de {formatCurrency(couponInfo.discount_amount)}
                      </Alert>
                    )}
                  </Stack>
                </CardContent>
              </Card>

              {/* Financial Summary Mobile */}
              <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent sx={{ p: 2 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                    {t('invoices:labels.financialSummary')}
                  </Typography>
                  <Grid container spacing={1}>
                    <Grid item xs={6}>
                      <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'primary.50', borderRadius: 1 }}>
                        <Typography variant="h6" color="primary" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                          {formatCurrency(calculateSubtotal())}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                          {t('invoices:labels.subtotal')}
                        </Typography>
                      </Box>
                    </Grid>
                    <Grid item xs={4} sx={{ display: 'none' }}>
                      <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'warning.50', borderRadius: 1 }}>
                        <Typography variant="h6" color="warning.main" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                          {formatCurrency(calculateTaxAmount())}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                          {t('invoices:labels.vatRate', { rate: formData.tax_rate })}
                        </Typography>
                      </Box>
                    </Grid>
                    {calculateDiscountAmount() > 0 && (
                      <Grid item xs={6}>
                        <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'error.50', borderRadius: 1 }}>
                          <Typography variant="h6" color="error.main" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                            -{formatCurrency(calculateDiscountAmount())}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                            Remise
                          </Typography>
                        </Box>
                      </Grid>
                    )}
                    {privilegeCardDiscount() > 0 && (
                      <Grid item xs={6}>
                        <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: 'success.50', borderRadius: 1 }}>
                          <Typography variant="h6" color="success.main" sx={{ fontSize: '1rem', fontWeight: 600 }}>
                            -{formatCurrency(privilegeCardDiscount())}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                            Carte Privilège ({privilegeCardSettings.pharmacyDiscountPercent}%)
                          </Typography>
                        </Box>
                      </Grid>
                    )}
                    <Grid item xs={6}>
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
                  {/* VAT Rate field hidden as requested */}
                </CardContent>
              </Card>

              {/* Payment Method Mobile */}
              <Card sx={{ mb: 2, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <CardContent sx={{ p: 2 }}>
                  <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1.5 }}>
                    {t('invoices:labels.paymentMethod', 'Mode de paiement')}
                  </Typography>
                  <Stack spacing={1.5}>
                    <TextField
                      fullWidth
                      size="small"
                      type="date"
                      label="Date de facturation"
                      value={formData.invoice_date || ''}
                      onChange={(e) => setFormData({ ...formData, invoice_date: e.target.value })}
                      InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    <FormControl fullWidth size="small">
                      <InputLabel>{t('invoices:labels.paymentMethod')}</InputLabel>
                      <Select
                        value={formData.payment_method}
                        label={t('invoices:labels.paymentMethod')}
                        onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                        sx={{ borderRadius: 2 }}
                      >
                        {PAYMENT_METHODS.map(method => (
                          <MenuItem key={method.value} value={method.value}>
                            {method.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    {!isEdit && (
                      <AcompteFields value={acompte} onChange={setAcompte} total={calculateTotal()} />
                    )}
                  </Stack>
                </CardContent>
              </Card>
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
                          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                          required
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                      <Grid item xs={12}>
                        <TextField
                          fullWidth
                          label={t('invoices:labels.description')}
                          multiline
                          rows={3}
                          value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                        />
                      </Grid>
                      {/* Dates hidden for cleaner UI */}
                    </Grid>
                  </CardContent>
                </Card>

                {/* Items */}
                <Card sx={{ mb: 3, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                  <CardContent>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                      <Typography variant="h6" sx={{ fontWeight: 600 }}>
                        Articles
                      </Typography>
                      <Button
                        id="manual-btn-ajouter-article"
                        variant="contained"
                        startIcon={<Add />}
                        onClick={() => {
                          setNewItem({ description: '', quantity: 1, unit_price: 0, product_reference: '', product: null, unit_of_measure: 'piece' });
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
                            <TableCell sx={{ fontWeight: 600 }}>Lot / Batch</TableCell>
                            <TableCell sx={{ fontWeight: 600 }}>Unité</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.quantity')}</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600 }}>{t('invoices:columns.unitPrice')}</TableCell>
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
                                {formData.client?.has_privilege_card && item.product && (
                                  <Chip size="small" color="success" label="Carte privilège" sx={{ height: 18, fontSize: '0.65rem', ml: 1 }} />
                                )}
                              </TableCell>
                              <TableCell>
                                {item.batch ? (
                                  <Box>
                                    <Typography variant="body2" fontWeight="bold">{item.batch.batch_number}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      Exp: {dayjs(item.batch.expiry_date).format('DD/MM/YY')}
                                    </Typography>
                                  </Box>
                                ) : '-'}
                              </TableCell>
                              <TableCell>{UNIT_LABELS[item.unit_of_measure] || item.unit_of_measure}</TableCell>
                              <TableCell align="right">{item.quantity}</TableCell>
                              <TableCell align="right">{formatCurrency(item.unit_price)}</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 600 }}>{formatCurrency(item.total_price)}</TableCell>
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
                              <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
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

                {/* Discount Section Desktop */}
                <Card sx={{ mb: 3, borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                  <CardContent>
                    <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                      Remise globale
                    </Typography>
                    {/* Coupon code input — desktop */}
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                      <TextField
                        size="small"
                        label="Code coupon"
                        placeholder="Ex: 4829"
                        value={couponCode}
                        onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponStatus(null); }}
                        onKeyDown={(e) => e.key === 'Enter' && validateCoupon()}
                        disabled={couponStatus === 'valid'}
                        sx={{ width: 200 }}
                        inputProps={{ style: { fontFamily: 'monospace', fontWeight: 700, letterSpacing: '0.05em' } }}
                        InputProps={{
                          startAdornment: <LocalOffer sx={{ fontSize: 16, color: 'text.disabled', mr: 0.5 }} />,
                          endAdornment: couponStatus === 'valid' ? <CheckCircle sx={{ color: 'success.main', fontSize: 18 }} /> : null,
                        }}
                      />
                      {couponStatus !== 'valid' ? (
                        <Button size="small" variant="outlined" onClick={validateCoupon}
                          disabled={!couponCode.trim() || couponStatus === 'loading'}>
                          {couponStatus === 'loading' ? <CircularProgress size={14} /> : 'Valider'}
                        </Button>
                      ) : (
                        <Button size="small" color="error" onClick={clearCoupon}>Retirer</Button>
                      )}
                      {couponStatus === 'invalid' && couponInfo?.error && (
                        <Typography variant="caption" color="error.main">{couponInfo.error}</Typography>
                      )}
                      {couponStatus === 'valid' && couponInfo && (
                        <Typography variant="caption" color="success.main" sx={{ fontWeight: 600 }}>
                          Coupon appliqué — remise de {formatCurrency(couponInfo.discount_amount)}
                        </Typography>
                      )}
                    </Stack>
                  </CardContent>
                </Card>

                {/* Financial Summary */}
                <Card sx={{ borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                  <CardContent>
                    <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                      Résumé financier
                    </Typography>
                    <Grid container spacing={2}>
                      <Grid item xs={12} sm={4}>
                        <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'primary.50', borderRadius: 1 }}>
                          <Typography variant="h5" color="primary" sx={{ fontWeight: 600 }}>
                            {formatCurrency(calculateSubtotal())}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Sous-total
                          </Typography>
                        </Box>
                      </Grid>
                      <Grid item xs={12} sm={4} sx={{ display: 'none' }}>
                        <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'warning.50', borderRadius: 1 }}>
                          <Typography variant="h5" color="warning.main" sx={{ fontWeight: 600 }}>
                            {formatCurrency(calculateTaxAmount())}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            TVA ({formData.tax_rate}%)
                          </Typography>
                        </Box>
                      </Grid>
                      {calculateDiscountAmount() > 0 && (
                        <Grid item xs={12} sm={4}>
                          <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'error.50', borderRadius: 1 }}>
                            <Typography variant="h5" color="error.main" sx={{ fontWeight: 600 }}>
                              -{formatCurrency(calculateDiscountAmount())}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              {formData.global_discount_label || 'Remise'}
                            </Typography>
                          </Box>
                        </Grid>
                      )}
                      {privilegeCardDiscount() > 0 && (
                        <Grid item xs={12} sm={4}>
                          <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                            <Typography variant="h5" color="success.main" sx={{ fontWeight: 600 }}>
                              -{formatCurrency(privilegeCardDiscount())}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              Carte Privilège ({privilegeCardSettings.pharmacyDiscountPercent}%)
                            </Typography>
                          </Box>
                        </Grid>
                      )}
                      <Grid item xs={12} sm={4}>
                        <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                          <Typography variant="h5" color="success.main" sx={{ fontWeight: 600 }}>
                            {formatCurrency(calculateTotal())}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Total
                          </Typography>
                        </Box>
                      </Grid>
                      {/* VAT Input hidden */}
                    </Grid>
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
                        Client / Patient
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
                      id="manual-autocomplete-client"
                      options={clients}
                      getOptionLabel={(option) => option.name || ''}
                      value={formData.client}
                      onChange={(event, newValue) => {
                        setFormData({ ...formData, client: newValue });
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          id="manual-input-client"
                          label={`${t('invoices:fields.selectClient')} *`}
                          required
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          InputProps={{
                            ...params.InputProps,
                            startAdornment: <Business sx={{ mr: 1, color: 'action.active' }} />,
                          }}
                        />
                      )}
                      isOptionEqualToValue={(option, value) => option.id === value?.id}
                      renderOption={(props, option) => {
                        return (
                          <Box component="li" {...props} key={option.id}>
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
                      PopperComponent={(popperProps) => (
                        <Popper {...popperProps} style={{ ...popperProps.style, zIndex: 1300 }}>
                          {popperProps.children}
                        </Popper>
                      )}
                    />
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
                    {formData.client?.id && (
                      <>
                      <Box sx={{ mt: 1.5 }}>
                          <ProvenanceChips patientId={formData.client.id} masquerSiRenseigne dense />
                        </Box>
                        <Box sx={{ mt: 1.5 }}>
                          <RelancesEnAttente patientId={formData.client.id} value={relanceLiee} onChange={setRelanceLiee} invoiceId={isEdit ? id : undefined} />
                        </Box>
                        <Box sx={{ mt: 1.5 }}>
                            <InvoiceCrmPanel invoiceId={isEdit ? id : undefined} value={crmInfo} onChange={setCrmInfo} total={calculateTotal()} />
                        </Box>
                      </>
                    )}
                    {formData.client?.has_privilege_card && (
                      <Alert severity="success" sx={{ mt: 2 }}>
                        Carte Privilège active — {privilegeCardSettings.pharmacyDiscountPercent}% appliqué automatiquement sur toute la facture.
                      </Alert>
                    )}
                  </CardContent>
                </Card>

                {/* Payment Method Desktop */}
                <Card sx={{ borderRadius: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                  <CardContent>
                    <Typography variant="h6" gutterBottom sx={{ fontWeight: 600 }}>
                      {t('invoices:labels.paymentMethod', 'Mode de paiement')}
                    </Typography>
                    <Stack spacing={2}>
                      <TextField
                        fullWidth
                        type="date"
                        label="Date de facturation"
                        value={formData.invoice_date || ''}
                        onChange={(e) => setFormData({ ...formData, invoice_date: e.target.value })}
                        InputLabelProps={{ shrink: true }}
                        helperText="Période comptable de référence (peut différer de la date de création)"
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                      <FormControl fullWidth>
                        <InputLabel>{t('invoices:labels.paymentMethod')}</InputLabel>
                        <Select
                          value={formData.payment_method}
                          label={t('invoices:labels.paymentMethod')}
                          onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                          sx={{ borderRadius: 2 }}
                        >
                          {PAYMENT_METHODS.map(method => (
                            <MenuItem key={method.value} value={method.value}>
                              {method.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      {!isEdit && (
                        <AcompteFields value={acompte} onChange={setAcompte} total={calculateTotal()} />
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
          newItem={newItem}
          setNewItem={setNewItem}
          onAddItem={handleAddItem}
          onCreateProduct={() => setProductDialogOpen(true)}
          editingItemIndex={editingItemIndex}
        />

        {/* Quick Create Dialogs */}
        <QuickClientCreateModal
          open={clientDialogOpen}
          onClose={() => setClientDialogOpen(false)}
          onSuccess={handleClientCreated}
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
      </Box>
    </Box>
  );
}

export default InvoiceForm;