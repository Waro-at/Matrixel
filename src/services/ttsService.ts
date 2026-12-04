import { BUNDLED_HEBAMME_MP3S } from '../modules/hebamme/hebammeAudioManifest.generated';
import { nativeGenerateGeminiTts } from './nativeCloudClient';

export interface TtsPlaybackController {
  stop: () => void;
}

let activeGlobalStop: (() => void) | null = null;

export function stopAllActiveSpeech(): void {
  if (activeGlobalStop) {
    try { activeGlobalStop(); } catch { /* ignore */ }
    activeGlobalStop = null;
  }
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/\[(?:tür|tuer|wahl|ip):[^\]]*\]/gi, ' ')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '\n')
    .replace(/```/g, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => (alt ? `Bild: ${alt}` : ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/@([A-Za-zÄÖÜäöüß0-9_-]+)/g, ' At $1')
    .replace(/@/g, ' At-Zeichen ')
    .replace(/[*#_~>→↔•]+/g, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/\uFE0F/g, '')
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

/**
 * Wandelt das WAV in echtes 2-Kanal-Stereo (Links + Rechts) um und setzt
 * 850 ms sanften Aufwach-Vorlauf + 300 ms Nachlauf direkt in dieselbe 24-kHz-Spur.
 * Verhindert abgeschnittene erste Wörter (HDMI/Bluetooth Wake-Up) UND Stille auf 5.1-Profilen!
 */
function base64ToPaddedStereoWavBlobUrl(
  base64: string,
  mimeType = 'audio/wav',
  leadSeconds = 1.25
): string {
  const binary = atob(base64);
  const src = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    src[i] = binary.charCodeAt(i);
  }

  const isWav =
    src.length > 44 &&
    src[0] === 0x52 && src[1] === 0x49 && src[2] === 0x46 && src[3] === 0x46 &&
    src[8] === 0x57 && src[9] === 0x41 && src[10] === 0x56 && src[11] === 0x45;

  if (!isWav) {
    return URL.createObjectURL(new Blob([src as BlobPart], { type: mimeType || 'audio/wav' }));
  }

  const inView = new DataView(src.buffer, src.byteOffset, src.byteLength);
  let inChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataLen = src.length - 44;

  let off = 12;
  while (off + 8 <= src.length) {
    const id = String.fromCharCode(src[off], src[off + 1], src[off + 2], src[off + 3]);
    const sz = inView.getUint32(off + 4, true);
    if (id === 'fmt ' && off + 24 <= src.length) {
      inChannels = inView.getUint16(off + 10, true) || 1;
      sampleRate = inView.getUint32(off + 12, true) || 24000;
      bitsPerSample = inView.getUint16(off + 22, true) || 16;
    } else if (id === 'data') {
      dataOffset = off + 8;
      dataLen = Math.min(sz, src.length - dataOffset);
      break;
    }
    off += 8 + sz + (sz % 2);
  }

  if (bitsPerSample !== 16 || dataLen <= 0) {
    return URL.createObjectURL(new Blob([src as BlobPart], { type: mimeType || 'audio/wav' }));
  }

  const outChannels = 2;
  const inFrameSize = inChannels * 2;
  const outFrameSize = outChannels * 2;
  const speechFrames = Math.floor(dataLen / inFrameSize);
  const leadFrames = Math.floor(sampleRate * leadSeconds);
  const tailFrames = Math.floor(sampleRate * 0.30);
  const totalFrames = leadFrames + speechFrames + tailFrames;
  const totalDataBytes = totalFrames * outFrameSize;

  const out = new Uint8Array(44 + totalDataBytes);
  const outView = new DataView(out.buffer);
  const w = (p: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[p + i] = s.charCodeAt(i);
  };
  w(0, 'RIFF');
  outView.setUint32(4, 36 + totalDataBytes, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  outView.setUint32(16, 16, true);
  outView.setUint16(20, 1, true);
  outView.setUint16(22, outChannels, true);
  outView.setUint32(24, sampleRate, true);
  outView.setUint32(28, sampleRate * outFrameSize, true);
  outView.setUint16(32, outFrameSize, true);
  outView.setUint16(34, 16, true);
  w(36, 'data');
  outView.setUint32(40, totalDataBytes, true);

  // Sanfter -60 dB Stereo-Weckvorlauf weckt HDMI/Bluetooth auf Links+Rechts rechtzeitig vor Wort 1 auf
  const omega = (2 * Math.PI * 180) / sampleRate;
  let pos = 44;
  for (let f = 0; f < leadFrames; f++) {
    const env = f < leadFrames * 0.8 ? 1 : (leadFrames - f) / (leadFrames * 0.2);
    const val = Math.round(Math.sin(f * omega) * 24 * env);
    outView.setInt16(pos, val, true);
    outView.setInt16(pos + 2, val, true);
    pos += 4;
  }

  // anti-sleep-dither: hält HDMI-Audio-Senken auch in Sprechpausen zwischen zwei Sätzen wach
  for (let f = 0; f < speechFrames; f++) {
    const srcOff = dataOffset + f * inFrameSize;
    const dither = (f & 1) === 0 ? 2 : -2;
    const rawL = inView.getInt16(srcOff, true);
    const rawR = inChannels >= 2 ? inView.getInt16(srcOff + 2, true) : rawL;
    const left = rawL === 0 ? dither : Math.max(-32768, Math.min(32767, rawL + dither));
    const right = rawR === 0 ? dither : Math.max(-32768, Math.min(32767, rawR + dither));
    outView.setInt16(pos, left, true);
    outView.setInt16(pos + 2, right, true);
    pos += 4;
  }

  return URL.createObjectURL(new Blob([out as BlobPart], { type: 'audio/wav' }));
}


export function findBundledHebammeMp3(rawOrClean: string): string | null {
  const clean = cleanTextForSpeech(rawOrClean);
  if (!clean) return null;
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + (i & 255)), 2246822519) >>> 0;
  }
  const hash = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  return BUNDLED_HEBAMME_MP3S.has(hash) ? `./hebamme-audio/${hash}.mp3` : null;
}

async function fetchGeminiTtsAudioBlobUrl(
  rawText: string,
  signal: AbortSignal,
  leadSeconds = 1.25
): Promise<string> {
  const cleanText = cleanTextForSpeech(rawText);
  if (!cleanText) throw new Error('Leerer Text.');
  const bundledMp3 = findBundledHebammeMp3(cleanText);
  if (bundledMp3) return bundledMp3;

  let data: { audioBase64?: string; mimeType?: string; error?: string } | null = null;
  const { hasApiKey, isNativeApp } = await import('./secureKeyStore');
  if (isNativeApp() && (await hasApiKey('gemini'))) {
    data = await nativeGenerateGeminiTts(cleanText, 'Kore', signal);
  } else {
    const { getFirebaseAuthHeaders } = await import('../firebase');
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Matrixel',
        ...authHeaders,
      },
      body: JSON.stringify({ text: cleanText, voiceName: 'Kore' }),
      signal,
    });
    data = (await res.json().catch(() => null)) as {
      audioBase64?: string;
      mimeType?: string;
      error?: string;
    } | null;
    if (!res.ok || !data?.audioBase64) {
      throw new Error(data?.error || `TTS HTTP ${res.status}`);
    }
  }
  if (!data?.audioBase64) {
    throw new Error('Keine Audiodaten vom TTS-Server erhalten.');
  }
  return base64ToPaddedStereoWavBlobUrl(data.audioBase64, data.mimeType || 'audio/wav', leadSeconds);
}

function playBlobUrlOnAudio(
  audio: HTMLAudioElement,
  url: string,
  onPlayCb?: () => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    audio.onplay = () => {
      if (onPlayCb) onPlayCb();
    };
    audio.onended = () => {
      audio.onplay = null;
      audio.onended = null;
      audio.onerror = null;
      resolve();
    };
    audio.onerror = () => {
      audio.onplay = null;
      audio.onended = null;
      audio.onerror = null;
      reject(new Error('Audio-Wiedergabe fehlgeschlagen.'));
    };
    audio.src = url;
    audio.currentTime = 0;
    void audio.play().catch(reject);
  });
}

export function startHybridSpeech(params: {
  rawText: string;
  geminiConfigured: boolean;
  onLoading: () => void;
  onPlaying: () => void;
  onFinished: () => void;
  onError: (message: string) => void;
}): TtsPlaybackController {
  if (activeGlobalStop) {
    try { activeGlobalStop(); } catch { /* ignore */ }
    activeGlobalStop = null;
  }

  let cancelled = false;
  const abortCtrl = new AbortController();
  const sharedAudio: HTMLAudioElement | null =
    typeof Audio !== 'undefined' ? new Audio() : null;
  const blobUrls: string[] = [];

  const cleanup = () => {
    abortCtrl.abort();
    if (sharedAudio) {
      sharedAudio.onplay = null;
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      try { sharedAudio.pause(); } catch { /* ignore */ }
    }
    while (blobUrls.length > 0) {
      const u = blobUrls.pop();
      if (u) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  };

  const stop = () => {
    cancelled = true;
    if (activeGlobalStop === stop) activeGlobalStop = null;
    cleanup();
  };
  activeGlobalStop = stop;

  const runBrowserFallback = (cleanText: string) => {
    if (cancelled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      params.onError('Sprachausgabe nicht verfügbar.');
      return;
    }
    const synth = window.speechSynthesis;
    try { synth.cancel(); } catch { /* ignore */ }
    const chunks = splitIntoChunks(cleanText, 200);
    const voices = synth.getVoices();
    const deVoice =
      voices.find((v) => v.lang.toLowerCase() === 'de-de') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('de'));

    const speakAt = (idx: number) => {
      if (cancelled) return;
      if (idx >= chunks.length) {
        params.onFinished();
        return;
      }
      const u = new SpeechSynthesisUtterance(chunks[idx]);
      if (deVoice) u.voice = deVoice;
      u.lang = deVoice?.lang || 'de-DE';
      u.onstart = () => { if (!cancelled) params.onPlaying(); };
      u.onend = () => { if (!cancelled) speakAt(idx + 1); };
      u.onerror = () => { if (!cancelled) params.onFinished(); };
      synth.speak(u);
    };
    speakAt(0);
  };

  const run = async () => {
    const cleanText = cleanTextForSpeech(params.rawText);
    if (!cleanText) {
      params.onFinished();
      return;
    }

    if (sharedAudio) {
      params.onLoading();
      const chunks = splitIntoChunks(cleanText, 2200);
      try {
        let nextUrlPromise: Promise<string> | null =
          chunks.length > 0 ? fetchGeminiTtsAudioBlobUrl(chunks[0], abortCtrl.signal, 1.25) : null;

        for (let i = 0; i < chunks.length; i++) {
          if (cancelled || !nextUrlPromise) return;
          const url = await nextUrlPromise;
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          blobUrls.push(url);

          nextUrlPromise =
            i + 1 < chunks.length
              ? fetchGeminiTtsAudioBlobUrl(chunks[i + 1], abortCtrl.signal, 0.20)
              : null;

          await playBlobUrlOnAudio(sharedAudio, url, () => {
            if (!cancelled) params.onPlaying();
          });
        }
        if (!cancelled) {
          cleanup();
          params.onFinished();
        }
        return;
      } catch (err: unknown) {
        if (cancelled) return;
        const hasDeVoice =
          typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith('de'));
        if (hasDeVoice) {
          runBrowserFallback(cleanText);
          return;
        }
        cleanup();
        params.onError(err instanceof Error ? err.message : 'Sprachausgabe fehlgeschlagen.');
        return;
      }
    }

    runBrowserFallback(cleanText);
  };

  void run();
  return { stop };
}

export function startTwoStageIntroSpeech(params: {
  part1: string;
  part2: string;
  geminiConfigured: boolean;
  onLoading: () => void;
  onPart1Playing: () => void;
  onTransitionToPart2: () => void;
  onFinished: () => void;
  onError: (message: string) => void;
}): TtsPlaybackController {
  if (activeGlobalStop) {
    try { activeGlobalStop(); } catch { /* ignore */ }
    activeGlobalStop = null;
  }

  let cancelled = false;
  const abortCtrl = new AbortController();
  const sharedAudio: HTMLAudioElement | null =
    typeof Audio !== 'undefined' ? new Audio() : null;
  const blobUrls: string[] = [];
  let subCtrl: TtsPlaybackController | null = null;
  let transitionTimer: number | null = null;

  const cleanup = () => {
    if (transitionTimer !== null) {
      window.clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    abortCtrl.abort();
    subCtrl?.stop();
    subCtrl = null;
    if (sharedAudio) {
      sharedAudio.onplay = null;
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      try { sharedAudio.pause(); } catch { /* ignore */ }
    }
    while (blobUrls.length > 0) {
      const u = blobUrls.pop();
      if (u) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
    }
  };

  const stop = () => {
    cancelled = true;
    if (activeGlobalStop === stop) activeGlobalStop = null;
    cleanup();
  };
  activeGlobalStop = stop;

  const runCloudTwoStage = async () => {
    if (!sharedAudio) return;
    params.onLoading();

    try {
      const url1 = await fetchGeminiTtsAudioBlobUrl(params.part1, abortCtrl.signal, 1.25);
      if (cancelled) {
        if (url1.startsWith('blob:')) URL.revokeObjectURL(url1);
        return;
      }
      blobUrls.push(url1);

      const p2Promise = fetchGeminiTtsAudioBlobUrl(params.part2, abortCtrl.signal, 0.25).catch(() => null);

      await playBlobUrlOnAudio(sharedAudio, url1, () => {
        if (!cancelled) params.onPart1Playing();
      });
      if (cancelled) return;

      const url2 = await p2Promise;
      if (cancelled) {
        if (url2) if (url2.startsWith('blob:')) URL.revokeObjectURL(url2);
        return;
      }
      if (url2) blobUrls.push(url2);

      await new Promise<void>((r) => {
        transitionTimer = window.setTimeout(r, 350);
      });
      if (cancelled) return;

      params.onTransitionToPart2();

      if (url2) {
        await playBlobUrlOnAudio(sharedAudio, url2);
      }
      if (!cancelled) {
        cleanup();
        params.onFinished();
      }
    } catch (err: unknown) {
      if (!cancelled) {
        cleanup();
        params.onError(err instanceof Error ? err.message : 'Sprachausgabe fehlgeschlagen.');
      }
    }
  };

  if (sharedAudio) {
    void runCloudTwoStage();
  } else {
    subCtrl = startHybridSpeech({
      rawText: params.part1,
      geminiConfigured: false,
      onLoading: params.onLoading,
      onPlaying: params.onPart1Playing,
      onFinished: () => {
        if (cancelled) return;
        transitionTimer = window.setTimeout(() => {
          if (cancelled) return;
          params.onTransitionToPart2();
          subCtrl = startHybridSpeech({
            rawText: params.part2,
            geminiConfigured: false,
            onLoading: () => {},
            onPlaying: () => {},
            onFinished: params.onFinished,
            onError: params.onError,
          });
        }, 350);
      },
      onError: params.onError,
    });
  }

  return { stop };
}

export async function preloadGeminiTtsClip(
  rawText: string,
  signal: AbortSignal,
  leadSeconds = 0.35
): Promise<string | null> {
  try {
    return await fetchGeminiTtsAudioBlobUrl(rawText, signal, leadSeconds);
  } catch {
    return null;
  }
}

const MATRIXEL_TTS_WAV_CACHE = 'matrixel-tts-wav-v1';

async function buildTtsCacheUrl(rawText: string, leadSeconds: number): Promise<string> {
  const input = rawText.trim() + '|lead:' + leadSeconds.toFixed(2);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    const hex = Array.from(new Uint8Array(buf)).slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
    return 'https://matrixel.local/__tts_wav__/' + hex + '.wav';
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'https://matrixel.local/__tts_wav__/' + (h >>> 0).toString(16) + '.wav';
}

export async function preloadGeminiTtsClipDetailed(
  rawText: string,
  signal: AbortSignal,
  leadSeconds = 0.35
): Promise<{ url: string | null; quotaOrUnavailable?: boolean }> {
  const bundled = findBundledHebammeMp3(rawText);
  if (bundled) return { url: bundled };
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const cache = await window.caches.open(MATRIXEL_TTS_WAV_CACHE);
        const keyUrl = await buildTtsCacheUrl(rawText, leadSeconds);
        const hit = await cache.match(keyUrl);
        if (hit) {
          const wavBlob = await hit.blob();
          if (wavBlob.size > 100) return { url: URL.createObjectURL(wavBlob) };
        }
      } catch { /* ignore */ }
    }
    const freshBlobUrl = await fetchGeminiTtsAudioBlobUrl(rawText, signal, leadSeconds);
    if (typeof window !== 'undefined' && 'caches' in window) {
      void (async () => {
        try {
          const wavBlob = await (await fetch(freshBlobUrl)).blob();
          const cache = await window.caches.open(MATRIXEL_TTS_WAV_CACHE);
          await cache.put(await buildTtsCacheUrl(rawText, leadSeconds), new Response(wavBlob, { headers: { 'Content-Type': 'audio/wav' } }));
        } catch { /* ignore */ }
      })();
    }
    return { url: freshBlobUrl };
  } catch {
    if (signal.aborted) return { url: null };
    return { url: null, quotaOrUnavailable: true };
  }
}
