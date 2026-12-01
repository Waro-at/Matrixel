import 'dotenv/config';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import dgram from 'dgram';
import dns from 'dns/promises';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { FunctionDeclaration, Part } from '@google/genai';
import { getApp, getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { extractText } from 'unpdf';

const SERVER_DIR = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

const DYNAMIC_ENV_KEYS = new Set([
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'OPENROUTER_API_KEY',
  'MISTRAL_API_KEY',
  'ALLOWED_CLOUD_USER_EMAILS',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
]);
let lastLocalEnvMtimeMs = -1;
const loadedFromLocalEnvKeys = new Set<string>();

function syncLocalEnvFromFile(): void {
  const envPath = path.join(SERVER_DIR, '.env');
  try {
    if (!fs.existsSync(envPath)) return;
    const stat = fs.statSync(envPath);
    if (stat.mtimeMs === lastLocalEnvMtimeMs) return;
    lastLocalEnvMtimeMs = stat.mtimeMs;

    const raw = fs.readFileSync(envPath, 'utf8');
    const parsed = dotenv.parse(raw);

    for (const key of DYNAMIC_ENV_KEYS) {
      if (Object.prototype.hasOwnProperty.call(parsed, key)) {
        const val = parsed[key];
        if (val !== undefined) {
          process.env[key] = val;
          loadedFromLocalEnvKeys.add(key);
        }
      } else if (loadedFromLocalEnvKeys.has(key)) {
        delete process.env[key];
        loadedFromLocalEnvKeys.delete(key);
      }
    }
  } catch {
    // Ignore unreadable .env file
  }
}

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_GEMINI_MODELS = new Set([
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
const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

function sanitizeGeminiModelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const stripped = raw.trim().replace(/^models\//i, '');
  if (!stripped || stripped.length > 120) return null;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(stripped)) return null;
  if (DEPRECATED_GEMINI_MODELS.has(stripped.toLowerCase())) return null;
  return stripped;
}

const ALLOWED_UTILITY_MODELS = new Set([
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
]);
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

type RequestedThinkingDepth = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

function buildZeroThinkingConfig(model: string): Record<string, unknown> {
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

function buildChatThinkingConfig(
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

const generateImageDeclaration: FunctionDeclaration = {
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

const recallChatHistoryDeclaration: FunctionDeclaration = {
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

function extractImageToolCallFromText(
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

function extractReadableGeminiApiError(rawMsg: string): string {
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

function formatGeminiErrorMessage(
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

interface AttachmentInput {
  mimeType: string;
  data: string;
  name?: string;
}

interface ChatMessageInput {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  attachments?: AttachmentInput[];
  tool_calls?: Array<Record<string, unknown>>;
  tool_call_id?: string;
  name?: string;
}

interface ArchivedMessageInput extends ChatMessageInput {
  msgIndex?: number;
}

function getGeminiClient(): GoogleGenAI | null {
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

type ExternalCloudProvider = 'openai' | 'anthropic' | 'openrouter' | 'mistral';

function hasConfiguredEnvKey(rawValue: string | undefined, placeholder?: string): boolean {
  const v = rawValue?.trim();
  if (!v) return false;
  if (placeholder && v === placeholder) return false;
  if (/^(MY_|YOUR_|DEIN_|sk-placeholder|xxx)/i.test(v)) return false;
  return true;
}

function getExternalCloudConfig(provider: ExternalCloudProvider): {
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
        modelsUrl: 'https://openrouter.ai/api/v1/models',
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

function formatExternalCloudError(providerLabel: string, envVar: string, status: number, rawBody: string): string {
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

function isAllowedLocalTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
    // Always block cloud link-local metadata endpoints
    if (host.startsWith('169.254.') || host.startsWith('fe80:')) {
      return false;
    }
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.fritz.box') ||
      host.endsWith('.home.arpa')
    ) {
      return true;
    }
    // RFC1918 private LAN & WireGuard/ZeroTier ranges
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    // RFC6598 CGNAT range used by Tailscale, NetBird, Headscale, and ZeroTier
    if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    // IPv6 Unique Local Addresses (ULA) used by WireGuard / Tailscale / NetBird / ZeroTier
    if (net.isIPv6(host) && (host.startsWith('fc') || host.startsWith('fd'))) return true;
    return false;
  } catch {
    return false;
  }
}

function normalizeMacAddress(rawMac: unknown): string | null {
  if (typeof rawMac !== 'string') return null;
  const trimmed = rawMac.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[:-]/g, '');
  if (!/^[0-9a-fA-F]{12}$/.test(compact)) {
    return null;
  }
  return compact.match(/.{2}/g)!.join(':').toLowerCase();
}

function getLanBroadcastAddresses(): string[] {
  const targets = new Set<string>(['255.255.255.255']);
  try {
    const interfaces = os.networkInterfaces();
    for (const entries of Object.values(interfaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family !== 'IPv4' || info.internal || !info.address || !info.netmask) continue;
        const ipParts = info.address.split('.').map((n) => Number.parseInt(n, 10));
        const maskParts = info.netmask.split('.').map((n) => Number.parseInt(n, 10));
        if (ipParts.length !== 4 || maskParts.length !== 4) continue;
        const broadcast = ipParts
          .map((oct, idx) => ((oct & maskParts[idx]!) | (~maskParts[idx]! & 0xff)) & 0xff)
          .join('.');
        if (broadcast && broadcast !== '127.255.255.255') {
          targets.add(broadcast);
        }
      }
    }
  } catch {
    // Fallback to global broadcast 255.255.255.255
  }
  return Array.from(targets);
}

async function sendWakeOnLanMagicPacket(
  normalizedMac: string
): Promise<{ sent: boolean; targets: string[]; error?: string }> {
  const macBytes = Buffer.from(normalizedMac.replace(/:/g, ''), 'hex');
  if (macBytes.length !== 6) {
    return { sent: false, targets: [], error: 'Ungültige MAC-Adresse.' };
  }

  const magicPacket = Buffer.alloc(6 + 16 * 6, 0xff);
  for (let i = 0; i < 16; i += 1) {
    macBytes.copy(magicPacket, 6 + i * 6);
  }

  const broadcastTargets = getLanBroadcastAddresses();
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const delivered: string[] = [];
    let lastError: string | undefined;

    socket.once('error', (err) => {
      lastError = err.message;
      try {
        socket.close();
      } catch {
        // Ignore close errors
      }
      resolve({ sent: delivered.length > 0, targets: delivered, error: lastError });
    });

    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Broadcast nicht verfügbar';
      }

      let pending = broadcastTargets.length;
      if (pending === 0) {
        socket.close();
        resolve({ sent: false, targets: [], error: lastError || 'Kein Broadcast-Ziel gefunden.' });
        return;
      }

      for (const targetIp of broadcastTargets) {
        socket.send(magicPacket, 0, magicPacket.length, 9, targetIp, (err) => {
          if (err) {
            lastError = err.message;
          } else {
            delivered.push(`${targetIp}:9`);
          }
          pending -= 1;
          if (pending <= 0) {
            try {
              socket.close();
            } catch {
              // Ignore close errors
            }
            resolve({
              sent: delivered.length > 0,
              targets: delivered,
              ...(delivered.length === 0 && lastError ? { error: lastError } : {}),
            });
          }
        });
      }
    });
  });
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (normalized.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateSafePublicUrl(rawUrl: string): Promise<URL | null> {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      return null;
    }
    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? null : parsed;
    }
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) return null;
    if (records.some((r) => isPrivateOrReservedIp(r.address))) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractReadableTextFromHtml(html: string, maxLen = 6000): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : '';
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
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const combined = title && !cleaned.startsWith(title) ? `${title}\n${cleaned}` : cleaned;
  return combined.slice(0, maxLen);
}

async function fetchPublicUrlText(rawUrl: string): Promise<{ title: string; url: string; text: string } | null> {
  let currentUrl = await validateSafePublicUrl(rawUrl);
  if (!currentUrl) return null;

  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) MatrixelWebReader/1.0',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(8500),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      const resolved = new URL(loc, currentUrl).toString();
      currentUrl = await validateSafePublicUrl(resolved);
      if (!currentUrl) return null;
      continue;
    }

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      !contentType.includes('text/') &&
      !contentType.includes('application/json') &&
      !contentType.includes('application/xhtml') &&
      !contentType.includes('application/xml')
    ) {
      return null;
    }

    const rawBody = await res.text();
    const isHtml = contentType.includes('html') || rawBody.trimStart().startsWith('<');
    const extracted = isHtml
      ? extractReadableTextFromHtml(rawBody, 5500)
      : rawBody.replace(/\s+/g, ' ').trim().slice(0, 5500);
    if (!extracted || extracted.length < 40) return null;

    const firstLine = extracted.split('\n')[0]?.trim().slice(0, 100) || currentUrl.hostname;
    return {
      title: firstLine || currentUrl.hostname,
      url: currentUrl.toString(),
      text: extracted,
    };
  }
  return null;
}

function parseAllowedCloudEmails(): Set<string> {
  const raw = process.env.ALLOWED_CLOUD_USER_EMAILS || '';
  const emails = new Set<string>();
  for (const part of raw.split(/[,;\n\r]+/)) {
    const clean = part.trim().toLowerCase();
    if (clean && clean.includes('@')) {
      emails.add(clean);
    }
  }
  return emails;
}

function resolveFirebaseProjectIdForServer(): string | null {
  const envId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envId && !envId.includes('remixed-project-id')) {
    return envId;
  }

  try {
    const configPath = path.join(SERVER_DIR, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: unknown };
      if (
        typeof parsed.projectId === 'string' &&
        parsed.projectId.trim() &&
        !parsed.projectId.includes('remixed-project-id') &&
        !parsed.projectId.trim().startsWith('your-')
      ) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Ignore unreadable config file
  }

  return null;
}

function getFirebaseAdminAuth(projectId: string) {
  const adminApp: FirebaseAdminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(adminApp);
}

async function createServer() {
  const app = express();

  // Ephemeral RAM-only HTTP Download Bridge (60s TTL) so Android APK WebView hands off real
  // Content-Disposition: attachment links directly to Android's native DownloadManager.
  interface DownloadBridgeEntry {
    id: string;
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    expiresAt: number;
  }
  const DOWNLOAD_BRIDGE_TTL_MS = 60_000;
  const DOWNLOAD_BRIDGE_MAX_ENTRIES = 16;
  const DOWNLOAD_BRIDGE_MAX_TOTAL_BYTES = 180 * 1024 * 1024;
  const DOWNLOAD_BRIDGE_ID_REGEX = /^[a-f0-9]{32}$/;
  const UNSAFE_INLINE_MIMES = new Set([
    'text/html',
    'application/xhtml+xml',
    'image/svg+xml',
    'text/javascript',
    'application/javascript',
    'text/xml',
    'application/xml',
  ]);
  const downloadBridgeStore = new Map<string, DownloadBridgeEntry>();

  const purgeExpiredDownloads = (now = Date.now()) => {
    for (const [key, item] of downloadBridgeStore.entries()) {
      if (item.expiresAt <= now) {
        downloadBridgeStore.delete(key);
      }
    }
  };

  setInterval(() => {
    purgeExpiredDownloads(Date.now());
  }, 15_000).unref?.();

  const sanitizeDownloadFilename = (raw: unknown): string => {
    const str = typeof raw === 'string' ? path.basename(raw.trim()) : '';
    const cleaned = str
      .replace(/[\r\n\0"\\/]+/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 180)
      .trim();
    return cleaned || 'download';
  };

  const sanitizeDownloadMimeType = (raw: unknown): string => {
    const candidate = typeof raw === 'string' ? raw.split(';')[0]!.trim().toLowerCase() : '';
    if (
      !candidate ||
      !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(candidate) ||
      UNSAFE_INLINE_MIMES.has(candidate)
    ) {
      return 'application/octet-stream';
    }
    return candidate;
  };

  const setDownloadBridgeCors = (req: Request, res: Response) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin && /^(https?:\/\/|capacitor:\/\/)/i.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  };

  app.options('/api/download-bridge', (req: Request, res: Response) => {
    setDownloadBridgeCors(req, res);
    res.status(204).end();
  });

  app.post(
    '/api/download-bridge',
    express.json({ limit: '95mb' }),
    (req: Request, res: Response) => {
      setDownloadBridgeCors(req, res);
      const body = req.body as {
        name?: unknown;
        mimeType?: unknown;
        base64Data?: unknown;
      } | null;

      const rawBase64 = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';
      if (!rawBase64) {
        res.status(400).json({ error: 'Keine Dateidaten (base64Data) übergeben.' });
        return;
      }

      const strippedBase64 = rawBase64.includes(',')
        ? rawBase64.slice(rawBase64.indexOf(',') + 1).replace(/\s+/g, '')
        : rawBase64.replace(/\s+/g, '');

      let buffer: Buffer;
      try {
        buffer = Buffer.from(strippedBase64, 'base64');
      } catch {
        res.status(400).json({ error: 'Ungültige Base64-Dateidaten.' });
        return;
      }

      if (buffer.length === 0 || buffer.length > 70 * 1024 * 1024) {
        res.status(413).json({
          error:
            buffer.length === 0
              ? 'Die übergebene Datei ist leer.'
              : 'Datei zu groß für den RAM-Download-Puffer (max. 70 MB).',
        });
        return;
      }

      const now = Date.now();
      purgeExpiredDownloads(now);

      let currentBytes = 0;
      for (const item of downloadBridgeStore.values()) {
        currentBytes += item.buffer.length;
      }
      while (
        downloadBridgeStore.size >= DOWNLOAD_BRIDGE_MAX_ENTRIES ||
        (downloadBridgeStore.size > 0 &&
          currentBytes + buffer.length > DOWNLOAD_BRIDGE_MAX_TOTAL_BYTES)
      ) {
        const oldestKey = downloadBridgeStore.keys().next().value;
        if (!oldestKey) break;
        const removed = downloadBridgeStore.get(oldestKey);
        downloadBridgeStore.delete(oldestKey);
        if (removed) currentBytes -= removed.buffer.length;
      }

      const id = crypto.randomBytes(16).toString('hex');
      const fileName = sanitizeDownloadFilename(body?.name);
      const mimeType = sanitizeDownloadMimeType(body?.mimeType);

      downloadBridgeStore.set(id, {
        id,
        buffer,
        fileName,
        mimeType,
        expiresAt: now + DOWNLOAD_BRIDGE_TTL_MS,
      });

      const downloadPath = `/api/download-bridge/${id}/${encodeURIComponent(fileName)}`;
      res.json({
        ok: true,
        id,
        fileName,
        sizeBytes: buffer.length,
        downloadPath,
        expiresInMs: DOWNLOAD_BRIDGE_TTL_MS,
      });
    }
  );

  const handleDownloadBridgeGet = (req: Request, res: Response) => {
    setDownloadBridgeCors(req, res);
    const id = typeof req.params.id === 'string' ? req.params.id.trim().toLowerCase() : '';
    if (!DOWNLOAD_BRIDGE_ID_REGEX.test(id)) {
      res.status(400).type('text/plain; charset=utf-8').send('Ungültige Download-ID.');
      return;
    }

    purgeExpiredDownloads(Date.now());
    const entry = downloadBridgeStore.get(id);
    if (!entry) {
      res
        .status(404)
        .type('text/plain; charset=utf-8')
        .send('Download-Link abgelaufen (60s Schutz). Bitte tippe erneut auf Speichern.');
      return;
    }

    const asciiFallback = entry.fileName.replace(/[^\x20-\x7E]/g, '_') || 'download';
    const rfc5987Encoded = encodeURIComponent(entry.fileName).replace(
      /['()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
    );

    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${rfc5987Encoded}`
    );
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.status(200).send(entry.buffer);
  };

  app.get('/api/download-bridge/:id', handleDownloadBridgeGet);
  app.get('/api/download-bridge/:id/:filename', handleDownloadBridgeGet);

  app.use(express.json({ limit: '250mb' }));

  const buildHealthPayload = () => {
    syncLocalEnvFromFile();
    const allowedEmails = parseAllowedCloudEmails();
    return {
      ok: true,
      geminiConfigured: hasConfiguredEnvKey(process.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY'),
      openaiConfigured: hasConfiguredEnvKey(process.env.OPENAI_API_KEY),
      anthropicConfigured: hasConfiguredEnvKey(process.env.ANTHROPIC_API_KEY),
      openrouterConfigured: hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY),
      mistralConfigured: hasConfiguredEnvKey(process.env.MISTRAL_API_KEY),
      accessControlRequired: allowedEmails.size > 0,
    };
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json(buildHealthPayload());
  });

  app.get('/api/providers/status', (_req: Request, res: Response) => {
    res.json(buildHealthPayload());
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    syncLocalEnvFromFile();
    const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const supabaseAnonKey = (
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim();
    res.json({
      supabaseUrl,
      supabaseAnonKey,
    });
  });

  // Ephemeral RAM-only WebRTC / Internet / LAN signaling relay (30s TTL, 0 disk/cloud bytes)
  interface P2PSignalClient {
    peerId: string;
    res: Response;
    connectedAt: number;
  }
  interface EphemeralSignalEntry {
    seq: number;
    ts: number;
    fromPeerId: string;
    toPeerId: string;
    serialized: string;
    payload: Record<string, unknown>;
  }
  const P2P_SIGNAL_TTL_MS = 30_000; // Strict 30-second RAM lifetime
  let p2pSignalSeq = 1;
  const p2pRooms = new Map<
    string,
    {
      clients: Map<string, P2PSignalClient>;
      buffer: EphemeralSignalEntry[];
      updatedAt: number;
    }
  >();
  const P2P_ROOM_ID_REGEX = /^[a-f0-9]{16,64}$/i;
  const P2P_PEER_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

  const purgeExpiredRoomSignals = (now = Date.now()) => {
    const signalCutoff = now - P2P_SIGNAL_TTL_MS;
    const idleRoomCutoff = now - 5 * 60 * 1000;
    for (const [roomHash, room] of p2pRooms.entries()) {
      if (room.buffer.length > 0) {
        room.buffer = room.buffer.filter((entry) => entry.ts >= signalCutoff);
      }
      if (room.clients.size === 0 && room.buffer.length === 0 && room.updatedAt < idleRoomCutoff) {
        p2pRooms.delete(roomHash);
      }
    }
  };

  setInterval(() => {
    purgeExpiredRoomSignals(Date.now());
  }, 10_000).unref?.();

  const ensureP2PRoom = (roomHash: string) => {
    if (!p2pRooms.has(roomHash) && p2pRooms.size >= 200) {
      const oldestKey = p2pRooms.keys().next().value;
      if (oldestKey) p2pRooms.delete(oldestKey);
    }
    let room = p2pRooms.get(roomHash);
    if (!room) {
      room = { clients: new Map(), buffer: [], updatedAt: Date.now() };
      p2pRooms.set(roomHash, room);
    }
    return room;
  };

  const handleP2PSignalOptions = (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  };

  const handleP2PSignalGet = (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const roomHash = typeof req.query.roomHash === 'string' ? req.query.roomHash.trim() : '';
    const peerId = typeof req.query.peerId === 'string' ? req.query.peerId.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim().toLowerCase() : '';
    const sinceSeq =
      typeof req.query.since === 'string' ? Number.parseInt(req.query.since, 10) || 0 : 0;

    if (!P2P_ROOM_ID_REGEX.test(roomHash) || !P2P_PEER_ID_REGEX.test(peerId)) {
      res.status(400).json({ error: 'Ungültige P2P-Signaling-Parameter.' });
      return;
    }

    const now = Date.now();
    purgeExpiredRoomSignals(now);
    const room = ensureP2PRoom(roomHash);
    room.updatedAt = now;

    const matchingBuffered = room.buffer.filter(
      (entry) =>
        entry.seq > sinceSeq &&
        entry.fromPeerId !== peerId &&
        (!entry.toPeerId || entry.toPeerId === peerId)
    );

    const acceptHeader = (req.headers.accept || '').toLowerCase();
    const wantsPoll = mode === 'poll' || (!acceptHeader.includes('text/event-stream') && mode !== 'sse');

    if (wantsPoll && req.path === '/api/p2p-signal') {
      const nextCursor =
        room.buffer.length > 0 ? room.buffer[room.buffer.length - 1]!.seq : sinceSeq;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        cursor: nextCursor,
        signals: matchingBuffered.map((e) => e.payload),
      });
      return;
    }

    if (!room.clients.has(peerId) && room.clients.size >= 16) {
      res.status(429).json({ error: 'Raum hat die maximale Peer-Anzahl erreicht.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    for (const entry of matchingBuffered) {
      res.write(`data: ${entry.serialized}\n\n`);
    }

    room.clients.set(peerId, { peerId, res, connectedAt: now });

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const currentRoom = p2pRooms.get(roomHash);
      if (currentRoom) {
        const entry = currentRoom.clients.get(peerId);
        if (entry?.res === res) {
          currentRoom.clients.delete(peerId);
        }
        currentRoom.updatedAt = Date.now();
        if (currentRoom.clients.size === 0 && currentRoom.buffer.length === 0) {
          p2pRooms.delete(roomHash);
        }
      }
    });
  };

  const handleP2PSignalPost = (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const body = req.body as Record<string, unknown> | null;
    const roomHash = typeof body?.roomHash === 'string' ? body.roomHash.trim() : '';
    const fromPeerId = typeof body?.fromPeerId === 'string' ? body.fromPeerId.trim() : '';
    const toPeerId = typeof body?.toPeerId === 'string' ? body.toPeerId.trim() : '';

    if (!P2P_ROOM_ID_REGEX.test(roomHash) || !P2P_PEER_ID_REGEX.test(fromPeerId) || !body) {
      res.status(400).json({ error: 'Ungültiges P2P-Signalpaket.' });
      return;
    }

    const serialized = JSON.stringify(body);
    if (serialized.length > 262_144) {
      res.status(413).json({ error: 'P2P-Signalpaket zu groß.' });
      return;
    }

    const now = Date.now();
    purgeExpiredRoomSignals(now);
    const room = ensureP2PRoom(roomHash);
    room.updatedAt = now;

    const seq = p2pSignalSeq++;
    room.buffer.push({
      seq,
      ts: now,
      fromPeerId,
      toPeerId,
      serialized,
      payload: body,
    });
    if (room.buffer.length > 96) {
      room.buffer.splice(0, room.buffer.length - 96);
    }

    let delivered = 0;
    for (const [clientPeerId, client] of room.clients.entries()) {
      if (clientPeerId === fromPeerId) continue;
      if (toPeerId && clientPeerId !== toPeerId) continue;
      if (!client.res.writableEnded) {
        client.res.write(`data: ${serialized}\n\n`);
        delivered += 1;
      }
    }

    res.json({ ok: true, seq, delivered });
  };

  app.options('/api/p2p-signal', handleP2PSignalOptions);
  app.get('/api/p2p-signal', handleP2PSignalGet);
  app.post('/api/p2p-signal', handleP2PSignalPost);

  app.options('/api/p2p/signal', handleP2PSignalOptions);
  app.get('/api/p2p/signal', handleP2PSignalGet);
  app.post('/api/p2p/signal', handleP2PSignalPost);

  // Optional Cloud access whitelist: when ALLOWED_CLOUD_USER_EMAILS is configured,
  // verify Firebase ID tokens and only allow whitelisted Google accounts to use /api/* endpoints.
  app.use('/api', async (req: Request, res: Response, next) => {
    if (
      req.path === '/health' ||
      req.path === '/providers/status' ||
      req.path === '/config' ||
      req.path === '/p2p-signal' ||
      req.path === '/p2p/signal' ||
      req.path === '/download-bridge' ||
      req.path.startsWith('/download-bridge/')
    ) {
      next();
      return;
    }

    const allowedEmails = parseAllowedCloudEmails();
    if (allowedEmails.size === 0) {
      next();
      return;
    }

    const projectId = resolveFirebaseProjectIdForServer();
    if (!projectId) {
      console.error(
        '[cloud-auth] ALLOWED_CLOUD_USER_EMAILS gesetzt, aber keine Firebase-Projekt-ID gefunden.'
      );
      res.status(503).json({
        error:
          'Zugriffsschutz aktiv (ALLOWED_CLOUD_USER_EMAILS), aber auf dem Server fehlt die Firebase-Projekt-ID (FIREBASE_PROJECT_ID oder firebase-applet-config.json).',
      });
      return;
    }

    const authHeader = req.header('authorization') || '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const idToken = bearerMatch?.[1]?.trim();
    if (!idToken) {
      res.status(401).json({
        error:
          'Dieser Cloud-Server ist geschützt. Bitte melde dich zuerst mit deinem freigegebenen Google-Konto an.',
      });
      return;
    }

    try {
      const decoded = await getFirebaseAdminAuth(projectId).verifyIdToken(idToken);
      const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
      if (!email || decoded.email_verified !== true) {
        res.status(403).json({
          error: 'Für diesen Cloud-Server ist ein Google-Konto mit bestätigter E-Mail-Adresse nötig.',
        });
        return;
      }
      if (!allowedEmails.has(email)) {
        res.status(403).json({
          error: `Das Konto (${decoded.email}) ist für diesen Cloud-Server nicht freigegeben.`,
        });
        return;
      }
      next();
    } catch {
      res.status(401).json({
        error: 'Anmeldung abgelaufen oder ungültig. Bitte melde dich erneut mit Google an.',
      });
    }
  });

  const EXPORTABLE_PROVIDER_ENV_MAP: ReadonlyArray<{
    provider: 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'mistral';
    envVar: string;
    placeholder?: string;
  }> = [
    { provider: 'gemini', envVar: 'GEMINI_API_KEY', placeholder: 'MY_GEMINI_API_KEY' },
    { provider: 'openai', envVar: 'OPENAI_API_KEY' },
    { provider: 'anthropic', envVar: 'ANTHROPIC_API_KEY' },
    { provider: 'openrouter', envVar: 'OPENROUTER_API_KEY' },
    { provider: 'mistral', envVar: 'MISTRAL_API_KEY' },
  ];

  const isSameOriginOrLocalKeyRequest = (req: Request): boolean => {
    const requestedWith = (req.header('x-requested-with') || '').trim().toLowerCase();
    const hasBearerAuth = /^Bearer\s+\S+/i.test((req.header('authorization') || '').trim());
    if (requestedWith !== 'matrixel' && !hasBearerAuth) {
      return false;
    }
    const origin = (req.header('origin') || '').trim();
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const expectedHost = (
          req.header('x-forwarded-host') ||
          req.header('host') ||
          ''
        )
          .split(',')[0]
          .trim()
          .toLowerCase();
        if (expectedHost && parsedOrigin.host.toLowerCase() !== expectedHost) {
          return false;
        }
      } catch {
        return false;
      }
    }
    return true;
  };

  const formatSafeDotEnvValue = (rawValue: string): string => {
    if (/^[A-Za-z0-9_.:@/+=-]+$/.test(rawValue)) {
      return rawValue;
    }
    const escaped = rawValue.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `"${escaped}"`;
  };

  const upsertLocalEnvFileKeys = (updates: Record<string, string>): void => {
    const entries = Object.entries(updates);
    if (entries.length === 0) return;

    const envPath = path.join(SERVER_DIR, '.env');
    const existingRaw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    const lines = existingRaw.length > 0 ? existingRaw.split(/\r?\n/) : [];
    const remaining = new Map<string, string>(entries);

    const nextLines = lines.map((line) => {
      const match = /^\s*([A-Z0-9_]+)\s*=/.exec(line);
      if (!match) return line;
      const keyName = match[1];
      if (!remaining.has(keyName)) return line;
      const val = remaining.get(keyName)!;
      remaining.delete(keyName);
      return `${keyName}=${formatSafeDotEnvValue(val)}`;
    });

    for (const [keyName, val] of remaining.entries()) {
      nextLines.push(`${keyName}=${formatSafeDotEnvValue(val)}`);
    }

    const finalContent = `${nextLines.join('\n').replace(/\n+$/, '')}\n`;
    fs.writeFileSync(envPath, finalContent, { encoding: 'utf8', mode: 0o600 });
    lastLocalEnvMtimeMs = -1;
    syncLocalEnvFromFile();
  };

  app.get('/api/config/export-keys', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin key export rejected.' });
      return;
    }
    syncLocalEnvFromFile();
    const keys: Record<string, string> = {};
    for (const { provider, envVar, placeholder } of EXPORTABLE_PROVIDER_ENV_MAP) {
      const raw = process.env[envVar];
      keys[provider] = hasConfiguredEnvKey(raw, placeholder) ? raw!.trim() : '';
    }
    res.json({ keys });
  });

  app.post('/api/config/import-keys', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin key import rejected.' });
      return;
    }
    const body = req.body as { keys?: unknown } | undefined;
    if (!body || !body.keys || typeof body.keys !== 'object' || Array.isArray(body.keys)) {
      res.status(400).json({ error: 'Invalid keys payload.' });
      return;
    }

    const inputKeys = body.keys as Record<string, unknown>;
    const envUpdates: Record<string, string> = {};
    const importedProviders: string[] = [];

    for (const { provider, envVar } of EXPORTABLE_PROVIDER_ENV_MAP) {
      if (!Object.prototype.hasOwnProperty.call(inputKeys, provider)) continue;
      const raw = inputKeys[provider];
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (trimmed.length > 512 || /[\r\n\0]/.test(trimmed)) {
        res.status(400).json({ error: `Invalid API key format for provider "${provider}".` });
        return;
      }
      envUpdates[envVar] = trimmed;
      process.env[envVar] = trimmed;
      loadedFromLocalEnvKeys.add(envVar);
      importedProviders.push(provider);
    }

    try {
      if (Object.keys(envUpdates).length > 0) {
        upsertLocalEnvFileKeys(envUpdates);
      }
      res.json({
        ok: true,
        importedCount: importedProviders.length,
        providers: importedProviders,
      });
    } catch {
      res.status(500).json({
        error: 'Keys wurden im Arbeitsspeicher aktiviert, konnten aber nicht in .env gespeichert werden.',
        importedCount: importedProviders.length,
        providers: importedProviders,
      });
    }
  });

  // --- Unlimited Local Disk Vault (~/Matrixel-Tresor/local-vault) ---
  let cachedLocalVaultDir: string | null = null;
  const resolveLocalVaultDir = (): string => {
    if (cachedLocalVaultDir && fs.existsSync(cachedLocalVaultDir)) {
      return cachedLocalVaultDir;
    }
    const homeDir = os.homedir();
    const candidates = [
      path.join(homeDir, 'Matrixel-Tresor', 'local-vault'),
      path.join(homeDir, '.config', 'Matrixel', 'local-vault'),
      path.join(SERVER_DIR, '.matrixel-local-vault'),
    ];
    for (const dir of candidates) {
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK);
        cachedLocalVaultDir = dir;
        return dir;
      } catch {
        // Try next candidate
      }
    }
    throw new Error('Kein beschreibbarer Ordner für den lokalen Festplatten-Tresor gefunden.');
  };

  const countMessagesInConversationList = (conversations: unknown): number => {
    if (!Array.isArray(conversations)) return 0;
    let total = 0;
    for (const conv of conversations) {
      if (!conv || typeof conv !== 'object') continue;
      const msgs = (conv as { messages?: unknown }).messages;
      if (Array.isArray(msgs)) {
        total += msgs.length;
      }
    }
    return total;
  };

  const LOCAL_VAULT_FILENAME = 'matrixel-offline-state.json';

  app.post('/api/local-vault/save', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin local vault write rejected.' });
      return;
    }

    const body = req.body as {
      conversations?: unknown;
      activeConvId?: unknown;
      globalMemory?: unknown;
      settings?: unknown;
    } | null;

    if (!body || !Array.isArray(body.conversations)) {
      res.status(400).json({ error: 'Invalid vault payload: conversations array required.' });
      return;
    }

    const incomingMsgCount = countMessagesInConversationList(body.conversations);
    if (body.conversations.length <= 1 && incomingMsgCount <= 1) {
      res.json({ ok: true, skippedEmptyOverwrite: true });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = path.join(vaultDir, LOCAL_VAULT_FILENAME);

      // Protect an existing larger vault from accidental overwrite by a tiny/empty client state
      if (fs.existsSync(targetPath) && incomingMsgCount === 0) {
        res.json({ ok: true, skippedEmptyOverwrite: true });
        return;
      }

      const payload = {
        savedAt: Date.now(),
        conversations: body.conversations,
        activeConvId:
          typeof body.activeConvId === 'string' || body.activeConvId === null
            ? body.activeConvId
            : null,
        ...(body.globalMemory !== undefined ? { globalMemory: body.globalMemory } : {}),
        ...(body.settings !== undefined ? { settings: body.settings } : {}),
      };

      const serialized = JSON.stringify(payload);
      const tmpPath = path.join(
        vaultDir,
        `${LOCAL_VAULT_FILENAME}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);

      res.json({
        ok: true,
        savedAt: payload.savedAt,
        conversationCount: body.conversations.length,
        messageCount: incomingMsgCount,
        sizeBytes: Buffer.byteLength(serialized, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Lokaler Festplatten-Tresor konnte nicht gespeichert werden.' });
    }
  });

  app.get('/api/local-vault/load', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin local vault read rejected.' });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = path.join(vaultDir, LOCAL_VAULT_FILENAME);
      if (!fs.existsSync(targetPath)) {
        res.json({ exists: false });
        return;
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        exists: true,
        ...parsed,
      });
    } catch {
      res.json({ exists: false });
    }
  });

  app.post('/api/local-vault/export-file', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin export rejected.' });
      return;
    }

    const body = req.body as {
      filename?: unknown;
      content?: unknown;
      mimeType?: unknown;
    } | null;

    const rawContent = typeof body?.content === 'string' ? body.content : '';
    if (!rawContent) {
      res.status(400).json({ error: 'Keine Exportdaten übergeben.' });
      return;
    }

    const fileName = sanitizeDownloadFilename(body?.filename);
    const mimeType = sanitizeDownloadMimeType(body?.mimeType || 'application/json');
    const buffer = Buffer.from(rawContent, 'utf8');

    let savedOnDisk = false;
    try {
      const vaultDir = resolveLocalVaultDir();
      const exportsDir = path.resolve(vaultDir, 'exports');
      fs.mkdirSync(exportsDir, { recursive: true, mode: 0o700 });
      const resolvedTarget = path.resolve(exportsDir, fileName);
      if (resolvedTarget.startsWith(exportsDir + path.sep)) {
        const tmpPath = `${resolvedTarget}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        fs.writeFileSync(tmpPath, buffer, { mode: 0o600 });
        fs.renameSync(tmpPath, resolvedTarget);
        savedOnDisk = true;
      }
    } catch {
      savedOnDisk = false;
    }

    let downloadPath: string | undefined;
    if (buffer.length > 0 && buffer.length <= 70 * 1024 * 1024) {
      const now = Date.now();
      purgeExpiredDownloads(now);
      const id = crypto.randomBytes(16).toString('hex');
      downloadBridgeStore.set(id, {
        id,
        buffer,
        fileName,
        mimeType,
        expiresAt: now + DOWNLOAD_BRIDGE_TTL_MS,
      });
      downloadPath = `/api/download-bridge/${id}/${encodeURIComponent(fileName)}`;
    }

    res.json({
      ok: true,
      fileName,
      sizeBytes: buffer.length,
      savedOnDisk,
      ...(downloadPath ? { downloadPath } : {}),
    });
  });

  // --- Isolated Workbench Database & Code Scanner/Writer (Matrixel OS v2.7.0) ---
  const WORKBENCH_DB_FILENAME = 'workbench-db.json';
  const WORKBENCH_ALLOWED_EXTENSIONS = new Set([
    '.ts',
    '.tsx',
    '.cjs',
    '.mjs',
    '.json',
    '.sh',
    '.css',
    '.html',
  ]);
  const WORKBENCH_IGNORED_DIRS = new Set([
    'node_modules',
    'dist',
    'dist-server',
    '.git',
    'android',
    '.matrixel-local-vault',
    '.cache',
    '.vite',
    'coverage',
    'build',
  ]);
  const WORKBENCH_IGNORED_FILES = new Set([
    'package-lock.json',
    'bun.lock',
    'bun.lockb',
    'yarn.lock',
    'pnpm-lock.yaml',
  ]);
  const WORKBENCH_MAX_SCAN_FILES = 2000;
  const WORKBENCH_MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024;

  const isWorkbenchIgnoredDirName = (name: string): boolean => {
    const lower = name.toLowerCase();
    return WORKBENCH_IGNORED_DIRS.has(lower) || lower.startsWith('release');
  };

  const isWorkbenchEligibleFileName = (fileName: string): boolean => {
    const lower = fileName.toLowerCase();
    if (WORKBENCH_IGNORED_FILES.has(lower)) return false;
    if (lower.startsWith('.env') && lower !== '.env.example') return false;
    if (lower.endsWith('.enc.json')) return false;
    if (lower.includes('serviceaccount') && lower.endsWith('.json')) return false;
    const ext = path.extname(lower);
    return WORKBENCH_ALLOWED_EXTENSIONS.has(ext);
  };

  let cachedWorkbenchBackupDir: string | null = null;
  const resolveWorkbenchBackupDir = (): string => {
    if (cachedWorkbenchBackupDir && fs.existsSync(cachedWorkbenchBackupDir)) {
      return cachedWorkbenchBackupDir;
    }
    const homeDir = os.homedir();
    const candidates = [
      path.join(homeDir, 'Matrixel-Tresor', 'workbench-backups'),
      path.join(homeDir, '.config', 'Matrixel', 'workbench-backups'),
      path.join(SERVER_DIR, '.matrixel-local-vault', 'workbench-backups'),
    ];
    for (const dir of candidates) {
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK);
        cachedWorkbenchBackupDir = dir;
        return dir;
      } catch {
        // Try next candidate
      }
    }
    throw new Error('Kein beschreibbarer Backup-Ordner für die Werkbank gefunden.');
  };


  const activeWorkbenchProjectLocks = new Map<string, { holder: string; since: number }>();
  const sanitizeWorkbenchProjectId = (raw: unknown): string => {
    if (typeof raw !== 'string') return 'matrixel-core';
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    return cleaned || 'matrixel-core';
  };
  const resolveWorkbenchTarget = (rawProjectId: unknown) => {
    const vDir = resolveLocalVaultDir();
    const projectId = sanitizeWorkbenchProjectId(rawProjectId);
    if (projectId === 'matrixel-core') {
      return { projectId, isCore: true, dbPath: path.join(vDir, WORKBENCH_DB_FILENAME), projectRoot: path.resolve(SERVER_DIR) };
    }
    const projectRoot = path.join(path.dirname(vDir), 'Projekte', projectId);
    fs.mkdirSync(projectRoot, { recursive: true, mode: 0o700 });
    return { projectId, isCore: false, dbPath: path.join(vDir, `workbench-db__${projectId}.json`), projectRoot };
  };

  app.get('/api/workbench/projects', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const vDir = resolveLocalVaultDir();
      const entries = fs.existsSync(vDir) ? fs.readdirSync(vDir) : [];
      const projects: Array<{ projectId: string; projectName: string; blockCount: number; fileCount: number; updatedAt: number; isCore: boolean; lockedBy?: string }> = [];
      const now = Date.now();
      const inspect = (pid: string, fp: string, isCore: boolean) => {
        if (!fs.existsSync(fp)) return;
        try {
          const p = JSON.parse(fs.readFileSync(fp, 'utf8')) as Record<string, unknown>;
          const sources = Array.isArray(p.sources) ? p.sources : [];
          const blocks = Array.isArray(p.stenoBlocks) ? p.stenoBlocks : [];
          const latestCount = sources.filter((x: unknown) => Boolean(x && typeof x === 'object' && (x as { isLatest?: boolean }).isLatest)).length;
          const lk = activeWorkbenchProjectLocks.get(pid);
          projects.push({
            projectId: pid,
            projectName: typeof p.projectName === 'string' && p.projectName.trim() ? p.projectName.trim() : (isCore ? 'Matrixel' : pid),
            blockCount: blocks.length,
            fileCount: latestCount,
            updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : 0,
            isCore,
            ...(lk && now - lk.since < 180000 ? { lockedBy: lk.holder } : {}),
          });
        } catch {}
      };
      inspect('matrixel-core', path.join(vDir, WORKBENCH_DB_FILENAME), true);
      for (const n of entries) {
        const m = /^workbench-db__([a-zA-Z0-9_-]+)\.json$/.exec(n);
        if (m && m[1] !== 'matrixel-core') inspect(m[1], path.join(vDir, n), false);
      }
      projects.sort((a, b) => (a.isCore === b.isCore ? b.updatedAt - a.updatedAt : a.isCore ? -1 : 1));
      res.json({ ok: true, projects });
    } catch { res.json({ ok: true, projects: [] }); }
  });

  app.post('/api/workbench/lock', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const b = (req.body || {}) as { projectId?: unknown; action?: unknown; holder?: unknown };
    const pid = sanitizeWorkbenchProjectId(b.projectId);
    const holder = typeof b.holder === 'string' && b.holder.trim() ? b.holder.trim().slice(0, 80) : 'Chat';
    const now = Date.now();
    if (b.action === 'release') { activeWorkbenchProjectLocks.delete(pid); res.json({ ok: true }); return; }
    const ex = activeWorkbenchProjectLocks.get(pid);
    if (ex && now - ex.since < 180000 && ex.holder !== holder) {
      res.status(409).json({ ok: false, lockedBy: ex.holder });
      return;
    }
    activeWorkbenchProjectLocks.set(pid, { holder, since: now });
    res.json({ ok: true });
  });

  app.post('/api/workbench/restore-stable', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Zugriff verweigert.' });
      return;
    }
    try {
      const homeDir = os.homedir();
      const stableRoot = path.join(homeDir, 'Matrixel-Stabil');
      try {
        const rescueSnap = path.join(homeDir, 'Matrixel-Tresor', 'Sicherheitskopien', `vor-notfall-reset-${Date.now()}`, 'src');
        const curSrc = path.join(homeDir, 'Matrixel', 'src');
        if (fs.existsSync(curSrc)) {
          fs.mkdirSync(rescueSnap, { recursive: true });
          spawnSync('rsync', ['-a', `${curSrc}/`, `${rescueSnap}/`], { encoding: 'utf8', timeout: 30000 });
        }
      } catch {}
      const stableSrc = path.join(stableRoot, 'src');
      const stableDist = path.join(stableRoot, 'dist');
      if (!fs.existsSync(stableDist)) {
        res.status(404).json({
          ok: false,
          error: 'Keine stabile Sicherung unter ~/Matrixel-Stabil/dist gefunden.',
        });
        return;
      }

      const preferredTarget = path.join(homeDir, 'Matrixel');
      const targetRoot = fs.existsSync(preferredTarget) ? preferredTarget : path.resolve(SERVER_DIR);
      const rsyncBaseArgs = ['-a', '--delete', '--exclude=node_modules', '--exclude=.git'];

      if (fs.existsSync(stableSrc)) {
        const targetSrc = path.join(targetRoot, 'src');
        fs.mkdirSync(targetSrc, { recursive: true });
        const srcSync = spawnSync('rsync', [...rsyncBaseArgs, `${stableSrc}/`, `${targetSrc}/`], {
          encoding: 'utf8',
          timeout: 60000,
        });
        if (srcSync.status !== 0) {
          res.status(500).json({
            ok: false,
            error: srcSync.stderr?.trim() || 'Synchronisation von src fehlgeschlagen.',
          });
          return;
        }
      }

      const targetDist = path.join(targetRoot, 'dist');
      fs.mkdirSync(targetDist, { recursive: true });
      const distSync = spawnSync('rsync', [...rsyncBaseArgs, `${stableDist}/`, `${targetDist}/`], {
        encoding: 'utf8',
        timeout: 60000,
      });
      if (distSync.status !== 0) {
        res.status(500).json({
          ok: false,
          error: distSync.stderr?.trim() || 'Synchronisation von dist fehlgeschlagen.',
        });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.',
      });
    }
  });


  const nextUniqueFilePath = (dir: string, baseStem: string, ext: string): { fileName: string; fullPath: string } => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    let seq = 1;
    while (seq < 99999) {
      const num = String(seq).padStart(3, '0');
      const fileName = `${baseStem}-Nr${num}${ext}`;
      const fullPath = path.join(dir, fileName);
      if (!fs.existsSync(fullPath)) return { fileName, fullPath };
      seq += 1;
    }
    const fallback = `${baseStem}-${Date.now()}${ext}`;
    return { fileName: fallback, fullPath: path.join(dir, fallback) };
  };

  const buildCompactProjectZip = (projectRoot: string, targetZipPath: string) => {
    const pyScript = [
      'import os, sys, zipfile',
      'root_dir, out_zip = sys.argv[1], sys.argv[2]',
      "skip_dirs = {'node_modules', 'dist', 'release', '.git', '.gradle', 'build', '.vite', '.cache'}",
      'with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:',
      '  for cur, dirs, files in os.walk(root_dir):',
      '    dirs[:] = [d for d in dirs if d not in skip_dirs and not d.startswith(".wb-") and not d.startswith(".workbench-")]',
      '    for f in files:',
      '      if f.endswith(".AppImage") or f.endswith(".apk") or f.endswith(".tmp") or f.endswith(".bak"): continue',
      '      fp = os.path.join(cur, f)',
      '      if os.path.islink(fp): continue',
      '      try:',
      '        if os.path.getsize(fp) > 8 * 1024 * 1024: continue',
      '        rel = os.path.relpath(fp, root_dir)',
      '        zf.write(fp, rel)',
      '      except Exception: pass',
    ].join('\n');
    const r = spawnSync('python3', ['-c', pyScript, projectRoot, targetZipPath], { encoding: 'utf8', timeout: 60000 });
    if (r.status !== 0 || !fs.existsSync(targetZipPath)) {
      throw new Error(r.stderr || 'Kompakte Quellcode-ZIP konnte nicht gepackt werden.');
    }
  };

  const readProjectVersionLabel = (projectRoot: string, isCore: boolean): string => {
    try {
      const vTs = path.join(projectRoot, 'src', 'version.ts');
      if (fs.existsSync(vTs)) {
        const m = /APP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(fs.readFileSync(vTs, 'utf8'));
        if (m) return 'v' + m[1];
      }
      const pkg = path.join(projectRoot, 'package.json');
      if (fs.existsSync(pkg)) {
        const p = JSON.parse(fs.readFileSync(pkg, 'utf8')) as { version?: string };
        if (p.version) return 'v' + p.version;
      }
    } catch {}
    return isCore ? 'v2.7' : 'v1.0';
  };

  app.post('/api/workbench/export-zip', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const body = (req.body || {}) as { projectId?: unknown; projectName?: unknown };
      const wbTarget = resolveWorkbenchTarget(body.projectId ?? req.query.projectId);
      const tresorRoot = path.dirname(resolveLocalVaultDir());
      const zipArchiveDir = path.join(tresorRoot, 'Quellcode-Archiv');
      const rawName = typeof body.projectName === 'string' && body.projectName.trim() ? body.projectName.trim() : (wbTarget.isCore ? 'Matrixel' : wbTarget.projectId);
      const safeName = rawName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'Projekt';
      const ver = readProjectVersionLabel(wbTarget.projectRoot, wbTarget.isCore);
      const { fileName, fullPath } = nextUniqueFilePath(zipArchiveDir, `${safeName}-Code-${ver}`, '.zip');
      buildCompactProjectZip(wbTarget.projectRoot, fullPath);
      const sizeBytes = fs.statSync(fullPath).size;
      res.json({
        ok: true,
        fileName,
        fullPath,
        sizeBytes,
        downloadUrl: `/api/workbench/download-artifact?file=${encodeURIComponent(fileName)}`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'ZIP-Export fehlgeschlagen.' });
    }
  });

  app.get('/api/workbench/download-artifact', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const rawFile = typeof req.query.file === 'string' ? path.basename(req.query.file) : '';
    if (!rawFile || !rawFile.endsWith('.zip')) { res.status(400).json({ error: 'Ungültige Datei.' }); return; }
    const tresorRoot = path.dirname(resolveLocalVaultDir());
    const fullPath = path.join(tresorRoot, 'Quellcode-Archiv', rawFile);
    if (!fs.existsSync(fullPath)) { res.status(404).json({ error: 'ZIP nicht gefunden.' }); return; }
    res.download(fullPath, rawFile);
  });

  app.post(['/api/workbench/forge', '/api/workbench/forge-packages'], (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const body = (req.body || {}) as {
        projectId?: unknown;
        projectName?: unknown;
        targets?: { zip?: boolean; linux?: boolean; android?: boolean; windows?: boolean };
      };
      const wbTarget = resolveWorkbenchTarget(body.projectId);
      const tresorRoot = path.dirname(resolveLocalVaultDir());
      const targets = body.targets || { zip: true };
      const rawName = typeof body.projectName === 'string' && body.projectName.trim() ? body.projectName.trim() : (wbTarget.isCore ? 'Matrixel' : wbTarget.projectId);
      const safeName = rawName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'Projekt';
      const ver = readProjectVersionLabel(wbTarget.projectRoot, wbTarget.isCore);
      const created: string[] = [];
      const notes: string[] = [];

      if (targets.zip) {
        const zipDir = path.join(tresorRoot, 'Quellcode-Archiv');
        const { fileName, fullPath } = nextUniqueFilePath(zipDir, `${safeName}-Code-${ver}`, '.zip');
        buildCompactProjectZip(wbTarget.projectRoot, fullPath);
        created.push(`📦 Quellcode-ZIP: Quellcode-Archiv/${fileName}`);
      }

      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      if ((targets.linux || targets.android || targets.windows) && fs.existsSync(path.join(wbTarget.projectRoot, 'package.json'))) {
        const bRes = spawnSync(npmBin, ['run', 'build'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 240000 });
        if (bRes.status !== 0) {
          res.status(500).json({ ok: false, error: 'Web-Build vor Paket-Schmiede fehlgeschlagen: ' + (bRes.stderr || bRes.stdout).slice(-400) });
          return;
        }
      }

      if (targets.linux && wbTarget.isCore) {
        const eRes = spawnSync(npmBin, ['run', 'electron:build'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 600000 });
        const relDir = path.join(wbTarget.projectRoot, 'release-linux');
        const appImg = fs.existsSync(relDir) ? fs.readdirSync(relDir).find((f) => f.endsWith('.AppImage')) : undefined;
        if (eRes.status === 0 && appImg) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `Matrixel-Linux-${ver}`, '.AppImage');
          fs.copyFileSync(path.join(relDir, appImg), fullPath);
          fs.chmodSync(fullPath, 0o755);
          created.push(`🐧 Linux-AppImage: ${fileName}`);
        } else {
          notes.push('⚠️ Linux-AppImage konnte nicht gebaut werden.');
        }
      }

      if (targets.android && wbTarget.isCore && fs.existsSync(path.join(wbTarget.projectRoot, 'android'))) {
        spawnSync('npx', ['cap', 'sync', 'android'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 180000 });
        const gRes = spawnSync('./gradlew', ['assembleDebug'], { cwd: path.join(wbTarget.projectRoot, 'android'), encoding: 'utf8', timeout: 600000 });
        const apkSrc = path.join(wbTarget.projectRoot, 'android/app/build/outputs/apk/debug/app-debug.apk');
        if (gRes.status === 0 && fs.existsSync(apkSrc)) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `Matrixel-Android-${ver}`, '.apk');
          fs.copyFileSync(apkSrc, fullPath);
          created.push(`🤖 Android-APK: ${fileName}`);
        } else {
          notes.push('⚠️ Android-APK Build übersprungen/fehlgeschlagen.');
        }
      }

      if (targets.windows && wbTarget.isCore) {
        const wRes = spawnSync(npmBin, ['run', 'electron:build:win'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 600000 });
        const relDir = path.join(wbTarget.projectRoot, 'release-linux');
        const exeFile = fs.existsSync(relDir) ? fs.readdirSync(relDir).find((f) => f.endsWith('.exe')) : undefined;
        if (wRes.status === 0 && exeFile) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `Matrixel-Windows-${ver}`, '.exe');
          fs.copyFileSync(path.join(relDir, exeFile), fullPath);
          created.push(`🪟 Windows-EXE: ${fileName}`);
        } else {
          notes.push('ℹ️ Windows-EXE benötigt Wine/Windows-Builder auf diesem System.');
        }
      }

      const results = [
        ...created.map((c) => ({ label: c.split(':')[0], ok: true, message: c.split(':').slice(1).join(':').trim() })),
        ...notes.map((n) => ({ label: 'Hinweis', ok: false, message: n })),
      ];
      res.json({ ok: true, results, created, notes, tresorRoot });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Paket-Schmiede fehlgeschlagen.' });
    }
  });

  app.get('/api/local-vault/workbench-db', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench DB read rejected.' });
      return;
    }

    try {
      const targetPath = resolveWorkbenchTarget(req.query.projectId).dbPath;
      if (!fs.existsSync(targetPath)) {
        res.json({ exists: false });
        return;
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        exists: true,
        ...parsed,
      });
    } catch {
      res.json({ exists: false });
    }
  });

  app.post('/api/local-vault/workbench-db', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench DB write rejected.' });
      return;
    }

    const body = req.body as {
      schemaVersion?: unknown;
      nextSourceSeq?: unknown;
      nextBlockId?: unknown;
      projectName?: unknown;
      lastScanAt?: unknown;
      updatedAt?: unknown;
      sources?: unknown;
      stenoBlocks?: unknown;
      workLogMessages?: unknown;
      allowClear?: unknown;
    } | null;

    if (!body || !Array.isArray(body.sources) || !Array.isArray(body.stenoBlocks)) {
      res.status(400).json({ error: 'Ungültige Werkbank-Datenbankstruktur.' });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = resolveWorkbenchTarget((body as Record<string, unknown>).projectId ?? req.query.projectId).dbPath;
      const isIncomingEmpty =
        body.sources.length === 0 &&
        body.stenoBlocks.length === 0 &&
        (!Array.isArray(body.workLogMessages) || body.workLogMessages.length === 0);

      if (isIncomingEmpty && body.allowClear !== true && fs.existsSync(targetPath)) {
        res.json({ ok: true, skippedEmptyOverwrite: true });
        return;
      }

      const payload = {
        schemaVersion: 1,
        nextSourceSeq:
          typeof body.nextSourceSeq === 'number' && body.nextSourceSeq >= 1
            ? Math.floor(body.nextSourceSeq)
            : body.sources.length + 1,
        nextBlockId:
          typeof body.nextBlockId === 'number' && body.nextBlockId >= 1
            ? Math.floor(body.nextBlockId)
            : body.stenoBlocks.length + 1,
        projectName:
          typeof body.projectName === 'string' && body.projectName.trim()
            ? body.projectName.trim().slice(0, 120)
            : 'Matrixel',
        lastScanAt: typeof body.lastScanAt === 'number' ? body.lastScanAt : null,
        updatedAt: Date.now(),
        sources: body.sources,
        stenoBlocks: body.stenoBlocks,
        workLogMessages: Array.isArray(body.workLogMessages)
          ? body.workLogMessages.slice(-200)
          : [],
      };

      const serialized = JSON.stringify(payload);
      const tmpPath = path.join(
        vaultDir,
        `${WORKBENCH_DB_FILENAME}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);

      res.json({
        ok: true,
        updatedAt: payload.updatedAt,
        sourceCount: body.sources.length,
        blockCount: body.stenoBlocks.length,
        sizeBytes: Buffer.byteLength(serialized, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Werkbank-Datenbank konnte nicht gespeichert werden.' });
    }
  });

  app.get('/api/workbench/scan-project', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin project scan rejected.' });
      return;
    }

    try {
      const projectRoot = resolveWorkbenchTarget(req.query.projectId).projectRoot;
      const projectRealRoot = fs.realpathSync(projectRoot);
      const scannedFiles: Array<{ filePath: string; content: string }> = [];

      const walkDir = (currentDir: string, relPrefix: string) => {
        if (scannedFiles.length >= WORKBENCH_MAX_SCAN_FILES) return;
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(currentDir, { withFileTypes: true });
        } catch {
          return;
        }
        entries.sort((a, b) => a.name.localeCompare(b.name));

        for (const entry of entries) {
          if (scannedFiles.length >= WORKBENCH_MAX_SCAN_FILES) break;
          if (entry.isSymbolicLink()) continue;

          const entryName = entry.name;
          const relPath = relPrefix ? `${relPrefix}/${entryName}` : entryName;
          const fullPath = path.resolve(currentDir, entryName);
          if (!fullPath.startsWith(projectRoot + path.sep)) continue;

          if (entry.isDirectory()) {
            if (isWorkbenchIgnoredDirName(entryName)) continue;
            walkDir(fullPath, relPath);
            continue;
          }

          if (!entry.isFile()) continue;
          if (!isWorkbenchEligibleFileName(entryName)) continue;

          try {
            const realFilePath = fs.realpathSync(fullPath);
            if (!realFilePath.startsWith(projectRealRoot + path.sep)) continue;
            const stat = fs.statSync(realFilePath);
            if (stat.size > WORKBENCH_MAX_SINGLE_FILE_BYTES) continue;
            const buf = fs.readFileSync(realFilePath);
            if (buf.includes(0)) continue; // Skip binary files
            scannedFiles.push({
              filePath: relPath.replace(/\\/g, '/'),
              content: buf.toString('utf8'),
            });
          } catch {
            // Skip unreadable file
          }
        }
      };

      walkDir(projectRoot, '');

      res.json({
        ok: true,
        projectName: path.basename(projectRoot) || 'Matrixel',
        fileCount: scannedFiles.length,
        files: scannedFiles,
      });
    } catch {
      res.status(500).json({ error: 'Projektverzeichnis konnte nicht gescannt werden.' });
    }
  });

  app.post('/api/workbench/write-file', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin project write rejected.' });
      return;
    }

    const body = req.body as {
      filePath?: unknown;
      content?: unknown;
    } | null;

    if (!body || typeof body.filePath !== 'string' || typeof body.content !== 'string') {
      res.status(400).json({ error: 'filePath und content (String) sind erforderlich.' });
      return;
    }

    const normalizedRel = body.filePath
      .replace(/\\/g, '/')
      .replace(/^\.\/+/, '')
      .trim();

    if (
      !normalizedRel ||
      normalizedRel.startsWith('/') ||
      /^[A-Za-z]:/.test(normalizedRel) ||
      normalizedRel.includes('\0')
    ) {
      res.status(400).json({ error: 'Ungültiger relativer Dateipfad.' });
      return;
    }

    const segments = normalizedRel.split('/').filter(Boolean);
    if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
      res.status(400).json({ error: 'Pfad-Traversal ist nicht erlaubt.' });
      return;
    }
    for (let i = 0; i < segments.length - 1; i += 1) {
      if (isWorkbenchIgnoredDirName(segments[i])) {
        res.status(403).json({ error: 'Schreiben in geschützte Verzeichnisse ist blockiert.' });
        return;
      }
    }

    const fileName = segments[segments.length - 1];
    if (!isWorkbenchEligibleFileName(fileName)) {
      res.status(403).json({ error: 'Dateityp oder Dateiname ist für Werkbank-Schreibzugriffe gesperrt.' });
      return;
    }

    if (Buffer.byteLength(body.content, 'utf8') > WORKBENCH_MAX_SINGLE_FILE_BYTES) {
      res.status(413).json({ error: 'Datei überschreitet die maximale Größe von 5 MB.' });
      return;
    }

    try {
      const projectRoot = resolveWorkbenchTarget((body as Record<string, unknown>)?.projectId ?? req.query.projectId).projectRoot;
      const projectRealRoot = fs.realpathSync(projectRoot);
      const resolvedTarget = path.resolve(projectRoot, normalizedRel);

      if (!resolvedTarget.startsWith(projectRoot + path.sep)) {
        res.status(403).json({ error: 'Zielpfad liegt außerhalb des Projektverzeichnisses.' });
        return;
      }

      const targetDir = path.dirname(resolvedTarget);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const realTargetDir = fs.realpathSync(targetDir);
      if (
        realTargetDir !== projectRealRoot &&
        !realTargetDir.startsWith(projectRealRoot + path.sep)
      ) {
        res.status(403).json({ error: 'Zielverzeichnis verweist außerhalb des Projekts.' });
        return;
      }

      let backupCreated = false;
      let backupFileName: string | undefined;

      if (fs.existsSync(resolvedTarget)) {
        const lstat = fs.lstatSync(resolvedTarget);
        if (lstat.isSymbolicLink() || !lstat.isFile()) {
          res.status(403).json({ error: 'Symlinks oder Verzeichnisse können nicht überschrieben werden.' });
          return;
        }
        const backupDir = resolveWorkbenchBackupDir();
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const safeRelTag = normalizedRel.replace(/[^A-Za-z0-9._-]/g, '__').slice(0, 140);
        backupFileName = `${stamp}__${safeRelTag}.bak`;
        const resolvedBackupPath = path.resolve(backupDir, backupFileName);
        if (resolvedBackupPath.startsWith(backupDir + path.sep)) {
          const prevContent = fs.readFileSync(resolvedTarget);
          fs.writeFileSync(resolvedBackupPath, prevContent, { mode: 0o600 });
          backupCreated = true;
        }
      }

      const tmpTarget = path.join(
        realTargetDir,
        `.${path.basename(resolvedTarget)}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpTarget, body.content, { encoding: 'utf8' });
      fs.renameSync(tmpTarget, resolvedTarget);

      res.json({
        ok: true,
        filePath: normalizedRel,
        backupCreated,
        ...(backupFileName ? { backupFileName } : {}),
        bytesWritten: Buffer.byteLength(body.content, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Datei konnte nicht sicher ins Projekt geschrieben werden.' });
    }
  });

  app.post('/api/workbench/backup-tresor', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench tresor backup rejected.' });
      return;
    }

    try {
      const backupRoot = resolveWorkbenchBackupDir();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const snapshotDir = path.join(backupRoot, `tresor-snapshot-${stamp}`);
      fs.mkdirSync(snapshotDir, { recursive: true, mode: 0o700 });

      const body = (req.body || {}) as {
        db?: Record<string, unknown>;
        files?: Array<{ filePath?: string; content?: string }>;
      };

      const vaultDir = resolveLocalVaultDir();
      const dbPayload =
        body.db && typeof body.db === 'object'
          ? body.db
          : fs.existsSync(path.join(vaultDir, WORKBENCH_DB_FILENAME))
            ? (JSON.parse(
                fs.readFileSync(path.join(vaultDir, WORKBENCH_DB_FILENAME), 'utf8')
              ) as Record<string, unknown>)
            : null;

      let snapshotFilePath = '';
      if (dbPayload) {
        snapshotFilePath = path.join(snapshotDir, 'workbench-db-snapshot.json');
        fs.writeFileSync(snapshotFilePath, JSON.stringify(dbPayload, null, 2), {
          encoding: 'utf8',
          mode: 0o600,
        });
      }

      const rawFiles = Array.isArray(body.files) ? body.files : [];
      let filesSaved = 0;
      for (const f of rawFiles) {
        if (!f || typeof f.filePath !== 'string' || typeof f.content !== 'string') continue;
        const safeRel = f.filePath
          .replace(/\\/g, '/')
          .replace(/^\.\/+/, '')
          .split('/')
          .filter((seg) => seg && seg !== '.' && seg !== '..')
          .join('/');
        if (!safeRel) continue;
        const destPath = path.resolve(snapshotDir, safeRel);
        if (!destPath.startsWith(snapshotDir + path.sep)) continue;
        fs.mkdirSync(path.dirname(destPath), { recursive: true, mode: 0o700 });
        fs.writeFileSync(destPath, f.content, { encoding: 'utf8', mode: 0o600 });
        filesSaved += 1;
      }

      res.json({
        ok: true,
        backupDir: snapshotDir,
        snapshotFilePath,
        filesSaved,
        timestamp: Date.now(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Tresor-Sicherung der Werkbank konnte nicht erstellt werden.',
      });
    }
  });

  let workbenchBuildInFlight = false;

  app.post('/api/workbench/test-build', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin build check rejected.' });
      return;
    }

    if (workbenchBuildInFlight) {
      res.status(409).json({
        ok: false,
        error: 'Ein Build-Lauf ist bereits aktiv. Bitte kurz warten.',
      });
      return;
    }

    const wbTarget = resolveWorkbenchTarget((req.body as Record<string, unknown> | undefined)?.projectId ?? req.query.projectId);
    if (!wbTarget.isCore && !fs.existsSync(path.join(wbTarget.projectRoot, 'package.json'))) {
      res.json({ ok: true, exitCode: 0, durationMs: 5, stdout: 'Eigenständiges Projekt geprüft.', stderr: '', summary: 'Projektdateien bereit' });
      return;
    }
    workbenchBuildInFlight = true;
    const projectRoot = wbTarget.projectRoot;
    const startedAt = Date.now();
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const MAX_LOG_BYTES = 128 * 1024;
    let stdout = '';
    let stderr = '';
    let finished = false;

    const child = spawn(npmBin, ['run', 'build'], {
      cwd: projectRoot,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: 'true' },
    });

    const appendLimited = (current: string, chunk: Buffer): string => {
      if (current.length >= MAX_LOG_BYTES) return current;
      const next = current + chunk.toString('utf8');
      return next.length > MAX_LOG_BYTES ? `${next.slice(0, MAX_LOG_BYTES)}\n…[truncated]` : next;
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendLimited(stdout, chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = appendLimited(stderr, chunk);
    });

    const timeout = setTimeout(() => {
      if (finished) return;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, 90_000);

    const finalize = (exitCode: number | null, errMessage?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      workbenchBuildInFlight = false;
      const durationMs = Date.now() - startedAt;
      const ok = exitCode === 0 && !errMessage;
      res.status(200).json({
        ok,
        exitCode: exitCode ?? -1,
        durationMs,
        stdout: stdout.trim(),
        stderr: (errMessage ? `${errMessage}\n${stderr}` : stderr).trim(),
        summary: ok
          ? `npm run build erfolgreich (${(durationMs / 1000).toFixed(1)} s)`
          : `npm run build fehlgeschlagen (Exit-Code ${exitCode ?? -1})`,
      });
    };

    child.on('error', (err) => {
      finalize(-1, err instanceof Error ? err.message : 'Build-Prozess konnte nicht gestartet werden.');
    });

    child.on('close', (code) => {
      finalize(code);
    });
  });

  const fetchLiveGeminiModels = async (apiKey: string) => {
    const collected: Array<{
      id: string;
      name: string;
      contextLength?: number;
      description?: string;
    }> = [];
    const seen = new Set<string>();
    let pageToken: string | undefined;

    for (let page = 0; page < 4; page += 1) {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (pageToken) qs.set('pageToken', pageToken);
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?${qs.toString()}`,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(12000),
        }
      );

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        const err = new Error(
          `Google Gemini API (${upstream.status}): ${errText.slice(0, 260) || 'Abruf fehlgeschlagen'}`
        ) as Error & { status?: number };
        err.status = upstream.status;
        throw err;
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
        if (
          !Array.isArray(m.supportedGenerationMethods) ||
          !m.supportedGenerationMethods.includes('generateContent')
        ) {
          continue;
        }
        const id = typeof m.name === 'string' ? m.name.replace(/^models\//i, '').trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        collected.push({
          id,
          name: (typeof m.displayName === 'string' && m.displayName.trim()) || id,
          contextLength: typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : undefined,
          description:
            typeof m.description === 'string' && m.description.trim()
              ? m.description.trim()
              : undefined,
        });
      }

      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }

    collected.sort((a, b) => a.id.localeCompare(b.id));
    return collected;
  };

  // Live model catalog lookup for Google Gemini
  app.get('/api/gemini/models', async (_req: Request, res: Response) => {
    syncLocalEnvFromFile();
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Kein Gemini API-Schlüssel hinterlegt. Trage GEMINI_API_KEY in die .env-Datei (oder Server-Secrets) ein.',
      });
      return;
    }

    try {
      const models = await fetchLiveGeminiModels(apiKey);
      res.json({ models });
    } catch (err: unknown) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 502;
      const msg =
        err instanceof Error ? err.message : 'Gemini-Modelle konnten nicht geladen werden.';
      res.status(status).json({ error: msg });
    }
  });

  // Live model catalog lookup for configured cloud providers
  app.post('/api/cloud/models', async (req: Request, res: Response) => {
    const body = req.body as { provider?: string };
    if (body.provider === 'gemini') {
      syncLocalEnvFromFile();
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error:
            'Kein Gemini API-Schlüssel hinterlegt. Trage GEMINI_API_KEY in die .env-Datei (oder Server-Secrets) ein.',
        });
        return;
      }
      try {
        const models = await fetchLiveGeminiModels(apiKey);
        res.json({ models });
      } catch (err: unknown) {
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 502;
        const msg =
          err instanceof Error ? err.message : 'Gemini-Modelle konnten nicht geladen werden.';
        res.status(status).json({ error: msg });
      }
      return;
    }

    const provider = body.provider as ExternalCloudProvider | undefined;
    if (
      provider !== 'openai' &&
      provider !== 'anthropic' &&
      provider !== 'openrouter' &&
      provider !== 'mistral'
    ) {
      res.status(400).json({ error: 'Unbekannter Cloud-Anbieter.' });
      return;
    }

    const cfg = getExternalCloudConfig(provider);
    if (!cfg.apiKey) {
      res.status(503).json({
        error: `Kein API-Schlüssel für ${cfg.label} hinterlegt. Trage ${cfg.envVar} in die .env-Datei (oder Server-Secrets) ein.`,
      });
      return;
    }

    try {
      const headers: Record<string, string> = {};
      if (provider === 'anthropic') {
        headers['x-api-key'] = cfg.apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else {
        headers['Authorization'] = `Bearer ${cfg.apiKey}`;
      }
      if (provider === 'openrouter') {
        headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
        headers['X-Title'] = 'Matrixel';
      }

      const upstream = await fetch(cfg.modelsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(12000),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        res.status(upstream.status).json({
          error: formatExternalCloudError(cfg.label, cfg.envVar, upstream.status, errText),
        });
        return;
      }

      const json = (await upstream.json()) as {
        data?: Array<{
          id: string;
          display_name?: string;
          name?: string;
          context_length?: number;
          description?: string;
        }>;
      };

      let list = Array.isArray(json.data) ? json.data : [];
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

      const models = list
        .map((m: any) => {
          const idLow = String(m.id || '').toLowerCase();
          const tags: string[] = [];
          const outMods: string[] = Array.isArray(m.architecture?.output_modalities) ? m.architecture.output_modalities : [];
          const modalityStr = String(m.architecture?.modality || '').toLowerCase();
          const supParams: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
          const pPrompt = m.pricing?.prompt !== undefined ? parseFloat(String(m.pricing.prompt)) : NaN;
          const pComp = m.pricing?.completion !== undefined ? parseFloat(String(m.pricing.completion)) : NaN;

          if (idLow.endsWith(':free') || (!Number.isNaN(pPrompt) && pPrompt === 0 && !Number.isNaN(pComp) && pComp === 0)) tags.push('free');
          if (outMods.includes('image') || modalityStr.includes('->image') || /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image/.test(idLow)) tags.push('image');
          if (supParams.includes('reasoning') || supParams.includes('include_reasoning') || /coder|deepseek-r1|deepseek-pro|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)) tags.push('pro');
          if (tags.includes('free') || (!Number.isNaN(pPrompt) && pPrompt > 0 && pPrompt <= 0.00000045) || /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)) tags.push('budget');

          let priceHint: string | undefined;
          if (!Number.isNaN(pPrompt) && !Number.isNaN(pComp) && (pPrompt > 0 || pComp > 0)) {
            priceHint = `${(pPrompt * 1_000_000).toFixed(2)}/${(pComp * 1_000_000).toFixed(2)} pro 1M`;
          }
          return {
            id: m.id,
            name: m.display_name || m.name || m.id,
            contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
            tags,
            priceHint,
          };
        })
        .sort((a, b) => a.id.replace(/^~+/, '').localeCompare(b.id.replace(/^~+/, '')));

      res.json({ models });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : `Modelle von ${cfg.label} konnten nicht geladen werden.`;
      res.status(502).json({ error: msg });
    }
  });

  // Server-side streaming proxy for OpenAI, Anthropic, OpenRouter & Mistral
  app.post('/api/cloud/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      provider?: string;
      model?: string;
      messages?: ChatMessageInput[];
      systemInstruction?: string;
      temperature?: number;
      thinkingLevel?: RequestedThinkingDepth;
      maxOutputTokens?: number;
      tools?: Array<Record<string, unknown>>;
    };

    const provider = body.provider as ExternalCloudProvider | undefined;
    if (
      provider !== 'openai' &&
      provider !== 'anthropic' &&
      provider !== 'openrouter' &&
      provider !== 'mistral'
    ) {
      res.status(400).json({ error: 'Unbekannter Cloud-Anbieter.' });
      return;
    }

    const cfg = getExternalCloudConfig(provider);
    if (!cfg.apiKey) {
      res.status(503).json({
        error: `Kein API-Schlüssel für ${cfg.label} konfiguriert. Lege ${cfg.envVar} in der .env-Datei (oder Server-Secrets) fest.`,
      });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
    if (!requestedModel || requestedModel.length > 120) {
      res.status(400).json({ error: 'Kein gültiges Modell angegeben.' });
      return;
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'Keine Nachrichten übergeben.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeSse = (payload: Record<string, unknown>) => {
      if (!abortController.signal.aborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const rawTemp =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.max(0, Math.min(1.5, body.temperature))
        : 0.7;
    const requestedDepth: RequestedThinkingDepth = body.thinkingLevel ?? 'MEDIUM';
    const systemPrompt = typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';

    try {
      writeSse({
        step: {
          id: 'cloud-connect',
          label: `Verbinde mit ${cfg.label} (${requestedModel})`,
          status: 'active',
        },
        status: `Verbinde mit ${cfg.label}…`,
      });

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

          // Anthropic requires strictly alternating user/assistant turns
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
          requestedDepth === 'MEDIUM' || requestedDepth === 'HIGH' || requestedDepth === 'XHIGH';
        const budgetTokens =
          requestedDepth === 'XHIGH' ? 12000 : requestedDepth === 'HIGH' ? 8192 : 3072;

        const payload: Record<string, unknown> = {
          model: requestedModel,
          max_tokens: useExtendedThinking ? Math.max(8192, budgetTokens + 4096) : 8192,
          stream: true,
          messages: anthropicMessages,
          ...(systemPrompt ? { system: systemPrompt } : {}),
          ...(useExtendedThinking
            ? { thinking: { type: 'enabled', budget_tokens: budgetTokens } }
            : { temperature: Math.min(1, rawTemp) }),
        };

        const upstream = await fetch(cfg.chatUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': cfg.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(payload),
          signal: abortController.signal,
        });

        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => '');
          writeSse({
            error: formatExternalCloudError(cfg.label, cfg.envVar, upstream.status, errText),
          });
          res.end();
          return;
        }

        writeSse({
          step: {
            id: 'cloud-connect',
            label: `Verbunden mit ${cfg.label} (${requestedModel})`,
            status: 'done',
          },
          status: 'Antwort wird generiert…',
        });

        const reader = upstream.body?.getReader();
        if (!reader) {
          writeSse({ error: `Kein Stream von ${cfg.label} erhalten.` });
          res.end();
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let inputTokens = 0;
        let outputTokens = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const ev = JSON.parse(jsonStr) as {
                type?: string;
                message?: { usage?: { input_tokens?: number; output_tokens?: number } };
                usage?: { output_tokens?: number };
                delta?: { type?: string; text?: string; thinking?: string };
                error?: { message?: string };
              };

              if (ev.type === 'error' && ev.error?.message) {
                writeSse({ error: ev.error.message });
                res.end();
                return;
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
                  writeSse({ thought: ev.delta.thinking });
                } else if (ev.delta.type === 'text_delta' && ev.delta.text) {
                  writeSse({ text: ev.delta.text });
                }
              }
            } catch {
              // Ignore malformed SSE fragment
            }
          }
        }

        if (inputTokens > 0 || outputTokens > 0) {
          writeSse({
            usage: {
              inputTokens: inputTokens || undefined,
              outputTokens: outputTokens || undefined,
              totalTokens: inputTokens + outputTokens || undefined,
            },
          });
        }
        writeSse({ done: true });
        res.end();
        return;
      }

      // OpenAI, OpenRouter & Mistral share OpenAI Chat Completions streaming format
      const openAiMessages: Array<Record<string, unknown>> = [];
      if (systemPrompt) {
        openAiMessages.push({ role: 'system', content: systemPrompt });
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
        writeSse({ error: 'Keine gültigen Nachrichten zum Senden vorhanden.' });
        res.end();
        return;
      }

      const lowerModel = requestedModel.toLowerCase();
      const isOpenAiReasoningOnly =
        provider === 'openai' &&
        (/^o[1-9]\b/.test(lowerModel) ||
          lowerModel.startsWith('o1-') ||
          lowerModel.startsWith('o3') ||
          lowerModel.startsWith('o4') ||
          lowerModel.startsWith('gpt-5'));
      const isOpenRouterImageModel =
        provider === 'openrouter' &&
        /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|nano-banana|seedream/i.test(
          lowerModel
        );
      const isOpenRouterReasoning =
        provider === 'openrouter' &&
        !isOpenRouterImageModel &&
        /carbon|neon|argon|pro|thinking|r1|qwq|o1|o3|o4|gpt-5/i.test(lowerModel);
      const openRouterMaxTokens =
        typeof body.maxOutputTokens === 'number' &&
        Number.isFinite(body.maxOutputTokens) &&
        body.maxOutputTokens >= 1024
          ? Math.round(body.maxOutputTokens)
          : undefined;

      const hasTools = Array.isArray(body.tools) && body.tools.length > 0 && !isOpenRouterImageModel;
      const requestBody: Record<string, unknown> = {
        model: requestedModel,
        messages: openAiMessages,
        stream: true,
        ...(provider !== 'mistral' ? { stream_options: { include_usage: true } } : {}),
        ...(hasTools ? { tools: body.tools, tool_choice: 'auto' } : {}),
        ...(isOpenAiReasoningOnly
          ? {
              reasoning_effort:
                requestedDepth === 'MINIMAL' || requestedDepth === 'LOW'
                  ? 'low'
                  : requestedDepth === 'MEDIUM'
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
                        requestedDepth === 'MINIMAL' || requestedDepth === 'LOW'
                          ? 'low'
                          : requestedDepth === 'MEDIUM'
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
        Authorization: `Bearer ${cfg.apiKey}`,
      };
      if (provider === 'openrouter') {
        headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
        headers['X-Title'] = 'Matrixel';
      }

      const upstream = await fetch(cfg.chatUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: abortController.signal,
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        writeSse({
          error: formatExternalCloudError(cfg.label, cfg.envVar, upstream.status, errText),
          httpStatus: upstream.status,
        });
        res.end();
        return;
      }

      writeSse({
        step: {
          id: 'cloud-connect',
          label: `Verbunden mit ${cfg.label} (${requestedModel})`,
          status: 'done',
        },
        status: 'Antwort wird generiert…',
      });

      const extractContentText = (raw: unknown): string => {
        if (typeof raw === 'string') return raw;
        if (Array.isArray(raw)) {
          return raw
            .map((part) => {
              if (typeof part === 'string') return part;
              if (part && typeof part === 'object' && 'text' in part && typeof (part as { text?: unknown }).text === 'string') {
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

      const extractChunkError = (parsed: Record<string, unknown>): string | null => {
        const topErr = parsed.error;
        if (typeof topErr === 'string' && topErr.trim()) return topErr.trim();
        if (topErr && typeof topErr === 'object') {
          const rec = topErr as { message?: unknown; metadata?: { raw?: unknown } };
          if (typeof rec.message === 'string' && rec.message.trim()) {
            const rawMeta =
              rec.metadata && typeof rec.metadata.raw === 'string' && rec.metadata.raw.trim()
                ? ` (${rec.metadata.raw.trim().slice(0, 180)})`
                : '';
            return `${rec.message.trim()}${rawMeta}`;
          }
        }
        const firstChoice = Array.isArray(parsed.choices) ? (parsed.choices[0] as Record<string, unknown> | undefined) : undefined;
        if (firstChoice && firstChoice.error && typeof firstChoice.error === 'object') {
          const cErr = firstChoice.error as { message?: unknown };
          if (typeof cErr.message === 'string' && cErr.message.trim()) {
            return cErr.message.trim();
          }
        }
        return null;
      };

      let usageStats:
        | { inputTokens?: number; outputTokens?: number; totalTokens?: number }
        | undefined;
      let emittedTextOrThought = false;
      let lastFinishReason = '';
      const toolCallsMap = new Map<
        number,
        { id: string; type: 'function'; function: { name: string; arguments: string } }
      >();
      const seenAttachmentKeys = new Set<string>();
      let emittedAttachmentSeq = 0;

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
        emittedAttachmentSeq += 1;
        const ext = extensionForMimeType(mimeType);
        const fallbackPrefix = mimeType.startsWith('image/') ? 'matrixel-bild' : 'matrixel-datei';
        const name =
          preferredName && preferredName.trim()
            ? preferredName.trim()
            : `${fallbackPrefix}-${emittedAttachmentSeq}${ext}`;
        const id = `att-${Date.now()}-${emittedAttachmentSeq}-${Math.random().toString(36).slice(2, 6)}`;
        emittedTextOrThought = true;
        writeSse({ image: { id, name, mimeType, dataBase64 } });
      };

      const tryEmitDataUrl = (rawUrl: unknown, preferredName?: string) => {
        if (typeof rawUrl !== 'string') return;
        const match = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i.exec(rawUrl.trim());
        if (!match) return;
        emitDecodedAttachment(match[1], match[2], preferredName);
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

      const processParsedObject = (parsed: Record<string, unknown>): boolean => {
        const chunkErr = extractChunkError(parsed);
        if (chunkErr) {
          writeSse({ error: `${cfg.label}: ${chunkErr}` });
          res.end();
          return false;
        }
        if (parsed.usage && typeof parsed.usage === 'object') {
          const u = parsed.usage as {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
          };
          usageStats = {
            inputTokens: u.prompt_tokens,
            outputTokens: u.completion_tokens,
            totalTokens: u.total_tokens,
          };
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
          emittedTextOrThought = true;
          writeSse({ thought: thoughtChunk });
        }
        const textChunk = extractContentText(deltaOrMsg?.content);
        if (textChunk) {
          emittedTextOrThought = true;
          writeSse({ text: textChunk });
        }
        return true;
      };

      const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (upstreamType.includes('application/json') && !upstreamType.includes('text/event-stream')) {
        const jsonBody = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
        if (!jsonBody) {
          writeSse({ error: `${cfg.label} hat eine ungültige JSON-Antwort geliefert.` });
          res.end();
          return;
        }
        if (!processParsedObject(jsonBody)) return;
      } else {
        const reader = upstream.body?.getReader();
        if (!reader) {
          writeSse({ error: `Kein Stream von ${cfg.label} erhalten.` });
          res.end();
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';

        const handleSseLine = (rawLine: string): boolean => {
          const trimmed = rawLine.trim();
          if (!trimmed) return true;
          let payloadStr = '';
          if (trimmed.startsWith('data:')) {
            payloadStr = trimmed.slice(5).trim();
          } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            // Some providers return a raw JSON error object on HTTP 200 without SSE prefix
            payloadStr = trimmed;
          } else {
            return true;
          }
          if (!payloadStr || payloadStr === '[DONE]') return true;
          try {
            const parsed = JSON.parse(payloadStr) as Record<string, unknown>;
            return processParsedObject(parsed);
          } catch {
            return true;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!handleSseLine(line)) return;
          }
        }

        if (buffer.trim()) {
          if (!handleSseLine(buffer)) return;
        }
      }

      const collectedToolCalls = Array.from(toolCallsMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, tc]) => tc)
        .filter((tc) => Boolean(tc.function.name));

      if (collectedToolCalls.length > 0) {
        if (usageStats) {
          writeSse({ usage: usageStats });
        }
        writeSse({ toolCalls: collectedToolCalls });
        writeSse({ done: true });
        res.end();
        return;
      }

      if (!emittedTextOrThought) {
        console.warn(
          `[cloud-chat] Empty response from ${cfg.label} (${requestedModel}), status=${upstream.status}, finish_reason=${lastFinishReason || 'none'}`
        );
        const reasonHint =
          lastFinishReason === 'content_filter'
            ? 'Die Antwort wurde vom Sicherheitsfilter des Modells blockiert (content_filter).'
            : lastFinishReason === 'length'
            ? 'Das Ausgabelimit wurde bereits vor dem ersten sichtbaren Text erreicht (length).'
            : lastFinishReason === 'error'
            ? 'Der Anbieter hat den Stream mit einem internen Fehler beendet (finish_reason: error).'
            : lastFinishReason
            ? `Antwortende ohne Text (Grund: ${lastFinishReason}).`
            : 'Der Anbieter hat den Stream ohne Text beendet (häufig bei überlasteten/kostenlosen Modellen oder nicht unterstütztem Dateiformat).';
        writeSse({
          error: `${cfg.label} (${requestedModel}) hat keine Antwort geliefert. ${reasonHint}`,
        });
        res.end();
        return;
      }

      if (usageStats) {
        writeSse({ usage: usageStats });
      }
      writeSse({ done: true });
      res.end();
    } catch (err: unknown) {
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const message =
        err instanceof Error ? err.message : `Verbindung zu ${cfg.label} fehlgeschlagen.`;
      if (!res.writableEnded) {
        writeSse({ error: message });
        res.end();
      }
    }
  });

  // Extract text from PDF documents for local models (Ollama / LM Studio / llama.cpp)
  app.post('/api/pdf/extract', async (req: Request, res: Response) => {
    try {
      const body = req.body as { dataBase64?: string };
      if (!body.dataBase64) {
        res.status(400).json({ error: 'Keine PDF-Daten übergeben.' });
        return;
      }
      const buffer = Buffer.from(body.dataBase64, 'base64');
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      const text = result.text ?? '';
      res.json({
        text: text.slice(0, 80000),
        totalPages: result.totalPages,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'PDF-Text konnte nicht extrahiert werden.';
      res.status(422).json({ error: message });
    }
  });

  // Server-side streaming Gemini API route
  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Kein Gemini API-Schlüssel konfiguriert. Lege GEMINI_API_KEY in der .env-Datei fest (oder in den Secrets) – oder nutze ein lokales Sprachmodell (Ollama / LM Studio).',
      });
      return;
    }

    const body = req.body as {
      model?: string;
      messages?: ChatMessageInput[];
      archivedMessages?: ArchivedMessageInput[];
      systemInstruction?: string;
      thinkingLevel?: RequestedThinkingDepth;
      forceImage?: boolean;
      webSearchEnabled?: boolean;
      allowArchiveAccess?: boolean;
    };
    const webSearchEnabled = body.webSearchEnabled !== false;
    const allowArchiveAccess = body.allowArchiveAccess !== false;
    const archivedMessages =
      allowArchiveAccess && Array.isArray(body.archivedMessages)
        ? body.archivedMessages
        : [];

    const requestedModel =
      (body.model && ALLOWED_GEMINI_MODELS.has(body.model)
        ? body.model
        : sanitizeGeminiModelId(body.model)) ?? 'gemini-4-hydrogen';

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'Keine Nachrichten übergeben.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeSse = (payload: Record<string, unknown>) => {
      if (!abortController.signal.aborted && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const sendStatus = (status: string) => {
      writeSse({ status });
    };

    try {
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => {
          const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
          if (m.attachments && m.attachments.length > 0) {
            for (const att of m.attachments) {
              if (
                (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') &&
                att.data
              ) {
                parts.push({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.data,
                  },
                });
              }
            }
          }
          if (m.content) {
            parts.push({ text: m.content });
          } else if (parts.length > 0) {
            parts.push({ text: 'Analysiere diesen Anhang.' });
          }
          return {
            role: m.role === 'assistant' ? 'model' : 'user',
            parts,
          };
        });

      const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
      const currentAttachments = lastUserMessage?.attachments ?? [];
      const currentPdfNames = currentAttachments
        .filter((a) => a.mimeType === 'application/pdf')
        .map((a) => a.name || 'Dokument.pdf');
      const currentImageAttachments = currentAttachments.filter(
        (a) => a.mimeType.startsWith('image/') && Boolean(a.data)
      );
      const currentImageCount = currentImageAttachments.length;
      const hasCurrentPdf = currentPdfNames.length > 0;
      const hasCurrentImages = currentImageCount > 0;

      const sendStep = (
        id: string,
        label: string,
        status: 'active' | 'done' | 'error',
        detail?: string
      ) => {
        writeSse({ step: { id, label, status, detail } });
      };

      let latestUsage: {
        inputTokens?: number;
        outputTokens?: number;
        thinkingTokens?: number;
        totalTokens?: number;
      } | undefined;

      const generateImageWithGemini = async (
        promptText: string,
        aspectRatioRaw: string | undefined,
        signal: AbortSignal,
        imageModelId = 'gemini-3.1-flash-lite-image'
      ) => {
        const aspectRatio =
          aspectRatioRaw && ALLOWED_ASPECT_RATIOS.has(aspectRatioRaw)
            ? aspectRatioRaw
            : '1:1';
        const imgParts: Part[] = [];
        for (const imgAtt of currentImageAttachments) {
          imgParts.push({
            inlineData: {
              mimeType: imgAtt.mimeType,
              data: imgAtt.data,
            },
          });
        }
        imgParts.push({ text: promptText });

        const imgRes = await ai.models.generateContent({
          model: imageModelId,
          contents: { parts: imgParts },
          config: {
            abortSignal: signal,
            imageConfig: { aspectRatio },
          },
        });

        const generatedImages: Array<{
          id: string;
          name: string;
          mimeType: string;
          dataBase64: string;
        }> = [];
        const extraTexts: string[] = [];

        const resParts = imgRes.candidates?.[0]?.content?.parts ?? [];
        resParts.forEach((p, idx) => {
          if (p.inlineData?.data) {
            const mime = p.inlineData.mimeType ?? 'image/png';
            const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
            generatedImages.push({
              id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              name: `matrixel-bild-${idx + 1}.${ext}`,
              mimeType: mime,
              dataBase64: p.inlineData.data,
            });
          } else if (p.text) {
            extraTexts.push(p.text);
          }
        });

        if (imgRes.usageMetadata) {
          latestUsage = {
            inputTokens:
              (latestUsage?.inputTokens ?? 0) + (imgRes.usageMetadata.promptTokenCount ?? 0),
            outputTokens:
              (latestUsage?.outputTokens ?? 0) + (imgRes.usageMetadata.candidatesTokenCount ?? 0),
            thinkingTokens: latestUsage?.thinkingTokens,
            totalTokens:
              (latestUsage?.totalTokens ?? 0) + (imgRes.usageMetadata.totalTokenCount ?? 0),
          };
        }

        return {
          images: generatedImages,
          text: extraTexts.join('\n').trim(),
        };
      };

      // Direct image generation mode triggered via composer button or selected image model
      if (body.forceImage || DIRECT_IMAGE_MODELS.has(requestedModel)) {
        const targetImageModel = DIRECT_IMAGE_MODELS.has(requestedModel)
          ? requestedModel
          : 'gemini-3.1-flash-lite-image';
        const promptText =
          lastUserMessage?.content?.trim() || 'Erstelle ein ansprechendes Bild.';
        writeSse({ model: targetImageModel });
        sendStatus(`Bild wird mit ${targetImageModel} generiert…`);
        sendStep('image-gen', `Bild wird mit ${targetImageModel} generiert`, 'active');

        const { images, text } = await generateImageWithGemini(
          promptText,
          '1:1',
          abortController.signal,
          targetImageModel
        );

        if (images.length === 0) {
          throw new Error(
            text || 'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
          );
        }

        for (const img of images) {
          writeSse({ image: img });
        }
        sendStep('image-gen', 'Bild erfolgreich generiert', 'done');
        if (text) {
          writeSse({ text });
        }
        if (!abortController.signal.aborted && !res.writableEnded) {
          writeSse({ done: true, usage: latestUsage });
          res.end();
        }
        return;
      }

      const connectLabel = hasCurrentPdf
        ? `PDF „${currentPdfNames[0]}“ an ${requestedModel} übermitteln`
        : hasCurrentImages
        ? `${currentImageCount} Bild${currentImageCount > 1 ? 'er' : ''} an ${requestedModel} übermitteln`
        : `Anfrage an ${requestedModel} senden`;

      sendStatus(`${connectLabel}…`);
      sendStep('connect', connectLabel, 'active');

      const startWaitMs = Date.now();
      let receivedFirstChunk = false;
      let currentPhase: 'waiting' | 'thinking' | 'answering' = 'waiting';
      let analyzeStepId = 'analyze';
      const analyzeLabel = hasCurrentPdf
        ? 'PDF-Dokument wird eingelesen und analysiert'
        : hasCurrentImages
        ? 'Bildinhalt wird analysiert'
        : 'Modell verarbeitet Anfrage';

      const waitTicker = setInterval(() => {
        if (receivedFirstChunk || abortController.signal.aborted || res.writableEnded) {
          clearInterval(waitTicker);
          return;
        }
        const elapsedSec = ((Date.now() - startWaitMs) / 1000).toFixed(0);
        if (currentPhase === 'waiting') {
          sendStatus(`${analyzeLabel}… (${elapsedSec} s)`);
          sendStep('connect', connectLabel, 'done');
          sendStep(analyzeStepId, analyzeLabel, 'active', `${elapsedSec} s`);
        }
      }, 2000);

      let overallStreamedAnyContent = false;
      let groundingUsedForRequest = false;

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
        const rawFilename =
          typeof args?.filename === 'string' ? args.filename.trim() : '';
        const rawQuery = typeof args?.query === 'string' ? args.query.trim() : '';

        let selected: ArchivedMessageInput[] = [];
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
          const hi =
            rawTo !== undefined && rawTo >= lo
              ? Math.min(rawTo, lo + 79)
              : lo + 19;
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
          const availableFiles = archivedMessages.flatMap((m) =>
            (m.attachments ?? []).map(
              (a) => `Msg ${m.msgIndex ?? '?'}: ${a.name || 'Datei'} (${a.mimeType})`
            )
          );
          return {
            found: false,
            reasonLabel: 'Verlauf-Übersicht',
            transcript:
              availableRanges.length > 0
                ? `Kein direkter Treffer. Verfügbare Originalnachrichten: Msg ${Math.min(...availableRanges)}–${Math.max(...availableRanges)}.${
                    availableFiles.length > 0
                      ? ` Verfügbare Dateien: ${availableFiles.join(', ')}.`
                      : ''
                  }`
                : 'Keine älteren Originalnachrichten vorhanden.',
            inlineParts: [] as Part[],
            recalledRange: undefined,
          };
        }

        const missingBinaryNotes: string[] = [];
        const inlineParts: Part[] = [];
        let attachedBinaryCount = 0;

        const transcriptLines = selected.map((m) => {
          const attDesc: string[] = [];
          for (const att of m.attachments ?? []) {
            attDesc.push(`${att.name || 'Anhang'} (${att.mimeType})`);
            if (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') {
              if (att.data && attachedBinaryCount < 4) {
                attachedBinaryCount += 1;
                inlineParts.push({
                  text: `Nachgeladener Original-Anhang aus Msg ${m.msgIndex ?? '?'}: ${att.name || 'Datei'} (${att.mimeType})`,
                });
                inlineParts.push({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.data,
                  },
                });
              } else if (!att.data) {
                missingBinaryNotes.push(
                  `${att.name || 'Anhang'} (Msg ${m.msgIndex ?? '?'}) ist lokal nur noch ohne Binärdaten gespeichert.`
                );
              }
            }
          }
          const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
          const attHeader = attDesc.length > 0 ? ` · Anhänge: ${attDesc.join(', ')}` : '';
          return `[Msg ${m.msgIndex ?? '?'} · ${speaker}${attHeader}]:\n${m.content || '(kein Text)'}`;
        });

        if (missingBinaryNotes.length > 0) {
          transcriptLines.push(`[Hinweis]: ${missingBinaryNotes.join(' ')}`);
        }

        const indices = selected
          .map((m) => m.msgIndex)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
        const fromIdx = indices.length > 0 ? Math.min(...indices) : 1;
        const toIdx = indices.length > 0 ? Math.max(...indices) : fromIdx;
        const finalReason =
          reasonLabel || `Msg ${selected[0]?.msgIndex ?? '?'}–${selected[selected.length - 1]?.msgIndex ?? '?'}`;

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

      const runModelStream = async (targetModel: string, firstChunkTimeoutMs?: number) => {
        const attemptController = new AbortController();
        const onClientAbort = () => attemptController.abort('CLIENT_ABORT');
        abortController.signal.addEventListener('abort', onClientAbort, { once: true });

        let timedOutWaitingForFirstChunk = false;
        let emittedAnyTextInAttempt = false;

        const firstChunkTimer = firstChunkTimeoutMs
          ? setTimeout(() => {
              if (!emittedAnyTextInAttempt && !abortController.signal.aborted) {
                timedOutWaitingForFirstChunk = true;
                attemptController.abort('FIRST_CHUNK_TIMEOUT');
              }
            }, firstChunkTimeoutMs)
          : undefined;

        const imageToolHint =
          'Bildanzeige: Du hast Zugriff auf das Funktions-Tool `generate_image`, mit dem du Bilder erzeugen oder hochgeladene Bilder bearbeiten kannst. Wenn der Nutzer ein Bild, Foto, Artwork, Logo oder eine Illustration sehen oder bearbeiten möchte, rufe ausschließlich die Function-Calling-Schnittstelle `generate_image` auf. Gib niemals rohe JSON-Objekte, Parameter-Blöcke oder erfundene Bild-URLs (z. B. von unsplash.com) als Text aus. Für technische Diagramme oder Schemata kannst du wahlweise einen ```svg```-Codeblock ausgeben.';

        const recallToolHint =
          archivedMessages.length > 0
            ? 'Originalverlauf & Dateien: Über `recall_chat_history` kannst du komprimierte Chat-Abschnitte [Msg X-Y] sowie dort hochgeladene Dateien, PDFs und Bilder im Original nachladen, wenn dir Details fehlen oder der Nutzer danach fragt.'
            : '';

        const hints: string[] = [];
        if (webSearchEnabled) {
          hints.push(
            'Web-Recherche & Links: Du hast JETZT Zugriff auf echte Google-Suche (`googleSearch`) und URL-Kontext (`urlContext`), auch wenn frühere Nachrichten im Chatverlauf etwas anderes behauptet haben. Wenn nach aktuellen Preisen, Hardware, Fakten oder einem Link gefragt wird, rufe diese Tools aktiv auf und behaupte niemals, du seiest isoliert oder hättest keinen Zugriff. Falls eine Quelle nicht abrufbar ist, sage das offen.'
          );
        }
        hints.push(imageToolHint);
        if (recallToolHint) {
          hints.push(recallToolHint);
        }
        const capabilityHint = `Hinweise zu deinen Tools in Matrixel: ${hints
          .map((h, i) => `${i + 1}) ${h}`)
          .join(' ')}`;

        const baseInstruction = body.systemInstruction?.trim() || '';
        const defaultSystemInstruction = baseInstruction
          ? `${baseInstruction}\n\n${capabilityHint}`
          : capabilityHint;

        const thinkingConfig = buildChatThinkingConfig(
          targetModel,
          body.thinkingLevel ?? 'MEDIUM'
        );

        const buildRoundConfig = (opts?: {
          disableImage?: boolean;
          disableTools?: boolean;
          overrideInstruction?: string;
        }) => {
          const fnDecls: FunctionDeclaration[] = [];
          if (!opts?.disableTools) {
            if (!opts?.disableImage) {
              fnDecls.push(generateImageDeclaration);
            }
            if (archivedMessages.length > 0) {
              fnDecls.push(recallChatHistoryDeclaration);
            }
          }

          const roundTools: Array<
            | { googleSearch: Record<string, never> }
            | { urlContext: Record<string, never> }
            | { functionDeclarations: FunctionDeclaration[] }
          > = [];
          if (!opts?.disableTools && webSearchEnabled && !opts?.overrideInstruction) {
            roundTools.push({ googleSearch: {} }, { urlContext: {} });
          }
          if (fnDecls.length > 0) {
            roundTools.push({ functionDeclarations: fnDecls });
          }

          const roundConfig: {
            systemInstruction?: string;
            thinkingConfig?: {
              thinkingLevel?: ThinkingLevel;
              thinkingBudget?: number;
              includeThoughts?: boolean;
            };
            tools?: typeof roundTools;
            toolConfig?: { includeServerSideToolInvocations?: boolean };
            abortSignal: AbortSignal;
          } = {
            abortSignal: attemptController.signal,
            systemInstruction: opts?.overrideInstruction ?? defaultSystemInstruction,
            ...(roundTools.length > 0
              ? {
                  tools: roundTools,
                  toolConfig: { includeServerSideToolInvocations: true },
                }
              : {}),
            ...(thinkingConfig ? { thinkingConfig } : {}),
          };
          return roundConfig;
        };

        try {
          type RoundContent = { role: 'user' | 'model'; parts: Part[] };
          const turnContents: RoundContent[] = contents.map((c) => ({
            role: c.role === 'model' ? 'model' : 'user',
            parts: c.parts as Part[],
          }));

          const lastUserPromptText = lastUserMessage?.content ?? '';
          const groundingSources = new Map<string, string>();
          let emittedGroundingStep = false;
          let disableImageNextRound = false;
          let disableToolsNextRound = false;
          let followUpInstructionOverride: string | undefined;
          let completedRoundsUsage = latestUsage;
          let forceLowThinkingNextRound = false;
          let activeRoundModel = targetModel;
          let recoveryTriggered = false;

          for (let round = 0; round < 4; round++) {
            if (abortController.signal.aborted || attemptController.signal.aborted) break;

            const roundConfig = buildRoundConfig({
              disableImage: disableImageNextRound,
              disableTools: disableToolsNextRound,
              overrideInstruction: followUpInstructionOverride,
            });
            if (forceLowThinkingNextRound) {
              roundConfig.thinkingConfig = buildZeroThinkingConfig(activeRoundModel) as typeof roundConfig.thinkingConfig;
            }
            let roundUsage: typeof latestUsage;

            const openStreamWithRetry = async () => {
              const delays = [600, 1400];
              for (let attempt = 0; attempt <= delays.length; attempt++) {
                try {
                  return await ai.models.generateContentStream({
                    model: activeRoundModel,
                    contents: turnContents,
                    config: roundConfig,
                  });
                } catch (err: unknown) {
                  const msg = err instanceof Error ? err.message : String(err);
                  const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
                  if (
                    !isTransient ||
                    attempt === delays.length ||
                    attemptController.signal.aborted ||
                    abortController.signal.aborted
                  ) {
                    throw err;
                  }
                  sendStatus(`Modell ausgelastet – neuer Versuch (${attempt + 1}/${delays.length})…`);
                  sendStep(
                    analyzeStepId,
                    'Modell ausgelastet – verbinde neu',
                    'active',
                    `Versuch ${attempt + 1}/${delays.length}`
                  );
                  await new Promise((r) => setTimeout(r, delays[attempt]));
                }
              }
              throw new Error('Stream konnte nicht geöffnet werden.');
            };

            const stream = await openStreamWithRetry();
            if (round === 0) {
              sendStep('connect', connectLabel, 'done');
              sendStep(analyzeStepId, analyzeLabel, 'active');
            }

            const rawModelParts: Part[] = [];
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
            let lastFinishReason = '';

            const emitAnswerText = (chunkText: string) => {
              if (!chunkText) return;
              overallStreamedAnyContent = true;
              roundTextEmitted += chunkText;
              if (currentPhase !== 'answering') {
                if (currentPhase === 'thinking') {
                  sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
                } else {
                  sendStep(analyzeStepId, analyzeLabel, 'done');
                }
                currentPhase = 'answering';
                sendStep('writing', 'Antwort wird formuliert', 'active');
                sendStatus('Antwort wird geschrieben…');
              }
              writeSse({ text: chunkText });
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
                    if (restAfterLang.length > 0 && !restAfterLang.startsWith('{') && !restAfterLang.startsWith('call:')) {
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

            for await (const chunk of stream) {
              if (abortController.signal.aborted || attemptController.signal.aborted) break;
              const chunkFinish = chunk.candidates?.[0]?.finishReason;
              if (chunkFinish) {
                lastFinishReason = String(chunkFinish);
              }

              if (chunk.usageMetadata) {
                roundUsage = {
                  inputTokens:
                    chunk.usageMetadata.promptTokenCount ?? roundUsage?.inputTokens ?? 0,
                  outputTokens:
                    chunk.usageMetadata.candidatesTokenCount ?? roundUsage?.outputTokens ?? 0,
                  thinkingTokens:
                    chunk.usageMetadata.thoughtsTokenCount ?? roundUsage?.thinkingTokens ?? 0,
                  totalTokens:
                    chunk.usageMetadata.totalTokenCount ?? roundUsage?.totalTokens ?? 0,
                };
                latestUsage = {
                  inputTokens:
                    (completedRoundsUsage?.inputTokens ?? 0) + (roundUsage.inputTokens ?? 0),
                  outputTokens:
                    (completedRoundsUsage?.outputTokens ?? 0) + (roundUsage.outputTokens ?? 0),
                  thinkingTokens:
                    (completedRoundsUsage?.thinkingTokens ?? 0) + (roundUsage.thinkingTokens ?? 0),
                  totalTokens:
                    (completedRoundsUsage?.totalTokens ?? 0) + (roundUsage.totalTokens ?? 0),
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
                  groundingUsedForRequest = true;
                }
                if (!emittedGroundingStep && groundingSources.size > 0) {
                  emittedGroundingStep = true;
                  sendStep(
                    'web-grounding',
                    'Websuche & Quellenprüfung genutzt',
                    'done',
                    `${groundingSources.size} Quelle${groundingSources.size > 1 ? 'n' : ''}`
                  );
                }
              }

              const parts = chunk.candidates?.[0]?.content?.parts ?? [];
              let emittedPart = false;
              for (const part of parts) {
                rawModelParts.push(part);
                if (part.functionCall) {
                  emittedPart = true;
                  if (!emittedAnyTextInAttempt) {
                    emittedAnyTextInAttempt = true;
                    if (firstChunkTimer) clearTimeout(firstChunkTimer);
                  }
                  if (!receivedFirstChunk) {
                    receivedFirstChunk = true;
                    clearInterval(waitTicker);
                  }
                  detectedFunctionCalls.push({
                    id: part.functionCall.id,
                    name: part.functionCall.name,
                    args: (part.functionCall.args as Record<string, unknown>) ?? {},
                  });
                  continue;
                }
                const p = part as { text?: string; thought?: boolean };
                if (!p.text) continue;
                emittedPart = true;
                if (!emittedAnyTextInAttempt) {
                  emittedAnyTextInAttempt = true;
                  if (firstChunkTimer) clearTimeout(firstChunkTimer);
                }
                if (!receivedFirstChunk) {
                  receivedFirstChunk = true;
                  clearInterval(waitTicker);
                }

                if (p.thought) {
                  overallStreamedAnyContent = true;
                  roundThoughtEmitted += p.text;
                  if (currentPhase !== 'thinking') {
                    currentPhase = 'thinking';
                    sendStep(analyzeStepId, analyzeLabel, 'done');
                    sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'active');
                    sendStatus('Modell denkt nach…');
                  }
                  writeSse({ thought: p.text });
                } else {
                  processBufferChunk(p.text);
                }
              }

              if (!emittedPart && chunk.text) {
                if (!emittedAnyTextInAttempt) {
                  emittedAnyTextInAttempt = true;
                  if (firstChunkTimer) clearTimeout(firstChunkTimer);
                }
                if (!receivedFirstChunk) {
                  receivedFirstChunk = true;
                  clearInterval(waitTicker);
                }
                processBufferChunk(chunk.text);
              }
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

            const recallCalls = detectedFunctionCalls.filter(
              (c) => c.name === 'recall_chat_history'
            );
            const imageCalls = detectedFunctionCalls.filter((c) => c.name === 'generate_image');
            const totalImageRequests = imageCalls.length + syntheticImageCalls.length;

            // Execute recall_chat_history and/or generate_image calls
            if (
              (recallCalls.length > 0 || totalImageRequests > 0) &&
              !abortController.signal.aborted
            ) {
              sendStep(analyzeStepId, analyzeLabel, 'done');
              if (currentPhase === 'thinking') {
                sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
              }

              const functionResponseParts: Part[] = [];
              const extraMultimodalParts: Part[] = [];
              let generatedInRound = 0;

              for (const call of recallCalls) {
                sendStep('memory-recall', 'Originalverlauf wird durchsucht…', 'active');
                sendStatus('Originalverlauf / Datei wird nachgeladen…');
                const recallRes = resolveArchivedRecall(call.args);
                if (recallRes.found && recallRes.recalledRange) {
                  writeSse({ recalledRange: recallRes.recalledRange });
                }
                sendStep(
                  'memory-recall',
                  `Originalverlauf nachgeladen (${recallRes.reasonLabel})`,
                  'done',
                  recallRes.inlineParts.length > 0
                    ? `${Math.floor(recallRes.inlineParts.length / 2)} Datei(en)`
                    : undefined
                );
                functionResponseParts.push({
                  functionResponse: {
                    id: call.id,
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

                sendStep(
                  'image-gen',
                  'Bild wird mit gemini-3.1-flash-lite-image generiert',
                  'active',
                  aspectArg
                );
                sendStatus('Bild wird generiert…');

                try {
                  const { images, text } = await generateImageWithGemini(
                    promptArg,
                    aspectArg,
                    attemptController.signal
                  );
                  for (const img of images) {
                    generatedInRound += 1;
                    overallStreamedAnyContent = true;
                    writeSse({ image: img });
                  }
                  sendStep(
                    'image-gen',
                    images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
                    images.length > 0 ? 'done' : 'error'
                  );
                  functionResponseParts.push({
                    functionResponse: {
                      id: call.id,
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
                  sendStep('image-gen', 'Bildgenerierung fehlgeschlagen', 'error');
                  functionResponseParts.push({
                    functionResponse: {
                      id: call.id,
                      name: 'generate_image',
                      response: { ok: false, error: errMsg },
                    },
                  });
                }
              }

              for (const synCall of syntheticImageCalls) {
                sendStep(
                  'image-gen',
                  'Bild wird mit gemini-3.1-flash-lite-image generiert',
                  'active',
                  synCall.aspectRatio
                );
                sendStatus('Bild wird generiert…');
                try {
                  const { images, text } = await generateImageWithGemini(
                    synCall.prompt,
                    synCall.aspectRatio,
                    attemptController.signal
                  );
                  for (const img of images) {
                    generatedInRound += 1;
                    overallStreamedAnyContent = true;
                    writeSse({ image: img });
                  }
                  sendStep(
                    'image-gen',
                    images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
                    images.length > 0 ? 'done' : 'error'
                  );
                  if (images.length === 0) {
                    throw new Error(
                      text ||
                        'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
                    );
                  }
                } catch (synErr: unknown) {
                  sendStep('image-gen', 'Bildgenerierung fehlgeschlagen', 'error');
                  throw new Error(
                    formatGeminiErrorMessage(synErr, {
                      hasCurrentPdf,
                      isImageRequest: true,
                      requestedModel: 'gemini-3.1-flash-lite-image',
                    })
                  );
                }
              }

              if (functionResponseParts.length > 0 && !abortController.signal.aborted) {
                if (generatedInRound > 0) {
                  disableImageNextRound = true;
                  followUpInstructionOverride = baseInstruction
                    ? `${baseInstruction}\n\nDas angeforderte Bild wurde bereits erfolgreich über \`generate_image\` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch. Gib KEIN JSON, KEINEN Codeblock, KEINE Bild-URLs und KEINEN Tool-/Action-Block aus.`
                    : 'Das angeforderte Bild wurde bereits erfolgreich über `generate_image` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch. Gib KEIN JSON, KEINEN Codeblock, KEINE Bild-URLs und KEINEN Tool-/Action-Block aus.';
                }
                currentPhase = 'waiting';
                sendStatus('Nachgeladene Informationen werden ausgewertet…');
                turnContents.push(
                  { role: 'model', parts: rawModelParts },
                  { role: 'user', parts: [...functionResponseParts, ...extraMultimodalParts] }
                );
                completedRoundsUsage = latestUsage;
                continue;
              }

              if (
                syntheticImageCalls.length > 0 &&
                generatedInRound > 0 &&
                !roundTextEmitted.trim() &&
                !abortController.signal.aborted
              ) {
                currentPhase = 'answering';
                overallStreamedAnyContent = true;
                writeSse({
                  text:
                    generatedInRound > 1
                      ? 'Hier sind die erstellten Bilder!'
                      : 'Hier ist das erstellte Bild!',
                });
              }
            }

            if (
              !roundTextEmitted.trim() &&
              recallCalls.length === 0 &&
              totalImageRequests === 0 &&
              !recoveryTriggered &&
              !abortController.signal.aborted &&
              !attemptController.signal.aborted
            ) {
              recoveryTriggered = true;
              console.warn(
                `[gemini-chat] model=${activeRoundModel} round=${round} ended without answer text (thoughtLen=${roundThoughtEmitted.length}, finishReason=${lastFinishReason || 'unknown'})`
              );
              if (roundThoughtEmitted.trim()) {
                sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
              }
              const nextRecoveryModel =
                activeRoundModel === 'gemini-4-hydrogen'
                  ? 'gemini-3.1-flash-lite'
                  : activeRoundModel;
              if (nextRecoveryModel !== activeRoundModel) {
                activeRoundModel = nextRecoveryModel;
                writeSse({ model: activeRoundModel });
                sendStep(
                  'fallback',
                  `Automatische Fertigstellung mit ${activeRoundModel}`,
                  'done'
                );
              }
              currentPhase = 'answering';
              sendStep('writing', 'Antwort wird formuliert', 'active');
              sendStatus('Antwort wird ausformuliert…');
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

          if (groundingSources.size > 0 && !abortController.signal.aborted) {
            const sourceLines = [...groundingSources.entries()]
              .slice(0, 6)
              .map(([uri, title]) => `- [${title}](${uri})`)
              .join('\n');
            writeSse({ text: `\n\n**Quellen:**\n${sourceLines}` });
          }
        } catch (err) {
          if (timedOutWaitingForFirstChunk) {
            throw new Error('HYDROGEN_FIRST_CHUNK_TIMEOUT');
          }
          throw err;
        } finally {
          if (firstChunkTimer) clearTimeout(firstChunkTimer);
          abortController.signal.removeEventListener('abort', onClientAbort);
        }
      };

      try {
        if (requestedModel === 'gemini-4-hydrogen') {
          try {
            await runModelStream('gemini-4-hydrogen', 16_000);
          } catch (primaryErr: unknown) {
            if (abortController.signal.aborted || overallStreamedAnyContent) throw primaryErr;
            const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
            const canFallback =
              msg === 'HYDROGEN_FIRST_CHUNK_TIMEOUT' ||
              msg.includes('429') ||
              msg.includes('503') ||
              msg.includes('UNAVAILABLE') ||
              msg.includes('RESOURCE_EXHAUSTED') ||
              msg.toLowerCase().includes('input stream') ||
              msg.toLowerCase().includes('terminated');

            if (!canFallback) {
              throw primaryErr;
            }

            currentPhase = 'waiting';
            sendStep(analyzeStepId, analyzeLabel, 'done', 'Zeitüberschreitung / Auslastung');
            analyzeStepId = 'analyze-fast';
            writeSse({
              model: 'gemini-3.1-flash-lite',
              status:
                'gemini-4-hydrogen reagiert verzögert – wechsle auf gemini-3.1-flash-lite…',
            });
            sendStep('fallback', 'Automatischer Wechsel auf gemini-3.1-flash-lite', 'done');
            sendStep(analyzeStepId, 'Anfrage mit gemini-3.1-flash-lite verarbeiten', 'active');
            await runModelStream('gemini-3.1-flash-lite');
          }
        } else {
          await runModelStream(requestedModel);
        }
      } finally {
        clearInterval(waitTicker);
      }

      if (!abortController.signal.aborted && !res.writableEnded) {
        if (overallStreamedAnyContent) {
          sendStep('writing', 'Antwort wird formuliert', 'done');
        }
        writeSse({
          done: true,
          usage: latestUsage,
          groundingUsed: groundingUsedForRequest,
        });
        res.end();
      }
    } catch (err: unknown) {
      const message = formatGeminiErrorMessage(err, {
        hasCurrentPdf: Boolean(
          messages.some((m) =>
            (m.attachments ?? []).some((a) => a.mimeType === 'application/pdf')
          )
        ),
        isImageRequest: Boolean(
          body.forceImage || DIRECT_IMAGE_MODELS.has(requestedModel)
        ),
        requestedModel,
      });
      if (!res.writableEnded) {
        writeSse({ error: message });
        res.end();
      }
    }
  });

  // Auto-Router: classifies ONLY the new user message + last assistant reply with zero thinking & maxOutputTokens: 10
  app.post('/api/gemini/route-thinking', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
      return;
    }

    const body = req.body as {
      userMessage?: string;
      lastAssistantMessage?: string;
      utilityModel?: string;
    };

    const userMessage = (body.userMessage || '').trim().slice(0, 2500);
    const lastAssistant = (body.lastAssistantMessage || '').trim().slice(0, 1200);
    if (!userMessage) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'none' });
      return;
    }

    const requestedUtil =
      body.utilityModel && ALLOWED_UTILITY_MODELS.has(body.utilityModel)
        ? body.utilityModel
        : 'gemini-3.1-flash-lite';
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
      lastAssistant ? `Letzte KI-Antwort (Auszug): ${lastAssistant}` : '',
      `Neue Nutzer-Nachricht: ${userMessage}`,
    ]
      .filter(Boolean)
      .join('\n');

    for (const modelId of candidates) {
      try {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: routerPrompt,
          config: {
            maxOutputTokens: 10,
            thinkingConfig: buildZeroThinkingConfig(modelId),
          },
        });
        const raw = (response.text ?? '').trim().toUpperCase();
        if (raw.includes('HIGH')) {
          res.json({ tier: 'high', rawLabel: 'HIGH', modelUsed: modelId });
          return;
        }
        if (raw.includes('MEDIUM')) {
          res.json({ tier: 'medium', rawLabel: 'MEDIUM', modelUsed: modelId });
          return;
        }
        res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: modelId });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('404') || msg.includes('NOT_FOUND')) {
          continue;
        }
        break;
      }
    }

    res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
  });

  // Hierarchical Memory Chunk Compressor (uses fast cheap model with disabled thinking)

  async function runUniversalUtilityCall(opts: {
    utilityModel?: string;
    fallbackActiveModel?: string;
    prompt: string;
    jsonMode?: boolean;
  }): Promise<{ text: string; modelUsed: string }> {
    let target = (opts.utilityModel || '').trim();
    if (!target || target === 'auto') {
      target = (opts.fallbackActiveModel || '').trim() ||
        (hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY) ? 'openrouter:google/gemini-2.5-flash-lite' : 'gemini-3.1-flash-lite');
    }

    // 1. OpenRouter (openrouter:...)
    if (target.startsWith('openrouter:')) {
      const orKey = hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY) ? process.env.OPENROUTER_API_KEY!.trim() : '';
      if (!orKey) throw new Error('Kein OpenRouter API-Schlüssel konfiguriert.');
      const orModel = target.slice('openrouter:'.length);
      const orPrompt = opts.jsonMode
        ? opts.prompt + '\n\nWICHTIG: Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt {"summaryText": "...", "updatedStyleAndFacts": "..."} ohne Markdown-Codeblöcke! WICHTIG: Halte summaryText NICHT zu knapp — schreibe lieber ein paar klare Sätze mehr inkl. sichtbarer UI-Details (Buttons, Schildchen, Hinweise), Entscheidungen, Dateinamen und Begründungen!'
        : opts.prompt;
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${orKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'http://localhost:3000',
          'X-Title': 'Matrixel Assistant',
        },
        body: JSON.stringify({
          model: orModel,
          temperature: 0.2,
          messages: [{ role: 'user', content: orPrompt }],
        }),
      });
      const j = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) {
        throw new Error(j?.error?.message || `OpenRouter Fehler (${r.status})`);
      }
      const rawContent = String(j?.choices?.[0]?.message?.content || '').trim();
      return { text: rawContent, modelUsed: target };
    }

    // 2. Lokal Ollama (ollama::...) oder LM Studio (lmstudio::...)
    if (target.startsWith('ollama::') || target.startsWith('lmstudio::')) {
      const isOll = target.startsWith('ollama::');
      const localModel = target.split('::').slice(1).join('::');
      const localPrompt = opts.jsonMode
        ? opts.prompt + '\n\nAntworte NUR als reines JSON-Objekt mit den Feldern "summaryText" und "updatedStyleAndFacts".'
        : opts.prompt;
      if (isOll) {
        const r = await fetch('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: localModel,
            stream: false,
            format: opts.jsonMode ? 'json' : undefined,
            options: { temperature: 0.2 },
            messages: [{ role: 'user', content: localPrompt }],
          }),
        });
        if (!r.ok) throw new Error(`Lokales Ollama-Modell „${localModel}“ antwortet nicht (${r.status}).`);
        const j = (await r.json()) as any;
        return { text: String(j?.message?.content || '').trim(), modelUsed: target };
      } else {
        const r = await fetch('http://127.0.0.1:1234/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: localModel,
            temperature: 0.2,
            messages: [{ role: 'user', content: localPrompt }],
          }),
        });
        if (!r.ok) throw new Error(`LM Studio Modell „${localModel}“ antwortet nicht (${r.status}).`);
        const j = (await r.json()) as any;
        return { text: String(j?.choices?.[0]?.message?.content || '').trim(), modelUsed: target };
      }
    }

    // 3. Direktes Google Gemini (Fallback)
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('Kein direkter Gemini API-Schlüssel vorhanden. Bitte wähle ein OpenRouter- oder lokales Modell.');
    }
    const cleanGemModel = target.replace(/^gemini::/, '') || 'gemini-3.1-flash-lite';
    const response = await ai.models.generateContent({
      model: cleanGemModel,
      contents: opts.prompt,
      config: opts.jsonMode
        ? { thinkingConfig: buildZeroThinkingConfig(cleanGemModel), responseMimeType: 'application/json' }
        : { thinkingConfig: buildZeroThinkingConfig(cleanGemModel) },
    });
    return { text: String(response.text ?? '').trim(), modelUsed: cleanGemModel };
  }

  app.post('/api/gemini/memory/compress', async (req: Request, res: Response) => {

    const body = req.body as {
      messages?: Array<{
        msgIndex: number;
        role: 'user' | 'assistant';
        content: string;
        attachments?: Array<{ name?: string; mimeType?: string; excerpt?: string }>;
      }>;
      currentStyleAndFacts?: string;
      utilityModel?: string;
      fallbackActiveModel?: string;
      mode?: 'chunk' | 'recompress' | 'merge_blocks';
      recalledTopics?: string[];
      language?: string;
    };

    const chunkMessages = Array.isArray(body.messages) ? body.messages : [];
    if (chunkMessages.length === 0) {
      res.status(400).json({ error: 'Keine Nachrichten zur Komprimierung übergeben.' });
      return;
    }

    const requestedUtil =
      body.utilityModel && ALLOWED_UTILITY_MODELS.has(body.utilityModel)
        ? body.utilityModel
        : 'gemini-3.1-flash-lite';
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
            const ex = a.excerpt ? ` · Auszug: ${a.excerpt.replace(/\s+/g, ' ').trim().slice(0, 400)}` : '';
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
    const currentStyle = (body.currentStyleAndFacts || '').trim().slice(0, 2000);
    const isRecompress = body.mode === 'recompress';
    const recalledHintsText = Array.isArray(body.recalledTopics) && body.recalledTopics.length > 0
      ? body.recalledTopics
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8)
          .join(', ')
      : '';

    const langCode = (body.language || 'de').trim().toLowerCase();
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

    const isMergeBlocks = body.mode === 'merge_blocks';
    const prompt = [
      isMergeBlocks
        ? `Verschmelze die folgenden aufeinanderfolgenden Logbuch-Blöcke aus [Msg ${firstIdx}-${lastIdx}] zu EINEM einzigen, informationsdichten Kapitel-Block.`
        : `Erstelle für den Chat-Abschnitt [Msg ${firstIdx}-${lastIdx}] eine extrem kompakte, faktenvollständige Verdichter-Logbuch-Zusammenfassung.`,
      'Strikte Regeln:',
      `0. ${languageRule}`,
      isMergeBlocks
        ? '1. summaryText: Bewahre ZWINGEND alle konkreten Dateipfade, Funktionsnamen, Versionsstände, getroffenen Architektur-Entscheidungen, Regeln sowie alle Bild-/PDF-/Datei-Verweise samt Msg-Nummer (z. B. `Bild „x.png“ (Msg 54)`). Streiche nur doppelte Zwischenschritte, Wiederholungen und überholte Sackgassen. Strukturiere als dichte, glasklare Stichpunkte (ca. 180–320 Wörter).'
        : '1. summaryText: Fasse ausschließlich tatsächlich in diesen Nachrichten vorkommende konkrete Fakten, technische Angaben, Werte, Codewörter, Namen, Entscheidungen und Präferenzen als kompakte Stichpunkte zusammen (max. ~170 Wörter). Wenn Dateien, PDFs oder Bilder hochgeladen wurden, notiere zwingend deren exakten Dateinamen, Typ und Msg-Nummer (z. B. `Datei „bericht.pdf“ (Msg 4): Thema/Kerninhalt` oder `Bild „screenshot.png“ (Msg 6)`), damit sie bei Bedarf im Original wiedergefunden werden können.',
      isRecompress
        ? '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Übernimm alle echten vorhandenen Fakten/Vorlieben aus dem bisherigen Profil, ergänze neue konkrete Fakten aus diesem Abschnitt und entferne Platzhalter wie „unbekannt“. Wende gezielte Signal-zu-Rausch-Schärfung an: Themen, Personen, Symbole, Codewörter und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden präziser geschärft. Einmalige Nebensächlichkeiten ohne Wiederkehr dürfen verblassen/entfallen, damit nur der wesentliche Kern glasklar bleibt (max. ~180–200 Wörter).'
        : '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Pflege das Beziehungs- & Stil-Profil mit Fokus auf synaptische Verstärkung und hohes Signal-zu-Rausch-Verhältnis: Themen, Personen, Symbole, Codewörter, Vorlieben und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden schärfer/präziser herausgearbeitet. Einmalige Nebensächlichkeiten ohne Relevanz dürfen allmählich verblassen/entfallen, während der wesentliche Kern und dauerhafte Fakten erhalten bleiben (max. ~180–200 Wörter).',
      '3. VERBOTEN: Schreibe NIEMALS darüber, was NICHT genannt wurde oder „aktuell unbekannt“ sei (keine Sätze wie „unbekannt“, „keine weiteren Details“, „nicht definiert“ oder „nicht genannt“).',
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

    try {
      const uniRes = await runUniversalUtilityCall({
        utilityModel: body.utilityModel,
        fallbackActiveModel: body.fallbackActiveModel,
        prompt,
        jsonMode: true,
      });
      const cleanedJson = uniRes.text
        .replace(/^\s*```(?:json)?\s*/i, '')
        .replace(/\s*```\s*$/i, '')
        .trim();
      const firstBrace = cleanedJson.indexOf('{');
      const lastBrace = cleanedJson.lastIndexOf('}');
      const sliceJson = firstBrace >= 0 && lastBrace > firstBrace ? cleanedJson.slice(firstBrace, lastBrace + 1) : cleanedJson;
      const parsed = JSON.parse(sliceJson) as { summaryText?: string; updatedStyleAndFacts?: string };
      res.json({
        summaryText: (parsed.summaryText || '').trim(),
        updatedStyleAndFacts: (parsed.updatedStyleAndFacts || currentStyle).trim(),
        modelUsed: uniRes.modelUsed,
      });
      return;
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const low = rawMsg.toLowerCase();
      let cleanErr = rawMsg;
      if (low.includes('spending cap') || low.includes('resource_exhausted') || low.includes('429') || low.includes('quota')) {
        cleanErr = 'Das gewählte Hintergrund-Modell hat sein Anbieter-Limit erreicht. Bitte wähle ein OpenRouter- oder lokales Modell oder „Automatisch (Haupt-KI übernimmt)“.';
      } else if (rawMsg.trim().startsWith('{')) {
        cleanErr = 'Das gewählte Hintergrund-Modell konnte die Anfrage nicht verarbeiten (Anbieter-Limit oder Schlüssel prüfen).';
      }
      res.status(502).json({ error: cleanErr });
      return;
    }
  });

  // Server-side audio transcription fallback (uses multimodal Gemini Flash Lite / Hydrogen for Linux/mobile browsers without Web Speech API)
  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Kein Gemini API-Schlüssel für Audio-Transkription konfiguriert.',
      });
      return;
    }

    const body = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!body.audioBase64 || typeof body.audioBase64 !== 'string') {
      res.status(400).json({ error: 'Keine Audiodaten übergeben.' });
      return;
    }

    const cleanMime = (body.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const candidateModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
    let lastError: unknown = null;

    for (const modelId of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: body.audioBase64,
                },
              },
              {
                text: 'Transkribiere ausschließlich tatsächlich gesprochene Wörter in dieser Audioaufnahme wortgenau (ohne Anführungszeichen, Zeitstempel oder Erklärungen). Rate und erfinde niemals Text. Wenn nur Stille, Hintergrundgeräusche oder keine verständliche Sprache zu hören sind, gib exakt und ausschließlich [SILENT] zurück. Bevorzuge Deutsch, wenn Deutsch gesprochen wird.',
              },
            ],
          },
        });

        const rawTranscript = (response.text ?? '').trim();
        const transcript =
          rawTranscript === '[SILENT]' || rawTranscript === '"[SILENT]"'
            ? ''
            : rawTranscript;
        res.json({ text: transcript });
        return;
      } catch (err: unknown) {
        lastError = err;
        const rawMsg = err instanceof Error ? err.message : String(err);
        const shouldTryFallback =
          rawMsg.includes('404') ||
          rawMsg.includes('NOT_FOUND') ||
          rawMsg.includes('503') ||
          rawMsg.includes('UNAVAILABLE');
        if (!shouldTryFallback) {
          break;
        }
      }
    }

    const rawErr =
      lastError instanceof Error
        ? lastError.message
        : 'Sprachaufnahme konnte nicht transkribiert werden.';
    let friendly = 'Sprachaufnahme konnte nicht transkribiert werden.';
    if (rawErr.includes('429') || rawErr.includes('RESOURCE_EXHAUSTED')) {
      friendly = 'Anfragelimit erreicht (429). Bitte warte kurz und versuche es erneut.';
    } else if (rawErr.includes('PERMISSION_DENIED') || rawErr.includes('API_KEY_INVALID')) {
      friendly = 'Gemini API-Schlüssel fehlt oder hat keine Berechtigung (Settings > Secrets).';
    } else if (rawErr.includes('503') || rawErr.includes('UNAVAILABLE')) {
      friendly = 'Der Transkriptionsdienst ist kurzzeitig ausgelastet. Bitte gleich erneut versuchen.';
    }
    res.status(422).json({ error: friendly });
  });

  // Server-side Text-to-Speech fallback (uses Gemini 3.8 Flash Lite TTS for Linux/browsers without working speechSynthesis)
  app.post('/api/gemini/tts', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Kein Gemini API-Schlüssel für Sprachausgabe konfiguriert.',
      });
      return;
    }

    const body = req.body as {
      text?: string;
      voiceName?: string;
    };

    const cleanText = typeof body.text === 'string' ? body.text.trim().slice(0, 3200) : '';
    if (!cleanText) {
      res.status(400).json({ error: 'Kein Text zum Vorlesen übergeben.' });
      return;
    }

    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const voiceName =
      body.voiceName && allowedVoices.has(body.voiceName) ? body.voiceName : 'Kore';

    const candidateModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    let lastError: unknown = null;

    const apiKey = process.env.GEMINI_API_KEY!;
    const createVersionedClient = (apiVersion?: string) =>
      new GoogleGenAI({
        apiKey,
        ...(apiVersion ? { apiVersion } : {}),
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

    const tryGenerateTts = async (
      client: GoogleGenAI,
      modelId: string,
      opts: { includeMetadata: boolean; includeSpeechConfig: boolean }
    ) => {
      const part: Record<string, unknown> = opts.includeMetadata
        ? {
            text: cleanText,
            speechMetadata: {
              style: 'Clear, natural German narrator reading an assistant response aloud',
            },
          }
        : { text: cleanText };

      const config: Record<string, unknown> = {
        responseModalities: ['AUDIO'],
      };
      if (opts.includeSpeechConfig) {
        config.speechConfig = {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        };
      }

      return client.models.generateContent({
        model: modelId,
        contents: [
          {
            role: 'user',
            parts: [part as Part],
          },
        ],
        config,
      });
    };

    const attempts: Array<{
      apiVersion?: string;
      includeMetadata: boolean;
      includeSpeechConfig: boolean;
    }> = [
      { apiVersion: 'v1alpha', includeMetadata: true, includeSpeechConfig: true },
      { includeMetadata: true, includeSpeechConfig: true },
      { includeMetadata: false, includeSpeechConfig: true },
      { includeMetadata: false, includeSpeechConfig: false },
    ];

    for (const modelId of candidateModels) {
      for (const attempt of attempts) {
        const client = attempt.apiVersion ? createVersionedClient(attempt.apiVersion) : ai;
        try {
          const response = await tryGenerateTts(client, modelId, attempt);
          const parts = response.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find((p) => p.inlineData?.data);
          const base64Audio = audioPart?.inlineData?.data;
          const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

          if (!base64Audio) {
            throw new Error(
              `Keine Audiodaten vom TTS-Modell erhalten (candidates=${response.candidates?.length ?? 0}, finishReason=${response.candidates?.[0]?.finishReason ?? 'unknown'}).`
            );
          }

          res.json({
            audioBase64: base64Audio,
            mimeType,
            modelUsed: modelId,
          });
          return;
        } catch (err: unknown) {
          lastError = err;
          const rawMsg = err instanceof Error ? err.message : String(err);
          console.error(
            `[TTS] model=${modelId} apiVersion=${attempt.apiVersion ?? 'default'} meta=${attempt.includeMetadata} speechCfg=${attempt.includeSpeechConfig} error:`,
            rawMsg
          );
          const isAuthOrRateError =
            rawMsg.includes('429') ||
            rawMsg.includes('RESOURCE_EXHAUSTED') ||
            rawMsg.includes('PERMISSION_DENIED') ||
            rawMsg.includes('API_KEY_INVALID');
          if (isAuthOrRateError) {
            break;
          }
          // If 404/NOT_FOUND, break inner attempts and try next model
          if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')) {
            break;
          }
        }
      }
    }

    const rawErr =
      lastError instanceof Error ? lastError.message : 'Sprachausgabe fehlgeschlagen.';
    let statusCode = 502;
    let friendly = 'Sprachausgabe konnte nicht erzeugt werden.';
    if (rawErr.includes('429') || rawErr.includes('RESOURCE_EXHAUSTED')) {
      statusCode = 429;
      friendly = 'TTS-Limit erreicht (429). Bitte kurz warten und erneut versuchen.';
    } else if (
      rawErr.includes('PERMISSION_DENIED') ||
      rawErr.includes('API_KEY_INVALID') ||
      rawErr.includes('403')
    ) {
      statusCode = 403;
      friendly = 'Gemini API-Schlüssel fehlt oder hat keine Berechtigung (Settings > Secrets).';
    } else if (rawErr.includes('404') || rawErr.includes('NOT_FOUND')) {
      statusCode = 404;
      friendly = 'TTS-Modell wird vom aktuellen API-Endpunkt nicht gefunden.';
    }
    res.status(statusCode).json({ error: friendly, detail: rawErr.slice(0, 800) });
  });

  // Privacy-preserving web research helper for local models (only receives public URLs and/or an anonymized 2-6 word search query)
  app.post('/api/web/research', async (req: Request, res: Response) => {
    const body = req.body as {
      urls?: string[];
      query?: string;
    };

    const rawUrls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 3)
      : [];
    const cleanQuery =
      typeof body.query === 'string'
        ? body.query.replace(/\s+/g, ' ').trim().slice(0, 160)
        : '';

    const ai = getGeminiClient();
    const contextSections: string[] = [];
    const sourceMap = new Map<string, string>();
    const fetchedUrls: string[] = [];

    for (const rawUrl of rawUrls) {
      const safeUrl = await validateSafePublicUrl(rawUrl);
      if (!safeUrl) continue;
      try {
        const direct = await fetchPublicUrlText(safeUrl.toString());
        if (direct && direct.text.length >= 120) {
          fetchedUrls.push(direct.url);
          sourceMap.set(direct.url, direct.title || safeUrl.hostname);
          contextSections.push(`[Webseite: ${direct.url}]\n${direct.text}`);
          continue;
        }
      } catch {
        // Fall through to Gemini urlContext if site blocks direct server fetch
      }

      if (ai) {
        try {
          const urlRes = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `Fasse die zentralen Fakten und Daten dieser Seite sachlich in max. 200 Wörtern auf Deutsch zusammen: ${safeUrl.toString()}`,
            config: {
              thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
              tools: [{ urlContext: {} }],
            },
          });
          const urlSummary = (urlRes.text ?? '').trim();
          if (urlSummary) {
            fetchedUrls.push(safeUrl.toString());
            sourceMap.set(safeUrl.toString(), safeUrl.hostname);
            contextSections.push(`[Webseite: ${safeUrl.toString()}]\n${urlSummary}`);
          }
        } catch {
          // Ignore single URL failure
        }
      }
    }

    if (cleanQuery && cleanQuery.toUpperCase() !== 'NONE' && ai) {
      try {
        const searchRes = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Recherchiere kurz und sachlich auf Deutsch folgende Suchanfrage und fasse aktuelle Fakten, Daten und Eckwerte in max. 180 Wörtern zusammen (keine Floskeln): ${cleanQuery}`,
          config: {
            thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
            tools: [{ googleSearch: {} }],
          },
        });
        const searchDigest = (searchRes.text ?? '').trim();
        const gChunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(gChunks)) {
          for (const gc of gChunks) {
            const uri = gc.web?.uri;
            if (uri && !sourceMap.has(uri)) {
              sourceMap.set(uri, gc.web?.title || uri);
            }
          }
        }
        if (searchDigest) {
          contextSections.push(`[Websuche zu „${cleanQuery}“]\n${searchDigest}`);
        }
      } catch {
        // Return any URL results we already got even if search failed
      }
    }

    const sources = [...sourceMap.entries()]
      .slice(0, 6)
      .map(([url, title]) => ({ title, url }));

    res.json({
      contextText: contextSections.join('\n\n---\n\n'),
      sources,
      queryUsed: cleanQuery && cleanQuery.toUpperCase() !== 'NONE' ? cleanQuery : null,
      fetchedUrls,
    });
  });

  // Optional local-network / loopback proxy for Linux desktop hosts running Ollama / llama.cpp without CORS headers
  app.post('/api/local-proxy', async (req: Request, res: Response) => {
    const body = req.body as {
      targetUrl?: string;
      fallbackUrl?: string;
      connectTimeoutMs?: number;
      method?: 'GET' | 'POST';
      headers?: Record<string, string>;
      payload?: unknown;
    };

    if (!body.targetUrl || !isAllowedLocalTarget(body.targetUrl)) {
      res.status(400).json({
        error:
          'Ungültige lokale Ziel-URL. Erlaubt sind nur localhost, .local/.fritz.box, private LAN- oder VPN-IPs (Tailscale, NetBird, WireGuard, ZeroTier, Headscale).',
      });
      return;
    }

    const cleanFallbackUrl =
      typeof body.fallbackUrl === 'string' &&
      body.fallbackUrl.trim() &&
      body.fallbackUrl.trim() !== body.targetUrl.trim() &&
      isAllowedLocalTarget(body.fallbackUrl.trim())
        ? body.fallbackUrl.trim()
        : null;

    const clientClosedController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosedController.abort();
      }
    });

    const connectTimeoutMs =
      typeof body.connectTimeoutMs === 'number' && Number.isFinite(body.connectTimeoutMs)
        ? Math.max(400, Math.min(10_000, Math.round(body.connectTimeoutMs)))
        : cleanFallbackUrl
        ? 1500
        : 0;

    const fetchWithConnectTimeout = async (url: string, timeoutMs: number): Promise<globalThis.Response> => {
      const attemptController = new AbortController();
      const onClientAbort = () => attemptController.abort();
      clientClosedController.signal.addEventListener('abort', onClientAbort, { once: true });
      const timer =
        timeoutMs > 0 ? setTimeout(() => attemptController.abort(), timeoutMs) : null;

      try {
        const fetchHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(body.headers || {}),
        };
        const upstream = await fetch(url, {
          method: body.method === 'GET' ? 'GET' : 'POST',
          headers: fetchHeaders,
          body: body.method === 'GET' ? undefined : JSON.stringify(body.payload ?? {}),
          signal: attemptController.signal,
        });
        if (timer) clearTimeout(timer);
        // Keep upstream abort attached if client disconnects mid-stream
        if (clientClosedController.signal.aborted) {
          attemptController.abort();
        }
        return upstream;
      } catch (err) {
        if (timer) clearTimeout(timer);
        throw err;
      } finally {
        if (clientClosedController.signal.aborted) {
          clientClosedController.signal.removeEventListener('abort', onClientAbort);
        }
      }
    };

    try {
      let upstream: globalThis.Response;
      let resolvedRoute: 'primary' | 'fallback' = 'primary';

      try {
        upstream = await fetchWithConnectTimeout(body.targetUrl, connectTimeoutMs);
      } catch (primaryErr) {
        if (clientClosedController.signal.aborted || !cleanFallbackUrl) {
          throw primaryErr;
        }
        resolvedRoute = 'fallback';
        upstream = await fetchWithConnectTimeout(cleanFallbackUrl, 0);
      }

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.setHeader('X-Matrixel-Resolved-Route', resolvedRoute);
        res.status(upstream.status).json({
          error: `Lokaler Server antwortete mit HTTP ${upstream.status}: ${errText.slice(0, 300)}`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/json';
      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Matrixel-Resolved-Route', resolvedRoute);

      if (!upstream.body) {
        const text = await upstream.text();
        res.send(text);
        return;
      }

      const reader = upstream.body.getReader();
      while (true) {
        if (clientClosedController.signal.aborted) {
          await reader.cancel().catch(() => undefined);
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err: unknown) {
      if (clientClosedController.signal.aborted) return;
      const message =
        err instanceof Error
          ? err.message
          : 'Verbindung zum lokalen Modellserver fehlgeschlagen.';
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Read a local image/document file by filesystem path (for Linux file managers such as Nemo/Nautilus copying paths instead of blobs)
  const LOCAL_FILE_MIME_MAP: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.markdown': 'text/markdown',
    '.json': 'application/json',
    '.csv': 'text/csv',
  };

  const MAX_LOCAL_CLIPBOARD_FILE_BYTES = 18 * 1024 * 1024;

  const handleReadLocalFile = async (rawPath: unknown, res: Response) => {
    if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.length > 2048) {
      res.status(400).json({ error: 'Ungültiger oder fehlender Dateipfad.' });
      return;
    }

    let clean = rawPath.trim();
    if (
      (clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'"))
    ) {
      clean = clean.slice(1, -1).trim();
    }

    if (clean.startsWith('file://localhost/')) {
      clean = clean.slice('file://localhost'.length);
    } else if (clean.startsWith('file:///')) {
      if (/^file:\/\/\/[A-Za-z]:[\\/]/.test(clean)) {
        clean = clean.slice('file:///'.length);
      } else {
        clean = clean.slice('file://'.length);
      }
    } else if (clean.startsWith('file://')) {
      clean = clean.slice('file://'.length);
    }

    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Keep original string if '%' is a literal filename character
    }

    if (clean.startsWith('~/')) {
      clean = path.join(os.homedir(), clean.slice(2));
    }

    if (!clean || clean.includes('\0') || !path.isAbsolute(clean)) {
      res.status(400).json({ error: 'Es werden nur lokale absolute Dateipfade unterstützt.' });
      return;
    }

    const resolved = path.resolve(clean);
    const normalizedLower = resolved.replace(/\\/g, '/').toLowerCase();
    const baseNameLower = path.basename(resolved).toLowerCase();
    if (
      normalizedLower.startsWith('/etc/') ||
      normalizedLower.startsWith('/proc/') ||
      normalizedLower.startsWith('/sys/') ||
      normalizedLower.startsWith('/dev/') ||
      normalizedLower.includes('/.ssh/') ||
      normalizedLower.includes('/.gnupg/') ||
      baseNameLower.startsWith('.env')
    ) {
      res.status(403).json({ error: 'Zugriff auf geschützte Systemdateien ist nicht erlaubt.' });
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const mimeType = LOCAL_FILE_MIME_MAP[ext];
    if (!mimeType) {
      res.status(415).json({
        error: `Dateityp „${ext || 'unbekannt'}“ wird für lokales Einfügen nicht unterstützt.`,
      });
      return;
    }

    try {
      if (!fs.existsSync(resolved)) {
        res.status(404).json({ error: `Lokale Datei nicht gefunden: ${path.basename(resolved)}` });
        return;
      }
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) {
        res.status(400).json({ error: 'Der angegebene Pfad ist keine reguläre Datei.' });
        return;
      }
      if (stat.size > MAX_LOCAL_CLIPBOARD_FILE_BYTES) {
        res.status(413).json({
          error: `„${path.basename(resolved)}“ ist größer als 18 MB.`,
        });
        return;
      }

      const buf = await fs.promises.readFile(resolved);
      const dataBase64 = buf.toString('base64');
      res.json({
        fileName: path.basename(resolved),
        mimeType,
        size: stat.size,
        dataBase64,
        dataUrl: `data:${mimeType};base64,${dataBase64}`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Lokale Datei konnte nicht eingelesen werden.';
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/read-local-file', async (req: Request, res: Response) => {
    const body = req.body as { path?: unknown };
    await handleReadLocalFile(body?.path, res);
  });

  app.get('/api/read-local-file', async (req: Request, res: Response) => {
    await handleReadLocalFile(req.query?.path, res);
  });

  // Wake-on-LAN endpoint: sends local UDP Magic Packet (if MAC provided) and/or triggers a configured LAN/VPN wake server without browser CORS blocks
  app.post('/api/wake-pc', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      mac?: unknown;
      wakeUrl?: unknown;
      wakeUrls?: unknown;
    };

    const rawMac = typeof body.mac === 'string' ? body.mac.trim() : '';
    const normalizedMac = rawMac ? normalizeMacAddress(rawMac) : null;
    if (rawMac && !normalizedMac) {
      res.status(400).json({
        ok: false,
        error: 'Ungültiges MAC-Adressformat. Erwartet z. B. AA:BB:CC:DD:EE:FF.',
      });
      return;
    }

    const candidateUrlSet = new Set<string>();
    if (typeof body.wakeUrl === 'string' && body.wakeUrl.trim()) {
      candidateUrlSet.add(body.wakeUrl.trim());
    }
    if (Array.isArray(body.wakeUrls)) {
      for (const entry of body.wakeUrls) {
        if (typeof entry === 'string' && entry.trim()) {
          candidateUrlSet.add(entry.trim());
        }
      }
    }
    const candidateUrls = Array.from(candidateUrlSet).slice(0, 4);

    if (!normalizedMac && candidateUrls.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Bitte mindestens eine gültige MAC-Adresse oder eine Wake-Server-URL angeben.',
      });
      return;
    }

    const udpPromise: Promise<{ sent: boolean; targets: string[]; error?: string }> = normalizedMac
      ? sendWakeOnLanMagicPacket(normalizedMac)
      : Promise.resolve({ sent: false, targets: [] as string[] });

    const httpResultsPromise = Promise.all(
      candidateUrls.map(async (url) => {
        if (!isAllowedLocalTarget(url)) {
          return {
            url,
            ok: false,
            error: 'Nur private LAN- oder VPN-Adressen (Tailscale, NetBird, WireGuard, ZeroTier) erlaubt.',
          };
        }
        try {
          let upstream = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(normalizedMac ? { mac: normalizedMac } : {}),
            redirect: 'manual',
            signal: AbortSignal.timeout(4500),
          });
          if (upstream.status === 405 || upstream.status === 404 || upstream.status === 400) {
            upstream = await fetch(url, {
              method: 'GET',
              redirect: 'manual',
              signal: AbortSignal.timeout(4500),
            });
          }
          const ok = upstream.status >= 200 && upstream.status < 400;
          return {
            url,
            ok,
            status: upstream.status,
            ...(ok ? {} : { error: `HTTP ${upstream.status}` }),
          };
        } catch (err: unknown) {
          return {
            url,
            ok: false,
            error: err instanceof Error ? err.message : 'Wake-Server nicht erreichbar',
          };
        }
      })
    );

    const [udpResult, httpResults] = await Promise.all([udpPromise, httpResultsPromise]);
    const anyHttpOk = httpResults.some((item) => item.ok);
    const overallOk = udpResult.sent || anyHttpOk;

    res.status(overallOk ? 200 : 502).json({
      ok: overallOk,
      udpSent: udpResult.sent,
      udpTargets: udpResult.targets,
      ...(udpResult.error && !udpResult.sent ? { udpError: udpResult.error } : {}),
      httpResults,
      message: overallOk
        ? 'Weck-Signal wurde erfolgreich ausgelöst.'
        : 'Weck-Signal konnte serverseitig nicht zugestellt werden.',
    });
  });

  // =========================================================================
  // Spellcheck Suggestions API (local aspell/hunspell -> LanguageTool -> offline fuzzy)
  // =========================================================================
  const SPELLCHECK_LANG_MAP: Record<
    string,
    { lt: string; aspell: string; hunspell: string; dictFiles: string[] }
  > = {
    de: {
      lt: 'de-DE',
      aspell: 'de',
      hunspell: 'de_DE',
      dictFiles: ['/usr/share/dict/ngerman', '/usr/share/dict/german'],
    },
    en: {
      lt: 'en-US',
      aspell: 'en',
      hunspell: 'en_US',
      dictFiles: ['/usr/share/dict/american-english', '/usr/share/dict/words'],
    },
    fr: { lt: 'fr', aspell: 'fr', hunspell: 'fr_FR', dictFiles: ['/usr/share/dict/french'] },
    es: { lt: 'es', aspell: 'es', hunspell: 'es_ES', dictFiles: ['/usr/share/dict/spanish'] },
    it: { lt: 'it', aspell: 'it', hunspell: 'it_IT', dictFiles: ['/usr/share/dict/italian'] },
    nl: { lt: 'nl', aspell: 'nl', hunspell: 'nl_NL', dictFiles: ['/usr/share/dict/dutch'] },
    pl: { lt: 'pl-PL', aspell: 'pl', hunspell: 'pl_PL', dictFiles: ['/usr/share/dict/polish'] },
    pt: { lt: 'pt-PT', aspell: 'pt', hunspell: 'pt_PT', dictFiles: ['/usr/share/dict/portuguese'] },
    uk: { lt: 'uk-UA', aspell: 'uk', hunspell: 'uk_UA', dictFiles: [] },
    ru: { lt: 'ru-RU', aspell: 'ru', hunspell: 'ru_RU', dictFiles: [] },
    tr: { lt: 'tr', aspell: 'tr', hunspell: 'tr_TR', dictFiles: [] },
    ja: { lt: 'ja-JP', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
    zh: { lt: 'zh-CN', aspell: 'en', hunspell: 'en_US', dictFiles: [] },
  };

  const OFFLINE_CORE_WORDS: Record<string, string[]> = {
    de: [
      'Haus', 'Hauses', 'Häuser', 'Hauer', 'Haar', 'Hand', 'Halt', 'Hallo', 'Hilfe', 'Heute',
      'Morgen', 'Abend', 'Nacht', 'Danke', 'Bitte', 'Gerne', 'Wasser', 'Wetter', 'Welt',
      'Wort', 'Wörter', 'Sprache', 'Schreiben', 'Lesen', 'Frage', 'Antwort', 'Nachricht',
      'Computer', 'Rechner', 'Server', 'Netzwerk', 'Datei', 'Ordner', 'Bild', 'Bilder',
      'Fehler', 'Problem', 'Lösung', 'Beispiel', 'Programm', 'Funktion', 'Einstellung',
      'Einstellungen', 'Konferenz', 'Verbindung', 'Sicherheit', 'Passwort', 'Speichern',
      'Senden', 'Suchen', 'Finden', 'Öffnen', 'Schließen', 'Starten', 'Beenden', 'Wecken',
      'schnell', 'langsam', 'richtig', 'falsch', 'wichtig', 'einfach', 'schwer', 'gut',
      'besser', 'beste', 'groß', 'klein', 'neu', 'alt', 'heute', 'morgen', 'gestern',
      'immer', 'oft', 'manchmal', 'selten', 'nie', 'hier', 'dort', 'jetzt', 'bald',
      'vielleicht', 'wirklich', 'eigentlich', 'natürlich', 'zusammen', 'allein', 'wieder',
    ],
    en: [
      'house', 'houses', 'home', 'help', 'hello', 'thanks', 'please', 'today', 'tomorrow',
      'message', 'answer', 'question', 'language', 'spelling', 'correct', 'correction',
      'computer', 'server', 'network', 'file', 'folder', 'image', 'error', 'problem',
      'solution', 'example', 'settings', 'conference', 'connection', 'security', 'password',
      'save', 'send', 'search', 'open', 'close', 'start', 'stop', 'wake', 'quick', 'simple',
      'important', 'better', 'great', 'right', 'wrong', 'always', 'never', 'really', 'together',
    ],
  };

  const spellcheckCache = new Map<string, { suggestions: string[]; source: string; expiresAt: number }>();
  const systemDictWordCache = new Map<string, string[]>();

  const loadOfflineDictWords = (langKey: string): string[] => {
    const cached = systemDictWordCache.get(langKey);
    if (cached) return cached;
    const info = SPELLCHECK_LANG_MAP[langKey] ?? SPELLCHECK_LANG_MAP.en;
    const words: string[] = [...(OFFLINE_CORE_WORDS[langKey] ?? OFFLINE_CORE_WORDS.en)];
    for (const filePath of info.dictFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const raw = fs.readFileSync(filePath, 'utf8');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            const w = line.trim();
            if (w.length >= 2 && w.length <= 32 && !w.includes("'")) {
              words.push(w);
            }
          }
          break;
        }
      } catch {
        // Ignore unreadable system dict
      }
    }
    systemDictWordCache.set(langKey, words);
    return words;
  };

  const damerauLevenshtein = (a: string, b: string, maxDist = 2): number => {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (la === 0) return lb;
    if (lb === 0) return la;

    const d: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
    for (let i = 0; i <= la; i++) d[i][0] = i;
    for (let j = 0; j <= lb; j++) d[0][j] = j;

    for (let i = 1; i <= la; i++) {
      let rowMin = maxDist + 1;
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, d[i - 2][j - 2] + 1);
        }
        d[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
    }
    return d[la][lb];
  };

  const matchWordCase = (original: string, candidate: string): string => {
    if (!original || !candidate) return candidate;
    const first = original[0];
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
      return candidate[0].toUpperCase() + candidate.slice(1);
    }
    return candidate;
  };

  const getOfflineFuzzySuggestions = (word: string, langKey: string): string[] => {
    const lowerTarget = word.toLowerCase();
    const dict = loadOfflineDictWords(langKey);
    const seen = new Set<string>();
    const scored: Array<{ word: string; dist: number; lenDiff: number }> = [];

    for (const entry of dict) {
      const lowerEntry = entry.toLowerCase();
      if (lowerEntry === lowerTarget) {
        // Exact match in dictionary -> no misspelling
        return [];
      }
      if (Math.abs(lowerEntry.length - lowerTarget.length) > 2) continue;
      const dist = damerauLevenshtein(lowerTarget, lowerEntry, 2);
      if (dist <= 2) {
        const formatted = matchWordCase(word, entry);
        const key = formatted.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          scored.push({
            word: formatted,
            dist,
            lenDiff: Math.abs(entry.length - word.length),
          });
        }
      }
    }

    scored.sort((x, y) => x.dist - y.dist || x.lenDiff - y.lenDiff || x.word.localeCompare(y.word));
    return scored.slice(0, 4).map((s) => s.word);
  };

  const parseIspellPipeOutput = (stdout: string): { recognized: boolean; suggestions: string[] } => {
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith('*') || line.startsWith('+') || line.startsWith('-')) {
        return { recognized: true, suggestions: [] };
      }
      if (line.startsWith('&')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
          const list = line
            .slice(colonIdx + 1)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          return { recognized: false, suggestions: list.slice(0, 4) };
        }
      }
      if (line.startsWith('#')) {
        return { recognized: false, suggestions: [] };
      }
    }
    return { recognized: false, suggestions: [] };
  };

  const runLocalSpellBinary = (
    binary: 'aspell' | 'hunspell',
    args: string[],
    word: string
  ): Promise<{ available: boolean; recognized: boolean; suggestions: string[] }> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (result: { available: boolean; recognized: boolean; suggestions: string[] }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(binary, args, {
          shell: false,
          stdio: ['pipe', 'pipe', 'ignore'],
        });
      } catch {
        done({ available: false, recognized: false, suggestions: [] });
        return;
      }

      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors
        }
        done({ available: false, recognized: false, suggestions: [] });
      }, 800);

      let stdout = '';
      child.stdout?.on('data', (chunk: Buffer | string) => {
        if (stdout.length < 16384) {
          stdout += chunk.toString();
        }
      });

      child.on('error', () => {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || !stdout.trim()) {
          done({ available: false, recognized: false, suggestions: [] });
          return;
        }
        const parsed = parseIspellPipeOutput(stdout);
        done({ available: true, ...parsed });
      });

      try {
        // Leading '^' escapes the word in Ispell/Aspell/Hunspell pipe mode so no control commands can execute
        child.stdin?.write(`^${word}\n`);
        child.stdin?.end();
      } catch {
        clearTimeout(timer);
        done({ available: false, recognized: false, suggestions: [] });
      }
    });

  const fetchLanguageToolSuggestions = async (
    word: string,
    ltLang: string
  ): Promise<string[] | null> => {
    try {
      const form = new URLSearchParams();
      form.set('text', word);
      form.set('language', ltLang);
      const upstream = await fetch('https://api.languagetool.org/v2/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
          Accept: 'application/json',
        },
        body: form.toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(1500),
      });
      if (!upstream.ok) return null;
      const data = (await upstream.json()) as {
        matches?: Array<{ replacements?: Array<{ value?: string }> }>;
      };
      const out: string[] = [];
      const seen = new Set<string>([word.toLowerCase()]);
      for (const match of data.matches ?? []) {
        for (const rep of match.replacements ?? []) {
          const val = typeof rep.value === 'string' ? rep.value.trim() : '';
          if (!val) continue;
          const lower = val.toLowerCase();
          if (seen.has(lower)) continue;
          seen.add(lower);
          out.push(val);
          if (out.length >= 4) return out;
        }
      }
      return out;
    } catch {
      return null;
    }
  };

  app.post('/api/spellcheck', async (req: Request, res: Response) => {
    const rawWord = typeof req.body?.word === 'string' ? req.body.word.trim() : '';
    const rawLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'de';

    if (
      !rawWord ||
      rawWord.length < 2 ||
      rawWord.length > 64 ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*$/u.test(rawWord)
    ) {
      res.status(200).json({ suggestions: [], source: 'invalid' });
      return;
    }

    const baseLang = rawLang.split(/[-_]/)[0] || 'de';
    const langKey = Object.prototype.hasOwnProperty.call(SPELLCHECK_LANG_MAP, baseLang)
      ? baseLang
      : 'en';
    const langInfo = SPELLCHECK_LANG_MAP[langKey];

    const cacheKey = `${langKey}:${rawWord}`;
    const cached = spellcheckCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ suggestions: cached.suggestions, source: cached.source });
      return;
    }

    const storeAndSend = (suggestions: string[], source: string) => {
      const cleaned = Array.from(
        new Set(
          suggestions
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && s.toLowerCase() !== rawWord.toLowerCase())
        )
      ).slice(0, 4);

      if (spellcheckCache.size >= 500) {
        const firstKey = spellcheckCache.keys().next().value;
        if (firstKey) spellcheckCache.delete(firstKey);
      }
      spellcheckCache.set(cacheKey, {
        suggestions: cleaned,
        source,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      res.json({ suggestions: cleaned, source });
    };

    // 1. Try local Linux aspell first
    const aspellRes = await runLocalSpellBinary(
      'aspell',
      ['-a', '--encoding=utf-8', '-l', langInfo.aspell],
      rawWord
    );
    if (aspellRes.available) {
      storeAndSend(aspellRes.recognized ? [] : aspellRes.suggestions, 'aspell');
      return;
    }

    // 2. Try local Linux hunspell next
    const hunspellRes = await runLocalSpellBinary(
      'hunspell',
      ['-a', '-i', 'utf-8', '-d', langInfo.hunspell],
      rawWord
    );
    if (hunspellRes.available) {
      storeAndSend(hunspellRes.recognized ? [] : hunspellRes.suggestions, 'hunspell');
      return;
    }

    // 3. Try public LanguageTool API (1.5s timeout)
    const ltSuggestions = await fetchLanguageToolSuggestions(rawWord, langInfo.lt);
    if (ltSuggestions !== null) {
      storeAndSend(ltSuggestions, 'languagetool');
      return;
    }

    // 4. Pure offline fuzzy fallback (system /usr/share/dict + core dictionary)
    const offlineSuggestions = getOfflineFuzzySuggestions(rawWord, langKey);
    storeAndSend(offlineSuggestions, 'offline-dict');
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [
      path.resolve(SERVER_DIR, 'dist'),
      path.resolve(SERVER_DIR, '..', 'dist'),
      path.resolve(process.cwd(), 'dist'),
    ];
    const distPath =
      distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ??
      distCandidates[0];
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.requestTimeout = 0;
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 70_000;

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Matrixel server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Matrixel server:', err);
  process.exit(1);
});
