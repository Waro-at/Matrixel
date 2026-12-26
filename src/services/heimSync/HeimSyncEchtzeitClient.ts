import { getSupabaseConfigInfo } from '../../supabase';

export interface HeimSyncSseImpuls {
  table: 'conversations' | 'messages';
  eventType: 'UPSERT' | 'DELETE';
  ownerId: string;
  id: string;
  conversationId?: string;
  updatedAt: number;
}

type ImpulsListener = (impuls: HeimSyncSseImpuls) => void;
type PollFallbackListener = () => void;

interface AktiverKanal {
  key: string;
  source: EventSource | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  fallbackPollTimer: ReturnType<typeof setInterval> | null;
  sseGesund: boolean;
  listeners: Set<ImpulsListener>;
  pollListeners: Set<PollFallbackListener>;
}

export class HeimSyncEchtzeitClient {
  private readonly kanaele = new Map<string, AktiverKanal>();

  public istLokalerHeimSyncEndpunkt(url?: string): boolean {
    const raw = (url ?? getSupabaseConfigInfo().url ?? '').trim().toLowerCase();
    if (!raw) return false;
    // Offizielle Supabase-Cloud nutzt echte Postgres-Realtime-WebSockets
    if (raw.includes('.supabase.co') || raw.includes('.supabase.in')) {
      return false;
    }
    return raw.startsWith('http://') || raw.startsWith('https://');
  }

  private oeffneOderHoleKanal(uid: string): AktiverKanal | null {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return null;
    const cfg = getSupabaseConfigInfo();
    if (!this.istLokalerHeimSyncEndpunkt(cfg.url)) return null;

    const baseUrl = cfg.url.replace(/\/+$/, '');
    const key = `${baseUrl}::${uid}`;
    const vorhanden = this.kanaele.get(key);
    if (vorhanden) return vorhanden;

    const kanal: AktiverKanal = {
      key,
      source: null,
      reconnectTimer: null,
      fallbackPollTimer: null,
      sseGesund: false,
      listeners: new Set(),
      pollListeners: new Set(),
    };
    this.kanaele.set(key, kanal);

    const verbinde = () => {
      if (!this.kanaele.has(key)) return;
      try {
        const params = new URLSearchParams({
          owner_id: uid,
          apikey: cfg.anonKey,
        });
        const es = new EventSource(`${baseUrl}/api/home-sync/v2/events?${params.toString()}`);
        kanal.source = es;

        es.addEventListener('ready', () => {
          kanal.sseGesund = true;
        });

        es.onmessage = (ev) => {
          kanal.sseGesund = true;
          try {
            const parsed = JSON.parse(ev.data) as HeimSyncSseImpuls;
            if (!parsed || parsed.ownerId !== uid) return;
            for (const fn of kanal.listeners) {
              fn(parsed);
            }
          } catch {}
        };

        es.onerror = () => {
          kanal.sseGesund = false;
          try {
            es.close();
          } catch {}
          kanal.source = null;
          if (!kanal.reconnectTimer && this.kanaele.has(key)) {
            kanal.reconnectTimer = setTimeout(() => {
              kanal.reconnectTimer = null;
              verbinde();
            }, 6_000);
          }
        };
      } catch {
        kanal.sseGesund = false;
      }
    };

    verbinde();

    // Sanftes Sicherheitsnetz (alle 20s bei sichtbarem Tab), z. B. nach Tablet-Standby
    kanal.fallbackPollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (kanal.sseGesund) return;
      for (const poll of kanal.pollListeners) {
        poll();
      }
    }, 8_000);

    const onWake = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        for (const poll of kanal.pollListeners) {
          poll();
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onWake);
      const origCleanup = () => document.removeEventListener('visibilitychange', onWake);
      (kanal as AktiverKanal & { _wakeCleanup?: () => void })._wakeCleanup = origCleanup;
    }

    return kanal;
  }

  private pruefeKanalAbbau(kanal: AktiverKanal): void {
    if (kanal.listeners.size > 0 || kanal.pollListeners.size > 0) return;
    this.kanaele.delete(kanal.key);
    if (kanal.reconnectTimer) clearTimeout(kanal.reconnectTimer);
    if (kanal.fallbackPollTimer) clearInterval(kanal.fallbackPollTimer);
    (kanal as AktiverKanal & { _wakeCleanup?: () => void })._wakeCleanup?.();
    try {
      kanal.source?.close();
    } catch {}
  }

  public abonniereImpulse(
    uid: string,
    onImpuls: ImpulsListener,
    onWakeOrFallbackPoll: PollFallbackListener
  ): () => void {
    const kanal = this.oeffneOderHoleKanal(uid);
    if (!kanal) return () => {};
    kanal.listeners.add(onImpuls);
    kanal.pollListeners.add(onWakeOrFallbackPoll);
    return () => {
      kanal.listeners.delete(onImpuls);
      kanal.pollListeners.delete(onWakeOrFallbackPoll);
      this.pruefeKanalAbbau(kanal);
    };
  }
}

export const defaultHeimSyncEchtzeitClient = new HeimSyncEchtzeitClient();
