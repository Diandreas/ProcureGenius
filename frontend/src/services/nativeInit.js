// Initialisation de l'experience native (Capacitor) : status bar, splash,
// bouton retour Android. Appele une fois au demarrage (main.jsx), no-op en web.

import { isNativePlatform } from '../utils/platform';
import { startSyncEngine, syncNow } from './offline/syncEngine';
import { startConnectivityWatch, checkConnectivity, onConnectivityChange } from './offline/connectivity';
import { prefetchCatalogue } from './offline/prefetch';
import { BACKEND_ROOT } from './api';

const THEME_BG = '#e0e5ec'; // fond neumorphique clair de l'app

// En natif, l'app est servie depuis https://localhost : tout appel
// window.fetch('/api/...') taperait localhost (et recevrait le index.html au
// lieu du JSON). On patche fetch UNE fois pour reecrire ces URLs vers le
// backend en ligne. Couvre tous les fetch directs du code (onboarding,
// permissions, settings, tutoriel...) sans les modifier un par un.
export function patchFetchForNative() {
  if (!isNativePlatform()) return;
  if (!BACKEND_ROOT || typeof window === 'undefined' || window.__procuraFetchPatched) return;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    try {
      if (typeof input === 'string' && input.startsWith('/api')) {
        return originalFetch(`${BACKEND_ROOT}${input}`, init);
      }
      if (input instanceof Request && input.url && input.url.startsWith('/api')) {
        return originalFetch(new Request(`${BACKEND_ROOT}${input.url}`, input), init);
      }
    } catch { /* fallback ci-dessous */ }
    return originalFetch(input, init);
  };
  window.__procuraFetchPatched = true;
}

// Masque le splash natif. A appeler une fois l'interface React rendue (sinon
// on voit un ecran blanc entre le splash et l'app).
export async function hideSplash() {
  if (!isNativePlatform()) return;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch { /* ignore */ }
  confirmLiveUpdate();
}

// Mises à jour à distance (Capgo, auto-hébergé sur procura.mirlab.cloud) :
// l'interface React s'est affichée, donc cette version des écrans fonctionne.
// Sans cet appel dans les 15 s, le plugin revient tout seul à la version
// précédente au prochain lancement (retour arrière automatique).
async function confirmLiveUpdate() {
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
  } catch { /* plugin absent (ancienne app) */ }
}

// Mode hors ligne (natif et navigateur) : detection fiable de la connectivite
// (ping backend), base locale, et synchro automatique au retour du reseau.
export function initOffline() {
  startConnectivityWatch();
  // La base locale s'ouvre a la demande, une fois l'utilisateur connu (store.js)
  startSyncEngine();
  // App native remise au premier plan : on reverifie la connexion et on envoie
  // tout de suite ce qui attend (sans attendre la prochaine verification).
  if (isNativePlatform()) {
    import('@capacitor/app').then(({ App }) => {
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) checkConnectivity().then((ok) => { if (ok) syncNow(); });
      });
    }).catch(() => { /* plugin absent */ });
  }
  schedulePrefetch();
}

// Pre-chargement du catalogue complet (toutes les pages) pour le hors ligne :
// quelques secondes apres le demarrage, apres chaque synchro, et au retour du
// reseau. prefetchCatalogue() se limite lui-meme (15 min, un appel a la fois).
let prefetchScheduled = false;
function schedulePrefetch() {
  if (prefetchScheduled || typeof window === 'undefined') return;
  prefetchScheduled = true;
  let timer = null;
  const later = (ms, opts) => {
    clearTimeout(timer);
    timer = setTimeout(() => { prefetchCatalogue(opts).catch(() => {}); }, ms);
  };
  later(5000);
  // Verification periodique (sans cout si deja fait) : couvre la connexion
  // d'un utilisateur apres le demarrage et le delai de 15 min ecoule.
  setInterval(() => { prefetchCatalogue().catch(() => {}); }, 60 * 1000);
  // Apres une synchro (ids provisoires remplaces) : rafraichit si le delai est passe
  window.addEventListener('procura-offline-synced', () => later(3000));
  let wasOnline = null;
  onConnectivityChange((isOnline) => {
    // onConnectivityChange appelle tout de suite le callback : on ignore l'etat initial
    if (wasOnline === false && isOnline) later(4000);
    wasOnline = isOnline;
  });
}

export async function initNativeApp() {
  if (!isNativePlatform()) return;

  // (patchFetchForNative et initOffline sont appeles tres tot depuis main.jsx)

  // --- Status bar : texte sombre sur fond clair, assortie au theme ---
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Light }); // icones sombres
    // Overlay : le contenu remonte sous la status bar ; les paddings
    // env(safe-area-inset-top) gerent l'espacement (sinon ils valent 0).
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  } catch { /* plugin absent : ignore */ }

  // (le splash est masque par hideSplash() une fois React rendu — voir App.jsx)

  // --- Bouton retour Android : ne ferme plus l'app brutalement ---
  try {
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', ({ canGoBack }) => {
      // Sur les ecrans racines (login/dashboard), on minimise l'app au lieu
      // de la fermer net ; ailleurs on revient en arriere.
      const path = window.location.pathname;
      const rootPaths = ['/login', '/dashboard', '/landing', '/'];
      if (canGoBack && !rootPaths.includes(path)) {
        window.history.back();
      } else {
        App.minimizeApp().catch(() => {});
      }
    });
  } catch { /* ignore */ }
}
