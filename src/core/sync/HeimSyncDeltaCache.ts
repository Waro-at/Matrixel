import { getSupabaseConfigInfo } from '../../supabase';
import { defaultHeimSyncEchtzeitClient } from '../../services/heimSync/HeimSyncEchtzeitClient';
import { isReservedSystemRowId, type HeimSyncConversationRow, type HeimSyncMessageRow } from './HeimSyncCodec';

interface OwnerCacheBucket {
  convCursor: number;
  convsById: Map<string, HeimSyncConversationRow>;
  convTombstones: Map<string, number>;
  msgCursorByConv: Map<string, number>;
  msgsByConv: Map<string, Map<string, HeimSyncMessageRow>>;
  msgTombstonesByConv: Map<string, Map<string, number>>;
}

/**
 * Sparsamer, uhrenunabhängiger server_seq-Delta-Client für den 1-TB-Raspberry-Pi (Heim-WLAN & Tailscale).
 * - Zieht für die Seitenleiste nur Header-Deltas (tables=conversations)
 * - Zieht für geöffnete Chats gezielt Nachrichten-Deltas + echte Server-Tombstones
 * - Fällt automatisch auf null zurück, falls ein älterer Server /api/home-sync/delta noch nicht kennt
 */
export class HeimSyncDeltaCache {
  private readonly buckets = new Map<string, OwnerCacheBucket>();
  private readonly activeOwners = new Set<string>();

  private getOrCreateBucket(ownerId: string): OwnerCacheBucket {
    let b = this.buckets.get(ownerId);
    if (!b) {
      b = {
        convCursor: 0,
        convsById: new Map(),
        convTombstones: new Map(),
        msgCursorByConv: new Map(),
        msgsByConv: new Map(),
        msgTombstonesByConv: new Map(),
      };
      this.buckets.set(ownerId, b);
    }
    return b;
  }

  public resetAll(): void {
    this.buckets.clear();
    this.activeOwners.clear();
  }

  public istAktivFuerOwner(ownerId: string): boolean {
    return this.activeOwners.has(ownerId);
  }

  public wurdeKonversationGeloescht(ownerId: string, convId: string, localUpdatedAt = 0): boolean {
    const b = this.buckets.get(ownerId);
    const deletedAt = b?.convTombstones.get(convId);
    if (!deletedAt) return false;
    return deletedAt >= localUpdatedAt;
  }

  private buildHeaders(anonKey: string): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (anonKey.trim()) {
      h.apikey = anonKey.trim();
      h.Authorization = `Bearer ${anonKey.trim()}`;
    }
    return h;
  }

  public async pullConversationsIncremental(
    ownerId: string
  ): Promise<HeimSyncConversationRow[] | null> {
    const cfg = getSupabaseConfigInfo();
    if (!defaultHeimSyncEchtzeitClient.istLokalerHeimSyncEndpunkt(cfg.url)) return null;

    const baseUrl = cfg.url.replace(/\/+$/, '');
    const bucket = this.getOrCreateBucket(ownerId);
    let safety = 0;

    while (safety < 15) {
      safety++;
      const q = new URLSearchParams({
        owner_id: ownerId,
        since_seq: String(bucket.convCursor),
        tables: 'conversations',
        limit: '2000',
      });
      const res = await fetch(`${baseUrl}/api/home-sync/delta?${q.toString()}`, {
        method: 'GET',
        headers: this.buildHeaders(cfg.anonKey),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Heim-Sync Header-Delta HTTP ${res.status}`);

      const payload = (await res.json()) as {
        fullResyncRequired?: boolean;
        nextSeq?: number;
        hasMore?: boolean;
        conversations?: HeimSyncConversationRow[];
        tombstones?: Array<{ id: string; table: string; deleted_at?: number }>;
      };

      if (payload.fullResyncRequired) {
        bucket.convsById.clear();
        bucket.convTombstones.clear();
      }
      for (const row of payload.conversations ?? []) {
        const cid = String(row.id || '');
        if (isReservedSystemRowId(cid)) continue;
        bucket.convTombstones.delete(cid);
        bucket.convsById.set(cid, row);
      }
      for (const tomb of payload.tombstones ?? []) {
        if (tomb.table === 'conversations' && tomb.id) {
          bucket.convsById.delete(tomb.id);
          bucket.convTombstones.set(tomb.id, Number(tomb.deleted_at || Date.now()));
        }
      }

      const prevCursor = bucket.convCursor;
      bucket.convCursor = Number(payload.nextSeq ?? prevCursor);
      this.activeOwners.add(ownerId);
      if (!payload.hasMore || bucket.convCursor <= prevCursor) break;
    }

    return Array.from(bucket.convsById.values()).sort(
      (a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0)
    );
  }

  public async pullConversationMessagesIncremental(
    ownerId: string,
    convId: string,
    returnFullSnapshot = false
  ): Promise<{ upsertedRows: HeimSyncMessageRow[]; removedIds: string[] } | null> {
    const cfg = getSupabaseConfigInfo();
    if (!defaultHeimSyncEchtzeitClient.istLokalerHeimSyncEndpunkt(cfg.url)) return null;

    const baseUrl = cfg.url.replace(/\/+$/, '');
    const bucket = this.getOrCreateBucket(ownerId);
    const initialSince = bucket.msgCursorByConv.get(convId) ?? 0;
    let convMap = bucket.msgsByConv.get(convId);
    if (!convMap) {
      convMap = new Map();
      bucket.msgsByConv.set(convId, convMap);
    }
    let tombMap = bucket.msgTombstonesByConv.get(convId);
    if (!tombMap) {
      tombMap = new Map();
      bucket.msgTombstonesByConv.set(convId, tombMap);
    }

    const freshlyChangedRows = new Map<string, HeimSyncMessageRow>();
    const freshlyRemovedIds = new Set<string>();
    let cursor = initialSince;
    let safety = 0;

    while (safety < 20) {
      safety++;
      const q = new URLSearchParams({
        owner_id: ownerId,
        conversation_id: convId,
        since_seq: String(cursor),
        tables: 'messages',
        limit: '2500',
      });
      const res = await fetch(`${baseUrl}/api/home-sync/delta?${q.toString()}`, {
        method: 'GET',
        headers: this.buildHeaders(cfg.anonKey),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Heim-Sync Nachrichten-Delta HTTP ${res.status}`);

      const payload = (await res.json()) as {
        fullResyncRequired?: boolean;
        nextSeq?: number;
        hasMore?: boolean;
        messages?: HeimSyncMessageRow[];
        tombstones?: Array<{ id: string; table: string; deleted_at?: number }>;
      };

      if (payload.fullResyncRequired) {
        convMap.clear();
        tombMap.clear();
      }
      for (const mrow of payload.messages ?? []) {
        const mid = String(mrow.id || '');
        if (!mid) continue;
        tombMap.delete(mid);
        convMap.set(mid, mrow);
        freshlyChangedRows.set(mid, mrow);
      }
      for (const tomb of payload.tombstones ?? []) {
        if (tomb.table === 'messages' && tomb.id) {
          convMap.delete(tomb.id);
          tombMap.set(tomb.id, Number(tomb.deleted_at || Date.now()));
          freshlyChangedRows.delete(tomb.id);
          freshlyRemovedIds.add(tomb.id);
        }
      }

      const nextSeq = Number(payload.nextSeq ?? cursor);
      bucket.msgCursorByConv.set(convId, nextSeq);
      this.activeOwners.add(ownerId);
      if (!payload.hasMore || nextSeq <= cursor) break;
      cursor = nextSeq;
    }

    const fullMode = initialSince === 0 || returnFullSnapshot;
    const rowsToReturn = fullMode
      ? Array.from(convMap.values())
      : Array.from(freshlyChangedRows.values());
    const removedToReturn = fullMode
      ? Array.from(tombMap.keys())
      : Array.from(freshlyRemovedIds);

    return { upsertedRows: rowsToReturn, removedIds: removedToReturn };
  }
}

export const defaultHeimSyncDeltaCache = new HeimSyncDeltaCache();
