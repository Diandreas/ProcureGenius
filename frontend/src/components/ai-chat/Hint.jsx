import React from 'react';
import { Tooltip } from '@mui/material';

const TOUCH = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(hover: none)').matches;

/**
 * Infobulle désactivée sur écran tactile : sur téléphone elle restait affichée
 * après un appui (focus). Les boutons gardent leur aria-label.
 */
const Hint = ({ title, children, ...rest }) => (TOUCH || !title ? children : (
  <Tooltip title={title} enterDelay={400} {...rest}>{children}</Tooltip>
));

export default Hint;
