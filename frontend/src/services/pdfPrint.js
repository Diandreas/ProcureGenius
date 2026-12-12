// Impression et ouverture des PDF (rapports, bons de commande...) sans
// fenetre popup. Avant : window.open(blob) puis print() apres l'attente du
// serveur -> bloque par Safari/Firefox, page blanche, rien sur mobile.
//
// - Ordinateur : impression via un cadre cache (meme origine), sans popup.
// - Telephone / tablette (web) : visionneuse integree a l'app (Telecharger,
//   Partager -> Imprimer depuis la feuille de partage du systeme).
// - App native : visionneuse PDF du systeme (qui propose Imprimer).

import { isNativePlatform, openPdfNatively } from './pdfNative';

/** Ouvre la visionneuse PDF integree (montee une fois dans App : GlobalPdfViewer). */
export function openPdfViewer(blob, filename = 'document.pdf', title = '') {
  if (typeof window === 'undefined' || !blob) return;
  window.dispatchEvent(new CustomEvent('procura-open-pdf', { detail: { blob, filename, title } }));
}

const isTouchDevice = () => typeof window !== 'undefined'
  && (window.matchMedia?.('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent || ''));

/** Imprime un PDF. Retourne 'printed' | 'viewer' | 'native'. */
export async function printPdfBlob(blob, filename = 'document.pdf', title = '') {
  if (!blob) return null;
  if (isNativePlatform()) {
    await openPdfNatively(blob, filename);
    return 'native';
  }
  if (isTouchDevice() || blob.type !== 'application/pdf') {
    openPdfViewer(blob, filename, title);
    return 'viewer';
  }
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  frame.src = url;
  document.body.appendChild(frame);
  return new Promise((resolve) => {
    const done = (how) => {
      // Garde le cadre le temps de l'impression (et d'un « Enregistrer en PDF »)
      setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120000);
      resolve(how);
    };
    const fallback = setTimeout(() => { openPdfViewer(blob, filename, title); done('viewer'); }, 8000);
    frame.onload = () => {
      // Laisse le lecteur PDF du navigateur finir son rendu avant d'imprimer
      setTimeout(() => {
        clearTimeout(fallback);
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
          done('printed');
        } catch {
          openPdfViewer(blob, filename, title);
          done('viewer');
        }
      }, 400);
    };
  });
}
