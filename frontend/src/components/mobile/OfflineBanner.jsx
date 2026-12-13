// Indicateur d'etat hors ligne / synchro (app native et navigateur).
//
// Une pastille discrete, en haut au centre, qui ne masque pas l'en-tete :
//  - hors ligne                → « Hors ligne · 3 en attente »
//  - envoi en cours            → « Envoi en cours… »
//  - en ligne, envois en file  → « 3 en attente d'envoi »
//  - envois refuses            → « 1 envoi à vérifier »
//  - juste apres une synchro   → « Tout est à jour » (quelques secondes)
// Un appui ouvre la liste « Modifications sur cet appareil » : chaque saisie
// en attente avec son etat, l'erreur du serveur, et Ouvrir / Réessayer / Annuler.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Button, ButtonBase, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, IconButton, Stack, Typography, useMediaQuery, Drawer,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import {
  CloudOff, CloudSync, ErrorOutline, CloudDone, Close, OpenInNew, Refresh, DeleteOutline,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { onPendingChange, syncNow, notifyPending, getSyncState } from '../../services/offline/syncEngine';
import { onConnectivityChange } from '../../services/offline/connectivity';
import { allMutations, discardMutation, retryMutation } from '../../services/offline/mutationQueue';

// Codes -> cles de traduction (resolues au rendu)
const ENTITY_LABEL = {
  clients: 'offline:entities.clients', suppliers: 'offline:entities.suppliers', products: 'offline:entities.products',
  invoices: 'offline:entities.invoices', purchaseOrders: 'offline:entities.purchaseOrders',
};
const OP_LABEL = {
  create: 'offline:operations.create', update: 'offline:operations.update', delete: 'offline:operations.delete',
  settle: 'offline:operations.settle', payment: 'offline:operations.payment',
};
const ROUTE = {
  clients: '/clients', suppliers: '/suppliers', products: '/products', invoices: '/invoices', purchaseOrders: '/purchase-orders',
};
const STATUS_COLOR = { pending: 'default', inflight: 'info', error: 'warning', failed: 'error' };

// Message lisible a partir de l'erreur renvoyee par le serveur
const readableError = (raw) => {
  if (!raw) return '';
  try {
    const data = JSON.parse(raw);
    if (typeof data === 'string') return data;
    if (data.detail || data.error) return data.detail || data.error;
    return Object.entries(data).map(([k, v]) => `${k} : ${Array.isArray(v) ? v.join(', ') : (typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' · ');
  } catch {
    return String(raw).slice(0, 200);
  }
};

const describe = (m, t) => {
  const p = m.payload || {};
  const name = p.name || p.title || p.invoice_number || p.po_number || (p.amount ? String(p.amount) : '');
  const entity = ENTITY_LABEL[m.entity] ? t(ENTITY_LABEL[m.entity]) : m.entity;
  const op = OP_LABEL[m.op] ? t(OP_LABEL[m.op]) : m.op;
  return name
    ? t('offline:failedDialog.itemWithName', { entity, op, name })
    : t('offline:failedDialog.item', { entity, op });
};

// « il y a 3 min », « dans 2 min »
const relative = (iso, lang) => {
  if (!iso) return '';
  const diff = (Date.parse(iso) - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang || 'fr', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 45) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
};

export default function OfflineBanner() {
  const { t, i18n } = useTranslation(['offline', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const [sync, setSync] = useState(getSyncState());
  const [justSynced, setJustSynced] = useState(false);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  // Visiteur non connecté (site public) : rien à synchroniser, pas d'indicateur
  const connecte = useSelector((state) => state.auth?.isAuthenticated);

  const refreshList = useCallback(async () => { setItems(await allMutations()); }, []);

  useEffect(() => onConnectivityChange((isOnline) => setOffline(!isOnline)), []);
  useEffect(() => onPendingChange((p, f, s) => {
    setPending(p); setFailed(f || 0); if (s) setSync(s);
  }), []);
  useEffect(() => { notifyPending(); }, []);
  // Liste ouverte : mise a jour en direct
  useEffect(() => { if (open) refreshList(); }, [open, pending, failed, sync.syncing, refreshList]);
  // « Tout est à jour » quelques secondes apres une synchro reussie
  useEffect(() => {
    let timer;
    const onSynced = () => {
      setJustSynced(true);
      clearTimeout(timer);
      timer = setTimeout(() => setJustSynced(false), 3500);
    };
    window.addEventListener('procura-offline-synced', onSynced);
    return () => { window.removeEventListener('procura-offline-synced', onSynced); clearTimeout(timer); };
  }, []);

  const retry = async (m) => { await retryMutation(m.mutation_id); await refreshList(); syncNow(); };
  const cancel = async (m) => {
    if (!window.confirm(t('offline:sheet.cancelConfirm'))) return;
    const dropped = await discardMutation(m);
    if (dropped.length > 1) enqueueSnackbar(t('offline:sheet.cascade', { count: dropped.length - 1 }), { variant: 'info' });
    await refreshList();
    await notifyPending({ broadcast: true });
  };
  const openRecord = (m) => {
    const base = ROUTE[m.entity];
    if (!base || m.op === 'delete') return;
    setOpen(false);
    navigate(`${base}/${m.record_id}`);
  };

  if (!connecte) return null;

  // ── Pastille ──────────────────────────────────────────────────────────
  let pill = null;
  const hasWaiting = pending > 0;
  if (offline) {
    pill = { icon: <CloudOff sx={{ fontSize: 16 }} />, label: hasWaiting ? t('offline:pill.offlinePending', { count: pending }) : t('offline:pill.offline'), bg: '#334155' };
  } else if (sync.syncing && hasWaiting) {
    pill = { icon: <CircularProgress size={13} thickness={6} sx={{ color: '#fff' }} />, label: t('offline:pill.syncing'), bg: theme.palette.primary.main };
  } else if (failed > 0) {
    pill = { icon: <ErrorOutline sx={{ fontSize: 16 }} />, label: t('offline:pill.failed', { count: failed }), bg: '#b45309' };
  } else if (hasWaiting) {
    pill = { icon: <CloudSync sx={{ fontSize: 16 }} />, label: t('offline:pill.pending', { count: pending }), bg: theme.palette.primary.main };
  } else if (justSynced) {
    pill = { icon: <CloudDone sx={{ fontSize: 16 }} />, label: t('offline:pill.synced'), bg: '#15803d' };
  }

  const pillEl = pill && !open && (
    <ButtonBase
      onClick={() => setOpen(true)}
      role="status"
      aria-live="polite"
      sx={{
        position: 'fixed',
        zIndex: 1250,
        left: '50%',
        transform: 'translateX(-50%)',
        // En bas, au-dessus de la barre d'onglets : ne masque ni l'en-tete ni les totaux
        bottom: { xs: 'calc(env(safe-area-inset-bottom, 0px) + 78px)', md: 20 },
        display: 'inline-flex', alignItems: 'center', gap: 0.75,
        height: 30, px: 1.5, borderRadius: '6px',
        bgcolor: pill.bg, color: '#fff',
        fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap',
        boxShadow: `0 6px 18px ${alpha('#0f172a', 0.18)}`,
        animation: 'procuraPillIn .18s ease-out',
        '@keyframes procuraPillIn': { from: { opacity: 0, transform: 'translate(-50%, 6px)' }, to: { opacity: 1, transform: 'translate(-50%, 0)' } },
      }}
    >
      {pill.icon}
      <span>{pill.label}</span>
    </ButtonBase>
  );

  // ── Liste des modifications ───────────────────────────────────────────
  const list = (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {offline ? t('offline:sheet.offlineIntro') : t('offline:sheet.onlineIntro')}
      </Typography>
      {items.length === 0 ? (
        <Box sx={{ py: 3, textAlign: 'center', color: 'text.secondary' }}>
          <CloudDone sx={{ fontSize: 32, color: 'success.main', mb: 0.5 }} />
          <Typography variant="body2">{t('offline:sheet.empty')}</Typography>
        </Box>
      ) : (
        <Stack divider={<Divider flexItem />} sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}>
          {items.map((m) => (
            <Box key={m.mutation_id} sx={{ px: 1.5, py: 1.25 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap>
                  {describe(m, t)}
                </Typography>
                <Chip size="small" label={t(`offline:status.${m.status}`, m.status)} color={STATUS_COLOR[m.status] || 'default'} variant={m.status === 'pending' ? 'outlined' : 'filled'} />
              </Box>
              {(m.last_error || (m.status === 'error' && m.next_attempt_at)) && (
                <Typography variant="caption" color={m.status === 'failed' ? 'error.main' : 'text.secondary'} sx={{ display: 'block', mt: 0.25 }}>
                  {readableError(m.last_error)}
                  {m.status === 'error' && m.next_attempt_at ? ` · ${t('offline:sheet.nextTry', { when: relative(m.next_attempt_at, i18n.language) })}` : ''}
                </Typography>
              )}
              <Box sx={{ display: 'flex', gap: 0.5, mt: 0.75, justifyContent: 'flex-end' }}>
                {ROUTE[m.entity] && m.op !== 'delete' && (
                  <Button size="small" startIcon={<OpenInNew sx={{ fontSize: 16 }} />} onClick={() => openRecord(m)}>
                    {t('offline:sheet.open')}
                  </Button>
                )}
                {(m.status === 'failed' || m.status === 'error') && !offline && (
                  <Button size="small" startIcon={<Refresh sx={{ fontSize: 16 }} />} onClick={() => retry(m)}>
                    {t('offline:failedDialog.retry')}
                  </Button>
                )}
                {m.status !== 'inflight' && (
                  <Button size="small" color="error" startIcon={<DeleteOutline sx={{ fontSize: 16 }} />} onClick={() => cancel(m)}>
                    {t('offline:sheet.cancel')}
                  </Button>
                )}
              </Box>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );

  const footer = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%' }}>
      <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
        {sync.lastSyncAt ? t('offline:sheet.lastSync', { when: relative(sync.lastSyncAt, i18n.language) }) : t('offline:sheet.neverSynced')}
      </Typography>
      <Button
        variant="contained"
        size="small"
        disabled={offline || sync.syncing || pending === 0}
        startIcon={sync.syncing ? <CircularProgress size={14} color="inherit" /> : <CloudSync />}
        onClick={() => syncNow()}
      >
        {t('offline:sheet.syncNow')}
      </Button>
    </Box>
  );

  const title = (
    <Box sx={{ display: 'flex', alignItems: 'center' }}>
      <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', flex: 1 }}>{t('offline:sheet.title')}</Typography>
      <IconButton onClick={() => setOpen(false)} aria-label={t('common:buttons.close')} size="small"><Close /></IconButton>
    </Box>
  );

  const sheet = isMobile ? (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={() => setOpen(false)}
      PaperProps={{ sx: { borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85vh', pb: 'env(safe-area-inset-bottom, 0px)' } }}
    >
      <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'divider', mx: 'auto', mt: 1 }} />
      <Box sx={{ px: 2, pt: 1, pb: 1 }}>{title}</Box>
      <Box sx={{ px: 2, overflowY: 'auto' }}>{list}</Box>
      <Box sx={{ px: 2, py: 1.5 }}>{footer}</Box>
    </Drawer>
  ) : (
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 1 }}>{title}</DialogTitle>
      <DialogContent>{list}</DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>{footer}</DialogActions>
    </Dialog>
  );

  return (
    <>
      {pillEl}
      {sheet}
    </>
  );
}
