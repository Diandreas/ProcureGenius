import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cloud.mirlab.procura',
  appName: 'Procura',
  // Le bundle web est embarqué dans l'app (résultat de `vite build`).
  // Les appels API tapent le backend en ligne (voir src/services/api.js).
  webDir: 'build',
  android: {
    // Origine = https://localhost (au lieu de http://localhost) :
    // cohérent avec le CORS Django et évite le blocage du contenu mixte.
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
    // iOS utilise déjà capacitor:// -> on garde le défaut.
  },
  plugins: {
    SplashScreen: {
      // On masque le splash nous-memes (App.jsx hideSplash) une fois React
      // rendu : evite l'ecran blanc entre le logo et l'interface.
      launchAutoHide: false,
      backgroundColor: '#e0e5ec',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    // Mises à jour à distance des écrans, sans passer par Google Play.
    // Serveur : apps/core/app_updates.py ; publication : scripts/app-update-bundle.mjs.
    // À l'ouverture, l'app demande la dernière version, la télécharge en
    // arrière-plan et l'applique quand l'app passe en arrière-plan.
    CapacitorUpdater: {
      autoUpdate: true,
      updateUrl: 'https://procura.mirlab.cloud/api/v1/app-updates/check/',
      // Aucune donnée envoyée à Capgo : tout reste sur notre serveur.
      statsUrl: '',
      channelUrl: '',
      appReadyTimeout: 15000,
      responseTimeout: 30,
      httpsOnly: true,
      // Pas d'option `version` : elle remplacerait la version native (1.0.1)
      // que le serveur utilise pour savoir quels écrans cette app peut recevoir.
    },
  },
};

export default config;
