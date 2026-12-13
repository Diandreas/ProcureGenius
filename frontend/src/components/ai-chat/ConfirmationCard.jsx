import React, { memo, useMemo, useState } from 'react';
import { Box, Button, Chip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Receipt, Description, ShoppingCart, Business, Person, Inventory, HelpOutline, CheckCircle, Block,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import useCurrency from '../../hooks/useCurrency';
import { formatCurrency } from '../../utils/currency';
import ConfirmationModal from './ConfirmationModal';
import { decodeConfirmationToken, formatDateShort } from './chatUtils';

const ICONS = {
  invoice: Receipt,
  quote: Description,
  purchase_order: ShoppingCart,
  supplier: Business,
  client: Person,
  product: Inventory,
};
const EDITABLE = ['invoice', 'client', 'supplier', 'purchase_order', 'product'];

const num = (v) => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Carte de confirmation unique (remplace PreviewCard, l'ancien bouton
 * « Vérifier et confirmer » et les boutons nus) : récapitulatif de l'entité
 * préparée par l'IA puis [Créer] [Modifier…] [Annuler].
 *
 * - confirmation : `needs_confirmation` structuré ({token, options, summary, entity_type}) — optionnel
 * - draft : résultat d'outil `{entity_type, draft_data, nested_previews}` — optionnel
 * - active : vrai seulement pour la dernière réponse (une demande déjà traitée n'est plus actionnable)
 */
const ConfirmationCard = ({ confirmation, draft, active, busy, onChoose, onLegacyConfirm }) => {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const { currency: orgCurrency } = useCurrency();
  const [chosen, setChosen] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const lng = i18n.language;

  const tokenPayload = useMemo(() => decodeConfirmationToken(confirmation?.token), [confirmation?.token]);
  const params = tokenPayload?.original_params || {};
  const entityType = confirmation?.entity_type || draft?.entity_type || tokenPayload?.entity_type || 'unknown';
  const data = useMemo(() => ({ ...params, ...(draft?.draft_data || {}) }), [params, draft]);
  const Icon = ICONS[entityType] || HelpOutline;

  // Récapitulatif chiffré calculé par le backend (lignes, HT, TVA, TTC, devise) ;
  // à défaut (anciens messages), calcul local à partir des lignes du brouillon.
  const recap = confirmation?.recap && Array.isArray(confirmation.recap.lines) ? confirmation.recap : null;
  const cur = recap?.currency || data.currency || orgCurrency;
  const format = (v) => formatCurrency(v, cur, ['XAF', 'XOF'].includes(cur) ? 0 : 2);
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const lines = recap
    ? recap.lines.map((l) => ({ name: l.designation, q: num(l.quantity), pu: num(l.unit_price), total: num(l.line_total) }))
    : rawItems.map((it) => {
      const q = num(it.quantity || 1);
      const pu = num(it.unit_price ?? it.price);
      return { name: it.description || it.name || it.product_name, q, pu, total: q * pu };
    });
  const localRate = data.tax_rate ?? params.tax_rate;
  const localHasTax = localRate !== undefined && localRate !== null && localRate !== '';
  const subtotal = recap ? num(recap.total_ht) : lines.reduce((s, l) => s + l.total, 0);
  const tax = recap ? recap.tax_amount : (localHasTax ? subtotal * (num(localRate) / 100) : null);
  const hasTax = tax !== null && tax !== undefined;
  const ttc = recap ? recap.total_ttc : (hasTax ? subtotal + tax : null);
  const taxRate = recap ? recap.tax_rate : (localHasTax ? num(localRate) : null);
  const missingPrice = recap ? !!recap.missing_prices : rawItems.some((it) => !num(it.unit_price ?? it.price));
  const isSupplierDoc = recap?.party?.role === 'supplier' || (!recap?.party && !!data.supplier_name);
  const partyName = recap?.party?.name || data.client_name || data.supplier_name || data.name || data.company;
  const partyLabel = isSupplierDoc ? t('aiChat:chat.confirm.supplier') : t('aiChat:chat.confirm.client');
  const allNested = Array.isArray(draft?.nested_previews) ? draft.nested_previews : [];
  const partyIsNew = !!recap?.party?.is_new
    || allNested.some((n) => n?.status === 'will_be_created' && ['client', 'supplier'].includes(n.entity_type));
  const isDocument = ['invoice', 'quote', 'purchase_order'].includes(entityType);
  // Le tiers créé à la volée est signalé sur sa ligne : pas de doublon dans « Sera aussi créé ».
  const nested = isDocument && partyIsNew ? allNested.filter((n) => !['client', 'supplier'].includes(n?.entity_type)) : allNested;

  const options = confirmation?.options?.length
    ? confirmation.options
    : (draft ? [
      { label: t('aiChat:chat.confirm.create'), choice: '__legacy_create', variant: 'primary' },
      { label: t('common:buttons.cancel', 'Annuler'), choice: 'cancel', variant: 'danger' },
    ] : []);

  const canAct = active && !chosen && !busy;
  const canEdit = canAct && draft?.draft_data && EDITABLE.includes(entityType);

  const choose = (opt) => {
    setChosen(opt);
    if (opt.choice === '__legacy_create') {
      onLegacyConfirm?.({ ...(draft?.draft_data || {}), entity_type: entityType });
    } else if (opt.choice === 'cancel' && !confirmation?.token) {
      onChoose?.(opt, null);
    } else {
      onChoose?.(opt, confirmation?.token);
    }
  };

  // Création d'entité (récapitulatif structuré) ou action sensible (envoi,
  // suppression, modification, stock…) : dans ce cas le résumé du backend est le titre.
  const action = confirmation?.action || tokenPayload?.action || '';
  const isCreation = !!draft || (/^create_/.test(action) && !!ICONS[entityType]) || (!action && !!ICONS[entityType]);
  const details = Array.isArray(confirmation?.details) ? confirmation.details.filter((d) => typeof d === 'string' && d.trim()) : [];
  const hasBody = isCreation || details.length > 0;
  const typeLabel = t(`aiChat:chat.entity.${entityType}`, { defaultValue: t('aiChat:chat.entity.unknown') });
  const summary = (confirmation?.summary || '').trim();

  return (
    <Box
      sx={{
        mt: 1.25,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1.5,
        bgcolor: 'background.paper',
        overflow: 'hidden',
        maxWidth: 560,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Icon sx={{ fontSize: 18, color: 'primary.main', alignSelf: 'flex-start', mt: '1px' }} />
        <Typography sx={{ fontWeight: 700, fontSize: '0.875rem', flex: 1, minWidth: 0, lineHeight: 1.4 }} noWrap={isCreation || !summary}>
          {isCreation || !summary ? t('aiChat:chat.confirm.title', { entity: typeLabel }) : summary}
        </Typography>
        {chosen ? (
          <Chip
            size="small"
            icon={chosen.choice === 'cancel' ? <Block sx={{ fontSize: 14 }} /> : <CheckCircle sx={{ fontSize: 14 }} />}
            label={chosen.choice === 'cancel'
              ? t('aiChat:chat.confirm.statusCancelled')
              : (['force_create', '__legacy_create', 'confirm', 'create'].includes(chosen.choice)
                ? t('aiChat:chat.confirm.statusConfirmed')
                : t('aiChat:chat.confirm.statusChosen', { label: chosen.label }))}
            sx={{ height: 22, fontSize: '0.7rem', borderRadius: 1, '& .MuiChip-icon': { ml: 0.5 } }}
          />
        ) : !active ? (
          <Typography variant="caption" color="text.secondary">{t('aiChat:chat.confirm.expired')}</Typography>
        ) : null}
      </Box>

      {hasBody && (
      <Box sx={{ px: 1.5, py: 1.25, fontSize: '0.8125rem' }}>
        {isCreation && partyName && (
          <Row
            label={isDocument ? partyLabel : ({
              product: t('aiChat:confirmationModal.fields.productName'),
              supplier: t('aiChat:chat.confirm.supplier'),
            }[entityType] || t('aiChat:chat.confirm.client'))}
            value={(
              <>
                {partyName}
                {isDocument && partyIsNew && (
                  <Box component="span" sx={{ ml: 0.75, px: 0.625, py: '1px', borderRadius: 0.75, bgcolor: (th) => alpha(th.palette.warning.main, 0.1), color: 'warning.dark', border: 1, borderColor: (th) => alpha(th.palette.warning.main, 0.35), fontSize: '0.7rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {isSupplierDoc ? t('aiChat:chat.confirm.newSupplier') : t('aiChat:chat.confirm.newClient')}
                  </Box>
                )}
              </>
            )}
          />
        )}
        {isCreation && data.email && <Row label={t('aiChat:confirmationModal.fields.email')} value={data.email} />}
        {isCreation && !isDocument && data.phone && <Row label={t('aiChat:chat.confirm.phone')} value={data.phone} />}
        {isCreation && !isDocument && data.address && <Row label={t('aiChat:chat.confirm.address')} value={data.address} />}
        {isCreation && !isDocument && data.city && (
          <Row label={t('aiChat:chat.confirm.city')} value={[data.postal_code, data.city].filter(Boolean).join(' ')} />
        )}
        {isCreation && data.due_date && <Row label={t('aiChat:confirmationModal.fields.dueDate')} value={formatDateShort(data.due_date, lng)} />}
        {isCreation && data.expected_delivery_date && <Row label={t('aiChat:confirmationModal.fields.expectedDeliveryDate')} value={formatDateShort(data.expected_delivery_date, lng)} />}
        {data.reference && entityType === 'product' && <Row label={t('aiChat:confirmationModal.fields.reference')} value={data.reference} />}
        {entityType === 'product' && (data.price ?? data.unit_price) !== undefined && (
          <Row label={t('aiChat:chat.confirm.price')} value={format(num(data.price ?? data.unit_price))} />
        )}

        {isCreation && lines.length > 0 && (
          <Box sx={{ mt: 1 }}>
            <Box component="table" aria-label={t('aiChat:chat.confirm.linesLabel')} sx={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums', fontSize: { xs: '0.75rem', sm: '0.78rem' } }}>
              <thead>
                <tr>
                  {[t('aiChat:confirmationModal.colDesignation'), t('aiChat:confirmationModal.colQty'), t('aiChat:chat.confirm.colUnitPriceHT'), t('aiChat:chat.confirm.lineTotalHT')].map((h, i) => (
                    <Box key={h} component="th" scope="col" sx={{ textAlign: i === 0 ? 'left' : 'right', fontWeight: 600, color: 'text.secondary', py: 0.5, pl: i === 0 ? 0 : { xs: 0.75, sm: 1 }, borderBottom: 1, borderColor: 'divider', whiteSpace: 'nowrap', fontSize: '0.7rem' }}>
                      {h}
                    </Box>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <Box component="td" sx={{ py: 0.5, borderBottom: 1, borderColor: 'divider', wordBreak: 'break-word', fontVariantNumeric: 'normal' }}>
                      {l.name || t('aiChat:previewCard.defaultItem')}
                    </Box>
                    <Box component="td" sx={{ py: 0.5, pl: { xs: 0.75, sm: 1 }, textAlign: 'right', borderBottom: 1, borderColor: 'divider', whiteSpace: 'nowrap' }}>{l.q}</Box>
                    <Box component="td" sx={{ py: 0.5, pl: { xs: 0.75, sm: 1 }, textAlign: 'right', borderBottom: 1, borderColor: 'divider', whiteSpace: 'nowrap' }}>{format(l.pu)}</Box>
                    <Box component="td" sx={{ py: 0.5, pl: { xs: 0.75, sm: 1 }, textAlign: 'right', borderBottom: 1, borderColor: 'divider', whiteSpace: 'nowrap', fontWeight: 500 }}>{format(l.total)}</Box>
                  </tr>
                ))}
              </tbody>
            </Box>
            <Box sx={{ mt: 0.75, ml: 'auto', maxWidth: { xs: '100%', sm: 260 }, fontVariantNumeric: 'tabular-nums' }}>
              <Total label={t('aiChat:chat.confirm.subtotal')} value={format(subtotal)} />
              {hasTax && (
                <Total
                  label={recap?.vat_exempt && !num(tax)
                    ? t('aiChat:chat.confirm.taxExempt')
                    : (taxRate !== null && taxRate !== undefined
                      ? t('aiChat:chat.confirm.tax', { rate: new Intl.NumberFormat(lng).format(num(taxRate)) })
                      : t('aiChat:chat.confirm.taxGeneric'))}
                  value={format(num(tax))}
                />
              )}
              {hasTax && <Total label={t('aiChat:chat.confirm.total')} value={format(num(ttc))} strong />}
            </Box>
            {Array.isArray(recap?.notes) && recap.notes.filter((n) => typeof n === 'string' && n.trim()).map((n) => (
              <Typography key={n} variant="caption" sx={{ display: 'block', mt: 0.75, color: 'text.secondary' }}>
                {n}
              </Typography>
            ))}
            {canAct && missingPrice && (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'warning.dark' }}>
                {t('aiChat:chat.confirm.missingPrice')}
              </Typography>
            )}
          </Box>
        )}

        {nested.length > 0 && (
          <Box sx={{ mt: 1, p: 1, borderRadius: 1, bgcolor: 'action.hover', fontSize: '0.78rem', color: 'text.secondary' }}>
            {nested.map((n, i) => (
              <Box key={i}>
                {t('aiChat:chat.confirm.alsoCreated', {
                  entity: t(`aiChat:chat.entity.${n.entity_type}`, { defaultValue: n.entity_type }),
                  name: n.draft_data?.name || n.draft_data?.client_name || n.draft_data?.supplier_name || '',
                })}
              </Box>
            ))}
          </Box>
        )}

        {(!isCreation || (!lines.length && !partyName)) && details.length > 0 && (
          <Box component="ul" sx={{ m: 0, pl: 2.25, '& li': { py: 0.125 } }}>
            {details.map((d) => <li key={d}>{d}</li>)}
          </Box>
        )}
      </Box>
      )}

      {active && !chosen && options.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, px: 1.5, pb: 1.25, pt: hasBody ? 0 : 1.25 }}>
          {options.map((opt) => (
            <Button
              key={opt.choice}
              size="small"
              disabled={!canAct}
              variant={opt.choice === 'cancel' ? 'text' : (opt.variant === 'primary' || opt.variant === 'danger') ? 'contained' : 'outlined'}
              color={opt.choice === 'cancel' ? 'inherit' : opt.variant === 'danger' ? 'error' : 'primary'}
              onClick={() => choose(opt)}
              disableElevation
              sx={{
                textTransform: 'none', fontWeight: 600, borderRadius: 1, minHeight: 34, px: 1.75,
                ...(opt.choice === 'cancel' ? { color: 'text.secondary' } : {}),
                order: opt.choice === 'cancel' ? 3 : 0,
              }}
            >
              {opt.label}
            </Button>
          ))}
          {canEdit && (
            <Button
              size="small"
              variant="outlined"
              onClick={() => setEditOpen(true)}
              sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1, minHeight: 34, px: 1.75, order: 1 }}
            >
              {t('aiChat:chat.confirm.edit')}
            </Button>
          )}
        </Box>
      )}

      {editOpen && (
        <ConfirmationModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          entityType={entityType}
          draftData={draft?.draft_data}
          onConfirm={(finalData) => {
            setEditOpen(false);
            setChosen({ label: t('aiChat:chat.confirm.create'), choice: 'force_create' });
            onLegacyConfirm?.({ ...finalData, entity_type: entityType });
          }}
        />
      )}
    </Box>
  );
};

const Row = ({ label, value }) => (
  <Box sx={{ display: 'flex', gap: 1, py: 0.25, minWidth: 0 }}>
    <Box sx={{ color: 'text.secondary', minWidth: { xs: 84, sm: 112 }, flexShrink: 0 }}>{label}</Box>
    <Box sx={{ fontWeight: 500, minWidth: 0, wordBreak: 'break-word' }}>{value}</Box>
  </Box>
);

const Total = ({ label, value, strong }) => (
  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.125, fontSize: '0.78rem', fontWeight: strong ? 700 : 400, color: strong ? 'text.primary' : 'text.secondary' }}>
    <span>{label}</span>
    <span>{value}</span>
  </Box>
);

export default memo(ConfirmationCard);
