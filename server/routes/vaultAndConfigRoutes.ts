import { registerVaultV2Routes } from '../vaultV2Engine.ts';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { loadedFromLocalEnvKeys, syncLocalEnvFromFile, hasConfiguredEnvKey, EXPORTABLE_PROVIDER_ENV_MAP, isSameOriginOrLocalKeyRequest, upsertLocalEnvFileKeys, resolveLocalVaultDir } from '../envAndAuth.ts';
import { DOWNLOAD_BRIDGE_TTL_MS, downloadBridgeStore, purgeExpiredDownloads, sanitizeDownloadFilename, sanitizeDownloadMimeType } from './downloadBridgeRoutes.ts';

export function registerVaultAndConfigRoutes(app: Express): void {
  registerVaultV2Routes(app);
  app.get('/api/config/export-keys', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin key export rejected.' });
      return;
    }
    syncLocalEnvFromFile();
    const keys: Record<string, string> = {};
    for (const { provider, envVar, placeholder } of EXPORTABLE_PROVIDER_ENV_MAP) {
      const raw = process.env[envVar];
      keys[provider] = hasConfiguredEnvKey(raw, placeholder) ? raw!.trim() : '';
    }
    res.json({ keys });
  });

  app.post('/api/config/import-keys', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin key import rejected.' });
      return;
    }
    const body = req.body as { keys?: unknown; supabaseConfig?: { url?: unknown; anonKey?: unknown } } | undefined;
    if (!body || !body.keys || typeof body.keys !== 'object' || Array.isArray(body.keys)) {
      res.status(400).json({ error: 'Invalid keys payload.' });
      return;
    }

    const inputKeys = body.keys as Record<string, unknown>;
    const envUpdates: Record<string, string> = {};
    const importedProviders: string[] = [];

    for (const { provider, envVar } of EXPORTABLE_PROVIDER_ENV_MAP) {
      if (!Object.prototype.hasOwnProperty.call(inputKeys, provider)) continue;
      const raw = inputKeys[provider];
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (trimmed.length > 512 || /[\r\n\0]/.test(trimmed)) {
        res.status(400).json({ error: 'Invalid API key format for provider ' + provider });
        return;
      }
      envUpdates[envVar] = trimmed;
      if (trimmed) {
        process.env[envVar] = trimmed;
        loadedFromLocalEnvKeys.add(envVar);
      } else {
        delete process.env[envVar];
        loadedFromLocalEnvKeys.delete(envVar);
      }
      importedProviders.push(provider);
    }

    try {
      if (body?.supabaseConfig && typeof body.supabaseConfig === 'object') {
      const sbUrl = typeof body.supabaseConfig.url === 'string' ? body.supabaseConfig.url.trim() : '';
      const sbKey = typeof body.supabaseConfig.anonKey === 'string' ? body.supabaseConfig.anonKey.trim() : '';
      if (sbUrl.startsWith('http') && sbKey.length > 15) {
        envUpdates.VITE_SUPABASE_URL = sbUrl;
        envUpdates.VITE_SUPABASE_ANON_KEY = sbKey;
        process.env.VITE_SUPABASE_URL = sbUrl;
        process.env.VITE_SUPABASE_ANON_KEY = sbKey;
      }
    }
    if (Object.keys(envUpdates).length > 0) {
        upsertLocalEnvFileKeys(envUpdates);
      }
      res.json({
        ok: true,
        importedCount: importedProviders.length,
        providers: importedProviders,
      });
    } catch {
      res.status(500).json({
        error: 'Keys wurden im Arbeitsspeicher aktiviert, konnten aber nicht in .env gespeichert werden.',
        importedCount: importedProviders.length,
        providers: importedProviders,
      });
    }
  });


  const countMessagesInConversationList = (conversations: unknown): number => {
    if (!Array.isArray(conversations)) return 0;
    let total = 0;
    for (const conv of conversations) {
      if (!conv || typeof conv !== 'object') continue;
      const msgs = (conv as { messages?: unknown }).messages;
      if (Array.isArray(msgs)) {
        total += msgs.length;
      }
    }
    return total;
  };

  const LOCAL_VAULT_FILENAME = 'matrixel-offline-state.json';

  app.post('/api/local-vault/save', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin local vault write rejected.' });
      return;
    }

    const body = req.body as {
      conversations?: unknown;
      activeConvId?: unknown;
      globalMemory?: unknown;
      settings?: unknown;
    } | null;

    if (!body || !Array.isArray(body.conversations)) {
      res.status(400).json({ error: 'Invalid vault payload: conversations array required.' });
      return;
    }

    const incomingMsgCount = countMessagesInConversationList(body.conversations);
    if (body.conversations.length <= 1 && incomingMsgCount <= 1) {
      res.json({ ok: true, skippedEmptyOverwrite: true });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = path.join(vaultDir, LOCAL_VAULT_FILENAME);

      // Protect an existing larger vault from accidental overwrite by a tiny/empty client state
      if (fs.existsSync(targetPath) && incomingMsgCount === 0) {
        res.json({ ok: true, skippedEmptyOverwrite: true });
        return;
      }

      const payload = {
        savedAt: Date.now(),
        conversations: body.conversations,
        activeConvId:
          typeof body.activeConvId === 'string' || body.activeConvId === null
            ? body.activeConvId
            : null,
        ...(body.globalMemory !== undefined ? { globalMemory: body.globalMemory } : {}),
        ...(body.settings !== undefined ? { settings: body.settings } : {}),
      };

      const serialized = JSON.stringify(payload);
      const tmpPath = path.join(
        vaultDir,
        `${LOCAL_VAULT_FILENAME}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);

      res.json({
        ok: true,
        savedAt: payload.savedAt,
        conversationCount: body.conversations.length,
        messageCount: incomingMsgCount,
        sizeBytes: Buffer.byteLength(serialized, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Lokaler Festplatten-Tresor konnte nicht gespeichert werden.' });
    }
  });

  app.get('/api/local-vault/load', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin local vault read rejected.' });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = path.join(vaultDir, LOCAL_VAULT_FILENAME);
      if (!fs.existsSync(targetPath)) {
        res.json({ exists: false });
        return;
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        exists: true,
        ...parsed,
      });
    } catch {
      res.json({ exists: false });
    }
  });

  app.post('/api/local-vault/export-file', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin export rejected.' });
      return;
    }

    const body = req.body as {
      filename?: unknown;
      content?: unknown;
      mimeType?: unknown;
    } | null;

    const rawContent = typeof body?.content === 'string' ? body.content : '';
    if (!rawContent) {
      res.status(400).json({ error: 'Keine Exportdaten übergeben.' });
      return;
    }

    const fileName = sanitizeDownloadFilename(body?.filename);
    const mimeType = sanitizeDownloadMimeType(body?.mimeType || 'application/json');
    const buffer = Buffer.from(rawContent, 'utf8');

    let savedOnDisk = false;
    try {
      const vaultDir = resolveLocalVaultDir();
      const exportsDir = path.resolve(vaultDir, 'exports');
      fs.mkdirSync(exportsDir, { recursive: true, mode: 0o700 });
      const resolvedTarget = path.resolve(exportsDir, fileName);
      if (resolvedTarget.startsWith(exportsDir + path.sep)) {
        const tmpPath = `${resolvedTarget}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        fs.writeFileSync(tmpPath, buffer, { mode: 0o600 });
        fs.renameSync(tmpPath, resolvedTarget);
        savedOnDisk = true;
      }
    } catch {
      savedOnDisk = false;
    }

    let downloadPath: string | undefined;
    if (buffer.length > 0 && buffer.length <= 70 * 1024 * 1024) {
      const now = Date.now();
      purgeExpiredDownloads(now);
      const id = crypto.randomBytes(16).toString('hex');
      downloadBridgeStore.set(id, {
        id,
        buffer,
        fileName,
        mimeType,
        expiresAt: now + DOWNLOAD_BRIDGE_TTL_MS,
      });
      downloadPath = `/api/download-bridge/${id}/${encodeURIComponent(fileName)}`;
    }

    res.json({
      ok: true,
      fileName,
      sizeBytes: buffer.length,
      savedOnDisk,
      ...(downloadPath ? { downloadPath } : {}),
    });
  });

}
