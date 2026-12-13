import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Badge, Box, Button, CircularProgress, Fab, IconButton, Stack, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { Add, Analytics, History, KeyboardArrowDown, ViewSidebarOutlined } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { useTranslation } from 'react-i18next';
import { aiChatAPI } from '../../services/api';
import { useHeader } from '../../contexts/HeaderContext';
import VoiceRecorder from '../../components/VoiceRecorder';
import ArtifactsPanel from '../../components/ai-chat/ArtifactsPanel';
import MessageBubble from '../../components/ai-chat/MessageBubble';
import Composer from '../../components/ai-chat/Composer';
import ConversationList from '../../components/ai-chat/ConversationList';
import ChatEmptyState from '../../components/ai-chat/ChatEmptyState';
import {
  dayLabel, isTransportError, newClientId, normalizeMessage, readableError, sameDay,
} from '../../components/ai-chat/chatUtils';

const ARTIFACTS_KEY = 'ai_chat_artifacts_v1';
const PANEL_KEY = 'ai_chat_history_panel';
const BOTTOM_THRESHOLD = 80;
const FLUSH_MS = 60;

const loadArtifacts = () => {
  try {
    const v = JSON.parse(localStorage.getItem(ARTIFACTS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

const visuallyHidden = {
  position: 'absolute', width: 1, height: 1, p: 0, m: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
};

/** Met l'URL en phase avec la conversation sans démonter la page (pas de navigate). */
const syncUrl = (id) => {
  const target = id ? `/ai-chat/${id}` : '/ai-chat';
  if (window.location.pathname !== target) window.history.replaceState(window.history.state, '', target);
};

function AIChat() {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const location = useLocation();
  const { chatId } = useParams();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isWide = useMediaQuery(theme.breakpoints.up('lg'));
  const { setPageHeader } = useHeader();

  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(chatId || null);
  const [loading, setLoading] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(!!chatId);
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem(PANEL_KEY) !== '0');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [proactive, setProactive] = useState([]);
  const [artifacts, setArtifacts] = useState(loadArtifacts);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [liveText, setLiveText] = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(null);

  const scrollRef = useRef(null);
  const composerRef = useRef(null);
  const abortRef = useRef(null);
  const atBottomRef = useRef(true);
  const loadingRef = useRef(false);
  const convIdRef = useRef(chatId || null);
  const streamBuf = useRef({ id: null, text: '', timer: null });
  const firstLocationKey = useRef(location.key);

  const showPanel = isWide && panelOpen;

  // --- Données annexes ---------------------------------------------------------
  const fetchConversations = useCallback(async () => {
    try {
      const res = await aiChatAPI.getHistory();
      const data = res.data?.results || res.data;
      setConversations(Array.isArray(data) ? data : []);
    } catch {
      /* liste non bloquante */
    } finally {
      setConversationsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
    aiChatAPI.getProactiveConversations?.()
      .then((r) => setProactive(r.data?.conversations || []))
      .catch(() => {});
    if (location.state?.voiceMessage) {
      setTimeout(() => composerRef.current?.setText(location.state.voiceMessage), 0);
      window.history.replaceState({ ...window.history.state, usr: undefined }, document.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try { localStorage.setItem(ARTIFACTS_KEY, JSON.stringify(artifacts.slice(0, 12))); } catch { /* quota */ }
  }, [artifacts]);

  // Clavier virtuel : la zone de chat suit la partie visible de l'écran.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const onResize = () => {
      const kb = window.innerHeight - vv.height;
      setKeyboardHeight(kb > 120 ? vv.height : null);
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  // --- Défilement ----------------------------------------------------------------
  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD;
    if (near !== atBottomRef.current) {
      atBottomRef.current = near;
      setAtBottom(near);
    }
  }, []);

  // Suivre le bas uniquement si l'utilisateur y est déjà (ne pas l'arracher à sa lecture).
  useLayoutEffect(() => {
    if (atBottomRef.current) scrollToBottom(false);
  }, [messages, scrollToBottom]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { if (atBottomRef.current) scrollToBottom(false); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollToBottom]);

  const stickToBottom = () => {
    atBottomRef.current = true;
    setAtBottom(true);
  };

  // --- Conversations -------------------------------------------------------------
  const abortGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const openConversation = useCallback(async (id, { closeDrawer = true } = {}) => {
    if (!id) return;
    abortGeneration();
    if (closeDrawer) setDrawerOpen(false);
    setLoadingConversation(true);
    try {
      const res = await aiChatAPI.getConversation(id);
      const msgs = (res.data?.messages || []).map(normalizeMessage);
      convIdRef.current = res.data?.conversation?.id || id;
      setConversationId(convIdRef.current);
      setMessages(msgs);
      stickToBottom();
      syncUrl(convIdRef.current);
    } catch {
      enqueueSnackbar(t('aiChat:messages.loadConversationError'), { variant: 'error' });
      convIdRef.current = null;
      setConversationId(null);
      setMessages([]);
      syncUrl(null);
    } finally {
      setLoadingConversation(false);
    }
  }, [enqueueSnackbar, t]);

  const startNewConversation = useCallback(() => {
    abortGeneration();
    convIdRef.current = null;
    setConversationId(null);
    setMessages([]);
    setDrawerOpen(false);
    stickToBottom();
    syncUrl(null);
    if (!isMobile) setTimeout(() => composerRef.current?.focus(), 50);
  }, [isMobile]);

  // Montage avec un identifiant dans l'URL.
  useEffect(() => {
    if (chatId) openConversation(chatId, { closeDrawer: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Navigation vers /ai-chat alors que la page est déjà affichée (menu, raccourci).
  useEffect(() => {
    if (location.key === firstLocationKey.current) return;
    firstLocationKey.current = location.key;
    if (chatId) openConversation(chatId);
    else startNewConversation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => {
    const onNew = () => startNewConversation();
    window.addEventListener('ai-chat-new-conversation', onNew);
    return () => window.removeEventListener('ai-chat-new-conversation', onNew);
  }, [startNewConversation]);

  const deleteConversation = useCallback(async (id) => {
    try {
      await aiChatAPI.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      enqueueSnackbar(t('aiChat:chatPage.history.deleted'), { variant: 'success' });
      if (String(convIdRef.current) === String(id)) startNewConversation();
    } catch {
      enqueueSnackbar(t('aiChat:chatPage.history.deleteError'), { variant: 'error' });
    }
  }, [enqueueSnackbar, startNewConversation, t]);

  // --- Streaming -----------------------------------------------------------------
  const updateMsg = (clientId, updater) => {
    setMessages((prev) => prev.map((m) => (m.clientId === clientId ? updater(m) : m)));
  };

  const flushText = () => {
    const buf = streamBuf.current;
    if (buf.timer) { clearTimeout(buf.timer); buf.timer = null; }
    if (!buf.text || !buf.id) return;
    const chunk = buf.text;
    buf.text = '';
    updateMsg(buf.id, (m) => ({ ...m, content: (m.content || '') + chunk }));
  };

  const handleStreamEvent = (clientId, event) => {
    if (event.type === 'text_delta') {
      const buf = streamBuf.current;
      buf.id = clientId;
      buf.text += event.content || '';
      if (!buf.timer) buf.timer = setTimeout(flushText, FLUSH_MS);
      return;
    }
    flushText();
    switch (event.type) {
      case 'status':
        updateMsg(clientId, (m) => ({ ...m, status_label: event.message }));
        break;
      case 'thought':
        // Le texte streamé jusqu'ici était une narration : il passe dans la timeline.
        updateMsg(clientId, (m) => ({
          ...m,
          content: '',
          agent_steps: [...(m.agent_steps || []), { kind: 'thought', content: event.content }],
        }));
        break;
      case 'tool_start':
        updateMsg(clientId, (m) => ({
          ...m,
          status_label: null,
          agent_steps: [...(m.agent_steps || []), { kind: 'tool', id: event.id, name: event.name, label: event.label, status: 'running' }],
        }));
        break;
      case 'tool_result':
        updateMsg(clientId, (m) => ({
          ...m,
          agent_steps: (m.agent_steps || []).map((s) => (s.kind === 'tool' && s.id === event.id
            ? { ...s, status: event.success ? 'done' : 'error', success: event.success, summary: event.summary }
            : s)),
        }));
        break;
      default:
        break;
    }
  };

  const finalizeAssistant = (clientId, payload = {}) => {
    flushText();
    const base = payload.message || { role: 'assistant', content: payload.reply || payload.ai_response || '' };
    const ai = normalizeMessage({
      ...base,
      role: 'assistant',
      content: base.content || payload.reply || payload.ai_response || '',
      action_results: payload.action_results,
      action_buttons: payload.action_buttons,
      needs_confirmation: payload.needs_confirmation,
      agent_steps: payload.agent_steps,
      suggested_followups: payload.suggested_followups,
    });
    updateMsg(clientId, (m) => ({
      ...ai,
      clientId, // clé stable : la bulle n'est pas remontée
      agent_steps: ai.agent_steps.length ? ai.agent_steps : (m.agent_steps || []),
      streaming: false,
    }));
    if (!convIdRef.current && payload.conversation_id) {
      convIdRef.current = payload.conversation_id;
      setConversationId(payload.conversation_id);
      syncUrl(payload.conversation_id);
    }
    fetchConversations();
    setLiveText(t('aiChat:chat.a11y.replied'));
    (payload.action_results || []).forEach((r) => {
      if (r?.result?.success) window.dispatchEvent(new CustomEvent('mascot-success'));
    });
  };

  const freezeAssistant = (clientId) => {
    flushText();
    updateMsg(clientId, (m) => ({
      ...m,
      streaming: false,
      status_label: null,
      stopped: true,
      agent_steps: (m.agent_steps || []).map((s) => (s.kind === 'tool' && s.status === 'running'
        ? { ...s, status: 'error', summary: t('aiChat:chatPage.toolInterrupted') }
        : s)),
    }));
  };

  const sendMessage = async (text, opts = {}) => {
    const value = (text || '').trim();
    if ((!value && !opts.confirmation) || loadingRef.current) return;

    const now = new Date().toISOString();
    const userMsg = {
      clientId: newClientId(), role: 'user', content: opts.displayText || value, created_at: now, request: { text: value, opts },
    };
    const asstId = newClientId();
    setMessages((prev) => [
      ...prev.filter((m) => m.clientId !== opts.replaceClientId),
      userMsg,
      { clientId: asstId, role: 'assistant', content: '', agent_steps: [], streaming: true, created_at: now },
    ]);
    stickToBottom();
    loadingRef.current = true;
    setLoading(true);
    setLiveText(t('aiChat:chat.a11y.thinking'));
    try { localStorage.setItem('onboarding_ai_done', 'true'); } catch { /* quota */ }

    // `lang` : langue de l'interface, repli du backend quand la langue du message est ambiguë
    // (le flux SSE passe par fetch, sans l'en-tête Accept-Language d'axios).
    const requestData = { message: value, lang: (i18n.language || 'fr').slice(0, 2) };
    if (opts.confirmation) requestData.confirmation_data = opts.confirmation;
    if (convIdRef.current) requestData.conversation_id = convIdRef.current;

    const controller = new AbortController();
    abortRef.current = controller;
    let received = false;
    let streamError = null;

    try {
      const done = await aiChatAPI.streamMessage(requestData, {
        signal: controller.signal,
        onEvent: (event) => {
          received = true;
          if (event.type === 'error') { streamError = event.message; return; }
          handleStreamEvent(asstId, event);
        },
      });
      finalizeAssistant(asstId, done);
    } catch (err) {
      let error = err;
      if (controller.signal.aborted || error?.name === 'AbortError') {
        freezeAssistant(asstId);
        return;
      }
      // Repli non-streamé : seulement si le transport SSE a échoué avant toute réponse
      // (jamais sur une erreur HTTP : une action ne doit pas s'exécuter deux fois).
      if (!received && isTransportError(error)) {
        try {
          const res = await aiChatAPI.sendMessage(requestData);
          if (controller.signal.aborted) { freezeAssistant(asstId); return; }
          finalizeAssistant(asstId, res.data);
          return;
        } catch (fallbackError) {
          error = fallbackError;
        }
      }
      flushText();
      const errorText = streamError || readableError(error, t);
      const errCode = error?.payload?.error || error?.response?.data?.error;
      if (errCode === 'conversation_not_found') {
        // Conversation supprimée ailleurs : « Réessayer » repartira d'une nouvelle conversation.
        convIdRef.current = null;
        setConversationId(null);
        syncUrl(null);
        fetchConversations();
      }
      setMessages((prev) => prev
        .filter((m) => m.clientId !== asstId)
        .map((m) => (m.clientId === userMsg.clientId ? { ...m, error: true, errorText } : m)));
      setLiveText(errorText);
      window.dispatchEvent(new CustomEvent('mascot-error'));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      loadingRef.current = false;
      setLoading(false);
    }
  };

  // Les gestionnaires passés aux bulles mémoïsées restent stables (ref).
  const handlers = useRef({});
  handlers.current = {
    send: (text) => sendMessage(text),
    confirm: (opt, token) => {
      if (token) sendMessage(opt.label, { confirmation: { token, choice: opt.choice } });
      else sendMessage(opt.label);
    },
    legacyConfirm: (data) => sendMessage(t('aiChat:chatPage.confirmCreation'), {
      confirmation: { ...data, force_create: true },
    }),
    retry: (msg) => {
      const req = msg.request || { text: msg.content, opts: {} };
      sendMessage(req.text, { ...(req.opts || {}), replaceClientId: msg.clientId });
    },
    editFailed: (msg) => {
      setMessages((prev) => prev.filter((m) => m.clientId !== msg.clientId));
      composerRef.current?.setText(msg.content);
      composerRef.current?.focus();
    },
    regenerate: () => {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user' && !m.error);
      if (lastUser && !lastUser.request?.opts?.confirmation) sendMessage(lastUser.request?.text || lastUser.content);
    },
    feedback: async (msg, rating, comment = '') => {
      if (!msg.id) return;
      const current = msg.feedback?.rating;
      try {
        if (current === rating) {
          await aiChatAPI.removeMessageFeedback(msg.id);
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: null } : m)));
        } else {
          await aiChatAPI.sendMessageFeedback(msg.id, rating, comment);
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: { rating } } : m)));
          if (rating === -1) enqueueSnackbar(t('aiChat:messages.feedbackThanks'), { variant: 'info', autoHideDuration: 3000 });
        }
      } catch {
        enqueueSnackbar(t('aiChat:chat.errors.feedback'), { variant: 'error' });
      }
    },
    addArtifact: (artifact) => {
      setArtifacts((prev) => {
        if (prev.some((a) => !a.archived && a.chart_title === artifact.chart_title && a.chart_type === artifact.chart_type)) return prev;
        return [{ ...artifact, id: Date.now().toString(), timestamp: new Date().toISOString(), archived: false }, ...prev];
      });
      enqueueSnackbar(t('aiChat:chatPage.chartAdded'), { variant: 'success' });
    },
  };
  const stable = useMemo(() => ({
    send: (...a) => handlers.current.send(...a),
    confirm: (...a) => handlers.current.confirm(...a),
    legacyConfirm: (...a) => handlers.current.legacyConfirm(...a),
    retry: (...a) => handlers.current.retry(...a),
    editFailed: (...a) => handlers.current.editFailed(...a),
    regenerate: (...a) => handlers.current.regenerate(...a),
    feedback: (...a) => handlers.current.feedback(...a),
    addArtifact: (...a) => handlers.current.addArtifact(...a),
  }), []);

  const handleStop = useCallback(() => abortGeneration(), []);
  const goImport = useCallback(() => navigate('/ai-chat/document-import'), [navigate]);
  const goPendingImports = useCallback(() => navigate('/ai-chat/import-reviews'), [navigate]);
  const openVoice = useCallback(() => setVoiceOpen(true), []);

  const acceptProactive = async (id) => {
    try {
      const res = await aiChatAPI.acceptProactiveConversation(id);
      if (res.data?.success) {
        setProactive((prev) => prev.filter((c) => c.id !== id));
        await fetchConversations();
        if (res.data.conversation_id) openConversation(res.data.conversation_id);
      }
    } catch {
      enqueueSnackbar(t('aiChat:chatPage.conversationStartError'), { variant: 'error' });
    }
  };
  const dismissProactive = async (id) => {
    try {
      const res = await aiChatAPI.dismissProactiveConversation(id);
      if (res.data?.success) setProactive((prev) => prev.filter((c) => c.id !== id));
    } catch {
      enqueueSnackbar(t('aiChat:chatPage.conversationDismissError'), { variant: 'error' });
    }
  };

  // --- En-tête global --------------------------------------------------------------
  const activeArtifacts = artifacts.filter((a) => !a.archived).length;
  useEffect(() => {
    const toggleHistory = () => {
      if (isWide) {
        setPanelOpen((v) => {
          try { localStorage.setItem(PANEL_KEY, v ? '0' : '1'); } catch { /* quota */ }
          return !v;
        });
      } else {
        setDrawerOpen(true);
      }
    };
    setPageHeader({
      title: t('aiChat:title'),
      actions: (
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Tooltip title={t('aiChat:sidebar.history')}>
            <IconButton size="small" onClick={toggleHistory} aria-label={t('aiChat:sidebar.history')} sx={{ color: 'text.secondary', width: 36, height: 36 }}>
              {isWide ? <ViewSidebarOutlined sx={{ fontSize: 20 }} /> : <History sx={{ fontSize: 20 }} />}
            </IconButton>
          </Tooltip>
          {activeArtifacts > 0 && (
            <Tooltip title={t('aiChat:chatPage.visualizations')}>
              <IconButton size="small" onClick={() => setArtifactsOpen(true)} aria-label={t('aiChat:chatPage.visualizations')} sx={{ color: 'text.secondary', width: 36, height: 36 }}>
                <Badge badgeContent={activeArtifacts} color="primary">
                  <Analytics sx={{ fontSize: 20 }} />
                </Badge>
              </IconButton>
            </Tooltip>
          )}
          {isMobile ? (
            <Tooltip title={t('aiChat:chatPage.history.newConversation')}>
              <IconButton size="small" onClick={startNewConversation} aria-label={t('aiChat:chatPage.history.newConversation')} sx={{ color: 'primary.main', width: 36, height: 36 }}>
                <Add sx={{ fontSize: 22 }} />
              </IconButton>
            </Tooltip>
          ) : (
            <Button
              size="small"
              variant="contained"
              disableElevation
              startIcon={<Add sx={{ fontSize: 18 }} />}
              onClick={startNewConversation}
              sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1, ml: 0.5 }}
            >
              {t('aiChat:topBar.newConversation')}
            </Button>
          )}
        </Stack>
      ),
    });
  }, [t, setPageHeader, isWide, isMobile, activeArtifacts, startNewConversation]);
  useEffect(() => () => setPageHeader({ title: '', actions: null }), [setPageHeader]);

  // --- Rendu ---------------------------------------------------------------------
  const lastIndex = messages.length - 1;
  const lastUserMsg = useMemo(() => [...messages].reverse().find((m) => m.role === 'user'), [messages]);
  const canRegenerate = !!lastUserMsg && !lastUserMsg.error && !lastUserMsg.request?.opts?.confirmation;
  const lng = i18n.language;
  const isEmpty = messages.length === 0;

  const list = (
    <ConversationList
      variant={showPanel ? 'panel' : 'temporary'}
      open={drawerOpen}
      onClose={() => setDrawerOpen(false)}
      conversations={conversations}
      loading={conversationsLoading}
      currentId={conversationId}
      onSelect={openConversation}
      onDelete={deleteConversation}
      onNew={startNewConversation}
    />
  );

  return (
    <Box
      sx={{
        display: 'flex',
        height: keyboardHeight
          ? { xs: `calc(${keyboardHeight}px - 60px - env(safe-area-inset-top, 0px))`, sm: `calc(${keyboardHeight}px - 88px)` }
          : {
            xs: 'calc(100dvh - 60px - env(safe-area-inset-top, 0px))',
            sm: 'calc(100dvh - 88px - env(safe-area-inset-bottom, 0px))',
            md: 'calc(100dvh - 88px)',
          },
        minHeight: 320,
        // Téléphone : bord à bord, le composer gère lui-même la zone de sécurité du bas.
        mx: { xs: -1.25, sm: 0 },
        mb: { xs: 'calc(-16px - env(safe-area-inset-bottom, 0px))', sm: 0 },
        border: { xs: 'none', sm: `1px solid ${theme.palette.divider}` },
        borderRadius: { xs: 0, sm: 1.5 },
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      {showPanel ? list : !isWide && list}

      <ArtifactsPanel
        open={artifactsOpen}
        onClose={() => setArtifactsOpen(false)}
        artifacts={artifacts}
        onRemoveArtifact={(id) => setArtifacts((prev) => prev.map((a) => (a.id === id ? { ...a, archived: true } : a)))}
        onRefreshArtifact={() => enqueueSnackbar(t('aiChat:chatPage.refreshing'), { variant: 'info' })}
      />

      <Box component="section" aria-label={t('aiChat:title')} sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <Box
          ref={scrollRef}
          onScroll={onScroll}
          sx={{
            flex: 1,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            px: { xs: 1.5, sm: 3 },
            pt: { xs: 1.5, sm: 2.5 },
          }}
        >
          {loadingConversation && isEmpty ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', pt: 8 }} role="status" aria-label={t('aiChat:chat.history.loading')}>
              <CircularProgress size={22} />
            </Box>
          ) : isEmpty ? (
            <ChatEmptyState
              onPick={stable.send}
              onImport={goImport}
              onPendingImports={goPendingImports}
              proactive={proactive}
              onAcceptProactive={acceptProactive}
              onDismissProactive={dismissProactive}
            />
          ) : (
            <Box
              role="log"
              aria-live="polite"
              aria-busy={loading}
              aria-label={t('aiChat:chat.a11y.log')}
              sx={{ maxWidth: 760, mx: 'auto', pb: 1 }}
            >
              {messages.map((msg, i) => {
                const showDay = i === 0 || !sameDay(messages[i - 1].created_at, msg.created_at);
                return (
                  <React.Fragment key={msg.clientId}>
                    {showDay && msg.created_at && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: 1.5, color: 'text.secondary' }} aria-hidden>
                        <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                        <Typography variant="caption" sx={{ fontSize: '0.6875rem', fontWeight: 600, textTransform: 'capitalize' }}>
                          {dayLabel(msg.created_at, lng, t)}
                        </Typography>
                        <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                      </Box>
                    )}
                    <MessageBubble
                      msg={msg}
                      isLast={i === lastIndex}
                      busy={loading}
                      onSend={stable.send}
                      onConfirm={stable.confirm}
                      onLegacyConfirm={stable.legacyConfirm}
                      onRetry={stable.retry}
                      onEditFailed={stable.editFailed}
                      onRegenerate={i === lastIndex && canRegenerate ? stable.regenerate : undefined}
                      onFeedback={stable.feedback}
                      onAddArtifact={isMobile ? undefined : stable.addArtifact}
                    />
                  </React.Fragment>
                );
              })}
            </Box>
          )}
        </Box>

        {!atBottom && !isEmpty && (
          <Fab
            size="small"
            onClick={() => { stickToBottom(); scrollToBottom(true); }}
            aria-label={t('aiChat:chat.scrollToBottom')}
            sx={{
              position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: { xs: 76, sm: 88 },
              bgcolor: 'background.paper', color: 'text.primary', border: 1, borderColor: 'divider',
              boxShadow: '0 1px 3px rgba(15,23,42,0.12)', zIndex: 2, minHeight: 36, width: 36, height: 36,
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <KeyboardArrowDown />
          </Fab>
        )}

        <Box
          sx={{
            px: { xs: 1, sm: 3 },
            pt: 1,
            pb: { xs: 'max(8px, env(safe-area-inset-bottom, 0px))', sm: 2 },
            bgcolor: 'background.paper',
            borderTop: { xs: `1px solid ${theme.palette.divider}`, sm: 'none' },
          }}
        >
          <Box sx={{ maxWidth: 760, mx: 'auto' }}>
            <Composer
              ref={composerRef}
              loading={loading}
              onSend={stable.send}
              onStop={handleStop}
              onVoice={openVoice}
              onImport={goImport}
              onPendingImports={goPendingImports}
            />
            <Typography variant="caption" component="p" sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'center', color: 'text.secondary', fontSize: '0.6875rem', mt: 0.75, mb: 0 }}>
              {t('aiChat:chat.disclaimer')}
            </Typography>
          </Box>
        </Box>

        <Box role="status" aria-live="polite" sx={visuallyHidden}>{liveText}</Box>
      </Box>

      {voiceOpen && (
        <VoiceRecorder
          onVoiceMessage={(text) => {
            composerRef.current?.setText(text);
            composerRef.current?.focus();
            enqueueSnackbar(t('aiChat:messages.voiceTranscribed'), { variant: 'success' });
          }}
          onClose={() => setVoiceOpen(false)}
        />
      )}
    </Box>
  );
}

export default AIChat;
