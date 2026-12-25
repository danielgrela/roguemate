import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Rutas relativas: el mismo build sirve en la raíz, en /repo/ de GitHub Pages y dentro de Capacitor.
  base: './',
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        // Divide el banco de puzzles en chunks por banda de ELO para mantener cada archivo muy por debajo del límite PWA de 8 MB.
        manualChunks(id) {
          const match = id.replace(/\\/g, '/').match(/\/src\/problems\/lichess-(\d{4}-(?:\d{4}|plus))(?:-[a-z])?\.csv/)
          if (match) return `problems-${match[1]}`
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
      manifest: {
        name: 'ChessRun',
        short_name: 'ChessRun',
        description: 'Ajedrez roguelike contra Stockfish, sin conexión.',
        lang: 'es',
        display: 'standalone',
        background_color: '#e2eeeb',
        theme_color: '#e2eeeb',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
