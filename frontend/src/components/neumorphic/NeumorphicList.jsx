import React from 'react';
import { Box, Grid, Typography, IconButton, useMediaQuery } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { Search, Close } from '@mui/icons-material';
import { motion } from 'framer-motion';

// ─── Ombres partagées : ombre légère + filet (design épuré) ───────────────────
const shadowRaised = (th) => th.palette.mode === 'light'
  ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
  : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)';
const shadowRaisedSm = (th) => th.palette.mode === 'light'
  ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
  : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)';
const shadowHover = (th) => th.palette.mode === 'light'
  ? '0 8px 24px rgba(15,23,42,0.08), 0 0 0 1px rgba(15,23,42,0.06)'
  : '0 8px 24px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06)';
const shadowInset = (th) => th.palette.mode === 'light'
  ? 'inset 0 0 0 1px rgba(15,23,42,0.08)'
  : 'inset 0 0 0 1px rgba(255,255,255,0.08)';

/**
 * Rangée de tuiles KPI cliquables (filtres rapides).
 * kpis: [{ key, label, value, sub, color }] — key '' = tuile "total".
 * Mobile : le total tient sur une ligne fine, les statuts sur une seule rangée.
 */
export function NeumorphicKpis({ kpis, activeKey, onSelect }) {
  return (
    <Grid container spacing={{ xs: 0.75, sm: 1.25 }} sx={{ mb: { xs: 1, sm: 1.5 } }}>
      {kpis.map((kpi) => {
        const isTotal = kpi.key === '';
        const active = activeKey === kpi.key && !isTotal;
        return (
          <Grid item xs={isTotal ? 12 : 3} sm={4} md={isTotal ? 4 : 2} key={kpi.label}>
            <Box
              role={isTotal ? undefined : 'button'}
              aria-pressed={isTotal ? undefined : active}
              onClick={() => !isTotal && onSelect?.(kpi.key)}
              sx={{
                cursor: isTotal ? 'default' : 'pointer',
                px: { xs: isTotal ? 1.5 : 0.5, sm: 1.5 },
                py: { xs: isTotal ? 0.9 : 0.75, sm: 1.1 },
                minHeight: { xs: isTotal ? 0 : 48, sm: 0 },
                borderRadius: { xs: 2, sm: 2.5 },
                height: '100%',
                display: { xs: isTotal ? 'flex' : 'block', sm: 'block' },
                alignItems: 'center',
                justifyContent: 'space-between',
                textAlign: { xs: isTotal ? 'left' : 'center', sm: 'left' },
                bgcolor: (th) => active ? alpha(kpi.color, th.palette.mode === 'light' ? 0.08 : 0.18) : th.palette.background.paper,
                transition: 'box-shadow 0.2s, background-color 0.2s',
                boxShadow: (th) => active ? `inset 0 0 0 1.5px ${alpha(kpi.color, 0.6)}` : shadowRaisedSm(th),
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: { xs: isTotal ? 'flex-start' : 'center', sm: 'flex-start' }, gap: 0.6, mb: { xs: isTotal ? 0 : 0.35, sm: 0.5 }, minWidth: 0 }}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: kpi.color, flexShrink: 0 }} />
                <Typography sx={{ fontSize: { xs: '0.62rem', sm: '0.68rem' }, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {kpi.label}
                </Typography>
                {isTotal && kpi.sub && (
                  <Typography component="span" sx={{ display: { xs: 'inline', sm: 'none' }, fontSize: '0.68rem', color: 'text.disabled', whiteSpace: 'nowrap' }}>· {kpi.sub}</Typography>
                )}
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, justifyContent: { xs: isTotal ? 'flex-end' : 'center', sm: 'flex-start' }, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: { xs: isTotal ? '1rem' : '0.98rem', sm: '1.25rem' }, lineHeight: 1.1, color: 'text.primary', letterSpacing: '-0.01em', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {kpi.value}
                </Typography>
                {kpi.sub && (
                  <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: '0.68rem', color: 'text.disabled', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{kpi.sub}</Typography>
                )}
              </Box>
            </Box>
          </Grid>
        );
      })}
    </Grid>
  );
}

/** Barre de recherche (pilule). `right` = contenu optionnel à droite (filtres). */
export function NeumorphicSearch({ value, onChange, placeholder = 'Rechercher…', right = null }) {
  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: { xs: 1, sm: 1.5 }, flexWrap: 'wrap' }}>
      <Box sx={{
        flex: 1, minWidth: 180, display: 'flex', alignItems: 'center', gap: 1,
        px: 1.5, minHeight: 44, borderRadius: 999, bgcolor: 'background.paper',
        boxShadow: (th) => shadowInset(th),
        '&:focus-within': { boxShadow: (th) => `inset 0 0 0 1.5px ${th.palette.primary.main}` },
      }}>
        <Search sx={{ fontSize: 20, color: 'text.disabled' }} />
        <Box
          component="input"
          type="search"
          enterKeyHint="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          sx={{
            flex: 1, minWidth: 0, border: 'none', outline: 'none', bgcolor: 'transparent',
            // 16px sur mobile : pas de zoom automatique d'iOS
            fontSize: { xs: '16px', sm: '0.9rem' }, color: 'text.primary', fontFamily: 'inherit',
            '&::placeholder': { color: 'text.disabled' },
            '&::-webkit-search-cancel-button': { display: 'none' },
          }}
        />
        {value && (
          <IconButton size="small" aria-label="Effacer" onClick={() => onChange('')} sx={{ p: 0.5 }}>
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Box>
      {right}
    </Box>
  );
}

/** Props communes des grilles de liste : une colonne de lignes sur téléphone. */
export const listGridProps = { container: true, spacing: { xs: 0.75, sm: 1.5 } };
export const listItemProps = { item: true, xs: 12, sm: 6, md: 4, lg: 3 };

const StatusPill = ({ status, showLabel }) => (
  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: showLabel ? 0.75 : 0.5, py: 0.25, borderRadius: 999, bgcolor: alpha(status.color, 0.12), flexShrink: 0 }}>
    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: status.color }} />
    {showLabel && (
      <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: status.color, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
        {status.label}
      </Typography>
    )}
  </Box>
);

/**
 * Carte d'entité générique.
 * Téléphone : ligne compacte de deux lignes de texte (≈ 60 px, recommandations
 * Material/SINTEF) ; tablette et ordinateur : carte de grille.
 * Props: accentColor, code, status:{label,color}, title, subtitle, amount,
 *        footer, actions (node), badge, onClick, index
 */
export function NeumorphicCard({ accentColor = '#94a3b8', code, status, title, subtitle, amount, footer, actions, badge, onClick, index = 0 }) {
  const theme = useTheme();
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  const motionProps = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: 0.2, delay: Math.min(index * 0.02, 0.2) },
    style: { height: '100%' },
  };

  if (isPhone) {
    const meta = [code, subtitle].filter((v) => v != null && v !== '');
    return (
      <motion.div {...motionProps}>
        <Box
          onClick={onClick}
          sx={{
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 1.25,
            minHeight: 60, pl: 1.5, pr: 1.25, py: 0.9,
            borderRadius: 2, bgcolor: 'background.paper', position: 'relative', overflow: 'hidden',
            boxShadow: (th) => shadowRaised(th),
            '&:active': { bgcolor: (th) => alpha(th.palette.primary.main, 0.05) },
          }}
        >
          <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 3, bgcolor: accentColor }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', color: 'text.primary', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {title}
              </Typography>
              {badge && <Box sx={{ flexShrink: 0, display: 'flex' }}>{badge}</Box>}
            </Box>
            <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 0.25, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {meta.length ? meta.join(' · ') : footer}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.4 }}>
            {amount != null && (
              <Typography sx={{ fontWeight: 700, fontSize: '0.9rem', color: 'text.primary', lineHeight: 1.2, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                {amount}
              </Typography>
            )}
            {status && <StatusPill status={status} showLabel />}
          </Box>
        </Box>
      </motion.div>
    );
  }

  return (
    <motion.div {...motionProps}>
      <Box
        onClick={onClick}
        sx={{
          cursor: 'pointer', height: '100%', display: 'flex', flexDirection: 'column',
          p: 1.5, borderRadius: 2.5,
          bgcolor: 'background.paper', position: 'relative', overflow: 'hidden',
          transition: 'box-shadow 0.2s ease',
          boxShadow: (th) => shadowRaised(th),
          '&:hover': { boxShadow: (th) => shadowHover(th), '& .neu-actions': { opacity: 1 } },
        }}
      >
        <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, bgcolor: accentColor, opacity: 0.9 }} />

        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75, mt: 0.25, gap: 1 }}>
          {code != null && (
            <Typography sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.74rem', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {code}
            </Typography>
          )}
          {badge && <Box sx={{ ml: code != null ? 0 : 'auto', flexShrink: 0 }}>{badge}</Box>}
          {status && <Box sx={{ ml: 'auto', display: 'flex' }}><StatusPill status={status} showLabel /></Box>}
        </Box>

        <Box sx={{ flex: 1, minWidth: 0, mb: 0.75 }}>
          <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', color: 'text.primary', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography sx={{ fontSize: '0.74rem', color: 'text.secondary', mt: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {subtitle}
            </Typography>
          )}
        </Box>

        {amount != null && (
          <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', color: 'text.primary', lineHeight: 1.1, mb: 0.75, letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums' }}>
            {amount}
          </Typography>
        )}

        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 'auto', pt: 0.75, minHeight: 30, borderTop: (th) => `1px solid ${th.palette.divider}` }}>
          <Typography sx={{ fontSize: '0.7rem', color: 'text.disabled', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {footer}
          </Typography>
          {actions && (
            <Box className="neu-actions" sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.5, opacity: 0, transition: 'opacity 0.2s' }}>
              {actions}
            </Box>
          )}
        </Box>
      </Box>
    </motion.div>
  );
}

/**
 * Panneau neumorphique générique (pour les pages de détail) — conteneur surélevé,
 * coins arrondis, ombre douce. `accent` ajoute une fine barre de couleur en haut.
 */
export function NeumorphicPanel({ children, accent, sx = {}, ...props }) {
  return (
    <Box
      {...props}
      sx={{
        position: 'relative', borderRadius: 2.5, bgcolor: 'background.paper',
        p: { xs: 1.5, sm: 2 }, overflow: 'hidden',
        boxShadow: (th) => shadowRaised(th),
        ...sx,
      }}
    >
      {accent && <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, bgcolor: accent, opacity: 0.9 }} />}
      {children}
    </Box>
  );
}

export const neuShadows = { shadowRaised, shadowRaisedSm, shadowHover, shadowInset };
