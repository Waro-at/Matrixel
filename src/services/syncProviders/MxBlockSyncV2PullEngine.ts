import type { MxBlockSyncV2MirrorStore, OwnerRamMirror } from './MxBlockSyncV2MirrorStore';
import type { MxBlockSyncV2Transport } from './MxBlockSyncV2Transport';

const BOARD_SPECIAL_CHAT_ID = '__mx_notes_todo_board_v2__';

export class MxBlockSyncV2PullEngine {
  public constructor(
    private readonly transport: MxBlockSyncV2Transport,
    private readonly mirrorStore: MxBlockSyncV2MirrorStore
  ) {}

  public resolveCompanionRooms(primaryUid: string): string[] {
    if (primaryUid === 'room:matrixel-privat') {
      return ['room:waro-heimat'];
    }
    return [];
  }

  public resolveWriteOwner(primaryUid: string, conversationId: string): string {
    return this.mirrorStore.get(primaryUid).chatOwnerById.get(conversationId) || primaryUid;
  }

  private async pullCatalogForRoom(
    mirror: OwnerRamMirror,
    roomUid: string,
    isPrimary: boolean,
    touchedChats: Set<string>
  ): Promise<void> {
    let cursor = 0;
    let maxHeadSeq = 0;
    let guard = 0;
    while (guard < 20) {
      guard += 1;
      const delta = await this.transport.pullDelta(roomUid, cursor, 600, {
        types: 'chats',
        timeoutMs: 12000,
      });
      if (typeof delta.currentSeq === 'number' && delta.currentSeq > maxHeadSeq) {
        maxHeadSeq = delta.currentSeq;
      }
      this.mirrorStore.applyDelta(mirror, delta, touchedChats, {
        sourceOwner: roomUid,
        advancePrimaryCursor: false,
      });
      cursor = Math.max(cursor, delta.nextSeq);
      if (!delta.hasMore) break;
    }
    const head = Math.max(cursor, maxHeadSeq);
    if (isPrimary) {
      mirror.cursorSeq = head;
      mirror.catalogLoaded = true;
    } else {
      mirror.companionCursors.set(roomUid, head);
    }
  }

  public async pullIncremental(uid: string): Promise<Set<string>> {
    const mirror = this.mirrorStore.get(uid);
    if (mirror.inFlight) {
      await mirror.inFlight;
      return new Set();
    }
    const touchedChats = new Set<string>();
    const job = (async () => {
      const companions = this.resolveCompanionRooms(uid);
      if (!mirror.catalogLoaded) {
        await this.pullCatalogForRoom(mirror, uid, true, touchedChats);
        for (const compRoom of companions) {
          try {
            await this.pullCatalogForRoom(mirror, compRoom, false, touchedChats);
          } catch {
            // Optionaler Begleitraum darf Primär-Raum nie blockieren
          }
        }
        if (mirror.chatWires.has(BOARD_SPECIAL_CHAT_ID)) {
          await this.hydrateSingleChatBlocks(mirror, uid, BOARD_SPECIAL_CHAT_ID, touchedChats);
        }
        return;
      }

      let guard = 0;
      while (guard < 12) {
        guard += 1;
        const delta = await this.transport.pullDelta(uid, mirror.cursorSeq, 500, { timeoutMs: 10000 });
        this.mirrorStore.applyDelta(mirror, delta, touchedChats, { sourceOwner: uid });
        if (!delta.hasMore) break;
      }

      for (const compRoom of companions) {
        try {
          const cSeq = mirror.companionCursors.get(compRoom) ?? 0;
          const cDelta = await this.transport.pullDelta(compRoom, cSeq, 400, { timeoutMs: 8000 });
          this.mirrorStore.applyDelta(mirror, cDelta, touchedChats, {
            sourceOwner: compRoom,
            advancePrimaryCursor: false,
          });
          if (cDelta.nextSeq > cSeq) mirror.companionCursors.set(compRoom, cDelta.nextSeq);
        } catch {
          // Optionaler Begleitraum
        }
      }
    })();

    mirror.inFlight = job;
    try {
      await job;
    } finally {
      mirror.inFlight = null;
    }
    return touchedChats;
  }

  private async hydrateSingleChatBlocks(
    mirror: OwnerRamMirror,
    primaryUid: string,
    conversationId: string,
    touchedChats?: Set<string>
  ): Promise<void> {
    const targetOwner = mirror.chatOwnerById.get(conversationId) || primaryUid;
    let cursor = 0;
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const delta = await this.transport.pullDelta(targetOwner, cursor, 600, {
        chatId: conversationId,
        types: 'blocks',
        timeoutMs: 15000,
      });
      this.mirrorStore.applyDelta(mirror, delta, touchedChats ?? new Set(), {
        sourceOwner: targetOwner,
        advancePrimaryCursor: false,
        acceptAllChatBlocks: true,
      });
      cursor = Math.max(cursor, delta.nextSeq);
      if (!delta.hasMore) {
        mirror.hydratedChats.add(conversationId);
        break;
      }
    }
  }

  public async ensureChatHydrated(uid: string, conversationId: string): Promise<void> {
    if (!conversationId) return;
    const mirror = this.mirrorStore.get(uid);
    if (mirror.hydratedChats.has(conversationId)) return;
    const activeJob = mirror.hydratingChats.get(conversationId);
    if (activeJob) {
      await activeJob;
      return;
    }
    const job = this.hydrateSingleChatBlocks(mirror, uid, conversationId).finally(() => {
      mirror.hydratingChats.delete(conversationId);
    });
    mirror.hydratingChats.set(conversationId, job);
    await job;
  }
}
