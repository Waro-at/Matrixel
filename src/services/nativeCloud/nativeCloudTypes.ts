// Matrixel Native Cloud — Gemeinsame Typen, Konstanten & Provider-Metadaten
import type { Attachment, CloudProviderId, RecalledRangeMetadata } from '../../types/chat';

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

export const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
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
export const ALLOWED_UTILITY_MODELS = new Set([
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
]);

export function getExternalProviderMeta(provider: Exclude<CloudProviderId, 'gemini'>): {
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

