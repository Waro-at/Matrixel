import { Capacitor, CapacitorHttp, type HttpHeaders } from '@capacitor/core';

export interface NativeFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  data?: unknown;
  signal?: AbortSignal;
  connectTimeout?: number;
  readTimeout?: number;
}

function normalizeResponseHeaders(raw?: HttpHeaders): Headers {
  const headers = new Headers();
  if (!raw || typeof raw !== 'object') return headers;
  for (const [key, val] of Object.entries(raw)) {
    if (!key || val === undefined || val === null) continue;
    try {
      headers.set(key, Array.isArray(val) ? val.join(', ') : String(val));
    } catch {
      // Ignore malformed header entries from native bridge
    }
  }
  return headers;
}

function serializeNativeResponseData(data: unknown): string {
  if (data === null || data === undefined) return '';
  if (typeof data === 'string') return data;
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

/**
 * Performs HTTP requests explicitly through Capacitor's native HTTP bridge on Android/iOS
 * (`CapacitorHttp.request`) even when global `CapacitorHttp.enabled` is `false`.
 * This bypasses WebView CORS for AI APIs and local/Tailscale servers while keeping
 * global `window.fetch` and `XMLHttpRequest` untouched for Firebase Auth & Firestore.
 */
export async function nativeFetch(url: string, init: NativeFetchInit = {}): Promise<Response> {
  const {
    method = 'GET',
    headers = {},
    body,
    data,
    signal,
    connectTimeout = 30_000,
    readTimeout = 300_000,
  } = init;

  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  let isNative = false;
  try {
    isNative = Capacitor.isNativePlatform();
  } catch {
    isNative = false;
  }

  if (!isNative) {
    const webBody =
      body !== undefined
        ? body
        : data !== undefined
        ? typeof data === 'string'
          ? data
          : JSON.stringify(data)
        : undefined;
    return fetch(url, {
      method,
      headers,
      body: webBody,
      signal,
    });
  }

  const requestData = data !== undefined ? data : body;
  const requestPromise = CapacitorHttp.request({
    url,
    method: method.toUpperCase(),
    headers,
    ...(requestData !== undefined ? { data: requestData } : {}),
    connectTimeout,
    readTimeout,
    responseType: 'text',
  });

  let abortListener: (() => void) | undefined;
  const capRes = await (signal
    ? new Promise<Awaited<typeof requestPromise>>((resolve, reject) => {
        abortListener = () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        };
        signal.addEventListener('abort', abortListener, { once: true });
        requestPromise.then(resolve, reject);
      }).finally(() => {
        if (abortListener) {
          signal.removeEventListener('abort', abortListener);
        }
      })
    : requestPromise);

  const status = typeof capRes.status === 'number' ? capRes.status : 0;
  if (status < 100 || status > 599) {
    throw new TypeError(`Failed to fetch (HTTP ${status || 'network error'})`);
  }

  const resHeaders = normalizeResponseHeaders(capRes.headers);
  const hasNullBodyStatus = status === 204 || status === 205 || status === 304;
  const responseBody = hasNullBodyStatus ? null : serializeNativeResponseData(capRes.data);

  return new Response(responseBody, {
    status,
    headers: resHeaders,
  });
}
