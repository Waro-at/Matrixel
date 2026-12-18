// Matrixel Native Cloud — Anthropic (Claude) Direct Messages Streamer
import type { ThinkingDepth } from '../../types/chat';
import { nativeFetch } from '../nativeHttp';
import type {
  NativeChatMessageInput,
  NativeStreamCallbacks,
  NativeWebSourceRef,
  OpenAiToolCall,
} from './nativeCloudTypes';
import {
  formatExternalCloudError,
  readResponseTextLines,
} from './NativeCloudHelpers';

export interface NativeAnthropicStreamContext {
  model: string;
  messages: NativeChatMessageInput[];
  systemInstruction: string;
  rawTemp: number;
  thinkingLevel: ThinkingDepth;
  maxOutputTokens?: number;
  isWebEnabled: boolean;
  localWebSources: NativeWebSourceRef[];
  hasLocalWebContext: boolean;
  signal: AbortSignal;
  callbacks: NativeStreamCallbacks;
  apiKey: string;
  meta: { label: string; modelsUrl: string; chatUrl: string };
  startTime: number;
}

export class NativeAnthropicStreamer {
  async stream(ctx: NativeAnthropicStreamContext): Promise<{ toolCalls?: OpenAiToolCall[]; assistantText?: string }> {
    const {
      model,
      messages,
      systemInstruction,
      rawTemp,
      thinkingLevel,
      maxOutputTokens,
      isWebEnabled,
      localWebSources,
      hasLocalWebContext,
      signal,
      callbacks,
      apiKey,
      meta,
      startTime,
    } = ctx;
    let firstTokenMs: number | undefined;
    let accumulated = '';
    let inThoughtBlock = false;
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
}
