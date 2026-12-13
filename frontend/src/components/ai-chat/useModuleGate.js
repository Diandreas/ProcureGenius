import { useModules } from '../../contexts/ModuleContext';

// Mots-clés des suggestions (questions de suivi renvoyées par l'IA) qui
// renvoient à un module : une suggestion vers un module désactivé n'est pas
// proposée (ex. « Commandes en attente » sans le module Bons de commande).
const MODULE_KEYWORDS = {
  'purchase-orders': /\bbons?\s+de\s+commande|\bcommandes?\s+(?:fournisseurs?|d['’]achat|en\s+attente)|\bpurchase\s+orders?\b|\bPOs?\b|\bbestellung(?:en)?\b/i,
  suppliers: /\bfournisseurs?\b|\bsuppliers?\b|\blieferant(?:en)?\b/i,
  contracts: /\bcontrats?\b|\bcontracts?\b|\bvertr(?:a|ä)ge?\b/i,
};

/**
 * Accès sûr aux modules actifs (même source que la navigation : ModuleContext).
 * Hors ModuleProvider (tests, rendu isolé), tout est considéré comme actif.
 */
export default function useModuleGate() {
  let hasModule = () => true;
  try {
    const ctx = useModules();
    if (ctx?.hasModule) hasModule = ctx.hasModule;
  } catch { /* hors ModuleProvider */ }

  const allows = (module) => !module || hasModule(module);
  const filterSuggestions = (list) => (Array.isArray(list) ? list : []).filter((text) => (
    typeof text === 'string'
    && Object.entries(MODULE_KEYWORDS).every(([module, re]) => hasModule(module) || !re.test(text))
  ));
  return { hasModule, allows, filterSuggestions };
}
