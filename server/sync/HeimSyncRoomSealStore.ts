import type { SqliteDatabaseLike } from '../chatDb/nodeSqliteTypes';

export interface RoomSealInfo {
  ownerId: string;
  state: 'empty' | 'sealed' | 'legacy_encrypted';
  keyId: string;
  sampleCipher: string;
  updatedAtMs: number;
}

export class HeimSyncRoomSealStore {
  public constructor(private readonly db: SqliteDatabaseLike) {}

  public getRoomSeal(
    ownerId: string,
    legacySampleFinder?: (owner: string) => string
  ): RoomSealInfo {
    const cleanOwner = (ownerId || '').trim();
    if (!cleanOwner) {
      return { ownerId: '', state: 'empty', keyId: '', sampleCipher: '', updatedAtMs: 0 };
    }
    const sealRow = this.db
      .prepare('SELECT key_id, canary_cipher, updated_at_ms FROM sync_room_seals WHERE owner_id = ?')
      .get(cleanOwner) as { key_id?: string; canary_cipher?: string; updated_at_ms?: number } | undefined;

    if (sealRow && sealRow.key_id && sealRow.canary_cipher) {
      return {
        ownerId: cleanOwner,
        state: 'sealed',
        keyId: String(sealRow.key_id),
        sampleCipher: String(sealRow.canary_cipher),
        updatedAtMs: Number(sealRow.updated_at_ms ?? 0),
      };
    }

    const blockSample = this.db
      .prepare(
        `SELECT payload_enc AS enc FROM sync_chats
           WHERE owner_id = ? AND deleted_at_ms IS NULL AND payload_enc LIKE 'e2ee:v1:%' LIMIT 1`
      )
      .get(cleanOwner) as { enc?: string } | undefined;
    const msgSample =
      blockSample ||
      (this.db
        .prepare(
          `SELECT payload_enc AS enc FROM sync_message_blocks
             WHERE owner_id = ? AND deleted_at_ms IS NULL AND payload_enc LIKE 'e2ee:v1:%' LIMIT 1`
        )
        .get(cleanOwner) as { enc?: string } | undefined);

    const sample = String(msgSample?.enc || (legacySampleFinder ? legacySampleFinder(cleanOwner) : '') || '');
    if (sample.startsWith('e2ee:v1:')) {
      return {
        ownerId: cleanOwner,
        state: 'legacy_encrypted',
        keyId: '',
        sampleCipher: sample,
        updatedAtMs: 0,
      };
    }

    return { ownerId: cleanOwner, state: 'empty', keyId: '', sampleCipher: '', updatedAtMs: 0 };
  }

  public upsertRoomSeal(params: {
    ownerId: string;
    keyId: string;
    canaryCipher: string;
    forceOverwrite?: boolean;
  }): { ok: boolean; conflict: boolean; existingKeyId: string; keyId: string } {
    const ownerId = (params.ownerId || '').trim();
    const keyId = (params.keyId || '').trim().toUpperCase();
    const canaryCipher = (params.canaryCipher || '').trim();
    if (!ownerId || !keyId.startsWith('#') || !canaryCipher.startsWith('e2ee:v1:')) {
      return { ok: false, conflict: false, existingKeyId: '', keyId: '' };
    }

    const existing = this.db
      .prepare('SELECT key_id FROM sync_room_seals WHERE owner_id = ?')
      .get(ownerId) as { key_id?: string } | undefined;
    const existingKeyId = String(existing?.key_id || '').trim().toUpperCase();
    if (existingKeyId && existingKeyId !== keyId && !params.forceOverwrite) {
      return { ok: false, conflict: true, existingKeyId, keyId };
    }

    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sync_room_seals (owner_id, key_id, canary_cipher, updated_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_id) DO UPDATE SET
           key_id = excluded.key_id,
           canary_cipher = excluded.canary_cipher,
           updated_at_ms = excluded.updated_at_ms`
      )
      .run(ownerId, keyId, canaryCipher, now);

    return { ok: true, conflict: false, existingKeyId: keyId, keyId };
  }
}
