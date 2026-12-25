import type { Conversation } from '../../types';

const FALLBACK_HEIM_RAUM = 'matrixel-privat';
const OS_USERS_STORAGE_KEY = 'mx.os.benutzer.v1';

export class SyncRaumWaechter {
  public stelleGemeinsamEinmaligSicher(): boolean {
    return false;
  }

  public leseBasisHeimRaum(): string {
    return FALLBACK_HEIM_RAUM;
  }

  public entferneBenutzerSuffix(raumId: string): string {
    const idx = raumId.indexOf('--');
    return idx >= 4 ? raumId.slice(0, idx) : raumId;
  }

  public leseOsRaumKontext(): { aktiverBenutzerId: string; aktiverRaumModus: 'gemeinsam' | 'mein-raum' } {
    if (typeof window === 'undefined') {
      return { aktiverBenutzerId: 'walter', aktiverRaumModus: 'mein-raum' };
    }
    try {
      const raw = window.localStorage.getItem(OS_USERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { aktiverBenutzerId?: unknown };
        return {
          aktiverBenutzerId:
            typeof parsed.aktiverBenutzerId === 'string' && parsed.aktiverBenutzerId.trim()
              ? parsed.aktiverBenutzerId.trim()
              : 'walter',
          aktiverRaumModus: 'mein-raum',
        };
      }
    } catch {}
    return { aktiverBenutzerId: 'walter', aktiverRaumModus: 'mein-raum' };
  }

  public berechneEffektivenHeimRaum(
    _basisRaumEingabe?: string,
    _expliziterModus?: 'gemeinsam' | 'mein-raum',
    _expliziterUser?: string
  ): string {
    return FALLBACK_HEIM_RAUM;
  }

  public darfInZielRaumHochladen(conv: Conversation, zielUid: string): boolean {
    if (!conv.syncOwnerUid) return true;
    return conv.syncOwnerUid === zielUid;
  }
}

export const defaultSyncRaumWaechter = new SyncRaumWaechter();
