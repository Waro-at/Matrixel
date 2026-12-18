import path from 'node:path';
import {
  defaultModelCapabilityParser,
  type CapabilityProviderId,
  type ModelCapabilityProfile,
} from '../../src/core/models/ModelCapabilityParser.ts';
import type { NormalizedCloudCatalogModel } from '../../src/core/models/CloudModelCatalogPolicy.ts';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';
import { ExternalCloudCatalogAdapter } from './adapters/ExternalCloudCatalogAdapter.ts';
import { GeminiCatalogAdapter } from './adapters/GeminiCatalogAdapter.ts';
import { OllamaCatalogAdapter } from './adapters/OllamaCatalogAdapter.ts';
import { OpenRouterCatalogAdapter } from './adapters/OpenRouterCatalogAdapter.ts';
import type {
  IModelCatalogAdapter,
  ProviderCatalogStatus,
  ServerCatalogModelEntry,
  ServerCatalogProviderId,
  WatchedActiveModel,
} from './IModelCatalogAdapter.ts';

interface PersistierterModellKatalog {
  revision: number;
  updatedAt: number;
  providers: Record<ServerCatalogProviderId, ProviderCatalogStatus>;
  modelsByProvider: Record<ServerCatalogProviderId, ServerCatalogModelEntry[]>;
  capabilities: Record<string, ModelCapabilityProfile>;
}

const VOLLKATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 Stunden ruhiger Gesamtkatalog-Refresh
const AKTIV_MODELL_TTL_MS = 30 * 60 * 1000; // 30 Minuten Kurzzyklus fuer aktiv genutzte Modelle
const HINTERGRUND_TAKT_MS = 15 * 60 * 1000; // Alle 15 Min. leichter Scheduler-Puls

const ALLE_PROVIDER: readonly ServerCatalogProviderId[] = [
  'openrouter',
  'gemini',
  'openai',
  'anthropic',
  'mistral',
  'ollama',
];

/**
 * Zentrale 24/7-Modell- & Parameter-Engine fuer Matrixel-OS auf Linux-SSD.
 * - Haelt alle Modellkataloge ohne Kuerzung in ~/.local/share/matrixel/system/model-catalog.json
 * - Erkennt geaenderte Modell-Parameter per Fingerprint und erhoeht monoton die revision
 * - Aktualisiert aktiv genutzte Rollen-Modelle im Kurzzyklus (30 Min.) und Gesamtkataloge alle 6 Std.
 */
export class ServerModelCatalogEngine {
  private readonly adapterMap = new Map<ServerCatalogProviderId, IModelCatalogAdapter>();
  private readonly laufendeAbrufe = new Map<string, Promise<void>>();
  private readonly beobachteteModelle = new Map<string, WatchedActiveModel>();

  private geladen = false;
  private dienstGestartet = false;
  private zustand: PersistierterModellKatalog;

  public constructor() {
    this.registriereAdapter(new OpenRouterCatalogAdapter());
    this.registriereAdapter(new GeminiCatalogAdapter());
    this.registriereAdapter(new ExternalCloudCatalogAdapter('openai'));
    this.registriereAdapter(new ExternalCloudCatalogAdapter('anthropic'));
    this.registriereAdapter(new ExternalCloudCatalogAdapter('mistral'));
    this.registriereAdapter(new OllamaCatalogAdapter());
    this.zustand = this.baueLeerenZustand();
  }

  public registriereAdapter(adapter: IModelCatalogAdapter): void {
    this.adapterMap.set(adapter.provider, adapter);
  }

  private holeKatalogDateiPfad(): string {
    return path.join(osPfadArchitektur.holeSystemDatenOrdner(), 'model-catalog.json');
  }

  private holeSystemCapabilitiesStorePfad(): string {
    return path.join(osPfadArchitektur.holeSystemStoreOrdner(), 'model-capabilities.json');
  }

  private baueCapKey(provider: CapabilityProviderId, modelId: string): string {
    return `${provider}:${modelId.trim().toLowerCase()}`;
  }

  private baueLeerenZustand(): PersistierterModellKatalog {
    const providers = {} as Record<ServerCatalogProviderId, ProviderCatalogStatus>;
    const modelsByProvider = {} as Record<ServerCatalogProviderId, ServerCatalogModelEntry[]>;
    for (const p of ALLE_PROVIDER) {
      providers[p] = {
        provider: p,
        configured: false,
        modelCount: 0,
        lastFetchedAt: 0,
        lastAttemptAt: 0,
      };
      modelsByProvider[p] = [];
    }
    return {
      revision: 1,
      updatedAt: Date.now(),
      providers,
      modelsByProvider,
      capabilities: {},
    };
  }

  private stelleGeladenSicher(): void {
    if (this.geladen) return;
    this.geladen = true;

    const gespeichert = osPfadArchitektur.leseJsonSicher<Partial<PersistierterModellKatalog>>(
      this.holeKatalogDateiPfad()
    );
    if (gespeichert && typeof gespeichert === 'object') {
      this.zustand = {
        revision: typeof gespeichert.revision === 'number' ? gespeichert.revision : 1,
        updatedAt: typeof gespeichert.updatedAt === 'number' ? gespeichert.updatedAt : Date.now(),
        providers: {
          ...this.zustand.providers,
          ...(gespeichert.providers || {}),
        },
        modelsByProvider: {
          ...this.zustand.modelsByProvider,
          ...(gespeichert.modelsByProvider || {}),
        },
        capabilities:
          gespeichert.capabilities && typeof gespeichert.capabilities === 'object'
            ? { ...gespeichert.capabilities }
            : {},
      };
    }

    // Uebernimmt ggf. bereits vorhandene Profile aus store/model-capabilities.json (Etappe 1)
    const osStoreDok = osPfadArchitektur.leseJsonSicher<{
      data?: Record<string, ModelCapabilityProfile>;
    }>(this.holeSystemCapabilitiesStorePfad());
    if (osStoreDok?.data && typeof osStoreDok.data === 'object') {
      for (const [k, v] of Object.entries(osStoreDok.data)) {
        if (v && typeof v.modelId === 'string' && !this.zustand.capabilities[k]) {
          this.zustand.capabilities[k] = v;
        }
      }
    }
  }

  private speichereAufSsd(parameterGeaendert: boolean): void {
    const jetzt = Date.now();
    if (parameterGeaendert) {
      this.zustand.revision += 1;
      this.zustand.updatedAt = jetzt;
    }
    osPfadArchitektur.schreibeJsonAtomar(this.holeKatalogDateiPfad(), this.zustand, 0o600);

    // Synchronisiert gleichzeitig store/model-capabilities.json fuer OsZustandsClient
    osPfadArchitektur.schreibeJsonAtomar(
      this.holeSystemCapabilitiesStorePfad(),
      {
        key: 'model-capabilities',
        scope: 'system',
        ownerId: 'system',
        updatedAt: this.zustand.updatedAt,
        revision: this.zustand.revision,
        data: this.zustand.capabilities,
      },
      0o600
    );
  }

  private mischeCapabilityEin(profil: ModelCapabilityProfile): boolean {
    const key = this.baueCapKey(profil.provider, profil.modelId);
    const alt = this.zustand.capabilities[key];
    if (alt && alt.source === 'provider_api' && profil.source !== 'provider_api') {
      return false;
    }
    const geaendert =
      !alt ||
      defaultModelCapabilityParser.computeCapabilityFingerprint(alt) !==
        defaultModelCapabilityParser.computeCapabilityFingerprint(profil);
    this.zustand.capabilities[key] = profil;
    return geaendert;
  }

  public starteHintergrundDienst(): void {
    if (this.dienstGestartet) return;
    this.dienstGestartet = true;
    this.stelleGeladenSicher();

    const startTimer = setTimeout(() => {
      void this.aktualisiereVeralteteProvider(false);
    }, 5_000);
    startTimer.unref?.();

    const intervall = setInterval(() => {
      void this.pruefeBeobachteteAktivModelle();
      void this.aktualisiereVeralteteProvider(false);
    }, HINTERGRUND_TAKT_MS);
    intervall.unref?.();
  }

  public async aktualisiereProvider(
    provider: ServerCatalogProviderId,
    optionen?: { force?: boolean; endpointUrl?: string }
  ): Promise<void> {
    this.stelleGeladenSicher();
    const adapter = this.adapterMap.get(provider);
    if (!adapter) return;

    const status = this.zustand.providers[provider];
    const jetzt = Date.now();
    if (
      !optionen?.force &&
      status.lastFetchedAt > 0 &&
      jetzt - status.lastFetchedAt < VOLLKATALOG_TTL_MS
    ) {
      return;
    }

    const lockKey = `prov:${provider}:${optionen?.endpointUrl || ''}`;
    const laufend = this.laufendeAbrufe.get(lockKey);
    if (laufend) {
      await laufend;
      return;
    }

    const aufgabe = (async () => {
      try {
        status.lastAttemptAt = Date.now();
        status.configured = adapter.istKonfiguriert();
        if (!status.configured) return;

        const erg = await adapter.ladeVollkatalog({ endpointUrl: optionen?.endpointUrl });
        status.configured = erg.configured;

        if (!erg.ok) {
          // Offline-Schutz: Bestehender Katalog auf SSD bleibt zu 100 % unangetastet!
          status.lastError = erg.error;
          this.speichereAufSsd(false);
          return;
        }

        let geaendert = status.modelCount !== erg.models.length;
        status.lastFetchedAt = erg.fetchedAt;
        status.lastError = undefined;
        status.modelCount = erg.models.length;
        this.zustand.modelsByProvider[provider] = erg.models;

        for (const m of erg.models) {
          if (this.mischeCapabilityEin(m.capabilities)) {
            geaendert = true;
          }
        }
        this.speichereAufSsd(geaendert);
      } finally {
        this.laufendeAbrufe.delete(lockKey);
      }
    })();

    this.laufendeAbrufe.set(lockKey, aufgabe);
    await aufgabe;
  }

  public async aktualisiereVeralteteProvider(force = false): Promise<void> {
    this.stelleGeladenSicher();
    await Promise.all(
      ALLE_PROVIDER.map((provider) => this.aktualisiereProvider(provider, { force }))
    );
  }

  public registriereBeobachteteModelle(
    eintraege: Array<{ provider: CapabilityProviderId; modelId: string; endpointUrl?: string }>
  ): void {
    this.stelleGeladenSicher();
    let brauchtSofortCheck = false;
    const jetzt = Date.now();

    for (const e of eintraege) {
      const modelId = String(e.modelId || '').trim();
      if (!modelId || modelId === 'none') continue;
      const wKey = this.baueCapKey(e.provider, modelId);
      const bestehend = this.beobachteteModelle.get(wKey);
      this.beobachteteModelle.set(wKey, {
        provider: e.provider,
        modelId,
        endpointUrl: e.endpointUrl || bestehend?.endpointUrl,
        lastCheckedAt: bestehend?.lastCheckedAt ?? 0,
      });

      const cap = this.zustand.capabilities[wKey];
      if (!cap || cap.source !== 'provider_api' || jetzt - cap.updatedAt > AKTIV_MODELL_TTL_MS) {
        brauchtSofortCheck = true;
      }
    }

    if (brauchtSofortCheck) {
      void this.pruefeBeobachteteAktivModelle();
    }
  }

  public async pruefeBeobachteteAktivModelle(): Promise<void> {
    this.stelleGeladenSicher();
    const jetzt = Date.now();
    let geaendert = false;
    const katalogProviderZuPruefen = new Set<ServerCatalogProviderId>();

    for (const w of this.beobachteteModelle.values()) {
      if (jetzt - w.lastCheckedAt < AKTIV_MODELL_TTL_MS) continue;
      w.lastCheckedAt = jetzt;

      const adapter = this.adapterMap.get(w.provider as ServerCatalogProviderId);
      if (!adapter || !adapter.istKonfiguriert()) continue;

      if (adapter.pruefeEinzelModell) {
        const einzelProfil = await adapter.pruefeEinzelModell(w.modelId, w.endpointUrl);
        if (einzelProfil && this.mischeCapabilityEin(einzelProfil)) {
          geaendert = true;
        }
      } else {
        katalogProviderZuPruefen.add(adapter.provider);
      }
    }

    if (geaendert) {
      this.speichereAufSsd(true);
    }

    for (const prov of katalogProviderZuPruefen) {
      const st = this.zustand.providers[prov];
      if (jetzt - st.lastFetchedAt >= AKTIV_MODELL_TTL_MS) {
        await this.aktualisiereProvider(prov, { force: true });
      }
    }
  }

  /**
   * Nimmt frisch geladene Katalogdaten aus bestehenden Routen (/api/cloud/models, /api/gemini/models)
   * direkt in den zentralen SSD-Katalog auf.
   */
  public uebernehmeExterneNormalisierteModelle(
    provider: 'openrouter' | 'openai' | 'anthropic' | 'mistral',
    models: NormalizedCloudCatalogModel[]
  ): void {
    this.stelleGeladenSicher();
    const jetzt = Date.now();
    let geaendert = this.zustand.providers[provider].modelCount !== models.length;
    const eintraege: ServerCatalogModelEntry[] = [];

    for (const m of models) {
      if (!m.capabilities) continue;
      if (this.mischeCapabilityEin(m.capabilities)) {
        geaendert = true;
      }
      eintraege.push({
        id: m.id,
        provider,
        name: m.name,
        contextLength: m.contextLength,
        tags: m.tags,
        priceHint: m.priceHint,
        capabilities: m.capabilities,
      });
    }

    this.zustand.modelsByProvider[provider] = eintraege;
    this.zustand.providers[provider] = {
      provider,
      configured: true,
      modelCount: eintraege.length,
      lastFetchedAt: jetzt,
      lastAttemptAt: jetzt,
    };
    this.speichereAufSsd(geaendert);
  }

  public gibCapabilitiesDelta(sinceRevision = 0): {
    ok: true;
    revision: number;
    updatedAt: number;
    changed: boolean;
    count: number;
    capabilities?: Record<string, ModelCapabilityProfile>;
  } {
    this.stelleGeladenSicher();
    const total = Object.keys(this.zustand.capabilities).length;
    if (sinceRevision > 0 && sinceRevision === this.zustand.revision) {
      return {
        ok: true,
        revision: this.zustand.revision,
        updatedAt: this.zustand.updatedAt,
        changed: false,
        count: total,
      };
    }
    return {
      ok: true,
      revision: this.zustand.revision,
      updatedAt: this.zustand.updatedAt,
      changed: true,
      count: total,
      capabilities: this.zustand.capabilities,
    };
  }

  public gibKatalogUebersicht(filterProvider?: ServerCatalogProviderId) {
    this.stelleGeladenSicher();
    if (filterProvider && ALLE_PROVIDER.includes(filterProvider)) {
      const status = this.zustand.providers[filterProvider];
      if (Date.now() - status.lastFetchedAt > VOLLKATALOG_TTL_MS) {
        void this.aktualisiereProvider(filterProvider, { force: false });
      }
      return {
        ok: true,
        revision: this.zustand.revision,
        updatedAt: this.zustand.updatedAt,
        provider: status,
        models: this.zustand.modelsByProvider[filterProvider] || [],
      };
    }

    return {
      ok: true,
      revision: this.zustand.revision,
      updatedAt: this.zustand.updatedAt,
      capabilityCount: Object.keys(this.zustand.capabilities).length,
      watchedActiveCount: this.beobachteteModelle.size,
      providers: this.zustand.providers,
    };
  }
}

export const serverModelCatalogEngine = new ServerModelCatalogEngine();
