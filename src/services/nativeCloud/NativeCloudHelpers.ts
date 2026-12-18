// Matrixel Native Cloud — Fehler-Formatierung, SSE-Zeilenleser & Schlüssel-Zugriff
import type { CloudProviderId } from '../../types/chat';
import { getApiKey, normalizeSecureProvider, type SecureKeyProvider } from '../secureKeyStore';

export function buildExternalProviderHeaders(
  provider: Exclude<CloudProviderId, 'gemini'>,
  apiKey: string,
  includeJsonContentType = false
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) headers['Content-Type'] = 'application/json';
  if (provider === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://matrixel.app';
    headers['X-Title'] = 'Matrixel';
  }
  return headers;
}

export function formatExternalCloudError(providerLabel: string, status: number, rawBody: string): string {
  let upstreamMsg = '';
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') {
      upstreamMsg = parsed.error;
    } else if (parsed.error?.message) {
      upstreamMsg = parsed.error.message;
    } else if (parsed.message) {
      upstreamMsg = parsed.message;
    }
  } catch {
    upstreamMsg = rawBody.slice(0, 220).trim();
  }

  if (status === 401 || status === 403) {
    return `${providerLabel}: API-Schlüssel ungültig oder ohne Berechtigung (${status}). Bitte prüfe deinen gespeicherten Schlüssel in den Einstellungen.`;
  }
  if (status === 402 || /insufficient_quota|credit balance|billing/i.test(upstreamMsg)) {
    return `${providerLabel}: Guthaben oder Kontingent erschöpft (${status}). Bitte Konto/Abrechnung beim Anbieter prüfen.`;
  }
  if (status === 404) {
    return `${providerLabel}: Modell nicht gefunden oder für deinen Account noch nicht freigeschaltet (404).${upstreamMsg ? ` (${upstreamMsg})` : ''}`;
  }
  if (status === 429) {
    return `${providerLabel}: Anfragelimit erreicht (429). Bitte kurz warten und erneut versuchen.`;
  }
  return `${providerLabel} Fehler (HTTP ${status}): ${upstreamMsg || 'Unbekannte Antwort vom Anbieter.'}`;
}

export function extractReadableGeminiApiError(rawMsg: string): string {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1 && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string };
        message?: string;
      };
      const inner = parsed.error?.message || parsed.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Ignore malformed wrapper
    }
  }
  return trimmed;
}

export function formatGeminiErrorMessage(
  err: unknown,
  opts: { hasCurrentPdf?: boolean; isImageRequest?: boolean; requestedModel?: string } = {}
): string {
  const rawMessage =
    err instanceof Error ? err.message : 'Unbekannter Fehler bei der Gemini-Anfrage.';
  const readable = extractReadableGeminiApiError(rawMessage);
  const lower = `${rawMessage} ${readable}`.toLowerCase();

  if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) {
    return 'Das Gemini-Modell ist aktuell vorübergehend überlastet (503). Bitte versuche es gleich erneut.';
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return opts.isImageRequest
      ? 'Anfragelimit bzw. Kontingent für die Bildgenerierung erreicht (429). Für Bildmodelle wird ein API-Schlüssel mit aktiver Abrechnung benötigt.'
      : 'Anfragelimit erreicht (429). Bitte warte kurz oder prüfe das Kontingent deines Gemini-Schlüssels.';
  }
  if (
    rawMessage.includes('401') ||
    rawMessage.includes('403') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    lower.includes('api key not valid') ||
    lower.includes('billing')
  ) {
    return opts.isImageRequest
      ? 'Der gespeicherte Gemini API-Schlüssel hat keine Berechtigung für die Bildgenerierung oder benötigt ein Billing-Konto.'
      : 'Der gespeicherte Gemini API-Schlüssel ist ungültig oder hat keine Berechtigung.';
  }
  if (rawMessage.includes('404') || rawMessage.includes('NOT_FOUND')) {
    return `Das angeforderte Modell (${opts.requestedModel || 'Gemini'}) wurde vom API-Endpunkt nicht gefunden (404).`;
  }
  if (
    lower.includes('input stream') ||
    lower.includes('premature close') ||
    lower.includes('terminated')
  ) {
    return 'Der Antwort-Stream wurde unerwartet unterbrochen. Bitte versuche es erneut oder teste Gemini 3.1 Flash Lite.';
  }
  if (lower.includes('invalid_argument') || lower.includes('unable to process')) {
    if (opts.hasCurrentPdf) {
      return 'Die hochgeladene Datei konnte vom Modell nicht verarbeitet werden. Prüfe, ob das PDF beschädigt oder passwortgeschützt ist.';
    }
    return readable || 'Die Anfrage enthält ungültige Parameter für das ausgewählte Modell.';
  }
  return readable || 'Unbekannter Fehler bei der Gemini-Anfrage.';
}

/**
 * Reads an HTTP response either via ReadableStream (live chunks) or via text() fallback
 * (required when CapacitorHttp buffers native HTTP responses on Android/iOS).
 */
export async function readResponseTextLines(
  res: Response,
  onLine: (line: string) => void
): Promise<void> {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        onLine(line);
      }
    }
    if (buffer.trim()) {
      onLine(buffer);
    }
    return;
  }

  const fullText = await res.text();
  for (const line of fullText.split('\n')) {
    onLine(line);
  }
}


export async function requireNativeKey(provider: SecureKeyProvider): Promise<string> {
  const canonical = normalizeSecureProvider(provider);
  const key = await getApiKey(canonical);
  if (!key) {
    const labelMap: Record<CloudProviderId, string> = {
      gemini: 'Google Gemini',
      anthropic: 'Anthropic (Claude)',
      openai: 'OpenAI (ChatGPT)',
      openrouter: 'OpenRouter',
      mistral: 'Mistral AI',
    };
    throw new Error(
      `Kein API-Schlüssel für ${labelMap[canonical]} auf diesem Gerät gespeichert. Bitte öffne Einstellungen → Modelle (im Voll-Modus), um deinen Schlüssel sicher zu hinterlegen.`
    );
  }
  return key;
}

