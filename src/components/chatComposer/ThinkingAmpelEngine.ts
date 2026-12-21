import type { ChatMessage, Conversation, ThinkingMode } from '../../types/chat';
import type { ComposerThinkingSelection } from './ChatComposerTypes';

export type ThinkingAmpelColor = 'green' | 'yellow' | 'red';

export interface ThinkingAmpelAdvice {
  color: ThinkingAmpelColor;
  targetSelection: ComposerThinkingSelection;
  targetMode: ThinkingMode;
  badgeLabel: string;
  levelTitle: string;
  nextReason: string;
  tokenSaveTip: string;
  alreadyOptimal: boolean;
  currentSelectionLabel: string;
}

interface RawAmpelPayload {
  level?: string;
  next?: string;
  reason?: string;
  save?: string;
  tokenTip?: string;
}

const SELECTION_LABELS: Record<ComposerThinkingSelection, string> = {
  off: 'Aus',
  auto: 'Auto',
  low: 'Niedrig',
  medium: 'Mittel',
  high: 'Hoch / Maximal',
};

export class ThinkingAmpelEngine {
  public evaluate(params: {
    conversation?: Conversation | null;
    effectiveSelection: ComposerThinkingSelection;
    attachmentCount?: number;
  }): ThinkingAmpelAdvice {
    const { conversation, effectiveSelection, attachmentCount = 0 } = params;
    const messages: ChatMessage[] = conversation?.messages ?? [];
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && !m.isError && Boolean(m.content?.trim()));

    const parsed = lastAssistant ? this.extractPayload(lastAssistant.content) : null;
    const color: ThinkingAmpelColor = parsed
      ? this.normalizeColor(parsed.level)
      : this.inferFallbackColor(lastAssistant?.content ?? '');

    const target = this.mapTarget(color);
    const alreadyOptimal = this.matchesTarget(effectiveSelection, color);

    const nextReason =
      (parsed?.next || parsed?.reason || '').trim() ||
      this.defaultNextReason(color, Boolean(lastAssistant));

    const extraWarnings: string[] = [];
    if (!alreadyOptimal && color === 'green' && (effectiveSelection === 'high' || effectiveSelection === 'medium')) {
      extraWarnings.push(
        `Denken steht aktuell auf „${SELECTION_LABELS[effectiveSelection]}“ – Umschalten auf Niedrig spart beim nächsten Senden massiv Reasoning-Tokens!`
      );
    }
    if (attachmentCount > 0) {
      extraWarnings.push(
        `${attachmentCount} Anhang im Rucksack – nur mitsenden, wenn die KI ihn wirklich neu ansehen soll.`
      );
    } else {
      const mem = conversation?.memory;
      const compressedUpTo = mem && mem.enabled !== false ? Math.max(0, mem.lastCompressedMsgIndex || 0) : 0;
      const activeUncompressedCount = compressedUpTo > 0
        ? messages.filter((m, idx) => (typeof m.msgIndex === 'number' ? m.msgIndex : idx + 1) > compressedUpTo).length
        : messages.length;
      if (activeUncompressedCount >= 80) {
        extraWarnings.push(
          `${activeUncompressedCount} unkomprimierte Live-Nachrichten aktiv – Komprimieren oder Abspalten spart Basis-Tokens.`
        );
      }
    }

    const baseSaveTip =
      (parsed?.save || parsed?.tokenTip || '').trim() ||
      this.defaultSaveTip(color);

    const tokenSaveTip = extraWarnings.length > 0
      ? `${extraWarnings[0]} · ${baseSaveTip}`
      : baseSaveTip;

    return {
      color,
      targetSelection: target.selection,
      targetMode: target.mode,
      badgeLabel: target.badge,
      levelTitle: target.title,
      nextReason,
      tokenSaveTip,
      alreadyOptimal,
      currentSelectionLabel: SELECTION_LABELS[effectiveSelection] || effectiveSelection,
    };
  }

  private extractPayload(rawContent: string): RawAmpelPayload | null {
    const matches = [...rawContent.matchAll(/<thinking_ampel>\s*(\{[^\n]*?\})\s*<\/thinking_ampel>/gi)];
    if (matches.length === 0) return null;
    const lastJson = matches[matches.length - 1]?.[1];
    if (!lastJson) return null;
    try {
      return JSON.parse(lastJson) as RawAmpelPayload;
    } catch {
      return null;
    }
  }

  private normalizeColor(raw?: string): ThinkingAmpelColor {
    const v = (raw ?? '').trim().toLowerCase();
    if (v === 'green' || v === 'low' || v === 'minimal' || v === 'gruen') return 'green';
    if (v === 'red' || v === 'high' || v === 'max' || v === 'maximal') return 'red';
    return 'yellow';
  }

  private inferFallbackColor(content: string): ThinkingAmpelColor {
    if (!content) return 'green';
    if (/HOCH\s*\/\s*MAXIMAL|ROT\s*[–-]\s*Maximal/i.test(content)) return 'red';
    if (/NIEDRIG\s*\/\s*MINIMAL|GRÜN/i.test(content)) return 'green';
    if (/```bash[\s\S]{0,600}(?:cat |grep |sed |ls )/i.test(content) && content.length < 2600) {
      return 'green';
    }
    return 'yellow';
  }

  private matchesTarget(sel: ComposerThinkingSelection, color: ThinkingAmpelColor): boolean {
    if (color === 'green') return sel === 'low' || sel === 'off';
    if (color === 'yellow') return sel === 'medium' || sel === 'auto';
    return sel === 'high';
  }

  private mapTarget(color: ThinkingAmpelColor): {
    selection: ComposerThinkingSelection;
    mode: ThinkingMode;
    badge: string;
    title: string;
  } {
    if (color === 'green') {
      return {
        selection: 'low',
        mode: 'auto',
        badge: '🟢 GRÜN · NIEDRIG',
        title: 'Empfehlung für den nächsten Zug: Niedrig / Minimal',
      };
    }
    if (color === 'red') {
      return {
        selection: 'high',
        mode: 'high',
        badge: '🔴 ROT · MAXIMAL',
        title: 'Empfehlung für den nächsten Zug: Hoch / Maximal',
      };
    }
    return {
      selection: 'medium',
      mode: 'medium',
      badge: '🟡 GELB · MITTEL',
      title: 'Empfehlung für den nächsten Zug: Mittel',
    };
  }

  private defaultNextReason(color: ThinkingAmpelColor, hasReply: boolean): string {
    if (!hasReply) return 'Für kurze Einstiegsfragen oder Befehle reicht Niedrig vollkommen aus.';
    if (color === 'green') return 'Reine Befehls-Rückmeldung oder kurze Frage – kein tiefes Grübeln nötig.';
    if (color === 'red') return 'Mehrteiliger Architektur- oder Umbau-Schritt – volle Denktiefe lohnt sich.';
    return 'Normale Entwicklungs- oder Abstimmungsrunde mit ausgewogener Denktiefe.';
  }

  private defaultSaveTip(color: ThinkingAmpelColor): string {
    if (color === 'green') return 'Spart bis zu 80 % Reasoning-Tokens gegenüber Maximal.';
    if (color === 'red') return 'Nach diesem großen Bauschritt direkt wieder auf Grün zurückschalten.';
    return 'Guter Mittelweg aus Präzision und moderatem Token-Verbrauch.';
  }
}

export const defaultThinkingAmpelEngine = new ThinkingAmpelEngine();
