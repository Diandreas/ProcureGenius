// File des mutations hors ligne. Chaque creation/modification/suppression
// faite sans reseau est empilee ici, puis rejouee par le syncEngine au retour
// du reseau. L'identifiant de la mutation sert aussi de cle d'idempotence
// cote serveur : une creation rejouee deux fois ne cree jamais de doublon.

import { getStore } from './store';

// Genere un UUID v4.
export const newUuid = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

// Etats d'une mutation :
//  pending  : en attente d'envoi
//  inflight : en cours d'envoi (remis en pending au demarrage si l'app a ete coupee)
//  error    : refusee une ou plusieurs fois, nouvel essai differe (next_attempt_at)
//  failed   : abandonnee apres trop d'essais, l'utilisateur decide (reessayer / annuler)
const OPEN = ['pending', 'inflight', 'error'];
const ALL = ['pending', 'inflight', 'error', 'failed'];

// Au-dela de ce nombre d'echecs, la mutation passe en 'failed' : plus
// retentee automatiquement, mais toujours visible pour l'utilisateur.
export const MAX_ATTEMPTS = 6;

// Delai avant nouvel essai apres un echec : 30 s, 2 min, 10 min, 30 min...
const BACKOFF_MS = [30e3, 120e3, 600e3, 1800e3, 3600e3];
export const backoffFor = (attempts) => BACKOFF_MS[Math.min(Math.max(attempts - 1, 0), BACKOFF_MS.length - 1)];

// Numero de sequence strictement croissant (deux envois dans la meme
// milliseconde gardent leur ordre).
let lastSeq = 0;
const nextSeq = () => {
  lastSeq = Math.max(Date.now() * 1000, lastSeq + 1);
  return lastSeq;
};

const notifyQueue = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('procura-offline-queue'));
};

/** Empile une mutation. op: 'create'|'update'|'delete'|'settle'. */
export async function enqueueMutation({ entity, op, recordId, payload, mutationId }) {
  const store = await getStore();
  if (!store) return null;
  const id = mutationId || newUuid();
  try {
    await store.mutAdd({
      mutation_id: id, entity, op, record_id: String(recordId),
      payload: payload || null, created_at: new Date().toISOString(), seq: nextSeq(),
    });
    notifyQueue(); // previent l'indicateur (bandeau) et lance la synchro
    return id;
  } catch (e) {
    console.warn('[offline] enqueueMutation', e?.message || e);
    return null;
  }
}

/** Liste les mutations en attente (ordre chronologique). */
export async function pendingMutations() {
  const store = await getStore();
  if (!store) return [];
  try { return await store.mutList(OPEN); } catch { return []; }
}

/** Toutes les mutations non envoyees, y compris abandonnees (liste « En attente »). */
export async function allMutations() {
  const store = await getStore();
  if (!store) return [];
  try { return await store.mutList(ALL); } catch { return []; }
}

/** Mutations abandonnees apres trop d'echecs (a montrer a l'utilisateur). */
export async function failedMutations() {
  const store = await getStore();
  if (!store) return [];
  try { return await store.mutList(['failed']); } catch { return []; }
}

/** Nombre de mutations en attente (pour l'indicateur UI). */
export async function pendingCount() {
  const store = await getStore();
  if (!store) return 0;
  try { return await store.mutCount(OPEN); } catch { return 0; }
}

/** Nombre de mutations abandonnees. */
export async function failedCount() {
  const store = await getStore();
  if (!store) return 0;
  try { return await store.mutCount(['failed']); } catch { return 0; }
}

/** Supprime une mutation (synchro reussie, ou abandon choisi par l'utilisateur). */
export async function removeMutation(mutationId) {
  const store = await getStore();
  if (!store) return;
  try { await store.mutDel([mutationId]); } catch (e) { console.warn('[offline] removeMutation', e?.message || e); }
}

/** Remet une mutation (abandonnee ou en attente de nouvel essai) dans la file, tout de suite. */
export async function retryMutation(mutationId) {
  const store = await getStore();
  if (!store) return;
  try { await store.mutPatch(mutationId, { status: 'pending', attempts: 0, next_attempt_at: null }); } catch { /* ignore */ }
  notifyQueue();
}

/** Passe une mutation « en cours d'envoi ». */
export async function markInflight(mutationId) {
  const store = await getStore();
  if (!store) return;
  try { await store.mutPatch(mutationId, { status: 'inflight' }); } catch { /* ignore */ }
}

/** Envoi interrompu (coupure reseau) : la mutation repasse en attente, sans compter d'echec. */
export async function releaseInflight(m) {
  const store = await getStore();
  if (!store) return;
  try { await store.mutPatch(m.mutation_id, { status: m.attempts ? 'error' : 'pending' }); } catch { /* ignore */ }
}

/** Au demarrage : un envoi coupe par la fermeture de l'app repart normalement. */
export async function resetInflight() {
  const store = await getStore();
  if (!store) return;
  try {
    for (const m of await store.mutList(['inflight'])) {
      await store.mutPatch(m.mutation_id, { status: m.attempts ? 'error' : 'pending' });
    }
  } catch { /* ignore */ }
}

/**
 * Marque une mutation en erreur : attempts+1, nouvel essai differe (backoff),
 * 'failed' au-dela du max (ou tout de suite si `permanent`).
 */
export async function markMutationError(m, message, { permanent = false } = {}) {
  const store = await getStore();
  if (!store) return;
  const attempts = (m.attempts || 0) + 1;
  const failed = permanent || attempts >= MAX_ATTEMPTS;
  try {
    await store.mutPatch(m.mutation_id, {
      attempts,
      last_error: String(message || '').slice(0, 500),
      status: failed ? 'failed' : 'error',
      next_attempt_at: failed ? null : new Date(Date.now() + backoffFor(attempts)).toISOString(),
    });
  } catch { /* ignore */ }
}

/** Vrai si la mutation peut partir maintenant (pas de nouvel essai differe en cours). */
export const isDue = (m, now = Date.now()) => !m.next_attempt_at || Date.parse(m.next_attempt_at) <= now;

/**
 * Reecrit l'id d'un enregistrement dans les mutations en attente.
 * Cas : un create hors ligne (UUID provisoire) vient d'etre synchronise, le
 * serveur a attribue un autre id -> les update/delete/settle en file qui
 * visaient l'UUID provisoire doivent viser l'id serveur.
 */
export async function remapRecordId(entity, oldId, newId) {
  const store = await getStore();
  if (!store) return;
  try {
    for (const m of await store.mutForRecord(entity, oldId)) {
      const payload = m.payload ? { ...m.payload, id: newId } : null;
      await store.mutPatch(m.mutation_id, { record_id: String(newId), payload });
    }
  } catch (e) {
    console.warn('[offline] remapRecordId', e?.message || e);
  }
}

/**
 * Si un create est encore en attente pour cet enregistrement (jamais vu par le
 * serveur), annule toutes ses mutations et retourne true.
 */
export async function cancelPendingCreate(entity, recordId) {
  const store = await getStore();
  if (!store) return false;
  try {
    const list = await store.mutForRecord(entity, recordId);
    const create = list.find((m) => m.op === 'create');
    // Pas de creation en file, ou creation en cours d'envoi (le serveur l'a
    // peut-etre deja) : il faudra une vraie suppression.
    if (!create || create.status === 'inflight') return false;
    await store.mutDel(list.map((m) => m.mutation_id));
    // Ce qui dependait de cet enregistrement (ex. facture pour ce client) est annule aussi
    await discardDependents(store, String(recordId));
    notifyQueue();
    return true;
  } catch {
    return false;
  }
}

// Remplace partout une valeur d'id (UUID, donc sans ambiguite) dans un objet.
const swapId = (value, oldId, newId) => {
  if (value === oldId) return newId;
  if (Array.isArray(value)) return value.map((v) => swapId(v, oldId, newId));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapId(v, oldId, newId)]));
  }
  return value;
};

/**
 * Apres la synchro d'un create : les autres mutations qui y font reference
 * (ex. facture hors ligne pour un client cree hors ligne) visent l'id serveur.
 */
export async function remapReferences(oldId, newId) {
  const store = await getStore();
  if (!store) return;
  const from = String(oldId);
  const to = String(newId);
  try {
    for (const m of await store.mutList(ALL)) {
      if (!m.payload || !JSON.stringify(m.payload).includes(from)) continue;
      await store.mutPatch(m.mutation_id, { payload: swapId(m.payload, from, to) });
    }
  } catch (e) {
    console.warn('[offline] remapReferences', e?.message || e);
  }
}

// Annule, en cascade, les mutations qui visent ou citent un id provisoire
// abandonne (et retire de l'appareil les creations correspondantes).
async function discardDependents(store, tempId, seen = new Set()) {
  if (seen.has(tempId)) return [];
  seen.add(tempId);
  const dropped = [];
  for (const m of await store.mutList(ALL)) {
    if (m.status === 'inflight') continue;
    const refers = String(m.record_id) === tempId || (m.payload && JSON.stringify(m.payload).includes(tempId));
    if (!refers) continue;
    await store.mutDel([m.mutation_id]);
    dropped.push(m);
    if (m.op === 'create') {
      try { await store.cacheDel(m.entity, [m.record_id]); } catch { /* ignore */ }
      dropped.push(...await discardDependents(store, String(m.record_id), seen));
    }
  }
  return dropped;
}

/**
 * Abandon choisi par l'utilisateur. Contrairement a removeMutation, remet
 * l'appareil en ordre :
 * - creation : l'enregistrement local disparait, et tout ce qui en dependait ;
 * - modification : la fiche locale perd sa marque « en attente » (la version
 *   du serveur reviendra au prochain chargement) ;
 * - paiement : retire de la facture affichee.
 * Retourne la liste des mutations retirees.
 */
export async function discardMutation(m) {
  const store = await getStore();
  if (!store || !m) return [];
  const dropped = [m];
  try {
    await store.mutDel([m.mutation_id]);
    if (m.op === 'create') {
      await store.cacheDel(m.entity, [m.record_id]);
      dropped.push(...await discardDependents(store, String(m.record_id)));
    } else if (m.op === 'update') {
      const cached = await store.cacheGet(m.entity, m.record_id);
      const others = (await store.mutForRecord(m.entity, m.record_id)).length;
      if (cached && !others) {
        const { _offline, _pending, ...rest } = cached;
        await store.cachePut(m.entity, [rest]);
      }
    } else if (m.op === 'payment' || m.op === 'settle') {
      const inv = await store.cacheGet('invoices', m.record_id);
      if (inv?._pendingPayments) {
        await store.cachePut('invoices', [{ ...inv, _pendingPayments: inv._pendingPayments.filter((p) => p.mutation_id !== m.mutation_id) }]);
      }
    }
  } catch (e) {
    console.warn('[offline] discardMutation', e?.message || e);
  }
  notifyQueue();
  return dropped;
}
