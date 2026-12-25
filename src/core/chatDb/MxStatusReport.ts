import type { ChatMessage } from '../../types/chat';
import { MxMessage, type MxBaseMessageProps, type MxMessageEntryKind } from './MxMessage';

export type MxStatusReportKind =
  | 'model_switch'
  | 'moved_in'
  | 'split'
  | 'p2p'
  | 'error'
  | 'notice';

export type MxStatusPlacement = 'before' | 'after';

export interface MxStatusReportProps extends MxBaseMessageProps {
  reportKind: MxStatusReportKind;
  placement: MxStatusPlacement;
  refMessageId?: string | null;
  seqInBlock?: number;
}

export class MxStatusReport extends MxMessage {
  public reportKind: MxStatusReportKind;
  public placement: MxStatusPlacement;
  public refMessageId: string | null;
  public seqInBlock: number;

  public constructor(props: MxStatusReportProps) {
    super(props);
    this.reportKind = props.reportKind;
    this.placement = props.placement;
    this.refMessageId = props.refMessageId ?? null;
    this.seqInBlock = props.seqInBlock ?? 0;
  }

  public get entryKind(): MxMessageEntryKind {
    return 'status';
  }

  public static isSystemNotice(msg: ChatMessage): boolean {
    const rawRole = String((msg as unknown as { role?: unknown }).role ?? '');
    return (
      msg.type === 'system_notice' ||
      rawRole === 'notice' ||
      rawRole === 'system'
    );
  }

  public static classify(msg: ChatMessage): {
    reportKind: MxStatusReportKind;
    placement: MxStatusPlacement;
  } {
    const raw = msg as ChatMessage & { reportKind?: MxStatusReportKind; placement?: MxStatusPlacement };
    if (raw.reportKind && raw.placement) {
      return { reportKind: raw.reportKind, placement: raw.placement };
    }
    const txt = (msg.content ?? '').trim();
    if (/^(Wechsel auf\s|Model switch|Thinking:\s|Temp\s|Temperatur:\s|Kontext\s)/i.test(txt)) {
      return { reportKind: 'model_switch', placement: 'before' };
    }
    if (txt.startsWith('📥')) {
      return { reportKind: 'moved_in', placement: 'before' };
    }
    if (msg.id.startsWith('n-p2p-') || txt.startsWith('🟢') || txt.startsWith('🔴')) {
      return { reportKind: 'p2p', placement: 'after' };
    }
    if (txt.startsWith('✂️')) {
      return { reportKind: 'split', placement: 'after' };
    }
    if (/^(⚠️|❌|Fehler[:\s])/i.test(txt)) {
      return { reportKind: 'error', placement: 'after' };
    }
    return { reportKind: 'notice', placement: 'after' };
  }

  /**
   * Verdichtet mehrfaches Umschalten vor einer neuen Nachricht auf genau EINEN Eintrag:
   * - Neuer Modellwechsel ("Wechsel auf X") überschreibt jeden vorherigen Wechsel komplett.
   * - Reiner Parameter-Tweak ("Thinking: ...") direkt nach einem Modellwechsel aktualisiert diesen einen Eintrag.
   */
  public static coalesceModelSwitch(prev: ChatMessage | null, next: ChatMessage): ChatMessage {
    if (!prev) return next;
    const prevTxt = (prev.content ?? '').trim();
    const nextTxt = (next.content ?? '').trim();
    const nextHasModel = /^Wechsel auf\s/i.test(nextTxt);
    if (nextHasModel) {
      return next;
    }
    const prevModelMatch = prevTxt.match(/^(Wechsel auf\s+[^·]+?)(?:\s*·\s*.*)?$/i);
    if (prevModelMatch && /^Thinking:/i.test(nextTxt)) {
      return {
        ...next,
        content: `${prevModelMatch[1].trim()} · ${nextTxt}`,
      };
    }
    return next;
  }

  public static fromChatMessage(
    msg: ChatMessage,
    blockId: string,
    refMessageId: string | null,
    seqInBlock = 0
  ): MxStatusReport {
    const { reportKind, placement } = MxStatusReport.classify(msg);
    const { id, role: _r, type: _t, content, createdAt, msgIndex: _idx, ...rest } =
      msg as ChatMessage & Record<string, unknown>;
    const metaKeys = Object.keys(rest);
    return new MxStatusReport({
      id,
      blockId,
      reportKind,
      placement,
      refMessageId,
      seqInBlock,
      content: content ?? '',
      createdAtMs: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
      metaJson: metaKeys.length > 0 ? JSON.stringify(rest) : null,
    });
  }

  public toChatMessage(): ChatMessage {
    const extra = this.metaJson ? (JSON.parse(this.metaJson) as Record<string, unknown>) : {};
    return {
      ...extra,
      id: this.id,
      role: 'assistant',
      type: 'system_notice',
      content: this.content,
      createdAt: this.createdAtMs,
    } as ChatMessage;
  }
}
