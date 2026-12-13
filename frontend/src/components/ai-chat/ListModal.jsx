import React, { useMemo, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, IconButton, List, ListItemButton, Typography, Box, TextField, InputAdornment,
  useMediaQuery, useTheme,
} from '@mui/material';
import { Close, Search, ChevronRight } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useCurrency from '../../hooks/useCurrency';
import { formatDateShort } from './chatUtils';

const URLS = {
  client: '/clients', supplier: '/suppliers', invoice: '/invoices', purchase_order: '/purchase-orders', product: '/products', quote: '/quotes',
};

/**
 * Liste des résultats d'un outil IA (clients, factures, produits…) : plein
 * écran sur téléphone, liste dense nom / référence / montant / chevron.
 */
const ListModal = ({ open, onClose, title, items = [], entityType }) => {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { format } = useCurrency();
  const [query, setQuery] = useState('');
  const lng = i18n.language;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items || [];
    return (items || []).filter((it) => [it.name, it.email, it.invoice_number, it.po_number, it.reference, it.company, it.client_name, it.supplier_name]
      .some((v) => v && String(v).toLowerCase().includes(q)));
  }, [items, query]);

  const describe = (it) => {
    switch (entityType) {
      case 'invoice':
      case 'quote':
        return {
          primary: it.invoice_number || it.quote_number || it.title,
          secondary: [it.client_name, it.due_date && t('aiChat:chat.list.due', { date: formatDateShort(it.due_date, lng) }), it.status_display || it.status].filter(Boolean).join(' · '),
          amount: it.total_amount ?? it.total,
        };
      case 'purchase_order':
        return {
          primary: it.po_number || it.title,
          secondary: [it.supplier_name, it.expected_delivery_date && formatDateShort(it.expected_delivery_date, lng), it.status_display || it.status].filter(Boolean).join(' · '),
          amount: it.total_amount ?? it.total,
        };
      case 'product':
        return {
          primary: it.name,
          secondary: [it.reference, it.stock_quantity !== null && it.stock_quantity !== undefined && t('aiChat:listModal.stock', { qty: it.stock_quantity })].filter(Boolean).join(' · '),
          amount: it.price ?? it.unit_price,
        };
      default:
        return {
          primary: it.name || it.company || it.title || t('aiChat:listModal.unnamed'),
          secondary: [it.email, it.phone].filter(Boolean).join(' · '),
          amount: undefined,
        };
    }
  };

  const base = URLS[entityType];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={isMobile}
      maxWidth="sm"
      fullWidth
      aria-labelledby="ai-list-modal-title"
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 1.5, maxHeight: isMobile ? '100%' : '80vh' } }}
    >
      <DialogTitle
        id="ai-list-modal-title"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.25, pr: 1, pt: isMobile ? 'calc(10px + env(safe-area-inset-top, 0px))' : 1.25 }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="span" sx={{ fontWeight: 700, fontSize: '0.95rem', display: 'block' }} noWrap>{title}</Typography>
          <Typography component="span" variant="caption" color="text.secondary">
            {t('aiChat:listModal.results', { count: filtered.length })}
          </Typography>
        </Box>
        <IconButton onClick={onClose} aria-label={t('common:buttons.close')}>
          <Close />
        </IconButton>
      </DialogTitle>
      {(items?.length || 0) > 6 && (
        <Box sx={{ px: 2, pb: 1 }}>
          <TextField
            fullWidth
            size="small"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('aiChat:listModal.filterPlaceholder')}
            inputProps={{ 'aria-label': t('aiChat:listModal.filterPlaceholder') }}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search sx={{ fontSize: 18 }} /></InputAdornment> }}
          />
        </Box>
      )}
      <DialogContent dividers sx={{ p: 0, pb: isMobile ? 'env(safe-area-inset-bottom, 0px)' : 0 }}>
        {filtered.length === 0 ? (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">{t('aiChat:listModal.noResults')}</Typography>
          </Box>
        ) : (
          <List disablePadding>
            {filtered.map((it, idx) => {
              const d = describe(it);
              return (
                <ListItemButton
                  key={it.id || idx}
                  divider
                  disabled={!base || !it.id}
                  onClick={() => { navigate(`${base}/${it.id}`); onClose(); }}
                  sx={{ py: 1, px: 2, gap: 1.5, minHeight: 56 }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600, fontSize: '0.875rem' }} noWrap>{d.primary}</Typography>
                    {d.secondary && (
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{d.secondary}</Typography>
                    )}
                  </Box>
                  {d.amount !== undefined && d.amount !== null && (
                    <Typography sx={{ fontWeight: 600, fontSize: '0.8125rem', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {format(Number(d.amount) || 0)}
                    </Typography>
                  )}
                  <ChevronRight sx={{ fontSize: 18, color: 'text.disabled' }} />
                </ListItemButton>
              );
            })}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ListModal;
