import { getConfiguredMaxToolRounds, getToolLimitSynthesisPrompt, getToolLimitFallbackNotice } from '../../utils/terminalAutopilotTool';
import { resolveNativeLiveGeminiCandidates } from './NativeCloudHelpers';
// Matrixel Native Cloud — Gemini Direct SSE Streamer
import { LOOKUP_KNOWLEDGE_GEMINI_DECLARATION } from '../../utils/knowledgeLookupTool';
import { DELEGATE_MUSICIAN_GEMINI_DECLARATION } from '../../utils/musicianDelegationTool';
import { RUN_TERMINAL_GEMINI_DECLARATION, isTerminalAutopilotUnlocked } from '../../utils/terminalAutopilotTool';
import {
  PROJECT_INSPECTOR_GEMINI_DECLARATIONS,
  PROJECT_INSPECTOR_SYSTEM_HINT,
  isProjectInspectorEnabled,
  probeWorkbenchInspectorAvailable,
} from '../../utils/projectInspectorTool';
import type { ThinkingDepth } from '../../types/chat';
import { nativeFetch } from '../nativeHttp';
import {
  CREATE_DOCUMENT_GEMINI_DECLARATION,
  CREATE_DOCUMENT_SYSTEM_HINT,
} from '../../utils/documentTool';
import {
  isDirectGeminiImageModel,
  GEMINI_REST_BASE,
  type NativeArchivedMessageInput,
  type NativeChatMessageInput,
  type NativeStreamCallbacks,
} from './nativeCloudTypes';
import {
  formatGeminiErrorMessage,
  readResponseTextLines,
  requireNativeKey,
} from './NativeCloudHelpers';
import {
  GENERATE_IMAGE_DECLARATION,
  RECALL_CHAT_HISTORY_DECLARATION,
  buildChatThinkingConfig,
  buildZeroThinkingConfig,
} from './NativeToolCallParser';
import { NativeGeminiImageExecutor } from './NativeGeminiImageExecutor';
import { NativeGeminiArchiveRecall } from './NativeGeminiArchiveRecall';
import { NativeGeminiToolExecutor } from './NativeGeminiToolExecutor';
import { GeminiToolBlockStreamBuffer } from './GeminiToolBlockStreamBuffer';

const geminiToolExecutor = new NativeGeminiToolExecutor();

export async function streamNativeGeminiChat(params: {
  conversationId?: string;
  model: string;
  messages: NativeChatMessageInput[];
  archivedMessages?: NativeArchivedMessageInput[];
  allowArchiveAccess?: boolean;
  onLoadArchiveMessages?: (args?: {
    fromMsgIndex?: number;
    toMsgIndex?: number;
    lastCount?: number;
    filename?: string;
    query?: string;
  }) => Promise<NativeArchivedMessageInput[]>;
  systemInstruction: string;
  thinkingLevel: ThinkingDepth;
  forceImage?: boolean;
  webSearchEnabled: boolean;
  projectInspectorEnabled?: boolean;
  signal: AbortSignal;
  callbacks: NativeStreamCallbacks;
}): Promise<void> {
  const {
    model: initialRequestedModel,
    messages,
    archivedMessages: rawArchivedMessages = [],
    allowArchiveAccess = true,
    onLoadArchiveMessages,
    systemInstruction,
    thinkingLevel,
    forceImage,
    webSearchEnabled,
    signal,
    callbacks,
  } = params;
  let archivedMessages = allowArchiveAccess ? rawArchivedMessages : [];
  let remoteArchiveLoadedInTurn = false;

  const apiKey = await requireNativeKey('gemini');
  const startTime = performance.now();
  let firstTokenMs: number | undefined;
  let accumulated = '';
  let inThoughtBlock = false;
  let generatedImageCount = 0;
  let groundingUsed = false;

  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const currentAttachments = lastUserMessage?.attachments ?? [];
  const currentPdfNames = currentAttachments
    .filter((a) => a.mimeType === 'application/pdf')
    .map((a) => a.name || 'Dokument.pdf');
  const currentImageAttachments = currentAttachments.filter(
    (a) => a.mimeType.startsWith('image/') && Boolean(a.data)
  );
  const hasCurrentPdf = currentPdfNames.length > 0;
  const hasCurrentImages = currentImageAttachments.length > 0;
  const model = initialRequestedModel.trim().replace(/^gemini:/i, '').replace(/^models\//i, '');
  if (!model) {
    throw new Error('Kein Modell ausgewählt. Bitte wähle im Modell-Wähler ein aktives Modell oder einen Dirigenten aus.');
  }
  const isDirectImage = Boolean(forceImage) || isDirectGeminiImageModel(model);

  let latestUsage:
    | { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number }
    | undefined;

  const imageExecutor = new NativeGeminiImageExecutor({
    apiKey,
    model,
    currentImageAttachments,
    hasCurrentImages,
    hasCurrentPdf,
    signal,
    onUsageUpdate: (u) => {
      latestUsage = {
        inputTokens: (latestUsage?.inputTokens ?? 0) + (u.inputTokens ?? 0),
        cachedInputTokens: latestUsage?.cachedInputTokens,
        outputTokens: (latestUsage?.outputTokens ?? 0) + (u.outputTokens ?? 0),
        thinkingTokens: latestUsage?.thinkingTokens,
        totalTokens: (latestUsage?.totalTokens ?? 0) + (u.totalTokens ?? 0),
      };
    },
    callbacks,
    startTime,
  });

  if (isDirectImage) {
    await imageExecutor.runDirectImageMode(lastUserMessage?.content ?? '');
    return;
  }

  const archiveRecall = new NativeGeminiArchiveRecall(archivedMessages);

  const connectLabel = hasCurrentPdf
    ? `PDF „${currentPdfNames[0]}“ direkt an ${model} senden`
    : hasCurrentImages
    ? `Bildanhang direkt an ${model} senden`
    : `Direkt mit ${model} verbinden`;
  callbacks.onStatus?.(`${connectLabel}…`);
  callbacks.onStep?.({ id: 'connect', label: connectLabel, status: 'active' });

  const initialContents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts: Array<Record<string, unknown>> = [];
      for (const att of m.attachments ?? []) {
        if ((att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') && att.data) {
          parts.push({
            inlineData: { mimeType: att.mimeType, data: att.data },
          });
        }
      }
      if (m.content) {
        parts.push({ text: m.content });
      } else if (parts.length > 0) {
        parts.push({ text: 'Analysiere diesen Anhang.' });
      }
      return {
        role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts,
      };
    });

  const inspectorAvailable =
    params.projectInspectorEnabled !== false && isProjectInspectorEnabled()
      ? await probeWorkbenchInspectorAvailable()
      : false;

  const hints: string[] = [];
  if (webSearchEnabled) {
    hints.push(
      'Web-Recherche & Links: Du hast JETZT Zugriff auf echte Google-Suche (`googleSearch`) und URL-Kontext (`urlContext`). Nutze sie aktiv bei aktuellen Fakten, Preisen oder Links.'
    );
  }
  hints.push(
    'Bildanzeige: Du hast Zugriff auf `generate_image`, um Bilder zu erzeugen oder zu bearbeiten. Rufe bei Bildwünschen ausschließlich `generate_image` auf und gib keine erfundenen Bild-URLs als Text aus.'
  );
  hints.push(CREATE_DOCUMENT_SYSTEM_HINT);
  if (archiveRecall.getArchivedMessages().length > 0 || (allowArchiveAccess && Boolean(onLoadArchiveMessages))) {
    hints.push(
      'Originalverlauf & Dateien: Über `recall_chat_history` kannst du komprimierte Chat-Abschnitte [Msg X-Y] sowie hochgeladene Dateien, PDFs und Bilder im Original nachladen.'
    );
  }
  if (inspectorAvailable && !systemInstruction.includes('search_project_code')) {
    hints.push(PROJECT_INSPECTOR_SYSTEM_HINT);
  }
  const capabilityHint = `Hinweise zu deinen Tools in Matrixel: ${hints
    .map((h, i) => `${i + 1}) ${h}`)
    .join(' ')}`;
  const baseInstruction = systemInstruction.trim();
  const defaultSystemInstruction = baseInstruction
    ? `${baseInstruction}\n\n${capabilityHint}`
    : capabilityHint;

  const turnContents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> =
    initialContents;
  const groundingSources = new Map<string, string>();
  let emittedGroundingStep = false;
  let disableImageNextRound = false;
  let disableToolsNextRound = false;
  let followUpInstructionOverride: string | undefined;
  let completedRoundsUsage = latestUsage;
  let forceLowThinkingNextRound = false;
  let activeRoundModel = model;
  let recoveryTriggered = false;
  let startedAnswering = false;
  const lastUserPromptText = lastUserMessage?.content ?? '';

  const termAutopilotActive = isTerminalAutopilotUnlocked(params.conversationId);
  const maxToolRounds = getConfiguredMaxToolRounds(termAutopilotActive);
  try {
    for (let round = 0; round < maxToolRounds; round++) {
      if (signal.aborted) break;

      const effectiveDisableTools =
        disableToolsNextRound || (inspectorAvailable && round >= maxToolRounds - 1);
      const fnDecls: Array<Record<string, unknown>> = [];
      if (!effectiveDisableTools) {
        if (!disableImageNextRound) {
          fnDecls.push(GENERATE_IMAGE_DECLARATION);
        }
        fnDecls.push(CREATE_DOCUMENT_GEMINI_DECLARATION);
        fnDecls.push(LOOKUP_KNOWLEDGE_GEMINI_DECLARATION);
        fnDecls.push(DELEGATE_MUSICIAN_GEMINI_DECLARATION);
        if (isTerminalAutopilotUnlocked(params.conversationId)) {
          fnDecls.push(RUN_TERMINAL_GEMINI_DECLARATION);
        }
        if (inspectorAvailable) {
          fnDecls.push(...PROJECT_INSPECTOR_GEMINI_DECLARATIONS);
        }
        if (
          archiveRecall.getArchivedMessages().length > 0 ||
          (allowArchiveAccess && Boolean(onLoadArchiveMessages))
        ) {
          fnDecls.push(RECALL_CHAT_HISTORY_DECLARATION);
        }
      }

      const roundTools: Array<Record<string, unknown>> = [];
      if (!disableToolsNextRound && webSearchEnabled && !followUpInstructionOverride) {
        roundTools.push({ googleSearch: {} }, { urlContext: {} });
      }
      if (fnDecls.length > 0) {
        roundTools.push({ functionDeclarations: fnDecls });
      }

      const thinkingCfg = forceLowThinkingNextRound
        ? buildZeroThinkingConfig(activeRoundModel)
        : buildChatThinkingConfig(activeRoundModel, thinkingLevel);

      const requestBody: Record<string, unknown> = {
        contents: turnContents,
        systemInstruction: {
          parts: [{ text: followUpInstructionOverride ?? defaultSystemInstruction }],
        },
        ...(thinkingCfg ? { generationConfig: { thinkingConfig: thinkingCfg } } : {}),
        ...(roundTools.length > 0
          ? {
              tools: roundTools,
              toolConfig: { includeServerSideToolInvocations: true },
            }
          : {}),
      };

      const res = await nativeFetch(`${GEMINI_REST_BASE}/${activeRoundModel}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${errText}`);
      }

      if (round === 0) {
        callbacks.onStep?.({ id: 'connect', label: connectLabel, status: 'done' });
        callbacks.onStep?.({
          id: 'analyze',
          label: `${activeRoundModel} verarbeitet Anfrage`,
          status: 'active',
        });
      }

      let roundUsage: typeof latestUsage;
      const rawModelParts: Array<Record<string, unknown>> = [];
      const detectedFunctionCalls: Array<{
        id?: string;
        name?: string;
        args?: Record<string, unknown>;
      }> = [];
      let roundTextEmitted = '';
      let roundThoughtEmitted = '';

      const emitAnswerText = (chunkText: string) => {
        if (!chunkText) return;
        roundTextEmitted += chunkText;
        if (firstTokenMs === undefined) {
          firstTokenMs = Math.round(performance.now() - startTime);
        }
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        if (!startedAnswering) {
          startedAnswering = true;
          callbacks.onStep?.({
            id: 'writing',
            label: 'Antwort wird formuliert',
            status: 'active',
          });
          callbacks.onStatus?.('Antwort wird geschrieben…');
        }
        accumulated += chunkText;
        callbacks.onToken(accumulated);
      };

      const toolBlockBuffer = new GeminiToolBlockStreamBuffer(
        disableImageNextRound,
        lastUserPromptText,
        emitAnswerText
      );

      const processGeminiChunk = (chunk: {
        error?: { message?: string };
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              thought?: boolean;
              functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
              thoughtSignature?: string;
            }>;
          };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
          };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          cachedContentTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
          totalTokenCount?: number;
        };
      }) => {
        if (chunk.error?.message) {
          throw new Error(chunk.error.message);
        }
        if (chunk.usageMetadata) {
          roundUsage = {
            inputTokens: chunk.usageMetadata.promptTokenCount ?? roundUsage?.inputTokens ?? 0,
            cachedInputTokens: chunk.usageMetadata.cachedContentTokenCount ?? roundUsage?.cachedInputTokens ?? 0,
            outputTokens: chunk.usageMetadata.candidatesTokenCount ?? roundUsage?.outputTokens ?? 0,
            thinkingTokens: chunk.usageMetadata.thoughtsTokenCount ?? roundUsage?.thinkingTokens ?? 0,
            totalTokens: chunk.usageMetadata.totalTokenCount ?? roundUsage?.totalTokens ?? 0,
          };
          const sumCached = (completedRoundsUsage?.cachedInputTokens ?? 0) + (roundUsage.cachedInputTokens ?? 0);
          latestUsage = {
            inputTokens: (completedRoundsUsage?.inputTokens ?? 0) + (roundUsage.inputTokens ?? 0),
            cachedInputTokens: sumCached > 0 ? sumCached : undefined,
            outputTokens: (completedRoundsUsage?.outputTokens ?? 0) + (roundUsage.outputTokens ?? 0),
            thinkingTokens:
              (completedRoundsUsage?.thinkingTokens ?? 0) + (roundUsage.thinkingTokens ?? 0),
            totalTokens: (completedRoundsUsage?.totalTokens ?? 0) + (roundUsage.totalTokens ?? 0),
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
            groundingUsed = true;
            if (!emittedGroundingStep) {
              emittedGroundingStep = true;
              callbacks.onStep?.({
                id: 'web-grounding',
                label: 'Websuche & Quellenprüfung genutzt',
                detail: `${groundingSources.size} Quelle${groundingSources.size > 1 ? 'n' : ''}`,
                status: 'done',
              });
            }
          }
        }

        const parts = chunk.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          rawModelParts.push(part as unknown as Record<string, unknown>);
          if (part.functionCall) {
            detectedFunctionCalls.push({
              id: part.functionCall.id,
              name: part.functionCall.name,
              args: part.functionCall.args ?? {},
            });
            continue;
          }
          if (!part.text) continue;
          if (part.thought) {
            if (firstTokenMs === undefined) {
              firstTokenMs = Math.round(performance.now() - startTime);
            }
            roundThoughtEmitted += part.text;
            if (!inThoughtBlock) {
              accumulated += '<think>\n';
              inThoughtBlock = true;
              callbacks.onStep?.({
                id: 'thinking',
                label: 'Modell denkt nach',
                status: 'active',
              });
              callbacks.onStatus?.('Modell denkt nach…');
            }
            accumulated += part.text;
            callbacks.onToken(accumulated);
          } else {
            toolBlockBuffer.push(part.text);
          }
        }
      };

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
        const rawJson = (await res.json()) as unknown;
        const arr = Array.isArray(rawJson) ? rawJson : [rawJson];
        for (const item of arr) {
          if (item && typeof item === 'object') {
            processGeminiChunk(item as Parameters<typeof processGeminiChunk>[0]);
          }
        }
      } else {
        await readResponseTextLines(res, (rawLine) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') return;
          try {
            const parsed = JSON.parse(jsonStr) as Parameters<typeof processGeminiChunk>[0];
            processGeminiChunk(parsed);
          } catch (err) {
            if (err instanceof Error && !err.message.includes('JSON')) {
              throw err;
            }
          }
        });
      }

      toolBlockBuffer.finalize();

      if (roundUsage) {
        completedRoundsUsage = latestUsage;
      }


      const toolRoundRes = await geminiToolExecutor.executeRound({
        conversationId: params.conversationId,
        detectedFunctionCalls,
        syntheticImageCalls: toolBlockBuffer.syntheticImageCalls,
        rawModelParts,
        roundTextEmitted,
        baseInstruction,
        lastUserPromptText,
        hasCurrentPdf,
        signal,
        callbacks,
        archiveRecall,
        imageExecutor,
        onLoadArchiveMessages,
        remoteArchiveLoadedInTurn,
        generatedImageCount,
        emitAnswerText,
        turnContents,
      });
      remoteArchiveLoadedInTurn = toolRoundRes.remoteArchiveLoadedInTurn;
      generatedImageCount = toolRoundRes.generatedImageCount;
      if (toolRoundRes.disableImageNextRound) disableImageNextRound = true;
      if (toolRoundRes.followUpInstructionOverride) {
        followUpInstructionOverride = toolRoundRes.followUpInstructionOverride;
      }
      if (toolRoundRes.shouldContinue) {
        completedRoundsUsage = latestUsage;
        continue;
      }

      if (
        !roundTextEmitted.trim() &&
        !toolRoundRes.hadAnyTools &&
        !recoveryTriggered &&
        !signal.aborted
      ) {
        recoveryTriggered = true;
        if (inThoughtBlock) {
          accumulated += '\n</think>\n\n';
          inThoughtBlock = false;
        }
        const nextRecoveryModel = activeRoundModel;
        if (nextRecoveryModel !== activeRoundModel) {
          activeRoundModel = nextRecoveryModel;
          callbacks.onModelChange?.(activeRoundModel);
          callbacks.onStep?.({
            id: 'fallback',
            label: `Automatische Fertigstellung mit ${activeRoundModel}`,
            status: 'done',
          });
        }
        callbacks.onStatus?.('Antwort wird ausformuliert…');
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

    if (inThoughtBlock) {
      accumulated += '\n</think>';
      inThoughtBlock = false;
    }

    if (groundingSources.size > 0 && !signal.aborted) {
      const sourceLines = [...groundingSources.entries()]
        .slice(0, 6)
        .map(([uri, title]) => `- [${title}](${uri})`)
        .join('\n');
      accumulated += `\n\n**Quellen:**\n${sourceLines}`;
      callbacks.onToken(accumulated);
    }

    if (!accumulated.trim() && generatedImageCount === 0) {
      accumulated = getToolLimitFallbackNotice().trim();
      callbacks.onToken(accumulated);
    }

    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    const outCount = latestUsage?.outputTokens;
    callbacks.onComplete(accumulated, {
      inputTokens: latestUsage?.inputTokens,
      cachedInputTokens: latestUsage?.cachedInputTokens,
      outputTokens: outCount,
      thinkingTokens: latestUsage?.thinkingTokens,
      totalTokens: latestUsage?.totalTokens,
      tokensPerSec:
        outCount && durationMs > 0
          ? Number((outCount / (durationMs / 1000)).toFixed(1))
          : undefined,
      durationMs,
      ttftMs: firstTokenMs,
      webSearchEnabled,
      groundingUsed,
    });
  } catch (err: unknown) {
    if (signal.aborted) throw err;
    throw new Error(
      formatGeminiErrorMessage(err, {
        hasCurrentPdf,
        isImageRequest: isDirectImage,
        requestedModel: model,
      })
    );
  }
}


