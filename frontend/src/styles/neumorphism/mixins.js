// Neumorphisme premium : ombres douces et diffuses, teinte froide subtile
// (bleu-gris #cdd4e0) côté ombre — plus raffiné qu'un gris plat. Le highlight
// reste blanc pur. Plus de blur pour un rendu soyeux, offsets modérés.
export const getNeumorphicShadow = (mode, type = 'medium') => {
  const shadows = {
    light: {
      soft: '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)',
      medium: '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)',
      strong: '0 8px 24px rgba(15,23,42,0.08), 0 0 0 1px rgba(15,23,42,0.06)',
      inset: 'inset 0 0 0 1px rgba(15,23,42,0.08)',
      insetMedium: 'inset 0 0 0 1px rgba(15,23,42,0.08)',
    },
    dark: {
      soft: '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
      medium: '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
      strong: '0 8px 24px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06)',
      inset: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
      insetMedium: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
    },
  };

  return shadows[mode][type];
};

// Survol : l'élément « se rapproche » (ombre resserrée + légère montée)
export const getNeumorphicHover = (mode) => ({
  boxShadow: mode === 'light'
    ? '0 1px 2px rgba(15,23,42,0.04), 0 0 0 1px rgba(15,23,42,0.07)'
    : '0 1px 2px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)',
  transform: 'translateY(-2px)',
});

// Pressé : enfoncement doux (inset)
export const getNeumorphicActive = (mode) => ({
  boxShadow: mode === 'light'
    ? 'inset 0 0 0 1px rgba(15,23,42,0.08)'
    : 'inset 0 0 0 1px rgba(255,255,255,0.08)',
  transform: 'translateY(0)',
});

export const getNeumorphicFocus = (mode, color = '#2563eb') => {
  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
      : '37, 99, 235';
  };

  return {
    boxShadow: `0 0 0 3px rgba(${hexToRgb(color)}, 0.2), ${getNeumorphicShadow(mode, 'soft')}`,
  };
};

// Styles de base pour un élément neumorphique
export const getNeumorphicBase = (mode) => ({
  background: mode === 'light' ? '#eef1f6' : '#1e2530',
  boxShadow: getNeumorphicShadow(mode, 'medium'),
  borderRadius: '20px',
  border: 'none',
  transition: 'box-shadow 0.35s cubic-bezier(0.22, 1, 0.36, 1), transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
});

// Styles pour boutons neumorphiques
export const getNeumorphicButton = (mode) => ({
  ...getNeumorphicBase(mode),
  borderRadius: '12px',
  boxShadow: getNeumorphicShadow(mode, 'soft'),
  '&:hover': getNeumorphicHover(mode),
  '&:active': getNeumorphicActive(mode),
});

// Styles pour inputs neumorphiques
export const getNeumorphicInput = (mode) => ({
  background: mode === 'light' ? '#eef1f6' : '#1e2530',
  boxShadow: getNeumorphicShadow(mode, 'inset'),
  borderRadius: '12px',
  border: 'none',
  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
});

// Styles pour cards neumorphiques
export const getNeumorphicCard = (mode) => ({
  ...getNeumorphicBase(mode),
  '&:hover': {
    boxShadow: getNeumorphicShadow(mode, 'soft'),
    transform: 'translateY(-2px)',
  },
});
