// Matrixel Native Cloud — Externer Cloud-Streamer (Anthropic, OpenAI, OpenRouter, Mistral)
import type { CloudProviderId, ThinkingDepth } from '../../types/chat';
import { isPureImageGenerationModel } from '../../utils/documentTool';
import { nativeFetch } from '../nativeHttp';
import {
  getExternalProviderMeta,
  type NativeChatMessageInput,
  type NativeStreamCallbacks,
  type NativeWebSourceRef,
  type OpenAiToolCall,
} from './nativeCloudTypes';
import {
  formatExternalCloudError,
  readResponseTextLines,
  requireNativeKey,
} from './NativeCloudHelpers';
import { NativeAnthropicStreamer } from './NativeAnthropicStreamer';
import {
  OpenAiStreamAttachmentExtractor,
  extractOpenAiContentText,
  extractOpenAiReasoningText,
} from './OpenAiStreamAttachmentExtractor';

const anthropicStreamer = new NativeAnthropicStreamer();

export async function streamNativeExternalCloudChat(params: {
  provider: Exclude<CloudProviderId, 'gemini'>;
  model: string;
  messages: NativeChatMessageInput[];
  systemInstruction: string;
  temperature: number;
  thinkingLevel: ThinkingDepth;
  supportsThinking?: boolean;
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
    return anthropicStreamer.stream({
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
    });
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
          ...((typeof params.supportsThinking === 'boolean' ? params.supportsThinking : isOpenRouterReasoning)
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


  let usageStats: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
  let lastFinishReason = '';
  const toolCallsMap = new Map<number, OpenAiToolCall>();
  const attachmentExtractor = new OpenAiStreamAttachmentExtractor(callbacks.onImage, () => {
    if (firstTokenMs === undefined) {
      firstTokenMs = Math.round(performance.now() - startTime);
    }
  });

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

    attachmentExtractor.extractAndEmitAttachments(deltaOrMsg);
    const thoughtChunk = extractOpenAiReasoningText(deltaOrMsg);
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

    const textChunk = extractOpenAiContentText(deltaOrMsg?.content);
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


  await attachmentExtractor.downloadPendingRemoteUrls(signal);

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
  if (!accumulated.trim() && attachmentExtractor.getEmittedCount() === 0) {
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
