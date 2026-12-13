// Logo de l'entreprise pour les documents imprimes / PDF generes sur l'appareil.
//
// Le logo est memorise par compte en data URL PNG : il reste disponible hors
// ligne et s'affiche sans attente au moment d'imprimer. Il est normalise via un
// canvas (PNG, 600 px de large maximum) pour que :
//  - les gros fichiers ne soient pas ignores ni ne saturent le stockage local ;
//  - les formats que @react-pdf ne lit pas (WebP, SVG, GIF) fonctionnent aussi.

import { loadOrgSettings, loadForAccount, saveForAccount } from './offline/orgCache';
import { BACKEND_ROOT } from './api';

const KEY = 'print_logo';
const MAX_W = 600;
const MAX_H = 300;

const toDataUrl = (blob) => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(blob);
});

async function normalise(blob) {
  try {
    const src = await toDataUrl(blob);
    if (!src) return null;
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = src;
    });
    const w0 = img.naturalWidth || img.width || MAX_W;
    const h0 = img.naturalHeight || img.height || MAX_H;
    const scale = Math.min(1, MAX_W / w0, MAX_H / h0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    // Canvas indisponible : PNG/JPEG d'origine si raisonnable
    if (blob.size < 600000 && /png|jpe?g/i.test(blob.type)) return toDataUrl(blob);
    return null;
  }
}

/** URL du logo dans des reglages d'organisation (snake_case ou camelCase). */
export function logoUrlFrom(settings) {
  return settings?.company_logo || settings?.companyLogo || null;
}

/** Logo deja memorise sur l'appareil (synchrone, hors ligne). */
export function cachedPrintLogo(url) {
  const cached = loadForAccount(KEY);
  if (!cached?.data) return null;
  return !url || cached.url === url ? cached.data : null;
}

/**
 * Logo en data URL PNG, depuis le cache si l'URL n'a pas change, sinon
 * telecharge (3 s max). Hors ligne : dernier logo connu.
 */
export async function getPrintLogo(url = logoUrlFrom(loadOrgSettings())) {
  const cached = loadForAccount(KEY);
  if (!url) return null;
  if (cached?.url === url && cached.data) return cached.data;
  try {
    const abs = /^(https?:|data:|blob:)/i.test(url) ? url : `${BACKEND_ROOT || ''}${url}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const blob = await fetch(abs, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.blob() : null))
      .finally(() => clearTimeout(timer));
    if (!blob || !/^image\//i.test(blob.type || 'image/')) return cached?.data || null;
    const data = await normalise(blob);
    if (data) {
      try { saveForAccount(KEY, { url, data }); } catch { /* stockage plein : garde en memoire */ }
      return data;
    }
    return cached?.data || null;
  } catch {
    return cached?.data || null;
  }
}
