import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ChatMessage } from '../../src/types/chat';
import type { MxChatSqliteStore } from './MxChatSqliteStore';
import { openNativeSqlite } from './nodeSqliteTypes';

export class MxLegacyVaultMigrator {
  public static migrateIfNeeded(
    store: MxChatSqliteStore,
    options?: { vaultV2Dir?: string; legacyCppSqlitePath?: string }
  ): { migratedChats: number; migratedMessages: number; alreadyMigrated: boolean } {
    if (!options?.vaultV2Dir && !options?.legacyCppSqlitePath) {
      store.setKv('legacy_v2_migrated_v1', { done: true, chats: 0, messages: 0 });
      return { migratedChats: 0, migratedMessages: 0, alreadyMigrated: true };
    }
    const marker = store.getKv<{ done?: boolean; chats?: number; messages?: number }>('legacy_v2_migrated_v1');
    if (marker?.done) {
      return { migratedChats: marker.chats ?? 0, migratedMessages: marker.messages ?? 0, alreadyMigrated: true };
    }

    const vaultV2Dir = options?.vaultV2Dir || path.join(os.homedir(), 'Matrixel-Tresor', 'local-vault', 'v2');
    const legacyCppSqlite =
      options?.legacyCppSqlitePath || path.join(os.homedir(), '.local', 'share', 'matrixel', 'native-tresor.sqlite');

    const convMap = new Map<string, Record<string, unknown>>();
    const catalogOrder: string[] = [];

    const indexFile = path.join(vaultV2Dir, 'index.json');
    if (fs.existsSync(indexFile)) {
      try {
        const idxJson = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as {
          activeConvId?: string | null;
          globalMemory?: unknown;
          settings?: unknown;
          catalog?: Array<{ id?: string; category?: string }>;
        };
        if (idxJson.activeConvId !== undefined) store.setKv('active_conv_id', idxJson.activeConvId);
        if (idxJson.globalMemory !== undefined) store.setKv('global_memory', idxJson.globalMemory);
        if (idxJson.settings !== undefined) store.setKv('vault_settings', idxJson.settings);
        if (Array.isArray(idxJson.catalog)) {
          for (const entry of idxJson.catalog) {
            if (entry && typeof entry.id === 'string') catalogOrder.push(entry.id);
          }
        }
      } catch {}
    }

    const chatsDir = path.join(vaultV2Dir, 'chats');
    if (fs.existsSync(chatsDir)) {
      for (const file of fs.readdirSync(chatsDir)) {
        if (!file.endsWith('.json')) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(chatsDir, file), 'utf8')) as Record<string, unknown>;
          if (parsed && typeof parsed.id === 'string') convMap.set(parsed.id, parsed);
        } catch {}
      }
    }

    if (fs.existsSync(legacyCppSqlite) && path.resolve(legacyCppSqlite) !== path.resolve(store.dbPath)) {
      const cppDb = openNativeSqlite(legacyCppSqlite);
      try {
        for (const f of cppDb.prepare('SELECT * FROM chat_folders').all()) {
          store.db
            .prepare(
              `INSERT OR IGNORE INTO chat_folders(name, sort_order, expanded, created_at, default_model_id)
               VALUES (?, ?, ?, ?, ?)`
            )
            .run(
              String(f.name || ''),
              Number(f.sort_order || 0),
              Number(f.expanded ?? 1),
              Number(f.created_at || 0),
              String(f.default_model_id || '')
            );
        }
        for (const s of cppDb.prepare('SELECT * FROM os_settings').all()) {
          store.db.prepare('INSERT OR IGNORE INTO os_settings(key, val) VALUES (?, ?)').run(String(s.key || ''), String(s.val ?? s.value ?? ''));
        }

        const cppConvs = cppDb.prepare('SELECT * FROM conversations').all();
        const cppMsgStmt = cppDb.prepare('SELECT * FROM messages WHERE conv_id = ? ORDER BY created_at ASC');
        for (const cc of cppConvs) {
          const cid = String(cc.id || '');
          if (!cid) continue;
          const cppFolder = String(cc.folder_name ?? cc.category ?? cc.folder ?? '').trim();
          const existing = convMap.get(cid) ?? {
            id: cid,
            title: String(cc.title || 'Chat'),
            modelOverride: String(cc.model_id || ''),
            ...(cc.model_id ? { profileId: String(cc.model_id) } : {}),
            ...(cc.parent_id ? { parentId: String(cc.parent_id) } : {}),
            ...(cppFolder ? { category: cppFolder } : {}),
            pinned: Number(cc.pinned || 0) !== 0,
            archived: Number(cc.archived || 0) !== 0,
            createdAt: Number(cc.created_at || Date.now()),
            updatedAt: Number(cc.updated_at || Date.now()),
            messages: [],
          };
          if (!existing.category && cppFolder) existing.category = cppFolder;
          const msgById = new Map<string, ChatMessage>();
          for (const m of (existing.messages as ChatMessage[]) || []) {
            if (m && m.id) msgById.set(m.id, m);
          }
          for (const cm of cppMsgStmt.all(cid)) {
            const mid = String(cm.id || '');
            if (!mid || msgById.has(mid)) continue;
            msgById.set(mid, {
              id: mid,
              role: String(cm.role) === 'user' ? 'user' : 'assistant',
              content: String(cm.content || ''),
              createdAt: Number(cm.created_at || Date.now()),
              ...(cm.reasoning ? { thinking: String(cm.reasoning) } : {}),
              ...(cm.model_label ? { modelLabel: String(cm.model_label) } : {}),
              ...(Number(cm.duration_ms || 0) > 0 ? { durationMs: Number(cm.duration_ms) } : {}),
              ...(Number(cm.index_nr || 0) > 0 ? { msgIndex: Number(cm.index_nr) } : {}),
            } as ChatMessage);
          }
          existing.messages = Array.from(msgById.values());
          existing.updatedAt = Math.max(Number(existing.updatedAt || 0), Number(cc.updated_at || 0));
          convMap.set(cid, existing);
        }
      } finally {
        cppDb.close();
      }
    }

    let migratedChats = 0;
    let migratedMessages = 0;
    for (const conv of convMap.values()) {
      const saved = store.upsertConversation(conv);
      migratedChats += 1;
      migratedMessages += Array.isArray(saved.messages) ? saved.messages.length : 0;
    }

    if (catalogOrder.length > 0) {
      store.patchCatalogMeta([], catalogOrder);
    }

    store.setKv('legacy_v2_migrated_v1', { done: true, chats: migratedChats, messages: migratedMessages, ts: Date.now() });
    return { migratedChats, migratedMessages, alreadyMigrated: false };
  }
}
