import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import subscriptionAPI from '../services/subscriptionAPI';

/**
 * Parcours de paiement d'une formule payante : propose Mobile Money (Orange
 * Money, MTN MoMo via Fapshi) et/ou la carte (Stripe) selon ce que le serveur
 * a activé, puis redirige vers la page de paiement choisie.
 *
 * - moyensPaiement : { stripe, mobile_money } (usePlansTarifs)
 * - onError(err, methode) : erreur au lancement (la page affiche le message)
 *
 * Retourne { payer(plan, periode), dialogProps, busy, planEnCours } —
 * dialogProps est à passer à <PaymentMethodDialog />.
 */
/** Fuseau horaire africain (Cameroun, etc.) : on propose Mobile Money en premier. */
export const enAfrique = () => {
  try { return /^Africa\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone || ''); } catch { return false; }
};

/** 3500 -> « 3 500 FCFA » */
export const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;

export default function usePaiementFormule({ moyensPaiement, onError }) {
  const [choix, setChoix] = useState(null); // { plan, periode }
  const [busy, setBusy] = useState(null);   // 'mobile_money' | 'card' | null
  const [planEnCours, setPlanEnCours] = useState(null); // code de la formule en cours de paiement
  const navigate = useNavigate();

  const montantMobileMoney = (plan, periode) => (
    periode === 'yearly' ? plan?.mobileMoneyYearly : plan?.mobileMoneyMonthly
  ) || null;
  const mobileMoneyPour = (plan, periode = 'monthly') => Boolean(
    moyensPaiement?.mobile_money && montantMobileMoney(plan, periode),
  );

  const lancer = async (methode, plan, periode) => {
    setBusy(methode);
    setPlanEnCours(plan.code);
    try {
      let res;
      if (methode === 'mobile_money') {
        res = await subscriptionAPI.createFapshiCheckout(plan.code, periode);
      } else {
        res = await subscriptionAPI.createStripeCheckout(plan.code, periode);
      }
      if (res?.openedInApp) {
        // App native : la page de paiement est ouverte dans un onglet in-app ;
        // on suit la vérification ici (session connectée), sans attendre la
        // redirection de retour qui s'ouvre côté web.
        setBusy(null);
        setPlanEnCours(null);
        setChoix(null);
        const query = methode === 'mobile_money'
          ? `provider=fapshi&ref=${encodeURIComponent(res.ref || '')}`
          : `session_id=${encodeURIComponent(res.session_id || '')}`;
        navigate(`/subscription/success?${query}`);
        return;
      }
      // Redirection en cours : on garde l'état « occupé ».
    } catch (err) {
      setBusy(null);
      setPlanEnCours(null);
      setChoix(null);
      onError?.(err, methode);
    }
  };

  const payer = (plan, periode) => {
    const mobileMoney = mobileMoneyPour(plan, periode);
    const carte = Boolean(moyensPaiement?.stripe);
    if (mobileMoney && carte) {
      setChoix({ plan, periode });
    } else if (mobileMoney) {
      lancer('mobile_money', plan, periode);
    } else if (carte) {
      lancer('card', plan, periode);
    } else {
      onError?.({ code: 'no_payment_method' }, null);
    }
  };

  const dialogProps = {
    open: Boolean(choix),
    onClose: () => { if (!busy) setChoix(null); },
    onChoose: (methode) => choix && lancer(methode, choix.plan, choix.periode),
    planName: choix?.plan?.name,
    planCode: choix?.plan?.code,
    periode: choix?.periode,
    mobileMoney: choix ? mobileMoneyPour(choix.plan, choix.periode) : false,
    mobileMoneyAmount: choix ? montantMobileMoney(choix.plan, choix.periode) : null,
    card: Boolean(moyensPaiement?.stripe),
    // Mobile Money d'abord : formule en FCFA ou visiteur en Afrique.
    preferMobile: choix ? (mobileMoneyPour(choix.plan, choix.periode)
      && (String(choix.plan?.currency || '').toUpperCase() === 'XAF' || enAfrique())) : false,
    busy,
  };

  return { payer, dialogProps, busy, planEnCours };
}
