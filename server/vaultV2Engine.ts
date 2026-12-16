import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest, resolveLocalVaultDir } from './envAndAuth.ts';

const LEGACY_VAULT_FILENAME = 'matrixel-offline-state.json';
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
  return {
    vaultRoot,
    v2Dir,
    indexFile: path.join(v2Dir, 'index.json'),
    chatsDir,
    mediaDir,
    trashDir,
  };
}

export function toSafeVaultFileId(rawId: unknown): string {
  const str = typeof rawId === 'string' ? rawId.trim() : '';
  if (!str) return 'unknown';
  const safe = str.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (safe.length <= 96 && safe === str) return safe;
  const hash = crypto.createHash('sha1').update(str).digest('hex').slice(0, 12);
  return `${safe.slice(0, 72)}__${hash}`;
}

function atomicWriteJson(targetPath: string, data: unknown): number {
  const serialized = JSON.stringify(data);
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, targetPath);
  return Buffer.byteLength(serialized, 'utf8');
}

function parseRawBase64(input: string, fallbackMime = 'application/octet-stream'): { buf: Buffer; mimeType: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let b64 = trimmed;
  let mimeType = fallbackMime;
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return null;
    const header = trimmed.slice(5, commaIdx);
    const semiIdx = header.indexOf(';');
    if (semiIdx > 0) mimeType = header.slice(0, semiIdx) || fallbackMime;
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
    atomicWriteJson(metaPath, {
      mediaId,
      sha256,
      mimeType: mimeType || 'application/octet-stream',
      fileName: fileName || mediaId,
      byteSize: buf.length,
      createdAt: Date.now(),
    });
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
        const name = typeof att.name === 'string' ? att.name : undefined;
        const parsed = parseRawBase64(rawB64, mime);
        if (parsed && parsed.buf.length > 0) {
          const stored = storeMediaBuffer(paths, parsed.buf, parsed.mimeType, name);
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
  return {
    cleanedConv: { ...conv, messages: nextMsgs },
    extractedCount,
    deduplicatedCount,
    extractedBytes,
  };
}

export function buildCatalogEntryFromConversation(conv: Record<string, unknown>): Record<string, unknown> {
  const msgs = Array.isArray(conv.messages) ? conv.messages : [];
  const { messages: _omit, ...meta } = conv;
  let lastPreview = '';
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i] as Record<string, unknown> | undefined;
    if (m && typeof m.content === 'string' && m.content.trim()) {
      lastPreview = m.content.trim().slice(0, 140);
      break;
    }
  }
  const existingCount = typeof conv.messageCount === 'number' ? conv.messageCount : 0;
  return {
    ...meta,
    messageCount: Math.max(msgs.length, existingCount),
    lastMessagePreview: lastPreview,
  };
}

let migrationChecked = false;

export function ensureVaultV2Migrated(): {
  migratedNow: boolean;
  conversationCount: number;
  extractedMediaCount: number;
  deduplicatedCount: number;
  extractedMediaBytes: number;
} {
  const paths = getVaultV2Paths();
  if (fs.existsSync(paths.indexFile)) {
    migrationChecked = true;
    try {
      const idx = JSON.parse(fs.readFileSync(paths.indexFile, 'utf8')) as { catalog?: unknown[] };
      return {
        migratedNow: false,
        conversationCount: Array.isArray(idx.catalog) ? idx.catalog.length : 0,
        extractedMediaCount: 0,
        deduplicatedCount: 0,
        extractedMediaBytes: 0,
      };
    } catch {
      // Fall through if index corrupted
    }
  }

  const legacyPath = path.join(paths.vaultRoot, LEGACY_VAULT_FILENAME);
  if (migrationChecked || !fs.existsSync(legacyPath)) {
    migrationChecked = true;
    return { migratedNow: false, conversationCount: 0, extractedMediaCount: 0, deduplicatedCount: 0, extractedMediaBytes: 0 };
  }
  migrationChecked = true;

  // 1) Unantastbares Sicherheits-Backup vor der Migration anlegen
  const tresorRoot = path.dirname(paths.vaultRoot);
  const backupDir = path.join(tresorRoot, 'Sicherheitskopien');
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const safetyCopy = path.join(backupDir, 'matrixel-offline-state.vor-v290.bak.json');
  if (!fs.existsSync(safetyCopy)) {
    fs.copyFileSync(legacyPath, safetyCopy);
  }

  // 2) Legacy-Monolith einlesen & in Einzel-Akten + SHA-256 Medien-Tresor aufteilen
  const raw = fs.readFileSync(legacyPath, 'utf8');
  const legacy = JSON.parse(raw) as {
    savedAt?: number;
    activeConvId?: string | null;
    globalMemory?: unknown;
    settings?: unknown;
    conversations?: unknown[];
  };
  const convs = Array.isArray(legacy.conversations) ? legacy.conversations : [];
  const catalog: Record<string, unknown>[] = [];
  let totalExtracted = 0;
  let totalDedup = 0;
  let totalBytes = 0;

  for (const rawConv of convs) {
    if (!rawConv || typeof rawConv !== 'object') continue;
    const convObj = rawConv as Record<string, unknown>;
    const id = typeof convObj.id === 'string' && convObj.id.trim() ? convObj.id.trim() : `conv-${crypto.randomBytes(6).toString('hex')}`;
    const { cleanedConv, extractedCount, deduplicatedCount, extractedBytes } = stripAndStoreConversationMedia(paths, { ...convObj, id });
    totalExtracted += extractedCount;
    totalDedup += deduplicatedCount;
    totalBytes += extractedBytes;
    const chatFile = path.join(paths.chatsDir, `${toSafeVaultFileId(id)}.json`);
    atomicWriteJson(chatFile, cleanedConv);
    catalog.push(buildCatalogEntryFromConversation(cleanedConv));
  }

  atomicWriteJson(paths.indexFile, {
    schemaVersion: 2,
    savedAt: legacy.savedAt ?? Date.now(),
    activeConvId: typeof legacy.activeConvId === 'string' ? legacy.activeConvId : null,
    globalMemory: legacy.globalMemory ?? null,
    settings: legacy.settings ?? null,
    catalog,
  });

  return {
    migratedNow: true,
    conversationCount: catalog.length,
    extractedMediaCount: totalExtracted,
    deduplicatedCount: totalDedup,
    extractedMediaBytes: totalBytes,
  };
}

export function registerVaultV2Routes(app: Express): void {
  // Beim Serverstart im Hintergrund prüfen/migrieren
  try {
    const res = ensureVaultV2Migrated();
    if (res.migratedNow) {
      console.log(`[Vault v2] ✓ ${res.conversationCount} Chats migriert, ${res.extractedMediaCount} Medien ausgelagert (${res.deduplicatedCount} Duplikate gespart, ${(res.extractedMediaBytes / 1048576).toFixed(1)} MB aus RAM befreit).`);
    }
  } catch (err) {
    console.error('[Vault v2] Migrations-Warnung:', err);
  }

  // 1) Katalog-Index (+ optional aktiver Chat sofort mitgeliefert)
  app.get('/api/local-vault/v2/index', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      ensureVaultV2Migrated();
      const paths = getVaultV2Paths();
      if (!fs.existsSync(paths.indexFile)) {
        res.json({ exists: false, schemaVersion: 2, catalog: [] });
        return;
      }
      const indexData = JSON.parse(fs.readFileSync(paths.indexFile, 'utf8')) as {
        activeConvId?: string | null;
        catalog?: Array<Record<string, unknown>>;
        globalMemory?: unknown;
        settings?: unknown;
        savedAt?: number;
      };
      const catalog = Array.isArray(indexData.catalog) ? indexData.catalog : [];
      const requestedId = typeof req.query.activeId === 'string' && req.query.activeId.trim()
        ? req.query.activeId.trim()
        : (indexData.activeConvId || (catalog[0]?.id as string | undefined) || null);

      let activeConversation: Record<string, unknown> | null = null;
      if (requestedId && requestedId !== '__new__') {
        const chatPath = path.join(paths.chatsDir, `${toSafeVaultFileId(requestedId)}.json`);
        if (fs.existsSync(chatPath)) {
          activeConversation = JSON.parse(fs.readFileSync(chatPath, 'utf8')) as Record<string, unknown>;
        }
      }

      res.json({
        exists: true,
        schemaVersion: 2,
        savedAt: indexData.savedAt ?? Date.now(),
        activeConvId: indexData.activeConvId ?? null,
        globalMemory: indexData.globalMemory ?? null,
        settings: indexData.settings ?? null,
        catalog,
        activeConversation,
      });
    } catch {
      res.status(500).json({ exists: false, error: 'Vault v2 index read failed.' });
    }
  });

  // 2) Einzelnen geschlossenen Chat bei Klick in ~5ms nachladen
  app.get('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const convId = String(req.params.convId || '').trim();
      const chatPath = path.join(paths.chatsDir, `${toSafeVaultFileId(convId)}.json`);
      if (!fs.existsSync(chatPath)) {
        res.status(404).json({ exists: false });
        return;
      }
      const conv = JSON.parse(fs.readFileSync(chatPath, 'utf8')) as Record<string, unknown>;
      res.json({ exists: true, conversation: conv });
    } catch {
      res.status(500).json({ exists: false });
    }
  });

  // 3) NUR EINEN geänderten Chat atomar speichern (+ etwaige neue Medien automatisch auslagern!)
  app.post('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const conv = (req.body?.conversation ?? req.body) as Record<string, unknown> | null;
      const convId = String(req.params.convId || conv?.id || '').trim();
      if (!conv || typeof conv !== 'object' || !convId) {
        res.status(400).json({ ok: false, error: 'Invalid conversation.' });
        return;
      }
      const chatPath = path.join(paths.chatsDir, `${toSafeVaultFileId(convId)}.json`);

      // Eiserner Schutz gegen versehentliches Überschreiben eines langen Chats (leer ODER Teil-Fenster)!
      let effectiveConv: Record<string, unknown> = { ...conv, id: convId };
      const incomingMsgs = Array.isArray(conv.messages) ? (conv.messages as Array<Record<string, unknown>>) : null;
      if (fs.existsSync(chatPath)) {
        const prev = JSON.parse(fs.readFileSync(chatPath, 'utf8')) as Record<string, unknown>;
        const prevMsgs = Array.isArray(prev.messages) ? (prev.messages as Array<Record<string, unknown>>) : [];

        // Fall 1: Komplett leeres Nachrichten-Array (schlafender Chat speichert nur Metadaten)
        if ((!incomingMsgs || incomingMsgs.length === 0) && conv._allowEmptyMessages !== true && prevMsgs.length > 0) {
          const prevMem = prev.memory as { summaryBlocks?: unknown[] } | undefined;
          const incMem = conv.memory as { summaryBlocks?: unknown[] } | undefined;
          const safeMem =
            (prevMem?.summaryBlocks?.length ?? 0) > (incMem?.summaryBlocks?.length ?? 0)
              ? prev.memory
              : (conv.memory ?? prev.memory);
          const mergedMetaOnly = { ...prev, ...conv, messages: prevMsgs, memory: safeMem };
          delete (mergedMetaOnly as Record<string, unknown>)._allowEmptyMessages;
          const bytes = atomicWriteJson(chatPath, mergedMetaOnly);
          updateIndexCatalogEntry(paths, buildCatalogEntryFromConversation(mergedMetaOnly), req.body?.activeConvId);
          res.json({ ok: true, metaOnlyPreservedMessages: prevMsgs.length, sizeBytes: bytes });
          return;
        }

        // Fall 2: Drastischer Nachrichten-Schwund (> 5 Nachrichten weniger ohne explizites _allowMessageTruncation)
        // Rettet automatisch alle älteren Nachrichten UND Gedächtnis-Blöcke von der Festplatte!
        if (
          incomingMsgs &&
          incomingMsgs.length > 0 &&
          prevMsgs.length > incomingMsgs.length + 5 &&
          conv._allowMessageTruncation !== true
        ) {
          const incomingById = new Map<string, Record<string, unknown>>();
          for (const m of incomingMsgs) {
            if (m && typeof m.id === 'string') incomingById.set(m.id, m);
          }
          const seenIds = new Set<string>();
          const mergedMsgs: Array<Record<string, unknown>> = [];
          for (const oldMsg of prevMsgs) {
            const mid = typeof oldMsg?.id === 'string' ? oldMsg.id : '';
            if (mid) {
              seenIds.add(mid);
              // Falls dieselbe Nachricht im Client aktualisiert wurde, neuere Version nehmen
              mergedMsgs.push(incomingById.get(mid) || oldMsg);
            } else {
              mergedMsgs.push(oldMsg);
            }
          }
          for (const newMsg of incomingMsgs) {
            const mid = typeof newMsg?.id === 'string' ? newMsg.id : '';
            if (!mid || !seenIds.has(mid)) {
              if (mid) seenIds.add(mid);
              mergedMsgs.push(newMsg);
            }
          }
          // Saubere 1-basierte msgIndex-Nummerierung wiederherstellen
          let realIdx = 0;
          for (const m of mergedMsgs) {
            if (m && m.type !== 'system_notice') {
              realIdx += 1;
              m.msgIndex = realIdx;
            }
          }
          // Auch Gedächtnis-Blöcke vor Kaskaden-Verlust schützen
          const prevMem = (prev.memory && typeof prev.memory === 'object' ? prev.memory : null) as {
            summaryBlocks?: Array<{ fromMsgIndex?: number; toMsgIndex?: number }>;
            lastCompressedMsgIndex?: number;
            styleAndFacts?: string;
          } | null;
          const incMem = (conv.memory && typeof conv.memory === 'object' ? conv.memory : null) as {
            summaryBlocks?: Array<{ fromMsgIndex?: number; toMsgIndex?: number }>;
            lastCompressedMsgIndex?: number;
            styleAndFacts?: string;
          } | null;
          let healedMemory: unknown = conv.memory ?? prev.memory;
          if (prevMem && Array.isArray(prevMem.summaryBlocks)) {
            const prevBlocks = prevMem.summaryBlocks;
            const incBlocks = Array.isArray(incMem?.summaryBlocks) ? incMem!.summaryBlocks! : [];
            if (prevBlocks.length > incBlocks.length) {
              const maxTo = prevBlocks.reduce((mx, b) => Math.max(mx, Number(b?.toMsgIndex) || 0), 0);
              healedMemory = {
                ...prevMem,
                ...(incMem || {}),
                styleAndFacts:
                  (incMem?.styleAndFacts && incMem.styleAndFacts.length >= (prevMem.styleAndFacts?.length || 0))
                    ? incMem.styleAndFacts
                    : (prevMem.styleAndFacts || incMem?.styleAndFacts || ''),
                summaryBlocks: prevBlocks,
                lastCompressedMsgIndex: maxTo,
              };
            }
          }
          effectiveConv = { ...prev, ...conv, id: convId, messages: mergedMsgs, memory: healedMemory };
          console.warn(`[Vault v2 Guard] 🛡️ Teil-Überschreiben auf ${convId} verhindert: ${prevMsgs.length} + ${incomingMsgs.length} -> ${mergedMsgs.length} Nachrichten bewahrt!`);
        }
      }

      const { cleanedConv, extractedCount } = stripAndStoreConversationMedia(paths, effectiveConv);
      delete cleanedConv._allowMessageTruncation;
      delete cleanedConv._allowEmptyMessages;
      delete cleanedConv._messagesLoaded;
      const sizeBytes = atomicWriteJson(chatPath, cleanedConv);
      const entry = buildCatalogEntryFromConversation(cleanedConv);
      updateIndexCatalogEntry(paths, entry, req.body?.activeConvId);

      res.json({ ok: true, convId, extractedMedia: extractedCount, sizeBytes });
    } catch {
      res.status(500).json({ ok: false, error: 'Single chat save failed.' });
    }
  });

  // 4) Chat löschen (mit Papierkorb-Sicherung in v2/trash/)
  app.delete('/api/local-vault/v2/chat/:convId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const convId = String(req.params.convId || '').trim();
      const safeName = `${toSafeVaultFileId(convId)}.json`;
      const chatPath = path.join(paths.chatsDir, safeName);
      if (fs.existsSync(chatPath)) {
        fs.renameSync(chatPath, path.join(paths.trashDir, `${Date.now()}__${safeName}`));
      }
      removeIndexCatalogEntry(paths, convId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  // 5) Globale Metadaten & Katalog-Reihenfolge/Ordner/Pins speichern (0 Nachrichten nötig)
  app.post('/api/local-vault/v2/meta', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const body = (req.body || {}) as {
        activeConvId?: string | null;
        globalMemory?: unknown;
        settings?: unknown;
        catalogOrder?: string[];
        catalogPatches?: Array<Record<string, unknown>>;
      };
      const current = readOrInitIndex(paths);
      if (body.activeConvId !== undefined) current.activeConvId = body.activeConvId;
      if (body.globalMemory !== undefined) current.globalMemory = body.globalMemory;
      if (body.settings !== undefined) current.settings = body.settings;
      if (Array.isArray(body.catalogPatches)) {
        const map = new Map(current.catalog.map((c) => [String(c.id), c]));
        for (const patch of body.catalogPatches) {
          const pid = typeof patch?.id === 'string' ? patch.id : '';
          if (!pid) continue;
          const prev = map.get(pid) || { id: pid };
          const { messages: _ignore, ...cleanPatch } = patch;
          map.set(pid, { ...prev, ...cleanPatch });
        }
        current.catalog = Array.from(map.values());
      }
      if (Array.isArray(body.catalogOrder) && body.catalogOrder.length > 0) {
        const rank = new Map(body.catalogOrder.map((id, idx) => [id, idx]));
        current.catalog.sort((a, b) => (rank.get(String(a.id)) ?? 999999) - (rank.get(String(b.id)) ?? 999999));
      }
      current.savedAt = Date.now();
      atomicWriteJson(paths.indexFile, current);
      res.json({ ok: true, savedAt: current.savedAt });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  // 6) Medien hochladen (Content-Addressed SHA-256)
  app.post('/api/local-vault/v2/media', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const paths = getVaultV2Paths();
      const { dataBase64, mimeType, fileName } = (req.body || {}) as {
        dataBase64?: string;
        mimeType?: string;
        fileName?: string;
      };
      if (typeof dataBase64 !== 'string' || !dataBase64) {
        res.status(400).json({ ok: false, error: 'dataBase64 required.' });
        return;
      }
      const parsed = parseRawBase64(dataBase64, mimeType || 'application/octet-stream');
      if (!parsed) {
        res.status(400).json({ ok: false, error: 'Invalid base64.' });
        return;
      }
      const stored = storeMediaBuffer(paths, parsed.buf, parsed.mimeType, fileName);
      res.json({ ok: true, ...stored, mimeType: parsed.mimeType });
    } catch {
      res.status(500).json({ ok: false });
    }
  });

  // 7) Medien ausliefern: Nativ als Bild/PDF-Stream (0 JS-RAM!) oder ?format=base64 für KI-Anfragen
  app.get('/api/local-vault/v2/media/:mediaId', (req: Request, res: Response) => {
    const rawId = String(req.params.mediaId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!rawId) { res.status(400).end(); return; }
    const paths = getVaultV2Paths();
    const binPath = path.join(paths.mediaDir, `${rawId}.bin`);
    const metaPath = path.join(paths.mediaDir, `${rawId}.meta.json`);
    if (!fs.existsSync(binPath)) { res.status(404).json({ exists: false }); return; }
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

  // 8) Blitz-Volltextsuche über ALLE (auch schlafende!) Chats auf der SSD
  app.get('/api/local-vault/v2/search', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (!q) { res.json({ ok: true, matchingIds: [], hitsByChat: {} }); return; }
    try {
      const paths = getVaultV2Paths();
      const files = fs.existsSync(paths.chatsDir) ? fs.readdirSync(paths.chatsDir) : [];
      const matchingIds: string[] = [];
      const hitsByChat: Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>> = {};
      for (const f of files) {
        if (!f.endsWith('.json')) continue;
        try {
          const raw = fs.readFileSync(path.join(paths.chatsDir, f), 'utf8');
          if (!raw.toLowerCase().includes(q)) continue;
          const parsed = JSON.parse(raw) as { id?: string; title?: string; messages?: Array<{ id?: string; role?: string; content?: string }> };
          if (!parsed?.id) continue;
          const hitTitle = (parsed.title || '').toLowerCase().includes(q);
          const msgHits: Array<{ msgId: string; msgIndex: number; role: string; snippet: string }> = [];
          if (Array.isArray(parsed.messages)) {
            parsed.messages.forEach((m, idx) => {
              const text = m?.content || '';
              const pos = text.toLowerCase().indexOf(q);
              if (pos !== -1 && msgHits.length < 10) {
                const s = Math.max(0, pos - 24);
                const e = Math.min(text.length, pos + q.length + 48);
                const slice = text.slice(s, e).replace(/\s+/g, ' ').trim();
                msgHits.push({
                  msgId: m.id || ('idx-' + idx),
                  msgIndex: idx,
                  role: m.role || 'user',
                  snippet: (s > 0 ? '…' : '') + slice + (e < text.length ? '…' : ''),
                });
              }
            });
          }
          if (hitTitle || msgHits.length > 0) {
            matchingIds.push(parsed.id);
            if (msgHits.length > 0) hitsByChat[parsed.id] = msgHits;
          }
        } catch {}
      }
      res.json({ ok: true, matchingIds, hitsByChat });
    } catch {
      res.json({ ok: true, matchingIds: [], hitsByChat: {} });
    }
  });
}

interface IndexShape {
  schemaVersion: number;
  savedAt: number;
  activeConvId: string | null;
  globalMemory: unknown;
  settings: unknown;
  catalog: Array<Record<string, unknown>>;
}

function readOrInitIndex(paths: VaultV2Paths): IndexShape {
  if (fs.existsSync(paths.indexFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(paths.indexFile, 'utf8')) as Partial<IndexShape>;
      return {
        schemaVersion: 2,
        savedAt: parsed.savedAt ?? Date.now(),
        activeConvId: typeof parsed.activeConvId === 'string' ? parsed.activeConvId : null,
        globalMemory: parsed.globalMemory ?? null,
        settings: parsed.settings ?? null,
        catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      };
    } catch {}
  }
  return { schemaVersion: 2, savedAt: Date.now(), activeConvId: null, globalMemory: null, settings: null, catalog: [] };
}

function updateIndexCatalogEntry(paths: VaultV2Paths, entry: Record<string, unknown>, activeConvId?: unknown): void {
  const idx = readOrInitIndex(paths);
  const id = String(entry.id || '');
  const pos = idx.catalog.findIndex((c) => String(c.id) === id);
  if (pos >= 0) {
    idx.catalog[pos] = entry;
  } else {
    idx.catalog.unshift(entry);
  }
  if (typeof activeConvId === 'string' || activeConvId === null) {
    idx.activeConvId = activeConvId;
  }
  idx.savedAt = Date.now();
  atomicWriteJson(paths.indexFile, idx);
}

function removeIndexCatalogEntry(paths: VaultV2Paths, convId: string): void {
  const idx = readOrInitIndex(paths);
  idx.catalog = idx.catalog.filter((c) => String(c.id) !== convId);
  idx.savedAt = Date.now();
  atomicWriteJson(paths.indexFile, idx);
}
