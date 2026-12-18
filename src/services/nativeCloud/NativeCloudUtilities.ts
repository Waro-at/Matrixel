// Matrixel Native Cloud — Utility-Aufrufe (Thinking-Router, Memory-Kompression, Transkription & Gemini-TTS)
import type { ResolvedThinkingTier, ThinkingDepth } from '../../types/chat';
import { getApiKey } from '../secureKeyStore';
import { nativeFetch } from '../nativeHttp';
import {
  ALLOWED_UTILITY_MODELS,
  GEMINI_REST_BASE,
  getExternalProviderMeta,
} from './nativeCloudTypes';
import {
  formatGeminiErrorMessage,
  requireNativeKey,
} from './NativeCloudHelpers';
import { buildZeroThinkingConfig } from './NativeToolCallParser';

async function callNativeExternalUtilityText(rawSpec: string, prompt: string, maxTokens: number, signal?: AbortSignal): Promise<string> {
  const idx = rawSpec.indexOf(':');
  const prov = idx > 0 ? rawSpec.slice(0, idx).toLowerCase() : 'openrouter';
  const modelId = idx > 0 ? rawSpec.slice(idx + 1) : rawSpec;
  const apiKey = await getApiKey(prov as any);
  if (!apiKey) throw new Error(`Kein ${prov.toUpperCase()} API-Schlüssel lokal hinterlegt.`);
  if (prov === 'anthropic') {
    const res = await nativeFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelId, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
      signal,
    });
    if (!res.ok) throw new Error(`Anthropic Fehler (${res.status})`);
    const j = (await res.json()) as any;
    return (j.content || []).map((c: any) => c.text || '').join('').trim();
  }
  const urlMap: Record<string, string> = { openrouter: 'https://openrouter.ai/api/v1/chat/completions', openai: 'https://api.openai.com/v1/chat/completions', mistral: 'https://api.mistral.ai/v1/chat/completions' };
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (prov === 'openrouter') { headers['HTTP-Referer'] = 'https://matrixel.app'; headers['X-Title'] = 'Matrixel'; }
  const res = await nativeFetch(urlMap[prov] || urlMap.openrouter, {
    method: 'POST', headers, body: JSON.stringify({ model: modelId, max_tokens: maxTokens, temperature: 0.15, messages: [{ role: 'user', content: prompt }] }), signal,
  });
  if (!res.ok) throw new Error(`${prov} Fehler (${res.status})`);
  const j = (await res.json()) as any;
  return String(j.choices?.[0]?.message?.content || '').trim();
}

export async function nativeRouteThinking(params: {
  userMessage: string;
  lastAssistantMessage?: string;
  utilityModel?: string;
  signal?: AbortSignal;
}): Promise<{ tier: ResolvedThinkingTier; modelUsed: string }> {
  const userMessage = (params.userMessage || '').trim().slice(0, 2500);
  if (!userMessage) return { tier: 'off_min', modelUsed: 'fallback' };
  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    try {
      const rPrompt = `Klassifiziere streng sparsam den Denkaufwand (OFF_OR_MIN | MEDIUM | HIGH) für:\n${userMessage}`;
      const rawOut = (await callNativeExternalUtilityText(params.utilityModel, rPrompt, 12, params.signal)).toUpperCase();
      if (rawOut.includes('HIGH')) return { tier: 'high', modelUsed: params.utilityModel };
      if (rawOut.includes('MEDIUM')) return { tier: 'medium', modelUsed: params.utilityModel };
      return { tier: 'off_min', modelUsed: params.utilityModel };
    } catch { return { tier: 'off_min', modelUsed: 'fallback' }; }
  }
  const apiKey = await getApiKey('gemini');
  if (!apiKey) return { tier: 'off_min', modelUsed: 'fallback' };
  const requestedUtil = params.utilityModel && params.utilityModel !== 'auto' ? params.utilityModel : 'gemini-3.1-flash-lite';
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
    params.lastAssistantMessage
      ? `Letzte KI-Antwort (Auszug): ${params.lastAssistantMessage.trim().slice(0, 1200)}`
      : '',
    `Neue Nutzer-Nachricht: ${userMessage}`,
  ]
    .filter(Boolean)
    .join('\n');

  for (const modelId of candidates) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: routerPrompt }] }],
          generationConfig: {
            maxOutputTokens: 10,
            thinkingConfig: buildZeroThinkingConfig(modelId),
          },
        }),
        signal: params.signal,
      });
      if (!res.ok) {
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim()
        .toUpperCase();
      if (raw.includes('HIGH')) return { tier: 'high', modelUsed: modelId };
      if (raw.includes('MEDIUM')) return { tier: 'medium', modelUsed: modelId };
      return { tier: 'off_min', modelUsed: modelId };
    } catch {
      break;
    }
  }
  return { tier: 'off_min', modelUsed: 'fallback' };
}

export async function nativeCompressMemoryChunk(params: {
  messages: Array<{
    msgIndex: number;
    role: 'user' | 'assistant';
    content: string;
    attachments?: Array<{ name?: string; mimeType?: string; excerpt?: string }>;
  }>;
  currentStyleAndFacts: string;
  utilityModel?: string;
  fallbackActiveModel?: string;
  mode?: 'chunk' | 'recompress';
  recalledTopics?: string[];
  language?: string;
}): Promise<{ summaryText: string; updatedStyleAndFacts: string; modelUsed?: string }> {
  const chunkMessages = params.messages;
  if (chunkMessages.length === 0) throw new Error('Keine Nachrichten zur Komprimierung übergeben.');
  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    const miniLines = chunkMessages.map((m) => `#${m.msgIndex} [${m.role}]: ${(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim().slice(0, 1800)}`).join('\n');
    const cPrompt = `Fasse diesen Gesprächsabschnitt ausführlich und detailgetreu auf Deutsch als JSON {"summaryText":"...","updatedStyleAndFacts":"..."} zusammen (NICHT zu knapp halten — lieber ein paar Sätze mehr, inklusive sichtbarer UI-Details, Hinweise, Buttons, Dateinamen und Begründungen!).\nBisheriges Profil:\n${params.currentStyleAndFacts || '(leer)'}\n\nAbschnitt:\n${miniLines}`;
    const rawJson = await callNativeExternalUtilityText(params.utilityModel, cPrompt, 1400);
    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const firstBrace = cleaned.indexOf('{'), lastBrace = cleaned.lastIndexOf('}');
    const parsed = JSON.parse(firstBrace >= 0 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned);
    return { summaryText: String(parsed.summaryText || '').trim(), updatedStyleAndFacts: String(parsed.updatedStyleAndFacts || params.currentStyleAndFacts || '').trim(), modelUsed: params.utilityModel };
  }
  const apiKey = await requireNativeKey('gemini');
  const requestedUtil = params.utilityModel && params.utilityModel !== 'auto' ? params.utilityModel : 'gemini-3.1-flash-lite';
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
          const ex = a.excerpt
            ? ` · Auszug: ${a.excerpt.replace(/\s+/g, ' ').trim().slice(0, 400)}`
            : '';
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
  const currentStyle = (params.currentStyleAndFacts || '').trim().slice(0, 2000);
  const isRecompress = params.mode === 'recompress';
  const recalledHintsText =
    Array.isArray(params.recalledTopics) && params.recalledTopics.length > 0
      ? params.recalledTopics
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8)
          .join(', ')
      : '';

  const langCode = (params.language || 'de').trim().toLowerCase();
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

  const prompt = [
    `Erstelle für den Chat-Abschnitt [Msg ${firstIdx}-${lastIdx}] eine extrem kompakte, faktenvollständige Stenographie-Zusammenfassung.`,
    'Strikte Regeln:',
    `0. ${languageRule}`,
    '1. summaryText: Fasse ausschließlich tatsächlich in diesen Nachrichten vorkommende konkrete Fakten, technische Angaben, Werte, Codewörter, Namen, Entscheidungen und Präferenzen als kompakte Stichpunkte zusammen (max. ~170 Wörter). Wenn Dateien, PDFs oder Bilder hochgeladen wurden, notiere zwingend deren exakten Dateinamen, Typ und Msg-Nummer.',
    isRecompress
      ? '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Übernimm alle echten vorhandenen Fakten/Vorlieben aus dem bisherigen Profil, ergänze neue konkrete Fakten aus diesem Abschnitt und entferne Platzhalter wie „unbekannt“. Wende gezielte Signal-zu-Rausch-Schärfung an: Themen, Personen, Symbole, Codewörter und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden präziser geschärft. Einmalige Nebensächlichkeiten ohne Wiederkehr dürfen verblassen/entfallen, damit nur der wesentliche Kern glasklar bleibt (max. ~180–200 Wörter).'
      : '2. updatedStyleAndFacts (Selbstschärfendes Resonanz-Gedächtnis / HTK-Bus Kontrast-Verstärkung): Pflege das Beziehungs- & Stil-Profil mit Fokus auf synaptische Verstärkung und hohes Signal-zu-Rausch-Verhältnis: Themen, Personen, Symbole, Codewörter, Vorlieben und Denkmodelle, die über mehrere Abschnitte wiederkehren oder aktiv aus dem Archiv abgerufen wurden, erhalten oberste Priorität und werden schärfer/präziser herausgearbeitet. Einmalige Nebensächlichkeiten ohne Relevanz dürfen allmählich verblassen/entfallen, während der wesentliche Kern und dauerhafte Fakten erhalten bleiben (max. ~180–200 Wörter).',
    '3. VERBOTEN: Schreibe NIEMALS darüber, was NICHT genannt wurde.',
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

  let lastError: unknown = null;
  for (const modelId of candidates) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            thinkingConfig: buildZeroThinkingConfig(modelId),
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                summaryText: { type: 'STRING' },
                updatedStyleAndFacts: { type: 'STRING' },
              },
              required: ['summaryText', 'updatedStyleAndFacts'],
            },
          },
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJson = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      const parsed = JSON.parse(rawJson || '{}') as {
        summaryText?: string;
        updatedStyleAndFacts?: string;
      };
      return {
        summaryText: (parsed.summaryText || '').trim(),
        updatedStyleAndFacts: (parsed.updatedStyleAndFacts || currentStyle).trim(),
        modelUsed: modelId,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error ? lastError.message : 'Gedächtnis-Komprimierung fehlgeschlagen.'
  );
}

export async function nativeTranscribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const apiKey = await requireNativeKey('gemini');
  const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const candidateModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: cleanMime, data: audioBase64 } },
                {
                  text: 'Transkribiere ausschließlich tatsächlich gesprochene Wörter in dieser Audioaufnahme wortgenau (ohne Anführungszeichen, Zeitstempel oder Erklärungen). Rate und erfinde niemals Text. Wenn nur Stille, Hintergrundgeräusche oder keine verständliche Sprache zu hören sind, gib exakt und ausschließlich [SILENT] zurück. Bevorzuge Deutsch, wenn Deutsch gesprochen wird.',
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404 || res.status === 503) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawTranscript = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      return rawTranscript === '[SILENT]' || rawTranscript === '"[SILENT]"' ? '' : rawTranscript;
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? formatGeminiErrorMessage(lastError)
      : 'Sprachaufnahme konnte nicht transkribiert werden.'
  );
}

export async function nativeGenerateGeminiTts(
  text: string,
  voiceName = 'Kore',
  signal?: AbortSignal
): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = await requireNativeKey('gemini');
  const candidateModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404) continue;
        break;
      }
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
        }>;
      };
      const audioPart = (json.candidates?.[0]?.content?.parts ?? []).find(
        (p) => p.inlineData?.data
      );
      if (!audioPart?.inlineData?.data) {
        throw new Error('Keine Audiodaten vom TTS-Modell erhalten.');
      }
      return {
        audioBase64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    lastError instanceof Error ? formatGeminiErrorMessage(lastError) : 'Sprachausgabe fehlgeschlagen.'
  );
}
