import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { syncLocalEnvFromFile } from '../envAndAuth.ts';
import { KiStimmbuchWerkzeuge, type KiStimmbuchDateiStatus, type KiStimmbuchDaten } from '../../src/core/orchester/KiStimmbuchSchema.ts';

export interface LiveGeminiModellEintrag {
  id: string;
  displayName: string;
  methods: string[];
  isImage: boolean;
  isTts: boolean;
  isSpecialNonChat: boolean;
}

export class OsKiStimmbuchDateiDienst {
  private readonly werksDateiPfad: string;
  private readonly systemOrdnerPfad: string;
  private readonly nutzerDateiPfad: string;
  private cacheDaten: KiStimmbuchDaten = KiStimmbuchWerkzeuge.kloneWerksvorlage();
  private letzteMtimeMs = -1;
  private letzterParseFehler: string | null = null;
  private liveGeminiCache: { apiKeyHash: string; geladenAmMs: number; modelle: LiveGeminiModellEintrag[] } | null = null;

  public constructor() {
    const kandidaten = typeof __dirname === 'string' && __dirname
      ? [path.resolve(__dirname, '../config/ki-stimmbuch.default.json'), path.resolve(__dirname, '../../config/ki-stimmbuch.default.json')]
      : [];
    this.werksDateiPfad = kandidaten.find((p) => fs.existsSync(p)) ?? path.resolve(process.cwd(), 'config/ki-stimmbuch.default.json');
    const xdgData = process.env.XDG_DATA_HOME?.trim() || path.join(os.homedir(), '.local', 'share');
    this.systemOrdnerPfad = path.join(xdgData, 'matrixel', 'system');
    this.nutzerDateiPfad = path.join(this.systemOrdnerPfad, 'ki-stimmbuch.json');
  }

  private stelleNutzerDateiSicher(): void {
    try {
      if (!fs.existsSync(this.systemOrdnerPfad)) fs.mkdirSync(this.systemOrdnerPfad, { recursive: true, mode: 0o700 });
      if (!fs.existsSync(this.nutzerDateiPfad)) this.schreibeAtomar(KiStimmbuchWerkzeuge.kloneWerksvorlage());
    } catch {}
  }

  private schreibeAtomar(daten: KiStimmbuchDaten): void {
    if (!fs.existsSync(this.systemOrdnerPfad)) fs.mkdirSync(this.systemOrdnerPfad, { recursive: true, mode: 0o700 });
    const tmpPfad = this.nutzerDateiPfad + '.' + process.pid + '.tmp';
    const inhalt = JSON.stringify(daten, null, 2) + '\n';
    const fd = fs.openSync(tmpPfad, 'w', 0o600);
    try {
      fs.writeFileSync(fd, inhalt, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPfad, this.nutzerDateiPfad);
    try { fs.chmodSync(this.nutzerDateiPfad, 0o600); } catch {}
  }

  public gibStimmbuch(): KiStimmbuchDaten {
    this.stelleNutzerDateiSicher();
    try {
      const stat = fs.statSync(this.nutzerDateiPfad);
      if (stat.mtimeMs !== this.letzteMtimeMs) {
        const rohText = fs.readFileSync(this.nutzerDateiPfad, 'utf8');
        const geparst = JSON.parse(rohText) as unknown;
        this.cacheDaten = KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(geparst);
        this.letzteMtimeMs = stat.mtimeMs;
        this.letzterParseFehler = null;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.letzterParseFehler = 'JSON-Syntaxfehler in ki-stimmbuch.json (Airbag aktiv): ' + msg;
    }
    return this.cacheDaten;
  }

  public gibStatus(): KiStimmbuchDateiStatus {
    const daten = this.gibStimmbuch();
    let existiert = false;
    let mtime = 0;
    try {
      const st = fs.statSync(this.nutzerDateiPfad);
      existiert = st.isFile();
      mtime = st.mtimeMs;
    } catch {}
    return {
      ok: this.letzterParseFehler === null,
      nutzerDateiPfad: this.nutzerDateiPfad,
      werksDateiPfad: this.werksDateiPfad,
      dateiExistiert: existiert,
      zuletztGeaendertMs: mtime,
      parseFehler: this.letzterParseFehler,
      daten,
    };
  }

  public speichereStimmbuch(eingabe: unknown): KiStimmbuchDateiStatus {
    const zusammengeführt = KiStimmbuchWerkzeuge.zusammenfuehrenMitWerksvorlage(eingabe);
    this.schreibeAtomar(zusammengeführt);
    this.cacheDaten = zusammengeführt;
    this.letzterParseFehler = null;
    try { this.letzteMtimeMs = fs.statSync(this.nutzerDateiPfad).mtimeMs; } catch { this.letzteMtimeMs = Date.now(); }
    return this.gibStatus();
  }

  public setzeAufWerksvorlageZurueck(): KiStimmbuchDateiStatus {
    try {
      if (fs.existsSync(this.nutzerDateiPfad)) {
        fs.copyFileSync(this.nutzerDateiPfad, this.nutzerDateiPfad + '.bak');
        fs.chmodSync(this.nutzerDateiPfad + '.bak', 0o600);
      }
    } catch {}
    return this.speichereStimmbuch(KiStimmbuchWerkzeuge.kloneWerksvorlage());
  }

  public async ladeLiveGeminiInventar(erzwingeNeu = false): Promise<LiveGeminiModellEintrag[]> {
    syncLocalEnvFromFile();
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return [];
    const keyTag = apiKey.slice(0, 6) + ':' + apiKey.length;
    const jetzt = Date.now();
    if (!erzwingeNeu && this.liveGeminiCache && this.liveGeminiCache.apiKeyHash === keyTag && jetzt - this.liveGeminiCache.geladenAmMs < 15 * 60 * 1000 && this.liveGeminiCache.modelle.length > 0) {
      return this.liveGeminiCache.modelle;
    }
    const gesammelt: LiveGeminiModellEintrag[] = [];
    const gesehen = new Set<string>();
    let pageToken: string | undefined;
    try {
      for (let seite = 0; seite < 3; seite += 1) {
        const qs = new URLSearchParams({ pageSize: '100' });
        if (pageToken) qs.set('pageToken', pageToken);
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?' + qs.toString(), {
          method: 'GET', headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) break;
        const json = (await res.json()) as { models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>; nextPageToken?: string };
        for (const m of json.models || []) {
          const id = typeof m.name === 'string' ? m.name.replace(/^models\//i, '').trim() : '';
          if (!id || gesehen.has(id)) continue;
          const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (!methods.includes('generateContent') && !methods.includes('predict')) continue;
          gesehen.add(id);
          const low = id.toLowerCase();
          const disp = String(m.displayName || id);
          const isTts = low.includes('tts');
          const isImage = !isTts && (low.includes('imagen') || low.includes('-image') || low.includes('image-generation') || low.includes('nano-banana') || /nano banana/i.test(disp));
          const isSpecialNonChat = isTts || isImage || low.includes('embedding') || low.includes('aqa') || low.includes('lyria') || low.includes('robotics') || low.includes('computer-use') || low.includes('antigravity') || low.includes('deep-research') || low.includes('transcribe');
          gesammelt.push({ id, displayName: disp, methods, isImage, isTts, isSpecialNonChat });
        }
        if (!json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
    } catch {
      return this.liveGeminiCache?.modelle ?? [];
    }
    if (gesammelt.length > 0) this.liveGeminiCache = { apiKeyHash: keyTag, geladenAmMs: jetzt, modelle: gesammelt };
    return gesammelt;
  }

  public async ermittleLiveGeminiKandidaten(zweck: 'chat' | 'utility' | 'audio' | 'tts' | 'image', wunschModell?: string | null): Promise<string[]> {
    const sauberWunsch = typeof wunschModell === 'string' ? wunschModell.trim().replace(/^gemini:/i, '').replace(/^models\//i, '') : '';
    const inventar = await this.ladeLiveGeminiInventar();
    if (inventar.length === 0) {
      return sauberWunsch && sauberWunsch !== 'auto' ? [sauberWunsch] : [];
    }
    const existiertLive = (id: string) => inventar.some((m) => m.id === id);
    if (zweck === 'tts') {
      const ttsModelle = inventar.filter((m) => m.isTts && m.methods.includes('generateContent')).map((m) => m.id).sort((a, b) => (a.includes('flash') ? 0 : 1) - (b.includes('flash') ? 0 : 1) || a.localeCompare(b));
      return sauberWunsch && existiertLive(sauberWunsch) ? [sauberWunsch, ...ttsModelle.filter((id) => id !== sauberWunsch)] : ttsModelle;
    }
    if (zweck === 'image') {
      const bildModelle = inventar.filter((m) => m.isImage).map((m) => m.id).sort((a, b) => {
        const s = (x: string) => (x.includes('flash-image') && !x.includes('preview') ? 0 : x.includes('flash-image') ? 1 : x.includes('image') ? 2 : 3);
        return s(a) - s(b) || a.localeCompare(b);
      });
      return sauberWunsch && existiertLive(sauberWunsch) && inventar.find((m) => m.id === sauberWunsch)?.isImage
        ? [sauberWunsch, ...bildModelle.filter((id) => id !== sauberWunsch)]
        : bildModelle;
    }
    const chatModelle = inventar.filter((m) => !m.isSpecialNonChat && m.methods.includes('generateContent')).map((m) => m.id);
    const sortiertSchnell = [...chatModelle].sort((a, b) => {
      const rang = (x: string) => {
        const l = x.toLowerCase();
        if (l.startsWith('gemini-') && l.includes('flash-lite') && !l.includes('preview')) return 0;
        if (l.startsWith('gemini-') && l.includes('flash') && !l.includes('preview') && !l.includes('lite')) return 1;
        if (l.startsWith('gemini-') && l.includes('flash-lite')) return 2;
        if (l.startsWith('gemini-') && l.includes('flash')) return 3;
        if (l.startsWith('gemini-') && l.includes('pro') && !l.includes('preview')) return 4;
        if (l.startsWith('gemini-')) return 5;
        return 6;
      };
      return rang(a) - rang(b) || b.localeCompare(a);
    });
    if (zweck === 'audio') {
      const transkriber = inventar.filter((m) => m.id.toLowerCase().includes('transcribe') && m.methods.includes('generateContent')).map((m) => m.id);
      const basis = [...sortiertSchnell.filter((id) => id.startsWith('gemini-')), ...transkriber];
      return sauberWunsch && existiertLive(sauberWunsch) ? [sauberWunsch, ...basis.filter((id) => id !== sauberWunsch)] : basis;
    }
    if (zweck === 'utility') {
      return sauberWunsch && sauberWunsch !== 'auto' && existiertLive(sauberWunsch)
        ? [sauberWunsch, ...sortiertSchnell.filter((id) => id !== sauberWunsch)]
        : sortiertSchnell;
    }
    if (sauberWunsch && sauberWunsch !== 'auto' && existiertLive(sauberWunsch)) return [sauberWunsch];
    const wLow = sauberWunsch.toLowerCase();
    if (wLow.includes('pro') || wLow.includes('carbon') || wLow.includes('neon') || wLow.includes('argon')) {
      const proLive = chatModelle.filter((id) => id.startsWith('gemini-') && id.includes('pro')).sort((a, b) => (a.includes('preview') ? 1 : 0) - (b.includes('preview') ? 1 : 0));
      if (proLive.length > 0) return [...proLive, ...sortiertSchnell];
    }
    return sortiertSchnell;
  }
}

export const defaultOsKiStimmbuchDateiDienst = new OsKiStimmbuchDateiDienst();
