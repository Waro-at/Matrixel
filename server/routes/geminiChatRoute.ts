import { terminalBrueckeDienst } from '../terminal/TerminalBrueckeDienst';
import fs from 'fs';
import path from 'path';
import { getChatDbAdapter } from '../chatDb/MxChatDbRegistry.ts';
import type { Express, Request, Response } from 'express';
import { FunctionCallingConfigMode, ThinkingLevel, Type } from '@google/genai';
import type { FunctionDeclaration, Part } from '@google/genai';
import { sanitizeGeminiModelId, isDirectGeminiImageModel, ALLOWED_ASPECT_RATIOS, buildZeroThinkingConfig, buildChatThinkingConfig, generateImageDeclaration, recallChatHistoryDeclaration, extractImageToolCallFromText, getCompleteJsonEndIndex, formatGeminiErrorMessage, getGeminiClient } from '../llmServerHelpers.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';
import type { RequestedThinkingDepth, ChatMessageInput, ArchivedMessageInput } from '../llmServerHelpers.ts';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import { hausBibliothekarEngine } from '../memory/HausBibliothekarEngine.ts';
import { defaultOsKiOrchesterService } from '../orchester/OsKiOrchesterService.ts';
import {
  PROJECT_INSPECTOR_SERVER_DECLARATIONS,
  PROJECT_INSPECTOR_SERVER_HINT,
  buildProjectInspectorServerPromptBlock,
  executeServerProjectInspector,
  isServerProjectInspectorTool,
} from '../projectInspectorEngine.ts';


function loadVaultV2ArchiveForChat(
  ramArchive: ArchivedMessageInput[],
  activeMessages: ChatMessageInput[]
): ArchivedMessageInput[] {
  if (ramArchive.length > 0 && typeof ramArchive[0]?.msgIndex === 'number' && ramArchive[0].msgIndex <= 2) {
    return ramArchive;
  }
  try {
    const db = getChatDbAdapter();
    const probes = activeMessages
      .filter((m) => m.role !== 'system' && typeof m.content === 'string' && m.content.trim().length > 12)
      .slice(0, 4)
      .map((m) => m.content.trim().slice(0, 90));

    for (const cat of db.listCatalog()) {
      const conv = db.loadConversation(cat.id);
      const rawMsgs = Array.isArray(conv?.messages) ? (conv!.messages as Array<any>) : [];
      if (rawMsgs.length === 0) continue;
      if (
        probes.length > 0 &&
        !probes.some((p) => rawMsgs.some((m) => typeof m?.content === 'string' && m.content.includes(p)))
      ) {
        continue;
      }

      let realCounter = 0;
      const indexedPool: ArchivedMessageInput[] = [];
      for (const m of rawMsgs) {
        if (m?.type === 'system_notice' || m?.isError) continue;
        realCounter++;
        const msgIdx = typeof m?.msgIndex === 'number' && m.msgIndex > 0 ? m.msgIndex : realCounter;
        indexedPool.push({
          msgIndex: msgIdx,
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          content: typeof m?.content === 'string' ? m.content : '',
          attachments: Array.isArray(m?.attachments)
            ? m.attachments.map((a: any) => ({
                name: String(a?.name || 'Anhang'),
                mimeType: String(a?.mimeType || 'application/octet-stream'),
                data: typeof a?.dataBase64 === 'string' ? a.dataBase64 : typeof a?.data === 'string' ? a.data : undefined,
              }))
            : undefined,
        });
      }
      return indexedPool;
    }
  } catch {
    // Fallback auf RAM-Archiv
  }
  return ramArchive;
}

export function registerGeminiChatRoute(app: Express): void {
  // Server-side streaming Gemini API route
  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Kein Gemini API-Schlüssel konfiguriert. Lege GEMINI_API_KEY in der .env-Datei fest (oder in den Secrets) – oder nutze ein lokales Sprachmodell (Ollama / LM Studio).',
      });
      return;
    }

    const body = req.body as {
      model?: string;
      messages?: ChatMessageInput[];
      archivedMessages?: ArchivedMessageInput[];
      systemInstruction?: string;
      thinkingLevel?: RequestedThinkingDepth;
      forceImage?: boolean;
     webSearchEnabled?: boolean;
     allowArchiveAccess?: boolean;
     projectInspectorEnabled?: boolean;
        terminalAutopilotEnabled?: boolean;
        terminalTarget?: { target?: 'local' | 'pi-ssh'; sshTarget?: string };
     projectId?: string;
   };
   const webSearchEnabled = body.webSearchEnabled !== false;
   const allowArchiveAccess = body.allowArchiveAccess !== false;
   const projectInspectorEnabled =
     body.projectInspectorEnabled !== false && isSameOriginOrLocalKeyRequest(req);
    const archivedMessages =
      allowArchiveAccess && Array.isArray(body.archivedMessages)
        ? body.archivedMessages
        : [];

    const sanitizedRequestedModel = sanitizeGeminiModelId(body.model);
    const liveChatCandidates = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      body.forceImage || isDirectGeminiImageModel(sanitizedRequestedModel) ? 'image' : 'chat',
      sanitizedRequestedModel
    );
    const liveImageCandidates = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      'image',
      isDirectGeminiImageModel(sanitizedRequestedModel) ? sanitizedRequestedModel : null
    );
    const resolvedLiveImageModel =
      (sanitizedRequestedModel && isDirectGeminiImageModel(sanitizedRequestedModel)
        ? sanitizedRequestedModel
        : liveImageCandidates[0]) || '';
    const requestedModel =
      (sanitizedRequestedModel && isDirectGeminiImageModel(sanitizedRequestedModel)
        ? sanitizedRequestedModel
        : liveChatCandidates[0] || sanitizedRequestedModel) || '';
    if (!requestedModel) {
      res.status(422).json({ error: 'Kein aktives Gemini-Modell für diesen API-Schlüssel gefunden. Bitte Schlüssel oder Live-Modellliste prüfen.' });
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

    const sendStatus = (status: string) => {
      writeSse({ status });
    };

    try {
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => {
          const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
          if (m.attachments && m.attachments.length > 0) {
            for (const att of m.attachments) {
              if (
                (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') &&
                att.data
              ) {
                parts.push({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.data,
                  },
                });
              }
            }
          }
          if (m.content) {
            parts.push({ text: m.content });
          } else if (parts.length > 0) {
            parts.push({ text: 'Analysiere diesen Anhang.' });
          }
          return {
            role: m.role === 'assistant' ? 'model' : 'user',
            parts,
          };
        });

      const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
      const currentAttachments = lastUserMessage?.attachments ?? [];
      const currentPdfNames = currentAttachments
        .filter((a) => a.mimeType === 'application/pdf')
        .map((a) => a.name || 'Dokument.pdf');
      const currentImageAttachments = currentAttachments.filter(
        (a) => a.mimeType.startsWith('image/') && Boolean(a.data)
      );
      const currentImageCount = currentImageAttachments.length;
      const hasCurrentPdf = currentPdfNames.length > 0;
      const hasCurrentImages = currentImageCount > 0;

      const sendStep = (
        id: string,
        label: string,
        status: 'active' | 'done' | 'error',
        detail?: string
      ) => {
        writeSse({ step: { id, label, status, detail } });
      };

      let latestUsage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number; thinkingTokens?: number; totalTokens?: number } | undefined;

      if (body.model && requestedModel !== body.model) {
        writeSse({ model: requestedModel });
      }

      const generateImageWithGemini = async (
        promptText: string,
        aspectRatioRaw: string | undefined,
        signal: AbortSignal,
        imageModelId = resolvedLiveImageModel
      ) => {
        if (!imageModelId) {
          throw new Error('Kein Gemini-Bildmodell für diesen API-Schlüssel verfügbar.');
        }
        const aspectRatio =
          aspectRatioRaw && ALLOWED_ASPECT_RATIOS.has(aspectRatioRaw)
            ? aspectRatioRaw
            : '1:1';
        const imgParts: Part[] = [];
        for (const imgAtt of currentImageAttachments) {
          imgParts.push({
            inlineData: {
              mimeType: imgAtt.mimeType,
              data: imgAtt.data,
            },
          });
        }
        imgParts.push({ text: promptText });

        const imgRes = await ai.models.generateContent({
          model: imageModelId,
          contents: { parts: imgParts },
          config: {
            abortSignal: signal,
            imageConfig: { aspectRatio },
          },
        });

        const generatedImages: Array<{
          id: string;
          name: string;
          mimeType: string;
          dataBase64: string;
        }> = [];
        const extraTexts: string[] = [];

        const resParts = imgRes.candidates?.[0]?.content?.parts ?? [];
        resParts.forEach((p, idx) => {
          if (p.inlineData?.data) {
            const mime = p.inlineData.mimeType ?? 'image/png';
            const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
            generatedImages.push({
              id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              name: `matrixel-bild-${idx + 1}.${ext}`,
              mimeType: mime,
              dataBase64: p.inlineData.data,
            });
          } else if (p.text) {
            extraTexts.push(p.text);
          }
        });

        if (imgRes.usageMetadata) {
          latestUsage = {
            inputTokens:
              (latestUsage?.inputTokens ?? 0) + (imgRes.usageMetadata.promptTokenCount ?? 0),
            outputTokens:
              (latestUsage?.outputTokens ?? 0) + (imgRes.usageMetadata.candidatesTokenCount ?? 0),
            thinkingTokens: latestUsage?.thinkingTokens,
            totalTokens:
              (latestUsage?.totalTokens ?? 0) + (imgRes.usageMetadata.totalTokenCount ?? 0),
          };
        }

        return {
          images: generatedImages,
          text: extraTexts.join('\n').trim(),
        };
      };

      // Direct image generation mode triggered via composer button or selected image model
      if (body.forceImage || isDirectGeminiImageModel(requestedModel)) {
        const targetImageModel = isDirectGeminiImageModel(requestedModel)
          ? requestedModel
          : resolvedLiveImageModel;
        const promptText =
          lastUserMessage?.content?.trim() || 'Erstelle ein ansprechendes Bild.';
        writeSse({ model: targetImageModel });
        sendStatus(`Bild wird mit ${targetImageModel} generiert…`);
        sendStep('image-gen', `Bild wird mit ${targetImageModel} generiert`, 'active');

        const { images, text } = await generateImageWithGemini(
          promptText,
          '1:1',
          abortController.signal,
          targetImageModel
        );

        if (images.length === 0) {
          throw new Error(
            text || 'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
          );
        }

        for (const img of images) {
          writeSse({ image: img });
        }
        sendStep('image-gen', 'Bild erfolgreich generiert', 'done');
        if (text) {
          writeSse({ text });
        }
        if (!abortController.signal.aborted && !res.writableEnded) {
          writeSse({ done: true, usage: latestUsage });
          res.end();
        }
        return;
      }

      const connectLabel = hasCurrentPdf
        ? `PDF „${currentPdfNames[0]}“ an ${requestedModel} übermitteln`
        : hasCurrentImages
        ? `${currentImageCount} Bild${currentImageCount > 1 ? 'er' : ''} an ${requestedModel} übermitteln`
        : `Anfrage an ${requestedModel} senden`;

      sendStatus(`${connectLabel}…`);
      sendStep('connect', connectLabel, 'active');

      const startWaitMs = Date.now();
      let receivedFirstChunk = false;
      let currentPhase: 'waiting' | 'thinking' | 'answering' = 'waiting';
      let analyzeStepId = 'analyze';
      const analyzeLabel = hasCurrentPdf
        ? 'PDF-Dokument wird eingelesen und analysiert'
        : hasCurrentImages
        ? 'Bildinhalt wird analysiert'
        : 'Modell verarbeitet Anfrage';

      const waitTicker = setInterval(() => {
        if (receivedFirstChunk || abortController.signal.aborted || res.writableEnded) {
          clearInterval(waitTicker);
          return;
        }
        const elapsedSec = ((Date.now() - startWaitMs) / 1000).toFixed(0);
        if (currentPhase === 'waiting') {
          sendStatus(`${analyzeLabel}… (${elapsedSec} s)`);
          sendStep('connect', connectLabel, 'done');
          sendStep(analyzeStepId, analyzeLabel, 'active', `${elapsedSec} s`);
        }
      }, 2000);

      let overallStreamedAnyContent = false;
      let groundingUsedForRequest = false;

      let cachedFullArchive: ArchivedMessageInput[] | null = null;
      const getFullArchivePool = () => {
        if (!cachedFullArchive) {
          cachedFullArchive = loadVaultV2ArchiveForChat(archivedMessages, messages);
        }
        return cachedFullArchive;
      };

      const resolveArchivedRecall = (args: Record<string, unknown> | undefined) => {
        const archivedPool = getFullArchivePool();
        const rawFrom =
          typeof args?.fromMsgIndex === 'number' && Number.isFinite(args.fromMsgIndex)
            ? Math.floor(args.fromMsgIndex)
            : undefined;
        const rawTo =
          typeof args?.toMsgIndex === 'number' && Number.isFinite(args.toMsgIndex)
            ? Math.floor(args.toMsgIndex)
            : undefined;
        const rawLastCount =
          typeof args?.lastCount === 'number' && Number.isFinite(args.lastCount)
            ? Math.max(1, Math.min(80, Math.floor(args.lastCount)))
            : undefined;
        const rawFilename =
          typeof args?.filename === 'string' ? args.filename.trim() : '';
        const rawQuery = typeof args?.query === 'string' ? args.query.trim() : '';

        let selected: ArchivedMessageInput[] = [];
        let reasonLabel = '';

        if (rawFilename) {
          const needle = rawFilename.toLowerCase();
          const hitIndices = new Set<number>();
          archivedPool.forEach((m, idx) => {
            const hasHit = (m.attachments ?? []).some((a) =>
              (a.name || '').toLowerCase().includes(needle)
            );
            if (hasHit) {
              hitIndices.add(idx);
              if (idx + 1 < archivedPool.length) hitIndices.add(idx + 1);
            }
          });
          selected = archivedPool.filter((_m, idx) => hitIndices.has(idx));
          reasonLabel = `Datei „${rawFilename}“`;
        }

        if (selected.length === 0 && rawLastCount !== undefined) {
          selected = archivedPool.slice(-rawLastCount);
          reasonLabel = `Letzte ${selected.length} Originalnachrichten`;
        }

        if (selected.length === 0 && rawFrom !== undefined && rawFrom > 0) {
          const lo = rawFrom;
          const hi =
            rawTo !== undefined && rawTo >= lo
              ? Math.min(rawTo, lo + 79)
              : lo + 19;
          selected = archivedPool.filter(
            (m) => typeof m.msgIndex === 'number' && m.msgIndex >= lo && m.msgIndex <= hi
          );
          reasonLabel = `Msg ${lo}${hi !== lo ? `–${hi}` : ''}`;
        }

        if (selected.length === 0 && rawQuery) {
          const wantsFirst =
            /\b(erste[rnms]?|allererste[rnms]?|anfang|beginn|ursprung|zuerst|damals|früheste[rnms]?)\b/i.test(
              rawQuery
            );
          const words = Array.from(
            new Set(
              rawQuery
                .toLowerCase()
                .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 3)
            )
          );
          const scored = archivedPool
            .map((m, idx) => {
              const haystack = [
                m.content || '',
                ...(m.attachments ?? []).map((a) => a.name || ''),
              ]
                .join(' ')
                .toLowerCase();
              let score = 0;
              for (const w of words) {
                if (haystack.includes(w)) score += 1;
              }
              return { idx, msgIndex: m.msgIndex ?? 0, score };
            })
            .filter((x) => x.score > 0)
            .sort((a, b) =>
              wantsFirst
                ? a.msgIndex - b.msgIndex || b.score - a.score
                : b.score - a.score || b.idx - a.idx
            )
            .slice(0, 4);

          const hitIndices = new Set<number>();
          for (const item of scored) {
            if (item.idx > 0) hitIndices.add(item.idx - 1);
            hitIndices.add(item.idx);
            if (item.idx + 1 < archivedPool.length) hitIndices.add(item.idx + 1);
          }
          const matched = archivedPool.filter((_m, idx) => hitIndices.has(idx));
          selected = wantsFirst ? matched.slice(0, 20) : matched.slice(-20);
          reasonLabel = `Suche „${rawQuery.slice(0, 32)}“`;
        }

        if (selected.length === 0) {
          const availableRanges = archivedPool
            .map((m) => m.msgIndex)
            .filter((n): n is number => typeof n === 'number');
          const availableFiles = archivedPool.flatMap((m) =>
            (m.attachments ?? []).map(
              (a) => `Msg ${m.msgIndex ?? '?'}: ${a.name || 'Datei'} (${a.mimeType})`
            )
          );
          return {
            found: false,
            reasonLabel: 'Verlauf-Übersicht',
            transcript:
              availableRanges.length > 0
                ? `Kein direkter Treffer. Verfügbare Originalnachrichten: Msg ${Math.min(...availableRanges)}–${Math.max(...availableRanges)}.${
                    availableFiles.length > 0
                      ? ` Verfügbare Dateien: ${availableFiles.join(', ')}.`
                      : ''
                  }`
                : 'Keine älteren Originalnachrichten vorhanden.',
            inlineParts: [] as Part[],
            recalledRange: undefined,
          };
        }

        const missingBinaryNotes: string[] = [];
        const inlineParts: Part[] = [];
        let attachedBinaryCount = 0;

        const transcriptLines = selected.map((m) => {
          const attDesc: string[] = [];
          for (const att of m.attachments ?? []) {
            attDesc.push(`${att.name || 'Anhang'} (${att.mimeType})`);
            if (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') {
              if (att.data && attachedBinaryCount < 4) {
                attachedBinaryCount += 1;
                inlineParts.push({
                  text: `Nachgeladener Original-Anhang aus Msg ${m.msgIndex ?? '?'}: ${att.name || 'Datei'} (${att.mimeType})`,
                });
                inlineParts.push({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.data,
                  },
                });
              } else if (!att.data) {
                missingBinaryNotes.push(
                  `${att.name || 'Anhang'} (Msg ${m.msgIndex ?? '?'}) ist lokal nur noch ohne Binärdaten gespeichert.`
                );
              }
            }
          }
          const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
          const attHeader = attDesc.length > 0 ? ` · Anhänge: ${attDesc.join(', ')}` : '';
          return `[Msg ${m.msgIndex ?? '?'} · ${speaker}${attHeader}]:\n${m.content || '(kein Text)'}`;
        });

        if (missingBinaryNotes.length > 0) {
          transcriptLines.push(`[Hinweis]: ${missingBinaryNotes.join(' ')}`);
        }

        const indices = selected
          .map((m) => m.msgIndex)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
        const fromIdx = indices.length > 0 ? Math.min(...indices) : 1;
        const toIdx = indices.length > 0 ? Math.max(...indices) : fromIdx;
        const finalReason =
          reasonLabel || `Msg ${selected[0]?.msgIndex ?? '?'}–${selected[selected.length - 1]?.msgIndex ?? '?'}`;

        return {
          found: true,
          reasonLabel: finalReason,
          transcript: transcriptLines.join('\n\n'),
          inlineParts,
          recalledRange: {
            count: selected.length,
            fromMsgIndex: fromIdx,
            toMsgIndex: toIdx,
            reason: finalReason,
          },
        };
      };

      const runModelStream = async (targetModel: string, firstChunkTimeoutMs?: number) => {
        const attemptController = new AbortController();
        const onClientAbort = () => attemptController.abort('CLIENT_ABORT');
        abortController.signal.addEventListener('abort', onClientAbort, { once: true });

        let timedOutWaitingForFirstChunk = false;
        let emittedAnyTextInAttempt = false;

        const firstChunkTimer = firstChunkTimeoutMs
          ? setTimeout(() => {
              if (!emittedAnyTextInAttempt && !abortController.signal.aborted) {
                timedOutWaitingForFirstChunk = true;
                attemptController.abort('FIRST_CHUNK_TIMEOUT');
              }
            }, firstChunkTimeoutMs)
          : undefined;

        const imageToolHint =
          'Bildanzeige: Du hast Zugriff auf das Funktions-Tool `generate_image`, mit dem du Bilder erzeugen oder hochgeladene Bilder bearbeiten kannst. Wenn der Nutzer ein Bild, Foto, Artwork, Logo oder eine Illustration sehen oder bearbeiten möchte, rufe ausschließlich die Function-Calling-Schnittstelle `generate_image` auf. Gib niemals rohe JSON-Objekte, Parameter-Blöcke oder erfundene Bild-URLs (z. B. von unsplash.com) als Text aus. Für technische Diagramme oder Schemata kannst du wahlweise einen ```svg```-Codeblock ausgeben.';

        const hasArchiveAvailable = Boolean(allowArchiveAccess);
        const recallToolHint =
          hasArchiveAvailable
            ? 'Originalverlauf & Dateien: Über `recall_chat_history` kannst du komprimierte Chat-Abschnitte [Msg X-Y] sowie dort hochgeladene Dateien, PDFs und Bilder im Original nachladen, wenn dir Details fehlen oder der Nutzer danach fragt.'
            : '';

        const isLightweightChatModel = /lite|mini|nano|\b[1-8]b\b/i.test(targetModel);
        const lastUserMsgText = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
        const explicitUserImageWish =
          Boolean(body.forceImage) ||
          /\b(bild|foto|zeichne|zeichnung|mal\s+mir|male\s|generiere\s+ein\s+bild|erzeuge\s+ein\s+bild|erstelle\s+ein\s+bild|logo|illustration|wallpaper|artwork|draw|generate\s+an?\s+image|picture|photo)\b/i.test(
            String(lastUserMsgText)
          );
        const allowImageToolForModel = !isLightweightChatModel || explicitUserImageWish;

        const hints: string[] = [];
        if (webSearchEnabled) {
          hints.push(
            'Web-Recherche & Links: Du hast JETZT Zugriff auf echte Google-Suche (`googleSearch`) und URL-Kontext (`urlContext`), auch wenn frühere Nachrichten im Chatverlauf etwas anderes behauptet haben. Wenn nach aktuellen Preisen, Hardware, Fakten oder einem Link gefragt wird, rufe diese Tools aktiv auf und behaupte niemals, du seiest isoliert oder hättest keinen Zugriff. Falls eine Quelle nicht abrufbar ist, sage das offen.'
          );
        }
        if (allowImageToolForModel) {
          hints.push(imageToolHint);
        }
       if (recallToolHint) {
         hints.push(recallToolHint);
       }
       if (
         projectInspectorEnabled &&
         !(body.systemInstruction || '').includes('search_project_code')
       ) {
         hints.push(await buildProjectInspectorServerPromptBlock(process.cwd()));
       }
        const capabilityHint = `Hinweise zu deinen Tools in Matrixel: ${hints
          .map((h, i) => `${i + 1}) ${h}`)
          .join(' ')}`;

        const baseInstruction = body.systemInstruction?.trim() || '';
        const defaultSystemInstruction = baseInstruction
          ? `${baseInstruction}\n\n${capabilityHint}`
          : capabilityHint;

        const thinkingConfig = buildChatThinkingConfig(
          targetModel,
          body.thinkingLevel ?? 'MEDIUM'
        );

        const terminalAutopilotEnabled = Boolean(body.terminalAutopilotEnabled);
        const runTerminalServerDeclaration: FunctionDeclaration = {
          name: 'run_terminal',
          description: 'Führt einen Linux-Shell-Befehl direkt über die Matrixel-Terminal-Brücke im Autopilot aus (nur aktiv, solange der Nutzer das Terminal-Schloss für diesen Chat geöffnet hat). Niemals pkill -f oder zerstörerische Befehle ausführen!',
          parameters: {
            type: Type.OBJECT,
            properties: {
              command: { type: Type.STRING, description: 'Auszuführender Bash-Befehl (niemals pkill -f!).' },
              cwd: { type: Type.STRING, description: 'Optionales Arbeitsverzeichnis (Standard: /home/matrixel/Matrixel).' },
              reason: { type: Type.STRING, description: 'Kurze 1-Zeilen-Beschreibung für die Live-Timeline.' },
            },
            required: ['command'],
          },
        };

        const lookupKnowledgeServerDeclaration: FunctionDeclaration = {
          name: 'lookup_knowledge',
          description:
            'Schlägt gezielt Volltexte im Matrixel Haus-Bibliothekar nach: Über-Gedächtnis-Wissenskarten (memory_db), Modul-READMEs (readmes), freigegebene Pinwand-Notizen (notes), freigegebene To-Do-Listen (todos), Heimat-Dateien ohne 🔒-Schloss (files), Skizzen-Gedankenbücher (sketches) oder Tresor-Chats (chats). Respektiert automatisch jedes 🔒 KI-Schloss.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: {
                type: Type.STRING,
                description:
                  'Suchbegriff, Listenname oder Thema (oder "*" für alle Einträge des gewählten Bereichs).',
              },
              scope: {
                type: Type.STRING,
                description:
                  'Suchbereich: "all", "todos", "notes", "memory_db", "readmes", "files", "sketches" oder "chats".',
              },
              limit: {
                type: Type.INTEGER,
                description: 'Maximale Trefferanzahl (Standard: 10, Maximum: 25).',
              },
            },
            required: ['query'],
          },
        };

        const delegateMusicianServerDeclaration: FunctionDeclaration = {
          name: 'delegate_to_musician',
          description:
            'Delegiert eine klar abgegrenzte Teilaufgabe per Mini-Notenblatt (scoreSheet) an einen lokalen 0-€-Musiker im Matrixel-KI-Orchester (Ollama auf dem Heimrechner): "hausgeist", "gedaechtnis", "baumeister", "zoellner" oder "bibliothekar".',
          parameters: {
            type: Type.OBJECT,
            properties: {
              role: {
                type: Type.STRING,
                description:
                  'Ziel-Musiker: "hausgeist", "gedaechtnis", "baumeister", "zoellner" oder "bibliothekar".',
              },
              scoreSheet: {
                type: Type.STRING,
                description: 'Kurzes, präzises Mini-Notenblatt (Anweisung an den lokalen Musiker).',
              },
              inputText: {
                type: Type.STRING,
                description: 'Optionaler Rohtext / Code / Datenblock zur lokalen Verarbeitung.',
              },
            },
            required: ['role', 'scoreSheet'],
          },
        };

        const buildRoundConfig = (opts?: {
          disableImage?: boolean;
          disableTools?: boolean;
          forceNoFunctionCalls?: boolean;
          overrideInstruction?: string;
        }) => {
          const fnDecls: FunctionDeclaration[] = [];
          if (!opts?.disableTools) {
            fnDecls.push(lookupKnowledgeServerDeclaration);
            if (terminalAutopilotEnabled) {
              fnDecls.push(runTerminalServerDeclaration);
            }
            fnDecls.push(delegateMusicianServerDeclaration);
            if (!opts?.disableImage && allowImageToolForModel) {
              fnDecls.push(generateImageDeclaration);
            }
           if (hasArchiveAvailable) {
             fnDecls.push(recallChatHistoryDeclaration);
           }
           if (projectInspectorEnabled) {
             fnDecls.push(...PROJECT_INSPECTOR_SERVER_DECLARATIONS);
           }
         }

          const roundTools: Array<
            | { googleSearch: Record<string, never> }
            | { urlContext: Record<string, never> }
            | { functionDeclarations: FunctionDeclaration[] }
          > = [];
          if (
            !opts?.disableTools &&
            !opts?.forceNoFunctionCalls &&
            webSearchEnabled &&
            !opts?.overrideInstruction
          ) {
            roundTools.push({ googleSearch: {} }, { urlContext: {} });
          }
          if (fnDecls.length > 0) {
            roundTools.push({ functionDeclarations: fnDecls });
          }

          const roundConfig: {
            systemInstruction?: string;
            thinkingConfig?: {
              thinkingLevel?: ThinkingLevel;
              thinkingBudget?: number;
              includeThoughts?: boolean;
            };
            tools?: typeof roundTools;
            toolConfig?: {
              includeServerSideToolInvocations?: boolean;
              functionCallingConfig?: { mode: FunctionCallingConfigMode };
            };
            abortSignal: AbortSignal;
          } = {
            abortSignal: attemptController.signal,
            systemInstruction: opts?.overrideInstruction ?? defaultSystemInstruction,
            ...(roundTools.length > 0
              ? {
                  tools: roundTools,
                  toolConfig: opts?.forceNoFunctionCalls
                    ? {
                        includeServerSideToolInvocations: true,
                        functionCallingConfig: { mode: FunctionCallingConfigMode.NONE },
                      }
                    : { includeServerSideToolInvocations: true },
                }
              : {}),
            ...(thinkingConfig ? { thinkingConfig } : {}),
          };
          return roundConfig;
        };

        try {
          type RoundContent = { role: 'user' | 'model'; parts: Part[] };
          const turnContents: RoundContent[] = contents.map((c) => ({
            role: c.role === 'model' ? 'model' : 'user',
            parts: c.parts as Part[],
          }));

          const lastUserPromptText = lastUserMessage?.content ?? '';
          const groundingSources = new Map<string, string>();
          let emittedGroundingStep = false;
          let disableImageNextRound = false;
          let disableToolsNextRound = false;
          let followUpInstructionOverride: string | undefined;
          let completedRoundsUsage = latestUsage;
          let forceLowThinkingNextRound = false;
          let activeRoundModel = targetModel;
          let recoveryTriggered = false;

         const maxToolRounds = projectInspectorEnabled ? 7 : 4;
         for (let round = 0; round < maxToolRounds; round++) {
           if (abortController.signal.aborted || attemptController.signal.aborted) break;

           const roundConfig = buildRoundConfig({
             disableImage: disableImageNextRound,
             disableTools: disableToolsNextRound,
             forceNoFunctionCalls: projectInspectorEnabled && round >= maxToolRounds - 1,
             overrideInstruction: followUpInstructionOverride,
           });
            if (forceLowThinkingNextRound) {
              roundConfig.thinkingConfig = buildZeroThinkingConfig(activeRoundModel) as typeof roundConfig.thinkingConfig;
            }
            let roundUsage: typeof latestUsage;

            const openStreamWithRetry = async () => {
              const delays = [600, 1400];
              for (let attempt = 0; attempt <= delays.length; attempt++) {
                try {
                  return await ai.models.generateContentStream({
                    model: activeRoundModel,
                    contents: turnContents,
                    config: roundConfig,
                  });
                } catch (err: unknown) {
                  const msg = err instanceof Error ? err.message : String(err);
                  const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
                  if (
                    !isTransient ||
                    attempt === delays.length ||
                    attemptController.signal.aborted ||
                    abortController.signal.aborted
                  ) {
                    throw err;
                  }
                  sendStatus(`Modell ausgelastet – neuer Versuch (${attempt + 1}/${delays.length})…`);
                  sendStep(
                    analyzeStepId,
                    'Modell ausgelastet – verbinde neu',
                    'active',
                    `Versuch ${attempt + 1}/${delays.length}`
                  );
                  await new Promise((r) => setTimeout(r, delays[attempt]));
                }
              }
              throw new Error('Stream konnte nicht geöffnet werden.');
            };

            const stream = await openStreamWithRetry();
            if (round === 0) {
              sendStep('connect', connectLabel, 'done');
              sendStep(analyzeStepId, analyzeLabel, 'active');
            }

            const rawModelParts: Part[] = [];
            const detectedFunctionCalls: Array<{
              id?: string;
              name?: string;
              args?: Record<string, unknown>;
            }> = [];
            const syntheticImageCalls: Array<{ prompt: string; aspectRatio: string }> = [];

            let toolBuffer = '';
            let isBufferingToolBlock = false;
            let roundTextEmitted = '';
            let roundThoughtEmitted = '';
            let lastFinishReason = '';

            const emitAnswerText = (chunkText: string) => {
              if (!chunkText) return;
              overallStreamedAnyContent = true;
              roundTextEmitted += chunkText;
              if (currentPhase !== 'answering') {
                if (currentPhase === 'thinking') {
                  sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
                } else {
                  sendStep(analyzeStepId, analyzeLabel, 'done');
                }
                currentPhase = 'answering';
                sendStep('writing', 'Antwort wird formuliert', 'active');
                sendStatus('Antwort wird geschrieben…');
              }
              writeSse({ text: chunkText });
            };

            const flushToolBufferAsText = () => {
              if (toolBuffer) {
                emitAnswerText(toolBuffer);
                toolBuffer = '';
              }
              isBufferingToolBlock = false;
            };

            const processBufferChunk = (incoming: string) => {
              if (!incoming) return;
              let cursor = incoming;

              while (cursor.length > 0) {
                if (!isBufferingToolBlock) {
                  const trimmedLeading = cursor.trimStart();
                  const braceIdx = cursor.indexOf('{');
                  const fenceIdx = cursor.indexOf('```');
                  const callIdx = cursor.search(/call\s*:\s*generate_image\s*\{/i);

                  const candidates = [braceIdx, fenceIdx, callIdx].filter((i) => i >= 0);
                  if (candidates.length === 0) {
                    if (trimmedLeading === '`' || trimmedLeading === '``') {
                      toolBuffer = cursor;
                      isBufferingToolBlock = true;
                      return;
                    }
                    emitAnswerText(cursor);
                    return;
                  }

                  const startIdx = Math.min(...candidates);
                  if (startIdx > 0) {
                    emitAnswerText(cursor.slice(0, startIdx));
                  }
                  toolBuffer = cursor.slice(startIdx);
                  isBufferingToolBlock = true;
                  cursor = '';
                } else {
                  toolBuffer += cursor;
                  cursor = '';
                }

                const stripped = toolBuffer.trimStart();
                if (stripped.startsWith('```')) {
                  const nl = stripped.indexOf('\n');
                  if (nl !== -1) {
                    const langTag = stripped.slice(3, nl).trim().toLowerCase();
                    if (langTag && langTag !== 'json' && langTag !== 'tool' && langTag !== 'tool_code') {
                      flushToolBufferAsText();
                      return;
                    }
                    const restAfterLang = stripped.slice(nl + 1).trimStart();
                    if (restAfterLang.length > 0 && !restAfterLang.startsWith('{') && !restAfterLang.startsWith('call:')) {
                      flushToolBufferAsText();
                      return;
                    }
                    const closeFenceIdx = stripped.indexOf('```', nl + 1);
                    if (closeFenceIdx !== -1) {
                      const blockEnd = closeFenceIdx + 3;
                      const leadingWsLen = toolBuffer.length - stripped.length;
                      const fullBlock = toolBuffer.slice(leadingWsLen, leadingWsLen + blockEnd);
                      const trailing = toolBuffer.slice(leadingWsLen + blockEnd);
                      const parsedTool = !disableImageNextRound
                        ? extractImageToolCallFromText(fullBlock, lastUserPromptText)
                        : null;
                      if (parsedTool) {
                        syntheticImageCalls.push(parsedTool);
                        toolBuffer = '';
                        isBufferingToolBlock = false;
                        cursor = trailing;
                        continue;
                      }
                      emitAnswerText(toolBuffer.slice(0, leadingWsLen + blockEnd));
                      toolBuffer = '';
                      isBufferingToolBlock = false;
                      cursor = trailing;
                      continue;
                    }
                  }
                } else if (stripped.startsWith('{') || /^call\s*:\s*generate_image\s*\{/i.test(stripped)) {
                  const closeBraceIdx = getCompleteJsonEndIndex(stripped);
                  if (closeBraceIdx !== -1) {
                    const leadingWsLen = toolBuffer.length - stripped.length;
                    const fullBlock = toolBuffer.slice(leadingWsLen, leadingWsLen + closeBraceIdx + 1);
                    const trailing = toolBuffer.slice(leadingWsLen + closeBraceIdx + 1);
                    const parsedTool = !disableImageNextRound
                      ? extractImageToolCallFromText(fullBlock, lastUserPromptText)
                      : null;
                    if (parsedTool) {
                      syntheticImageCalls.push(parsedTool);
                      toolBuffer = '';
                      isBufferingToolBlock = false;
                      cursor = trailing;
                      continue;
                    }
                    emitAnswerText(toolBuffer.slice(0, leadingWsLen + closeBraceIdx + 1));
                    toolBuffer = '';
                    isBufferingToolBlock = false;
                    cursor = trailing;
                    continue;
                  }
                } else if (stripped.length > 24 && !/^`{1,3}|^c(a(l(l)?)?)?/i.test(stripped)) {
                  flushToolBufferAsText();
                  return;
                }

                if (toolBuffer.length > 2600) {
                  flushToolBufferAsText();
                  return;
                }
                break;
              }
            };

            for await (const chunk of stream) {
              if (abortController.signal.aborted || attemptController.signal.aborted) break;
              const chunkFinish = chunk.candidates?.[0]?.finishReason;
              if (chunkFinish) {
                lastFinishReason = String(chunkFinish);
              }

              if (chunk.usageMetadata) {
                roundUsage = {
                  inputTokens: chunk.usageMetadata.promptTokenCount ?? roundUsage?.inputTokens ?? 0,
                  cachedInputTokens: (chunk.usageMetadata as { cachedContentTokenCount?: number }).cachedContentTokenCount ?? roundUsage?.cachedInputTokens ?? 0,
                  outputTokens:
                    chunk.usageMetadata.candidatesTokenCount ?? roundUsage?.outputTokens ?? 0,
                  thinkingTokens:
                    chunk.usageMetadata.thoughtsTokenCount ?? roundUsage?.thinkingTokens ?? 0,
                  totalTokens:
                    chunk.usageMetadata.totalTokenCount ?? roundUsage?.totalTokens ?? 0,
                };
                const sumCached = (completedRoundsUsage?.cachedInputTokens ?? 0) + (roundUsage.cachedInputTokens ?? 0);
                latestUsage = {
                  inputTokens: (completedRoundsUsage?.inputTokens ?? 0) + (roundUsage.inputTokens ?? 0),
                  cachedInputTokens: sumCached > 0 ? sumCached : undefined,
                  outputTokens:
                    (completedRoundsUsage?.outputTokens ?? 0) + (roundUsage.outputTokens ?? 0),
                  thinkingTokens:
                    (completedRoundsUsage?.thinkingTokens ?? 0) + (roundUsage.thinkingTokens ?? 0),
                  totalTokens:
                    (completedRoundsUsage?.totalTokens ?? 0) + (roundUsage.totalTokens ?? 0),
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
                  groundingUsedForRequest = true;
                }
                if (!emittedGroundingStep && groundingSources.size > 0) {
                  emittedGroundingStep = true;
                  sendStep(
                    'web-grounding',
                    'Websuche & Quellenprüfung genutzt',
                    'done',
                    `${groundingSources.size} Quelle${groundingSources.size > 1 ? 'n' : ''}`
                  );
                }
              }

              const parts = chunk.candidates?.[0]?.content?.parts ?? [];
              let emittedPart = false;
              for (const part of parts) {
                rawModelParts.push(part);
                if (part.functionCall) {
                  emittedPart = true;
                  if (!emittedAnyTextInAttempt) {
                    emittedAnyTextInAttempt = true;
                    if (firstChunkTimer) clearTimeout(firstChunkTimer);
                  }
                  if (!receivedFirstChunk) {
                    receivedFirstChunk = true;
                    clearInterval(waitTicker);
                  }
                  detectedFunctionCalls.push({
                    id: part.functionCall.id,
                    name: part.functionCall.name,
                    args: (part.functionCall.args as Record<string, unknown>) ?? {},
                  });
                  continue;
                }
                const p = part as { text?: string; thought?: boolean };
                if (!p.text) continue;
                emittedPart = true;
                if (!emittedAnyTextInAttempt) {
                  emittedAnyTextInAttempt = true;
                  if (firstChunkTimer) clearTimeout(firstChunkTimer);
                }
                if (!receivedFirstChunk) {
                  receivedFirstChunk = true;
                  clearInterval(waitTicker);
                }

                if (p.thought) {
                  overallStreamedAnyContent = true;
                  roundThoughtEmitted += p.text;
                  if (currentPhase !== 'thinking') {
                    currentPhase = 'thinking';
                    sendStep(analyzeStepId, analyzeLabel, 'done');
                    sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'active');
                    sendStatus('Modell denkt nach…');
                  }
                  writeSse({ thought: p.text });
                } else {
                  processBufferChunk(p.text);
                }
              }

              if (!emittedPart && chunk.text) {
                if (!emittedAnyTextInAttempt) {
                  emittedAnyTextInAttempt = true;
                  if (firstChunkTimer) clearTimeout(firstChunkTimer);
                }
                if (!receivedFirstChunk) {
                  receivedFirstChunk = true;
                  clearInterval(waitTicker);
                }
                processBufferChunk(chunk.text);
              }
            }

            if (toolBuffer) {
              const trailingParsed = !disableImageNextRound
                ? extractImageToolCallFromText(toolBuffer, lastUserPromptText)
                : null;
              if (trailingParsed) {
                syntheticImageCalls.push(trailingParsed);
                toolBuffer = '';
                isBufferingToolBlock = false;
              } else {
                flushToolBufferAsText();
              }
            }

            if (roundUsage) {
              completedRoundsUsage = latestUsage;
            }

           const recallCalls = detectedFunctionCalls.filter(
             (c) => c.name === 'recall_chat_history'
           );
           const inspectorCalls = projectInspectorEnabled
             ? detectedFunctionCalls.filter((c) => isServerProjectInspectorTool(c.name))
             : [];
           const knowledgeCalls = detectedFunctionCalls.filter(
             (c) => c.name === 'lookup_knowledge'
           );
           const musicianCalls = detectedFunctionCalls.filter(
             (c) => c.name === 'delegate_to_musician'
           );
           const terminalCalls = terminalAutopilotEnabled
             ? detectedFunctionCalls.filter((c) => c.name === 'run_terminal')
             : [];
           const imageCalls = detectedFunctionCalls.filter((c) => c.name === 'generate_image');
           const totalImageRequests = imageCalls.length + syntheticImageCalls.length;

           // Execute lookup_knowledge, recall_chat_history, project_inspector and/or generate_image calls
           if (
             (terminalCalls.length > 0 ||
               musicianCalls.length > 0 ||
               knowledgeCalls.length > 0 ||
               recallCalls.length > 0 ||
               inspectorCalls.length > 0 ||
               totalImageRequests > 0) &&
             !abortController.signal.aborted
           ) {
             sendStep(analyzeStepId, analyzeLabel, 'done');
             if (currentPhase === 'thinking') {
               sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
             }

             const functionResponseParts: Part[] = [];
             const extraMultimodalParts: Part[] = [];
             let generatedInRound = 0;

             for (const call of terminalCalls) {
               const cmd = String(call.args?.command || '').trim();
               const cwd = typeof call.args?.cwd === 'string' && call.args.cwd.trim() ? call.args.cwd.trim() : '/home/matrixel/Matrixel';
               const reason = typeof call.args?.reason === 'string' && call.args.reason.trim() ? call.args.reason.trim() : cmd.slice(0, 70);
               const selbstschutz = /\bpkill\s+-f\b|\bsystemctl\s+(stop|restart)\s+matrixel\b|\bkillall\s+(-9\s+)?node\b|\brm\s+-rf\s+\/\b|\bmkfs\b|\bdd\s+if=|\bshutdown\b|\breboot\b|\bpoweroff\b/i;
               if (!cmd || selbstschutz.test(cmd)) {
                 functionResponseParts.push({
                   functionResponse: {
                     id: call.id,
                     name: 'run_terminal',
                     response: { ok: false, result: '⛔ Sicherheits-Airbag: Befehl im KI-Autopilot blockiert.' },
                   },
                 });
                 continue;
               }
               const stepId = 'term-auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
               sendStep(stepId, '💻 Autopilot · ' + reason, 'active');
               sendStatus('💻 Autopilot-Terminal: ' + reason);
               const tTarget = body.terminalTarget?.target === 'pi-ssh' ? 'pi-ssh' : 'local';
               const erg = await terminalBrueckeDienst.fuehreAus({
                 command: cmd,
                 cwd,
                 jobKey: stepId,
                 target: tTarget,
                 sshTarget: tTarget === 'pi-ssh' ? body.terminalTarget?.sshTarget : undefined,
               });
               sendStep(stepId, '💻 Autopilot · ' + reason + ' (EXIT=' + (erg.exitCode ?? '?') + ')', erg.ok ? 'done' : 'error');
               const outTxt = ((erg.stdout || '') + (erg.stderr ? '\n[STDERR]\n' + erg.stderr : '')).slice(-14000) || '(leer)';
               functionResponseParts.push({
                 functionResponse: {
                   id: call.id,
                   name: 'run_terminal',
                   response: { ok: erg.ok, exitCode: erg.exitCode, result: outTxt },
                 },
               });
             }

             for (const call of musicianCalls) {
               const mRole = String(call.args?.role || 'hausgeist');
               const mSheet = String(call.args?.scoreSheet || '');
               const mInput = typeof call.args?.inputText === 'string' ? call.args.inputText : '';
               const stepId = 'orchester-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
               sendStep(stepId, '🎻 Orchester-Musiker (' + mRole + ') spielt Mini-Notenblatt…', 'active');
               sendStatus('🎻 Lokaler Musiker (' + mRole + ') arbeitet…');
               const resMus = await defaultOsKiOrchesterService.fuehreMusikerAuftragAus({
                 role: mRole,
                 scoreSheet: mSheet,
                 inputText: mInput,
               });
               sendStep(
                 stepId,
                 resMus.ok
                   ? '🎻 Orchester-Musiker (' + mRole + ' · ' + resMus.modelUsed + ') fertig'
                   : '🎻 Lokaler Musiker nicht erreichbar – Dirigent übernimmt direkt',
                 resMus.ok ? 'done' : 'error'
               );
               functionResponseParts.push({
                 functionResponse: {
                   id: call.id,
                   name: 'delegate_to_musician',
                   response: {
                     ok: resMus.ok,
                     modelUsed: resMus.modelUsed,
                     result: resMus.ok
                       ? resMus.antwort
                       : 'Lokaler Musiker nicht aktiv (' + (resMus.fehler || 'offline') + '). Erledige die Aufgabe direkt selbst.',
                   },
                 },
               });
             }

             for (const call of knowledgeCalls) {
               const qArg = String(call.args?.query || '*');
               const scArg = String(call.args?.scope || 'all');
               const limArg = typeof call.args?.limit === 'number' ? call.args.limit : 10;
               const stepId = 'bibliothekar-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
               const labelQ = qArg === '*' ? scArg : '„' + qArg.slice(0, 40) + '“ (' + scArg + ')';
               sendStep(stepId, '📚 Haus-Bibliothekar schlägt nach: ' + labelQ, 'active');
               sendStatus('Haus-Bibliothekar durchsucht ' + scArg + '…');
               const resBib = hausBibliothekarEngine.beantworteKiWissensAbfrage({
                 query: qArg,
                 scope: scArg,
                 limit: limArg,
               });
               sendStep(
                 stepId,
                 '📚 Haus-Bibliothekar: ' + resBib.trefferAnzahl + ' Treffer für ' + labelQ,
                 'done'
               );
               functionResponseParts.push({
                 functionResponse: {
                   id: call.id,
                   name: 'lookup_knowledge',
                   response: {
                     ok: resBib.ok,
                     count: resBib.trefferAnzahl,
                     result: resBib.bericht,
                   },
                 },
               });
             }

             for (const call of inspectorCalls) {
               const tName = call.name || 'read_project_file';
               const stepId = `inspector-${tName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
               const previewArg =
                 tName === 'read_project_file'
                   ? String(call.args?.filePath || '')
                   : String(call.args?.query || '');
               sendStep(
                 stepId,
                 tName === 'read_project_file'
                   ? `📖 Dirigent liest ${previewArg}…`
                   : `🔎 Späher durchsucht Projekt nach „${previewArg.slice(0, 40)}“…`,
                 'active'
               );
               sendStatus(
                 tName === 'read_project_file'
                   ? `Dirigent liest ${previewArg}…`
                   : `Späher durchsucht Projekt…`
               );
               const resInsp = executeServerProjectInspector(
                 tName,
                 call.args ?? {},
                 body.projectId
               );
               sendStep(
                 stepId,
                 resInsp.stepLabel,
                 resInsp.ok ? 'done' : 'error',
                 resInsp.stepDetail
               );
               functionResponseParts.push({
                 functionResponse: {
                   id: call.id,
                   name: tName,
                   response: {
                     ok: resInsp.ok,
                     result: resInsp.output,
                   },
                 },
               });
             }

              for (const call of recallCalls) {
                sendStep('memory-recall', 'Originalverlauf wird durchsucht…', 'active');
                sendStatus('Originalverlauf / Datei wird nachgeladen…');
                const recallRes = resolveArchivedRecall(call.args);
                if (recallRes.found && recallRes.recalledRange) {
                  writeSse({ recalledRange: recallRes.recalledRange });
                }
                sendStep(
                  'memory-recall',
                  `Originalverlauf nachgeladen (${recallRes.reasonLabel})`,
                  'done',
                  recallRes.inlineParts.length > 0
                    ? `${Math.floor(recallRes.inlineParts.length / 2)} Datei(en)`
                    : undefined
                );
                functionResponseParts.push({
                  functionResponse: {
                    id: call.id,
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
                    : lastUserMessage?.content?.trim() || 'Kreatives Bild';
                const aspectArg =
                  typeof call.args?.aspectRatio === 'string' ? call.args.aspectRatio : '1:1';

                sendStep(
                  'image-gen',
                  `Bild wird mit ${resolvedLiveImageModel || 'Bild-KI'} generiert`,
                  'active',
                  aspectArg
                );
                sendStatus('Bild wird generiert…');

                try {
                  const { images, text } = await generateImageWithGemini(
                    promptArg,
                    aspectArg,
                    attemptController.signal
                  );
                  for (const img of images) {
                    generatedInRound += 1;
                    overallStreamedAnyContent = true;
                    writeSse({ image: img });
                  }
                  sendStep(
                    'image-gen',
                    images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
                    images.length > 0 ? 'done' : 'error'
                  );
                  functionResponseParts.push({
                    functionResponse: {
                      id: call.id,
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
                    requestedModel: resolvedLiveImageModel || requestedModel,
                  });
                  sendStep('image-gen', 'Bildgenerierung fehlgeschlagen', 'error');
                  functionResponseParts.push({
                    functionResponse: {
                      id: call.id,
                      name: 'generate_image',
                      response: { ok: false, error: errMsg },
                    },
                  });
                }
              }

              for (const synCall of syntheticImageCalls) {
                sendStep(
                  'image-gen',
                  `Bild wird mit ${resolvedLiveImageModel || 'Bild-KI'} generiert`,
                  'active',
                  synCall.aspectRatio
                );
                sendStatus('Bild wird generiert…');
                try {
                  const { images, text } = await generateImageWithGemini(
                    synCall.prompt,
                    synCall.aspectRatio,
                    attemptController.signal
                  );
                  for (const img of images) {
                    generatedInRound += 1;
                    overallStreamedAnyContent = true;
                    writeSse({ image: img });
                  }
                  sendStep(
                    'image-gen',
                    images.length > 0 ? 'Bild erfolgreich generiert' : 'Kein Bild erhalten',
                    images.length > 0 ? 'done' : 'error'
                  );
                  if (images.length === 0) {
                    throw new Error(
                      text ||
                        'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
                    );
                  }
                } catch (synErr: unknown) {
                  sendStep('image-gen', 'Bildgenerierung fehlgeschlagen', 'error');
                  throw new Error(
                    formatGeminiErrorMessage(synErr, {
                      hasCurrentPdf,
                      isImageRequest: true,
                      requestedModel: resolvedLiveImageModel || requestedModel,
                    })
                  );
                }
              }

              if (functionResponseParts.length > 0 && !abortController.signal.aborted) {
                if (generatedInRound > 0) {
                  disableImageNextRound = true;
                  followUpInstructionOverride = baseInstruction
                    ? `${baseInstruction}\n\nDas angeforderte Bild wurde bereits erfolgreich über \`generate_image\` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch. Gib KEIN JSON, KEINEN Codeblock, KEINE Bild-URLs und KEINEN Tool-/Action-Block aus.`
                    : 'Das angeforderte Bild wurde bereits erfolgreich über `generate_image` erstellt und wird direkt über deiner Antwort im Chat angezeigt. Bestätige dies kurz und natürlich auf Deutsch. Gib KEIN JSON, KEINEN Codeblock, KEINE Bild-URLs und KEINEN Tool-/Action-Block aus.';
                }
                currentPhase = 'waiting';
                sendStatus('Nachgeladene Informationen werden ausgewertet…');
                turnContents.push(
                  { role: 'model', parts: rawModelParts },
                  { role: 'user', parts: [...functionResponseParts, ...extraMultimodalParts] }
                );
                completedRoundsUsage = latestUsage;
                continue;
              }

              if (
                syntheticImageCalls.length > 0 &&
                generatedInRound > 0 &&
                !roundTextEmitted.trim() &&
                !abortController.signal.aborted
              ) {
                currentPhase = 'answering';
                overallStreamedAnyContent = true;
                writeSse({
                  text:
                    generatedInRound > 1
                      ? 'Hier sind die erstellten Bilder!'
                      : 'Hier ist das erstellte Bild!',
                });
              }
            }

           if (
             !roundTextEmitted.trim() &&
             musicianCalls.length === 0 &&
             knowledgeCalls.length === 0 &&
             recallCalls.length === 0 &&
             inspectorCalls.length === 0 &&
             totalImageRequests === 0 &&
             !recoveryTriggered &&
              !abortController.signal.aborted &&
              !attemptController.signal.aborted
            ) {
              recoveryTriggered = true;
              console.warn(
                `[gemini-chat] model=${activeRoundModel} round=${round} ended without answer text (thoughtLen=${roundThoughtEmitted.length}, finishReason=${lastFinishReason || 'unknown'})`
              );
              if (roundThoughtEmitted.trim()) {
                sendStep('thinking', 'Modell denkt nach & strukturiert Antwort', 'done');
              }
              const nextRecoveryModel = activeRoundModel;
              if (nextRecoveryModel !== activeRoundModel) {
                activeRoundModel = nextRecoveryModel;
                writeSse({ model: activeRoundModel });
                sendStep(
                  'fallback',
                  `Automatische Fertigstellung mit ${activeRoundModel}`,
                  'done'
                );
              }
              currentPhase = 'answering';
              sendStep('writing', 'Antwort wird formuliert', 'active');
              sendStatus('Antwort wird ausformuliert…');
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

          if (groundingSources.size > 0 && !abortController.signal.aborted) {
            const sourceLines = [...groundingSources.entries()]
              .slice(0, 6)
              .map(([uri, title]) => `- [${title}](${uri})`)
              .join('\n');
            writeSse({ text: `\n\n**Quellen:**\n${sourceLines}` });
          }
        } catch (err) {
          if (timedOutWaitingForFirstChunk) {
            throw new Error('HYDROGEN_FIRST_CHUNK_TIMEOUT');
          }
          throw err;
        } finally {
          if (firstChunkTimer) clearTimeout(firstChunkTimer);
          abortController.signal.removeEventListener('abort', onClientAbort);
        }
      };

      try {
        try {
          await runModelStream(requestedModel);
        } catch (primaryErr: unknown) {
          const fallbackModel = liveChatCandidates.find((id) => id !== requestedModel);
          const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          const isNotFoundOrUnavailable =
            !abortController.signal.aborted &&
            !overallStreamedAnyContent &&
            Boolean(fallbackModel) &&
            (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('503') || msg.includes('UNAVAILABLE'));
          if (!isNotFoundOrUnavailable || !fallbackModel) {
            throw primaryErr;
          }
          writeSse({
            model: fallbackModel,
            status: `Wechsle automatisch auf verfügbares Live-Modell ${fallbackModel}…`,
          });
          sendStep('fallback', `Automatischer Wechsel auf ${fallbackModel}`, 'done');
          await runModelStream(fallbackModel);
        }
      } finally {
        clearInterval(waitTicker);
      }

      if (!abortController.signal.aborted && !res.writableEnded) {
        if (overallStreamedAnyContent) {
          sendStep('writing', 'Antwort wird formuliert', 'done');
        }
        writeSse({
          done: true,
          usage: latestUsage,
          groundingUsed: groundingUsedForRequest,
        });
        res.end();
      }
    } catch (err: unknown) {
      const message = formatGeminiErrorMessage(err, {
        hasCurrentPdf: Boolean(
          messages.some((m) =>
            (m.attachments ?? []).some((a) => a.mimeType === 'application/pdf')
          )
        ),
        isImageRequest: Boolean(
          body.forceImage || isDirectGeminiImageModel(requestedModel)
        ),
        requestedModel,
      });
      if (!res.writableEnded) {
        writeSse({ error: message });
        res.end();
      }
    }
  });

}
