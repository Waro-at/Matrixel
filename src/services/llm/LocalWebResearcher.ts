import type {
  Attachment,
  EngineProfile,
  MessageMetrics,
  RecalledRangeMetadata,
} from '../../types/chat';
import { getCurrentAppLanguage, translateKey } from '../../i18n/translations';
import { loadCacheCompressionPrefs } from '../../utils/cacheManager';
import { isNativeApp } from '../secureKeyStore';
import { runNativeGeminiWebResearch } from '../nativeCloudClient';
import { formatCurrentGermanDate } from './SystemPromptBuilder';
import { getFirebaseAuthHeaders } from '../../firebase';
import { defaultDatenschutzZoellner } from '../../core/orchester/DatenschutzZoellnerEngine';
import { fetchTarget, normalizeBaseUrl } from './LocalEngineRouter';

export interface StreamCallbacks {
  onStatus?: (status: string) => void;
  onStep?: (step: {
    id: string;
    label: string;
    detail?: string;
    status: 'active' | 'done' | 'error';
  }) => void;
  onRecall?: (range: RecalledRangeMetadata) => void;
  onModelChange?: (model: string) => void;
  onImage?: (attachment: Attachment) => void;
  onToken: (accumulatedText: string) => void;
  onComplete: (finalText: string, metrics?: MessageMetrics) => void;
  onError: (errorMessage: string) => void;
}

export interface WebSourceRef {
  title: string;
  url: string;
}

export function extractUrlsFromPrompt(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>()[\]"']+/gi) ?? [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const key = parsed.toString();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(key);
      }
      if (unique.length >= 3) break;
    } catch {
      // Ignore malformed URLs
    }
  }
  return unique;
}

function parseLocalQueryOutput(rawAnswer: string): string | null {
  const withoutThink = rawAnswer
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '');

  const lines = withoutThink
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^[-*•\d.)]+\s+/, '')
        .replace(/^(suchbegriff|suchanfrage|query|suche)\s*:\s*/i, '')
        .replace(/^["'„“‚‘`*]+|["'„“‚‘`*]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length > 0 && !/^(suchbegriff|suchanfrage|query|suche)$/i.test(l));

  const candidate = (lines[0] ?? '').slice(0, 120).trim();
  if (!candidate || /^NONE\b/i.test(candidate)) {
    return null;
  }
  return candidate;
}

async function formulateLocalSearchQuery(params: {
  profile: EngineProfile;
  model: string;
  userText: string;
  localContextSnippet: string;
  hasUrls: boolean;
  signal: AbortSignal;
}): Promise<{ query: string | null; status: 'query' | 'none' | 'error' }> {
  const { profile, model, userText, localContextSnippet, hasUrls, signal } = params;
  const trimmed = userText.trim();
  if (!trimmed) return { query: null, status: 'none' };

  const lang = getCurrentAppLanguage();
  const todayStr = formatCurrentGermanDate();
  const queryPrompt = translateKey(lang, 'llm.localSearchPrompt', {
    date: todayStr,
    history: localContextSnippet ? localContextSnippet.slice(0, 900) : '-',
    query: trimmed.slice(0, 1200) + (hasUrls ? ' (NOTE: URLs already included; return NONE if no additional search needed)' : ''),
  });

  try {
    let rawAnswer = '';

    if (profile.provider === 'ollama') {
      const numCtxOption =
        profile.numCtx > 0 ? { num_ctx: profile.numCtx } : {};
      const ollamaKeepAlive = `${Math.max(1, loadCacheCompressionPrefs().ttlMinutes)}m`;

      // 1st attempt: disable reasoning tokens cleanly via think: false (supported by Ollama for Gemma4/Qwen3/DeepSeek)
      let res = await fetchTarget(
        profile,
        '/api/chat',
        'POST',
        {
          model,
          messages: [{ role: 'user', content: queryPrompt }],
          stream: false,
          think: false,
          keep_alive: ollamaKeepAlive,
          options: {
            temperature: 0,
            num_predict: 96,
            ...numCtxOption,
          },
        },
        signal
      );

      if (res.ok) {
        const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
        rawAnswer = data.message?.content ?? '';
      }

      // Fallback if older Ollama rejected `think: false` or returned empty content due to reasoning
      if (!res.ok || !rawAnswer.trim()) {
        res = await fetchTarget(
          profile,
          '/api/chat',
          'POST',
          {
            model,
            messages: [{ role: 'user', content: queryPrompt }],
            stream: false,
            keep_alive: ollamaKeepAlive,
            options: {
              temperature: 0,
              num_predict: 1200,
              ...numCtxOption,
            },
          },
          signal
        );
        if (!res.ok) {
          return { query: null, status: 'error' };
        }
        const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
        rawAnswer = data.message?.content?.trim() || '';
        if (!rawAnswer && data.message?.thinking) {
          // Last-resort salvage if model spent all tokens inside thinking
          rawAnswer = '';
        }
      }
    } else {
      const cleanBase = normalizeBaseUrl(profile.baseUrl);
      const chatPath = cleanBase.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';
      const res = await fetchTarget(
        profile,
        chatPath,
        'POST',
        {
          model,
          messages: [{ role: 'user', content: queryPrompt }],
          temperature: 0,
          max_tokens: 800,
          stream: false,
        },
        signal
      );
      if (!res.ok) {
        return { query: null, status: 'error' };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawAnswer = data.choices?.[0]?.message?.content ?? '';
    }

    if (!rawAnswer.trim()) {
      return { query: null, status: 'error' };
    }

    const parsed = parseLocalQueryOutput(rawAnswer);
    if (!parsed) {
      return { query: null, status: 'none' };
    }
    return { query: parsed, status: 'query' };
  } catch {
    return { query: null, status: 'error' };
  }
}

export async function runLocalWebResearch(params: {
  profile: EngineProfile;
  model: string;
  userText: string;
  localContextSnippet: string;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<{ contextText: string; sources: WebSourceRef[] }> {
  const { profile, model, userText, localContextSnippet, signal, callbacks } = params;
  const urls = extractUrlsFromPrompt(userText);

  const lang = getCurrentAppLanguage();
  callbacks.onStatus?.(translateKey(lang, 'llm.statusThinkingQuery'));
  callbacks.onStep?.({
    id: 'local-query',
    label: translateKey(lang, 'llm.statusThinkingQuery'),
    status: 'active',
  });

  const queryRes = await formulateLocalSearchQuery({
    profile,
    model,
    userText,
    localContextSnippet,
    hasUrls: urls.length > 0,
    signal,
  });
  if (signal.aborted) {
    return { contextText: '', sources: [] };
  }

  let query = queryRes.query;
  if (query) {
    const zoll = defaultDatenschutzZoellner.pruefeUndAnonymisiere(query, {
      strengFuerWebSuche: true,
    });
    if (zoll.hatSensibleDaten) {
      query = zoll.anonymisierterText;
      callbacks.onStep?.({
        id: 'zoellner-web-guard',
        label:
          lang === 'de'
            ? '🛡️ Datenschutz-Zöllner: Suchanfrage anonymisiert (' + zoll.kurzZusammenfassungDe + ')'
            : '🛡️ Privacy Guard: Search query anonymized (' + zoll.kurzZusammenfassungEn + ')',
        status: 'done',
      });
    }
  }
  const queryDetail = query
    ? translateKey(lang, 'llm.researchStepFormulate', { query })
    : urls.length > 0
    ? urls[0]
    : queryRes.status === 'error'
    ? translateKey(lang, 'llm.researchStepFailed')
    : translateKey(lang, 'llm.statusSearchSkipped');

  callbacks.onStep?.({
    id: 'local-query',
    label: query
      ? translateKey(lang, 'llm.researchStepFormulate', { query })
      : translateKey(lang, 'llm.statusSearchSkipped'),
    detail: queryDetail,
    status: queryRes.status === 'error' && urls.length === 0 ? 'error' : 'done',
  });

  if (!query && urls.length === 0) {
    return { contextText: '', sources: [] };
  }

  callbacks.onStatus?.(
    query
      ? translateKey(lang, 'llm.statusSearchingWeb', { query })
      : translateKey(lang, 'llm.statusReadingSources', { count: urls.length })
  );
  callbacks.onStep?.({
    id: 'web-grounding',
    label: query
      ? translateKey(lang, 'llm.statusSearchingWeb', { query })
      : translateKey(lang, 'llm.statusReadingSources', { count: urls.length }),
    detail: query ? `„${query}“` : urls[0],
    status: 'active',
  });

  try {
    let sources: WebSourceRef[] = [];
    let contextText = '';

    if (isNativeApp()) {
      const nativeResult = await runNativeGeminiWebResearch({
        urls,
        ...(query ? { query } : {}),
        signal,
      });
      sources = nativeResult.sources;
      contextText = nativeResult.contextText.trim();
    } else {
      const authHeaders = await getFirebaseAuthHeaders();
      const res = await fetch('/api/web/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          urls,
          ...(query ? { query } : {}),
        }),
        signal,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        callbacks.onStep?.({
          id: 'web-grounding',
          label: translateKey(lang, 'llm.researchStepFailed'),
          status: 'error',
        });
        return { contextText: '', sources: [] };
      }
      const data = (await res.json()) as {
        contextText?: string;
        sources?: WebSourceRef[];
      };
      sources = Array.isArray(data.sources) ? data.sources : [];
      contextText = (data.contextText || '').trim();
    }

    callbacks.onStep?.({
      id: 'web-grounding',
      label: translateKey(lang, 'llm.researchStepResults', { count: sources.length }),
      detail:
        sources.length > 0
          ? `${translateKey(lang, 'llm.researchStepResults', { count: sources.length })}${
              query ? ` · „${query}“` : ''
            }`
          : translateKey(lang, 'llm.statusSearchSkipped'),
      status: 'done',
    });

    return { contextText, sources };
  } catch {
    callbacks.onStep?.({
      id: 'web-grounding',
      label: translateKey(lang, 'llm.researchStepFailed'),
      status: 'error',
    });
    return { contextText: '', sources: [] };
  }
}

/**
 * OOP-Dienst für lokale Web-Recherche (Query-Formulierung & Quellen-Abruf für lokale Modelle).
 */
export class LocalWebResearcher {
  public extractUrls(text: string): string[] {
    return extractUrlsFromPrompt(text);
  }

  public runResearch(...args: Parameters<typeof runLocalWebResearch>) {
    return runLocalWebResearch(...args);
  }
}

export const defaultLocalWebResearcher = new LocalWebResearcher();
