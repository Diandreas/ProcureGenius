// Montant en toutes lettres pour les documents generes sur l'appareil
// (« Arretee la presente facture a la somme de : ... »).
// Meme regles que le filtre serveur amount_in_words
// (apps/invoicing/templatetags/invoice_filters.py) : francais (regles de 1990
// non appliquees : « vingt et un », « quatre-vingts », « deux cents ») ou anglais.

// Devises sans centimes en usage courant
export const ZERO_DECIMALS = new Set(['XAF', 'XOF', 'GNF', 'JPY', 'KRW', 'CDF']);

const FR_UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
  'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const FR_TENS = { 20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante' };
const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const CURRENCY_WORDS = {
  fr: {
    XAF: ['franc CFA', 'francs CFA'], XOF: ['franc CFA', 'francs CFA'], EUR: ['euro', 'euros'],
    USD: ['dollar', 'dollars'], CAD: ['dollar canadien', 'dollars canadiens'], GBP: ['livre sterling', 'livres sterling'],
    GNF: ['franc guinéen', 'francs guinéens'], CDF: ['franc congolais', 'francs congolais'], NGN: ['naira', 'nairas'],
    MAD: ['dirham', 'dirhams'], TND: ['dinar', 'dinars'], CHF: ['franc suisse', 'francs suisses'],
  },
  en: {
    XAF: ['CFA franc', 'CFA francs'], XOF: ['CFA franc', 'CFA francs'], EUR: ['euro', 'euros'],
    USD: ['dollar', 'dollars'], CAD: ['Canadian dollar', 'Canadian dollars'], GBP: ['pound sterling', 'pounds sterling'],
    GNF: ['Guinean franc', 'Guinean francs'], CDF: ['Congolese franc', 'Congolese francs'], NGN: ['naira', 'naira'],
    MAD: ['dirham', 'dirhams'], TND: ['dinar', 'dinars'], CHF: ['Swiss franc', 'Swiss francs'],
  },
};

function frBelow100(n, final = true) {
  if (n <= 16) return FR_UNITS[n];
  if (n < 20) return `dix-${FR_UNITS[n - 10]}`;
  if (n < 70) {
    const t = Math.floor(n / 10);
    const u = n % 10;
    const base = FR_TENS[t * 10];
    if (u === 0) return base;
    return base + (u === 1 ? ' et un' : `-${FR_UNITS[u]}`);
  }
  if (n < 80) {
    const u = n - 60;
    return `soixante${u === 11 ? ' et ' : '-'}${frBelow100(u)}`;
  }
  const u = n - 80;
  if (u === 0) return final ? 'quatre-vingts' : 'quatre-vingt';
  return `quatre-vingt-${frBelow100(u)}`;
}

function frBelow1000(n, final = true) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h === 0) return frBelow100(r, final);
  const head = h === 1 ? 'cent' : `${FR_UNITS[h]} cent`;
  if (r === 0) return head + (h > 1 && final ? 's' : '');
  return `${head} ${frBelow100(r, final)}`;
}

function frWords(n) {
  if (n === 0) return 'zéro';
  const parts = [];
  let rest = n;
  for (const [value, sing, plur] of [[1e9, 'milliard', 'milliards'], [1e6, 'million', 'millions']]) {
    const q = Math.floor(rest / value);
    rest %= value;
    if (q) parts.push(`${frWords(q)} ${q === 1 ? sing : plur}`);
  }
  const q = Math.floor(rest / 1000);
  rest %= 1000;
  if (q) parts.push(q === 1 ? 'mille' : `${frBelow1000(q, false)} mille`);
  if (rest) parts.push(frBelow1000(rest));
  return parts.join(' ');
}

function enBelow1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const words = [];
  if (h) words.push(`${EN_UNITS[h]} hundred`);
  if (r) {
    if (r < 20) words.push(EN_UNITS[r]);
    else words.push(EN_TENS[Math.floor(r / 10)] + (r % 10 ? `-${EN_UNITS[r % 10]}` : ''));
  }
  return words.join(' ');
}

function enWords(n) {
  if (n === 0) return 'zero';
  const parts = [];
  let rest = n;
  for (const [value, name] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand']]) {
    const q = Math.floor(rest / value);
    rest %= value;
    if (q) parts.push(`${enBelow1000(q)} ${name}`);
  }
  if (rest) parts.push(enBelow1000(rest));
  return parts.join(' ');
}

/**
 * Montant en toutes lettres.
 * amountInWords(107325, 'XAF', 'fr') -> « Cent sept mille trois cent vingt-cinq francs CFA »
 * amountInWords(1234.5, 'EUR', 'en') -> « One thousand two hundred thirty-four euros and fifty cents »
 * @param {number|string} value  montant
 * @param {string} [code]        code devise (defaut EUR)
 * @param {string} [language]    'en' -> anglais, sinon francais
 * @returns {string} '' si le montant est illisible
 */
export function amountInWords(value, code, language) {
  const cur = String(code || 'EUR').toUpperCase();
  const n = Math.abs(typeof value === 'number' ? value : parseFloat(value));
  if (!Number.isFinite(n) || n >= 1e15) return '';
  const lang = String(language || 'fr').slice(0, 2).toLowerCase() === 'en' ? 'en' : 'fr';
  const decimals = ZERO_DECIMALS.has(cur) ? 0 : 2;
  // Arrondi commercial (EPSILON : 1.005 -> 1.01) en centimes entiers
  const totalCents = decimals ? Math.round((n + Number.EPSILON) * 100) : Math.round(n + Number.EPSILON) * 100;
  const whole = Math.floor(totalCents / 100);
  const cents = decimals ? totalCents % 100 : 0;
  const words = lang === 'en' ? enWords : frWords;
  const [sing, plur] = CURRENCY_WORDS[lang][cur] || [cur, cur];
  let unit = whole <= 1 ? sing : plur;
  if (lang === 'fr' && whole >= 1e6 && whole % 1e6 === 0) unit = `de ${unit}`; // « un million de francs CFA »
  let text = `${words(whole)} ${unit}`;
  if (cents) {
    const sub = lang === 'en' ? ['cent', 'cents'] : ['centime', 'centimes'];
    text += ` ${lang === 'en' ? 'and' : 'et'} ${words(cents)} ${cents === 1 ? sub[0] : sub[1]}`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default amountInWords;
