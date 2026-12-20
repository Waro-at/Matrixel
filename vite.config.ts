import { spawn } from 'node:child_process';
import { fileURLToPath } from 'url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'matrixel-native-screen-capture',
        configureServer(server) {
          server.middlewares.use('/__matrixel_gpu_capture', (req: any, res: any) => {
            const runCapture = (inputJson: string) => {
              let settled = false;
              const finish = (statusCode: number, bodyStr: string) => {
                if (settled) return;
                settled = true;
                res.statusCode = statusCode;
                res.setHeader('Content-Type', 'application/json');
                res.setHeader('Cache-Control', 'no-store');
                res.end(bodyStr);
              };

              try {
                const scriptPath = path.resolve(rootDir, 'scripts/capture-linux-viewport.py');
                const proc = spawn('python3', [scriptPath], {
                  stdio: ['pipe', 'pipe', 'pipe'],
                });

                const stdoutChunks: Buffer[] = [];
                const stderrChunks: Buffer[] = [];

                const killTimer = setTimeout(() => {
                  try {
                    proc.kill('SIGKILL');
                  } catch {}
                  finish(200, JSON.stringify({ ok: false, error: 'capture timeout (3500ms)' }));
                }, 3500);

                proc.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
                proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

                proc.on('error', (err: any) => {
                  clearTimeout(killTimer);
                  finish(200, JSON.stringify({ ok: false, error: String(err?.message || err) }));
                });

                proc.on('close', () => {
                  clearTimeout(killTimer);
                  const out = Buffer.concat(stdoutChunks).toString('utf-8').trim();
                  const errOut = Buffer.concat(stderrChunks).toString('utf-8').trim();
                  finish(200, out || JSON.stringify({ ok: false, error: errOut || 'empty stdout' }));
                });

                proc.stdin.on('error', () => {});
                proc.stdin.end(inputJson, 'utf-8');
              } catch (err: any) {
                finish(500, JSON.stringify({ ok: false, error: String(err?.message || err) }));
              }
            };

            if (req.method === 'GET') {
              const urlObj = new URL(req.url || '', 'http://localhost');
              const payload = JSON.stringify({
                clientX: Number(urlObj.searchParams.get('clientX') || 0),
                clientY: Number(urlObj.searchParams.get('clientY') || 0),
                vw: Number(urlObj.searchParams.get('vw') || 1280),
                vh: Number(urlObj.searchParams.get('vh') || 800),
                screenX: Number(urlObj.searchParams.get('screenX') || 0),
                screenY: Number(urlObj.searchParams.get('screenY') || 0),
                outerWidth: Number(urlObj.searchParams.get('outerWidth') || 1280),
                outerHeight: Number(urlObj.searchParams.get('outerHeight') || 800),
              });
              runCapture(payload);
              return;
            }

            let body = '';
            req.on('data', (chunk: any) => { body += chunk; });
            req.on('end', () => runCapture(body || '{}'));
          });
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        useCredentials: true,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'Matrixel — Lokale KI & Gemini Chat',
          short_name: 'Matrixel',
          description: 'Saubere KI-Chat-Oberfläche für Linux und Android mit Unterstützung für lokale Sprachmodelle (Ollama, LM Studio, llama.cpp) und Gemini.',
          theme_color: '#131314',
          background_color: '#131314',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
        skipWaiting: true,
        clientsClaim: true,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallbackDenylist: [/^\/api\//, /^\/rest\//, /^\/downloads(?:\/|$)/, /^\/dowloads(?:\/|$)/, /^\/recovery(?:\/|$)/, /^\/__matrixel_gpu_capture/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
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
    build: {
      chunkSizeWarningLimit: 1200,
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
