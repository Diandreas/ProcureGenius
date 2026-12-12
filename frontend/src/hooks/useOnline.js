// Etat de connexion fiable (sonde du backend, pas seulement navigator.onLine).
// const online = useOnline();  -> false des que le serveur est injoignable.
// A utiliser pour desactiver les actions qui exigent le reseau (envoi par
// e-mail, approbation, statistiques...) avec l'info-bulle t('offline:unavailable').
import { useEffect, useState } from 'react';
import { onConnectivityChange, getOnline } from '../services/offline/connectivity';

export default function useOnline() {
  const [online, setOnline] = useState(getOnline());
  useEffect(() => onConnectivityChange(setOnline), []);
  return online;
}
