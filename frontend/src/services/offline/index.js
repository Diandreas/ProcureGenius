// Point d'entree du module hors ligne + helpers utilises par les slices et
// les formulaires. Fonctionne dans l'app native (SQLite) et dans le
// navigateur (IndexedDB) : voir store.js.

import { cacheList, readList, cacheOne, readOne, getLastSync, removeFromCache, overlayLocal } from './cache';
import { initOfflineDb } from './db';
import { getStore } from './store';
import { enqueueMutation, newUuid, cancelPendingCreate, pendingMutations } from './mutationQueue';
import { getOffline } from './connectivity';

export { initOfflineDb, cacheList, readList, cacheOne, readOne, getLastSync };
export { newUuid, pendingCount } from './mutationQueue';
export { getOnline, getOffline, onConnectivityChange, checkConnectivity, startConnectivityWatch } from './connectivity';

/** Vrai si on est hors ligne. Detection fiable (ping backend), pas seulement
 *  navigator.onLine qui ment sur certains appareils (wifi sans internet, etc.). */
export const isOffline = () => getOffline();

/** Vrai si l'enregistrement n'existe encore que sur cet appareil. */
export const isLocalOnly = (record) => Boolean(record?._offline);

// Vrai si l'erreur vient du reseau ou d'un serveur injoignable, et non d'une
// erreur applicative (4xx). Couvre le cas « wifi sans internet ».
export const isNetworkError = (e) => {
  if (!e) return false;
  const st = e.response?.status;
  if (st) return st === 502 || st === 503 || st === 504;
  const msg = (e.message || '').toLowerCase();
  return e.code === 'ERR_NETWORK' || e.code === 'ECONNABORTED'
    || msg.includes('network') || msg.includes('failed to fetch') || msg.includes('timeout');
};

const PAGING_PARAMS = ['page', 'page_size', 'ordering'];
const isFiltered = (params) => Object.entries(params || {})
  .some(([k, v]) => !PAGING_PARAMS.includes(k) && v !== '' && v != null);

// Les alias (id provisoire -> id serveur) ne sont pas des enregistrements.
const visible = (items) => items.filter((it) => !it._movedTo);

const offlineList = (items) => ({ results: items, count: items.length, __offline: true });

// Recherche simple dans le cache (hors ligne, les filtres serveur ne sont pas dispo).
const searchLocal = (items, params) => {
  const q = String(params?.search || '').trim().toLowerCase();
  return q ? items.filter((it) => JSON.stringify(it).toLowerCase().includes(q)) : items;
};

// ─────────────────────────────────────────────────────────────────────────
// LECTURE avec cache
// ─────────────────────────────────────────────────────────────────────────

/**
 * Lecture d'une LISTE avec repli hors ligne.
 * - en ligne : appelle l'API, met le resultat en cache, le retourne (avec, en
 *   tete, ce qui a ete cree sur cet appareil et pas encore synchronise) ;
 * - hors ligne, ou reseau en echec : retourne la liste cachee.
 *
 * @param {string} entity       cle de cache (ex. 'clients')
 * @param {() => Promise<any>} apiCall  appel API renvoyant {data}
 * @param {(data:any)=>any[]} pick  extrait le tableau d'items de la reponse
 * @param {{params?: object}} opts  parametres de l'appel (filtres, page)
 */
export async function readListWithCache(entity, apiCall, pick = (d) => d?.results || d, opts = {}) {
  const page = Number(opts.params?.page || 1);
  if (isOffline()) {
    // Hors ligne tout le cache est sur la page 1 (pas de pages suivantes)
    return offlineList(page > 1 ? [] : searchLocal(visible(await readList(entity)), opts.params));
  }

  try {
    const res = await apiCall();
    const items = pick(res.data);
    if (!Array.isArray(items)) return res.data;
    const filtered = isFiltered(opts.params);
    const complete = !filtered && Array.isArray(res.data) || (!filtered && !res.data?.next && !res.data?.previous);
    cacheList(entity, items, { complete });
    // Affichage : saisies locales en attente appliquees par-dessus le serveur
    const { items: shown, hidden } = await overlayLocal(entity, items);
    const removed = items.length - shown.length;
    let local = [];
    if (!filtered && page <= 1) {
      // En tete : les creations faites sur l'appareil et pas encore envoyees
      const known = new Set(items.map((it) => String(it.id)));
      local = visible(await readList(entity)).filter((it) => it._pending === 'create' && !known.has(String(it.id)) && !hidden.has(String(it.id)));
    }
    if (!local.length && shown === items) return res.data;
    if (Array.isArray(res.data)) return [...local, ...shown];
    return { ...res.data, results: [...local, ...shown], count: (res.data.count ?? items.length) + local.length - removed };
  } catch (e) {
    if (isNetworkError(e)) {
      const items = page > 1 ? [] : searchLocal(visible(await readList(entity)), opts.params);
      if (items.length || page > 1) return offlineList(items);
    }
    throw e;
  }
}

// Suit un alias laisse par la synchro (id provisoire remplace par l'id serveur).
export async function resolveId(entity, id) {
  const cached = await readOne(entity, id);
  return cached?._movedTo || id;
}

/**
 * Lecture d'un DETAIL avec repli hors ligne.
 * @param {string} entity
 * @param {string|number} id
 * @param {(id) => Promise<any>} apiCall  recoit l'id (eventuellement remplace par l'id serveur)
 */
export async function readOneWithCache(entity, id, apiCall) {
  const realId = await resolveId(entity, id);
  const cached = await readOne(entity, realId);
  if (isOffline() || cached?._pending === 'create') {
    if (cached) return cached;
    if (isOffline()) throw Object.assign(new Error('Pas disponible hors ligne'), { code: 'ERR_NETWORK', offline: true });
  }
  try {
    const res = await apiCall(realId);
    // Copie du serveur + saisies locales encore en attente d'envoi
    if (res?.data) return await cacheOne(entity, res.data);
    return res?.data;
  } catch (e) {
    if (isNetworkError(e) && cached) return cached;
    throw e;
  }
}

// ─────────────────────────────────────────────────────────────────────────
// ECRITURE avec file hors ligne
// ─────────────────────────────────────────────────────────────────────────

// Pour l'affichage local : le client / fournisseur reference par son id est
// remplace par sa fiche en cache (le serveur, lui, recoit toujours l'id).
const LINKS = { invoices: ['client', 'clients'], purchaseOrders: ['supplier', 'suppliers'] };
async function forDisplay(entity, record) {
  const link = LINKS[entity];
  if (!link) return record;
  const [field, linked] = link;
  const ref = record[field];
  if (!ref || typeof ref === 'object') return record;
  const full = await readOne(linked, ref);
  return full ? { ...record, [field]: full, [`${field}_name`]: full.name } : record;
}

async function queueCreate(entity, data, key) {
  const id = data.id || newUuid();
  const now = new Date().toISOString();
  const record = { ...data, id, _offline: true, _pending: 'create', created_at: now, updated_at: now };
  const shown = await forDisplay(entity, record);
  await cacheOne(entity, shown, { raw: true });
  await enqueueMutation({ entity, op: 'create', recordId: id, payload: record, mutationId: key });
  return shown;
}

/**
 * Creation avec repli hors ligne.
 * - en ligne : appelle l'API (avec une cle d'idempotence), met en cache ;
 * - hors ligne, ou reseau coupe pendant l'envoi : l'objet est enregistre sur
 *   l'appareil (marque _offline) et la creation part a la synchro. La meme cle
 *   est reutilisee : si le serveur avait recu la premiere tentative, il ne
 *   cree pas de doublon.
 *
 * @param {string} entity
 * @param {object} data        corps de creation
 * @param {(d, config)=>Promise<any>} apiCall  (data, config axios) -> {data}
 * @param {{idempotencyKey?: string}} opts  cle fixe pour tout le formulaire :
 *   un deuxieme appui sur « Enregistrer » ne cree jamais de doublon.
 */
export async function createWithQueue(entity, data, apiCall, opts = {}) {
  const key = opts.idempotencyKey || newUuid();
  const config = { headers: { 'Idempotency-Key': key } };
  if (!(await getStore())) {
    const res = await apiCall(data, config);
    return res.data;
  }
  // Deja enregistre sur l'appareil avec cette cle (double appui) : meme objet
  const already = (await pendingMutations()).find((m) => m.mutation_id === key);
  if (already) return (await readOne(entity, already.record_id)) || already.payload;
  if (isOffline()) return queueCreate(entity, data, key);
  try {
    const res = await apiCall(data, config);
    if (res?.data) cacheOne(entity, res.data);
    return res.data;
  } catch (e) {
    if (isNetworkError(e)) return queueCreate(entity, data, key);
    throw e;
  }
}

async function queueUpdate(entity, id, data) {
  const store = await getStore();
  const { _movedTo, ...prev } = (await readOne(entity, id)) || {};
  const record = await forDisplay(entity, { ...prev, ...data, id, _offline: true, _pending: prev._pending || 'update', updated_at: new Date().toISOString() });
  await cacheOne(entity, record, { raw: true });
  // Enregistrement cree hors ligne et pas encore envoye : on complete sa
  // creation. Jamais une creation en cours d'envoi (la modification serait
  // perdue avec elle) : dans ce cas, modification separee.
  const create = (await store.mutForRecord(entity, id)).find((m) => m.op === 'create' && (m.status === 'pending' || m.status === 'error'));
  if (create) {
    await store.mutPatch(create.mutation_id, { payload: { ...create.payload, ...data, id } });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('procura-offline-queue'));
  } else {
    await enqueueMutation({ entity, op: 'update', recordId: id, payload: { ...data, id } });
  }
  return record;
}

/**
 * Mise a jour avec repli hors ligne. Seuls les champs modifies partent au serveur.
 * @param {(id, data)=>Promise<any>} apiCall
 */
export async function updateWithQueue(entity, rawId, data, apiCall) {
  const store = await getStore();
  // Lien ouvert sur un id provisoire deja synchronise : on vise l'id serveur
  const id = store ? await resolveId(entity, rawId) : rawId;
  const cached = store ? await readOne(entity, id) : null;
  if (store && (isOffline() || cached?._pending === 'create')) return queueUpdate(entity, id, data);
  try {
    const res = await apiCall(id, data);
    if (store && res?.data) return await cacheOne(entity, res.data);
    return res.data;
  } catch (e) {
    if (store && isNetworkError(e)) return queueUpdate(entity, id, data);
    throw e;
  }
}

async function queueDelete(entity, id) {
  await removeFromCache(entity, id);
  // Cree hors ligne et jamais synchronise : annuler sa creation suffit.
  const localOnly = await cancelPendingCreate(entity, id);
  if (!localOnly) await enqueueMutation({ entity, op: 'delete', recordId: id, payload: null });
  return id;
}

/** Suppression avec repli hors ligne. */
export async function deleteWithQueue(entity, rawId, apiCall) {
  const store = await getStore();
  const id = store ? await resolveId(entity, rawId) : rawId;
  const cached = store ? await readOne(entity, id) : null;
  if (store && (isOffline() || cached?._pending === 'create')) return queueDelete(entity, id);
  try {
    await apiCall(id);
    if (store) {
      await removeFromCache(entity, id);
      if (String(id) !== String(rawId)) await removeFromCache(entity, rawId); // alias
    }
    return id;
  } catch (e) {
    if (store && isNetworkError(e)) return queueDelete(entity, id);
    throw e;
  }
}

// ─────────────────────────────────────────────────────────────────────────
// PAIEMENTS DE FACTURES avec file hors ligne
// ─────────────────────────────────────────────────────────────────────────

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Paiements en attente d'envoi pour une facture (affiches « en attente »).
async function queuedPayments(invoiceId) {
  const store = await getStore();
  if (!store) return [];
  const list = await store.mutForRecord('invoices', invoiceId).catch(() => []);
  return list
    .filter((m) => m.op === 'payment')
    .map((m) => ({
      id: m.mutation_id, mutation_id: m.mutation_id, _pending: true, _failed: m.status === 'failed',
      ...(m.payload || {}),
    }));
}

// Recalcule le solde a partir du total et des paiements (serveur + en attente).
function withQueued(summary, queued, invoice) {
  const base = summary || {
    payments: [], total_amount: Number(invoice?.total_amount || 0), total_paid: 0,
    balance_due: Number(invoice?.total_amount || 0), payment_status: 'unpaid',
  };
  if (!queued.length) return base;
  const queuedSum = queued.filter((p) => !p._failed).reduce((s, p) => s + Number(p.amount || 0), 0);
  const total = Number(base.total_amount || 0);
  const paid = round2(Number(base.total_paid || 0) + queuedSum);
  const balance = round2(Math.max(total - paid, 0));
  return {
    ...base,
    payments: [...(base.payments || []), ...queued],
    total_paid: paid,
    balance_due: balance,
    payment_status: balance <= 0 && total > 0 ? 'paid' : paid > 0 ? 'partial' : base.payment_status,
    _pendingPayments: queued.length,
  };
}

/**
 * Paiements d'une facture : serveur si joignable (memorises), sinon dernier
 * etat connu ; les paiements saisis hors ligne sont ajoutes (marques _pending).
 * Meme forme que GET /invoices/:id/payments/.
 */
export async function readPaymentsWithCache(rawId, apiCall) {
  const store = await getStore();
  const id = store ? await resolveId('invoices', rawId) : rawId;
  if (!store) return (await apiCall(id)).data;
  const invoice = await readOne('invoices', id);
  const queued = await queuedPayments(id);
  const cachedSummary = invoice?._payments || null;
  if (isOffline() || invoice?._pending === 'create') return withQueued(cachedSummary, queued, invoice);
  try {
    const { data } = await apiCall(id);
    if (invoice) await cacheOne('invoices', { ...invoice, _payments: data }, { raw: true });
    return withQueued(data, queued, invoice);
  } catch (e) {
    if (isNetworkError(e)) return withQueued(cachedSummary, queued, invoice);
    throw e;
  }
}

/**
 * Ajout d'un paiement avec repli hors ligne. La cle d'idempotence (une par
 * saisie) garantit qu'un paiement rejoue n'est jamais enregistre deux fois.
 * Retourne { data, queued } : queued=true si enregistre sur l'appareil.
 */
export async function addPaymentWithQueue(rawId, payload, apiCall, opts = {}) {
  const store = await getStore();
  const id = store ? await resolveId('invoices', rawId) : rawId;
  const key = opts.idempotencyKey || newUuid();
  const config = { headers: { 'Idempotency-Key': key } };
  const queue = async () => {
    await enqueueMutation({ entity: 'invoices', op: 'payment', recordId: id, payload, mutationId: key });
    return { data: { payment: { ...payload, id: key, _pending: true } }, queued: true };
  };
  if (!store) return { data: (await apiCall(id, payload, config)).data, queued: false };
  const invoice = await readOne('invoices', id);
  if (isOffline() || invoice?._pending === 'create') return queue();
  try {
    const res = await apiCall(id, payload, config);
    return { data: res.data, queued: false };
  } catch (e) {
    if (isNetworkError(e)) return queue();
    throw e;
  }
}

/**
 * Facture encaissee au comptant pendant qu'on est hors ligne : a la synchro,
 * on enregistre le paiement du reste a payer (rien si deja reglee).
 */
export async function queueSettleInvoice(invoiceId, { payment_date, payment_method }) {
  return enqueueMutation({ entity: 'invoices', op: 'settle', recordId: invoiceId, payload: { payment_date, payment_method } });
}
