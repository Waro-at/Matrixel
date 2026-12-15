import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { hasConfiguredEnvKey, syncLocalEnvFromFile } from '../envAndAuth.ts';
import { getVaultV2Paths, storeMediaBuffer } from '../vaultV2Engine.ts';

type LocalProtocol = 'openai-images' | 'a1111' | 'comfyui';
type CloudProvider = 'gemini' | 'openrouter' | 'openai';

function getEaselDbFilePath(): string {
  const v2 = getVaultV2Paths();
  return path.join(v2.v2Dir, 'easel-db.json');
}

function normalizeBaseUrl(rawUrl: string, fallback: string): string {
  const trimmed = (rawUrl || '').trim() || fallback;
  return trimmed.replace(/\/+$/, '');
}

function readMediaBufferFromVault(mediaId: string): { buffer: Buffer; mimeType: string } | null {
  if (!/^m_[a-f0-9]{64}$/.test(mediaId)) return null;
  const v2 = getVaultV2Paths();
  const binFile = path.join(v2.mediaDir, `${mediaId}.bin`);
  const metaFile = path.join(v2.mediaDir, `${mediaId}.meta.json`);
  if (!fs.existsSync(binFile)) return null;
  let mimeType = 'image/png';
  if (fs.existsSync(metaFile)) {
    try {
      const m = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as { mimeType?: string };
      if (m.mimeType) mimeType = m.mimeType;
    } catch {
      // ignore
    }
  }
  return { buffer: fs.readFileSync(binFile), mimeType };
}

async function releaseOllamaVramIfNeeded(ollamaBaseUrl?: string): Promise<string[]> {
  const base = normalizeBaseUrl(ollamaBaseUrl || 'http://localhost:11434', 'http://localhost:11434');
  const unloaded: string[] = [];
  try {
    const psRes = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(2500) });
    if (!psRes.ok) return unloaded;
    const psJson = (await psRes.json()) as { models?: Array<{ name?: string; model?: string }> };
    const running = Array.isArray(psJson.models) ? psJson.models : [];
    for (const m of running) {
      const modelName = m.model || m.name;
      if (!modelName) continue;
      try {
        await fetch(`${base}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: modelName, keep_alive: 0 }),
          signal: AbortSignal.timeout(4000),
        });
        unloaded.push(modelName);
      } catch {
        // ignore
      }
    }
  } catch {
    // safe to ignore
  }
  return unloaded;
}

function aspectToSize(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1344, height: 768 };
    case '9:16':
      return { width: 768, height: 1344 };
    case '4:3':
      return { width: 1152, height: 896 };
    case '3:4':
      return { width: 896, height: 1152 };
    default:
      return { width: 1024, height: 1024 };
  }
}

async function generateViaOpenAiImages(opts: {
  baseUrl: string;
  prompt: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  apiKey?: string;
  model?: string;
  labelPrefix?: string;
}): Promise<{ buffer: Buffer; mimeType: string; engineLabel: string }> {
  const cleanBase = opts.baseUrl.replace(/\/v1$/i, '');
  const endpoint = `${cleanBase}/v1/images/generations`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;

  const body: Record<string, unknown> = {
    prompt: opts.prompt,
    n: 1,
    size: opts.apiKey ? (opts.width > opts.height ? '1536x1024' : opts.height > opts.width ? '1024x1536' : '1024x1024') : `${opts.width}x${opts.height}`,
  };
  if (opts.model) body.model = opts.model;
  if (!opts.apiKey) {
    body.response_format = 'b64_json';
    body.seed = opts.seed;
    body.steps = opts.steps;
  } else if (opts.model !== 'gpt-image-1') {
    body.response_format = 'b64_json';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errTxt.slice(0, 260)}`);
  }
  const data = (await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
  const first = data.data?.[0];
  if (first?.b64_json) {
    return {
      buffer: Buffer.from(first.b64_json, 'base64'),
      mimeType: 'image/png',
      engineLabel: opts.labelPrefix || 'Lokale GPU · sd-server',
    };
  }
  if (first?.url) {
    const imgFetch = await fetch(first.url, { signal: AbortSignal.timeout(30_000) });
    const arr = await imgFetch.arrayBuffer();
    return {
      buffer: Buffer.from(arr),
      mimeType: imgFetch.headers.get('content-type') || 'image/png',
      engineLabel: opts.labelPrefix || 'Lokale GPU · sd-server',
    };
  }
  throw new Error('Keine Bilddaten vom Bild-Server erhalten.');
}

interface ServerOrModelArch {
  in: string[];
  out: string[];
}

const serverOrArchCache = new Map<string, ServerOrModelArch>();
let serverOrArchFetchedAt = 0;

async function getServerOpenRouterArch(
  modelId: string,
  clientHint?: ServerOrModelArch
): Promise<ServerOrModelArch | null> {
  const key = modelId.trim().toLowerCase();
  if (
    clientHint &&
    Array.isArray(clientHint.in) &&
    Array.isArray(clientHint.out) &&
    (clientHint.in.length > 0 || clientHint.out.length > 0)
  ) {
    serverOrArchCache.set(key, clientHint);
    return clientHint;
  }
  const cached = serverOrArchCache.get(key);
  if (cached && Date.now() - serverOrArchFetchedAt < 3_600_000) {
    return cached;
  }
  try {
    const r = await fetch('https://openrouter.ai/api/v1/models?output_modalities=all', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const json = (await r.json()) as { data?: Array<any> };
      for (const item of json.data ?? []) {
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
          serverOrArchCache.set(item.id.trim().toLowerCase(), {
            in: Array.from(new Set(rawIn)),
            out: Array.from(new Set(rawOut)),
          });
        }
      }
      serverOrArchFetchedAt = Date.now();
    }
  } catch {
    // ignore catalog fetch errors; retry cascade handles unknown models seamlessly
  }
  return serverOrArchCache.get(key) || null;
}

async function generateViaOpenRouter(opts: {
  prompt: string;
  modelId: string;
  aspectRatio: string;
  referenceImages: Array<{ mimeType: string; base64: string }>;
  clientApiKey?: string;
  modelArchitecture?: ServerOrModelArch;
}): Promise<{ buffer: Buffer; mimeType: string; engineLabel: string }> {
  syncLocalEnvFromFile();
  const envKey = process.env.OPENROUTER_API_KEY;
  const apiKey =
    (typeof opts.clientApiKey === 'string' && opts.clientApiKey.trim()) ||
    (hasConfiguredEnvKey(envKey) ? envKey : undefined);
  if (!apiKey) {
    throw new Error('Kein OpenRouter-API-Schlüssel in den Einstellungen hinterlegt.');
  }
  const model = opts.modelId || 'black-forest-labs/flux.2-pro';
  const promptText = `${opts.prompt} (Aspect ratio: ${opts.aspectRatio})`;
  const hasReferenceImages = opts.referenceImages.length > 0;
  const contentParts: Array<any> = [];
  for (const ref of opts.referenceImages) {
    contentParts.push({
      type: 'image_url',
      image_url: { url: `data:${ref.mimeType};base64,${ref.base64}` },
    });
  }
  contentParts.push({
    type: 'text',
    text: promptText,
  });

  const arch = await getServerOpenRouterArch(model, opts.modelArchitecture);
  const supportsTextAndImageOut = arch
    ? arch.out.includes('image') && arch.out.includes('text')
    : false;
  const supportsImageInput = arch ? arch.in.includes('image') : true;

  const primaryModalities = supportsTextAndImageOut ? ['image', 'text'] : ['image'];
  const oppositeModalities = supportsTextAndImageOut ? ['image'] : ['image', 'text'];
  const initialTextOnly = !hasReferenceImages || !supportsImageInput;
  const allowedRatios = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '21:9', '2:3', '3:2']);

  const doOpenRouterRequest = async (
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
    return fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://matrixel.org',
        'X-Title': 'Matrixel Studio',
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(180_000),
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
  const modelKeyLow = model.trim().toLowerCase();

  let res = await doOpenRouterRequest(activeModalities, true, activeTextOnly);
  let lastErrTxt = '';

  if (!res.ok) {
    lastErrTxt = await res.text().catch(() => '');
    const lowerErr = lastErrTxt.toLowerCase();

    // Step 1: Parse exact OpenRouter output modality error and heal immediately
    if (lowerErr.includes('output modalities: image, text') || lowerErr.includes('output modalities: text, image')) {
      activeModalities = ['image'];
      const prev = serverOrArchCache.get(modelKeyLow) || { in: ['text'], out: ['image'] };
      serverOrArchCache.set(modelKeyLow, { ...prev, out: ['image'] });
      res = await doOpenRouterRequest(activeModalities, true, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    } else if (lowerErr.includes('output modalities: image')) {
      activeModalities = ['image', 'text'];
      const prev = serverOrArchCache.get(modelKeyLow) || { in: ['text'], out: ['image', 'text'] };
      serverOrArchCache.set(modelKeyLow, { ...prev, out: ['image', 'text'] });
      res = await doOpenRouterRequest(activeModalities, true, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    } else if (res.status === 400 || res.status === 404 || res.status === 422) {
      // Step 2: Strip unsupported image_config or reference images
      if (!activeTextOnly && (lowerErr.includes('image_url') || lowerErr.includes('input') || lowerErr.includes('multimodal') || lowerErr.includes('content'))) {
        activeTextOnly = true;
        const prev = serverOrArchCache.get(modelKeyLow) || { in: ['text'], out: activeModalities };
        serverOrArchCache.set(modelKeyLow, { ...prev, in: ['text'] });
      }
      res = await doOpenRouterRequest(activeModalities, false, activeTextOnly);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }

    // Step 3: If reference images were sent and still failing, retry pure text-only
    if (!res.ok && !activeTextOnly) {
      activeTextOnly = true;
      res = await doOpenRouterRequest(activeModalities, false, true);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }

    // Step 4: Final opposite modality fallback
    if (!res.ok && (res.status === 400 || res.status === 404 || res.status === 422)) {
      res = await doOpenRouterRequest(oppositeModalities, false, true);
      if (!res.ok) lastErrTxt = await res.text().catch(() => '');
    }
  }

  if (!res.ok) {
    const finalErr = lastErrTxt || (await res.text().catch(() => ''));
    throw new Error(`OpenRouter HTTP ${res.status}: ${finalErr.slice(0, 260)}`);
  }
  let json = (await res.json()) as any;
  let { imgUrl, inlineBase64, inlineMime } = extractImageFromOpenRouterMessage(
    json?.choices?.[0]?.message
  );

  // Automatic text-only / modality retry if model returned empty text without image
  if (!imgUrl && !inlineBase64) {
    const retryMods = activeModalities.length === 1 ? ['image', 'text'] : ['image'];
    const retryRes = await doOpenRouterRequest(retryMods, false, true);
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
      buffer: Buffer.from(inlineBase64, 'base64'),
      mimeType: inlineMime || 'image/png',
      engineLabel: label,
    };
  }
  if (imgUrl && imgUrl.startsWith('data:image/')) {
    const comma = imgUrl.indexOf(',');
    const mimeMatch = imgUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    return {
      buffer: Buffer.from(imgUrl.slice(comma + 1), 'base64'),
      mimeType: mimeMatch?.[1] || 'image/png',
      engineLabel: label,
    };
  }
  if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
    const r = await fetch(imgUrl, { signal: AbortSignal.timeout(30_000) });
    const arr = await r.arrayBuffer();
    return {
      buffer: Buffer.from(arr),
      mimeType: r.headers.get('content-type') || 'image/png',
      engineLabel: label,
    };
  }
  throw new Error('OpenRouter-Modell lieferte kein Bild zurück (prüfe, ob das Modell Bildausgabe unterstützt).');
}

async function generateViaA1111(opts: {
  baseUrl: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  initImageBase64?: string;
  maskBase64?: string;
}): Promise<{ buffer: Buffer; mimeType: string; seedUsed: number; engineLabel: string }> {
  const isImg2Img = Boolean(opts.initImageBase64);
  const endpoint = isImg2Img
    ? `${opts.baseUrl}/sdapi/v1/img2img`
    : `${opts.baseUrl}/sdapi/v1/txt2img`;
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
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Forge/A1111 HTTP ${res.status}: ${errTxt.slice(0, 240)}`);
  }
  const data = (await res.json()) as { images?: string[]; info?: string };
  const b64 = data.images?.[0];
  if (!b64) throw new Error('Forge/A1111 lieferte kein Bild.');
  let resolvedSeed = opts.seed;
  if (typeof data.info === 'string') {
    try {
      const parsedInfo = JSON.parse(data.info) as { seed?: number };
      if (typeof parsedInfo.seed === 'number') resolvedSeed = parsedInfo.seed;
    } catch {
      // keep seed
    }
  }
  return {
    buffer: Buffer.from(b64, 'base64'),
    mimeType: 'image/png',
    seedUsed: resolvedSeed,
    engineLabel: 'Lokale GPU · Forge/WebUI',
  };
}

async function generateViaComfyUi(opts: {
  baseUrl: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
}): Promise<{ buffer: Buffer; mimeType: string; engineLabel: string }> {
  const infoRes = await fetch(`${opts.baseUrl}/object_info/CheckpointLoaderSimple`, {
    signal: AbortSignal.timeout(8000),
  });
  let ckptName = 'flux1-schnell-fp8.safetensors';
  if (infoRes.ok) {
    const infoJson = (await infoRes.json()) as Record<string, any>;
    const list = infoJson?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
    if (Array.isArray(list) && list.length > 0 && typeof list[0] === 'string') ckptName = list[0];
  }
  const isFlux = /flux|schnell/i.test(ckptName);
  const workflow: Record<string, unknown> = {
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
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'Matrixel_Easel', images: ['8', 0] } },
  };

  const qRes = await fetch(`${opts.baseUrl}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!qRes.ok) throw new Error(`ComfyUI HTTP ${qRes.status}`);
  const qData = (await qRes.json()) as { prompt_id?: string };
  const promptId = qData.prompt_id;
  if (!promptId) throw new Error('ComfyUI gab keine prompt_id zurück.');

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 900));
    const hRes = await fetch(`${opts.baseUrl}/history/${promptId}`, { signal: AbortSignal.timeout(8000) });
    if (!hRes.ok) continue;
    const hJson = (await hRes.json()) as Record<string, any>;
    const entry = hJson?.[promptId];
    if (!entry?.outputs) continue;
    for (const nodeOut of Object.values(entry.outputs) as Array<any>) {
      const imgInfo = nodeOut?.images?.[0];
      if (imgInfo?.filename) {
        const params = new URLSearchParams({
          filename: imgInfo.filename,
          subfolder: imgInfo.subfolder || '',
          type: imgInfo.type || 'output',
        });
        const viewRes = await fetch(`${opts.baseUrl}/view?${params.toString()}`, { signal: AbortSignal.timeout(20_000) });
        if (!viewRes.ok) throw new Error(`ComfyUI Bildabruf fehlgeschlagen (${viewRes.status})`);
        const arr = await viewRes.arrayBuffer();
        return {
          buffer: Buffer.from(arr),
          mimeType: viewRes.headers.get('content-type') || 'image/png',
          engineLabel: `Lokale GPU · ComfyUI (${ckptName})`,
        };
      }
    }
  }
  throw new Error('Zeitüberschreitung bei ComfyUI.');
}

async function generateViaGeminiCloud(opts: {
  prompt: string;
  aspectRatio: string;
  modelId: string;
  referenceImages: Array<{ mimeType: string; base64: string }>;
  clientApiKey?: string;
}): Promise<{ buffer: Buffer; mimeType: string; engineLabel: string }> {
  syncLocalEnvFromFile();
  const envKey = process.env.GEMINI_API_KEY;
  const apiKey =
    (typeof opts.clientApiKey === 'string' && opts.clientApiKey.trim()) ||
    (hasConfiguredEnvKey(envKey, 'YOUR_GEMINI_API_KEY') ? envKey : undefined);
  if (!apiKey) {
    throw new Error('Kein Gemini-API-Schlüssel konfiguriert (oder aktiviere deinen lokalen Bild-Server).');
  }
  const ai = new GoogleGenAI({ apiKey });

  const allowed = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);
  const safeRatio = allowed.has(opts.aspectRatio) ? opts.aspectRatio : '1:1';
  const model = (opts.modelId || 'gemini-2.5-flash-image').replace(/^models\//i, '').trim();
  const isImagen = /^imagen-/i.test(model);

  if (isImagen) {
    const imagenRes = await ai.models.generateImages({
      model,
      prompt: opts.prompt,
      config: {
        numberOfImages: 1,
        aspectRatio: safeRatio,
        outputMimeType: 'image/png',
      },
    });
    const imageBytes = imagenRes.generatedImages?.[0]?.image?.imageBytes;
    const mime = imagenRes.generatedImages?.[0]?.image?.mimeType || 'image/png';
    if (imageBytes) {
      return {
        buffer: Buffer.from(imageBytes, 'base64'),
        mimeType: mime,
        engineLabel: `Imagen · ${model}`,
      };
    }
    throw new Error(`Imagen (${model}) lieferte kein Bild zurück.`);
  }

  const parts: Array<any> = [];
  for (const ref of opts.referenceImages) {
    parts.push({
      inlineData: {
        mimeType: ref.mimeType,
        data: ref.base64,
      },
    });
  }
  parts.push({ text: opts.prompt });

  const imgRes = await ai.models.generateContent({
    model,
    contents: { parts },
    config: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: safeRatio },
    },
  });

  const resParts = imgRes.candidates?.[0]?.content?.parts ?? [];
  for (const p of resParts) {
    if (p.inlineData?.data) {
      const mime = p.inlineData.mimeType || 'image/png';
      return {
        buffer: Buffer.from(p.inlineData.data, 'base64'),
        mimeType: mime,
        engineLabel: `Gemini · ${model}`,
      };
    }
  }
  throw new Error('Gemini lieferte kein Bild zurück.');
}

export function registerEaselRoutes(app: Express): void {
  // 1. Datenbank lesen & speichern
  app.get('/api/easel/db', (_req: Request, res: Response) => {
    try {
      const dbPath = getEaselDbFilePath();
      if (!fs.existsSync(dbPath)) {
        res.json({ ok: true, db: null });
        return;
      }
      res.json({ ok: true, db: JSON.parse(fs.readFileSync(dbPath, 'utf8')) });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Lesefehler' });
    }
  });

  app.post('/api/easel/db', (req: Request, res: Response) => {
    try {
      const db = req.body?.db;
      if (!db || typeof db !== 'object') {
        res.status(400).json({ ok: false, error: 'Ungültige Datenbank.' });
        return;
      }
      const dbPath = getEaselDbFilePath();
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const tmp = `${dbPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, dbPath);
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Speicherfehler' });
    }
  });

  // 2. Bild / Dunkelkammer-Ergebnis direkt dedupliziert in Vault v2 ablegen
  app.post('/api/easel/import-media', (req: Request, res: Response) => {
    try {
      const bodyObj = (req.body ?? {}) as Record<string, string>;
      const dataBase64 = bodyObj.dataBase64 || bodyObj.base64;
      const mimeType = bodyObj.mimeType || 'image/png';
      const fileName = bodyObj.fileName || 'staffelei-import.png';
      if (!dataBase64 || typeof dataBase64 !== 'string') {
        res.status(400).json({ ok: false, error: 'Keine Bilddaten übergeben.' });
        return;
      }
      const cleanB64 = dataBase64.includes(',') ? dataBase64.slice(dataBase64.indexOf(',') + 1) : dataBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      const stored = storeMediaBuffer(getVaultV2Paths(), buf, mimeType, fileName);
      res.json({
        ok: true,
        mediaId: stored.mediaId,
        previewUrl: `/api/local-vault/v2/media/${stored.mediaId}`,
        byteSize: stored.byteSize,
      });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Import fehlgeschlagen.' });
    }
  });

  // 3. Lokalen Bild-Server prüfen
  app.post('/api/easel/test-connection', async (req: Request, res: Response) => {
    const protocol = (req.body?.protocol || req.body?.localProtocol || 'openai-images') as LocalProtocol;
    const rawUrl = String(req.body?.url || req.body?.localUrl || '').trim();
    const baseUrl = normalizeBaseUrl(
      rawUrl,
      protocol === 'comfyui' ? 'http://localhost:8188' : 'http://localhost:7860'
    );
    try {
      if (protocol === 'comfyui') {
        const r = await fetch(`${baseUrl}/system_stats`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const stats = (await r.json()) as { devices?: Array<{ name?: string }> };
        res.json({ ok: true, detail: `ComfyUI verbunden (${stats.devices?.[0]?.name || 'aktiv'})` });
        return;
      }
      if (protocol === 'a1111') {
        const r = await fetch(`${baseUrl}/sdapi/v1/sd-models`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const models = (await r.json()) as Array<{ title?: string; model_name?: string }>;
        res.json({ ok: true, detail: `Forge/WebUI bereit (${models?.[0]?.model_name || models.length + ' Modelle'})` });
        return;
      }
      const cleanBase = baseUrl.replace(/\/v1$/i, '');
      for (const pUrl of [`${cleanBase}/v1/models`, `${cleanBase}/health`, cleanBase]) {
        try {
          const r = await fetch(pUrl, { signal: AbortSignal.timeout(4000) });
          if (r.ok) {
            res.json({ ok: true, detail: `sd-server erreichbar unter ${cleanBase}` });
            return;
          }
        } catch {
          // continue
        }
      }
      throw new Error(`Keine Antwort unter ${cleanBase}`);
    } catch (err: unknown) {
      res.json({ ok: false, detail: err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.' });
    }
  });

  // 4. KI-Art-Director: Deutsches Kurz-Stichwort -> Meisterhafter englischer Bild-Prompt
  app.post('/api/easel/enhance-prompt', async (req: Request, res: Response) => {
    try {
      const {
        userWish: rawWish = '', prompt: altWish = '',
        styleSuffix = '',
        lightingFragment = '',
        cameraFragment = '',
        exactText = '',
        referenceTraits = [],
        ollamaUrl = 'http://localhost:11434',
        ollamaModel = '',
      } = (req.body ?? {}) as Record<string, any>;

      const systemInstruction =
        'You are an award-winning visual art director and prompt engineer for FLUX.2 and Gemini Image. ' +
        'Transform the user wish (often in German) into ONE vivid, precise, natural English image generation prompt (60-120 words). ' +
        'Include composition, subject details, textures, lighting, and atmosphere. ' +
        'Preserve all character/object traits faithfully. If exact text is requested, include it verbatim inside double quotes. ' +
        'Output ONLY the final English prompt text without explanations or markdown.';

      const details = [
        `User wish: ${rawWish || altWish}`,
        Array.isArray(referenceTraits) && referenceTraits.length > 0
          ? `Consistent character/object traits: ${referenceTraits.join(' | ')}`
          : '',
        styleSuffix ? `Visual style: ${styleSuffix}` : '',
        lightingFragment ? `Lighting: ${lightingFragment}` : '',
        cameraFragment ? `Camera/Framing: ${cameraFragment}` : '',
        exactText ? `Exact legible text to render in the scene: "${exactText}"` : '',
      ]
        .filter(Boolean)
        .join('\n');

      syncLocalEnvFromFile();
      const geminiKey = process.env.GEMINI_API_KEY;
      if (hasConfiguredEnvKey(geminiKey, 'YOUR_GEMINI_API_KEY')) {
        const ai = new GoogleGenAI({ apiKey: geminiKey! });
        const r = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: details,
          config: { systemInstruction, temperature: 0.55 },
        });
        const out = (r.text || '').trim();
        if (out) {
          res.json({ ok: true, prompt: out, via: 'Gemini Art-Director' });
          return;
        }
      }

      // Fallback auf lokales Ollama
      if (ollamaModel) {
        const base = normalizeBaseUrl(String(ollamaUrl), 'http://localhost:11434');
        const oRes = await fetch(`${base}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: ollamaModel,
            system: systemInstruction,
            prompt: details,
            stream: false,
          }),
          signal: AbortSignal.timeout(30_000),
        });
        if (oRes.ok) {
          const oJson = (await oRes.json()) as { response?: string };
          const cleaned = (oJson.response || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          if (cleaned) {
            res.json({ ok: true, prompt: cleaned, via: `Ollama (${ollamaModel})` });
            return;
          }
        }
      }

      // Deterministischer Offline-Prompt-Bauer
      const fallback = [
        rawWish || altWish,
        ...(Array.isArray(referenceTraits) ? referenceTraits : []),
        styleSuffix,
        lightingFragment,
        cameraFragment,
        exactText ? `with crisp legible text "${exactText}"` : '',
      ]
        .filter(Boolean)
        .join(', ');
      res.json({ ok: true, prompt: fallback, via: 'Direkt-Kombination' });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Veredelung fehlgeschlagen.' });
    }
  });

  // 5. Foto-Röntgenblick: Bild analysieren & Rezept auf Deutsch + Englisch auslesen
  app.post('/api/easel/analyze-image', async (req: Request, res: Response) => {
    try {
      const { mediaId } = (req.body ?? {}) as { mediaId?: string };
      if (!mediaId) {
        res.status(400).json({ ok: false, error: 'Keine mediaId angegeben.' });
        return;
      }
      const media = readMediaBufferFromVault(mediaId);
      if (!media) {
        res.status(404).json({ ok: false, error: 'Bild im Tresor nicht gefunden.' });
        return;
      }
      syncLocalEnvFromFile();
      const geminiKey = process.env.GEMINI_API_KEY;
      if (!hasConfiguredEnvKey(geminiKey, 'YOUR_GEMINI_API_KEY')) {
        res.status(400).json({
          ok: false,
          error: 'Für das Auslesen eines Bild-Rezepts wird aktuell ein konfigurierter Vision-API-Schlüssel benötigt.',
        });
        return;
      }
      const ai = new GoogleGenAI({ apiKey: geminiKey! });
      const r = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: {
          parts: [
            { inlineData: { mimeType: media.mimeType, data: media.buffer.toString('base64') } },
            {
              text:
                'Analysiere dieses Bild präzise als Vorlage für ein Bild-Atelier. Antworte als reines JSON-Objekt mit genau zwei Feldern: ' +
                '{"germanSummary": "Anschauliche deutsche Beschreibung von Motiv, Stil, Licht und Perspektive (2-3 Sätze)", ' +
                '"englishPrompt": "Detailed English studio image prompt capturing composition, style, lighting, lens, and color palette"}',
            },
          ],
        },
        config: { responseMimeType: 'application/json', temperature: 0.3 },
      });
      const parsed = JSON.parse(r.text || '{}') as { germanSummary?: string; englishPrompt?: string };
      res.json({
        ok: true,
        germanSummary: parsed.germanSummary || '',
        englishPrompt: parsed.englishPrompt || '',
      });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Bildanalyse fehlgeschlagen.' });
    }
  });

  // 6. Universelle Profi-Bildgenerierung (Lokal RX 9070 XT / Gemini / OpenRouter / OpenAI + Multi-Referenzen + Maske)
  app.post('/api/easel/generate', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    try {
      const {
        prompt,
        negativePrompt,
        aspectRatio = '1:1',
        quality = 'draft',
        resolutionTier = '1K',
        customSteps,
        customCfgScale,
        denoiseStrength,
        seed: rawSeed,
        engineMode = 'auto',
        localEnabled = false,
        localProtocol = 'openai-images',
        localUrl = 'http://localhost:7860',
        freeOllamaVram = true,
        ollamaUrl = 'http://localhost:11434',
        cloudProvider = 'gemini',
        cloudModel = 'gemini-2.5-flash-image',
        clientApiKey,
        modelArchitecture,
        initImageMediaId,
        referenceMediaIds = [],
        maskBase64,
        maskRegionHint,
        maskGuideBase64,
      } = (req.body ?? {}) as Record<string, any>;

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ ok: false, error: 'Bitte gib eine Bildbeschreibung ein.' });
        return;
      }

      const baseSz = aspectToSize(String(aspectRatio));
      const scaleMult = resolutionTier === '4K' ? 1.5 : resolutionTier === '2K' ? 1.25 : 1;
      const width = Math.round((baseSz.width * scaleMult) / 64) * 64;
      const height = Math.round((baseSz.height * scaleMult) / 64) * 64;
      const seed =
        typeof rawSeed === 'number' && Number.isFinite(rawSeed) && rawSeed >= 0
          ? Math.floor(rawSeed)
          : Math.floor(Math.random() * 2_147_483_647);
      const steps = typeof customSteps === 'number' && customSteps >= 4 ? Math.min(60, Math.round(customSteps)) : quality === 'masterpiece' ? 24 : 8;
      const cfgVal = typeof customCfgScale === 'number' && customCfgScale >= 1 ? customCfgScale : 7;
      const denoiseVal = typeof denoiseStrength === 'number' ? Math.max(0.1, Math.min(1, denoiseStrength)) : 0.62; void cfgVal; void denoiseVal;

      // Sammle Ausgangsbild + bis zu 3 Figuren-/Stil-Referenzbilder aus Vault v2
      const referenceImages: Array<{ mimeType: string; base64: string }> = [];
      let initImageBase64: string | undefined;
      if (typeof initImageMediaId === 'string') {
        const initMedia = readMediaBufferFromVault(initImageMediaId);
        if (initMedia) {
          initImageBase64 = initMedia.buffer.toString('base64');
          referenceImages.push({ mimeType: initMedia.mimeType, base64: initImageBase64 });
        }
      }
      if (typeof maskGuideBase64 === 'string' && maskGuideBase64.trim()) {
        referenceImages.push({ mimeType: 'image/jpeg', base64: maskGuideBase64.trim() });
      }
      if (Array.isArray(referenceMediaIds)) {
        for (const refId of referenceMediaIds.slice(0, 3)) {
          if (typeof refId === 'string' && refId !== initImageMediaId) {
            const refMedia = readMediaBufferFromVault(refId);
            if (refMedia) {
              referenceImages.push({ mimeType: refMedia.mimeType, base64: refMedia.buffer.toString('base64') });
            }
          }
        }
      }

      let effectivePrompt = prompt.trim();
      if (typeof maskBase64 === 'string' && maskBase64.trim()) {
        const loc = typeof maskRegionHint === 'string' && maskRegionHint.trim() ? maskRegionHint.trim() : 'the outlined region';
        effectivePrompt =
          `Image 1 is the clean original master photograph. Image 2 is ONLY a placement guide showing a thin magenta (#FF00DC) outline at the EXACT spot (${loc}) where the edit goes. ` +
          `Generate the edited version of clean Image 1 by naturally placing or modifying "${prompt.trim()}" right inside that outlined spot, matching lighting, shadows, and perspective. ` +
          `CRITICAL: Output MUST look like a real photograph based on clean Image 1 with ZERO magenta lines, ZERO white strokes, and ZERO borders, keeping everything outside that spot 100% unchanged!`;
      } else if (initImageBase64 && referenceImages.length === 1) {
        effectivePrompt = `Use the provided image as visual foundation and apply this transformation while preserving core identity and structure: ${effectivePrompt}`;
      }
      if (typeof negativePrompt === 'string' && negativePrompt.trim()) {
        effectivePrompt += `. Avoid: ${negativePrompt.trim()}.`;
      }

      const shouldTryLocal =
        engineMode === 'local' || (engineMode === 'auto' && Boolean(localEnabled));

      let result: { buffer: Buffer; mimeType: string; engineLabel: string; seedUsed?: number } | null = null;
      let localError: string | null = null;

      if (shouldTryLocal) {
        try {
          if (freeOllamaVram) {
            await releaseOllamaVramIfNeeded(String(ollamaUrl || 'http://localhost:11434'));
          }
          const base = normalizeBaseUrl(
            String(localUrl || ''),
            localProtocol === 'comfyui' ? 'http://localhost:8188' : 'http://localhost:7860'
          );
          if (localProtocol === 'comfyui') {
            result = await generateViaComfyUi({
              baseUrl: base,
              prompt: prompt.trim(),
              negativePrompt: typeof negativePrompt === 'string' ? negativePrompt : '',
              width,
              height,
              seed,
              steps,
            });
          } else if (localProtocol === 'a1111') {
            result = await generateViaA1111({
              baseUrl: base,
              prompt: prompt.trim(),
              negativePrompt: typeof negativePrompt === 'string' ? negativePrompt : '',
              width,
              height,
              seed,
              steps: quality === 'masterpiece' ? 20 : 8,
              initImageBase64,
              maskBase64: typeof maskBase64 === 'string' && maskBase64 ? maskBase64 : undefined,
            });
          } else {
            result = await generateViaOpenAiImages({
              baseUrl: base,
              prompt: prompt.trim(),
              width,
              height,
              seed,
              steps,
            });
          }
        } catch (err: unknown) {
          localError = err instanceof Error ? err.message : String(err);
          if (engineMode === 'local') {
            throw new Error(`Lokaler Bild-Motor fehlgeschlagen: ${localError}`);
          }
        }
      }

      if (!result) {
        const provider = (cloudProvider || 'gemini') as CloudProvider;
        const trimmedClientKey = typeof clientApiKey === 'string' ? clientApiKey.trim() : undefined;
        if (provider === 'openrouter') {
          result = await generateViaOpenRouter({
            prompt: effectivePrompt,
            modelId: String(cloudModel || 'black-forest-labs/flux.2-pro'),
            aspectRatio: String(aspectRatio),
            referenceImages,
            clientApiKey: trimmedClientKey,
            modelArchitecture:
              modelArchitecture && typeof modelArchitecture === 'object'
                ? (modelArchitecture as ServerOrModelArch)
                : undefined,
          });
        } else if (provider === 'openai') {
          syncLocalEnvFromFile();
          const envOaiKey = process.env.OPENAI_API_KEY;
          const oaiKey =
            trimmedClientKey || (hasConfiguredEnvKey(envOaiKey) ? envOaiKey : undefined);
          if (!oaiKey) {
            throw new Error('Kein OpenAI-API-Schlüssel in den Einstellungen hinterlegt.');
          }
          result = await generateViaOpenAiImages({
            baseUrl: 'https://api.openai.com',
            apiKey: oaiKey,
            model: String(cloudModel || 'gpt-image-1'),
            prompt: effectivePrompt,
            width,
            height,
            seed,
            steps,
            labelPrefix: `OpenAI · ${cloudModel || 'gpt-image-1'}`,
          });
        } else {
          result = await generateViaGeminiCloud({
            prompt: effectivePrompt,
            aspectRatio: String(aspectRatio),
            modelId: String(cloudModel || 'gemini-2.5-flash-image'),
            referenceImages,
            clientApiKey: trimmedClientKey,
          });
        }
      }

      const ext = result.mimeType.includes('jpeg')
        ? 'jpg'
        : result.mimeType.includes('webp')
          ? 'webp'
          : 'png';
      const fileName = `staffelei-${Date.now()}.${ext}`;
      const stored = storeMediaBuffer(getVaultV2Paths(), result.buffer, result.mimeType, fileName);

      res.json({
        ok: true,
        mediaId: stored.mediaId,
        previewUrl: `/api/local-vault/v2/media/${stored.mediaId}`,
        mimeType: result.mimeType,
        width,
        height,
        seed: result.seedUsed ?? seed,
        durationMs: Date.now() - startedAt,
        engineLabel: result.engineLabel,
        compiledPrompt: effectivePrompt,
        fallbackNotice: localError ? `Lokaler Server nicht bereit (${localError}) – Cloud genutzt.` : undefined,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Bildgenerierung fehlgeschlagen.',
      });
    }
  });
}
