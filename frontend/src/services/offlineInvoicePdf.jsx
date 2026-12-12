// Generation locale (cote client) d'un PDF de facture epure, via
// @react-pdf/renderer. Sert hors-ligne (le PDF backend n'est pas joignable) et
// pour les factures BROUILLON pas encore synchronisees.
//
// Volontairement simple et lisible : entete, infos client, tableau d'articles,
// totaux. Mention "BROUILLON" si la facture n'a pas encore de numero serveur.

import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet, pdf } from '@react-pdf/renderer';
import i18n from '../i18n/config';
import { computeVat, exemptionMentionKey, formatRate, toNumber, LEGAL_MENTION_DEFAULTS } from '../utils/vat';
import { getCachedVatSettings, normaliser } from '../hooks/useVatSettings';
import { formatCurrency } from '../utils/currency';
import { loadOrgSettings } from './offline/orgCache';
import { getPrintLogo, logoUrlFrom } from './printLogo';

// Libelles traduits dans la langue courante de l'interface
const t = (key, options) => i18n.t(`invoices:offlinePdf.${key}`, options);
const tv = (key, options) => i18n.t(`invoices:vat.${key}`, options);

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, color: '#1f2733', fontFamily: 'Helvetica' },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  logo: { maxWidth: 160, maxHeight: 52, objectFit: 'contain', marginBottom: 6 },
  brand: { fontSize: 18, fontWeight: 'bold', color: '#2563eb' },
  title: { fontSize: 22, fontWeight: 'bold' },
  draftTag: {
    marginTop: 4, alignSelf: 'flex-start', backgroundColor: '#fff3cd',
    color: '#8a6d00', paddingVertical: 2, paddingHorizontal: 6, borderRadius: 3, fontSize: 8,
  },
  meta: { textAlign: 'right', color: '#5a6478' },
  section: { marginTop: 16 },
  label: { color: '#8a93a6', fontSize: 8, textTransform: 'uppercase', marginBottom: 2 },
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e8ee', paddingVertical: 5 },
  th: { flexDirection: 'row', backgroundColor: '#f1f3f7', paddingVertical: 6, paddingHorizontal: 4, fontWeight: 'bold' },
  cDesc: { flex: 4, paddingHorizontal: 4 },
  cQty: { flex: 1, textAlign: 'right', paddingHorizontal: 4 },
  cPrice: { flex: 2, textAlign: 'right', paddingHorizontal: 4 },
  cTotal: { flex: 2, textAlign: 'right', paddingHorizontal: 4 },
  totals: { marginTop: 14, alignSelf: 'flex-end', width: '45%' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  grandTotal: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#1f2733', fontWeight: 'bold', fontSize: 13 },
  sellerId: { color: '#5a6478', fontSize: 8, marginTop: 2 },
  exemptMention: { marginTop: 8, fontSize: 8, fontStyle: 'italic', color: '#5a6478', textAlign: 'right' },
  footer: { position: 'absolute', bottom: 28, left: 36, right: 36, textAlign: 'center', color: '#9aa3b5', fontSize: 8 },
});

// Montant formate avec les utilitaires de devise communs (symbole + position)
const money = (v, currency) => formatCurrency(Number(v || 0), currency || 'XAF');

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
    name: s.company_name || s.name || '',
    address: s.company_address || s.address || '',
    phone: s.company_phone || s.phone || '',
    email: s.company_email || s.email || '',
    website: s.company_website || '',
    ids,
  };
};

const InvoiceDoc = ({ invoice, currency, vat, seller, logo }) => {
  const items = invoice.items || [];
  const isDraft = !invoice.invoice_number || String(invoice.invoice_number).startsWith('BROUILLON');
  const clientName = invoice.client_detail?.name || invoice.client_name || invoice.client?.name || '—';

  const subtotal = invoice.subtotal != null
    ? invoice.subtotal
    : items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
  const total = invoice.total_amount != null ? invoice.total_amount : subtotal;

  // TVA : ventilation par taux (obligatoire en Allemagne) ou mention des petites entreprises exonérées
  const lang = i18n.language;
  const taxAmount = toNumber(invoice.tax_amount);
  const discountAmount = toNumber(invoice.discount_amount);
  const showExempt = Boolean(vat?.vatExempt) && !(taxAmount > 0);
  const vatItems = items.map((it) => ({ ...it, total_price: it.total_price ?? toNumber(it.quantity) * toNumber(it.unit_price) }));
  const breakdown = showExempt ? [] : computeVat(vatItems, subtotal, discountAmount).breakdown;
  const mentionKey = exemptionMentionKey(vat?.country);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={{ maxWidth: '62%' }}>
            {logo ? <Image style={styles.logo} src={logo} /> : null}
            <Text style={styles.brand}>{seller?.name || 'Procura'}</Text>
            {seller?.address ? <Text style={styles.sellerId}>{seller.address}</Text> : null}
            {seller?.phone || seller?.email ? (
              <Text style={styles.sellerId}>{[seller.phone, seller.email].filter(Boolean).join(' · ')}</Text>
            ) : null}
            {seller?.website ? <Text style={styles.sellerId}>{seller.website}</Text> : null}
            {(seller?.ids || []).map(([label, value]) => (
              <Text key={label} style={styles.sellerId}>{label} : {value}</Text>
            ))}
            {vat?.vatNumber ? <Text style={styles.sellerId}>{tv('vatId')} : {vat.vatNumber}</Text> : null}
            {vat?.taxNumber ? <Text style={styles.sellerId}>{tv('taxNumber')} : {vat.taxNumber}</Text> : null}
            <Text style={styles.title}>{t('title')}</Text>
            {isDraft && <Text style={styles.draftTag}>{t('draftTag')}</Text>}
          </View>
          <View style={styles.meta}>
            <Text>{t('number', { number: invoice.invoice_number || '—' })}</Text>
            {invoice.issue_date && <Text>{t('date', { date: invoice.issue_date })}</Text>}
            {invoice.due_date && <Text>{t('dueDate', { date: invoice.due_date })}</Text>}
            {invoice.status && <Text>{t('status', { status: i18n.t(`invoices:status.${invoice.status}`, { defaultValue: invoice.status }) })}</Text>}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t('billedTo')}</Text>
          <Text style={{ fontSize: 12, fontWeight: 'bold' }}>{clientName}</Text>
          {invoice.title ? <Text style={{ color: '#5a6478', marginTop: 2 }}>{invoice.title}</Text> : null}
        </View>

        <View style={[styles.section, styles.th]}>
          <Text style={styles.cDesc}>{t('description')}</Text>
          <Text style={styles.cQty}>{t('qty')}</Text>
          <Text style={styles.cPrice}>{t('unitPrice')}</Text>
          <Text style={styles.cTotal}>{t('total')}</Text>
        </View>
        {items.map((it, i) => (
          <View style={styles.row} key={i}>
            <Text style={styles.cDesc}>{it.description || it.product_name || '—'}</Text>
            <Text style={styles.cQty}>{it.quantity ?? 1}</Text>
            <Text style={styles.cPrice}>{money(it.unit_price, currency)}</Text>
            <Text style={styles.cTotal}>{money((it.quantity || 0) * (it.unit_price || 0), currency)}</Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text>{t('subtotal')}</Text>
            <Text>{money(subtotal, currency)}</Text>
          </View>
          {discountAmount > 0 && (
            <View style={styles.totalRow}>
              <Text>{i18n.t('invoices:discount.title')}</Text>
              <Text>-{money(discountAmount, currency)}</Text>
            </View>
          )}
          {breakdown.length > 0 ? breakdown.map((g) => (
            <View key={g.rate}>
              <View style={styles.totalRow}>
                <Text>{tv('netAtRate', { rate: formatRate(g.rate, lang) })}</Text>
                <Text>{money(g.base, currency)}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text>{tv('vatAtRate', { rate: formatRate(g.rate, lang) })}</Text>
                <Text>{money(g.vat, currency)}</Text>
              </View>
            </View>
          )) : invoice.tax_amount != null && (
            <View style={styles.totalRow}>
              <Text>{t('taxes')}</Text>
              <Text>{money(invoice.tax_amount, currency)}</Text>
            </View>
          )}
          <View style={styles.grandTotal}>
            <Text>{t('grandTotal')}</Text>
            <Text>{money(total, currency)}</Text>
          </View>
          {showExempt && (
            <Text style={styles.exemptMention}>
              {i18n.t(mentionKey, { defaultValue: LEGAL_MENTION_DEFAULTS[mentionKey] })}
            </Text>
          )}
        </View>

        <Text style={styles.footer}>
          {isDraft
            ? t('draftFooter')
            : t('thanks')}
        </Text>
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
  // Logo : memorise sur l'appareil (hors ligne), sinon telecharge
  let logo = null;
  try { logo = await getPrintLogo(logoUrlFrom(settings)); } catch { logo = null; }
  try {
    return await pdf(<InvoiceDoc invoice={invoice} currency={code} vat={vat} seller={seller} logo={logo} />).toBlob();
  } catch (e) {
    if (!logo) throw e;
    // Image illisible par le moteur PDF : la facture d'abord, sans logo
    return await pdf(<InvoiceDoc invoice={invoice} currency={code} vat={vat} seller={seller} />).toBlob();
  }
};
