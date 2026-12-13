import React, { useState, useMemo } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Grid,
  TextField,
  Autocomplete,
  IconButton,
  Box,
  Typography,
  Chip,
  Tabs,
  Tab,
  Alert,
  Tooltip,
} from '@mui/material';
import { Add, Search, Inventory, Build } from '@mui/icons-material';
import {
  getProductTypeIcon,
  getStockStatusColor,
  getStockStatusLabel,
  canAddProductToInvoice,
  filterProductsByType,
} from '../../utils/productHelpers';
import useCurrency from '../../hooks/useCurrency';
import { useTranslation } from 'react-i18next';
import PriceHistoryHint from '../common/PriceHistoryHint';
import VatRateSelect from './VatRateSelect';

function TabPanel({ children, value, index, ...other }) {
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`product-tabpanel-${index}`}
      aria-labelledby={`product-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  );
}

function ProductSelectionDialog({
  open,
  onClose,
  products,
  productsLoadError = false,
  newItem,
  setNewItem,
  onAddItem,
  onCreateProduct,
  onCreateService,
  editingItemIndex,
  supplierId,
  showVat = false,
  vatRates = [],
  vatExempt = false,
  showDetails = false, // champ « Détails de l'article » (factures / proformas)
}) {
  const { t } = useTranslation(['invoices', 'products', 'common']);
  const { format: formatCurrency } = useCurrency();
  const [tabValue, setTabValue] = useState(0);
  const [stockError, setStockError] = useState('');

  // Message affiché quand la liste est vide : distinguer une vraie absence de
  // produit d'une erreur de chargement (ex. liste produits inaccessible).
  const noOptionsText = productsLoadError
    ? t('invoices:messages.loadProductsError')
    : t('invoices:messages.noProductsCreateOne');

  // Séparer les produits par type
  const physicalProducts = useMemo(
    () => filterProductsByType(products, 'physical'),
    [products]
  );

  const servicesAndDigital = useMemo(
    () =>
      products.filter(
        (p) => p.product_type === 'service' || p.product_type === 'digital'
      ),
    [products]
  );

  const handleProductSelect = (product) => {
    if (product) {
      // Vérifier la disponibilité
      const { canAdd, reason } = canAddProductToInvoice(product, newItem.quantity || 1, newItem.batch || null);
      if (!canAdd) {
        setStockError(reason);
      } else {
        setStockError('');
      }

      setNewItem((prev) => ({
        ...prev,
        product: product,
        description: product.name,
        unit_price: product.price || 0,
        product_reference: product.reference || '',
        batch: null,
        batch_number: ''
      }));
    } else {
      setStockError('');
    }
  };

  const handleQuantityChange = (quantity) => {
    setNewItem((prev) => ({ ...prev, quantity }));

    // Re-vérifier le stock si un produit est sélectionné
    if (newItem.product) {
      const { canAdd, reason } = canAddProductToInvoice(newItem.product, quantity, newItem.batch || null);
      setStockError(canAdd ? '' : reason);
    }
  };

  const handleSubmit = () => {
    if (stockError) {
      return; // Ne pas permettre la soumission si erreur de stock
    }
    onAddItem();
    setStockError('');
  };

  const renderProductOption = (props, option) => {
    const { key, ...otherProps } = props;
    const { canAdd, reason } = canAddProductToInvoice(option, newItem.quantity || 1);
    const isDisabled = !canAdd;

    return (
      <Tooltip title={isDisabled ? reason : ''} key={key}>
        <Box
          component="li"
          {...otherProps}
          sx={{
            opacity: isDisabled ? 0.5 : 1,
            cursor: isDisabled ? 'not-allowed' : 'pointer',
            '&:hover': {
              backgroundColor: isDisabled ? 'transparent' : 'action.hover',
            },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', width: '100%' }}>
            <Typography sx={{ fontSize: '1.5rem', mr: 1 }}>
              {getProductTypeIcon(option.product_type)}
            </Typography>
            <Box sx={{ flex: 1 }}>
              <Typography variant="body1">{option.name}</Typography>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 0.5 }}>
                <Typography variant="body2" color="text.secondary">
                  {t('invoices:labels.reference')}: {option.reference}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  • {formatCurrency(option.price)}
                </Typography>
                {option.product_type === 'physical' && (
                  <Chip
                    label={getStockStatusLabel(
                      option.stock_status,
                      option.stock_quantity
                    )}
                    size="small"
                    color={getStockStatusColor(option.stock_status)}
                  />
                )}
              </Box>
            </Box>
          </Box>
        </Box>
      </Tooltip>
    );
  };

  const needsBatch = newItem.product?.product_type === 'physical' && newItem.product?.batches?.some(b => b.is_active && b.current_quantity > 0);

  const isFormValid =
    newItem.description &&
    newItem.quantity > 0 &&
    newItem.unit_price >= 0 &&
    !stockError &&
    (!needsBatch || newItem.batch);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 600 }}>
        {editingItemIndex >= 0 ? t('invoices:dialogs.editItem') : t('invoices:dialogs.addItem')}
      </DialogTitle>
      <DialogContent>
        {/* Tabs pour séparer Produits et Services */}
        <Tabs
          value={tabValue}
          onChange={(e, newValue) => setTabValue(newValue)}
          sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab
            icon={<Inventory />}
            label={`${t('invoices:labels.physicalProducts')} (${physicalProducts.length})`}
            iconPosition="start"
          />
          <Tab
            icon={<Build />}
            label={`${t('invoices:labels.servicesAndDigital')} (${servicesAndDigital.length})`}
            iconPosition="start"
          />
        </Tabs>

        <Grid container spacing={2}>
          {/* Tab Panel 1: Produits physiques */}
          <TabPanel value={tabValue} index={0}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <Autocomplete
                    options={physicalProducts}
                    getOptionLabel={(option) => option.name || ''}
                    value={newItem.product}
                    onChange={(event, newValue) => handleProductSelect(newValue)}
                    fullWidth
                    noOptionsText={noOptionsText}
                    getOptionDisabled={(option) =>
                      !canAddProductToInvoice(option, newItem.quantity || 1).canAdd
                    }
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={t('invoices:labels.searchProduct')}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                        InputProps={{
                          ...params.InputProps,
                          startAdornment: (
                            <Search sx={{ mr: 1, color: 'action.active' }} />
                          ),
                        }}
                      />
                    )}
                    renderOption={renderProductOption}
                  />
                  <IconButton
                    onClick={() => (tabValue === 1 ? onCreateService : onCreateProduct)?.()}
                    title={tabValue === 1 ? t('invoices:dialogs.quickCreateService') : t('invoices:buttons.newProduct')}
                    sx={{
                      bgcolor: 'primary.main',
                      color: 'white',
                      '&:hover': { bgcolor: 'primary.dark' },
                    }}
                  >
                    <Add />
                  </IconButton>
                </Box>
              </Grid>

              {stockError && (
                <Grid item xs={12}>
                  <Alert severity="error">{stockError}</Alert>
                </Grid>
              )}

              {newItem.product?.product_type === 'physical' && newItem.product?.batches?.length > 0 && (
                <Grid item xs={12}>
                  <Autocomplete
                    options={newItem.product.batches}
                    getOptionLabel={(option) => option ? t('invoices:labels.batchOption', {
                      batch: option.batch_number,
                      warehouse: option.warehouse_name ? `(${option.warehouse_name})` : '',
                      expiration: option.expiration_date ? new Date(option.expiration_date).toLocaleDateString() : t('invoices:labels.notAvailable'),
                      quantity: option.current_quantity,
                    }) : ''}
                    value={newItem.batch || null}
                    onChange={(event, newValue) => {
                      setNewItem({ ...newItem, batch: newValue, batch_number: newValue ? newValue.batch_number : '' });
                      // Re-check stock based on batch
                      if (newValue) {
                        const { canAdd, reason } = canAddProductToInvoice(newItem.product, newItem.quantity, newValue);
                        setStockError(canAdd ? '' : reason);
                      } else {
                        const { canAdd, reason } = canAddProductToInvoice(newItem.product, newItem.quantity, null);
                        setStockError(canAdd ? '' : reason);
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={t('invoices:labels.selectBatchRequired')}
                        required={true}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                        helperText={!newItem.batch ? t('invoices:messages.batchRequired') : ''}
                        error={!newItem.batch}
                      />
                    )}
                  />
                </Grid>
              )}

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.productReference')}
                  value={newItem.product_reference}
                  onChange={(e) =>
                    setNewItem({ ...newItem, product_reference: e.target.value })
                  }
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.quantity')}
                  type="number"
                  required
                  value={newItem.quantity}
                  onChange={(e) => {
                    // Permettre d'effacer le champ (chaîne vide) pendant la
                    // saisie au lieu de le forcer à 1 ; conversion à l'ajout.
                    const v = e.target.value;
                    handleQuantityChange(v === '' ? '' : parseInt(v, 10));
                  }}
                  inputProps={{ min: 1 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.description')}
                  required
                  value={newItem.description}
                  onChange={(e) =>
                    setNewItem({ ...newItem, description: e.target.value })
                  }
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                />
              </Grid>              {showDetails && (
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={2}
                    label={t('invoices:labels.lineDetails', 'Détails de l\'article (optionnel)')}
                    placeholder={t('invoices:labels.lineDetailsHint', 'Ex. : verres antireflet, indice 1.6, garantie 1 an…')}
                    helperText={t('invoices:labels.lineDetailsHelp', 'Affiché sous la ligne de l\'article sur la facture / proforma.')}
                    value={newItem.detailed_description || ''}
                    onChange={(e) => setNewItem({ ...newItem, detailed_description: e.target.value })}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />
                </Grid>
              )}

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.unitPriceExclTax')}
                  type="number"
                  required
                  value={newItem.unit_price}
                  onChange={(e) => {
                    // Permettre d'effacer le champ pendant la saisie.
                    const v = e.target.value;
                    setNewItem({ ...newItem, unit_price: v === '' ? '' : parseFloat(v) });
                  }}
                  disabled={newItem.product !== null && !newItem.product?.price_editable}
                  helperText={
                    newItem.product
                      ? newItem.product.price_editable
                        ? t('invoices:messages.priceEditableByProduct')
                        : t('invoices:messages.priceFixedFromCatalog')
                      : ""
                  }
                  inputProps={{ min: 0, step: 0.01 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
                <PriceHistoryHint
                  productId={newItem.product?.id}
                  supplierId={supplierId}
                  currentPrice={newItem.unit_price}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                  <Typography variant="h6" color="success.main" sx={{ fontWeight: 600 }}>
                    {formatCurrency((newItem.quantity || 0) * (newItem.unit_price || 0))}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t('invoices:labels.lineTotal')}
                  </Typography>
                </Box>
              </Grid>
            </Grid>
          </TabPanel>

          {/* Tab Panel 2: Services & Digital */}
          <TabPanel value={tabValue} index={1}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <Autocomplete
                    options={servicesAndDigital}
                    getOptionLabel={(option) => option.name || ''}
                    value={newItem.product}
                    onChange={(event, newValue) => handleProductSelect(newValue)}
                    fullWidth
                    noOptionsText={noOptionsText}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={t('invoices:labels.searchService')}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                        InputProps={{
                          ...params.InputProps,
                          startAdornment: (
                            <Search sx={{ mr: 1, color: 'action.active' }} />
                          ),
                        }}
                      />
                    )}
                    renderOption={renderProductOption}
                  />
                  <IconButton
                    onClick={() => (tabValue === 1 ? onCreateService : onCreateProduct)?.()}
                    title={tabValue === 1 ? t('invoices:dialogs.quickCreateService') : t('invoices:buttons.newProduct')}
                    sx={{
                      bgcolor: 'primary.main',
                      color: 'white',
                      '&:hover': { bgcolor: 'primary.dark' },
                    }}
                  >
                    <Add />
                  </IconButton>
                </Box>
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.serviceReference')}
                  value={newItem.product_reference}
                  onChange={(e) =>
                    setNewItem({ ...newItem, product_reference: e.target.value })
                  }
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.quantity')}
                  type="number"
                  required
                  value={newItem.quantity}
                  onChange={(e) => {
                    // Permettre d'effacer le champ (chaîne vide) pendant la
                    // saisie au lieu de le forcer à 1 ; conversion à l'ajout.
                    const v = e.target.value;
                    handleQuantityChange(v === '' ? '' : parseInt(v, 10));
                  }}
                  inputProps={{ min: 1 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.description')}
                  required
                  value={newItem.description}
                  onChange={(e) =>
                    setNewItem({ ...newItem, description: e.target.value })
                  }
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1 } }}
                />
              </Grid>              {showDetails && (
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={2}
                    label={t('invoices:labels.lineDetails', 'Détails de l\'article (optionnel)')}
                    placeholder={t('invoices:labels.lineDetailsHint', 'Ex. : verres antireflet, indice 1.6, garantie 1 an…')}
                    helperText={t('invoices:labels.lineDetailsHelp', 'Affiché sous la ligne de l\'article sur la facture / proforma.')}
                    value={newItem.detailed_description || ''}
                    onChange={(e) => setNewItem({ ...newItem, detailed_description: e.target.value })}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />
                </Grid>
              )}

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label={t('invoices:labels.unitPriceExclTax')}
                  type="number"
                  required
                  value={newItem.unit_price}
                  onChange={(e) => {
                    // Permettre d'effacer le champ pendant la saisie.
                    const v = e.target.value;
                    setNewItem({ ...newItem, unit_price: v === '' ? '' : parseFloat(v) });
                  }}
                  helperText={t('invoices:messages.servicePriceOnQuote')}
                  inputProps={{ min: 0, step: 0.01 }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Box sx={{ textAlign: 'center', p: 2, bgcolor: 'success.50', borderRadius: 1 }}>
                  <Typography variant="h6" color="success.main" sx={{ fontWeight: 600 }}>
                    {formatCurrency((newItem.quantity || 0) * (newItem.unit_price || 0))}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t('invoices:labels.lineTotal')}
                  </Typography>
                </Box>
              </Grid>
            </Grid>
          </TabPanel>
        </Grid>

        {/* Taux de TVA de la ligne (ex. 19 % ou 7 % en Allemagne) */}
        {showVat && (
          <Box sx={{ mt: 2 }}>
            {vatExempt ? (
              <Alert severity="info" sx={{ borderRadius: 1.5 }}>{t('invoices:vat.exemptInfo')}</Alert>
            ) : (
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <VatRateSelect
                    value={newItem.tax_rate ?? 0}
                    onChange={(rate) => setNewItem((prev) => ({ ...prev, tax_rate: rate }))}
                    rates={vatRates}
                    label={t('invoices:vat.lineRate')}
                    size="medium"
                  />
                </Grid>
              </Grid>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ borderRadius: 1, textTransform: 'none' }}>
          {t('common:buttons.cancel')}
        </Button>
        <Button
          onClick={handleSubmit}
          variant="contained"
          disabled={!isFormValid}
          sx={{ borderRadius: 1, textTransform: 'none', fontWeight: 600 }}
        >
          {editingItemIndex >= 0 ? t('common:buttons.edit') : t('common:buttons.add')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default ProductSelectionDialog;
