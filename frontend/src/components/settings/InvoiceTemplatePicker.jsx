import React, { useState } from 'react';
import {
  Box, Grid, Card, CardActionArea, Typography, Button, Dialog, DialogTitle, DialogContent,
  DialogActions, CircularProgress, Chip, Stack,
} from '@mui/material';
import { CheckCircle as CheckIcon, Visibility as PreviewIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';

// Les designs disponibles (même liste que OrganizationSettings.INVOICE_TEMPLATES).
export const INVOICE_TEMPLATES = [
  { id: 'classic', name: 'Classique', desc: 'Sobre et équilibré, convient à tout.' },
  { id: 'modern', name: 'Moderne', desc: 'Blocs arrondis, touches de couleur.' },
  { id: 'minimal', name: 'Minimaliste', desc: 'Épuré, beaucoup de blanc.' },
  { id: 'professional', name: 'Professionnel', desc: 'Lisible, en-tête de tableau coloré.' },
  { id: 'elegant', name: 'Élégant', desc: 'Typographie à empattements, filets fins.' },
  { id: 'bold', name: 'Coloré', desc: 'Grand bandeau à la couleur de l’entreprise.' },
  { id: 'compact', name: 'Compact', desc: 'Serré, idéal pour beaucoup de lignes.' },
];

// Miniature dessinée en CSS : donne l'allure du design sans charger de PDF.
function Miniature({ id, color }) {
  const line = (w, h = 3, bg = '#d9dde3', mt = 3) => <Box sx={{ width: w, height: h, bgcolor: bg, borderRadius: 0.5, mt: `${mt}px` }} />;
  const serif = id === 'elegant';
  return (
    <Box sx={{ height: 128, bgcolor: '#fff', border: '1px solid #e5e7eb', borderRadius: 1, overflow: 'hidden', p: id === 'bold' ? 0 : 1.2, fontFamily: serif ? 'Georgia, serif' : 'inherit' }}>
      {id === 'bold' ? (
        <Box sx={{ bgcolor: color, p: 1.2, display: 'flex', justifyContent: 'space-between' }}>
          <Box>{line(34, 4, '#ffffffcc', 0)}{line(24, 3, '#ffffff88')}</Box>
          <Typography sx={{ color: '#fff', fontWeight: 900, fontSize: 11 }}>FACTURE</Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: id === 'professional' || id === 'compact' ? `3px solid ${color}` : id === 'elegant' ? `3px double ${color}` : 'none', pt: 0.6 }}>
          <Box>{line(id === 'compact' ? 28 : 36, 4, '#9aa3ad', 0)}{line(26)}</Box>
          <Typography sx={{ color: id === 'minimal' ? '#374151' : color, fontWeight: serif ? 400 : 800, letterSpacing: serif ? 2 : 0, fontSize: id === 'compact' ? 9 : 11 }}>FACTURE</Typography>
        </Box>
      )}
      <Box sx={{ px: id === 'bold' ? 1.2 : 0, mt: id === 'compact' ? 0.6 : 1 }}>
        <Box sx={{ height: id === 'compact' ? 5 : 7, bgcolor: ['professional', 'modern'].includes(id) ? color : id === 'bold' ? '#111827' : 'transparent', borderBottom: ['elegant', 'minimal', 'classic'].includes(id) ? `1.5px solid ${id === 'minimal' ? '#9aa3ad' : color}` : 'none', borderRadius: id === 'modern' ? 1 : 0 }} />
        {[0, 1, 2, 3].slice(0, id === 'compact' ? 4 : 3).map((i) => (
          <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', mt: id === 'compact' ? '3px' : '5px' }}>
            {line(60, 3)}{line(20, 3)}
          </Box>
        ))}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Box sx={{ width: 52, height: 9, borderRadius: id === 'modern' ? 1 : 0, bgcolor: ['professional', 'bold', 'modern'].includes(id) ? color : 'transparent', borderTop: ['elegant', 'compact', 'classic', 'minimal'].includes(id) ? `2px solid ${color}` : 'none' }} />
        </Box>
      </Box>
    </Box>
  );
}

/**
 * Choix du modèle de facture dans les Paramètres, avec aperçu PDF réel.
 * Le modèle choisi s'applique à toutes les factures (téléchargement, email).
 */
export default function InvoiceTemplatePicker({ value, brandColor, onChange }) {
  const { t } = useTranslation(['settings']);
  const current = value || 'classic';
  const color = brandColor || '#2563eb';
  const [preview, setPreview] = useState(null); // { id, url }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const openPreview = async (id) => {
    setLoading(true); setError('');
    setPreview({ id, url: null });
    try {
      const res = await api.get('/settings/invoice-template-preview/', { params: { template: id }, responseType: 'blob' });
      setPreview({ id, url: URL.createObjectURL(res.data) });
    } catch {
      setError(t('settings:print.previewError', 'Aperçu indisponible pour le moment.'));
    } finally {
      setLoading(false);
    }
  };

  const closePreview = () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const nom = (id) => INVOICE_TEMPLATES.find((x) => x.id === id)?.name || id;

  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700}>{t('settings:print.invoiceTemplate', 'Modèle de facture')}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {t('settings:print.invoiceTemplateHelp', 'Le modèle choisi est utilisé pour toutes vos factures (téléchargement et envoi par email). Pensez à enregistrer.')}
      </Typography>
      <Grid container spacing={1.5}>
        {INVOICE_TEMPLATES.map((tpl) => {
          const selected = tpl.id === current;
          return (
            <Grid item xs={6} sm={4} md={3} key={tpl.id}>
              <Card variant="outlined" sx={{ borderWidth: 2, borderColor: selected ? color : 'divider', position: 'relative', height: '100%', display: 'flex', flexDirection: 'column' }}>
                <CardActionArea onClick={() => onChange(tpl.id)} sx={{ p: 1, flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' }}>
                  <Miniature id={tpl.id} color={color} />
                  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>{tpl.name}</Typography>
                    {selected && <CheckIcon fontSize="small" sx={{ color }} />}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', minHeight: 32 }}>{tpl.desc}</Typography>
                </CardActionArea>
                <Box sx={{ px: 1, pb: 1 }}>
                  <Button size="small" fullWidth startIcon={<PreviewIcon />} onClick={() => openPreview(tpl.id)}>
                    {t('settings:print.preview', 'Aperçu')}
                  </Button>
                </Box>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Dialog open={!!preview} onClose={closePreview} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {t('settings:print.previewTitle', 'Aperçu du modèle')} : {preview && nom(preview.id)}
          {preview && preview.id === current && <Chip size="small" label={t('settings:print.selected', 'Sélectionné')} sx={{ bgcolor: color, color: '#fff' }} />}
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0, height: '75vh', bgcolor: '#f3f4f6' }}>
          {loading && <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}><CircularProgress /></Box>}
          {error && <Typography color="error" sx={{ p: 3 }}>{error}</Typography>}
          {preview?.url && <iframe title="Aperçu facture" src={preview.url} style={{ width: '100%', height: '100%', border: 0 }} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={closePreview}>{t('common:close', 'Fermer')}</Button>
          {preview && preview.id !== current && (
            <Button variant="contained" onClick={() => { onChange(preview.id); closePreview(); }}>
              {t('settings:print.useTemplate', 'Utiliser ce modèle')}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
}
