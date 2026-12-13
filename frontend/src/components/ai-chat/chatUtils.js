// Utilitaires partagés de l'écran de chat IA (normalisation des messages,
// formats de date, presse-papiers, décodage des jetons de confirmation).

let seq = 0;
export const newClientId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

/**
 * Normalise un message, qu'il vienne du flux SSE (événement `done`), de
 * /ai/chat/ ou du rechargement d'une conversation (où les extras sont rangés
 * dans `metadata`). Tous les champs sont optionnels côté API.
 */
export const normalizeMessage = (m = {}) => {
  const meta = (m && typeof m.metadata === 'object' && m.metadata) || {};
  const pick = (key) => (Array.isArray(m[key]) && m[key].length ? m[key] : (Array.isArray(meta[key]) ? meta[key] : []));
  const pending = meta.needs_confirmation || meta.pending_action;
  return {
    ...m,
    clientId: m.clientId || m.id || newClientId(),
    content: m.content || '',
    action_results: pick('action_results'),
    agent_steps: pick('agent_steps'),
    suggested_followups: pick('suggested_followups'),
    needs_confirmation: m.needs_confirmation
      || (pending && Array.isArray(pending.options) && pending.options.length ? pending : null),
    action_buttons: m.action_buttons || meta.action_buttons || null,
  };
};

/** Décode (sans vérifier) la charge utile d'un jeton signé Django (`base64.signature`). */
export const decodeConfirmationToken = (token) => {
  if (!token || typeof token !== 'string') return null;
  try {
    const head = token.split(':')[0];
    if (!head || head.startsWith('.')) return null; // charge compressée : illisible côté client
    const b64 = head.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
};

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const formatTime = (iso, lng) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(lng, { hour: '2-digit', minute: '2-digit' });
};

/** Libellé de séparateur de jour : « Aujourd'hui », « Hier » ou date longue. */
export const dayLabel = (iso, lng, t) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
  if (diff === 0) return t('common:time.today');
  if (diff === 1) return t('common:time.yesterday');
  return d.toLocaleDateString(lng, {
    weekday: 'long', day: 'numeric', month: 'long',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
};

export const sameDay = (a, b) => {
  if (!a || !b) return true;
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
};

export const formatDateShort = (value, lng) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(lng, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const copyText = async (text) => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* repli ci-dessous */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

/** Texte brut (sans syntaxe markdown) pour la copie d'une réponse. */
export const markdownToPlain = (md = '') => md
  .replace(/```[a-z]*\n?/gi, '')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/__([^_]+)__/g, '$1')
  .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/^#{1,6}\s+/gm, '')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, '')
  .replace(/^\|\s?|\s?\|$/gm, '')
  .replace(/\s\|\s/g, '\t')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/** Ferme les marqueurs laissés ouverts pendant le streaming (gras, code). */
export const closeOpenMarkdown = (text = '') => {
  let out = text;
  // Tableau en cours d'écriture : tant que la ligne de séparation (|---|) n'est
  // pas arrivée, on masque ses lignes plutôt que d'afficher des « | » bruts.
  const lines = out.split('\n');
  let start = lines.length;
  while (start > 0 && /^\s*\|/.test(lines[start - 1])) start -= 1;
  if (start < lines.length) {
    const block = lines.slice(start);
    if (!block.some((l) => /^\s*\|?\s*:?-{2,}/.test(l))) out = lines.slice(0, start).join('\n');
    else if (!/\|\s*$/.test(lines[lines.length - 1])) out = lines.slice(0, -1).join('\n'); // ligne incomplète
  }
  const fences = (out.match(/```/g) || []).length;
  if (fences % 2 === 1) return `${out}\n\`\`\``;
  const bold = (out.match(/\*\*/g) || []).length;
  if (bold % 2 === 1) out = /\*\*\s*$/.test(out) ? out.replace(/\*\*\s*$/, '') : `${out}**`;
  const ticks = (out.match(/`/g) || []).length;
  if (ticks % 2 === 1) out += '`';
  return out;
};

/**
 * Message d'erreur lisible et traduit pour l'utilisateur final. Les codes
 * connus du backend (`error`) sont traduits côté client : les messages bruts
 * de l'API sont en français seulement.
 */
export const readableError = (error, t) => {
  const status = error?.status || error?.response?.status;
  const payload = error?.payload || error?.response?.data || {};
  const code = typeof payload.error === 'string' ? payload.error : '';
  if (code === 'feature_not_in_plan') return t('aiChat:chat.errors.notInPlan');
  if (code === 'quota_exceeded' || status === 402) return t('aiChat:chat.errors.quota');
  if (code === 'budget_exceeded') return t('aiChat:chat.errors.budget');
  if (code === 'conversation_not_found') return t('aiChat:chat.errors.conversationGone');
  if (status === 429) return t('aiChat:chat.errors.rateLimited');
  if (status === 401) return t('aiChat:chat.errors.session');
  if (status === 403) return t('aiChat:chat.errors.forbidden');
  if (status >= 500) return t('aiChat:chat.errors.server');
  if (!status) return t('aiChat:chat.errors.network');
  return t('aiChat:chat.errors.generic');
};

/** Erreur de transport (pas de réponse HTTP exploitable) : repli non-streamé autorisé. */
export const isTransportError = (error) => !error?.status && !error?.response && error?.name !== 'AbortError';

export const getStoredFirstName = () => {
  try {
    const u = JSON.parse(localStorage.getItem('user') || 'null');
    const name = (u?.first_name || u?.firstName || '').trim();
    return name && name !== 'User' ? name : '';
  } catch {
    return '';
  }
};
