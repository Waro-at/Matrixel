import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Conversation } from '../types';
import { defaultOsBenutzerDomain } from '../core/os/OsBenutzerDomain';
import { defaultVerbindungenNetzwerkDomain } from '../core/settings/VerbindungenNetzwerkDomain';
import { isCloudSyncEnabled } from './chatSyncUtils';
import { getE2EEPassphrase } from './cryptoService';
import { getSupabaseConfigInfo } from '../supabase';

interface MatrixelCoreNativePlugin {
  ensureOpen(options: {
    userId: string;
    displayName?: string;
  }): Promise<{ ok: boolean; dbPath?: string; userId?: string; error?: string }>;
  getStatus(options: { userId?: string; passphrase?: string }): Promise<{
    ok: boolean;
    userId?: string;
    dbPath?: string;
    lastPulledSeq?: number;
    pendingOutbox?: number;
    chatCount?: number;
    todoCount?: number;
    keyCheckId?: string;
    error?: string;
  }>;
  readCatalog(options: { userId?: string }): Promise<{
    ok: boolean;
    conversations?: Conversation[];
    activeConvId?: string | null;
    savedAt?: number;
    error?: string;
  }>;
  readSingleChat(options: { chatId: string; tailBlocks?: number }): Promise<{
    ok: boolean;
    conversation?: Conversation;
    error?: string;
  }>;
  searchChats(options: { query: string }): Promise<{
    ok: boolean;
    matchingIds?: string[];
    hitsByChat?: Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>>;
  }>;
  upsertConversations(options: { userId?: string; payloadJson: string }): Promise<{
    ok: boolean;
    upsertedChats?: number;
    savedAt?: number;
    error?: string;
  }>;
  readBoard(options: { userId?: string }): Promise<{
    ok: boolean;
    categories?: unknown[];
    updatedAt?: number;
  }>;
  upsertBoard(options: { userId?: string; boardJson: string }): Promise<{
    ok: boolean;
    updatedAt?: number;
    savedAt?: number;
  }>;
  syncNow(options: {
    userId: string;
    displayName?: string;
    passphrase: string;
    keys?: string[];
    hubUrl: string;
    fallbackHubUrl?: string;
    bearerToken?: string;
  }): Promise<{
    ok: boolean;
    busy?: boolean;
    hubUrl?: string;
    pushed?: number;
    pulled?: number;
    applied?: number;
    skippedCrypto?: number;
    decryptFailed?: boolean;
    lastPulledSeq?: number;
    pendingOutbox?: number;
    chatCount?: number;
    todoCount?: number;
    error?: string;
  }>;
  addListener(
    eventName: 'vaultProgress',
    listenerFunc: (event: {
      page?: number;
      pulled?: number;
      applied?: number;
      hasMore?: boolean;
    }) => void
  ): Promise<PluginListenerHandle>;
}

const MatrixelCore = registerPlugin<MatrixelCoreNativePlugin>('MatrixelCore');

export interface MxAndroidSyncResult {
  ok: boolean;
  hubUrl?: string;
  pushed?: number;
  pulled?: number;
  applied?: number;
  skippedCrypto?: number;
  decryptFailed?: boolean;
  chatCount?: number;
  todoCount?: number;
  error?: string;
}

/**
 * OOP-Bruecken-Client fuer das native C++20 libmx_core JNI-Plugin auf Android.
 * Nutzt identische 20-Tabellen-SQLite + E2EE v3 Block-Sync wie Linux-PC & 1-TB-Pi.
 */
export class MxAndroidCoreVaultClient {
  private openedUserId: string | null = null;
  private lastOpenError: string | null = null;
  private openInFlight: Promise<boolean> | null = null;
  private syncInFlight: Promise<MxAndroidSyncResult> | null = null;
  private periodicStarted = false;
  private progressListenerAttached = false;

  public istAktiv(): boolean {
    try {
      return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
    } catch {
      return false;
    }
  }

  public gibAktiveUserId(): string {
    try {
      const netz = defaultVerbindungenNetzwerkDomain.ladeZustand();
      if (netz.heimBenutzerName && netz.heimBenutzerName.trim()) {
        return netz.heimBenutzerName.trim().toLowerCase();
      }
      const uid = (defaultOsBenutzerDomain.gibAktiveBenutzerId() || '').trim().toLowerCase();
      if (uid) return uid;
    } catch {
      // Fallback
    }
    return 'walter';
  }

  private gibAnzeigeName(): string {
    try {
      const z = defaultOsBenutzerDomain.gibZustand();
      const akt = z.benutzer.find((u) => u.id === z.aktiverBenutzerId);
      if (akt?.name?.trim()) return akt.name.trim();
    } catch {
      // Fallback
    }
    const uid = this.gibAktiveUserId();
    return uid.charAt(0).toUpperCase() + uid.slice(1);
  }

  private gibSchluesselKandidaten(): string[] {
    const set = new Set<string>();
    const add = (val?: string | null) => {
      const clean = (val || '').trim();
      if (clean) set.add(clean);
    };

    try {
      const uid = this.gibAktiveUserId();
      add(defaultOsBenutzerDomain.holePersoenlichenSchluessel(uid));
      add(defaultOsBenutzerDomain.holePersoenlichenSchluessel());
    } catch {
      // Fallback
    }
    try {
      add(getE2EEPassphrase());
    } catch {
      // Fallback
    }
    if (typeof window !== 'undefined') {
      try {
        add(window.localStorage.getItem(`mx.os.e2ee.personal.${this.gibAktiveUserId()}`));
        add(window.localStorage.getItem('mx.os.e2ee.personal.walter'));
      } catch {
        // Leer
      }
    }
    return Array.from(set);
  }

  private meldeSyncStatus(
    status: 'syncing' | 'synced' | 'error',
    errorMessage?: string | null
  ): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('matrixel:android-sync-status', {
        detail: { status, error: errorMessage ?? null },
      })
    );
  }

  private async aktualisiereUiAusLokalerDb(resDetail?: unknown): Promise<void> {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('matrixel:android-vault-pulled', { detail: resDetail ?? {} })
    );
    const board = await this.leseBoard();
    if (board && board.categories.length > 0) {
      window.dispatchEvent(
        new CustomEvent('matrixel:notes-todo-incoming-remote', { detail: board })
      );
    }
  }

  private verbindeFortschrittsListener(): void {
    if (this.progressListenerAttached || !this.istAktiv()) return;
    this.progressListenerAttached = true;
    void MatrixelCore.addListener('vaultProgress', (ev) => {
      if (Number(ev?.applied || 0) > 0) {
        void this.aktualisiereUiAusLokalerDb(ev);
      }
    }).catch(() => {});
  }

  public starteHintergrundSyncSchleife(): void {
    if (this.periodicStarted || typeof window === 'undefined' || !this.istAktiv()) return;
    this.periodicStarted = true;
    this.verbindeFortschrittsListener();

    window.setTimeout(() => {
      void this.syncJetzt();
    }, 500);

    window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void this.syncJetzt();
    }, 15_000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.syncJetzt();
      }
    });

    window.addEventListener('online', () => {
      void this.syncJetzt();
    });
  }

  public async stelleOffenSicher(): Promise<boolean> {
    if (!this.istAktiv()) return false;
    this.starteHintergrundSyncSchleife();
    const uid = this.gibAktiveUserId();
    if (this.openedUserId === uid) return true;
    if (this.openInFlight) return this.openInFlight;

    this.openInFlight = (async () => {
      try {
        const res = await MatrixelCore.ensureOpen({
          userId: uid,
          displayName: this.gibAnzeigeName(),
        });
        if (res?.ok) {
          this.openedUserId = uid;
          this.lastOpenError = null;
          return true;
        }
        this.lastOpenError = res?.error || 'android_vault_open_returned_false';
      } catch (err) {
        this.lastOpenError = err instanceof Error ? err.message : String(err);
        console.warn('[MxAndroidCoreVault] ensureOpen fehlgeschlagen:', err);
      } finally {
        this.openInFlight = null;
      }
      return false;
    })();
    return this.openInFlight;
  }

  public async leseKatalog(): Promise<{
    conversations: Conversation[];
    activeConvId: string | null;
    savedAt: number;
  } | null> {
    if (!(await this.stelleOffenSicher())) return null;
    try {
      const res = await MatrixelCore.readCatalog({ userId: this.gibAktiveUserId() });
      if (!res?.ok || !Array.isArray(res.conversations)) return null;
      return {
        conversations: res.conversations,
        activeConvId: res.activeConvId ?? null,
        savedAt: typeof res.savedAt === 'number' ? res.savedAt : Date.now(),
      };
    } catch (err) {
      console.warn('[MxAndroidCoreVault] readCatalog Fehler:', err);
      return null;
    }
  }

  public async leseEinzelnenChat(chatId: string, tailBlocks = 80): Promise<Conversation | null> {
    if (!chatId || !(await this.stelleOffenSicher())) return null;
    try {
      const res = await MatrixelCore.readSingleChat({ chatId, tailBlocks });
      return res?.ok && res.conversation ? res.conversation : null;
    } catch {
      return null;
    }
  }

  public async sucheChats(query: string): Promise<{
    matchingIds: string[];
    hitsByChat: Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>>;
  }> {
    if (!(await this.stelleOffenSicher())) return { matchingIds: [], hitsByChat: {} };
    try {
      const res = await MatrixelCore.searchChats({ query });
      return {
        matchingIds: Array.isArray(res?.matchingIds) ? res.matchingIds : [],
        hitsByChat: res?.hitsByChat ?? {},
      };
    } catch {
      return { matchingIds: [], hitsByChat: {} };
    }
  }

  public async schreibeDiff(payload: {
    conversations: Conversation[];
    deletedIds: string[];
    activeConvId: string | null;
  }): Promise<boolean> {
    if (!(await this.stelleOffenSicher())) return false;
    try {
      const res = await MatrixelCore.upsertConversations({
        userId: this.gibAktiveUserId(),
        payloadJson: JSON.stringify(payload),
      });
      return Boolean(res?.ok);
    } catch (err) {
      console.warn('[MxAndroidCoreVault] upsertConversations Fehler:', err);
      return false;
    }
  }

  public async leseBoard(): Promise<{ categories: unknown[]; updatedAt: number } | null> {
    if (!(await this.stelleOffenSicher())) return null;
    try {
      const res = await MatrixelCore.readBoard({ userId: this.gibAktiveUserId() });
      if (!res?.ok || !Array.isArray(res.categories)) return null;
      return {
        categories: res.categories,
        updatedAt: typeof res.updatedAt === 'number' ? res.updatedAt : Date.now(),
      };
    } catch {
      return null;
    }
  }

  public async schreibeBoard(boardState: unknown): Promise<boolean> {
    if (!(await this.stelleOffenSicher())) return false;
    try {
      const res = await MatrixelCore.upsertBoard({
        userId: this.gibAktiveUserId(),
        boardJson: JSON.stringify(boardState),
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  public gibHubEndpunkte(): { primaryUrl: string; fallbackUrl: string; bearerToken: string } {
    const netz = defaultVerbindungenNetzwerkDomain.ladeZustand();
    const cfgUrl = (getSupabaseConfigInfo().url ?? '').trim();
    const primaryUrl =
      netz.aktiverModus === 'tailscale'
        ? (netz.tailscaleUrl || netz.heimServerUrl || cfgUrl).trim()
        : (netz.heimServerUrl || cfgUrl || netz.tailscaleUrl).trim();
    const fallbackUrl =
      netz.aktiverModus === 'tailscale'
        ? (netz.heimServerUrl || '').trim()
        : (netz.tailscaleUrl || '').trim();
    return {
      primaryUrl: primaryUrl || fallbackUrl,
      fallbackUrl: primaryUrl ? fallbackUrl : '',
      bearerToken: (netz.heimServerSchluessel || '').trim(),
    };
  }

  public async syncJetzt(erzwingen = false): Promise<MxAndroidSyncResult> {
    if (!(await this.stelleOffenSicher())) {
      return { ok: false, error: this.lastOpenError ? `android_vault_not_active: ${this.lastOpenError}` : 'android_vault_not_active' };
    }
    if (this.syncInFlight) return this.syncInFlight;

    this.syncInFlight = (async () => {
      try {
        const netz = defaultVerbindungenNetzwerkDomain.ladeZustand();
        if (netz.aktiverModus === 'supabase-cloud' || netz.aktiverModus === 'firebase-cloud') {
          return { ok: false, error: 'mode_not_home_sync' };
        }
        const keyCandidates = this.gibSchluesselKandidaten();
        const passphrase = keyCandidates[0] || '';
        if (netz.aktiverModus === 'lokal' && !erzwingen && !isCloudSyncEnabled() && !passphrase) {
          return { ok: false, error: 'mode_not_home_sync' };
        }

        const { primaryUrl, fallbackUrl, bearerToken } = this.gibHubEndpunkte();
        if (!primaryUrl && !fallbackUrl) {
          return { ok: false, error: 'missing_hub_url' };
        }
        if (!passphrase) {
          return { ok: false, error: 'missing_e2ee_passphrase' };
        }

        this.meldeSyncStatus('syncing');

        const res = await MatrixelCore.syncNow({
          userId: this.gibAktiveUserId(),
          displayName: this.gibAnzeigeName(),
          passphrase,
          keys: keyCandidates,
          hubUrl: primaryUrl,
          fallbackHubUrl: fallbackUrl,
          bearerToken,
        });

        if (res?.ok) {
          if (res.decryptFailed) {
            const msg = 'E2EE-Schlüssel auf diesem Gerät weicht vom 1-TB-Pi ab.';
            this.meldeSyncStatus('error', msg);
            return { ...res, ok: false, error: msg };
          }
          if (
            Number(res.applied || 0) > 0 ||
            Number(res.pulled || 0) > 0 ||
            erzwingen
          ) {
            await this.aktualisiereUiAusLokalerDb(res);
          }
          this.meldeSyncStatus('synced');
        } else if (res?.error) {
          this.meldeSyncStatus('error', res.error);
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.meldeSyncStatus('error', msg);
        return { ok: false, error: msg };
      } finally {
        this.syncInFlight = null;
      }
    })();

    return this.syncInFlight;
  }
}

export const defaultAndroidCoreVaultClient = new MxAndroidCoreVaultClient();
