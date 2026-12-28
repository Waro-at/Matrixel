import {
  defaultModelCapabilityParser,
  type ModelCapabilityProfile,
} from '../../../src/core/models/ModelCapabilityParser.ts';
import { syncLocalEnvFromFile } from '../../envAndAuth.ts';
import type {
  IModelCatalogAdapter,
  ProviderCatalogFetchResult,
  ServerCatalogModelEntry,
} from '../IModelCatalogAdapter.ts';

/**
 * Lädt echte Google-Gemini-Modelle und deren Token-Limits & Generation-Methoden
 * direkt von generativelanguage.googleapis.com/v1beta/models.
 */
export class GeminiCatalogAdapter implements IModelCatalogAdapter {
  public readonly provider = 'gemini' as const;

  private holeApiKey(): string | null {
    syncLocalEnvFromFile();
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || key === 'MY_GEMINI_API_KEY') return null;
    return key;
  }

  public istKonfiguriert(): boolean {
    return Boolean(this.holeApiKey());
  }

  public async ladeVollkatalog(): Promise<ProviderCatalogFetchResult> {
    const jetzt = Date.now();
    const apiKey = this.holeApiKey();
    if (!apiKey) {
      return {
        provider: this.provider,
        configured: false,
        ok: false,
        models: [],
        fetchedAt: jetzt,
      };
    }

    try {
      const models: ServerCatalogModelEntry[] = [];
      const seen = new Set<string>();
      let pageToken: string | undefined;

      for (let page = 0; page < 5; page += 1) {
        const qs = new URLSearchParams({ pageSize: '100' });
        if (pageToken) qs.set('pageToken', pageToken);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?${qs.toString()}`,
          {
            method: 'GET',
            headers: { 'x-goog-api-key': apiKey },
            signal: AbortSignal.timeout(12_000),
          }
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          return {
            provider: this.provider,
            configured: true,
            ok: false,
            models: [],
            fetchedAt: jetzt,
            error: `Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`,
          };
        }

        const json = (await res.json()) as {
          models?: Array<Record<string, unknown>>;
          nextPageToken?: string;
        };

        for (const raw of Array.isArray(json.models) ? json.models : []) {
          const methods = Array.isArray(raw.supportedGenerationMethods)
            ? raw.supportedGenerationMethods.map((x) => String(x))
            : [];
          const id = typeof raw.name === 'string' ? raw.name.replace(/^models\//i, '').trim() : '';
          if (!id || seen.has(id)) continue;
          const idLow = id.toLowerCase();

          const supportsGenerate = methods.includes('generateContent');
          const supportsImagePredict =
            methods.includes('predict') && (idLow.includes('imagen') || idLow.includes('image'));
          if (!supportsGenerate && !supportsImagePredict) continue;

          seen.add(id);
          const caps = defaultModelCapabilityParser.parseFromGeminiRaw(raw);
          const tags: string[] = [];
          if (caps.supportsImageGen) tags.push('image');
          if (caps.supportsThinking) tags.push('pro');

          models.push({
            id,
            provider: 'gemini',
            name:
              typeof raw.displayName === 'string' && raw.displayName.trim()
                ? raw.displayName.trim()
                : id,
            contextLength: caps.contextLength,
            description:
              typeof raw.description === 'string' && raw.description.trim()
                ? raw.description.trim()
                : undefined,
            tags,
            capabilities: caps,
          });
        }

        if (!json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }

      models.sort((a, b) => a.id.localeCompare(b.id));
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
        error: err instanceof Error ? err.message : 'Gemini-Katalogabruf fehlgeschlagen',
      };
    }
  }

  public async pruefeEinzelModell(modelId: string): Promise<ModelCapabilityProfile | null> {
    const apiKey = this.holeApiKey();
    const sauberId = modelId.replace(/^models\//i, '').trim();
    if (!apiKey || !sauberId) return null;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(sauberId)}`,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (!res.ok) return null;
      const raw = (await res.json()) as Record<string, unknown>;
      return defaultModelCapabilityParser.parseFromGeminiRaw(raw);
    } catch {
      return null;
    }
  }
}
