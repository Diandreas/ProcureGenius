// Cache de lecture hors ligne. En ligne : on appelle l'API puis on met en
// cache ; hors ligne : on lit le cache. Stockage : store.js (SQLite en natif,
// IndexedDB dans le navigateur).

import { getStore } from './store';

const idOf = (it) => String(it?.id ?? it?.pk ?? '');

/**
 * Applique, sur des copies venues du serveur, ce que l'utilisateur a fait sur
 * l'appareil et qui n'est pas encore envoye : modifications en attente
 * (reappliquees par-dessus), suppressions en attente (retirees), paiements en
 * attente (gardes). Sans cela, un rechargement au retour du reseau ecraserait
 * les saisies locales avant leur envoi.
 * Retourne { items, hidden } : items a afficher / stocker, ids masques.
 */
export async function overlayLocal(entity, items) {
  const store = await getStore();
  if (!store || !items?.length) return { items: items || [], hidden: new Set() };
  let open = [];
  try { open = await store.mutList(['pending', 'inflight', 'error', 'failed']); } catch { /* ignore */ }
  const mine = open.filter((m) => m.entity === entity || (entity === 'invoices' && (m.op === 'payment' || m.op === 'settle')));
  if (!mine.length) return { items, hidden: new Set() };
  const byId = new Map();
  for (const m of mine) {
    const k = String(m.record_id);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(m);
  }
  const hidden = new Set();
  const out = [];
  for (const it of items) {
    const list = byId.get(idOf(it));
    if (!list) { out.push(it); continue; }
    if (list.some((m) => m.op === 'delete' && m.entity === entity)) { hidden.add(idOf(it)); continue; }
    let rec = it;
    const updates = list.filter((m) => m.op === 'update' && m.entity === entity);
    if (updates.length) {
      const prev = await store.cacheGet(entity, idOf(it)).catch(() => null);
      rec = { ...rec };
      for (const m of updates) Object.assign(rec, m.payload || {});
      // Champs affiches resolus localement (ex. fiche client complete)
      for (const k of ['client', 'supplier', 'client_name', 'supplier_name']) {
        if (prev && prev[k] !== undefined && updates.some((m) => m.payload && k.split('_')[0] in m.payload)) rec[k] = prev[k];
      }
      rec._offline = true;
      rec._pending = 'update';
    }
    const pays = list.filter((m) => m.op === 'payment');
    if (pays.length) {
      rec = { ...rec, _pendingPayments: pays.map((m) => ({ ...(m.payload || {}), mutation_id: m.mutation_id, _pending: true })) };
    }
    out.push(rec);
  }
  return { items: out, hidden };
}

/**
 * Met en cache une liste recue du serveur (ajout / mise a jour).
 * `complete` : la liste contient TOUS les enregistrements (ni filtre ni page
 * suivante) -> on retire aussi ceux que le serveur n'a plus, sauf ceux crees
 * ou modifies hors ligne et pas encore synchronises.
 */
export async function cacheList(entity, items, { complete = false } = {}) {
  if (!Array.isArray(items)) return;
  const store = await getStore();
  if (!store) return;
  try {
    const raw = items.filter((it) => idOf(it)).map((it) => ({ ...it, id: it.id ?? it.pk }));
    const { items: valid } = await overlayLocal(entity, raw);
    await store.cachePut(entity, valid);
    if (complete) {
      const keep = new Set(valid.map(idOf));
      // Jamais retires : saisies locales en attente, alias d'ids provisoires
      const gone = (await store.cacheAll(entity)).filter((it) => !keep.has(idOf(it)) && !it._pending && !it._movedTo).map(idOf);
      if (gone.length) await store.cacheDel(entity, gone);
    }
    await store.metaSet(entity, new Date().toISOString());
  } catch (e) {
    console.warn('[offline] cacheList', entity, e?.message || e);
  }
}

/**
 * Met en cache un seul enregistrement (ex. vue detail). Une copie venue du
 * serveur garde par-dessus les saisies locales en attente (`raw: true` pour
 * ecrire tel quel : enregistrements locaux, alias).
 * Retourne l'enregistrement tel qu'il doit etre affiche.
 */
export async function cacheOne(entity, item, { raw = false } = {}) {
  if (!item || !idOf(item)) return item;
  const store = await getStore();
  if (!store) return item;
  try {
    let rec = { ...item, id: item.id ?? item.pk };
    if (!raw && !rec._offline && !rec._movedTo) {
      const { items, hidden } = await overlayLocal(entity, [rec]);
      if (hidden.size) return rec; // supprime sur l'appareil, en attente d'envoi
      [rec] = items;
    }
    await store.cachePut(entity, [rec]);
    return rec;
  } catch (e) {
    console.warn('[offline] cacheOne', entity, e?.message || e);
    return item;
  }
}

/** Lit la liste cachee d'une entite (les plus recents d'abord, vide si rien). */
export async function readList(entity) {
  const store = await getStore();
  if (!store) return [];
  try {
    const items = await store.cacheAll(entity);
    const when = (it) => it.created_at || it.updated_at || '';
    return items.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
  } catch (e) {
    console.warn('[offline] readList', entity, e?.message || e);
    return [];
  }
}

/** Lit un enregistrement cache par id (ou null). */
export async function readOne(entity, id) {
  const store = await getStore();
  if (!store) return null;
  try {
    return await store.cacheGet(entity, id);
  } catch (e) {
    console.warn('[offline] readOne', entity, e?.message || e);
    return null;
  }
}

/** Retire un enregistrement du cache. */
export async function removeFromCache(entity, id) {
  const store = await getStore();
  if (!store) return;
  try { await store.cacheDel(entity, [id]); } catch { /* ignore */ }
}

/** Date ISO de derniere synchro d'une entite (ou null). */
export async function getLastSync(entity) {
  const store = await getStore();
  if (!store) return null;
  try { return await store.metaGet(entity); } catch { return null; }
}
