/**
 * Mixins de profondeur partagés.
 *
 * L'app était en néomorphisme intégral : double ombre claire/foncée
 * ('5px 5px 10px #c1c5cc, -5px -5px 10px #ffffff') sur absolument tout, avec
 * la même couleur pour le fond et les surfaces. Résultat : aucune hiérarchie
 * (un bouton avait la même profondeur qu'une carte), des champs "creusés"
 * peu lisibles, et un rendu global un peu terne/chargé.
 *
 * On garde EXACTEMENT la même API (mêmes noms de fonctions, mêmes clés
 * soft/medium/strong/inset/insetMedium) pour que tous les appels existants
 * continuent de marcher sans modification — seul le langage visuel change :
 * ombres douces et discrètes, portées vers le bas, comme une vraie élévation.
 */

export const getNeumorphicShadow = (mode, type = 'medium') => {
  const shadows = {
    light: {
      // Langage Procura Santé : surfaces plates. « soft » et « medium » ne sont
      // plus qu'un filet 1px ; seule « strong » (éléments flottants) garde une ombre.
      soft: '0 0 0 1px #e2e8f0',
      medium: '0 0 0 1px #e2e8f0',
      strong: '0 8px 24px rgba(15, 23, 42, 0.10), 0 0 0 1px rgba(15, 23, 42, 0.06)',
      inset: 'inset 0 1px 2px rgba(15, 23, 42, 0.05)',
      insetMedium: 'inset 0 2px 4px rgba(15, 23, 42, 0.07)',
    },
    dark: {
      soft: '0 0 0 1px rgba(255, 255, 255, 0.08)',
      medium: '0 0 0 1px rgba(255, 255, 255, 0.08)',
      strong: '0 8px 24px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)',
      inset: 'inset 0 1px 2px rgba(0, 0, 0, 0.32)',
      insetMedium: 'inset 0 2px 4px rgba(0, 0, 0, 0.40)',
    },
  };

  return shadows[mode][type];
};

export const getNeumorphicHover = (mode) => ({
  boxShadow: getNeumorphicShadow(mode, 'medium'),
});

export const getNeumorphicActive = (mode) => ({
  boxShadow: getNeumorphicShadow(mode, 'inset'),
});

export const getNeumorphicFocus = (mode, color = '#2563eb') => {
  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
      : '37, 99, 235';
  };

  return {
    boxShadow: `0 0 0 3px rgba(${hexToRgb(color)}, 0.18)`,
  };
};

// Surface de base : une vraie surface posée sur le fond, pas un relief creusé.
export const getNeumorphicBase = (mode) => ({
  background: mode === 'light' ? '#ffffff' : '#111827',
  boxShadow: 'none',
  border: mode === 'light'
    ? '1px solid #e2e8f0'
    : '1px solid rgba(255, 255, 255, 0.08)',
  borderRadius: '6px',
  transition: 'box-shadow 0.2s ease, border-color 0.2s ease',
});

export const getNeumorphicButton = (mode) => ({
  ...getNeumorphicBase(mode),
  borderRadius: '4px',
  boxShadow: 'none',
  '&:hover': { borderColor: mode === 'light' ? '#cbd5e1' : 'rgba(255, 255, 255, 0.16)' },
  '&:active': getNeumorphicActive(mode),
});

export const getNeumorphicInput = (mode) => ({
  background: mode === 'light' ? '#ffffff' : '#111827',
  boxShadow: 'none',
  border: mode === 'light'
    ? '1px solid #cbd5e1'
    : '1px solid rgba(255, 255, 255, 0.16)',
  borderRadius: '4px',
  transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
});

export const getNeumorphicCard = (mode) => ({
  ...getNeumorphicBase(mode),
  '&:hover': {
    borderColor: mode === 'light' ? '#cbd5e1' : 'rgba(255, 255, 255, 0.16)',
  },
});
