import http from 'http';
import type { Express, Request, Response } from 'express';
import { Type } from '@google/genai';
import { extractText } from 'unpdf';
import { syncLocalEnvFromFile } from '../envAndAuth.ts';
import { getExternalCloudConfig, formatExternalCloudError } from '../llmServerHelpers.ts';
import type { RequestedThinkingDepth, ChatMessageInput, ExternalCloudProvider } from '../llmServerHelpers.ts';

export function registerExternalCloudRoutes(app: Express): void {
  const fetchLiveGeminiModels = async (apiKey: string) => {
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

      const upstreamPromise = fetch(cfg.modelsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(12000),
      });
      const openRouterImagePromise =
        provider === 'openrouter'
          ? fetch('https://openrouter.ai/api/v1/models?output_modalities=image', {
              method: 'GET',
              headers,
              signal: AbortSignal.timeout(12000),
            }).catch(() => null)
          : Promise.resolve(null);

      const [upstream, openRouterImgRes] = await Promise.all([
        upstreamPromise,
        openRouterImagePromise,
      ]);

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        res.status(upstream.status).json({
          error: formatExternalCloudError(cfg.label, cfg.envVar, upstream.status, errText),
        });
        return;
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
          if (outMods.includes('image') || modalityStr.includes('->image') || /flux|imagen|ideogram|recraft|riverflow|stable-diffusion|dall-e|-image|seedream|gpt-image|grok-.*image|photon/.test(idLow)) tags.push('image');
          if (supParams.includes('reasoning') || supParams.includes('include_reasoning') || /coder|deepseek-r1|deepseek-pro|qwq|-pro\b|sonnet|opus|\bo1\b|\bo3\b|\bo4\b|argon|neon|carbon/.test(idLow)) tags.push('pro');
          if (tags.includes('free') || (!Number.isNaN(pPrompt) && pPrompt > 0 && pPrompt <= 0.00000045) || /flash|lite|mini|nano|haiku|hydrogen|8b|7b|3b/.test(idLow)) tags.push('budget');

          const pImg = m.pricing?.image !== undefined ? parseFloat(String(m.pricing.image)) : NaN;
          let priceHint: string | undefined;
          if (!Number.isNaN(pPrompt) && !Number.isNaN(pComp) && (pPrompt > 0 || pComp > 0)) {
            priceHint = `${(pPrompt * 1_000_000).toFixed(2)}/${(pComp * 1_000_000).toFixed(2)} pro 1M`;
          } else if (!Number.isNaN(pImg) && pImg > 0) {
            priceHint = `$${pImg < 0.01 ? pImg.toFixed(4) : pImg.toFixed(3)}/img`;
          }
          return {
            id: m.id,
            name: m.display_name || m.name || m.id,
            contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
            tags,
            priceHint,
          };
        })
        .sort((a, b) => {
          const aExp = a.id.startsWith('~') || a.name.startsWith('~') ? 1 : 0;
          const bExp = b.id.startsWith('~') || b.name.startsWith('~') ? 1 : 0;
          if (aExp !== bExp) return aExp - bExp;
          return a.id.localeCompare(b.id);
        });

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
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    req.socket?.setTimeout?.(0);
    res.socket?.setTimeout?.(0);
    res.flushHeaders?.();

    const abortController = new AbortController();
    let lastSseWriteAt = Date.now();
    const sseHeartbeat = setInterval(() => {
      if (abortController.signal.aborted || res.writableEnded) {
        clearInterval(sseHeartbeat);
        return;
      }
      if (Date.now() - lastSseWriteAt >= 10_000) {
        lastSseWriteAt = Date.now();
        res.write(`: keep-alive ${lastSseWriteAt}\n\n`);
      }
    }, 12_000);
    const stopSseHeartbeat = () => clearInterval(sseHeartbeat);
    res.once('finish', stopSseHeartbeat);
    res.on('close', () => {
      stopSseHeartbeat();
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const writeSse = (payload: Record<string, unknown>) => {
      if (!abortController.signal.aborted && !res.writableEnded) {
        lastSseWriteAt = Date.now();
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
          messages: anthropicMessages.length < 2 ? anthropicMessages : anthropicMessages.map((m, idx) => { if (idx !== anthropicMessages.length - 2) return m; const c = m.content as unknown; if (typeof c === 'string' && c.length > 0) return { ...m, content: [{ type: 'text', text: c, cache_control: { type: 'ephemeral' } }] }; if (Array.isArray(c) && c.length > 0) { const arr = c as Array<Record<string, unknown>>; return { ...m, content: arr.map((b, bi) => bi === arr.length - 1 ? { ...b, cache_control: { type: 'ephemeral' } } : b) }; } return m; }),
          ...(systemPrompt ? { system: systemPrompt.length >= 1024 ? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }] : systemPrompt } : {}),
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
        let cachedInputTokens = 0;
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
      if (systemPrompt) { const orAnth = provider === 'openrouter' && requestedModel.toLowerCase().startsWith('anthropic/') && systemPrompt.length >= 1024; openAiMessages.push({ role: 'system', content: orAnth ? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }] : systemPrompt }); }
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
          const mWithReasoning = m as { reasoning_details?: unknown[] };
          openAiMessages.push({
            role: 'assistant',
            content: m.content || '',
            tool_calls: m.tool_calls,
            ...(Array.isArray(mWithReasoning.reasoning_details) && mWithReasoning.reasoning_details.length > 0
              ? { reasoning_details: mWithReasoning.reasoning_details }
              : {}),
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
      const hasTools = Array.isArray(body.tools) && body.tools.length > 0 && !isOpenRouterImageModel;
      const requestedToolChoice =
        (body as { toolChoice?: unknown }).toolChoice === 'none' ? 'none' : 'auto';
      const rawOpenRouterMaxTokens =
        typeof body.maxOutputTokens === 'number' &&
        Number.isFinite(body.maxOutputTokens) &&
        body.maxOutputTokens >= 1024
          ? Math.round(body.maxOutputTokens)
          : undefined;
      const openRouterMaxTokens =
        rawOpenRouterMaxTokens !== undefined && (isOpenRouterReasoning || hasTools)
          ? Math.max(32768, rawOpenRouterMaxTokens)
          : rawOpenRouterMaxTokens;
      const requestBody: Record<string, unknown> = {
        model: requestedModel,
        messages: (() => {
            const orAnthTurnCache = provider === 'openrouter' && requestedModel.toLowerCase().startsWith('anthropic/');
            if (!orAnthTurnCache || openAiMessages.length < 2) return openAiMessages;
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
        stream: true,
        ...(provider !== 'mistral' ? { stream_options: { include_usage: true } } : {}),
        ...(hasTools ? { tools: body.tools, tool_choice: requestedToolChoice } : {}),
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
              ...(isOpenRouterImageModel
                ? { modalities: /gemini|gpt-|omni|claude/i.test(lowerModel) ? ['image', 'text'] : ['image'] }
                : {}),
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

      let usageStats: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
      let emittedTextOrThought = false;
      let emittedVisibleText = false;
      let lastFinishReason = '';
      const toolCallsMap = new Map<
        number,
        {
          id: string;
          type: 'function';
          function: { name: string; arguments: string };
          extra_content?: Record<string, unknown>;
        }
      >();
      const reasoningDetailsMap = new Map<string, Record<string, unknown>>();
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
            if (tcRaw.extra_content && typeof tcRaw.extra_content === 'object') {
              existing.extra_content = tcRaw.extra_content as Record<string, unknown>;
            }
            toolCallsMap.set(idx, existing);
          }
        }
        if (deltaOrMsg && Array.isArray(deltaOrMsg.reasoning_details)) {
          for (let ri = 0; ri < deltaOrMsg.reasoning_details.length; ri++) {
            const rdRaw = deltaOrMsg.reasoning_details[ri];
            if (!rdRaw || typeof rdRaw !== 'object') continue;
            const rd = rdRaw as Record<string, unknown>;
            const rType = typeof rd.type === 'string' ? rd.type : 'reasoning.text';
            const rIdx = typeof rd.index === 'number' ? rd.index : ri;
            const key = `${rType}:${rIdx}`;
            const prev = reasoningDetailsMap.get(key);
            if (!prev) {
              reasoningDetailsMap.set(key, { ...rd });
            } else {
              if (typeof rd.text === 'string') prev.text = `${typeof prev.text === 'string' ? prev.text : ''}${rd.text}`;
              if (typeof rd.summary === 'string') prev.summary = `${typeof prev.summary === 'string' ? prev.summary : ''}${rd.summary}`;
              if (typeof rd.data === 'string') prev.data = `${typeof prev.data === 'string' ? prev.data : ''}${rd.data}`;
              if (rd.signature !== undefined) prev.signature = rd.signature;
              if (rd.id !== undefined) prev.id = rd.id;
              if (rd.format !== undefined) prev.format = rd.format;
            }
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
          emittedVisibleText = true;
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

      const collectedReasoningDetails = Array.from(reasoningDetailsMap.values());

      if (collectedToolCalls.length > 0) {
        if (usageStats) {
          writeSse({ usage: usageStats });
        }
        writeSse({
          toolCalls: collectedToolCalls,
          ...(collectedReasoningDetails.length > 0 ? { reasoningDetails: collectedReasoningDetails } : {}),
        });
        writeSse({ done: true });
        res.end();
        return;
      }

      if (
        !emittedTextOrThought ||
        (!emittedVisibleText &&
          (lastFinishReason === 'length' ||
            lastFinishReason === 'malformed_function_call' ||
            lastFinishReason === 'error'))
      ) {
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
        text: text.slice(0, 450000),
        totalPages: result.totalPages,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'PDF-Text konnte nicht extrahiert werden.';
      res.status(422).json({ error: message });
    }
  });

}
