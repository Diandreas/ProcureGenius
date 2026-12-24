# Thème MUI prêt à coller

Ce thème reprend les valeurs réelles de Procura Santé (`frontend/src/App.jsx`, `getDesignTokens`), complétées par deux ajouts de Procura (`frontend/src/index.css`) : la zone tactile élargie et l'anneau `focus-visible`. Remplacez `PRIMARY` (clair et sombre) par le bleu de votre marque si vous en avez un.

## 1. `createTheme` (MUI v5)

```js
import { createTheme, alpha } from '@mui/material/styles';

const SLATE = { 50:'#f8fafc', 100:'#f1f5f9', 200:'#e2e8f0', 300:'#cbd5e1', 400:'#94a3b8',
  500:'#64748b', 600:'#475569', 700:'#334155', 800:'#1e293b', 900:'#0f172a' };

const PRIMARY = { main:'#2563eb', light:'#3b82f6', dark:'#1d4ed8', contrastText:'#fff' };
const PRIMARY_DARK_MODE = { main:'#3b82f6', light:'#60a5fa', dark:'#2563eb', contrastText:'#fff' };

export function getDesignTokens(mode = 'light') {
  const dark = mode === 'dark';
  const border = dark ? 'rgba(255,255,255,0.08)' : SLATE[200];
  const borderStrong = dark ? 'rgba(255,255,255,0.16)' : SLATE[300];
  const primary = dark ? PRIMARY_DARK_MODE : PRIMARY;
  const hover = dark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)';
  const primaryTint = dark ? 'rgba(59,130,246,0.16)' : 'rgba(37,99,235,0.08)';
  const outline = `0 0 0 1px ${border}`;          // surfaces posées : un simple filet
  const floating = dark                            // menus, popovers, dialogues
    ? '0 8px 24px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08)'
    : '0 8px 24px rgba(15,23,42,0.10), 0 0 0 1px rgba(15,23,42,0.06)';

  return {
    palette: {
      mode,
      primary,
      secondary: { main: dark ? SLATE[400] : SLATE[500] },
      error:   dark ? { main:'#f87171', light:'#fca5a5', dark:'#ef4444' } : { main:'#dc2626', light:'#ef4444', dark:'#b91c1c' },
      warning: dark ? { main:'#fbbf24', light:'#fcd34d', dark:'#f59e0b' } : { main:'#d97706', light:'#f59e0b', dark:'#b45309' },
      success: dark ? { main:'#4ade80', light:'#86efac', dark:'#22c55e' } : { main:'#16a34a', light:'#22c55e', dark:'#15803d' },
      info:    dark ? { main:'#60a5fa', light:'#93c5fd', dark:'#3b82f6' } : PRIMARY,   // info = un bleu
      grey: SLATE,
      background: {
        default: dark ? '#0b1220' : SLATE[50],
        paper:   dark ? '#111827' : '#ffffff',
        subtle:  dark ? '#162032' : SLATE[100],
      },
      text: dark
        ? { primary: SLATE[100], secondary: SLATE[400], disabled: SLATE[500] }
        : { primary: SLATE[900], secondary: SLATE[500], disabled: SLATE[400] },
      divider: border,
      borderStrong,
      primaryTint,
      action: { hover, selected: primaryTint, selectedOpacity: dark ? 0.16 : 0.08 },
    },
    shape: { borderRadius: 4 },               // sx borderRadius 1 = 4px, 1.5 = 6px, 2 = 8px
    spacing: 8,
    typography: {
      fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", sans-serif',
      fontSize: 14,
      fontWeightBold: 600,
      h1: { fontSize:'1.75rem', fontWeight:600, letterSpacing:'-0.02em' },
      h2: { fontSize:'1.5rem', fontWeight:600 },
      h3: { fontSize:'1.25rem', fontWeight:600 },
      h4: { fontSize:'1.125rem', fontWeight:600 },
      h5: { fontSize:'1rem', fontWeight:600 },
      h6: { fontSize:'0.9375rem', fontWeight:600 },
      body1: { fontSize:'0.875rem' },
      body2: { fontSize:'0.8125rem' },
      button: { fontSize:'0.8125rem', fontWeight:500, textTransform:'none' },
      caption: { fontSize:'0.75rem' },
      overline: { fontSize:'0.6875rem', fontWeight:600, letterSpacing:'0.06em' },
    },
    // élévations 1 à 3 = filet ; au-delà = ombre flottante (menus, popovers)
    shadows: ['none', outline, outline, outline, ...Array(21).fill(floating)],
    components: {
      MuiCssBaseline: { styleOverrides: {
        '*::-webkit-scrollbar': { width: 8, height: 8 },
        '*::-webkit-scrollbar-thumb': { background: dark ? SLATE[600] : SLATE[300], borderRadius: 4 },
        '*:focus-visible': { outline: `2px solid ${primary.main}`, outlineOffset: 2 },   // Procura
        // zone tactile d'environ 44px sans changer l'aspect (Procura)
        '@media (pointer: coarse)': {
          '.MuiIconButton-root::after, .MuiButton-sizeSmall::after, .MuiToggleButton-sizeSmall::after':
            { content:'""', position:'absolute', inset:-8 },
          '.MuiButton-sizeSmall::after': { inset:'-8px -4px' },
        },
      } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { textTransform:'none', fontWeight:500, borderRadius:4, padding:'5px 12px', minHeight:32,
            transition:'background-color .15s, border-color .15s, color .15s' },
          sizeSmall: { padding:'3px 10px', minHeight:28, fontSize:'0.75rem' },
          sizeLarge: { padding:'8px 18px', minHeight:40 },
          outlined: { borderColor: borderStrong },
          outlinedPrimary: { borderColor: dark ? 'rgba(59,130,246,0.5)' : 'rgba(37,99,235,0.4)' },
          contained: { boxShadow:'none', '&:hover': { boxShadow:'none' } },
        },
      },
      MuiIconButton: { styleOverrides: { root: { borderRadius: 4 } } },
      MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage:'none' }, rounded: { borderRadius: 6 } } },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { borderRadius:6, border:`1px solid ${border}`, boxShadow:'none' } },
      },
      MuiCardContent: { styleOverrides: { root: { padding:'14px 16px', '&:last-child': { paddingBottom:14 },
        '@media (max-width:599.95px)': { padding:12, '&:last-child': { paddingBottom:12 } } } } },
      MuiCardHeader: { styleOverrides: { root: { padding:'12px 16px' }, title: { fontSize:'0.9375rem', fontWeight:600 } } },
      MuiTextField:    { defaultProps: { size:'small' } },
      MuiFormControl:  { defaultProps: { size:'small' } },
      MuiSelect:       { defaultProps: { size:'small' } },
      MuiAutocomplete: { defaultProps: { size:'small' } },
      MuiOutlinedInput: { styleOverrides: {
        root: { borderRadius:4, backgroundColor: dark ? '#111827' : '#ffffff',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: borderStrong },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: primary.main, borderWidth: 1 },
          '&.Mui-focused': { boxShadow: `0 0 0 3px ${dark ? 'rgba(59,130,246,0.2)' : 'rgba(37,99,235,0.12)'}` },
          '&.Mui-error.Mui-focused': { boxShadow:'none' } },
      } },
      MuiInputBase: { styleOverrides: { input: { '@media (max-width:599.95px)': { fontSize: 16 } } } }, // pas de zoom iOS
      MuiTableCell: { styleOverrides: {
        root: { padding:'8px 12px', fontSize:'0.8125rem', borderBottom:`1px solid ${dark ? 'rgba(255,255,255,0.06)' : SLATE[100]}` },
        sizeSmall: { padding:'6px 10px' },
        head: { fontWeight:600, fontSize:'0.75rem', color: dark ? SLATE[400] : SLATE[600],
          backgroundColor: dark ? '#0b1220' : SLATE[50], borderBottom:`1px solid ${border}`, whiteSpace:'nowrap' },
      } },
      MuiTableRow: { styleOverrides: { root: { '&.MuiTableRow-hover:hover': { backgroundColor: hover } } } },
      MuiChip: { styleOverrides: { root: { height:24, fontSize:'0.75rem', borderRadius:4, fontWeight:500 },
        sizeSmall: { height:20, fontSize:'0.7rem' } } },
      MuiMenu: { styleOverrides: { paper: { borderRadius:6, boxShadow: floating } } },
      MuiPopover: { styleOverrides: { paper: { borderRadius:6, boxShadow: floating } } },
      MuiMenuItem: { styleOverrides: { root: { fontSize:'0.8125rem', minHeight:34 } } },
      MuiTabs: { styleOverrides: { root: { minHeight:40 }, indicator: { height:2 } } },
      MuiTab: { styleOverrides: { root: { minHeight:40, textTransform:'none', fontSize:'0.8125rem', fontWeight:500,
        '&.Mui-selected': { fontWeight:600 } } } },
      MuiListItemButton: { styleOverrides: { root: { borderRadius:4 } } },   // pas de translateX au survol
      MuiDialog: { styleOverrides: { paper: { borderRadius:8, boxShadow: floating } } },
      // Variante Procura, plus marquée : '0 20px 60px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.08)'
      MuiDialogTitle: { styleOverrides: { root: { fontSize:'1rem', fontWeight:600, padding:'14px 20px' } } },
      MuiDialogActions: { styleOverrides: { root: { padding:'10px 20px 14px' } } },
      MuiAlert: { styleOverrides: { root: { borderRadius:6 } } },
      MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: dark ? SLATE[100] : SLATE[800], color: dark ? SLATE[800] : SLATE[50],
        fontSize:'0.75rem', fontWeight:500, padding:'4px 8px', borderRadius:4 } } },
      MuiLinearProgress: { styleOverrides: { root: { height:4, borderRadius:2 } } },
      MuiAccordion: { defaultProps: { elevation:0, disableGutters:true },
        styleOverrides: { root: { border:`1px solid ${border}`, '&:before': { display:'none' } } } },
      MuiAppBar: { defaultProps: { elevation:0 }, styleOverrides: { root: { backgroundImage:'none' } } },
      MuiDrawer: { styleOverrides: { paper: { backgroundImage:'none' } } },
    },
  };
}

export const makeTheme = (mode) => createTheme(getDesignTokens(mode));
```

Mode sombre : enregistrer le choix dans `localStorage` ; sans choix, suivre `prefers-color-scheme`, y compris quand il change (comme Procura).

Constantes de mise en page : `SIDEBAR_WIDTH = 248` (240 dans Procura), `HEADER_HEIGHT = 56`, `CONTENT_MAX_WIDTH = 1400`, `BOTTOM_NAV_HEIGHT = 56`, padding du contenu `px: { xs: 1.5, sm: 2.5, md: 3 }`. Variantes Procura : barre latérale repliable à 76 px, en-tête de 48 px sur mobile.

Snackbars (notistack) : `maxSnack={3}`, `anchorOrigin={{ vertical:'bottom', horizontal:'right' }}`, `autoHideDuration={3000}`.

Dates : `<LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="fr" localeText={frFR...}>` autour de l'application.

## 2. Variables CSS (applications sans MUI)

```css
:root {
  --font: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --fs-base: 14px; --fs-sm: 13px; --fs-xs: 12px; --fs-min: 11px;
  --fw-medium: 500; --fw-strong: 600;

  --primary: #2563eb; --primary-light: #3b82f6; --primary-dark: #1d4ed8;
  --primary-tint: rgba(37,99,235,.08);
  --success: #16a34a; --warning: #d97706; --error: #dc2626;

  --bg: #f8fafc; --surface: #ffffff; --subtle: #f1f5f9;
  --text: #0f172a; --text-2: #64748b; --text-3: #94a3b8;
  --border: #e2e8f0; --border-strong: #cbd5e1;
  --hover: rgba(15,23,42,.04);

  --r-control: 4px; --r-card: 6px; --r-dialog: 8px;
  --shadow-outline: 0 0 0 1px var(--border);
  --shadow-float: 0 8px 24px rgba(15,23,42,.10), 0 0 0 1px rgba(15,23,42,.06);
  --shadow-dialog: 0 20px 60px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.08);
  --focus-ring: 0 0 0 3px rgba(37,99,235,.12);

  --h-btn: 32px; --h-btn-sm: 28px; --h-btn-lg: 40px; --h-chip: 24px;
  --h-header: 56px; --w-sidebar: 248px; --content-max: 1400px;
  --cell-pad: 8px 12px; --card-pad: 14px 16px;
}
[data-theme="dark"] {
  --primary: #3b82f6; --primary-tint: rgba(59,130,246,.16);
  --bg: #0b1220; --surface: #111827; --subtle: #162032;
  --text: #f1f5f9; --text-2: #94a3b8; --text-3: #64748b;
  --border: rgba(255,255,255,.08); --border-strong: rgba(255,255,255,.16);
  --hover: rgba(255,255,255,.05);
  --success: #4ade80; --warning: #fbbf24; --error: #f87171;
  --shadow-float: 0 8px 24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.08);
  --focus-ring: 0 0 0 3px rgba(59,130,246,.2);
}
body { font: 400 var(--fs-base)/1.5 var(--font); background: var(--bg); color: var(--text); }
.num { font-variant-numeric: tabular-nums; }
:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
@media (max-width: 599.98px) { input, select, textarea { font-size: 16px; } }
```

## 3. Tailwind (`tailwind.config.js`)

Le gris est déjà `slate`. Il suffit de fixer l'accent, les rayons et les ombres.

```js
module.exports = {
  darkMode: 'class',
  theme: { extend: {
    fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    fontSize: { base: ['0.875rem', '1.5'], sm: ['0.8125rem', '1.45'], xs: ['0.75rem', '1.4'], '2xs': ['0.6875rem', '1.3'] },
    colors: { primary: { DEFAULT:'#2563eb', light:'#3b82f6', dark:'#1d4ed8' } },
    borderRadius: { control: '4px', card: '6px', dialog: '8px' },
    boxShadow: {
      outline: '0 0 0 1px #e2e8f0',
      float: '0 8px 24px rgba(15,23,42,.10), 0 0 0 1px rgba(15,23,42,.06)',
      dialog: '0 20px 60px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.08)',
      focus: '0 0 0 3px rgba(37,99,235,.12)',
    },
  } },
};
```

Classes types : bouton `h-8 px-3 rounded-control text-sm font-medium bg-primary text-white` ; carte `bg-white rounded-card border border-slate-200 p-3 sm:px-4 sm:py-3.5` ; cellule `px-3 py-2 text-sm border-b border-slate-100` ; en-tête de tableau `text-xs font-semibold text-slate-600 bg-slate-50`.
