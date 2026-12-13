import React, { forwardRef, memo, useImperativeHandle, useRef, useState } from 'react';
import {
  Box, IconButton, InputBase, ListItemIcon, ListItemText, Menu, MenuItem, useMediaQuery, useTheme,
} from '@mui/material';
import { Add, ArrowUpward, Stop, Mic, DocumentScanner, Assignment } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import Hint from './Hint';

/**
 * Zone de saisie du chat. L'état du texte est local : taper ne re-rend pas la
 * conversation. Le champ reste actif pendant la génération (on peut préparer
 * la question suivante) ; seul l'envoi est bloqué.
 */
const Composer = forwardRef(({ loading, onSend, onStop, onVoice, onImport, onPendingImports, onFocusChange }, ref) => {
  const { t } = useTranslation(['aiChat', 'common']);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [text, setText] = useState('');
  const [menuAnchor, setMenuAnchor] = useState(null);
  const inputRef = useRef(null);

  useImperativeHandle(ref, () => ({
    setText: (v) => setText(v || ''),
    getText: () => text,
    focus: () => inputRef.current?.focus(),
  }), [text]);

  const canSend = !loading && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    const value = text.trim();
    setText('');
    onSend(value);
  };

  return (
    <Box
      component="form"
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      sx={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 0.5,
        p: 0.5,
        pl: 0.5,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1.5,
        bgcolor: 'background.paper',
        transition: 'border-color .15s',
        '&:focus-within': { borderColor: 'primary.main' },
      }}
    >
      <Hint title={t('aiChat:chat.composer.more')}>
        <IconButton
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          aria-label={t('aiChat:chat.composer.more')}
          aria-haspopup="menu"
          aria-expanded={!!menuAnchor}
          sx={{ width: 38, height: 38, borderRadius: 1, color: 'text.secondary', flexShrink: 0 }}
        >
          <Add sx={{ fontSize: 22 }} />
        </IconButton>
      </Hint>
      <Menu
        anchorEl={menuAnchor}
        open={!!menuAnchor}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        MenuListProps={{ dense: true }}
      >
        <MenuItem onClick={() => { setMenuAnchor(null); onImport(); }} sx={{ minHeight: 40 }}>
          <ListItemIcon><DocumentScanner fontSize="small" /></ListItemIcon>
          <ListItemText primaryTypographyProps={{ fontSize: '0.875rem' }}>{t('aiChat:chatPage.importDocument')}</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => { setMenuAnchor(null); onPendingImports(); }} sx={{ minHeight: 40 }}>
          <ListItemIcon><Assignment fontSize="small" /></ListItemIcon>
          <ListItemText primaryTypographyProps={{ fontSize: '0.875rem' }}>{t('aiChat:chatPage.pendingImports')}</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => { setMenuAnchor(null); onVoice(); }} sx={{ minHeight: 40 }}>
          <ListItemIcon><Mic fontSize="small" /></ListItemIcon>
          <ListItemText primaryTypographyProps={{ fontSize: '0.875rem' }}>{t('aiChat:chat.composer.voice')}</ListItemText>
        </MenuItem>
      </Menu>

      <InputBase
        inputRef={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => onFocusChange?.(true)}
        onBlur={() => onFocusChange?.(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isMobile) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={t('aiChat:chat.composer.placeholder')}
        inputProps={{ 'aria-label': t('aiChat:chat.composer.label'), enterKeyHint: isMobile ? 'enter' : 'send' }}
        multiline
        maxRows={isMobile ? 4 : 8}
        sx={{
          flex: 1,
          minWidth: 0,
          alignSelf: 'center',
          py: 0.875,
          px: 0.5,
          fontSize: { xs: '1rem', sm: '0.9rem' }, // 16 px sur téléphone : pas de zoom iOS au focus
          lineHeight: 1.5,
          '& textarea::placeholder': { color: 'text.secondary', opacity: 0.8 },
        }}
      />

      {(() => {
        // Un seul bouton dont le rôle change (micro -> envoyer -> arrêter) : pas de
        // démontage, donc pas d'infobulle orpheline ni de perte de focus au clic.
        const mode = loading ? 'stop' : (text.trim() ? 'send' : 'mic');
        const label = mode === 'stop' ? t('aiChat:input.stop') : mode === 'send' ? t('aiChat:input.send') : t('aiChat:chat.composer.voice');
        const filled = mode !== 'mic';
        return (
          <Hint title={label}>
            <IconButton
              type={mode === 'send' ? 'submit' : 'button'}
              onClick={mode === 'stop' ? onStop : mode === 'mic' ? onVoice : undefined}
              aria-label={label}
              sx={{
                width: 38,
                height: 38,
                borderRadius: 1,
                flexShrink: 0,
                bgcolor: mode === 'stop' ? 'text.primary' : mode === 'send' ? 'primary.main' : 'transparent',
                color: filled ? (mode === 'stop' ? 'background.paper' : 'primary.contrastText') : 'text.secondary',
                ...(filled ? { '&:hover': { bgcolor: mode === 'stop' ? 'text.secondary' : 'primary.dark' } } : {}),
              }}
            >
              {mode === 'stop' ? <Stop sx={{ fontSize: 20 }} /> : mode === 'send' ? <ArrowUpward sx={{ fontSize: 20 }} /> : <Mic sx={{ fontSize: 21 }} />}
            </IconButton>
          </Hint>
        );
      })()}
    </Box>
  );
});

Composer.displayName = 'Composer';
export default memo(Composer);
