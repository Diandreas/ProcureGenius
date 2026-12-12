// Effets globaux apres une synchronisation hors ligne :
// - les listes deja chargees se rechargent (numeros definitifs a la place des
//   BROUILLON, enregistrements confirmes) ;
// - une page ouverte sur un id provisoire (facture creee hors ligne...) passe
//   sur l'id attribue par le serveur, sans changer d'ecran.
// Monte une fois, a l'interieur du Router.

import { useEffect } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { fetchInvoices } from '../../store/slices/invoicesSlice';
import { fetchClients } from '../../store/slices/clientsSlice';
import { fetchSuppliers } from '../../store/slices/suppliersSlice';
import { fetchProducts } from '../../store/slices/productsSlice';
import { fetchPurchaseOrders } from '../../store/slices/purchaseOrdersSlice';

const LISTS = [
  ['invoices', 'invoices', fetchInvoices],
  ['clients', 'clients', fetchClients],
  ['suppliers', 'suppliers', fetchSuppliers],
  ['products', 'products', fetchProducts],
  ['purchaseOrders', 'purchaseOrders', fetchPurchaseOrders],
];

export default function OfflineSyncEffects() {
  const dispatch = useDispatch();
  const store = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    const onSynced = (e) => {
      const remaps = e.detail?.remaps || [];
      // Lien provisoire ouvert -> id serveur
      let path = window.location.pathname;
      for (const r of remaps) if (path.includes(r.oldId)) path = path.split(r.oldId).join(r.newId);
      if (path !== window.location.pathname) navigate(path + window.location.search, { replace: true });
      // Listes chargees -> rechargees
      const state = store.getState();
      LISTS.forEach(([slice, key, thunk]) => {
        if (state[slice]?.[key]?.length) dispatch(thunk());
      });
    };
    window.addEventListener('procura-offline-synced', onSynced);
    return () => window.removeEventListener('procura-offline-synced', onSynced);
  }, [dispatch, store, navigate]);

  return null;
}
