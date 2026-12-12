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

import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import InvoicePrintDocument, { sellerFromSettings } from '../components/print/InvoicePrintDocument';
import { loadOrgSettings, loadForAccount, saveForAccount } from './offline/orgCache';
import { normaliser, getCachedVatSettings } from '../hooks/useVatSettings';
import { isNativePlatform } from '../utils/platform';
import { BACKEND_ROOT } from './api';

export const PRINT_FORMATS = ['A4', 'A5', 'Letter', 'thermal_80', 'thermal_58'];
export const isThermal = (f) => f === 'thermal_80' || f === 'thermal_58';

/** Format d'impression par defaut : reglage « Taille du papier » de l'organisation. */
export function defaultPrintFormat() {
  const s = loadForAccount('settings_all');
  const size = s?.paperSize || s?.paper_size;
  return PRINT_FORMATS.includes(size) ? size : 'A4';
}

// ── Feuille de style ─────────────────────────────────────────────────────

const BASE_CSS = `
#procura-print-root { display: none; }
@media print {
  body.pi-printing > *:not(#procura-print-root) { display: none !important; }
  body.pi-printing { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  body.pi-printing #procura-print-root { display: block !important; }
}
.pi-root { color: #111827; font-family: Arial, Helvetica, 'Liberation Sans', 'DejaVu Sans', sans-serif;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pi-root * { box-sizing: border-box; }
.pi-muted { color: #4b5563; } .pi-small { font-size: 0.85em; } .pi-strong { font-weight: 700; }
.pi-pre { white-space: pre-line; }
/* A4 */
.pi-a4 { font-size: 10.5pt; line-height: 1.4; }
.pi-head { display: flex; justify-content: space-between; gap: 24px; padding-bottom: 14px; border-bottom: 2px solid #111827; }
.pi-logo { max-height: 56px; max-width: 180px; object-fit: contain; display: block; margin-bottom: 6px; }
.pi-seller-name { font-size: 15pt; font-weight: 700; margin-bottom: 2px; }
.pi-meta { text-align: right; min-width: 200px; }
.pi-title { font-size: 22pt; font-weight: 800; letter-spacing: 0.04em; margin-bottom: 6px; }
.pi-meta-table { margin-left: auto; border-collapse: collapse; }
.pi-meta-table td { padding: 1px 0 1px 12px; text-align: right; }
.pi-meta-table td:first-child { color: #4b5563; }
.pi-draft { display: inline-block; margin-top: 6px; padding: 2px 8px; border: 1px solid #b45309; color: #b45309; font-size: 8.5pt; font-weight: 700; border-radius: 4px; }
.pi-parties { display: flex; gap: 16px; margin: 16px 0; }
.pi-box { flex: 1; border: 1px solid #d1d5db; border-radius: 6px; padding: 10px 12px; }
.pi-label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; margin-bottom: 3px; }
.pi-items { width: 100%; border-collapse: collapse; }
.pi-items th { background: #f3f4f6; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; color: #374151; padding: 7px 8px; border-bottom: 1px solid #d1d5db; }
.pi-items td { padding: 7px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
.pi-items tr { break-inside: avoid; page-break-inside: avoid; }
.pi-items thead { display: table-header-group; }
.pi-l { text-align: left; } .pi-r { text-align: right; white-space: nowrap; }
.pi-bottom { display: flex; gap: 24px; justify-content: space-between; margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
.pi-notes { flex: 1; font-size: 9.5pt; }
.pi-mention { margin-top: 8px; font-style: italic; color: #4b5563; font-size: 9pt; }
.pi-totals { border-collapse: collapse; min-width: 260px; }
.pi-totals td { padding: 3px 0 3px 16px; text-align: right; white-space: nowrap; }
.pi-totals td:first-child { text-align: left; padding-left: 0; color: #374151; }
.pi-totals .pi-sub td { color: #6b7280; font-size: 9pt; }
.pi-totals .pi-grand td { border-top: 2px solid #111827; font-size: 13pt; font-weight: 800; color: #111827; padding-top: 6px; }
.pi-foot { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e5e7eb; text-align: center; color: #6b7280; font-size: 8.5pt; }
/* Ticket */
.pi-ticket { font-family: 'DejaVu Sans Mono', 'Liberation Mono', 'Courier New', monospace; font-size: 9pt; line-height: 1.35; padding: 2mm 3mm; }
.pi-fmt-thermal_58 .pi-ticket { font-size: 8pt; padding: 1.5mm 2mm; }
.pi-c { text-align: center; } .pi-big { font-size: 1.25em; }
.pi-tlogo { max-height: 40px; max-width: 70%; object-fit: contain; display: block; margin: 0 auto 4px; filter: grayscale(1); }
.pi-row { display: flex; justify-content: space-between; gap: 6px; }
.pi-row span:last-child { text-align: right; white-space: nowrap; }
.pi-titem { margin-bottom: 3px; }
.pi-dash { border-top: 1px dashed #111; margin: 5px 0; }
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

// ── Logo (memorise en data URL : imprimable hors ligne, sans attente) ─────

async function logoDataUrl(url) {
  if (!url) return null;
  const cached = loadForAccount('print_logo');
  if (cached?.url === url && cached.data) return cached.data;
  try {
    const abs = /^https?:/i.test(url) ? url : `${BACKEND_ROOT || ''}${url}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const blob = await fetch(abs, { signal: ctrl.signal }).then((r) => (r.ok ? r.blob() : null)).finally(() => clearTimeout(timer));
    if (!blob || blob.size > 400000) return null;
    const data = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (data) saveForAccount('print_logo', { url, data });
    return data;
  } catch {
    return cached?.data || null;
  }
}

/** A appeler a l'ouverture d'une facture : le logo sera pret au moment d'imprimer. */
export function preparePrint() {
  const s = loadOrgSettings();
  if (s?.company_logo) logoDataUrl(s.company_logo);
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
  const logo = await logoDataUrl(settings?.company_logo);

  const host = document.createElement('div');
  host.id = 'procura-print-root';
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      <I18nextProvider i18n={i18n}>
        <InvoicePrintDocument
          format={fmt}
          invoice={invoice}
          currency={code}
          vat={vat}
          seller={sellerFromSettings(settings)}
          logo={logo}
          payments={payments}
        />
      </I18nextProvider>,
    );
  });

  if (isThermal(fmt)) {
    // Ticket : largeur du rouleau, hauteur exacte du contenu (pas 30 cm de papier blanc)
    const width = fmt === 'thermal_58' ? 58 : 80;
    host.style.cssText = `display:block;position:fixed;left:-10000px;top:0;width:${width}mm;`;
    await waitAssets(host);
    const heightMm = Math.ceil((host.scrollHeight * 25.4) / 96) + 6;
    host.style.cssText = '';
    setPageRule(`@page { size: ${width}mm ${heightMm}mm; margin: 0; } #procura-print-root { width: ${width}mm; }`);
  } else {
    await waitAssets(host);
    const size = fmt === 'Letter' ? 'letter' : fmt;
    setPageRule(`@page { size: ${size} portrait; margin: 12mm 12mm 14mm; }`);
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
