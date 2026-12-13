import { useEffect, useState } from 'react';
import { activeFestive } from '../utils/season';

/** Saison des fetes active (re-rendu si l'utilisateur la desactive). */
export default function useFestive() {
  const [season, setSeason] = useState(() => activeFestive());
  useEffect(() => {
    const update = () => setSeason(activeFestive());
    window.addEventListener('procura-festive-change', update);
    return () => window.removeEventListener('procura-festive-change', update);
  }, []);
  return season;
}
