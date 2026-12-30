import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest, resolveLocalVaultDir } from './envAndAuth.ts';
import {
  getChatDbAdapter,
  getChatFolderOrganizer,
  getChatSqliteStore,
  notifyLocalDbMutation,
  registerVaultSseClient,
} from './chatDb/MxChatDbSingleton.ts';

const BASE64_EXTRACT_THRESHOLD = 2048;

export interface VaultV2Paths {
  vaultRoot: string;
  v2Dir: string;
  indexFile: string;
  chatsDir: string;
  mediaDir: string;
  trashDir: string;
}

export function getVaultV2Paths(): VaultV2Paths {
  const vaultRoot = resolveLocalVaultDir();
  const v2Dir = path.join(vaultRoot, 'v2');
  const chatsDir = path.join(v2Dir, 'chats');
  const mediaDir = path.join(v2Dir, 'media');
  const trashDir = path.join(v2Dir, 'trash');
  fs.mkdirSync(chatsDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(mediaDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(trashDir, { recursive: true, mode: 0o700 });
  return { vaultRoot, v2Dir, indexFile: path.join(v2Dir, 'index.json'), chatsDir, mediaDir, trashDir };
}

export function toSafeVaultFileId(rawId: unknown): string {
  const str = typeof rawId === 'string' ? rawId.trim() : '';
  if (!str) return 'unknown';
  const safe = str.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (safe.length <= 96 && safe === str) return safe;
  const hash = crypto.createHash('sha1').update(str).digest('hex').slice(0, 12);
  return `${safe.slice(0, 72)}__${hash}`;
}

function parseRawBase64(input: string, fallbackMime = 'application/octet-stream'): { buf: Buffer; mimeType: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let b64 = trimmed;
  let mimeType = fallbackMime;
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return null;
    const semiIdx = trimmed.slice(5, commaIdx).indexOf(';');
    if (semiIdx > 0) mimeType = trimmed.slice(5, 5 + semiIdx) || fallbackMime;
    b64 = trimmed.slice(commaIdx + 1);
  }
  try {
    const buf = Buffer.from(b64, 'base64');
    return buf.length > 0 ? { buf, mimeType } : null;
  } catch {
    return null;
  }
}

export function storeMediaBuffer(
  paths: VaultV2Paths,
  buf: Buffer,
  mimeType: string,
  fileName?: string
): { mediaId: string; byteSize: number; deduplicated: boolean } {
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const mediaId = `m_${sha256}`;
  const binPath = path.join(paths.mediaDir, `${mediaId}.bin`);
  const metaPath = path.join(paths.mediaDir, `${mediaId}.meta.json`);
  let deduplicated = true;
  if (!fs.existsSync(binPath)) {
    deduplicated = false;
    const tmpBin = `${binPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpBin, buf, { mode: 0o600 });
    fs.renameSync(tmpBin, binPath);
    fs.writeFileSync(
      metaPath,
      JSON.stringify({ mediaId, sha256, mimeType: mimeType || 'application/octet-stream', fileName: fileName || mediaId, byteSize: buf.length, createdAt: Date.now() }),
      { mode: 0o600 }
    );
  }
  return { mediaId, byteSize: buf.length, deduplicated };
}

export function stripAndStoreConversationMedia(
  paths: VaultV2Paths,
  conv: Record<string, unknown>
): { cleanedConv: Record<string, unknown>; extractedCount: number; deduplicatedCount: number; extractedBytes: number } {
  let extractedCount = 0;
  let deduplicatedCount = 0;
  let extractedBytes = 0;
  const rawMsgs = Array.isArray(conv.messages) ? conv.messages : [];
  const nextMsgs = rawMsgs.map((m) => {
    if (!m || typeof m !== 'object') return m;
    const msgObj = m as Record<string, unknown>;
    const atts = Array.isArray(msgObj.attachments) ? msgObj.attachments : null;
    if (!atts || atts.length === 0) return msgObj;
    let changed = false;
    const nextAtts = atts.map((a) => {
      if (!a || typeof a !== 'object') return a;
      const att = { ...(a as Record<string, unknown>) };
      if (att.previewUrl !== undefined) { delete att.previewUrl; changed = true; }
      if (att.blobUrl !== undefined) { delete att.blobUrl; changed = true; }
      const rawB64 = typeof att.dataBase64 === 'string' ? att.dataBase64 : '';
      if (rawB64.length >= BASE64_EXTRACT_THRESHOLD) {
        const mime = typeof att.mimeType === 'string' && att.mimeType ? att.mimeType : 'application/octet-stream';
        const parsed = parseRawBase64(rawB64, mime);
        if (parsed && parsed.buf.length > 0) {
          const stored = storeMediaBuffer(paths, parsed.buf, parsed.mimeType, typeof att.name === 'string' ? att.name : undefined);
          att.mediaId = stored.mediaId;
          att.byteSize = stored.byteSize;
          att.dataBase64 = '';
          extractedCount += 1;
          if (stored.deduplicated) deduplicatedCount += 1;
          extractedBytes += stored.byteSize;
          changed = true;
        }
      }
      return att;
    });
    return changed ? { ...msgObj, attachments: nextAtts } : msgObj;
  });
  return { cleanedConv: { ...conv, messages: nextMsgs }, extractedCount, deduplicatedCount, extractedBytes };
}

export function ensureVaultV2Migrated(): {
  migratedNow: boolean;
  conversationCount: number;
  extractedMediaCount: number;
  deduplicatedCount: number;
  extractedMediaBytes: number;
} {
  const adapter = getChatDbAdapter();
  let migratedCount = 0;
  try {
    const paths = getVaultV2Paths();
    if (fs.existsSync(paths.chatsDir)) {
      const sqlMap = new Map<string, number>();
      for (const item of adapter.listCatalog()) {
        sqlMap.set(String(item.id), Number(item.updatedAt || 0));
      }
      for (const fname of fs.readdirSync(paths.chatsDir)) {
        if (!fname.endsWith('.json')) continue;
        try {
          const full = path.join(paths.chatsDir, fname);
          const raw = JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
          const cid = String(raw?.id || fname.replace(/\.json$/, '')).trim();
          const upd = Number(raw?.updatedAt || 0);
          if (cid && upd > (sqlMap.get(cid) ?? 0)) {
            const { cleanedConv } = stripAndStoreConversationMedia(paths, { ...raw, id: cid });
            adapter.upsertConversation(cleanedConv);
            migratedCount += 1;
          }
        } catch {
          // Einzelne defekte Alt-Datei überspringen
        }
      }
    }
  } catch {
    // Fallback ohne Abbruch
  }
  const catalog = adapter.listCatalog();
  return {
    migratedNow: migratedCount > 0,
    conversationCount: catalog.length,
    extractedMediaCount: 0,
    deduplicatedCount: 0,
    extractedMediaBytes: 0,
  };
}

export function registerVaultV2Routes(app: Express): void {
  ensureVaultV2Migrated();
  const adapter = getChatDbAdapter();

  app.get('/api/local-vault/v2/index', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const catalog = adapter.listCatalog();
      const storedActiveId = adapter.getKv<string | null>('active_conv_id');
      const requestedId = typeof req.query.activeId === 'string' && req.query.activeId.trim()
        ? req.query.activeId.trim()
        : (storedActiveId || catalog[0]?.id || null);
      const tailBlocks = req.query.tailBlocks ? Number(req.query.tailBlocks) : undefined;
      let activeConversation: Record<string, unknown> | null = null;
      if (requestedId && requestedId !== '__new__') {
        try {
          activeConversation = adapter.loadConversation(requestedId, tailBlocks ? { tailBlocks } : undefined);
        } catch {
          activeConversation = null;
        }
      }

      res.json({
        exists: catalog.length > 0 || storedActiveId !== null,
        schemaVersion: 3,
        savedAt: adapter.getRevision().ts || Date.now(),
        revision: adapter.getRevision().rev,
        activeConvId: storedActiveId ?? null,
        globalMemory: adapter.getKv('global_memory'),
        settings: adapter.getKv('vault_settings'),
        catalog,
        activeConversation,
      });
    } catch {
      res.status(500).json({ exists: false, error: 'SQLite index read failed.' });
    }
  });

  app.get('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const convId = String(req.params.convId || '').trim();
      const windowQuery = {
        ...(req.query.tailBlocks ? { tailBlocks: Number(req.query.tailBlocks) } : {}),
        ...(req.query.beforeTs ? { beforeTimestampMs: Number(req.query.beforeTs) } : {}),
        ...(req.query.beforeSeq ? { beforeSeq: Number(req.query.beforeSeq) } : {}),
        ...(req.query.limit ? { limitBlocks: Number(req.query.limit) } : {}),
        ...(typeof req.query.kompBlockId === 'string' ? { kompBlockId: req.query.kompBlockId } : {}),
      };
      const conv = adapter.loadConversation(convId, windowQuery);
      if (!conv) { res.status(404).json({ exists: false }); return; }
      res.json({ exists: true, conversation: conv });
    } catch {
      res.status(500).json({ exists: false });
    }
  });

  app.post('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const conv = (req.body?.conversation ?? req.body) as Record<string, unknown> | null;
      const convId = String(req.params.convId || conv?.id || '').trim();
      if (!conv || !convId) { res.status(400).json({ ok: false }); return; }
      const { cleanedConv, extractedCount } = stripAndStoreConversationMedia(paths, { ...conv, id: convId });
      const saved = adapter.upsertConversation(cleanedConv);
      if (req.body?.activeConvId !== undefined) adapter.setKv('active_conv_id', req.body.activeConvId);
      notifyLocalDbMutation();
      res.json({ ok: true, convId, extractedMedia: extractedCount, messageCount: (saved.messages as unknown[])?.length ?? 0 });
    } catch {
      res.status(500).json({ ok: false, error: 'SQLite chat save failed.' });
    }
  });

  app.delete('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const convId = String(req.params.convId || '').trim();
      adapter.deleteChat(convId);
      getChatSqliteStore().logAudit('web', 'chat.delete', convId);
      notifyLocalDbMutation();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.post('/api/local-vault/v2/meta', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const body = (req.body || {}) as {
        activeConvId?: string | null;
        globalMemory?: unknown;
        settings?: unknown;
        catalogOrder?: string[];
        catalogPatches?: Array<Record<string, unknown>>;
      };
      if (body.activeConvId !== undefined) adapter.setKv('active_conv_id', body.activeConvId);
      if (body.globalMemory !== undefined) adapter.setKv('global_memory', body.globalMemory);
      if (body.settings !== undefined) adapter.setKv('vault_settings', body.settings);
      if (Array.isArray(body.catalogPatches) || Array.isArray(body.catalogOrder)) {
        adapter.patchCatalogMeta(body.catalogPatches ?? [], body.catalogOrder);
      }
      notifyLocalDbMutation();
      res.json({ ok: true, savedAt: Date.now() });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  app.post('/api/local-vault/v2/media', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const { dataBase64, mimeType, fileName } = (req.body || {}) as { dataBase64?: string; mimeType?: string; fileName?: string };
    const parsed = typeof dataBase64 === 'string' ? parseRawBase64(dataBase64, mimeType || 'application/octet-stream') : null;
    if (!parsed) { res.status(400).json({ ok: false }); return; }
    const stored = storeMediaBuffer(getVaultV2Paths(), parsed.buf, parsed.mimeType, fileName);
    res.json({ ok: true, ...stored, mimeType: parsed.mimeType });
  });

  app.get('/api/local-vault/v2/media/:mediaId', (req: Request, res: Response) => {
    const rawId = String(req.params.mediaId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const paths = getVaultV2Paths();
    const binPath = path.join(paths.mediaDir, `${rawId}.bin`);
    const metaPath = path.join(paths.mediaDir, `${rawId}.meta.json`);
    if (!rawId || !fs.existsSync(binPath)) { res.status(404).json({ exists: false }); return; }
    let mimeType = 'application/octet-stream';
    let fileName = rawId;
    try {
      if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mimeType?: string; fileName?: string };
        if (meta.mimeType) mimeType = meta.mimeType;
        if (meta.fileName) fileName = meta.fileName;
      }
    } catch {}
    if (req.query.format === 'base64') {
      if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
      const buf = fs.readFileSync(binPath);
      res.json({ ok: true, mediaId: rawId, mimeType, fileName, byteSize: buf.length, dataBase64: buf.toString('base64') });
      return;
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    fs.createReadStream(binPath).pipe(res);
  });

  app.get('/api/local-vault/v2/search', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ ok: true, ...adapter.searchAllChats(q) });
  });

  // Live-SSE für C++20 <-> Web Echtzeit-Abgleich
  app.get('/api/local-vault/v2/events', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).end(); return; }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write(`data: ${JSON.stringify({ type: 'connected', ...adapter.getRevision() })}\n\n`);
    registerVaultSseClient(res);
  });

  // SQL-Ordner-Umsortierung & KompBlock-API
  app.get('/api/local-vault/v2/folder-organizer/:folderName', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    res.json({ ok: true, ...getChatFolderOrganizer().listFolderOverview(String(req.params.folderName || '')) });
  });

  app.post('/api/local-vault/v2/folder-organizer/execute', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const result = getChatFolderOrganizer().executeAssignments(req.body);
    notifyLocalDbMutation();
    res.json({ ok: true, ...result });
  });

  app.post('/api/local-vault/v2/folder-organizer/undo/:batchId', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const restored = getChatFolderOrganizer().undoBatch(String(req.params.batchId || ''));
    notifyLocalDbMutation();
    res.json({ ok: true, restored });
  });

  app.post('/api/local-vault/v2/komp-block', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const kb = adapter.createOrSuperCompressKompBlock(req.body);
    notifyLocalDbMutation();
    res.json({ ok: true, kompBlock: kb });
  });
}
