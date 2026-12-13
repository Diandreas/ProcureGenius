import { useState } from 'react';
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
export default function usePaiementFormule({ moyensPaiement, onError }) {
  const [choix, setChoix] = useState(null); // { plan, periode }
  const [busy, setBusy] = useState(null);   // 'mobile_money' | 'card' | null
  const [planEnCours, setPlanEnCours] = useState(null); // code de la formule en cours de paiement

  const mobileMoneyPour = (plan) => Boolean(
    moyensPaiement?.mobile_money && String(plan?.currency || '').toUpperCase() === 'XAF',
  );

  const lancer = async (methode, plan, periode) => {
    setBusy(methode);
    setPlanEnCours(plan.code);
    try {
      if (methode === 'mobile_money') {
        await subscriptionAPI.createFapshiCheckout(plan.code, periode);
      } else {
        await subscriptionAPI.createStripeCheckout(plan.code, periode);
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
    const mobileMoney = mobileMoneyPour(plan);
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
    mobileMoney: choix ? mobileMoneyPour(choix.plan) : false,
    card: Boolean(moyensPaiement?.stripe),
    // Formule facturée en FCFA : Mobile Money d'abord.
    preferMobile: choix ? mobileMoneyPour(choix.plan) : false,
    busy,
  };

  return { payer, dialogProps, busy, planEnCours };
}
