import crypto from 'crypto';
import express from 'express';
import type { Express, Request, Response } from 'express';
import path from 'path';

// Ephemeral RAM-only HTTP Download Bridge (60s TTL) so Android APK WebView hands off real
// Content-Disposition: attachment links directly to Android's native DownloadManager.
export interface DownloadBridgeEntry {
  id: string;
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  expiresAt: number;
}
export const DOWNLOAD_BRIDGE_TTL_MS = 60_000;
const DOWNLOAD_BRIDGE_MAX_ENTRIES = 16;
const DOWNLOAD_BRIDGE_MAX_TOTAL_BYTES = 180 * 1024 * 1024;
const DOWNLOAD_BRIDGE_ID_REGEX = /^[a-f0-9]{32}$/;
const UNSAFE_INLINE_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'text/xml',
  'application/xml',
]);
export const downloadBridgeStore = new Map<string, DownloadBridgeEntry>();

export const purgeExpiredDownloads = (now = Date.now()) => {
  for (const [key, item] of downloadBridgeStore.entries()) {
    if (item.expiresAt <= now) {
      downloadBridgeStore.delete(key);
    }
  }
};

setInterval(() => {
  purgeExpiredDownloads(Date.now());
}, 15_000).unref?.();

export const sanitizeDownloadFilename = (raw: unknown): string => {
  const str = typeof raw === 'string' ? path.basename(raw.trim()) : '';
  const cleaned = str
    .replace(/[\r\n\0"\\/]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180)
    .trim();
  return cleaned || 'download';
};

export const sanitizeDownloadMimeType = (raw: unknown): string => {
  const candidate = typeof raw === 'string' ? raw.split(';')[0]!.trim().toLowerCase() : '';
  if (
    !candidate ||
    !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(candidate) ||
    UNSAFE_INLINE_MIMES.has(candidate)
  ) {
    return 'application/octet-stream';
  }
  return candidate;
};

const setDownloadBridgeCors = (req: Request, res: Response) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin && /^(https?:\/\/|capacitor:\/\/)/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
};

export function registerDownloadBridgeRoutes(app: Express): void {
  app.options('/api/download-bridge', (req: Request, res: Response) => {
    setDownloadBridgeCors(req, res);
    res.status(204).end();
  });

  app.post(
    '/api/download-bridge',
    express.json({ limit: '95mb' }),
    (req: Request, res: Response) => {
      setDownloadBridgeCors(req, res);
      const body = req.body as {
        name?: unknown;
        mimeType?: unknown;
        base64Data?: unknown;
      } | null;

      const rawBase64 = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';
      if (!rawBase64) {
        res.status(400).json({ error: 'Keine Dateidaten (base64Data) übergeben.' });
        return;
      }

      const strippedBase64 = rawBase64.includes(',')
        ? rawBase64.slice(rawBase64.indexOf(',') + 1).replace(/\s+/g, '')
        : rawBase64.replace(/\s+/g, '');

      let buffer: Buffer;
      try {
        buffer = Buffer.from(strippedBase64, 'base64');
      } catch {
        res.status(400).json({ error: 'Ungültige Base64-Dateidaten.' });
        return;
      }

      if (buffer.length === 0 || buffer.length > 70 * 1024 * 1024) {
        res.status(413).json({
          error:
            buffer.length === 0
              ? 'Die übergebene Datei ist leer.'
              : 'Datei zu groß für den RAM-Download-Puffer (max. 70 MB).',
        });
        return;
      }

      const now = Date.now();
      purgeExpiredDownloads(now);

      let currentBytes = 0;
      for (const item of downloadBridgeStore.values()) {
        currentBytes += item.buffer.length;
      }
      while (
        downloadBridgeStore.size >= DOWNLOAD_BRIDGE_MAX_ENTRIES ||
        (downloadBridgeStore.size > 0 &&
          currentBytes + buffer.length > DOWNLOAD_BRIDGE_MAX_TOTAL_BYTES)
      ) {
        const oldestKey = downloadBridgeStore.keys().next().value;
        if (!oldestKey) break;
        const removed = downloadBridgeStore.get(oldestKey);
        downloadBridgeStore.delete(oldestKey);
        if (removed) currentBytes -= removed.buffer.length;
      }

      const id = crypto.randomBytes(16).toString('hex');
      const fileName = sanitizeDownloadFilename(body?.name);
      const mimeType = sanitizeDownloadMimeType(body?.mimeType);

      downloadBridgeStore.set(id, {
        id,
        buffer,
        fileName,
        mimeType,
        expiresAt: now + DOWNLOAD_BRIDGE_TTL_MS,
      });

      const downloadPath = `/api/download-bridge/${id}/${encodeURIComponent(fileName)}`;
      res.json({
        ok: true,
        id,
        fileName,
        sizeBytes: buffer.length,
        downloadPath,
        expiresInMs: DOWNLOAD_BRIDGE_TTL_MS,
      });
    }
  );

  const handleDownloadBridgeGet = (req: Request, res: Response) => {
    setDownloadBridgeCors(req, res);
    const id = typeof req.params.id === 'string' ? req.params.id.trim().toLowerCase() : '';
    if (!DOWNLOAD_BRIDGE_ID_REGEX.test(id)) {
      res.status(400).type('text/plain; charset=utf-8').send('Ungültige Download-ID.');
      return;
    }

    purgeExpiredDownloads(Date.now());
    const entry = downloadBridgeStore.get(id);
    if (!entry) {
      res
        .status(404)
        .type('text/plain; charset=utf-8')
        .send('Download-Link abgelaufen (60s Schutz). Bitte tippe erneut auf Speichern.');
      return;
    }

    const asciiFallback = entry.fileName.replace(/[^\x20-\x7E]/g, '_') || 'download';
    const rfc5987Encoded = encodeURIComponent(entry.fileName).replace(
      /['()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
    );

    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${rfc5987Encoded}`
    );
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.status(200).send(entry.buffer);
  };

  app.get('/api/download-bridge/:id', handleDownloadBridgeGet);
  app.get('/api/download-bridge/:id/:filename', handleDownloadBridgeGet);
}
