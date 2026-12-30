import { getConfiguredMaxToolRounds, getToolLimitSynthesisPrompt, getToolLimitFallbackNotice } from '../../../utils/terminalAutopilotTool';
import { defaultModelCapabilityRegistry } from '../../../core/models/ModelCapabilityRegistry';
import { CloudProviderId } from '../../../types/chat';
import { getFirebaseAuthHeaders } from '../../../firebase';
import { isNativeApp } from '../../secureKeyStore';
import { runNativeGeminiWebResearch, streamNativeExternalCloudChat, type OpenAiToolCall } from '../../nativeCloudClient';
import { resolveArchiveRecallRequest } from '../../memoryService';
import { CREATE_DOCUMENT_OPENAI_TOOL, CREATE_DOCUMENT_SYSTEM_HINT, generateDocumentAttachment, isPureImageGenerationModel } from '../../../utils/documentTool';
import { LOOKUP_KNOWLEDGE_OPENAI_TOOL, executeKnowledgeLookupTool, isKnowledgeLookupToolName } from '../../../utils/knowledgeLookupTool';
import { DELEGATE_MUSICIAN_OPENAI_TOOL, executeMusicianDelegationTool, isMusicianDelegationToolName } from '../../../utils/musicianDelegationTool';
import { RUN_TERMINAL_OPENAI_TOOL, executeTerminalAutopilotTool, isTerminalAutopilotToolName, isTerminalAutopilotUnlocked } from '../../../utils/terminalAutopilotTool';
import { PROJECT_INSPECTOR_OPENAI_TOOLS, PROJECT_INSPECTOR_SYSTEM_HINT, executeProjectInspectorTool, isProjectInspectorToolName, probeWorkbenchInspectorAvailable } from '../../../utils/projectInspectorTool';
import { CLOUD_PROVIDERS } from '../cloudModelCatalogData';
import { buildTextWithFileAttachments, extractPdfTextsForMessages, RECALL_CHAT_HISTORY_OPENAI_TOOL } from './LlmAttachmentHelper';
import { extractUrlsFromPrompt, type WebSourceRef } from '../LocalWebResearcher';
import { buildDynamicSystemPrompt } from '../SystemPromptBuilder';
import type { ILlmStreamProvider, LlmStreamContext } from './LlmStreamProviderTypes';

/**
 * OOP-Stream-Provider für externe Cloud-Engines (OpenAI, Anthropic, OpenRouter, Mistral)
 * über Server-Proxy oder Native-Direct inkl. Tool-Calls & lokaler Web-Recherche.
 */
export class ExternalCloudProvider implements ILlmStreamProvider {
  public readonly id = 'external-cloud';

  public async stream(ctx: LlmStreamContext): Promise<void> {
    const {
      profile,
      model,
      messages,
      memoryBlocks,
      allowArchiveAccess,
      onLoadArchiveMessages,
      systemPrompt,
      thinkingLevel,
      maxOutputTokens,
      forceImage,
      allowInspectorForCall,
      signal,
      callbacks,
      cloudTarget,
      isWebEnabled,
      startTime,
      lastUserMessage,
      hasCurrentPdf,
      currentModelName,
      currentProviderLabel,
      handoffInfo,
      shouldUseNativeDirect,
      state,
    } = ctx;

    if (!cloudTarget) return;

    let {
      firstTokenMs,
      accumulated,
      inThoughtBlock,
      generatedImageCount,
      localWebContext,
      localWebSources,
      mutableArchivedMessages,
      remoteArchiveFetchedInTurn,
    } = state;

    const syncState = () => {
      state.firstTokenMs = firstTokenMs;
      state.accumulated = accumulated;
      state.inThoughtBlock = inThoughtBlock;
      state.generatedImageCount = generatedImageCount;
      state.localWebContext = localWebContext;
      state.localWebSources = localWebSources;
      state.mutableArchivedMessages = mutableArchivedMessages;
      state.remoteArchiveFetchedInTurn = remoteArchiveFetchedInTurn;
    };

    try {

      const extProvider = cloudTarget.provider as Exclude<CloudProviderId, 'gemini'>;
      const extModel = cloudTarget.modelId;
      const providerMeta = CLOUD_PROVIDERS.find((p) => p.id === extProvider);
      const providerLabel = providerMeta?.shortName ?? extProvider;
      const useNativeDirectExt = await shouldUseNativeDirect(extProvider);

      let pdfTextMap: Map<string, string> | undefined;
      if (
        !useNativeDirectExt &&
        extProvider !== 'anthropic' &&
        messages.some((m) => m.attachments?.some((a) => a.mimeType === 'application/pdf'))
      ) {
        callbacks.onStatus?.('PDF-Text wird für das Cloud-Modell vorbereitet…');
        callbacks.onStep?.({ id: 'pdf-extract', label: 'PDF-Text extrahieren', status: 'active' });
        pdfTextMap = await extractPdfTextsForMessages(messages);
        callbacks.onStep?.({ id: 'pdf-extract', label: 'PDF-Text extrahiert', status: 'done' });
      }

      if (isWebEnabled && lastUserMessage?.content?.trim()) {
        const urls = extractUrlsFromPrompt(lastUserMessage.content);
        const query = lastUserMessage.content.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (urls.length > 0 || query) {
          callbacks.onStatus?.('Web-Recherche wird abgerufen…');
          callbacks.onStep?.({
            id: 'web-grounding',
            label: 'Web-Recherche läuft',
            detail: urls[0] || query.slice(0, 60),
            status: 'active',
          });
          try {
            if (useNativeDirectExt || isNativeApp()) {
              const webData = await runNativeGeminiWebResearch({
                urls,
                ...(query ? { query } : {}),
                signal,
              });
              localWebContext = webData.contextText.trim();
              localWebSources = webData.sources;
            } else {
              const authHeaders = await getFirebaseAuthHeaders();
              const webRes = await fetch('/api/web/research', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders },
                body: JSON.stringify({ urls, ...(query ? { query } : {}) }),
                signal,
              });
              const webCt = (webRes.headers.get('content-type') || '').toLowerCase();
              if (webRes.ok && webCt.includes('application/json')) {
                const webData = (await webRes.json()) as {
                  contextText?: string;
                  sources?: WebSourceRef[];
                };
                localWebContext = (webData.contextText || '').trim();
                localWebSources = Array.isArray(webData.sources) ? webData.sources : [];
              }
            }
          } catch {
            // Non-fatal web research failure
          }
          callbacks.onStep?.({
            id: 'web-grounding',
            label: localWebContext ? 'Web-Recherche abgeschlossen' : 'Keine zusätzlichen Web-Treffer',
            detail: localWebSources.length > 0 ? `${localWebSources.length} Quellen` : undefined,
            status: 'done',
          });
        }
      }

      const lastUserId = lastUserMessage?.id;
      const payloadMessages = messages.map((m) => {
        const baseText = buildTextWithFileAttachments(m, pdfTextMap);
        const isTargetLastUser = m.role === 'user' && m.id === lastUserId;
        const contentWithWeb =
          isTargetLastUser && localWebContext
            ? `${baseText}\n\n---\n[Aktuelle Web-Informationen (durch Matrixel-App abgerufen):]\n${localWebContext}\nNutze diese geprüften Informationen direkt für deine Antwort.`
            : baseText;
        return {
          role: m.role,
          content: contentWithWeb,
          attachments: (m.attachments ?? [])
            .filter(
              (a) =>
                (a.mimeType.startsWith('image/') ||
                  (extProvider === 'anthropic' && a.mimeType === 'application/pdf')) &&
                Boolean(a.dataBase64)
            )
            .map((a) => ({
              mimeType: a.mimeType,
              data: a.dataBase64,
              name: a.name,
            })),
        };
      });

      const isPureExtImageModel = isPureImageGenerationModel(extProvider, extModel);
      const extArchiveAllowed =
        allowArchiveAccess !== false &&
        (mutableArchivedMessages.length > 0 || Boolean(onLoadArchiveMessages));
      const supportsOpenAiTools = new Set([
        'openrouter',
        'openai',
        'mistral',
        'groq',
        'xai',
        'deepseek',
      ]).has(extProvider as string);
      let toolsEnabled = supportsOpenAiTools && !isPureExtImageModel;

      const baseExtSystemPrompt = buildDynamicSystemPrompt(systemPrompt, {
        webSearchEnabled: isWebEnabled,
        provider: 'openai-compatible',
        localWebContext,
        currentModelName,
        currentProviderLabel,
        switchedFromOtherModel: handoffInfo.switched,
      });
      const effectiveExtSystemPrompt =
        toolsEnabled && !isPureExtImageModel
          ? `${baseExtSystemPrompt}\n\n${CREATE_DOCUMENT_SYSTEM_HINT}`
          : baseExtSystemPrompt;

      const extMessages: Array<{
        role: 'user' | 'assistant' | 'system' | 'tool';
        content: string;
        attachments?: Array<{ mimeType: string; data: string; name: string }>;
        tool_calls?: OpenAiToolCall[];
        reasoning_details?: unknown[];
        tool_call_id?: string;
        name?: string;
      }> = payloadMessages.map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments,
      }));

      const executeRecallToolCalls = async (
        calls: OpenAiToolCall[],
        assistantDraftText: string,
        reasoningDetails?: unknown[]
      ) => {
        extMessages.push({
          role: 'assistant',
          content: assistantDraftText || '',
          tool_calls: calls,
          ...(Array.isArray(reasoningDetails) && reasoningDetails.length > 0
            ? { reasoning_details: reasoningDetails }
            : {}),
        });
        for (const tc of calls) {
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
            callbacks.onStatus?.('Ältere Originalnachrichten werden geladen…');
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
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: recallRes.transcript,
            });
          } else if (tc.function.name === 'create_document') {
            callbacks.onStep?.({
              id: 'doc-create',
              label: 'Dokument wird erstellt…',
              status: 'active',
            });
            callbacks.onStatus?.('Dokument wird erstellt…');
            const docAtt = await generateDocumentAttachment(parsedArgs);
            callbacks.onImage?.(docAtt);
            callbacks.onStep?.({
              id: 'doc-create',
              label: `Dokument erstellt (${docAtt.name})`,
              status: 'done',
            });
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: `Die Datei "${docAtt.name}" (${docAtt.mimeType}) wurde erfolgreich erstellt und direkt im Chat zum Download bereitgestellt.`,
            });
          } else if (isTerminalAutopilotToolName(tc.function.name)) {
            const termOut = await executeTerminalAutopilotTool(parsedArgs, callbacks, ctx.conversationId);
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: termOut,
            });
          } else if (isMusicianDelegationToolName(tc.function.name)) {
            const musOut = await executeMusicianDelegationTool(parsedArgs, callbacks);
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: musOut,
            });
          } else if (isKnowledgeLookupToolName(tc.function.name)) {
            const bibOut = await executeKnowledgeLookupTool(parsedArgs, callbacks);
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: bibOut,
            });
          } else if (isProjectInspectorToolName(tc.function.name)) {
            let inspectorArgs: Record<string, unknown> = {};
            try {
              const rawParsed = JSON.parse(tc.function.arguments || '{}');
              if (rawParsed && typeof rawParsed === 'object') {
                inspectorArgs = rawParsed as Record<string, unknown>;
              }
            } catch {
              // ignore malformed JSON
            }
            const inspectorOut = await executeProjectInspectorTool(
              tc.function.name,
              inspectorArgs,
              callbacks
            );
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: inspectorOut,
            });
          } else {
            extMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.function.name,
              content: 'Unbekanntes Tool.',
            });
          }
        }
      };

      const isToolUnsupportedErr = (status: number | undefined, msg: string): boolean =>
        status === 400 ||
        status === 404 ||
        status === 422 ||
        /\b(tool|tools|function|tool_choice|support)/i.test(msg);

      const inspectorAvailable =
        toolsEnabled && allowInspectorForCall ? await probeWorkbenchInspectorAvailable() : false;
      const effectiveSystemWithInspector =
        inspectorAvailable && !effectiveExtSystemPrompt.includes('search_project_code')
          ? `${effectiveExtSystemPrompt}\n\n${PROJECT_INSPECTOR_SYSTEM_HINT}`
          : effectiveExtSystemPrompt;
      const maxToolRounds = getConfiguredMaxToolRounds(isTerminalAutopilotUnlocked(ctx.conversationId));
      let forceFinalAnswerOnly = false;

      for (let round = 0; round < maxToolRounds; round++) {
        const isFinalSynthesisRound = forceFinalAnswerOnly || round >= maxToolRounds - 1;
        const roundTools = toolsEnabled
          ? [
              LOOKUP_KNOWLEDGE_OPENAI_TOOL,
              DELEGATE_MUSICIAN_OPENAI_TOOL,
              ...(isTerminalAutopilotUnlocked(ctx.conversationId) ? [RUN_TERMINAL_OPENAI_TOOL] : []),
              CREATE_DOCUMENT_OPENAI_TOOL,
              ...(extArchiveAllowed ? [RECALL_CHAT_HISTORY_OPENAI_TOOL] : []),
              ...(inspectorAvailable ? PROJECT_INSPECTOR_OPENAI_TOOLS : []),
            ]
          : undefined;

        if (useNativeDirectExt) {
          try {
            const nativeRes = await streamNativeExternalCloudChat({
              provider: extProvider,
              model: extModel,
              messages: extMessages,
              systemInstruction: effectiveSystemWithInspector,
              temperature: profile.temperature,
              thinkingLevel,
              supportsThinking: defaultModelCapabilityRegistry.resolve(cloudTarget.provider, cloudTarget.modelId).supportsThinking,
              ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
              isWebEnabled,
              localWebSources,
              hasLocalWebContext: Boolean(localWebContext),
              ...(roundTools ? { tools: roundTools } : {}),
              signal,
              callbacks,
            });
            if (nativeRes.toolCalls && nativeRes.toolCalls.length > 0 && round < maxToolRounds - 1) {
              await executeRecallToolCalls(nativeRes.toolCalls, nativeRes.assistantText ?? '');
              if (round + 1 >= maxToolRounds - 1) {
                forceFinalAnswerOnly = true;
              }
              continue;
            }
            if (!accumulated.trim() && (forceFinalAnswerOnly || (nativeRes.toolCalls && nativeRes.toolCalls.length > 0))) {
              accumulated = getToolLimitFallbackNotice().trim();
              callbacks.onToken(accumulated);
            }
            return;
          } catch (nativeErr: unknown) {
            if (signal.aborted) throw nativeErr;
            const status = (nativeErr as { httpStatus?: number })?.httpStatus;
            const msg = nativeErr instanceof Error ? nativeErr.message : '';
            if (roundTools && round === 0 && !accumulated.trim() && isToolUnsupportedErr(status, msg)) {
              toolsEnabled = false;
              continue;
            }
            throw nativeErr;
          }
        }

        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/cloud/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            provider: extProvider,
            model: extModel,
            messages: extMessages,
            systemInstruction: effectiveSystemWithInspector,
            temperature: profile.temperature,
            thinkingLevel,
            supportsThinking: defaultModelCapabilityRegistry.resolve(cloudTarget.provider, cloudTarget.modelId).supportsThinking,
            ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
            ...(roundTools
              ? {
                  tools: roundTools,
                  ...(isFinalSynthesisRound ? { toolChoice: 'none' } : {}),
                }
              : {}),
          }),
          signal,
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          const errMsg = errJson?.error || `${providerLabel} Fehler (HTTP ${res.status})`;
          if (
            roundTools &&
            round === 0 &&
            !accumulated.trim() &&
            isToolUnsupportedErr(res.status, errMsg)
          ) {
            toolsEnabled = false;
            continue;
          }
          throw new Error(errMsg);
        }

        const respContentType = (res.headers.get('content-type') || '').toLowerCase();
        if (respContentType.includes('text/html')) {
          throw new Error(
            `${providerLabel}: Server antwortete mit einer Webseite statt eines Antwort-Streams (ggf. abgelaufene Vorschau-Sitzung oder falscher Server ohne Backend).`
          );
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error(`Kein Stream von ${providerLabel} erhalten.`);

        const decoder = new TextDecoder();
        let buffer = '';
        let extUsage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
        let receivedAnySseEvent = false;
        let receivedDoneEvent = false;
        let roundToolCalls: OpenAiToolCall[] = [];
        let roundReasoningDetails: unknown[] | undefined;
        let roundAssistantText = '';
        let sseErrorHttpStatus: number | undefined;
        let extAttachmentCount = 0;

        const processClientSseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) return;
          let parsed: {
            status?: string;
            step?: {
              id: string;
              label: string;
              detail?: string;
              status: 'active' | 'done' | 'error';
            };
            image?: {
              id: string;
              name: string;
              mimeType: string;
              dataBase64: string;
            };
            thought?: string;
            text?: string;
            error?: string;
            httpStatus?: number;
            done?: boolean;
            toolCalls?: OpenAiToolCall[];
            reasoningDetails?: unknown[];
            usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
          };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            return;
          }
          receivedAnySseEvent = true;
          if (parsed.done) receivedDoneEvent = true;
          if (parsed.error) {
            sseErrorHttpStatus = parsed.httpStatus;
            throw new Error(parsed.error);
          }
          if (Array.isArray(parsed.toolCalls) && parsed.toolCalls.length > 0) {
            roundToolCalls = parsed.toolCalls;
          }
          if (Array.isArray(parsed.reasoningDetails) && parsed.reasoningDetails.length > 0) {
            roundReasoningDetails = parsed.reasoningDetails;
          }
          if (parsed.step) callbacks.onStep?.(parsed.step);
          if (parsed.status) callbacks.onStatus?.(parsed.status);
          if (parsed.image) {
            extAttachmentCount += 1;
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            callbacks.onImage?.({
              id: parsed.image.id,
              name: parsed.image.name,
              mimeType: parsed.image.mimeType,
              dataBase64: parsed.image.dataBase64,
              ...(parsed.image.mimeType.startsWith('image/')
                ? { previewUrl: `data:${parsed.image.mimeType};base64,${parsed.image.dataBase64}` }
                : {}),
            });
          }
          if (parsed.usage) extUsage = parsed.usage;
          if (parsed.thought) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
            }
            accumulated += parsed.thought;
            callbacks.onToken(accumulated);
          }
          if (parsed.text) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            if (inThoughtBlock) {
              accumulated += '\n</think>\n\n';
              inThoughtBlock = false;
            }
            callbacks.onStatus?.('Antwort wird geschrieben…');
            accumulated += parsed.text;
            roundAssistantText += parsed.text;
            callbacks.onToken(accumulated);
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              processClientSseLine(line);
            }
          }
          if (buffer.trim()) {
            processClientSseLine(buffer);
          }
        } catch (sseErr: unknown) {
          if (signal.aborted) throw sseErr;
          const msg = sseErr instanceof Error ? sseErr.message : '';
          if (
            roundTools &&
            round === 0 &&
            !accumulated.trim() &&
            isToolUnsupportedErr(sseErrorHttpStatus, msg)
          ) {
            toolsEnabled = false;
            continue;
          }
          throw sseErr;
        }

        if (roundToolCalls.length > 0 && !isFinalSynthesisRound) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          await executeRecallToolCalls(roundToolCalls, roundAssistantText, roundReasoningDetails);
          continue;
        }

        if (
          round > 0 &&
          !roundAssistantText.trim() &&
          extAttachmentCount === 0 &&
          !isFinalSynthesisRound
        ) {
          if (inThoughtBlock) {
            accumulated += '\n</think>\n\n';
            inThoughtBlock = false;
          }
          forceFinalAnswerOnly = true;
          continue;
        }

        if (inThoughtBlock) {
          accumulated += '\n</think>';
        }
        if (localWebSources.length > 0 && accumulated.trim() && !accumulated.includes('**Quellen:**')) {
          const sourceLines = localWebSources.map((s) => `- [${s.title}](${s.url})`).join('\n');
          accumulated += `\n\n**Quellen:**\n${sourceLines}`;
          callbacks.onToken(accumulated);
        }
        if (!accumulated.trim() && extAttachmentCount === 0) {
          if (round > 0 && (toolsEnabled || !forceFinalAnswerOnly)) {
            forceFinalAnswerOnly = true;
            toolsEnabled = false;
            continue;
          }
          if (!receivedAnySseEvent) {
            throw new Error(
              `${providerLabel}: Stream vom Matrixel-Server kam leer an (WLAN/Proxy/Verbindung prüfen).`
            );
          }
          if (!receivedDoneEvent) {
            throw new Error(
              `${providerLabel}: Verbindung zum Server wurde vor dem ersten Antwort-Text unterbrochen.`
            );
          }
          throw new Error(`${providerLabel} hat eine leere Antwort zurückgegeben.`);
        }

        const durationMs = Math.max(1, Math.round(performance.now() - startTime));
        const outCount = extUsage?.outputTokens;
        callbacks.onComplete(accumulated, {
          inputTokens: extUsage?.inputTokens,
          cachedInputTokens: extUsage?.cachedInputTokens,
          outputTokens: outCount,
          totalTokens: extUsage?.totalTokens,
          tokensPerSec:
            outCount && durationMs > 0
              ? Number((outCount / (durationMs / 1000)).toFixed(1))
              : undefined,
          durationMs,
          ttftMs: firstTokenMs,
          webSearchEnabled: isWebEnabled,
          groundingUsed: Boolean(localWebContext || localWebSources.length > 0),
        });
        return;
      }
    
    } finally {
      syncState();
    }
  }
}

export const defaultExternalCloudProvider = new ExternalCloudProvider();
