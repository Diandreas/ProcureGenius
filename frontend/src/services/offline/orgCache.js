// Reglages de l'organisation memorises sur l'appareil (devise, identite du
// vendeur pour les PDF...). Hors ligne, l'app garde la bonne devise et un PDF
// de facture complet. Range sous le jeton du compte : un autre compte sur le
// meme appareil ne lit jamais ces valeurs.

const KEY = 'procura_org_settings';

const owner = () => {
  try { return (localStorage.getItem('authToken') || '').slice(-12); } catch { return ''; }
};

/** Memorise les reglages de l'organisation (reponse de /accounts/organization/settings/). */
export function saveOrgSettings(data) {
  if (!data || typeof data !== 'object') return;
  try { localStorage.setItem(KEY, JSON.stringify({ owner: owner(), data })); } catch { /* stockage plein */ }
}

/** Derniers reglages connus pour le compte connecte, ou null. */
export function loadOrgSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    return raw && raw.owner === owner() ? raw.data : null;
  } catch {
    return null;
  }
}

/** Devise memorisee pour le compte connecte, ou null. */
export function cachedCurrency() {
  const d = loadOrgSettings();
  return d ? (d.defaultCurrency || d.default_currency || null) : null;
}

// Meme principe pour d'autres reponses utiles hors ligne (ex. reglages de l'app).
export function saveForAccount(key, data) {
  try { localStorage.setItem(`procura_${key}`, JSON.stringify({ owner: owner(), data })); } catch { /* ignore */ }
}
export function loadForAccount(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(`procura_${key}`) || 'null');
    return raw && raw.owner === owner() ? raw.data : null;
  } catch {
    return null;
  }
}
