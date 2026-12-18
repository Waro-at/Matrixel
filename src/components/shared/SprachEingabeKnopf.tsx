import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';

export interface SprachEingabeKnopfProps {
  onTextErkannt: (text: string) => void;
  sprache?: string;
  kompakt?: boolean;
  titelStart?: string;
}

/**
 * Gemeinsame Mikrofon-Komponente (gleiche mx-cmp-icon Klasse wie im Chat-Eingabefeld).
 * Nutzt Live-Spracherkennung (WebSpeech) und faellt automatisch auf Audio-Aufnahme + /api/transcribe zurueck.
 */
export const SprachEingabeKnopf: React.FC<SprachEingabeKnopfProps> = ({
  onTextErkannt,
  sprache = 'de-DE',
  kompakt = false,
  titelStart = 'Gedanken per Mikrofon einsprechen',
}) => {
  const { t } = useTranslation();
  const [hoertZu, setHoertZu] = useState(false);
  const [transkribiert, setTranskribiert] = useState(false);
  const recognitionRef = useRef<any>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const raeumeAuf = () => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    recognitionRef.current = null;
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {}
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => raeumeAuf(), []);

  const starteRecorderFallback = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        setHoertZu(false);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        setTranskribiert(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => {
              const s = String(r.result || '');
              const idx = s.indexOf(',');
              resolve(idx >= 0 ? s.slice(idx + 1) : s);
            };
            r.onerror = () => reject(new Error('Audio konnte nicht gelesen werden.'));
            r.readAsDataURL(blob);
          });
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mimeType: blob.type || 'audio/webm',
              audioBase64: base64,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { text?: string };
            if (data?.text?.trim()) onTextErkannt(data.text.trim());
          }
        } catch {
          // still bleiben
        } finally {
          setTranskribiert(false);
        }
      };
      rec.start();
      setHoertZu(true);
    } catch {
      setHoertZu(false);
    }
  };

  const umschalten = () => {
    if (transkribiert) return;
    if (hoertZu) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        setHoertZu(false);
        return;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
        return;
      }
      raeumeAuf();
      setHoertZu(false);
      return;
    }

    const WinAny = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRec = WinAny.SpeechRecognition || WinAny.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = sprache;
        rec.interimResults = false;
        rec.continuous = false;
        rec.onresult = (ev: any) => {
          const text = Array.from(ev.results || [])
            .map((r: any) => r?.[0]?.transcript || '')
            .join(' ')
            .trim();
          if (text) onTextErkannt(text);
        };
        rec.onerror = (ev: any) => {
          setHoertZu(false);
          if (ev?.error === 'network' || ev?.error === 'service-not-allowed') {
            void starteRecorderFallback();
          }
        };
        rec.onend = () => {
          setHoertZu(false);
          recognitionRef.current = null;
        };
        recognitionRef.current = rec;
        rec.start();
        setHoertZu(true);
        return;
      } catch {
        // Fallback auf Recorder
      }
    }
    void starteRecorderFallback();
  };

  const sizeCls = kompakt
    ? 'min-h-[32px] min-w-[32px] rounded-xl'
    : 'min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl';

  return (
    <button
      type="button"
      onClick={umschalten}
      disabled={transkribiert}
      className={`mx-cmp-icon ${sizeCls} flex items-center justify-center transition-colors ${
        hoertZu
          ? 'bg-rose-500/20 text-rose-600 ring-2 ring-rose-500/45'
          : transkribiert
          ? 'text-amber-600 opacity-80'
          : 'text-slate-700 hover:bg-black/8'
      }`}
      title={
        transkribiert
          ? t('os.cmd.voiceTranscribing')
          : hoertZu
          ? t('os.cmd.voiceStop')
          : titelStart
      }
      aria-pressed={hoertZu}
    >
      {transkribiert ? (
        <Loader2 className={kompakt ? 'w-4 h-4 animate-spin' : 'w-5 h-5 animate-spin'} />
      ) : hoertZu ? (
        <Square className={kompakt ? 'w-3.5 h-3.5 fill-current' : 'w-4 h-4 fill-current'} />
      ) : (
        <Mic className={kompakt ? 'w-4 h-4' : 'w-5 h-5'} />
      )}
    </button>
  );
};
