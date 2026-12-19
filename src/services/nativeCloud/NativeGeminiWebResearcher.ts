import { defaultKiOrchesterRegistry } from '../../core/orchester/KiOrchesterRegistry';
// Matrixel Native Cloud — Gemini Web-Recherche (Google Search Grounding)
import { getApiKey } from '../secureKeyStore';
import { nativeFetch } from '../nativeHttp';
import { GEMINI_REST_BASE, type NativeWebSourceRef } from './nativeCloudTypes';
import { buildZeroThinkingConfig } from './NativeToolCallParser';

function resolveNativeGeminiResearchModel(preferred?: string): string {
  const cleanPref = (preferred || '').trim().replace(/^gemini:/i, '').replace(/^models\//i, '');
  if (cleanPref) return cleanPref;
  for (const pultId of ['hb.gedaechtnis', 'hb.hausgeist', 'hb.dirigent']) {
    const raw = (defaultKiOrchesterRegistry.gibEffektivesModell(pultId) || '').trim();
    if (!raw) continue;
    if (raw.startsWith('gemini:')) return raw.slice('gemini:'.length).replace(/^models\//i, '');
    if (!raw.includes(':') && /^gemini-/i.test(raw)) return raw;
  }
  return '';
}

export async function runNativeGeminiWebResearch(params: {
  urls: string[];
  query?: string;
  signal?: AbortSignal;
  modelId?: string;
}): Promise<{ contextText: string; sources: NativeWebSourceRef[] }> {
  const apiKey = await getApiKey('gemini');
  const researchModel = resolveNativeGeminiResearchModel(params.modelId);
  if (!researchModel) return { contextText: '', sources: [] };
  const contextSections: string[] = [];
  const sourceMap = new Map<string, string>();

  const extractReadableFromHtml = (html: string, maxLen = 5500): string => {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    const cleaned = html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const combined = title && !cleaned.startsWith(title) ? `${title}\n${cleaned}` : cleaned;
    return combined.slice(0, maxLen);
  };

  for (const rawUrl of params.urls.slice(0, 3)) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const directRes = await nativeFetch(parsed.toString(), {
        method: 'GET',
        signal: params.signal,
      });
      if (directRes.ok) {
        const ct = (directRes.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/') || ct.includes('application/json') || ct.includes('xhtml')) {
          const body = await directRes.text();
          const text = ct.includes('html')
            ? extractReadableFromHtml(body)
            : body.replace(/\s+/g, ' ').trim().slice(0, 5500);
          if (text.length >= 120) {
            const firstLine = text.split('\n')[0]?.trim().slice(0, 100) || parsed.hostname;
            sourceMap.set(parsed.toString(), firstLine);
            contextSections.push(`[Webseite: ${parsed.toString()}]\n${text}`);
            continue;
          }
        }
      }
    } catch {
      // Fall through to Gemini urlContext if direct fetch fails
    }

    if (apiKey) {
      try {
        const res = await nativeFetch(`${GEMINI_REST_BASE}/${researchModel}:generateContent`, {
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
                  {
                    text: `Fasse die zentralen Fakten und Daten dieser Seite sachlich in max. 200 Wörtern auf Deutsch zusammen: ${rawUrl}`,
                  },
                ],
              },
            ],
            generationConfig: {
              thinkingConfig: buildZeroThinkingConfig(researchModel),
            },
            tools: [{ urlContext: {} }],
          }),
          signal: params.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const urlSummary = (json.candidates?.[0]?.content?.parts ?? [])
            .map((p) => p.text ?? '')
            .join('')
            .trim();
          if (urlSummary) {
            sourceMap.set(rawUrl, rawUrl);
            contextSections.push(`[Webseite: ${rawUrl}]\n${urlSummary}`);
          }
        }
      } catch {
        // Ignore single URL error
      }
    }
  }

  const cleanQuery = (params.query || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (cleanQuery && cleanQuery.toUpperCase() !== 'NONE' && apiKey) {
    try {
      const res = await nativeFetch(`${GEMINI_REST_BASE}/${researchModel}:generateContent`, {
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
                {
                  text: `Recherchiere kurz und sachlich auf Deutsch folgende Suchanfrage und fasse aktuelle Fakten, Daten und Eckwerte in max. 180 Wörtern zusammen (keine Floskeln): ${cleanQuery}`,
                },
              ],
            },
          ],
          generationConfig: {
            thinkingConfig: buildZeroThinkingConfig(researchModel),
          },
          tools: [{ googleSearch: {} }],
        }),
        signal: params.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            groundingMetadata?: {
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            };
          }>;
        };
        const candidate = json.candidates?.[0];
        const searchDigest = (candidate?.content?.parts ?? [])
          .map((p) => p.text ?? '')
          .join('')
          .trim();
        for (const gc of candidate?.groundingMetadata?.groundingChunks ?? []) {
          const uri = gc.web?.uri;
          if (uri && !sourceMap.has(uri)) {
            sourceMap.set(uri, gc.web?.title || uri);
          }
        }
        if (searchDigest) {
          contextSections.push(`[Websuche zu „${cleanQuery}“]\n${searchDigest}`);
        }
      }
    } catch {
      // Ignore search failure
    }
  }

  const sources = [...sourceMap.entries()]
    .slice(0, 6)
    .map(([url, title]) => ({ title, url }));

  return {
    contextText: contextSections.join('\n\n---\n\n'),
    sources,
  };
}

