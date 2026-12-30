import fs from 'node:fs';
import type { Response } from 'express';
import type { IMxChatDbAdapter } from '../../src/core/chatDb/IMxChatDbAdapter';
import { MxLinuxUserContext, type MxVaultScope } from '../../src/core/chatDb/MxLinuxUserContext';
import { MxChatFolderOrganizer } from './MxChatFolderOrganizer';
import type { MxChatSqliteStore } from './MxChatSqliteStore';
import type { MxChatTimeHealer } from './MxChatTimeHealer';
import { MxScopedChatDbRouter } from './MxScopedChatDbRouter';

let routerInstance: MxScopedChatDbRouter | null = null;
let personalOrganizer: MxChatFolderOrganizer | null = null;
let lastBroadcastRev = -1;
const sseClients = new Set<Response>();

function broadcastIfChanged(): void {
  if (!routerInstance || sseClients.size === 0) return;
  const cur = routerInstance.getRevision();
  if (cur.rev !== lastBroadcastRev) {
    lastBroadcastRev = cur.rev;
    const payload = `data: ${JSON.stringify({ type: 'db_changed', ...cur })}

`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  }
}

export function getScopedChatRouter(): MxScopedChatDbRouter {
  if (!routerInstance) {
    routerInstance = new MxScopedChatDbRouter();
    lastBroadcastRev = routerInstance.getRevision().rev;
    const ctx = MxLinuxUserContext.resolve();
    try {
      const w = fs.watch(ctx.xdgDataDir, (_evt, fileName) => {
        if (fileName && fileName.startsWith('matrixel-chats-web.sqlite')) {
          setTimeout(broadcastIfChanged, 40);
        }
      });
      w.unref();
    } catch {}
  }
  return routerInstance;
}

export function getChatSqliteStore(scope: MxVaultScope = 'personal'): MxChatSqliteStore {
  return getScopedChatRouter().storeForScope(scope);
}

export function getChatTimeHealer(_scope: MxVaultScope = 'personal'): MxChatTimeHealer {
  return getScopedChatRouter().personalHealer;
}

export function getChatDbAdapter(): IMxChatDbAdapter {
  return getScopedChatRouter();
}

export function getChatFolderOrganizer(_scope: MxVaultScope = 'personal'): MxChatFolderOrganizer {
  const r = getScopedChatRouter();
  if (!personalOrganizer) personalOrganizer = new MxChatFolderOrganizer(r.personalStore);
  return personalOrganizer;
}

export function notifyLocalDbMutation(): void {
  broadcastIfChanged();
}

export function registerVaultSseClient(res: Response): void {
  sseClients.add(res);
  res.on('close', () => sseClients.delete(res));
}
