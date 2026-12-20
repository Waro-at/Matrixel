// Matrixel Native Cloud — Gemini Tool-Runden-Ausführung (Inspector, Archiv-Recall, Bild & Dokument)
import { executeKnowledgeLookupTool, isKnowledgeLookupToolName } from '../../utils/knowledgeLookupTool';
import { executeMusicianDelegationTool, isMusicianDelegationToolName } from '../../utils/musicianDelegationTool';
import { RUN_TERMINAL_TOOL_NAME, executeTerminalAutopilotTool, isTerminalAutopilotToolName } from '../../utils/terminalAutopilotTool';
import { executeProjectInspectorTool, isProjectInspectorToolName } from '../../utils/projectInspectorTool';
import { generateDocumentAttachment } from '../../utils/documentTool';
import type {
  NativeArchivedMessageInput,
  NativeStreamCallbacks,
} from './nativeCloudTypes';
import type { NativeGeminiArchiveRecall } from './NativeGeminiArchiveRecall';
import { formatGeminiErrorMessage } from './NativeCloudHelpers';
import type { NativeGeminiImageExecutor } from './NativeGeminiImageExecutor';

export interface DetectedGeminiFunctionCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

export interface GeminiToolRoundInput {
  conversationId?: string;
  detectedFunctionCalls: DetectedGeminiFunctionCall[];
  syntheticImageCalls: Array<{ prompt: string; aspectRatio: string }>;
  rawModelParts: Array<Record<string, unknown>>;
  roundTextEmitted: string;
  baseInstruction: string;
  lastUserPromptText: string;
  hasCurrentPdf: boolean;
  signal: AbortSignal;
  callbacks: NativeStreamCallbacks;
  archiveRecall: NativeGeminiArchiveRecall;
  imageExecutor: NativeGeminiImageExecutor;
  onLoadArchiveMessages?: (args?: {
    fromMsgIndex?: number;
    toMsgIndex?: number;
    lastCount?: number;
    filename?: string;
    query?: string;
  }) => Promise<NativeArchivedMessageInput[]>;
  remoteArchiveLoadedInTurn: boolean;
  generatedImageCount: number;
  emitAnswerText: (text: string) => void;
  turnContents: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
}

export interface GeminiToolRoundResult {
  shouldContinue: boolean;
  remoteArchiveLoadedInTurn: boolean;
  generatedImageCount: number;
  disableImageNextRound: boolean;
  followUpInstructionOverride?: string;
  hadAnyTools: boolean;
}

export class NativeGeminiToolExecutor {
  async executeRound(input: GeminiToolRoundInput): Promise<GeminiToolRoundResult> {
    const {
      detectedFunctionCalls,
      syntheticImageCalls,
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
      emitAnswerText,
      turnContents,
    } = input;
    let remoteArchiveLoadedInTurn = input.remoteArchiveLoadedInTurn;
    let generatedImageCount = input.generatedImageCount;
    let disableImageNextRound = false;
    let followUpInstructionOverride: string | undefined;

    const recallCalls = detectedFunctionCalls.filter((c) => c.name === 'recall_chat_history');
    const knowledgeCalls = detectedFunctionCalls.filter((c) =>
      isKnowledgeLookupToolName(c.name)
    );
    const musicianCalls = detectedFunctionCalls.filter((c) =>
      isMusicianDelegationToolName(c.name)
    );
    const terminalCalls = detectedFunctionCalls.filter((c) =>
      isTerminalAutopilotToolName(c.name)
    );
    const inspectorCalls = detectedFunctionCalls.filter((c) =>
      isProjectInspectorToolName(c.name || '')
    );
    const imageCalls = detectedFunctionCalls.filter((c) => c.name === 'generate_image');
    const documentCalls = detectedFunctionCalls.filter((c) => c.name === 'create_document');
    const totalImageRequests = imageCalls.length + syntheticImageCalls.length;
    const hadAnyTools =
      terminalCalls.length > 0 ||
      musicianCalls.length > 0 ||
      knowledgeCalls.length > 0 ||
      recallCalls.length > 0 ||
      inspectorCalls.length > 0 ||
      totalImageRequests > 0 ||
      documentCalls.length > 0;

    if (!hadAnyTools || signal.aborted) {
      return {
        shouldContinue: false,
        remoteArchiveLoadedInTurn,
        generatedImageCount,
        disableImageNextRound,
        hadAnyTools,
      };
    }

    const resolveArchivedRecall = (args: Record<string, unknown> | undefined) => archiveRecall.resolve(args);
    const generateImageDirect = imageExecutor.generateImageDirect.bind(imageExecutor);
    const functionResponseParts: Array<Record<string, unknown>> = [];
    const extraMultimodalParts: Array<Record<string, unknown>> = [];
    let generatedInRound = 0;

        for (const call of terminalCalls) {
          const outText = await executeTerminalAutopilotTool(
            call.args ?? {},
            {
              onStatus: callbacks.onStatus,
              onStep: callbacks.onStep,
            },
            input.conversationId
          );
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: RUN_TERMINAL_TOOL_NAME,
              response: { result: outText },
            },
          });
        }

        for (const call of musicianCalls) {
          const outText = await executeMusicianDelegationTool(call.args ?? {}, {
            onStatus: callbacks.onStatus,
            onStep: callbacks.onStep,
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: 'delegate_to_musician',
              response: { result: outText },
            },
          });
        }

        for (const call of knowledgeCalls) {
          const outText = await executeKnowledgeLookupTool(call.args ?? {}, {
            onStatus: callbacks.onStatus,
            onStep: callbacks.onStep,
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: 'lookup_knowledge',
              response: { result: outText },
            },
          });
        }

        for (const call of inspectorCalls) {
          const toolName = call.name || '';
          const outText = await executeProjectInspectorTool(toolName, call.args ?? {}, {
            onStatus: callbacks.onStatus,
            onStep: callbacks.onStep,
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: toolName,
              response: { result: outText },
            },
          });
        }

        for (const call of recallCalls) {
          callbacks.onStep?.({
            id: 'memory-recall',
            label: 'Originalverlauf wird durchsucht…',
            status: 'active',
          });
          callbacks.onStatus?.('Originalverlauf / Datei wird nachgeladen…');
          let recallRes = resolveArchivedRecall(call.args);
          if (!recallRes.found && onLoadArchiveMessages && !remoteArchiveLoadedInTurn) {
            remoteArchiveLoadedInTurn = true;
            try {
              const fetched = await onLoadArchiveMessages(call.args);
              if (fetched.length > 0) {
                archiveRecall.setArchivedMessages(fetched);
                recallRes = resolveArchivedRecall(call.args);
              }
            } catch {
              // Keep local fallback result
            }
          }
          if (recallRes.found && recallRes.recalledRange) {
            callbacks.onRecall?.(recallRes.recalledRange);
          }
          callbacks.onStep?.({
            id: 'memory-recall',
            label: `Originalverlauf nachgeladen (${recallRes.reasonLabel})`,
            status: 'done',
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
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
              : lastUserPromptText.trim() || 'Kreatives Bild';
          const aspectArg =
            typeof call.args?.aspectRatio === 'string' ? call.args.aspectRatio : '1:1';
          callbacks.onStep?.({
            id: 'image-gen',
            label: 'Bild wird mit Gemini Bild-KI generiert',
            detail: aspectArg,
            status: 'active',
          });
          callbacks.onStatus?.('Bild wird generiert…');
          try {
            const { images, text } = await generateImageDirect(promptArg, aspectArg);
            for (const img of images) {
              generatedInRound += 1;
              generatedImageCount += 1;
              callbacks.onImage?.(img);
            }
            callbacks.onStep?.({
              id: 'image-gen',
              label: images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
              status: images.length > 0 ? 'done' : 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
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
              requestedModel: 'gemini-image',
            });
            callbacks.onStep?.({
              id: 'image-gen',
              label: 'Bildgenerierung fehlgeschlagen',
              status: 'error',
            });
            functionResponseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: 'generate_image',
                response: { ok: false, error: errMsg },
              },
            });
          }
        }

        for (const synCall of syntheticImageCalls) {
          callbacks.onStep?.({
            id: 'image-gen',
            label: 'Bild wird mit Gemini Bild-KI generiert',
            detail: synCall.aspectRatio,
            status: 'active',
          });
          callbacks.onStatus?.('Bild wird generiert…');
          const { images, text } = await generateImageDirect(synCall.prompt, synCall.aspectRatio);
          for (const img of images) {
            generatedInRound += 1;
            generatedImageCount += 1;
            callbacks.onImage?.(img);
          }
          callbacks.onStep?.({
            id: 'image-gen',
            label: images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
            status: images.length > 0 ? 'done' : 'error',
          });
          if (images.length === 0) {
            throw new Error(
              text ||
                'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
            );
          }
        }

        for (const call of documentCalls) {
          callbacks.onStep?.({
            id: 'doc-create',
            label: 'Dokument wird erstellt…',
            status: 'active',
          });
          callbacks.onStatus?.('Dokument wird erstellt…');
          const docAtt = await generateDocumentAttachment(call.args ?? {});
          callbacks.onImage?.(docAtt);
          generatedImageCount += 1;
          callbacks.onStep?.({
            id: 'doc-create',
            label: `Dokument erstellt (${docAtt.name})`,
            status: 'done',
          });
          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: 'create_document',
              response: {
                created: true,
                filename: docAtt.name,
                mimeType: docAtt.mimeType,
              },
            },
          });
        }

        if (functionResponseParts.length > 0 && !signal.aborted) {
          if (generatedInRound > 0) {
            disableImageNextRound = true;
            followUpInstructionOverride = baseInstruction
              ? `${baseInstruction}\n\nDas angeforderte Bild wurde bereits erfolgreich über \`generate_image\` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch.`
              : 'Das angeforderte Bild wurde bereits erfolgreich über `generate_image` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch.';
          }
          callbacks.onStatus?.('Nachgeladene Informationen werden ausgewertet…');
          turnContents.push(
            { role: 'model', parts: rawModelParts },
            { role: 'user', parts: [...functionResponseParts, ...extraMultimodalParts] }
          );
          return {
            shouldContinue: true,
            remoteArchiveLoadedInTurn,
            generatedImageCount,
            disableImageNextRound,
            followUpInstructionOverride,
            hadAnyTools,
          };
        }

        if (syntheticImageCalls.length > 0 && generatedInRound > 0 && !roundTextEmitted.trim()) {
          emitAnswerText(
            generatedInRound > 1 ? 'Hier sind die erstellten Bilder!' : 'Hier ist das erstellte Bild!'
          );
        }

    return {
      shouldContinue: false,
      remoteArchiveLoadedInTurn,
      generatedImageCount,
      disableImageNextRound,
      followUpInstructionOverride,
      hadAnyTools,
    };
  }
}
