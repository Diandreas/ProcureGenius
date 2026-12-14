import React from 'react';
import { Box, Chip, Paper, Typography, alpha, useTheme } from '@mui/material';
import Mascot from '../Mascot';

/**
 * Petits composants partagés par les pages santé (design sobre et compact).
 *
 * - StatusChip : pastille de statut teintée, couleurs cohérentes partout.
 * - StatTile / StatStrip : indicateurs compacts (pas de cercle coloré, pas de dégradé).
 * - SectionCard : carte bordée 1px avec en-tête optionnel.
 * - FilterBar : barre de filtres sur une ligne, qui passe à la ligne sur mobile.
 * - EmptyState : message vide, avec la mascotte Procura.
 */

// Tons autorisés : neutral, primary, info, success, warning, error.
// « secondary » et « default » (anciennes couleurs MUI) sont ramenés à neutral.
export const normalizeTone = (tone) => {
  if (!tone || tone === 'default' || tone === 'secondary' || tone === 'neutral') return 'neutral';
  if (tone === 'info') return 'primary';
  return ['primary', 'success', 'warning', 'error'].includes(tone) ? tone : 'neutral';
};

const useToneColors = (tone) => {
  const theme = useTheme();
  const t = normalizeTone(tone);
  const dark = theme.palette.mode === 'dark';
  if (t === 'neutral') {
    return {
      bg: dark ? alpha('#ffffff', 0.08) : theme.palette.grey[100],
      fg: dark ? theme.palette.grey[300] : theme.palette.grey[700],
      dot: theme.palette.grey[400],
    };
  }
  const main = theme.palette[t].main;
  return {
    bg: alpha(main, dark ? 0.2 : 0.1),
    fg: dark ? theme.palette[t].light : theme.palette[t].dark,
    dot: main,
  };
};

export function StatusChip({ label, tone = 'neutral', dot = false, sx, ...rest }) {
  const c = useToneColors(tone);
  return (
    <Chip
      size="small"
      label={
        dot ? (
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
            <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: c.dot, flexShrink: 0 }} />
            {label}
          </Box>
        ) : label
      }
      sx={{
        bgcolor: c.bg,
        color: c.fg,
        border: 'none',
        fontWeight: 500,
        height: 22,
        fontSize: '0.72rem',
        maxWidth: '100%',
        '& .MuiChip-label': { px: 0.9 },
        ...sx,
      }}
      {...rest}
    />
  );
}

/** Indicateur compact. `onClick` + `active` le rendent utilisable comme filtre. */
export function StatTile({ label, value, hint, tone, icon, active = false, onClick, sx }) {
  const theme = useTheme();
  const c = useToneColors(tone);
  const clickable = Boolean(onClick);
  return (
    <Paper
      variant="outlined"
      onClick={onClick}
      sx={{
        p: { xs: 1.25, sm: 1.5 },
        borderRadius: 1.5,
        height: '100%',
        cursor: clickable ? 'pointer' : 'default',
        borderColor: active ? 'primary.main' : 'divider',
        bgcolor: active ? alpha(theme.palette.primary.main, 0.04) : 'background.paper',
        transition: 'border-color .15s ease, background-color .15s ease',
        ...(clickable && { '&:hover': { borderColor: active ? 'primary.main' : 'grey.400' } }),
        minWidth: 0,
        ...sx,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.5, minWidth: 0 }}>
        {tone && normalizeTone(tone) !== 'neutral' && !icon && (
          <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: c.dot, flexShrink: 0 }} />
        )}
        {icon && <Box sx={{ display: 'flex', color: 'text.secondary', '& svg': { fontSize: 16 } }}>{icon}</Box>}
        <Typography variant="caption" color="text.secondary" noWrap sx={{ fontWeight: 500 }}>
          {label}
        </Typography>
      </Box>
      <Typography sx={{ fontSize: { xs: '1.125rem', sm: '1.375rem' }, fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.01em' }}>
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }} noWrap>
          {hint}
        </Typography>
      )}
    </Paper>
  );
}

/** Rangée d'indicateurs : 2 colonnes sur mobile, `cols` sur desktop. */
export function StatStrip({ children, cols = 4, sx }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: `repeat(${cols}, minmax(0, 1fr))` },
        gap: { xs: 1, sm: 1.5 },
        mb: 2.5,
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

export function SectionCard({ title, subtitle, actions, children, noPadding = false, sx, contentSx }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: 'hidden', ...sx }}>
      {(title || actions) && (
        <Box
          sx={{
            px: 2,
            py: 1.25,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            flexWrap: 'wrap',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            {title && <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>{title}</Typography>}
            {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
          </Box>
          {actions && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</Box>}
        </Box>
      )}
      <Box sx={{ p: noPadding ? 0 : 2, ...contentSx }}>{children}</Box>
    </Paper>
  );
}

export function FilterBar({ children, sx }) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1.25,
        mb: 2,
        borderRadius: 1.5,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1,
        '& > *': { minWidth: 0 },
        ...sx,
      }}
    >
      {children}
    </Paper>
  );
}

/**
 * État vide des modules de santé, avec la mascotte Procura.
 * mascot : 'reading' (défaut, liste vide), 'thinking' (chargement / recherche),
 *          'thumbup' (tout est traité), false pour la masquer.
 * compact : mascotte 48 px pour les petites cartes (ex. salle d'attente).
 */
export function EmptyState({ title = 'Aucun élément', description, action, mascot = 'reading', compact = false, sx }) {
  return (
    <Box sx={{ textAlign: 'center', py: compact ? 3 : 5, px: 2, ...sx }}>
      {mascot && (
        <Mascot pose={mascot} size={compact ? 48 : 80} sx={{ display: 'block', mx: 'auto', mb: 1.25 }} />
      )}
      <Typography sx={{ fontWeight: 600, fontSize: '0.875rem' }}>{title}</Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{description}</Typography>
      )}
      {action && <Box sx={{ mt: 1.5 }}>{action}</Box>}
    </Box>
  );
}

/** Ligne libellé / valeur pour les fiches de détail. */
export function InfoRow({ label, children, sx }) {
  return (
    <Box sx={{ minWidth: 0, ...sx }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{label}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 500, wordBreak: 'break-word' }}>{children ?? '—'}</Typography>
    </Box>
  );
}

// Statuts de visite (accueil) : libellé + ton, partagé par l'accueil et l'historique.
export const VISIT_STATUS = {
  registered: { label: 'Enregistré', tone: 'neutral' },
  checked_in: { label: 'Arrivé', tone: 'neutral' },
  triage: { label: 'Constantes', tone: 'warning' },
  waiting_doctor: { label: 'Attente médecin', tone: 'warning' },
  waiting_consultation: { label: 'Attente médecin', tone: 'warning' },
  in_consultation: { label: 'En consultation', tone: 'primary' },
  waiting_lab: { label: 'Envoyé au labo', tone: 'warning' },
  in_lab: { label: 'Au labo', tone: 'primary' },
  waiting_results: { label: 'Attente résultats', tone: 'warning' },
  results_ready: { label: 'Résultats prêts', tone: 'success' },
  waiting_pharmacy: { label: 'Envoyé pharmacie', tone: 'warning' },
  at_pharmacy: { label: 'Délivré, à encaisser', tone: 'primary' },
  completed: { label: 'Terminé', tone: 'success' },
  cancelled: { label: 'Annulé', tone: 'error' },
  no_show: { label: 'Absent', tone: 'error' },
};

/** Types de visite, en casse française (les libellés du serveur gardent l'ancienne casse). */
export const VISIT_TYPE_LABELS = {
  consultation: 'Consultation médicale', follow_up: 'Consultation de suivi', emergency: 'Urgence',
  lab_results: 'Retrait de résultats', laboratory: 'Examens de laboratoire', imaging: 'Imagerie médicale',
  vaccination: 'Vaccination', pharmacy: 'Dispensation pharmacie', prescription_renewal: "Renouvellement d'ordonnance",
  follow_up_exam: 'Suivi après examens', wound_care: 'Soins infirmiers', physiotherapy: 'Kinésithérapie',
  administrative: 'Démarche administrative', other: 'Autre',
};

/**
 * Étapes d'une consultation, avec les mêmes libellés que la file de l'accueil
 * (VISIT_STATUS) : un patient a la même étape sur tous les écrans.
 */
export const CONSULTATION_STATUS = {
  waiting: { label: 'Enregistré', tone: 'neutral' },
  vitals_pending: { label: 'Constantes à prendre', tone: 'warning' },
  ready_for_doctor: { label: 'Attente médecin', tone: 'warning' },
  in_consultation: { label: 'En consultation', tone: 'primary' },
  completed: { label: 'Terminée', tone: 'success' },
  cancelled: { label: 'Annulée', tone: 'error' },
};

/** Transforme un code brut (snake_case) en libellé lisible si aucune traduction n'existe. */
export const humanize = (code) => {
  if (!code) return '';
  const s = String(code).replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Durée en minutes -> « 12 min », « 1 h 05 ». */
export const formatMinutes = (min) => {
  if (min === null || min === undefined || isNaN(min)) return '—';
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h >= 24) return `${Math.floor(h / 24)} j`;
  return `${h} h ${String(r).padStart(2, '0')}`;
};
