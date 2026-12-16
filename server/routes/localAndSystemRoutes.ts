import { isAbsolutePathLockedForAi } from "../core/MatrixelFileGuard.ts";
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { Type } from '@google/genai';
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

  // =========================================================================
  // Spellcheck Suggestions API (local aspell/hunspell -> LanguageTool -> offline fuzzy)
  // =========================================================================
  const SPELLCHECK_LANG_MAP: Record<
    string,
    { lt: string; aspell: string; hunspell: string; dictFiles: string[] }
  > = {
    de: {
      lt: 'de-DE',
      aspell: 'de',
      hunspell: 'de_DE',
      dictFiles: ['/usr/share/dict/ngerman', '/usr/share/dict/german'],
    },
    en: {
      lt: 'en-US',
      aspell: 'en',
      hunspell: 'en_US',
      dictFiles: ['/usr/share/dict/american-english', '/usr/share/dict/words'],
    },
    fr: { lt: 'fr', aspell: 'fr', hunspell: 'fr_FR', dictFiles: ['/usr/share/dict/french'] },
    es: { lt: 'es', aspell: 'es', hunspell: 'es_ES', dictFiles: ['/usr/share/dict/spanish'] },
    it: { lt: 'it', aspell: 'it', hunspell: 'it_IT', dictFiles: ['/usr/share/dict/italian'] },
    nl: { lt: 'nl', aspell: 'nl', hunspell: 'nl_NL', dictFiles: ['/usr/share/dict/dutch'] },
    pl: { lt: 'pl-PL', aspell: 'pl', hunspell: 'pl_PL', dictFiles: ['/usr/share/dict/polish'] },
    pt: { lt: 'pt-PT', aspell: 'pt', hunspell: 'pt_PT', dictFiles: ['/usr/share/dict/portuguese'] },
    uk: { lt: 'uk-UA', aspell: 'uk', hunspell: 'uk_UA', dictFiles: [] },
    ru: { lt: 'ru-RU', aspell: 'ru', hunspell: 'ru_RU', dictFiles: [] },
    tr: { lt: 'tr', aspell: 'tr', hunspell: 'tr_TR', dictFiles: [] },
    ja: { lt: 'ja-JP', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
    zh: { lt: 'zh-CN', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
  };

  const OFFLINE_CORE_WORDS: Record<string, string[]> = {
    de: [
      'Haus', 'Hauses', 'Häuser', 'Hauer', 'Haar', 'Hand', 'Halt', 'Hallo', 'Hilfe', 'Heute',
      'Morgen', 'Abend', 'Nacht', 'Danke', 'Bitte', 'Gerne', 'Wasser', 'Wetter', 'Welt',
      'Wort', 'Wörter', 'Sprache', 'Schreiben', 'Lesen', 'Frage', 'Antwort', 'Nachricht',
      'Computer', 'Rechner', 'Server', 'Netzwerk', 'Datei', 'Ordner', 'Bild', 'Bilder',
      'Fehler', 'Problem', 'Lösung', 'Beispiel', 'Programm', 'Funktion', 'Einstellung',
      'Einstellungen', 'Konferenz', 'Verbindung', 'Sicherheit', 'Passwort', 'Speichern',
      'Senden', 'Suchen', 'Finden', 'Öffnen', 'Schließen', 'Starten', 'Beenden', 'Wecken',
      'schnell', 'langsam', 'richtig', 'falsch', 'wichtig', 'einfach', 'schwer', 'gut',
      'besser', 'beste', 'groß', 'klein', 'neu', 'alt', 'heute', 'morgen', 'gestern',
      'immer', 'oft', 'manchmal', 'selten', 'nie', 'hier', 'dort', 'jetzt', 'bald',
      'vielleicht', 'wirklich', 'eigentlich', 'natürlich', 'zusammen', 'allein', 'wieder',
    ],
    en: [
      'house', 'houses', 'home', 'help', 'hello', 'thanks', 'please', 'today', 'tomorrow',
      'message', 'answer', 'question', 'language', 'spelling', 'correct', 'correction',
      'computer', 'server', 'network', 'file', 'folder', 'image', 'error', 'problem',
      'solution', 'example', 'settings', 'conference', 'connection', 'security', 'password',
      'save', 'send', 'search', 'open', 'close', 'start', 'stop', 'wake', 'quick', 'simple',
      'important', 'better', 'great', 'right', 'wrong', 'always', 'never', 'really', 'together',
    ],
  };

  const spellcheckCache = new Map<string, { suggestions: string[]; source: string; expiresAt: number }>();
  const systemDictWordCache = new Map<string, string[]>();

  const loadOfflineDictWords = (langKey: string): string[] => {
    const cached = systemDictWordCache.get(langKey);
    if (cached) return cached;
    const info = SPELLCHECK_LANG_MAP[langKey] ?? SPELLCHECK_LANG_MAP.en;
    const words: string[] = [...(OFFLINE_CORE_WORDS[langKey] ?? OFFLINE_CORE_WORDS.en)];
    for (const filePath of info.dictFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf8');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            const w = line.trim();
            if (w.length >= 2 && w.length <= 32 && !w.includes("'")) {
              words.push(w);
            }
          }
          break;
        }
      } catch {
        // Ignore unreadable system dict
      }
    }
    systemDictWordCache.set(langKey, words);
    return words;
  };

  const damerauLevenshtein = (a: string, b: string, maxDist = 2): number => {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (la === 0) return lb;
    if (lb === 0) return la;

    const d: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
    for (let i = 0; i <= la; i++) d[i][0] = i;
    for (let j = 0; j <= lb; j++) d[0][j] = j;

    for (let i = 1; i <= la; i++) {
      let rowMin = maxDist + 1;
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, d[i - 2][j - 2] + 1);
        }
        d[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
    }
    return d[la][lb];
  };

  const matchWordCase = (original: string, candidate: string): string => {
    if (!original || !candidate) return candidate;
    const first = original[0];
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
      return candidate[0].toUpperCase() + candidate.slice(1);
    }
    return candidate;
  };

  const getOfflineFuzzySuggestions = (word: string, langKey: string): string[] => {
    const lowerTarget = word.toLowerCase();
    const dict = loadOfflineDictWords(langKey);
    const seen = new Set<string>();
    const scored: Array<{ word: string; dist: number; lenDiff: number }> = [];

    for (const entry of dict) {
      const lowerEntry = entry.toLowerCase();
      if (lowerEntry === lowerTarget) {
        // Exact match in dictionary -> no misspelling
        return [];
      }
      if (Math.abs(lowerEntry.length - lowerTarget.length) > 2) continue;
      const dist = damerauLevenshtein(lowerTarget, lowerEntry, 2);
      if (dist <= 2) {
        const formatted = matchWordCase(word, entry);
        const key = formatted.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          scored.push({
            word: formatted,
            dist,
            lenDiff: Math.abs(entry.length - word.length),
          });
        }
      }
    }

    scored.sort((x, y) => x.dist - y.dist || x.lenDiff - y.lenDiff || x.word.localeCompare(y.word));
    return scored.slice(0, 4).map((s) => s.word);
  };

  const parseIspellPipeOutput = (stdout: string): { recognized: boolean; suggestions: string[] } => {
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith('*') || line.startsWith('+') || line.startsWith('-')) {
        return { recognized: true, suggestions: [] };
      }
      if (line.startsWith('&')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
          const list = line
            .slice(colonIdx + 1)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          return { recognized: false, suggestions: list.slice(0, 4) };
        }
      }
      if (line.startsWith('#')) {
        return { recognized: false, suggestions: [] };
      }
    }
    return { recognized: false, suggestions: [] };
  };

  const runLocalSpellBinary = (
    binary: 'aspell' | 'hunspell',
    args: string[],
    word: string
  ): Promise<{ available: boolean; recognized: boolean; suggestions: string[] }> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (result: { available: boolean; recognized: boolean; suggestions: string[] }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(binary, args, {
          shell: false,
          stdio: ['pipe', 'pipe', 'ignore'],
        });
      } catch {
        done({ available: false, recognized: false, suggestions: [] });
        return;
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors
        }
        done({ available: false, recognized: false, suggestions: [] });
      }, 800);

      let stdout = '';
      child.stdout?.on('data', (chunk: Buffer | string) => {
        if (stdout.length < 16384) {
          stdout += chunk.toString();
        }
      });

      child.on('error', () => {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || !stdout.trim()) {
          done({ available: false, recognized: false, suggestions: [] });
          return;
        }
        const parsed = parseIspellPipeOutput(stdout);
        done({ available: true, ...parsed });
      });

      try {
        // Leading '^' escapes the word in Ispell/Aspell/Hunspell pipe mode so no control commands can execute
        child.stdin?.write(`^${word}\n`);
        child.stdin?.end();
      } catch {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      }
    });

  const fetchLanguageToolSuggestions = async (
    word: string,
    ltLang: string
  ): Promise<string[] | null> => {
    try {
      const form = new URLSearchParams();
      form.set('text', word);
      form.set('language', ltLang);
      const upstream = await fetch('https://api.languagetool.org/v2/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
          Accept: 'application/json',
        },
        body: form.toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(1500),
      });
      if (!upstream.ok) return null;
      const data = (await upstream.json()) as {
        matches?: Array<{ replacements?: Array<{ value?: string }> }>;
      };
      const out: string[] = [];
      const seen = new Set<string>([word.toLowerCase()]);
      for (const match of data.matches ?? []) {
        for (const rep of match.replacements ?? []) {
          const val = typeof rep.value === 'string' ? rep.value.trim() : '';
          if (!val) continue;
          const lower = val.toLowerCase();
          if (seen.has(lower)) continue;
          seen.add(lower);
          out.push(val);
          if (out.length >= 4) return out;
        }
      }
      return out;
    } catch {
      return null;
    }
  };

  app.post('/api/spellcheck', async (req: Request, res: Response) => {
    const rawWord = typeof req.body?.word === 'string' ? req.body.word.trim() : '';
    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'de';

    if (
      !rawWord ||
      rawWord.length < 2 ||
      rawWord.length > 64 ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*$/u.test(rawWord)
    ) {
      res.status(200).json({ suggestions: [], source: 'invalid' });
      return;
    }

    const baseLang = rawLang.split(/[-_]/)[0] || 'de';
    const langKey = Object.prototype.hasOwnProperty.call(SPELLCHECK_LANG_MAP, baseLang)
      ? baseLang
      : 'en';
    const langInfo = SPELLCHECK_LANG_MAP[langKey];

    const cacheKey = `${langKey}:${rawWord}`;
    const cached = spellcheckCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ suggestions: cached.suggestions, source: cached.source });
      return;
    }

    const storeAndSend = (suggestions: string[], source: string) => {
      const cleaned = Array.from(
        new Set(
          suggestions
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && s.toLowerCase() !== rawWord.toLowerCase())
        )
      ).slice(0, 4);

      if (spellcheckCache.size >= 500) {
        const firstKey = spellcheckCache.keys().next().value;
        if (firstKey) spellcheckCache.delete(firstKey);
      }
      spellcheckCache.set(cacheKey, {
        suggestions: cleaned,
        source,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      res.json({ suggestions: cleaned, source });
    };

    // 1. Try local Linux aspell first
    const aspellRes = await runLocalSpellBinary(
      'aspell',
      ['-a', '--encoding=utf-8', '-l', langInfo.aspell],
      rawWord
    );
    if (aspellRes.available) {
      storeAndSend(aspellRes.recognized ? [] : aspellRes.suggestions, 'aspell');
      return;
    }

    // 2. Try local Linux hunspell next
    const hunspellRes = await runLocalSpellBinary(
      'hunspell',
      ['-a', '-i', 'utf-8', '-d', langInfo.hunspell],
      rawWord
    );
    if (hunspellRes.available) {
      storeAndSend(hunspellRes.recognized ? [] : hunspellRes.suggestions, 'hunspell');
      return;
    }

    // 3. Try public LanguageTool API (1.5s timeout)
    const ltSuggestions = await fetchLanguageToolSuggestions(rawWord, langInfo.lt);
    if (ltSuggestions !== null) {
      storeAndSend(ltSuggestions, 'languagetool');
      return;
    }

    // 4. Pure offline fuzzy fallback (system /usr/share/dict + core dictionary)
    const offlineSuggestions = getOfflineFuzzySuggestions(rawWord, langKey);
    storeAndSend(offlineSuggestions, 'offline-dict');
  });

}
