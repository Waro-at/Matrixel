import { defaultModelCapabilityRegistry } from '../../core/models/ModelCapabilityRegistry';
import type { EngineProfile, LocalModelInfo } from '../../types/chat';
import { getFirebaseAuthHeaders } from '../../firebase';
import { nativeFetch } from '../nativeHttp';
import { isNativeApp } from '../secureKeyStore';
import { GEMINI_CLOUD_MODELS } from './cloudModelCatalogData';

export const OLLAMA_PRIMARY_URL_STORAGE_KEY = 'ollamaBaseUrl';
export const OLLAMA_FALLBACK_URL_STORAGE_KEY = 'ollamaFallbackUrl';

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getLocalProfileUrls(profile: EngineProfile): {
  primaryUrl: string;
  fallbackUrl: string;
} {
  let storedPrimary = '';
  let storedFallback = '';
  if (profile.provider === 'ollama' && typeof window !== 'undefined') {
    try {
      storedPrimary = window.localStorage.getItem(OLLAMA_PRIMARY_URL_STORAGE_KEY) || '';
      storedFallback = window.localStorage.getItem(OLLAMA_FALLBACK_URL_STORAGE_KEY) || '';
    } catch {
      // Ignore storage access errors
    }
  }
  const primaryUrl = normalizeBaseUrl(profile.baseUrl || storedPrimary || '');
  const rawFallback =
    profile.fallbackBaseUrl !== undefined ? profile.fallbackBaseUrl : storedFallback;
  const fallbackUrl = normalizeBaseUrl(rawFallback || '');
  return {
    primaryUrl,
    fallbackUrl: fallbackUrl && fallbackUrl !== primaryUrl ? fallbackUrl : '',
  };
}

export type LocalRouteKind = 'primary' | 'fallback';

export interface ResolvedLocalRouteInfo {
  profileId: string;
  route: LocalRouteKind;
  url: string;
  resolvedAt: number;
}

const LOCAL_ROUTE_STICKY_TTL_MS = 5 * 60 * 1000;
const LOCAL_FAILOVER_PROBE_TIMEOUT_MS = 1500;

interface CachedLocalRoute {
  cacheKey: string;
  info: ResolvedLocalRouteInfo;
  expiresAt: number;
}

const localRouteCacheByProfile = new Map<string, CachedLocalRoute>();
const localRouteListeners = new Set<() => void>();

function notifyLocalRouteListeners(): void {
  for (const listener of localRouteListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeLocalRouteChange(listener: () => void): () => void {
  localRouteListeners.add(listener);
  return () => {
    localRouteListeners.delete(listener);
  };
}

export function getActiveLocalRouteInfo(profileId: string): ResolvedLocalRouteInfo | null {
  const entry = localRouteCacheByProfile.get(profileId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    localRouteCacheByProfile.delete(profileId);
    return null;
  }
  return entry.info;
}

export function clearLocalRouteCache(profileId?: string): void {
  if (profileId) {
    if (localRouteCacheByProfile.delete(profileId)) {
      notifyLocalRouteListeners();
    }
    return;
  }
  if (localRouteCacheByProfile.size > 0) {
    localRouteCacheByProfile.clear();
    notifyLocalRouteListeners();
  }
}

function recordLocalRouteSuccess(
  profile: EngineProfile,
  route: LocalRouteKind,
  url: string
): void {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  const cacheKey = `${primaryUrl}|${fallbackUrl}`;
  const prev = localRouteCacheByProfile.get(profile.id);
  const info: ResolvedLocalRouteInfo = {
    profileId: profile.id,
    route,
    url: normalizeBaseUrl(url),
    resolvedAt: Date.now(),
  };
  localRouteCacheByProfile.set(profile.id, {
    cacheKey,
    info,
    expiresAt: Date.now() + LOCAL_ROUTE_STICKY_TTL_MS,
  });
  if (!prev || prev.info.route !== route || prev.info.url !== info.url) {
    notifyLocalRouteListeners();
  }
}

function buildLocalEndpointUrl(cleanBaseUrl: string, endpointPath: string): string {
  const cleanBase = normalizeBaseUrl(cleanBaseUrl);
  if (
    (endpointPath === '/models' || endpointPath === '/chat/completions') &&
    !cleanBase.endsWith('/v1')
  ) {
    return `${cleanBase}/v1${endpointPath}`;
  }
  if (
    (endpointPath === '/v1/models' || endpointPath === '/v1/chat/completions') &&
    cleanBase.endsWith('/v1')
  ) {
    return `${cleanBase}${endpointPath.slice(3)}`;
  }
  return `${cleanBase}${endpointPath}`;
}

function formatBytes(bytes?: number): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

async function probeLocalEndpointReachable(
  profile: EngineProfile,
  baseUrl: string,
  timeoutMs = LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
  parentSignal?: AbortSignal
): Promise<boolean> {
  const cleanBase = normalizeBaseUrl(baseUrl);
  if (!cleanBase) return false;
  const probePath =
    profile.provider === 'ollama'
      ? '/api/tags'
      : cleanBase.endsWith('/v1')
      ? '/models'
      : '/v1/models';
  const probeUrl = `${cleanBase}${probePath}`;
  const headers: Record<string, string> = {};
  if (profile.apiKey && profile.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${profile.apiKey.trim()}`;
  }

  const probeController = new AbortController();
  const onParentAbort = () => probeController.abort();
  if (parentSignal) {
    if (parentSignal.aborted) return false;
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => probeController.abort(), timeoutMs);

  try {
    if (profile.transport === 'server-proxy') {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/local-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          targetUrl: probeUrl,
          method: 'GET',
          headers,
          connectTimeoutMs: timeoutMs,
        }),
        signal: probeController.signal,
      });
      return res.status !== 502 && res.status !== 504 && res.status >= 100 && res.status < 500;
    }

    const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
    const res = useNativeHttp
      ? await nativeFetch(probeUrl, {
          method: 'GET',
          headers,
          signal: probeController.signal,
          connectTimeout: timeoutMs,
          readTimeout: timeoutMs,
        })
      : await fetch(probeUrl, {
          method: 'GET',
          headers,
          signal: probeController.signal,
        });
    return res.status >= 100 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export async function resolveActiveOllamaUrl(
  profile: EngineProfile,
  options?: { forceProbe?: boolean; signal?: AbortSignal }
): Promise<{ baseUrl: string; route: LocalRouteKind }> {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  if (!primaryUrl && fallbackUrl) {
    recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
    return { baseUrl: fallbackUrl, route: 'fallback' };
  }
  if (!fallbackUrl) {
    return { baseUrl: primaryUrl, route: 'primary' };
  }

  const cacheKey = `${primaryUrl}|${fallbackUrl}`;
  const cached = localRouteCacheByProfile.get(profile.id);
  if (
    !options?.forceProbe &&
    cached &&
    cached.cacheKey === cacheKey &&
    Date.now() < cached.expiresAt
  ) {
    return { baseUrl: cached.info.url, route: cached.info.route };
  }

  // Server-proxy handles atomic primary->fallback in a single hop when no probe was forced;
  // for browser-direct / native-direct (or forced test), probe primary with 1500 ms timeout first.
  const primaryReachable = await probeLocalEndpointReachable(
    profile,
    primaryUrl,
    LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
    options?.signal
  );
  if (primaryReachable) {
    recordLocalRouteSuccess(profile, 'primary', primaryUrl);
    return { baseUrl: primaryUrl, route: 'primary' };
  }

  const fallbackReachable = await probeLocalEndpointReachable(
    profile,
    fallbackUrl,
    4000,
    options?.signal
  );
  if (fallbackReachable) {
    recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
    return { baseUrl: fallbackUrl, route: 'fallback' };
  }

  // Neither probe succeeded — return fallback last or primary so error reporting uses meaningful target
  return { baseUrl: primaryUrl, route: 'primary' };
}

function isNetworkOrGatewayError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  const lower = err.message.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('unable to resolve host') ||
    lower.includes('failed to connect') ||
    lower.includes('connectexception') ||
    lower.includes('timeout') ||
    lower.includes('nicht erreichbar') ||
    lower.includes('aborted')
  );
}

async function executeSingleTargetFetch(
  profile: EngineProfile,
  cleanBase: string,
  path: string,
  method: 'GET' | 'POST',
  payload?: unknown,
  signal?: AbortSignal,
  fallbackBaseForProxy?: string
): Promise<Response> {
  const targetUrl = buildLocalEndpointUrl(cleanBase, path);
  const fallbackTargetUrl = fallbackBaseForProxy
    ? buildLocalEndpointUrl(fallbackBaseForProxy, path)
    : undefined;

  const headers: Record<string, string> = {};
  if (profile.apiKey && profile.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${profile.apiKey.trim()}`;
  }

  if (profile.transport === 'server-proxy') {
    const authHeaders = await getFirebaseAuthHeaders();
    return fetch('/api/local-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        targetUrl,
        ...(fallbackTargetUrl && fallbackTargetUrl !== targetUrl
          ? {
              fallbackUrl: fallbackTargetUrl,
              connectTimeoutMs: LOCAL_FAILOVER_PROBE_TIMEOUT_MS,
            }
          : {}),
        method,
        headers,
        payload,
      }),
      signal,
    });
  }

  const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
  const reqHeaders =
    method === 'POST' ? { 'Content-Type': 'application/json', ...headers } : headers;
  const reqBody = method === 'POST' ? JSON.stringify(payload) : undefined;

  if (useNativeHttp) {
    return nativeFetch(targetUrl, {
      method,
      headers: reqHeaders,
      body: reqBody,
      signal,
    });
  }
  return fetch(targetUrl, {
    method,
    headers: reqHeaders,
    body: reqBody,
    signal,
  });
}

export async function fetchTarget(
  profile: EngineProfile,
  path: string,
  method: 'GET' | 'POST',
  payload?: unknown,
  signal?: AbortSignal,
  options?: { forceProbe?: boolean }
): Promise<Response> {
  const { primaryUrl, fallbackUrl } = getLocalProfileUrls(profile);
  const hasFallback = Boolean(fallbackUrl && fallbackUrl !== primaryUrl);

  // When using server-proxy without an active sticky fallback, let server.ts do atomic 1500ms failover if no forceProbe
  let chosenBase = primaryUrl;
  let chosenRoute: LocalRouteKind = 'primary';

  if (hasFallback) {
    const cached = !options?.forceProbe ? getActiveLocalRouteInfo(profile.id) : null;
    if (cached && (cached.url === primaryUrl || cached.url === fallbackUrl)) {
      chosenBase = cached.url;
      chosenRoute = cached.route;
    } else if (profile.transport !== 'server-proxy' || options?.forceProbe) {
      const resolved = await resolveActiveOllamaUrl(profile, {
        forceProbe: options?.forceProbe,
        signal,
      });
      chosenBase = resolved.baseUrl;
      chosenRoute = resolved.route;
    }
  }

  const proxyFallbackBase =
    profile.transport === 'server-proxy' && hasFallback && chosenRoute === 'primary'
      ? fallbackUrl
      : undefined;

  try {
    const res = await executeSingleTargetFetch(
      profile,
      chosenBase,
      path,
      method,
      payload,
      signal,
      proxyFallbackBase
    );

    // If proxy failed over cleanly to fallback, record the fallback route!
    const proxyResolvedRoute = res.headers.get('X-Matrixel-Resolved-Route');
    if (proxyResolvedRoute === 'fallback' && fallbackUrl) {
      recordLocalRouteSuccess(profile, 'fallback', fallbackUrl);
      return res;
    }

    // If proxy returned 502 while fallback was NOT yet tried in this call (e.g. sticky fallback went stale)
    if (res.status === 502 && hasFallback) {
      const altRoute: LocalRouteKind = chosenRoute === 'primary' ? 'fallback' : 'primary';
      const altBase = altRoute === 'fallback' ? fallbackUrl : primaryUrl;
      if (altBase && altBase !== chosenBase) {
        const retryRes = await executeSingleTargetFetch(
          profile,
          altBase,
          path,
          method,
          payload,
          signal
        );
        if (retryRes.status !== 502) {
          recordLocalRouteSuccess(profile, altRoute, altBase);
          return retryRes;
        }
      }
    }

    if (res.status < 500) {
      recordLocalRouteSuccess(profile, chosenRoute, chosenBase);
    }
    return res;
  } catch (err: unknown) {
    if (signal?.aborted) throw err;

    // If cached/primary connection dropped, automatically try the alternate route once
    if (hasFallback && isNetworkOrGatewayError(err)) {
      const altRoute: LocalRouteKind = chosenRoute === 'primary' ? 'fallback' : 'primary';
      const altBase = altRoute === 'fallback' ? fallbackUrl : primaryUrl;
      if (altBase && altBase !== chosenBase) {
        try {
          const retryRes = await executeSingleTargetFetch(
            profile,
            altBase,
            path,
            method,
            payload,
            signal
          );
          if (retryRes.status < 500) {
            recordLocalRouteSuccess(profile, altRoute, altBase);
          }
          return retryRes;
        } catch {
          // Fall through to helpful error formatting below
        }
      }
    }

    const cleanBase = normalizeBaseUrl(chosenBase || primaryUrl);
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    const raw = err instanceof Error ? err.message : String(err);
    const lower = raw.toLowerCase();
    const useNativeHttp = profile.transport === 'native-direct' || isNativeApp();
    if (
      lower.includes('failed to fetch') ||
      lower.includes('networkerror') ||
      lower.includes('load failed') ||
      lower.includes('unable to resolve host') ||
      lower.includes('failed to connect') ||
      lower.includes('connectexception') ||
      lower.includes('timeout')
    ) {
      const triedLabel = hasFallback
        ? `${primaryUrl} (und Fallback ${fallbackUrl})`
        : cleanBase;
      if (useNativeHttp && isNativeApp()) {
        throw new Error(
          `Server unter ${triedLabel} nicht erreichbar. Prüfe WLAN/VPN-Verbindung (Tailscale, NetBird, WireGuard, ZeroTier), Port-Freigabe und ob Ollama/LM Studio auf dem PC läuft (OLLAMA_HOST=0.0.0.0).`
        );
      }
      const inIframe =
        typeof window !== 'undefined' &&
        (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();
      const isHttpsToHttp =
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        cleanBase.startsWith('http://');
      const hints = [
        `Server unter ${triedLabel} vom Browser blockiert oder nicht erreichbar.`,
        '1) In Ollama CORS setzen (OLLAMA_ORIGINS="*").',
        isHttpsToHttp
          ? '2) In Chrome/Chromium links neben der Adressleiste „Zugriff auf lokales Netzwerk“ zulassen (Firefox blockiert http://localhost aus https://-Seiten meist).'
          : '2) Prüfe, ob Ollama läuft.',
        ...(inIframe ? ['3) Matrixel im eigenen Tab öffnen.'] : []),
      ];
      throw new Error(hints.join(' '));
    }
    throw err;
  }
}

export async function discoverLocalModels(
  profile: EngineProfile,
  options?: { forceProbe?: boolean }
): Promise<{
  models: LocalModelInfo[];
  latencyMs: number;
  resolvedRoute?: LocalRouteKind;
  resolvedUrl?: string;
}> {
  if (profile.provider === 'gemini') {
    return {
      models: GEMINI_CLOUD_MODELS,
      latencyMs: 0,
    };
  }

  const start = performance.now();

  if (profile.provider === 'ollama') {
    const res = await fetchTarget(profile, '/api/tags', 'GET', undefined, undefined, options);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text || 'Ollama nicht erreichbar'}`);
    }
    const data = (await res.json()) as {
      models?: Array<{
        name: string;
        size?: number;
        details?: { parameter_size?: string; quantization_level?: string };
      }>;
    };
    const models: LocalModelInfo[] = (data.models ?? []).map((m) => ({
      id: m.name,
      name: m.name,
      sizeLabel: formatBytes(m.size),
      parameterSize: m.details?.parameter_size,
      quantization: m.details?.quantization_level,
    }));
    // Non-blocking Hintergrund-Abruf der echten Ollama-Capabilities via /api/show
    const uncached = models.filter((m) => {
      const ex = defaultModelCapabilityRegistry.getExact('ollama', m.id);
      return !ex || ex.source !== 'provider_api';
    });
    if (uncached.length > 0) {
      void Promise.allSettled(
        uncached.slice(0, 24).map(async (m) => {
          const showRes = await fetchTarget(profile, '/api/show', 'POST', { model: m.id });
          if (!showRes.ok) return;
          const showPayload = (await showRes.json().catch(() => null)) as Record<string, unknown> | null;
          if (!showPayload) return;
          const caps = defaultModelCapabilityRegistry.parseFromOllamaShow(m.id, showPayload);
          defaultModelCapabilityRegistry.register(caps, false);
        })
      ).then(() => {
        const collected = uncached
          .map((m) => defaultModelCapabilityRegistry.getExact('ollama', m.id))
          .filter((c): c is NonNullable<typeof c> => Boolean(c));
        if (collected.length > 0) defaultModelCapabilityRegistry.registerMany(collected);
      });
    }

    const activeRoute = getActiveLocalRouteInfo(profile.id);
    return {
      models,
      latencyMs: Math.round(performance.now() - start),
      resolvedRoute: activeRoute?.route ?? 'primary',
      resolvedUrl: activeRoute?.url ?? normalizeBaseUrl(profile.baseUrl),
    };
  }

  // OpenAI-compatible (/v1/models)
  const cleanBase = normalizeBaseUrl(profile.baseUrl);
  const modelsPath = cleanBase.endsWith('/v1') ? '/models' : '/v1/models';
  const res = await fetchTarget(profile, modelsPath, 'GET', undefined, undefined, options);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || 'Lokaler OpenAI-Server nicht erreichbar'}`);
  }
  const data = (await res.json()) as {
    data?: Array<{ id: string; owned_by?: string }>;
  };
  const models: LocalModelInfo[] = (data.data ?? []).map((m) => ({
    id: m.id,
    name: m.id,
    parameterSize: m.owned_by && m.owned_by !== 'library' ? m.owned_by : undefined,
  }));
  const activeRoute = getActiveLocalRouteInfo(profile.id);
  return {
    models,
    latencyMs: Math.round(performance.now() - start),
    resolvedRoute: activeRoute?.route ?? 'primary',
    resolvedUrl: activeRoute?.url ?? cleanBase,
  };
}

export interface LocalEngineRouterOptions {
  stickyTtlMs?: number;
  failoverProbeTimeoutMs?: number;
}

/**
 * OOP-Router für lokale KI-Engines (LAN/VPN-Failover, Sticky-Route-Cache & Modell-Discovery).
 */
export class LocalEngineRouter {
  public readonly stickyTtlMs: number;
  public readonly failoverProbeTimeoutMs: number;

  constructor(options: LocalEngineRouterOptions = {}) {
    this.stickyTtlMs = options.stickyTtlMs ?? LOCAL_ROUTE_STICKY_TTL_MS;
    this.failoverProbeTimeoutMs = options.failoverProbeTimeoutMs ?? LOCAL_FAILOVER_PROBE_TIMEOUT_MS;
  }

  public getProfileUrls(...args: Parameters<typeof getLocalProfileUrls>) {
    return getLocalProfileUrls(...args);
  }

  public subscribeRouteChange(...args: Parameters<typeof subscribeLocalRouteChange>) {
    return subscribeLocalRouteChange(...args);
  }

  public getActiveRouteInfo(...args: Parameters<typeof getActiveLocalRouteInfo>) {
    return getActiveLocalRouteInfo(...args);
  }

  public clearRouteCache(...args: Parameters<typeof clearLocalRouteCache>) {
    return clearLocalRouteCache(...args);
  }

  public resolveActiveOllamaUrl(...args: Parameters<typeof resolveActiveOllamaUrl>) {
    return resolveActiveOllamaUrl(...args);
  }

  public fetchTarget(...args: Parameters<typeof fetchTarget>) {
    return fetchTarget(...args);
  }

  public discoverModels(...args: Parameters<typeof discoverLocalModels>) {
    return discoverLocalModels(...args);
  }
}

export const defaultLocalEngineRouter = new LocalEngineRouter();

export const fetchLocalTarget = fetchTarget;
