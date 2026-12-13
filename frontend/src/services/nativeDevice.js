// Fonctions du téléphone (app native Capacitor) : caméra, scan de codes-barres,
// notifications locales et push. En navigateur, chaque fonction renvoie null /
// false : l'appelant garde alors son comportement web (input file, etc.).
//
// Les modules natifs sont dans l'AAB 1.0.1 : les écrans qui les utilisent
// peuvent arriver ensuite par mise à jour à distance, sans Google Play.

import { isNativePlatform } from '../utils/platform';

const native = () => isNativePlatform();

// ---------------------------------------------------------------- Caméra

function base64ToFile(base64, format, name) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const type = `image/${format === 'jpg' ? 'jpeg' : format || 'jpeg'}`;
  return new File([bytes], `${name}.${format || 'jpg'}`, { type });
}

/**
 * Prend une photo (ou en choisit une) et renvoie un File prêt à envoyer
 * (FormData). `source` : 'camera' | 'photos' | 'prompt' (choix à l'utilisateur).
 * Renvoie null en navigateur ou si l'utilisateur annule.
 */
export async function takePhoto({ source = 'prompt', quality = 80, name = 'photo' } = {}) {
  if (!native()) return null;
  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const src = { camera: CameraSource.Camera, photos: CameraSource.Photos }[source] || CameraSource.Prompt;
    const photo = await Camera.getPhoto({
      source: src,
      resultType: CameraResultType.Base64,
      quality,
      width: 2000, // assez pour lire un reçu, sans fichiers énormes
      correctOrientation: true,
      saveToGallery: false,
    });
    return photo?.base64String ? base64ToFile(photo.base64String, photo.format, `${name}-${Date.now()}`) : null;
  } catch {
    return null; // annulé ou refusé
  }
}

// ------------------------------------------------------- Codes-barres

/**
 * Ouvre le scanner Google (aucune permission caméra à demander : c'est
 * Google Play services qui affiche la caméra). Renvoie le texte du code, ou
 * null (navigateur, annulation, module pas encore téléchargé).
 */
export async function scanBarcode() {
  if (!native()) return null;
  try {
    const { BarcodeScanner } = await import('@capacitor-mlkit/barcode-scanning');
    const { supported } = await BarcodeScanner.isSupported();
    if (!supported) return null;
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) {
      // Premier usage : Google télécharge le module (quelques secondes).
      await BarcodeScanner.installGoogleBarcodeScannerModule();
      return null;
    }
    const { barcodes } = await BarcodeScanner.scan();
    return barcodes?.[0]?.rawValue || null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------- Notifications

/** Demande l'autorisation d'afficher des notifications (Android 13+). */
export async function askNotificationPermission() {
  if (!native()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let { display } = await LocalNotifications.checkPermissions();
    if (display === 'prompt' || display === 'prompt-with-rationale') {
      ({ display } = await LocalNotifications.requestPermissions());
    }
    return display === 'granted';
  } catch {
    return false;
  }
}

/**
 * Rappel programmé sur le téléphone, sans serveur (ex. facture à échéance).
 * `id` : entier stable (remplace le rappel précédent du même id).
 */
export async function scheduleReminder({ id, title, body, at, extra } = {}) {
  if (!native() || !id || !title || !(at instanceof Date)) return false;
  if (!(await askNotificationPermission())) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.schedule({
      notifications: [{ id, title, body: body || '', schedule: { at, allowWhileIdle: true }, extra }],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelReminder(id) {
  if (!native() || !id) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id }] });
  } catch { /* ignore */ }
}

/**
 * Notifications push (Firebase Cloud Messaging). N'appeler que si le serveur
 * indique que Firebase est configuré : sans google-services.json dans l'AAB,
 * l'enregistrement échoue. `onToken(token)` reçoit le jeton de l'appareil à
 * envoyer au serveur ; `onOpen(data)` est appelé quand l'utilisateur touche une
 * notification.
 */
export async function registerPush({ onToken, onOpen } = {}) {
  if (!native()) return false;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let { receive } = await PushNotifications.checkPermissions();
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      ({ receive } = await PushNotifications.requestPermissions());
    }
    if (receive !== 'granted') return false;
    await PushNotifications.removeAllListeners();
    PushNotifications.addListener('registration', (t) => onToken?.(t.value));
    PushNotifications.addListener('pushNotificationActionPerformed', (a) => onOpen?.(a.notification?.data || {}));
    await PushNotifications.register();
    return true;
  } catch {
    return false;
  }
}
