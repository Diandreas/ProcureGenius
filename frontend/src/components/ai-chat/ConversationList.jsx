import React, { memo, useMemo, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Drawer, IconButton, InputAdornment,
  ListItemButton, TextField, Typography,
} from '@mui/material';
import { Add, Close, DeleteOutline, Search, History } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import Hint from './Hint';

const groupByDate = (convs) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const week = new Date(today); week.setDate(today.getDate() - 7);
  const groups = { today: [], yesterday: [], thisWeek: [], older: [] };
  convs.forEach((c) => {
    const d = new Date(c.last_message_at || c.created_at);
    if (d >= today) groups.today.push(c);
    else if (d >= yesterday) groups.yesterday.push(c);
    else if (d >= week) groups.thisWeek.push(c);
    else groups.older.push(c);
  });
  return groups;
};

const cleanTitle = (title = '') => (title || '').replace(/\s*(\.{3}|…)$/, '…');

/** Liste des conversations : panneau latéral (bureau) ou tiroir (téléphone). */
const ConversationList = ({
  variant = 'temporary', open, onClose, conversations, currentId, onSelect, onDelete, onNew, loading,
}) => {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const [query, setQuery] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (conversations || []).filter((c) => !q || (c.title || '').toLowerCase().includes(q) || (c.summary || '').toLowerCase().includes(q));
  }, [conversations, query]);
  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  const timeLabel = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const isToday = new Date().toDateString() === d.toDateString();
    return isToday
      ? d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
  };

  const renderItem = (c) => {
    const active = String(currentId) === String(c.id);
    return (
      <Box key={c.id} sx={{ position: 'relative', '&:hover .conv-del, &:focus-within .conv-del': { opacity: 1 } }}>
        <ListItemButton
          selected={active}
          onClick={() => onSelect(c.id)}
          aria-current={active ? 'true' : undefined}
          sx={{
            borderRadius: 1, py: 0.875, pl: 1.25, pr: 5, mb: 0.25, minHeight: 44,
            display: 'block',
            '&.Mui-selected': { bgcolor: 'action.selected' },
          }}
        >
          <Typography
            sx={{
              fontSize: '0.8125rem', fontWeight: active ? 600 : 500, color: 'text.primary', lineHeight: 1.35,
              display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word',
            }}
          >
            {cleanTitle(c.title) || t('aiChat:chat.history.untitled')}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }} noWrap component="div">
            {timeLabel(c.last_message_at || c.created_at)}
            {c.message_count > 0 ? ` · ${t('aiChat:chatPage.history.messageCount', { count: c.message_count })}` : ''}
          </Typography>
        </ListItemButton>
        <Hint title={t('common:buttons.delete', 'Supprimer')}>
          <IconButton
            className="conv-del"
            size="small"
            onClick={() => setToDelete(c)}
            aria-label={t('aiChat:chat.history.deleteLabel', { title: cleanTitle(c.title) })}
            sx={{
              position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)',
              width: 32, height: 32, borderRadius: 1, color: 'text.secondary',
              opacity: 0, transition: 'opacity .15s',
              '@media (hover: none)': { opacity: 1 },
              '&:hover': { color: 'error.main' },
            }}
          >
            <DeleteOutline sx={{ fontSize: 17 }} />
          </IconButton>
        </Hint>
      </Box>
    );
  };

  const section = (key, label) => (groups[key].length ? (
    <Box key={key} component="section" aria-label={label} sx={{ mb: 1.5 }}>
      <Typography variant="caption" sx={{ display: 'block', px: 1.25, mb: 0.5, color: 'text.secondary', fontWeight: 600, fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {label}
      </Typography>
      {groups[key].map(renderItem)}
    </Box>
  ) : null);

  const content = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Box sx={{ p: 1.25, pt: variant === 'temporary' ? 'calc(10px + env(safe-area-inset-top, 0px))' : 1.25, display: 'flex', flexDirection: 'column', gap: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography component="h2" sx={{ fontWeight: 700, fontSize: '0.875rem', flex: 1 }}>
            {t('aiChat:sidebar.history')}
          </Typography>
          {variant === 'temporary' && (
            <IconButton size="small" onClick={onClose} aria-label={t('common:buttons.close')} sx={{ width: 36, height: 36 }}>
              <Close sx={{ fontSize: 20 }} />
            </IconButton>
          )}
        </Box>
        <Button
          variant="outlined"
          startIcon={<Add sx={{ fontSize: 18 }} />}
          onClick={onNew}
          fullWidth
          sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1, minHeight: 36, justifyContent: 'flex-start' }}
        >
          {t('aiChat:chatPage.history.newConversation')}
        </Button>
        <TextField
          size="small"
          fullWidth
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('aiChat:chat.history.search')}
          inputProps={{ 'aria-label': t('aiChat:chat.history.search') }}
          InputProps={{
            startAdornment: <InputAdornment position="start"><Search sx={{ fontSize: 17 }} /></InputAdornment>,
            sx: { fontSize: '0.8125rem' },
          }}
        />
      </Box>
      <Box component="nav" aria-label={t('aiChat:sidebar.history')} sx={{ flex: 1, overflowY: 'auto', px: 0.75, py: 1, pb: 'calc(8px + env(safe-area-inset-bottom, 0px))' }}>
        {filtered.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6, px: 2, color: 'text.secondary' }}>
            <History sx={{ fontSize: 28, opacity: 0.4, mb: 1 }} />
            <Typography variant="body2" sx={{ fontSize: '0.8125rem' }}>
              {loading ? t('aiChat:chat.history.loading') : query ? t('aiChat:chatPage.history.noResults') : t('aiChat:chatPage.history.noConversations')}
            </Typography>
          </Box>
        ) : (
          <>
            {section('today', t('common:time.today'))}
            {section('yesterday', t('common:time.yesterday'))}
            {section('thisWeek', t('common:time.thisWeek'))}
            {section('older', t('aiChat:chatPage.history.older'))}
          </>
        )}
      </Box>

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: '1rem', fontWeight: 700, pb: 1 }}>{t('aiChat:chat.history.deleteTitle')}</DialogTitle>
        <DialogContent sx={{ pb: 1 }}>
          <DialogContentText sx={{ fontSize: '0.875rem' }}>
            {t('aiChat:chat.history.deleteText', { title: cleanTitle(toDelete?.title) })}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5 }}>
          <Button onClick={() => setToDelete(null)} sx={{ textTransform: 'none' }}>{t('common:buttons.cancel', 'Annuler')}</Button>
          <Button
            color="error"
            variant="contained"
            disableElevation
            onClick={() => { const c = toDelete; setToDelete(null); onDelete(c.id); }}
            sx={{ textTransform: 'none', borderRadius: 1 }}
          >
            {t('common:buttons.delete', 'Supprimer')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );

  if (variant === 'panel') {
    return (
      <Box component="aside" sx={{ width: 264, flexShrink: 0, borderRight: 1, borderColor: 'divider', bgcolor: 'background.paper', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {content}
      </Box>
    );
  }
  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={onClose}
      ModalProps={{ keepMounted: false }}
      PaperProps={{ sx: { width: { xs: '86vw', sm: 320 }, maxWidth: 340, borderRight: 1, borderColor: 'divider', boxShadow: 'none' } }}
    >
      {content}
    </Drawer>
  );
};

export default memo(ConversationList);
