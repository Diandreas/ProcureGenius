import { format, parseISO } from 'date-fns';
import { fr, enUS } from 'date-fns/locale';
import i18n from '../i18n/config';
import { formatCurrency as formatMoney, formatNumber as formatNum } from './currency';

// Helper pour obtenir la locale date-fns basée sur la langue actuelle
const getDateLocale = () => {
  const currentLang = i18n.language || 'fr';
  return currentLang.startsWith('en') ? enUS : fr;
};

// Helper pour obtenir le code locale NumberFormat basé sur la langue actuelle
const getNumberLocale = () => {
  const currentLang = i18n.language || 'fr';
  return currentLang.startsWith('en') ? 'en-CA' : 'fr-CA';
};

// Une seule règle de format monétaire et numérique : voir utils/currency.js
export const formatCurrency = (amount, currency = 'XAF') => formatMoney(amount, currency);
export const formatNumber = formatNum;

/**
 * Nom de personne affiché partout de la même façon : « Prénom NOM ».
 * - formatPersonName('hugues', 'manga') → « Hugues MANGA »
 * - formatPersonName('Hugues MANGA') ou ('HUGUES MANGA') → « Hugues MANGA »
 *   (nom déjà assemblé : le premier mot est le prénom, les mots en capitales sont le nom).
 */
const capWord = (w) => w.toLowerCase().replace(/(^|[-'])(\p{L})/gu, (m, sep, c) => sep + c.toUpperCase());
export const formatPersonName = (first, last) => {
  if (last !== undefined) {
    return [capWord((first || '').trim()), (last || '').trim().toUpperCase()].filter(Boolean).join(' ');
  }
  const words = String(first || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const isUpper = (w) => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
  const allUpper = words.every(isUpper);
  const allLower = words.every((w) => w === w.toLowerCase());
  return words.map((w, i) => {
    if (allUpper || allLower) return i === 0 ? capWord(w) : w.toUpperCase();
    return isUpper(w) ? w : capWord(w);
  }).join(' ');
};

export const formatDate = (date) => {
  if (!date) return '';
  const dateObj = typeof date === 'string' ? parseISO(date) : date;
  return format(dateObj, 'dd/MM/yyyy', { locale: getDateLocale() });
};

export const formatDateTime = (date) => {
  if (!date) return '';
  const dateObj = typeof date === 'string' ? parseISO(date) : date;
  return format(dateObj, 'dd MMMM yyyy HH:mm', { locale: getDateLocale() });
};

export const formatTime = (date) => {
  if (!date) return '';
  const dateObj = typeof date === 'string' ? parseISO(date) : date;
  return format(dateObj, 'HH:mm');
};

export const formatPhoneNumber = (phone) => {
  if (!phone) return '';
  const cleaned = phone.replace(/\D/g, '');
  const match = cleaned.match(/^(\d{3})(\d{3})(\d{4})$/);
  if (match) {
    return `(${match[1]}) ${match[2]}-${match[3]}`;
  }
  return phone;
};

export const getStatusColor = (status) => {
  const statusColors = {
    active: 'success',
    pending: 'warning',
    inactive: 'default',
    blocked: 'error',
    draft: 'default',
    sent: 'info',
    overdue: 'error',
    partially_paid: 'info',
    paid: 'success',
    cancelled: 'error',
    approved: 'success',
    received: 'success',
  };
  return statusColors[status] || 'default';
};

export const getStatusLabel = (status) => {
  const statusLabels = {
    active: 'Actif',
    pending: 'En attente',
    inactive: 'Inactif',
    blocked: 'Bloqué',
    draft: 'Brouillon',
    sent: 'Envoyé',
    overdue: 'En retard',
    partially_paid: 'Acompte versé',
    paid: 'Payé',
    cancelled: 'Annulé',
    approved: 'Approuvé',
    received: 'Reçu',
  };
  return statusLabels[status] || status;
};

/** Statuts de facture, vus depuis la caisse d'un centre de santé. */
export const INVOICE_STATUS_LABELS = {
  draft: 'Brouillon',
  sent: 'À encaisser',
  partially_paid: 'Acompte versé',
  overdue: 'En retard',
  paid: 'Payée',
  cancelled: 'Annulée',
};
const INVOICE_STATUS_COLORS = {
  draft: 'default', sent: 'warning', partially_paid: 'info', overdue: 'error', paid: 'success', cancelled: 'default',
};
export const getInvoiceStatusLabel = (status) => INVOICE_STATUS_LABELS[status] || getStatusLabel(status);
export const getInvoiceStatusColor = (status) => INVOICE_STATUS_COLORS[status] || getStatusColor(status);

export const getPerformanceBadgeColor = (badgeClass) => {
  const colorMap = {
    success: 'success',
    warning: 'warning',
    danger: 'error',
    info: 'info',
    primary: 'primary',
    secondary: 'secondary',
  };
  return colorMap[badgeClass] || 'default';
};

export const parseRating = (rating) => {
  if (rating === null || rating === undefined) return 0;
  const parsed = typeof rating === 'string' ? parseFloat(rating) : rating;
  return isNaN(parsed) ? 0 : parsed;
};
/** Nombre de jours depuis lesquels une facture patient (au comptant) reste impayée. */
export const joursImpayee = (invoice) => {
  const d = invoice?.invoice_date || invoice?.created_at;
  if (!d) return 0;
  const debut = new Date(String(d).slice(0, 10) + 'T00:00:00');
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((auj - debut) / 86400000));
};

/**
 * Âge lisible, utile aussi pour les enfants :
 * moins d'un mois → « 6 jours », moins de 2 ans → « 14 mois », sinon « 27 ans ».
 * `dateNaissance` (AAAA-MM-JJ) prime ; `ageAns` sert de repli si la date manque.
 */
export const formatAge = (dateNaissance, ageAns) => {
  if (dateNaissance) {
    const n = new Date(String(dateNaissance).slice(0, 10) + 'T00:00:00');
    if (!Number.isNaN(n.getTime())) {
      const auj = new Date(); auj.setHours(0, 0, 0, 0);
      const jours = Math.max(0, Math.round((auj - n) / 86400000));
      let mois = (auj.getFullYear() - n.getFullYear()) * 12 + (auj.getMonth() - n.getMonth());
      if (auj.getDate() < n.getDate()) mois -= 1;
      if (mois < 1) return `${jours} jour${jours > 1 ? 's' : ''}`;
      if (mois < 24) return `${mois} mois`;
      const ans = Math.floor(mois / 12);
      return `${ans} ans`;
    }
  }
  if (ageAns === 0) return "moins d'un an";
  if (ageAns === null || ageAns === undefined || ageAns === '') return '';
  return `${ageAns} an${Number(ageAns) > 1 ? 's' : ''}`;
};

/** Âge en années (nombre) à partir de la date de naissance, ou null. */
export const ageEnAnnees = (dateNaissance) => {
  if (!dateNaissance) return null;
  const n = new Date(String(dateNaissance).slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(n.getTime())) return null;
  const auj = new Date();
  let a = auj.getFullYear() - n.getFullYear();
  if (auj.getMonth() < n.getMonth() || (auj.getMonth() === n.getMonth() && auj.getDate() < n.getDate())) a -= 1;
  return a;
};

/**
 * Statut lisible d'une facture patient. Les patients paient au comptant : au lieu
 * d'un « En retard » lié à une échéance, on dit depuis quand la facture est impayée.
 */
export const getInvoicePatientStatusLabel = (invoice) => {
  if (!invoice) return '';
  const { status } = invoice;
  if (['sent', 'overdue', 'partially_paid'].includes(status)) {
    const reste = parseFloat(invoice.balance_due ?? invoice.total_amount) || 0;
    if (reste <= 0) return 'Rien à encaisser';
    const j = joursImpayee(invoice);
    const acompte = status === 'partially_paid' || (invoice.payments || []).some((p) => p.status === 'success');
    const base = acompte ? 'Acompte versé' : 'Impayée';
    return j > 0 ? `${base} depuis ${j} j` : `${base} aujourd'hui`;
  }
  return getInvoiceStatusLabel(status);
};
