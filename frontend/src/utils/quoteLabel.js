// Appellation des devis choisie dans Paramètres > Impression : « Devis » ou « Facture proforma ».
// Remplace les libellés de l'application (statut, messages) sans toucher aux fichiers de traduction.
import i18n from '../i18n/config';
import { setStatusLabelOverride } from './formatters';

const CACHE_KEY = 'procura_quote_label';
const CLES = ['status.quote', 'messages.quoteConverted', 'messages.quoteConvertError'];
const PROFORMA = {
  fr: { 'status.quote': 'Proforma', 'messages.quoteConverted': 'Proforma convertie en facture.', 'messages.quoteConvertError': 'Erreur lors de la conversion de la proforma.' },
  en: { 'status.quote': 'Pro forma', 'messages.quoteConverted': 'Pro forma converted to an invoice.', 'messages.quoteConvertError': 'Error converting the pro forma.' },
  de: { 'status.quote': 'Proforma', 'messages.quoteConverted': 'Proforma in Rechnung umgewandelt.', 'messages.quoteConvertError': 'Fehler beim Umwandeln der Proforma.' },
};
const originaux = {}; // textes d'origine, pour revenir à « Devis »
let actuel = 'devis';

export const getQuoteLabel = () => actuel;

export function applyQuoteLabel(label) {
  const valeur = label === 'proforma' ? 'proforma' : 'devis';
  try { localStorage.setItem(CACHE_KEY, valeur); } catch (e) { /* stockage indisponible */ }
  if (valeur === actuel) return;
  actuel = valeur;
  Object.keys(PROFORMA).forEach((lng) => {
    if (!i18n.hasResourceBundle?.(lng, 'invoices')) return;
    CLES.forEach((cle) => {
      const id = `${lng}:${cle}`;
      if (!(id in originaux)) originaux[id] = i18n.getResource(lng, 'invoices', cle);
      const texte = valeur === 'proforma' ? PROFORMA[lng][cle] : originaux[id];
      if (texte !== undefined) i18n.addResource(lng, 'invoices', cle, texte);
    });
  });
  setStatusLabelOverride('quote', valeur === 'proforma' ? { fr: 'Proforma', en: 'Pro forma', de: 'Proforma' } : null);
  // Rafraîchir l'affichage des composants traduits
  if (i18n.isInitialized) i18n.changeLanguage(i18n.language);
}

// Au chargement : dernière valeur connue sur l'appareil (affichage immédiat, hors ligne)
try {
  const cache = localStorage.getItem(CACHE_KEY);
  if (cache) applyQuoteLabel(cache);
} catch (e) { /* stockage indisponible */ }
