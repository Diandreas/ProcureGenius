# Recettes de composants (React + MUI)

Code adapté des composants réels de Procura Santé (`NavIcon.jsx`, `common/PageHeader.jsx`, `healthcare/HealthUI.jsx`, `pages/Dashboard.jsx`, `utils/currency.js`, `utils/chartFormat.js`) et de Procura (`NeumorphicList.jsx`, `MobileActionBar.jsx`). Les chemins d'images (`/icon/...`, `/mascote/...`) sont à adapter.

Imports supposés dans les extraits qui ne les répètent pas :

```jsx
import { useSearchParams } from 'react-router-dom';
import { alpha, useTheme } from '@mui/material/styles';
import { Box, Button, Card, CardContent, Chip, Paper, Tab, Tabs, Typography } from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import NavIcon from './NavIcon';
```

## 1. NavIcon : icône illustrée avec repli au trait

```jsx
import { Box, useTheme } from '@mui/material';

export default function NavIcon({ src, size = 20, fallback: Fallback, sx = {} }) {
  const isDark = useTheme().palette.mode === 'dark';
  if (!src) return Fallback ? <Fallback sx={{ fontSize: size, ...sx }} /> : null;
  const img = (
    <Box component="img" src={src} alt="" aria-hidden="true" draggable={false}
      sx={{ width: size, height: size, display: 'block', objectFit: 'contain', flexShrink: 0, ...(isDark ? {} : sx) }} />
  );
  if (!isDark) return img;
  // En sombre, le contour foncé disparaît : on pose l'icône sur une pastille claire
  return (
    <Box component="span" sx={{ width: size + 4, height: size + 4, m: '-2px', borderRadius: '6px', bgcolor: '#eef4ff',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...sx }}>{img}</Box>
  );
}
```

## 2. Configuration de navigation unique et icône de module

```js
// layouts/navConfig.js
export const NAV_GROUPS = [
  { id: 'home', label: null, items: [
    { text: 'Tableau de bord', path: '/dashboard', iconSrc: '/icon/dashboard.png', isCore: true, exact: true },
  ] },
  { id: 'ventes', label: 'Ventes', items: [
    { text: 'Factures', short: 'Factures', path: '/invoices', iconSrc: '/icon/bill.png', moduleId: 'invoices',
      children: [{ text: 'Avoirs', path: '/invoices/credit-notes' }] },
  ] },
];

// du plus précis au plus général
export const PAGE_TITLES = [
  [/^\/invoices\/new$/, 'Nouvelle facture', 'Ventes'],
  [/^\/invoices/, 'Factures', 'Ventes'],
];

function buildIconIndex() {
  const idx = [];
  NAV_GROUPS.forEach(g => g.items.forEach(item => {
    if (!item.iconSrc) return;
    idx.push([item.path, item.iconSrc]);
    (item.matchPrefixes || []).forEach(p => idx.push([p, item.iconSrc]));
    (item.children || []).forEach(c => idx.push([c.path, item.iconSrc]));
  }));
  return idx.sort((a, b) => b[0].length - a[0].length);   // le plus long préfixe gagne
}
const ICON_INDEX = buildIconIndex();

export function resolveModuleIcon(pathname) {
  const hit = ICON_INDEX.find(([p]) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(`${p}?`));
  return hit ? hit[1] : null;
}
export function resolvePageMeta(pathname, fallbackTitle = 'Mon application') {
  const row = PAGE_TITLES.find(([re]) => re.test(pathname));
  return { title: row ? row[1] : fallbackTitle, section: row ? row[2] : '', iconSrc: resolveModuleIcon(pathname) };
}
```

Visibilité d'une entrée : contrôler dans l'ordre le rôle, la permission, `isCore`, les modules actifs de l'organisation, puis les modules accessibles du profil. Appliquer la **même règle** côté API.

## 3. PageHeader (pages sans en-tête d'application, ou sous-titre de page)

```jsx
import { Box, Typography } from '@mui/material';
import NavIcon from '../NavIcon';

export default function PageHeader({ title, subtitle, overline, actions, iconSrc }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' },
      justifyContent: 'space-between', gap: 1.5, mb: { xs: 2, sm: 2.5 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
        {iconSrc && <NavIcon src={iconSrc} size={28} />}   {/* une icône par titre */}
        <Box sx={{ minWidth: 0 }}>
          {overline && <Typography variant="overline" color="text.secondary">{overline}</Typography>}
          <Typography component="h2" sx={{ fontSize: { xs: '1.125rem', sm: '1.25rem' }, fontWeight: 600 }} noWrap>{title}</Typography>
          {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        </Box>
      </Box>
      {actions && <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>{actions}</Box>}
    </Box>
  );
}
```

## 4. StatCard (KPI plat, valeur en noir)

```jsx
export const StatCard = ({ title, value, icon, iconSrc, subtitle, onClick, active }) => (
  <Card onClick={onClick} aria-pressed={onClick ? !!active : undefined}
    sx={{ height: '100%', cursor: onClick ? 'pointer' : 'default',
      ...(active && { borderColor: 'primary.main', bgcolor: (t) => alpha(t.palette.primary.main, 0.04) }),
      '&:hover': onClick ? { borderColor: 'primary.main' } : {} }}>
    <CardContent>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
        <Typography variant="body2" color="text.secondary" fontWeight={500}>{title}</Typography>
        {iconSrc ? <Box sx={{ my: -0.5, display: 'flex' }}><NavIcon src={iconSrc} size={28} /></Box>
                 : icon && <Box sx={{ color: 'text.disabled', '& .MuiSvgIcon-root': { fontSize: 18 } }}>{icon}</Box>}
      </Box>
      <Typography sx={{ fontSize: { xs: '1.125rem', sm: '1.375rem' }, fontWeight: 600, letterSpacing: '-0.01em',
        fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}>{value}</Typography>
      {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
    </CardContent>
  </Card>
);

// Grille : 2 colonnes sur mobile, 4 sur ordinateur
export const StatStrip = ({ cols = 4, children }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: `repeat(${cols}, minmax(0, 1fr))` }, gap: { xs: 1, sm: 1.5 }, mb: 2.5 }}>
    {children}
  </Box>
);
```

## 5. QuickLink (raccourci vers un module)

```jsx
export const QuickLink = ({ title, description, iconSrc, icon, onClick }) => (
  <Paper onClick={onClick} sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer',
    border: '1px solid', borderColor: 'divider', borderRadius: 1.5, '&:hover': { borderColor: 'primary.main' } }}>
    <Box sx={{ width: 32, height: 32, borderRadius: 1, bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {iconSrc ? <NavIcon src={iconSrc} size={22} /> : icon}
    </Box>
    <Box flex={1} minWidth={0}>
      <Typography variant="subtitle2" fontWeight={600}>{title}</Typography>
      <Typography variant="caption" color="text.secondary">{description}</Typography>
    </Box>
    <ArrowForwardIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
  </Paper>
);
```

## 6. SectionCard et FilterBar

```jsx
export const SectionCard = ({ title, actions, noPadding, children }) => (
  <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden' }}>
    {title && (
      <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: 1, borderColor: 'divider' }}>
        <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{title}</Typography>
        {actions}
      </Box>
    )}
    <Box sx={{ p: noPadding ? 0 : 2 }}>{children}</Box>
  </Paper>
);

export const FilterBar = ({ children }) => (
  <Paper variant="outlined" sx={{ p: 1.25, display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 2, borderRadius: 1.5 }}>
    {children}
  </Paper>
);
```

## 7. Statuts : ton, chip et dictionnaire partagé

```jsx
const TONES = ['neutral', 'primary', 'success', 'warning', 'error'];
export const normalizeTone = (t) => (t === 'info' ? 'primary' : TONES.includes(t) ? t : 'neutral');

export function StatusChip({ label, tone = 'neutral', dot = false }) {
  const theme = useTheme();
  const t = normalizeTone(tone);
  const dark = theme.palette.mode === 'dark';
  const c = t === 'neutral'
    ? { bg: dark ? alpha('#ffffff', 0.08) : theme.palette.grey[100], fg: theme.palette.grey[dark ? 300 : 700], dot: theme.palette.grey[400] }
    : { bg: alpha(theme.palette[t].main, dark ? 0.2 : 0.1), fg: theme.palette[t][dark ? 'light' : 'dark'], dot: theme.palette[t].main };
  const content = dot ? (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
      <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: c.dot, flexShrink: 0 }} />
      {label}
    </Box>
  ) : label;
  return (
    <Chip size="small" label={content}
      sx={{ height: 22, fontSize: '0.72rem', fontWeight: 500, bgcolor: c.bg, color: c.fg, border: 'none', maxWidth: '100%',
        '& .MuiChip-label': { px: 0.9 } }} />
  );
}

// Un seul dictionnaire : même libellé, même couleur pour une étape sur tous les écrans
export const INVOICE_STATUS = {
  draft:     { label: 'Brouillon', tone: 'neutral' },
  sent:      { label: 'Envoyée',   tone: 'primary' },
  paid:      { label: 'Payée',     tone: 'success' },
  overdue:   { label: 'En retard', tone: 'error' },
  cancelled: { label: 'Annulée',   tone: 'neutral' },
};
export const humanize = (s = '') => String(s).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const statusOf = (map, key) => map[key] || { label: humanize(key), tone: 'neutral' };
```

## 8. EmptyState avec mascotte (et erreur)

```jsx
export function EmptyState({ title = 'Aucun élément', description, action, mascot = 'reading', compact = false, sx }) {
  return (
    <Box sx={{ textAlign: 'center', py: compact ? 3 : 5, px: 2, ...sx }}>
      {mascot && <Mascot pose={mascot} size={compact ? 48 : 80} sx={{ display: 'block', mx: 'auto', mb: 1.25 }} />}
      <Typography sx={{ fontWeight: 600, fontSize: '0.875rem' }}>{title}</Typography>
      {description && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{description}</Typography>}
      {action && <Box sx={{ mt: 1.5 }}>{action}</Box>}
    </Box>
  );
}

export const ErrorState = ({ message = 'Le chargement a échoué.', onRetry }) => (
  <Box role="alert">
    <EmptyState mascot="error" title="Un problème est survenu" description={message}
      action={onRetry && <Button variant="outlined" onClick={onRetry}>Réessayer</Button>} />
  </Box>
);

// Mascot : une image par pose, jamais déformée ni animée dans l'interface de travail
const POSES = { happy: '/mascote/happy.png', reading: '/mascote/reading.png', thinking: '/mascote/thinking.png',
  thumbup: '/mascote/thumbup.png', excited: '/mascote/excited.png', error: '/mascote/error.png' };
export const Mascot = ({ pose = 'happy', size = 80, sx }) => (
  <Box component="img" src={POSES[pose]} alt="" aria-hidden="true" sx={{ width: size, height: 'auto', ...sx }} />
);
```

Usage : `<EmptyState title="Aucun vaccin" description="Créez un premier vaccin pour commencer." action={<Button variant="contained">Créer un vaccin</Button>} />`.

## 9. Barre d'actions mobile collante

```jsx
export const MobileActionBar = ({ children }) => (
  <Box sx={{ display: { xs: 'flex', md: 'none' }, position: 'sticky', bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
    zIndex: 5, mt: 1.5, gap: 1, p: 1, borderRadius: 2, bgcolor: 'background.paper',
    boxShadow: '0 6px 24px rgba(15,23,42,0.12), 0 0 0 1px rgba(15,23,42,0.07)', '& > *': { flex: 1, minHeight: 44 } }}>
    {children}
  </Box>
);
```

## 10. Ligne de liste mobile sur 2 lignes

```jsx
export const ListRow = ({ title, meta, amount, status, accent = 'transparent', onClick }) => (
  <Box onClick={onClick} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 60, px: 1.5, py: 1,
    bgcolor: 'background.paper', borderRadius: 1.5, boxShadow: (t) => `0 0 0 1px ${t.palette.divider}`,
    borderLeft: `3px solid ${accent}`, '&:active': { bgcolor: 'action.hover' } }}>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography noWrap sx={{ fontSize: '0.9rem', fontWeight: 600 }}>{title}</Typography>
      <Typography noWrap sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>{meta}</Typography>
    </Box>
    <Box sx={{ textAlign: 'right' }}>
      <Typography sx={{ fontSize: '0.9rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{amount}</Typography>
      {status}
    </Box>
  </Box>
);
```

## 11. Onglets dans l'URL avec phrase d'aide

```jsx
const ONGLETS = [
  { value: 'aujourdhui', label: "À faire aujourd'hui", aide: "Les éléments à traiter aujourd'hui." },
  { value: 'liste', label: 'Liste', aide: 'Tous les éléments, avec recherche et filtres.' },
  { value: 'stats', label: 'Statistiques', aide: 'Les chiffres sur la période de votre choix.' },
];

export function OngletsAvecAide({ children }) {
  const [params, setParams] = useSearchParams();
  const brut = params.get('onglet');
  const onglet = ONGLETS.some((o) => o.value === brut) ? brut : ONGLETS[0].value;
  // L'onglet par défaut n'ajoute aucun paramètre à l'URL
  const changer = (_, v) => setParams(v === ONGLETS[0].value ? {} : { onglet: v }, { replace: true });
  return (
    <>
      <Tabs value={onglet} onChange={changer} variant="scrollable">
        {ONGLETS.map((o) => <Tab key={o.value} value={o.value} label={o.label} />)}
      </Tabs>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
        {ONGLETS.find((o) => o.value === onglet).aide}
      </Typography>
      {children(onglet)}
    </>
  );
}
```

## 12. Formateurs (montants, dates, graphiques, noms)

```js
// utils/currency.js
export const ZERO_DECIMAL_CURRENCIES = ['XAF', 'XOF', 'JPY', 'KRW', 'GNF', 'RWF'];
const NBSP = '\u00A0';
const SYMBOLS = { XAF: ['FCFA', 'after'], XOF: ['FCFA', 'after'], EUR: ['€', 'after'], USD: ['$', 'before'] };

export const formatNumber = (value, decimals = 0, { minDecimals } = {}) => {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || Number.isNaN(n)) return '-';
  return n.toLocaleString('fr-FR', { minimumFractionDigits: minDecimals ?? decimals, maximumFractionDigits: decimals })
    .replace(/\u202F/g, NBSP);   // l'espace fine fr-FR est presque invisible avec Inter
};
export const formatCurrency = (amount, code = 'XAF', decimals = 2) => {
  if (amount === null || amount === undefined || amount === '') return '-';
  const [symbol, position] = SYMBOLS[code] || [code, 'after'];
  const digits = ZERO_DECIMAL_CURRENCIES.includes(code) ? 0 : decimals;
  const s = formatNumber(amount, digits);
  return position === 'after' ? `${s}${NBSP}${symbol}` : `${symbol}${NBSP}${s}`;
};   // « 1 500 FCFA », « 1 234,56 € »
export const formatCurrencyCompact = (amount, code = 'XAF') => {
  const n = Number(amount);
  if (amount === null || amount === undefined || amount === '' || Number.isNaN(n)) return '-';
  const [symbol] = SYMBOLS[code] || [code];
  if (Math.abs(n) >= 1e6) return `${formatNumber(n / 1e6, 1)}${NBSP}M${NBSP}${symbol}`;
  if (Math.abs(n) >= 1e3) return `${formatNumber(n / 1e3, 1)}${NBSP}k${NBSP}${symbol}`;
  return formatCurrency(n, code);
};   // « 1,5 k FCFA », « 2,3 M FCFA »

// utils/chartFormat.js
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const formatAxisDate = (v) => {
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); if (m) return `${m[3]}/${m[2]}`;              // « 14/11 »
  m = /^(\d{4})-(\d{2})$/.exec(v); if (m) return `${MOIS[+m[2] - 1]} ${m[1].slice(2)}`;     // « nov. 26 »
  return v;
};
export const formatTooltipDate = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; };

// utils/formatters.js
const pad = (n) => String(n).padStart(2, '0');
export const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // pas toISOString (UTC)
export const formatBirthDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '-'; };
export const formatPersonName = (first = '', last = '') => [first.trim(), last.trim().toUpperCase()].filter(Boolean).join(' ');
// Numéro à 9 chiffres groupé 3-2-2-2 (adapter au pays) ; sinon rendu tel quel
export const formatPhone = (p = '') => {
  const d = String(p).replace(/\D/g, '');
  return /^\d{9}$/.test(d) ? d.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4') : p;
};   // « 690 00 00 00 »
export const formatMinutes = (min) => {
  if (min === null || min === undefined || Number.isNaN(Number(min))) return '-';
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${pad(m % 60)}`;
  return `${Math.floor(m / 1440)} j`;
};   // « 45 min », « 1 h 05 »
```

La table `SYMBOLS` est un résumé : Procura Santé tient deux tables (`CURRENCY_SYMBOLS`, `CURRENCY_POSITION`) dans `utils/currency.js`. **(reco)** Lire la devise dans la configuration de l'organisation plutôt que de la coder en dur.

## 13. Carte de confirmation (avant une action de l'IA ou une action lourde)

```jsx
<Box sx={{ mt: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper', overflow: 'hidden', maxWidth: 560 }}>
  {/* En-tête : icône 18 primary + « Facture à confirmer » (0.875rem, 700) + Chip d'état (h 22) */}
  {/* Corps px 1.5, py 1.25, 0.8125rem : lignes libellé (min 84–112 px, gris) | valeur (500) */}
  {/* Tableau : Désignation | Qté | PU HT | Total HT ; th 0.7rem/600 ; tabular-nums */}
  {/* Totaux à droite (maxWidth 260) : Total HT, TVA, Total TTC en 700 */}
  {/* Avertissement si une donnée manque ; encart action.hover « Sera aussi créé : … » */}
  {/* Boutons size small, minHeight 34 : [Créer contained] [Modifier… outlined] [Annuler text, en dernier] */}
</Box>
```
