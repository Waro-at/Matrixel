import { Capacitor } from "@capacitor/core";
import { defaultVerbindungenNetzwerkDomain } from "../../core/settings/VerbindungenNetzwerkDomain";

export interface ClientWissensKarte {
  id: string;
  titel: string;
  kategorie: string;
  kurzEssenz: string;
  inhalt: string;
  gesperrt: boolean;
  immerImPrompt: boolean;
  updatedAt: number;
}

const CACHE_KEY = 'matrixel.ueberGedaechtnisDb.cache.v1';

export class UeberGedaechtnisDbClient {
  private promptIndexCache = '';
  private gestartet = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { promptIndex?: string };
          if (parsed.promptIndex) this.promptIndexCache = parsed.promptIndex;
        }
      } catch {}
    }
  }

  public initialisiereHintergrundAbgleich(): void {
    if (this.gestartet || typeof window === 'undefined') return;
    this.gestartet = true;
    void this.aktualisiereVomServer();
  }

  public gibBasisUrl(): string {
    if (typeof window === "undefined") return "";
    const istNativ = Capacitor.isNativePlatform() || window.location.protocol === "capacitor:" || window.location.protocol === "file:";
    if (!istNativ) return "";
    try {
      const aktiv = defaultVerbindungenNetzwerkDomain.gibAktiveAufgeloesteUrl();
      if (aktiv) return aktiv.replace(/\/+$/, "");
      const z = defaultVerbindungenNetzwerkDomain.ladeZustand();
      const fallback = (z.heimServerUrl || z.tailscaleUrl || "").trim();
      return fallback.replace(/\/+$/, "");
    } catch {
      return "";
    }
  }

  public async aktualisiereVomServer(basisUrl?: string): Promise<void> {
    const zielBasis = (basisUrl !== undefined ? basisUrl : this.gibBasisUrl()).replace(/\/+$/, "");
    try {
      const res = await fetch(`${zielBasis}/api/memory-db`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        cards?: ClientWissensKarte[];
        promptIndex?: string;
      };
      if (data?.ok && typeof data.promptIndex === 'string') {
        this.promptIndexCache = data.promptIndex;
        window.localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ promptIndex: data.promptIndex, cards: data.cards || [], savedAt: Date.now() })
        );
      }
    } catch {}
  }

  public async synchronisiereMitHeimServer(heimServerUrl: string): Promise<boolean> {
    const clean = heimServerUrl.trim().replace(/\/+$/, '');
    if (!clean) return false;
    try {
      const localRes = await fetch('/api/memory-db');
      const localData = localRes.ok ? ((await localRes.json()) as { cards?: ClientWissensKarte[] }) : { cards: [] };
      const remoteRes = await fetch(`${clean}/api/memory-db/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cards: localData.cards || [] }),
      });
      if (!remoteRes.ok) return false;
      const remoteMerged = (await remoteRes.json()) as { cards?: ClientWissensKarte[]; promptIndex?: string };
      if (Array.isArray(remoteMerged.cards)) {
        await fetch('/api/memory-db/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cards: remoteMerged.cards }),
        });
      }
      await this.aktualisiereVomServer();
      return true;
    } catch {
      return false;
    }
  }

  public holePromptIndexSynchron(): string {
    this.initialisiereHintergrundAbgleich();
    return this.promptIndexCache;
  }
}

export const ueberGedaechtnisDbClient = new UeberGedaechtnisDbClient();
