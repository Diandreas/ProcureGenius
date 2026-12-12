// Detection FIABLE de la connectivite reelle (au-dela de navigator.onLine, qui
// ment souvent : wifi sans internet, mode avion non reporte...). On teste un
// vrai aller-retour vers le backend (/api/v1/health/, leger, sans auth).
//
// - Une seule verification a la fois (les appels simultanes partagent le resultat).
// - Chaque requete de l'app renseigne l'etat : une reponse prouve qu'on est en
//   ligne ; une requete sans reponse declenche une verification immediate, et
//   un echec confirme suffit alors pour passer hors ligne (~2 s au lieu de 20 s).
// - Sonde periodique seulement pour un utilisateur connecte, onglet visible.

import { BACKEND_ROOT, onApiNetworkResult } from '../api';

let online = (typeof navigator !== 'undefined') ? navigator.onLine !== false : true;
let lastChange = Date.now();
const listeners = new Set();

export const getOnline = () => online;
export const getOffline = () => !online;
/** Date (ms) du dernier changement d'etat. */
export const getLastConnectivityChange = () => lastChange;

export function onConnectivityChange(cb) {
  listeners.add(cb);
  cb(online);
  return () => listeners.delete(cb);
}

function setOnline(v) {
  if (online === v) return;
  online = v;
  lastChange = Date.now();
  listeners.forEach((cb) => { try { cb(online); } catch { /* ignore */ } });
}

const PROBE_TIMEOUT = 6000;
let inflight = null;
let failures = 0;

async function probe() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT);
  try {
    // Toute reponse HTTP (meme 5xx d'un proxy) prouve que le reseau passe ;
    // seul un echec de fetch (pas de reponse) compte comme hors ligne.
    await fetch(`${BACKEND_ROOT || ''}/api/v1/health/`, { method: 'GET', signal: ctrl.signal, cache: 'no-store' });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Verifie la connexion et met a jour l'etat.
 * @param {{confirmed?: boolean}} opts  confirmed : une requete de l'app vient
 *   deja d'echouer, un seul echec de sonde suffit pour passer hors ligne.
 * @returns {Promise<boolean>} true si en ligne
 */
export function checkConnectivity({ confirmed = false } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setOnline(false);
    return Promise.resolve(false);
  }
  if (inflight) return inflight;
  inflight = probe().then((ok) => {
    if (ok) {
      failures = 0;
      setOnline(true);
      return true;
    }
    failures += 1;
    // Connexions lentes (3G) : sans signal d'une requete de l'app, il faut deux
    // echecs de suite avant de se declarer hors ligne.
    if (confirmed || failures >= 2) setOnline(false);
    else setTimeout(() => { checkConnectivity(); }, 2500);
    return false;
  }).finally(() => { inflight = null; });
  return inflight;
}

const isLoggedIn = () => {
  try { return Boolean(localStorage.getItem('authToken')); } catch { return false; }
};

// Surveille les changements navigateur + requetes de l'app + sonde periodique.
let watching = false;
export function startConnectivityWatch() {
  if (typeof window === 'undefined' || watching) return;
  watching = true;
  window.addEventListener('online', () => checkConnectivity());
  window.addEventListener('offline', () => setOnline(false));
  onApiNetworkResult((ok) => {
    if (ok) { failures = 0; setOnline(true); } else if (online) checkConnectivity({ confirmed: true });
  });
  if (isLoggedIn()) checkConnectivity();
  // Hors ligne : on re-sonde souvent (retour du reseau vite detecte) ;
  // en ligne : toutes les 15 s suffisent, les requetes de l'app font le reste.
  let elapsed = 0;
  setInterval(() => {
    elapsed += 5;
    if (document.visibilityState === 'hidden' || !isLoggedIn()) return;
    if (!online || elapsed >= 15) { elapsed = 0; checkConnectivity(); }
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isLoggedIn()) checkConnectivity();
  });
}
