import React, { useCallback, useEffect, useRef, useState } from 'react';

interface IrisPreset {
  id: string;
  label: string;
  seedText: string;
  hauptFarbe: [number, number, number];
  ringFarbe: [number, number, number];
}

const IRIS_PRESETS: IrisPreset[] = [
  {
    id: 'romana',
    label: '🌸 Romanas Licht-Iris',
    seedText: 'Romana-Sonnen-Herz-Tirol',
    hauptFarbe: [98, 148, 108],
    ringFarbe: [218, 165, 72],
  },
  {
    id: 'walter',
    label: '🏔️ Walters Bergsee-Iris',
    seedText: 'Walter-Ars-Electronica-Bergsee',
    hauptFarbe: [62, 126, 176],
    ringFarbe: [185, 212, 238],
  },
  {
    id: 'sternenkind',
    label: '🌟 Sternenkind-Bernstein',
    seedText: 'Tigerenten-Sternenkind-Mut',
    hauptFarbe: [168, 118, 58],
    ringFarbe: [245, 198, 92],
  },
  {
    id: 'smaragd',
    label: '🌿 Lebens-Smaragd',
    seedText: 'Eszter-Banffy-Wahrnehmung',
    hauptFarbe: [52, 152, 132],
    ringFarbe: [196, 224, 130],
  },
];

const SPIELUHR_TONLEITER = [
  { name: 'D4', hz: 293.66 },
  { name: 'E4', hz: 329.63 },
  { name: 'Fis4', hz: 369.99 },
  { name: 'A4', hz: 440.0 },
  { name: 'H4', hz: 493.88 },
  { name: 'D5', hz: 587.33 },
  { name: 'E5', hz: 659.25 },
  { name: 'Fis5', hz: 739.99 },
  { name: 'A5', hz: 880.0 },
  { name: 'H5', hz: 987.77 },
  { name: 'D6', hz: 1174.66 },
];

type BlickRichtung = 'oben' | 'links' | 'rechts' | 'unten';

const EIN_AUGEN_RUFE: Array<{
  dir: BlickRichtung;
  pfeil: string;
  kurz: string;
  spruch: string;
  bg: string;
  border: string;
}> = [
  {
    dir: 'oben',
    pfeil: '⬆️',
    kurz: 'Nicht zur Wand!',
    spruch: 'Bitte dreh mich um – ich schaue gegen die Wand und möchte euch sehen!',
    bg: '#451a03',
    border: '#fbbf24',
  },
  {
    dir: 'links',
    pfeil: '⬅️',
    kurz: 'Ich bin wach!',
    spruch: 'Ich bin hellwach und verstehe alles – bitte sprich mit mir!',
    bg: '#082f49',
    border: '#38bdf8',
  },
  {
    dir: 'rechts',
    pfeil: '➡️',
    kurz: 'Durst / Hilfe',
    spruch: 'Ich brauche bitte kurz deine Hilfe oder habe Durst.',
    bg: '#4c0519',
    border: '#fb7185',
  },
  {
    dir: 'unten',
    pfeil: '⬇️',
    kurz: 'Danke, alles gut!',
    spruch: 'Danke schön – mir geht es gerade gut!',
    bg: '#064e3b',
    border: '#34d399',
  },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function zeichneProzeduraleIris(
  canvas: HTMLCanvasElement,
  seedName: string,
  hauptFarbe: [number, number, number],
  ringFarbe: [number, number, number]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = w * 0.45;
  const pupilR = maxR * 0.28;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(hashString(seedName || 'Matrixel'));

  const bgGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.9, cx, cy, maxR);
  bgGrad.addColorStop(0, `rgb(${ringFarbe[0]}, ${ringFarbe[1]}, ${ringFarbe[2]})`);
  bgGrad.addColorStop(0.38, `rgb(${hauptFarbe[0]}, ${hauptFarbe[1]}, ${hauptFarbe[2]})`);
  bgGrad.addColorStop(0.88, `rgb(${Math.floor(hauptFarbe[0] * 0.55)}, ${Math.floor(hauptFarbe[1] * 0.55)}, ${Math.floor(hauptFarbe[2] * 0.6)})`);
  bgGrad.addColorStop(1, '#18181b');

  ctx.beginPath();
  ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  for (let i = 0; i < 220; i++) {
    const winkel = (i / 220) * Math.PI * 2 + (rand() - 0.5) * 0.04;
    const innen = pupilR * (1.02 + rand() * 0.14);
    const aussen = maxR * (0.68 + rand() * 0.29);
    const farbe = rand() > 0.35 ? ringFarbe : hauptFarbe;
    const alpha = 0.14 + rand() * 0.34;

    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(winkel) * innen, cy + Math.sin(winkel) * innen);
    const midR = (innen + aussen) * 0.5;
    const schwung = winkel + (rand() - 0.5) * 0.09;
    ctx.quadraticCurveTo(
      cx + Math.cos(schwung) * midR,
      cy + Math.sin(schwung) * midR,
      cx + Math.cos(winkel) * aussen,
      cy + Math.sin(winkel) * aussen
    );
    ctx.strokeStyle = `rgba(${farbe[0]}, ${farbe[1]}, ${farbe[2]}, ${alpha})`;
    ctx.lineWidth = 0.8 + rand() * 2.1;
    ctx.stroke();
  }

  const tupferAnzahl = 10 + Math.floor(rand() * 14);
  for (let t = 0; t < tupferAnzahl; t++) {
    const wnk = rand() * Math.PI * 2;
    const rad = pupilR * 1.25 + rand() * (maxR * 0.58);
    const rGr = 2 + rand() * 4.5;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(wnk) * rad, cy + Math.sin(wnk) * rad, rGr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${ringFarbe[0]}, ${ringFarbe[1]}, ${ringFarbe[2]}, ${0.45 + rand() * 0.4})`;
    ctx.fill();
  }

  const pupGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, pupilR);
  pupGrad.addColorStop(0, '#020617');
  pupGrad.addColorStop(0.85, '#09090b');
  pupGrad.addColorStop(1, 'rgba(24,24,27,0.9)');
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
  ctx.fillStyle = pupGrad;
  ctx.fill();
}

export default function AugenLiedApp({ sdk }: { sdk: any }) {
  const [modus, setModus] = useState<'lied' | 'kompass'>('lied');
  const [presetId, setPresetId] = useState<string>(() => sdk.data.lade('presetId', 'romana'));
  const [eigenerName, setEigenerName] = useState<string>(() => sdk.data.lade('eigenerName', ''));
  const [spielt, setSpielt] = useState(false);
  const [aktuelleNote, setAktuelleNote] = useState<string>('Bereit zum Abspielen');
  const [rilleInfo, setRilleInfo] = useState<string>('Rille 1 / 4 · 0°');

  // Kamera für Iris-Foto & echten Pupillen-Tracker
  const [kameraAktiv, setKameraAktiv] = useState(false);
  const [kameraMeldung, setKameraMeldung] = useState('');
  const [hatKameraFoto, setHatKameraFoto] = useState(false);

  // Ein-Augen-Pupillen-Tracker & Ruf-Steuerung
  const [augeSeite, setAugeSeite] = useState<'links' | 'rechts' | 'zeiger'>('links');
  const [fokusRichtung, setFokusRichtung] = useState<BlickRichtung | null>(null);
  const [fokusFortschritt, setFortschritt] = useState(0);
  const [letzterRuf, setLetzterRuf] = useState<string>('');
  const [pupilleDelta, setPupilleDelta] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const irisSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const plattenspielerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const eyeTrackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const winkelRef = useRef<number>(0);
  const letzterTonStepRef = useRef<number>(-1);
  const halteStartRef = useRef<{ dir: BlickRichtung; start: number } | null>(null);
  const kalibrierMitteRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const geglaettetRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const letzterRohPunktRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const sperreBisRef = useRef<number>(0);

  const aktivesPreset = IRIS_PRESETS.find((p) => p.id === presetId) || IRIS_PRESETS[0];

  const stoppeKamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setKameraAktiv(false);
  }, []);

  useEffect(() => {
    return () => {
      stoppeKamera();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stoppeKamera]);

  const spieleBestaetigungsGlocke = useCallback(() => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      [587.33, 880].forEach((hz, i) => {
        const t = ctx.currentTime + i * 0.12;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    } catch {
      // ignorieren
    }
  }, []);

  const loeseRufAus = useCallback(
    (spruch: string) => {
      sperreBisRef.current = performance.now() + 2600;
      setLetzterRuf(spruch);
      spieleBestaetigungsGlocke();
      sdk.ai.liesVor(spruch);
    },
    [sdk.ai, spieleBestaetigungsGlocke]
  );

  const starteKamera = async () => {
    setKameraMeldung('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      setKameraAktiv(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setKameraMeldung('Keine Kamera erkannt – Maus-/Taster-Steuerung und Iris-Generator bleiben voll aktiv!');
    }
  };

  // ECHTER EIN-AUGEN-PUPILLEN-TRACKER (Dark-Region Centroid im linken/rechten Augenfenster)
  useEffect(() => {
    if (modus !== 'kompass' || !kameraAktiv || augeSeite === 'zeiger') return;

    const timer = window.setInterval(() => {
      const vid = videoRef.current;
      const cvs = eyeTrackCanvasRef.current;
      if (!vid || !cvs || vid.videoWidth < 40) return;
      const ctx = cvs.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const vw = vid.videoWidth;
      const vh = vid.videoHeight;
      // Wählt gezielt nur das EINE bewegliche Auge im Kamerabild (gespiegelt für natürliche Blickrichtung!)
      const cropW = vw * 0.28;
      const cropH = vh * 0.22;
      const cropX = augeSeite === 'links' ? vw * 0.52 : vw * 0.20;
      const cropY = vh * 0.28;

      const tw = cvs.width;
      const th = cvs.height;
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(vid, cropX, cropY, cropW, cropH, -tw, 0, tw, th);
      ctx.restore();

      const img = ctx.getImageData(0, 0, tw, th).data;
      // Finde dunkelsten Helligkeitswert (Pupillenkern) im inneren Messfenster
      let minLum = 255;
      for (let y = Math.floor(th * 0.15); y < Math.floor(th * 0.85); y += 2) {
        for (let x = Math.floor(tw * 0.12); x < Math.floor(tw * 0.88); x += 2) {
          const i = (y * tw + x) * 4;
          const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
          if (lum < minLum) minLum = lum;
        }
      }

      // Gewichteter Schwerpunkt aller dunklen Pupillen-Pixel (Schwelle = minLum + 22)
      const schwelle = minLum + 22;
      let sumX = 0;
      let sumY = 0;
      let sumW = 0;
      for (let y = Math.floor(th * 0.12); y < Math.floor(th * 0.88); y++) {
        for (let x = Math.floor(tw * 0.1); x < Math.floor(tw * 0.9); x++) {
          const i = (y * tw + x) * 4;
          const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
          if (lum <= schwelle) {
            const gewicht = (schwelle - lum + 1) * (schwelle - lum + 1);
            sumX += x * gewicht;
            sumY += y * gewicht;
            sumW += gewicht;
          }
        }
      }

      if (sumW > 0) {
        const rx = sumX / sumW / tw;
        const ry = sumY / sumW / th;
        letzterRohPunktRef.current = { x: rx, y: ry };
        geglaettetRef.current = {
          x: geglaettetRef.current.x * 0.65 + rx * 0.35,
          y: geglaettetRef.current.y * 0.65 + ry * 0.35,
        };
      }

      const gx = geglaettetRef.current.x;
      const gy = geglaettetRef.current.y;
      const dx = (gx - kalibrierMitteRef.current.x) * 4.2;
      const dy = (gy - kalibrierMitteRef.current.y) * 4.8;
      setPupilleDelta({ dx: Math.max(-1, Math.min(1, dx)), dy: Math.max(-1, Math.min(1, dy)) });

      // Zeichne Live-Fadenkreuz auf die erkannte Pupille!
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx * tw, gy * th, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(kalibrierMitteRef.current.x * tw, kalibrierMitteRef.current.y * th, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();

      // Richtungs-Auswertung mit Verweil-Schutz
      if (performance.now() < sperreBisRef.current) return;
      let erkannt: BlickRichtung | null = null;
      if (Math.abs(dx) > 0.32 || Math.abs(dy) > 0.30) {
        if (Math.abs(dx) > Math.abs(dy)) {
          erkannt = dx < 0 ? 'links' : 'rechts';
        } else {
          erkannt = dy < 0 ? 'oben' : 'unten';
        }
      }

      if (!erkannt) {
        halteStartRef.current = null;
        setFokusRichtung(null);
        setFortschritt(0);
      } else if (!halteStartRef.current || halteStartRef.current.dir !== erkannt) {
        halteStartRef.current = { dir: erkannt, start: performance.now() };
        setFokusRichtung(erkannt);
        setFortschritt(0.05);
      } else {
        const p = Math.min(1, (performance.now() - halteStartRef.current.start) / 1150);
        setFortschritt(p);
        if (p >= 1) {
          const treffer = EIN_AUGEN_RUFE.find((r) => r.dir === erkannt);
          halteStartRef.current = null;
          setFokusRichtung(null);
          setFortschritt(0);
          if (treffer) loeseRufAus(treffer.spruch);
        }
      }
    }, 55);

    return () => window.clearInterval(timer);
  }, [augeSeite, kameraAktiv, loeseRufAus, modus]);

  const kalibriereMitte = () => {
    kalibrierMitteRef.current = { ...letzterRohPunktRef.current };
    setKameraMeldung('✓ Geradeaus-Mittelpunkt für dein Auge gespeichert!');
  };

  const baueIrisQuelleNeu = useCallback(() => {
    if (hatKameraFoto) return;
    if (!irisSourceCanvasRef.current) {
      irisSourceCanvasRef.current = document.createElement('canvas');
      irisSourceCanvasRef.current.width = 280;
      irisSourceCanvasRef.current.height = 280;
    }
    const seed = eigenerName.trim()
      ? `${eigenerName.trim()}--${aktivesPreset.id}`
      : aktivesPreset.seedText;
    let haupt = aktivesPreset.hauptFarbe;
    if (eigenerName.trim().length > 0) {
      const h = hashString(eigenerName.trim());
      haupt = [60 + (h % 115), 95 + ((h >> 8) % 95), 75 + ((h >> 16) % 115)];
    }
    zeichneProzeduraleIris(irisSourceCanvasRef.current, seed, haupt, aktivesPreset.ringFarbe);
  }, [aktivesPreset, eigenerName, hatKameraFoto]);

  const legeKameraAugeAufPlattenteller = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth < 20) return;
    if (!irisSourceCanvasRef.current) {
      irisSourceCanvasRef.current = document.createElement('canvas');
      irisSourceCanvasRef.current.width = 280;
      irisSourceCanvasRef.current.height = 280;
    }
    const ctx = irisSourceCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const size = Math.min(vid.videoWidth, vid.videoHeight) * 0.45;
    const sx = (vid.videoWidth - size) / 2;
    const sy = (vid.videoHeight - size) / 2;
    ctx.clearRect(0, 0, 280, 280);
    ctx.save();
    ctx.beginPath();
    ctx.arc(140, 140, 126, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(vid, sx, sy, size, size, 14, 14, 252, 252);
    ctx.restore();
    setHatKameraFoto(true);
    stoppeKamera();
  };

  const spieleSpieluhrTon = useCallback((hz: number, waerme: number, mitGrundton: boolean) => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const oberton = ctx.createOscillator();
      const gain = ctx.createGain();
      const oberGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now);
      oberton.type = 'triangle';
      oberton.frequency.setValueAtTime(hz * 2, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);

      oberGain.gain.setValueAtTime(0.001, now);
      oberGain.gain.exponentialRampToValueAtTime(0.015 + waerme * 0.03, now + 0.015);
      oberGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc.connect(gain);
      oberton.connect(oberGain);
      gain.connect(ctx.destination);
      oberGain.connect(ctx.destination);

      osc.start(now);
      oberton.start(now);
      osc.stop(now + 0.78);
      oberton.stop(now + 0.38);

      if (mitGrundton) {
        const bass = ctx.createOscillator();
        const bGain = ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(146.83, now);
        bGain.gain.setValueAtTime(0.001, now);
        bGain.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
        bass.connect(bGain);
        bGain.connect(ctx.destination);
        bass.start(now);
        bass.stop(now + 1.55);
      }
    } catch {
      // Audio-Schutz
    }
  }, []);

  const zeichnePlattenspielerFrame = useCallback(() => {
    const ziel = plattenspielerCanvasRef.current;
    const quelle = irisSourceCanvasRef.current;
    if (!ziel || !quelle) return;
    const ctx = ziel.getContext('2d');
    const qCtx = quelle.getContext('2d');
    if (!ctx || !qCtx) return;

    ctx.clearRect(0, 0, 280, 280);
    ctx.drawImage(quelle, 0, 0);

    const cx = 140;
    const cy = 140;
    const maxR = 126;
    const pupilR = maxR * 0.3;

    for (let r = 1; r <= 4; r++) {
      const rad = pupilR + ((maxR - pupilR) * r) / 4.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const gesamtGrad = winkelRef.current % 1440;
    const rillenFortschritt = gesamtGrad / 1440;
    const aktuellerRad = pupilR + 6 + rillenFortschritt * (maxR - pupilR - 12);
    const radWinkel = (gesamtGrad * Math.PI) / 180 - Math.PI / 2;
    const nx = cx + Math.cos(radWinkel) * aktuellerRad;
    const ny = cy + Math.sin(radWinkel) * aktuellerRad;

    ctx.beginPath();
    ctx.moveTo(266, 22);
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(nx, ny, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fde68a';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (spielt) {
      const stepIndex = Math.floor(gesamtGrad / 15);
      if (stepIndex !== letzterTonStepRef.current) {
        letzterTonStepRef.current = stepIndex;
        const px = qCtx.getImageData(Math.round(nx), Math.round(ny), 1, 1).data;
        const lum = (0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]) / 255;
        const waerme = px[0] / Math.max(1, px[0] + px[2]);
        const tonIdx = Math.min(
          SPIELUHR_TONLEITER.length - 1,
          Math.max(0, Math.floor(lum * SPIELUHR_TONLEITER.length * 1.15))
        );
        const ton = SPIELUHR_TONLEITER[tonIdx];
        spieleSpieluhrTon(ton.hz, waerme, stepIndex % 12 === 0);
        setAktuelleNote(`♪ ${ton.name} (${Math.round(ton.hz)} Hz) · Faser-Licht ${Math.round(lum * 100)}%`);
        setRilleInfo(`Rille ${Math.floor(gesamtGrad / 360) + 1} / 4 · ${Math.round(gesamtGrad % 360)}°`);
      }
    }
  }, [spieleSpieluhrTon, spielt]);

  useEffect(() => {
    baueIrisQuelleNeu();
    zeichnePlattenspielerFrame();
  }, [baueIrisQuelleNeu, zeichnePlattenspielerFrame]);

  useEffect(() => {
    if (!spielt || modus !== 'lied') return;
    const id = window.setInterval(() => {
      winkelRef.current = (winkelRef.current + 1.8) % 1440;
      zeichnePlattenspielerFrame();
    }, 35);
    return () => window.clearInterval(id);
  }, [modus, spielt, zeichnePlattenspielerFrame]);

  const starteZeigerBlick = (dir: BlickRichtung, spruch: string) => {
    setFokusRichtung(dir);
    halteStartRef.current = { dir, start: performance.now() };
    const id = window.setInterval(() => {
      if (!halteStartRef.current || halteStartRef.current.dir !== dir) {
        window.clearInterval(id);
        return;
      }
      const p = Math.min(1, (performance.now() - halteStartRef.current.start) / 1000);
      setFortschritt(p);
      if (p >= 1) {
        window.clearInterval(id);
        halteStartRef.current = null;
        setFortschritt(0);
        loeseRufAus(spruch);
      }
    }, 40);
  };

  const beendeZeigerBlick = () => {
    halteStartRef.current = null;
    setFokusRichtung(null);
    setFortschritt(0);
  };

  return (
    <div
      data-mx-tint="studio"
      style={{ backgroundColor: '#09090b', color: '#fef3c7' }}
      className="h-full flex flex-col gap-3.5 p-4 overflow-y-auto select-none rounded-2xl"
    >
      {/* Verstecktes Kamera-Video für Echtzeit-Tracking */}
      <video ref={videoRef} muted playsInline className="hidden" />

      {/* Kopf & Modus-Wahl */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 pb-3">
        <div>
          <div className="font-extrabold text-base flex items-center gap-2 text-amber-300">
            <span>👁️🎶</span>
            <span>Das persönliche Augen-Lied & Ein-Augen-Tracker</span>
          </div>
          <div className="text-xs text-amber-100/80">
            Echte Iris-Klangabtastung & mathematischer Pupillen-Schwerpunkt-Sensor (100 % lokal).
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setModus('lied')}
            style={
              modus === 'lied'
                ? { backgroundColor: '#fbbf24', color: '#09090b' }
                : { backgroundColor: '#1e293b', color: '#fef3c7' }
            }
            className="rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer"
          >
            🎶 Iris-Schallplatte
          </button>
          <button
            type="button"
            onClick={() => {
              setSpielt(false);
              setModus('kompass');
            }}
            style={
              modus === 'kompass'
                ? { backgroundColor: '#34d399', color: '#09090b' }
                : { backgroundColor: '#1e293b', color: '#fef3c7' }
            }
            className="rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer"
          >
            👁️🧭 Ein-Augen-Ruf
          </button>
        </div>
      </div>

      {modus === 'lied' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center my-auto">
          <div className="flex flex-col items-center gap-3">
            <div
              style={{ backgroundColor: '#18181b' }}
              className="relative rounded-full p-2.5 border-2 border-amber-400/60 shadow-[0_0_35px_rgba(251,191,36,0.2)]"
            >
              <canvas ref={plattenspielerCanvasRef} width={280} height={280} className="rounded-full block" />
            </div>
            <div className="text-center">
              <div className="text-sm font-extrabold text-amber-300">{aktuelleNote}</div>
              <div className="text-[11px] text-amber-100/75">{rilleInfo}</div>
            </div>
            <button
              type="button"
              onClick={() => setSpielt((s) => !s)}
              style={
                spielt
                  ? { backgroundColor: '#f43f5e', color: '#ffffff' }
                  : { backgroundColor: '#fbbf24', color: '#09090b' }
              }
              className="rounded-2xl px-6 py-3 font-extrabold text-sm shadow-lg cursor-pointer"
            >
              {spielt ? '⏹️ Augen-Lied pausieren' : '▶️ Persönliches Augen-Lied abspielen'}
            </button>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                1. Klang-Iris wählen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {IRIS_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setHatKameraFoto(false);
                      setPresetId(p.id);
                      sdk.data.speichere('presetId', p.id);
                    }}
                    style={
                      !hatKameraFoto && presetId === p.id
                        ? { backgroundColor: '#451a03', borderColor: '#fbbf24', color: '#fde68a' }
                        : { backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc' }
                    }
                    className="text-left rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-amber-300 block">
                2. Oder Name für einzigartigen Augen-Fingerabdruck
              </label>
              <input
                type="text"
                value={eigenerName}
                onChange={(e) => {
                  setHatKameraFoto(false);
                  setEigenerName(e.target.value);
                  sdk.data.speichere('eigenerName', e.target.value);
                }}
                placeholder="z. B. Romana, Walter, Aro..."
                style={{ backgroundColor: '#020617', color: '#fef3c7', borderColor: '#b45309' }}
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="pt-1 space-y-2">
              {!kameraAktiv ? (
                <button
                  type="button"
                  onClick={() => void starteKamera()}
                  style={{ backgroundColor: '#1e293b', color: '#fde68a', borderColor: '#f59e0b' }}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-xs font-bold cursor-pointer"
                >
                  📷 Echtes Auge mit Kamera aufnehmen
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={legeKameraAugeAufPlattenteller}
                    style={{ backgroundColor: '#fbbf24', color: '#09090b' }}
                    className="flex-1 rounded-xl font-extrabold py-2.5 text-xs cursor-pointer"
                  >
                    📸 Jetzt auf Plattenteller legen
                  </button>
                  <button
                    type="button"
                    onClick={stoppeKamera}
                    style={{ backgroundColor: '#334155', color: '#ffffff' }}
                    className="rounded-xl px-3 py-2.5 text-xs cursor-pointer"
                  >
                    Stopp
                  </button>
                </div>
              )}
              {kameraMeldung && <div className="text-xs text-amber-300 font-semibold">{kameraMeldung}</div>}
            </div>
          </div>
        </div>
      ) : (
        /* MODUS 2: ECHTER EIN-AUGEN-PUPILLEN-KOMPASS + ZEIGER-STEUERUNG */
        <div className="flex flex-col gap-3 my-auto">
          <div
            style={{ backgroundColor: '#0f172a', borderColor: '#334155' }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 border"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'links' as const, label: '👁️ Linkes Auge' },
                { id: 'rechts' as const, label: '👁️ Rechtes Auge' },
                { id: 'zeiger' as const, label: '🖱️ Maus / Taster / Xbox' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAugeSeite(opt.id)}
                  style={
                    augeSeite === opt.id
                      ? { backgroundColor: '#34d399', color: '#022c22' }
                      : { backgroundColor: '#1e293b', color: '#f8fafc' }
                  }
                  className="rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {augeSeite !== 'zeiger' && (
              <div className="flex items-center gap-2">
                {!kameraAktiv ? (
                  <button
                    type="button"
                    onClick={() => void starteKamera()}
                    style={{ backgroundColor: '#fbbf24', color: '#09090b' }}
                    className="rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                  >
                    📷 Kamera-Sensor starten
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={kalibriereMitte}
                      style={{ backgroundColor: '#38bdf8', color: '#082f49' }}
                      className="rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                    >
                      🎯 Geradeaus kalibrieren
                    </button>
                    <button
                      type="button"
                      onClick={stoppeKamera}
                      style={{ backgroundColor: '#334155', color: '#f8fafc' }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      Aus
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Live-Pupillen-Monitor wenn Kamera aktiv */}
          {kameraAktiv && augeSeite !== 'zeiger' && (
            <div
              style={{ backgroundColor: '#020617', borderColor: '#10b981' }}
              className="flex flex-wrap items-center justify-center gap-4 rounded-2xl border p-2.5"
            >
              <canvas
                ref={eyeTrackCanvasRef}
                width={150}
                height={96}
                className="rounded-xl border border-emerald-400/50"
              />
              <div className="text-xs space-y-1 max-w-xs">
                <div className="font-extrabold text-emerald-300">
                  🟢 Pupillen-Sensor aktiv (Grüner Kreis = Pupille · Gelb = Mitte)
                </div>
                <div className="text-slate-300">
                  Schaue entspannt geradeaus, klicke <b>„🎯 Geradeaus kalibrieren“</b> und blicke dann nach oben, unten, links oder rechts!
                </div>
                <div className="font-mono text-[11px] text-amber-300">
                  Blick-Vektor: X={pupilleDelta.dx.toFixed(2)} · Y={pupilleDelta.dy.toFixed(2)}
                </div>
              </div>
            </div>
          )}

          {kameraMeldung && <div className="text-xs text-emerald-300 font-bold">{kameraMeldung}</div>}

          {/* 4 kontraststarke Richtungs-Kacheln (1 Sekunde Verweilen oder Klick spricht laut!) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {EIN_AUGEN_RUFE.map((ruf) => {
              const aktiv = fokusRichtung === ruf.dir;
              return (
                <button
                  key={ruf.dir}
                  type="button"
                  onPointerEnter={() => starteZeigerBlick(ruf.dir, ruf.spruch)}
                  onPointerLeave={beendeZeigerBlick}
                  onClick={() => loeseRufAus(ruf.spruch)}
                  style={{
                    backgroundColor: ruf.bg,
                    borderColor: aktiv ? '#ffffff' : ruf.border,
                    color: '#ffffff',
                  }}
                  className="relative overflow-hidden rounded-2xl border-2 p-4 text-left transition cursor-pointer shadow-lg"
                >
                  {aktiv && (
                    <div
                      style={{
                        width: `${Math.round(fokusFortschritt * 100)}%`,
                        backgroundColor: 'rgba(255,255,255,0.28)',
                      }}
                      className="absolute inset-y-0 left-0 pointer-events-none"
                    />
                  )}
                  <div className="relative flex items-center gap-3">
                    <span className="text-3xl">{ruf.pfeil}</span>
                    <div>
                      <div className="font-extrabold text-base text-white">{ruf.kurz}</div>
                      <div className="text-xs text-amber-100 mt-0.5">„{ruf.spruch}“</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {letzterRuf && (
            <div
              style={{ backgroundColor: '#064e3b', borderColor: '#34d399', color: '#ffffff' }}
              className="rounded-2xl border-2 p-3.5 text-center shadow-lg"
            >
              <div className="text-[11px] uppercase tracking-wider text-emerald-200 font-extrabold">
                🔊 Laut im Raum gesprochen:
              </div>
              <div className="text-base sm:text-lg font-extrabold text-white mt-0.5">
                „{letzterRuf}“
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
