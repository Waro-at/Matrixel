import { loadCacheCompressionPrefs } from '../../../utils/cacheManager';
import { MessageMetrics } from '../../../types/chat';
import { PROJECT_INSPECTOR_OPENAI_TOOLS, PROJECT_INSPECTOR_SYSTEM_HINT, executeProjectInspectorTool, isProjectInspectorToolName, probeWorkbenchInspectorAvailable } from '../../../utils/projectInspectorTool';
import { fetchTarget } from '../LocalEngineRouter';
import { buildTextWithFileAttachments } from './LlmAttachmentHelper';
import type { ILlmStreamProvider, LlmStreamContext } from './LlmStreamProviderTypes';

/**
 * OOP-Stream-Provider für lokale Ollama-Server (inkl. Tool-Calls, Thinking & Streaming).
 */
export class OllamaStreamProvider implements ILlmStreamProvider {
  public readonly id = 'ollama';

  public async stream(ctx: LlmStreamContext): Promise<void> {
    const {
      profile,
      model,
      messages,
      thinkingLevel,
      maxOutputTokens,
      allowInspectorForCall,
      signal,
      callbacks,
      isWebEnabled,
      startTime,
      localPrep,
      state,
    } = ctx;

    if (!localPrep) return;
    const {
      pdfTextMap,
      effectiveLocalSystemPrompt,
      lastUserMessageId,
      appendLocalWebContext,
    } = localPrep;

    let {
      firstTokenMs,
      accumulated,
      inThoughtBlock,
      localWebContext,
      localWebSources,
    } = state;

    const syncState = () => {
      state.firstTokenMs = firstTokenMs;
      state.accumulated = accumulated;
      state.inThoughtBlock = inThoughtBlock;
      state.localWebContext = localWebContext;
      state.localWebSources = localWebSources;
    };

    try {

      type OllamaToolCall = {
        function?: { name?: string; arguments?: Record<string, unknown> | string };
      };
      const ollamaInspectorAvailable = allowInspectorForCall
        ? await probeWorkbenchInspectorAvailable()
        : false;
      const ollamaSystemContent =
        ollamaInspectorAvailable && !effectiveLocalSystemPrompt.includes('search_project_code')
          ? `${effectiveLocalSystemPrompt.trim()}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`.trim()
          : effectiveLocalSystemPrompt.trim();

      const ollamaMessages: Array<{
        role: 'system' | 'user' | 'assistant' | 'tool';
        content: string;
        images?: string[];
        tool_calls?: OllamaToolCall[];
        tool_name?: string;
      }> = [];

      if (ollamaSystemContent) {
        ollamaMessages.push({ role: 'system', content: ollamaSystemContent });
      }

      for (const m of messages) {
        const images = (m.attachments ?? [])
          .filter((a) => a.mimeType.startsWith('image/') && a.dataBase64)
          .map((a) => a.dataBase64);
        const baseContent = buildTextWithFileAttachments(m, pdfTextMap);
        const isTargetLastUser = m.role === 'user' && m.id === lastUserMessageId;
        ollamaMessages.push({
          role: m.role,
          content: appendLocalWebContext(baseContent, isTargetLastUser),
          ...(images.length > 0 ? { images } : {}),
        });
      }

      let ollamaToolsEnabled = ollamaInspectorAvailable;
      const maxOllamaRounds = ollamaInspectorAvailable ? 4 : 1;
      let metrics: MessageMetrics | undefined;
      let startedLocalWriting = false;
      let doneReason: string | undefined;

      for (let ollamaRound = 0; ollamaRound < maxOllamaRounds; ollamaRound++) {
        if (signal.aborted) break;
        const useOllamaTools = ollamaToolsEnabled && ollamaRound < maxOllamaRounds - 1;
        const res = await fetchTarget(
          profile,
          '/api/chat',
          'POST',
          {
            model,
            messages: ollamaMessages,
            stream: true,
            ...(useOllamaTools ? { tools: PROJECT_INSPECTOR_OPENAI_TOOLS } : {}),
            keep_alive: `${Math.max(1, loadCacheCompressionPrefs().ttlMinutes)}m`,
            options: {
              temperature: profile.temperature,
              ...(profile.numCtx > 0 ? { num_ctx: profile.numCtx } : {}),
            },
          },
          signal
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          if (
            useOllamaTools &&
            ollamaRound === 0 &&
            !accumulated.trim() &&
            (res.status === 400 || /\b(tool|tools|function|support)/i.test(errText))
          ) {
            ollamaToolsEnabled = false;
            ollamaRound = -1;
            continue;
          }
          throw new Error(`Ollama Fehler (HTTP ${res.status}): ${errText.slice(0, 240)}`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Kein Stream von Ollama erhalten.');

        const decoder = new TextDecoder();
        let buffer = '';
        let roundOllamaContent = '';
        const roundOllamaToolCalls: OllamaToolCall[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const chunk = JSON.parse(trimmed) as {
              message?: {
                content?: string;
                thinking?: string;
                tool_calls?: OllamaToolCall[];
              };
              done?: boolean;
              done_reason?: string;
              error?: string;
              eval_count?: number;
              eval_duration?: number;
              prompt_eval_count?: number;
            };
            if (chunk.error) throw new Error(chunk.error);
            if (Array.isArray(chunk.message?.tool_calls)) {
              roundOllamaToolCalls.push(...chunk.message.tool_calls);
            }
            if (chunk.message?.content) {
              roundOllamaContent += chunk.message.content;
            }
          if (chunk.message?.thinking) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
              callbacks.onStep?.({
                id: 'local-wait',
                label: `${model} verarbeitet Anfrage`,
                status: 'done',
              });
              callbacks.onStep?.({
                id: 'local-think',
                label: 'Modell denkt nach',
                status: 'active',
              });
              callbacks.onStatus?.('Modell denkt nach…');
            }
            accumulated += chunk.message.thinking;
            callbacks.onToken(accumulated);
          }
          if (chunk.message?.content) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (inThoughtBlock) {
              accumulated += '\n</think>\n\n';
              inThoughtBlock = false;
              callbacks.onStep?.({
                id: 'local-think',
                label: 'Modell denkt nach',
                status: 'done',
              });
            }
            if (!startedLocalWriting) {
              startedLocalWriting = true;
              callbacks.onStep?.({
                id: 'local-wait',
                label: `${model} verarbeitet Anfrage`,
                status: 'done',
              });
              callbacks.onStep?.({
                id: 'local-write',
                label: 'Antwort wird geschrieben',
                status: 'active',
              });
              callbacks.onStatus?.('Antwort wird geschrieben…');
            }
            accumulated += chunk.message.content;
            callbacks.onToken(accumulated);
          }
          if (chunk.done) {
            doneReason = chunk.done_reason;
            const tps =
              chunk.eval_count && chunk.eval_duration
                ? Number((chunk.eval_count / (chunk.eval_duration / 1e9)).toFixed(1))
                : undefined;
            const inputTokens = chunk.prompt_eval_count;
            const outputTokens = chunk.eval_count;
            metrics = {
              inputTokens,
              outputTokens,
              tokensPerSec: tps,
              totalTokens:
                inputTokens !== undefined || outputTokens !== undefined
                  ? (inputTokens ?? 0) + (outputTokens ?? 0)
                  : undefined,
              durationMs: Math.max(1, Math.round(performance.now() - startTime)),
              ttftMs: firstTokenMs,
            };
          }
        }
        }

        const ollamaInspectorCalls = roundOllamaToolCalls.filter((tc) =>
          isProjectInspectorToolName(tc.function?.name || '')
        );
        if (
          ollamaInspectorCalls.length > 0 &&
          ollamaRound < maxOllamaRounds - 1 &&
          !signal.aborted
        ) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          ollamaMessages.push({
            role: 'assistant',
            content: roundOllamaContent,
            tool_calls: roundOllamaToolCalls,
          });
          for (const tc of ollamaInspectorCalls) {
            const fnName = tc.function?.name || '';
            let parsedArgs: Record<string, unknown> = {};
            const rawArgs = tc.function?.arguments;
            if (typeof rawArgs === 'string') {
              try {
                parsedArgs = JSON.parse(rawArgs) as Record<string, unknown>;
              } catch {
                parsedArgs = {};
              }
            } else if (rawArgs && typeof rawArgs === 'object') {
              parsedArgs = rawArgs;
            }
            const toolOut = await executeProjectInspectorTool(fnName, parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            ollamaMessages.push({
              role: 'tool',
              tool_name: fnName,
              content: toolOut,
            });
          }
          continue;
        }
        break;
      }

      if (inThoughtBlock) {
        accumulated += '\n</think>';
        inThoughtBlock = false;
        if (!startedLocalWriting) {
          if (doneReason === 'length') {
            const limitText =
              profile.numCtx > 0
                ? `${profile.numCtx.toLocaleString('de-DE')} Tokens`
                : 'Modelfile-Limit';
            accumulated += `\n\n⚠️ *Die Antwort wurde während des Nachdenkens beendet, weil das Kontextfenster (${limitText}) voll war. Tipp: Stelle in den Einstellungen das Kontextfenster auf „Modell-Standard“ oder 32.768 Tokens bzw. starte einen neuen Chat.*`;
          } else {
            accumulated +=
              '\n\n⚠️ *Das Modell hat nur einen Gedankengang erzeugt und danach keine finale Antwort ausgegeben.*';
          }
        }
      }

      if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
        const sourceLines = localWebSources
          .map((s) => `- [${s.title}](${s.url})`)
          .join('\n');
        accumulated += `\n\n**Quellen:**\n${sourceLines}`;
        callbacks.onToken(accumulated);
      }

      callbacks.onComplete(accumulated, {
        ...(metrics ?? {
          durationMs: Math.max(1, Math.round(performance.now() - startTime)),
          ttftMs: firstTokenMs,
        }),
        webSearchEnabled: isWebEnabled,
        groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
      });
      return;
    
    } finally {
      syncState();
    }
  }
}

export const defaultOllamaStreamProvider = new OllamaStreamProvider();
