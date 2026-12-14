import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { formatCurrency, formatCurrencyCompact, getCurrencySymbol } from '../utils/currency';

/**
 * Hook pour gérer la devise de l'organisation
 * Récupère automatiquement la devise depuis les paramètres
 */
// Un seul appel partagé entre tous les composants (le hook est utilisé par des
// dizaines de composants : sans cache, chacun refaisait la requête).
let sharedCurrency = null;
let sharedRequest = null;
let sharedAt = 0;
const fetchSettingsShared = (force = false) => {
  const fresh = Date.now() - sharedAt < 30000;
  if (!force && sharedRequest && fresh) return sharedRequest;
  sharedAt = Date.now();
  sharedRequest = api.get('/accounts/organization/settings/').catch((e) => { sharedAt = 0; throw e; });
  return sharedRequest;
};

export const useCurrency = () => {
  const [currency, setCurrency] = useState(sharedCurrency || 'XAF'); // Devise par défaut (FCFA)
  const [loading, setLoading] = useState(!sharedCurrency);

  const loadCurrency = useCallback(async (force = false) => {
    try {
      const response = await fetchSettingsShared(force === true);
      // Support both camelCase and snake_case formats
      const defaultCurrency = response.data.defaultCurrency || response.data.default_currency || 'XAF';
      
      if (defaultCurrency) {
        sharedCurrency = defaultCurrency;
        setCurrency(defaultCurrency);
      } else {
        console.warn('Aucune devise trouvée dans les paramètres, utilisation du FCFA par défaut');
        setCurrency('XAF');
      }
    } catch (error) {
      console.warn('Erreur lors du chargement de la devise, utilisation du FCFA par défaut:', error);
      setCurrency('XAF');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrency();

    // Écouter les changements de devise depuis les paramètres
    const handleCurrencyChange = () => {
      loadCurrency(true);
    };

    // Écouter l'événement personnalisé pour le changement de devise
    window.addEventListener('currency-changed', handleCurrencyChange);

    // Rafraîchir périodiquement (toutes les 30 secondes) pour s'assurer que la devise est à jour
    const interval = setInterval(() => {
      loadCurrency();
    }, 30000);

    return () => {
      window.removeEventListener('currency-changed', handleCurrencyChange);
      clearInterval(interval);
    };
  }, [loadCurrency]);


  /**
   * Formate un montant avec la devise de l'organisation
   */
  const format = (amount, decimals = 2) => {
    return formatCurrency(amount, currency, decimals);
  };

  /**
   * Formate un montant de manière compacte (K, M)
   */
  const formatCompact = (amount) => {
    return formatCurrencyCompact(amount, currency);
  };

  /**
   * Récupère juste le symbole
   */
  const symbol = getCurrencySymbol(currency);

  return {
    currency,
    symbol,
    format,
    formatCompact,
    loading,
  };
};

export default useCurrency;
