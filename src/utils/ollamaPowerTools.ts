/**
 * Lokale RX 9070 XT / Ollama Power-Tools (Etappen 4B, 4C, 5A, 5B)
 * - 4B: Lokaler Tool-Caller (Taschenrechner & Archiv-Abruf für lokale Modelle)
 * - 4C: Striktes JSON-Schema für Ollama-Requests
 * - 5A: Semantische Vektor- & BM25-Schatzsuche über Archiv-Blöcke & Code-Dateien
 * - 5B: Fill-in-the-Middle (FIM) für 3-5x schnellere Code-Patches mit qwen2.5-coder
 */

export interface TreasureSearchItem {
  id: string;
  title: string;
  text: string;
}

export interface TreasureSearchResult {
  id: string;
  title: string;
  snippet: string;
  score: number;
}

export async function runOllamaFillInTheMiddle(params: {
  prefix: string;
  suffix: string;
  model?: string;
  baseUrl?: string;
  temperature?: number;
}): Promise<{ ok: boolean; middle: string; fullCode: string; error?: string }> {
  try {
    const resp = await fetch('/api/workbench/ollama-fim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await resp.json();
  } catch (err: unknown) {
    return {
      ok: false,
      middle: '',
      fullCode: `${params.prefix}${params.suffix}`,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function searchLocalTreasure(params: {
  query: string;
  items: TreasureSearchItem[];
  baseUrl?: string;
  embedModel?: string;
}): Promise<TreasureSearchResult[]> {
  try {
    const resp = await fetch('/api/workbench/treasure-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await resp.json()) as { ok?: boolean; results?: TreasureSearchResult[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  }
}

export function buildOllamaStrictJsonFormat(schema?: Record<string, unknown>): 'json' | Record<string, unknown> {
  return schema && Object.keys(schema).length > 0 ? schema : 'json';
}
