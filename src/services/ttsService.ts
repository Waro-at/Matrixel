export interface TtsPlaybackController {
  stop: () => void;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '\n')
    .replace(/```/g, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => (alt ? `Bild: ${alt}` : ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*#_~>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoChunks(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitIdx = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('; '),
      slice.lastIndexOf('\n')
    );
    if (splitIdx < Math.floor(maxLen * 0.35)) {
      splitIdx = slice.lastIndexOf(' ');
    }
    if (splitIdx < 1) {
      splitIdx = maxLen;
    } else {
      splitIdx += 1;
    }
    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function getBrowserVoices(timeoutMs = 300): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const synth = window.speechSynthesis;
  const initial = synth.getVoices();
  if (initial.length > 0) return initial;

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.('voiceschanged', onVoicesChanged);
      resolve(synth.getVoices());
    };
    const onVoicesChanged = () => {
      if (synth.getVoices().length > 0) {
        window.clearTimeout(timer);
        finish();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    synth.addEventListener?.('voiceschanged', onVoicesChanged);
  });
}

function pickGermanOrFallbackVoice(
  voices: SpeechSynthesisVoice[]
): { voice?: SpeechSynthesisVoice; isGerman: boolean } {
  if (voices.length === 0) return { isGerman: false };
  const deExact = voices.find((v) => v.lang.toLowerCase() === 'de-de');
  if (deExact) return { voice: deExact, isGerman: true };
  const deAny = voices.find((v) => v.lang.toLowerCase().startsWith('de'));
  if (deAny) return { voice: deAny, isGerman: true };
  const defaultVoice = voices.find((v) => v.default);
  return { voice: defaultVoice ?? voices[0], isGerman: false };
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function startHybridSpeech(params: {
  rawText: string;
  geminiConfigured: boolean;
  onLoading: () => void;
  onPlaying: () => void;
  onFinished: () => void;
  onError: (message: string) => void;
}): TtsPlaybackController {
  let cancelled = false;
  let activeAudio: HTMLAudioElement | null = null;
  let activeObjectUrl: string | null = null;
  let fetchAbort: AbortController | null = null;
  let watchdogTimer: number | null = null;

  const cleanupAudio = () => {
    if (watchdogTimer !== null) {
      window.clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    if (fetchAbort) {
      fetchAbort.abort();
      fetchAbort = null;
    }
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      try {
        activeAudio.pause();
      } catch {
        // Ignore
      }
      activeAudio = null;
    }
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  };

  const stop = () => {
    cancelled = true;
    cleanupAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  };

  const playCloudTts = async (cleanText: string) => {
    if (cancelled) return;
    if (!params.geminiConfigured) {
      params.onError(
        'Keine System-Sprachausgabe verfügbar (auf Linux fehlt oft speech-dispatcher/espeak-ng) und kein Gemini-API-Schlüssel konfiguriert.'
      );
      return;
    }

    params.onLoading();
    const chunks = splitIntoChunks(cleanText, 2400);

    for (let i = 0; i < chunks.length; i++) {
      if (cancelled) return;
      const chunk = chunks[i];
      fetchAbort = new AbortController();

      let data: { audioBase64?: string; mimeType?: string; error?: string } | null = null;
      try {
        const [{ hasApiKey, isNativeApp }, { nativeGenerateGeminiTts }] = await Promise.all([
          import('./secureKeyStore'),
          import('./nativeCloudClient'),
        ]);
        if (isNativeApp() && (await hasApiKey('gemini'))) {
          data = await nativeGenerateGeminiTts(chunk, 'Kore', fetchAbort.signal);
        } else {
          const { getFirebaseAuthHeaders } = await import('../firebase');
          const authHeaders = await getFirebaseAuthHeaders();
          const res = await fetch('/api/gemini/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({ text: chunk, voiceName: 'Kore' }),
            signal: fetchAbort.signal,
          });
          data = (await res.json().catch(() => null)) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          } | null;
          if (!res.ok || !data?.audioBase64) {
            throw new Error(data?.error || 'Sprachausgabe konnte nicht geladen werden.');
          }
        }
        if (!data?.audioBase64) {
          throw new Error('Sprachausgabe konnte nicht geladen werden.');
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Sprachausgabe fehlgeschlagen.';
        params.onError(msg);
        return;
      } finally {
        fetchAbort = null;
      }

      if (cancelled || !data?.audioBase64) return;

      const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      activeObjectUrl = url;

      try {
        await new Promise<void>((resolve, reject) => {
          if (cancelled) {
            resolve();
            return;
          }
          const audio = new Audio(url);
          activeAudio = audio;
          audio.onplay = () => {
            if (!cancelled) params.onPlaying();
          };
          audio.onended = () => {
            cleanupAudio();
            resolve();
          };
          audio.onerror = () => {
            cleanupAudio();
            reject(new Error('Audio-Wiedergabe im Browser fehlgeschlagen.'));
          };
          void audio.play().catch((playErr: unknown) => {
            cleanupAudio();
            const isBlocked =
              playErr instanceof DOMException && playErr.name === 'NotAllowedError';
            reject(
              isBlocked
                ? new Error(
                    'Browser blockiert automatische Wiedergabe – bitte auf das Lautsprecher-Symbol klicken.'
                  )
                : playErr instanceof Error
                ? playErr
                : new Error('Audio konnte vom Browser nicht gestartet werden.')
            );
          });
        });
      } catch (playErr: unknown) {
        if (!cancelled) {
          params.onError(
            playErr instanceof Error ? playErr.message : 'Audio-Wiedergabe fehlgeschlagen.'
          );
        }
        return;
      }
    }

    if (!cancelled) {
      params.onFinished();
    }
  };

  const run = async () => {
    const cleanText = cleanTextForSpeech(params.rawText);
    if (!cleanText) {
      params.onFinished();
      return;
    }

    const hasBrowserSynth = typeof window !== 'undefined' && 'speechSynthesis' in window;
    if (!hasBrowserSynth) {
      await playCloudTts(cleanText);
      return;
    }

    const voices = await getBrowserVoices(350);
    if (cancelled) return;

    const { voice, isGerman } = pickGermanOrFallbackVoice(voices);

    // On Linux Mint / desktop Chromium without speech-dispatcher voices (or without German voice when Gemini is ready),
    // go straight to reliable Gemini TTS instead of silently failing or reading German with an English espeak voice.
    if (voices.length === 0 || (!isGerman && params.geminiConfigured)) {
      await playCloudTts(cleanText);
      return;
    }

    const synth = window.speechSynthesis;
    const wasBusy = synth.speaking || synth.pending;
    try {
      synth.cancel();
      synth.resume();
    } catch {
      // Ignore
    }

    // Chromium on Linux drops a new speak() call if invoked synchronously right after cancel()
    if (wasBusy) {
      await new Promise<void>((r) => window.setTimeout(r, 60));
      if (cancelled) return;
    }

    const chunks = splitIntoChunks(cleanText, 180);
    let startedAny = false;
    let fellBackToCloud = false;

    const speakChunkAt = (idx: number) => {
      if (cancelled || fellBackToCloud) return;
      if (idx >= chunks.length) {
        params.onFinished();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || 'de-DE';
      } else {
        utterance.lang = 'de-DE';
      }

      if (idx === 0) {
        watchdogTimer = window.setTimeout(() => {
          watchdogTimer = null;
          if (!startedAny && !cancelled && !fellBackToCloud) {
            fellBackToCloud = true;
            try {
              synth.cancel();
            } catch {
              // Ignore
            }
            void playCloudTts(cleanText);
          }
        }, 1000);
      }

      utterance.onstart = () => {
        startedAny = true;
        if (watchdogTimer !== null) {
          window.clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
        if (!cancelled) params.onPlaying();
      };

      utterance.onend = () => {
        if (cancelled || fellBackToCloud) return;
        speakChunkAt(idx + 1);
      };

      utterance.onerror = (ev) => {
        if (watchdogTimer !== null) {
          window.clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
        if (cancelled || fellBackToCloud) return;
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          params.onFinished();
          return;
        }
        if (!startedAny) {
          fellBackToCloud = true;
          try {
            synth.cancel();
          } catch {
            // Ignore
          }
          void playCloudTts(cleanText);
        } else {
          const remainingText = chunks.slice(idx).join(' ');
          if (params.geminiConfigured && remainingText.trim()) {
            fellBackToCloud = true;
            void playCloudTts(remainingText);
          } else {
            params.onError('System-Sprachausgabe wurde unterbrochen.');
          }
        }
      };

      synth.speak(utterance);
    };

    speakChunkAt(0);
  };

  void run();
  return { stop };
}
