// Periode des fetes : du 1er decembre au 10 janvier.
// « noel » jusqu'au 30 decembre, puis « nouvelAn » (31 decembre -> 10 janvier).
// Desactivable par l'utilisateur (localStorage), pour toute la saison.

const OFF_KEY = 'procura_festive_off';

export function festiveSeason(date = new Date()) {
  const m = date.getMonth(); // 0 = janvier
  const d = date.getDate();
  if (m === 11 && d <= 30) return { kind: 'noel', year: date.getFullYear() + 1 };
  if (m === 11 && d === 31) return { kind: 'nouvelAn', year: date.getFullYear() + 1 };
  if (m === 0 && d <= 10) return { kind: 'nouvelAn', year: date.getFullYear() };
  return null;
}

// Identifiant de saison (ex. « 2026-2027 ») pour que « masquer » ne vaille qu'une saison
function seasonId(date = new Date()) {
  const y = date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear();
  return `${y}-${y + 1}`;
}

export function festiveDisabled() {
  try { return localStorage.getItem(OFF_KEY) === seasonId(); } catch { return false; }
}

export function disableFestive() {
  try { localStorage.setItem(OFF_KEY, seasonId()); } catch { /* ignore */ }
  try { window.dispatchEvent(new Event('procura-festive-change')); } catch { /* ignore */ }
}

/** Saison active et non desactivee, sinon null. */
export function activeFestive(date = new Date()) {
  if (festiveDisabled()) return null;
  return festiveSeason(date);
}
