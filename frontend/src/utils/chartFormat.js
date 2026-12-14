/**
 * Formats d'axes communs aux graphiques : dates ISO lisibles en français.
 * « 2026-11-14 » -> « 14/11 » ; « 2026-11 » -> « nov. 26 ». Les autres valeurs sont rendues telles quelles.
 */
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export const formatAxisDate = (v) => {
  if (typeof v !== 'string') return v;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}`;
  m = v.match(/^(\d{4})-(\d{2})$/);
  if (m) return `${MOIS[Number(m[2]) - 1] || m[2]} ${m[1].slice(2)}`;
  return v;
};

/** Date complète pour les infobulles : « 14/11/2026 ». */
export const formatTooltipDate = (v) => {
  if (typeof v !== 'string') return v;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : formatAxisDate(v);
};
