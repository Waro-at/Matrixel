import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { FunctionDeclaration } from '@google/genai';
import { syncLocalEnvFromFile, hasConfiguredEnvKey } from './envAndAuth.ts';

export const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.1-pro-preview',
  'gemini-3-pro-preview',
  'gemini-3-flash-preview',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
]);
export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export function sanitizeGeminiModelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const stripped = raw.trim().replace(/^models\//i, '');
  if (!stripped || stripped.length > 120) return null;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(stripped)) return null;
  if (DEPRECATED_GEMINI_MODELS.has(stripped.toLowerCase())) return null;
  return stripped;
}

export const ALLOWED_UTILITY_MODELS = new Set([
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
]);
export const DIRECT_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
]);
export const GEMINI_4_THINKING_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-carbon',
]);
export const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);

export type RequestedThinkingDepth = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export function buildZeroThinkingConfig(model: string): Record<string, unknown> {
  if (model.startsWith('gemini-2.5-pro')) {
    return { thinkingBudget: 128 };
  }
  if (model.startsWith('gemini-2.5')) {
    return { thinkingBudget: 0 };
  }
  if (GEMINI_4_THINKING_MODELS.has(model) || model.startsWith('gemini-4')) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  if (model.startsWith('gemini-3') && model !== 'gemini-3.1-flash-lite') {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  return { thinkingLevel: ThinkingLevel.MINIMAL };
}

export function buildChatThinkingConfig(
  model: string,
  requestedDepth: RequestedThinkingDepth = 'MEDIUM'
): { thinkingLevel?: ThinkingLevel; thinkingBudget?: number; includeThoughts?: boolean } | undefined {
  if (DIRECT_IMAGE_MODELS.has(model) || model.includes('-image') || model.includes('nano-banana')) {
    return undefined;
  }

  if (model.startsWith('gemini-2.5-pro')) {
    const budgetMap: Record<RequestedThinkingDepth, number> = {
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
    const budgetMap: Record<RequestedThinkingDepth, number> = {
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
    const levelMap: Record<RequestedThinkingDepth, ThinkingLevel> = {
      MINIMAL: ThinkingLevel.MINIMAL,
      LOW: ThinkingLevel.LOW,
      MEDIUM: ThinkingLevel.MEDIUM,
      HIGH: ThinkingLevel.HIGH,
      XHIGH: ThinkingLevel.HIGH,
    };
    return {
      thinkingLevel: levelMap[requestedDepth],
      includeThoughts: requestedDepth !== 'MINIMAL',
    };
  }

  if (model.startsWith('gemini-3')) {
    const levelMap: Record<RequestedThinkingDepth, ThinkingLevel> = {
      MINIMAL: ThinkingLevel.LOW,
      LOW: ThinkingLevel.LOW,
      MEDIUM: ThinkingLevel.MEDIUM,
      HIGH: ThinkingLevel.HIGH,
      XHIGH: ThinkingLevel.HIGH,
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
    const levelMap: Record<'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH', ThinkingLevel> = {
      LOW: ThinkingLevel.LOW,
      MEDIUM: ThinkingLevel.MEDIUM,
      HIGH: ThinkingLevel.HIGH,
      XHIGH: ThinkingLevel.XHIGH,
    };
    return {
      thinkingLevel: levelMap[effectiveDepth],
      includeThoughts: true,
    };
  }

  return undefined;
}

export const generateImageDeclaration: FunctionDeclaration = {
  name: 'generate_image',
  description:
    'Erzeugt oder bearbeitet ein echtes Bild/Foto und zeigt es direkt im Chat an. Nutze diese Funktion immer, wenn der Nutzer ein Bild, Foto, Artwork oder eine visuelle Szene sehen möchte.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description:
          'Detaillierte Bildbeschreibung für das gewünschte Bild oder die gewünschte Bildbearbeitung.',
      },
      aspectRatio: {
        type: Type.STRING,
        description:
          'Seitenverhältnis: "1:1", "16:9", "9:16", "4:3" oder "3:4". Standard ist "1:1".',
      },
    },
    required: ['prompt'],
  },
};

export const recallChatHistoryDeclaration: FunctionDeclaration = {
  name: 'recall_chat_history',
  description:
    'Lädt Originalnachrichten ([Msg X-Y]), eine bestimmte Anzahl älterer Nachrichten (`lastCount`) sowie hochgeladene Dateien, Textauszüge, PDFs oder Bilder aus dem komprimierten Chatverlauf im Original nach. Nutze dieses Tool immer, wenn Details fehlen, exakte Werte/Zitate nötig sind oder der Nutzer nach früheren Nachrichten bzw. hochgeladenen Dateien fragt.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      fromMsgIndex: {
        type: Type.INTEGER,
        description:
          'Start-Nachrichtennummer aus dem Verdichter-Logbuch (z. B. 1 für [Msg 1-8]).',
      },
      toMsgIndex: {
        type: Type.INTEGER,
        description:
          'End-Nachrichtennummer (optional, z. B. 8 für [Msg 1-8]).',
      },
      lastCount: {
        type: Type.INTEGER,
        description:
          'Anzahl der letzten älteren Originalnachrichten direkt vor dem aktuellen Kontextfenster (z. B. 35, max. 80).',
      },
      filename: {
        type: Type.STRING,
        description:
          'Name (oder Teil des Namens) einer früher hochgeladenen Datei bzw. eines Bildes, das im Original geladen werden soll.',
      },
      query: {
        type: Type.STRING,
        description:
          'Suchbegriffe oder Thema im früheren Chatverlauf, falls weder Msg-Nummer noch Dateiname genau bekannt sind.',
      },
    },
  },
};

export const IMAGE_PARAM_KEYS = new Set([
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

export function normalizeAspectRatioValue(raw: unknown): string {
  if (typeof raw !== 'string') return '1:1';
  const cleaned = raw.trim();
  if (ALLOWED_ASPECT_RATIOS.has(cleaned)) return cleaned;
  if (cleaned === '1792x1024' || cleaned === '1344x768') return '16:9';
  if (cleaned === '1024x1792' || cleaned === '768x1344') return '9:16';
  if (cleaned === '1152x896' || cleaned === '1280x960') return '4:3';
  if (cleaned === '896x1152' || cleaned === '960x1280') return '3:4';
  return '1:1';
}

export function tryParseJsonFlexible(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback for relaxed JS-like keys: {prompt: "...", aspectRatio: "1:1"}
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

export function extractImageToolCallFromText(
  rawText: string,
  lastUserText = ''
): { prompt: string; aspectRatio: string } | null {
  let trimmed = rawText.trim();
  if (!trimmed) return null;

  // Strip optional markdown code fences (```json ... ``` or ``` ... ```)
  const fenceMatch = trimmed.match(/^```(?:json|tool|tool_code)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    trimmed = fenceMatch[1].trim();
  } else if (trimmed.startsWith('```')) {
    const firstNewline = trimmed.indexOf('\n');
    if (firstNewline !== -1) {
      trimmed = trimmed.slice(firstNewline + 1).replace(/```$/, '').trim();
    }
  }

  // Handle Gemini inline leaked syntax: call:generate_image{prompt:"...",aspectRatio:"1:1"}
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
    const aspectRatio = normalizeAspectRatioValue(
      source.aspectRatio ?? source.aspect_ratio ?? source.size
    );
    return { prompt, aspectRatio };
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

  // Bare image-parameter object: {"prompt": "...", "aspectRatio"?: "..."}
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

export function getCompleteJsonEndIndex(text: string): number {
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

export function extractReadableGeminiApiError(rawMsg: string): string {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1 && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string; status?: string; code?: number };
        message?: string;
      };
      const inner = parsed.error?.message || parsed.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Ignore malformed JSON error wrapper
    }
  }
  return trimmed;
}

export function formatGeminiErrorMessage(
  err: unknown,
  opts: { hasCurrentPdf?: boolean; isImageRequest?: boolean; requestedModel?: string } = {}
): string {
  const rawMessage =
    err instanceof Error ? err.message : 'Unbekannter Fehler bei der Gemini-Anfrage.';
  const readable = extractReadableGeminiApiError(rawMessage);
  const lower = `${rawMessage} ${readable}`.toLowerCase();

  if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) {
    return 'Das Gemini-Modell ist aktuell vorübergehend überlastet (503). Bitte versuche es gleich erneut oder wechsle auf ein lokales Modell.';
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return opts.isImageRequest
      ? 'Anfragelimit bzw. Kontingent für die Bildgenerierung erreicht (429). Für Bildmodelle wird ein API-Schlüssel mit aktiver Abrechnung benötigt – prüfe Settings > Secrets oder warte kurz.'
      : 'Anfragelimit erreicht (429). Bitte warte kurz oder prüfe das Kontingent in Settings > Secrets.';
  }
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('403') ||
    lower.includes('api key not valid') ||
    lower.includes('billing')
  ) {
    return opts.isImageRequest
      ? 'Der Gemini API-Schlüssel hat keine Berechtigung für die Bildgenerierung oder benötigt ein Billing-Konto. Bitte prüfe Settings > Secrets.'
      : 'Der Gemini API-Schlüssel ist ungültig oder fehlt. Bitte prüfe Settings > Secrets.';
  }
  if (rawMessage.includes('404') || rawMessage.includes('NOT_FOUND')) {
    return `Das angeforderte Modell (${opts.requestedModel || 'Gemini'}) wurde vom API-Endpunkt nicht gefunden (404).`;
  }
  if (
    lower.includes('input stream') ||
    lower.includes('premature close') ||
    lower.includes('terminated')
  ) {
    return 'Der Antwort-Stream wurde unerwartet unterbrochen (Input-Stream-Fehler). Bitte versuche es erneut oder teste Gemini 3.1 Flash Lite.';
  }
  if (lower.includes('invalid_argument') || lower.includes('unable to process')) {
    if (opts.hasCurrentPdf) {
      return 'Die hochgeladene Datei konnte vom Modell nicht verarbeitet werden. Prüfe, ob das PDF beschädigt oder passwortgeschützt ist.';
    }
    return readable || 'Die Anfrage enthält ungültige Parameter für das ausgewählte Modell.';
  }
  return readable || 'Unbekannter Fehler bei der Gemini-Anfrage.';
}

export interface AttachmentInput {
  mimeType: string;
  data: string;
  name?: string;
}

export interface ChatMessageInput {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  attachments?: AttachmentInput[];
  tool_calls?: Array<Record<string, unknown>>;
  tool_call_id?: string;
  name?: string;
}

export interface ArchivedMessageInput extends ChatMessageInput {
  msgIndex?: number;
}

export function getGeminiClient(): GoogleGenAI | null {
  syncLocalEnvFromFile();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export type ExternalCloudProvider = 'openai' | 'anthropic' | 'openrouter' | 'mistral';


export function getExternalCloudConfig(provider: ExternalCloudProvider): {
  label: string;
  envVar: string;
  apiKey: string | null;
  modelsUrl: string;
  chatUrl: string;
} {
  syncLocalEnvFromFile();
  switch (provider) {
    case 'openai':
      return {
        label: 'OpenAI (ChatGPT)',
        envVar: 'OPENAI_API_KEY',
        apiKey: hasConfiguredEnvKey(process.env.OPENAI_API_KEY)
          ? process.env.OPENAI_API_KEY!.trim()
          : null,
        modelsUrl: 'https://api.openai.com/v1/models',
        chatUrl: 'https://api.openai.com/v1/chat/completions',
      };
    case 'anthropic':
      return {
        label: 'Anthropic (Claude)',
        envVar: 'ANTHROPIC_API_KEY',
        apiKey: hasConfiguredEnvKey(process.env.ANTHROPIC_API_KEY)
          ? process.env.ANTHROPIC_API_KEY!.trim()
          : null,
        modelsUrl: 'https://api.anthropic.com/v1/models',
        chatUrl: 'https://api.anthropic.com/v1/messages',
      };
    case 'openrouter':
      return {
        label: 'OpenRouter',
        envVar: 'OPENROUTER_API_KEY',
        apiKey: hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY)
          ? process.env.OPENROUTER_API_KEY!.trim()
          : null,
        modelsUrl: 'https://openrouter.ai/api/v1/models?output_modalities=all',
        chatUrl: 'https://openrouter.ai/api/v1/chat/completions',
      };
    case 'mistral':
      return {
        label: 'Mistral AI',
        envVar: 'MISTRAL_API_KEY',
        apiKey: hasConfiguredEnvKey(process.env.MISTRAL_API_KEY)
          ? process.env.MISTRAL_API_KEY!.trim()
          : null,
        modelsUrl: 'https://api.mistral.ai/v1/models',
        chatUrl: 'https://api.mistral.ai/v1/chat/completions',
      };
  }
}

export function formatExternalCloudError(providerLabel: string, envVar: string, status: number, rawBody: string): string {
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
    return `${providerLabel}: API-Schlüssel ungültig oder ohne Berechtigung (${status}). Prüfe ${envVar} in der .env-Datei.`;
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
