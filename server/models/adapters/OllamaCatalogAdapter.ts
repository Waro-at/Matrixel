import {
  defaultModelCapabilityParser,
  type ModelCapabilityProfile,
} from '../../../src/core/models/ModelCapabilityParser.ts';
import type {
  IModelCatalogAdapter,
  ProviderCatalogFetchResult,
  ServerCatalogModelEntry,
} from '../IModelCatalogAdapter.ts';

interface OllamaTagModel {
  name?: string;
  model?: string;
  digest?: string;
  details?: {
    parameter_size?: string;
    quantization_level?: string;
  };
}

/**
 * Lokaler & Haus-Netzwerk Ollama-Adapter (/api/tags + digest-gesteuertes /api/show).
 * Erkennt Modelfile-Umbauten (z. B. neues num_ctx oder Thinking/Tools-Support) automatisch anhand des Digests.
 */
export class OllamaCatalogAdapter implements IModelCatalogAdapter {
  public readonly provider = 'ollama' as const;
  private readonly digestCache = new Map<string, { digest: string; caps: ModelCapabilityProfile }>();

  private bereinigeBasisUrl(roh?: string): string {
    const standard = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
    const kandidat = (roh || standard).trim().replace(/\/+$/, '');
    if (kandidat.startsWith('http://') || kandidat.startsWith('https://')) {
      return kandidat;
    }
    return `http://${kandidat}`;
  }

  public istKonfiguriert(): boolean {
    return true;
  }

  public async ladeVollkatalog(optionen?: {
    endpointUrl?: string;
  }): Promise<ProviderCatalogFetchResult> {
    const jetzt = Date.now();
    const basisUrl = this.bereinigeBasisUrl(optionen?.endpointUrl);

    try {
      const tagsRes = await fetch(`${basisUrl}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(5_000),
      });
      if (!tagsRes.ok) {
        return {
          provider: this.provider,
          configured: true,
          ok: false,
          models: [],
          fetchedAt: jetzt,
          error: `Ollama HTTP ${tagsRes.status}`,
        };
      }

      const tagsJson = (await tagsRes.json()) as { models?: OllamaTagModel[] };
      const rawModels = Array.isArray(tagsJson.models) ? tagsJson.models : [];
      const models: ServerCatalogModelEntry[] = [];

      for (const m of rawModels) {
        const id = String(m.name || m.model || '').trim();
        if (!id) continue;
        const digest = String(m.digest || '');
        const cacheKey = `${basisUrl}::${id.toLowerCase()}`;
        const cached = this.digestCache.get(cacheKey);

        let caps: ModelCapabilityProfile | null = null;
        if (cached && digest && cached.digest === digest) {
          caps = cached.caps;
        } else {
          caps = await this.pruefeEinzelModell(id, basisUrl);
          if (caps && digest) {
            this.digestCache.set(cacheKey, { digest, caps });
          }
        }

        const finalCaps =
          caps ?? defaultModelCapabilityParser.buildHeuristicFallback('ollama', id);
        const paramLabel = m.details?.parameter_size ? ` (${m.details.parameter_size})` : '';

        models.push({
          id,
          provider: 'ollama',
          name: `${id}${paramLabel}`,
          contextLength: finalCaps.contextLength,
          digest: digest || undefined,
          capabilities: finalCaps,
        });
      }

      return {
        provider: this.provider,
        configured: true,
        ok: true,
        models,
        fetchedAt: jetzt,
      };
    } catch (err: unknown) {
      return {
        provider: this.provider,
        configured: false,
        ok: false,
        models: [],
        fetchedAt: jetzt,
        error: err instanceof Error ? err.message : 'Ollama lokal nicht erreichbar',
      };
    }
  }

  public async pruefeEinzelModell(
    modelId: string,
    endpointUrl?: string
  ): Promise<ModelCapabilityProfile | null> {
    const sauberId = modelId.trim();
    if (!sauberId) return null;
    const basisUrl = this.bereinigeBasisUrl(endpointUrl);

    try {
      const res = await fetch(`${basisUrl}/api/show`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: sauberId }),
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as Record<string, unknown>;
      return defaultModelCapabilityParser.parseFromOllamaShow(sauberId, payload);
    } catch {
      return null;
    }
  }
}
