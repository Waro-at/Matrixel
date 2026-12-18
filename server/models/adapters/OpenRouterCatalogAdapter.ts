import { CloudModelCatalogPolicy } from '../../../src/core/models/CloudModelCatalogPolicy.ts';
import { getExternalCloudConfig } from '../../llmServerHelpers.ts';
import type {
  IModelCatalogAdapter,
  ProviderCatalogFetchResult,
  ServerCatalogModelEntry,
} from '../IModelCatalogAdapter.ts';

const PUBLIC_OPENROUTER_ALL_URL = 'https://openrouter.ai/api/v1/models?output_modalities=all';

/**
 * Lädt den kompletten OpenRouter-Modellkatalog inkl. aller supported_parameters & Bild-Modalitaeten.
 * Funktioniert sowohl mit API-Key als auch schluessellos ueber den oeffentlichen Katalog-Endpunkt.
 */
export class OpenRouterCatalogAdapter implements IModelCatalogAdapter {
  public readonly provider = 'openrouter' as const;

  public istKonfiguriert(): boolean {
    return true; // OpenRouter stellt den Vollkatalog auch ohne API-Schluessel bereit
  }

  public async ladeVollkatalog(): Promise<ProviderCatalogFetchResult> {
    const jetzt = Date.now();
    const cfg = getExternalCloudConfig('openrouter');
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Matrixel-OS',
    };
    if (cfg.apiKey) {
      headers['Authorization'] = `Bearer ${cfg.apiKey}`;
    }

    try {
      const [primaryRes, imgRes] = await Promise.all([
        fetch(cfg.apiKey ? cfg.modelsUrl : PUBLIC_OPENROUTER_ALL_URL, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(15_000),
        }),
        fetch(CloudModelCatalogPolicy.OPENROUTER_IMAGE_MODELS_URL, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(15_000),
        }).catch(() => null),
      ]);

      if (!primaryRes.ok) {
        const errText = await primaryRes.text().catch(() => '');
        return {
          provider: this.provider,
          configured: Boolean(cfg.apiKey),
          ok: false,
          models: [],
          fetchedAt: jetzt,
          error: `OpenRouter HTTP ${primaryRes.status}: ${errText.slice(0, 180)}`,
        };
      }

      const primaryJson: unknown = await primaryRes.json();
      const imgJson: unknown =
        imgRes && imgRes.ok ? await imgRes.json().catch(() => null) : null;

      const normalized = CloudModelCatalogPolicy.buildNormalizedCatalog(
        'openrouter',
        primaryJson,
        imgJson
      );

      const models: ServerCatalogModelEntry[] = normalized
        .filter((m) => Boolean(m.capabilities))
        .map((m) => ({
          id: m.id,
          provider: 'openrouter',
          name: m.name,
          contextLength: m.contextLength,
          tags: m.tags,
          priceHint: m.priceHint,
          capabilities: m.capabilities!,
        }));

      return {
        provider: this.provider,
        configured: Boolean(cfg.apiKey),
        ok: true,
        models,
        fetchedAt: jetzt,
      };
    } catch (err: unknown) {
      return {
        provider: this.provider,
        configured: Boolean(cfg.apiKey),
        ok: false,
        models: [],
        fetchedAt: jetzt,
        error: err instanceof Error ? err.message : 'OpenRouter-Abruf fehlgeschlagen',
      };
    }
  }
}
