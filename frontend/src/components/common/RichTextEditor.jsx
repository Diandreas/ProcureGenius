import React from 'react';
import { Box, Typography } from '@mui/material';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';

// Barre d'outils volontairement simple : l'essentiel pour une description de facture.
const MODULES = {
  toolbar: [
    [{ header: [3, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['link', 'clean'],
  ],
};
const FORMATS = ['header', 'bold', 'italic', 'underline', 'strike', 'list', 'bullet', 'link'];

/**
 * Éditeur de texte enrichi (gras, listes, titres…).
 * onChange(html, source) : source = 'user' quand c'est l'utilisateur qui tape.
 */
export default function RichTextEditor({ label, value, onChange, placeholder, minHeight = 110, helperText }) {
  return (
    <Box>
      {label && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, ml: 0.5 }}>
          {label}
        </Typography>
      )}
      <Box
        sx={{
          '& .ql-toolbar': { borderTopLeftRadius: 8, borderTopRightRadius: 8, borderColor: 'divider' },
          '& .ql-container': { borderBottomLeftRadius: 8, borderBottomRightRadius: 8, borderColor: 'divider', fontFamily: 'inherit', fontSize: '0.95rem' },
          '& .ql-editor': { minHeight },
          '& .ql-editor.ql-blank::before': { fontStyle: 'normal', color: 'text.disabled' },
        }}
      >
        <ReactQuill
          theme="snow"
          value={value || ''}
          onChange={(html, delta, source) => onChange(html, source)}
          modules={MODULES}
          formats={FORMATS}
          placeholder={placeholder}
        />
      </Box>
      {helperText && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, ml: 0.5 }}>
          {helperText}
        </Typography>
      )}
    </Box>
  );
}
