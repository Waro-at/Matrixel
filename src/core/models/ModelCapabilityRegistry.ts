import { defaultOsZustandsClient } from '../os/storage/OsZustandsClient';
import { ALL_CURATED_CLOUD_MODELS } from '../../services/llm/cloudModelCatalogData';
import { defaultKiAuswahlSpeicher } from './KiAuswahlSpeicher';
import {
  defaultModelCapabilityParser,
  type CapabilityProviderId,
  type ModelCapabilityProfile,
} from './ModelCapabilityParser';

export type { CapabilityProviderId, ModelCapabilityProfile };

const LEGACY_STORAGE_KEY = 'matrixel_model_capabilities_v1';
const OS_STORE_KEY = 'model-capabilities';
const MAX_STORED_ENTRIES = 5000;

/**
 * Zentrale OOP-Registry (Single Source of Truth) fuer alle echten Modell-Parameter & Faehigkeiten
 * ueber alle Provider hinweg (OpenRouter, OpenAI, Anthropic, Mistral, Gemini, Ollama, LM Studio).
 *
 * Persistiert auf Linux-SSD (~/.local/share/matrixel/system/store/) + IndexedDB statt localStorage!
 */
export class ModelCapabilityRegistry {
  private readonly store = new Map<string, ModelCapabilityProfile>();
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  private hydrated = false;

  public constructor() {
    if (typeof window !== 'undefined') {
      defaultOsZustandsClient.abonniereSchluessel('system', OS_STORE_KEY, () => {
        this.uebernehmeAusOsSpeicher();
      });
    }
  }

  private makeKey(provider: CapabilityProviderId, modelId: string): string {
    return `${provider}:${modelId.trim().toLowerCase()}`;
  }

  private uebernehmeAusOsSpeicher(): void {
    const dok = defaultOsZustandsClient.leseSynchron<Record<string, ModelCapabilityProfile>>(
      'system',
      OS_STORE_KEY
    );
    if (!dok || !dok.data || typeof dok.data !== 'object') return;
    let geaendert = false;
    for (const [k, v] of Object.entries(dok.data)) {
      if (!v || typeof v.modelId !== 'string' || typeof v.provider !== 'string') continue;
      const alt = this.store.get(k);
      if (
        !alt ||
        defaultModelCapabilityParser.computeCapabilityFingerprint(alt) !==
          defaultModelCapabilityParser.computeCapabilityFingerprint(v)
      ) {
        this.store.set(k, v);
        geaendert = true;
      }
    }
    if (geaendert) {
      this.notify();
    }
  }

  private ensureHydrated(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    if (typeof window === 'undefined') return;

    this.uebernehmeAusOsSpeicher();

    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, ModelCapabilityProfile>;
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      if (!parsed || typeof parsed !== 'object') return;
      let importiert = false;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.modelId === 'string' && typeof v.provider === 'string') {
          this.store.set(k, v);
          importiert = true;
        }
      }
      if (importiert) {
        this.persist();
      }
    } catch {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Ignoriere WebStorage-Fehler
      }
    }
  }

  private persist(): void {
    if (typeof window === 'undefined') return;
    const entries = Array.from(this.store.entries());
    const trimmed =
      entries.length > MAX_STORED_ENTRIES
        ? entries
            .sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0))
            .slice(0, MAX_STORED_ENTRIES)
        : entries;
    const obj: Record<string, ModelCapabilityProfile> = {};
    for (const [k, v] of trimmed) obj[k] = v;
    defaultOsZustandsClient.schreibe('system', OS_STORE_KEY, obj, Date.now());
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getRevision(): number {
    return this.revision;
  }

  private notify(): void {
    this.revision += 1;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Listener-Fehler isolieren
      }
    }
  }

  public isFresh(
    provider: CapabilityProviderId,
    modelId: string,
    ttlMs = 24 * 60 * 60 * 1000
  ): boolean {
    const exact = this.getExact(provider, modelId);
    if (!exact || exact.source !== 'provider_api') return false;
    return Date.now() - exact.updatedAt < ttlMs;
  }

  public register(profile: ModelCapabilityProfile, persistNow = false): void {
    this.ensureHydrated();
    const key = this.makeKey(profile.provider, profile.modelId);
    const existing = this.store.get(key);
    if (existing && existing.source === 'provider_api' && profile.source !== 'provider_api') {
      return;
    }
    const geaendert =
      !existing ||
      defaultModelCapabilityParser.computeCapabilityFingerprint(existing) !==
        defaultModelCapabilityParser.computeCapabilityFingerprint(profile);
    this.store.set(key, profile);
    if (persistNow) {
      this.persist();
      if (geaendert) this.notify();
    }
  }

  public registerMany(profiles: ModelCapabilityProfile[]): void {
    if (!profiles.length) return;
    this.ensureHydrated();
    let geaendert = false;
    for (const p of profiles) {
      const key = this.makeKey(p.provider, p.modelId);
      const existing = this.store.get(key);
      if (existing && existing.source === 'provider_api' && p.source !== 'provider_api') {
        continue;
      }
      if (
        !existing ||
        defaultModelCapabilityParser.computeCapabilityFingerprint(existing) !==
          defaultModelCapabilityParser.computeCapabilityFingerprint(p)
      ) {
        geaendert = true;
      }
      this.store.set(key, p);
    }
    this.persist();
    if (geaendert) this.notify();
  }

  /**
   * Uebernimmt einen kompletten oder inkrementellen Snapshot direkt aus der ServerModelCatalogEngine.
   */
  public mergeServerSnapshot(snapshot: Record<string, ModelCapabilityProfile>): number {
    this.ensureHydrated();
    let uebernommen = 0;
    for (const profil of Object.values(snapshot)) {
      if (!profil || typeof profil.modelId !== 'string' || typeof profil.provider !== 'string') {
        continue;
      }
      const key = this.makeKey(profil.provider, profil.modelId);
      const alt = this.store.get(key);
      if (alt && alt.source === 'provider_api' && profil.source !== 'provider_api') {
        continue;
      }
      if (
        !alt ||
        (profil.updatedAt ?? 0) >= (alt.updatedAt ?? 0) ||
        defaultModelCapabilityParser.computeCapabilityFingerprint(alt) !==
          defaultModelCapabilityParser.computeCapabilityFingerprint(profil)
      ) {
        this.store.set(key, profil);
        uebernommen += 1;
      }
    }
    if (uebernommen > 0) {
      this.persist();
      this.notify();
    }
    return uebernommen;
  }

  public getExact(
    provider: CapabilityProviderId,
    modelId: string
  ): ModelCapabilityProfile | undefined {
    this.ensureHydrated();
    return this.store.get(this.makeKey(provider, modelId));
  }

  public parseFromExternalProviderRaw(
    provider: 'openai' | 'anthropic' | 'openrouter' | 'mistral',
    raw: Record<string, unknown>
  ): ModelCapabilityProfile {
    return defaultModelCapabilityParser.parseFromExternalProviderRaw(provider, raw);
  }

  public parseFromOllamaShow(
    modelId: string,
    showPayload: Record<string, unknown>
  ): ModelCapabilityProfile {
    return defaultModelCapabilityParser.parseFromOllamaShow(modelId, showPayload);
  }

  public parseFromGeminiRaw(raw: Record<string, unknown>): ModelCapabilityProfile {
    return defaultModelCapabilityParser.parseFromGeminiRaw(raw);
  }

  public resolve(provider: CapabilityProviderId, modelId: string): ModelCapabilityProfile {
    const exact = this.getExact(provider, modelId);
    if (exact) return exact;
    return defaultModelCapabilityParser.buildHeuristicFallback(provider, modelId);
  }

  /**
   * Zentrale, konstantenfreie Prüfung über Katalog-Metadaten & Provider-Capabilities,
   * ob ein Modell ein dediziertes Bildgenerierungs-Modell ist.
   */
  public isImageGenerationModel(
    rawModelId?: string | null,
    providerHint?: CapabilityProviderId
  ): boolean {
    const clean = String(rawModelId ?? '').trim();
    if (!clean) return false;
    const colonIdx = clean.indexOf(':');
    let inferredProvider: CapabilityProviderId = providerHint ?? 'gemini';
    let plainId = clean;
    if (
      colonIdx > 0 &&
      /^(gemini|openrouter|openai|anthropic|mistral|ollama|openai-compatible)$/.test(
        clean.slice(0, colonIdx)
      )
    ) {
      inferredProvider = clean.slice(0, colonIdx) as CapabilityProviderId;
      plainId = clean.slice(colonIdx + 1);
    }
    const catalogHit = ALL_CURATED_CLOUD_MODELS.find(
      (m) => m.id === plainId || m.id === clean
    );
    if (catalogHit?.category === 'image') return true;

    const exact =
      this.getExact(inferredProvider, plainId) ?? this.getExact(inferredProvider, clean);
    if (exact) {
      const outMods = exact.outputModalities ?? [];
      if (outMods.includes('image') && !outMods.includes('text')) return true;
      if (exact.supportsImageGen && !exact.supportsTools && !exact.supportsThinking) return true;
    }

    const fallback = defaultModelCapabilityParser.buildHeuristicFallback(
      inferredProvider,
      plainId
    );
    const fOut = fallback.outputModalities ?? [];
    return Boolean(fOut.includes('image') && !fOut.includes('text'));
  }

  /**
   * Liefert dynamisch das bevorzugte Bildgenerierungs-Modell aus Benutzerauswahl (Orts-Speicher)
   * oder dem Modell-Katalog – ohne hartcodierte Modellnamen in Hooks/Komponenten.
   */
  public resolvePreferredImageGenModel(currentModelId?: string | null): string {
    if (currentModelId && this.isImageGenerationModel(currentModelId)) {
      return currentModelId;
    }
    const savedEasel = defaultKiAuswahlSpeicher.gibOrtAuswahl('easel');
    if (savedEasel && this.isImageGenerationModel(savedEasel)) {
      const colonIdx = savedEasel.indexOf(':');
      return colonIdx > 0 ? savedEasel.slice(colonIdx + 1) : savedEasel;
    }
    const firstCatalogImage = ALL_CURATED_CLOUD_MODELS.find(
      (m) => m.provider === 'gemini' && m.category === 'image'
    );
    if (firstCatalogImage) return firstCatalogImage.id;
    const anyCatalogImage = ALL_CURATED_CLOUD_MODELS.find((m) => m.category === 'image');
    return anyCatalogImage?.id ?? '';
  }
}

export const defaultModelCapabilityRegistry = new ModelCapabilityRegistry();
