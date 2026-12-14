import React, { useEffect, useState } from 'react';
import {
  Autocomplete, Box, Button, Card, CardContent, FormControlLabel, IconButton, MenuItem, Select, Stack,
  Switch, TextField, Typography, FormControl, InputLabel,
} from '@mui/material';
import { ArrowBack, Delete, LocalPrintshop } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { useTranslation } from 'react-i18next';
import { productsAPI } from '../../services/api';
import useCurrency from '../../hooks/useCurrency';

// Formats de planche : étiquettes A4 adhésives courantes et étiquette unique (imprimante thermique).
// Cotes en mm, calées sur les planches du commerce (pas horizontal = largeur + gap) pour que
// chaque étiquette tombe dans sa case : cols x rows par feuille, marges haute et latérale de la
// planche, espace entre colonnes. Chaque feuille est imprimée sur sa propre page (pas de décalage
// d'une rangée à l'autre quand les étiquettes remplissent plusieurs planches).
const FORMATS = {
  // 63,5 x 38,1 mm (type Avery L7160 : 3 x 7 par planche, pas horizontal 66 mm)
  a4_24: {
    labelKey: 'stock:labels.formats.a4_24', cols: 3, rows: 7, w: 63.5, h: 38.1, gapX: 2.5, gapY: 0,
    page: 'A4', top: 15.1, side: 7.2, pad: 2, qr: 28, name: 8.5, ref: 7, price: 10, lines: 3,
  },
  // 38,1 x 21,2 mm (type Avery L7651 : 5 x 13 par planche, pas horizontal 40,6 mm)
  a4_65: {
    labelKey: 'stock:labels.formats.a4_65', cols: 5, rows: 13, w: 38.1, h: 21.2, gapX: 2.5, gapY: 0,
    page: 'A4', top: 10.7, side: 4.7, pad: 1.2, qr: 17, name: 6, ref: 5.5, price: 7, lines: 2,
  },
  // Rouleau thermique : une étiquette par page
  thermal: {
    labelKey: 'stock:labels.formats.thermal', cols: 1, rows: 1, w: 50, h: 30, gapX: 0, gapY: 0,
    page: '50mm 30mm', top: 0, side: 0, pad: 1.8, qr: 24, name: 8, ref: 6.5, price: 9.5, lines: 3,
  },
};

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Étiquettes à QR code : le QR contient la référence du produit (et « |LOT » pour un lot), relue
 * par le scanner de Procura en inventaire, réception ou recherche. Générées dans le navigateur
 * et imprimées avec l'imprimante de l'appareil.
 */
export default function StockLabels() {
  const { t, i18n } = useTranslation(['stock']);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { format } = useCurrency();
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState([]);
  const [fmt, setFmt] = useState('a4_24');
  const [showPrice, setShowPrice] = useState(true);
  const [qr, setQr] = useState({});

  useEffect(() => {
    const pid = params.get('product');
    if (pid) productsAPI.get(pid).then((r) => setItems([{ product: r.data, copies: 1 }])).catch(() => {});
  }, [params]);

  // QR de chaque produit (data URL), recalculé quand la liste change
  useEffect(() => {
    let alive = true;
    Promise.all(items.map(async ({ product }) => [product.id, await QRCode.toDataURL(String(product.reference || product.id), { margin: 1, width: 300, errorCorrectionLevel: 'M' })]))
      .then((pairs) => { if (alive) setQr(Object.fromEntries(pairs)); });
    return () => { alive = false; };
  }, [items]);

  const search = async (q) => {
    if (q.length < 2) return;
    const r = await productsAPI.list({ search: q, page_size: 20 });
    setOptions(r.data.results || r.data);
  };
  const add = (p) => { if (p && !items.some((i) => i.product.id === p.id)) setItems((x) => [...x, { product: p, copies: 1 }]); };

  const f = FORMATS[fmt];
  const labels = items.flatMap(({ product, copies }) => Array.from({ length: Math.max(1, copies) }, () => product));

  const print = () => {
    const perSheet = f.cols * f.rows;
    const sheets = [];
    for (let i = 0; i < labels.length; i += perSheet) sheets.push(labels.slice(i, i + perSheet));
    const qrSize = Math.min(f.qr, f.h - 2 * f.pad);
    const css = `@page { size: ${f.page}; margin: ${f.top}mm ${f.side}mm 0 ${f.side}mm; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { font-family: Arial, Helvetica, 'Liberation Sans', 'DejaVu Sans', sans-serif; color: #000;
             -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .sheet { display: grid; grid-template-columns: repeat(${f.cols}, ${f.w}mm); grid-auto-rows: ${f.h}mm;
               column-gap: ${f.gapX}mm; row-gap: ${f.gapY}mm; break-after: page; page-break-after: always; }
      .sheet:last-child { break-after: auto; page-break-after: auto; }
      .lab { width: ${f.w}mm; height: ${f.h}mm; padding: ${f.pad}mm; display: flex; gap: ${Math.max(1, f.pad)}mm;
             align-items: center; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
      .lab img { flex: 0 0 auto; width: ${qrSize}mm; height: ${qrSize}mm; image-rendering: pixelated; }
      .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; line-height: 1.15; }
      .name { font-weight: 700; font-size: ${f.name}pt; overflow-wrap: anywhere; display: -webkit-box;
              -webkit-line-clamp: ${f.lines}; -webkit-box-orient: vertical; overflow: hidden; }
      .ref { font-family: 'DejaVu Sans Mono', 'Liberation Mono', Consolas, 'Courier New', monospace; font-size: ${f.ref}pt;
             margin-top: 0.6mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .price { font-weight: 800; font-size: ${f.price}pt; margin-top: 0.8mm; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }`;
    const label = (p) => `<div class="lab">${qr[p.id] ? `<img src="${qr[p.id]}" alt=""/>` : ''}<div class="txt">
      <div class="name">${esc(p.name)}</div>${p.reference ? `<div class="ref">${esc(p.reference)}</div>` : ''}
      ${showPrice ? `<div class="price">${esc(format(parseFloat(p.price || 0)))}</div>` : ''}</div></div>`;
    const html = sheets.map((sheet) => `<section class="sheet">${sheet.map(label).join('')}</section>`).join('');
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html lang="${esc(i18n.language)}"><head><meta charset="utf-8"><title>${esc(t('stock:labels.title'))}</title><style>${css}</style></head>
      <body>${html}<script>window.onload=()=>{window.print();}</script></body></html>`);
    w.document.close();
  };

  return (
    <Box p={{ xs: 0, sm: 1 }} maxWidth={820}>
      <Stack direction="row" alignItems="center" spacing={1} mb={2}>
        <IconButton onClick={() => navigate('/products')}><ArrowBack /></IconButton>
        <Typography variant="h5" fontWeight={800}>{t('stock:labels.title')}</Typography>
      </Stack>
      <Card sx={{ borderRadius: 1.5, mb: 2 }}>
        <CardContent>
          <Autocomplete options={options} getOptionLabel={(o) => `${o.name} (${o.reference || ''})`}
            onInputChange={(_, v) => search(v)} onChange={(_, v) => add(v)} value={null}
            renderInput={(p) => <TextField {...p} label={t('stock:labels.addProduct')} />} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} mt={2} alignItems={{ sm: 'center' }}>
            <FormControl size="small" sx={{ minWidth: 300 }}>
              <InputLabel id="lab-format">{t('stock:labels.format')}</InputLabel>
              <Select labelId="lab-format" label={t('stock:labels.format')} value={fmt} onChange={(e) => setFmt(e.target.value)}>
                {Object.entries(FORMATS).map(([k, v]) => <MenuItem key={k} value={k}>{t(v.labelKey)}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControlLabel control={<Switch checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />} label={t('stock:labels.showPrice')} />
          </Stack>
        </CardContent>
      </Card>

      {items.map((it, i) => (
        <Card key={it.product.id} sx={{ mb: 1, borderRadius: 1.5 }}>
          <CardContent sx={{ py: 1, '&:last-child': { pb: 1 }, display: 'flex', alignItems: 'center', gap: 2 }}>
            {qr[it.product.id] && <img src={qr[it.product.id]} alt="" width={48} height={48} />}
            <Box flex={1} minWidth={0}>
              <Typography fontWeight={700} noWrap>{it.product.name}</Typography>
              <Typography variant="caption" color="text.secondary">{it.product.reference} · {format(parseFloat(it.product.price || 0))}</Typography>
            </Box>
            <TextField size="small" type="number" label={t('stock:labels.copies')} sx={{ width: 90 }} value={it.copies}
              inputProps={{ min: 1, max: 500 }}
              onChange={(e) => setItems((x) => x.map((y, j) => (j === i ? { ...y, copies: Math.min(500, parseInt(e.target.value, 10) || 1) } : y)))} />
            <IconButton onClick={() => setItems((x) => x.filter((_, j) => j !== i))} aria-label={t('stock:labels.remove')}><Delete /></IconButton>
          </CardContent>
        </Card>
      ))}

      <Button variant="contained" size="large" startIcon={<LocalPrintshop />} disabled={!labels.length} onClick={print} sx={{ mt: 1 }}>
        {labels.length ? t('stock:labels.printCount', { count: labels.length }) : t('stock:labels.print')}
      </Button>
    </Box>
  );
}
