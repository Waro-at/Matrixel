import { defaultOsZustandsClient } from './storage/OsZustandsClient';

export type OsKlangTyp = 'harfe' | 'klangschale' | 'klassisch' | 'natur' | 'piepser';

export interface OsWeckerEintrag {
  id: string;
  zeit: string; // "HH:MM"
  titel: string;
  aktiv: boolean;
  klang: OsKlangTyp;
  tage: number[]; // 0=So..6=Sa (leer = täglich)
  zuletztAusgeloestTag?: string;
}

export interface OsCountdownTimer {
  id: string;
  titel: string;
  zielMs: number;
  dauerSek: number;
  klang: OsKlangTyp;
}

export interface AktiverOsAlarm {
  quelle: 'wecker' | 'timer';
  id: string;
  titel: string;
  klang: OsKlangTyp;
}

const WECKER_KEY = 'os.alarms.list.v1';
const TIMER_KEY = 'os.alarms.timers.v1';

export class OsWeckerUndKlangEngine {
  private wecker: OsWeckerEintrag[] = [];
  private timer: OsCountdownTimer[] = [];
  private aktiverAlarm: AktiverOsAlarm | null = null;
  private readonly listeners = new Set<() => void>();
  private audioCtx: AudioContext | null = null;
  private klingelIntervall: number | null = null;

  public constructor() {
    if (typeof window !== 'undefined') {
      void defaultOsZustandsClient.hydriereSchluessel('user', WECKER_KEY).then(() => this.ladeAusSpeicher());
      void defaultOsZustandsClient.hydriereSchluessel('user', TIMER_KEY).then(() => this.ladeAusSpeicher());
      this.ladeAusSpeicher();
      window.setInterval(() => this.pruefeTick(), 1000);
    }
  }

  private ladeAusSpeicher(): void {
    const w = defaultOsZustandsClient.leseSynchron<OsWeckerEintrag[]>('user', WECKER_KEY);
    const t = defaultOsZustandsClient.leseSynchron<OsCountdownTimer[]>('user', TIMER_KEY);
    if (Array.isArray(w?.data)) this.wecker = w.data;
    if (Array.isArray(t?.data)) this.timer = t.data;
    this.notify();
  }

  private speichere(): void {
    defaultOsZustandsClient.schreibe('user', WECKER_KEY, this.wecker);
    defaultOsZustandsClient.schreibe('user', TIMER_KEY, this.timer);
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) { try { fn(); } catch {} }
  }

  public gibZustand() {
    return { wecker: this.wecker, timer: this.timer, aktiverAlarm: this.aktiverAlarm };
  }

  public spieleKlangProbe(klang: OsKlangTyp): void {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx) this.audioCtx = new Ctx();
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      const ton = (freq: number, start: number, dauer: number, wave: OscillatorType, vol = 0.14) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = wave;
        o.frequency.setValueAtTime(freq, now + start);
        g.gain.setValueAtTime(0.001, now + start);
        g.gain.exponentialRampToValueAtTime(vol, now + start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dauer);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + start);
        o.stop(now + start + dauer + 0.02);
      };

      if (klang === 'harfe') {
        [261.6, 329.6, 392.0, 523.2].forEach((f, i) => ton(f, i * 0.14, 1.1, 'triangle', 0.15));
      } else if (klang === 'klangschale') {
        ton(432, 0, 2.2, 'sine', 0.18);
        ton(864, 0.05, 1.6, 'sine', 0.06);
      } else if (klang === 'natur') {
        [1180, 1420, 1280, 1620].forEach((f, i) => ton(f, i * 0.11, 0.18, 'sine', 0.09));
      } else if (klang === 'piepser') {
        [0, 0.2, 0.4].forEach((s) => ton(980, s, 0.12, 'square', 0.11));
      } else {
        [0, 0.22, 0.44].forEach((s) => ton(740, s, 0.15, 'triangle', 0.16));
      }
    } catch {}
  }

  private starteDauerKlingeln(alarm: AktiverOsAlarm): void {
    this.stoppeKlingeln();
    this.aktiverAlarm = alarm;
    this.spieleKlangProbe(alarm.klang);
    this.klingelIntervall = window.setInterval(() => {
      if (this.aktiverAlarm) this.spieleKlangProbe(this.aktiverAlarm.klang);
    }, 2600);
    this.notify();
  }

  public stoppeKlingeln(): void {
    if (this.klingelIntervall !== null) {
      window.clearInterval(this.klingelIntervall);
      this.klingelIntervall = null;
    }
    this.aktiverAlarm = null;
    this.notify();
  }

  public schlummern(minuten = 5): void {
    if (!this.aktiverAlarm) return;
    const alt = this.aktiverAlarm;
    this.stoppeKlingeln();
    this.starteTimer(`😴 ${alt.titel}`, minuten * 60, alt.klang);
  }

  public fuegeWeckerHinzu(zeit: string, titel: string, klang: OsKlangTyp, tage: number[] = []): void {
    this.wecker = [
      ...this.wecker,
      { id: `w-${Date.now()}`, zeit, titel: titel.trim() || 'Wecker', aktiv: true, klang, tage },
    ];
    this.speichere();
  }

  public schalteWecker(id: string): void {
    this.wecker = this.wecker.map((w) => (w.id === id ? { ...w, aktiv: !w.aktiv } : w));
    this.speichere();
  }

  public loescheWecker(id: string): void {
    this.wecker = this.wecker.filter((w) => w.id !== id);
    this.speichere();
  }

  public starteTimer(titel: string, sekunden: number, klang: OsKlangTyp = 'klangschale'): void {
    const dauer = Math.max(5, Math.round(sekunden));
    this.timer = [
      ...this.timer,
      { id: `t-${Date.now()}`, titel: titel.trim() || 'Timer', dauerSek: dauer, zielMs: Date.now() + dauer * 1000, klang },
    ];
    this.speichere();
  }

  public loescheTimer(id: string): void {
    this.timer = this.timer.filter((t) => t.id !== id);
    this.speichere();
  }

  private pruefeTick(): void {
    const jetzt = new Date();
    const jetztMs = jetzt.getTime();

    // 1. Abgelaufene Countdown-Timer prüfen
    const faelligerTimer = this.timer.find((t) => t.zielMs <= jetztMs);
    if (faelligerTimer) {
      this.timer = this.timer.filter((t) => t.id !== faelligerTimer.id);
      this.speichere();
      this.starteDauerKlingeln({ quelle: 'timer', id: faelligerTimer.id, titel: faelligerTimer.titel, klang: faelligerTimer.klang });
      return;
    }
    if (this.timer.length > 0) this.notify();

    // 2. Uhrzeit-Wecker prüfen (sekundenscharf bei Wechsel der Minute)
    const hhmm = `${String(jetzt.getHours()).padStart(2, '0')}:${String(jetzt.getMinutes()).padStart(2, '0')}`;
    const tagSchluessel = `${jetzt.getFullYear()}-${jetzt.getMonth()}-${jetzt.getDate()}-${hhmm}`;
    const wochentag = jetzt.getDay();

    for (const w of this.wecker) {
      if (!w.aktiv || w.zeit !== hhmm || w.zuletztAusgeloestTag === tagSchluessel) continue;
      if (w.tage.length > 0 && !w.tage.includes(wochentag)) continue;
      w.zuletztAusgeloestTag = tagSchluessel;
      this.speichere();
      this.starteDauerKlingeln({ quelle: 'wecker', id: w.id, titel: `${w.zeit} · ${w.titel}`, klang: w.klang });
      break;
    }
  }
}

export const defaultOsWeckerUndKlangEngine = new OsWeckerUndKlangEngine();
