import { isAbsolutePathLockedForAi } from "../core/MatrixelFileGuard.ts";
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isAllowedLocalTarget, normalizeMacAddress, sendWakeOnLanMagicPacket } from '../networkHelpers.ts';

export function registerLocalAndSystemRoutes(app: Express): void {
  // Optional local-network / loopback proxy for Linux desktop hosts running Ollama / llama.cpp without CORS headers
  app.post('/api/local-proxy', async (req: Request, res: Response) => {
    const body = req.body as {
      targetUrl?: string;
      fallbackUrl?: string;
      connectTimeoutMs?: number;
      method?: 'GET' | 'POST';
      headers?: Record<string, string>;
      payload?: unknown;
    };

    if (!body.targetUrl || !isAllowedLocalTarget(body.targetUrl)) {
      res.status(400).json({
        error:
          'Ungültige lokale Ziel-URL. Erlaubt sind nur localhost, .local/.fritz.box, private LAN- oder VPN-IPs (Tailscale, NetBird, WireGuard, ZeroTier, Headscale).',
      });
      return;
    }

    const cleanFallbackUrl =
      typeof body.fallbackUrl === 'string' &&
      body.fallbackUrl.trim() &&
      body.fallbackUrl.trim() !== body.targetUrl.trim() &&
      isAllowedLocalTarget(body.fallbackUrl.trim())
        ? body.fallbackUrl.trim()
        : null;

    const clientClosedController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosedController.abort();
      }
    });

    const connectTimeoutMs =
      typeof body.connectTimeoutMs === 'number' && Number.isFinite(body.connectTimeoutMs)
        ? Math.max(400, Math.min(10_000, Math.round(body.connectTimeoutMs)))
        : cleanFallbackUrl
        ? 1500
        : 0;

    const fetchWithConnectTimeout = async (url: string, timeoutMs: number): Promise<globalThis.Response> => {
      const attemptController = new AbortController();
      const onClientAbort = () => attemptController.abort();
      clientClosedController.signal.addEventListener('abort', onClientAbort, { once: true });
      const timer =
        timeoutMs > 0 ? setTimeout(() => attemptController.abort(), timeoutMs) : null;

      try {
        const fetchHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(body.headers || {}),
        };
        const upstream = await fetch(url, {
          method: body.method === 'GET' ? 'GET' : 'POST',
          headers: fetchHeaders,
          body: body.method === 'GET' ? undefined : JSON.stringify(body.payload ?? {}),
          signal: attemptController.signal,
        });
        if (timer) clearTimeout(timer);
        // Keep upstream abort attached if client disconnects mid-stream
        if (clientClosedController.signal.aborted) {
          attemptController.abort();
        }
        return upstream;
      } catch (err) {
        if (timer) clearTimeout(timer);
        throw err;
      } finally {
        if (clientClosedController.signal.aborted) {
          clientClosedController.signal.removeEventListener('abort', onClientAbort);
        }
      }
    };

    try {
      let upstream: globalThis.Response;
      let resolvedRoute: 'primary' | 'fallback' = 'primary';

      try {
        upstream = await fetchWithConnectTimeout(body.targetUrl, connectTimeoutMs);
      } catch (primaryErr) {
        if (clientClosedController.signal.aborted || !cleanFallbackUrl) {
          throw primaryErr;
        }
        resolvedRoute = 'fallback';
        upstream = await fetchWithConnectTimeout(cleanFallbackUrl, 0);
      }

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.setHeader('X-Matrixel-Resolved-Route', resolvedRoute);
        res.status(upstream.status).json({
          error: `Lokaler Server antwortete mit HTTP ${upstream.status}: ${errText.slice(0, 300)}`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/json';
      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Matrixel-Resolved-Route', resolvedRoute);

      if (!upstream.body) {
        const text = await upstream.text();
        res.send(text);
        return;
      }

      const reader = upstream.body.getReader();
      while (true) {
        if (clientClosedController.signal.aborted) {
          await reader.cancel().catch(() => undefined);
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err: unknown) {
      if (clientClosedController.signal.aborted) return;
      const message =
        err instanceof Error
          ? err.message
          : 'Verbindung zum lokalen Modellserver fehlgeschlagen.';
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Read a local image/document file by filesystem path (for Linux file managers such as Nemo/Nautilus copying paths instead of blobs)
  const LOCAL_FILE_MIME_MAP: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.markdown': 'text/markdown',
    '.json': 'application/json',
    '.csv': 'text/csv',
  };

  const MAX_LOCAL_CLIPBOARD_FILE_BYTES = 18 * 1024 * 1024;

  const handleReadLocalFile = async (rawPath: unknown, res: Response) => {
    if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.length > 2048) {
      res.status(400).json({ error: 'Ungültiger oder fehlender Dateipfad.' });
      return;
    }

    let clean = rawPath.trim();
    if (
      (clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'"))
    ) {
      clean = clean.slice(1, -1).trim();
    }

    if (clean.startsWith('file://localhost/')) {
      clean = clean.slice('file://localhost'.length);
    } else if (clean.startsWith('file:///')) {
      if (/^file:\/\/\/[A-Za-z]:[\\/]/.test(clean)) {
        clean = clean.slice('file:///'.length);
      } else {
        clean = clean.slice('file://'.length);
      }
    } else if (clean.startsWith('file://')) {
      clean = clean.slice('file://'.length);
    }

    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Keep original string if '%' is a literal filename character
    }

    if (clean.startsWith('~/')) {
      clean = path.join(os.homedir(), clean.slice(2));
    }

    if (!clean || clean.includes('\0') || !path.isAbsolute(clean)) {
      res.status(400).json({ error: 'Es werden nur lokale absolute Dateipfade unterstützt.' });
      return;
    }

    const resolved = path.resolve(clean);
    if (isAbsolutePathLockedForAi(resolved)) {
      res.status(403).json({ error: "🔒 KI-Schloss aktiv: Diese Datei ist für jede KI gesperrt." });
      return;
    }
    const normalizedLower = resolved.replace(/\\/g, '/').toLowerCase();
    const baseNameLower = path.basename(resolved).toLowerCase();
    if (
      normalizedLower.startsWith('/etc/') ||
      normalizedLower.startsWith('/proc/') ||
      normalizedLower.startsWith('/sys/') ||
      normalizedLower.startsWith('/dev/') ||
      normalizedLower.includes('/.ssh/') ||
      normalizedLower.includes('/.gnupg/') ||
      baseNameLower.startsWith('.env')
    ) {
      res.status(403).json({ error: 'Zugriff auf geschützte Systemdateien ist nicht erlaubt.' });
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const mimeType = LOCAL_FILE_MIME_MAP[ext];
    if (!mimeType) {
      res.status(415).json({
        error: `Dateityp „${ext || 'unbekannt'}“ wird für lokales Einfügen nicht unterstützt.`,
      });
      return;
    }

    try {
      if (!fs.existsSync(resolved)) {
        res.status(404).json({ error: `Lokale Datei nicht gefunden: ${path.basename(resolved)}` });
        return;
      }
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) {
        res.status(400).json({ error: 'Der angegebene Pfad ist keine reguläre Datei.' });
        return;
      }
      if (stat.size > MAX_LOCAL_CLIPBOARD_FILE_BYTES) {
        res.status(413).json({
          error: `„${path.basename(resolved)}“ ist größer als 18 MB.`,
        });
        return;
      }

      const buf = await fs.promises.readFile(resolved);
      const dataBase64 = buf.toString('base64');
      res.json({
        fileName: path.basename(resolved),
        mimeType,
        size: stat.size,
        dataBase64,
        dataUrl: `data:${mimeType};base64,${dataBase64}`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Lokale Datei konnte nicht eingelesen werden.';
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/read-local-file', async (req: Request, res: Response) => {
    const body = req.body as { path?: unknown };
    await handleReadLocalFile(body?.path, res);
  });

  app.get('/api/read-local-file', async (req: Request, res: Response) => {
    await handleReadLocalFile(req.query?.path, res);
  });

  // Wake-on-LAN endpoint: sends local UDP Magic Packet (if MAC provided) and/or triggers a configured LAN/VPN wake server without browser CORS blocks
  app.post('/api/wake-pc', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      mac?: unknown;
      wakeUrl?: unknown;
      wakeUrls?: unknown;
    };

    const rawMac = typeof body.mac === 'string' ? body.mac.trim() : '';
    const normalizedMac = rawMac ? normalizeMacAddress(rawMac) : null;
    if (rawMac && !normalizedMac) {
      res.status(400).json({
        ok: false,
        error: 'Ungültiges MAC-Adressformat. Erwartet z. B. AA:BB:CC:DD:EE:FF.',
      });
      return;
    }

    const candidateUrlSet = new Set<string>();
    if (typeof body.wakeUrl === 'string' && body.wakeUrl.trim()) {
      candidateUrlSet.add(body.wakeUrl.trim());
    }
    if (Array.isArray(body.wakeUrls)) {
      for (const entry of body.wakeUrls) {
        if (typeof entry === 'string' && entry.trim()) {
          candidateUrlSet.add(entry.trim());
        }
      }
    }
    const candidateUrls = Array.from(candidateUrlSet).slice(0, 4);

    if (!normalizedMac && candidateUrls.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Bitte mindestens eine gültige MAC-Adresse oder eine Wake-Server-URL angeben.',
      });
      return;
    }

    const udpPromise: Promise<{ sent: boolean; targets: string[]; error?: string }> = normalizedMac
      ? sendWakeOnLanMagicPacket(normalizedMac)
      : Promise.resolve({ sent: false, targets: [] as string[] });

    const httpResultsPromise = Promise.all(
      candidateUrls.map(async (url) => {
        if (!isAllowedLocalTarget(url)) {
          return {
            url,
            ok: false,
            error: 'Nur private LAN- oder VPN-Adressen (Tailscale, NetBird, WireGuard, ZeroTier) erlaubt.',
          };
        }
        try {
          let upstream = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(normalizedMac ? { mac: normalizedMac } : {}),
            redirect: 'manual',
            signal: AbortSignal.timeout(4500),
          });
          if (upstream.status === 405 || upstream.status === 404 || upstream.status === 400) {
            upstream = await fetch(url, {
              method: 'GET',
              redirect: 'manual',
              signal: AbortSignal.timeout(4500),
            });
          }
          const ok = upstream.status >= 200 && upstream.status < 400;
          return {
            url,
            ok,
            status: upstream.status,
            ...(ok ? {} : { error: `HTTP ${upstream.status}` }),
          };
        } catch (err: unknown) {
          return {
            url,
            ok: false,
            error: err instanceof Error ? err.message : 'Wake-Server nicht erreichbar',
          };
        }
      })
    );

    const [udpResult, httpResults] = await Promise.all([udpPromise, httpResultsPromise]);
    const anyHttpOk = httpResults.some((item) => item.ok);
    const overallOk = udpResult.sent || anyHttpOk;

    res.status(overallOk ? 200 : 502).json({
      ok: overallOk,
      udpSent: udpResult.sent,
      udpTargets: udpResult.targets,
      ...(udpResult.error && !udpResult.sent ? { udpError: udpResult.error } : {}),
      httpResults,
      message: overallOk
        ? 'Weck-Signal wurde erfolgreich ausgelöst.'
        : 'Weck-Signal konnte serverseitig nicht zugestellt werden.',
    });
  });

}
