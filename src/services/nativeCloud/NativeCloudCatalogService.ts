// Matrixel Native Cloud — OOP Katalog- & API-Key-Test-Service
import type { CloudProviderId } from '../../types/chat';
import { CloudModelCatalogPolicy } from '../../core/models/CloudModelCatalogPolicy';
import { nativeFetch } from '../nativeHttp';
import { getApiKey, normalizeSecureProvider, type SecureKeyProvider } from '../secureKeyStore';
import { GEMINI_REST_BASE, getExternalProviderMeta } from './nativeCloudTypes';
import {
  formatExternalCloudError,
  formatGeminiErrorMessage,
  requireNativeKey,
} from './NativeCloudHelpers';

export async function testNativeCloudApiKey(
  provider: SecureKeyProvider,
  overrideKey?: string
): Promise<{ ok: boolean; message: string; modelCount?: number }> {
  const canonical = normalizeSecureProvider(provider);
  const key = overrideKey?.trim() || (await getApiKey(canonical));
  if (!key) {
    return { ok: false, message: 'Kein API-Schlüssel eingegeben oder gespeichert.' };
  }

  try {
    const startedAt = performance.now();
    if (canonical === 'gemini') {
      const res = await nativeFetch(`${GEMINI_REST_BASE}?pageSize=10`, {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        return {
          ok: false,
          message: formatGeminiErrorMessage(new Error(`HTTP ${res.status}: ${raw}`), {
            requestedModel: 'Gemini',
          }),
        };
      }
      const json = (await res.json().catch(() => ({}))) as { models?: unknown[] };
      const latency = Math.round(performance.now() - startedAt);
      const count = Array.isArray(json.models) ? json.models.length : 0;
      return {
        ok: true,
        modelCount: count,
        message: `Schlüssel gültig (${latency} ms · Gemini API erreichbar).`,
      };
    }

    const meta = getExternalProviderMeta(canonical);
    const headers: Record<string, string> = {};
    if (canonical === 'anthropic') {
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
    } else {
      headers['Authorization'] = `Bearer ${key}`;
    }
    if (canonical === 'openrouter') {
      headers['HTTP-Referer'] = 'https://matrixel.app';
      headers['X-Title'] = 'Matrixel';
    }

    const probeUrl =
      canonical === 'openrouter' ? CloudModelCatalogPolicy.OPENROUTER_AUTH_KEY_URL : meta.modelsUrl;
    const res = await nativeFetch(probeUrl, { method: 'GET', headers });
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      return {
        ok: false,
        message: formatExternalCloudError(meta.label, res.status, raw),
      };
    }
    const json = (await res.json().catch(() => ({}))) as { data?: unknown };
    const latency = Math.round(performance.now() - startedAt);
    if (canonical === 'openrouter') {
      return {
        ok: true,
        message: CloudModelCatalogPolicy.formatOpenRouterAuthSuccess(latency, json),
      };
    }
    const count = Array.isArray(json.data) ? json.data.length : 0;
    return {
      ok: true,
      modelCount: count,
      message: `Schlüssel gültig (${latency} ms · ${count > 0 ? `${count} Modelle gefunden` : `${meta.label} bereit`}).`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Verbindungstest fehlgeschlagen: ${err.message}`
          : 'Verbindungstest fehlgeschlagen.',
    };
  }
}

export async function fetchNativeGeminiModels(): Promise<
  Array<{ id: string; name: string; contextLength?: number; description?: string; tags?: string[] }>
> {
  const apiKey = await requireNativeKey('gemini');
  const collected: Array<{
    id: string;
    name: string;
    contextLength?: number;
    description?: string;
    tags?: string[];
  }> = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;

  for (let page = 0; page < 4; page += 1) {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (pageToken) qs.set('pageToken', pageToken);
    const upstream = await nativeFetch(`${GEMINI_REST_BASE}?${qs.toString()}`, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      throw new Error(
        formatGeminiErrorMessage(new Error(`HTTP ${upstream.status}: ${errText}`), {
          requestedModel: 'Gemini',
        })
      );
    }

    const json = (await upstream.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
      nextPageToken?: string;
    };

    const rawList = Array.isArray(json.models) ? json.models : [];
    for (const m of rawList) {
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      const id = typeof m.name === 'string' ? m.name.replace(/^models\//i, '').trim() : '';
      if (!id || seen.has(id)) continue;
      const idLow = id.toLowerCase();
      const supportsGenerate = methods.includes('generateContent');
      const supportsImagePredict =
        methods.includes('predict') && (idLow.includes('imagen') || idLow.includes('image'));
      if (!supportsGenerate && !supportsImagePredict) {
        continue;
      }
      seen.add(id);
      const tags: string[] = [];
      if (/imagen|-image|image-generation/i.test(id)) {
        tags.push('image');
      }
      collected.push({
        id,
        name: (typeof m.displayName === 'string' && m.displayName.trim()) || id,
        contextLength: typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : undefined,
        description:
          typeof m.description === 'string' && m.description.trim()
            ? m.description.trim()
            : undefined,
        tags,
      });
    }

    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }

  return collected.sort((a, b) => a.id.localeCompare(b.id));
}

export async function fetchNativeCloudProviderModels(
  provider: Exclude<CloudProviderId, 'gemini'>
): Promise<Array<{ id: string; name: string; contextLength?: number; tags?: string[]; priceHint?: string }>> {
  const apiKey = await requireNativeKey(provider);
  const meta = getExternalProviderMeta(provider);

  const headers: Record<string, string> = {};
  if (provider === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://matrixel.app';
    headers['X-Title'] = 'Matrixel';
  }

  const upstreamPromise = nativeFetch(meta.modelsUrl, { method: 'GET', headers });
  const openRouterImagePromise =
    provider === 'openrouter'
      ? nativeFetch(CloudModelCatalogPolicy.OPENROUTER_IMAGE_MODELS_URL, {
          method: 'GET',
          headers,
        }).catch(() => null)
      : Promise.resolve(null);

  const [upstream, openRouterImgRes] = await Promise.all([
    upstreamPromise,
    openRouterImagePromise,
  ]);

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => '');
    throw new Error(formatExternalCloudError(meta.label, upstream.status, errText));
  }

  const json = await upstream.json();
  const imgJson =
    openRouterImgRes && openRouterImgRes.ok
      ? await openRouterImgRes.json().catch(() => null)
      : null;

  return CloudModelCatalogPolicy.buildNormalizedCatalog(provider, json, imgJson);
}

