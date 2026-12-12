// Pre-chargement du catalogue pour le hors ligne. Les listes du serveur sont
// paginees (25 par page) : sans ce pre-chargement, seuls les 25 premiers
// clients / produits / fournisseurs seraient connus hors ligne, et les listes
// d'entrepots et de categories seraient vides.
//
// prefetchCatalogue() parcourt toutes les pages (plafond de securite) et met
// le tout en cache. Limite a une fois toutes les 15 minutes, un seul appel a
// la fois, ne leve jamais d'erreur.

import { clientsAPI, productsAPI, suppliersAPI, warehousesAPI, productCategoriesAPI } from '../api';
import { cacheList, readList } from './cache';
import { getOffline } from './connectivity';
import { isNetworkError } from './index';

const PREFETCH_KEY = 'procura_prefetch_at';
const PREFETCH_TOKEN_KEY = 'procura_prefetch_tok';
const MIN_INTERVAL_MS = 15 * 60 * 1000;
const MAX_PAGES = 40;

// Entites paginees du catalogue
const PAGED = [
  ['clients', clientsAPI],
  ['products', productsAPI],
  ['suppliers', suppliersAPI],
];

// Listes d'options (petites, mais pagination possible elle aussi)
const OPTIONS = [
  ['warehouses', warehousesAPI],
  ['productCategories', productCategoriesAPI],
];

const pickItems = (data) => (Array.isArray(data) ? data : (Array.isArray(data?.results) ? data.results : null));

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage bloque */ } };

// Signature courte du compte connecte : un changement de compte relance le
// pre-chargement sans attendre la fin du delai.
const tokenSig = (token) => String(token || '').slice(-12);

/**
 * Lit toutes les pages d'une liste. Retourne { items, complete } :
 * complete=false si une page a echoue ou si le plafond est atteint.
 */
async function fetchAllPages(api) {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await api.list(page > 1 ? { page } : undefined);
    const data = res?.data;
    const chunk = pickItems(data);
    if (!chunk) return { items, complete: false };
    items.push(...chunk);
    // Reponse non paginee (tableau) ou derniere page
    if (Array.isArray(data) || !data?.next) return { items, complete: true };
  }
  return { items, complete: false };
}

async function prefetchEntity(entity, api) {
  try {
    const { items, complete } = await fetchAllPages(api);
    if (items.length || complete) await cacheList(entity, items, { complete });
  } catch (e) {
    // 403 : module desactive pour ce compte ; reseau : on reessaiera plus tard
    if (e?.response?.status !== 403) console.warn('[offline] prefetch', entity, e?.message || e);
  }
}

let inflight = null;

/**
 * Pre-charge clients, produits, fournisseurs, entrepots et categories.
 * Ne fait rien hors ligne, sans utilisateur connecte, ou si deja fait il y a
 * moins de 15 minutes (sauf { force: true }). Ne leve jamais d'erreur.
 */
export function prefetchCatalogue({ force = false } = {}) {
  if (inflight) return inflight;
  try {
    const token = lsGet('authToken');
    if (!token || getOffline()) return Promise.resolve(false);
    const last = Number(lsGet(PREFETCH_KEY) || 0);
    const sameAccount = lsGet(PREFETCH_TOKEN_KEY) === tokenSig(token);
    if (!force && sameAccount && last && Date.now() - last < MIN_INTERVAL_MS) return Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }

  inflight = (async () => {
    try {
      const token = lsGet('authToken');
      for (const [entity, api] of [...PAGED, ...OPTIONS]) {
        // Deconnexion ou coupure en cours de route : on s'arrete
        if (!lsGet('authToken') || lsGet('authToken') !== token || getOffline()) return false;
        await prefetchEntity(entity, api);
      }
      // Logo de l'entreprise : imprimable / PDF hors ligne
      try { await (await import('../printLogo')).getPrintLogo(); } catch { /* facultatif */ }
      lsSet(PREFETCH_KEY, String(Date.now()));
      lsSet(PREFETCH_TOKEN_KEY, tokenSig(token));
      return true;
    } catch (e) {
      console.warn('[offline] prefetchCatalogue', e?.message || e);
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Options en cache pour une entite (ex. 'warehouses', 'productCategories'). */
export async function readCachedOptions(entity) {
  try {
    const items = await readList(entity);
    return (items || []).filter((it) => !it._movedTo);
  } catch {
    return [];
  }
}

/**
 * Charge une liste d'options (entrepots, categories...) : serveur si
 * joignable (resultat mis en cache), sinon dernier etat connu.
 * Retourne toujours un tableau ; les erreurs applicatives (403...) sont
 * relancees pour que l'ecran garde son comportement habituel.
 *
 * @param {string} entity
 * @param {() => Promise<any>} apiCall  appel API renvoyant {data}
 */
export async function loadOptionsWithCache(entity, apiCall) {
  if (getOffline()) return readCachedOptions(entity);
  try {
    const res = await apiCall();
    const items = pickItems(res?.data) || [];
    const complete = Array.isArray(res?.data) || (!res?.data?.next && !res?.data?.previous);
    cacheList(entity, items, { complete });
    return items;
  } catch (e) {
    if (getOffline() || isNetworkError(e)) return readCachedOptions(entity);
    throw e;
  }
}
