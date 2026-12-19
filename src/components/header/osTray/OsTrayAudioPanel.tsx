import { MxSelect } from '../../../core/ui/MxSelect';
import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { defaultOsHardwareClient, type OsAudioSnapshot } from '../../../core/os/OsHardwareClient';
import { useTranslation } from '../../../i18n/LanguageContext';

interface Props {
  audio: OsAudioSnapshot;
  istEn?: boolean;
}

export const OsTrayAudioPanel: React.FC<Props> = ({ audio }) => {
  const { t, language } = useTranslation();
  const istEn = (language || 'de').toLowerCase().startsWith('en');

  const [aktiverTest, setAktiverTest] = useState<string | null>(null);
  const [mikroTestAktiv, setMikroTestAktiv] = useState(false);
  const [mikroPegel, setMikroPegel] = useState(0);
  const [mikroFehler, setMikroFehler] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number | null>(null);

  const stoppeMikroTest = () => {
    if (micRafRef.current !== null) {
      window.cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((tr) => tr.stop());
      micStreamRef.current = null;
    }
    setMikroTestAktiv(false);
    setMikroPegel(0);
  };

  useEffect(() => {
    return () => {
      stoppeMikroTest();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const spieleStereoTest = (pan: -1 | 0 | 1, label: string) => {
    setAktiverTest(label);
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const noten =
        pan === -1 ? [440, 554.37] : pan === 1 ? [523.25, 659.25] : [440, 554.37, 659.25];
      noten.forEach((hz, i) => {
        const start = ctx.currentTime + i * 0.18;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(pan, start);
          osc.connect(gain);
          gain.connect(panner);
          panner.connect(ctx.destination);
        } else {
          osc.connect(gain);
          gain.connect(ctx.destination);
        }

        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch {
      // Audio-Schutz
    }
    window.setTimeout(() => setAktiverTest(null), 900);
  };

  const spieleStimmTest = () => {
    const spruch = t('os.tray.cockpit.speechTestPhrase');
    setAktiverTest('stimme');
    void defaultOsHardwareClient.setzeAudio({ testSpeak: spruch });
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(spruch);
        u.lang = istEn ? 'en-US' : 'de-DE';
        window.speechSynthesis.speak(u);
      } catch {
        // ignorieren
      }
    }
    spieleStereoTest(0, 'stimme');
  };

  const schalteMikroTest = async () => {
    if (mikroTestAktiv) {
      stoppeMikroTest();
      return;
    }
    setMikroFehler(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setMikroTestAktiv(true);

      const messe = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMikroPegel(Math.min(100, Math.round((avg / 95) * 100)));
        micRafRef.current = window.requestAnimationFrame(messe);
      };
      micRafRef.current = window.requestAnimationFrame(messe);
    } catch {
      setMikroFehler(t('os.tray.cockpit.micError'));
    }
  };

  const ziele = audio.ausgabeZiele || [];

  return (
    <div className="space-y-3">
      {/* Aktiver Ausgang + Stumm-Schalter */}
      <div className="mx-card rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))] font-bold">
              {t('os.tray.cockpit.audioOutputTitle')} ({audio.backend})
            </div>
            <div className="font-bold text-sm truncate" title={audio.ausgabeGeraet}>
              🔊 {audio.ausgabeGeraet}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void defaultOsHardwareClient.setzeAudio({ mute: 'toggle' })}
              className={
                'p-2 rounded-xl border cursor-pointer transition ' +
                (audio.stumm
                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'mx-btn')
              }
              title={
                audio.stumm
                  ? t('os.tray.cockpit.unmuteTooltip')
                  : t('os.tray.cockpit.muteTooltip')
              }
            >
              {audio.stumm ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void defaultOsHardwareClient.setzeAudio({ micMute: 'toggle' })}
              className={
                'p-2 rounded-xl border cursor-pointer transition ' +
                (audio.mikroStumm
                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'mx-btn')
              }
              title={
                audio.mikroStumm
                  ? t('os.tray.cockpit.unmuteMicTooltip')
                  : t('os.tray.cockpit.muteMicTooltip')
              }
            >
              {audio.mikroStumm ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Ausgang-Wähler (HDMI / Boxen / Kopfhörer) */}
        {ziele.length > 1 && (
          <div className="space-y-1">
            <label className="text-[11px] opacity-80 font-semibold block">
              {t('os.tray.cockpit.switchOutputLabel')}
            </label>
            <MxSelect
              value={ziele.find((z) => z.aktiv)?.id || ziele[0]?.id || ''}
              onChange={(sinkId) => void defaultOsHardwareClient.setzeAudio({ sinkId })}
              width="anchor"
              options={ziele.map((z) => ({
                value: z.id,
                label: (z.aktiv ? '✓ ' : '') + z.name,
              }))}
            />
          </div>
        )}

        {/* Lautstärke-Regler + Schnellstufen */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="opacity-85 font-semibold">{t('os.tray.cockpit.masterVolume')}</span>
            <span className="font-extrabold text-[var(--lumina-accent-text,var(--lumina-accent))] tabular-nums">
              {audio.lautstaerkeProzent}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={audio.lautstaerkeProzent}
            onChange={(e) =>
              void defaultOsHardwareClient.setzeAudio({ volume: Number(e.target.value) })
            }
            className="w-full accent-[var(--lumina-accent)] cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1.5 pt-0.5">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                data-active={audio.lautstaerkeProzent === pct ? 'true' : 'false'}
                onClick={() =>
                  void defaultOsHardwareClient.setzeAudio({ volume: pct, mute: false })
                }
                className="mx-choice rounded-lg py-1 text-[11px] font-bold cursor-pointer"
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stereo-Lautsprechertest */}
      <div className="mx-card rounded-xl p-3 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))]">
          🔔 {t('os.tray.cockpit.stereoTestTitle')}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-active={aktiverTest === 'links' ? 'true' : 'false'}
            onClick={() => spieleStereoTest(-1, 'links')}
            className="mx-choice rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer"
          >
            ◀ {t('os.tray.cockpit.left')}
          </button>
          <button
            type="button"
            data-active={aktiverTest === 'beide' ? 'true' : 'false'}
            onClick={() => spieleStereoTest(0, 'beide')}
            className="mx-choice rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer"
          >
            🔊 {t('os.tray.cockpit.both')}
          </button>
          <button
            type="button"
            data-active={aktiverTest === 'rechts' ? 'true' : 'false'}
            onClick={() => spieleStereoTest(1, 'rechts')}
            className="mx-choice rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer"
          >
            {t('os.tray.cockpit.right')} ▶
          </button>
        </div>
        <button
          type="button"
          onClick={spieleStimmTest}
          className="mx-btn w-full rounded-xl py-2 text-xs font-bold cursor-pointer"
          data-variant={aktiverTest === 'stimme' ? 'primary' : undefined}
        >
          🗣️ {t('os.tray.cockpit.speechTestBtn')}
        </button>
      </div>

      {/* Live Mikrofon-Pegel-Tester */}
      <div className="mx-card rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lumina-accent-text,var(--lumina-accent))]">
            🎙️ {t('os.tray.cockpit.micCheckTitle')}
          </span>
          <button
            type="button"
            onClick={() => void schalteMikroTest()}
            className={
              'rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ' +
              (mikroTestAktiv ? 'bg-rose-500 text-white' : 'mx-btn')
            }
          >
            {mikroTestAktiv
              ? t('os.tray.cockpit.micTestStop')
              : t('os.tray.cockpit.micTestStart')}
          </button>
        </div>
        <div className="grid grid-cols-16 gap-1 h-2.5">
          {Array.from({ length: 16 }).map((_, idx) => {
            const schwelle = ((idx + 1) / 16) * 100;
            const an = mikroTestAktiv && mikroPegel >= schwelle;
            const farbe =
              idx >= 13 ? 'bg-rose-500' : idx >= 9 ? 'bg-amber-500' : 'bg-emerald-500';
            return (
              <div
                key={idx}
                className={
                  'rounded-sm transition-colors ' +
                  (an ? farbe : 'bg-black/10 dark:bg-white/10')
                }
              />
            );
          })}
        </div>
        {mikroFehler && (
          <div className="text-[11px] text-rose-600 dark:text-rose-300">{mikroFehler}</div>
        )}
      </div>
    </div>
  );
};
