import type { ChatMessage } from '../../types/chat';
import { MxAiMessage, MxUserMessage } from './MxMessage';
import { MxStatusReport } from './MxStatusReport';

const DEFAULT_INVERSION_THRESHOLD_MS = 5 * 60 * 1000;

export interface MxMessageBlockProps {
  blockId: string;
  chatId: string;
  kompBlockId?: string | null;
  blockTimestampMs: number;
  blockSeq: number;
  topicTag?: string | null;
  userMessage?: MxUserMessage | null;
  aiMessages?: MxAiMessage[];
  statusReports?: MxStatusReport[];
  updatedAtMs?: number;
  deletedAtMs?: number | null;
}

export class MxMessageBlock {
  public readonly blockId: string;
  public chatId: string;
  public kompBlockId: string | null;
  public blockTimestampMs: number;
  public blockSeq: number;
  public topicTag: string | null;
  public userMessage: MxUserMessage | null;
  public aiMessages: MxAiMessage[];
  public statusReports: MxStatusReport[];
  public updatedAtMs: number;
  public deletedAtMs: number | null;

  public constructor(props: MxMessageBlockProps) {
    this.blockId = props.blockId;
    this.chatId = props.chatId;
    this.kompBlockId = props.kompBlockId ?? null;
    this.blockTimestampMs = props.blockTimestampMs;
    this.blockSeq = props.blockSeq;
    this.topicTag = props.topicTag ?? null;
    this.userMessage = props.userMessage ?? null;
    this.aiMessages = props.aiMessages ? [...props.aiMessages] : [];
    this.statusReports = props.statusReports ? [...props.statusReports] : [];
    this.updatedAtMs = props.updatedAtMs ?? props.blockTimestampMs;
    this.deletedAtMs = props.deletedAtMs ?? null;
  }

  public setUserMessage(msg: MxUserMessage | null, nowMs = Date.now()): void {
    if (msg) msg.blockId = this.blockId;
    this.userMessage = msg;
    this.updatedAtMs = nowMs;
  }

  public appendAiMessage(msg: MxAiMessage, nowMs = Date.now()): void {
    msg.blockId = this.blockId;
    msg.seqInBlock = this.aiMessages.length;
    this.aiMessages.push(msg);
    this.updatedAtMs = nowMs;
  }

  public appendStatusReport(report: MxStatusReport, nowMs = Date.now()): void {
    report.blockId = this.blockId;
    if (report.reportKind === 'model_switch') {
      this.statusReports = this.statusReports.filter(
        (r) => !(r.reportKind === 'model_switch' && (r.refMessageId ?? '') === (report.refMessageId ?? ''))
      );
    }
    report.seqInBlock = this.statusReports.length;
    this.statusReports.push(report);
    this.updatedAtMs = nowMs;
  }

  public stripModelSwitches(nowMs = Date.now()): void {
    const beforeLen = this.statusReports.length;
    this.statusReports = this.statusReports.filter((r) => r.reportKind !== 'model_switch');
    if (this.statusReports.length !== beforeLen) this.updatedAtMs = nowMs;
  }

  public assignKompBlock(kompBlockId: string | null, nowMs = Date.now()): void {
    this.kompBlockId = kompBlockId;
    this.updatedAtMs = nowMs;
  }

  public moveToChat(targetChatId: string, nowMs = Date.now()): void {
    if (this.chatId === targetChatId) return;
    this.chatId = targetChatId;
    this.kompBlockId = null;
    this.stripModelSwitches(nowMs);
    this.updatedAtMs = nowMs;
  }

  public hasActiveContent(): boolean {
    const hasUser = this.userMessage !== null && !this.userMessage.isDeleted();
    const hasAi = this.aiMessages.some((m) => !m.isDeleted());
    const hasStatus = this.statusReports.some((s) => !s.isDeleted());
    return hasUser || hasAi || hasStatus;
  }

  public firstRealMessageId(): string | null {
    if (this.userMessage && !this.userMessage.isDeleted()) return this.userMessage.id;
    const firstAi = this.aiMessages.find((a) => !a.isDeleted());
    return firstAi ? firstAi.id : null;
  }

  public lastRealMessageId(): string | null {
    for (let i = this.aiMessages.length - 1; i >= 0; i--) {
      if (!this.aiMessages[i].isDeleted()) return this.aiMessages[i].id;
    }
    if (this.userMessage && !this.userMessage.isDeleted()) return this.userMessage.id;
    return null;
  }

  public static groupFromFlatMessages(
    chatId: string,
    messages: ChatMessage[],
    inversionThresholdMs = DEFAULT_INVERSION_THRESHOLD_MS,
    options?: { dropModelSwitches?: boolean }
  ): MxMessageBlock[] {
    const ordered = MxMessageBlock.orderCausally(messages, inversionThresholdMs);
    const dropSwitches = Boolean(options?.dropModelSwitches);

    const blocks: MxMessageBlock[] = [];
    let currentBlock: MxMessageBlock | null = null;
    let seqCounter = 1;
    let pendingModelSwitch: ChatMessage | null = null;
    const pendingBeforeNotices: ChatMessage[] = [];

    const flushBeforeToBlock = (blk: MxMessageBlock, newMsgId: string) => {
      for (const pre of pendingBeforeNotices) {
        blk.appendStatusReport(MxStatusReport.fromChatMessage(pre, blk.blockId, newMsgId));
      }
      pendingBeforeNotices.length = 0;
      if (pendingModelSwitch && !dropSwitches) {
        blk.appendStatusReport(MxStatusReport.fromChatMessage(pendingModelSwitch, blk.blockId, newMsgId));
      }
      pendingModelSwitch = null;
    };

    for (const msg of ordered) {
      const ts = Number.isFinite(msg.createdAt) && msg.createdAt > 0 ? msg.createdAt : Date.now();

      if (MxStatusReport.isSystemNotice(msg)) {
        const { reportKind, placement } = MxStatusReport.classify(msg);
        if (reportKind === 'model_switch') {
          if (!dropSwitches) {
            pendingModelSwitch = MxStatusReport.coalesceModelSwitch(pendingModelSwitch, msg);
          }
        } else if (placement === 'before' || !currentBlock) {
          pendingBeforeNotices.push(msg);
        } else {
          const oldRefId = currentBlock.lastRealMessageId();
          currentBlock.appendStatusReport(
            MxStatusReport.fromChatMessage(msg, currentBlock.blockId, oldRefId),
            Math.max(currentBlock.updatedAtMs, ts)
          );
        }
        continue;
      }

      const rawBlockId = (msg as ChatMessage & { blockId?: string }).blockId;
      const safeBlockId =
        rawBlockId && !rawBlockId.startsWith('blk-pending-switch-') ? rawBlockId : undefined;

      if (msg.role === 'user') {
        const blockId = safeBlockId || `blk-${msg.id}`;
        const userObj = MxUserMessage.fromChatMessage(msg, blockId);
        currentBlock = new MxMessageBlock({
          blockId,
          chatId,
          blockTimestampMs: ts,
          blockSeq: seqCounter++,
          userMessage: userObj,
          aiMessages: [],
        });
        flushBeforeToBlock(currentBlock, msg.id);
        blocks.push(currentBlock);
      } else {
        if (
          currentBlock &&
          (!safeBlockId || safeBlockId === currentBlock.blockId) &&
          ts + inversionThresholdMs >= currentBlock.blockTimestampMs
        ) {
          flushBeforeToBlock(currentBlock, msg.id);
          const aiObj = MxAiMessage.fromChatMessage(
            msg,
            currentBlock.blockId,
            currentBlock.aiMessages.length
          );
          currentBlock.appendAiMessage(aiObj, Math.max(currentBlock.updatedAtMs, ts));
        } else {
          const blockId = safeBlockId || `blk-${msg.id}`;
          const aiObj = MxAiMessage.fromChatMessage(msg, blockId, 0);
          const soloBlock = new MxMessageBlock({
            blockId,
            chatId,
            blockTimestampMs: ts,
            blockSeq: seqCounter++,
            userMessage: null,
            aiMessages: [aiObj],
          });
          flushBeforeToBlock(soloBlock, msg.id);
          blocks.push(soloBlock);
          currentBlock = soloBlock;
        }
      }
    }

    if ((pendingModelSwitch && !dropSwitches) || pendingBeforeNotices.length > 0) {
      const tailTs = Number(
        pendingModelSwitch?.createdAt ?? pendingBeforeNotices[0]?.createdAt ?? Date.now()
      );
      const pendingBlock = new MxMessageBlock({
        blockId: `blk-pending-switch-${chatId}`,
        chatId,
        blockTimestampMs: tailTs,
        blockSeq: seqCounter++,
      });
      for (const pre of pendingBeforeNotices) {
        pendingBlock.appendStatusReport(MxStatusReport.fromChatMessage(pre, pendingBlock.blockId, null));
      }
      if (pendingModelSwitch && !dropSwitches) {
        pendingBlock.appendStatusReport(
          MxStatusReport.fromChatMessage(pendingModelSwitch, pendingBlock.blockId, null)
        );
      }
      blocks.push(pendingBlock);
    }

    return blocks;
  }

  public static flattenToChatMessages(
    blocks: MxMessageBlock[],
    options?: { stripModelSwitches?: boolean }
  ): ChatMessage[] {
    const out: ChatMessage[] = [];
    let displayNr = 1;
    let lastMovedBannerContent = '';

    for (const blk of blocks) {
      if (blk.deletedAtMs !== null) continue;
      const activeReports = blk.statusReports
        .filter((s) => !s.isDeleted() && !(options?.stripModelSwitches && s.reportKind === 'model_switch'))
        .sort((a, b) => a.seqInBlock - b.seqInBlock || a.createdAtMs - b.createdAtMs);

      const emittedReportIds = new Set<string>();
      const pushReport = (rep: MxStatusReport) => {
        if (emittedReportIds.has(rep.id)) return;
        emittedReportIds.add(rep.id);
        if (rep.reportKind === 'moved_in') {
          if (rep.content === lastMovedBannerContent) return;
          lastMovedBannerContent = rep.content;
        } else {
          lastMovedBannerContent = '';
        }
        const cm = rep.toChatMessage();
        (cm as ChatMessage & { blockId?: string }).blockId = blk.blockId;
        out.push(cm);
      };

      const userMsgId = blk.userMessage && !blk.userMessage.isDeleted() ? blk.userMessage.id : null;
      for (const rep of activeReports) {
        if (rep.placement === 'before' && (!rep.refMessageId || rep.refMessageId === userMsgId)) {
          pushReport(rep);
        }
      }

      if (blk.userMessage && !blk.userMessage.isDeleted()) {
        lastMovedBannerContent = '';
        const cm = blk.userMessage.toChatMessage(displayNr++);
        (cm as ChatMessage & { blockId?: string }).blockId = blk.blockId;
        out.push(cm);
        for (const rep of activeReports) {
          if (rep.placement === 'after' && rep.refMessageId === blk.userMessage.id) {
            pushReport(rep);
          }
        }
      }

      for (const ai of blk.aiMessages) {
        if (ai.isDeleted()) continue;
        for (const rep of activeReports) {
          if (rep.placement === 'before' && rep.refMessageId === ai.id) pushReport(rep);
        }
        lastMovedBannerContent = '';
        const cm = ai.toChatMessage(displayNr++);
        (cm as ChatMessage & { blockId?: string }).blockId = blk.blockId;
        out.push(cm);
        for (const rep of activeReports) {
          if (rep.placement === 'after' && rep.refMessageId === ai.id) pushReport(rep);
        }
      }

      for (const rep of activeReports) {
        pushReport(rep);
      }
    }
    return out;
  }

  private static orderCausally(
    messages: ChatMessage[],
    inversionThresholdMs: number
  ): ChatMessage[] {
    const seenIndices = new Set<number>();
    const untrustedIds = new Set<string>();

    const indexedByTime = messages
      .filter((m) => typeof m.msgIndex === 'number' && Number.isFinite(m.msgIndex) && m.msgIndex > 0)
      .slice()
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

    let activeAnchorIdx = 0;
    let queuePos = 0;
    const anchorQueue: Array<{ ts: number; idx: number }> = [];

    for (const m of indexedByTime) {
      const ts = m.createdAt || 0;
      const idx = Math.floor(m.msgIndex!);
      while (queuePos < anchorQueue.length && ts - anchorQueue[queuePos].ts > inversionThresholdMs) {
        activeAnchorIdx = Math.max(activeAnchorIdx, anchorQueue[queuePos].idx);
        queuePos += 1;
      }
      if (seenIndices.has(idx) || (activeAnchorIdx > 0 && idx <= activeAnchorIdx)) {
        untrustedIds.add(m.id);
      } else {
        seenIndices.add(idx);
        anchorQueue.push({ ts, idx });
      }
    }

    return messages.slice().sort((a, b) => {
      const aTs = a.createdAt || 0;
      const bTs = b.createdAt || 0;
      const aValid =
        !untrustedIds.has(a.id) && typeof a.msgIndex === 'number' && a.msgIndex > 0;
      const bValid =
        !untrustedIds.has(b.id) && typeof b.msgIndex === 'number' && b.msgIndex > 0;

      if (aValid && bValid && Math.abs(aTs - bTs) <= inversionThresholdMs) {
        if (a.msgIndex !== b.msgIndex) return a.msgIndex! - b.msgIndex!;
      }
      if (aTs !== bTs) return aTs - bTs;
      if (aValid && bValid && a.msgIndex !== b.msgIndex) return a.msgIndex! - b.msgIndex!;
      if (MxStatusReport.isSystemNotice(a) !== MxStatusReport.isSystemNotice(b)) {
        return MxStatusReport.isSystemNotice(a) ? -1 : 1;
      }
      if (a.role !== b.role) return a.role === 'user' ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
  }
}
