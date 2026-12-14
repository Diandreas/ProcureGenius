// Generation locale (cote client) d'un PDF de facture, via @react-pdf/renderer.
// Sert hors-ligne (le PDF backend n'est pas joignable), pour les factures
// BROUILLON pas encore synchronisees, et de secours si le moteur PDF du serveur
// ne repond pas.
//
// Mise en page professionnelle, proche des PDF du serveur : en-tete avec logo
// (a cote du nom s'il est carre, au-dessus s'il est large), identifiants legaux
// du vendeur, bloc client + dates, tableau d'articles dont l'en-tete se repete
// sur chaque page, totaux avec ventilation de TVA, montant en toutes lettres,
// coordonnees bancaires, zone « Cachet et signature », pied de page avec les
// mentions du vendeur et « Page X / Y ». Mention « BROUILLON » si la facture
// n'a pas encore de numero serveur.

import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet, Font, pdf } from '@react-pdf/renderer';
import i18n from '../i18n/config';
import { computeVat, exemptionMentionKey, formatRate, toNumber, roundMoney, LEGAL_MENTION_DEFAULTS } from '../utils/vat';
import { getCachedVatSettings, normaliser } from '../hooks/useVatSettings';
import { amountInWords, ZERO_DECIMALS } from '../utils/amountInWords';
import { loadOrgSettings, loadForAccount } from './offline/orgCache';
import { getPrintLogo, logoUrlFrom, logoSize } from './printLogo';

// Pas de cesure automatique (« syn-chronisé », « BROUIL-LON ») : les mots
// longs passent entiers a la ligne. Ce fichier est le seul utilisateur de
// @react-pdf dans l'application.
Font.registerHyphenationCallback((word) => [word]);

// Libelles traduits dans la langue courante de l'interface
const t = (key, options) => i18n.t(`invoices:offlinePdf.${key}`, options);
const tv = (key, options) => i18n.t(`invoices:vat.${key}`, options);
const tp = (key, fallback, options) => i18n.t(`invoices:print.${key}`, { defaultValue: fallback, ...options });

const docLang = () => String(i18n.language || 'fr').slice(0, 2).toLowerCase();
const isEn = () => docLang() !== 'fr';

// Libelles propres a ce document (FR / EN) ; une traduction ajoutee plus tard
// sous invoices:offlinePdf.<cle> est prioritaire.
const LABELS = {
  fr: {
    issuedOn: "Date d'émission", dueOn: 'Échéance', paymentTerms: 'Conditions de paiement',
    paymentMethod: 'Mode de paiement', poRef: 'Réf. bon de commande', currencyLabel: 'Devise',
    subject: 'Objet', quotedFor: 'Destinataire', lineNo: 'N°', discountCol: 'Rem.', vatCol: 'TVA', taxId: 'N° contribuable',
    contact: 'Contact', totalExclTax: 'Total HT', notes: 'Notes', bankDetails: 'Coordonnées bancaires',
    bank: 'Banque', account: 'Compte / IBAN', swift: 'SWIFT / BIC', stamp: 'Cachet et signature',
    acceptance: 'Bon pour accord (date, cachet et signature du client)',
    wordsInvoice: 'Arrêtée la présente facture à la somme de :',
    wordsQuote: 'Arrêté le présent devis à la somme de :',
    page: 'Page', of: '/', draftWatermark: 'BROUILLON', status: 'Statut', batch: 'Lot',
  },
  en: {
    issuedOn: 'Issue date', dueOn: 'Due date', paymentTerms: 'Payment terms',
    paymentMethod: 'Payment method', poRef: 'PO reference', currencyLabel: 'Currency',
    subject: 'Subject', quotedFor: 'Prepared for', lineNo: '#', discountCol: 'Disc.', vatCol: 'VAT', taxId: 'Tax ID',
    contact: 'Contact', totalExclTax: 'Total excl. tax', notes: 'Notes', bankDetails: 'Bank details',
    bank: 'Bank', account: 'Account / IBAN', swift: 'SWIFT / BIC', stamp: 'Stamp & signature',
    acceptance: 'Accepted by the customer (date, stamp & signature)',
    wordsInvoice: 'This invoice is set at the sum of:',
    wordsQuote: 'This quote is set at the sum of:',
    page: 'Page', of: '/', draftWatermark: 'DRAFT', status: 'Status', batch: 'Batch',
  },
};
const L = (key) => t(`doc.${key}`, { defaultValue: (isEn() ? LABELS.en : LABELS.fr)[key] });

// ── Couleurs ──────────────────────────────────────────────────────────────

const DEFAULT_BRAND = '#2563eb';
const INK = '#111827';
const TEXT = '#1f2937';
const MUTED = '#4b5563';
const LINE = '#d9dde3';
const ZEBRA = '#f6f7f9';
const LH = 1.35; // interligne du texte courant

const normHex = (c) => {
  const s = String(c || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return DEFAULT_BRAND;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// Couleur de marque + variantes lisibles (une marque tres claire n'est jamais
// utilisee pour du texte sur fond blanc ni sous du texte blanc).
const brandPalette = (color) => {
  const brand = normHex(color);
  const light = luminance(brand) > 0.45;
  return {
    brand,
    ink: light ? INK : brand, // titres en couleur de marque
    onBrand: light ? INK : '#ffffff', // texte sur fond de marque
  };
};

// ── Montants et dates (police PDF standard : caracteres Latin-1 + €) ──────

const PDF_SYMBOLS = {
  EUR: '€', USD: '$', CAD: '$', GBP: '£', CHF: 'CHF', XAF: 'FCFA', XOF: 'FCFA', MAD: 'DH',
  TND: 'DT', NGN: 'NGN', GHS: 'GHS', KES: 'KSh', ZAR: 'R', CDF: 'FC', GNF: 'FG',
};
const SYMBOL_BEFORE = new Set(['USD', 'GBP', 'NGN', 'GHS', 'KES', 'ZAR']);
const NBSP = '\u00A0';

// « 107 325 FCFA », « 1 234,56 € », « €1,234.56 » (meme regle que le filtre money du serveur)
export const money = (value, code) => {
  const cur = String(code || 'XAF').toUpperCase();
  const lang = docLang();
  const decimals = ZERO_DECIMALS.has(cur) ? 0 : 2;
  const n = toNumber(value);
  const abs = decimals ? roundMoney(Math.abs(n)) : Math.round(Math.abs(n));
  const [intPart, frac] = abs.toFixed(decimals).split('.');
  const groupSep = lang === 'en' ? ',' : (lang === 'de' ? '.' : NBSP);
  const decSep = lang === 'en' ? '.' : ',';
  const number = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep) + (frac ? decSep + frac : '');
  const symbol = PDF_SYMBOLS[cur] || cur;
  let text;
  if ((lang === 'en' && (cur === 'EUR' || cur === 'CAD')) || SYMBOL_BEFORE.has(cur)) {
    text = symbol.length === 1 ? `${symbol}${number}` : `${symbol}${NBSP}${number}`;
  } else {
    text = `${number}${NBSP}${symbol}`;
  }
  return n < 0 && abs > 0 ? `-${text}` : text;
};

const fmtDate = (d) => {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  try {
    return date.toLocaleDateString(i18n.language || 'fr', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return String(d);
  }
};

const fmtQty = (q) => {
  const n = toNumber(q);
  try { return n.toLocaleString(i18n.language || 'fr', { maximumFractionDigits: 3 }).replace(/\u202F/g, NBSP); } catch { return String(n); }
};

// Les polices PDF standard (Helvetica) ne couvrent que le jeu Windows-1252 :
// les autres caracteres saisis (fleches, espaces fines, emojis...) sont
// remplaces par un equivalent lisible au lieu de s'afficher en signes errones.
const WIN1252_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const PDF_REPLACE = {
  '→': '->', '←': '<-', '⇒': '=>', '↔': '<->', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~',
  '−': '-', '‐': '-', '‑': '-', '‒': '-', '―': '—', '′': "'", '″': '"', '‹': '<', '›': '>',
  '✓': 'v', '✔': 'v', '★': '*', '☆': '*', '●': '•', '▪': '•', '◦': '•', '✕': 'x', '✗': 'x',
  'ł': 'l', 'Ł': 'L', 'ő': 'ö', 'ű': 'ü', 'ș': 's', 'ț': 't', 'Ș': 'S', 'Ț': 'T', 'ğ': 'g', 'ı': 'i', 'İ': 'I',
  'ā': 'a', 'ē': 'e', 'ī': 'i', 'ō': 'o', 'ū': 'u', 'ě': 'e', 'č': 'c', 'ř': 'r', 'ń': 'n', 'ś': 's', 'ź': 'z', 'ż': 'z', 'ę': 'e', 'ą': 'a', 'ć': 'c',
};
const safeChar = (ch) => {
  if (WIN1252_EXTRA.includes(ch)) return ch;
  if (PDF_REPLACE[ch]) return PDF_REPLACE[ch];
  if (/\p{M}/u.test(ch)) return ''; // accent combinant isole
  // Lettre accentuee hors Latin-1 : lettre de base (« ă » -> « a »)
  const base = ch.normalize('NFD').replace(/\p{M}/gu, '');
  return /^[\x20-\x7E\u00A0-\u00FF]+$/.test(base) ? base : '?';
};
export const pdfSafe = (value) => String(value ?? '')
  .replace(/[\u2000-\u200A\u202F\u205F]/g, NBSP)
  .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
  .replace(/[^\n\t\x20-\x7E\u00A0-\u00FF]/gu, safeChar);

// Texte brut (descriptions eventuellement saisies en texte riche)
const plain = (s) => pdfSafe(String(s || '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\n{3,}/g, '\n\n').trim());

// ── Logo : taille selon ses proportions ──────────────────────────────────

// Logo large (ratio > 1,8) : au-dessus du nom ; carre / rond : a cote.
const logoBox = (logo) => {
  const size = logoSize(logo);
  const stack = Boolean(size && size.w / size.h > 1.8);
  const maxW = stack ? 190 : 104;
  const maxH = stack ? 62 : 60;
  if (!size) return { stack, width: maxW, height: maxH };
  const scale = Math.min(maxW / size.w, maxH / size.h);
  return { stack, width: Math.round(size.w * scale), height: Math.round(size.h * scale) };
};

// ── Styles ───────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  page: {
    paddingTop: 34, paddingBottom: 78, paddingHorizontal: 40,
    fontSize: 9.5, color: TEXT, fontFamily: 'Helvetica',
    // Pas d'interligne au niveau de la page : herite par le numero de page
    // dynamique, il l'empeche de s'afficher (@react-pdf 4). Chaque style de
    // texte porte donc le sien (LH).
  },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 5 },
  watermark: {
    position: 'absolute', top: 340, left: -60, right: -60, textAlign: 'center',
    fontSize: 88, fontFamily: 'Helvetica-Bold', color: '#eceef2', letterSpacing: 6, transform: 'rotate(-32deg)',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  sellerCol: { width: '60%' },
  sellerSide: { flexDirection: 'row', alignItems: 'flex-start' },
  sellerText: { flexGrow: 1, flexShrink: 1 },
  sellerName: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: INK, marginBottom: 3, lineHeight: 1.2 },
  sellerLine: { fontSize: 8.5, color: MUTED, lineHeight: 1.35 },
  sellerIds: { fontSize: 8, color: TEXT, marginTop: 2, lineHeight: 1.35 },
  docCol: { width: '38%' },
  docTitle: { fontSize: 24, lineHeight: 1.1, fontFamily: 'Helvetica-Bold', letterSpacing: 1.5, textAlign: 'right' },
  docNumber: { fontSize: 10.5, lineHeight: 1.3, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 4, textAlign: 'right' },
  pillRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 },
  pill: {
    paddingVertical: 2, paddingHorizontal: 7, borderRadius: 8, borderWidth: 1, lineHeight: 1.2,
    fontSize: 7.5, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase', letterSpacing: 0.5,
  },
  draftTag: {
    marginTop: 6, backgroundColor: '#fff4d6', color: '#6b4a00', borderWidth: 1, borderColor: '#e8c766',
    paddingVertical: 3, paddingHorizontal: 6, borderRadius: 3, fontSize: 7.5, textAlign: 'right', lineHeight: LH,
  },
  rule: { height: 1.5, marginTop: 12, marginBottom: 14 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  clientBox: { width: '52%', backgroundColor: ZEBRA, borderLeftWidth: 2.5, paddingVertical: 8, paddingHorizontal: 10 },
  metaBox: { width: '44%' },
  label: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 3, lineHeight: LH },
  clientName: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: INK, marginBottom: 2, lineHeight: LH },
  clientLine: { fontSize: 8.5, color: MUTED, lineHeight: LH },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, borderBottomWidth: 0.6, borderBottomColor: LINE },
  metaKey: { fontSize: 8.5, color: MUTED, lineHeight: LH },
  metaVal: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: INK, textAlign: 'right', maxWidth: '62%', lineHeight: LH },
  subject: { marginTop: 12, fontSize: 9.5, color: TEXT, lineHeight: LH },
  subjectKey: { fontFamily: 'Helvetica-Bold', color: INK },
  table: { marginTop: 14 },
  th: { flexDirection: 'row', paddingVertical: 5.5, paddingHorizontal: 2 },
  thText: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase', letterSpacing: 0.4, lineHeight: LH },
  tr: { flexDirection: 'row', paddingVertical: 4.5, paddingHorizontal: 2, borderBottomWidth: 0.6, borderBottomColor: LINE },
  trAlt: { backgroundColor: ZEBRA },
  cNo: { width: 22, paddingHorizontal: 3, color: MUTED },
  cDesc: { flex: 1, paddingHorizontal: 4 },
  cQty: { width: 44, paddingHorizontal: 4, textAlign: 'right' },
  cPrice: { width: 82, paddingHorizontal: 4, textAlign: 'right' },
  cDisc: { width: 40, paddingHorizontal: 4, textAlign: 'right' },
  cVat: { width: 46, paddingHorizontal: 4, textAlign: 'right' },
  cTotal: { width: 88, paddingHorizontal: 4, textAlign: 'right' },
  itemName: { fontSize: 9, color: INK, lineHeight: LH },
  itemSub: { fontSize: 7.5, color: MUTED, marginTop: 1, lineHeight: LH },
  num: { fontSize: 9, color: TEXT, lineHeight: LH },
  numStrong: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: INK, lineHeight: LH },
  summary: { marginTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  summaryLeft: { width: '50%', paddingRight: 8 },
  totals: { width: '46%' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, paddingHorizontal: 8 },
  totalSub: { fontSize: 8.5, color: MUTED, lineHeight: LH },
  totalKey: { fontSize: 9, color: TEXT, lineHeight: LH },
  totalVal: { fontSize: 9, color: INK, textAlign: 'right', lineHeight: LH },
  grandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingVertical: 7, paddingHorizontal: 8 },
  grandText: { fontSize: 12, fontFamily: 'Helvetica-Bold' },
  exemptMention: { marginTop: 6, fontSize: 8, fontStyle: 'italic', color: MUTED, textAlign: 'right', lineHeight: LH },
  words: { marginBottom: 10, paddingVertical: 6, paddingHorizontal: 9, backgroundColor: ZEBRA, borderLeftWidth: 2.5 },
  wordsLead: { fontSize: 8, color: MUTED, lineHeight: LH },
  wordsText: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 1, lineHeight: LH },
  blockTitle: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 3, lineHeight: LH },
  notes: { fontSize: 8.5, color: TEXT, lineHeight: 1.4 },
  closing: { marginTop: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  bankBox: { width: '50%' },
  bankRow: { flexDirection: 'row', marginBottom: 1.5 },
  bankKey: { width: 82, fontSize: 8.5, color: MUTED, lineHeight: LH },
  bankVal: { flex: 1, fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: INK, lineHeight: LH },
  stampBox: { width: '42%', marginLeft: 'auto' },
  stampArea: { height: 66, borderWidth: 0.8, borderColor: '#9aa1ab', borderStyle: 'dashed', borderRadius: 3 },
  footer: {
    position: 'absolute', bottom: 24, left: 40, right: 40, paddingTop: 6,
    borderTopWidth: 0.8, borderTopColor: LINE,
  },
  footerText: { paddingRight: 70 },
  footerLine: { fontSize: 7, color: MUTED, lineHeight: 1.4 },
  footerStrong: { fontSize: 7, color: INK, fontFamily: 'Helvetica-Bold', lineHeight: 1.4 },
  pageNo: { position: 'absolute', bottom: 24, right: 40, width: 90, fontSize: 7.5, color: MUTED, textAlign: 'right' },
});

// ── Donnees vendeur ──────────────────────────────────────────────────────

// Identite du vendeur tiree des reglages de l'organisation (reponse de
// /accounts/organization/settings/ ou sa copie memorisee sur l'appareil).
const sellerFromSettings = (s) => {
  if (!s || typeof s !== 'object') return null;
  // Identifiants legaux (hors TVA / n° fiscal, deja affiches via `vat`)
  const ids = [
    ['NIU', s.company_niu],
    ['RCCM', s.company_rccm_number],
    ['RC', s.company_rc_number],
    [i18n.t('invoices:offlinePdf.gst', { defaultValue: 'TPS' }), s.company_gst_number],
    [i18n.t('invoices:offlinePdf.qst', { defaultValue: 'TVQ' }), s.company_qst_number],
    ['NEQ', s.company_neq],
  ].filter(([, v]) => v);
  return {
    name: pdfSafe(s.company_name || s.name || ''),
    address: pdfSafe(s.company_address || s.address || ''),
    phone: pdfSafe(s.company_phone || s.phone || ''),
    email: pdfSafe(s.company_email || s.email || ''),
    website: pdfSafe(s.company_website || ''),
    ids: ids.map(([label, value]) => [label, pdfSafe(value)]),
  };
};

// Couleur de marque et coordonnees bancaires : reglages complets de
// l'organisation (memorises sur l'appareil, camelCase) ou reponse fournie.
const brandingFrom = (settings) => {
  const all = loadForAccount('settings_all') || {};
  const pick = (...keys) => {
    for (const k of keys) {
      const v = settings?.[k] ?? all?.[k];
      if (v) return pdfSafe(v);
    }
    return '';
  };
  return {
    brandColor: pick('brand_color', 'brandColor'),
    bank: {
      name: pick('company_bank_name', 'companyBankName'),
      account: pick('company_bank_account', 'companyBankAccount'),
      swift: pick('company_bank_swift', 'companyBankSwift'),
    },
  };
};

// ── Document ─────────────────────────────────────────────────────────────

export const InvoiceDoc = ({ invoice, currency, vat, seller, logo, brandColor, bank }) => {
  const pal = brandPalette(brandColor);
  const lang = i18n.language;
  const isDraft = !invoice.invoice_number || String(invoice.invoice_number).startsWith('BROUILLON') || Boolean(invoice._offline);
  const isQuote = Boolean(invoice.is_quote) || invoice.status === 'quote';
  const client = (typeof invoice.client === 'object' && invoice.client) || invoice.client_detail || {};
  const clientName = pdfSafe(invoice.client_detail?.name || invoice.client_name || client.name || '—');
  const clientAddress = pdfSafe(invoice.billing_address || client.address || '');

  // Lignes : total de la ligne (remise de ligne comprise) si le serveur ne l'a pas fourni
  const items = (invoice.items || []).map((it) => {
    const qty = toNumber(it.quantity ?? 1);
    const unit = toNumber(it.unit_price);
    const disc = toNumber(it.discount_percent);
    const line = it.total_price != null ? toNumber(it.total_price) : qty * unit * (1 - disc / 100);
    return { ...it, qty, unit, disc, line, total_price: line };
  });
  const subtotal = invoice.subtotal != null ? toNumber(invoice.subtotal) : items.reduce((s, it) => s + it.line, 0);
  const total = invoice.total_amount != null ? toNumber(invoice.total_amount) : subtotal;

  // TVA : ventilation par taux (obligatoire en Allemagne) ou mention des petites entreprises exonérées
  const taxAmount = toNumber(invoice.tax_amount);
  const discountAmount = toNumber(invoice.discount_amount);
  const showExempt = Boolean(vat?.vatExempt) && !(taxAmount > 0);
  const breakdown = showExempt ? [] : computeVat(items, subtotal, discountAmount).breakdown;
  const mentionKey = exemptionMentionKey(vat?.country);
  const showVatCol = breakdown.length > 1 || items.some((it) => toNumber(it.tax_rate) > 0);
  const showDiscCol = items.some((it) => it.disc > 0);

  const sellerIds = [
    ...(seller?.ids || []),
    ...(vat?.vatNumber ? [[tv('vatId'), pdfSafe(vat.vatNumber)]] : []),
    ...(vat?.taxNumber ? [[tv('taxNumber'), pdfSafe(vat.taxNumber)]] : []),
  ];
  const contacts = [seller?.phone, seller?.email, seller?.website].filter(Boolean);
  const box = logo ? logoBox(logo) : null;
  const wordsLang = docLang() === 'fr' || docLang() === 'en';
  const words = wordsLang ? amountInWords(total, currency, docLang()) : '';
  const notes = plain(invoice.notes || invoice.description);
  const hasBank = Boolean(bank && (bank.name || bank.account || bank.swift));
  const statusLabel = invoice.status
    ? i18n.t(`invoices:status.${invoice.status}`, { defaultValue: invoice.status })
    : '';
  const paymentMethod = invoice.payment_method
    ? i18n.t(`invoices:paymentMethodLabels.${invoice.payment_method}`, { defaultValue: invoice.payment_method })
    : '';

  const metaRows = [
    [L('issuedOn'), fmtDate(invoice.issue_date || invoice.created_at)],
    [L('dueOn'), fmtDate(invoice.due_date)],
    [L('paymentTerms'), pdfSafe(invoice.payment_terms)],
    [L('paymentMethod'), typeof paymentMethod === 'string' ? pdfSafe(paymentMethod) : ''],
    [L('poRef'), pdfSafe(invoice.purchase_order_number)],
    [L('currencyLabel'), String(currency || '').toUpperCase()],
  ].filter(([, v]) => v);

  const sellerBlock = (
    <View style={styles.sellerText}>
      <Text style={[styles.sellerName, !logo ? { color: pal.ink, fontSize: 16 } : null]}>{seller?.name || 'Procura'}</Text>
      {seller?.address ? <Text style={styles.sellerLine}>{seller.address}</Text> : null}
      {contacts.length ? <Text style={styles.sellerLine}>{contacts.join('  ·  ')}</Text> : null}
      {sellerIds.length ? (
        <Text style={styles.sellerIds}>
          {sellerIds.map(([label, value], i) => `${i ? '   ' : ''}${label} : ${value}`).join('')}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Document title={`${isQuote ? tp('quote', 'DEVIS') : t('title')} ${invoice.invoice_number || ''}`.trim()} author={seller?.name || 'Procura'}>
      <Page size="A4" style={styles.page}>
        {/* Filigrane des brouillons, sous le contenu */}
        {isDraft ? <Text fixed style={styles.watermark}>{L('draftWatermark')}</Text> : null}
        <View fixed style={[styles.topBar, { backgroundColor: pal.brand }]} />

        {/* En-tete : vendeur | type de document */}
        <View style={styles.header}>
          <View style={styles.sellerCol}>
            {box && box.stack ? (
              <View>
                <Image src={logo} style={{ width: box.width, height: box.height, objectFit: 'contain', marginBottom: 8 }} />
                {sellerBlock}
              </View>
            ) : (
              <View style={styles.sellerSide}>
                {box ? <Image src={logo} style={{ width: box.width, height: box.height, objectFit: 'contain', marginRight: 12 }} /> : null}
                {sellerBlock}
              </View>
            )}
          </View>
          <View style={styles.docCol}>
            <Text style={[styles.docTitle, { color: pal.ink }]}>{isQuote ? tp('quote', 'DEVIS') : t('title')}</Text>
            <Text style={styles.docNumber}>{t('number', { number: pdfSafe(invoice.invoice_number) || '—' })}</Text>
            {statusLabel && !isDraft ? (
              <View style={styles.pillRow}>
                <Text style={[styles.pill, { borderColor: pal.ink, color: pal.ink }]}>{pdfSafe(statusLabel)}</Text>
              </View>
            ) : null}
            {isDraft && <Text style={styles.draftTag}>{t('draftTag')}</Text>}
          </View>
        </View>
        <View style={[styles.rule, { backgroundColor: pal.brand }]} />

        {/* Client | dates et references */}
        <View style={styles.infoRow}>
          <View style={[styles.clientBox, { borderLeftColor: pal.brand }]}>
            <Text style={[styles.label, { color: pal.ink }]}>{isQuote ? L('quotedFor') : t('billedTo')}</Text>
            <Text style={styles.clientName}>{clientName}</Text>
            {client.contact_person ? <Text style={styles.clientLine}>{L('contact')} : {pdfSafe(client.contact_person)}</Text> : null}
            {clientAddress ? <Text style={styles.clientLine}>{clientAddress}</Text> : null}
            {client.email || client.phone ? (
              <Text style={styles.clientLine}>{pdfSafe([client.phone, client.email].filter(Boolean).join('  ·  '))}</Text>
            ) : null}
            {client.vat_number || client.tax_id ? (
              <Text style={[styles.clientLine, { color: TEXT }]}>
                {client.vat_number ? tv('vatId') : L('taxId')} : {pdfSafe(client.vat_number || client.tax_id)}
              </Text>
            ) : null}
          </View>
          <View style={styles.metaBox}>
            {metaRows.map(([k, v]) => (
              <View key={k} style={styles.metaRow}>
                <Text style={styles.metaKey}>{k}</Text>
                <Text style={styles.metaVal}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {invoice.title ? (
          <Text style={styles.subject}>
            <Text style={styles.subjectKey}>{L('subject')} : </Text>{pdfSafe(invoice.title)}
          </Text>
        ) : null}

        {/* Articles : l'en-tete du tableau est repete sur chaque page */}
        <View style={styles.table}>
          <View fixed style={[styles.th, { backgroundColor: pal.brand }]}>
            <Text style={[styles.cNo, styles.thText, { color: pal.onBrand }]}>{L('lineNo')}</Text>
            <Text style={[styles.cDesc, styles.thText, { color: pal.onBrand }]}>{t('description')}</Text>
            <Text style={[styles.cQty, styles.thText, { color: pal.onBrand }]}>{t('qty')}</Text>
            <Text style={[styles.cPrice, styles.thText, { color: pal.onBrand }]}>{t('unitPrice')}</Text>
            {showDiscCol ? <Text style={[styles.cDisc, styles.thText, { color: pal.onBrand }]}>{L('discountCol')}</Text> : null}
            {showVatCol ? <Text style={[styles.cVat, styles.thText, { color: pal.onBrand }]}>{L('vatCol')}</Text> : null}
            <Text style={[styles.cTotal, styles.thText, { color: pal.onBrand }]}>{t('total')}</Text>
          </View>
          {items.map((it, i) => {
            const details = plain(it.detailed_description);
            const refs = pdfSafe([it.product_reference, it.batch_number ? `${L('batch')} ${it.batch_number}` : ''].filter(Boolean).join('  ·  '));
            return (
              <View style={[styles.tr, i % 2 ? styles.trAlt : null]} key={it.id || i} wrap={false}>
                <Text style={[styles.cNo, styles.num, { color: MUTED }]}>{i + 1}</Text>
                <View style={styles.cDesc}>
                  <Text style={styles.itemName}>{plain(it.description || it.product_name) || '—'}</Text>
                  {refs ? <Text style={styles.itemSub}>{refs}</Text> : null}
                  {details ? <Text style={styles.itemSub}>{details}</Text> : null}
                </View>
                <Text style={[styles.cQty, styles.num]}>{fmtQty(it.qty)}</Text>
                <Text style={[styles.cPrice, styles.num]}>{money(it.unit, currency)}</Text>
                {showDiscCol ? <Text style={[styles.cDisc, styles.num]}>{it.disc > 0 ? `${formatRate(it.disc, lang)}${NBSP}%` : ''}</Text> : null}
                {showVatCol ? <Text style={[styles.cVat, styles.num]}>{`${formatRate(toNumber(it.tax_rate), lang)}${NBSP}%`}</Text> : null}
                <Text style={[styles.cTotal, styles.numStrong]}>{money(it.line, currency)}</Text>
              </View>
            );
          })}
        </View>

        {/* Totaux (jamais coupes entre deux pages) */}
        <View wrap={false} style={styles.summary}>
          <View style={styles.summaryLeft}>
            {/* Montant en toutes lettres */}
            {words ? (
              <View style={[styles.words, { borderLeftColor: pal.brand }]}>
                <Text style={styles.wordsLead}>{isQuote ? L('wordsQuote') : L('wordsInvoice')}</Text>
                <Text style={styles.wordsText}>{words}</Text>
              </View>
            ) : null}
            {notes ? (
              <View>
                <Text style={[styles.blockTitle, { color: pal.ink }]}>{L('notes')}</Text>
                <Text style={styles.notes}>{notes}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.totals}>
            <View style={styles.totalRow}>
              <Text style={styles.totalKey}>{t('subtotal')}</Text>
              <Text style={styles.totalVal}>{money(subtotal, currency)}</Text>
            </View>
            {discountAmount > 0 && (
              <View style={styles.totalRow}>
                <Text style={styles.totalKey}>{i18n.t('invoices:discount.title')}</Text>
                <Text style={styles.totalVal}>-{money(discountAmount, currency)}</Text>
              </View>
            )}
            {discountAmount > 0 && (breakdown.length > 0 || taxAmount > 0) && (
              <View style={styles.totalRow}>
                <Text style={styles.totalKey}>{L('totalExclTax')}</Text>
                <Text style={styles.totalVal}>{money(subtotal - discountAmount, currency)}</Text>
              </View>
            )}
            {breakdown.length > 0 ? breakdown.map((g) => (
              <View key={g.rate}>
                <View style={styles.totalRow}>
                  <Text style={styles.totalSub}>{tv('netAtRate', { rate: formatRate(g.rate, lang) })}</Text>
                  <Text style={styles.totalSub}>{money(g.base, currency)}</Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={styles.totalKey}>{tv('vatAtRate', { rate: formatRate(g.rate, lang) })}</Text>
                  <Text style={styles.totalVal}>{money(g.vat, currency)}</Text>
                </View>
              </View>
            )) : invoice.tax_amount != null && (
              <View style={styles.totalRow}>
                <Text style={styles.totalKey}>{t('taxes')}</Text>
                <Text style={styles.totalVal}>{money(invoice.tax_amount, currency)}</Text>
              </View>
            )}
            <View style={[styles.grandRow, { backgroundColor: pal.brand }]}>
              <Text style={[styles.grandText, { color: pal.onBrand }]}>{t('grandTotal')}</Text>
              <Text style={[styles.grandText, { color: pal.onBrand }]}>{money(total, currency)}</Text>
            </View>
            {showExempt && (
              <Text style={styles.exemptMention}>
                {i18n.t(mentionKey, { defaultValue: LEGAL_MENTION_DEFAULTS[mentionKey] })}
              </Text>
            )}
          </View>
        </View>

        {/* Coordonnees bancaires | cachet et signature */}
        <View wrap={false} style={styles.closing}>
          {hasBank ? (
            <View style={styles.bankBox}>
              <Text style={[styles.blockTitle, { color: pal.ink }]}>{L('bankDetails')}</Text>
              {bank.name ? <View style={styles.bankRow}><Text style={styles.bankKey}>{L('bank')}</Text><Text style={styles.bankVal}>{bank.name}</Text></View> : null}
              {bank.account ? <View style={styles.bankRow}><Text style={styles.bankKey}>{L('account')}</Text><Text style={styles.bankVal}>{bank.account}</Text></View> : null}
              {bank.swift ? <View style={styles.bankRow}><Text style={styles.bankKey}>{L('swift')}</Text><Text style={styles.bankVal}>{bank.swift}</Text></View> : null}
            </View>
          ) : null}
          <View style={styles.stampBox}>
            <Text style={[styles.blockTitle, { color: pal.ink }]}>{isQuote ? L('acceptance') : L('stamp')}</Text>
            <View style={styles.stampArea} />
          </View>
        </View>

        {/* Pied de page : mentions du vendeur, page X / Y */}
        <View fixed style={styles.footer}>
          <View style={styles.footerText}>
            {seller?.name || sellerIds.length ? (
              <Text style={styles.footerStrong}>
                {[seller?.name, ...sellerIds.map(([label, value]) => `${label} ${value}`)].filter(Boolean).join('  ·  ')}
              </Text>
            ) : null}
            {seller?.address || contacts.length ? (
              <Text style={styles.footerLine}>{[seller?.address, ...contacts].filter(Boolean).join('  ·  ').replace(/\s*\n\s*/g, ', ')}</Text>
            ) : null}
            {hasBank ? (
              <Text style={styles.footerLine}>
                {[bank.name, bank.account, bank.swift ? `SWIFT ${bank.swift}` : ''].filter(Boolean).join('  ·  ')}
              </Text>
            ) : null}
            <Text style={[styles.footerLine, isDraft ? { color: '#7a5600' } : null]}>
              {isDraft
                ? t('draftFooter')
                : t('thanks')}
            </Text>
          </View>
        </View>
        <Text
          fixed
          style={styles.pageNo}
          render={({ pageNumber, totalPages }) => `${L('page')} ${pageNumber} ${L('of')} ${totalPages}`}
        />
      </Page>
    </Document>
  );
};

/** Genere un Blob PDF de la facture cote client. */
export const buildOfflineInvoicePdf = async (invoice, currency = null, orgSettings = null) => {
  // Réglages de l'organisation : ceux reçus du serveur, sinon les derniers
  // connus sur l'appareil pour ce compte (hors ligne)
  const settings = orgSettings || loadOrgSettings();
  const code = currency || settings?.defaultCurrency || settings?.default_currency || invoice?.currency || 'XAF';
  let vat = null;
  try {
    vat = settings ? normaliser(settings) : getCachedVatSettings();
  } catch (e) { /* PDF sans TVA détaillée */ }
  const seller = sellerFromSettings(settings);
  let branding = { brandColor: '', bank: null };
  try { branding = brandingFrom(settings); } catch { /* couleur par defaut, sans banque */ }
  // Logo : memorise sur l'appareil (hors ligne), sinon telecharge
  let logo = null;
  try { logo = await getPrintLogo(logoUrlFrom(settings)); } catch { logo = null; }
  const props = { invoice, currency: code, vat, seller, brandColor: branding.brandColor, bank: branding.bank };
  try {
    return await pdf(<InvoiceDoc {...props} logo={logo} />).toBlob();
  } catch (e) {
    if (!logo) throw e;
    // Image illisible par le moteur PDF : la facture d'abord, sans logo
    return await pdf(<InvoiceDoc {...props} />).toBlob();
  }
};
