// Impression des factures.
//
// Le probleme historique : on ouvrait le PDF dans une nouvelle fenetre
// (window.open(blob)) puis on appelait print(). Cela echoue presque partout :
// popup bloquee apres l'attente du serveur (Safari, Firefox), page blanche
// (PDF pas encore charge), rien sur Android ni iPhone, rien hors ligne.
//
// La solution : imprimer la facture en HTML DANS la page courante.
//  1. le document (InvoicePrintDocument) est rendu dans un conteneur cache ;
//  2. une feuille de style @media print n'affiche que lui, au bon format
//     (@page A4, ou ticket 80/58 mm a la hauteur exacte du contenu) ;
//  3. window.print() ouvre la boite d'impression du systeme (AirPrint sur
//     iPhone, impression / « Enregistrer en PDF » sur Android et ordinateur).
// Aucune fenetre, aucun blob, aucune requete : marche hors ligne et partout.
//
// App native (Capacitor) : la WebView Android n'imprime pas. On produit le
// PDF (serveur si joignable, sinon genere sur l'appareil) et on l'ouvre dans
// la visionneuse du systeme, qui propose « Imprimer » (et le partage).
//
// Finition « document pro » ajoutee ici autour du document : couleur de marque,
// logo a cote du nom (carre) ou au-dessus (large), montant en toutes lettres,
// zone « Cachet et signature », pied de page avec les mentions du vendeur et
// coordonnees bancaires, numerotation « Page X / Y » (formats A4 / A5 / Lettre).

import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import InvoicePrintDocument, { sellerFromSettings } from '../components/print/InvoicePrintDocument';
import { loadOrgSettings, loadForAccount } from './offline/orgCache';
import { getPrintLogo, logoUrlFrom, logoLayout } from './printLogo';
import { normaliser, getCachedVatSettings } from '../hooks/useVatSettings';
import { isNativePlatform } from '../utils/platform';
import { amountInWords } from '../utils/amountInWords';
import { toNumber } from '../utils/vat';

export const PRINT_FORMATS = ['A4', 'A5', 'Letter', 'thermal_80', 'thermal_58'];
export const isThermal = (f) => f === 'thermal_80' || f === 'thermal_58';

/** Format d'impression par defaut : reglage « Taille du papier » de l'organisation. */
export function defaultPrintFormat() {
  const s = loadForAccount('settings_all');
  const size = s?.paperSize || s?.paper_size;
  return PRINT_FORMATS.includes(size) ? size : 'A4';
}

// ── Feuille de style ─────────────────────────────────────────────────────

export const BASE_CSS = `
#procura-print-root { display: none; }
@media print {
  body.pi-printing > *:not(#procura-print-root) { display: none !important; }
  body.pi-printing { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  body.pi-printing #procura-print-root { display: block !important; }
}
#procura-print-root { --pi-brand: #2563eb; --pi-brand-ink: #2563eb; --pi-on-brand: #fff; }
.pi-root { color: #111827; font-family: Arial, Helvetica, 'Liberation Sans', 'DejaVu Sans', sans-serif;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pi-root * { box-sizing: border-box; }
.pi-muted { color: #4b5563; } .pi-small { font-size: 0.85em; } .pi-strong { font-weight: 700; }
.pi-pre { white-space: pre-line; }
/* A4 / A5 / Lettre */
.pi-a4 { font-size: 9.5pt; line-height: 1.4; }
.pi-a4 .pi-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px;
  padding-bottom: 12px; border-bottom: 2px solid var(--pi-brand); }
.pi-a4 .pi-seller { min-width: 0; flex: 1; }
.pi-logo { max-height: 80px; max-width: 240px; object-fit: contain; display: block; margin-bottom: 8px; }
/* Logo carre ou rond : a cote du nom */
.pi-logo-side .pi-a4 .pi-seller { display: grid; grid-template-columns: auto 1fr; column-gap: 14px; align-items: start; }
.pi-logo-side .pi-a4 .pi-seller > * { grid-column: 2; }
.pi-logo-side .pi-a4 .pi-logo { grid-column: 1; grid-row: 1 / span 12; max-height: 84px; max-width: 110px; margin: 0; }
.pi-seller-name { font-size: 14pt; font-weight: 700; line-height: 1.2; margin-bottom: 3px; color: #111827; }
.pi-a4 .pi-seller .pi-muted { font-size: 8.5pt; }
.pi-a4 .pi-seller .pi-small { color: #1f2937; font-size: 8pt; }
.pi-meta { text-align: right; flex: 0 0 auto; max-width: 48%; }
.pi-title { font-size: 22pt; font-weight: 800; letter-spacing: 0.06em; line-height: 1.1; margin-bottom: 6px; color: var(--pi-brand-ink); }
.pi-meta-table { margin-left: auto; border-collapse: collapse; }
.pi-meta-table td { padding: 1px 0 1px 12px; text-align: right; }
.pi-meta-table td:first-child { color: #4b5563; }
.pi-draft { display: inline-block; max-width: 100%; margin-top: 6px; padding: 2px 8px; border: 1px solid #b45309; background: #fff7e6; color: #92400e; font-size: 8pt; font-weight: 700; border-radius: 4px; }
.pi-parties { display: flex; gap: 16px; margin: 14px 0; }
.pi-box { flex: 1; border: 1px solid #d1d5db; border-radius: 4px; padding: 9px 12px; }
.pi-parties .pi-box:first-child { border-left: 3px solid var(--pi-brand); background: #f8f9fb; }
.pi-label { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--pi-brand-ink); margin-bottom: 3px; }
.pi-items { width: 100%; border-collapse: collapse; }
.pi-items th { background: var(--pi-brand); color: var(--pi-on-brand); font-size: 7.5pt; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.05em; padding: 6px 8px; }
.pi-items td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; overflow-wrap: anywhere; }
.pi-items tbody tr:nth-child(even) td { background: #f6f7f9; }
.pi-items tr { break-inside: avoid; page-break-inside: avoid; }
.pi-items thead { display: table-header-group; }
.pi-l { text-align: left; } .pi-r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pi-items td.pi-r:last-child { font-weight: 700; }
.pi-bottom { display: flex; gap: 24px; justify-content: space-between; align-items: flex-start; margin-top: 12px; break-inside: avoid; page-break-inside: avoid; }
.pi-notes { flex: 1; font-size: 8.5pt; }
.pi-mention { margin-top: 8px; font-style: italic; color: #4b5563; font-size: 8.5pt; }
.pi-totals { border-collapse: collapse; min-width: 270px; font-variant-numeric: tabular-nums; }
.pi-totals td { padding: 3px 10px 3px 16px; text-align: right; white-space: nowrap; }
.pi-totals td:first-child { text-align: left; padding-left: 10px; color: #374151; }
.pi-totals .pi-sub td { color: #4b5563; font-size: 8.5pt; }
.pi-totals .pi-grand td { background: var(--pi-brand); color: var(--pi-on-brand); font-size: 12pt; font-weight: 800; padding-top: 7px; padding-bottom: 7px; }
.pi-a4 > .pi-foot { display: none; } /* remplace par le pied de page detaille (.pi-extras) */
/* Montant en lettres, cachet, pied de page */
.pi-extras { margin-top: 14px; }
.pi-words { padding: 7px 10px; background: #f6f7f9; border-left: 3px solid var(--pi-brand); break-inside: avoid; page-break-inside: avoid; }
.pi-words-lead { font-size: 8pt; color: #4b5563; }
.pi-words-text { font-weight: 700; font-size: 9.5pt; }
.pi-closing { display: flex; gap: 24px; justify-content: space-between; align-items: flex-start; margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
.pi-bank { flex: 1; font-size: 8.5pt; }
.pi-bank table { border-collapse: collapse; }
.pi-bank td { padding: 1px 12px 1px 0; vertical-align: top; }
.pi-bank td:last-child { font-weight: 700; }
.pi-stamp { width: 42%; margin-left: auto; }
.pi-stamp-area { height: 24mm; border: 1px dashed #9aa1ab; border-radius: 3px; }
.pi-legal { margin-top: 18px; padding-top: 6px; border-top: 1px solid #d1d5db; font-size: 7.5pt; line-height: 1.45; color: #4b5563; break-inside: avoid; page-break-inside: avoid; }
.pi-legal strong { color: #111827; }
/* A5 : memes proportions, en plus compact */
.pi-fmt-A5.pi-a4, .pi-fmt-A5 .pi-a4 { font-size: 8.5pt; }
.pi-fmt-A5 .pi-head { gap: 12px; }
.pi-fmt-A5 .pi-title { font-size: 16pt; }
.pi-fmt-A5 .pi-seller-name { font-size: 12pt; }
.pi-fmt-A5 .pi-logo { max-height: 60px; max-width: 170px; }
.pi-logo-side .pi-fmt-A5 .pi-logo { max-height: 56px; max-width: 72px; }
.pi-logo-side .pi-fmt-A5 .pi-seller { column-gap: 10px; }
.pi-fmt-A5 .pi-items th, .pi-fmt-A5 .pi-items td { padding: 5px 5px; }
.pi-fmt-A5 .pi-totals { min-width: 0; }
.pi-fmt-A5 .pi-bottom { gap: 12px; }
.pi-fmt-A5.pi-extras { margin-top: 10px; }
.pi-fmt-A5 .pi-closing { margin-top: 8px; gap: 12px; }
.pi-fmt-A5 .pi-stamp { width: 50%; }
.pi-fmt-A5 .pi-stamp-area { height: 16mm; }
.pi-fmt-A5 .pi-legal { margin-top: 10px; font-size: 7pt; }
/* Ticket */
.pi-ticket { font-family: 'DejaVu Sans Mono', 'Liberation Mono', 'Courier New', monospace; font-size: 9pt; line-height: 1.35; padding: 2mm 3mm; color: #000; }
.pi-fmt-thermal_58 .pi-ticket { font-size: 8pt; padding: 1.5mm 2mm; }
.pi-c { text-align: center; } .pi-big { font-size: 1.25em; }
.pi-tlogo { max-height: 56px; max-width: 70%; object-fit: contain; display: block; margin: 0 auto 4px; filter: grayscale(1); }
.pi-logo-stack .pi-tlogo { max-height: 40px; max-width: 90%; }
.pi-row { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 6px; }
.pi-row span:last-child { margin-left: auto; text-align: right; max-width: 100%; overflow-wrap: anywhere; }
.pi-titem { margin-bottom: 3px; }
.pi-dash { border-top: 1px dashed #000; margin: 5px 0; }
.pi-tgrand { font-weight: 800; font-size: 1.2em; margin-top: 3px; }
`;

function ensureStyle() {
  if (document.getElementById('procura-print-css')) return;
  const style = document.createElement('style');
  style.id = 'procura-print-css';
  style.textContent = BASE_CSS;
  document.head.appendChild(style);
}

// Regle @page propre a l'impression en cours (format et hauteur du ticket)
function setPageRule(css) {
  let el = document.getElementById('procura-print-page');
  if (!el) {
    el = document.createElement('style');
    el.id = 'procura-print-page';
    document.head.appendChild(el);
  }
  el.textContent = `@media print { ${css} }`;
}

// ── Marque, montant en lettres, cachet, mentions ─────────────────────────

const docLang = () => String(i18n.language || 'fr').slice(0, 2).toLowerCase();
const LABELS = {
  fr: {
    wordsInvoice: 'Arrêtée la présente facture à la somme de :',
    wordsQuote: 'Arrêté le présent devis à la somme de :',
    stamp: 'Cachet et signature',
    acceptance: 'Bon pour accord (date, cachet et signature du client)',
    bankDetails: 'Coordonnées bancaires', bank: 'Banque', account: 'Compte / IBAN', swift: 'SWIFT / BIC',
    page: 'Page',
  },
  en: {
    wordsInvoice: 'This invoice is set at the sum of:',
    wordsQuote: 'This quote is set at the sum of:',
    stamp: 'Stamp & signature',
    acceptance: 'Accepted by the customer (date, stamp & signature)',
    bankDetails: 'Bank details', bank: 'Bank', account: 'Account / IBAN', swift: 'SWIFT / BIC',
    page: 'Page',
  },
};
// Libelles partages avec le PDF genere sur l'appareil (invoices:offlinePdf.doc.*)
const L = (key) => i18n.t(`invoices:offlinePdf.doc.${key}`, { defaultValue: (docLang() === 'fr' ? LABELS.fr : LABELS.en)[key] });

// Couleur de marque + variantes lisibles (une marque tres claire n'est
// utilisee ni pour du texte sur fond blanc ni sous du texte blanc)
export function brandVars(color) {
  let hex = String(color || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(hex)) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = '#2563eb';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
  return `--pi-brand:${hex};--pi-brand-ink:${light ? '#111827' : hex};--pi-on-brand:${light ? '#111827' : '#ffffff'};`;
}

// Couleur de marque et coordonnees bancaires : reglages complets memorises
// sur l'appareil (camelCase) ou reglages de l'organisation (snake_case)
function brandingFrom(settings) {
  const all = loadForAccount('settings_all') || {};
  const pick = (...keys) => {
    for (const k of keys) {
      const v = settings?.[k] ?? all?.[k];
      if (v) return String(v);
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
}

/** Montant en lettres, cachet / bon pour accord et mentions du vendeur, sous la facture A4. */
export function PrintExtras({ invoice, currency, seller, bank, format = 'A4' }) {
  const isQuote = Boolean(invoice.is_quote) || invoice.status === 'quote';
  const isDraft = !invoice.invoice_number || String(invoice.invoice_number).startsWith('BROUILLON') || Boolean(invoice._offline);
  // Meme total que le document : total serveur, sinon somme des lignes
  const total = invoice.total_amount != null
    ? toNumber(invoice.total_amount)
    : (invoice.subtotal != null
      ? toNumber(invoice.subtotal)
      : (invoice.items || []).reduce((sum, it) => sum + (it.total_price != null
        ? toNumber(it.total_price)
        : toNumber(it.quantity ?? 1) * toNumber(it.unit_price) * (1 - toNumber(it.discount_percent) / 100)), 0));
  const lang = docLang();
  const words = lang === 'fr' || lang === 'en' ? amountInWords(total, currency, lang) : '';
  const hasBank = Boolean(bank && (bank.name || bank.account || bank.swift));
  const contacts = [seller.phone, seller.email, seller.website].filter(Boolean);
  const identity = [seller.name, ...(seller.ids || []).map(([label, value]) => `${label} ${value}`)].filter(Boolean);
  return (
    <div className={`pi-root pi-a4 pi-extras pi-fmt-${format}`}>
      {words ? (
        <div className="pi-words">
          <div className="pi-words-lead">{isQuote ? L('wordsQuote') : L('wordsInvoice')}</div>
          <div className="pi-words-text">{words}</div>
        </div>
      ) : null}
      <div className="pi-closing">
        {hasBank ? (
          <div className="pi-bank">
            <div className="pi-label">{L('bankDetails')}</div>
            <table><tbody>
              {bank.name ? <tr><td className="pi-muted">{L('bank')}</td><td>{bank.name}</td></tr> : null}
              {bank.account ? <tr><td className="pi-muted">{L('account')}</td><td>{bank.account}</td></tr> : null}
              {bank.swift ? <tr><td className="pi-muted">{L('swift')}</td><td>{bank.swift}</td></tr> : null}
            </tbody></table>
          </div>
        ) : null}
        <div className="pi-stamp">
          <div className="pi-label">{isQuote ? L('acceptance') : L('stamp')}</div>
          <div className="pi-stamp-area" />
        </div>
      </div>
      <div className="pi-legal">
        {identity.length ? <div><strong>{identity.join('  ·  ')}</strong></div> : null}
        {seller.address || contacts.length ? (
          <div>{[seller.address, ...contacts].filter(Boolean).join('  ·  ').replace(/\s*\n\s*/g, ', ')}</div>
        ) : null}
        {hasBank ? <div>{[bank.name, bank.account, bank.swift ? `SWIFT ${bank.swift}` : ''].filter(Boolean).join('  ·  ')}</div> : null}
        <div>{isDraft ? i18n.t('invoices:offlinePdf.draftFooter') : i18n.t('invoices:offlinePdf.thanks')}</div>
      </div>
    </div>
  );
}

/** A appeler a l'ouverture d'une facture : le logo sera pret au moment d'imprimer. */
export function preparePrint() {
  const s = loadOrgSettings();
  const url = logoUrlFrom(s);
  if (url) getPrintLogo(url);
}

// ── Impression ───────────────────────────────────────────────────────────

const waitAssets = async (rootEl) => {
  const imgs = [...rootEl.querySelectorAll('img')];
  const fonts = document.fonts?.ready || Promise.resolve();
  await Promise.race([
    Promise.all([fonts, ...imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()))]),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
};

let cleanup = null;

/**
 * Imprime une facture.
 * @param {object} opts
 * @param {object} opts.invoice     la facture affichee
 * @param {string} [opts.format]    'A4' | 'A5' | 'Letter' | 'thermal_80' | 'thermal_58' (defaut : reglage de l'organisation)
 * @param {object} [opts.payments]  resume des paiements (affiche « deja paye / reste a payer »)
 * @param {string} [opts.currency]  code devise (defaut : devise de l'organisation)
 * @param {() => Promise<Blob>} [opts.getPdf]  app native : fournit le PDF a ouvrir
 * @returns {Promise<'printed'|'native'>}
 */
export async function printInvoice({ invoice, format, payments, currency, getPdf } = {}) {
  if (!invoice) throw new Error('Facture manquante');
  const fmt = PRINT_FORMATS.includes(format) ? format : defaultPrintFormat();

  if (isNativePlatform()) {
    // WebView native : pas d'impression directe -> visionneuse PDF du systeme
    const { buildOfflineInvoicePdf } = await import('./offlineInvoicePdf');
    const { openPdfNatively } = await import('./pdfNative');
    let blob = null;
    if (getPdf) { try { blob = await getPdf(); } catch { blob = null; } }
    if (!blob || blob.type !== 'application/pdf') blob = await buildOfflineInvoicePdf(invoice);
    await openPdfNatively(blob, `facture_${invoice.invoice_number || 'brouillon'}.pdf`);
    return 'native';
  }

  if (cleanup) cleanup();
  ensureStyle();
  const settings = loadOrgSettings();
  let vat = null;
  try { vat = settings ? normaliser(settings) : getCachedVatSettings(); } catch { vat = null; }
  const code = currency || settings?.default_currency || settings?.defaultCurrency || invoice.currency || 'XAF';
  const logo = await getPrintLogo(logoUrlFrom(settings));
  let branding = { brandColor: '', bank: null };
  try { branding = brandingFrom(settings); } catch { /* couleur par defaut, sans banque */ }
  const seller = sellerFromSettings(settings);
  // Un devis est une facture au statut « quote » : titre DEVIS / QUOTE
  const doc = invoice.status === 'quote' && !invoice.is_quote ? { ...invoice, is_quote: true } : invoice;

  const host = document.createElement('div');
  host.id = 'procura-print-root';
  // Logo a cote du nom (carre / rond) ou au-dessus (large) ; couleur de marque
  if (logo) host.className = `pi-logo-${logoLayout(logo)}`;
  host.setAttribute('style', brandVars(branding.brandColor));
  const brandStyle = host.getAttribute('style');
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      <I18nextProvider i18n={i18n}>
        <InvoicePrintDocument
          format={fmt}
          invoice={doc}
          currency={code}
          vat={vat}
          seller={seller}
          logo={logo}
          payments={payments}
        />
        {isThermal(fmt) ? null : <PrintExtras invoice={doc} currency={code} seller={seller} bank={branding.bank} format={fmt} />}
      </I18nextProvider>,
    );
  });

  if (isThermal(fmt)) {
    // Ticket : largeur du rouleau, hauteur exacte du contenu (pas 30 cm de papier blanc)
    const width = fmt === 'thermal_58' ? 58 : 80;
    host.style.cssText = `${brandStyle}display:block;position:fixed;left:-10000px;top:0;width:${width}mm;`;
    await waitAssets(host);
    const heightMm = Math.ceil((host.scrollHeight * 25.4) / 96) + 6;
    host.style.cssText = brandStyle;
    setPageRule(`@page { size: ${width}mm ${heightMm}mm; margin: 0; } #procura-print-root { width: ${width}mm; }`);
  } else {
    await waitAssets(host);
    const size = fmt === 'Letter' ? 'letter' : fmt;
    // Numerotation « Page X / Y » dans la marge basse (navigateurs qui gerent
    // les zones de marge @page ; ignoree ailleurs)
    const pageLabel = L('page').replace(/["\\]/g, '');
    setPageRule(`@page { size: ${size} portrait; margin: 12mm 12mm 16mm;
      @bottom-right { content: "${pageLabel} " counter(page) " / " counter(pages); font: 7.5pt Arial, Helvetica, sans-serif; color: #4b5563; } }`);
  }

  document.body.classList.add('pi-printing');
  let cleaned = false;
  const myCleanup = () => {
    if (cleaned) return; // deja nettoyee (une seule fois)
    cleaned = true;
    const current = cleanup === myCleanup;
    if (current) { cleanup = null; document.body.classList.remove('pi-printing'); }
    window.removeEventListener('afterprint', onAfter);
    try { root.unmount(); } catch { /* ignore */ }
    host.remove();
  };
  cleanup = myCleanup;
  // iPhone : afterprint est peu fiable -> on garde le contenu jusqu'a la
  // prochaine impression ou au retour sur la page, jamais pendant l'aperçu.
  // Ne nettoie que SA propre impression (une impression suivante peut deja etre prete)
  const onAfter = () => setTimeout(myCleanup, 300);
  window.addEventListener('afterprint', onAfter);
  window.print();
  return 'printed';
}
