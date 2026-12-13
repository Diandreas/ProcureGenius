import { openPdfViewer } from './pdfPrint';
// PDF Service for generating and handling PDF documents
import api from './api';
import { isNativePlatform } from '../utils/platform';
import { isOffline } from './offline';
import { loadOrgSettings, saveOrgSettings } from './offline/orgCache';

// Convertit un Blob en chaîne base64 (sans le préfixe data:) pour Filesystem.
const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result; // "data:application/pdf;base64,XXXX"
      const base64 = String(dataUrl).split(',')[1] || '';
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// En natif (Capacitor) : écrit le PDF dans le cache puis l'ouvre avec l'app
// PDF du téléphone. Les plugins sont importés dynamiquement pour ne pas
// alourdir le bundle web.
const openPdfNatively = async (blob, filename = 'document.pdf') => {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { FileOpener } = await import('@capacitor-community/file-opener');
  const base64 = await blobToBase64(blob);
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const result = await Filesystem.writeFile({
    path: safeName,
    data: base64,
    directory: Directory.Cache,
  });
  await FileOpener.open({
    filePath: result.uri,
    contentType: 'application/pdf',
  });
};

export const TEMPLATE_TYPES = {
  INVOICE: 'invoice',
  PURCHASE_ORDER: 'purchase_order',
  RECEIPT: 'receipt',
  // Template styles
  CLASSIC: 'classic',
  MODERN: 'modern',
  MINIMAL: 'minimal',
  PROFESSIONAL: 'professional',
};

// Generate Invoice PDF
export const generateInvoicePDF = async (invoiceData, selectedTemplate = null) => {
  // Hors ligne (natif ou navigateur) ou facture BROUILLON non synchronisee : le PDF backend
  // n'est pas joignable -> on genere un PDF local epure cote client (version
  // rapide / provisoire). On evite ainsi de bloquer l'utilisateur.
  const isDraft = !invoiceData?.invoice_number
    || String(invoiceData?.invoice_number).startsWith('BROUILLON')
    || invoiceData?._offline;
  if (isOffline() || isDraft) {
    const { buildOfflineInvoicePdf } = await import('./offlineInvoicePdf.jsx');
    // Réglages de l'organisation (devise, identité du vendeur, TVA) : derniers
    // connus sur l'appareil, rafraîchis depuis le serveur si joignable
    let orgSettings = loadOrgSettings();
    try {
      if (!isOffline()) {
        const s = await api.get('/accounts/organization/settings/');
        if (s?.data) { orgSettings = s.data; saveOrgSettings(s.data); }
      }
    } catch { /* ignore, garde les réglages mémorisés */ }
    const currency = orgSettings?.defaultCurrency || orgSettings?.default_currency || null;
    return await buildOfflineInvoicePdf(invoiceData, currency, orgSettings);
  }
  try {
    console.log('Generating invoice PDF for:', invoiceData);

    // Récupérer la devise de l'organisation
    let organizationCurrency = 'XAF'; // Devise par défaut
    try {
      const settingsResponse = await api.get('/accounts/organization/settings/');
      organizationCurrency = settingsResponse.data.defaultCurrency ||
                            settingsResponse.data.default_currency ||
                            'XAF';
      console.log(' Devise de l\'organisation pour PDF:', organizationCurrency);
    } catch (error) {
      console.warn('Impossible de récupérer la devise, utilisation de CAD par défaut:', error);
    }

    // Try to call backend API for PDF generation
    try {
      const response = await api.get(`/invoices/${invoiceData.id}/pdf/`, {
        params: selectedTemplate ? { template: selectedTemplate } : {}, // sans modèle : celui des Paramètres
        responseType: 'blob',
      });

      // Seul un vrai PDF est accepte (une page d'erreur HTML/JSON ne l'est pas)
      const type = String(response.headers?.['content-type'] || '');
      if (response.data && type.includes('application/pdf')) {
        return new Blob([response.data], { type: 'application/pdf' });
      }
    } catch (apiError) {
      console.warn('Backend PDF generation not available, using fallback:', apiError);
    }

    // Serveur indisponible (moteur PDF absent, erreur, delai) : on ne renvoie
    // plus un faux PDF en HTML (fichier « corrompu »), mais un vrai PDF genere
    // sur l'appareil, marque _fallback pour pouvoir le signaler.
    const { buildOfflineInvoicePdf } = await import('./offlineInvoicePdf.jsx');
    let orgSettings = loadOrgSettings();
    try {
      const s = await api.get('/accounts/organization/settings/');
      if (s?.data) { orgSettings = s.data; saveOrgSettings(s.data); }
    } catch { /* reglages memorises */ }
    const local = await buildOfflineInvoicePdf(invoiceData, orgSettings?.default_currency || orgSettings?.defaultCurrency || null, orgSettings);
    local._fallback = true;
    return local;

  } catch (error) {
    console.error('Error generating invoice PDF:', error);
    throw error;
  }
};

// Generate Purchase Order PDF
export const generatePurchaseOrderPDF = async (purchaseOrderData, selectedTemplate = 'modern') => {
  try {
    console.log('Generating purchase order PDF for:', purchaseOrderData);

    // Récupérer la devise de l'organisation
    let organizationCurrency = 'XAF'; // Devise par défaut
    try {
      const settingsResponse = await api.get('/accounts/organization/settings/');
      organizationCurrency = settingsResponse.data.defaultCurrency ||
                            settingsResponse.data.default_currency ||
                            purchaseOrderData.currency ||
                            'XAF';
      console.log(' Devise de l\'organisation pour PDF:', organizationCurrency);
    } catch (error) {
      console.warn('Impossible de récupérer la devise, utilisation de CAD par défaut:', error);
    }

    // Try to call backend API for PDF generation
    try {
      const response = await api.get(`/purchase-orders/${purchaseOrderData.id}/pdf/`, {
        params: selectedTemplate ? { template: selectedTemplate } : {}, // sans modèle : celui des Paramètres
        responseType: 'blob',
      });

      // Seul un vrai PDF est accepte (une page d'erreur HTML/JSON ne l'est pas)
      const type = String(response.headers?.['content-type'] || '');
      if (response.data && type.includes('application/pdf')) {
        return new Blob([response.data], { type: 'application/pdf' });
      }
    } catch (apiError) {
      console.warn('Backend PDF generation not available, using fallback:', apiError);
    }

    // Pas de faux PDF en HTML : l'erreur est remontee et affichee.
    throw new Error('PDF_SERVER_UNAVAILABLE');

  } catch (error) {
    console.error('Error generating purchase order PDF:', error);
    throw error;
  }
};

// Download PDF file
// - Web : déclenche un téléchargement via <a download>.
// - Natif (Capacitor) : écrit le fichier et l'ouvre avec l'app PDF native
//   (le <a download> / blob URL ne fonctionne pas dans la webview).
export const downloadPDF = async (blob, filename) => {
  try {
    if (isNativePlatform()) {
      await openPdfNatively(blob, filename);
      return;
    }
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error downloading PDF:', error);
    throw error;
  }
};

// Open PDF (new tab en web, app PDF native en mobile)
export const openPDFInNewTab = async (blob, filename = 'document.pdf') => {
  try {
    if (isNativePlatform()) {
      await openPdfNatively(blob, filename);
      return;
    }
    // Visionneuse integree (pas de popup bloquee, marche sur mobile et hors ligne)
    openPdfViewer(blob, filename);
  } catch (error) {
    console.error('Error opening PDF in new tab:', error);
    throw error;
  }
};