import React, { memo, useState } from 'react';
import {
  Box, Button, IconButton, Menu, MenuItem, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import {
  ContentCopy, Check, Refresh, ThumbUpAlt, ThumbUpOffAlt, ThumbDownAlt, ThumbDownOffAlt, ErrorOutline, EditOutlined,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import Hint from './Hint';
import MessageContent from './MessageContent';
import AgentTimeline from './AgentTimeline';
import ConfirmationCard from './ConfirmationCard';
import useModuleGate from './useModuleGate';
import { copyText, formatTime, markdownToPlain } from './chatUtils';

export const ASSISTANT_AVATAR = '/mascote/head.png';

const ActionIcon = ({ label, onClick, children, pressed, color }) => (
  <Hint title={label}>
    <IconButton
      size="small"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      sx={{
        width: { xs: 36, sm: 30 },
        height: { xs: 36, sm: 30 },
        borderRadius: 1,
        color: color || 'text.secondary',
        '&:hover': { bgcolor: 'action.hover', color: color || 'text.primary' },
      }}
    >
      {children}
    </IconButton>
  </Hint>
);

/**
 * Un message du fil. Mémoïsé : seul le message en cours de streaming se
 * re-rend à chaque fragment, le reste de la conversation ne bouge pas.
 */
const MessageBubble = ({
  msg, isLast, busy, onSend, onConfirm, onLegacyConfirm, onRetry, onEditFailed, onRegenerate, onFeedback, onAddArtifact, onCopied,
}) => {
  const { t, i18n } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [copied, setCopied] = useState(false);
  const [reasonAnchor, setReasonAnchor] = useState(null);
  const { filterSuggestions } = useModuleGate();
  const isUser = msg.role === 'user';
  const time = formatTime(msg.created_at, i18n.language);

  if (isUser) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', mb: 2 }}>
        <Box
          sx={{
            maxWidth: { xs: '86%', sm: '78%' },
            bgcolor: msg.error ? 'action.hover' : 'primary.main',
            color: msg.error ? 'text.primary' : 'primary.contrastText',
            border: msg.error ? 1 : 0,
            borderColor: 'error.light',
            borderRadius: '6px 6px 2px 6px',
            px: 1.5,
            py: 1,
            fontSize: { xs: '0.9rem', sm: '0.875rem' },
            lineHeight: 1.5,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {msg.content}
        </Box>
        {msg.error ? (
          <Box
            role="alert"
            sx={{
              mt: 0.5, maxWidth: { xs: '100%', sm: '78%' }, display: 'flex', flexDirection: { xs: 'column', sm: 'row' },
              alignItems: { xs: 'flex-end', sm: 'center' }, justifyContent: 'flex-end', columnGap: 1, rowGap: 0.25,
            }}
          >
            <Typography variant="caption" sx={{ color: 'error.main', textAlign: 'right', lineHeight: 1.4 }}>
              <ErrorOutline sx={{ fontSize: 14, verticalAlign: '-3px', mr: 0.5 }} />
              {msg.errorText || t('aiChat:chat.errors.generic')}
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
              <Button size="small" startIcon={<Refresh sx={{ fontSize: 15 }} />} onClick={() => onRetry(msg)} disabled={busy} sx={{ textTransform: 'none', minHeight: 32, py: 0, borderRadius: 1, fontWeight: 600 }}>
                {t('aiChat:chat.actions.retry')}
              </Button>
              <Button size="small" startIcon={<EditOutlined sx={{ fontSize: 15 }} />} onClick={() => onEditFailed(msg)} sx={{ textTransform: 'none', minHeight: 32, py: 0, borderRadius: 1, color: 'text.secondary' }}>
                {t('common:buttons.edit')}
              </Button>
            </Box>
          </Box>
        ) : (
          time && <Typography variant="caption" sx={{ mt: 0.375, color: 'text.secondary', fontSize: '0.6875rem' }}>{time}</Typography>
        )}
      </Box>
    );
  }

  // --- Assistant --------------------------------------------------------------
  const confirmation = msg.needs_confirmation || null;
  const draftResult = (msg.action_results || []).map((r) => r?.result).find((r) => r && (r.needs_confirmation || r.requires_confirmation) && (r.draft_data || r.entity_type));
  const showConfirm = !msg.streaming && (confirmation || draftResult);
  const steps = msg.agent_steps || [];
  const followups = (!msg.streaming && isLast && !showConfirm && Array.isArray(msg.suggested_followups)) ? filterSuggestions(msg.suggested_followups).slice(0, 3) : [];
  // Le texte de confirmation brut (« Confirmez-vous la création… ? ») fait doublon avec la carte.
  // Pour une action sensible (envoi, suppression…), la carte reprend le résumé en titre.
  const sameAsSummary = !!confirmation?.summary && !draftResult && !/^create_/.test(confirmation.action || '')
    && (msg.content || '').trim() === confirmation.summary.trim();
  const hideText = showConfirm && ((/^\s*confirm/i.test(msg.content || '') && (msg.content || '').length < 90) || sameAsSummary);

  const handleCopy = async () => {
    if (await copyText(markdownToPlain(msg.content || ''))) {
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const rating = msg.feedback?.rating;

  return (
    <Box sx={{ display: 'flex', gap: 1.25, mb: 2.5, alignItems: 'flex-start' }}>
      {!isMobile && (
        <Box
          component="img"
          src={ASSISTANT_AVATAR}
          alt=""
          aria-hidden
          sx={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, mt: '1px', objectFit: 'cover', border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
        />
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {(msg.streaming || steps.length > 0) && (
          <AgentTimeline steps={steps} working={!!msg.streaming} statusLabel={msg.status_label} />
        )}
        {!hideText && (
          <MessageContent
            content={msg.content}
            streaming={!!msg.streaming}
            actionResults={msg.action_results}
            actionButtons={msg.action_buttons}
            hideLists={!!showConfirm}
            interactive={isLast && !busy}
            onButtonClick={(buttonIndex, params) => {
              if (params) onLegacyConfirm(params);
              else onSend(String(buttonIndex + 1));
            }}
            onAddArtifact={onAddArtifact}
          />
        )}
        {msg.stopped && (
          <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: 'text.secondary', fontStyle: 'italic' }}>
            {t('aiChat:chat.stopped')}
          </Typography>
        )}
        {showConfirm && (
          <ConfirmationCard
            confirmation={confirmation}
            draft={draftResult}
            active={isLast}
            busy={busy}
            onChoose={(opt, token) => onConfirm(opt, token)}
            onLegacyConfirm={onLegacyConfirm}
          />
        )}

        {followups.length > 0 && (
          <Box
            sx={{
              mt: 1.25,
              display: 'flex',
              gap: 0.75,
              flexWrap: { xs: 'nowrap', sm: 'wrap' },
              overflowX: { xs: 'auto', sm: 'visible' },
              mx: { xs: -1.5, sm: 0 },
              px: { xs: 1.5, sm: 0 },
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {followups.map((q) => (
              <Button
                key={q}
                size="small"
                variant="outlined"
                disabled={busy}
                onClick={() => onSend(q)}
                sx={{
                  flexShrink: 0, textTransform: 'none', borderRadius: 1, fontSize: '0.78rem', fontWeight: 500,
                  minHeight: 30, py: 0.25, px: 1.25, borderColor: 'divider', color: 'text.primary', whiteSpace: 'nowrap',
                  '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: 'transparent' },
                }}
              >
                {q}
              </Button>
            ))}
          </Box>
        )}

        {!msg.streaming && (msg.content || msg.id) && (
          <Box sx={{ mt: 0.5, ml: -0.75, display: 'flex', alignItems: 'center', gap: 0.25 }}>
            {msg.content && (
              <ActionIcon label={copied ? t('aiChat:chat.actions.copied') : t('aiChat:chat.actions.copy')} onClick={handleCopy}>
                {copied ? <Check sx={{ fontSize: 16 }} /> : <ContentCopy sx={{ fontSize: 15 }} />}
              </ActionIcon>
            )}
            {isLast && onRegenerate && !showConfirm && (
              <ActionIcon label={t('aiChat:chat.actions.regenerate')} onClick={busy ? undefined : onRegenerate}>
                <Refresh sx={{ fontSize: 17 }} />
              </ActionIcon>
            )}
            {msg.id && (
              <>
                <ActionIcon
                  label={t('aiChat:messages.feedbackUp')}
                  pressed={rating === 1}
                  color={rating === 1 ? theme.palette.primary.main : undefined}
                  onClick={() => onFeedback(msg, 1)}
                >
                  {rating === 1 ? <ThumbUpAlt sx={{ fontSize: 15 }} /> : <ThumbUpOffAlt sx={{ fontSize: 15 }} />}
                </ActionIcon>
                <ActionIcon
                  label={t('aiChat:messages.feedbackDown')}
                  pressed={rating === -1}
                  color={rating === -1 ? theme.palette.text.primary : undefined}
                  onClick={(e) => (rating === -1 ? onFeedback(msg, -1) : setReasonAnchor(e.currentTarget))}
                >
                  {rating === -1 ? <ThumbDownAlt sx={{ fontSize: 15 }} /> : <ThumbDownOffAlt sx={{ fontSize: 15 }} />}
                </ActionIcon>
                <Menu
                  anchorEl={reasonAnchor}
                  open={!!reasonAnchor}
                  onClose={() => setReasonAnchor(null)}
                  MenuListProps={{ dense: true, 'aria-label': t('aiChat:chat.feedback.title') }}
                >
                  <Typography variant="caption" sx={{ px: 2, py: 0.5, display: 'block', color: 'text.secondary', fontWeight: 600 }}>
                    {t('aiChat:chat.feedback.title')}
                  </Typography>
                  {['wrong', 'incomplete', 'unclear', 'other'].map((k) => (
                    <MenuItem
                      key={k}
                      onClick={() => { setReasonAnchor(null); onFeedback(msg, -1, t(`aiChat:chat.feedback.${k}`)); }}
                      sx={{ fontSize: '0.8125rem', minHeight: 36 }}
                    >
                      {t(`aiChat:chat.feedback.${k}`)}
                    </MenuItem>
                  ))}
                </Menu>
              </>
            )}
            {time && (
              <Typography variant="caption" sx={{ ml: 0.75, color: 'text.secondary', fontSize: '0.6875rem' }}>{time}</Typography>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default memo(MessageBubble);
