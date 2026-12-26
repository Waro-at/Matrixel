import type {
  BlockSyncChatWire,
  BlockSyncMessageBlockWire,
} from '../../core/sync/HeimBlockSyncCodec';
import type { BlockSyncV2DeltaResponse } from './MxBlockSyncV2Transport';

export interface OwnerRamMirror {
  cursorSeq: number;
  initialized: boolean;
  catalogLoaded: boolean;
  inFlight: Promise<void> | null;
  chatWires: Map<string, BlockSyncChatWire>;
  blocksByChat: Map<string, Map<string, BlockSyncMessageBlockWire>>;
  hydratedChats: Set<string>;
  hydratingChats: Map<string, Promise<void>>;
  chatOwnerById: Map<string, string>;
  companionCursors: Map<string, number>;
}

export class MxBlockSyncV2MirrorStore {
  private readonly mirrors = new Map<string, OwnerRamMirror>();

  public keys(): IterableIterator<string> {
    return this.mirrors.keys();
  }

  public peek(uid: string): OwnerRamMirror | undefined {
    return this.mirrors.get(uid);
  }

  public get(uid: string): OwnerRamMirror {
    let m = this.mirrors.get(uid);
    if (!m) {
      m = {
        cursorSeq: 0,
        initialized: false,
        catalogLoaded: false,
        inFlight: null,
        chatWires: new Map(),
        blocksByChat: new Map(),
        hydratedChats: new Set(),
        hydratingChats: new Map(),
        chatOwnerById: new Map(),
        companionCursors: new Map(),
      };
      this.mirrors.set(uid, m);
    }
    return m;
  }

  public wasChatDeletedOnServer(uid: string, safeConvId: string, localUpdatedAt: number): boolean {
    const wire = this.mirrors.get(uid)?.chatWires.get(safeConvId);
    if (!wire || wire.deletedAtMs === null || wire.deletedAtMs === undefined) return false;
    return wire.deletedAtMs >= localUpdatedAt;
  }

  public applyDelta(
    mirror: OwnerRamMirror,
    delta: BlockSyncV2DeltaResponse,
    touchedChats: Set<string>,
    options?: {
      sourceOwner?: string;
      advancePrimaryCursor?: boolean;
      acceptAllChatBlocks?: boolean;
    }
  ): void {
    const ownerTag = options?.sourceOwner || delta.ownerId;
    for (const cw of delta.chats || []) {
      mirror.chatWires.set(cw.id, cw);
      if (ownerTag) mirror.chatOwnerById.set(cw.id, ownerTag);
      touchedChats.add(cw.id);
    }
    for (const bw of delta.messageBlocks || []) {
      if (
        !options?.acceptAllChatBlocks &&
        !mirror.hydratedChats.has(bw.chatId) &&
        bw.chatId !== '__mx_notes_todo_board_v2__'
      ) {
        continue;
      }
      let bucket = mirror.blocksByChat.get(bw.chatId);
      if (!bucket) {
        bucket = new Map();
        mirror.blocksByChat.set(bw.chatId, bucket);
      }
      bucket.set(bw.id, bw);
      if (ownerTag) mirror.chatOwnerById.set(bw.chatId, ownerTag);
      touchedChats.add(bw.chatId);
    }
    if (options?.advancePrimaryCursor !== false) {
      if (typeof delta.nextSeq === 'number' && delta.nextSeq > mirror.cursorSeq) {
        mirror.cursorSeq = delta.nextSeq;
      }
    }
    mirror.initialized = true;
  }
}
