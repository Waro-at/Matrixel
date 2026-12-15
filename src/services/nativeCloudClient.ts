import type {
  Attachment,
  CloudProviderId,
  RecalledRangeMetadata,
  ResolvedThinkingTier,
  ThinkingDepth,
} from '../types/chat';
import { getApiKey, normalizeSecureProvider, type SecureKeyProvider } from './secureKeyStore';
import { nativeFetch } from './nativeHttp';
import {
  CREATE_DOCUMENT_GEMINI_DECLARATION,
  CREATE_DOCUMENT_SYSTEM_HINT,
  generateDocumentAttachment,
  isPureImageGenerationModel,
} from '../utils/documentTool';

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface NativeStreamCallbacks {
  onStatus?: (status: string) => void;
  onStep?: (step: {
    id: string;
    label: string;
    detail?: string;
    status: 'active' | 'done' | 'error';
  }) => void;
  onModelChange?: (model: string) => void;
  onImage?: (attachment: Attachment) => void;
  onRecall?: (range: RecalledRangeMetadata) => void;
  onToken: (accumulatedText: string) => void;
  onComplete: (
    finalText: string,
    metrics?: {
      inputTokens?: number;
      cachedInputTokens?: number;
      outputTokens?: number;
      thinkingTokens?: number;
      totalTokens?: number;
      tokensPerSec?: number;
      durationMs?: number;
      ttftMs?: number;
      webSearchEnabled?: boolean;
      groundingUsed?: boolean;
    }
  ) => void;
  onError: (errorMessage: string) => void;
}

export interface NativeWebSourceRef {
  title: string;
  url: string;
}

export interface NativePayloadAttachment {
  mimeType: string;
  data: string;
  name?: string;
}

export interface NativeChatMessageInput {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  attachments?: NativePayloadAttachment[];
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface NativeArchivedMessageInput extends NativeChatMessageInput {
  msgIndex?: number;
}

const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DIRECT_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
]);
const GEMINI_4_THINKING_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-carbon',
]);
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);
const ALLOWED_UTILITY_MODELS = new Set([
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
]);

function getExternalProviderMeta(provider: Exclude<CloudProviderId, 'gemini'>): {
  label: string;
  modelsUrl: string;
  chatUrl: string;
} {
  switch (provider) {
    case 'openai':
      return {
        label: 'OpenAI (ChatGPT)',
        modelsUrl: 'https://api.openai.com/v1/models',
        chatUrl: 'https://api.openai.com/v1/chat/completions',
      };
    case 'anthropic':
      return {
        label: 'Anthropic (Claude)',
        modelsUrl: 'https://api.anthropic.com/v1/models',
        chatUrl: 'https://api.anthropic.com/v1/messages',
      };
    case 'openrouter':
      return {
        label: 'OpenRouter',
        modelsUrl: 'https://openrouter.ai/api/v1/models?output_modalities=all',
        chatUrl: 'https://openrouter.ai/api/v1/chat/completions',
      };
    case 'mistral':
      return {
        label: 'Mistral AI',
        modelsUrl: 'https://api.mistral.ai/v1/models',
        chatUrl: 'https://api.mistral.ai/v1/chat/completions',
      };
  }
}

function formatExternalCloudError(providerLabel: string, status: number, rawBody: string): string {
  let upstreamMsg = '';
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') {
      upstreamMsg = parsed.error;
    } else if (parsed.error?.message) {
      upstreamMsg = parsed.error.message;
    } else if (parsed.message) {
      upstreamMsg = parsed.message;
    }
  } catch {
    upstreamMsg = rawBody.slice(0, 220).trim();
  }

  if (status === 401 || status === 403) {
    return `${providerLabel}: API-Schlüssel ungültig oder ohne Berechtigung (${status}). Bitte prüfe deinen gespeicherten Schlüssel in den Einstellungen.`;
  }
  if (status === 402 || /insufficient_quota|credit balance|billing/i.test(upstreamMsg)) {
    return `${providerLabel}: Guthaben oder Kontingent erschöpft (${status}). Bitte Konto/Abrechnung beim Anbieter prüfen.`;
  }
  if (status === 404) {
    return `${providerLabel}: Modell nicht gefunden oder für deinen Account noch nicht freigeschaltet (404).${upstreamMsg ? ` (${upstreamMsg})` : ''}`;
  }
  if (status === 429) {
    return `${providerLabel}: Anfragelimit erreicht (429). Bitte kurz warten und erneut versuchen.`;
  }
  return `${providerLabel} Fehler (HTTP ${status}): ${upstreamMsg || 'Unbekannte Antwort vom Anbieter.'}`;
}

function extractReadableGeminiApiError(rawMsg: string): string {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1 && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string };
        message?: string;
      };
      const inner = parsed.error?.message || parsed.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Ignore malformed wrapper
    }
  }
  return trimmed;
}

function formatGeminiErrorMessage(
  err: unknown,
  opts: { hasCurrentPdf?: boolean; isImageRequest?: boolean; requestedModel?: string } = {}
): string {
  const rawMessage =
    err instanceof Error ? err.message : 'Unbekannter Fehler bei der Gemini-Anfrage.';
  const readable = extractReadableGeminiApiError(rawMessage);
  const lower = `${rawMessage} ${readable}`.toLowerCase();

  if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) {
    return 'Das Gemini-Modell ist aktuell vorübergehend überlastet (503). Bitte versuche es gleich erneut.';
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return opts.isImageRequest
      ? 'Anfragelimit bzw. Kontingent für die Bildgenerierung erreicht (429). Für Bildmodelle wird ein API-Schlüssel mit aktiver Abrechnung benötigt.'
      : 'Anfragelimit erreicht (429). Bitte warte kurz oder prüfe das Kontingent deines Gemini-Schlüssels.';
  }
  if (
    rawMessage.includes('401') ||
    rawMessage.includes('403') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    lower.includes('api key not valid') ||
    lower.includes('billing')
  ) {
    return opts.isImageRequest
      ? 'Der gespeicherte Gemini API-Schlüssel hat keine Berechtigung für die Bildgenerierung oder benötigt ein Billing-Konto.'
      : 'Der gespeicherte Gemini API-Schlüssel ist ungültig oder hat keine Berechtigung.';
  }
  if (rawMessage.includes('404') || rawMessage.includes('NOT_FOUND')) {
    return `Das angeforderte Modell (${opts.requestedModel || 'Gemini'}) wurde vom API-Endpunkt nicht gefunden (404).`;
  }
  if (
    lower.includes('input stream') ||
    lower.includes('premature close') ||
    lower.includes('terminated')
  ) {
    return 'Der Antwort-Stream wurde unerwartet unterbrochen. Bitte versuche es erneut oder teste Gemini 3.1 Flash Lite.';
  }
  if (lower.includes('invalid_argument') || lower.includes('unable to process')) {
    if (opts.hasCurrentPdf) {
      return 'Die hochgeladene Datei konnte vom Modell nicht verarbeitet werden. Prüfe, ob das PDF beschädigt oder passwortgeschützt ist.';
    }
    return readable || 'Die Anfrage enthält ungültige Parameter für das ausgewählte Modell.';
  }
  return readable || 'Unbekannter Fehler bei der Gemini-Anfrage.';
}

/**
 * Reads an HTTP response either via ReadableStream (live chunks) or via text() fallback
 * (required when CapacitorHttp buffers native HTTP responses on Android/iOS).
 */
async function readResponseTextLines(
  res: Response,
  onLine: (line: string) => void
): Promise<void> {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        onLine(line);
      }
    }
    if (buffer.trim()) {
      onLine(buffer);
    }
    return;
  }

  const fullText = await res.text();
  for (const line of fullText.split('\n')) {
    onLine(line);
  }
}

function buildZeroThinkingConfig(model: string): Record<string, unknown> {
  if (model.startsWith('gemini-2.5-pro')) {
    return { thinkingBudget: 128 };
  }
  if (model.startsWith('gemini-2.5')) {
    return { thinkingBudget: 0 };
  }
  if (GEMINI_4_THINKING_MODELS.has(model) || model.startsWith('gemini-4')) {
    return { thinkingLevel: 'LOW' };
  }
  if (model.startsWith('gemini-3') && model !== 'gemini-3.1-flash-lite') {
    return { thinkingLevel: 'LOW' };
  }
  return { thinkingLevel: 'MINIMAL' };
}

function buildChatThinkingConfig(
  model: string,
  requestedDepth: ThinkingDepth = 'MEDIUM'
): { thinkingLevel?: string; thinkingBudget?: number; includeThoughts?: boolean } | undefined {
  if (DIRECT_IMAGE_MODELS.has(model) || model.includes('-image') || model.includes('nano-banana')) {
    return undefined;
  }

  if (model.startsWith('gemini-2.5-pro')) {
    const budgetMap: Record<ThinkingDepth, number> = {
      MINIMAL: 128,
      LOW: 512,
      MEDIUM: 2048,
      HIGH: 8192,
      XHIGH: 16384,
    };
    const budget = budgetMap[requestedDepth];
    return {
      thinkingBudget: budget,
      includeThoughts: true,
    };
  }

  if (model.startsWith('gemini-2.5')) {
    const budgetMap: Record<ThinkingDepth, number> = {
      MINIMAL: 0,
      LOW: 0,
      MEDIUM: 2048,
      HIGH: 8192,
      XHIGH: 12288,
    };
    const budget = budgetMap[requestedDepth];
    return {
      thinkingBudget: budget,
      ...(budget > 0 ? { includeThoughts: true } : {}),
    };
  }

  if (model === 'gemini-3.1-flash-lite') {
    const levelMap: Record<ThinkingDepth, string> = {
      MINIMAL: 'MINIMAL',
      LOW: 'LOW',
      MEDIUM: 'MEDIUM',
      HIGH: 'HIGH',
      XHIGH: 'HIGH',
    };
    return {
      thinkingLevel: levelMap[requestedDepth],
      includeThoughts: requestedDepth !== 'MINIMAL',
    };
  }

  if (model.startsWith('gemini-3')) {
    const levelMap: Record<ThinkingDepth, string> = {
      MINIMAL: 'LOW',
      LOW: 'LOW',
      MEDIUM: 'MEDIUM',
      HIGH: 'HIGH',
      XHIGH: 'HIGH',
    };
    return {
      thinkingLevel: levelMap[requestedDepth],
      includeThoughts: true,
    };
  }

  if (GEMINI_4_THINKING_MODELS.has(model) || model.startsWith('gemini-4')) {
    const supportsXHigh = model === 'gemini-4-hydrogen' || model === 'gemini-4-neon';
    const effectiveDepth =
      requestedDepth === 'XHIGH' && !supportsXHigh
        ? 'HIGH'
        : requestedDepth === 'MINIMAL'
        ? 'LOW'
        : requestedDepth;
    return {
      thinkingLevel: effectiveDepth,
      includeThoughts: true,
    };
  }

  return undefined;
}

const GENERATE_IMAGE_DECLARATION = {
  name: 'generate_image',
  description:
    'Erzeugt oder bearbeitet ein echtes Bild/Foto und zeigt es direkt im Chat an. Nutze diese Funktion immer, wenn der Nutzer ein Bild, Foto, Artwork oder eine visuelle Szene sehen möchte.',
  parameters: {
    type: 'OBJECT',
    properties: {
      prompt: {
        type: 'STRING',
        description:
          'Detaillierte Bildbeschreibung für das gewünschte Bild oder die gewünschte Bildbearbeitung.',
      },
      aspectRatio: {
        type: 'STRING',
        description:
          'Seitenverhältnis: "1:1", "16:9", "9:16", "4:3" oder "3:4". Standard ist "1:1".',
      },
    },
    required: ['prompt'],
  },
};

const RECALL_CHAT_HISTORY_DECLARATION = {
  name: 'recall_chat_history',
  description:
    'Lädt Originalnachrichten ([Msg X-Y]), eine bestimmte Anzahl älterer Nachrichten (`lastCount`) sowie hochgeladene Dateien, Textauszüge, PDFs oder Bilder aus dem komprimierten Chatverlauf im Original nach. Nutze dieses Tool immer, wenn Details fehlen, exakte Werte/Zitate nötig sind oder der Nutzer nach früheren Nachrichten bzw. hochgeladenen Dateien fragt.',
  parameters: {
    type: 'OBJECT',
    properties: {
      fromMsgIndex: {
        type: 'INTEGER',
        description: 'Start-Nachrichtennummer aus dem Stenographie-Logbuch (z. B. 1 für [Msg 1-8]).',
      },
      toMsgIndex: {
        type: 'INTEGER',
        description: 'End-Nachrichtennummer (optional, z. B. 8 für [Msg 1-8]).',
      },
      lastCount: {
        type: 'INTEGER',
        description:
          'Anzahl der letzten älteren Originalnachrichten direkt vor dem aktuellen Kontextfenster (z. B. 35, max. 80).',
      },
      filename: {
        type: 'STRING',
        description:
          'Name (oder Teil des Namens) einer früher hochgeladenen Datei bzw. eines Bildes, das im Original geladen werden soll.',
      },
      query: {
        type: 'STRING',
        description:
          'Suchbegriffe oder Thema im früheren Chatverlauf, falls weder Msg-Nummer noch Dateiname genau bekannt sind.',
      },
    },
  },
};

const IMAGE_PARAM_KEYS = new Set([
  'prompt',
  'image_prompt',
  'aspectratio',
  'aspect_ratio',
  'size',
  'style',
  'quality',
  'n',
  'negative_prompt',
  'seed',
  'model',
]);

function normalizeAspectRatioValue(raw: unknown): string {
  if (typeof raw !== 'string') return '1:1';
  const cleaned = raw.trim();
  if (ALLOWED_ASPECT_RATIOS.has(cleaned)) return cleaned;
  if (cleaned === '1792x1024' || cleaned === '1344x768') return '16:9';
  if (cleaned === '1024x1792' || cleaned === '768x1344') return '9:16';
  if (cleaned === '1152x896' || cleaned === '1280x960') return '4:3';
  if (cleaned === '896x1152' || cleaned === '960x1280') return '3:4';
  return '1:1';
}

function tryParseJsonFlexible(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    try {
      const normalized = trimmed.replace(
        /([{,]\s*)([A-Za-z_][A-Za-z0-9_.-]*)(\s*:)/g,
        '$1"$2"$3'
      );
      const parsed = JSON.parse(normalized) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function extractImageToolCallFromText(
  rawText: string,
  lastUserText = ''
): { prompt: string; aspectRatio: string } | null {
  let trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenceMatch = trimmed.match(/^```(?:json|tool|tool_code)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    trimmed = fenceMatch[1].trim();
  } else if (trimmed.startsWith('```')) {
    const firstNewline = trimmed.indexOf('\n');
    if (firstNewline !== -1) {
      trimmed = trimmed.slice(firstNewline + 1).replace(/```$/, '').trim();
    }
  }

  const inlineCallMatch = trimmed.match(/^call\s*:\s*generate_image\s*(\{[\s\S]*\})$/i);
  if (inlineCallMatch) {
    const parsedInline = tryParseJsonFlexible(inlineCallMatch[1]);
    const p =
      typeof parsedInline?.prompt === 'string'
        ? parsedInline.prompt.trim()
        : typeof parsedInline?.image_prompt === 'string'
        ? parsedInline.image_prompt.trim()
        : '';
    if (p) {
      return {
        prompt: p,
        aspectRatio: normalizeAspectRatioValue(
          parsedInline?.aspectRatio ?? parsedInline?.aspect_ratio ?? parsedInline?.size
        ),
      };
    }
  }

  const obj = tryParseJsonFlexible(trimmed);
  if (!obj) return null;

  const unwrapArgs = (val: unknown): Record<string, unknown> | null => {
    if (!val) return null;
    if (typeof val === 'string') {
      const inner = tryParseJsonFlexible(val);
      if (inner) return inner;
      if (val.trim().length >= 3) return { prompt: val.trim() };
      return null;
    }
    if (typeof val === 'object' && !Array.isArray(val)) {
      return val as Record<string, unknown>;
    }
    return null;
  };

  const extractPromptAndRatio = (
    source: Record<string, unknown> | null
  ): { prompt: string; aspectRatio: string } | null => {
    if (!source) return null;
    const rawPrompt =
      typeof source.prompt === 'string'
        ? source.prompt
        : typeof source.image_prompt === 'string'
        ? source.image_prompt
        : typeof source.description === 'string'
        ? source.description
        : '';
    const prompt = rawPrompt.trim();
    if (!prompt) return null;
    return {
      prompt,
      aspectRatio: normalizeAspectRatioValue(
        source.aspectRatio ?? source.aspect_ratio ?? source.size
      ),
    };
  };

  const toolNameRaw =
    typeof obj.name === 'string'
      ? obj.name
      : typeof obj.tool === 'string'
      ? obj.tool
      : typeof obj.tool_name === 'string'
      ? obj.tool_name
      : typeof obj.action === 'string'
      ? obj.action
      : typeof (obj.functionCall as Record<string, unknown> | undefined)?.name === 'string'
      ? String((obj.functionCall as Record<string, unknown>).name)
      : '';

  if (
    toolNameRaw &&
    /^(generate_image|dalle\.text2im|text2im|image_generation|create_image)$/i.test(
      toolNameRaw.trim()
    )
  ) {
    const fcObj =
      obj.functionCall && typeof obj.functionCall === 'object'
        ? (obj.functionCall as Record<string, unknown>)
        : undefined;
    const argSource =
      unwrapArgs(obj.arguments) ??
      unwrapArgs(obj.args) ??
      unwrapArgs(obj.parameters) ??
      unwrapArgs(obj.input) ??
      unwrapArgs(obj.action_input) ??
      unwrapArgs(fcObj?.args) ??
      obj;
    return extractPromptAndRatio(argSource);
  }

  if (obj.generate_image && typeof obj.generate_image === 'object') {
    return extractPromptAndRatio(unwrapArgs(obj.generate_image));
  }
  if (obj['dalle.text2im'] && typeof obj['dalle.text2im'] === 'object') {
    return extractPromptAndRatio(unwrapArgs(obj['dalle.text2im']));
  }

  const keys = Object.keys(obj);
  if (
    keys.length > 0 &&
    keys.every((k) => IMAGE_PARAM_KEYS.has(k.toLowerCase())) &&
    !/\b(json|schema|typescript|interface|codebeispiel)\b/i.test(lastUserText)
  ) {
    return extractPromptAndRatio(obj);
  }

  return null;
}

function getCompleteJsonEndIndex(text: string): number {
  const start = text.indexOf('{');
  if (start === -1) return -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

async function requireNativeKey(provider: SecureKeyProvider): Promise<string> {
  const canonical = normalizeSecureProvider(provider);
  const key = await getApiKey(canonical);
  if (!key) {
    const labelMap: Record<CloudProviderId, string> = {
      gemini: 'Google Gemini',
      anthropic: 'Anthropic (Claude)',
      openai: 'OpenAI (ChatGPT)',
      openrouter: 'OpenRouter',
      mistral: 'Mistral AI',
    };
    throw new Error(
      `Kein API-Schlüssel für ${labelMap[canonical]} auf diesem Gerät gespeichert. Bitte öffne Einstellungen → Modelle (im Voll-Modus), um deinen Schlüssel sicher zu hinterlegen.`
    );
  }
  return key;
}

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

    const res = await nativeFetch(meta.modelsUrl, { method: 'GET', headers });
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      return {
        ok: false,
        message: formatExternalCloudError(meta.label, res.status, raw),
      };
    }
    const json = (await res.json().catch(() => ({}))) as { data?: unknown[] };
    const latency = Math.round(performance.now() - startedAt);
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
      ? nativeFetch('https://openrouter.ai/api/v1/models?output_modalities=image', {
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

  const json = (await upstream.json()) as {
    data?: Array<any>;
  };

  let list = Array.isArray(json.data) ? json.data : [];

  if (provider === 'openrouter') {
    const byId = new Map<string, any>();
    for (const item of list) {
      if (item && typeof item.id === 'string' && item.id.trim()) {
        byId.set(item.id.trim(), item);
      }
    }
    if (openRouterImgRes && openRouterImgRes.ok) {
      const imgJson = (await openRouterImgRes.json().catch(() => null)) as {
        data?: Array<any>;
      } | null;
      for (const item of imgJson?.data ?? []) {
        if (item && typeof item.id === 'string' && item.id.trim()) {
          const idKey = item.id.trim();
          const existing = byId.get(idKey);
          byId.set(idKey, {
            ...(existing || {}),
            ...item,
            architecture: {
              ...(existing?.architecture || {}),
              ...(item.architecture || {}),
              output_modalities: Array.from(
                new Set([
                  ...(Array.isArray(existing?.architecture?.output_modalities)
                    ? existing.architecture.output_modalities
                    : []),
                  ...(Array.isArray(item.architecture?.output_modalities)
                    ? item.architecture.output_modalities
                    : []),
                  'image',
                ])
              ),
            },
          });
        }
      }
    }
    const STUDIO_OPENROUTER_IMAGE_FALLBACKS: Array<{ id: string; name: string }> = [
      { id: 'black-forest-labs/flux.2-pro', name: 'Black Forest Labs: FLUX.2 Pro' },
      { id: 'black-forest-labs/flux.2-flex', name: 'Black Forest Labs: FLUX.2 Flex' },
      { id: 'black-forest-labs/flux.2-klein-4b', name: 'Black Forest Labs: FLUX.2 Klein 4B' },
      { id: 'black-forest-labs/flux.2-max', name: 'Black Forest Labs: FLUX.2 Max' },
      { id: 'google/gemini-2.5-flash-image-preview', name: 'Google: Gemini 2.5 Flash Image Preview' },
      { id: 'bytedance-seed/seedream-4.5', name: 'ByteDance: Seedream 4.5' },
    ];
    for (const fb of STUDIO_OPENROUTER_IMAGE_FALLBACKS) {
      if (!byId.has(fb.id)) {
        byId.set(fb.id, {
          id: fb.id,
          name: fb.name,
          architecture: { modality: 'text->image', output_modalities: ['image'] },
        });
      }
    }
    list = Array.from(byId.values());
  }

  if (provider === 'openai') {
    list = list.filter((m) => {
      const id = m.id.toLowerCase();
      if (
        id.includes('embedding') ||
        id.includes('whisper') ||
        id.includes('tts') ||
        id.includes('dall-e') ||
        id.includes('moderation') ||
        id.includes('transcribe') ||
        id.includes('realtime') ||
        id.includes('audio') ||
        id.startsWith('babbage') ||
        id.startsWith('davinci')
      ) {
        return false;
      }
      return (
        id.startsWith('gpt-') ||
        id.startsWith('o1') ||
        id.startsWith('o3') ||
        id.startsWith('o4') ||
        id.startsWith('chatgpt-')
      );
    });
  }

  return list
    .map((m: any) => {
          const idLow = String(m.id || '').toLowerCase();
          const tags: string[] = [];
          const outMods: string[] = Array.isArray(m.architecture?.output_modalities) ? m.architecture.output_modalities : [];
          const modalityStr = String(m.architecture?.modality || '').toLowerCase();
          const supParams: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
          const pPrompt = m.pricing?.prompt !== undefined ? parseFloat(String(m.pricing.prompt)) : NaN;
          const pComp = m.pricing?.completion !== undefined ? parseFloat(String(m.pricing.completion)) : NaN;
          if (idLow.endsWith(':free') || (!Number.isNaN(pPrompt) && pPrompt === 0 && !Number.isNaN(pComp) && pComp === 0)) tags.push('free');
          if (outMods.includes('image') || modalityStr.includes('->image') || (modalityStr.includes('+image') && idLow.includes('image')) || /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|seedream|gpt-image|grok-.*image|photon/.test(idLow)) tags.push('image');
          if (supParams.includes('reasoning') || supParams.includes('include_reasoning') || /coder|deepseek-r1|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)) tags.push('pro');
          if (tags.includes('free') || (!Number.isNaN(pPrompt) && pPrompt > 0 && pPrompt <= 0.00000045) || /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)) tags.push('budget');
          const pImg = m.pricing?.image !== undefined ? parseFloat(String(m.pricing.image)) : NaN;
          let priceHint: string | undefined;
          if (!Number.isNaN(pPrompt) && !Number.isNaN(pComp) && (pPrompt > 0 || pComp > 0)) {
            priceHint = `${(pPrompt * 1_000_000).toFixed(2)}/${(pComp * 1_000_000).toFixed(2)} pro 1M`;
          } else if (!Number.isNaN(pImg) && pImg > 0) {
            priceHint = `$${pImg < 0.01 ? pImg.toFixed(4) : pImg.toFixed(3)}/img`;
          }
          return { id: m.id, name: m.display_name || m.name || m.id, contextLength: typeof m.context_length === 'number' ? m.context_length : undefined, tags, priceHint };
        })
    .sort((a, b) => {
      const aExp = a.id.startsWith('~') || a.name.startsWith('~') ? 1 : 0;
      const bExp = b.id.startsWith('~') || b.name.startsWith('~') ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      return a.id.localeCompare(b.id);
    });
}

export async function runNativeGeminiWebResearch(params: {
  urls: string[];
  query?: string;
  signal?: AbortSignal;
}): Promise<{ contextText: string; sources: NativeWebSourceRef[] }> {
  const apiKey = await getApiKey('gemini');
  const contextSections: string[] = [];
  const sourceMap = new Map<string, string>();

  const extractReadableFromHtml = (html: string, maxLen = 5500): string => {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    const cleaned = html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const combined = title && !cleaned.startsWith(title) ? `${title}\n${cleaned}` : cleaned;
    return combined.slice(0, maxLen);
  };

  for (const rawUrl of params.urls.slice(0, 3)) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const directRes = await nativeFetch(parsed.toString(), {
        method: 'GET',
        signal: params.signal,
      });
      if (directRes.ok) {
        const ct = (directRes.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/') || ct.includes('application/json') || ct.includes('xhtml')) {
          const body = await directRes.text();
          const text = ct.includes('html')
            ? extractReadableFromHtml(body)
            : body.replace(/\s+/g, ' ').trim().slice(0, 5500);
          if (text.length >= 120) {
            const firstLine = text.split('\n')[0]?.trim().slice(0, 100) || parsed.hostname;
            sourceMap.set(parsed.toString(), firstLine);
            contextSections.push(`[Webseite: ${parsed.toString()}]\n${text}`);
            continue;
          }
        }
      }
    } catch {
      // Fall through to Gemini urlContext if direct fetch fails
    }

    if (apiKey) {
      try {
        const res = await nativeFetch(`${GEMINI_REST_BASE}/gemini-3.1-flash-lite:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Fasse die zentralen Fakten und Daten dieser Seite sachlich in max. 200 Wörtern auf Deutsch zusammen: ${rawUrl}`,
                  },
                ],
              },
            ],
            generationConfig: {
              thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
            },
            tools: [{ urlContext: {} }],
          }),
          signal: params.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const urlSummary = (json.candidates?.[0]?.content?.parts ?? [])
            .map((p) => p.text ?? '')
            .join('')
            .trim();
          if (urlSummary) {
            sourceMap.set(rawUrl, rawUrl);
            contextSections.push(`[Webseite: ${rawUrl}]\n${urlSummary}`);
          }
        }
      } catch {
        // Ignore single URL error
      }
    }
  }

  const cleanQuery = (params.query || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (cleanQuery && cleanQuery.toUpperCase() !== 'NONE' && apiKey) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/gemini-3.1-flash-lite:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Recherchiere kurz und sachlich auf Deutsch folgende Suchanfrage und fasse aktuelle Fakten, Daten und Eckwerte in max. 180 Wörtern zusammen (keine Floskeln): ${cleanQuery}`,
                },
              ],
            },
          ],
          generationConfig: {
            thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
          },
          tools: [{ googleSearch: {} }],
        }),
        signal: params.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            };
          }>;
        };
        const candidate = json.candidates?.[0];
        const searchDigest = (candidate?.content?.parts ?? [])
          .map((p) => p.text ?? '')
          .join('')
          .trim();
        for (const gc of candidate?.groundingMetadata?.groundingChunks ?? []) {
          const uri = gc.web?.uri;
          if (uri && !sourceMap.has(uri)) {
            sourceMap.set(uri, gc.web?.title || uri);
          }
        }
        if (searchDigest) {
          contextSections.push(`[Websuche zu „${cleanQuery}“]\n${searchDigest}`);
        }
      }
    } catch {
      // Ignore search failure
    }
  }

  const sources = [...sourceMap.entries()]
    .slice(0, 6)
    .map(([url, title]) => ({ title, url }));

  return {
    contextText: contextSections.join('\n\n---\n\n'),
    sources,
  };
}

export async function streamNativeExternalCloudChat(params: {
  provider: Exclude<CloudProviderId, 'gemini'>;
  model: string;
  messages: NativeChatMessageInput[];
  systemInstruction: string;
  temperature: number;
  thinkingLevel: ThinkingDepth;
  maxOutputTokens?: number;
  isWebEnabled: boolean;
  localWebSources: NativeWebSourceRef[];
  hasLocalWebContext: boolean;
  tools?: Array<Record<string, unknown>>;
  signal: AbortSignal;
  callbacks: NativeStreamCallbacks;
}): Promise<{ toolCalls?: OpenAiToolCall[]; assistantText?: string }> {
  const {
    provider,
    model,
    messages,
    systemInstruction,
    temperature,
    thinkingLevel,
    maxOutputTokens,
    isWebEnabled,
    localWebSources,
    hasLocalWebContext,
    tools,
    signal,
    callbacks,
  } = params;

  const startTime = performance.now();
  let firstTokenMs: number | undefined;
  let accumulated = '';
  let inThoughtBlock = false;
  const meta = getExternalProviderMeta(provider);
  const apiKey = await requireNativeKey(provider);

  callbacks.onStep?.({
    id: 'cloud-connect',
    label: `Verbinde direkt mit ${meta.label} (${model})`,
    status: 'active',
  });
  callbacks.onStatus?.(`Verbinde direkt mit ${meta.label}…`);

  const rawTemp = Number.isFinite(temperature)
    ? Math.max(0, Math.min(1.5, temperature))
    : 0.7;

  if (provider === 'anthropic') {
    const anthropicMessages: Array<{
      role: 'user' | 'assistant';
      content: Array<Record<string, unknown>>;
    }> = [];

    for (const m of messages) {
      if (m.role === 'system') continue;
      const role: 'user' | 'assistant' = m.role === 'assistant' ? 'assistant' : 'user';
      const blocks: Array<Record<string, unknown>> = [];
      for (const att of m.attachments ?? []) {
        if (att.mimeType.startsWith('image/') && att.data) {
          blocks.push({
            type: 'image',
            source: {
              type: 'base64',
              media_type: att.mimeType,
              data: att.data,
            },
          });
        } else if (att.mimeType === 'application/pdf' && att.data) {
          blocks.push({
            type: 'document',
            source: {
              type: 'base64',
              media_type: 'application/pdf',
              data: att.data,
            },
          });
        }
      }
      if (m.content && m.content.trim()) {
        blocks.push({ type: 'text', text: m.content });
      } else if (blocks.length > 0) {
        blocks.push({ type: 'text', text: 'Analysiere diesen Anhang.' });
      }
      if (blocks.length === 0) continue;

      const prev = anthropicMessages[anthropicMessages.length - 1];
      if (prev && prev.role === role) {
        prev.content.push(...blocks);
      } else {
        anthropicMessages.push({ role, content: blocks });
      }
    }

    if (anthropicMessages.length > 0 && anthropicMessages[0].role !== 'user') {
      anthropicMessages.unshift({
        role: 'user',
        content: [{ type: 'text', text: 'Verlauf fortsetzen.' }],
      });
    }

    const useExtendedThinking =
      thinkingLevel === 'MEDIUM' || thinkingLevel === 'HIGH' || thinkingLevel === 'XHIGH';
    const budgetTokens =
      thinkingLevel === 'XHIGH' ? 12000 : thinkingLevel === 'HIGH' ? 8192 : 3072;

    const payload: Record<string, unknown> = {
      model,
      max_tokens: useExtendedThinking ? Math.max(8192, budgetTokens + 4096) : 8192,
      stream: true,
      messages: anthropicMessages.length < 2 ? anthropicMessages : anthropicMessages.map((m, idx) => {
        if (idx !== anthropicMessages.length - 2) return m;
        const c = m.content as unknown;
        if (typeof c === 'string' && c.length > 0) {
          return { ...m, content: [{ type: 'text', text: c, cache_control: { type: 'ephemeral' } }] };
        }
        if (Array.isArray(c) && c.length > 0) {
          const arr = c as Array<Record<string, unknown>>;
          return { ...m, content: arr.map((b, bi) => bi === arr.length - 1 ? { ...b, cache_control: { type: 'ephemeral' } } : b) };
        }
        return m;
      }),
      ...(systemInstruction.trim()
        ? {
            system:
              systemInstruction.trim().length >= 1024
                ? [{ type: 'text', text: systemInstruction.trim(), cache_control: { type: 'ephemeral' } }]
                : systemInstruction.trim(),
          }
        : {}),
      ...(useExtendedThinking
        ? { thinking: { type: 'enabled', budget_tokens: budgetTokens } }
        : { temperature: Math.min(1, rawTemp) }),
    };

    const upstream = await nativeFetch(meta.chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      throw new Error(formatExternalCloudError(meta.label, upstream.status, errText));
    }

    callbacks.onStep?.({
      id: 'cloud-connect',
      label: `Verbunden mit ${meta.label} (${model})`,
      status: 'done',
    });
    callbacks.onStatus?.('Antwort wird generiert…');

    let inputTokens = 0;
    let cachedInputTokens = 0;
    let outputTokens = 0;

    const handleAnthropicLine = (rawLine: string) => {
      const trimmed = rawLine.trim();
      if (!trimmed.startsWith('data:')) return;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') return;
      try {
        const ev = JSON.parse(jsonStr) as {
          type?: string;
          message?: { usage?: { input_tokens?: number; output_tokens?: number } };
          usage?: { output_tokens?: number };
          delta?: { type?: string; text?: string; thinking?: string };
          error?: { message?: string };
        };
        if (ev.type === 'error' && ev.error?.message) {
          throw new Error(ev.error.message);
        }
        if (ev.type === 'message_start' && ev.message?.usage) {
          inputTokens = ev.message.usage.input_tokens ?? inputTokens;
          outputTokens = ev.message.usage.output_tokens ?? outputTokens;
        }
        if (ev.type === 'message_delta' && ev.usage) {
          outputTokens = ev.usage.output_tokens ?? outputTokens;
        }
        if (ev.type === 'content_block_delta' && ev.delta) {
          if (ev.delta.type === 'thinking_delta' && ev.delta.thinking) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
            }
            accumulated += ev.delta.thinking;
            callbacks.onToken(accumulated);
          } else if (ev.delta.type === 'text_delta' && ev.delta.text) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (inThoughtBlock) {
              accumulated += '\n</think>\n\n';
              inThoughtBlock = false;
            }
            callbacks.onStatus?.('Antwort wird geschrieben…');
            accumulated += ev.delta.text;
            callbacks.onToken(accumulated);
          }
        }
      } catch (err) {
        if (err instanceof Error && !err.message.includes('JSON')) {
          throw err;
        }
      }
    };

    await readResponseTextLines(upstream, handleAnthropicLine);

    if (inThoughtBlock) {
      accumulated += '\n</think>';
    }
    if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
      const sourceLines = localWebSources.map((s) => `- [${s.title}](${s.url})`).join('\n');
      accumulated += `\n\n**Quellen:**\n${sourceLines}`;
      callbacks.onToken(accumulated);
    }
    if (!accumulated.trim()) {
      throw new Error(`${meta.label} hat eine leere Antwort zurückgegeben.`);
    }

    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    callbacks.onComplete(accumulated, {
      inputTokens: inputTokens || undefined,
      cachedInputTokens: cachedInputTokens || undefined,
      outputTokens: outputTokens || undefined,
      totalTokens: inputTokens + outputTokens || undefined,
      tokensPerSec:
        outputTokens && durationMs > 0
          ? Number((outputTokens / (durationMs / 1000)).toFixed(1))
          : undefined,
      durationMs,
      ttftMs: firstTokenMs,
      webSearchEnabled: isWebEnabled,
      groundingUsed: hasLocalWebContext || localWebSources.length > 0,
    });
    return {};
  }

  // OpenAI, OpenRouter & Mistral
  const openAiMessages: Array<Record<string, unknown>> = [];
  if (systemInstruction.trim()) {
    const sysTxt = systemInstruction.trim();
    const orAnthSys = provider === 'openrouter' && model.toLowerCase().startsWith('anthropic/') && sysTxt.length >= 1024;
    openAiMessages.push({
      role: 'system',
      content: orAnthSys ? [{ type: 'text', text: sysTxt, cache_control: { type: 'ephemeral' } }] : sysTxt,
    });
  }
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      openAiMessages.push({
        role: 'tool',
        content: m.content ?? '',
        ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
        ...(m.name ? { name: m.name } : {}),
      });
      continue;
    }
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      openAiMessages.push({
        role: 'assistant',
        content: m.content || '',
        tool_calls: m.tool_calls,
      });
      continue;
    }
    const imageAtts = (m.attachments ?? []).filter(
      (a) => a.mimeType.startsWith('image/') && a.data
    );
    if (imageAtts.length > 0 && m.role === 'user') {
      openAiMessages.push({
        role: 'user',
        content: [
          ...imageAtts.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.data}` },
          })),
          { type: 'text', text: m.content || 'Analysiere dieses Bild.' },
        ],
      });
    } else if (m.content && m.content.trim()) {
      openAiMessages.push({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      });
    }
  }

  if (openAiMessages.length === 0) {
    throw new Error('Keine gültigen Nachrichten zum Senden vorhanden.');
  }

  const lowerModel = model.toLowerCase();
  const isOpenAiReasoningOnly =
    provider === 'openai' &&
    (/^o[1-9]\b/.test(lowerModel) ||
      lowerModel.startsWith('o1-') ||
      lowerModel.startsWith('o3') ||
      lowerModel.startsWith('o4') ||
      lowerModel.startsWith('gpt-5'));
  const isOpenRouterImageModel = isPureImageGenerationModel(provider, model);
  const isOpenRouterReasoning =
    provider === 'openrouter' &&
    !isOpenRouterImageModel &&
    /carbon|neon|argon|pro|thinking|r1|qwq|o1|o3|o4|gpt-5/i.test(lowerModel);
  const openRouterMaxTokens =
    typeof maxOutputTokens === 'number' &&
    Number.isFinite(maxOutputTokens) &&
    maxOutputTokens >= 1024
      ? Math.round(maxOutputTokens)
      : undefined;

  const hasTools = Array.isArray(tools) && tools.length > 0 && !isOpenRouterImageModel;
  const requestBody: Record<string, unknown> = {
    model,
    messages: (() => {
          const orAnthMsgs = provider === 'openrouter' && lowerModel.startsWith('anthropic/');
          if (!orAnthMsgs || openAiMessages.length < 2) return openAiMessages;
          return openAiMessages.map((m, idx) => {
            if (idx !== openAiMessages.length - 2 || m.role === 'system') return m;
            if (typeof m.content === 'string' && m.content.length > 0) {
              return { ...m, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] };
            }
            if (Array.isArray(m.content) && m.content.length > 0) {
              const arr = m.content as Array<Record<string, unknown>>;
              return {
                ...m,
                content: arr.map((b, bi) => (bi === arr.length - 1 ? { ...b, cache_control: { type: 'ephemeral' } } : b)),
              };
            }
            return m;
          });
        })(),
    stream: !isOpenRouterImageModel,
    ...(provider !== 'mistral' && !isOpenRouterImageModel
      ? { stream_options: { include_usage: true } }
      : {}),
    ...(hasTools ? { tools, tool_choice: 'auto' } : {}),
    ...(isOpenAiReasoningOnly
      ? {
          reasoning_effort:
            thinkingLevel === 'MINIMAL' || thinkingLevel === 'LOW'
              ? 'low'
              : thinkingLevel === 'MEDIUM'
              ? 'medium'
              : 'high',
        }
      : { temperature: rawTemp }),
    ...(provider === 'openrouter'
      ? {
          ...(typeof openRouterMaxTokens === 'number' ? { max_tokens: openRouterMaxTokens } : {}),
          ...(isOpenRouterReasoning
            ? {
                reasoning: {
                  effort:
                    thinkingLevel === 'MINIMAL' || thinkingLevel === 'LOW'
                      ? 'low'
                      : thinkingLevel === 'MEDIUM'
                      ? 'medium'
                      : 'high',
                },
              }
            : {}),
          ...(isOpenRouterImageModel ? { modalities: ['image', 'text'] } : {}),
        }
      : {}),
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://matrixel.app';
    headers['X-Title'] = 'Matrixel';
  }

  const upstream = await nativeFetch(meta.chatUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
    signal,
  });

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => '');
    const err = new Error(formatExternalCloudError(meta.label, upstream.status, errText));
    (err as Error & { httpStatus?: number }).httpStatus = upstream.status;
    throw err;
  }

  callbacks.onStep?.({
    id: 'cloud-connect',
    label: `Verbunden mit ${meta.label} (${model})`,
    status: 'done',
  });
  callbacks.onStatus?.('Antwort wird generiert…');

  const extractContentText = (raw: unknown): string => {
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
      return raw
        .map((part) => {
          if (typeof part === 'string') return part;
          if (
            part &&
            typeof part === 'object' &&
            'text' in part &&
            typeof (part as { text?: unknown }).text === 'string'
          ) {
            return (part as { text: string }).text;
          }
          return '';
        })
        .join('');
    }
    return '';
  };

  const extractReasoningText = (obj: Record<string, unknown> | undefined): string => {
    if (!obj) return '';
    if (typeof obj.reasoning_content === 'string' && obj.reasoning_content) {
      return obj.reasoning_content;
    }
    if (typeof obj.reasoning === 'string' && obj.reasoning) {
      return obj.reasoning;
    }
    if (Array.isArray(obj.reasoning_details)) {
      return obj.reasoning_details
        .map((item) => {
          if (!item || typeof item !== 'object') return '';
          const rec = item as Record<string, unknown>;
          if (typeof rec.text === 'string') return rec.text;
          if (typeof rec.summary === 'string') return rec.summary;
          return '';
        })
        .join('');
    }
    return '';
  };

  let usageStats: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
  let lastFinishReason = '';
  const toolCallsMap = new Map<number, OpenAiToolCall>();
  const seenAttachmentKeys = new Set<string>();
  const pendingRemoteUrls: Array<{ url: string; name?: string }> = [];
  let emittedAttachmentCount = 0;

  const extensionForMimeType = (mimeType: string): string => {
    const clean = mimeType.toLowerCase().split(';')[0].trim();
    switch (clean) {
      case 'image/png':
        return '.png';
      case 'image/jpeg':
      case 'image/jpg':
        return '.jpg';
      case 'image/webp':
        return '.webp';
      case 'image/gif':
        return '.gif';
      case 'image/svg+xml':
        return '.svg';
      case 'application/pdf':
        return '.pdf';
      case 'audio/mpeg':
        return '.mp3';
      case 'audio/wav':
        return '.wav';
      case 'text/csv':
        return '.csv';
      case 'text/markdown':
        return '.md';
      default:
        return '.bin';
    }
  };

  const emitDecodedAttachment = (
    rawMimeType: string,
    rawBase64: string,
    preferredName?: string
  ) => {
    const mimeType = rawMimeType.trim().toLowerCase() || 'application/octet-stream';
    const dataBase64 = rawBase64.replace(/\s+/g, '');
    if (!dataBase64) return;
    const dedupeKey = `${mimeType}:${dataBase64.length}:${dataBase64.slice(0, 32)}:${dataBase64.slice(-32)}`;
    if (seenAttachmentKeys.has(dedupeKey)) return;
    seenAttachmentKeys.add(dedupeKey);
    emittedAttachmentCount += 1;
    if (firstTokenMs === undefined) {
      firstTokenMs = Math.round(performance.now() - startTime);
    }
    const ext = extensionForMimeType(mimeType);
    const fallbackPrefix = mimeType.startsWith('image/') ? 'matrixel-bild' : 'matrixel-datei';
    const name =
      preferredName && preferredName.trim()
        ? preferredName.trim()
        : `${fallbackPrefix}-${emittedAttachmentCount}${ext}`;
    const id = `att-${Date.now()}-${emittedAttachmentCount}-${Math.random().toString(36).slice(2, 6)}`;
    callbacks.onImage?.({
      id,
      name,
      mimeType,
      dataBase64,
      ...(mimeType.startsWith('image/')
        ? { previewUrl: `data:${mimeType};base64,${dataBase64}` }
        : {}),
    });
  };

  const tryEmitDataUrl = (rawUrl: unknown, preferredName?: string) => {
    if (typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    const match = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i.exec(trimmed);
    if (match) {
      emitDecodedAttachment(match[1], match[2], preferredName);
      return;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      if (!pendingRemoteUrls.some((item) => item.url === trimmed)) {
        pendingRemoteUrls.push({ url: trimmed, name: preferredName });
      }
    }
  };

  const extractAndEmitAttachments = (obj: Record<string, unknown> | undefined) => {
    if (!obj) return;

    if (Array.isArray(obj.images)) {
      for (const imgEntry of obj.images) {
        if (typeof imgEntry === 'string') {
          tryEmitDataUrl(imgEntry);
        } else if (imgEntry && typeof imgEntry === 'object') {
          const rec = imgEntry as Record<string, unknown>;
          const imgUrlObj = rec.image_url as Record<string, unknown> | string | undefined;
          const urlCandidate =
            typeof imgUrlObj === 'string'
              ? imgUrlObj
              : imgUrlObj && typeof imgUrlObj === 'object'
              ? imgUrlObj.url
              : rec.url;
          tryEmitDataUrl(urlCandidate, typeof rec.name === 'string' ? rec.name : undefined);
        }
      }
    }

    if (obj.audio && typeof obj.audio === 'object') {
      const audioRec = obj.audio as Record<string, unknown>;
      if (typeof audioRec.data === 'string' && audioRec.data.trim()) {
        const trimmedAudio = audioRec.data.trim();
        if (/^data:/i.test(trimmedAudio)) {
          tryEmitDataUrl(trimmedAudio);
        } else {
          emitDecodedAttachment('audio/wav', trimmedAudio);
        }
      }
    }

    if (Array.isArray(obj.content)) {
      for (const part of obj.content) {
        if (!part || typeof part !== 'object') continue;
        const rec = part as Record<string, unknown>;
        const partType = typeof rec.type === 'string' ? rec.type.toLowerCase() : '';
        if (partType === 'image_url' || rec.image_url !== undefined) {
          const imgUrlObj = rec.image_url as Record<string, unknown> | string | undefined;
          const urlCandidate =
            typeof imgUrlObj === 'string'
              ? imgUrlObj
              : imgUrlObj && typeof imgUrlObj === 'object'
              ? imgUrlObj.url
              : rec.url;
          tryEmitDataUrl(urlCandidate);
        } else if (partType === 'file' || rec.file !== undefined) {
          const fileRec = (rec.file && typeof rec.file === 'object'
            ? rec.file
            : rec) as Record<string, unknown>;
          const fileName =
            typeof fileRec.filename === 'string'
              ? fileRec.filename
              : typeof fileRec.name === 'string'
              ? fileRec.name
              : undefined;
          const fileData =
            typeof fileRec.file_data === 'string'
              ? fileRec.file_data
              : typeof fileRec.data === 'string'
              ? fileRec.data
              : typeof fileRec.url === 'string'
              ? fileRec.url
              : undefined;
          if (fileData) {
            if (/^data:/i.test(fileData.trim())) {
              tryEmitDataUrl(fileData, fileName);
            } else {
              const mime =
                typeof fileRec.mime_type === 'string'
                  ? fileRec.mime_type
                  : typeof fileRec.mimeType === 'string'
                  ? fileRec.mimeType
                  : 'application/octet-stream';
              emitDecodedAttachment(mime, fileData, fileName);
            }
          }
        } else if (
          partType === 'inline_data' ||
          rec.inline_data !== undefined ||
          rec.inlineData !== undefined
        ) {
          const inlineRec = (
            rec.inline_data && typeof rec.inline_data === 'object'
              ? rec.inline_data
              : rec.inlineData && typeof rec.inlineData === 'object'
              ? rec.inlineData
              : rec
          ) as Record<string, unknown>;
          if (typeof inlineRec.data === 'string' && inlineRec.data.trim()) {
            const trimmedInline = inlineRec.data.trim();
            if (/^data:/i.test(trimmedInline)) {
              tryEmitDataUrl(trimmedInline);
            } else {
              const mime =
                typeof inlineRec.mime_type === 'string'
                  ? inlineRec.mime_type
                  : typeof inlineRec.mimeType === 'string'
                  ? inlineRec.mimeType
                  : 'application/octet-stream';
              emitDecodedAttachment(mime, trimmedInline);
            }
          }
        }
      }
    }
  };

  const processParsedObject = (parsed: Record<string, unknown>) => {
    const topErr = parsed.error;
    if (typeof topErr === 'string' && topErr.trim()) {
      throw new Error(`${meta.label}: ${topErr.trim()}`);
    }
    if (topErr && typeof topErr === 'object') {
      const rec = topErr as { message?: unknown };
      if (typeof rec.message === 'string' && rec.message.trim()) {
        throw new Error(`${meta.label}: ${rec.message.trim()}`);
      }
    }
    if (parsed.usage && typeof parsed.usage === 'object') {
      const u = parsed.usage as { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      const cachedTok = u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens;
      usageStats = { inputTokens: u.prompt_tokens, cachedInputTokens: typeof cachedTok === 'number' && cachedTok > 0 ? cachedTok : undefined, outputTokens: u.completion_tokens, totalTokens: u.total_tokens };
    }
    const firstChoice = Array.isArray(parsed.choices)
      ? (parsed.choices[0] as Record<string, unknown> | undefined)
      : undefined;
    if (firstChoice && typeof firstChoice.finish_reason === 'string' && firstChoice.finish_reason) {
      lastFinishReason = firstChoice.finish_reason;
    }
    const deltaOrMsg = (firstChoice?.delta ?? firstChoice?.message) as
      | Record<string, unknown>
      | undefined;

    if (deltaOrMsg && Array.isArray(deltaOrMsg.tool_calls)) {
      for (let i = 0; i < deltaOrMsg.tool_calls.length; i++) {
        const tcRaw = deltaOrMsg.tool_calls[i] as Record<string, unknown> | undefined;
        if (!tcRaw || typeof tcRaw !== 'object') continue;
        const idx = typeof tcRaw.index === 'number' ? tcRaw.index : i;
        const existing = toolCallsMap.get(idx) ?? {
          id: typeof tcRaw.id === 'string' && tcRaw.id ? tcRaw.id : `call_${idx}`,
          type: 'function' as const,
          function: { name: '', arguments: '' },
        };
        if (typeof tcRaw.id === 'string' && tcRaw.id) {
          existing.id = tcRaw.id;
        }
        const fn = tcRaw.function as Record<string, unknown> | undefined;
        if (fn && typeof fn === 'object') {
          if (typeof fn.name === 'string' && fn.name) {
            existing.function.name += fn.name;
          }
          if (typeof fn.arguments === 'string' && fn.arguments) {
            existing.function.arguments += fn.arguments;
          }
        }
        toolCallsMap.set(idx, existing);
      }
    }

    extractAndEmitAttachments(deltaOrMsg);
    const thoughtChunk = extractReasoningText(deltaOrMsg);
    if (thoughtChunk) {
      if (firstTokenMs === undefined) {
        firstTokenMs = Math.round(performance.now() - startTime);
      }
      if (!inThoughtBlock) {
        accumulated += '<think>\n';
        inThoughtBlock = true;
      }
      accumulated += thoughtChunk;
      callbacks.onToken(accumulated);
    }

    const textChunk = extractContentText(deltaOrMsg?.content);
    if (textChunk) {
      if (firstTokenMs === undefined) {
        firstTokenMs = Math.round(performance.now() - startTime);
      }
      if (inThoughtBlock) {
        accumulated += '\n</think>\n\n';
        inThoughtBlock = false;
      }
      callbacks.onStatus?.('Antwort wird geschrieben…');
      accumulated += textChunk;
      callbacks.onToken(accumulated);
    }
  };

  const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
  if (upstreamType.includes('application/json') && !upstreamType.includes('text/event-stream')) {
    const jsonBody = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
    if (!jsonBody) {
      throw new Error(`${meta.label} hat eine ungültige JSON-Antwort geliefert.`);
    }
    processParsedObject(jsonBody);
  } else {
    await readResponseTextLines(upstream, (rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return;
      let payloadStr = '';
      if (trimmed.startsWith('data:')) {
        payloadStr = trimmed.slice(5).trim();
      } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        payloadStr = trimmed;
      } else {
        return;
      }
      if (!payloadStr || payloadStr === '[DONE]') return;
      try {
        const parsed = JSON.parse(payloadStr) as Record<string, unknown>;
        processParsedObject(parsed);
      } catch (err) {
        if (err instanceof Error && !err.message.includes('JSON')) {
          throw err;
        }
      }
    });
  }

  if (pendingRemoteUrls.length > 0 && !signal.aborted) {
    for (const remote of pendingRemoteUrls) {
      try {
        const imgRes = await nativeFetch(remote.url, { method: 'GET', signal });
        if (!imgRes.ok) continue;
        const mime =
          (imgRes.headers.get('content-type') || 'image/png').split(';')[0].trim() || 'image/png';
        const arrayBuf = await imgRes.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        emitDecodedAttachment(mime, btoa(binary), remote.name);
      } catch {
        // Ignore single remote image download failure
      }
    }
  }

  if (inThoughtBlock) {
    accumulated += '\n</think>';
  }

  const collectedToolCalls = Array.from(toolCallsMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc)
    .filter((tc) => Boolean(tc.function.name));

  if (collectedToolCalls.length > 0) {
    return {
      toolCalls: collectedToolCalls,
      assistantText: accumulated,
    };
  }

  if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
    const sourceLines = localWebSources.map((s) => `- [${s.title}](${s.url})`).join('\n');
    accumulated += `\n\n**Quellen:**\n${sourceLines}`;
    callbacks.onToken(accumulated);
  }
  if (!accumulated.trim() && emittedAttachmentCount === 0) {
    const reasonHint =
      lastFinishReason === 'content_filter'
        ? 'Die Antwort wurde vom Sicherheitsfilter des Modells blockiert (content_filter).'
        : lastFinishReason === 'length'
        ? 'Das Ausgabelimit wurde erreicht (length).'
        : 'Der Anbieter hat keine Textantwort geliefert.';
    throw new Error(`${meta.label} (${model}) hat keine Antwort geliefert. ${reasonHint}`);
  }

  const durationMs = Math.max(1, Math.round(performance.now() - startTime));
  const outCount = usageStats?.outputTokens;
  callbacks.onComplete(accumulated, {
    inputTokens: usageStats?.inputTokens,
    cachedInputTokens: usageStats?.cachedInputTokens,
    outputTokens: outCount,
    totalTokens: usageStats?.totalTokens,
    tokensPerSec:
      outCount && durationMs > 0
        ? Number((outCount / (durationMs / 1000)).toFixed(1))
        : undefined,
    durationMs,
    ttftMs: firstTokenMs,
    webSearchEnabled: isWebEnabled,
    groundingUsed: hasLocalWebContext || localWebSources.length > 0,
  });
  return {};
}

export async function streamNativeGeminiChat(params: {
  model: string;
  messages: NativeChatMessageInput[];
  archivedMessages?: NativeArchivedMessageInput[];
  allowArchiveAccess?: boolean;
  onLoadArchiveMessages?: (args?: {
    fromMsgIndex?: number;
    toMsgIndex?: number;
    lastCount?: number;
    filename?: string;
    query?: string;
  }) => Promise<NativeArchivedMessageInput[]>;
  systemInstruction: string;
  thinkingLevel: ThinkingDepth;
  forceImage?: boolean;
  webSearchEnabled: boolean;
  signal: AbortSignal;
  callbacks: NativeStreamCallbacks;
}): Promise<void> {
  const {
    model,
    messages,
    archivedMessages: rawArchivedMessages = [],
    allowArchiveAccess = true,
    onLoadArchiveMessages,
    systemInstruction,
    thinkingLevel,
    forceImage,
    webSearchEnabled,
    signal,
    callbacks,
  } = params;
  let archivedMessages = allowArchiveAccess ? rawArchivedMessages : [];
  let remoteArchiveLoadedInTurn = false;

  const apiKey = await requireNativeKey('gemini');
  const startTime = performance.now();
  let firstTokenMs: number | undefined;
  let accumulated = '';
  let inThoughtBlock = false;
  let generatedImageCount = 0;
  let groundingUsed = false;

  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const currentAttachments = lastUserMessage?.attachments ?? [];
  const currentPdfNames = currentAttachments
    .filter((a) => a.mimeType === 'application/pdf')
    .map((a) => a.name || 'Dokument.pdf');
  const currentImageAttachments = currentAttachments.filter(
    (a) => a.mimeType.startsWith('image/') && Boolean(a.data)
  );
  const hasCurrentPdf = currentPdfNames.length > 0;
  const hasCurrentImages = currentImageAttachments.length > 0;
  const isDirectImage = Boolean(forceImage) || DIRECT_IMAGE_MODELS.has(model);

  let latestUsage:
    | { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number }
    | undefined;

  const generateImageDirect = async (
    promptText: string,
    aspectRatioRaw: string | undefined,
    imageModelId = 'gemini-3.1-flash-lite-image'
  ) => {
    const aspectRatio =
      aspectRatioRaw && ALLOWED_ASPECT_RATIOS.has(aspectRatioRaw) ? aspectRatioRaw : '1:1';
    const imgParts: Array<Record<string, unknown>> = [];
    for (const imgAtt of currentImageAttachments) {
      imgParts.push({
        inlineData: {
          mimeType: imgAtt.mimeType,
          data: imgAtt.data,
        },
      });
    }
    imgParts.push({ text: promptText });

    const imgRes = await nativeFetch(`${GEMINI_REST_BASE}/${imageModelId}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: imgParts }],
        generationConfig: {
          imageConfig: { aspectRatio },
        },
      }),
      signal,
    });

    if (!imgRes.ok) {
      const errText = await imgRes.text().catch(() => '');
      throw new Error(
        formatGeminiErrorMessage(new Error(`HTTP ${imgRes.status}: ${errText}`), {
          hasCurrentPdf,
          isImageRequest: true,
          requestedModel: imageModelId,
        })
      );
    }

    const json = (await imgRes.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    const generatedImages: Attachment[] = [];
    const extraTexts: string[] = [];
    const resParts = json.candidates?.[0]?.content?.parts ?? [];
    resParts.forEach((p, idx) => {
      if (p.inlineData?.data) {
        const mime = p.inlineData.mimeType ?? 'image/png';
        const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
        generatedImages.push({
          id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: `matrixel-bild-${idx + 1}.${ext}`,
          mimeType: mime,
          dataBase64: p.inlineData.data,
          previewUrl: `data:${mime};base64,${p.inlineData.data}`,
        });
      } else if (p.text) {
        extraTexts.push(p.text);
      }
    });

    if (json.usageMetadata) {
      latestUsage = {
        inputTokens: (latestUsage?.inputTokens ?? 0) + (json.usageMetadata.promptTokenCount ?? 0),
        outputTokens:
          (latestUsage?.outputTokens ?? 0) + (json.usageMetadata.candidatesTokenCount ?? 0),
        thinkingTokens: latestUsage?.thinkingTokens,
        totalTokens: (latestUsage?.totalTokens ?? 0) + (json.usageMetadata.totalTokenCount ?? 0),
      };
    }

    return {
      images: generatedImages,
      text: extraTexts.join('\n').trim(),
    };
  };

  if (isDirectImage) {
    const targetImageModel = DIRECT_IMAGE_MODELS.has(model) ? model : 'gemini-3.1-flash-lite-image';
    const promptText = lastUserMessage?.content?.trim() || 'Erstelle ein ansprechendes Bild.';
    callbacks.onModelChange?.(targetImageModel);
    callbacks.onStatus?.(`Bild wird direkt mit ${targetImageModel} generiert…`);
    callbacks.onStep?.({
      id: 'image-gen',
      label: `Bild wird mit ${targetImageModel} generiert`,
      status: 'active',
    });

    const { images, text } = await generateImageDirect(promptText, '1:1', targetImageModel);
    if (images.length === 0) {
      throw new Error(
        text || 'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
      );
    }

    for (const img of images) {
      generatedImageCount += 1;
      if (firstTokenMs === undefined) {
        firstTokenMs = Math.round(performance.now() - startTime);
      }
      callbacks.onImage?.(img);
    }
    callbacks.onStep?.({ id: 'image-gen', label: 'Bild erfolgreich generiert', status: 'done' });
    if (text) {
      accumulated += text;
      callbacks.onToken(accumulated);
    }
    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    callbacks.onComplete(accumulated, {
      ...latestUsage,
      durationMs,
      ttftMs: firstTokenMs,
    });
    return;
  }

  const resolveArchivedRecall = (args: Record<string, unknown> | undefined) => {
    const rawFrom =
      typeof args?.fromMsgIndex === 'number' && Number.isFinite(args.fromMsgIndex)
        ? Math.floor(args.fromMsgIndex)
        : undefined;
    const rawTo =
      typeof args?.toMsgIndex === 'number' && Number.isFinite(args.toMsgIndex)
        ? Math.floor(args.toMsgIndex)
        : undefined;
    const rawLastCount =
      typeof args?.lastCount === 'number' && Number.isFinite(args.lastCount)
        ? Math.max(1, Math.min(80, Math.floor(args.lastCount)))
        : undefined;
    const rawFilename = typeof args?.filename === 'string' ? args.filename.trim() : '';
    const rawQuery = typeof args?.query === 'string' ? args.query.trim() : '';

    let selected: NativeArchivedMessageInput[] = [];
    let reasonLabel = '';

    if (rawFilename) {
      const needle = rawFilename.toLowerCase();
      const hitIndices = new Set<number>();
      archivedMessages.forEach((m, idx) => {
        const hasHit = (m.attachments ?? []).some((a) =>
          (a.name || '').toLowerCase().includes(needle)
        );
        if (hasHit) {
          hitIndices.add(idx);
          if (idx + 1 < archivedMessages.length) hitIndices.add(idx + 1);
        }
      });
      selected = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
      reasonLabel = `Datei „${rawFilename}“`;
    }

    if (selected.length === 0 && rawLastCount !== undefined) {
      selected = archivedMessages.slice(-rawLastCount);
      reasonLabel = `Letzte ${selected.length} Originalnachrichten`;
    }

    if (selected.length === 0 && rawFrom !== undefined && rawFrom > 0) {
      const lo = rawFrom;
      const hi = rawTo !== undefined && rawTo >= lo ? Math.min(rawTo, lo + 79) : lo + 19;
      selected = archivedMessages.filter(
        (m) => typeof m.msgIndex === 'number' && m.msgIndex >= lo && m.msgIndex <= hi
      );
      reasonLabel = `Msg ${lo}${hi !== lo ? `–${hi}` : ''}`;
    }

    if (selected.length === 0 && rawQuery) {
      const wantsFirst =
        /\b(erste[rnms]?|allererste[rnms]?|anfang|beginn|ursprung|zuerst|damals|früheste[rnms]?)\b/i.test(
          rawQuery
        );
      const words = Array.from(
        new Set(
          rawQuery
            .toLowerCase()
            .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3)
        )
      );
      const scored = archivedMessages
        .map((m, idx) => {
          const haystack = [
            m.content || '',
            ...(m.attachments ?? []).map((a) => a.name || ''),
          ]
            .join(' ')
            .toLowerCase();
          let score = 0;
          for (const w of words) {
            if (haystack.includes(w)) score += 1;
          }
          return { idx, msgIndex: m.msgIndex ?? 0, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) =>
          wantsFirst
            ? a.msgIndex - b.msgIndex || b.score - a.score
            : b.score - a.score || b.idx - a.idx
        )
        .slice(0, 4);

      const hitIndices = new Set<number>();
      for (const item of scored) {
        if (item.idx > 0) hitIndices.add(item.idx - 1);
        hitIndices.add(item.idx);
        if (item.idx + 1 < archivedMessages.length) hitIndices.add(item.idx + 1);
      }
      const matched = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
      selected = wantsFirst ? matched.slice(0, 20) : matched.slice(-20);
      reasonLabel = `Suche „${rawQuery.slice(0, 32)}“`;
    }

    if (selected.length === 0) {
      const availableRanges = archivedMessages
        .map((m) => m.msgIndex)
        .filter((n): n is number => typeof n === 'number');
      return {
        found: false,
        reasonLabel: 'Verlauf-Übersicht',
        transcript:
          availableRanges.length > 0
            ? `Kein direkter Treffer. Verfügbare Originalnachrichten: Msg ${Math.min(...availableRanges)}–${Math.max(...availableRanges)}.`
            : 'Keine älteren Originalnachrichten vorhanden.',
        inlineParts: [] as Array<Record<string, unknown>>,
        recalledRange: undefined,
      };
    }

    const inlineParts: Array<Record<string, unknown>> = [];
    let attachedBinaryCount = 0;
    const transcriptLines = selected.map((m) => {
      const attDesc: string[] = [];
      for (const att of m.attachments ?? []) {
        attDesc.push(`${att.name || 'Anhang'} (${att.mimeType})`);
        if (
          (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') &&
          att.data &&
          attachedBinaryCount < 4
        ) {
          attachedBinaryCount += 1;
          inlineParts.push({
            text: `Nachgeladener Original-Anhang aus Msg ${m.msgIndex ?? '?'}: ${att.name || 'Datei'} (${att.mimeType})`,
          });
          inlineParts.push({
            inlineData: { mimeType: att.mimeType, data: att.data },
          });
        }
      }
      const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
      const attHeader = attDesc.length > 0 ? ` · Anhänge: ${attDesc.join(', ')}` : '';
      return `[Msg ${m.msgIndex ?? '?'} · ${speaker}${attHeader}]:\n${m.content || '(kein Text)'}`;
    });

    const indices = selected
      .map((m) => m.msgIndex)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const fromIdx = indices.length > 0 ? Math.min(...indices) : 1;
    const toIdx = indices.length > 0 ? Math.max(...indices) : fromIdx;
    const finalReason =
      reasonLabel ||
      `Msg ${selected[0]?.msgIndex ?? '?'}–${selected[selected.length - 1]?.msgIndex ?? '?'}`;

    return {
      found: true,
      reasonLabel: finalReason,
      transcript: transcriptLines.join('\n\n'),
      inlineParts,
      recalledRange: {
        count: selected.length,
        fromMsgIndex: fromIdx,
        toMsgIndex: toIdx,
        reason: finalReason,
      },
    };
  };

  const connectLabel = hasCurrentPdf
    ? `PDF „${currentPdfNames[0]}“ direkt an ${model} senden`
    : hasCurrentImages
    ? `Bildanhang direkt an ${model} senden`
    : `Direkt mit ${model} verbinden`;
  callbacks.onStatus?.(`${connectLabel}…`);
  callbacks.onStep?.({ id: 'connect', label: connectLabel, status: 'active' });

  const initialContents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts: Array<Record<string, unknown>> = [];
      for (const att of m.attachments ?? []) {
        if ((att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') && att.data) {
          parts.push({
            inlineData: { mimeType: att.mimeType, data: att.data },
          });
        }
      }
      if (m.content) {
        parts.push({ text: m.content });
      } else if (parts.length > 0) {
        parts.push({ text: 'Analysiere diesen Anhang.' });
      }
      return {
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts,
      };
    });

  const hints: string[] = [];
  if (webSearchEnabled) {
    hints.push(
      'Web-Recherche & Links: Du hast JETZT Zugriff auf echte Google-Suche (`googleSearch`) und URL-Kontext (`urlContext`). Nutze sie aktiv bei aktuellen Fakten, Preisen oder Links.'
    );
  }
  hints.push(
    'Bildanzeige: Du hast Zugriff auf `generate_image`, um Bilder zu erzeugen oder zu bearbeiten. Rufe bei Bildwünschen ausschließlich `generate_image` auf und gib keine erfundenen Bild-URLs als Text aus.'
  );
  hints.push(CREATE_DOCUMENT_SYSTEM_HINT);
  if (archivedMessages.length > 0 || (allowArchiveAccess && Boolean(onLoadArchiveMessages))) {
    hints.push(
      'Originalverlauf & Dateien: Über `recall_chat_history` kannst du komprimierte Chat-Abschnitte [Msg X-Y] sowie hochgeladene Dateien, PDFs und Bilder im Original nachladen.'
    );
  }
  const capabilityHint = `Hinweise zu deinen Tools in Matrixel: ${hints
    .map((h, i) => `${i + 1}) ${h}`)
    .join(' ')}`;
  const baseInstruction = systemInstruction.trim();
  const defaultSystemInstruction = baseInstruction
    ? `${baseInstruction}\n\n${capabilityHint}`
    : capabilityHint;

  const turnContents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> =
    initialContents;
  const groundingSources = new Map<string, string>();
  let emittedGroundingStep = false;
  let disableImageNextRound = false;
  let disableToolsNextRound = false;
  let followUpInstructionOverride: string | undefined;
  let completedRoundsUsage = latestUsage;
  let forceLowThinkingNextRound = false;
  let activeRoundModel = model;
  let recoveryTriggered = false;
  let startedAnswering = false;
  const lastUserPromptText = lastUserMessage?.content ?? '';

  try {
    for (let round = 0; round < 4; round++) {
      if (signal.aborted) break;

      const fnDecls: Array<Record<string, unknown>> = [];
      if (!disableToolsNextRound) {
        if (!disableImageNextRound) {
          fnDecls.push(GENERATE_IMAGE_DECLARATION);
        }
        fnDecls.push(CREATE_DOCUMENT_GEMINI_DECLARATION);
        if (
          archivedMessages.length > 0 ||
          (allowArchiveAccess && Boolean(onLoadArchiveMessages))
        ) {
          fnDecls.push(RECALL_CHAT_HISTORY_DECLARATION);
        }
      }

      const roundTools: Array<Record<string, unknown>> = [];
      if (!disableToolsNextRound && webSearchEnabled && !followUpInstructionOverride) {
        roundTools.push({ googleSearch: {} }, { urlContext: {} });
      }
      if (fnDecls.length > 0) {
        roundTools.push({ functionDeclarations: fnDecls });
      }

      const thinkingCfg = forceLowThinkingNextRound
        ? buildZeroThinkingConfig(activeRoundModel)
        : buildChatThinkingConfig(activeRoundModel, thinkingLevel);

      const requestBody: Record<string, unknown> = {
        contents: turnContents,
        systemInstruction: {
          parts: [{ text: followUpInstructionOverride ?? defaultSystemInstruction }],
        },
        ...(thinkingCfg ? { generationConfig: { thinkingConfig: thinkingCfg } } : {}),
        ...(roundTools.length > 0
          ? {
              tools: roundTools,
              toolConfig: { includeServerSideToolInvocations: true },
            }
          : {}),
      };

      const res = await nativeFetch(`${GEMINI_REST_BASE}/${activeRoundModel}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${errText}`);
      }

      if (round === 0) {
        callbacks.onStep?.({ id: 'connect', label: connectLabel, status: 'done' });
        callbacks.onStep?.({
          id: 'analyze',
          label: `${activeRoundModel} verarbeitet Anfrage`,
          status: 'active',
        });
      }

      let roundUsage: typeof latestUsage;
      const rawModelParts: Array<Record<string, unknown>> = [];
      const detectedFunctionCalls: Array<{
        id?: string;
        name?: string;
        args?: Record<string, unknown>;
      }> = [];
      const syntheticImageCalls: Array<{ prompt: string; aspectRatio: string }> = [];
      let toolBuffer = '';
      let isBufferingToolBlock = false;
      let roundTextEmitted = '';
      let roundThoughtEmitted = '';

      const emitAnswerText = (chunkText: string) => {
        if (!chunkText) return;
        roundTextEmitted += chunkText;
        if (firstTokenMs === undefined) {
          firstTokenMs = Math.round(performance.now() - startTime);
        }
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        if (!startedAnswering) {
          startedAnswering = true;
          callbacks.onStep?.({
            id: 'writing',
            label: 'Antwort wird formuliert',
            status: 'active',
          });
          callbacks.onStatus?.('Antwort wird geschrieben…');
        }
        accumulated += chunkText;
        callbacks.onToken(accumulated);
      };

      const flushToolBufferAsText = () => {
        if (toolBuffer) {
          emitAnswerText(toolBuffer);
          toolBuffer = '';
        }
        isBufferingToolBlock = false;
      };

      const processBufferChunk = (incoming: string) => {
        if (!incoming) return;
        let cursor = incoming;

        while (cursor.length > 0) {
          if (!isBufferingToolBlock) {
            const trimmedLeading = cursor.trimStart();
            const braceIdx = cursor.indexOf('{');
            const fenceIdx = cursor.indexOf('```');
            const callIdx = cursor.search(/call\s*:\s*generate_image\s*\{/i);
            const candidates = [braceIdx, fenceIdx, callIdx].filter((i) => i >= 0);

            if (candidates.length === 0) {
              if (trimmedLeading === '`' || trimmedLeading === '``') {
                toolBuffer = cursor;
                isBufferingToolBlock = true;
                return;
              }
              emitAnswerText(cursor);
              return;
            }

            const startIdx = Math.min(...candidates);
            if (startIdx > 0) {
              emitAnswerText(cursor.slice(0, startIdx));
            }
            toolBuffer = cursor.slice(startIdx);
            isBufferingToolBlock = true;
            cursor = '';
          } else {
            toolBuffer += cursor;
            cursor = '';
          }

          const stripped = toolBuffer.trimStart();
          if (stripped.startsWith('```')) {
            const nl = stripped.indexOf('\n');
            if (nl !== -1) {
              const langTag = stripped.slice(3, nl).trim().toLowerCase();
              if (langTag && langTag !== 'json' && langTag !== 'tool' && langTag !== 'tool_code') {
                flushToolBufferAsText();
                return;
              }
              const restAfterLang = stripped.slice(nl + 1).trimStart();
              if (
                restAfterLang.length > 0 &&
                !restAfterLang.startsWith('{') &&
                !restAfterLang.startsWith('call:')
              ) {
                flushToolBufferAsText();
                return;
              }
              const closeFenceIdx = stripped.indexOf('```', nl + 1);
              if (closeFenceIdx !== -1) {
                const blockEnd = closeFenceIdx + 3;
                const leadingWsLen = toolBuffer.length - stripped.length;
                const fullBlock = toolBuffer.slice(leadingWsLen, leadingWsLen + blockEnd);
                const trailing = toolBuffer.slice(leadingWsLen + blockEnd);
                const parsedTool = !disableImageNextRound
                  ? extractImageToolCallFromText(fullBlock, lastUserPromptText)
                  : null;
                if (parsedTool) {
                  syntheticImageCalls.push(parsedTool);
                  toolBuffer = '';
                  isBufferingToolBlock = false;
                  cursor = trailing;
                  continue;
                }
                emitAnswerText(toolBuffer.slice(0, leadingWsLen + blockEnd));
                toolBuffer = '';
                isBufferingToolBlock = false;
                cursor = trailing;
                continue;
              }
            }
          } else if (stripped.startsWith('{') || /^call\s*:\s*generate_image\s*\{/i.test(stripped)) {
            const closeBraceIdx = getCompleteJsonEndIndex(stripped);
            if (closeBraceIdx !== -1) {
              const leadingWsLen = toolBuffer.length - stripped.length;
              const fullBlock = toolBuffer.slice(leadingWsLen, leadingWsLen + closeBraceIdx + 1);
              const trailing = toolBuffer.slice(leadingWsLen + closeBraceIdx + 1);
              const parsedTool = !disableImageNextRound
                ? extractImageToolCallFromText(fullBlock, lastUserPromptText)
                : null;
              if (parsedTool) {
                syntheticImageCalls.push(parsedTool);
                toolBuffer = '';
                isBufferingToolBlock = false;
                cursor = trailing;
                continue;
              }
              emitAnswerText(toolBuffer.slice(0, leadingWsLen + closeBraceIdx + 1));
              toolBuffer = '';
              isBufferingToolBlock = false;
              cursor = trailing;
              continue;
            }
          } else if (stripped.length > 24 && !/^`{1,3}|^c(a(l(l)?)?)?/i.test(stripped)) {
            flushToolBufferAsText();
            return;
          }

          if (toolBuffer.length > 2600) {
            flushToolBufferAsText();
            return;
          }
          break;
        }
      };

      const processGeminiChunk = (chunk: {
        error?: { message?: string };
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              thought?: boolean;
              functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
              thoughtSignature?: string;
            }>;
          };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
          };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          cachedContentTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
          totalTokenCount?: number;
        };
      }) => {
        if (chunk.error?.message) {
          throw new Error(chunk.error.message);
        }
        if (chunk.usageMetadata) {
          roundUsage = {
            inputTokens: chunk.usageMetadata.promptTokenCount ?? roundUsage?.inputTokens ?? 0,
            cachedInputTokens: chunk.usageMetadata.cachedContentTokenCount ?? roundUsage?.cachedInputTokens ?? 0,
            outputTokens: chunk.usageMetadata.candidatesTokenCount ?? roundUsage?.outputTokens ?? 0,
            thinkingTokens: chunk.usageMetadata.thoughtsTokenCount ?? roundUsage?.thinkingTokens ?? 0,
            totalTokens: chunk.usageMetadata.totalTokenCount ?? roundUsage?.totalTokens ?? 0,
          };
          const sumCached = (completedRoundsUsage?.cachedInputTokens ?? 0) + (roundUsage.cachedInputTokens ?? 0);
          latestUsage = {
            inputTokens: (completedRoundsUsage?.inputTokens ?? 0) + (roundUsage.inputTokens ?? 0),
            cachedInputTokens: sumCached > 0 ? sumCached : undefined,
            outputTokens: (completedRoundsUsage?.outputTokens ?? 0) + (roundUsage.outputTokens ?? 0),
            thinkingTokens:
              (completedRoundsUsage?.thinkingTokens ?? 0) + (roundUsage.thinkingTokens ?? 0),
            totalTokens: (completedRoundsUsage?.totalTokens ?? 0) + (roundUsage.totalTokens ?? 0),
          };
        }

        const gChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(gChunks) && gChunks.length > 0) {
          for (const gc of gChunks) {
            const uri = gc.web?.uri;
            if (uri && !groundingSources.has(uri)) {
              groundingSources.set(uri, gc.web?.title || uri);
            }
          }
          if (groundingSources.size > 0) {
            groundingUsed = true;
            if (!emittedGroundingStep) {
              emittedGroundingStep = true;
              callbacks.onStep?.({
                id: 'web-grounding',
                label: 'Websuche & Quellenprüfung genutzt',
                detail: `${groundingSources.size} Quelle${groundingSources.size > 1 ? 'n' : ''}`,
                status: 'done',
              });
            }
          }
        }

        const parts = chunk.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          rawModelParts.push(part as unknown as Record<string, unknown>);
          if (part.functionCall) {
            detectedFunctionCalls.push({
              id: part.functionCall.id,
              name: part.functionCall.name,
              args: part.functionCall.args ?? {},
            });
            continue;
          }
          if (!part.text) continue;
          if (part.thought) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            roundThoughtEmitted += part.text;
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
              callbacks.onStep?.({
                id: 'thinking',
                label: 'Modell denkt nach',
                status: 'active',
              });
              callbacks.onStatus?.('Modell denkt nach…');
            }
            accumulated += part.text;
            callbacks.onToken(accumulated);
          } else {
            processBufferChunk(part.text);
          }
        }
      };

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
        const rawJson = (await res.json()) as unknown;
        const arr = Array.isArray(rawJson) ? rawJson : [rawJson];
        for (const item of arr) {
          if (item && typeof item === 'object') {
            processGeminiChunk(item as Parameters<typeof processGeminiChunk>[0]);
          }
        }
      } else {
        await readResponseTextLines(res, (rawLine) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') return;
          try {
            const parsed = JSON.parse(jsonStr) as Parameters<typeof processGeminiChunk>[0];
            processGeminiChunk(parsed);
          } catch (err) {
            if (err instanceof Error && !err.message.includes('JSON')) {
              throw err;
            }
          }
        });
      }

      if (toolBuffer) {
        const trailingParsed = !disableImageNextRound
          ? extractImageToolCallFromText(toolBuffer, lastUserPromptText)
          : null;
        if (trailingParsed) {
          syntheticImageCalls.push(trailingParsed);
          toolBuffer = '';
          isBufferingToolBlock = false;
        } else {
          flushToolBufferAsText();
        }
      }

      if (roundUsage) {
        completedRoundsUsage = latestUsage;
      }

      const recallCalls = detectedFunctionCalls.filter((c) => c.name === 'recall_chat_history');
      const imageCalls = detectedFunctionCalls.filter((c) => c.name === 'generate_image');
      const documentCalls = detectedFunctionCalls.filter((c) => c.name === 'create_document');
      const totalImageRequests = imageCalls.length + syntheticImageCalls.length;

      if (
        (recallCalls.length > 0 || totalImageRequests > 0 || documentCalls.length > 0) &&
        !signal.aborted
      ) {
        const functionResponseParts: Array<Record<string, unknown>> = [];
        const extraMultimodalParts: Array<Record<string, unknown>> = [];
        let generatedInRound = 0;

        for (const call of recallCalls) {
          callbacks.onStep?.({
            id: 'memory-recall',
            label: 'Originalverlauf wird durchsucht…',
            status: 'active',
          });
          callbacks.onStatus?.('Originalverlauf / Datei wird nachgeladen…');
          let recallRes = resolveArchivedRecall(call.args);
          if (!recallRes.found && onLoadArchiveMessages && !remoteArchiveLoadedInTurn) {
            remoteArchiveLoadedInTurn = true;
            try {
              const fetched = await onLoadArchiveMessages(call.args);
              if (fetched.length > 0) {
                archivedMessages = fetched;
                recallRes = resolveArchivedRecall(call.args);
              }
            } catch {
              // Keep local fallback result
            }
          }
          if (recallRes.found && recallRes.recalledRange) {
            callbacks.onRecall?.(recallRes.recalledRange);
          }
          callbacks.onStep?.({
            id: 'memory-recall',
            label: `Originalverlauf nachgeladen (${recallRes.reasonLabel})`,
            status: 'done',
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: 'recall_chat_history',
              response: {
                found: recallRes.found,
                section: recallRes.reasonLabel,
                transcript: recallRes.transcript,
              },
            },
          });
          extraMultimodalParts.push(...recallRes.inlineParts);
        }

        for (const call of imageCalls) {
          const promptArg =
            typeof call.args?.prompt === 'string' && call.args.prompt.trim()
              ? call.args.prompt.trim()
              : lastUserMessage?.content?.trim() || 'Kreatives Bild';
          const aspectArg =
            typeof call.args?.aspectRatio === 'string' ? call.args.aspectRatio : '1:1';
          callbacks.onStep?.({
            id: 'image-gen',
            label: 'Bild wird mit gemini-3.1-flash-lite-image generiert',
            detail: aspectArg,
            status: 'active',
          });
          callbacks.onStatus?.('Bild wird generiert…');
          try {
            const { images, text } = await generateImageDirect(promptArg, aspectArg);
            for (const img of images) {
              generatedInRound += 1;
              generatedImageCount += 1;
              callbacks.onImage?.(img);
            }
            callbacks.onStep?.({
              id: 'image-gen',
              label: images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
              status: images.length > 0 ? 'done' : 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: 'generate_image',
                response:
                  images.length > 0
                    ? {
                        ok: true,
                        count: images.length,
                        note:
                          text ||
                          'Das Bild wurde erfolgreich generiert und wird dem Nutzer bereits direkt im Chat angezeigt.',
                      }
                    : { ok: false, error: text || 'Kein Bild erzeugt.' },
              },
            });
          } catch (imgErr: unknown) {
            const errMsg = formatGeminiErrorMessage(imgErr, {
              hasCurrentPdf,
              isImageRequest: true,
              requestedModel: 'gemini-3.1-flash-lite-image',
            });
            callbacks.onStep?.({
              id: 'image-gen',
              label: 'Bildgenerierung fehlgeschlagen',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: 'generate_image',
                response: { ok: false, error: errMsg },
              },
            });
          }
        }

        for (const synCall of syntheticImageCalls) {
          callbacks.onStep?.({
            id: 'image-gen',
            label: 'Bild wird mit gemini-3.1-flash-lite-image generiert',
            detail: synCall.aspectRatio,
            status: 'active',
          });
          callbacks.onStatus?.('Bild wird generiert…');
          const { images, text } = await generateImageDirect(synCall.prompt, synCall.aspectRatio);
          for (const img of images) {
            generatedInRound += 1;
            generatedImageCount += 1;
            callbacks.onImage?.(img);
          }
          callbacks.onStep?.({
            id: 'image-gen',
            label: images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
            status: images.length > 0 ? 'done' : 'error',
          });
          if (images.length === 0) {
            throw new Error(
              text ||
                'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
            );
          }
        }

        for (const call of documentCalls) {
          callbacks.onStep?.({
            id: 'doc-create',
            label: 'Dokument wird erstellt…',
            status: 'active',
          });
          callbacks.onStatus?.('Dokument wird erstellt…');
          const docAtt = await generateDocumentAttachment(call.args ?? {});
          callbacks.onImage?.(docAtt);
          generatedImageCount += 1;
          callbacks.onStep?.({
            id: 'doc-create',
            label: `Dokument erstellt (${docAtt.name})`,
            status: 'done',
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: 'create_document',
              response: {
                created: true,
                filename: docAtt.name,
                mimeType: docAtt.mimeType,
              },
            },
          });
        }

        if (functionResponseParts.length > 0 && !signal.aborted) {
          if (generatedInRound > 0) {
            disableImageNextRound = true;
            followUpInstructionOverride = baseInstruction
              ? `${baseInstruction}\n\nDas angeforderte Bild wurde bereits erfolgreich über \`generate_image\` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch.`
              : 'Das angeforderte Bild wurde bereits erfolgreich über `generate_image` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch.';
          }
          callbacks.onStatus?.('Nachgeladene Informationen werden ausgewertet…');
          turnContents.push(
            { role: 'model', parts: rawModelParts },
            { role: 'user', parts: [...functionResponseParts, ...extraMultimodalParts] }
          );
          completedRoundsUsage = latestUsage;
          continue;
        }

        if (syntheticImageCalls.length > 0 && generatedInRound > 0 && !roundTextEmitted.trim()) {
          emitAnswerText(
            generatedInRound > 1 ? 'Hier sind die erstellten Bilder!' : 'Hier ist das erstellte Bild!'
          );
        }
      }

      if (
        !roundTextEmitted.trim() &&
        recallCalls.length === 0 &&
        totalImageRequests === 0 &&
        documentCalls.length === 0 &&
        !recoveryTriggered &&
        !signal.aborted
      ) {
        recoveryTriggered = true;
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        const nextRecoveryModel =
          activeRoundModel === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : activeRoundModel;
        if (nextRecoveryModel !== activeRoundModel) {
          activeRoundModel = nextRecoveryModel;
          callbacks.onModelChange?.(activeRoundModel);
          callbacks.onStep?.({
            id: 'fallback',
            label: `Automatische Fertigstellung mit ${activeRoundModel}`,
            status: 'done',
          });
        }
        callbacks.onStatus?.('Antwort wird ausformuliert…');
        disableToolsNextRound = true;
        forceLowThinkingNextRound = true;
        if (turnContents[turnContents.length - 1]?.role === 'user') {
          turnContents.push({
            role: 'model',
            parts: [
              {
                text: roundThoughtEmitted.trim()
                  ? `Vorläufige Notiz:\n${roundThoughtEmitted.slice(-3000)}`
                  : 'Analyse vorbereitet.',
              },
            ],
          });
        }
        turnContents.push({
          role: 'user',
          parts: [
            {
              text: 'Formuliere jetzt direkt die vollständige, gut lesbare Antwort für den Nutzer auf Deutsch (ohne weiteren internen Gedankengang).',
            },
          ],
        });
        continue;
      }

      break;
    }

    if (inThoughtBlock) {
      accumulated += '\n</think>';
      inThoughtBlock = false;
    }

    if (groundingSources.size > 0 && !signal.aborted) {
      const sourceLines = [...groundingSources.entries()]
        .slice(0, 6)
        .map(([uri, title]) => `- [${title}](${uri})`)
        .join('\n');
      accumulated += `\n\n**Quellen:**\n${sourceLines}`;
      callbacks.onToken(accumulated);
    }

    if (!accumulated.trim() && generatedImageCount === 0) {
      throw new Error('Das Modell hat eine leere Antwort zurückgegeben.');
    }

    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    const outCount = latestUsage?.outputTokens;
    callbacks.onComplete(accumulated, {
      inputTokens: latestUsage?.inputTokens,
      cachedInputTokens: latestUsage?.cachedInputTokens,
      outputTokens: outCount,
      thinkingTokens: latestUsage?.thinkingTokens,
      totalTokens: latestUsage?.totalTokens,
      tokensPerSec:
        outCount && durationMs > 0
          ? Number((outCount / (durationMs / 1000)).toFixed(1))
          : undefined,
      durationMs,
      ttftMs: firstTokenMs,
      webSearchEnabled,
      groundingUsed,
    });
  } catch (err: unknown) {
    if (signal.aborted) throw err;
    throw new Error(
      formatGeminiErrorMessage(err, {
        hasCurrentPdf,
        isImageRequest: isDirectImage,
        requestedModel: model,
      })
    );
  }
}


async function callNativeExternalUtilityText(rawSpec: string, prompt: string, maxTokens: number, signal?: AbortSignal): Promise<string> {
  const idx = rawSpec.indexOf(':');
  const prov = idx > 0 ? rawSpec.slice(0, idx).toLowerCase() : 'openrouter';
  const modelId = idx > 0 ? rawSpec.slice(idx + 1) : rawSpec;
  const apiKey = await getApiKey(prov as any);
  if (!apiKey) throw new Error(`Kein ${prov.toUpperCase()} API-Schlüssel lokal hinterlegt.`);
  if (prov === 'anthropic') {
    const res = await nativeFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelId, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
      signal,
    });
    if (!res.ok) throw new Error(`Anthropic Fehler (${res.status})`);
    const j = (await res.json()) as any;
    return (j.content || []).map((c: any) => c.text || '').join('').trim();
  }
  const urlMap: Record<string, string> = { openrouter: 'https://openrouter.ai/api/v1/chat/completions', openai: 'https://api.openai.com/v1/chat/completions', mistral: 'https://api.mistral.ai/v1/chat/completions' };
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (prov === 'openrouter') { headers['HTTP-Referer'] = 'https://matrixel.app'; headers['X-Title'] = 'Matrixel'; }
  const res = await nativeFetch(urlMap[prov] || urlMap.openrouter, {
    method: 'POST', headers, body: JSON.stringify({ model: modelId, max_tokens: maxTokens, temperature: 0.15, messages: [{ role: 'user', content: prompt }] }), signal,
  });
  if (!res.ok) throw new Error(`${prov} Fehler (${res.status})`);
  const j = (await res.json()) as any;
  return String(j.choices?.[0]?.message?.content || '').trim();
}

export async function nativeRouteThinking(params: {
  userMessage: string;
  lastAssistantMessage?: string;
  utilityModel?: string;
  signal?: AbortSignal;
}): Promise<{ tier: ResolvedThinkingTier; modelUsed: string }> {
  const userMessage = (params.userMessage || '').trim().slice(0, 2500);
  if (!userMessage) return { tier: 'off_min', modelUsed: 'fallback' };
  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    try {
      const rPrompt = `Klassifiziere streng sparsam den Denkaufwand (OFF_OR_MIN | MEDIUM | HIGH) für:\n${userMessage}`;
      const rawOut = (await callNativeExternalUtilityText(params.utilityModel, rPrompt, 12, params.signal)).toUpperCase();
      if (rawOut.includes('HIGH')) return { tier: 'high', modelUsed: params.utilityModel };
      if (rawOut.includes('MEDIUM')) return { tier: 'medium', modelUsed: params.utilityModel };
      return { tier: 'off_min', modelUsed: params.utilityModel };
    } catch { return { tier: 'off_min', modelUsed: 'fallback' }; }
  }
  const apiKey = await getApiKey('gemini');
  if (!apiKey) return { tier: 'off_min', modelUsed: 'fallback' };
  const requestedUtil = params.utilityModel && params.utilityModel !== 'auto' ? params.utilityModel : 'gemini-3.1-flash-lite';
  const candidates =
    requestedUtil === 'gemini-3.1-flash-lite'
      ? ['gemini-3.1-flash-lite']
      : [requestedUtil, 'gemini-3.1-flash-lite'];

  const routerPrompt = [
    'Klassifiziere streng sparsam den nötigen Denkaufwand für die nächste Antwort.',
    'Antworte mit EXAKT EINEM Label (ohne Erklärung):',
    '- OFF_OR_MIN : Standardwissen, Smalltalk, kurze Fragen, einfache Textarbeit, Übersetzung',
    '- MEDIUM : Abwägung, Strukturierung, Planung, mehrteilige Vergleiche',
    '- HIGH : Komplexe Logik, Mathematik, Beweise, Architektur, kniffliges Code-Debugging',
    '',
    params.lastAssistantMessage
      ? `Letzte KI-Antwort (Auszug): ${params.lastAssistantMessage.trim().slice(0, 1200)}`
      : '',
    `Neue Nutzer-Nachricht: ${userMessage}`,
  ]
    .filter(Boolean)
    .join('\n');

  for (const modelId of candidates) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: routerPrompt }] }],
          generationConfig: {
            maxOutputTokens: 10,
            thinkingConfig: buildZeroThinkingConfig(modelId),
          },
        }),
        signal: params.signal,
      });
      if (!res.ok) {
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim()
        .toUpperCase();
      if (raw.includes('HIGH')) return { tier: 'high', modelUsed: modelId };
      if (raw.includes('MEDIUM')) return { tier: 'medium', modelUsed: modelId };
      return { tier: 'off_min', modelUsed: modelId };
    } catch {
      break;
    }
  }
  return { tier: 'off_min', modelUsed: 'fallback' };
}

export async function nativeCompressMemoryChunk(params: {
  messages: Array<{
    msgIndex: number;
    role: 'user' | 'assistant';
    content: string;
    attachments?: Array<{ name?: string; mimeType?: string; excerpt?: string }>;
  }>;
  currentStyleAndFacts: string;
  utilityModel?: string;
  fallbackActiveModel?: string;
  mode?: 'chunk' | 'recompress';
  recalledTopics?: string[];
  language?: string;
}): Promise<{ summaryText: string; updatedStyleAndFacts: string; modelUsed?: string }> {
  const chunkMessages = params.messages;
  if (chunkMessages.length === 0) throw new Error('Keine Nachrichten zur Komprimierung übergeben.');
  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    const miniLines = chunkMessages.map((m) => `#${m.msgIndex} [${m.role}]: ${(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim().slice(0, 1800)}`).join('\n');
    const cPrompt = `Fasse diesen Gesprächsabschnitt ausführlich und detailgetreu auf Deutsch als JSON {"summaryText":"...","updatedStyleAndFacts":"..."} zusammen (NICHT zu knapp halten — lieber ein paar Sätze mehr, inklusive sichtbarer UI-Details, Hinweise, Buttons, Dateinamen und Begründungen!).\nBisheriges Profil:\n${params.currentStyleAndFacts || '(leer)'}\n\nAbschnitt:\n${miniLines}`;
    const rawJson = await callNativeExternalUtilityText(params.utilityModel, cPrompt, 1400);
    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const firstBrace = cleaned.indexOf('{'), lastBrace = cleaned.lastIndexOf('}');
    const parsed = JSON.parse(firstBrace >= 0 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned);
    return { summaryText: String(parsed.summaryText || '').trim(), updatedStyleAndFacts: String(parsed.updatedStyleAndFacts || params.currentStyleAndFacts || '').trim(), modelUsed: params.utilityModel };
  }
  const apiKey = await requireNativeKey('gemini');
  const requestedUtil = params.utilityModel && params.utilityModel !== 'auto' ? params.utilityModel : 'gemini-3.1-flash-lite';
  const candidates =
    requestedUtil === 'gemini-3.1-flash-lite'
      ? ['gemini-3.1-flash-lite']
      : [requestedUtil, 'gemini-3.1-flash-lite'];

  const formattedChunk = chunkMessages
    .map((m) => {
      const cleanText = (m.content || '')
        .replace(/<think>[\s\S]*?<\/think>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2200);
      const attHints = (m.attachments ?? [])
        .map((a) => {
          const label = `${a.name || 'Datei'} (${a.mimeType || 'unbekannt'})`;
          const ex = a.excerpt
            ? ` · Auszug: ${a.excerpt.replace(/\s+/g, ' ').trim().slice(0, 400)}`
            : '';
          return `${label}${ex}`;
        })
        .join(' | ');
      const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
      const attPart = attHints ? `[Anhänge: ${attHints}] ` : '';
      return `[Msg ${m.msgIndex} · ${speaker}]: ${attPart}${cleanText || '(ohne Begleittext)'}`;
    })
    .join('\n');

  const firstIdx = chunkMessages[0].msgIndex;
  const lastIdx = chunkMessages[chunkMessages.length - 1].msgIndex;
  const currentStyle = (params.currentStyleAndFacts || '').trim().slice(0, 2000);
  const isRecompress = params.mode === 'recompress';
  const recalledHintsText =
    Array.isArray(params.recalledTopics) && params.recalledTopics.length > 0
      ? params.recalledTopics
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8)
          .join(', ')
      : '';

  const langCode = (params.language || 'de').trim().toLowerCase();
  const LANG_NAMES: Record<string, string> = {
    de: 'German',
    en: 'English',
    fr: 'French',
    es: 'Spanish',
    it: 'Italian',
    nl: 'Dutch',
    pl: 'Polish',
    pt: 'Portuguese',
    uk: 'Ukrainian',
    tr: 'Turkish',
    ja: 'Japanese',
    zh: 'Chinese',
  };
  const targetLangName = LANG_NAMES[langCode] || 'German';
  const languageRule =
    langCode === 'de'
      ? 'Schreibe sowohl summaryText als auch updatedStyleAndFacts auf Deutsch.'
      : `CRITICAL LANGUAGE RULE: Write BOTH summaryText and updatedStyleAndFacts exclusively in ${targetLangName} (${langCode}).`;

  const prompt = [
    `Erstelle für den Chat-Abschnitt [Msg ${firstIdx}-${lastIdx}] eine extrem kompakte, faktenvollständige Stenographie-Zusammenfassung.`,
    'Strikte Regeln:',
    `0. ${languageRule}`,
    '1. summaryText: Fasse ausschließlich tatsächlich in diesen Nachrichten vorkommende konkrete Fakten, technische Angaben, Werte, Codewörter, Namen, Entscheidungen und Präferenzen als kompakte Stichpunkte zusammen (max. ~170 Wörter). Wenn Dateien, PDFs oder Bilder hochgeladen wurden, notiere zwingend deren exakten Dateinamen, Typ und Msg-Nummer.',
    isRecompress
      ? '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Übernimm alle echten vorhandenen Fakten/Vorlieben aus dem bisherigen Profil, ergänze neue konkrete Fakten aus diesem Abschnitt und entferne Platzhalter wie „unbekannt“. Wende gezielte Signal-zu-Rausch-Schärfung an: Themen, Personen, Symbole, Codewörter und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden präziser geschärft. Einmalige Nebensächlichkeiten ohne Wiederkehr dürfen verblassen/entfallen, damit nur der wesentliche Kern glasklar bleibt (max. ~180–200 Wörter).'
      : '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Pflege das Beziehungs- & Stil-Profil mit Fokus auf synaptische Verstärkung und hohes Signal-zu-Rausch-Verhältnis: Themen, Personen, Symbole, Codewörter, Vorlieben und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden schärfer/präziser herausgearbeitet. Einmalige Nebensächlichkeiten ohne Relevanz dürfen allmählich verblassen/entfallen, während der wesentliche Kern und dauerhafte Fakten erhalten bleiben (max. ~180–200 Wörter).',
    '3. VERBOTEN: Schreibe NIEMALS darüber, was NICHT genannt wurde.',
    '',
    'Bisheriges Beziehungs- & Stil-Profil:',
    currentStyle || '(noch leer)',
    ...(recalledHintsText
      ? ['', `Zuletzt aktiv aus dem Archiv abgerufene Themen (besonders hoch gewichten): ${recalledHintsText}`]
      : []),
    '',
    'Zu komprimierende Original-Nachrichten:',
    formattedChunk,
  ].join('\n');

  let lastError: unknown = null;
  for (const modelId of candidates) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            thinkingConfig: buildZeroThinkingConfig(modelId),
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                summaryText: { type: 'STRING' },
                updatedStyleAndFacts: { type: 'STRING' },
              },
              required: ['summaryText', 'updatedStyleAndFacts'],
            },
          },
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJson = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      const parsed = JSON.parse(rawJson || '{}') as {
        summaryText?: string;
        updatedStyleAndFacts?: string;
      };
      return {
        summaryText: (parsed.summaryText || '').trim(),
        updatedStyleAndFacts: (parsed.updatedStyleAndFacts || currentStyle).trim(),
        modelUsed: modelId,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error ? lastError.message : 'Gedächtnis-Komprimierung fehlgeschlagen.'
  );
}

export async function nativeTranscribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const apiKey = await requireNativeKey('gemini');
  const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const candidateModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: cleanMime, data: audioBase64 } },
                {
                  text: 'Transkribiere ausschließlich tatsächlich gesprochene Wörter in dieser Audioaufnahme wortgenau (ohne Anführungszeichen, Zeitstempel oder Erklärungen). Rate und erfinde niemals Text. Wenn nur Stille, Hintergrundgeräusche oder keine verständliche Sprache zu hören sind, gib exakt und ausschließlich [SILENT] zurück. Bevorzuge Deutsch, wenn Deutsch gesprochen wird.',
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404 || res.status === 503) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawTranscript = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      return rawTranscript === '[SILENT]' || rawTranscript === '"[SILENT]"' ? '' : rawTranscript;
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? formatGeminiErrorMessage(lastError)
      : 'Sprachaufnahme konnte nicht transkribiert werden.'
  );
}

export async function nativeGenerateGeminiTts(
  text: string,
  voiceName = 'Kore',
  signal?: AbortSignal
): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = await requireNativeKey('gemini');
  const candidateModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
        }>;
      };
      const audioPart = (json.candidates?.[0]?.content?.parts ?? []).find(
        (p) => p.inlineData?.data
      );
      if (!audioPart?.inlineData?.data) {
        throw new Error('Keine Audiodaten vom TTS-Modell erhalten.');
      }
      return {
        audioBase64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error ? formatGeminiErrorMessage(lastError) : 'Sprachausgabe fehlgeschlagen.'
  );
}
