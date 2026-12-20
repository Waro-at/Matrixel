import type { ConvHeader, SyncRoomScope, SyncTombstoneRecord } from './SyncTypes';

export interface ActiveRoomContext {
  basisRaum: string;
  aktiverBenutzerId: string;
  aktiverModus: 'gemeinsam' | 'mein-raum' | 'lokal';
}

/**
 * Verwaltet die eindeutige Zuordnung zwischen logischem Raum (shared / personal:<user> / local-only)
 * und der physischen Server-owner_id (z. B. "room:waro-heimat" vs. "room:waro-heimat--walter").
 */
export class SyncRoomPolicy {
  public normiereBasisRaum(rawBasis: string, fallback = 'waro-heimat'): string {
    const clean = (rawBasis || '').trim().replace(/^room:/i, '');
    const sepIdx = clean.indexOf('--');
    const basis = sepIdx >= 3 ? clean.slice(0, sepIdx) : clean;
    return basis.length >= 3 ? basis : fallback;
  }

  public berechneOwnerUid(scope: SyncRoomScope, basisRaumRaw: string): string | undefined {
    if (scope === 'local-only') return undefined;
    const basis = this.normiereBasisRaum(basisRaumRaw);
    if (scope === 'shared') {
      return `room:${basis}`;
    }
    const userId = scope.slice('personal:'.length).trim().toLowerCase();
    return userId ? `room:${basis}--${userId}` : `room:${basis}`;
  }

  public leiteScopeAusOwnerUidAb(
    ownerUid: string | undefined | null,
    fallbackModus: 'gemeinsam' | 'mein-raum' | 'lokal' = 'gemeinsam',
    aktiverBenutzerId = 'walter'
  ): SyncRoomScope {
    if (!ownerUid || !ownerUid.trim()) {
      if (fallbackModus === 'lokal') return 'local-only';
      if (fallbackModus === 'mein-raum' && aktiverBenutzerId.trim()) {
        return `personal:${aktiverBenutzerId.trim().toLowerCase()}`;
      }
      return 'shared';
    }
    const clean = ownerUid.trim().replace(/^room:/i, '');
    const idx = clean.indexOf('--');
    if (idx >= 3) {
      const userPart = clean.slice(idx + 2).trim().toLowerCase();
      if (userPart) return `personal:${userPart}`;
    }
    return 'shared';
  }

  public aktiverScopeFuerNeuenChat(ctx: ActiveRoomContext): {
    roomScope: SyncRoomScope;
    syncOwnerUid?: string;
  } {
    if (ctx.aktiverModus === 'lokal') {
      return { roomScope: 'local-only', syncOwnerUid: undefined };
    }
    const roomScope: SyncRoomScope =
      ctx.aktiverModus === 'mein-raum' && ctx.aktiverBenutzerId.trim()
        ? `personal:${ctx.aktiverBenutzerId.trim().toLowerCase()}`
        : 'shared';
    return {
      roomScope,
      syncOwnerUid: this.berechneOwnerUid(roomScope, ctx.basisRaum),
    };
  }

  public istSichtbarFuerBenutzer(header: ConvHeader, aktiverBenutzerId: string): boolean {
    if (header.roomScope === 'shared' || header.roomScope === 'local-only') {
      return true;
    }
    const expected = `personal:${(aktiverBenutzerId || '').trim().toLowerCase()}`;
    return header.roomScope === expected;
  }

  public darfInOwnerRaumSynchronisieren(
    header: ConvHeader,
    zielOwnerUid: string,
    basisRaumRaw: string
  ): boolean {
    if (header.roomScope === 'local-only') return false;
    const erwarteteUid =
      header.syncOwnerUid || this.berechneOwnerUid(header.roomScope, basisRaumRaw);
    return erwarteteUid === zielOwnerUid;
  }

  public planeExplizitenRaumUmzug(
    header: ConvHeader,
    zielScope: SyncRoomScope,
    basisRaumRaw: string,
    nowMs = Date.now()
  ): {
    aktualisierterHeader: ConvHeader;
    alterRaumTombstone: SyncTombstoneRecord | null;
  } {
    const alterOwner =
      header.syncOwnerUid || this.berechneOwnerUid(header.roomScope, basisRaumRaw);
    const neuerOwner = this.berechneOwnerUid(zielScope, basisRaumRaw);

    const alterRaumTombstone: SyncTombstoneRecord | null =
      alterOwner && alterOwner !== neuerOwner
        ? {
            id: header.id,
            ownerId: alterOwner,
            table: 'conversations',
            deletedAt: nowMs,
          }
        : null;

    return {
      aktualisierterHeader: {
        ...header,
        roomScope: zielScope,
        syncOwnerUid: neuerOwner,
        updatedAt: Math.max(nowMs, header.updatedAt + 1),
      },
      alterRaumTombstone,
    };
  }
}

export const defaultSyncRoomPolicy = new SyncRoomPolicy();
