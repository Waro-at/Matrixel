import { nativeFetch } from '../../services/nativeHttp';
import { getApiKey, isNativeApp } from '../../services/secureKeyStore';
import type { EaselCloudProvider, EaselDatabase, EaselLocalProtocol } from './easelTypes';

const IDB_NAME = 'matrixel_easel_media_idb_v1';
const IDB_STORE = 'media';
const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OR_MODEL_ARCH_STORAGE_KEY = 'matrixel_or_model_arch_v1';

interface OpenRouterModelArchInfo {
  in: string[];
  out: string[];
}

let memoryOrArchMap: Record<string, OpenRouterModelArchInfo> | null = null;
let orArchFetchPromise: Promise<Record<string, OpenRouterModelArchInfo>> | null = null;

function readStoredOrArchMap(): Record<string, OpenRouterModelArchInfo> {
  if (memoryOrArchMap) return memoryOrArchMap;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(OR_MODEL_ARCH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, OpenRouterModelArchInfo>;
        if (parsed && typeof parsed === 'object') {
          memoryOrArchMap = parsed;
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }
  return {};
}

function updateStoredOrArchEntry(modelId: string, patch: Partial<OpenRouterModelArchInfo>): void {
  const key = modelId.trim().toLowerCase();
  if (!key) return;
  const map = { ...readStoredOrArchMap() };
  const prev = map[key] || { in: ['text'], out: ['image'] };
  map[key] = {
    in: patch.in ?? prev.in,
    out: patch.out ?? prev.out,
  };
  memoryOrArchMap = map;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OR_MODEL_ARCH_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  }
}

async function resolveOpenRouterModelArch(modelId: string): Promise<OpenRouterModelArchInfo | null> {
  const key = modelId.trim().toLowerCase();
  const current = readStoredOrArchMap();
  if (current[key]) return current[key];

  if (!orArchFetchPromise) {
    orArchFetchPromise = (async () => {
      try {
        const res = await nativeFetch('https://openrouter.ai/api/v1/models?output_modalities=all', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return readStoredOrArchMap();
        const json = (await res.json()) as { data?: Array<any> };
        const nextMap: Record<string, OpenRouterModelArchInfo> = { ...readStoredOrArchMap() };
        for (const item of json?.data ?? []) {
          if (!item || typeof item.id !== 'string') continue;
          const arch = item.architecture;
          if (!arch) continue;
          const rawIn = Array.isArray(arch.input_modalities)
            ? arch.input_modalities.map((x: unknown) => String(x).toLowerCase())
            : [];
          const rawOut = Array.isArray(arch.output_modalities)
            ? arch.output_modalities.map((x: unknown) => String(x).toLowerCase())
            : [];
          const modStr = String(arch.modality || '').toLowerCase();
          if (rawIn.length === 0 && modStr.includes('->')) {
            const left = modStr.split('->')[0] || '';
            if (left.includes('text')) rawIn.push('text');
            if (left.includes('image')) rawIn.push('image');
          }
          if (rawOut.length === 0 && modStr.includes('->')) {
            const right = modStr.split('->')[1] || '';
            if (right.includes('image')) rawOut.push('image');
            if (right.includes('text')) rawOut.push('text');
          }
          if (rawIn.length > 0 || rawOut.length > 0) {
            nextMap[item.id.trim().toLowerCase()] = {
              in: Array.from(new Set(rawIn)),
              out: Array.from(new Set(rawOut)),
            };
          }
        }
        memoryOrArchMap = nextMap;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(OR_MODEL_ARCH_STORAGE_KEY, JSON.stringify(nextMap));
          } catch {
            // ignore
          }
        }
        return nextMap;
      } catch {
        return readStoredOrArchMap();
      } finally {
        orArchFetchPromise = null;
      }
    })();
  }

  const fetchedMap = await orArchFetchPromise;
  return fetchedMap[key] || null;
}

interface StoredLocalMedia {
  mediaId: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
}

const memoryBlobUrlCache = new Map<string, string>();

export function getCachedEaselMediaBlobUrl(mediaId?: string): string | undefined {
  if (!mediaId) return undefined;
  return memoryBlobUrlCache.get(mediaId);
}

export async function ensureEaselMediaBlobUrl(mediaId?: string): Promise<string | undefined> {
  if (!mediaId) return undefined;
  const cached = memoryBlobUrlCache.get(mediaId);
  if (cached) return cached;
  const loaded = await readLocalMediaBase64(mediaId);
  if (!loaded?.base64) return undefined;
  const url = base64ToBlobUrl(loaded.base64, loaded.mimeType);
  memoryBlobUrlCache.set(mediaId, url);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('matrixel:vault-media-ready'));
  }
  return url;
}


function openMediaIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB nicht verfügbar'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'mediaId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB Fehler'));
  });
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType || 'image/png' });
  return URL.createObjectURL(blob);
}

async function measureImageDimensions(dataOrBlobUrl: string): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined') return { width: 1024, height: 1024 };
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1024, height: img.naturalHeight || 1024 });
    img.onerror = () => resolve({ width: 1024, height: 1024 });
    img.src = dataOrBlobUrl;
  });
}

export async function saveMediaLocallyIdb(
  rawBase64: string,
  mimeType = 'image/png'
): Promise<{ mediaId: string; previewUrl: string; width: number; height: number }> {
  const clean = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
  const mediaId = `idb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const previewUrl = base64ToBlobUrl(clean, mimeType);
  const dims = await measureImageDimensions(previewUrl);
  memoryBlobUrlCache.set(mediaId, previewUrl);

  try {
    const db = await openMediaIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const rec: StoredLocalMedia = {
        mediaId,
        base64: clean,
        mimeType,
        width: dims.width,
        height: dims.height,
        createdAt: Date.now(),
      };
      tx.objectStore(IDB_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback als Data-URL falls IndexedDB gesperrt wäre
    const dataUrl = `data:${mimeType};base64,${clean}`;
    memoryBlobUrlCache.set(mediaId, dataUrl);
    return { mediaId, previewUrl: dataUrl, width: dims.width, height: dims.height };
  }
  return { mediaId, previewUrl, width: dims.width, height: dims.height };
}

export async function readLocalMediaBase64(
  mediaId: string,
  fallbackPreviewUrl?: string
): Promise<{ base64: string; mimeType: string } | null> {
  if (mediaId.startsWith('idb_')) {
    try {
      const db = await openMediaIdb();
      const rec = await new Promise<StoredLocalMedia | undefined>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const r = tx.objectStore(IDB_STORE).get(mediaId);
        r.onsuccess = () => resolve(r.result as StoredLocalMedia | undefined);
        r.onerror = () => resolve(undefined);
      });
      if (rec?.base64) {
        return { base64: rec.base64, mimeType: rec.mimeType || 'image/png' };
      }
    } catch {
      // ignore
    }
  }
  if (fallbackPreviewUrl) {
    try {
      if (fallbackPreviewUrl.startsWith('data:')) {
        const comma = fallbackPreviewUrl.indexOf(',');
        const mm = fallbackPreviewUrl.match(/^data:([^;]+);base64,/);
        return { base64: fallbackPreviewUrl.slice(comma + 1), mimeType: mm?.[1] || 'image/png' };
      }
      const res = await fetch(fallbackPreviewUrl);
      if (res.ok) {
        const buf = new Uint8Array(await res.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 8192) {
          bin += String.fromCharCode(...buf.subarray(i, i + 8192));
        }
        return { base64: btoa(bin), mimeType: res.headers.get('content-type') || 'image/png' };
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function hydrateEaselDbBlobUrls(db: EaselDatabase): Promise<EaselDatabase> {
  const needsHydration =
    db.threads.some((t) => t.versions.some((v) => v.mediaId?.startsWith('idb_'))) ||
    db.referenceCards.some((c) => c.mediaId?.startsWith('idb_'));
  if (!needsHydration) return db;

  const resolveUrl = async (mediaId?: string, currentUrl?: string): Promise<string | undefined> => {
    if (!mediaId || !mediaId.startsWith('idb_')) return currentUrl;
    const cached = memoryBlobUrlCache.get(mediaId);
    if (cached) return cached;
    const loaded = await readLocalMediaBase64(mediaId);
    if (!loaded) return currentUrl;
    const url = base64ToBlobUrl(loaded.base64, loaded.mimeType);
    memoryBlobUrlCache.set(mediaId, url);
    return url;
  };

  const nextThreads = await Promise.all(
    db.threads.map(async (t) => ({
      ...t,
      versions: await Promise.all(
        t.versions.map(async (v) => ({
          ...v,
          previewUrl: (await resolveUrl(v.mediaId, v.previewUrl)) || v.previewUrl,
        }))
      ),
    }))
  );

  const nextRefs = await Promise.all(
    db.referenceCards.map(async (c) => ({
      ...c,
      previewUrl: await resolveUrl(c.mediaId, c.previewUrl),
    }))
  );

  return { ...db, threads: nextThreads, referenceCards: nextRefs };
}

async function hasLocalBackendServer(): Promise<boolean> {
  if (isNativeApp()) return false;
  try {
    const r = await fetch('/api/easel/db', {
      headers: { 'X-Requested-With': 'Matrixel' },
      signal: AbortSignal.timeout(1800),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function importMediaUniversal(
  base64: string,
  mimeType = 'image/png'
): Promise<{ mediaId: string; previewUrl: string; width: number; height: number }> {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  if (await hasLocalBackendServer()) {
    const r = await fetch('/api/easel/import-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ dataBase64: clean, base64: clean, mimeType }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'Import fehlgeschlagen');
    const dims = await measureImageDimensions(j.previewUrl);
    return {
      mediaId: j.mediaId,
      previewUrl: j.previewUrl,
      width: j.width || dims.width,
      height: j.height || dims.height,
    };
  }
  return saveMediaLocallyIdb(clean, mimeType);
}

function aspectToSize(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9': return { width: 1344, height: 768 };
    case '9:16': return { width: 768, height: 1344 };
    case '4:3': return { width: 1152, height: 896 };
    case '3:4': return { width: 896, height: 1152 };
    case '21:9': return { width: 1536, height: 640 };
    case '2:3': return { width: 832, height: 1216 };
    default: return { width: 1024, height: 1024 };
  }
}

async function resolveBestCloudProviderOnDevice(
  preferred: EaselCloudProvider
): Promise<{ provider: EaselCloudProvider; apiKey: string }> {
  const direct = await getApiKey(preferred);
  if (direct) return { provider: preferred, apiKey: direct };
  for (const cand of ['gemini', 'openrouter', 'openai'] as EaselCloudProvider[]) {
    const k = await getApiKey(cand);
    if (k) return { provider: cand, apiKey: k };
  }
  throw new Error(
    'Kein Cloud-API-Schlüssel auf diesem Gerät hinterlegt. Bitte trage unter ⚙️ Einstellungen → Modelle deinen Gemini-, OpenRouter- oder OpenAI-Schlüssel ein (oder verbinde deinen lokalen Heim-Bildserver per IP).'
  );
}

async function releaseRemoteOllamaVram(ollamaUrl?: string): Promise<void> {
  if (!ollamaUrl) return;
  const base = ollamaUrl.trim().replace(/\/+$/, '');
  try {
    const psRes = await nativeFetch(`${base}/api/ps`, { method: 'GET' });
    if (!psRes.ok) return;
    const psJson = (await psRes.json()) as { models?: Array<{ name?: string; model?: string }> };
    for (const m of psJson.models ?? []) {
      const name = m.model || m.name;
      if (!name) continue;
      await nativeFetch(`${base}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: name, keep_alive: 0 }),
      }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

async function arrayBufferToBase64(ab: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(ab);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}

async function generateDirectGeminiRest(opts: {
  apiKey: string;
  prompt: string;
  aspectRatio: string;
  modelId: string;
  referenceImages: Array<{ mimeType: string; base64: string }>;
}): Promise<{ base64: string; mimeType: string; engineLabel: string }> {
  const allowed = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);
  const safeRatio = allowed.has(opts.aspectRatio) ? opts.aspectRatio : '1:1';
  const cleanRequested = (opts.modelId || '').replace(/^models\//i, '').trim();

  if (/^imagen-/i.test(cleanRequested)) {
    const res = await nativeFetch(`${GEMINI_REST_BASE}/${encodeURIComponent(cleanRequested)}:predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': opts.apiKey,
      },
      body: JSON.stringify({
        instances: [{ prompt: opts.prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio: safeRatio,
          outputOptions: { mimeType: 'image/png' },
        },
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Imagen (${cleanRequested}) HTTP ${res.status}: ${txt.slice(0, 220)}`);
    }
    const json = (await res.json()) as any;
    const pred = json?.predictions?.[0];
    const b64: string | undefined =
      pred?.bytesBase64Encoded || pred?.image?.bytesBase64Encoded || pred?.b64_json;
    if (b64) {
      return {
        base64: b64,
        mimeType: pred?.mimeType || 'image/png',
        engineLabel: `Imagen Cloud · ${cleanRequested}`,
      };
    }
    throw new Error(`Imagen (${cleanRequested}) lieferte kein Bild zurück.`);
  }

  const parts: Array<Record<string, unknown>> = [];
  for (const ref of opts.referenceImages) {
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
  }
  parts.push({ text: opts.prompt });

  const candidates = Array.from(
    new Set([
      cleanRequested && cleanRequested.includes('gemini') ? cleanRequested : 'gemini-2.5-flash-image',
      'gemini-3.1-flash-image-preview',
      'gemini-2.5-flash-image',
      'gemini-2.0-flash-exp-image-generation',
    ])
  );

  let lastErr = 'Gemini lieferte kein Bild zurück.';
  for (const model of candidates) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': opts.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio: safeRatio },
          },
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        lastErr = `Gemini (${model}) HTTP ${res.status}: ${txt.slice(0, 180)}`;
        if (res.status === 404 || res.status === 400) continue;
        throw new Error(lastErr);
      }
      const json = (await res.json()) as any;
      const resParts = json?.candidates?.[0]?.content?.parts ?? [];
      for (const p of resParts) {
        const inline = p?.inlineData || p?.inline_data;
        if (inline?.data) {
          return {
            base64: inline.data,
            mimeType: inline.mimeType || inline.mime_type || 'image/png',
            engineLabel: `Gemini Cloud · ${model}`,
          };
        }
      }
    } catch (e: any) {
      lastErr = e?.message || String(e);
    }
  }
  throw new Error(lastErr);
}

async function generateDirectOpenRouterRest(opts: {
  apiKey: string;
  prompt: string;
  modelId: string;
  aspectRatio: string;
  referenceImages: Array<{ mimeType: string; base64: string }>;
}): Promise<{ base64: string; mimeType: string; engineLabel: string }> {
  const model =
    opts.modelId && opts.modelId.includes('/')
      ? opts.modelId
      : 'black-forest-labs/flux.2-pro';
  const promptText = `${opts.prompt} (Aspect ratio: ${opts.aspectRatio})`;
  const hasReferenceImages = opts.referenceImages.length > 0;
  const contentParts: Array<Record<string, unknown>> = opts.referenceImages.map((ref) => ({
    type: 'image_url',
    image_url: { url: `data:${ref.mimeType};base64,${ref.base64}` },
  }));
  contentParts.push({
    type: 'text',
    text: promptText,
  });

  const arch = await resolveOpenRouterModelArch(model);
  const supportsTextAndImageOut = arch
    ? arch.out.includes('image') && arch.out.includes('text')
    : false;
  const supportsImageInput = arch ? arch.in.includes('image') : true;

  const primaryModalities = supportsTextAndImageOut ? ['image', 'text'] : ['image'];
  const oppositeModalities = supportsTextAndImageOut ? ['image'] : ['image', 'text'];
  const initialTextOnly = !hasReferenceImages || !supportsImageInput;
  const allowedRatios = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '21:9', '2:3', '3:2']);

  const sendOpenRouter = async (
    modalities: string[],
    includeImageConfig: boolean,
    textOnly = false
  ) => {
    const userContent = !hasReferenceImages || textOnly ? promptText : contentParts;
    const bodyPayload: Record<string, unknown> = {
      model,
      modalities,
      messages: [{ role: 'user', content: userContent }],
    };
    if (includeImageConfig && allowedRatios.has(opts.aspectRatio)) {
      bodyPayload.image_config = { aspect_ratio: opts.aspectRatio };
    }
    return nativeFetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opts.apiKey}`,
        'HTTP-Referer': 'https://matrixel.org',
        'X-Title': 'Matrixel Studio',
      },
      body: JSON.stringify(bodyPayload),
    });
  };

  const extractImageFromOpenRouterMessage = (msg: any) => {
    let foundUrl: string | undefined;
    let foundBase64: string | undefined;
    let foundMime: string | undefined;

    if (Array.isArray(msg?.images) && msg.images.length > 0) {
      const firstImg = msg.images[0];
      foundUrl =
        typeof firstImg === 'string'
          ? firstImg
          : firstImg?.image_url?.url ||
            (typeof firstImg?.image_url === 'string' ? firstImg.image_url : undefined) ||
            firstImg?.url;
    }

    if (!foundUrl && Array.isArray(msg?.content)) {
      for (const part of msg.content) {
        if (!part || typeof part !== 'object') continue;
        const candUrl =
          part?.image_url?.url ||
          (typeof part?.image_url === 'string' ? part.image_url : undefined) ||
          part?.url;
        if (typeof candUrl === 'string' && candUrl) {
          foundUrl = candUrl;
          break;
        }
        const inline = part?.inline_data || part?.inlineData;
        if (inline && typeof inline.data === 'string' && inline.data.trim()) {
          const trimmed = inline.data.trim();
          if (/^data:image\//i.test(trimmed)) {
            foundUrl = trimmed;
          } else {
            foundBase64 = trimmed;
            foundMime = inline.mime_type || inline.mimeType || 'image/png';
          }
          break;
        }
        if (typeof part?.text === 'string') {
          const mdMatch = part.text.match(/data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+/);
          if (mdMatch) {
            foundUrl = mdMatch[0];
            break;
          }
        }
      }
    }

    if (!foundUrl && !foundBase64 && typeof msg?.content === 'string') {
      const mdMatch = msg.content.match(/data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+/);
      if (mdMatch) {
        foundUrl = mdMatch[0];
      }
    }
    return { imgUrl: foundUrl, inlineBase64: foundBase64, inlineMime: foundMime };
  };

  let activeModalities = primaryModalities;
  let activeTextOnly = initialTextOnly;
  let activeIncludeConfig = true;

  let res = await sendOpenRouter(activeModalities, activeIncludeConfig, activeTextOnly);
  let lastErrTxt = '';

  if (!res.ok) {
    lastErrTxt = await res.text().catch(() => '');
    const lowerErr = lastErrTxt.toLowerCase();

    // Self-healing Step 1: Inspect OpenRouter modality error message directly
    if (lowerErr.includes('output modalities: image, text') || lowerErr.includes('output modalities: text, image')) {
      activeModalities = ['image'];
      updateStoredOrArchEntry(model, { out: ['image'] });
      res = await sendOpenRouter(activeModalities, activeIncludeConfig, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    } else if (lowerErr.includes('output modalities: image')) {
      activeModalities = ['image', 'text'];
      updateStoredOrArchEntry(model, { out: ['image', 'text'] });
      res = await sendOpenRouter(activeModalities, activeIncludeConfig, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    } else if (res.status === 400 || res.status === 404 || res.status === 422) {
      // Self-healing Step 2: Strip image_config or referenceImages if unsupported by endpoint
      activeIncludeConfig = false;
      if (!activeTextOnly && (lowerErr.includes('image_url') || lowerErr.includes('input') || lowerErr.includes('multimodal') || lowerErr.includes('content'))) {
        activeTextOnly = true;
        updateStoredOrArchEntry(model, { in: ['text'] });
      }
      res = await sendOpenRouter(activeModalities, false, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }

    // Self-healing Step 3: If still failing and referenceImages were included, retry pure text-only
    if (!res.ok && !activeTextOnly) {
      activeTextOnly = true;
      res = await sendOpenRouter(activeModalities, false, true);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }

    // Self-healing Step 4: Opposite modality fallback
    if (!res.ok && (res.status === 400 || res.status === 404 || res.status === 422)) {
      res = await sendOpenRouter(oppositeModalities, false, true);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }
  }

  if (!res.ok) {
    const finalErr = lastErrTxt || (await res.text().catch(() => ''));
    throw new Error(`OpenRouter HTTP ${res.status}: ${finalErr.slice(0, 240)}`);
  }
  let json = (await res.json()) as any;
  let { imgUrl, inlineBase64, inlineMime } = extractImageFromOpenRouterMessage(
    json?.choices?.[0]?.message
  );

  if (!imgUrl && !inlineBase64) {
    const retryMods = activeModalities.length === 1 ? ['image', 'text'] : ['image'];
    const retryRes = await sendOpenRouter(retryMods, false, true);
    if (retryRes.ok) {
      json = (await retryRes.json()) as any;
      ({ imgUrl, inlineBase64, inlineMime } = extractImageFromOpenRouterMessage(
        json?.choices?.[0]?.message
      ));
    }
  }

  const label = `OpenRouter · ${model.split('/').pop() || model}`;

  if (inlineBase64) {
    return {
      base64: inlineBase64,
      mimeType: inlineMime || 'image/png',
      engineLabel: label,
    };
  }
  if (imgUrl && imgUrl.startsWith('data:image/')) {
    const comma = imgUrl.indexOf(',');
    const mm = imgUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    return {
      base64: imgUrl.slice(comma + 1),
      mimeType: mm?.[1] || 'image/png',
      engineLabel: label,
    };
  }
  if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
    const r = await nativeFetch(imgUrl, { method: 'GET' });
    const b64 = await arrayBufferToBase64(await r.arrayBuffer());
    return {
      base64: b64,
      mimeType: r.headers.get('content-type') || 'image/png',
      engineLabel: label,
    };
  }
  throw new Error('OpenRouter lieferte kein Bild zurück.');
}

async function generateDirectOpenAiOrLocalImages(opts: {
  baseUrl: string;
  prompt: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  apiKey?: string;
  model?: string;
  label: string;
}): Promise<{ base64: string; mimeType: string; engineLabel: string }> {
  const cleanBase = opts.baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;
  const body: Record<string, unknown> = {
    prompt: opts.prompt,
    n: 1,
    size: opts.apiKey
      ? opts.width > opts.height
        ? '1536x1024'
        : opts.height > opts.width
        ? '1024x1536'
        : '1024x1024'
      : `${opts.width}x${opts.height}`,
  };
  if (opts.model) body.model = opts.model;
  if (!opts.apiKey) {
    body.response_format = 'b64_json';
    body.seed = opts.seed;
    body.steps = opts.steps;
  } else if (opts.model !== 'gpt-image-1') {
    body.response_format = 'b64_json';
  }
  const res = await nativeFetch(`${cleanBase}/v1/images/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
  }
  const data = (await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
  const first = data.data?.[0];
  if (first?.b64_json) {
    return { base64: first.b64_json, mimeType: 'image/png', engineLabel: opts.label };
  }
  if (first?.url) {
    const r = await nativeFetch(first.url, { method: 'GET' });
    return {
      base64: await arrayBufferToBase64(await r.arrayBuffer()),
      mimeType: r.headers.get('content-type') || 'image/png',
      engineLabel: opts.label,
    };
  }
  throw new Error('Keine Bilddaten empfangen.');
}

async function generateDirectLocalIp(opts: {
  protocol: EaselLocalProtocol;
  baseUrl: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  initImageBase64?: string;
  maskBase64?: string;
}): Promise<{ base64: string; mimeType: string; seedUsed?: number; engineLabel: string }> {
  const base = opts.baseUrl.trim().replace(/\/+$/, '');
  if (opts.protocol === 'a1111') {
    const isImg2Img = Boolean(opts.initImageBase64);
    const payload: Record<string, unknown> = {
      prompt: opts.prompt,
      negative_prompt: opts.negativePrompt || '',
      width: opts.width,
      height: opts.height,
      seed: opts.seed,
      steps: opts.steps,
      cfg_scale: opts.steps <= 6 ? 1.5 : 3.5,
    };
    if (isImg2Img && opts.initImageBase64) {
      payload.init_images = [opts.initImageBase64];
      payload.denoising_strength = opts.maskBase64 ? 0.78 : 0.62;
      if (opts.maskBase64) {
        payload.mask = opts.maskBase64;
        payload.inpainting_fill = 1;
        payload.inpaint_full_res = true;
      }
    }
    const res = await nativeFetch(`${base}/sdapi/v1/${isImg2Img ? 'img2img' : 'txt2img'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Forge/A1111 HTTP ${res.status}`);
    const j = (await res.json()) as { images?: string[] };
    if (!j.images?.[0]) throw new Error('Forge/A1111 lieferte kein Bild.');
    return { base64: j.images[0], mimeType: 'image/png', engineLabel: 'Heim-GPU · Forge/WebUI' };
  }

  if (opts.protocol === 'comfyui') {
    const infoRes = await nativeFetch(`${base}/object_info/CheckpointLoaderSimple`, { method: 'GET' });
    let ckptName = 'flux1-schnell-fp8.safetensors';
    if (infoRes.ok) {
      const infoJson = (await infoRes.json()) as any;
      const list = infoJson?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
      if (Array.isArray(list) && typeof list[0] === 'string') ckptName = list[0];
    }
    const isFlux = /flux|schnell/i.test(ckptName);
    const workflow = {
      '3': {
        class_type: 'KSampler',
        inputs: {
          cfg: isFlux ? 1.0 : 5.5,
          denoise: 1,
          latent_image: ['5', 0],
          model: ['4', 0],
          negative: ['7', 0],
          positive: ['6', 0],
          sampler_name: 'euler',
          scheduler: isFlux ? 'simple' : 'normal',
          seed: opts.seed,
          steps: opts.steps,
        },
      },
      '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckptName } },
      '5': { class_type: 'EmptyLatentImage', inputs: { batch_size: 1, height: opts.height, width: opts.width } },
      '6': { class_type: 'CLIPTextEncode', inputs: { clip: ['4', 1], text: opts.prompt } },
      '7': { class_type: 'CLIPTextEncode', inputs: { clip: ['4', 1], text: opts.negativePrompt || '' } },
      '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
      '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'Matrixel_Mobile', images: ['8', 0] } },
    };
    const qRes = await nativeFetch(`${base}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow }),
    });
    if (!qRes.ok) throw new Error(`ComfyUI HTTP ${qRes.status}`);
    const qData = (await qRes.json()) as { prompt_id?: string };
    if (!qData.prompt_id) throw new Error('Keine ComfyUI prompt_id');
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 900));
      const hRes = await nativeFetch(`${base}/history/${qData.prompt_id}`, { method: 'GET' });
      if (!hRes.ok) continue;
      const hJson = (await hRes.json()) as any;
      const entry = hJson?.[qData.prompt_id];
      if (!entry?.outputs) continue;
      for (const nodeOut of Object.values(entry.outputs) as Array<any>) {
        const imgInfo = nodeOut?.images?.[0];
        if (imgInfo?.filename) {
          const qs = new URLSearchParams({
            filename: imgInfo.filename,
            subfolder: imgInfo.subfolder || '',
            type: imgInfo.type || 'output',
          });
          const viewRes = await nativeFetch(`${base}/view?${qs.toString()}`, { method: 'GET' });
          return {
            base64: await arrayBufferToBase64(await viewRes.arrayBuffer()),
            mimeType: viewRes.headers.get('content-type') || 'image/png',
            engineLabel: `Heim-GPU · ComfyUI (${ckptName})`,
          };
        }
      }
    }
    throw new Error('Zeitüberschreitung bei ComfyUI.');
  }

  return generateDirectOpenAiOrLocalImages({
    baseUrl: base,
    prompt: opts.prompt,
    width: opts.width,
    height: opts.height,
    seed: opts.seed,
    steps: opts.steps,
    label: 'Heim-GPU · Bildserver',
  });
}

export async function generateEaselArtworkUniversal(params: {
  payload: Record<string, any>;
  initPreviewUrl?: string;
  referencePreviewMap?: Record<string, string | undefined>;
  ollamaResolvedUrl?: string;
}): Promise<{
  mediaId: string;
  previewUrl: string;
  mimeType: string;
  width: number;
  height: number;
  seed: number;
  durationMs: number;
  engineLabel: string;
}> {
  const { payload, initPreviewUrl, referencePreviewMap = {}, ollamaResolvedUrl } = params;
  if (await hasLocalBackendServer()) {
    const clientApiKey =
      payload.engineMode !== 'local'
        ? await getApiKey((payload.cloudProvider || 'gemini') as EaselCloudProvider)
        : null;
    const modelArch =
      payload.cloudProvider === 'openrouter' && payload.cloudModel
        ? await resolveOpenRouterModelArch(String(payload.cloudModel))
        : null;
    const resp = await fetch('/api/easel/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({
        ...payload,
        clientApiKey: clientApiKey || undefined,
        modelArchitecture: modelArch || undefined,
      }),
    });
    const data = await resp.json();
    if (data.ok) return data;

    // Browser-direct hot-fallback for OpenRouter so newly updated client logic works immediately even before server restart
    if (payload.engineMode !== 'local' && payload.cloudProvider === 'openrouter' && clientApiKey) {
      const hotStartedAt = Date.now();
      const hotRefs: Array<{ mimeType: string; base64: string }> = [];
      let hotInitB64: string | undefined;
      if (payload.initImageMediaId) {
        const initLoaded = await readLocalMediaBase64(payload.initImageMediaId, initPreviewUrl);
        if (initLoaded) {
          hotInitB64 = initLoaded.base64;
          hotRefs.push(initLoaded);
        }
      }
      if (typeof payload.maskGuideBase64 === 'string' && payload.maskGuideBase64.trim()) {
        hotRefs.push({ mimeType: 'image/jpeg', base64: payload.maskGuideBase64.trim() });
      }
      if (Array.isArray(payload.referenceMediaIds)) {
        for (const refId of payload.referenceMediaIds.slice(0, 3)) {
          if (typeof refId === 'string' && refId !== payload.initImageMediaId) {
            const refLoaded = await readLocalMediaBase64(refId, referencePreviewMap[refId]);
            if (refLoaded) hotRefs.push(refLoaded);
          }
        }
      }
      let hotPrompt = String(payload.prompt || '').trim();
      if (typeof payload.maskBase64 === 'string' && payload.maskBase64.trim()) {
        const loc = payload.maskRegionHint || 'the outlined region';
        hotPrompt =
          `Image 1 is the clean original master photograph. Image 2 is ONLY a placement guide showing a thin magenta (#FF00DC) outline at the EXACT spot (${loc}) where the edit goes. ` +
          `Generate the edited version of clean Image 1 by naturally placing or modifying "${hotPrompt}" right inside that outlined spot, matching lighting, shadows, and perspective. ` +
          `CRITICAL: Output MUST look like a real photograph based on clean Image 1 with ZERO magenta lines, ZERO white strokes, and ZERO borders, keeping everything outside that spot 100% unchanged!`;
      } else if (hotInitB64 && hotRefs.length === 1) {
        hotPrompt = `Use the provided image as visual foundation and apply this transformation while preserving core identity and structure: ${hotPrompt}`;
      }
      if (payload.negativePrompt?.trim()) {
        hotPrompt += `. Avoid: ${payload.negativePrompt.trim()}.`;
      }

      const directImg = await generateDirectOpenRouterRest({
        apiKey: clientApiKey,
        prompt: hotPrompt,
        modelId: String(payload.cloudModel || 'black-forest-labs/flux.2-pro'),
        aspectRatio: String(payload.aspectRatio || '1:1'),
        referenceImages: hotRefs,
      });
      const vaultStored = await importMediaUniversal(directImg.base64, directImg.mimeType);
      const fallbackSeed =
        typeof payload.seed === 'number' && Number.isFinite(payload.seed) && payload.seed >= 0
          ? Math.floor(payload.seed)
          : Math.floor(Math.random() * 2_147_483_647);
      return {
        mediaId: vaultStored.mediaId,
        previewUrl: vaultStored.previewUrl,
        mimeType: directImg.mimeType,
        width: vaultStored.width,
        height: vaultStored.height,
        seed: fallbackSeed,
        durationMs: Date.now() - hotStartedAt,
        engineLabel: directImg.engineLabel,
      };
    }

    throw new Error(data.error || 'Bildgenerierung fehlgeschlagen');
  }

  // AUTARKER TABLET / STANDALONE MODUS (Cloud direkt ODER Heim-IP direkt!)
  const startedAt = Date.now();
  const baseSz = aspectToSize(String(payload.aspectRatio || '1:1'));
  const mult = payload.resolutionTier === '4K' ? 1.5 : payload.resolutionTier === '2K' ? 1.25 : 1;
  const width = Math.round((baseSz.width * mult) / 64) * 64;
  const height = Math.round((baseSz.height * mult) / 64) * 64;
  const seed =
    typeof payload.seed === 'number' && Number.isFinite(payload.seed) && payload.seed >= 0
      ? Math.floor(payload.seed)
      : Math.floor(Math.random() * 2_147_483_647);
  const steps =
    typeof payload.customSteps === 'number' && payload.customSteps >= 4
      ? Math.min(60, Math.round(payload.customSteps))
      : payload.quality === 'masterpiece'
      ? 24
      : 8;

  const referenceImages: Array<{ mimeType: string; base64: string }> = [];
  let initImageBase64: string | undefined;
  if (payload.initImageMediaId) {
    const initLoaded = await readLocalMediaBase64(payload.initImageMediaId, initPreviewUrl);
    if (initLoaded) {
      initImageBase64 = initLoaded.base64;
      referenceImages.push(initLoaded);
    }
  }
  if (typeof payload.maskGuideBase64 === 'string' && payload.maskGuideBase64.trim()) {
    referenceImages.push({ mimeType: 'image/jpeg', base64: payload.maskGuideBase64.trim() });
  }
  if (Array.isArray(payload.referenceMediaIds)) {
    for (const refId of payload.referenceMediaIds.slice(0, 3)) {
      if (typeof refId === 'string' && refId !== payload.initImageMediaId) {
        const refLoaded = await readLocalMediaBase64(refId, referencePreviewMap[refId]);
        if (refLoaded) referenceImages.push(refLoaded);
      }
    }
  }

  let effectivePrompt = String(payload.prompt || '').trim();
  if (typeof payload.maskBase64 === 'string' && payload.maskBase64.trim()) {
    const loc = payload.maskRegionHint || 'the outlined region';
    effectivePrompt =
      `Image 1 is the clean original master photograph. Image 2 is ONLY a placement guide showing a thin magenta (#FF00DC) outline at the EXACT spot (${loc}) where the edit goes. ` +
      `Generate the edited version of clean Image 1 by naturally placing or modifying "${effectivePrompt}" right inside that outlined spot, matching lighting, shadows, and perspective. ` +
      `CRITICAL: Output MUST look like a real photograph based on clean Image 1 with ZERO magenta lines, ZERO white strokes, and ZERO borders, keeping everything outside that spot 100% unchanged!`;
  } else if (initImageBase64 && referenceImages.length === 1) {
    effectivePrompt = `Use the provided image as visual foundation and apply this transformation while preserving core identity and structure: ${effectivePrompt}`;
  }
  if (payload.negativePrompt?.trim()) {
    effectivePrompt += `. Avoid: ${payload.negativePrompt.trim()}.`;
  }

  const localUrlStr = String(payload.localUrl || '');
  const isRealRemoteHomeIp =
    Boolean(localUrlStr) &&
    !/localhost|127\.0\.0\.1/i.test(localUrlStr);
  const shouldTryLocal =
    payload.engineMode === 'local' ||
    (payload.engineMode === 'auto' && Boolean(payload.localEnabled) && isRealRemoteHomeIp);

  let generated: { base64: string; mimeType: string; engineLabel: string; seedUsed?: number } | null = null;

  if (shouldTryLocal) {
    if (!isRealRemoteHomeIp && payload.engineMode === 'local') {
      throw new Error(
        'Für deinen lokalen Bild-Server vom Tablet aus trage bitte die IP-Adresse deines Heim-PCs ein (z. B. http://192.168.x.x:7860 oder Tailscale-IP) – oder schalte auf ☁️ Cloud um.'
      );
    }
    try {
      if (payload.freeOllamaVram && ollamaResolvedUrl) {
        await releaseRemoteOllamaVram(ollamaResolvedUrl);
      }
      generated = await generateDirectLocalIp({
        protocol: (payload.localProtocol || 'openai-images') as EaselLocalProtocol,
        baseUrl: localUrlStr,
        prompt: String(payload.prompt || '').trim(),
        negativePrompt: payload.negativePrompt,
        width,
        height,
        seed,
        steps,
        initImageBase64,
        maskBase64: payload.maskBase64,
      });
    } catch (e: any) {
      if (payload.engineMode === 'local') {
        throw new Error(`Heim-Bildserver (${localUrlStr}) nicht erreichbar: ${e?.message || e}`);
      }
    }
  }

  if (!generated) {
    const resolved = await resolveBestCloudProviderOnDevice(
      (payload.cloudProvider || 'gemini') as EaselCloudProvider
    );
    if (resolved.provider === 'openrouter') {
      generated = await generateDirectOpenRouterRest({
        apiKey: resolved.apiKey,
        prompt: effectivePrompt,
        modelId: String(payload.cloudModel || 'black-forest-labs/flux.2-pro'),
        aspectRatio: String(payload.aspectRatio || '1:1'),
        referenceImages,
      });
    } else if (resolved.provider === 'openai') {
      generated = await generateDirectOpenAiOrLocalImages({
        baseUrl: 'https://api.openai.com',
        apiKey: resolved.apiKey,
        model: payload.cloudModel?.includes('dall-e') ? 'dall-e-3' : 'gpt-image-1',
        prompt: effectivePrompt,
        width,
        height,
        seed,
        steps,
        label: `OpenAI Cloud · ${payload.cloudModel || 'gpt-image-1'}`,
      });
    } else {
      generated = await generateDirectGeminiRest({
        apiKey: resolved.apiKey,
        prompt: effectivePrompt,
        aspectRatio: String(payload.aspectRatio || '1:1'),
        modelId: String(payload.cloudModel || 'gemini-2.5-flash-image'),
        referenceImages,
      });
    }
  }

  const saved = await saveMediaLocallyIdb(generated.base64, generated.mimeType);
  return {
    mediaId: saved.mediaId,
    previewUrl: saved.previewUrl,
    mimeType: generated.mimeType,
    width: saved.width || width,
    height: saved.height || height,
    seed: generated.seedUsed ?? seed,
    durationMs: Date.now() - startedAt,
    engineLabel: generated.engineLabel,
  };
}

export async function enhancePromptUniversal(userWish: string): Promise<string> {
  if (await hasLocalBackendServer()) {
    const r = await fetch('/api/easel/enhance-prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ userWish, prompt: userWish }),
    });
    const j = await r.json();
    return j.prompt || j.enhancedPrompt || userWish;
  }

  const sys =
    'Transform the user wish into ONE vivid, detailed English studio image generation prompt (60-110 words) including composition, textures, lighting, and atmosphere. Output ONLY the English prompt.';

  const geminiKey = await getApiKey('gemini');
  if (geminiKey) {
    const res = await nativeFetch(`${GEMINI_REST_BASE}/gemini-2.5-flash:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: userWish }] }],
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as any;
      const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (txt) return txt;
    }
  }

  const orKey = await getApiKey('openrouter');
  if (orKey) {
    const res = await nativeFetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orKey}` },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: userWish },
        ],
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as any;
      const txt = j?.choices?.[0]?.message?.content?.trim();
      if (txt) return txt;
    }
  }
  return userWish;
}

export async function analyzeImageUniversal(
  mediaId: string,
  previewUrl?: string
): Promise<string> {
  if (await hasLocalBackendServer()) {
    const r = await fetch('/api/easel/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ mediaId }),
    });
    const j = await r.json();
    if (j.germanSummary || j.englishPrompt) {
      return `${j.germanSummary || ''}\n\n🎯 Studio-Prompt:\n${j.englishPrompt || ''}`.trim();
    }
    return j.analysis || j.error || 'Keine Analyse erhalten.';
  }

  const loaded = await readLocalMediaBase64(mediaId, previewUrl);
  if (!loaded) return 'Bilddaten konnten auf dem Gerät nicht gelesen werden.';

  const geminiKey = await getApiKey('gemini');
  if (geminiKey) {
    const res = await nativeFetch(`${GEMINI_REST_BASE}/gemini-2.5-flash:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: loaded.mimeType, data: loaded.base64 } },
              {
                text: 'Beschreibe dieses Bild kurz auf Deutsch (Motiv, Stil, Licht) und gib darunter einen präzisen englischen Studio-Bildprompt aus.',
              },
            ],
          },
        ],
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as any;
      const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (txt) return txt;
    }
  }
  return 'Für die Bild-Analyse unterwegs bitte einen Gemini-API-Schlüssel in den Einstellungen hinterlegen.';
}

export async function testLocalEaselServerUniversal(
  protocol: EaselLocalProtocol,
  rawUrl: string
): Promise<{ ok: boolean; message: string }> {
  if (await hasLocalBackendServer()) {
    const r = await fetch('/api/easel/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel' },
      body: JSON.stringify({ protocol, url: rawUrl, localProtocol: protocol, localUrl: rawUrl }),
    });
    const j = await r.json();
    return { ok: Boolean(j.ok), message: j.detail || j.message || j.error || '' };
  }

  const base = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!base || /localhost|127\.0\.0\.1/i.test(base)) {
    return { ok: false, message: 'Bitte Heim-PC-IP statt localhost eintragen (z. B. http://192.168.x.x:7860)' };
  }
  try {
    if (protocol === 'comfyui') {
      const r = await nativeFetch(`${base}/system_stats`, { method: 'GET' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { ok: true, message: `ComfyUI über IP erreichbar (${base})` };
    }
    if (protocol === 'a1111') {
      const r = await nativeFetch(`${base}/sdapi/v1/sd-models`, { method: 'GET' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { ok: true, message: `Forge/WebUI über IP erreichbar (${base})` };
    }
    const clean = base.replace(/\/v1$/i, '');
    for (const u of [`${clean}/v1/models`, `${clean}/health`, clean]) {
      try {
        const r = await nativeFetch(u, { method: 'GET' });
        if (r.ok) return { ok: true, message: `Bildserver erreichbar (${clean})` };
      } catch {
        // next
      }
    }
    return { ok: false, message: `Keine Antwort unter ${clean}` };
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Nicht erreichbar' };
  }
}
