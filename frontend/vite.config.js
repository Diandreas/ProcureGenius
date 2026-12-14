import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Configuration de l'URL du backend
  // En production: URL du backend Django
  // En développement: localhost pour le serveur de développement
  // En production le frontend est servi par le même nginx qui proxie /api/ → gunicorn,
  // donc on laisse VITE_BACKEND_URL vide → api.js utilisera des chemins relatifs (/api/v1/...).
  // Surcharges locales optionnelles (ex. deuxieme instance de dev en parallele) :
  //   VITE_PORT=3001                 -> port du serveur Vite (defaut 3000)
  //   VITE_PROXY_TARGET=http://127.0.0.1:8001
  //       -> le navigateur appelle /api en relatif et Vite proxifie vers ce backend
  //          (evite tout souci CORS). Sans ces variables, rien ne change.
  const DEV_PORT = Number(process.env.VITE_PORT || 3000);
  const PROXY_TARGET = process.env.VITE_PROXY_TARGET || '';
  const BACKEND_URL = mode === 'production'
    ? process.env.VITE_BACKEND_URL || ''
    : (PROXY_TARGET ? '' : (process.env.VITE_BACKEND_URL || 'http://127.0.0.1:8000'));

  // #region agent log
  console.log('[Vite Config] Mode:', mode, 'Backend URL:', BACKEND_URL);
  // #endregion

  return {
    plugins: [react()],
    server: {
      port: DEV_PORT,
      host: '127.0.0.1',
      strictPort: true,
      hmr: {
        protocol: 'ws',
        host: '127.0.0.1',
        port: DEV_PORT,
        clientPort: DEV_PORT,
      },
      proxy: {
        '/api': {
          target: PROXY_TARGET || BACKEND_URL,
          changeOrigin: true,
          secure: mode === 'production',
          // No rewrite needed - keep the /api prefix
        }
      },
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      }
    },
    // Définir l'URL du backend comme variable d'environnement pour le build
    define: {
      'import.meta.env.VITE_BACKEND_URL': JSON.stringify(BACKEND_URL),
    },
    build: {
      outDir: 'build',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: undefined,
          format: 'es',  // Format ES modules explicite
        }
      },
      assetsDir: 'assets',
      manifest: true,
      minify: 'esbuild',
      target: 'esnext',  // Cible moderne pour les modules ES
    },
    resolve: {
      dedupe: [
        'react', 
        'react-dom', 
        '@emotion/react', 
        '@emotion/styled',
        '@mui/material',
        '@mui/system',
        'react-is',
        'react-transition-group',
        'hoist-non-react-statics',
        'prop-types'
      ],
      alias: {
        react: 'react',
        'react-dom': 'react-dom'
      }
    },
    optimizeDeps: {
      include: [
        'react', 
        'react-dom', 
        '@emotion/react', 
        '@emotion/styled',
        '@mui/material',
        '@mui/system',
        'react-is',
        'react-transition-group',
        'hoist-non-react-statics',
        'prop-types'
      ],
      force: true
    }
  };
})