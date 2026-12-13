// Moteur de synchronisation. Rejoue la file des mutations hors ligne vers le
// backend des qu'une connexion est disponible (app native et navigateur).
//
// - Creations et paiements : envoyes avec la cle d'idempotence de la mutation,
//   le serveur ne cree jamais de doublon meme si l'envoi est rejoue.
// - Conflits de modification : la derniere ecriture gagne.
// - Une mutation refusee ne bloque plus les autres : nouvel essai differe
//   (30 s, 2 min, 10 min...), puis « a verifier » par l'utilisateur.
// - Ce qui depend d'une creation pas encore envoyee (facture d'un client cree
//   hors ligne...) attend que cette creation passe.
// - Un seul onglet synchronise a la fois (navigator.locks).
// - A la fin : evenement « procura-offline-synced » (les ecrans se rechargent
//   et remplacent les liens provisoires).

import {
  clientsAPI, suppliersAPI, productsAPI, invoicesAPI, purchaseOrdersAPI,
} from '../api';
import {
  pendingMutations, failedMutations, removeMutation, markMutationError, pendingCount, failedCount,
  remapRecordId, remapReferences, markInflight, releaseInflight, resetInflight, isDue,
} from './mutationQueue';
import { cacheOne } from './cache';
import { getStore } from './store';
import { getOffline, onConnectivityChange, checkConnectivity } from './connectivity';

// Registre des API par entite.
const API_BY_ENTITY = {
  clients: clientsAPI,
  suppliers: suppliersAPI,
  products: productsAPI,
  invoices: invoicesAPI,
  purchaseOrders: purchaseOrdersAPI,
};

const LAST_SYNC_KEY = 'procura_last_sync';
let syncing = false;
let rerun = false;
let lastSyncAt = (() => { try { return localStorage.getItem(LAST_SYNC_KEY); } catch { return null; } })();
const listeners = new Set();

/** Etat courant de la synchro (pour le bandeau). */
export const getSyncState = () => ({ syncing, lastSyncAt });

/**
 * S'abonner a l'etat de la file : cb(pending, failed, { syncing, lastSyncAt }).
 * Retourne un desabonnement.
 */
export function onPendingChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Autres onglets : la file est partagee (meme base), on previent les bandeaux.
const channel = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('procura-offline') : null;

export async function notifyPending({ broadcast = false } = {}) {
  const [pending, failed] = await Promise.all([pendingCount(), failedCount()]);
  const state = getSyncState();
  listeners.forEach((cb) => { try { cb(pending, failed, state); } catch { /* ignore */ } });
  if (broadcast && channel) { try { channel.postMessage('changed'); } catch { /* ignore */ } }
  return pending;
}

// Champs locaux / calcules par le serveur, jamais renvoyes.
const stripLocalFields = (payload) => {
  const {
    id: _id, _offline, _pending, _movedTo, _payments, _pendingPayments, created_at, updated_at,
    ...body
  } = payload || {};
  // Numeros provisoires -> attribues par le serveur (un numero saisi a la main est garde)
  for (const k of ['invoice_number', 'po_number']) {
    if (typeof body[k] === 'string' && body[k].startsWith('BROUILLON-')) delete body[k];
  }
  return body;
};

const today = () => new Date().toISOString().split('T')[0];

// Envoie une mutation. Retourne { cache: [entity, data] | null, remap } :
// la mise en cache de la reponse se fait APRES le retrait de la mutation, pour
// ne pas reappliquer une saisie deja envoyee.
async function applyMutation(m) {
  const api = API_BY_ENTITY[m.entity];
  if (!api) throw Object.assign(new Error(`API inconnue pour ${m.entity}`), { permanent: true });

  if (m.op === 'create') {
    const res = await api.create(stripLocalFields(m.payload), { headers: { 'Idempotency-Key': m.mutation_id } });
    const server = res?.data;
    const serverId = server?.id;
    let remap = null;
    if (serverId != null && String(serverId) !== String(m.record_id)) {
      // L'id provisoire devient un alias vers l'id serveur (liens deja ouverts)
      await cacheOne(m.entity, { id: m.record_id, _movedTo: String(serverId) }, { raw: true });
      await remapRecordId(m.entity, m.record_id, serverId);
      await remapReferences(m.record_id, serverId);
      remap = { entity: m.entity, oldId: String(m.record_id), newId: String(serverId) };
    }
    return { cache: server && !server.deleted ? [m.entity, server] : null, remap };
  }
  if (m.op === 'update') {
    const res = await api.update(m.record_id, stripLocalFields(m.payload));
    return { cache: res?.data ? [m.entity, res.data] : null };
  }
  if (m.op === 'delete') {
    try {
      await api.delete(m.record_id);
    } catch (e) {
      if (e?.response?.status !== 404) throw e; // deja supprime : rien a faire
    }
    return { cache: null };
  }
  if (m.op === 'payment') {
    // Paiement saisi hors ligne : meme cle a chaque essai -> jamais deux fois
    const { mutation_id: _m, _pending: _p, _failed: _f, id: _i, ...body } = m.payload || {};
    await invoicesAPI.addPayment(m.record_id, body, { headers: { 'Idempotency-Key': m.mutation_id } });
    const fresh = await invoicesAPI.get(m.record_id);
    return { cache: fresh?.data ? ['invoices', fresh.data] : null };
  }
  if (m.op === 'settle') {
    // Encaissement au comptant d'une facture creee hors ligne : on paie le reste du
    // (relu sur le serveur, donc jamais deux fois).
    const { data } = await invoicesAPI.getPayments(m.record_id);
    const due = Number(data?.balance_due || 0);
    if (due > 0) {
      await invoicesAPI.addPayment(m.record_id, {
        amount: due,
        payment_date: m.payload?.payment_date || today(),
        payment_method: m.payload?.payment_method || 'cash',
      }, { headers: { 'Idempotency-Key': m.mutation_id } });
    }
    const fresh = await invoicesAPI.get(m.record_id);
    return { cache: fresh?.data ? ['invoices', fresh.data] : null };
  }
  throw Object.assign(new Error(`Operation inconnue ${m.op}`), { permanent: true });
}

// Type d'echec -> conduite a tenir.
function classify(e) {
  if (e?.permanent) return 'permanent';
  const st = e?.response?.status;
  if (!st) return 'network';                       // pas de reponse : reseau coupe
  if (st === 401) return 'auth';                   // session expiree : on reessaiera apres connexion
  if (st === 502 || st === 503 || st === 504) return 'network'; // serveur injoignable derriere le proxy
  if (st === 408 || st === 425 || st === 429 || st >= 500) return 'retry'; // passager : nouvel essai differe
  // 400, 403, 404, 409, 422... : le serveur refuse ce contenu, un nouvel essai
  // identique echouerait encore -> a verifier par l'utilisateur.
  return 'permanent';
}

const errorText = (e) => {
  const d = e?.response?.data;
  if (d) return typeof d === 'string' ? d.slice(0, 300) : JSON.stringify(d);
  return e?.message || 'Erreur';
};

// Choisit la prochaine mutation a envoyer : dans l'ordre, a echeance, et dont
// rien ne depend d'un envoi precedent encore en attente.
function pickNext(list, tried, failed = []) {
  // ids provisoires de creations pas encore envoyees (y compris abandonnees :
  // ce qui en depend attend que l'utilisateur corrige ou annule)
  const blockedIds = new Set(failed.filter((f) => f.op === 'create').map((f) => String(f.record_id)));
  const blockedRecords = new Set(); // enregistrements avec un envoi precedent en attente
  const now = Date.now();
  for (const m of list) {
    const rec = `${m.entity}:${m.record_id}`;
    const text = m.payload ? JSON.stringify(m.payload) : '';
    const dependsOnUnsent = blockedRecords.has(rec)
      || blockedIds.has(String(m.record_id))
      || [...blockedIds].some((id) => text.includes(id));
    const eligible = !tried.has(m.mutation_id) && !dependsOnUnsent && isDue(m, now) && m.status !== 'inflight';
    if (eligible) return m;
    blockedRecords.add(rec);
    if (m.op === 'create') blockedIds.add(String(m.record_id));
  }
  return null;
}

async function runQueue() {
  const tried = new Set();
  const remaps = [];
  let synced = 0;
  for (;;) {
    // Relue a chaque tour : les remplacements d'id du tour precedent y sont deja.
    const m = pickNext(await pendingMutations(), tried, await failedMutations());
    if (!m) break;
    tried.add(m.mutation_id);
    await markInflight(m.mutation_id);
    try {
      const { cache, remap } = await applyMutation(m);
      await removeMutation(m.mutation_id);
      if (cache) await cacheOne(cache[0], cache[1]);
      if (remap) remaps.push(remap);
      synced += 1;
      await notifyPending({ broadcast: true });
    } catch (e) {
      const kind = classify(e);
      if (kind === 'network' || kind === 'auth') {
        await releaseInflight(m);
        if (kind === 'network') checkConnectivity({ confirmed: true });
        break; // on reprendra au retour du reseau / apres reconnexion
      }
      await markMutationError(m, errorText(e), { permanent: kind === 'permanent' });
      await notifyPending({ broadcast: true });
    }
  }
  return { remaps, synced };
}

/**
 * Synchronise la file. A appeler au retour reseau / au pull-to-refresh.
 * Retourne le nombre de mutations restantes.
 */
export async function syncNow() {
  if (syncing) { rerun = true; return pendingCount(); }
  if (getOffline() || !(await getStore())) return pendingCount();
  if ((await pendingCount()) === 0) return notifyPending();
  syncing = true;
  await notifyPending();
  let result = { remaps: [], synced: 0 };
  try {
    do {
      rerun = false;
      const run = async () => {
        const r = await runQueue();
        result = { remaps: [...result.remaps, ...r.remaps], synced: result.synced + r.synced };
      };
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        await navigator.locks.request('procura-offline-sync', { ifAvailable: true }, async (lock) => {
          if (lock) await run();
        });
      } else {
        await run();
      }
    } while (rerun && !getOffline());
  } finally {
    syncing = false;
  }
  if (result.synced > 0) {
    lastSyncAt = new Date().toISOString();
    try { localStorage.setItem(LAST_SYNC_KEY, lastSyncAt); } catch { /* ignore */ }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('procura-offline-synced', { detail: result }));
    }
  }
  return notifyPending({ broadcast: true });
}

/** Id serveur d'un id provisoire, d'apres le detail d'un evenement de synchro. */
export const remappedId = (detail, id) => detail?.remaps?.find((r) => r.oldId === String(id))?.newId || null;

let started = false;
let queueTimer = null;

/** Branche la synchro auto (appele une fois au demarrage). */
export async function startSyncEngine() {
  if (started || typeof window === 'undefined') return;
  started = true;
  // App fermee pendant un envoi : il repart normalement
  await resetInflight();
  // Le callback est aussi appele tout de suite avec l'etat courant -> tentative
  // initiale au lancement si on est en ligne.
  onConnectivityChange((online) => { notifyPending(); if (online) syncNow(); });
  window.addEventListener('online', () => { syncNow(); });
  // Nouvelle saisie en file : bandeau a jour, et envoi rapide si le reseau est revenu
  window.addEventListener('procura-offline-queue', () => {
    notifyPending({ broadcast: true });
    clearTimeout(queueTimer);
    queueTimer = setTimeout(() => { if (!getOffline()) syncNow(); }, 1500);
  });
  // Retour dans l'app (onglet, ou app native remise au premier plan)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  if (channel) channel.onmessage = () => { notifyPending(); };
  // Filet de securite : les nouveaux essais differes partent a echeance
  setInterval(() => { syncNow(); }, 30000);
  notifyPending();
}
