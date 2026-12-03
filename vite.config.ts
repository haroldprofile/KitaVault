import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo-mark.png', 'icon.svg'],
      manifest: {
        name: 'KitaVault — Micro-Lending, POS Store & Finance Suite',
        short_name: 'KitaVault',
        description: 'Offline-first micro-lending, POS retail store with BNPL, and budget tracker.',
        theme_color: '#0B1F44',
        background_color: '#F8FAFC',
        display: 'standalone',
        icons: [
          {
            src: 'logo-mark.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      },
    }),
  ],
});
