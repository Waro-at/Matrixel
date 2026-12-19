// Matrixel Native Cloud — Gemini Bild-Generator (Direct-Image-Modus & Tool-Aufruf)
import type { Attachment } from '../../types/chat';
import { nativeFetch } from '../nativeHttp';
import {
  ALLOWED_ASPECT_RATIOS,
  isDirectGeminiImageModel,
  GEMINI_REST_BASE,
  type NativePayloadAttachment,
  type NativeStreamCallbacks,
} from './nativeCloudTypes';
import { formatGeminiErrorMessage, resolveNativeLiveGeminiCandidates } from './NativeCloudHelpers';
import { buildZeroThinkingConfig } from './NativeToolCallParser';

export interface GeminiImageExecutorContext {
  apiKey: string;
  model: string;
  currentImageAttachments: NativePayloadAttachment[];
  hasCurrentImages: boolean;
  hasCurrentPdf: boolean;
  signal: AbortSignal;
  onUsageUpdate?: (u: { inputTokens?: number; outputTokens?: number; totalTokens?: number }) => void;
  callbacks: NativeStreamCallbacks;
  startTime: number;
}

export class NativeGeminiImageExecutor {
  constructor(private readonly ctx: GeminiImageExecutorContext) {}

  async generateImageDirect(
    promptText: string,
    aspectRatioRaw: string | undefined,
    imageModelId?: string
  ): Promise<{ images: Attachment[]; text: string }> {
    const { apiKey, currentImageAttachments, hasCurrentImages, hasCurrentPdf, signal } = this.ctx;
    const liveImgs = await resolveNativeLiveGeminiCandidates(apiKey, 'image', imageModelId);
    const resolvedImgModel = (imageModelId && isDirectGeminiImageModel(imageModelId) ? imageModelId : liveImgs[0]) || '';
    if (!resolvedImgModel) throw new Error('Kein aktives Gemini-Bildmodell für diesen API-Schlüssel gefunden.');
    const aspectRatio =
      aspectRatioRaw && ALLOWED_ASPECT_RATIOS.has(aspectRatioRaw) ? aspectRatioRaw : '1:1';
    const imgParts: Array<Record<string, unknown>> = [];
    for (const imgAtt of currentImageAttachments) {
      imgParts.push({
        inlineData: {
          mimeType: imgAtt.mimeType,
          data: imgAtt.data,
        },
      });
    }
    imgParts.push({ text: promptText });

    const imgRes = await nativeFetch(`${GEMINI_REST_BASE}/${resolvedImgModel}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: imgParts }],
        generationConfig: {
          imageConfig: { aspectRatio },
        },
      }),
      signal,
    });

    if (!imgRes.ok) {
      const errText = await imgRes.text().catch(() => '');
      throw new Error(
        formatGeminiErrorMessage(new Error(`HTTP ${imgRes.status}: ${errText}`), {
          hasCurrentPdf,
          isImageRequest: true,
          requestedModel: resolvedImgModel,
        })
      );
    }

    const json = (await imgRes.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    const generatedImages: Attachment[] = [];
    const extraTexts: string[] = [];
    const resParts = json.candidates?.[0]?.content?.parts ?? [];
    resParts.forEach((p, idx) => {
      if (p.inlineData?.data) {
        const mime = p.inlineData.mimeType ?? 'image/png';
        const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
        generatedImages.push({
          id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: `matrixel-bild-${idx + 1}.${ext}`,
          mimeType: mime,
          dataBase64: p.inlineData.data,
          previewUrl: `data:${mime};base64,${p.inlineData.data}`,
        });
      } else if (p.text) {
        extraTexts.push(p.text);
      }
    });

    if (json.usageMetadata) {
      this.ctx.onUsageUpdate?.({
        inputTokens: json.usageMetadata.promptTokenCount ?? 0,
        outputTokens: json.usageMetadata.candidatesTokenCount ?? 0,
        totalTokens: json.usageMetadata.totalTokenCount ?? 0,
      });
    }

    return {
      images: generatedImages,
      text: extraTexts.join('\n').trim(),
    };
  };

  async runDirectImageMode(rawPromptText: string): Promise<void> {
    const { model, callbacks, startTime } = this.ctx;
    let firstTokenMs: number | undefined;
    let accumulated = '';
    let generatedImageCount = 0;
    let latestUsage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined;
    const prevOnUsage = this.ctx.onUsageUpdate;
    this.ctx.onUsageUpdate = (u) => {
      latestUsage = {
        inputTokens: (latestUsage?.inputTokens ?? 0) + (u.inputTokens ?? 0),
        outputTokens: (latestUsage?.outputTokens ?? 0) + (u.outputTokens ?? 0),
        totalTokens: (latestUsage?.totalTokens ?? 0) + (u.totalTokens ?? 0),
      };
      prevOnUsage?.(u);
    };
    const lastUserMessage = { content: rawPromptText };
    const generateImageDirect = this.generateImageDirect.bind(this);
    const liveImgList = await resolveNativeLiveGeminiCandidates(this.ctx.apiKey, 'image', model);
    const targetImageModel = (isDirectGeminiImageModel(model) ? model : liveImgList[0]) || model;
    const promptText = lastUserMessage?.content?.trim() || 'Erstelle ein ansprechendes Bild.';
    callbacks.onModelChange?.(targetImageModel);
    callbacks.onStatus?.(`Bild wird direkt mit ${targetImageModel} generiert…`);
    callbacks.onStep?.({
      id: 'image-gen',
      label: `Bild wird mit ${targetImageModel} generiert`,
      status: 'active',
    });

    const { images, text } = await generateImageDirect(promptText, '1:1', targetImageModel);
    if (images.length === 0) {
      throw new Error(
        text || 'Das Bildmodell hat kein Bild zurückgegeben. Bitte beschreibe das Motiv etwas genauer.'
      );
    }

    for (const img of images) {
      generatedImageCount += 1;
      if (firstTokenMs === undefined) {
        firstTokenMs = Math.round(performance.now() - startTime);
      }
      callbacks.onImage?.(img);
    }
    callbacks.onStep?.({ id: 'image-gen', label: 'Bild erfolgreich generiert', status: 'done' });
    if (text) {
      accumulated += text;
      callbacks.onToken(accumulated);
    }
    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    callbacks.onComplete(accumulated, {
      ...latestUsage,
      durationMs,
      ttftMs: firstTokenMs,
    });
    return;
  }
}
