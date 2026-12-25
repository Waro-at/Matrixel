import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import type { IMxChatDbAdapter } from '../../src/core/chatDb/IMxChatDbAdapter';
import { MxChatFolderOrganizer } from './MxChatFolderOrganizer';
import { MxChatSqliteStore } from './MxChatSqliteStore';
import { MxLegacyVaultMigrator } from './MxLegacyVaultMigrator';

let activeAdapter: IMxChatDbAdapter | null = null;
let sqliteBackingStore: MxChatSqliteStore | null = null;
let folderOrganizer: MxChatFolderOrganizer | null = null;
let lastBroadcastRev = -1;
let watcherStarted = false;
const sseClients = new Set<Response>();

export function getChatDbAdapter(): IMxChatDbAdapter {
  if (!activeAdapter) {
    const store = new MxChatSqliteStore();
    MxLegacyVaultMigrator.migrateIfNeeded(store);
    sqliteBackingStore = store;
    activeAdapter = store;
    folderOrganizer = new MxChatFolderOrganizer(store);
    lastBroadcastRev = store.getRevision().rev;
    startWalWatcherIfNeeded(store);
  }
  return activeAdapter;
}

export function setCustomChatDbAdapter(custom: IMxChatDbAdapter): void {
  activeAdapter = custom;
}

export function getChatFolderOrganizer(): MxChatFolderOrganizer {
  getChatDbAdapter();
  return folderOrganizer!;
}

export function registerChatDbSseClient(res: Response): void {
  const adapter = getChatDbAdapter();
  sseClients.add(res);
  const cur = adapter.getRevision();
  res.write(`data: ${JSON.stringify({ type: 'hello', ...cur })}\n\n`);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function notifyChatDbChanged(source: 'web' | 'native' = 'web'): void {
  if (!activeAdapter) return;
  const cur = activeAdapter.getRevision();
  if (cur.rev === lastBroadcastRev) return;
  lastBroadcastRev = cur.rev;
  const payload = `data: ${JSON.stringify({ type: 'db_changed', source, ...cur })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function startWalWatcherIfNeeded(store: MxChatSqliteStore): void {
  if (watcherStarted || store.dbPath === ':memory:') return;
  watcherStarted = true;
  const dir = path.dirname(store.dbPath);
  const base = path.basename(store.dbPath);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    fs.watch(dir, (_event, filename) => {
      if (!filename || (!filename.startsWith(base))) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        notifyChatDbChanged('native');
      }, 120);
    });
  } catch {
    // Fallback-Polling alle 2s falls Dateisystem kein inotify liefert
    setInterval(() => notifyChatDbChanged('native'), 2000).unref();
  }
}
