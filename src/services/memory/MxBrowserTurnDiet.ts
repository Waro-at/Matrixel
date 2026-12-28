import type { ChatMessage, MemorySummaryBlock } from '../../types/chat';

export interface PartitionedSummaryBlocks {
  fullBlocks: MemorySummaryBlock[];
  olderChapterLines: string[];
  hiddenOlderCount: number;
}

/**
 * Überträgt die 3-Ebenen-Gedächtnis-Diät aus C++ (`MxMemoryEngine.cpp`) 1:1 in den Browser:
 * 1. Festes Kurzzeit-Fenster (kein ungebremster 680.000-Zeichen-Verlauf mehr).
 * 2. Inline-Dokumenten-Diät für ältere Monster-Nachrichten (> 3.800 Zeichen -> 1.800 Zeichen).
 * 3. Top-12-Blockdeckel für `komp_blocks` + kompaktes 190-Zeichen-Kapitelverzeichnis für ältere Epochen.
 */
export class MxBrowserTurnDiet {
  public static readonly INLINE_DIET_KEEP_RECENT_MESSAGES = 4;
  public static readonly INLINE_DIET_THRESHOLD_CHARS = 3_800;
  public static readonly INLINE_DIET_TRUNCATE_CHARS = 1_800;
  public static readonly MAX_SHORT_TERM_CHARS_BUDGET = 88_000;
  public static readonly DEFAULT_MAX_FULL_SUMMARY_BLOCKS = 12;
  public static readonly OLDER_CHAPTER_PREVIEW_CHARS = 190;
  public static readonly MAX_PROACTIVE_RECALL_SNIPPET_CHARS = 12_000;

  /**
   * Begrenzt das unkomprimierte Kurzzeit-Fenster KV-Cache-schonend auf `windowSize + step`
   * und kürzt ältere Riesen-Blöcke (alte Terminal-/Code-Dumps) nur für den KI-Aufruf.
   */
  public static prepareShortTermMessages(
    uncoveredMessages: ChatMessage[],
    realMessages: ChatMessage[],
    windowSize: number,
    chunkSize: number
  ): ChatMessage[] {
    let selected = uncoveredMessages;
    const step = Math.max(4, chunkSize);
    const maxCountCeiling = Math.max(windowSize + chunkSize * 2, 24);

    // Greift IMMER (auch wenn summaryBlocks oder styleAndFacts aktiv sind), falls Komprimierung ausblieb
    if (selected.length > maxCountCeiling) {
      const rawExcess = Math.max(0, selected.length - (windowSize + step));
      let sliceStart = Math.floor(rawExcess / step) * step;
      if (sliceStart > 0 && selected[sliceStart]?.role === 'assistant') {
        sliceStart = Math.max(0, sliceStart - 1);
      }
      selected = selected.slice(sliceStart);
    }

    // Inline-Dokumenten-Diät (wie C++ MxMemoryEngine.cpp Z. 430):
    // Neueste 4 Nachrichten bleiben 100 % voll; ältere Nachrichten > 3.800 Zeichen werden auf 1.800 gekürzt.
    const dieted = MxBrowserTurnDiet.applyInlineContentDiet(selected);

    // Harte Zeichen-Obergrenze (~22.000 Tokens statt 190.000 Tokens)
    let budgeted = dieted;
    if (budgeted.length > 2) {
      let charAcc = 0;
      let cutStartIdx = budgeted.length;
      for (let i = budgeted.length - 1; i >= 0; i--) {
        const m = budgeted[i];
        const attChars = (m.attachments ?? []).reduce((s, a) => s + (a.textContent?.length ?? 0), 0);
        const msgChars = (m.content?.length ?? 0) + attChars + 120;
        if (
          charAcc + msgChars > MxBrowserTurnDiet.MAX_SHORT_TERM_CHARS_BUDGET &&
          budgeted.length - i >= 4
        ) {
          cutStartIdx = i + 1;
          break;
        }
        charAcc += msgChars;
      }
      if (cutStartIdx < budgeted.length && cutStartIdx > 0) {
        budgeted = budgeted.slice(cutStartIdx);
      }
    }

    // User-First-Alignment für Gemini API bewahren
    if (budgeted.length > 0 && budgeted[0].role === 'assistant') {
      const firstIdxInReal = realMessages.findIndex((m) => m.id === budgeted[0].id);
      if (firstIdxInReal > 0 && realMessages[firstIdxInReal - 1]?.role === 'user') {
        const leadUser = MxBrowserTurnDiet.shrinkSingleMessageIfHuge(realMessages[firstIdxInReal - 1]);
        budgeted = [leadUser, ...budgeted];
      }
    }

    return budgeted;
  }

  public static applyInlineContentDiet(
    messages: ChatMessage[],
    keepRecentCount = MxBrowserTurnDiet.INLINE_DIET_KEEP_RECENT_MESSAGES
  ): ChatMessage[] {
    if (messages.length <= keepRecentCount) return messages;
    const recentFloor = messages.length - keepRecentCount;
    return messages.map((m, idx) => {
      if (idx >= recentFloor) return m;
      return MxBrowserTurnDiet.shrinkSingleMessageIfHuge(m);
    });
  }

  public static partitionSummaryBlocks(
    sortedBlocks: MemorySummaryBlock[],
    userBlockLimit: number | 'all',
    archiveAccessAllowed: boolean
  ): PartitionedSummaryBlocks {
    if (userBlockLimit === 0 || sortedBlocks.length === 0) {
      return { fullBlocks: [], olderChapterLines: [], hiddenOlderCount: 0 };
    }
    const maxFull =
      userBlockLimit === 'all'
        ? MxBrowserTurnDiet.DEFAULT_MAX_FULL_SUMMARY_BLOCKS
        : Math.max(1, userBlockLimit);

    if (sortedBlocks.length <= maxFull) {
      return { fullBlocks: sortedBlocks, olderChapterLines: [], hiddenOlderCount: 0 };
    }

    const fullBlocks = sortedBlocks.slice(-maxFull);
    const olderBlocks = sortedBlocks.slice(0, sortedBlocks.length - maxFull);
    if (!archiveAccessAllowed) {
      return { fullBlocks, olderChapterLines: [], hiddenOlderCount: olderBlocks.length };
    }

    const olderChapterLines = olderBlocks.map((b) => {
      const oneLine = (b.text || '').replace(/\s+/g, ' ').trim();
      const preview =
        oneLine.length > MxBrowserTurnDiet.OLDER_CHAPTER_PREVIEW_CHARS
          ? `${oneLine.slice(0, MxBrowserTurnDiet.OLDER_CHAPTER_PREVIEW_CHARS)}…`
          : oneLine;
      return `• Msg ${b.fromMsgIndex}–${b.toMsgIndex}: ${preview}`;
    });
    return { fullBlocks, olderChapterLines, hiddenOlderCount: 0 };
  }

  public static clampRecalledSnippet(snippet: string): string {
    if (snippet.length <= MxBrowserTurnDiet.MAX_PROACTIVE_RECALL_SNIPPET_CHARS) return snippet;
    return `${snippet.slice(0, MxBrowserTurnDiet.MAX_PROACTIVE_RECALL_SNIPPET_CHARS)}\n… [Archiv-Auszug auf ${MxBrowserTurnDiet.MAX_PROACTIVE_RECALL_SNIPPET_CHARS} Zeichen begrenzt]`;
  }

  private static shrinkSingleMessageIfHuge(msg: ChatMessage): ChatMessage {
    const text = msg.content ?? '';
    if (text.length <= MxBrowserTurnDiet.INLINE_DIET_THRESHOLD_CHARS) return msg;
    return {
      ...msg,
      content: `${text.slice(0, MxBrowserTurnDiet.INLINE_DIET_TRUNCATE_CHARS)}\n… [📎 Älterer Dokument-/Code-Block durch Dokumenten-Diät gekürzt]`,
    };
  }
}
