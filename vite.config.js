import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: '/beta-server/',
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Lighter',
        short_name: 'Lighter',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0b0b0c',
        theme_color: '#0b0b0c',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache de todo el shell y los chunks de modulos para funcionar sin internet.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          maxSize: 250000,
          groups: [
            {
              name: 'firebase-app',
              test: /node_modules[\\/]firebase[\\/](app|compat|component)/,
              priority: 40,
              maxSize: 180000,
            },
            {
              name: 'firebase-auth',
              test: /node_modules[\\/](firebase|@firebase)[\\/].*[\\/](auth|@firebase_auth)/,
              priority: 40,
              maxSize: 180000,
            },
            {
              name: 'firebase-firestore',
              test: /node_modules[\\/](firebase|@firebase)[\\/].*[\\/](firestore|@firebase_firestore)/,
              priority: 40,
              maxSize: 180000,
            },
            {
              name: 'firebase',
              test: /node_modules[\\/](@firebase|firebase)/,
              priority: 30,
              maxSize: 180000,
            },
            {
              name: 'vendors',
              test: /node_modules/,
              priority: 10,
              maxSize: 250000,
            },
          ],
        },
      },
    },
  },
})
