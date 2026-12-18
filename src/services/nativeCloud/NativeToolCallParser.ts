// Matrixel Native Cloud — Thinking-Konfiguration, Tool-Deklarationen & JSON/Image-Tool-Parser
import type { ResolvedThinkingTier, ThinkingDepth } from '../../types/chat';
import { ALLOWED_ASPECT_RATIOS, DIRECT_IMAGE_MODELS, GEMINI_4_THINKING_MODELS } from './nativeCloudTypes';

export function buildZeroThinkingConfig(model: string): Record<string, unknown> {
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

export function buildChatThinkingConfig(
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

export const GENERATE_IMAGE_DECLARATION = {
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

export const RECALL_CHAT_HISTORY_DECLARATION = {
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

