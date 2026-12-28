import crypto from 'node:crypto';
import { SyncKeyRing } from '../../src/core/sync/SyncKeyRing';
import { loadMxCoreAddon } from '../sync/MxCoreAddonLoader';
import type { SqliteDatabaseLike } from './nodeSqliteTypes';

export interface HubProbeInfo {
  baseUrl: string;
  schemaVersion: number;
  users: Array<{ userId: string; lastSeq: number; recordCount: number; keyId: string }>;
}

export interface SyncV3UserRunParams {
  dbPath: string;
  db: SqliteDatabaseLike;
  hub: HubProbeInfo;
  headers: Record<string, string>;
  userId: string;
  passphrase: string;
  keyCandidates: string[];
  maxPushRounds?: number;
}

export interface SyncV3SpaceRunResult {
  ok: boolean;
  pushedRecords: number;
  pulledRecords: number;
  sealError?: string;
}

function computeKeyCheckId(passphrase: string): string {
  const clean = passphrase.trim();
  if (!clean) return '';
  const hex = crypto
    .createHash('sha256')
    .update(`matrixel-e2ee-check-v1:${clean}`, 'utf8')
    .digest('hex')
    .slice(0, 4)
    .toUpperCase();
  return `#${hex}`;
}

export class MxCoreSyncV3Runner {
  public static countOutboxForUser(db: SqliteDatabaseLike | null | undefined, userId?: string): number {
    if (!db) return 0;
    try {
      const uid = (userId || '').trim();
      if (uid) {
        const row = db
          .prepare('SELECT COUNT(*) AS cnt FROM sync_outbox_v3 WHERE owner_user_id = ?')
          .get(uid) as { cnt?: number } | undefined;
        return Number(row?.cnt ?? 0);
      }
      const row = db
        .prepare('SELECT COUNT(*) AS cnt FROM sync_outbox_v3')
        .get() as { cnt?: number } | undefined;
      return Number(row?.cnt ?? 0);
    } catch {
      return 0;
    }
  }

  public static async probeV3HubInfo(candidates: string[]): Promise<HubProbeInfo | null> {
    for (const raw of candidates) {
      const base = raw.trim().replace(/\/+$/, '');
      if (!base) continue;
      try {
        const res = await fetch(`${base}/api/home-sync/v3/status`, {
          method: 'GET',
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          ok?: boolean;
          schemaVersion?: number;
          protocolVersion?: number;
          users?: Array<{ userId: string; lastSeq: number; recordCount: number; keyId: string }>;
        };
        if (!data.ok) continue;
        return {
          baseUrl: base,
          schemaVersion: Number(data.schemaVersion ?? data.protocolVersion ?? 3),
          users: Array.isArray(data.users) ? data.users : [],
        };
      } catch {
        // Fallback-URL probieren
      }
    }
    return null;
  }

  public static async probeV3Hub(candidates: string[]): Promise<string> {
    const info = await this.probeV3HubInfo(candidates);
    return info?.baseUrl ?? '';
  }

  public static async syncUser(params: SyncV3UserRunParams): Promise<SyncV3SpaceRunResult> {
    const addon = loadMxCoreAddon();
    if (!addon || !params.dbPath || params.dbPath === ':memory:') {
      return { ok: false, pushedRecords: 0, pulledRecords: 0, sealError: 'mx_core.node nicht geladen' };
    }

    if (params.hub.schemaVersion < 4) {
      return {
        ok: false,
        pushedRecords: 0,
        pulledRecords: 0,
        sealError: `1-TB-Pi läuft noch auf Sync-Schema v${params.hub.schemaVersion} (lokal: v4). Bitte Pi-Server aktualisieren.`,
      };
    }

    const userId = params.userId.trim();
    const pass = params.passphrase.trim();
    if (!userId || !pass) {
      return { ok: true, pushedRecords: 0, pulledRecords: 0 };
    }

    // 0. Benutzerprofil am Hub registrieren/aktualisieren (wie MxCoreNativeSyncClient.cpp)
    try {
      const uRow = params.db
        .prepare(
          'SELECT handle, display_name, avatar_emoji, public_key_b64, updated_at_ms FROM users WHERE user_id = ? LIMIT 1'
        )
        .get(userId) as
        | {
            handle?: string;
            display_name?: string;
            avatar_emoji?: string;
            public_key_b64?: string;
            updated_at_ms?: number;
          }
        | undefined;
      if (uRow && uRow.display_name) {
        await fetch(`${params.hub.baseUrl}/api/home-sync/v3/users/upsert`, {
          method: 'POST',
          headers: params.headers,
          body: JSON.stringify({
            userId,
            handle: uRow.handle || userId,
            displayName: uRow.display_name,
            avatarEmoji: uRow.avatar_emoji || '👤',
            publicKeyB64: uRow.public_key_b64 || '',
            updatedAtMs: Number(uRow.updated_at_ms ?? Date.now()),
          }),
          signal: AbortSignal.timeout(6000),
        }).catch(() => {});
      }
    } catch {
      // Optionales Profil-Update
    }

    // 1. Benutzersiegel am Hub prüfen / anlegen
    const localKeyId = computeKeyCheckId(pass);
    const sealRes = await fetch(
      `${params.hub.baseUrl}/api/home-sync/v3/seals?user_ids=${encodeURIComponent(userId)}`,
      { method: 'GET', headers: params.headers, signal: AbortSignal.timeout(8000) }
    );
    if (sealRes.ok) {
      const sealData = (await sealRes.json()) as {
        seals?: Record<string, { sealed?: boolean; keyId?: string; canaryCipher?: string }>;
      };
      const entry = sealData.seals?.[userId];
      const remoteCanary = entry?.canaryCipher || '';
      const remoteKeyId = entry?.keyId || '';
      if (remoteCanary && !(await SyncKeyRing.canDecryptSample(remoteCanary, pass))) {
        return {
          ok: false,
          pushedRecords: 0,
          pulledRecords: 0,
          sealError: `Benutzer ${userId}: Lokaler Schlüssel ${localKeyId} passt nicht zu Pi ${remoteKeyId || '(verschlüsselt)'}`,
        };
      }
      if (!remoteKeyId) {
        const canary = await SyncKeyRing.createSealCanary(userId, localKeyId, pass);
        await fetch(`${params.hub.baseUrl}/api/home-sync/v3/seals`, {
          method: 'POST',
          headers: params.headers,
          body: JSON.stringify({
            userId,
            keyId: localKeyId,
            canaryCipher: canary,
          }),
          signal: AbortSignal.timeout(8000),
        });
      }
    }

    // Falls der Hub für diesen Benutzer noch komplett leer ist (lastSeq === 0), einmalig Voll-Snapshot einreihen
    const hubUserMeta = params.hub.users.find((u) => u.userId === userId);
    if ((!hubUserMeta || hubUserMeta.lastSeq === 0) && this.countOutboxForUser(params.db, userId) === 0) {
      addon.clientEnqueueUser(params.dbPath, userId);
    }

    // 2. Push-Schleife (dep_level ASC, outbox_seq ASC)
    let totalPushed = 0;
    const maxRounds = params.maxPushRounds ?? 80;
    for (let round = 0; round < maxRounds; round++) {
      const batchStr = addon.clientBuildPush(params.dbPath, userId, pass, 400);
      const batch = JSON.parse(batchStr) as {
        ok?: boolean;
        maxOutboxSeq?: number;
        records?: unknown[];
      };
      const cnt = Array.isArray(batch.records) ? batch.records.length : 0;
      if (!batch.ok || cnt === 0) break;

      const pushRes = await fetch(`${params.hub.baseUrl}/api/home-sync/v3/push`, {
        method: 'POST',
        headers: params.headers,
        body: batchStr,
        signal: AbortSignal.timeout(20_000),
      });
      if (!pushRes.ok) {
        throw new Error(`Sync-v3 Push HTTP ${pushRes.status}`);
      }
      const pushAck = (await pushRes.json()) as { ok?: boolean; message?: string };
      if (!pushAck.ok) {
        throw new Error(pushAck.message || 'Hub hat Push-Paket abgelehnt.');
      }
      addon.clientAckPush(params.dbPath, userId, Number(batch.maxOutboxSeq ?? 0) || batchStr);
      totalPushed += cnt;
      if (this.countOutboxForUser(params.db, userId) === 0) break;
    }

    // 3. Konsistenter Schnappschuss-Pull (dep_level ASC, server_seq ASC)
    const winRaw = JSON.parse(addon.clientPullWindow(params.dbPath, userId)) as {
      sinceSeq?: number;
      targetSeq?: number;
      offsetPos?: number;
    };
    const sinceSeq = Math.max(0, Number(winRaw.sinceSeq ?? 0));
    let targetSeq = Math.max(0, Number(winRaw.targetSeq ?? 0));
    let offset = Math.max(0, Number(winRaw.offsetPos ?? 0));
    const pageSize = 500;
    const keysJson = JSON.stringify(
      params.keyCandidates.length > 0 ? params.keyCandidates : [pass]
    );

    let totalPulled = 0;
    for (let page = 0; page < 500; page++) {
      const pullUrl =
        `${params.hub.baseUrl}/api/home-sync/v3/pull?user_id=${encodeURIComponent(userId)}` +
        `&since_seq=${sinceSeq}&target_seq=${targetSeq}&offset=${offset}&limit=${pageSize}`;
      const pullRes = await fetch(pullUrl, {
        method: 'GET',
        headers: params.headers,
        signal: AbortSignal.timeout(20_000),
      });
      if (!pullRes.ok) {
        throw new Error(`Sync-v3 Pull HTTP ${pullRes.status}`);
      }
      const pageStr = await pullRes.text();
      const pageMeta = JSON.parse(pageStr) as {
        ok?: boolean;
        targetSeq?: number;
        headSeq?: number;
        hasMore?: boolean;
        nextOffset?: number;
      };
      if (!pageMeta.ok) break;
      targetSeq = Number(pageMeta.targetSeq ?? pageMeta.headSeq ?? targetSeq);

      const applyStr = addon.clientApplyPull(params.dbPath, userId, pageStr, keysJson);
      const applyRes = JSON.parse(applyStr) as {
        ok?: boolean;
        applied?: number;
        windowCompleted?: boolean;
        error?: string;
      };
      if (!applyRes.ok) {
        throw new Error(applyRes.error || 'Sync-v3 Pull Apply fehlgeschlagen');
      }
      totalPulled += Number(applyRes.applied ?? 0);

      if (!pageMeta.hasMore || applyRes.windowCompleted) break;
      offset = Number(pageMeta.nextOffset ?? offset + pageSize);
    }

    return { ok: true, pushedRecords: totalPushed, pulledRecords: totalPulled };
  }
}
