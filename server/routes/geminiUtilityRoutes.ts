import type { Express, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import type { Part } from '@google/genai';
import { hasConfiguredEnvKey } from '../envAndAuth.ts';
import { buildZeroThinkingConfig, getGeminiClient, sanitizeGeminiModelId } from '../llmServerHelpers.ts';
import { validateSafePublicUrl, fetchPublicUrlText } from '../networkHelpers.ts';
import { defaultDatenschutzZoellner } from '../../src/core/orchester/DatenschutzZoellnerEngine.ts';
import { defaultOsKiStimmbuchDateiDienst } from '../orchester/OsKiStimmbuchDateiDienst.ts';
import { KiStimmbuchWerkzeuge } from '../../src/core/orchester/KiStimmbuchSchema.ts';

export function registerGeminiUtilityRoutes(app: Express): void {
  app.post('/api/gemini/route-thinking', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
      return;
    }
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const body = req.body as { userMessage?: string; lastAssistantMessage?: string; utilityModel?: string };
    const userMessage = (body.userMessage || '').trim().slice(0, buch.denkRouter.maxNutzerZeichen);
    if (!userMessage) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'none' });
      return;
    }
    const candidates = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      'utility',
      sanitizeGeminiModelId(body.utilityModel)
    );
    const routerPrompt = KiStimmbuchWerkzeuge.baueDenkRouterPrompt(
      buch,
      userMessage,
      body.lastAssistantMessage
    );
    for (const modelId of candidates) {
      try {
        const zeroCfg = buildZeroThinkingConfig(modelId);
        const response = await ai.models.generateContent({
          model: modelId,
          contents: routerPrompt,
          config: {
            maxOutputTokens: buch.denkRouter.maxAusgabeTokens,
            ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
          },
        });
        const raw = (response.text ?? '').trim().toUpperCase();
        if (raw.includes('HIGH')) { res.json({ tier: 'high', rawLabel: 'HIGH', modelUsed: modelId }); return; }
        if (raw.includes('MEDIUM')) { res.json({ tier: 'medium', rawLabel: 'MEDIUM', modelUsed: modelId }); return; }
        res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: modelId });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('404') || msg.includes('NOT_FOUND')) continue;
        break;
      }
    }
    res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
  });

  async function runExternalOrLocalUtilityCall(opts: {
    targetSpec: string;
    prompt: string;
    jsonMode?: boolean;
  }): Promise<{ text: string; modelUsed: string }> {
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const target = opts.targetSpec.trim();
    const temp = buch.gedaechtnisVerdichter.temperatur;

    if (target.startsWith('openrouter:') || target.startsWith('openai:') || target.startsWith('mistral:') || target.startsWith('anthropic:')) {
      const colon = target.indexOf(':');
      const prov = target.slice(0, colon).toLowerCase();
      const modelId = target.slice(colon + 1).trim();
      const fullPrompt = opts.jsonMode
        ? opts.prompt + '\n\n' + buch.gedaechtnisVerdichter.jsonNachsatzExtern
        : opts.prompt;

      if (prov === 'anthropic') {
        const key = hasConfiguredEnvKey(process.env.ANTHROPIC_API_KEY) ? process.env.ANTHROPIC_API_KEY!.trim() : "";
        if (!key) throw new Error('Kein Anthropic API-Schlüssel konfiguriert.');
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: modelId, max_tokens: 1600, temperature: temp, messages: [{ role: 'user', content: fullPrompt }] }),
        });
        const j = (await r.json().catch(() => ({}))) as { content?: Array<{ text?: string }>; error?: { message?: string } };
        if (!r.ok) throw new Error(j?.error?.message || `Anthropic Fehler (${r.status})`);
        const text = (j.content || []).map((c) => c.text || '').join('').trim();
        return { text, modelUsed: target };
      }

      const envKeyMap: Record<string, string | undefined> = {
        openrouter: process.env.OPENROUTER_API_KEY,
        openai: process.env.OPENAI_API_KEY,
        mistral: process.env.MISTRAL_API_KEY,
      };
      const urlMap: Record<string, string> = {
        openrouter: 'https://openrouter.ai/api/v1/chat/completions',
        openai: 'https://api.openai.com/v1/chat/completions',
        mistral: 'https://api.mistral.com/v1/chat/completions',
      };
      const apiKey = hasConfiguredEnvKey(envKeyMap[prov]) ? envKeyMap[prov]!.trim() : "";
      if (!apiKey) throw new Error(`Kein ${prov.toUpperCase()} API-Schlüssel konfiguriert.`);
      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      };
      if (prov === 'openrouter') {
        headers['HTTP-Referer'] = 'http://localhost:3000';
        headers['X-Title'] = 'Matrixel Assistant';
      }
      const r = await fetch(urlMap[prov], {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: modelId, temperature: temp, messages: [{ role: 'user', content: fullPrompt }] }),
      });
      const j = (await r.json().catch(() => ({}))) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
      if (!r.ok) throw new Error(j?.error?.message || `${prov} Fehler (${r.status})`);
      return { text: String(j?.choices?.[0]?.message?.content || '').trim(), modelUsed: target };
    }

    const isOll = target.startsWith('ollama::');
    const localModel = target.split('::').slice(1).join('::');
    const localPrompt = opts.jsonMode
      ? opts.prompt + '\n\nAntworte NUR als reines JSON-Objekt mit den Feldern "summaryText" und "updatedStyleAndFacts".'
      : opts.prompt;
    if (isOll) {
      const r = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: localModel,
          stream: false,
          format: opts.jsonMode ? 'json' : undefined,
          options: { temperature: temp },
          messages: [{ role: 'user', content: localPrompt }],
        }),
      });
      if (!r.ok) throw new Error(`Lokales Ollama-Modell „${localModel}“ antwortet nicht (${r.status}).`);
      const j = (await r.json()) as { message?: { content?: string } };
      return { text: String(j?.message?.content || '').trim(), modelUsed: target };
    }
    const r = await fetch('http://127.0.0.1:1234/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: localModel, temperature: temp, messages: [{ role: 'user', content: localPrompt }] }),
    });
    if (!r.ok) throw new Error(`LM Studio Modell „${localModel}“ antwortet nicht (${r.status}).`);
    const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return { text: String(j?.choices?.[0]?.message?.content || '').trim(), modelUsed: target };
  }

  app.post('/api/gemini/memory/compress', async (req: Request, res: Response) => {
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const gv = buch.gedaechtnisVerdichter;
    const body = req.body as {
      messages?: Array<{
        msgIndex: number;
        role: 'user' | 'assistant';
        content: string;
        attachments?: Array<{ name?: string; mimeType?: string; excerpt?: string }>;
      }>;
      currentStyleAndFacts?: string;
      utilityModel?: string;
      fallbackActiveModel?: string;
      mode?: 'chunk' | 'recompress' | 'merge_blocks';
      recalledTopics?: string[];
      language?: string;
    };
    const chunkMessages = Array.isArray(body.messages) ? body.messages : [];
    if (chunkMessages.length === 0) {
      res.status(400).json({ error: 'Keine Nachrichten zur Komprimierung übergeben.' });
      return;
    }
    const formattedChunk = chunkMessages
      .map((m) => {
        const cleanText = (m.content || '')
          .replace(/<think>[\s\S]*?<\/think>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, gv.maxNachrichtZeichen);
        const attHints = (m.attachments ?? [])
          .map((a) => {
            const label = `${a.name || 'Datei'} (${a.mimeType || 'unbekannt'})`;
            const ex = a.excerpt ? ` · Auszug: ${a.excerpt.replace(/\s+/g, ' ').trim().slice(0, gv.maxAnhangAuszugZeichen)}` : '';
            return `${label}${ex}`;
          })
          .join(' | ');
        const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
        const attPart = attHints ? `[Anhänge: ${attHints}] ` : '';
        return `[Msg ${m.msgIndex} · ${speaker}]: ${attPart}${cleanText || '(ohne Begleittext)'}`;
      })
      .join('\n');

    const currentStyle = (body.currentStyleAndFacts || "").trim().slice(0, gv.maxProfilZeichen);
    const recalledHintsText = Array.isArray(body.recalledTopics)
      ? body.recalledTopics.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8).join(', ')
      : '';
    const prompt = KiStimmbuchWerkzeuge.baueVerdichterPrompt(buch, {
      firstIdx: chunkMessages[0].msgIndex,
      lastIdx: chunkMessages[chunkMessages.length - 1].msgIndex,
      currentStyle,
      formattedChunk,
      recalledHintsText,
      langCode: body.language || 'de',
      isMergeBlocks: body.mode === 'merge_blocks',
      isRecompress: body.mode === 'recompress',
    });

    const rawTarget = ((body.utilityModel && body.utilityModel !== 'auto' ? body.utilityModel : body.fallbackActiveModel) || '').trim();
    const isNonGeminiTarget =
      rawTarget.startsWith('ollama::') ||
      rawTarget.startsWith('lmstudio::') ||
      rawTarget.startsWith('openrouter:') ||
      rawTarget.startsWith('openai:') ||
      rawTarget.startsWith('anthropic:') ||
      rawTarget.startsWith('mistral:');

    if (isNonGeminiTarget) {
      try {
        const extRes = await runExternalOrLocalUtilityCall({ targetSpec: rawTarget, prompt, jsonMode: true });
        const cleaned = extRes.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const fb = cleaned.indexOf('{');
        const lb = cleaned.lastIndexOf('}');
        const parsed = JSON.parse(fb >= 0 && lb > fb ? cleaned.slice(fb, lb + 1) : cleaned) as { summaryText?: string; updatedStyleAndFacts?: string };
        res.json({
          summaryText: String(parsed.summaryText || '').trim(),
          updatedStyleAndFacts: String(parsed.updatedStyleAndFacts || currentStyle).trim(),
          modelUsed: extRes.modelUsed,
        });
        return;
      } catch (extErr: unknown) {
        const msg = extErr instanceof Error ? extErr.message : String(extErr);
        res.status(422).json({ error: msg });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Kein aktiver KI-Dienst für die Gedächtnis-Komprimierung konfiguriert.' });
      return;
    }
    const candidates = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      'utility',
      sanitizeGeminiModelId(rawTarget)
    );
    let lastError: unknown = null;
    for (const modelId of candidates) {
      try {
        const zeroCfg = buildZeroThinkingConfig(modelId);
        const response = await ai.models.generateContent({
          model: modelId,
          contents: prompt,
          config: {
            ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summaryText: { type: Type.STRING },
                updatedStyleAndFacts: { type: Type.STRING },
              },
              required: ['summaryText', 'updatedStyleAndFacts'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as { summaryText?: string; updatedStyleAndFacts?: string };
        res.json({
          summaryText: String(parsed.summaryText || '').trim(),
          updatedStyleAndFacts: String(parsed.updatedStyleAndFacts || currentStyle).trim(),
          modelUsed: modelId,
        });
        return;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('404') || msg.includes('NOT_FOUND')) continue;
        break;
      }
    }
    const errMsg = lastError instanceof Error ? lastError.message : 'Gedächtnis-Komprimierung fehlgeschlagen.';
    res.status(422).json({ error: errMsg });
  });

  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Kein Gemini API-Schlüssel für Audio-Transkription konfiguriert.' });
      return;
    }
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const body = req.body as { audioBase64?: string; mimeType?: string; model?: string };
    if (!body.audioBase64 || typeof body.audioBase64 !== 'string') {
      res.status(400).json({ error: 'Keine Audiodaten übergeben.' });
      return;
    }
    const cleanMime = (body.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const candidateModels = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      'audio',
      sanitizeGeminiModelId(body.model)
    );
    const silentToken = buch.audioTranskription.stilleMarkierung;
    let lastError: unknown = null;

    for (const modelId of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: {
            parts: [
              { inlineData: { mimeType: cleanMime, data: body.audioBase64 } },
              { text: buch.audioTranskription.prompt },
            ],
          },
        });
        const rawTranscript = (response.text ?? '').trim();
        const isSilent = rawTranscript === silentToken || rawTranscript === `"${silentToken}"`;
        res.json({ text: isSilent ? '' : rawTranscript, modelUsed: modelId });
        return;
      } catch (err: unknown) {
        lastError = err;
        const rawMsg = err instanceof Error ? err.message : String(err);
        if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND') || rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')) continue;
        break;
      }
    }
    const rawErr = lastError instanceof Error ? lastError.message : 'Sprachaufnahme konnte nicht transkribiert werden.';
    res.status(422).json({ error: rawErr });
  });

  app.post('/api/gemini/tts', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Kein Gemini API-Schlüssel für Sprachausgabe konfiguriert.' });
      return;
    }
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const body = req.body as { text?: string; voiceName?: string; model?: string };
    const cleanText = typeof body.text === 'string' ? body.text.trim().slice(0, buch.vorleseStimme.maxZeichen) : '';
    if (!cleanText) {
      res.status(400).json({ error: 'Kein Text zum Vorlesen übergeben.' });
      return;
    }
    const allowedVoices = new Set(buch.vorleseStimme.erlaubteStimmen);
    const voiceName = body.voiceName && allowedVoices.has(body.voiceName)
      ? body.voiceName
      : buch.vorleseStimme.standardStimme;
    const candidateModels = await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten(
      'tts',
      sanitizeGeminiModelId(body.model)
    );
    if (candidateModels.length === 0) {
      res.status(404).json({ error: 'Kein aktives Gemini-TTS-Modell für diesen API-Schlüssel gefunden.' });
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY!;
    const createVersionedClient = (apiVersion?: string) =>
      new GoogleGenAI({ apiKey, ...(apiVersion ? { apiVersion } : {}) });

    const attempts = [
      { includeMetadata: false, includeSpeechConfig: true },
      { apiVersion: 'v1alpha', includeMetadata: true, includeSpeechConfig: true },
      { includeMetadata: true, includeSpeechConfig: true },
    ];
    let lastError: unknown = null;

    for (const modelId of candidateModels) {
      for (const attempt of attempts) {
        const client = attempt.apiVersion ? createVersionedClient(attempt.apiVersion) : ai;
        try {
          const part: Record<string, unknown> = attempt.includeMetadata
            ? { text: cleanText, speechMetadata: { style: buch.vorleseStimme.sprechStil } }
            : { text: cleanText };
          const config: Record<string, unknown> = { responseModalities: ['AUDIO'] };
          if (attempt.includeSpeechConfig) {
            config.speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName } } };
          }
          const response = await client.models.generateContent({
            model: modelId,
            contents: [{ role: 'user', parts: [part as Part] }],
            config,
          });
          const audioPart = (response.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
          if (!audioPart?.inlineData?.data) {
            throw new Error('Keine Audiodaten vom TTS-Modell erhalten.');
          }
          res.json({
            audioBase64: audioPart.inlineData.data,
            mimeType: audioPart.inlineData.mimeType || 'audio/wav',
            modelUsed: modelId,
          });
          return;
        } catch (err: unknown) {
          lastError = err;
          const rawMsg = err instanceof Error ? err.message : String(err);
          if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND') || rawMsg.includes('429') || rawMsg.includes('PERMISSION_DENIED')) break;
        }
      }
    }
    const rawErr = lastError instanceof Error ? lastError.message : 'Sprachausgabe fehlgeschlagen.';
    res.status(502).json({ error: rawErr.slice(0, 400) });
  });

  app.post('/api/web/research', async (req: Request, res: Response) => {
    const buch = defaultOsKiStimmbuchDateiDienst.gibStimmbuch();
    const wr = buch.webRecherche;
    const body = req.body as { urls?: string[]; query?: string; utilityModel?: string };
    const rawUrls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, wr.maxUrls)
      : [];
    const rawQuery = typeof body.query === "string"
      ? body.query.replace(/\s+/g, ' ').trim().slice(0, wr.maxSuchZeichen)
      : '';
    const cleanQuery = rawQuery
      ? defaultDatenschutzZoellner.pruefeUndAnonymisiere(rawQuery, { strengFuerWebSuche: true }).anonymisierterText
      : '';

    const ai = getGeminiClient();
    const webModelCandidates = ai
      ? await defaultOsKiStimmbuchDateiDienst.ermittleLiveGeminiKandidaten('utility', sanitizeGeminiModelId(body.utilityModel))
      : [];
    const webModel = webModelCandidates[0] || "";
    const zeroCfg = webModel ? buildZeroThinkingConfig(webModel) : undefined;

    const contextSections: string[] = [];
    const sourceMap = new Map<string, string>();
    const fetchedUrls: string[] = [];

    for (const rawUrl of rawUrls) {
      const safeUrl = await validateSafePublicUrl(rawUrl);
      if (!safeUrl) continue;
      try {
        const direct = await fetchPublicUrlText(safeUrl.toString());
        if (direct && direct.text.length >= wr.minDirektTextZeichen) {
          fetchedUrls.push(direct.url);
          sourceMap.set(direct.url, direct.title || safeUrl.hostname);
          contextSections.push(`[Webseite: ${direct.url}]\n${direct.text}`);
          continue;
        }
      } catch {}

      if (ai && webModel) {
        try {
          const urlPrompt = wr.urlZusammenfassungsPrompt.replace(/\{\{url\}\}/g, safeUrl.toString());
          const urlRes = await ai.models.generateContent({
            model: webModel,
            contents: urlPrompt,
            config: {
              ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
              tools: [{ urlContext: {} }],
            },
          });
          const urlSummary = (urlRes.text ?? '').trim();
          if (urlSummary) {
            fetchedUrls.push(safeUrl.toString());
            sourceMap.set(safeUrl.toString(), safeUrl.hostname);
            contextSections.push(`[Webseite: ${safeUrl.toString()}]\n${urlSummary}`);
          }
        } catch {}
      }
    }

    if (cleanQuery && cleanQuery.toUpperCase() !== 'NONE' && ai && webModel) {
      try {
        const searchPrompt = wr.suchZusammenfassungsPrompt.replace(/\{\{query\}\}/g, cleanQuery);
        const searchRes = await ai.models.generateContent({
          model: webModel,
          contents: searchPrompt,
          config: {
            ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
            tools: [{ googleSearch: {} }],
          },
        });
        const searchDigest = (searchRes.text ?? '').trim();
        const gChunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(gChunks)) {
          for (const gc of gChunks) {
            const uri = gc.web?.uri;
            if (uri && !sourceMap.has(uri)) sourceMap.set(uri, gc.web?.title || uri);
          }
        }
        if (searchDigest) contextSections.push(`[Websuche zu „${cleanQuery}“]\n${searchDigest}`);
      } catch {}
    }

    const sources = [...sourceMap.entries()].slice(0, 6).map(([url, title]) => ({ title, url }));
    res.json({
      contextText: contextSections.join('\n\n---\n\n'),
      sources,
      queryUsed: cleanQuery && cleanQuery.toUpperCase() !== 'NONE' ? cleanQuery : null,
      fetchedUrls,
    });
  });
}
