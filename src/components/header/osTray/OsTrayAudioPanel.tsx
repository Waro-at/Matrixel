import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { defaultOsHardwareClient, type OsAudioSnapshot } from '../../../core/os/OsHardwareClient';

interface Props {
  audio: OsAudioSnapshot;
  istEn: boolean;
}

export const OsTrayAudioPanel: React.FC<Props> = ({ audio, istEn }) => {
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
      micStreamRef.current.getTracks().forEach((t) => t.stop());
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

  // Spielt kristallklaren Stereo-Prüfklang auf Links (-1), Mitte (0) oder Rechts (+1)
  const spieleStereoTest = (pan: -1 | 0 | 1, label: string) => {
    setAktiverTest(label);
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const noten = pan === -1 ? [440, 554.37] : pan === 1 ? [523.25, 659.25] : [440, 554.37, 659.25];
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
    const spruch = istEn
      ? 'Matrixel Linux sound system left and right ready.'
      : 'Matrixel Linux Tonsystem ist klar und deutlich bereit.';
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
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      setMikroFehler(istEn ? 'No microphone detected.' : 'Kein Mikrofon erkannt oder gesperrt.');
    }
  };

  const ziele = audio.ausgabeZiele || [];

  return (
    <div className="space-y-3">
      {/* Aktiver Ausgang + Stumm-Schalter */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-sky-400 font-bold">
              {istEn ? 'Linux Audio Output' : 'Linux Ton-Ausgang'} ({audio.backend})
            </div>
            <div className="font-bold text-sm text-slate-100 truncate" title={audio.ausgabeGeraet}>
              🔊 {audio.ausgabeGeraet}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void defaultOsHardwareClient.setzeAudio({ mute: 'toggle' })}
              className={`p-2 rounded-xl border cursor-pointer transition ${
                audio.stumm
                  ? 'border-rose-500/70 bg-rose-500/20 text-rose-300'
                  : 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
              }`}
              title={audio.stumm ? 'Ton einschalten' : 'Stummschalten'}
            >
              {audio.stumm ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void defaultOsHardwareClient.setzeAudio({ micMute: 'toggle' })}
              className={`p-2 rounded-xl border cursor-pointer transition ${
                audio.mikroStumm
                  ? 'border-rose-500/70 bg-rose-500/20 text-rose-300'
                  : 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
              }`}
              title={audio.mikroStumm ? 'Mikrofon aktivieren' : 'Mikrofon stumm'}
            >
              {audio.mikroStumm ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Ausgang-Wähler (HDMI / Boxen / Kopfhörer) */}
        {ziele.length > 1 && (
          <div className="space-y-1">
            <label className="text-[11px] text-slate-300 font-semibold block">
              {istEn ? 'Switch Output Device:' : 'Ausgabegerät wechseln:'}
            </label>
            <select
              value={ziele.find((z) => z.aktiv)?.id || ziele[0]?.id}
              onChange={(e) => void defaultOsHardwareClient.setzeAudio({ sinkId: e.target.value })}
              style={{ backgroundColor: '#020617', color: '#f8fafc' }}
              className="w-full rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-sky-400"
            >
              {ziele.map((z) => (
                <option key={z.id} value={z.id} style={{ backgroundColor: '#020617', color: '#f8fafc' }}>
                  {z.aktiv ? '✓ ' : ''}{z.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Lautstärke-Regler + Schnellstufen */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-semibold">{istEn ? 'Master Volume' : 'Gesamtlautstärke'}</span>
            <span className="font-extrabold text-amber-300 tabular-nums">{audio.lautstaerkeProzent}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={audio.lautstaerkeProzent}
            onChange={(e) => void defaultOsHardwareClient.setzeAudio({ volume: Number(e.target.value) })}
            className="w-full accent-amber-400 cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1.5 pt-0.5">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => void defaultOsHardwareClient.setzeAudio({ volume: pct, mute: false })}
                className="rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 py-1 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stereo-Lautsprechertest */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
          🔔 {istEn ? 'Speaker & Stereo Test' : 'Lautsprecher- & Stereo-Test'}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => spieleStereoTest(-1, 'links')}
            className={`rounded-xl border py-2 px-2 text-xs font-extrabold cursor-pointer transition ${
              aktiverTest === 'links'
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-amber-400/60'
            }`}
          >
            ◀ {istEn ? 'Left' : 'Links'}
          </button>
          <button
            type="button"
            onClick={() => spieleStereoTest(0, 'beide')}
            className={`rounded-xl border py-2 px-2 text-xs font-extrabold cursor-pointer transition ${
              aktiverTest === 'beide'
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-amber-400/60'
            }`}
          >
            🔊 {istEn ? 'Both' : 'Beide'}
          </button>
          <button
            type="button"
            onClick={() => spieleStereoTest(1, 'rechts')}
            className={`rounded-xl border py-2 px-2 text-xs font-extrabold cursor-pointer transition ${
              aktiverTest === 'rechts'
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-amber-400/60'
            }`}
          >
            {istEn ? 'Right' : 'Rechts'} ▶
          </button>
        </div>
        <button
          type="button"
          onClick={spieleStimmTest}
          className="w-full rounded-xl border border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 py-2 text-xs font-bold text-emerald-200 cursor-pointer"
        >
          🗣️ {istEn ? 'Test Linux Speech Output' : 'Linux-Sprachausgabe testen'}
        </button>
      </div>

      {/* Live Mikrofon-Pegel-Tester */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            🎙️ {istEn ? 'Microphone Level Check' : 'Mikrofon-Pegeltest'}
          </span>
          <button
            type="button"
            onClick={() => void schalteMikroTest()}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer ${
              mikroTestAktiv
                ? 'bg-rose-500 text-white'
                : 'bg-slate-800 border border-slate-600 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {mikroTestAktiv ? (istEn ? 'Stop' : 'Stoppen') : (istEn ? 'Test Mic' : 'Mikro testen')}
          </button>
        </div>
        <div className="grid grid-cols-16 gap-1 h-2.5">
          {Array.from({ length: 16 }).map((_, idx) => {
            const schwelle = ((idx + 1) / 16) * 100;
            const an = mikroTestAktiv && mikroPegel >= schwelle;
            const farbe = idx >= 13 ? 'bg-rose-400' : idx >= 9 ? 'bg-amber-400' : 'bg-emerald-400';
            return (
              <div
                key={idx}
                className={`rounded-sm transition-colors ${an ? farbe : 'bg-slate-800'}`}
              />
            );
          })}
        </div>
        {mikroFehler && <div className="text-[11px] text-rose-300">{mikroFehler}</div>}
      </div>
    </div>
  );
};
