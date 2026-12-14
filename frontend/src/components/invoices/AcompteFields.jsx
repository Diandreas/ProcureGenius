import React from 'react';
import {
  Box, FormControlLabel, Switch, TextField, MenuItem, Typography, Stack,
} from '@mui/material';
import { formatCurrency } from '../../utils/currency';

export const ACOMPTE_VIDE = {
  actif: false,
  montant: '',
  date: new Date().toISOString().slice(0, 10),
  mode: 'cash',
  operateur: 'mtn',
  reference: '',
};

// Opérateurs Mobile Money au Cameroun : l'opérateur et le n° de transaction
// permettent de rapprocher la caisse des relevés de l'opérateur.
export const OPERATEURS_MOBILE_MONEY = [
  { value: 'mtn', label: 'MTN MoMo' },
  { value: 'orange', label: 'Orange Money' },
];

/** Valeur stockée dans Payment.reference_number : « MTN MoMo 123456789 ». */
export const referenceMobileMoney = (operateur, reference) => {
  const op = OPERATEURS_MOBILE_MONEY.find((o) => o.value === operateur)?.label || '';
  return `${op} ${(reference || '').trim()}`.trim();
};

/** Champs Opérateur + N° de transaction, affichés quand le mode est Mobile Money. */
export function MobileMoneyFields({ operateur, reference, onChange, size = 'small', showError = false }) {
  const manque = showError && !(reference || '').trim();
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
      <TextField
        select size={size} label="Opérateur" value={operateur || 'mtn'} sx={{ minWidth: 160 }}
        onChange={(e) => onChange({ operateur: e.target.value, reference })}
      >
        {OPERATEURS_MOBILE_MONEY.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
      </TextField>
      <TextField
        fullWidth required size={size} label="N° de transaction" value={reference || ''}
        onChange={(e) => onChange({ operateur, reference: e.target.value })}
        error={manque} helperText={manque ? 'Obligatoire pour rapprocher la caisse des relevés' : 'Figure sur le SMS de confirmation'}
      />
    </Stack>
  );
}

const MODES = [
  { value: 'cash', label: 'Espèces' },
  { value: 'mobile_money', label: 'Mobile Money' },
  { value: 'bank_transfer', label: 'Virement bancaire' },
  { value: 'check', label: 'Chèque' },
  { value: 'other', label: 'Autre' },
];


/**
 * Acompte versé à la création d'une facture patient : montant, date réelle du versement, mode.
 * La facture est alors créée « à régler » et l'acompte enregistré comme premier paiement ;
 * le reste s'encaisse plus tard depuis la facture (bouton « Encaisser »).
 */
export default function AcompteFields({ value, onChange, total, devise = 'XAF' }) {
  const fmt = (n) => formatCurrency(n, devise);
  const v = value || ACOMPTE_VIDE;
  const maj = (champ, val) => onChange({ ...v, [champ]: val });
  const montant = parseFloat(v.montant) || 0;
  const reste = Math.max((total || 0) - montant, 0);
  const trop = montant > 0 && montant >= (total || 0);

  return (
    <Box>
      <FormControlLabel
        control={<Switch checked={v.actif} onChange={(e) => maj('actif', e.target.checked)} />}
        label="Le patient verse un acompte"
      />
      {v.actif && (
        <Stack spacing={1.5} sx={{ mt: 1 }}>
          <TextField
            fullWidth size="small" type="number" label="Montant de l'acompte"
            value={v.montant} onChange={(e) => maj('montant', e.target.value)}
            inputProps={{ min: 0 }}
            error={trop}
            helperText={trop
              ? "Ce montant couvre toute la facture : désactivez l'acompte, la facture sera payée."
              : montant > 0 ? `Reste à payer : ${fmt(reste)}` : 'La facture restera « à régler » pour le reste.'}
          />
          <TextField
            fullWidth size="small" type="date" label="Date du versement"
            value={v.date} onChange={(e) => maj('date', e.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: new Date().toISOString().slice(0, 10) }}
          />
          <TextField
            select fullWidth size="small" label="Mode de paiement de l'acompte"
            value={v.mode} onChange={(e) => maj('mode', e.target.value)}
          >
            {MODES.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
          </TextField>
          {v.mode === 'mobile_money' && (
            <MobileMoneyFields
              operateur={v.operateur} reference={v.reference}
              onChange={({ operateur, reference }) => onChange({ ...v, operateur, reference })}
              showError={montant > 0}
            />
          )}
          <Typography variant="caption" color="text.secondary">
            L'acompte et sa date figurent sur la facture et le reçu imprimés.
          </Typography>
        </Stack>
      )}
    </Box>
  );
}
