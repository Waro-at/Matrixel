import { getConfiguredMaxToolRounds, getToolLimitSynthesisPrompt, getToolLimitFallbackNotice } from '../../../utils/terminalAutopilotTool';
import { terminalBrueckeClient } from '../../../modules/terminalBruecke/TerminalBrueckeClient';
function terminalAutopilotTarget() { return { target: terminalBrueckeClient.ziel, sshTarget: terminalBrueckeClient.piSsh }; }
import { isTerminalAutopilotUnlocked } from '../../../utils/terminalAutopilotTool';
import { defaultModelCapabilityRegistry } from '../../../core/models/ModelCapabilityRegistry';
import type { ChatMessage, RecalledRangeMetadata } from '../../../types/chat';
import { getFirebaseAuthHeaders } from '../../../firebase';
import { streamNativeGeminiChat } from '../../nativeCloudClient';
import { buildDynamicSystemPrompt } from '../SystemPromptBuilder';
import { buildTextWithFileAttachments } from './LlmAttachmentHelper';
import type { ILlmStreamProvider, LlmStreamContext } from './LlmStreamProviderTypes';

/**
 * OOP-Stream-Provider für direkte Gemini-Cloud-Aufrufe (Server-Proxy & Native-Direct inkl. Bildgenerierung).
 */
export class GeminiDirectProvider implements ILlmStreamProvider {
  public readonly id = 'gemini-direct';

  public async stream(ctx: LlmStreamContext): Promise<void> {
    const {
      profile,
      model,
      messages,
      archivedMessages,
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
      isWebEnabled,
      startTime,
      hasCurrentPdf,
      hasCurrentImages,
      currentModelName,
      currentProviderLabel,
      handoffInfo,
      shouldUseNativeDirect,
      state,
    } = ctx;

    let {
      firstTokenMs,
      accumulated,
      inThoughtBlock,
      generatedImageCount,
      geminiGroundingUsed,
      mutableArchivedMessages,
      remoteArchiveFetchedInTurn,
    } = state;

    const syncState = () => {
      state.firstTokenMs = firstTokenMs;
      state.accumulated = accumulated;
      state.inThoughtBlock = inThoughtBlock;
      state.generatedImageCount = generatedImageCount;
      state.geminiGroundingUsed = geminiGroundingUsed;
      state.mutableArchivedMessages = mutableArchivedMessages;
      state.remoteArchiveFetchedInTurn = remoteArchiveFetchedInTurn;
    };

    try {

      const isDirectImage =
        Boolean(forceImage) ||
        defaultModelCapabilityRegistry.isImageGenerationModel(model, 'gemini');
      const effectiveGeminiSystemPrompt = isDirectImage
        ? systemPrompt
        : buildDynamicSystemPrompt(systemPrompt, {
            webSearchEnabled: isWebEnabled,
            provider: 'gemini',
            currentModelName,
            currentProviderLabel,
            switchedFromOtherModel: handoffInfo.switched,
          });
      const prepLabel = hasCurrentPdf
        ? 'PDF-Dokument wird für Gemini vorbereitet'
        : hasCurrentImages
        ? 'Bildanhang wird für Gemini vorbereitet'
        : `Anfrage wird für ${model} vorbereitet`;
      callbacks.onStatus?.(`${prepLabel}…`);
      callbacks.onStep?.({ id: 'prepare', label: prepLabel, status: 'done' });

      const payloadMessages = messages.map((m) => ({
        role: m.role,
        content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
        attachments: (m.attachments ?? [])
          .filter(
            (a) =>
              (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
              Boolean(a.dataBase64)
          )
          .map((a) => ({
            mimeType: a.mimeType,
            data: a.dataBase64,
            name: a.name,
          })),
      }));

      // Keep all archived text & textContent files, and include newest binary files up to 18 MB
      let archivedBinaryBudget = 18 * 1024 * 1024;
      const archivedPayloadReverse = [...(archivedMessages ?? [])]
        .reverse()
        .map((m) => {
          const atts = (m.attachments ?? []).map((a) => {
            const isBinary =
              (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
              Boolean(a.dataBase64);
            let data = '';
            if (isBinary && a.dataBase64.length <= archivedBinaryBudget) {
              data = a.dataBase64;
              archivedBinaryBudget -= a.dataBase64.length;
            }
            return {
              mimeType: a.mimeType,
              data,
              name: a.name,
            };
          });
          return {
            msgIndex: m.msgIndex,
            role: m.role,
            content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
            attachments: atts,
          };
        });
      const archivedPayloadMessages =
        allowArchiveAccess === false ? [] : archivedPayloadReverse.reverse();

      if (await shouldUseNativeDirect('gemini')) {
        const formatArchivedForNative = (msgs: ChatMessage[]) => {
          let budget = 18 * 1024 * 1024;
          return [...msgs]
            .reverse()
            .map((m) => {
              const atts = (m.attachments ?? []).map((a) => {
                const isBinary =
                  (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') &&
                  Boolean(a.dataBase64);
                let data = '';
                if (isBinary && a.dataBase64.length <= budget) {
                  data = a.dataBase64;
                  budget -= a.dataBase64.length;
                }
                return { mimeType: a.mimeType, data, name: a.name };
              });
              return {
                msgIndex: m.msgIndex,
                role: m.role,
                content: buildTextWithFileAttachments(m, undefined, !isDirectImage),
                attachments: atts,
              };
            })
            .reverse();
        };

        await streamNativeGeminiChat({
          conversationId: ctx.conversationId,
          model,
          messages: payloadMessages,
          archivedMessages:
            archivedPayloadMessages.length > 0 ? archivedPayloadMessages : undefined,
          allowArchiveAccess: allowArchiveAccess !== false,
          onLoadArchiveMessages:
            allowArchiveAccess !== false && onLoadArchiveMessages
              ? async (args) => {
                  const loaded = await onLoadArchiveMessages(args);
                  return formatArchivedForNative(loaded);
                }
              : undefined,
          systemInstruction: effectiveGeminiSystemPrompt,
          thinkingLevel,
          forceImage,
          webSearchEnabled: isWebEnabled,
          projectInspectorEnabled: !isDirectImage && allowInspectorForCall,
          signal,
          callbacks,
        });
        return;
      }

      let geminiUsage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number } | undefined;

      const readGeminiSse = async (targetModel: string) => {
        const authHeaders = await getFirebaseAuthHeaders();
        const res = await fetch('/api/gemini/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel', ...authHeaders },
          body: JSON.stringify({
            model: targetModel,
            messages: payloadMessages,
            archivedMessages:
              archivedPayloadMessages.length > 0 ? archivedPayloadMessages : undefined,
            allowArchiveAccess: allowArchiveAccess !== false,
            systemInstruction: effectiveGeminiSystemPrompt,
            thinkingLevel,
            forceImage,
            webSearchEnabled: isWebEnabled,
            projectInspectorEnabled: !isDirectImage && allowInspectorForCall,
            terminalAutopilotEnabled: !isDirectImage && isTerminalAutopilotUnlocked(ctx.conversationId),
            terminalTarget: terminalAutopilotTarget(),
          }),
          signal,
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errJson?.error || `Serverfehler (HTTP ${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Kein Stream vom Server erhalten.');

        const decoder = new TextDecoder();
        let buffer = '';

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
            let parsed: {
              status?: string;
              step?: {
                id: string;
                label: string;
                detail?: string;
                status: 'active' | 'done' | 'error';
              };
              recalledRange?: RecalledRangeMetadata;
              model?: string;
              image?: {
                id: string;
                name: string;
                mimeType: string;
                dataBase64: string;
              };
              thought?: string;
              text?: string;
              error?: string;
              done?: boolean;
              groundingUsed?: boolean;
              usage?: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number };
            };
            try {
              parsed = JSON.parse(jsonStr);
            } catch {
              continue;
            }
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.model) {
              callbacks.onModelChange?.(parsed.model);
            }
            if (parsed.recalledRange) {
              callbacks.onRecall?.(parsed.recalledRange);
            }
            if (parsed.step) {
              if (parsed.step.id === 'web-grounding' && parsed.step.status === 'done') {
                geminiGroundingUsed = true;
              }
              callbacks.onStep?.(parsed.step);
            }
            if (parsed.status) {
              callbacks.onStatus?.(parsed.status);
            }
            if (parsed.image) {
              generatedImageCount += 1;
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
            if (parsed.groundingUsed) {
              geminiGroundingUsed = true;
            }
            if (parsed.usage) {
              geminiUsage = parsed.usage;
            }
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
              callbacks.onToken(accumulated);
            }
          }
        }
      };

      try {
        await readGeminiSse(model);
      } catch (streamErr: unknown) {
        if (signal.aborted) throw streamErr;
        const msg = streamErr instanceof Error ? streamErr.message.toLowerCase() : '';
        const isStreamDrop =
          msg.includes('input stream') ||
          msg.includes('chunked') ||
          msg.includes('network') ||
          msg.includes('terminated');

        if (accumulated.trim().length > 0 && isStreamDrop) {
          // Preserve partial answer instead of discarding it on tail stream close
        } else if (isStreamDrop && !accumulated.trim()) {
          const retryModel = model;
          if (retryModel !== model) {
            callbacks.onModelChange?.(retryModel);
            callbacks.onStatus?.(
              `Stream unterbrochen – verbinde direkt mit ${retryModel} neu…`
            );
            callbacks.onStep?.({
              id: 'retry',
              label: `Neuverbindung mit ${retryModel}`,
              status: 'active',
            });
          } else {
            callbacks.onStatus?.('Verbindung unterbrochen – verbinde neu…');
            callbacks.onStep?.({
              id: 'retry',
              label: 'Verbindung wird wiederhergestellt',
              status: 'active',
            });
          }
          accumulated = '';
          inThoughtBlock = false;
          await readGeminiSse(retryModel);
        } else {
          throw streamErr;
        }
      }

      if (inThoughtBlock) {
        accumulated += '\n</think>';
      }

      if (!accumulated.trim() && generatedImageCount === 0) {
        accumulated = getToolLimitFallbackNotice().trim();
        callbacks.onToken(accumulated);
      }

      const durationMs = Math.max(1, Math.round(performance.now() - startTime));
      const outCount = geminiUsage?.outputTokens;
      callbacks.onComplete(accumulated, {
        inputTokens: geminiUsage?.inputTokens,
        cachedInputTokens: geminiUsage?.cachedInputTokens,
        outputTokens: outCount,
        thinkingTokens: geminiUsage?.thinkingTokens,
        totalTokens: geminiUsage?.totalTokens,
        tokensPerSec:
          outCount && durationMs > 0
            ? Number((outCount / (durationMs / 1000)).toFixed(1))
            : undefined,
        durationMs,
        ttftMs: firstTokenMs,
        ...(isDirectImage
          ? {}
          : {
              webSearchEnabled: isWebEnabled,
              groundingUsed: geminiGroundingUsed,
            }),
      });
      return;
    
    } finally {
      syncState();
    }
  }
}

export const defaultGeminiDirectProvider = new GeminiDirectProvider();
