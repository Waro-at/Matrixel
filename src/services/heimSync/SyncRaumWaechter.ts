import type { Conversation } from '../../types/chat';

const OS_USERS_STORAGE_KEY = 'matrixel.os.users.v1';
const NETZWERK_STORAGE_KEY = 'matrixel.settings.netzwerk.v1';
const FALLBACK_HEIM_RAUM = 'waro-heimat';
const GEMEINSAM_MIGRATION_FLAG = 'matrixel.sync.gemeinsam_unified_v2231';

export class SyncRaumWaechter {
  public stelleGemeinsamEinmaligSicher(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (window.localStorage.getItem(GEMEINSAM_MIGRATION_FLAG) === '1') return false;
      window.localStorage.setItem(GEMEINSAM_MIGRATION_FLAG, '1');
      const rawUsers = window.localStorage.getItem(OS_USERS_STORAGE_KEY);
      if (rawUsers) {
        const parsed = JSON.parse(rawUsers) as Record<string, unknown>;
        if (parsed.aktiverRaumModus === 'mein-raum') {
          parsed.aktiverRaumModus = 'gemeinsam';
          window.localStorage.setItem(OS_USERS_STORAGE_KEY, JSON.stringify(parsed));
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  public leseBasisHeimRaum(): string {
    if (typeof window === 'undefined') return FALLBACK_HEIM_RAUM;
    try {
      const raw = window.localStorage.getItem(NETZWERK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { heimRaumName?: unknown };
        if (typeof parsed.heimRaumName === 'string' && parsed.heimRaumName.trim().length >= 4) {
          return this.entferneBenutzerSuffix(parsed.heimRaumName.trim());
        }
      }
    } catch {}
    return FALLBACK_HEIM_RAUM;
  }

  public entferneBenutzerSuffix(raumId: string): string {
    const idx = raumId.indexOf('--');
    return idx >= 4 ? raumId.slice(0, idx) : raumId;
  }

  public leseOsRaumKontext(): { aktiverBenutzerId: string; aktiverRaumModus: 'gemeinsam' | 'mein-raum' } {
    if (typeof window === 'undefined') {
      return { aktiverBenutzerId: 'walter', aktiverRaumModus: 'gemeinsam' };
    }
    try {
      const raw = window.localStorage.getItem(OS_USERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          aktiverBenutzerId?: unknown;
          aktiverRaumModus?: unknown;
        };
        return {
          aktiverBenutzerId:
            typeof parsed.aktiverBenutzerId === 'string' && parsed.aktiverBenutzerId.trim()
              ? parsed.aktiverBenutzerId.trim()
              : 'walter',
          aktiverRaumModus: parsed.aktiverRaumModus === 'mein-raum' ? 'mein-raum' : 'gemeinsam',
        };
      }
    } catch {}
    return { aktiverBenutzerId: 'walter', aktiverRaumModus: 'gemeinsam' };
  }

  public berechneEffektivenHeimRaum(basisRaumEingabe?: string, expliziterModus?: 'gemeinsam' | 'mein-raum', expliziterUser?: string): string {
    const basis = this.entferneBenutzerSuffix(
      (basisRaumEingabe && basisRaumEingabe.trim().length >= 4 ? basisRaumEingabe.trim() : '') ||
        this.leseBasisHeimRaum()
    );
    const ctx = this.leseOsRaumKontext();
    const modus = expliziterModus ?? ctx.aktiverRaumModus;
    const userId = expliziterUser ?? ctx.aktiverBenutzerId;
    if (modus === 'mein-raum' && userId) {
      return `${basis}--${userId}`;
    }
    return basis;
  }

  public darfInZielRaumHochladen(conv: Conversation, zielUid: string): boolean {
    if (!conv.syncOwnerUid) return true;
    return conv.syncOwnerUid === zielUid;
  }
}

export const defaultSyncRaumWaechter = new SyncRaumWaechter();
