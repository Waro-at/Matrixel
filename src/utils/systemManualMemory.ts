import type { ChatMessage } from '../types/chat';
import {
  SYSTEM_MANUAL_CARDS,
  SYSTEM_MANUAL_TOC_BLOCK,
  type SystemManualCard,
} from '../modules/hebamme/systemManualMemory.generated';

export interface ManualAuditSection {
  title: string;
  preview: string;
  chars: number;
}

export interface ManualAugmentationInspection {
  triggered: boolean;
  triggerReason: string;
  sections: ManualAuditSection[];
  estimatedTokens: number;
  augmentationText: string;
}

export interface LiveManualUiState {
  simpleMode: boolean;
  autoSpeak: boolean;
  workbenchEnabled: boolean;
  conferenceEnabled: boolean;
}

export interface ManualAugmentationOptions {
  history?: ChatMessage[];
  liveUiState?: LiveManualUiState;
}

const MAX_SECTIONS = 2;
const MAX_TOTAL_CHARS = 3000;
const MAX_SECTION_CHARS = 1500;
const CODE_FENCE_TOKEN = '`'.repeat(3);

export const MANUAL_MODE_STORAGE_KEY = 'matrixel_manual_mode_active';
export const MANUAL_MODE_CHANGED_EVENT = 'matrixel:manual-mode-changed';

export function isManualModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(MANUAL_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setManualModeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.sessionStorage.setItem(MANUAL_MODE_STORAGE_KEY, 'true');
    } else {
      window.sessionStorage.removeItem(MANUAL_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
  window.dispatchEvent(
    new CustomEvent<{ enabled: boolean }>(MANUAL_MODE_CHANGED_EVENT, {
      detail: { enabled },
    })
  );
}

export function subscribeManualModeChange(listener: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
    listener(typeof detail?.enabled === 'boolean' ? detail.enabled : isManualModeEnabled());
  };
  window.addEventListener(MANUAL_MODE_CHANGED_EVENT, handler);
  return () => window.removeEventListener(MANUAL_MODE_CHANGED_EVENT, handler);
}

const EXPLICIT_COMMAND_RE = /(?:^|\s)(?:@handbuch|\/handbuch|\/hilfe)\b/i;

const HEBAMME_TOUR_PHRASE_RE =
  /^(?:erz[äa]hl\s+mir\s+mehr(?:\s+details\s+dazu)?|zeig\s+mir\s+ein\s+anderes\s+thema|starte\s+(?:bitte\s+)?(?:die\s+)?(?:kurze\s+)?(?:matrixel[-\s]*)?(?:vorstellungsrunde|einf[üu]hrung|rundf[üu]hrung|tour)|stell\s+mir\s+matrixel\s+vor|f[üu]hr\s+mich\s+durch\s+matrixel)\b/i;

const MANUAL_AUDIT_LINE_RE = /^\s*<manual_audit>\s*(\{[^\n]*?\})\s*<\/manual_audit>\s*/im;

export function getSystemManualBasePrompt(): string {
  return SYSTEM_MANUAL_TOC_BLOCK;
}

function isCodeOrTerminalDump(rawTrim: string): boolean {
  return (
    rawTrim.length > 650 ||
    /^(?:run\b|node\s|cat\s*<<|===\s*\d+\.|▶\s|npx\s|=== FERTIGUNGSAUFTRAG ===)/.test(rawTrim) ||
    rawTrim.includes('child_process') ||
    rawTrim.includes('/tmp/') ||
    rawTrim.includes(CODE_FENCE_TOKEN)
  );
}

function didFollowHebammeChoiceOrTour(rawTrim: string, history?: ChatMessage[]): boolean {
  if (HEBAMME_TOUR_PHRASE_RE.test(rawTrim)) {
    return true;
  }
  if (!history || history.length === 0) return false;

  let prevAssistant: ChatMessage | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    const msg = history[i];
    if (msg?.role === 'assistant' && msg.content) {
      prevAssistant = msg;
      break;
    }
  }
  if (!prevAssistant) return false;

  const prevText = prevAssistant.content;
  if (/\[willkommen-karte\]/i.test(prevText) && rawTrim.length <= 160) {
    return true;
  }

  const choiceRe = /\[wahl:([^\]]{2,90})\]/gi;
  let m: RegExpExecArray | null;
  const normalizedUser = rawTrim.toLowerCase();
  while ((m = choiceRe.exec(prevText)) !== null) {
    const choiceLabel = (m[1] || '').trim().toLowerCase();
    if (choiceLabel && normalizedUser === choiceLabel) {
      return true;
    }
  }

  return false;
}

function detectManualTrigger(
  rawTrim: string,
  history?: ChatMessage[]
): { triggered: boolean; reason: string } {
  if (!rawTrim || isCodeOrTerminalDump(rawTrim)) {
    return { triggered: false, reason: '' };
  }

  if (EXPLICIT_COMMAND_RE.test(rawTrim)) {
    const cmdMatch = rawTrim.match(/(@handbuch|\/handbuch|\/hilfe)/i);
    const cmdLabel = cmdMatch?.[1]?.toLowerCase() || '@handbuch';
    return {
      triggered: true,
      reason: `Expliziter Abruf (${cmdLabel})`,
    };
  }

  if (didFollowHebammeChoiceOrTour(rawTrim, history)) {
    return {
      triggered: true,
      reason: 'Hebammen-Führung',
    };
  }

  if (isManualModeEnabled()) {
    return {
      triggered: true,
      reason: 'Handbuch-Schalter (?) aktiv',
    };
  }

  return { triggered: false, reason: '' };
}

function selectRelevantManualCards(query: string): SystemManualCard[] {
  const q = query
    .replace(/(?:@handbuch|\/handbuch|\/hilfe)/gi, ' ')
    .toLowerCase()
    .trim();

  const qWords = q
    .replace(/[^a-zäöüß0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && w !== 'matrixel' && w !== 'handbuch' && w !== 'hilfe');

  const hasLocalIp = /\b(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.|localhost|11434)\b/i.test(q);

  const scored = SYSTEM_MANUAL_CARDS.map((card) => {
    let score = 0;
    const hay = `${card.chapter} ${card.title} ${card.keywords.join(' ')}`.toLowerCase();
    const contentLower = card.content.toLowerCase();
    for (const w of qWords) {
      if (hay.includes(w)) score += 4;
      else if (contentLower.includes(w)) score += 1;
    }
    if ((hasLocalIp || /ollama|heim-pc|heim-grafikkarte|lokale[-\s]*ki|wake-on-lan/.test(q)) && card.chapter.toLowerCase().includes('kapitel 5')) {
      score += 12;
    }
    if (/gedächtnis|perlen|cache|inspektor|diät/.test(q) && card.chapter.toLowerCase().includes('kapitel 2')) {
      score += 8;
    }
    if (/werkbank|werkstatt|projekt-schrank|zeitmaschine/.test(q) && card.chapter.toLowerCase().includes('kapitel 3')) {
      score += 8;
    }
    if (/konferenz|besuchszimmer|raum-code|flüster|mehreren geräten/.test(q) && card.chapter.toLowerCase().includes('kapitel 7')) {
      score += 8;
    }
    if (/vorlesen|stimme|hebamme|mikrofon|audio-begrüßung/.test(q) && card.chapter.toLowerCase().includes('kapitel 10')) {
      score += 8;
    }
    return { card, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SECTIONS);

  return scored.length > 0
    ? scored.map((entry) => entry.card)
    : SYSTEM_MANUAL_CARDS.slice(0, MAX_SECTIONS);
}

function trimExcerptCleanly(rawContent: string, maxChars: number): string {
  const cleaned = rawContent.trim();
  if (cleaned.length <= maxChars) return cleaned;
  const sliced = cleaned.slice(0, maxChars);
  const lastBreak = Math.max(sliced.lastIndexOf('\n'), sliced.lastIndexOf('. '));
  if (lastBreak > Math.floor(maxChars * 0.6)) {
    return `${sliced.slice(0, lastBreak + 1).trim()} …`;
  }
  return `${sliced.trim()} …`;
}

export function inspectManualAugmentation(
  userMessage: string,
  options?: ManualAugmentationOptions | string
): ManualAugmentationInspection {
  const resolvedOptions: ManualAugmentationOptions | undefined =
    typeof options === 'string' ? undefined : options;
  const rawTrim = (userMessage || '').trim();
  const trigger = detectManualTrigger(rawTrim, resolvedOptions?.history);

  if (!trigger.triggered) {
    return {
      triggered: false,
      triggerReason: '',
      sections: [],
      estimatedTokens: 0,
      augmentationText: '',
    };
  }

  const pickedCards = selectRelevantManualCards(rawTrim);
  const sections: ManualAuditSection[] = [];
  const excerptBlocks: string[] = [];
  let remainingChars = MAX_TOTAL_CHARS;

  for (const card of pickedCards) {
    if (remainingChars < 240) break;
    const budgetForCard = Math.min(MAX_SECTION_CHARS, remainingChars);
    const excerpt = trimExcerptCleanly(card.content, budgetForCard);
    remainingChars -= excerpt.length;

    const normalizedExcerpt = excerpt.replace(/\s+/g, ' ').trim();
    const cleanPreview = normalizedExcerpt.slice(0, 260);

    sections.push({
      title: card.title,
      preview: cleanPreview.length < normalizedExcerpt.length ? `${cleanPreview} …` : cleanPreview,
      chars: excerpt.length,
    });
    excerptBlocks.push(`--- ${card.title} ---\n${excerpt}`);
  }

  const ui = resolvedOptions?.liveUiState;
  const liveStatusLine = ui
    ? `[Aktueller Matrixel-Zustand beim Nutzer: Oberfläche=${
        ui.simpleMode ? 'Einfach-Ansicht (reduziert)' : 'Voll-Modus (alle Reiter sichtbar)'
      } | Vorlesen(🔊)=${ui.autoSpeak ? 'EIN' : 'AUS'} | Modul Werkbank=${
        ui.workbenchEnabled ? 'EIN' : 'AUS'
      } | Modul Konferenz=${ui.conferenceEnabled ? 'EIN' : 'AUS'}]\n`
    : '';

  const augmentationText =
    `\n\n${liveStatusLine}[Auszug aus dem Matrixel-Handbuch (${sections.length} Abschnitt${
      sections.length === 1 ? '' : 'e'
    }):]\n` + excerptBlocks.join('\n\n');

  const totalInjectedChars = SYSTEM_MANUAL_TOC_BLOCK.length + augmentationText.length;
  const estimatedTokens = Math.max(40, Math.round(totalInjectedChars / 4));

  return {
    triggered: true,
    triggerReason: trigger.reason,
    sections,
    estimatedTokens,
    augmentationText,
  };
}

export function buildManualAugmentationForMessage(
  userMessage: string,
  options?: ManualAugmentationOptions
): ManualAugmentationInspection {
  return inspectManualAugmentation(userMessage, options);
}

export function formatManualAuditTag(inspection: ManualAugmentationInspection): string {
  if (!inspection.triggered) return '';
  const payload = {
    reason: inspection.triggerReason,
    tokens: inspection.estimatedTokens,
    sections: inspection.sections.map((s) => ({
      title: s.title,
      preview: s.preview,
      chars: s.chars,
    })),
  };
  return `<manual_audit>${JSON.stringify(payload)}</manual_audit>`;
}

export function stripManualAuditTag(text: string): string {
  if (!text || !text.includes('<manual_audit>')) return text;
  return text.replace(MANUAL_AUDIT_LINE_RE, '').trimStart();
}

let manualHelpModeActive = false;
const MANUAL_HELP_EVENT = 'matrixel:manual-help-mode-changed';

export function isManualHelpActive(): boolean {
  return manualHelpModeActive;
}

export function setManualHelpActive(active: boolean): void {
  manualHelpModeActive = Boolean(active);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MANUAL_HELP_EVENT, { detail: manualHelpModeActive }));
  }
}

export function subscribeManualHelpMode(cb: (active: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => cb(Boolean((e as CustomEvent).detail));
  window.addEventListener(MANUAL_HELP_EVENT, handler);
  return () => window.removeEventListener(MANUAL_HELP_EVENT, handler);
}
