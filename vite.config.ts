import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const APP_BUILD_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function createZeroCacheServiceWorkerSource(buildId: string): string {
  return `// Zero-cache self-healing Service Worker for KRA PIN Checker (Build: ${buildId})
// Preserves PWA installability and Web Push notifications without caching HTML, JS, or CSS deployments.
const BUILD_ID = ${JSON.stringify(buildId)};

self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
      } catch {
        // Ignore CacheStorage cleanup errors
      }
      try {
        await self.clients.claim();
      } catch {
        // Ignore claim errors
      }
      try {
        const clientList = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clientList) {
          client.postMessage({
            type: 'KRA_SW_ACTIVATED',
            buildId: BUILD_ID,
          });
        }
      } catch {
        // Ignore client broadcast errors
      }
    })()
  );
});

// Keep pass-through fetch listener for PWA installability without intercepting/caching responses
self.addEventListener('fetch', () => {});

self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// Web Push Notifications for iOS, Android, and Desktop PWAs
self.addEventListener('push', (event) => {
  if (!event || !event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = {
      title: 'KRA PIN Checker',
      body: event.data.text() || 'New verification activity recorded.',
    };
  }

  const title = payload.title || 'KRA PIN Checker';
  const targetUrl = payload.url || '/';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/kra-icon-192-v2.png',
    badge: payload.badge || '/kra-icon-192-v2.png',
    tag: payload.tag || 'kra-checker-alert',
    renotify: true,
    data: {
      url: targetUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTargetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/';
  let fullTargetUrl = rawTargetUrl;
  try {
    fullTargetUrl = new URL(rawTargetUrl, self.location.origin).href;
  } catch {
    fullTargetUrl = self.location.origin + '/';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.indexOf(self.location.origin) === 0 && client.focus) {
          return client.focus().then((focusedClient) => {
            const activeClient = focusedClient || client;
            try {
              activeClient.postMessage({
                type: 'KRA_NOTIFICATION_CLICK',
                url: rawTargetUrl,
                data: (event.notification && event.notification.data) || {},
              });
            } catch {
              if (activeClient.navigate) {
                return activeClient.navigate(fullTargetUrl).catch(() => activeClient);
              }
            }
            return activeClient;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
      return undefined;
    })
  );
});
`;
}

function deploymentVersionPlugin(buildId: string): Plugin {
  const payload = JSON.stringify(
    {
      buildId,
      builtAt: new Date().toISOString(),
    },
    null,
    2
  );
  const swSource = createZeroCacheServiceWorkerSource(buildId);
  let outDir = path.resolve(__dirname, 'dist');
  let isSsr = false;

  return {
    name: 'kra-deployment-version',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir || 'dist');
      isSsr = Boolean(config.build.ssr);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (html.includes('__APP_BUILD_ID__')) {
          return html.replace(/__APP_BUILD_ID__/g, buildId);
        }
        if (/<meta\s+name=["']kra-build-id["']/i.test(html)) {
          return html;
        }
        return html.replace(
          /<meta\s+name=["']viewport["']/i,
          `<meta name="kra-build-id" content="${buildId}" />\n    $&`
        );
      },
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (cleanUrl === '/version.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
          res.setHeader('CDN-Cache-Control', 'no-store');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.end(payload);
          return;
        }
        if (cleanUrl === '/sw.js') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
          res.setHeader('CDN-Cache-Control', 'no-store');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.end(swSource);
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
    closeBundle: {
      sequential: true,
      order: 'post',
      handler(error) {
        if (error || isSsr) return;
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, 'sw.js'), swSource, 'utf8');
      },
    },
  };
}

export default defineConfig(() => {
  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID),
    },
    plugins: [
      react(),
      tailwindcss(),
      deploymentVersionPlugin(APP_BUILD_ID),
      VitePWA({
        strategies: 'generateSW',
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [],
        integration: {
          closeBundleOrder: 'pre',
        },
        manifest: {
          id: '/',
          name: 'KRA PIN Checker',
          short_name: 'KRA Checker',
          description:
            'Instant Kenya Revenue Authority ID-to-PIN lookup, PIN verification, and bulk Excel processor.',
          theme_color: '#F6821F',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/kra-icon-192-v2.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/kra-icon-512-v2.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/kra-icon-maskable-512-v2.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: [],
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: null,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom'],
            'lucide-icons': ['lucide-react'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
