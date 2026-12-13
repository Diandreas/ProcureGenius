import React, { memo, useContext, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Box, IconButton, Typography, alpha } from '@mui/material';
import { ContentCopy, Check } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Hint from './Hint';
import { normalizeMarkdown } from './markdownUtils';
import { closeOpenMarkdown, copyText } from './chatUtils';

/*
 * Rendu markdown des réponses de l'assistant : sobre, compact, lisible sur
 * téléphone. Les composants sont définis au niveau du module (et non dans le
 * render) pour ne pas être recréés à chaque fragment streamé.
 */

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

// --- Helpers hast -----------------------------------------------------------
const hastText = (node) => {
  if (!node) return '';
  if (node.type === 'text') return node.value || '';
  return (node.children || []).map(hastText).join('');
};
const hastChildren = (node, tag) => (node?.children || []).filter((c) => c.type === 'element' && c.tagName === tag);

const NUMERIC_RE = /^[-+−]?\s?(?:[€$£]\s?)?[\d\s  .,']+(?:\s?(?:€|EUR|FCFA|XAF|XOF|CFA|\$|USD|CAD|£|%|k€|M€|j|d|u\.?|x))?$/i;
const NOWRAP_RE = /^(?:[A-Z]{1,5}-\d{2,}[\w-]*|\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{1,2}\s\S{3,5}\.?\s\d{4})$/;
const isNumeric = (s) => !!s && /\d/.test(s) && NUMERIC_RE.test(s.trim());

const TableCtx = React.createContext({ numericCols: [] });

const TableBlock = ({ node, children }) => {
  const { t } = useTranslation(['aiChat']);
  const [copied, setCopied] = useState(false);

  const { numericCols, tsv } = useMemo(() => {
    const thead = hastChildren(node, 'thead')[0];
    const tbody = hastChildren(node, 'tbody')[0];
    const headRows = thead ? hastChildren(thead, 'tr') : [];
    const bodyRows = tbody ? hastChildren(tbody, 'tr') : [];
    const cells = (tr) => (tr.children || []).filter((c) => c.type === 'element' && (c.tagName === 'td' || c.tagName === 'th'));
    const width = Math.max(0, ...[...headRows, ...bodyRows].map((r) => cells(r).length));
    const numeric = [];
    for (let i = 0; i < width; i += 1) {
      const vals = bodyRows.map((r) => hastText(cells(r)[i]).trim()).filter(Boolean);
      numeric[i] = vals.length > 0 && vals.every(isNumeric);
    }
    const lines = [...headRows, ...bodyRows].map((r) => cells(r).map((c) => hastText(c).trim()).join('\t'));
    return { numericCols: numeric, tsv: lines.join('\n') };
  }, [node]);

  const onCopy = async () => {
    if (await copyText(tsv)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <TableCtx.Provider value={{ numericCols }}>
      <Box
        sx={{
          position: 'relative',
          my: 1.25,
          border: 1,
          borderColor: 'divider',
          borderRadius: 1.5,
          bgcolor: 'background.paper',
          '&:hover .md-table-copy, &:focus-within .md-table-copy': { opacity: 1 },
        }}
      >
        <Box
          sx={{
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            borderRadius: 1.5,
            // Ombre de défilement à droite quand le tableau déborde
            background: (theme) => `linear-gradient(to right, ${theme.palette.background.paper} 30%, transparent),
              linear-gradient(to left, ${theme.palette.background.paper} 30%, transparent) 100% 0,
              radial-gradient(farthest-side at 100% 50%, ${alpha(theme.palette.text.primary, 0.14)}, transparent) 100% 0`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: '24px 100%, 24px 100%, 10px 100%',
            backgroundAttachment: 'local, local, scroll',
          }}
        >
          <Box
            component="table"
            sx={{
              borderCollapse: 'collapse',
              minWidth: '100%',
              fontSize: { xs: '0.78rem', sm: '0.8125rem' },
              lineHeight: 1.45,
            }}
          >
            {children}
          </Box>
        </Box>
        <Hint title={copied ? t('aiChat:chat.actions.copied') : t('aiChat:chat.actions.copyTable')}>
          <IconButton
            className="md-table-copy"
            size="small"
            onClick={onCopy}
            aria-label={t('aiChat:chat.actions.copyTable')}
            sx={{
              position: 'absolute', top: 2, right: 2, width: 26, height: 26,
              opacity: 0, transition: 'opacity .15s',
              bgcolor: 'background.paper', color: 'text.secondary',
              '&:hover': { bgcolor: 'action.hover' },
              '@media (hover: none)': { display: 'none' },
            }}
          >
            {copied ? <Check sx={{ fontSize: 14 }} /> : <ContentCopy sx={{ fontSize: 14 }} />}
          </IconButton>
        </Hint>
      </Box>
    </TableCtx.Provider>
  );
};

const Row = ({ children }) => {
  let col = -1;
  return (
    <Box component="tr" sx={{ '&:hover td': { bgcolor: 'action.hover' } }}>
      {React.Children.map(children, (child) => {
        if (!React.isValidElement(child)) return null; // retours à la ligne entre cellules
        col += 1;
        return React.cloneElement(child, { colIndex: col });
      })}
    </Box>
  );
};

const Cell = ({ node, children, colIndex, style, isHeader }) => {
  const { numericCols } = useContext(TableCtx);
  const text = hastText(node).trim();
  const numericCol = numericCols[colIndex];
  const align = style?.textAlign || (numericCol ? 'right' : 'left');
  const nowrap = isHeader || numericCol || isNumeric(text) || NOWRAP_RE.test(text) || text.length <= 14;
  return (
    <Box
      component={isHeader ? 'th' : 'td'}
      scope={isHeader ? 'col' : undefined}
      sx={{
        textAlign: align,
        // Chiffres tabulaires seulement pour les montants : avec Inter, « tnum »
        // élargit aussi les tirets des références (« FA - 2026 - 0003 »).
        fontVariantNumeric: numericCol ? 'tabular-nums' : 'normal',
        whiteSpace: nowrap ? 'nowrap' : 'normal',
        minWidth: nowrap ? undefined : 120,
        px: 1.25,
        py: isHeader ? 0.75 : 0.625,
        verticalAlign: 'top',
        wordBreak: 'normal',
        overflowWrap: 'normal',
        ...(isHeader
          ? { fontWeight: 600, color: 'text.secondary', bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider', fontSize: '0.75rem' }
          : { borderTop: 1, borderColor: 'divider', 'tr:first-of-type > &': { borderTop: 0 } }),
      }}
    >
      {children}
    </Box>
  );
};

const CodeBlock = ({ node }) => {
  const { t } = useTranslation(['aiChat']);
  const [copied, setCopied] = useState(false);
  const codeEl = hastChildren(node, 'code')[0];
  const text = hastText(codeEl || node).replace(/\n$/, '');
  const lang = (codeEl?.properties?.className || []).find?.((c) => String(c).startsWith('language-'));
  const onCopy = async () => {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };
  return (
    <Box sx={{ position: 'relative', my: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'action.hover' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', px: 1.25, py: 0.25, borderBottom: 1, borderColor: 'divider' }}>
        <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: MONO, fontSize: '0.7rem' }}>
          {lang ? String(lang).replace('language-', '') : 'code'}
        </Typography>
        <Hint title={copied ? t('aiChat:chat.actions.copied') : t('aiChat:chat.actions.copyCode')}>
          <IconButton size="small" onClick={onCopy} aria-label={t('aiChat:chat.actions.copyCode')} sx={{ ml: 'auto', width: 28, height: 28, color: 'text.secondary' }}>
            {copied ? <Check sx={{ fontSize: 14 }} /> : <ContentCopy sx={{ fontSize: 14 }} />}
          </IconButton>
        </Hint>
      </Box>
      <Box component="pre" sx={{ m: 0, p: 1.25, overflowX: 'auto', fontFamily: MONO, fontSize: '0.78rem', lineHeight: 1.55 }}>
        <code>{text}</code>
      </Box>
    </Box>
  );
};

const MdLink = ({ href = '', children }) => {
  const navigate = useNavigate();
  const internal = href.startsWith('/') && !href.startsWith('//');
  return (
    <Box
      component="a"
      href={href}
      {...(internal ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
      onClick={internal ? (e) => { e.preventDefault(); navigate(href); } : undefined}
      sx={{ color: 'primary.main', textDecoration: 'underline', textUnderlineOffset: '2px', textDecorationColor: (th) => alpha(th.palette.primary.main, 0.4), wordBreak: 'break-word', '&:hover': { textDecorationColor: 'currentColor' } }}
    >
      {children}
    </Box>
  );
};

const heading = (size, mt) => ({ children }) => (
  <Typography component="div" role="heading" sx={{ fontWeight: 700, fontSize: size, lineHeight: 1.35, mt, mb: 0.5, '&:first-of-type': { mt: 0 } }}>
    {children}
  </Typography>
);

export const markdownComponents = {
  h1: heading('1.05rem', 1.75),
  h2: heading('1rem', 1.5),
  h3: heading('0.9375rem', 1.25),
  h4: heading('0.875rem', 1),
  h5: heading('0.875rem', 1),
  h6: heading('0.875rem', 1),
  p: ({ children }) => (
    <Box component="p" sx={{ m: 0, mb: 1, '&:last-child': { mb: 0 } }}>{children}</Box>
  ),
  ul: ({ children }) => <Box component="ul" sx={{ pl: 2.5, my: 0.75, '& li': { mb: 0.375 }, '& li > p': { mb: 0.25 } }}>{children}</Box>,
  ol: ({ children }) => <Box component="ol" sx={{ pl: 2.75, my: 0.75, '& li': { mb: 0.375 }, '& li > p': { mb: 0.25 } }}>{children}</Box>,
  li: ({ children }) => <Box component="li" sx={{ pl: 0.25, '&::marker': { color: 'text.secondary' } }}>{children}</Box>,
  pre: CodeBlock,
  code: ({ children }) => (
    <Box component="code" sx={{ fontFamily: MONO, fontSize: '0.85em', px: 0.5, py: '1px', borderRadius: 1, bgcolor: 'action.selected', wordBreak: 'break-word' }}>
      {children}
    </Box>
  ),
  a: MdLink,
  blockquote: ({ children }) => (
    <Box component="blockquote" sx={{ m: 0, my: 1, pl: 1.5, borderLeft: 3, borderColor: 'divider', color: 'text.secondary' }}>
      {children}
    </Box>
  ),
  hr: () => <Box component="hr" sx={{ border: 0, borderTop: 1, borderColor: 'divider', my: 1.5 }} />,
  strong: ({ children }) => <Box component="strong" sx={{ fontWeight: 650 }}>{children}</Box>,
  table: TableBlock,
  thead: ({ children }) => <thead>{children}</thead>,
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: Row,
  th: (props) => <Cell {...props} isHeader />,
  td: (props) => <Cell {...props} />,
  img: () => null,
};

const REMARK = [remarkGfm];

// Montants : pas de retour à la ligne au milieu de « 8 091 € » (espaces insécables).
const tidyNumbers = (text) => text
  .replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u202f')
  .replace(/(\d) (?=(?:€|EUR|FCFA|XAF|XOF|CFA|%)(?![A-Za-z]))/g, '$1\u00a0');

/**
 * Markdown de l'assistant. `streaming` ferme les marqueurs ouverts et ajoute
 * un curseur clignotant après le dernier bloc.
 */
const ChatMarkdown = ({ content, streaming = false, dense = false }) => {
  const text = useMemo(
    () => tidyNumbers(normalizeMarkdown(streaming ? closeOpenMarkdown(content || '') : (content || ''))),
    [content, streaming],
  );
  if (!text) return null;
  return (
    <Box
      className={streaming ? 'md-streaming' : undefined}
      sx={{
        fontSize: dense ? '0.8125rem' : { xs: '0.9rem', sm: '0.875rem' },
        lineHeight: 1.6,
        color: 'text.primary',
        wordBreak: 'break-word',
        '& > :first-of-type': { mt: 0 },
        ...(streaming ? {
          '& > :last-child::after': {
            content: '""',
            display: 'inline-block',
            width: '0.5em',
            height: '1em',
            ml: '2px',
            verticalAlign: '-0.15em',
            bgcolor: 'text.primary',
            opacity: 0.6,
            animation: 'mdCaret 1s steps(2) infinite',
          },
          '@keyframes mdCaret': { '0%': { opacity: 0.6 }, '100%': { opacity: 0 } },
        } : {}),
      }}
    >
      <ReactMarkdown components={markdownComponents} remarkPlugins={REMARK}>
        {text}
      </ReactMarkdown>
    </Box>
  );
};

export default memo(ChatMarkdown);
