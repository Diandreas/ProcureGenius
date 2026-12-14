// Logo de l'entreprise pour les documents imprimes / PDF generes sur l'appareil.
//
// Le logo est memorise par compte en data URL PNG : il reste disponible hors
// ligne et s'affiche sans attente au moment d'imprimer. Il est normalise via un
// canvas (PNG, 600 px de large maximum) pour que :
//  - les gros fichiers ne soient pas ignores ni ne saturent le stockage local ;
//  - les formats que @react-pdf ne lit pas (WebP, SVG, GIF) fonctionnent aussi ;
//  - les marges vides autour du dessin (fond blanc ou transparent) soient
//    rognees : sinon le logo parait minuscule une fois mis a l'echelle.
// logoLayout() indique comment le placer : a cote du nom (carre / rond) ou
// au-dessus (logo large), meme regle que les PDF du serveur.

import { loadOrgSettings, loadForAccount, saveForAccount } from './offline/orgCache';
import { BACKEND_ROOT } from './api';

const KEY = 'print_logo';
const MAX_W = 600;
const MAX_H = 300;
// Version de la normalisation : un logo memorise par une version precedente
// (sans rognage) est retraite depuis sa copie locale, meme hors ligne.
const VERSION = 2;

const toDataUrl = (blob) => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(blob);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const i = new Image();
  i.onload = () => resolve(i);
  i.onerror = reject;
  i.src = src;
});

// Cadre du dessin : pixels differents du fond (couleur du coin haut-gauche,
// ou transparence). null si rien a rogner.
function contentBox(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  const px = (x, y) => { const o = (y * w + x) * 4; return [data[o], data[o + 1], data[o + 2], data[o + 3]]; };
  const bg = px(0, 0);
  const transparentBg = bg[3] < 16;
  // Seul un fond blanc (ou presque) ou transparent est rogne : un logo plein
  // cadre (carre de couleur avec texte blanc) garde son fond.
  if (!transparentBg && !(bg[3] > 240 && bg[0] > 230 && bg[1] > 230 && bg[2] > 230)) return null;
  // Les quatre coins doivent etre du fond (sinon le dessin touche le bord)
  const sameBg = (c) => (transparentBg
    ? c[3] < 16
    : c[3] > 240 && Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) <= 48);
  if (![px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)].every(sameBg)) return null;
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      const a = data[o + 3];
      const ink = transparentBg
        ? a > 16
        : (a > 16 && (Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]) > 48 || Math.abs(a - bg[3]) > 48));
      if (ink) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  // Petite marge de respiration (2 %) autour du dessin
  const pad = Math.round(Math.max(w, h) * 0.02);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  if (cw >= w * 0.97 && ch >= h * 0.97) return null;
  return { x: x0, y: y0, w: cw, h: ch };
}

async function normaliseSrc(src) {
  const img = await loadImage(src);
  const w0 = img.naturalWidth || img.width || MAX_W;
  const h0 = img.naturalHeight || img.height || MAX_H;
  // 1. dessin a une taille de travail raisonnable
  const work = Math.min(1, 1200 / w0, 1200 / h0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * work));
  canvas.height = Math.max(1, Math.round(h0 * work));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  // 2. rognage des marges vides (ignore si la lecture des pixels echoue)
  let box = null;
  try { box = contentBox(ctx, canvas.width, canvas.height); } catch { box = null; }
  const sx = box ? box.x : 0;
  const sy = box ? box.y : 0;
  const sw = box ? box.w : canvas.width;
  const sh = box ? box.h : canvas.height;
  // 3. mise a l'echelle finale (600 x 300 px maximum)
  const scale = Math.min(1, MAX_W / sw, MAX_H / sh);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(sw * scale));
  out.height = Math.max(1, Math.round(sh * scale));
  out.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

async function normalise(blob) {
  try {
    const src = await toDataUrl(blob);
    if (!src) return null;
    return await normaliseSrc(src);
  } catch {
    // Canvas indisponible : PNG/JPEG d'origine si raisonnable
    if (blob.size < 600000 && /png|jpe?g/i.test(blob.type)) return toDataUrl(blob);
    return null;
  }
}

/** Dimensions (px) d'un logo PNG en data URL, lues dans son en-tete ; null si inconnues. */
export function logoSize(dataUrl) {
  try {
    const m = /^data:image\/png;base64,(.+)$/i.exec(String(dataUrl || ''));
    if (!m) return null;
    const bin = atob(m[1].slice(0, 44));
    const u32 = (o) => ((bin.charCodeAt(o) << 24) | (bin.charCodeAt(o + 1) << 16)
      | (bin.charCodeAt(o + 2) << 8) | bin.charCodeAt(o + 3)) >>> 0;
    const w = u32(16);
    const h = u32(20);
    return w > 0 && h > 0 ? { w, h } : null;
  } catch {
    return null;
  }
}

/** 'stack' : logo large (ratio > 1,8) place au-dessus du nom ; 'side' : a cote. */
export function logoLayout(dataUrl) {
  const size = logoSize(dataUrl);
  return size && size.w / size.h > 1.8 ? 'stack' : 'side';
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
  if (cached?.url === url && cached.data) {
    if (cached.v === VERSION) return cached.data;
    // Logo memorise par une version precedente : retraite depuis la copie locale
    try {
      const data = await normaliseSrc(cached.data);
      if (data) {
        try { saveForAccount(KEY, { url, data, v: VERSION }); } catch { /* stockage plein */ }
        return data;
      }
    } catch { /* garde la copie existante */ }
    return cached.data;
  }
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
      try { saveForAccount(KEY, { url, data, v: VERSION }); } catch { /* stockage plein : garde en memoire */ }
      return data;
    }
    return cached?.data || null;
  } catch {
    return cached?.data || null;
  }
}
