import type { EngineProfile } from '../../types';
import {
  defaultModelCapabilityRegistry,
  type CapabilityProviderId,
  type ModelCapabilityProfile,
} from './ModelCapabilityRegistry';
import { parseCloudModelKey, fetchCloudProviderModels } from '../../services/llmClient';
import { fetchLocalTarget } from '../../services/llm/LocalEngineRouter';
import { defaultOsZustandsClient } from '../os/storage/OsZustandsClient';

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const FAILED_RETRY_COOLDOWN_MS = 60 * 1000;
const SERVER_DELTA_POLL_MS = 5 * 60 * 1000; // 5-Minuten Leichtgewichts-Revisionsabgleich

/**
 * Verbindet die lokale ModelCapabilityRegistry (0 ms RAM) mit der zentralen 24/7
 * ServerModelCatalogEngine (/api/os/models/*) und haelt Offline-/APK-Fallbacks bereit.
 */
export class ModelCapabilityHydrator {
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly lastFailedAt = new Map<string, number>();
  private readonly gemeldeteWatchKeys = new Set<string>();
  private serverRevision = 0;
  private deltaSyncGestartet = false;

  public constructor() {
    if (typeof window !== 'undefined') {
      this.starteServerDeltaSync();
    }
  }

  private ermittleOsServerBasisUrl(): string | null {
    if (typeof window === 'undefined') return null;
    const proto = window.location.protocol;
    const host = window.location.hostname;
    const istCapacitorWebView =
      proto === 'capacitor:' ||
      (host === 'localhost' && !window.location.port && /Android/i.test(navigator.userAgent));

    if (!istCapacitorWebView) return '';
    try {
      const syncUrl = (window.localStorage.getItem('mx.memdb.syncUrl') || '').trim();
      if (syncUrl.startsWith('http://') || syncUrl.startsWith('https://')) {
        return syncUrl.replace(/\/+$/, '');
      }
    } catch {
      // Ignoriere WebStorage-Lesefehler
    }
    return null;
  }

  private baueOsHeader(mitJson = false): Record<string, string> {
    const ctx = defaultOsZustandsClient.gibKontext();
    const headers: Record<string, string> = {
      'X-Matrixel-Client': 'os-v1',
      'X-Matrixel-User': ctx.userId || 'walter',
    };
    if (ctx.sessionToken) {
      headers['X-Matrixel-Session'] = ctx.sessionToken;
    }
    if (mitJson) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }

  private starteServerDeltaSync(): void {
    if (this.deltaSyncGestartet) return;
    this.deltaSyncGestartet = true;

    setTimeout(() => {
      void this.synchronisiereVomServer();
    }, 800);

    setInterval(() => {
      void this.synchronisiereVomServer();
    }, SERVER_DELTA_POLL_MS);
  }

  public async synchronisiereVomServer(): Promise<void> {
    const basis = this.ermittleOsServerBasisUrl();
    if (basis === null) return;

    const lockKey = 'server:delta';
    const laufend = this.inFlight.get(lockKey);
    if (laufend) {
      await laufend;
      return;
    }

    const aufgabe = (async () => {
      try {
        const res = await fetch(
          `${basis}/api/os/models/capabilities?sinceRevision=${this.serverRevision}`,
          {
            method: 'GET',
            headers: this.baueOsHeader(),
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          revision?: number;
          changed?: boolean;
          capabilities?: Record<string, ModelCapabilityProfile>;
        };
        if (!json.ok) return;
        if (typeof json.revision === 'number') {
          this.serverRevision = json.revision;
        }
        if (json.changed && json.capabilities) {
          defaultModelCapabilityRegistry.mergeServerSnapshot(json.capabilities);
        }
      } catch {
        // Offline / Server gerade nicht erreichbar: lokaler SSD/IndexedDB-Cache bleibt aktiv
      } finally {
        this.inFlight.delete(lockKey);
      }
    })();

    this.inFlight.set(lockKey, aufgabe);
    await aufgabe;
  }

  private meldeAktivesModellAnServerWatch(
    provider: CapabilityProviderId,
    modelId: string
  ): void {
    const basis = this.ermittleOsServerBasisUrl();
    if (basis === null) return;
    const watchKey = `${provider}:${modelId.toLowerCase()}`;
    if (this.gemeldeteWatchKeys.has(watchKey)) return;
    this.gemeldeteWatchKeys.add(watchKey);

    void fetch(`${basis}/api/os/models/watch`, {
      method: 'POST',
      headers: this.baueOsHeader(true),
      body: JSON.stringify({ models: [{ provider, modelId }] }),
    })
      .then(() => {
        setTimeout(() => {
          void this.synchronisiereVomServer();
        }, 1_500);
      })
      .catch(() => {
        this.gemeldeteWatchKeys.delete(watchKey);
      });
  }

  /**
   * Stellt sicher, dass fuer das gewaehlte Profil + Modell echte Provider-API-Capabilities
   * vorliegen und das Modell im 30-Minuten-Wachzyklus des Servers beobachtet wird.
   */
  public async ensureForModel(
    profile: EngineProfile | undefined,
    rawModelId: string
  ): Promise<void> {
    const cleanModel = String(rawModelId || '').trim();
    if (!profile || !cleanModel || cleanModel === 'none' || profile.provider === 'none') {
      return;
    }

    if (profile.provider === 'gemini') {
      const parsed = parseCloudModelKey(cleanModel);
      const provider = parsed.provider as CapabilityProviderId;
      const modelId = parsed.modelId;
      if (!modelId) return;

      this.meldeAktivesModellAnServerWatch(provider, modelId);
      if (defaultModelCapabilityRegistry.isFresh(provider, modelId, DEFAULT_TTL_MS)) {
        return;
      }
      await this.synchronisiereVomServer();
      if (defaultModelCapabilityRegistry.isFresh(provider, modelId, DEFAULT_TTL_MS)) {
        return;
      }
      await this.hydrateCloudProvider(provider, modelId);
      return;
    }

    if (profile.provider === 'ollama') {
      this.meldeAktivesModellAnServerWatch('ollama', cleanModel);
      if (defaultModelCapabilityRegistry.isFresh('ollama', cleanModel, DEFAULT_TTL_MS)) {
        return;
      }
      await this.hydrateOllamaModel(profile, cleanModel);
    }
  }

  private async hydrateCloudProvider(
    provider: CapabilityProviderId,
    expectedModelId: string
  ): Promise<void> {
    const lockKey = `cloud:${provider}`;
    const existing = this.inFlight.get(lockKey);
    if (existing) {
      await existing;
      return;
    }

    const lastFail = this.lastFailedAt.get(lockKey) ?? 0;
    if (Date.now() - lastFail < FAILED_RETRY_COOLDOWN_MS) {
      return;
    }

    const task = (async () => {
      try {
        if (
          provider === 'openrouter' ||
          provider === 'openai' ||
          provider === 'anthropic' ||
          provider === 'mistral' ||
          provider === 'gemini'
        ) {
          try {
            const list = await fetchCloudProviderModels(provider);
            if (provider === 'gemini' && Array.isArray(list) && list.length > 0) {
              const caps: ModelCapabilityProfile[] = list.map((m) =>
                defaultModelCapabilityRegistry.parseFromGeminiRaw({
                  id: m.id,
                  inputTokenLimit: m.contextLength,
                })
              );
              defaultModelCapabilityRegistry.registerMany(caps);
            }
          } catch {
            // Weiter zum direkten OpenRouter-Fallback unten, falls OpenRouter
          }

          if (
            provider === 'openrouter' &&
            !defaultModelCapabilityRegistry.isFresh('openrouter', expectedModelId, DEFAULT_TTL_MS)
          ) {
            await this.hydrateOpenRouterPublicDirect();
          }
        }
      } catch {
        this.lastFailedAt.set(lockKey, Date.now());
      } finally {
        this.inFlight.delete(lockKey);
      }
    })();

    this.inFlight.set(lockKey, task);
    await task;
  }

  private async hydrateOpenRouterPublicDirect(): Promise<void> {
    const res = await fetch('https://openrouter.ai/api/v1/models?output_modalities=all', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const json = (await res.json().catch(() => null)) as {
      data?: Array<Record<string, unknown>>;
    } | null;
    const rows = Array.isArray(json?.data) ? json.data : [];
    if (rows.length === 0) return;

    const profiles: ModelCapabilityProfile[] = [];
    for (const row of rows) {
      const id = String(row?.id ?? '').trim();
      if (!id) continue;
      profiles.push(defaultModelCapabilityRegistry.parseFromExternalProviderRaw('openrouter', row));
    }
    if (profiles.length > 0) {
      defaultModelCapabilityRegistry.registerMany(profiles);
    }
  }

  private async hydrateOllamaModel(profile: EngineProfile, modelId: string): Promise<void> {
    const lockKey = `ollama:${profile.id}:${modelId}`;
    const existing = this.inFlight.get(lockKey);
    if (existing) {
      await existing;
      return;
    }

    const lastFail = this.lastFailedAt.get(lockKey) ?? 0;
    if (Date.now() - lastFail < FAILED_RETRY_COOLDOWN_MS) {
      return;
    }

    const task = (async () => {
      try {
        const res = await fetchLocalTarget(profile, '/api/show', 'POST', { model: modelId });
        if (!res.ok) {
          this.lastFailedAt.set(lockKey, Date.now());
          return;
        }
        const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!payload) return;
        const caps = defaultModelCapabilityRegistry.parseFromOllamaShow(modelId, payload);
        defaultModelCapabilityRegistry.register(caps, true);
      } catch {
        this.lastFailedAt.set(lockKey, Date.now());
      } finally {
        this.inFlight.delete(lockKey);
      }
    })();

    this.inFlight.set(lockKey, task);
    await task;
  }
}

export const defaultModelCapabilityHydrator = new ModelCapabilityHydrator();
