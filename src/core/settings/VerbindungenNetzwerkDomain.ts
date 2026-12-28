import { defaultSyncRaumWaechter } from '../../services/heimSync/SyncRaumWaechter';
import {
  clearSupabaseCredentials,
  getSupabaseConfigInfo,
  getSupabaseRoomId,
  sanitizeSupabaseUrl,
  saveSupabaseCredentials,
  setSupabaseRoomId,
} from '../../supabase';
import {
  getSyncProvider,
  setCloudSyncEnabled,
  setSyncProvider,
} from '../../services/chatSyncUtils';

export type SyncProvider = ReturnType<typeof getSyncProvider>;

export type MatrixelSyncModus =
  | 'heim-server'
  | 'tailscale'
  | 'supabase-cloud'
  | 'firebase-cloud'
  | 'lokal';

export interface MatrixelNetzwerkZustand {
  aktiverModus: MatrixelSyncModus;
  /** 🍓 Eigener Matrixel-Server im Heim-WLAN */
  heimServerUrl: string;
  heimRaumName: string;
  heimBenutzerName: string;
  heimServerSchluessel: string;
  /** 🌍 Eigene Tailscale-Adresse für unterwegs */
  tailscaleUrl: string;
  autoRoamingTailscale: boolean;
  /** ⚡ Externe Supabase-Cloud (komplett getrennt gespeichert!) */
  supabaseCloudUrl: string;
  supabaseCloudAnonKey: string;
  supabaseCloudRaum: string;
  /** 🔌 Haus-Hardware-Brücken */
  raspberrySshZiel: string;
  hausOllamaUrl: string;
}

export interface VerbindungsPruefErgebnis {
  ok: boolean;
  latenzMs: number;
  nachricht: string;
  serverTyp?: string;
}

const STORAGE_KEY = 'mx.os.netzwerk.v1';
const DEFAULT_HEIM_KEY = 'matrixel-home-raspberry-pi-vault-key';

function istLokaleOderTailscaleUrl(url: string): boolean {
  if (!url) return false;
  return (
    url.includes('192.168.') ||
    url.includes('10.') ||
    url.includes('100.') ||
    url.includes('127.0.0.1') ||
    url.includes('localhost') ||
    url.includes('.local') ||
    url.includes('.ts.net')
  );
}

/**
 * Zentrale Single-Source-of-Truth OOP-Domäne für alle IPs, Sync-Wege und Haus-Brücken.
 * Trennt Matrixel-Heimserver, Tailscale, Supabase-Cloud und Firebase strikt voneinander.
 */
export class VerbindungenNetzwerkDomain {
  private readonly listeners = new Set<() => void>();
  private wachhundAktiv = false;
  private letzteFallbackPruefungMs = 0;
  private aktiveAufgeloesteUrl = '';

  public gibAktiveAufgeloesteUrl(): string {
    return this.aktiveAufgeloesteUrl;
  }

  public starteAutoFallbackWachhund(): void {
    if (this.wachhundAktiv || typeof window === 'undefined') return;
    this.wachhundAktiv = true;
    const pruefeBeiWechsel = () => {
      const jetzt = Date.now();
      if (jetzt - this.letzteFallbackPruefungMs < 8000) return;
      const z = this.ladeZustand();
      if ((z.aktiverModus === 'heim-server' || z.aktiverModus === 'tailscale') && z.tailscaleUrl && z.autoRoamingTailscale !== false) {
        void this.waehleBesteHeimOderUnterwegsRoute(z);
      }
    };
    window.addEventListener('online', pruefeBeiWechsel);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') pruefeBeiWechsel();
    });
    window.setTimeout(pruefeBeiWechsel, 1200);
  }

  public async waehleBesteHeimOderUnterwegsRoute(
    zInput?: MatrixelNetzwerkZustand
  ): Promise<{ aktiveUrl: string; kanal: 'heim' | 'unterwegs' | 'keiner'; latenzMs: number }> {
    this.letzteFallbackPruefungMs = Date.now();
    const z = zInput ?? this.ladeZustand();
    const schluessel =
      z.heimServerSchluessel && z.heimServerSchluessel.length > 10
        ? z.heimServerSchluessel
        : DEFAULT_HEIM_KEY;
    const heim = sanitizeSupabaseUrl(z.heimServerUrl);
    const unterwegs = sanitizeSupabaseUrl(z.tailscaleUrl);

    const schnellPing = async (url: string, timeoutMs: number): Promise<number | null> => {
      if (!url || typeof window === 'undefined') return null;
      const start = performance.now();
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(`${url}/api/health`, { method: 'GET', cache: 'no-store', signal: ctrl.signal });
        if (res.ok) return Math.max(1, Math.round(performance.now() - start));
        return null;
      } catch {
        return null;
      } finally {
        window.clearTimeout(t);
      }
    };

    const heimLatenz = await schnellPing(heim, 1300);
    if (heimLatenz !== null) {
      if (this.aktiveAufgeloesteUrl !== heim) {
        this.aktiveAufgeloesteUrl = heim;
        saveSupabaseCredentials(heim, schluessel);
        if (typeof window !== 'undefined') window.localStorage.setItem('mx.memdb.syncUrl', heim);
        this.benachrichtigeListener();
      }
      return { aktiveUrl: heim, kanal: 'heim', latenzMs: heimLatenz };
    }

    if (unterwegs && unterwegs !== heim) {
      const unterwegsLatenz = await schnellPing(unterwegs, 3500);
      if (unterwegsLatenz !== null) {
        if (this.aktiveAufgeloesteUrl !== unterwegs) {
          this.aktiveAufgeloesteUrl = unterwegs;
          saveSupabaseCredentials(unterwegs, schluessel);
          if (typeof window !== 'undefined') window.localStorage.setItem('mx.memdb.syncUrl', unterwegs);
          this.benachrichtigeListener();
        }
        return { aktiveUrl: unterwegs, kanal: 'unterwegs', latenzMs: unterwegsLatenz };
      }
    }

    return { aktiveUrl: heim || unterwegs, kanal: 'keiner', latenzMs: 0 };
  }

  public ladeZustand(): MatrixelNetzwerkZustand {
    const standard: MatrixelNetzwerkZustand = {
      aktiverModus: 'lokal',
      heimServerUrl: 'http://192.168.0.145:3000',
      heimRaumName: 'matrixel-privat',
      heimBenutzerName: '',
      heimServerSchluessel: DEFAULT_HEIM_KEY,
      tailscaleUrl: 'http://100.122.208.56:3000',
      autoRoamingTailscale: true,
      supabaseCloudUrl: '',
      supabaseCloudAnonKey: '',
      supabaseCloudRaum: '',
      raspberrySshZiel: 'matrixel@192.168.0.145',
      hausOllamaUrl: 'http://127.0.0.1:11434',
    };

    if (typeof window === 'undefined') return standard;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MatrixelNetzwerkZustand>;
        return { ...standard, ...parsed };
      }
    } catch {
      // Fallback auf Migration aus Alt-Feldern
    }

    return this.migriereAltKonfiguration(standard);
  }

  private migriereAltKonfiguration(basis: MatrixelNetzwerkZustand): MatrixelNetzwerkZustand {
    const supa = getSupabaseConfigInfo();
    const altRaum = getSupabaseRoomId();
    const aktProv = getSyncProvider();
    const altSsh =
      (typeof window !== 'undefined' && window.localStorage.getItem('mx.termBridge.piSsh')) || '';
    const zustand = { ...basis };

    if (altSsh && altSsh !== 'pi@192.168.0.145') {
      zustand.raspberrySshZiel = altSsh;
    }

    if (supa.url) {
      if (supa.url.includes('100.') || supa.url.includes('.ts.net')) {
        zustand.tailscaleUrl = supa.url;
        if (altRaum) zustand.heimRaumName = altRaum;
        if (aktProv === 'supabase') zustand.aktiverModus = 'tailscale';
      } else if (istLokaleOderTailscaleUrl(supa.url)) {
        zustand.heimServerUrl = supa.url;
        if (supa.anonKey && supa.anonKey.length > 10) {
          zustand.heimServerSchluessel = supa.anonKey;
        }
        if (altRaum) zustand.heimRaumName = altRaum;
        if (aktProv === 'supabase') zustand.aktiverModus = 'heim-server';
      } else {
        zustand.supabaseCloudUrl = supa.url;
        zustand.supabaseCloudAnonKey = supa.anonKey;
        zustand.supabaseCloudRaum = altRaum;
        if (aktProv === 'supabase') zustand.aktiverModus = 'supabase-cloud';
      }
    } else if (aktProv === 'firebase') {
      zustand.aktiverModus = 'firebase-cloud';
    }

    return zustand;
  }

  public speichereUndAktiviere(
    teilUpdate: Partial<MatrixelNetzwerkZustand>,
    onChangeSyncProvider?: (provider: SyncProvider) => void
  ): MatrixelNetzwerkZustand {
    const aktuell = this.ladeZustand();
    const neu: MatrixelNetzwerkZustand = {
      ...aktuell,
      ...teilUpdate,
      heimServerUrl: sanitizeSupabaseUrl(
        teilUpdate.heimServerUrl ?? aktuell.heimServerUrl
      ) || 'http://192.168.0.145:3000',
      tailscaleUrl: sanitizeSupabaseUrl(teilUpdate.tailscaleUrl ?? aktuell.tailscaleUrl),
      supabaseCloudUrl: sanitizeSupabaseUrl(
        teilUpdate.supabaseCloudUrl ?? aktuell.supabaseCloudUrl
      ),
      heimRaumName: (teilUpdate.heimRaumName ?? aktuell.heimRaumName).trim(),
      heimBenutzerName: (teilUpdate.heimBenutzerName ?? aktuell.heimBenutzerName).trim(),
      raspberrySshZiel: (teilUpdate.raspberrySshZiel ?? aktuell.raspberrySshZiel).trim(),
      hausOllamaUrl: (teilUpdate.hausOllamaUrl ?? aktuell.hausOllamaUrl).trim(),
    };

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(neu));
      if (neu.raspberrySshZiel) {
        window.localStorage.setItem('mx.termBridge.piSsh', neu.raspberrySshZiel);
      }
    }

    this.synchronisiereUnterbau(neu, onChangeSyncProvider);
    this.benachrichtigeListener();
    return neu;
  }


  private pusheLokaleDaemonKonfig(z: MatrixelNetzwerkZustand): void {
    if (typeof window === 'undefined') return;
    void fetch('/api/home-sync/v3/client-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        piLanUrl: z.heimServerUrl || 'http://192.168.0.145:3000',
        piTailscaleUrl: z.tailscaleUrl || '',
        syncUserId: z.heimBenutzerName || '',
      }),
    }).catch(() => {});
  }

  private synchronisiereUnterbau(
    z: MatrixelNetzwerkZustand,
    onChangeSyncProvider?: (provider: SyncProvider) => void
  ): void {
    const setzeProvider = (p: SyncProvider) => {
      setSyncProvider(p);
      onChangeSyncProvider?.(p);
    };

    if (z.aktiverModus === 'heim-server') {
      const schluessel =
        z.heimServerSchluessel && z.heimServerSchluessel.length > 10
          ? z.heimServerSchluessel
          : DEFAULT_HEIM_KEY;
      const raum = defaultSyncRaumWaechter.berechneEffektivenHeimRaum(z.heimRaumName);
      const primaerUrl = z.heimServerUrl || z.tailscaleUrl;
      saveSupabaseCredentials(primaerUrl, schluessel);
      setSupabaseRoomId(raum);
      setCloudSyncEnabled(true);
      setzeProvider('supabase');
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('mx.memdb.syncUrl', primaerUrl);
      }
      this.pusheLokaleDaemonKonfig(z);
      this.starteAutoFallbackWachhund();
      if (z.tailscaleUrl && z.autoRoamingTailscale !== false) {
        void this.waehleBesteHeimOderUnterwegsRoute(z);
      }
      return;
    }

    if (z.aktiverModus === 'tailscale') {
      this.pusheLokaleDaemonKonfig(z);
      const zielUrl = z.tailscaleUrl || z.heimServerUrl;
      const schluessel =
        z.heimServerSchluessel && z.heimServerSchluessel.length > 10
          ? z.heimServerSchluessel
          : DEFAULT_HEIM_KEY;
      const raum = defaultSyncRaumWaechter.berechneEffektivenHeimRaum(z.heimRaumName);
      saveSupabaseCredentials(zielUrl, schluessel);
      setSupabaseRoomId(raum);
      setCloudSyncEnabled(true);
      setzeProvider('supabase');
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('mx.memdb.syncUrl', zielUrl);
      }
      return;
    }

    if (z.aktiverModus === 'supabase-cloud') {
      if (z.supabaseCloudUrl && z.supabaseCloudAnonKey) {
        saveSupabaseCredentials(z.supabaseCloudUrl, z.supabaseCloudAnonKey);
      } else {
        clearSupabaseCredentials();
      }
      setSupabaseRoomId(z.supabaseCloudRaum);
      setCloudSyncEnabled(true);
      setzeProvider('supabase');
      return;
    }

    if (z.aktiverModus === 'firebase-cloud') {
      setCloudSyncEnabled(true);
      setzeProvider('firebase');
      return;
    }

    // 'lokal'
    setzeProvider('none');
  }

  public async pruefeHttpEndpunkt(basisUrl: string): Promise<VerbindungsPruefErgebnis> {
    const clean = sanitizeSupabaseUrl(basisUrl);
    if (!clean) {
      return { ok: false, latenzMs: 0, nachricht: 'Keine Server-Adresse eingetragen.' };
    }
    const start = performance.now();
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch(`${clean}/api/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      const latenzMs = Math.max(1, Math.round(performance.now() - start));
      if (res.ok) {
        return {
          ok: true,
          latenzMs,
          serverTyp: 'matrixel-os',
          nachricht: `Matrixel-Server erreichbar (${latenzMs} ms)`,
        };
      }
      return {
        ok: false,
        latenzMs,
        nachricht: `Antwort mit HTTP ${res.status} (${latenzMs} ms)`,
      };
    } catch {
      const latenzMs = Math.max(1, Math.round(performance.now() - start));
      return {
        ok: false,
        latenzMs,
        nachricht: `Nicht erreichbar (${clean}) – läuft der Server / gleiches WLAN?`,
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  /**
   * Auto-Roaming: Wechselt automatisch zwischen Heim-WLAN und Tailscale, wenn aktiviert.
   */
  public async pruefeAutoRoaming(
    onChangeSyncProvider?: (provider: SyncProvider) => void
  ): Promise<MatrixelSyncModus | null> {
    const z = this.ladeZustand();
    if (!z.autoRoamingTailscale || !z.tailscaleUrl) return null;
    if (z.aktiverModus !== 'heim-server' && z.aktiverModus !== 'tailscale') return null;

    const wlanCheck = await this.pruefeHttpEndpunkt(z.heimServerUrl);
    if (wlanCheck.ok && z.aktiverModus !== 'heim-server') {
      this.speichereUndAktiviere({ aktiverModus: 'heim-server' }, onChangeSyncProvider);
      return 'heim-server';
    }
    if (!wlanCheck.ok && z.aktiverModus === 'heim-server') {
      const tsCheck = await this.pruefeHttpEndpunkt(z.tailscaleUrl);
      if (tsCheck.ok) {
        this.speichereUndAktiviere({ aktiverModus: 'tailscale' }, onChangeSyncProvider);
        return 'tailscale';
      }
    }
    return null;
  }

  public erzeugeKopplungsPaket(): string {
    const z = this.ladeZustand();
    const paket = {
      mxPairingV1: true,
      aktiverModus: z.aktiverModus === 'tailscale' ? 'tailscale' : 'heim-server',
      heimServerUrl: z.heimServerUrl,
      heimRaumName: z.heimRaumName || 'matrixel-privat',
      heimServerSchluessel: z.heimServerSchluessel || DEFAULT_HEIM_KEY,
      tailscaleUrl: z.tailscaleUrl,
      autoRoamingTailscale: z.autoRoamingTailscale,
      raspberrySshZiel: z.raspberrySshZiel,
      hausOllamaUrl: z.hausOllamaUrl,
    };
    return `MX-HAUS-1:${btoa(unescape(encodeURIComponent(JSON.stringify(paket))))}`;
  }

  public importiereKopplungsPaket(
    code: string,
    onChangeSyncProvider?: (provider: SyncProvider) => void
  ): { ok: boolean; nachricht: string } {
    const bereinigt = code.trim();
    if (!bereinigt.startsWith('MX-HAUS-1:')) {
      return { ok: false, nachricht: 'Kein gültiger Matrixel-Haus-Kopplungscode (MX-HAUS-1:…).' };
    }
    try {
      const jsonText = decodeURIComponent(escape(atob(bereinigt.slice('MX-HAUS-1:'.length))));
      const daten = JSON.parse(jsonText) as Partial<MatrixelNetzwerkZustand> & {
        mxPairingV1?: boolean;
      };
      if (!daten.mxPairingV1) {
        return { ok: false, nachricht: 'Kopplungspaket konnte nicht gelesen werden.' };
      }
      this.speichereUndAktiviere(
        {
          aktiverModus: daten.aktiverModus || 'heim-server',
          heimServerUrl: daten.heimServerUrl,
          heimRaumName: daten.heimRaumName,
          heimServerSchluessel: daten.heimServerSchluessel,
          tailscaleUrl: daten.tailscaleUrl,
          autoRoamingTailscale: Boolean(daten.autoRoamingTailscale),
          raspberrySshZiel: daten.raspberrySshZiel,
          hausOllamaUrl: daten.hausOllamaUrl,
        },
        onChangeSyncProvider
      );
      return {
        ok: true,
        nachricht: `Haus-Verbindung übernommen (${daten.heimServerUrl || 'Matrixel-Server'} · Raum „${daten.heimRaumName}“)!`,
      };
    } catch {
      return { ok: false, nachricht: 'Kopplungscode ist beschädigt oder unvollständig.' };
    }
  }

  public gibKurzZusammenfassung(): string {
    const z = this.ladeZustand();
    switch (z.aktiverModus) {
      case 'heim-server':
        return `🍓 Matrixel-Server · ${z.heimServerUrl.replace(/^https?:\/\//, '')}`;
      case 'tailscale':
        return `🌍 Tailscale · ${(z.tailscaleUrl || 'unterwegs').replace(/^https?:\/\//, '')}`;
      case 'supabase-cloud':
        return '⚡ Supabase Cloud';
      case 'firebase-cloud':
        return '☁️ Google / Firebase';
      default:
        return '📴 Nur lokal (Offline)';
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private benachrichtigeListener(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Ignoriere Fehler einzelner Listener
      }
    }
  }
}

export const defaultVerbindungenNetzwerkDomain = new VerbindungenNetzwerkDomain();

if (typeof window !== 'undefined') { defaultVerbindungenNetzwerkDomain.starteAutoFallbackWachhund(); }
