/**
 * Utilitaires pour gérer les devises et leurs symboles
 */

// Mapping des codes de devises vers leurs symboles
export const CURRENCY_SYMBOLS = {
  'CAD': 'CA$',
  'USD': '$',
  'EUR': '€',
  'GBP': '£',
  'XAF': 'FCFA',
  'XOF': 'FCFA',
  'MAD': 'DH',
  'TND': 'DT',
  'NGN': '₦',
};

// Position du symbole (avant ou après le montant)
export const CURRENCY_POSITION = {
  'CAD': 'before',
  'USD': 'before',
  'EUR': 'after',
  'GBP': 'before',
  'XAF': 'after',
  'XOF': 'after',
  'MAD': 'after',
  'TND': 'after',
  'NGN': 'before',
};

/**
 * Récupère le symbole de la devise
 * @param {string} currencyCode - Code de la devise (ex: 'CAD', 'EUR')
 * @returns {string} Symbole de la devise
 */
export const getCurrencySymbol = (currencyCode) => {
  return CURRENCY_SYMBOLS[currencyCode] || currencyCode;
};

// Devises sans centimes : le FCFA s'affiche toujours sans décimales.
export const ZERO_DECIMAL_CURRENCIES = ['XAF', 'XOF', 'JPY', 'KRW', 'GNF', 'RWF'];
const NBSP = '\u00A0'; // espace insécable entre le montant et le symbole

/**
 * Format de nombre unique de l'application : séparateur de milliers = espace
 * insécable, virgule décimale (fr-FR). Ex. formatNumber(70.1, 1) → « 70,1 ».
 */
export const formatNumber = (value, decimals = 0, { minDecimals } = {}) => {
  if (value === null || value === undefined || value === '') return '-';
  const n = typeof value === 'string' ? parseFloat(value) : Number(value);
  if (Number.isNaN(n)) return '-';
  // fr-FR sépare les milliers par une espace fine (U+202F), presque invisible avec
  // la police de l'application : on la remplace par une espace insécable normale.
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: minDecimals ?? decimals,
    maximumFractionDigits: decimals,
  }).replace(/\u202F/g, NBSP);
};

/**
 * Formate un montant avec le symbole de la devise.
 * Une seule règle pour toute l'application : « 1 500 FCFA » (0 décimale pour
 * le FCFA, espace insécable avant le symbole).
 * @param {number} amount - Montant à formater
 * @param {string} currencyCode - Code de la devise (XAF par défaut)
 * @param {number} decimals - Décimales pour les devises à centimes (défaut : 2)
 */
export const formatCurrency = (amount, currencyCode = 'XAF', decimals = 2) => {
  if (amount === null || amount === undefined || amount === '') amount = 0;
  const n = typeof amount === 'string' ? parseFloat(amount) : Number(amount);
  if (Number.isNaN(n)) return '-';
  const code = (currencyCode || 'XAF').toUpperCase();
  const digits = ZERO_DECIMAL_CURRENCIES.includes(code) ? 0 : decimals;
  const symbol = getCurrencySymbol(code);
  const position = CURRENCY_POSITION[code] || 'before';
  const formattedAmount = formatNumber(n, digits);
  return position === 'after' ? `${formattedAmount}${NBSP}${symbol}` : `${symbol}${NBSP}${formattedAmount}`;
};

/**
 * Formate un montant de manière compacte (K, M, etc.)
 * @param {number} amount - Montant à formater
 * @param {string} currencyCode - Code de la devise
 * @returns {string} Montant formaté de manière compacte
 */
export const formatCurrencyCompact = (amount, currencyCode = 'XAF') => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '-';
  }

  const symbol = getCurrencySymbol(currencyCode);
  const position = CURRENCY_POSITION[currencyCode] || 'before';

  let formattedAmount;
  if (amount >= 1000000) {
    formattedAmount = formatNumber(amount / 1000000, 1) + '\u00A0M';
  } else if (amount >= 1000) {
    formattedAmount = formatNumber(amount / 1000, 1) + '\u00A0k';
  } else {
    formattedAmount = formatNumber(amount, 0);
  }

  if (position === 'after') {
    return `${formattedAmount}${NBSP}${symbol}`;
  } else {
    return `${symbol}${NBSP}${formattedAmount}`;
  }
};

/**
 * Parse un montant formaté en nombre
 * @param {string} formattedAmount - Montant formaté
 * @returns {number} Montant en nombre
 */
export const parseCurrency = (formattedAmount) => {
  if (!formattedAmount) return 0;

  // Enlever tous les symboles, espaces et lettres
  const cleaned = formattedAmount.replace(/[^0-9.,]/g, '');
  // Remplacer virgule par point pour le parsing
  const normalized = cleaned.replace(',', '.');

  return parseFloat(normalized) || 0;
};

export default {
  getCurrencySymbol,
  formatCurrency,
  formatCurrencyCompact,
  parseCurrency,
  CURRENCY_SYMBOLS,
  CURRENCY_POSITION,
};
