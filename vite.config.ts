import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const rootDir = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

function computeClientSourceHash(): string {
  const hash = crypto.createHash('sha256');
  const collectFiles = (targetPath: string) => {
    if (!fs.existsSync(targetPath)) return;
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
      hash.update(path.relative(rootDir, targetPath).replace(/\\/g, '/'));
      hash.update(fs.readFileSync(targetPath));
      return;
    }
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(targetPath).sort();
      for (const entry of entries) {
        if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
        collectFiles(path.join(targetPath, entry));
      }
    }
  };
  for (const rel of ['index.html', 'package.json', 'metadata.json', 'src', 'public']) {
    collectFiles(path.join(rootDir, rel));
  }
  return hash.digest('hex').slice(0, 12);
}

const pwaManifest = {
  id: '/',
  name: 'Mycarts — Hyperlocal Market & Delivery Hub',
  short_name: 'Mycarts',
  description:
    'PIN-code smart local marketplace with instant offers, local shops, UPI/COD checkout, and offline browsing.',
  start_url: '/',
  scope: '/',
  display: 'standalone' as const,
  orientation: 'portrait-primary' as const,
  theme_color: '#1d4ed8',
  background_color: '#f8fafc',
  icons: [
    {
      src: '/assets/aistudio/1795871860516_43a050f6.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/assets/aistudio/1795871860516_43a050f6.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/assets/aistudio/1795871860516_43a050f6.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

export default defineConfig(() => {
  const clientHash = computeClientSourceHash();
  return {
    define: {
      __MCART_CLIENT_HASH__: JSON.stringify(clientHash),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'mcart-dev-manifest',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url === '/manifest.webmanifest') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/manifest+json');
              res.setHeader('Cache-Control', 'no-cache');
              res.end(JSON.stringify(pwaManifest, null, 2));
              return;
            }
            next();
          });
        },
        transformIndexHtml(html) {
          if (html.includes('rel="manifest"')) {
            return html;
          }
          return html.replace('</head>', '  <link rel="manifest" href="/manifest.webmanifest">\n  </head>');
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: true,
          type: 'module',
        },
        includeAssets: [
          'assets/aistudio/1795871860516_43a050f6.png',
          'mcart-favicon.png',
          'mcart-apple-touch-icon.png',
          'mcart-icon-192.png',
          'mcart-icon-512.png',
          'mcart-icon-maskable-512.png',
          'favicon.ico',
        ],
        manifest: pwaManifest,
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
          globPatterns: ['**/*.{js,css,ico,png,jpg,jpeg,svg,webp,woff2}'],
          globIgnores: ['**/uploads/**', '**/index.html'],
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'mcart-html-nav',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/.*/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/uploads\/.*/,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'mcart-uploads-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/(?:src\/assets|assets)\/.*/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mcart-assets-cache',
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mcart-google-fonts',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 365 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
