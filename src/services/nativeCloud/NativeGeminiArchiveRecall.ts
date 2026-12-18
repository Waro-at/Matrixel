// Matrixel Native Cloud — Gemini Chat-Archiv-Rückruf (recall_chat_history)
import type { NativeArchivedMessageInput } from './nativeCloudTypes';

export class NativeGeminiArchiveRecall {
  private archivedMessages: NativeArchivedMessageInput[];

  constructor(initialArchivedMessages: NativeArchivedMessageInput[]) {
    this.archivedMessages = initialArchivedMessages;
  }

  getArchivedMessages(): NativeArchivedMessageInput[] {
    return this.archivedMessages;
  }

  setArchivedMessages(next: NativeArchivedMessageInput[]): void {
    this.archivedMessages = next;
  }

  resolve(args: Record<string, unknown> | undefined) {
    const archivedMessages = this.archivedMessages;
    const rawFrom =
      typeof args?.fromMsgIndex === 'number' && Number.isFinite(args.fromMsgIndex)
        ? Math.floor(args.fromMsgIndex)
        : undefined;
    const rawTo =
      typeof args?.toMsgIndex === 'number' && Number.isFinite(args.toMsgIndex)
        ? Math.floor(args.toMsgIndex)
        : undefined;
    const rawLastCount =
      typeof args?.lastCount === 'number' && Number.isFinite(args.lastCount)
        ? Math.max(1, Math.min(80, Math.floor(args.lastCount)))
        : undefined;
    const rawFilename = typeof args?.filename === 'string' ? args.filename.trim() : '';
    const rawQuery = typeof args?.query === 'string' ? args.query.trim() : '';

    let selected: NativeArchivedMessageInput[] = [];
    let reasonLabel = '';

    if (rawFilename) {
      const needle = rawFilename.toLowerCase();
      const hitIndices = new Set<number>();
      archivedMessages.forEach((m, idx) => {
        const hasHit = (m.attachments ?? []).some((a) =>
          (a.name || '').toLowerCase().includes(needle)
        );
        if (hasHit) {
          hitIndices.add(idx);
          if (idx + 1 < archivedMessages.length) hitIndices.add(idx + 1);
        }
      });
      selected = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
      reasonLabel = `Datei „${rawFilename}“`;
    }

    if (selected.length === 0 && rawLastCount !== undefined) {
      selected = archivedMessages.slice(-rawLastCount);
      reasonLabel = `Letzte ${selected.length} Originalnachrichten`;
    }

    if (selected.length === 0 && rawFrom !== undefined && rawFrom > 0) {
      const lo = rawFrom;
      const hi = rawTo !== undefined && rawTo >= lo ? Math.min(rawTo, lo + 79) : lo + 19;
      selected = archivedMessages.filter(
        (m) => typeof m.msgIndex === 'number' && m.msgIndex >= lo && m.msgIndex <= hi
      );
      reasonLabel = `Msg ${lo}${hi !== lo ? `–${hi}` : ''}`;
    }

    if (selected.length === 0 && rawQuery) {
      const wantsFirst =
        /\b(erste[rnms]?|allererste[rnms]?|anfang|beginn|ursprung|zuerst|damals|früheste[rnms]?)\b/i.test(
          rawQuery
        );
      const words = Array.from(
        new Set(
          rawQuery
            .toLowerCase()
            .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3)
        )
      );
      const scored = archivedMessages
        .map((m, idx) => {
          const haystack = [
            m.content || '',
            ...(m.attachments ?? []).map((a) => a.name || ''),
          ]
            .join(' ')
            .toLowerCase();
          let score = 0;
          for (const w of words) {
            if (haystack.includes(w)) score += 1;
          }
          return { idx, msgIndex: m.msgIndex ?? 0, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) =>
          wantsFirst
            ? a.msgIndex - b.msgIndex || b.score - a.score
            : b.score - a.score || b.idx - a.idx
        )
        .slice(0, 4);

      const hitIndices = new Set<number>();
      for (const item of scored) {
        if (item.idx > 0) hitIndices.add(item.idx - 1);
        hitIndices.add(item.idx);
        if (item.idx + 1 < archivedMessages.length) hitIndices.add(item.idx + 1);
      }
      const matched = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
      selected = wantsFirst ? matched.slice(0, 20) : matched.slice(-20);
      reasonLabel = `Suche „${rawQuery.slice(0, 32)}“`;
    }

    if (selected.length === 0) {
      const availableRanges = archivedMessages
        .map((m) => m.msgIndex)
        .filter((n): n is number => typeof n === 'number');
      return {
        found: false,
        reasonLabel: 'Verlauf-Übersicht',
        transcript:
          availableRanges.length > 0
            ? `Kein direkter Treffer. Verfügbare Originalnachrichten: Msg ${Math.min(...availableRanges)}–${Math.max(...availableRanges)}.`
            : 'Keine älteren Originalnachrichten vorhanden.',
        inlineParts: [] as Array<Record<string, unknown>>,
        recalledRange: undefined,
      };
    }

    const inlineParts: Array<Record<string, unknown>> = [];
    let attachedBinaryCount = 0;
    const transcriptLines = selected.map((m) => {
      const attDesc: string[] = [];
      for (const att of m.attachments ?? []) {
        attDesc.push(`${att.name || 'Anhang'} (${att.mimeType})`);
        if (
          (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf') &&
          att.data &&
          attachedBinaryCount < 4
        ) {
          attachedBinaryCount += 1;
          inlineParts.push({
            text: `Nachgeladener Original-Anhang aus Msg ${m.msgIndex ?? '?'}: ${att.name || 'Datei'} (${att.mimeType})`,
          });
          inlineParts.push({
            inlineData: { mimeType: att.mimeType, data: att.data },
          });
        }
      }
      const speaker = m.role === 'user' ? 'Nutzer' : 'KI';
      const attHeader = attDesc.length > 0 ? ` · Anhänge: ${attDesc.join(', ')}` : '';
      return `[Msg ${m.msgIndex ?? '?'} · ${speaker}${attHeader}]:\n${m.content || '(kein Text)'}`;
    });

    const indices = selected
      .map((m) => m.msgIndex)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const fromIdx = indices.length > 0 ? Math.min(...indices) : 1;
    const toIdx = indices.length > 0 ? Math.max(...indices) : fromIdx;
    const finalReason =
      reasonLabel ||
      `Msg ${selected[0]?.msgIndex ?? '?'}–${selected[selected.length - 1]?.msgIndex ?? '?'}`;

    return {
      found: true,
      reasonLabel: finalReason,
      transcript: transcriptLines.join('\n\n'),
      inlineParts,
      recalledRange: {
        count: selected.length,
        fromMsgIndex: fromIdx,
        toMsgIndex: toIdx,
        reason: finalReason,
      },
    };
  }
}
