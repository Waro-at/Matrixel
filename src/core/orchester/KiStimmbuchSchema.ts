import werksVorlageJson from '../../../config/ki-stimmbuch.default.json' with { type: 'json' };

export interface KiDenkRouterKonfig {
  maxNutzerZeichen: number;
  maxAntwortZeichen: number;
  maxAusgabeTokens: number;
  promptVorlage: string;
}

export interface KiGedaechtnisVerdichterKonfig {
  maxNachrichtZeichen: number;
  maxAnhangAuszugZeichen: number;
  maxProfilZeichen: number;
  temperatur: number;
  einleitungAbschnitt: string;
  einleitungKapitelFusion: string;
  regelZusammenfassungAbschnitt: string;
  regelZusammenfassungFusion: string;
  regelProfilNormal: string;
  regelProfilNachschaerfung: string;
  regelVerboten: string;
  jsonNachsatzExtern: string;
}

export interface KiAudioTranskriptionKonfig {
  stilleMarkierung: string;
  prompt: string;
}

export interface KiVorleseStimmeKonfig {
  maxZeichen: number;
  standardStimme: string;
  erlaubteStimmen: string[];
  sprechStil: string;
}

export interface KiWebRechercheKonfig {
  maxUrls: number;
  maxSuchZeichen: number;
  minDirektTextZeichen: number;
  urlZusammenfassungsPrompt: string;
  suchZusammenfassungsPrompt: string;
}

export interface KiWerkzeugAgentKonfig {
  standardMaxRunden: number;
  maxErlaubteRunden: number;
  ohneAutopilotMaxRunden: number;
  rundenStufen: number[];
  standardTerminalTimeoutSek: number;
  maxTerminalTimeoutSek: number;
  terminalTimeoutStufenSek: number[];
  syntheseSystemHinweis: string;
  notfallAbschlussText: string;
}

export interface KiStimmbuchDaten {
  version: number;
  denkRouter: KiDenkRouterKonfig;
  gedaechtnisVerdichter: KiGedaechtnisVerdichterKonfig;
  audioTranskription: KiAudioTranskriptionKonfig;
  vorleseStimme: KiVorleseStimmeKonfig;
  webRecherche: KiWebRechercheKonfig;
  werkzeugAgent: KiWerkzeugAgentKonfig;
}

export interface KiStimmbuchDateiStatus {
  ok: boolean;
  nutzerDateiPfad: string;
  werksDateiPfad: string;
  dateiExistiert: boolean;
  zuletztGeaendertMs: number;
  parseFehler: string | null;
  daten: KiStimmbuchDaten;
}

export const WERKS_KI_STIMMBUCH: KiStimmbuchDaten = werksVorlageJson as KiStimmbuchDaten;

const SPRACH_NAMEN: Record<string, string> = {
  de: 'German', en: 'English', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch',
  pl: 'Polish', pt: 'Portuguese', uk: 'Ukrainian', tr: 'Turkish', ja: 'Japanese', zh: 'Chinese',
};

function zahlImBereich(wert: unknown, fallback: number, min: number, max: number): number {
  const n = typeof wert === 'number' ? wert : Number(wert);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function textOderFallback(wert: unknown, fallback: string, minLaenge = 3): string {
  if (typeof wert !== 'string') return fallback;
  const t = wert.trim();
  return t.length >= minLaenge ? t : fallback;
}

export class KiStimmbuchWerkzeuge {
  public static kloneWerksvorlage(): KiStimmbuchDaten {
    return JSON.parse(JSON.stringify(WERKS_KI_STIMMBUCH)) as KiStimmbuchDaten;
  }

  public static zusammenfuehrenMitWerksvorlage(roh: unknown): KiStimmbuchDaten {
    const basis = this.kloneWerksvorlage();
    if (!roh || typeof roh !== 'object') return basis;
    const quelle = roh as Partial<KiStimmbuchDaten>;
    const dr = (quelle.denkRouter ?? {}) as Partial<KiDenkRouterKonfig>;
    const gv = (quelle.gedaechtnisVerdichter ?? {}) as Partial<KiGedaechtnisVerdichterKonfig>;
    const at = (quelle.audioTranskription ?? {}) as Partial<KiAudioTranskriptionKonfig>;
    const vs = (quelle.vorleseStimme ?? {}) as Partial<KiVorleseStimmeKonfig>;
    const wr = (quelle.webRecherche ?? {}) as Partial<KiWebRechercheKonfig>;
    const wa = (quelle.werkzeugAgent ?? {}) as Partial<KiWerkzeugAgentKonfig>;
    const rundenStufen = Array.isArray(wa.rundenStufen)
      ? wa.rundenStufen.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 100).map((n) => Math.round(n))
      : basis.werkzeugAgent.rundenStufen;
    const terminalTimeoutStufenSek = Array.isArray(wa.terminalTimeoutStufenSek)
      ? wa.terminalTimeoutStufenSek.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 30 && n <= 1800).map((n) => Math.round(n))
      : basis.werkzeugAgent.terminalTimeoutStufenSek;
    const erlaubteStimmen = Array.isArray(vs.erlaubteStimmen)
      ? vs.erlaubteStimmen.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
      : basis.vorleseStimme.erlaubteStimmen;

    return {
      version: 1,
      denkRouter: {
        maxNutzerZeichen: Math.round(zahlImBereich(dr.maxNutzerZeichen, basis.denkRouter.maxNutzerZeichen, 200, 20000)),
        maxAntwortZeichen: Math.round(zahlImBereich(dr.maxAntwortZeichen, basis.denkRouter.maxAntwortZeichen, 100, 12000)),
        maxAusgabeTokens: Math.round(zahlImBereich(dr.maxAusgabeTokens, basis.denkRouter.maxAusgabeTokens, 4, 64)),
        promptVorlage: textOderFallback(dr.promptVorlage, basis.denkRouter.promptVorlage, 20),
      },
      gedaechtnisVerdichter: {
        maxNachrichtZeichen: Math.round(zahlImBereich(gv.maxNachrichtZeichen, basis.gedaechtnisVerdichter.maxNachrichtZeichen, 300, 16000)),
        maxAnhangAuszugZeichen: Math.round(zahlImBereich(gv.maxAnhangAuszugZeichen, basis.gedaechtnisVerdichter.maxAnhangAuszugZeichen, 80, 4000)),
        maxProfilZeichen: Math.round(zahlImBereich(gv.maxProfilZeichen, basis.gedaechtnisVerdichter.maxProfilZeichen, 300, 12000)),
        temperatur: zahlImBereich(gv.temperatur, basis.gedaechtnisVerdichter.temperatur, 0, 1.2),
        einleitungAbschnitt: textOderFallback(gv.einleitungAbschnitt, basis.gedaechtnisVerdichter.einleitungAbschnitt, 15),
        einleitungKapitelFusion: textOderFallback(gv.einleitungKapitelFusion, basis.gedaechtnisVerdichter.einleitungKapitelFusion, 15),
        regelZusammenfassungAbschnitt: textOderFallback(gv.regelZusammenfassungAbschnitt, basis.gedaechtnisVerdichter.regelZusammenfassungAbschnitt, 15),
        regelZusammenfassungFusion: textOderFallback(gv.regelZusammenfassungFusion, basis.gedaechtnisVerdichter.regelZusammenfassungFusion, 15),
        regelProfilNormal: textOderFallback(gv.regelProfilNormal, basis.gedaechtnisVerdichter.regelProfilNormal, 15),
        regelProfilNachschaerfung: textOderFallback(gv.regelProfilNachschaerfung, basis.gedaechtnisVerdichter.regelProfilNachschaerfung, 15),
        regelVerboten: textOderFallback(gv.regelVerboten, basis.gedaechtnisVerdichter.regelVerboten, 10),
        jsonNachsatzExtern: textOderFallback(gv.jsonNachsatzExtern, basis.gedaechtnisVerdichter.jsonNachsatzExtern, 15),
      },
      audioTranskription: {
        stilleMarkierung: textOderFallback(at.stilleMarkierung, basis.audioTranskription.stilleMarkierung, 2),
        prompt: textOderFallback(at.prompt, basis.audioTranskription.prompt, 20),
      },
      vorleseStimme: {
        maxZeichen: Math.round(zahlImBereich(vs.maxZeichen, basis.vorleseStimme.maxZeichen, 200, 15000)),
        erlaubteStimmen: erlaubteStimmen.length > 0 ? erlaubteStimmen : basis.vorleseStimme.erlaubteStimmen,
        standardStimme: textOderFallback(vs.standardStimme, basis.vorleseStimme.standardStimme, 2),
        sprechStil: textOderFallback(vs.sprechStil, basis.vorleseStimme.sprechStil, 5),
      },
      webRecherche: {
        maxUrls: Math.round(zahlImBereich(wr.maxUrls, basis.webRecherche.maxUrls, 1, 10)),
        maxSuchZeichen: Math.round(zahlImBereich(wr.maxSuchZeichen, basis.webRecherche.maxSuchZeichen, 40, 600)),
        minDirektTextZeichen: Math.round(zahlImBereich(wr.minDirektTextZeichen, basis.webRecherche.minDirektTextZeichen, 40, 2000)),
        urlZusammenfassungsPrompt: textOderFallback(wr.urlZusammenfassungsPrompt, basis.webRecherche.urlZusammenfassungsPrompt, 12),
        suchZusammenfassungsPrompt: textOderFallback(wr.suchZusammenfassungsPrompt, basis.webRecherche.suchZusammenfassungsPrompt, 12),
      },
      werkzeugAgent: {
        standardMaxRunden: Math.round(zahlImBereich(wa.standardMaxRunden, basis.werkzeugAgent.standardMaxRunden, 3, 100)),
        maxErlaubteRunden: Math.round(zahlImBereich(wa.maxErlaubteRunden, basis.werkzeugAgent.maxErlaubteRunden, 5, 100)),
        ohneAutopilotMaxRunden: Math.round(zahlImBereich(wa.ohneAutopilotMaxRunden, basis.werkzeugAgent.ohneAutopilotMaxRunden, 3, 60)),
        rundenStufen: rundenStufen.length > 0 ? rundenStufen : basis.werkzeugAgent.rundenStufen,
        standardTerminalTimeoutSek: Math.round(zahlImBereich(wa.standardTerminalTimeoutSek, basis.werkzeugAgent.standardTerminalTimeoutSek, 30, 1800)),
        maxTerminalTimeoutSek: Math.round(zahlImBereich(wa.maxTerminalTimeoutSek, basis.werkzeugAgent.maxTerminalTimeoutSek, 60, 1800)),
        terminalTimeoutStufenSek: terminalTimeoutStufenSek.length > 0 ? terminalTimeoutStufenSek : basis.werkzeugAgent.terminalTimeoutStufenSek,
        syntheseSystemHinweis: textOderFallback(wa.syntheseSystemHinweis, basis.werkzeugAgent.syntheseSystemHinweis, 20),
        notfallAbschlussText: textOderFallback(wa.notfallAbschlussText, basis.werkzeugAgent.notfallAbschlussText, 15),
      },
    };
  }

  public static baueDenkRouterPrompt(buch: KiStimmbuchDaten, nutzerNachricht: string, letzteAntwort?: string): string {
    const nutzer = (nutzerNachricht || '').trim().slice(0, buch.denkRouter.maxNutzerZeichen);
    const antwort = (letzteAntwort || '').trim().slice(0, buch.denkRouter.maxAntwortZeichen);
    return [
      buch.denkRouter.promptVorlage,
      '',
      antwort ? 'Letzte KI-Antwort (Auszug): ' + antwort : '',
      'Neue Nutzer-Nachricht: ' + nutzer,
    ].filter(Boolean).join('\n');
  }

  public static baueVerdichterPrompt(buch: KiStimmbuchDaten, params: {
    firstIdx: number; lastIdx: number; currentStyle: string; formattedChunk: string;
    recalledHintsText: string; langCode: string; isMergeBlocks: boolean; isRecompress: boolean;
  }): string {
    const gv = buch.gedaechtnisVerdichter;
    const cleanLang = (params.langCode || 'de').trim().toLowerCase();
    const zielSprache = SPRACH_NAMEN[cleanLang] || cleanLang.toUpperCase();
    const sprachRegel = cleanLang === 'de'
      ? 'Schreibe sowohl summaryText als auch updatedStyleAndFacts auf Deutsch.'
      : 'CRITICAL LANGUAGE RULE: Write BOTH summaryText and updatedStyleAndFacts exclusively in ' + zielSprache + ' (' + cleanLang + ').';
    const vorlage = params.isMergeBlocks ? gv.einleitungKapitelFusion : gv.einleitungAbschnitt;
    const einleitung = vorlage.replace(/\{\{firstIdx\}\}/g, String(params.firstIdx)).replace(/\{\{lastIdx\}\}/g, String(params.lastIdx));
    return [
      einleitung,
      'Strikte Regeln:',
      '0. ' + sprachRegel,
      params.isMergeBlocks ? gv.regelZusammenfassungFusion : gv.regelZusammenfassungAbschnitt,
      params.isRecompress ? gv.regelProfilNachschaerfung : gv.regelProfilNormal,
      gv.regelVerboten,
      '',
      'Bisheriges Beziehungs- & Stil-Profil:',
      params.currentStyle || '(noch leer)',
      ...(params.recalledHintsText ? ['', 'Zuletzt aktiv aus dem Archiv abgerufene Themen (besonders hoch gewichten): ' + params.recalledHintsText] : []),
      '',
      'Zu komprimierende Original-Nachrichten:',
      params.formattedChunk,
    ].join('\n');
  }
}
