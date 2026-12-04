import type { ChatMessage } from '../../types/chat';
import { SYSTEM_MANUAL_CARDS, SYSTEM_MANUAL_TOC_BLOCK } from './systemManualMemory.generated';

export { SYSTEM_MANUAL_TOC_BLOCK };

export type HebammeDoorId =
  | 'modelle'
  | 'lokale-ki'
  | 'verhalten'
  | 'vorlesen'
  | 'audio-begruessung'
  | 'zoom'
  | 'ansicht'
  | 'daten'
  | 'tresor'
  | 'sync'
  | 'konferenz'
  | 'werkbank'
  | 'gedächtnis'
  | 'profil';

export interface HebammeOpenEventDetail {
  door: HebammeDoorId;
  ollamaUrlToApply?: string;
  bannerText?: string;
  showBackToChatButton?: boolean;
  startTour?: boolean;
}

export const HEBAMME_SPEECH_PART_1 =
  'Hi, ich bin Matrixel! Schön, dass unsere Verbindung steht. Ich bin nicht nur ein gewöhnlicher Chat, sondern dein persönlicher KI-Arbeitsplatz – und deine Begleiterin hier im Programm.';

export const HEBAMME_SPEECH_PART_2 =
  'Lehn dich gern kurz zurück: Direkt hier auf deiner goldenen Willkommens-Karte empfehle ich dir unsere kurze Vorstellungsrunde mit Stimme! Klick einfach auf den großen leuchtenden Knopf, dann zeige ich dir entspannt dein neues Zuhause. Und falls du meine Stimme irgendwann ausschalten möchtest, geht das jederzeit unten rechts am Lautsprecher-Symbol.';

export const HEBAMME_WELCOMED_KEY = 'matrixel.hebamme.welcomed.v1';

import { HEBAMME_GREETING_MARKDOWN_EN, HEBAMME_SPEECH_EN_PART_1, HEBAMME_SPEECH_EN_PART_2 } from './hebammeI18n';

export function getHebammeIntroStrings(lang?: string): { part1: string; part2: string; markdown: string } {
  if (!lang || lang === 'de') {
    return { part1: HEBAMME_SPEECH_PART_1, part2: HEBAMME_SPEECH_PART_2, markdown: HEBAMME_INITIAL_GREETING_MARKDOWN };
  }
  return { part1: HEBAMME_SPEECH_EN_PART_1, part2: HEBAMME_SPEECH_EN_PART_2, markdown: HEBAMME_GREETING_MARKDOWN_EN };
}

export const HEBAMME_INITIAL_GREETING_MARKDOWN = `Hi, ich bin **Matrixel**! Schön, dass unsere Verbindung steht.

Ich bin nicht nur ein gewöhnlicher Chat, sondern dein persönlicher KI-Arbeitsplatz – und deine Begleiterin hier im Programm.

Wenn du meine Stimme später einmal ein- oder ausschalten möchtest, geht das jederzeit mit einem Klick unten rechts am **🔊-Lautsprecher** im Eingabefeld. Und wann immer du eine Funktion suchst: Frag einfach mich im Chat!`;

const DOOR_TAG_RE = /\[t(?:ü|ue)r:([a-zäöüß-]+)\]/gi;
const WAHL_TAG_RE = /\[wahl:([^\]]{2,90})\]/gi;
const IP_TAG_RE = /\[ip:(https?:\/\/[^\]\s]{4,100})\]/gi;

export function stripHebammeTags(text: string): string {
  if (!text) return text;
  if (!/\[(?:tür|tuer|wahl|ip):/i.test(text) && !text.toLowerCase().includes('[willkommen-karte]')) return text;
  return text
    .replace(/\[willkommen-karte\]/gi, '')
    .replace(DOOR_TAG_RE, '')
    .replace(WAHL_TAG_RE, '')
    .replace(IP_TAG_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const VALID_DOORS = new Set<HebammeDoorId>([
  'modelle',
  'lokale-ki',
  'verhalten',
  'vorlesen',
  'audio-begruessung',
  'zoom',
  'ansicht',
  'daten',
  'tresor',
  'sync',
  'konferenz',
  'werkbank',
  'gedächtnis',
  'profil',
]);

export function parseHebammeActions(rawText: string): {
  doors: HebammeDoorId[];
  choices: string[];
  ollamaUrl?: string;
} {
  const doors: HebammeDoorId[] = [];
  const choices: string[] = [];
  let ollamaUrl: string | undefined;

  if (!rawText) return { doors, choices };

  DOOR_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DOOR_TAG_RE.exec(rawText)) !== null) {
    let rawId = (m[1] || '').toLowerCase().trim();
    if (rawId === 'gedaechtnis') rawId = 'gedächtnis';
    if (VALID_DOORS.has(rawId as HebammeDoorId) && !doors.includes(rawId as HebammeDoorId)) {
      doors.push(rawId as HebammeDoorId);
    }
  }

  WAHL_TAG_RE.lastIndex = 0;
  while ((m = WAHL_TAG_RE.exec(rawText)) !== null) {
    const label = (m[1] || '').trim();
    if (label && !choices.includes(label)) {
      choices.push(label);
    }
  }

  IP_TAG_RE.lastIndex = 0;
  const ipMatch = IP_TAG_RE.exec(rawText);
  if (ipMatch?.[1]) {
    try {
      const u = new URL(ipMatch[1].trim());
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        ollamaUrl = u.toString().replace(/\/$/, '');
      }
    } catch {
      // ignore invalid URL
    }
  }

  return { doors: doors.slice(0, 3), choices: choices.slice(0, 5), ollamaUrl };
}

export function triggerHebammeDoor(detail: HebammeOpenEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<HebammeOpenEventDetail>('matrixel:hebamme-open', { detail }));
}

export function triggerChoicePrompt(choiceText: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<string>('matrixel:hebamme-choice', { detail: choiceText }));
}

/**
 * Prüft blitzschnell lokal, ob der Nutzer eine Frage zu Matrixel stellt (oder eine Wahl-Pille geklickt hat),
 * und legt die 2–3 passendsten ungekürzten Original-Kapitel + den aktuellen UI-Zustand unsichtbar dazu.
 */
export function augmentMessagesWithSystemManual(
  apiMessages: ChatMessage[],
  latestUserText: string,
  liveUiState: {
    simpleMode: boolean;
    autoSpeak: boolean;
    workbenchEnabled: boolean;
    conferenceEnabled: boolean;
  }
): ChatMessage[] {
  const rawTrim = (latestUserText || '').trim();
  const q = rawTrim.toLowerCase();
  if (!q || apiMessages.length === 0) return apiMessages;
  // Reine Terminal-Skripte, Diagnose-Logs oder riesige Text-Dumps nicht mit Handbuch-Karten aufblähen:
  if (
    rawTrim.length > 650 ||
    /^(?:run\b|node\s|cat\s*<<|===\s*\d+\.|▶\s|npx\s)/.test(rawTrim) ||
    rawTrim.includes('child_process') ||
    rawTrim.includes('/tmp/')
  ) {
    return apiMessages;
  }

  const hasLocalIp = /\b(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.|localhost|11434)\b/i.test(q);
  const isMatrixelQuestion =
    hasLocalIp ||
    /matrixel|handbuch|wie funktioniert|wo finde|wie stelle|wie verbinde|wie klappt|wie baue|erzähl mir mehr|anderes thema|gedächtnis|perlenkette|perlen|inspektor|bilder-diät|über-gedächtnis|werkbank|werkstatt|projekt-schrank|zeitmaschine|konferenz|besuchszimmer|raum-code|p2p|ollama|heim-grafikkarte|heim-pc|tailscale|netbird|wake-on-lan|tresor|e2ee|app-sperre|vorlesen|stimme|audio-begrüßung|einfach-ansicht|voll-modus|schriftgröße|zoom|farbwelt|staffelei/i.test(
      q
    );

  if (!isMatrixelQuestion) return apiMessages;

  const qWords = q
    .replace(/[^a-zäöüß0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = SYSTEM_MANUAL_CARDS.map((card) => {
    let score = 0;
    const hay = (card.chapter + ' ' + card.title + ' ' + card.keywords.join(' ')).toLowerCase();
    for (const w of qWords) {
      if (hay.includes(w)) score += 3;
      else if (card.content.toLowerCase().includes(w)) score += 1;
    }
    if (hasLocalIp && card.chapter.toLowerCase().includes('kapitel 5')) score += 12;
    if (/gedächtnis|perlen|cache|inspektor|diät/.test(q) && card.chapter.toLowerCase().includes('kapitel 2')) score += 8;
    if (/werkbank|werkstatt|code|programm/.test(q) && card.chapter.toLowerCase().includes('kapitel 3')) score += 8;
    if (/konferenz|raum|mehreren geräten|familie|luna/.test(q) && card.chapter.toLowerCase().includes('kapitel 7')) score += 8;
    if (/vorlesen|stimme|hebamme|mikrofon/.test(q) && card.chapter.toLowerCase().includes('kapitel 10')) score += 8;
    return { card, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const picked = scored.length > 0 ? scored.map((s) => s.card) : SYSTEM_MANUAL_CARDS.slice(0, 2);

  const liveStatusLine = `[Aktueller Matrixel-Zustand beim Nutzer: Oberfläche=${
    liveUiState.simpleMode ? 'Einfach-Ansicht (reduziert)' : 'Voll-Modus (alle Reiter sichtbar)'
  } | Vorlesen(🔊)=${liveUiState.autoSpeak ? 'EIN' : 'AUS'} | Modul Werkbank=${
    liveUiState.workbenchEnabled ? 'EIN' : 'AUS'
  } | Modul Konferenz=${liveUiState.conferenceEnabled ? 'EIN' : 'AUS'}]`;

  const appendix =
    `\n\n${liveStatusLine}\n[Ungekürzte Original-Abschnitte aus dem Matrixel-System-Gedächtnis zu dieser Frage:]\n` +
    picked.map((c) => `--- ${c.title} ---\n${c.content.slice(0, 9500)}`).join('\n\n');

  const cloned = [...apiMessages];
  for (let i = cloned.length - 1; i >= 0; i--) {
    if (cloned[i]?.role === 'user') {
      cloned[i] = {
        ...cloned[i]!,
        content: (cloned[i]!.content || '') + appendix,
      };
      break;
    }
  }
  return cloned;
}
