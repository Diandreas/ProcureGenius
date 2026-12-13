import React, { memo, useState } from 'react';
import { Box, ButtonBase, Typography, Collapse, CircularProgress, alpha, useTheme } from '@mui/material';
import { CheckCircleOutline, ErrorOutline, ExpandMore } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { normalizeMarkdown } from './markdownUtils';

// Markdown minimal pour les résumés d'étapes : tout est ramené à la taille
// caption (les titres « ## » renvoyés par certains outils deviennent du gras).
const inline = ({ children }) => <Box component="span" sx={{ display: 'block' }}>{children}</Box>;
const bold = ({ children }) => <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>{children}</Box>;
const timelineMarkdownComponents = {
  h1: bold, h2: bold, h3: bold, h4: bold, h5: bold, h6: bold,
  p: inline,
  strong: ({ children }) => <Box component="strong" sx={{ fontWeight: 600 }}>{children}</Box>,
  ul: ({ children }) => <Box component="ul" sx={{ pl: 2, my: 0.25 }}>{children}</Box>,
  ol: ({ children }) => <Box component="ol" sx={{ pl: 2, my: 0.25 }}>{children}</Box>,
  li: ({ children }) => <Box component="li">{children}</Box>,
  // Les tableaux d'outils font doublon avec la réponse : on ne les déroule pas ici.
  table: () => null,
  hr: () => null,
  img: () => null,
  a: ({ children }) => <span>{children}</span>,
  code: ({ children }) => <Box component="code" sx={{ fontFamily: 'monospace' }}>{children}</Box>,
};
const REMARK = [remarkGfm];

// Résumé d'outil réduit à ses 3 premières lignes utiles.
const shortSummary = (s = '') => s.split('\n').filter((l) => l.trim() && !/^\s*\|/.test(l)).slice(0, 3).join('\n');

const stepStatus = (step) => {
  if (step.status) return step.status;
  if (step.kind === 'thought') return 'done';
  return step.success === false ? 'error' : 'done';
};

/**
 * Étapes de la boucle agentique. Pendant la génération : une ligne d'état
 * animée (outil en cours). Ensuite : une ligne « N étapes » repliable.
 */
const AgentTimeline = ({ steps = [], working = false, statusLabel = '' }) => {
  const { t } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [expanded, setExpanded] = useState(false);

  const hasSteps = steps.length > 0;
  if (!working && !hasSteps) return null;

  const runningStep = steps.find((s) => stepStatus(s) === 'running');
  const activeLabel = runningStep?.label || statusLabel || t('aiChat:agentTimeline.thinking');
  const toolCount = steps.filter((s) => s.kind !== 'thought').length;
  const errors = steps.filter((s) => stepStatus(s) === 'error').length;

  const shimmerSx = {
    background: isDark
      ? 'linear-gradient(90deg, #9ca3af 25%, #f3f4f6 50%, #9ca3af 75%)'
      : 'linear-gradient(90deg, #6b7280 25%, #111827 50%, #6b7280 75%)',
    backgroundSize: '200% 100%',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    animation: 'agent-shimmer 2s linear infinite',
    '@keyframes agent-shimmer': { '0%': { backgroundPosition: '200% 0' }, '100%': { backgroundPosition: '-200% 0' } },
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  };

  const isOpen = expanded;

  return (
    <Box sx={{ mb: 1 }}>
      {working ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 28 }} role="status">
          <CircularProgress size={12} thickness={5} sx={{ color: 'primary.main', flexShrink: 0 }} />
          <Typography
            variant="caption"
            noWrap
            sx={{ fontSize: '0.8125rem', fontWeight: 500, minWidth: 0, ...shimmerSx }}
          >
            {activeLabel}
          </Typography>
          {hasSteps && (
            <ButtonBase
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={isOpen}
              sx={{ ml: 'auto', borderRadius: 1, px: 0.75, py: 0.25, color: 'text.secondary', fontSize: '0.75rem', flexShrink: 0 }}
            >
              {t('aiChat:chat.timeline.steps', { count: steps.length })}
              <ExpandMore sx={{ fontSize: 16, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
            </ButtonBase>
          )}
        </Box>
      ) : (
        <ButtonBase
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={isOpen}
          sx={{
            display: 'inline-flex', alignItems: 'center', gap: 0.75,
            borderRadius: 1, px: 0.75, py: 0.375, ml: -0.75,
            color: 'text.secondary', fontSize: '0.75rem', fontWeight: 500,
            '&:hover': { bgcolor: 'action.hover', color: 'text.primary' },
          }}
        >
          {errors > 0
            ? <ErrorOutline sx={{ fontSize: 14, color: 'warning.main' }} />
            : <CheckCircleOutline sx={{ fontSize: 14 }} />}
          {toolCount > 0
            ? t('aiChat:chat.timeline.doneTools', { count: toolCount })
            : t('aiChat:agentTimeline.reasoningSteps', { count: steps.length })}
          <ExpandMore sx={{ fontSize: 16, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
        </ButtonBase>
      )}

      <Collapse in={isOpen} timeout={200} unmountOnExit>
        <Box
          component="ol"
          sx={{
            listStyle: 'none', m: 0, mt: 0.75, p: 0, pl: 1.25,
            borderLeft: 1, borderColor: 'divider',
          }}
        >
          {steps.map((step, idx) => {
            const status = stepStatus(step);
            return (
              <Box component="li" key={step.id || idx} sx={{ display: 'flex', gap: 1, py: 0.375 }}>
                <Box sx={{ width: 14, flexShrink: 0, pt: '2px', display: 'flex', justifyContent: 'center' }}>
                  {status === 'running' ? (
                    <CircularProgress size={11} thickness={5} />
                  ) : status === 'error' ? (
                    <ErrorOutline sx={{ fontSize: 13, color: 'warning.main' }} />
                  ) : step.kind === 'thought' ? (
                    <Box sx={{ width: 5, height: 5, mt: '5px', borderRadius: '50%', bgcolor: alpha(theme.palette.text.primary, 0.3) }} />
                  ) : (
                    <CheckCircleOutline sx={{ fontSize: 13, color: 'text.secondary' }} />
                  )}
                </Box>
                <Box sx={{ minWidth: 0, fontSize: '0.75rem', lineHeight: 1.45 }}>
                  {step.kind === 'thought' ? (
                    <Box sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                      <ReactMarkdown components={timelineMarkdownComponents} remarkPlugins={REMARK}>
                        {normalizeMarkdown(shortSummary(step.content))}
                      </ReactMarkdown>
                    </Box>
                  ) : (
                    <>
                      <Box sx={{ fontWeight: 500, color: 'text.primary', ...(status === 'running' ? shimmerSx : {}) }}>
                        {step.label || step.name}
                      </Box>
                      {step.summary && status !== 'running' && (
                        <Box sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                          <ReactMarkdown components={timelineMarkdownComponents} remarkPlugins={REMARK}>
                            {normalizeMarkdown(shortSummary(step.summary))}
                          </ReactMarkdown>
                        </Box>
                      )}
                    </>
                  )}
                </Box>
              </Box>
            );
          })}
        </Box>
      </Collapse>
    </Box>
  );
};

export default memo(AgentTimeline);
