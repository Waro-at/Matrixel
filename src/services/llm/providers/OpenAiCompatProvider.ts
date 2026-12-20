import { type OpenAiToolCall } from '../../nativeCloudClient';
import { resolveArchiveRecallRequest } from '../../memoryService';
import { LOOKUP_KNOWLEDGE_OPENAI_TOOL, executeKnowledgeLookupTool, isKnowledgeLookupToolName } from '../../../utils/knowledgeLookupTool';
import { DELEGATE_MUSICIAN_OPENAI_TOOL, executeMusicianDelegationTool, isMusicianDelegationToolName } from '../../../utils/musicianDelegationTool';
import { RUN_TERMINAL_OPENAI_TOOL, executeTerminalAutopilotTool, isTerminalAutopilotToolName, isTerminalAutopilotUnlocked } from '../../../utils/terminalAutopilotTool';
import { PROJECT_INSPECTOR_OPENAI_TOOLS, PROJECT_INSPECTOR_SYSTEM_HINT, executeProjectInspectorTool, isProjectInspectorToolName, probeWorkbenchInspectorAvailable } from '../../../utils/projectInspectorTool';
import { fetchTarget, normalizeBaseUrl } from '../LocalEngineRouter';
import { buildTextWithFileAttachments, RECALL_CHAT_HISTORY_OPENAI_TOOL } from './LlmAttachmentHelper';
import type { ILlmStreamProvider, LlmStreamContext } from './LlmStreamProviderTypes';

/**
 * OOP-Stream-Provider für OpenAI-kompatible lokale Server (LM Studio, llama.cpp, vLLM)
 * inkl. Tool-Calls, Archiv-Recall & Streaming.
 */
export class OpenAiCompatProvider implements ILlmStreamProvider {
  public readonly id = 'openai-compatible';

  public async stream(ctx: LlmStreamContext): Promise<void> {
    const {
      profile,
      model,
      messages,
      memoryBlocks,
      allowArchiveAccess,
      onLoadArchiveMessages,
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
      mutableArchivedMessages,
      remoteArchiveFetchedInTurn,
    } = state;

    const syncState = () => {
      state.firstTokenMs = firstTokenMs;
      state.accumulated = accumulated;
      state.inThoughtBlock = inThoughtBlock;
      state.localWebContext = localWebContext;
      state.localWebSources = localWebSources;
      state.mutableArchivedMessages = mutableArchivedMessages;
      state.remoteArchiveFetchedInTurn = remoteArchiveFetchedInTurn;
    };

    try {
    const openAiMessages: Array<{
      role: 'system' | 'user' | 'assistant' | 'tool';
      content:
        | string
        | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
      tool_calls?: OpenAiToolCall[];
      tool_call_id?: string;
      name?: string;
    }> = [];

    const compatInspectorAvailable = allowInspectorForCall
      ? await probeWorkbenchInspectorAvailable()
      : false;
    const compatSystemPrompt =
      compatInspectorAvailable && !effectiveLocalSystemPrompt.includes('search_project_code')
        ? `${effectiveLocalSystemPrompt.trim()}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`.trim()
        : effectiveLocalSystemPrompt.trim();
    if (compatSystemPrompt) {
      openAiMessages.push({ role: 'system', content: compatSystemPrompt });
    }

    for (const m of messages) {
      const imageAtts = (m.attachments ?? []).filter(
        (a) => a.mimeType.startsWith('image/') && a.dataBase64
      );
      const baseBody = buildTextWithFileAttachments(m, pdfTextMap);
      const isTargetLastUser = m.role === 'user' && m.id === lastUserMessageId;
      const textBody = appendLocalWebContext(baseBody, isTargetLastUser);
      if (imageAtts.length > 0 && m.role === 'user') {
        openAiMessages.push({
          role: 'user',
          content: [
            ...imageAtts.map((img) => ({
              type: 'image_url' as const,
              image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
            })),
            { type: 'text' as const, text: textBody || 'Beschreibe dieses Bild.' },
          ],
        });
      } else {
        openAiMessages.push({ role: m.role, content: textBody });
      }
    }

    const cleanBase = normalizeBaseUrl(profile.baseUrl);
    const chatPath = cleanBase.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';

    const localRecallEnabled =
      allowArchiveAccess !== false &&
      (mutableArchivedMessages.length > 0 || Boolean(onLoadArchiveMessages));
    let localToolsEnabled = true;
    const maxCompatRounds = 18;
    let tokenApprox = 0;
    let startedOpenAiWriting = false;
    let openAiUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | undefined;

    for (let round = 0; round < maxCompatRounds; round++) {
      const activeToolDefs = [
        LOOKUP_KNOWLEDGE_OPENAI_TOOL,
        DELEGATE_MUSICIAN_OPENAI_TOOL,
        ...(isTerminalAutopilotUnlocked(ctx.conversationId) ? [RUN_TERMINAL_OPENAI_TOOL] : []),
        ...(localRecallEnabled ? [RECALL_CHAT_HISTORY_OPENAI_TOOL] : []),
        ...(compatInspectorAvailable ? PROJECT_INSPECTOR_OPENAI_TOOLS : []),
      ];
      const roundTools =
        localToolsEnabled && round < maxCompatRounds - 1 && activeToolDefs.length > 0
          ? activeToolDefs
          : undefined;

      const res = await fetchTarget(
        profile,
        chatPath,
        'POST',
        {
          model,
          messages: openAiMessages,
          temperature: profile.temperature,
          stream: true,
          stream_options: { include_usage: true },
          ...(roundTools ? { tools: roundTools, tool_choice: 'auto' } : {}),
        },
        signal
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (
          roundTools &&
          round === 0 &&
          !accumulated.trim() &&
          (res.status === 400 ||
            res.status === 404 ||
            res.status === 422 ||
            /\b(tool|tools|function|tool_choice|support)/i.test(errText))
        ) {
          localToolsEnabled = false;
          continue;
        }
        throw new Error(`Lokaler Server Fehler (HTTP ${res.status}): ${errText.slice(0, 240)}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Kein Stream vom lokalen Server erhalten.');

      const decoder = new TextDecoder();
      let buffer = '';
      let roundAssistantText = '';
      const roundToolCallsMap = new Map<number, OpenAiToolCall>();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{
                delta?: {
                  content?: string;
                  reasoning_content?: string;
                  tool_calls?: Array<{
                    index?: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
              }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
              error?: { message?: string };
            };
            if (parsed.error?.message) throw new Error(parsed.error.message);
            if (parsed.usage) {
              openAiUsage = parsed.usage;
            }
            const rawToolCalls = parsed.choices?.[0]?.delta?.tool_calls;
            if (Array.isArray(rawToolCalls)) {
              for (let i = 0; i < rawToolCalls.length; i++) {
                const tc = rawToolCalls[i];
                const idx = typeof tc.index === 'number' ? tc.index : i;
                const existing = roundToolCallsMap.get(idx) ?? {
                  id: tc.id || `call_${idx}`,
                  type: 'function' as const,
                  function: { name: '', arguments: '' },
                };
                if (tc.id) existing.id = tc.id;
                if (tc.function?.name) existing.function.name += tc.function.name;
                if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
                roundToolCallsMap.set(idx, existing);
              }
            }
            const reasoningDelta = parsed.choices?.[0]?.delta?.reasoning_content;
            if (reasoningDelta) {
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
              accumulated += reasoningDelta;
              callbacks.onToken(accumulated);
            }
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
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
              if (!startedOpenAiWriting) {
                startedOpenAiWriting = true;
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
              tokenApprox += 1;
              accumulated += delta;
              roundAssistantText += delta;
              callbacks.onToken(accumulated);
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      const collectedRoundTools = Array.from(roundToolCallsMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, tc]) => tc)
        .filter((tc) => Boolean(tc.function.name));

      if (collectedRoundTools.length > 0 && round < maxCompatRounds - 1) {
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        openAiMessages.push({
          role: 'assistant',
          content: roundAssistantText || '',
          tool_calls: collectedRoundTools,
        });
        for (const tc of collectedRoundTools) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = tc.function.arguments
              ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
              : {};
          } catch {
            parsedArgs = {};
          }
          if (tc.function.name === 'recall_chat_history') {
            callbacks.onStep?.({
              id: 'memory-recall',
              label: 'Originalverlauf wird durchsucht…',
              status: 'active',
            });
            let recallRes = resolveArchiveRecallRequest(
              mutableArchivedMessages,
              memoryBlocks,
              parsedArgs
            );
            if (!recallRes.found && onLoadArchiveMessages && !remoteArchiveFetchedInTurn) {
              remoteArchiveFetchedInTurn = true;
              try {
                const loaded = await onLoadArchiveMessages(parsedArgs);
                if (loaded.length > 0) {
                  mutableArchivedMessages = loaded;
                  recallRes = resolveArchiveRecallRequest(
                    mutableArchivedMessages,
                    memoryBlocks,
                    parsedArgs
                  );
                }
              } catch {
                // Keep local recall resolution
              }
            }
            callbacks.onStep?.({
              id: 'memory-recall',
              label: recallRes.found
                ? `Originalverlauf nachgeladen (${recallRes.reasonLabel})`
                : 'Archiv-Suche ohne Treffer',
              status: 'done',
            });
            if (recallRes.found && recallRes.recalledRange) {
              callbacks.onRecall?.(recallRes.recalledRange);
            }
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: recallRes.transcript,
            });
          } else if (isTerminalAutopilotToolName(tc.function.name)) {
            const termOut = await executeTerminalAutopilotTool(
              parsedArgs,
              {
                onStatus: callbacks.onStatus,
                onStep: callbacks.onStep,
              },
              ctx.conversationId
            );
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: termOut,
            });
          } else if (isMusicianDelegationToolName(tc.function.name)) {
            const musOut = await executeMusicianDelegationTool(parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: musOut,
            });
          } else if (isKnowledgeLookupToolName(tc.function.name)) {
            const bibOut = await executeKnowledgeLookupTool(parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: bibOut,
            });
          } else if (isProjectInspectorToolName(tc.function.name)) {
            const inspectorOut = await executeProjectInspectorTool(tc.function.name, parsedArgs, {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            });
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: inspectorOut,
            });
          } else {
            openAiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: 'Unbekanntes Tool.',
            });
          }
        }
        continue;
      }

      break;
    }

    if (inThoughtBlock) {
      accumulated += '\n</think>';
      inThoughtBlock = false;
    }

    if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
      const sourceLines = localWebSources
        .map((s) => `- [${s.title}](${s.url})`)
        .join('\n');
      accumulated += `\n\n**Quellen:**\n${sourceLines}`;
      callbacks.onToken(accumulated);
    }

    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));
    const finalOutputTokens = openAiUsage?.completion_tokens;
    const speedBase = finalOutputTokens ?? (tokenApprox > 3 ? tokenApprox : undefined);
    callbacks.onComplete(accumulated, {
      inputTokens: openAiUsage?.prompt_tokens,
      cachedInputTokens: openAiUsage?.prompt_tokens_details?.cached_tokens || undefined,
      outputTokens: finalOutputTokens,
      totalTokens: openAiUsage?.total_tokens,
      tokensPerSec:
        speedBase !== undefined
          ? Number((speedBase / (elapsedMs / 1000)).toFixed(1))
          : undefined,
      durationMs: elapsedMs,
      ttftMs: firstTokenMs,
      webSearchEnabled: isWebEnabled,
      groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
    });
    } finally {
      syncState();
    }
  }
}

export const defaultOpenAiCompatProvider = new OpenAiCompatProvider();
