import http from 'http';
import type { Express, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import type { Part } from '@google/genai';
import { hasConfiguredEnvKey } from '../envAndAuth.ts';
import { ALLOWED_UTILITY_MODELS, buildZeroThinkingConfig, getGeminiClient } from '../llmServerHelpers.ts';
import { validateSafePublicUrl, fetchPublicUrlText } from '../networkHelpers.ts';

export function registerGeminiUtilityRoutes(app: Express): void {
  // Auto-Router: classifies ONLY the new user message + last assistant reply with zero thinking & maxOutputTokens: 10
  app.post('/api/gemini/route-thinking', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
      return;
    }

    const body = req.body as {
      userMessage?: string;
      lastAssistantMessage?: string;
      utilityModel?: string;
    };

    const userMessage = (body.userMessage || '').trim().slice(0, 2500);
    const lastAssistant = (body.lastAssistantMessage || '').trim().slice(0, 1200);
    if (!userMessage) {
      res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'none' });
      return;
    }

    const requestedUtil =
      body.utilityModel && ALLOWED_UTILITY_MODELS.has(body.utilityModel)
        ? body.utilityModel
        : 'gemini-3.1-flash-lite';
    const candidates =
      requestedUtil === 'gemini-3.1-flash-lite'
        ? ['gemini-3.1-flash-lite']
        : [requestedUtil, 'gemini-3.1-flash-lite'];

    const routerPrompt = [
      'Klassifiziere streng sparsam den nötigen Denkaufwand für die nächste Antwort.',
      'Antworte mit EXAKT EINEM Label (ohne Erklärung):',
      '- OFF_OR_MIN : Standardwissen, Smalltalk, kurze Fragen, einfache Textarbeit, Übersetzung',
      '- MEDIUM : Abwägung, Strukturierung, Planung, mehrteilige Vergleiche',
      '- HIGH : Komplexe Logik, Mathematik, Beweise, Architektur, kniffliges Code-Debugging',
      '',
      lastAssistant ? `Letzte KI-Antwort (Auszug): ${lastAssistant}` : '',
      `Neue Nutzer-Nachricht: ${userMessage}`,
    ]
      .filter(Boolean)
      .join('\n');

    for (const modelId of candidates) {
      try {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: routerPrompt,
          config: {
            maxOutputTokens: 10,
            thinkingConfig: buildZeroThinkingConfig(modelId),
          },
        });
        const raw = (response.text ?? '').trim().toUpperCase();
        if (raw.includes('HIGH')) {
          res.json({ tier: 'high', rawLabel: 'HIGH', modelUsed: modelId });
          return;
        }
        if (raw.includes('MEDIUM')) {
          res.json({ tier: 'medium', rawLabel: 'MEDIUM', modelUsed: modelId });
          return;
        }
        res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: modelId });
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('404') || msg.includes('NOT_FOUND')) {
          continue;
        }
        break;
      }
    }

    res.json({ tier: 'off_min', rawLabel: 'OFF_OR_MIN', modelUsed: 'fallback' });
  });

  // Hierarchical Memory Chunk Compressor (uses fast cheap model with disabled thinking)

  async function runUniversalUtilityCall(opts: {
    utilityModel?: string;
    fallbackActiveModel?: string;
    prompt: string;
    jsonMode?: boolean;
  }): Promise<{ text: string; modelUsed: string }> {
    let target = (opts.utilityModel || '').trim();
    if (!target || target === 'auto') {
      target = (opts.fallbackActiveModel || '').trim() ||
        (hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY) ? 'openrouter:google/gemini-2.5-flash-lite' : 'gemini-3.1-flash-lite');
    }

    // 1. OpenRouter (openrouter:...)
    if (target.startsWith('openrouter:')) {
      const orKey = hasConfiguredEnvKey(process.env.OPENROUTER_API_KEY) ? process.env.OPENROUTER_API_KEY!.trim() : '';
      if (!orKey) throw new Error('Kein OpenRouter API-Schlüssel konfiguriert.');
      const orModel = target.slice('openrouter:'.length);
      const orPrompt = opts.jsonMode
        ? opts.prompt + '\n\nWICHTIG: Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt {"summaryText": "...", "updatedStyleAndFacts": "..."} ohne Markdown-Codeblöcke! WICHTIG: Halte summaryText NICHT zu knapp — schreibe lieber ein paar klare Sätze mehr inkl. sichtbarer UI-Details (Buttons, Schildchen, Hinweise), Entscheidungen, Dateinamen und Begründungen!'
        : opts.prompt;
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${orKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'http://localhost:3000',
          'X-Title': 'Matrixel Assistant',
        },
        body: JSON.stringify({
          model: orModel,
          temperature: 0.2,
          messages: [{ role: 'user', content: orPrompt }],
        }),
      });
      const j = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) {
        throw new Error(j?.error?.message || `OpenRouter Fehler (${r.status})`);
      }
      const rawContent = String(j?.choices?.[0]?.message?.content || '').trim();
      return { text: rawContent, modelUsed: target };
    }

    // 2. Lokal Ollama (ollama::...) oder LM Studio (lmstudio::...)
    if (target.startsWith('ollama::') || target.startsWith('lmstudio::')) {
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
            options: { temperature: 0.2 },
            messages: [{ role: 'user', content: localPrompt }],
          }),
        });
        if (!r.ok) throw new Error(`Lokales Ollama-Modell „${localModel}“ antwortet nicht (${r.status}).`);
        const j = (await r.json()) as any;
        return { text: String(j?.message?.content || '').trim(), modelUsed: target };
      } else {
        const r = await fetch('http://127.0.0.1:1234/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: localModel,
            temperature: 0.2,
            messages: [{ role: 'user', content: localPrompt }],
          }),
        });
        if (!r.ok) throw new Error(`LM Studio Modell „${localModel}“ antwortet nicht (${r.status}).`);
        const j = (await r.json()) as any;
        return { text: String(j?.choices?.[0]?.message?.content || '').trim(), modelUsed: target };
      }
    }

    // 3. Direktes Google Gemini (Fallback)
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('Kein direkter Gemini API-Schlüssel vorhanden. Bitte wähle ein OpenRouter- oder lokales Modell.');
    }
    const cleanGemModel = target.replace(/^gemini::/, '') || 'gemini-3.1-flash-lite';
    const response = await ai.models.generateContent({
      model: cleanGemModel,
      contents: opts.prompt,
      config: opts.jsonMode
        ? { thinkingConfig: buildZeroThinkingConfig(cleanGemModel), responseMimeType: 'application/json' }
        : { thinkingConfig: buildZeroThinkingConfig(cleanGemModel) },
    });
    return { text: String(response.text ?? '').trim(), modelUsed: cleanGemModel };
  }

  app.post('/api/gemini/memory/compress', async (req: Request, res: Response) => {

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

    const requestedUtil =
      body.utilityModel && ALLOWED_UTILITY_MODELS.has(body.utilityModel)
        ? body.utilityModel
        : 'gemini-3.1-flash-lite';
    const candidates =
      requestedUtil === 'gemini-3.1-flash-lite'
        ? ['gemini-3.1-flash-lite']
        : [requestedUtil, 'gemini-3.1-flash-lite'];

    const formattedChunk = chunkMessages
      .map((m) => {
        const cleanText = (m.content || '')
          .replace(/<think>[\s\S]*?<\/think>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 2200);
        const attHints = (m.attachments ?? [])
          .map((a) => {
            const label = `${a.name || 'Datei'} (${a.mimeType || 'unbekannt'})`;
            const ex = a.excerpt ? ` · Auszug: ${a.excerpt.replace(/\s+/g, ' ').trim().slice(0, 400)}` : '';
            return `${label}${ex}`;
          })
          .join(' | ');
        const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
        const attPart = attHints ? `[Anhänge: ${attHints}] ` : '';
        return `[Msg ${m.msgIndex} · ${speaker}]: ${attPart}${cleanText || '(ohne Begleittext)'}`;
      })
      .join('\n');

    const firstIdx = chunkMessages[0].msgIndex;
    const lastIdx = chunkMessages[chunkMessages.length - 1].msgIndex;
    const currentStyle = (body.currentStyleAndFacts || '').trim().slice(0, 2000);
    const isRecompress = body.mode === 'recompress';
    const recalledHintsText = Array.isArray(body.recalledTopics) && body.recalledTopics.length > 0
      ? body.recalledTopics
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8)
          .join(', ')
      : '';

    const langCode = (body.language || 'de').trim().toLowerCase();
    const LANG_NAMES: Record<string, string> = {
      de: 'German',
      en: 'English',
      fr: 'French',
      es: 'Spanish',
      it: 'Italian',
      nl: 'Dutch',
      pl: 'Polish',
      pt: 'Portuguese',
      uk: 'Ukrainian',
      tr: 'Turkish',
      ja: 'Japanese',
      zh: 'Chinese',
    };
    const targetLangName = LANG_NAMES[langCode] || 'German';
    const languageRule =
      langCode === 'de'
        ? 'Schreibe sowohl summaryText als auch updatedStyleAndFacts auf Deutsch.'
        : `CRITICAL LANGUAGE RULE: Write BOTH summaryText and updatedStyleAndFacts exclusively in ${targetLangName} (${langCode}).`;

    const isMergeBlocks = body.mode === 'merge_blocks';
    const prompt = [
      isMergeBlocks
        ? `Verschmelze die folgenden aufeinanderfolgenden Logbuch-Blöcke aus [Msg ${firstIdx}-${lastIdx}] zu EINEM einzigen, informationsdichten Kapitel-Block.`
        : `Erstelle für den Chat-Abschnitt [Msg ${firstIdx}-${lastIdx}] eine extrem kompakte, faktenvollständige Verdichter-Logbuch-Zusammenfassung.`,
      'Strikte Regeln:',
      `0. ${languageRule}`,
      isMergeBlocks
        ? '1. summaryText: Bewahre ZWINGEND alle konkreten Dateipfade, Funktionsnamen, Versionsstände, getroffenen Architektur-Entscheidungen, Regeln sowie alle Bild-/PDF-/Datei-Verweise samt Msg-Nummer (z. B. `Bild „x.png“ (Msg 54)`). Streiche nur doppelte Zwischenschritte, Wiederholungen und überholte Sackgassen. Strukturiere als dichte, glasklare Stichpunkte (ca. 180–320 Wörter).'
        : '1. summaryText: Fasse ausschließlich tatsächlich in diesen Nachrichten vorkommende konkrete Fakten, technische Angaben, Werte, Codewörter, Namen, Entscheidungen und Präferenzen als kompakte Stichpunkte zusammen (max. ~170 Wörter). Wenn Dateien, PDFs oder Bilder hochgeladen wurden, notiere zwingend deren exakten Dateinamen, Typ und Msg-Nummer (z. B. `Datei „bericht.pdf“ (Msg 4): Thema/Kerninhalt` oder `Bild „screenshot.png“ (Msg 6)`), damit sie bei Bedarf im Original wiedergefunden werden können.',
      isRecompress
        ? '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Übernimm alle echten vorhandenen Fakten/Vorlieben aus dem bisherigen Profil, ergänze neue konkrete Fakten aus diesem Abschnitt und entferne Platzhalter wie „unbekannt“. Wende gezielte Signal-zu-Rausch-Schärfung an: Themen, Personen, Symbole, Codewörter und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden präziser geschärft. Einmalige Nebensächlichkeiten ohne Wiederkehr dürfen verblassen/entfallen, damit nur der wesentliche Kern glasklar bleibt (max. ~180–200 Wörter).'
        : '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Pflege das Beziehungs- & Stil-Profil mit Fokus auf synaptische Verstärkung und hohes Signal-zu-Rausch-Verhältnis: Themen, Personen, Symbole, Codewörter, Vorlieben und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden schärfer/präziser herausgearbeitet. Einmalige Nebensächlichkeiten ohne Relevanz dürfen allmählich verblassen/entfallen, während der wesentliche Kern und dauerhafte Fakten erhalten bleiben (max. ~180–200 Wörter).',
      '3. VERBOTEN: Schreibe NIEMALS darüber, was NICHT genannt wurde oder „aktuell unbekannt“ sei (keine Sätze wie „unbekannt“, „keine weiteren Details“, „nicht definiert“ oder „nicht genannt“).',
      '',
      'Bisheriges Beziehungs- & Stil-Profil:',
      currentStyle || '(noch leer)',
      ...(recalledHintsText
        ? ['', `Zuletzt aktiv aus dem Archiv abgerufene Themen (besonders hoch gewichten): ${recalledHintsText}`]
        : []),
      '',
      'Zu komprimierende Original-Nachrichten:',
      formattedChunk,
    ].join('\n');

    try {
      const uniRes = await runUniversalUtilityCall({
        utilityModel: body.utilityModel,
        fallbackActiveModel: body.fallbackActiveModel,
        prompt,
        jsonMode: true,
      });
      const cleanedJson = uniRes.text
        .replace(/^\s*```(?:json)?\s*/i, '')
        .replace(/\s*```\s*$/i, '')
        .trim();
      const firstBrace = cleanedJson.indexOf('{');
      const lastBrace = cleanedJson.lastIndexOf('}');
      const sliceJson = firstBrace >= 0 && lastBrace > firstBrace ? cleanedJson.slice(firstBrace, lastBrace + 1) : cleanedJson;
      const parsed = JSON.parse(sliceJson) as { summaryText?: string; updatedStyleAndFacts?: string };
      res.json({
        summaryText: (parsed.summaryText || '').trim(),
        updatedStyleAndFacts: (parsed.updatedStyleAndFacts || currentStyle).trim(),
        modelUsed: uniRes.modelUsed,
      });
      return;
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const low = rawMsg.toLowerCase();
      let cleanErr = rawMsg;
      if (low.includes('spending cap') || low.includes('resource_exhausted') || low.includes('429') || low.includes('quota')) {
        cleanErr = 'Das gewählte Hintergrund-Modell hat sein Anbieter-Limit erreicht. Bitte wähle ein OpenRouter- oder lokales Modell oder „Automatisch (Haupt-KI übernimmt)“.';
      } else if (rawMsg.trim().startsWith('{')) {
        cleanErr = 'Das gewählte Hintergrund-Modell konnte die Anfrage nicht verarbeiten (Anbieter-Limit oder Schlüssel prüfen).';
      }
      res.status(502).json({ error: cleanErr });
      return;
    }
  });

  // Server-side audio transcription fallback (uses multimodal Gemini Flash Lite / Hydrogen for Linux/mobile browsers without Web Speech API)
  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Kein Gemini API-Schlüssel für Audio-Transkription konfiguriert.',
      });
      return;
    }

    const body = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!body.audioBase64 || typeof body.audioBase64 !== 'string') {
      res.status(400).json({ error: 'Keine Audiodaten übergeben.' });
      return;
    }

    const cleanMime = (body.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const candidateModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
    let lastError: unknown = null;

    for (const modelId of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: body.audioBase64,
                },
              },
              {
                text: 'Transkribiere ausschließlich tatsächlich gesprochene Wörter in dieser Audioaufnahme wortgenau (ohne Anführungszeichen, Zeitstempel oder Erklärungen). Rate und erfinde niemals Text. Wenn nur Stille, Hintergrundgeräusche oder keine verständliche Sprache zu hören sind, gib exakt und ausschließlich [SILENT] zurück. Bevorzuge Deutsch, wenn Deutsch gesprochen wird.',
              },
            ],
          },
        });

        const rawTranscript = (response.text ?? '').trim();
        const transcript =
          rawTranscript === '[SILENT]' || rawTranscript === '"[SILENT]"'
            ? ''
            : rawTranscript;
        res.json({ text: transcript });
        return;
      } catch (err: unknown) {
        lastError = err;
        const rawMsg = err instanceof Error ? err.message : String(err);
        const shouldTryFallback =
          rawMsg.includes('404') ||
          rawMsg.includes('NOT_FOUND') ||
          rawMsg.includes('503') ||
          rawMsg.includes('UNAVAILABLE');
        if (!shouldTryFallback) {
          break;
        }
      }
    }

    const rawErr =
      lastError instanceof Error
        ? lastError.message
        : 'Sprachaufnahme konnte nicht transkribiert werden.';
    let friendly = 'Sprachaufnahme konnte nicht transkribiert werden.';
    if (rawErr.includes('429') || rawErr.includes('RESOURCE_EXHAUSTED')) {
      friendly = 'Anfragelimit erreicht (429). Bitte warte kurz und versuche es erneut.';
    } else if (rawErr.includes('PERMISSION_DENIED') || rawErr.includes('API_KEY_INVALID')) {
      friendly = 'Gemini API-Schlüssel fehlt oder hat keine Berechtigung (Settings > Secrets).';
    } else if (rawErr.includes('503') || rawErr.includes('UNAVAILABLE')) {
      friendly = 'Der Transkriptionsdienst ist kurzzeitig ausgelastet. Bitte gleich erneut versuchen.';
    }
    res.status(422).json({ error: friendly });
  });

  // Server-side Text-to-Speech fallback (uses Gemini 3.8 Flash Lite TTS for Linux/browsers without working speechSynthesis)
  app.post('/api/gemini/tts', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Kein Gemini API-Schlüssel für Sprachausgabe konfiguriert.',
      });
      return;
    }

    const body = req.body as {
      text?: string;
      voiceName?: string;
    };

    const cleanText = typeof body.text === 'string' ? body.text.trim().slice(0, 3200) : '';
    if (!cleanText) {
      res.status(400).json({ error: 'Kein Text zum Vorlesen übergeben.' });
      return;
    }

    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const voiceName =
      body.voiceName && allowedVoices.has(body.voiceName) ? body.voiceName : 'Kore';

    const candidateModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    let lastError: unknown = null;

    const apiKey = process.env.GEMINI_API_KEY!;
    const createVersionedClient = (apiVersion?: string) =>
      new GoogleGenAI({
        apiKey,
        ...(apiVersion ? { apiVersion } : {}),
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

    const tryGenerateTts = async (
      client: GoogleGenAI,
      modelId: string,
      opts: { includeMetadata: boolean; includeSpeechConfig: boolean }
    ) => {
      const part: Record<string, unknown> = opts.includeMetadata
        ? {
            text: cleanText,
            speechMetadata: {
              style: 'Clear, natural German narrator reading an assistant response aloud',
            },
          }
        : { text: cleanText };

      const config: Record<string, unknown> = {
        responseModalities: ['AUDIO'],
      };
      if (opts.includeSpeechConfig) {
        config.speechConfig = {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        };
      }

      return client.models.generateContent({
        model: modelId,
        contents: [
          {
            role: 'user',
            parts: [part as Part],
          },
        ],
        config,
      });
    };

    const attempts: Array<{
      apiVersion?: string;
      includeMetadata: boolean;
      includeSpeechConfig: boolean;
    }> = [
      { apiVersion: 'v1alpha', includeMetadata: true, includeSpeechConfig: true },
      { includeMetadata: true, includeSpeechConfig: true },
      { includeMetadata: false, includeSpeechConfig: true },
      { includeMetadata: false, includeSpeechConfig: false },
    ];

    for (const modelId of candidateModels) {
      for (const attempt of attempts) {
        const client = attempt.apiVersion ? createVersionedClient(attempt.apiVersion) : ai;
        try {
          const response = await tryGenerateTts(client, modelId, attempt);
          const parts = response.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find((p) => p.inlineData?.data);
          const base64Audio = audioPart?.inlineData?.data;
          const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

          if (!base64Audio) {
            throw new Error(
              `Keine Audiodaten vom TTS-Modell erhalten (candidates=${response.candidates?.length ?? 0}, finishReason=${response.candidates?.[0]?.finishReason ?? 'unknown'}).`
            );
          }

          res.json({
            audioBase64: base64Audio,
            mimeType,
            modelUsed: modelId,
          });
          return;
        } catch (err: unknown) {
          lastError = err;
          const rawMsg = err instanceof Error ? err.message : String(err);
          console.error(
            `[TTS] model=${modelId} apiVersion=${attempt.apiVersion ?? 'default'} meta=${attempt.includeMetadata} speechCfg=${attempt.includeSpeechConfig} error:`,
            rawMsg
          );
          const isAuthOrRateError =
            rawMsg.includes('429') ||
            rawMsg.includes('RESOURCE_EXHAUSTED') ||
            rawMsg.includes('PERMISSION_DENIED') ||
            rawMsg.includes('API_KEY_INVALID');
          if (isAuthOrRateError) {
            break;
          }
          // If 404/NOT_FOUND, break inner attempts and try next model
          if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')) {
            break;
          }
        }
      }
    }

    const rawErr =
      lastError instanceof Error ? lastError.message : 'Sprachausgabe fehlgeschlagen.';
    let statusCode = 502;
    let friendly = 'Sprachausgabe konnte nicht erzeugt werden.';
    if (rawErr.includes('429') || rawErr.includes('RESOURCE_EXHAUSTED')) {
      statusCode = 429;
      friendly = 'TTS-Limit erreicht (429). Bitte kurz warten und erneut versuchen.';
    } else if (
      rawErr.includes('PERMISSION_DENIED') ||
      rawErr.includes('API_KEY_INVALID') ||
      rawErr.includes('403')
    ) {
      statusCode = 403;
      friendly = 'Gemini API-Schlüssel fehlt oder hat keine Berechtigung (Settings > Secrets).';
    } else if (rawErr.includes('404') || rawErr.includes('NOT_FOUND')) {
      statusCode = 404;
      friendly = 'TTS-Modell wird vom aktuellen API-Endpunkt nicht gefunden.';
    }
    res.status(statusCode).json({ error: friendly, detail: rawErr.slice(0, 800) });
  });

  // Privacy-preserving web research helper for local models (only receives public URLs and/or an anonymized 2-6 word search query)
  app.post('/api/web/research', async (req: Request, res: Response) => {
    const body = req.body as {
      urls?: string[];
      query?: string;
    };

    const rawUrls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 3)
      : [];
    const cleanQuery =
      typeof body.query === 'string'
        ? body.query.replace(/\s+/g, ' ').trim().slice(0, 160)
        : '';

    const ai = getGeminiClient();
    const contextSections: string[] = [];
    const sourceMap = new Map<string, string>();
    const fetchedUrls: string[] = [];

    for (const rawUrl of rawUrls) {
      const safeUrl = await validateSafePublicUrl(rawUrl);
      if (!safeUrl) continue;
      try {
        const direct = await fetchPublicUrlText(safeUrl.toString());
        if (direct && direct.text.length >= 120) {
          fetchedUrls.push(direct.url);
          sourceMap.set(direct.url, direct.title || safeUrl.hostname);
          contextSections.push(`[Webseite: ${direct.url}]\n${direct.text}`);
          continue;
        }
      } catch {
        // Fall through to Gemini urlContext if site blocks direct server fetch
      }

      if (ai) {
        try {
          const urlRes = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: `Fasse die zentralen Fakten und Daten dieser Seite sachlich in max. 200 Wörtern auf Deutsch zusammen: ${safeUrl.toString()}`,
            config: {
              thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
              tools: [{ urlContext: {} }],
            },
          });
          const urlSummary = (urlRes.text ?? '').trim();
          if (urlSummary) {
            fetchedUrls.push(safeUrl.toString());
            sourceMap.set(safeUrl.toString(), safeUrl.hostname);
            contextSections.push(`[Webseite: ${safeUrl.toString()}]\n${urlSummary}`);
          }
        } catch {
          // Ignore single URL failure
        }
      }
    }

    if (cleanQuery && cleanQuery.toUpperCase() !== 'NONE' && ai) {
      try {
        const searchRes = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Recherchiere kurz und sachlich auf Deutsch folgende Suchanfrage und fasse aktuelle Fakten, Daten und Eckwerte in max. 180 Wörtern zusammen (keine Floskeln): ${cleanQuery}`,
          config: {
            thinkingConfig: buildZeroThinkingConfig('gemini-3.1-flash-lite'),
            tools: [{ googleSearch: {} }],
          },
        });
        const searchDigest = (searchRes.text ?? '').trim();
        const gChunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(gChunks)) {
          for (const gc of gChunks) {
            const uri = gc.web?.uri;
            if (uri && !sourceMap.has(uri)) {
              sourceMap.set(uri, gc.web?.title || uri);
            }
          }
        }
        if (searchDigest) {
          contextSections.push(`[Websuche zu „${cleanQuery}“]\n${searchDigest}`);
        }
      } catch {
        // Return any URL results we already got even if search failed
      }
    }

    const sources = [...sourceMap.entries()]
      .slice(0, 6)
      .map(([url, title]) => ({ title, url }));

    res.json({
      contextText: contextSections.join('\n\n---\n\n'),
      sources,
      queryUsed: cleanQuery && cleanQuery.toUpperCase() !== 'NONE' ? cleanQuery : null,
      fetchedUrls,
    });
  });

}
