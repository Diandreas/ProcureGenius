import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ChatMarkdown from '../ai-chat/ChatMarkdown';
import ConfirmationCard from '../ai-chat/ConfirmationCard';
import { readableError } from '../ai-chat/chatUtils';
import {
  Box,
  Button,
  Drawer,
  Typography,
  IconButton,
  InputBase,
  Stack,
  CircularProgress,
  Fab,
  Tooltip,
} from '@mui/material';
import {
  AutoAwesome,
  Close,
  ArrowUpward,
  OpenInFull,
  ChevronRight,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { aiChatAPI } from '../../services/api';
import useFestive from '../../hooks/useFestive';
import useModuleGate from '../ai-chat/useModuleGate';

// Context definitions per route
// `label` reste le libellé français envoyé au backend comme contexte ;
// les textes affichés (libellé, accueil, actions) sont traduits via aiChat:contextualPanel.contexts.<key>.
const PAGE_CONTEXTS = {
  '/dashboard': {
    key: 'dashboard',
    label: 'Tableau de bord',
    color: '#2563eb',
    actions: ['analyzePeriod', 'cashForecast', 'priorityAlerts'],
  },
  '/invoices': {
    key: 'invoices',
    label: 'Factures',
    color: '#2563eb',
    actions: ['analyzeUnpaid', 'remindClient', 'optimizeTerms'],
  },
  '/contracts': {
    key: 'contracts',
    label: 'Contrats',
    color: '#2563eb',
    actions: ['generateClause', 'analyzeRisks', 'contractTemplate'],
  },
  '/purchase-orders': {
    key: 'purchaseOrders',
    label: 'Bons de commande',
    color: '#2563eb',
    actions: ['compareSuppliers', 'optimizePurchases', 'paymentTerms'],
  },
  '/products': {
    key: 'products',
    label: 'Produits',
    color: '#2563eb',
    actions: ['analyzeStock', 'restock', 'optimizeCatalog'],
  },
  '/clients': {
    key: 'clients',
    label: 'Clients',
    color: '#2563eb',
    actions: ['topClients', 'atRiskClients', 'loyaltyStrategy'],
  },
  '/suppliers': {
    key: 'suppliers',
    label: 'Fournisseurs',
    color: '#2563eb',
    actions: ['evaluateSupplier', 'negotiatePrices', 'reduceRisks'],
  },
};

const DEFAULT_CONTEXT = {
  key: 'default',
  label: 'Procura',
  color: '#2563eb',
  actions: ['createInvoice', 'activitySummary', 'dailyTip'],
};

// Module requis par chaque action rapide : une action vers un module
// désactivé (ou absent du plan) n'est pas proposée.
const ACTION_MODULES = {
  analyzeUnpaid: 'invoices', remindClient: 'invoices', optimizeTerms: 'invoices', createInvoice: 'invoices',
  cashForecast: 'invoices',
  generateClause: 'contracts', analyzeRisks: 'contracts', contractTemplate: 'contracts',
  compareSuppliers: 'suppliers', optimizePurchases: 'purchase-orders', paymentTerms: 'purchase-orders',
  analyzeStock: 'products', restock: 'products', optimizeCatalog: 'products',
  topClients: 'clients', atRiskClients: 'clients', loyaltyStrategy: 'clients',
  evaluateSupplier: 'suppliers', negotiatePrices: 'suppliers', reduceRisks: 'suppliers',
};

function getContext(pathname) {
  const match = Object.keys(PAGE_CONTEXTS).find(key => pathname.startsWith(key));
  return match ? PAGE_CONTEXTS[match] : DEFAULT_CONTEXT;
}

export default function ContextualAIPanel() {
  const { t } = useTranslation('aiChat');
  const festive = useFestive();
  const { allows, filterSuggestions } = useModuleGate();
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const messagesEndRef = useRef(null);

  const ctx = getContext(location.pathname);
  const ctxKey = `aiChat:contextualPanel.contexts.${ctx.key}`;
  // Actions rapides limitées aux modules actifs ; si aucune ne reste (page
  // d'un module désactivé), actions générales.
  const contextActions = ctx.actions.filter((a) => allows(ACTION_MODULES[a]))
    .map((a) => ({ id: a, key: ctxKey }));
  const quickActions = contextActions.length ? contextActions : DEFAULT_CONTEXT.actions
    .filter((a) => allows(ACTION_MODULES[a]))
    .map((a) => ({ id: a, key: 'aiChat:contextualPanel.contexts.default' }));

  // Masquer sur la page /ai-chat (le chat plein écran y est déjà présent).
  const hidden = location.pathname.startsWith('/ai-chat');

  // Reset la conversation quand on change de page
  useEffect(() => {
    setMessages([]);
    setConversationId(null);
    setPendingConfirmation(null);
  }, [location.pathname]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const sendMessage = async (text, confirmationData = null) => {
    const userText = text || input.trim();
    if (!userText && !confirmationData) return;
    if (userText) {
      setInput('');
      setMessages(prev => [...prev, { role: 'user', text: userText }]);
    }
    setPendingConfirmation(null);
    setLoading(true);
    try {
      const res = await aiChatAPI.sendMessage({
        message: userText || ' ',
        context: ctx.label,
        page: location.pathname,
        conversation_id: conversationId,
        ...(confirmationData ? { confirmation_data: confirmationData } : {}),
      });
      const data = res.data || {};
      // `reply` est la source de vérité du contrat backend unifié.
      const reply = data.reply || data.ai_response || t('aiChat:contextualPanel.replyReceived');
      if (data.conversation_id) setConversationId(data.conversation_id);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          text: reply,
          chart: data.chart || null,
          // Questions de suivi suggerees (meme contrat que le chat complet).
          followups: Array.isArray(data.suggested_followups) ? data.suggested_followups : [],
        },
      ]);
      // Confirmation structurée par token (création/suppression sensible).
      if (data.needs_confirmation) {
        const draft = (data.action_results || []).map((r) => r?.result)
          .find((r) => r && (r.needs_confirmation || r.requires_confirmation) && (r.draft_data || r.entity_type));
        setPendingConfirmation({ ...data.needs_confirmation, draft: draft || null });
      }
    } catch (err) {
      const status = err?.response?.status;
      setMessages(prev => [...prev, {
        role: 'assistant',
        error: true,
        text: status ? readableError(err, t) : t('aiChat:contextualPanel.error'),
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmationChoice = (option) => {
    if (!pendingConfirmation) return;
    sendMessage(null, { token: pendingConfirmation.token, choice: option.choice });
  };

  // Rendu conditionnel APRÈS tous les hooks (respect des Rules of Hooks).
  if (hidden) return null;

  const openFullChat = () => { setOpen(false); navigate(conversationId ? `/ai-chat/${conversationId}` : '/ai-chat'); };
  const lastMsg = messages[messages.length - 1];
  const followups = (!loading && !pendingConfirmation && lastMsg?.role === 'assistant' && !lastMsg.error)
    ? filterSuggestions(lastMsg.followups).slice(0, 3) : [];
  const avatar = (size) => (
    <Box
      component="img"
      src={festive ? '/mascote/head_noel.png' : '/mascote/head.png'}
      alt=""
      aria-hidden
      sx={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
    />
  );
  const chipSx = {
    textTransform: 'none', justifyContent: 'flex-start', textAlign: 'left', borderRadius: 1,
    borderColor: 'divider', color: 'text.primary', fontWeight: 500, fontSize: '0.8125rem', minHeight: 36,
    '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: 'transparent' },
  };

  return (
    <>
      {/* Bouton flottant — ordinateur uniquement : tête de la mascotte Procura,
          sobre (rond blanc, bordure fine), petit badge IA bleu */}
      <Tooltip title={t('title')} placement="left" arrow>
        <Fab
          onClick={() => setOpen(true)}
          aria-label={t('title')}
          sx={{
            position: 'fixed',
            display: { xs: 'none', md: 'inline-flex' },
            bottom: 24,
            right: 20,
            zIndex: 1200,
            width: 56,
            height: 56,
            p: 0,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.12)',
            overflow: 'visible',
            '&:hover': { bgcolor: 'background.paper', borderColor: 'primary.main' },
            transition: 'border-color 0.2s',
          }}
        >
          <Box
            component="img"
            src={festive ? '/mascote/head_noel.png' : '/mascote/head.png'}
            alt=""
            draggable={false}
            sx={{ width: 50, height: 50, borderRadius: '50%', objectFit: 'cover', display: 'block' }}
          />
          <Box
            aria-hidden
            sx={{
              position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: '50%',
              bgcolor: 'primary.main', color: 'common.white', border: '2px solid', borderColor: 'background.paper',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <AutoAwesome sx={{ fontSize: 11 }} />
          </Box>
        </Fab>
      </Tooltip>

      <Drawer
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        PaperProps={{
          sx: { width: { xs: '100vw', sm: 380 }, display: 'flex', flexDirection: 'column', bgcolor: 'background.paper', boxShadow: 'none', borderLeft: 1, borderColor: 'divider' },
        }}
      >
        {/* En-tête */}
        <Box sx={{ px: 1.5, py: 1.25, borderBottom: 1, borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.25 }}>
          {avatar(32)}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.875rem', lineHeight: 1.25 }}>{t('aiChat:title')}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t(`${ctxKey}.label`)}</Typography>
          </Box>
          <Tooltip title={t('aiChat:contextualPanel.openFullChat')}>
            <IconButton size="small" onClick={openFullChat} aria-label={t('aiChat:contextualPanel.openFullChat')} sx={{ width: 34, height: 34, borderRadius: 1, color: 'text.secondary' }}>
              <OpenInFull sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
          <IconButton size="small" onClick={() => setOpen(false)} aria-label={t('common:buttons.close', 'Fermer')} sx={{ width: 34, height: 34, borderRadius: 1, color: 'text.secondary' }}>
            <Close sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>

        {/* Fil */}
        <Box role="log" aria-live="polite" aria-busy={loading} sx={{ flex: 1, overflowY: 'auto', px: 1.75, py: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.8125rem', lineHeight: 1.5 }}>
            {t(`${ctxKey}.greeting`)}
          </Typography>

          {messages.length === 0 && (
            <Stack spacing={0.75}>
              {quickActions.map(({ id, key }) => (
                <Button
                  key={id}
                  variant="outlined"
                  endIcon={<ChevronRight sx={{ fontSize: 18, color: 'text.secondary' }} />}
                  onClick={() => sendMessage(t(`${key}.actions.${id}.prompt`))}
                  sx={{ ...chipSx, '& .MuiButton-endIcon': { ml: 'auto' } }}
                >
                  {t(`${key}.actions.${id}.label`)}
                </Button>
              ))}
            </Stack>
          )}

          {messages.map((msg, i) => (msg.role === 'user' ? (
            <Box key={i} sx={{ alignSelf: 'flex-end', maxWidth: '86%', px: 1.25, py: 0.875, borderRadius: '6px 6px 2px 6px', bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: '0.8125rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {msg.text}
            </Box>
          ) : (
            <Box key={i} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
              {avatar(24)}
              <Box sx={{ flex: 1, minWidth: 0, color: msg.error ? 'error.main' : 'text.primary' }}>
                {msg.error
                  ? <Typography variant="body2" sx={{ fontSize: '0.8125rem' }}>{msg.text}</Typography>
                  : <ChatMarkdown content={msg.text} dense />}
                {msg.chart && (
                  <Button size="small" onClick={openFullChat} sx={{ mt: 0.5, ml: -0.75, textTransform: 'none', fontWeight: 600, borderRadius: 1 }}>
                    {t('aiChat:contextualPanel.chartAvailable')}
                  </Button>
                )}
              </Box>
            </Box>
          )))}

          {pendingConfirmation && (
            <Box sx={{ pl: 4 }}>
              <ConfirmationCard
                confirmation={pendingConfirmation}
                draft={pendingConfirmation.draft}
                active={!loading}
                busy={loading}
                onChoose={(option) => handleConfirmationChoice(option)}
                onLegacyConfirm={(data) => sendMessage(null, { ...data, force_create: true })}
              />
            </Box>
          )}

          {followups.length > 0 && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.75, pl: 4 }}>
              {followups.map((question) => (
                <Button key={question} size="small" variant="outlined" onClick={() => sendMessage(question)} sx={{ ...chipSx, minHeight: 30, fontSize: '0.78rem' }}>
                  {question}
                </Button>
              ))}
            </Box>
          )}

          {loading && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }} role="status">
              {avatar(24)}
              <CircularProgress size={14} />
            </Box>
          )}
          <div ref={messagesEndRef} />
        </Box>

        {/* Saisie */}
        <Box sx={{ p: 1.25, pb: 'max(10px, env(safe-area-inset-bottom, 0px))', borderTop: 1, borderColor: 'divider' }}>
          <Box
            component="form"
            onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
            sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.5, p: 0.5, pl: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5, '&:focus-within': { borderColor: 'primary.main' } }}
          >
            <InputBase
              fullWidth
              multiline
              maxRows={4}
              placeholder={t('aiChat:contextualPanel.placeholder')}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); sendMessage(); } }}
              inputProps={{ 'aria-label': t('aiChat:chat.composer.label') }}
              sx={{ alignSelf: 'center', py: 0.5, fontSize: '0.875rem', lineHeight: 1.5 }}
            />
            <IconButton
              type="submit"
              disabled={!input.trim() || loading}
              aria-label={t('aiChat:input.send')}
              sx={{ width: 34, height: 34, borderRadius: 1, flexShrink: 0, bgcolor: 'primary.main', color: 'primary.contrastText', '&:hover': { bgcolor: 'primary.dark' }, '&.Mui-disabled': { bgcolor: 'action.disabledBackground', color: 'action.disabled' } }}
            >
              <ArrowUpward sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>
          <Button size="small" fullWidth onClick={openFullChat} sx={{ mt: 0.75, textTransform: 'none', fontWeight: 600, fontSize: '0.75rem', borderRadius: 1, minHeight: 28 }}>
            {t('aiChat:contextualPanel.openFullChat')}
          </Button>
        </Box>
      </Drawer>
    </>
  );
}
