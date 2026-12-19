import {
  KiHauptberufPult,
  KiStationsPult,
  type KiPultKonfiguration,
  type KiPultSpeicherAdapter,
} from './AbstraktesKiPult';
import type { KiAnforderungsProfil } from './KiAnforderungsProfil';

const PROFIL_DIRIGENT: KiAnforderungsProfil = {
  fachTyp: 'dirigent-reasoning',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: false,
  selectorCapability: 'text',
  includeEmbeddings: false,
  brauchtGrossenKontext: true,
};

const PROFIL_BIBLIOTHEKAR: KiAnforderungsProfil = {
  fachTyp: 'long-context',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  brauchtGrossenKontext: true,
  idealMaxVramAnteil: 0.72,
};

const PROFIL_EMBEDDING: KiAnforderungsProfil = {
  fachTyp: 'embedding-index',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'all',
  includeEmbeddings: true,
  idealMaxVramAnteil: 0.25,
};

const PROFIL_GEDAECHTNIS: KiAnforderungsProfil = {
  fachTyp: 'memory-curator',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  idealMaxVramAnteil: 0.65,
};

const PROFIL_ZOELLNER: KiAnforderungsProfil = {
  fachTyp: 'privacy-guard',
  zwingendLokal: true,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  idealMaxVramAnteil: 0.65,
};

const PROFIL_MALER: KiAnforderungsProfil = {
  fachTyp: 'image-gen',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: false,
  selectorCapability: 'image',
  includeEmbeddings: false,
};

const PROFIL_VISION: KiAnforderungsProfil = {
  fachTyp: 'vision',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  brauchtVision: true,
  idealMaxVramAnteil: 0.7,
};

const PROFIL_BAUMEISTER: KiAnforderungsProfil = {
  fachTyp: 'code-architect',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  idealMaxVramAnteil: 0.72,
};

const PROFIL_HAUSGEIST: KiAnforderungsProfil = {
  fachTyp: 'fast-utility',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  idealMaxVramAnteil: 0.6,
};

const PROFIL_STIMME: KiAnforderungsProfil = {
  fachTyp: 'speech-bridge',
  zwingendLokal: false,
  bevorzugtNullEuroLokal: true,
  selectorCapability: 'text',
  includeEmbeddings: false,
  idealMaxVramAnteil: 0.6,
};

export interface ErzeugterOrchesterKatalog {
  readonly hauptberufe: KiHauptberufPult[];
  readonly stationen: KiStationsPult[];
}

/**
 * Erzeugt die komplette OOP-Pult-Hierarchie (8 Hauptberufe + 28 echte Einzel-Stationen)
 * ohne einen einzigen hartcodierten Modellnamen.
 */
export function baueKiOrchesterKatalog(adapter: KiPultSpeicherAdapter): ErzeugterOrchesterKatalog {
  const hbDirigent = new KiHauptberufPult(
    {
      id: 'hb.dirigent',
      baugruppe: 'dirigent',
      icon: '🎩',
      titelKey: 'settings.orchester.hb.dirigent.title',
      beschreibungKey: 'settings.orchester.hb.dirigent.desc',
      anforderung: PROFIL_DIRIGENT,
      hebammeSpot: 'set-default-ai',
      klangprobeDe: 'Erkläre in einem prägnanten Satz, wie ein kluger Dirigent ein Orchester führt.',
      klangprobeEn: 'Explain in one concise sentence how a wise conductor leads an orchestra.',
    },
    adapter
  );

  const hbBibliothekar = new KiHauptberufPult(
    {
      id: 'hb.bibliothekar',
      baugruppe: 'bibliothekar',
      icon: '📚',
      titelKey: 'settings.orchester.hb.bibliothekar.title',
      beschreibungKey: 'settings.orchester.hb.bibliothekar.desc',
      anforderung: PROFIL_BIBLIOTHEKAR,
      klangprobeDe: 'Bilde eine klare Kapitel-Überschrift (max. 5 Wörter) für Notizen zu Obstbäumen, Kompost und Hochbeet.',
      klangprobeEn: 'Create a clear chapter heading (max 5 words) for notes on fruit trees, compost, and raised beds.',
    },
    adapter
  );

  const hbGedaechtnis = new KiHauptberufPult(
    {
      id: 'hb.gedaechtnis',
      baugruppe: 'gedaechtnis',
      icon: '🧠',
      titelKey: 'settings.orchester.hb.gedaechtnis.title',
      beschreibungKey: 'settings.orchester.hb.gedaechtnis.desc',
      anforderung: PROFIL_GEDAECHTNIS,
      hebammeSpot: 'set-beh-utility',
      klangprobeDe: 'Verdichte auf maximal 8 Wörter: Unser Termin wurde auf Freitag 14 Uhr in Raum B verlegt.',
      klangprobeEn: 'Condense into max 8 words: Our meeting moved to Friday 2 PM in Room B.',
    },
    adapter
  );

  const hbZoellner = new KiHauptberufPult(
    {
      id: 'hb.zoellner',
      baugruppe: 'zoellner',
      icon: '🛡️',
      titelKey: 'settings.orchester.hb.zoellner.title',
      beschreibungKey: 'settings.orchester.hb.zoellner.desc',
      anforderung: PROFIL_ZOELLNER,
      hebammeSpot: 'set-beh-searchguard',
      klangprobeDe: 'Enthält "IBAN AT61 1904 3002 3457 3201" vertrauliche Bankdaten? Antworte kurz mit JA und Grund.',
      klangprobeEn: 'Does "IBAN AT61 1904 3002 3457 3201" contain sensitive bank data? Reply briefly YES and why.',
    },
    adapter
  );

  const hbMaler = new KiHauptberufPult(
    {
      id: 'hb.maler',
      baugruppe: 'maler',
      icon: '🎨',
      titelKey: 'settings.orchester.hb.maler.title',
      beschreibungKey: 'settings.orchester.hb.maler.desc',
      anforderung: PROFIL_MALER,
      hebammeSpot: 'set-beh-vision',
      klangprobeDe: 'Beschreibe in 10 Wörtern ein warmes Aquarell einer Berghütte bei Sonnenaufgang.',
      klangprobeEn: 'Describe in 10 words a warm watercolor of an alpine cabin at sunrise.',
    },
    adapter
  );

  const hbBaumeister = new KiHauptberufPult(
    {
      id: 'hb.baumeister',
      baugruppe: 'baumeister',
      icon: '🛠️',
      titelKey: 'settings.orchester.hb.baumeister.title',
      beschreibungKey: 'settings.orchester.hb.baumeister.desc',
      anforderung: PROFIL_BAUMEISTER,
      klangprobeDe: 'Schreibe eine einzeilige TypeScript-Funktion: const summe = (a: number, b: number) => ...',
      klangprobeEn: 'Write a one-line TypeScript function: const sum = (a: number, b: number) => ...',
    },
    adapter
  );

  const hbHausgeist = new KiHauptberufPult(
    {
      id: 'hb.hausgeist',
      baugruppe: 'hausgeist',
      icon: '⚡',
      titelKey: 'settings.orchester.hb.hausgeist.title',
      beschreibungKey: 'settings.orchester.hb.hausgeist.desc',
      anforderung: PROFIL_HAUSGEIST,
      klangprobeDe: 'Vergib einen freundlichen 3-Wort-Titel für ein Gespräch über Familienurlaub in Südtirol.',
      klangprobeEn: 'Give a friendly 3-word title for a chat about a family holiday in South Tyrol.',
    },
    adapter
  );

  const hbStimme = new KiHauptberufPult(
    {
      id: 'hb.stimme',
      baugruppe: 'stimme',
      icon: '🗣️',
      titelKey: 'settings.orchester.hb.stimme.title',
      beschreibungKey: 'settings.orchester.hb.stimme.desc',
      anforderung: PROFIL_STIMME,
      klangprobeDe: 'Formuliere einen warmen, gut vorlesbaren Begrüßungssatz (max. 10 Wörter).',
      klangprobeEn: 'Write a warm, easy-to-read greeting sentence (max 10 words).',
    },
    adapter
  );

  const defStation = (
    hauptberuf: KiHauptberufPult,
    id: string,
    icon: string,
    anforderung?: KiAnforderungsProfil
  ): KiStationsPult => {
    const k: KiPultKonfiguration = {
      id,
      baugruppe: hauptberuf.baugruppe,
      icon,
      titelKey: 'settings.orchester.' + id + '.title',
      beschreibungKey: 'settings.orchester.' + id + '.desc',
      anforderung: anforderung || hauptberuf.anforderung,
      klangprobeDe: hauptberuf.gibKlangprobePrompt(false),
      klangprobeEn: hauptberuf.gibKlangprobePrompt(true),
    };
    return new KiStationsPult(k, hauptberuf, adapter);
  };

  const stationen: KiStationsPult[] = [
    // Dirigent & Gespräch
    defStation(hbDirigent, 'st.chat.haupt', '💬'),
    defStation(hbDirigent, 'st.chat.konferenz', '🟢'),
    defStation(hbDirigent, 'st.chat.webrecherche', '🌐'),
    defStation(hbDirigent, 'st.chat.philosoph', '🌿'),
    // Bibliothekar
    defStation(hbBibliothekar, 'st.bib.kapitel', '🗂️'),
    defStation(hbBibliothekar, 'st.bib.dokumente', '📄'),
    defStation(hbBibliothekar, 'st.bib.skizzen', '📖'),
    defStation(hbBibliothekar, 'st.bib.embedding', '🧭', PROFIL_EMBEDDING),
    // Gedächtnis
    defStation(hbGedaechtnis, 'st.mem.ebene2', '🗜️'),
    defStation(hbGedaechtnis, 'st.mem.ebene3', '🏛️'),
    defStation(hbGedaechtnis, 'st.mem.thinking', '🎚️'),
    // Datenschutz-Zöllner (100% lokal)
    defStation(hbZoellner, 'st.zoellner.cloudcheck', '🔍'),
    defStation(hbZoellner, 'st.zoellner.suche', '🕵️'),
    defStation(hbZoellner, 'st.zoellner.privat', '🔒'),
    // Bilder, Atelier & Blick
    defStation(hbMaler, 'st.atelier.maler', '🖼️', PROFIL_MALER),
    defStation(hbMaler, 'st.atelier.vision', '👁️', PROFIL_VISION),
    defStation(hbMaler, 'st.atelier.prompt', '✨', PROFIL_HAUSGEIST),
    defStation(hbMaler, 'st.skizze.kinder', '🧚', PROFIL_HAUSGEIST),
    // Baumeister & Code
    defStation(hbBaumeister, 'st.code.appschrank', '🔌'),
    defStation(hbBaumeister, 'st.code.werkbank', '🔧'),
    defStation(hbBaumeister, 'st.code.terminal', '💻'),
    defStation(hbBaumeister, 'st.code.bauteil', '🎯', PROFIL_VISION),
    defStation(hbBaumeister, 'st.skizze.technik', '📐'),
    // Flinker Hausgeist
    defStation(hbHausgeist, 'st.geist.titel', '🏷️'),
    defStation(hbHausgeist, 'st.geist.todo', '📌'),
    defStation(hbHausgeist, 'st.geist.dateien', '📁'),
    defStation(hbHausgeist, 'st.geist.browser', '📰'),
    defStation(hbHausgeist, 'st.geist.dolmetscher', '🌍'),
    // Stimme & Tigerente
    defStation(hbStimme, 'st.stimme.befehle', '🎙️'),
    defStation(hbStimme, 'st.stimme.meinestimme', '🐯'),
    defStation(hbStimme, 'st.stimme.geschichten', '📖'),
  ];

  return {
    hauptberufe: [
      hbDirigent,
      hbBibliothekar,
      hbGedaechtnis,
      hbZoellner,
      hbMaler,
      hbBaumeister,
      hbHausgeist,
      hbStimme,
    ],
    stationen,
  };
}
