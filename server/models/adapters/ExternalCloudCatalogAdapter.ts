import { CloudModelCatalogPolicy } from '../../../src/core/models/CloudModelCatalogPolicy.ts';
import { getExternalCloudConfig } from '../../llmServerHelpers.ts';
import type {
  IModelCatalogAdapter,
  ProviderCatalogFetchResult,
  ServerCatalogModelEntry,
} from '../IModelCatalogAdapter.ts';

export type DirectExternalProviderId = 'openai' | 'anthropic' | 'mistral';

/**
 * Parametrisierter OOP-Katalogadapter fuer OpenAI, Anthropic und Mistral.
 */
export class ExternalCloudCatalogAdapter implements IModelCatalogAdapter {
  public readonly provider: DirectExternalProviderId;

  public constructor(provider: DirectExternalProviderId) {
    this.provider = provider;
  }

  public istKonfiguriert(): boolean {
    return Boolean(getExternalCloudConfig(this.provider).apiKey);
  }

  public async ladeVollkatalog(): Promise<ProviderCatalogFetchResult> {
    const jetzt = Date.now();
    const cfg = getExternalCloudConfig(this.provider);
    if (!cfg.apiKey) {
      return {
        provider: this.provider,
        configured: false,
        ok: false,
        models: [],
        fetchedAt: jetzt,
      };
    }

    try {
      const headers: Record<string, string> = {};
      if (this.provider === 'anthropic') {
        headers['x-api-key'] = cfg.apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else {
        headers['Authorization'] = `Bearer ${cfg.apiKey}`;
      }

      const res = await fetch(cfg.modelsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(12_000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          provider: this.provider,
          configured: true,
          ok: false,
          models: [],
          fetchedAt: jetzt,
          error: `${cfg.label} HTTP ${res.status}: ${errText.slice(0, 180)}`,
        };
      }

      const json: unknown = await res.json();
      const normalized = CloudModelCatalogPolicy.buildNormalizedCatalog(this.provider, json);
      const models: ServerCatalogModelEntry[] = normalized
        .filter((m) => Boolean(m.capabilities))
        .map((m) => ({
          id: m.id,
          provider: this.provider,
          name: m.name,
          contextLength: m.contextLength,
          tags: m.tags,
          priceHint: m.priceHint,
          capabilities: m.capabilities!,
        }));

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
        configured: true,
        ok: false,
        models: [],
        fetchedAt: jetzt,
        error: err instanceof Error ? err.message : `${cfg.label}-Abruf fehlgeschlagen`,
      };
    }
  }
}
