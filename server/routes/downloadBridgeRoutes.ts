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

  const renderDownloadsPage = (_req: Request, res: Response) => {
    const files = collectTresorDownloads();
    const groups = new Map<string, TresorReleaseFile[]>();
    for (const f of files) {
      const list = groups.get(f.versionTag) ?? [];
      list.push(f);
      groups.set(f.versionTag, list);
    }
    const groupEntries = Array.from(groups.entries());
    const badgeFor = (kind: TresorReleaseFile['kind']) =>
      kind === 'apk'
        ? '📱 Android APK (Tablet & Handy)'
        : kind === 'appimage'
        ? '🐧 Linux AppImage (PC)'
        : kind === 'source'
        ? '📦 Open-Source Quellcode (.tar.gz)'
        : '📄 Datei';

    const pickLatestKind = (kind: TresorReleaseFile['kind']) =>
      files
        .filter((f) => f.kind === kind && /^v\d+\.\d+\.\d+$/i.test(f.versionTag))
        .sort((a, b) =>
          b.versionTag.localeCompare(a.versionTag, undefined, { numeric: true, sensitivity: 'base' })
        )[0];

    const latestApk = pickLatestKind('apk');
    const latestAppImage = pickLatestKind('appimage');
    const quickItems = [latestApk, latestAppImage].filter((x): x is TresorReleaseFile => Boolean(x));
    const quickHtml =
      quickItems.length === 0
        ? ''
        : `<section style="margin-bottom:26px;padding:22px;border-radius:18px;background:linear-gradient(135deg,rgba(16,185,129,0.16),rgba(59,130,246,0.12));border:2px solid rgba(16,185,129,0.65);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">
              <h2 style="margin:0;font-size:1.3rem;">🚀 Schnell-Download: Neueste App für Handy, Tablet &amp; PC</h2>
              <span style="font-size:.78rem;padding:4px 10px;border-radius:999px;background:#10b981;color:#052e16;font-weight:800;">DIREKT</span>
            </div>
            ${quickItems
              .map((it) => {
                const dateStr = new Date(it.mtimeMs).toLocaleString('de-AT');
                const href = '/downloads/file/' + encodeURIComponent(it.fileName);
                const accent = it.kind === 'apk' ? '#10b981' : '#3b82f6';
                return `<a href="${href}" style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px;border-radius:14px;background:rgba(9,13,22,0.72);border:1px solid ${accent};color:#f8fafc;text-decoration:none;margin-top:10px;">
                  <div>
                    <div style="font-weight:800;font-size:1.08rem;color:${accent}">${escapeHtml(badgeFor(it.kind))} · ${escapeHtml(it.versionTag)}</div>
                    <div style="font-size:.92rem;margin-top:4px;word-break:break-all;">${escapeHtml(it.fileName)}</div>
                    <div style="font-size:.78rem;opacity:.75;margin-top:3px;">${formatMb(it.sizeBytes)} · ${escapeHtml(dateStr)}</div>
                  </div>
                  <span style="padding:11px 18px;border-radius:10px;background:${accent};color:#081018;font-weight:800;white-space:nowrap;">⬇ Jetzt laden</span>
                </a>`;
              })
              .join('')}
          </section>`;

    const sectionsHtml =
      groupEntries.length === 0
        ? '<p style="opacity:.8">Noch keine Pakete in ~/Matrixel-Tresor/Downloads oder Gold-* gefunden.</p>'
        : groupEntries
            .map(([ver, items], idx) => {
              const cards = items
                .map((it) => {
                  const dateStr = new Date(it.mtimeMs).toLocaleString('de-AT');
                  const href = '/downloads/file/' + encodeURIComponent(it.fileName);
                  const accent =
                    it.kind === 'apk' ? '#10b981' : it.kind === 'appimage' ? '#3b82f6' : '#a855f7';
                  return `<a href="${href}" style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#f8fafc;text-decoration:none;margin-top:10px;">
                    <div>
                      <div style="font-weight:700;font-size:1.05rem;color:${accent}">${escapeHtml(badgeFor(it.kind))}</div>
                      <div style="font-size:.92rem;margin-top:4px;word-break:break-all;">${escapeHtml(it.fileName)}</div>
                      <div style="font-size:.78rem;opacity:.68;margin-top:3px;">${formatMb(it.sizeBytes)} · ${escapeHtml(dateStr)}</div>
                    </div>
                    <span style="padding:10px 16px;border-radius:10px;background:${accent};color:#081018;font-weight:800;white-space:nowrap;">⬇ Laden</span>
                  </a>`;
                })
                .join('');
              return `<section style="margin-bottom:22px;padding:20px;border-radius:18px;background:${idx === 0 ? 'rgba(16,185,129,0.09)' : 'rgba(15,23,42,0.75)'};border:1px solid ${idx === 0 ? 'rgba(16,185,129,0.45)' : 'rgba(255,255,255,0.1)'};">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <h2 style="margin:0;font-size:1.25rem;">${idx === 0 ? '🌟 Neueste Version: ' : '📁 '}${escapeHtml(ver)}</h2>
                  ${idx === 0 ? '<span style="font-size:.78rem;padding:4px 10px;border-radius:999px;background:#10b981;color:#052e16;font-weight:700;">EMPFOHLEN</span>' : ''}
                </div>
                ${cards}
              </section>`;
            })
            .join('');

    const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Matrixel Download-Zentrale</title>
</head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#090d16;color:#f1f5f9;padding:24px 16px;">
  <main style="max-width:760px;margin:0 auto;">
    <header style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;">
      <div>
        <h1 style="margin:0;font-size:1.6rem;">🍓📦 Matrixel 1-Klick Download-Zentrale</h1>
        <p style="margin:6px 0 0;opacity:.75;font-size:.92rem;">Direkt vom 1-TB-Heimserver (lokal &amp; weltweit per Tailscale) – 100 % werbe- &amp; stickfrei.</p>
      </div>
      <a href="/" style="padding:10px 14px;border-radius:12px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);color:#e2e8f0;text-decoration:none;font-weight:600;">💬 Zu Matrixel</a>
    </header>
    ${quickHtml}
    ${sectionsHtml}
  </main>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  };

  app.get('/dowloads', (_req: Request, res: Response) => res.redirect(302, '/downloads/'));
  app.get('/dowloads/', (_req: Request, res: Response) => res.redirect(302, '/downloads/'));
  app.get('/downloads', renderDownloadsPage);
  app.get('/downloads/', renderDownloadsPage);
  app.get('/downloads/index.html', renderDownloadsPage);

  app.get('/downloads/file/:filename', (req: Request, res: Response) => {
    const wanted = path.basename(String(req.params.filename || ''));
    const hit = collectTresorDownloads().find((f) => f.fileName === wanted);
    if (!hit || !fs.existsSync(hit.fullPath)) {
      res.status(404).type('text/plain; charset=utf-8').send('Paket nicht gefunden.');
      return;
    }
    const mime = hit.kind === 'apk' ? 'application/vnd.android.package-archive' : 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(hit.sizeBytes));
    res.setHeader('Content-Disposition', `attachment; filename="${hit.fileName.replace(/"/g, '_')}"`);
    fs.createReadStream(hit.fullPath).pipe(res);
  });
}

import fs from 'fs';
import os from 'os';

interface TresorReleaseFile {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  mtimeMs: number;
  versionTag: string;
  kind: 'apk' | 'appimage' | 'source' | 'other';
}

function collectTresorDownloads(): TresorReleaseFile[] {
  const homeDir = os.homedir();
  const tresorRoot = path.join(homeDir, 'Matrixel-Tresor');
  const found = new Map<string, TresorReleaseFile>();

  const scanDir = (dirPath: string, fallbackTag: string) => {
    if (!fs.existsSync(dirPath)) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!/\.(apk|AppImage|tar\.gz|zip)$/i.test(ent.name)) continue;
      if (/^vor-|^GRUEN-/i.test(ent.name)) continue;
      const fullPath = path.join(dirPath, ent.name);
      try {
        const st = fs.statSync(fullPath);
        if (st.size < 1024) continue;
        const isNativePkg = /native/i.test(ent.name);
        const verMatch = ent.name.match(/v?(\d+\.\d+\.\d+)/i) || fallbackTag.match(/v(\d+\.\d+\.\d+)/i);
        const versionTag = verMatch ? (isNativePkg ? `Native-C++ v${verMatch[1]}` : `v${verMatch[1]}`) : fallbackTag;
        const lower = ent.name.toLowerCase();
        const kind: TresorReleaseFile['kind'] = lower.endsWith('.apk')
          ? 'apk'
          : lower.endsWith('.appimage')
          ? 'appimage'
          : lower.endsWith('.tar.gz') || lower.endsWith('.zip')
          ? 'source'
          : 'other';
        const prev = found.get(ent.name);
        if (!prev || st.mtimeMs > prev.mtimeMs) {
          found.set(ent.name, {
            fileName: ent.name,
            fullPath,
            sizeBytes: st.size,
            mtimeMs: st.mtimeMs,
            versionTag,
            kind,
          });
        }
      } catch {}
    }
  };

  scanDir(path.join(tresorRoot, 'Downloads'), 'Aktuell');
  if (fs.existsSync(tresorRoot)) {
    try {
      for (const ent of fs.readdirSync(tresorRoot, { withFileTypes: true })) {
        if (ent.isDirectory() && /^Gold-v/i.test(ent.name)) {
          scanDir(path.join(tresorRoot, ent.name), ent.name.replace(/^Gold-/i, ''));
        }
      }
    } catch {}
  }

  return Array.from(found.values()).sort((a, b) => {
    const cmpVer = b.versionTag.localeCompare(a.versionTag, undefined, { numeric: true, sensitivity: 'base' });
    if (cmpVer !== 0) return cmpVer;
    const order = { apk: 1, appimage: 2, source: 3, other: 4 };
    return order[a.kind] - order[b.kind];
  });
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}
