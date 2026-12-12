// Document d'impression d'une facture, en HTML (imprime par le navigateur via
// printService). Deux mises en page :
//  - A4 / A5 / Letter : facture classique (en-tete vendeur, client, articles,
//    ventilation de TVA, paiements, mentions) ;
//  - ticket 80 mm / 58 mm : ticket de caisse pour imprimante thermique.
// Tout est calcule a partir des donnees deja presentes sur l'appareil : marche
// hors ligne, aucune requete au moment d'imprimer.

import React from 'react';
import i18n from '../../i18n/config';
import { computeVat, exemptionMentionKey, formatRate, toNumber, LEGAL_MENTION_DEFAULTS } from '../../utils/vat';
import { formatCurrency } from '../../utils/currency';

const t = (key, options) => i18n.t(`invoices:offlinePdf.${key}`, options);
const tv = (key, options) => i18n.t(`invoices:vat.${key}`, options);
const tp = (key, fallback, options) => i18n.t(`invoices:print.${key}`, { defaultValue: fallback, ...options });

const money = (v, currency) => formatCurrency(Number(v || 0), currency || 'XAF');

const fmtDate = (d) => {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString(i18n.language || 'fr', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return d; }
};

/** Identite du vendeur tiree des reglages de l'organisation. */
export const sellerFromSettings = (s) => {
  if (!s || typeof s !== 'object') return { name: '', ids: [] };
  const ids = [
    ['NIU', s.company_niu],
    ['RCCM', s.company_rccm_number],
    ['RC', s.company_rc_number],
    [tv('vatId'), s.company_vat_number],
    [tv('taxNumber'), s.company_tax_number],
    ['TPS', s.company_gst_number],
    ['TVQ', s.company_qst_number],
    ['NEQ', s.company_neq],
  ].filter(([, v]) => v);
  return {
    name: s.company_name || s.name || '',
    address: s.company_address || s.address || '',
    phone: s.company_phone || s.phone || '',
    email: s.company_email || s.email || '',
    website: s.company_website || '',
    ids,
  };
};

// Donnees calculees communes aux deux mises en page
function useInvoiceFigures(invoice, vat) {
  const items = (invoice.items || []).map((it) => {
    const qty = toNumber(it.quantity ?? 1);
    const unit = toNumber(it.unit_price);
    const disc = toNumber(it.discount_percent);
    const line = it.total_price != null ? toNumber(it.total_price) : qty * unit * (1 - disc / 100);
    return { ...it, qty, unit, line };
  });
  const subtotal = invoice.subtotal != null ? toNumber(invoice.subtotal) : items.reduce((s, it) => s + it.line, 0);
  const total = invoice.total_amount != null ? toNumber(invoice.total_amount) : subtotal;
  const taxAmount = toNumber(invoice.tax_amount);
  const discountAmount = toNumber(invoice.discount_amount);
  const showExempt = Boolean(vat?.vatExempt) && !(taxAmount > 0);
  const breakdown = showExempt ? [] : computeVat(items.map((it) => ({ ...it, total_price: it.line })), subtotal, discountAmount).breakdown;
  const isDraft = !invoice.invoice_number || String(invoice.invoice_number).startsWith('BROUILLON') || Boolean(invoice._offline);
  const client = (typeof invoice.client === 'object' && invoice.client) || invoice.client_detail || {};
  const clientName = invoice.client_detail?.name || invoice.client_name || client.name || '';
  return { items, subtotal, total, taxAmount, discountAmount, showExempt, breakdown, isDraft, client, clientName };
}

function A4Invoice({ invoice, currency, vat, seller, logo, payments }) {
  const f = useInvoiceFigures(invoice, vat);
  const lang = i18n.language;
  const paid = payments ? toNumber(payments.total_paid) : null;
  const balance = payments ? toNumber(payments.balance_due) : null;
  const mentionKey = exemptionMentionKey(vat?.country);
  return (
    <div className="pi-doc pi-a4">
      <header className="pi-head">
        <div className="pi-seller">
          {logo ? <img className="pi-logo" src={logo} alt="" /> : null}
          <div className="pi-seller-name">{seller.name || 'Procura'}</div>
          {seller.address ? <div className="pi-muted pi-pre">{seller.address}</div> : null}
          {(seller.phone || seller.email) ? <div className="pi-muted">{[seller.phone, seller.email].filter(Boolean).join(' · ')}</div> : null}
          {seller.website ? <div className="pi-muted">{seller.website}</div> : null}
          {seller.ids.map(([label, value]) => <div key={label} className="pi-muted pi-small">{label} : {value}</div>)}
        </div>
        <div className="pi-meta">
          <div className="pi-title">{invoice.is_quote ? tp('quote', 'DEVIS') : t('title')}</div>
          <table className="pi-meta-table"><tbody>
            <tr><td>{tp('number', 'N°')}</td><td><strong>{invoice.invoice_number || '—'}</strong></td></tr>
            {invoice.issue_date || invoice.created_at ? <tr><td>{tp('issueDate', 'Date')}</td><td>{fmtDate(invoice.issue_date || invoice.created_at)}</td></tr> : null}
            {invoice.due_date ? <tr><td>{tp('dueDate', 'Échéance')}</td><td>{fmtDate(invoice.due_date)}</td></tr> : null}
          </tbody></table>
          {f.isDraft ? <div className="pi-draft">{t('draftTag')}</div> : null}
        </div>
      </header>

      <section className="pi-parties">
        <div className="pi-box">
          <div className="pi-label">{t('billedTo')}</div>
          <div className="pi-strong">{f.clientName || '—'}</div>
          {f.client.address ? <div className="pi-muted pi-pre">{f.client.address}</div> : null}
          {f.client.email ? <div className="pi-muted">{f.client.email}</div> : null}
          {f.client.phone ? <div className="pi-muted">{f.client.phone}</div> : null}
          {f.client.tax_id || f.client.vat_number ? <div className="pi-muted pi-small">{tv('vatId')} : {f.client.vat_number || f.client.tax_id}</div> : null}
        </div>
        {invoice.title ? (
          <div className="pi-box">
            <div className="pi-label">{tp('subject', 'Objet')}</div>
            <div>{invoice.title}</div>
          </div>
        ) : null}
      </section>

      <table className="pi-items">
        <thead>
          <tr>
            <th className="pi-l">{t('description')}</th>
            <th className="pi-r">{t('qty')}</th>
            <th className="pi-r">{t('unitPrice')}</th>
            {f.breakdown.length > 1 || f.items.some((it) => toNumber(it.tax_rate) > 0) ? <th className="pi-r">{tp('vat', 'TVA')}</th> : null}
            <th className="pi-r">{t('total')}</th>
          </tr>
        </thead>
        <tbody>
          {f.items.map((it, i) => (
            <tr key={it.id || i}>
              <td className="pi-l">
                {it.description || it.product_name || '—'}
                {it.product_reference ? <div className="pi-muted pi-small">{it.product_reference}</div> : null}
              </td>
              <td className="pi-r">{it.qty}</td>
              <td className="pi-r">{money(it.unit, currency)}</td>
              {f.breakdown.length > 1 || f.items.some((x) => toNumber(x.tax_rate) > 0) ? <td className="pi-r">{formatRate(toNumber(it.tax_rate), lang)} %</td> : null}
              <td className="pi-r">{money(it.line, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="pi-bottom">
        <div className="pi-notes">
          {invoice.notes || invoice.description ? <div className="pi-pre pi-muted">{invoice.notes || invoice.description}</div> : null}
          {f.showExempt ? <div className="pi-mention">{i18n.t(mentionKey, { defaultValue: LEGAL_MENTION_DEFAULTS[mentionKey] })}</div> : null}
        </div>
        <table className="pi-totals"><tbody>
          <tr><td>{t('subtotal')}</td><td>{money(f.subtotal, currency)}</td></tr>
          {f.discountAmount > 0 ? <tr><td>{i18n.t('invoices:discount.title')}</td><td>-{money(f.discountAmount, currency)}</td></tr> : null}
          {f.breakdown.length > 0 ? f.breakdown.map((g) => (
            <React.Fragment key={g.rate}>
              <tr className="pi-sub"><td>{tv('netAtRate', { rate: formatRate(g.rate, lang) })}</td><td>{money(g.base, currency)}</td></tr>
              <tr><td>{tv('vatAtRate', { rate: formatRate(g.rate, lang) })}</td><td>{money(g.vat, currency)}</td></tr>
            </React.Fragment>
          )) : (f.taxAmount > 0 ? <tr><td>{t('taxes')}</td><td>{money(f.taxAmount, currency)}</td></tr> : null)}
          <tr className="pi-grand"><td>{t('grandTotal')}</td><td>{money(f.total, currency)}</td></tr>
          {paid ? <tr><td>{tp('paid', 'Déjà payé')}</td><td>-{money(paid, currency)}</td></tr> : null}
          {paid ? <tr className="pi-strong"><td>{tp('balance', 'Reste à payer')}</td><td>{money(balance, currency)}</td></tr> : null}
        </tbody></table>
      </section>

      <footer className="pi-foot">{f.isDraft ? t('draftFooter') : t('thanks')}</footer>
    </div>
  );
}

function Ticket({ invoice, currency, vat, seller, logo, payments }) {
  const f = useInvoiceFigures(invoice, vat);
  const lang = i18n.language;
  const paid = payments ? toNumber(payments.total_paid) : null;
  const balance = payments ? toNumber(payments.balance_due) : null;
  return (
    <div className="pi-doc pi-ticket">
      <div className="pi-c">
        {logo ? <img className="pi-tlogo" src={logo} alt="" /> : null}
        <div className="pi-strong pi-big">{seller.name || 'Procura'}</div>
        {seller.address ? <div className="pi-pre">{seller.address}</div> : null}
        {seller.phone ? <div>{seller.phone}</div> : null}
        {seller.ids.slice(0, 3).map(([label, value]) => <div key={label}>{label} : {value}</div>)}
      </div>
      <div className="pi-dash" />
      <div className="pi-row"><span>{invoice.is_quote ? tp('quote', 'DEVIS') : t('title')}</span><span className="pi-strong">{invoice.invoice_number || '—'}</span></div>
      <div className="pi-row"><span>{tp('issueDate', 'Date')}</span><span>{fmtDate(invoice.issue_date || invoice.created_at)}</span></div>
      {f.clientName ? <div className="pi-row"><span>{tp('client', 'Client')}</span><span>{f.clientName}</span></div> : null}
      {f.isDraft ? <div className="pi-c pi-strong">{tp('draftShort', '— BROUILLON —')}</div> : null}
      <div className="pi-dash" />
      {f.items.map((it, i) => (
        <div key={it.id || i} className="pi-titem">
          <div>{it.description || it.product_name || '—'}</div>
          <div className="pi-row"><span>{it.qty} × {money(it.unit, currency)}</span><span>{money(it.line, currency)}</span></div>
        </div>
      ))}
      <div className="pi-dash" />
      {f.discountAmount > 0 ? <div className="pi-row"><span>{i18n.t('invoices:discount.title')}</span><span>-{money(f.discountAmount, currency)}</span></div> : null}
      {f.breakdown.map((g) => (
        <div key={g.rate} className="pi-row"><span>{tv('vatAtRate', { rate: formatRate(g.rate, lang) })}</span><span>{money(g.vat, currency)}</span></div>
      ))}
      <div className="pi-row pi-tgrand"><span>{t('grandTotal')}</span><span>{money(f.total, currency)}</span></div>
      {paid ? <div className="pi-row"><span>{tp('paid', 'Déjà payé')}</span><span>{money(paid, currency)}</span></div> : null}
      {paid ? <div className="pi-row pi-strong"><span>{tp('balance', 'Reste à payer')}</span><span>{money(balance, currency)}</span></div> : null}
      <div className="pi-dash" />
      <div className="pi-c">{f.isDraft ? t('draftFooter') : t('thanks')}</div>
    </div>
  );
}

/**
 * @param {object} props
 * @param {object} props.invoice   facture (forme de l'API ou du cache hors ligne)
 * @param {string} props.currency  code devise (EUR, XAF...)
 * @param {object} props.vat       reglages TVA normalises (useVatSettings.normaliser)
 * @param {object} props.seller    sellerFromSettings(...)
 * @param {string} props.logo      logo en data URL (optionnel)
 * @param {object} props.payments  resume des paiements (optionnel)
 * @param {'A4'|'A5'|'Letter'|'thermal_80'|'thermal_58'} props.format
 */
export default function InvoicePrintDocument({ format = 'A4', ...props }) {
  const thermal = format === 'thermal_80' || format === 'thermal_58';
  return (
    <div className={`pi-root pi-fmt-${format}`}>
      {thermal ? <Ticket {...props} /> : <A4Invoice {...props} />}
    </div>
  );
}
