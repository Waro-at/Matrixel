import type { CloudProviderId, ResolvedThinkingTier } from '../../types/chat';
import { getApiKey } from '../secureKeyStore';
import { nativeFetch } from '../nativeHttp';
import { GEMINI_REST_BASE } from './nativeCloudTypes';
import { formatGeminiErrorMessage, requireNativeKey, resolveNativeLiveGeminiCandidates } from './NativeCloudHelpers';
import { buildZeroThinkingConfig } from './NativeToolCallParser';
import { defaultKiStimmbuchClient } from '../../core/orchester/KiStimmbuchClient';
import { KiStimmbuchWerkzeuge } from '../../core/orchester/KiStimmbuchSchema';

async function callNativeExternalUtilityText(rawSpec: string, prompt: string, maxTokens: number, signal?: AbortSignal): Promise<string> {
  const buch = defaultKiStimmbuchClient.gibDaten();
  const idx = rawSpec.indexOf(':');
  const prov = (idx > 0 ? rawSpec.slice(0, idx).toLowerCase() : 'openrouter') as CloudProviderId;
  const modelId = idx > 0 ? rawSpec.slice(idx + 1) : rawSpec;
  const apiKey = await getApiKey(prov);
  if (!apiKey) throw new Error(`Kein ${prov.toUpperCase()} API-Schlüssel lokal hinterlegt.`);
  if (prov === 'anthropic') {
    const res = await nativeFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelId, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
      signal,
    });
    if (!res.ok) throw new Error(`Anthropic Fehler (${res.status})`);
    const j = (await res.json()) as { content?: Array<{ text?: string }> };
    return (j.content || []).map((c) => c.text || '').join('').trim();
  }
  const urlMap: Record<string, string> = {
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    openai: 'https://api.openai.com/v1/chat/completions',
    mistral: 'https://api.mistral.com/v1/chat/completions',
  };
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (prov === 'openrouter') { headers['HTTP-Referer'] = 'https://matrixel.app'; headers['X-Title'] = 'Matrixel'; }
  const res = await nativeFetch(urlMap[prov] || urlMap.openrouter, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: modelId, max_tokens: maxTokens, temperature: buch.gedaechtnisVerdichter.temperatur, messages: [{ role: 'user', content: prompt }] }),
    signal,
  });
  if (!res.ok) throw new Error(`${prov} Fehler (${res.status})`);
  const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return String(j.choices?.[0]?.message?.content || '').trim();
}

export async function nativeRouteThinking(params: {
  userMessage: string;
  lastAssistantMessage?: string;
  utilityModel?: string;
  signal?: AbortSignal;
}): Promise<{ tier: ResolvedThinkingTier; modelUsed: string }> {
  const buch = defaultKiStimmbuchClient.gibDaten();
  const userMessage = (params.userMessage || '').trim().slice(0, buch.denkRouter.maxNutzerZeichen);
  if (!userMessage) return { tier: 'off_min', modelUsed: 'fallback' };
  const routerPrompt = KiStimmbuchWerkzeuge.baueDenkRouterPrompt(buch, userMessage, params.lastAssistantMessage);

  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    try {
      const rawOut = (await callNativeExternalUtilityText(params.utilityModel, routerPrompt, buch.denkRouter.maxAusgabeTokens, params.signal)).toUpperCase();
      if (rawOut.includes('HIGH')) return { tier: 'high', modelUsed: params.utilityModel };
      if (rawOut.includes('MEDIUM')) return { tier: 'medium', modelUsed: params.utilityModel };
      return { tier: 'off_min', modelUsed: params.utilityModel };
    } catch { return { tier: 'off_min', modelUsed: 'fallback' }; }
  }
  const apiKey = await getApiKey('gemini');
  if (!apiKey) return { tier: 'off_min', modelUsed: 'fallback' };
  const candidates = await resolveNativeLiveGeminiCandidates(apiKey, 'utility', params.utilityModel);

  for (const modelId of candidates) {
    try {
      const zeroCfg = buildZeroThinkingConfig(modelId);
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: routerPrompt }] }],
          generationConfig: {
            maxOutputTokens: buch.denkRouter.maxAusgabeTokens,
            ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
          },
        }),
        signal: params.signal,
      });
      if (!res.ok) { if (res.status === 404) continue; break; }
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const raw = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim().toUpperCase();
      if (raw.includes('HIGH')) return { tier: 'high', modelUsed: modelId };
      if (raw.includes('MEDIUM')) return { tier: 'medium', modelUsed: modelId };
      return { tier: 'off_min', modelUsed: modelId };
    } catch { break; }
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
  mode?: 'chunk' | 'recompress' | 'merge_blocks';
  recalledTopics?: string[];
  language?: string;
}): Promise<{ summaryText: string; updatedStyleAndFacts: string; modelUsed?: string }> {
  const buch = defaultKiStimmbuchClient.gibDaten();
  const gv = buch.gedaechtnisVerdichter;
  const chunkMessages = params.messages;
  if (chunkMessages.length === 0) throw new Error('Keine Nachrichten zur Komprimierung übergeben.');

  const formattedChunk = chunkMessages
    .map((m) => {
      const cleanText = (m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().slice(0, gv.maxNachrichtZeichen);
      const attHints = (m.attachments ?? [])
        .map((a) => `${a.name || 'Datei'} (${a.mimeType || 'unbekannt'})${a.excerpt ? ' · Auszug: ' + a.excerpt.replace(/\s+/g, ' ').trim().slice(0, gv.maxAnhangAuszugZeichen) : ''}`)
        .join(' | ');
      const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
      return `[Msg ${m.msgIndex} · ${speaker}]: ${attHints ? `[Anhänge: ${attHints}] ` : ''}${cleanText || '(ohne Begleittext)'}`;
    })
    .join('\n');

  const currentStyle = (params.currentStyleAndFacts || '').trim().slice(0, gv.maxProfilZeichen);
  const recalledHintsText = Array.isArray(params.recalledTopics)
    ? params.recalledTopics.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8).join(', ')
    : '';
  const prompt = KiStimmbuchWerkzeuge.baueVerdichterPrompt(buch, {
    firstIdx: chunkMessages[0].msgIndex,
    lastIdx: chunkMessages[chunkMessages.length - 1].msgIndex,
    currentStyle,
    formattedChunk,
    recalledHintsText,
    langCode: params.language || 'de',
    isMergeBlocks: params.mode === 'merge_blocks',
    isRecompress: params.mode === 'recompress',
  });

  if (params.utilityModel && params.utilityModel.includes(':') && !params.utilityModel.includes('::')) {
    const rawJson = await callNativeExternalUtilityText(params.utilityModel, prompt + '\n\n' + gv.jsonNachsatzExtern, 1500);
    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const firstBrace = cleaned.indexOf('{'), lastBrace = cleaned.lastIndexOf('}');
    const parsed = JSON.parse(firstBrace >= 0 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned) as { summaryText?: string; updatedStyleAndFacts?: string };
    return { summaryText: String(parsed.summaryText || '').trim(), updatedStyleAndFacts: String(parsed.updatedStyleAndFacts || currentStyle).trim(), modelUsed: params.utilityModel };
  }

  const apiKey = await requireNativeKey('gemini');
  const candidates = await resolveNativeLiveGeminiCandidates(apiKey, 'utility', params.utilityModel || params.fallbackActiveModel);
  let lastError: unknown = null;

  for (const modelId of candidates) {
    try {
      const zeroCfg = buildZeroThinkingConfig(modelId);
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            ...(zeroCfg ? { thinkingConfig: zeroCfg } : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: { summaryText: { type: 'STRING' }, updatedStyleAndFacts: { type: 'STRING' } },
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
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const rawJson = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      const parsed = JSON.parse(rawJson || '{}') as { summaryText?: string; updatedStyleAndFacts?: string };
      return {
        summaryText: (parsed.summaryText || '').trim(),
        updatedStyleAndFacts: (parsed.updatedStyleAndFacts || currentStyle).trim(),
        modelUsed: modelId,
      };
    } catch (err) { lastError = err; }
  }
  throw new Error(lastError instanceof Error ? lastError.message : 'Gedächtnis-Komprimierung fehlgeschlagen.');
}

export async function nativeTranscribeAudio(audioBase64: string, mimeType: string): Promise<string> {
  const buch = defaultKiStimmbuchClient.gibDaten();
  const apiKey = await requireNativeKey('gemini');
  const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const candidateModels = await resolveNativeLiveGeminiCandidates(apiKey, 'audio');
  const silent = buch.audioTranskription.stilleMarkierung;
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { inlineData: { mimeType: cleanMime, data: audioBase64 } },
              { text: buch.audioTranskription.prompt },
            ],
          }],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status}: ${errText}`);
        if (res.status === 404 || res.status === 503) continue;
        break;
      }
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const rawTranscript = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      return rawTranscript === silent || rawTranscript === `"${silent}"` ? '' : rawTranscript;
    } catch (err) { lastError = err; }
  }
  throw new Error(lastError instanceof Error ? formatGeminiErrorMessage(lastError) : 'Sprachaufnahme konnte nicht transkribiert werden.');
}

export async function nativeGenerateGeminiTts(
  text: string,
  voiceName?: string,
  signal?: AbortSignal
): Promise<{ audioBase64: string; mimeType: string }> {
  const buch = defaultKiStimmbuchClient.gibDaten();
  const apiKey = await requireNativeKey('gemini');
  const candidateModels = await resolveNativeLiveGeminiCandidates(apiKey, 'tts');
  const effectiveVoice = voiceName && buch.vorleseStimme.erlaubteStimmen.includes(voiceName)
    ? voiceName
    : buch.vorleseStimme.standardStimme;
  const cleanText = (text || "").trim().slice(0, buch.vorleseStimme.maxZeichen);
  let lastError: unknown = null;

  for (const modelId of candidateModels) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${modelId}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: effectiveVoice } } },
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
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }> };
      const audioPart = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
      if (!audioPart?.inlineData?.data) throw new Error('Keine Audiodaten vom TTS-Modell erhalten.');
      return { audioBase64: audioPart.inlineData.data, mimeType: audioPart.inlineData.mimeType || 'audio/wav' };
    } catch (err) { lastError = err; }
  }
  throw new Error(lastError instanceof Error ? formatGeminiErrorMessage(lastError) : 'Sprachausgabe fehlgeschlagen.');
}
