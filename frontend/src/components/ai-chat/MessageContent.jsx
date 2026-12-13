import React, { memo, useState } from 'react';
import {
  Box, Typography, Button, IconButton, Dialog, DialogTitle, DialogContent, useMediaQuery, useTheme,
} from '@mui/material';
import {
  Visibility, PictureAsPdf, List as ListIcon, Fullscreen, PushPin, BarChart, ShowChart, PieChart, Timeline, Close,
  Receipt, ShoppingCart, Business, Person, Inventory, Description, OpenInNew, ErrorOutline,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Hint from './Hint';
import ListModal from './ListModal';
import ChartRenderer from './ChartRenderer';
import ChatMarkdown from './ChatMarkdown';

const CHART_ICONS = { line: ShowChart, bar: BarChart, pie: PieChart, area: Timeline };
const ENTITY_ICONS = {
  invoice: Receipt, quote: Description, purchase_order: ShoppingCart, supplier: Business, client: Person, product: Inventory,
};
const ENTITY_URLS = {
  supplier: '/suppliers', invoice: '/invoices', purchase_order: '/purchase-orders', client: '/clients', product: '/products', quote: '/quotes',
};

/** Carte graphique sobre : titre + actions (plein écran, épingler) + graphique. */
export const VisualizationCard = memo(({ chartType, chartTitle, chartData, chartConfig, onPin }) => {
  const { t } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [fullscreen, setFullscreen] = useState(false);
  const Icon = CHART_ICONS[chartType] || BarChart;

  return (
    <Box sx={{ mt: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: 0.5, py: 0.5, borderBottom: 1, borderColor: 'divider', minHeight: 40 }}>
        <Icon sx={{ fontSize: 16, color: 'text.secondary' }} />
        <Typography sx={{ fontWeight: 600, fontSize: '0.8125rem', flex: 1, minWidth: 0 }} noWrap title={chartTitle}>
          {chartTitle || t('aiChat:messageContent.visualization')}
        </Typography>
        <Hint title={t('aiChat:messageContent.fullscreen')}>
          <IconButton size="small" onClick={() => setFullscreen(true)} aria-label={t('aiChat:messageContent.fullscreen')} sx={{ color: 'text.secondary', width: 34, height: 34 }}>
            <Fullscreen sx={{ fontSize: 18 }} />
          </IconButton>
        </Hint>
        {onPin && (
          <Hint title={t('aiChat:messageContent.pinToVisualizations')}>
            <IconButton
              size="small"
              onClick={() => onPin({ chart_type: chartType, chart_title: chartTitle, chart_data: chartData, chart_config: chartConfig })}
              aria-label={t('aiChat:messageContent.pinToVisualizations')}
              sx={{ color: 'text.secondary', width: 34, height: 34 }}
            >
              <PushPin sx={{ fontSize: 16 }} />
            </IconButton>
          </Hint>
        )}
      </Box>
      <Box sx={{ px: 0.5, pt: 1, pb: 0.5, height: isMobile ? 230 : 270 }}>
        <ChartRenderer chartType={chartType} chartData={chartData} chartConfig={chartConfig} height={isMobile ? 220 : 260} bare />
      </Box>

      <Dialog
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        fullScreen={isMobile}
        maxWidth="lg"
        fullWidth
        aria-labelledby="chart-fullscreen-title"
      >
        <DialogTitle id="chart-fullscreen-title" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.25, pr: 1, fontSize: '0.95rem', fontWeight: 700, pt: isMobile ? 'calc(10px + env(safe-area-inset-top, 0px))' : 1.25 }}>
          <Icon sx={{ fontSize: 18, color: 'text.secondary' }} />
          <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{chartTitle}</Box>
          <IconButton onClick={() => setFullscreen(false)} aria-label={t('common:buttons.close')}>
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: { xs: 1, sm: 2 } }}>
          <ChartRenderer chartType={chartType} chartData={chartData} chartConfig={chartConfig} height={isMobile ? 420 : 520} bare />
        </DialogContent>
      </Dialog>
    </Box>
  );
});
VisualizationCard.displayName = 'VisualizationCard';

const entityTitle = (data) => data.invoice_number || data.quote_number || data.po_number || data.name || data.title || data.company || '';

/** Résultats d'outils utiles seulement : graphiques, entité créée, liste à ouvrir. */
const ActionArtifacts = ({ actionResults, hideLists, hasText, onPin }) => {
  const { t } = useTranslation(['aiChat', 'common']);
  const navigate = useNavigate();
  const [listModal, setListModal] = useState(null);

  const results = (actionResults || []).filter((r) => r && r.result && !r.result.internal);
  if (!results.length) return null;

  // Un même outil de liste appelé deux fois (ex. recherche puis liste complète) :
  // un seul bouton « Voir les N … » par type d'entité, celui qui a le plus de résultats.
  const bestList = {};
  results.forEach((r, idx) => {
    const d = r.result.data || {};
    const type = d.entity_type || r.result.entity_type;
    const n = Array.isArray(d.items) ? d.items.length : 0;
    if (n && (!bestList[type] || n > bestList[type].n)) bestList[type] = { n, idx };
  });

  const blocks = [];
  results.forEach((r, idx) => {
    const res = r.result;
    const data = res.data || {};
    const entityType = data.entity_type || res.entity_type;
    if (res.needs_confirmation || res.requires_confirmation) return; // rendu par ConfirmationCard

    if (res.success === false) {
      // L'IA explique déjà l'échec dans sa réponse : on n'affiche l'erreur brute que si elle n'a rien dit.
      if (!hasText && (res.error || res.message)) {
        blocks.push(
          <Box key={`e${idx}`} sx={{ mt: 1, display: 'flex', gap: 0.75, alignItems: 'flex-start', color: 'text.secondary', fontSize: '0.8125rem' }}>
            <ErrorOutline sx={{ fontSize: 16, mt: '2px', color: 'warning.main' }} />
            <span>{res.error || res.message}</span>
          </Box>,
        );
      }
      return;
    }

    if (entityType === 'visualization' && data.chart_data) {
      blocks.push(
        <VisualizationCard key={`v${idx}`} chartType={data.chart_type} chartTitle={data.chart_title} chartData={data.chart_data} chartConfig={data.chart_config} onPin={onPin} />,
      );
      return;
    }

    if (Array.isArray(data.charts) && data.charts.length) {
      data.charts.forEach((c, ci) => blocks.push(
        <VisualizationCard key={`c${idx}-${ci}`} chartType={c.chart_type} chartTitle={c.chart_title} chartData={c.chart_data} chartConfig={c.chart_config} onPin={onPin} />,
      ));
    }

    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length > 0 && bestList[entityType] && bestList[entityType].idx !== idx) return;
    if (items.length > 0 && !hideLists && ENTITY_URLS[entityType]) {
      blocks.push(
        <Button
          key={`l${idx}`}
          size="small"
          variant="outlined"
          startIcon={<ListIcon sx={{ fontSize: 16 }} />}
          onClick={() => setListModal({ items, entityType })}
          sx={{ mt: 1, mr: 1, textTransform: 'none', borderRadius: 1, fontWeight: 600, fontSize: '0.8rem', minHeight: 32 }}
        >
          {t('aiChat:chat.results.open', {
            count: items.length,
            entity: t(`aiChat:chat.entityPlural.${entityType}`, { count: items.length, defaultValue: '' }),
          })}
        </Button>,
      );
      return;
    }

    // Entité unique créée / trouvée : petite carte avec Voir / PDF.
    const base = ENTITY_URLS[entityType];
    if (data.id && base && !items.length) {
      const Icon = ENTITY_ICONS[entityType] || Description;
      const url = `${base}/${data.id}`;
      const redirects = (res.success_actions || []).filter((a) => a.type === 'redirect_option' && a.url).slice(0, 1);
      blocks.push(
        <Box key={`n${idx}`} sx={{ mt: 1.25, display: 'flex', alignItems: 'center', gap: 1.25, p: 1, pl: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper', maxWidth: 560, flexWrap: 'wrap' }}>
          <Icon sx={{ fontSize: 18, color: 'primary.main' }} />
          <Box sx={{ flex: 1, minWidth: 140 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }} noWrap>
              {t(`aiChat:chat.entity.${entityType}`, { defaultValue: '' })} {entityTitle(data)}
            </Typography>
            {(data.client_name || data.supplier_name || data.email) && (
              <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                {data.client_name || data.supplier_name || data.email}
              </Typography>
            )}
          </Box>
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            <Button size="small" variant="outlined" startIcon={<Visibility sx={{ fontSize: 16 }} />} onClick={() => navigate(url)} sx={{ textTransform: 'none', borderRadius: 1, minHeight: 32 }}>
              {t('common:buttons.view')}
            </Button>
            {(entityType === 'invoice' || entityType === 'purchase_order') && (
              <Button size="small" variant="outlined" startIcon={<PictureAsPdf sx={{ fontSize: 16 }} />} onClick={() => navigate(`${url}?pdf=1`)} sx={{ textTransform: 'none', borderRadius: 1, minHeight: 32 }}>
                {t('aiChat:chat.results.pdf')}
              </Button>
            )}
            {redirects.map((a) => (
              <Button key={a.url} size="small" endIcon={<OpenInNew sx={{ fontSize: 14 }} />} onClick={() => navigate(a.url)} sx={{ textTransform: 'none', borderRadius: 1, minHeight: 32 }}>
                {a.label}
              </Button>
            ))}
          </Box>
        </Box>,
      );
    }
  });

  if (!blocks.length) return null;
  return (
    <Box>
      {blocks}
      <ListModal
        open={!!listModal}
        onClose={() => setListModal(null)}
        items={listModal?.items || []}
        entityType={listModal?.entityType}
        title={listModal ? t(`aiChat:messageContent.modalTitles.${listModal.entityType}`, { count: listModal.items.length, defaultValue: t('aiChat:messageContent.modalTitles.results') }) : ''}
      />
    </Box>
  );
};

/** Anciens boutons d'action (format `action_buttons`), conservés pour compatibilité. */
const LegacyButtons = ({ actionButtons, onButtonClick, disabled }) => {
  const [used, setUsed] = useState(false);
  if (!actionButtons?.length) return null;
  const map = { primary: ['contained', 'primary'], secondary: ['outlined', 'primary'], danger: ['text', 'inherit'] };
  return (
    <Box sx={{ mt: 1.25, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      {actionButtons.map((btn, i) => {
        const [variant, color] = map[btn.style] || map.primary;
        return (
          <Button
            key={i}
            size="small"
            variant={variant}
            color={color}
            disableElevation
            disabled={used || disabled}
            onClick={() => { setUsed(true); onButtonClick?.(i, btn.params); }}
            sx={{ textTransform: 'none', borderRadius: 1, fontWeight: 600, minHeight: 34 }}
          >
            {btn.label}
          </Button>
        );
      })}
    </Box>
  );
};

const MessageContent = ({ content, streaming = false, actionResults, actionButtons, onButtonClick, onAddArtifact, hideLists = false, interactive = true }) => (
  <Box>
    <ChatMarkdown content={content} streaming={streaming} />
    {!streaming && (
      <ActionArtifacts actionResults={actionResults} hideLists={hideLists} hasText={!!(content && content.trim())} onPin={onAddArtifact} />
    )}
    {!streaming && <LegacyButtons actionButtons={actionButtons} onButtonClick={onButtonClick} disabled={!interactive} />}
  </Box>
);

export default memo(MessageContent);
