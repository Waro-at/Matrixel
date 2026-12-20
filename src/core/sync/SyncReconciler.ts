import type { ChatMessage } from '../../types/chat';
export const SYNC_E2EE_LOCKED_PREFIX = '🔒 [E2EE';

export function isSyncLockedPlaceholder(value: unknown): boolean {
  return typeof value === 'string' && value.trimStart().startsWith(SYNC_E2EE_LOCKED_PREFIX);
}

export function ensureSyncMessageIndices(
  messages: ChatMessage[],
  opts?: { preserveBaseOffset?: boolean }
): ChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const firstIdx = messages[0]?.msgIndex;
  const startBase =
    opts?.preserveBaseOffset && typeof firstIdx === 'number' && Number.isFinite(firstIdx) && firstIdx > 1
      ? Math.floor(firstIdx)
      : 1;
  let changed = false;
  const out = messages.map((m, idx) => {
    const expected = startBase + idx;
    if (m.msgIndex === expected) return m;
    changed = true;
    return { ...m, msgIndex: expected };
  });
  return changed ? out : messages;
}

import type { ConvHeader, SyncTombstoneRecord } from './SyncTypes';

/**
 * Zustandslose, deterministische Merge-Maschine nach dem Add-Wins- & Tombstone-Only-Gesetz.
 * - Keine Nachricht verschwindet, nur weil sie auf einem Server oder in einem Raum fehlt.
 * - E2EE-Sperrplatzhalter überschreiben niemals bereits entschlüsselten lokalen Klartext.
 */
export class SyncReconciler {
  public istDurchTombstoneGeloescht(
    itemUpdatedAt: number,
    tombstone: SyncTombstoneRecord | undefined
  ): boolean {
    if (!tombstone) return false;
    return tombstone.deletedAt >= itemUpdatedAt;
  }

  public mergeHeader(
    local: ConvHeader | undefined,
    remote: ConvHeader,
    hasPendingLocalHeaderOutbox: boolean
  ): ConvHeader {
    if (!local) return { ...remote };

    const remoteTitleLocked = isSyncLockedPlaceholder(remote.title);
    const localTitleLocked = isSyncLockedPlaceholder(local.title);
    const preferLocal = hasPendingLocalHeaderOutbox || local.updatedAt >= remote.updatedAt;

    const title =
      remoteTitleLocked && !localTitleLocked
        ? local.title
        : localTitleLocked && !remoteTitleLocked
        ? remote.title
        : preferLocal
        ? local.title
        : remote.title;

    const remotePreviewLocked = isSyncLockedPlaceholder(remote.lastMessagePreview);
    const localPreviewLocked = isSyncLockedPlaceholder(local.lastMessagePreview);
    const lastMessagePreview =
      remotePreviewLocked && !localPreviewLocked
        ? local.lastMessagePreview
        : localPreviewLocked && !remotePreviewLocked
        ? remote.lastMessagePreview
        : preferLocal
        ? local.lastMessagePreview ?? remote.lastMessagePreview
        : remote.lastMessagePreview ?? local.lastMessagePreview;

    const localMem = local.memory;
    const remoteMem = remote.memory;
    const remoteMemLocked = Boolean(
      remote._rawEncryptedMemory !== undefined ||
        (remoteMem &&
          (isSyncLockedPlaceholder(remoteMem.styleAndFacts) ||
            remoteMem.summaryBlocks?.some((b) => isSyncLockedPlaceholder(b.text))))
    );
    const localMemLocked = Boolean(
      localMem &&
        (isSyncLockedPlaceholder(localMem.styleAndFacts) ||
          localMem.summaryBlocks?.some((b) => isSyncLockedPlaceholder(b.text)))
    );

    const memory =
      localMem && remoteMem
        ? remoteMemLocked && !localMemLocked
          ? localMem
          : localMemLocked && !remoteMemLocked
          ? remoteMem
          : (localMem.updatedAt ?? 0) >= (remoteMem.updatedAt ?? 0)
          ? localMem
          : remoteMem
        : remoteMemLocked && localMem && !localMemLocked
        ? localMem
        : remoteMem ?? localMem;

    const base = preferLocal ? local : remote;
    const fallback = preferLocal ? remote : local;

    return {
      ...fallback,
      ...base,
      id: local.id,
      roomScope: local.roomScope !== 'local-only' ? local.roomScope : remote.roomScope,
      syncOwnerUid: remote.syncOwnerUid ?? local.syncOwnerUid,
      title,
      lastMessagePreview,
      memory,
      updatedAt: Math.max(local.updatedAt, remote.updatedAt),
      messageCount: Math.max(local.messageCount, remote.messageCount),
      hasImages: Boolean(local.hasImages || remote.hasImages),
      hasDocuments: Boolean(local.hasDocuments || remote.hasDocuments),
    };
  }

  public mergeMessages(
    localMessages: ChatMessage[],
    incomingMessages: ChatMessage[],
    messageTombstones: Map<string, SyncTombstoneRecord>,
    preserveBaseOffset = false
  ): ChatMessage[] {
    const byId = new Map<string, ChatMessage>();

    for (const lm of localMessages) {
      if (!lm?.id) continue;
      const tomb = messageTombstones.get(lm.id);
      const ts = lm.createdAt ?? 0;
      if (this.istDurchTombstoneGeloescht(ts, tomb)) continue;
      byId.set(lm.id, lm);
    }

    for (const rm of incomingMessages) {
      if (!rm?.id) continue;
      const tomb = messageTombstones.get(rm.id);
      const ts = rm.createdAt ?? 0;
      if (this.istDurchTombstoneGeloescht(ts, tomb)) {
        byId.delete(rm.id);
        continue;
      }

      const existing = byId.get(rm.id);
      if (!existing) {
        byId.set(rm.id, rm);
        continue;
      }

      const remoteLocked = isSyncLockedPlaceholder(rm.content);
      const localLocked = isSyncLockedPlaceholder(existing.content);
      if (remoteLocked && !localLocked) {
        byId.set(rm.id, {
          ...existing,
          ...(rm._rawEncryptedContent ? { _rawEncryptedContent: rm._rawEncryptedContent } : {}),
        });
        continue;
      }
      if (localLocked && !remoteLocked) {
        byId.set(rm.id, rm);
        continue;
      }

      const localAtts = Array.isArray(existing.attachments) ? existing.attachments : [];
      const remoteAtts = Array.isArray(rm.attachments) ? rm.attachments : [];
      const mergedAtts =
        remoteAtts.length > 0
          ? remoteAtts.map((ra) => {
              const la = localAtts.find((a) => a.id === ra.id);
              if (!la) return ra;
              const keepLocalData =
                (la.dataBase64?.length ?? 0) > (ra.dataBase64?.length ?? 0) ||
                Boolean((la as { mediaVaultId?: string }).mediaVaultId && !(ra as { mediaVaultId?: string }).mediaVaultId);
              return keepLocalData ? { ...ra, ...la } : ra;
            })
          : localAtts.length > 0
          ? localAtts
          : undefined;

      byId.set(rm.id, {
        ...existing,
        ...rm,
        ...(mergedAtts ? { attachments: mergedAtts } : {}),
      });
    }

    const sorted = Array.from(byId.values()).sort((a, b) => {
      const tDiff = (a.createdAt || 0) - (b.createdAt || 0);
      if (tDiff !== 0) return tDiff;
      if (
        typeof a.msgIndex === 'number' &&
        typeof b.msgIndex === 'number' &&
        a.msgIndex !== b.msgIndex
      ) {
        return a.msgIndex - b.msgIndex;
      }
      if (a.role !== b.role) {
        return a.role === 'user' ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

    return ensureSyncMessageIndices(sorted, { preserveBaseOffset });
  }
}

export const defaultSyncReconciler = new SyncReconciler();
