// Matrixel Native Cloud — Gemini Streaming Tool-Block-Puffer (unterdrückt rohe JSON/Fence-Blöcke)
import {
  extractImageToolCallFromText,
  getCompleteJsonEndIndex,
} from './NativeToolCallParser';

export class GeminiToolBlockStreamBuffer {
  private toolBuffer = '';
  private isBufferingToolBlock = false;
  readonly syntheticImageCalls: Array<{ prompt: string; aspectRatio: string }> = [];

  constructor(
    private readonly disableImageNextRound: boolean,
    private readonly lastUserPromptText: string,
    private readonly emitAnswerText: (chunkText: string) => void
  ) {}

  flushAsText(): void {
    if (this.toolBuffer) {
      this.emitAnswerText(this.toolBuffer);
      this.toolBuffer = '';
    }
    this.isBufferingToolBlock = false;
  }

  push(incoming: string): void {
        if (!incoming) return;
        let cursor = incoming;

        while (cursor.length > 0) {
          if (!this.isBufferingToolBlock) {
            const trimmedLeading = cursor.trimStart();
            const braceIdx = cursor.indexOf('{');
            const fenceIdx = cursor.indexOf('```');
            const callIdx = cursor.search(/call\s*:\s*generate_image\s*\{/i);
            const candidates = [braceIdx, fenceIdx, callIdx].filter((i) => i >= 0);

            if (candidates.length === 0) {
              if (trimmedLeading === '`' || trimmedLeading === '``') {
                this.toolBuffer = cursor;
                this.isBufferingToolBlock = true;
                return;
              }
              this.emitAnswerText(cursor);
              return;
            }

            const startIdx = Math.min(...candidates);
            if (startIdx > 0) {
              this.emitAnswerText(cursor.slice(0, startIdx));
            }
            this.toolBuffer = cursor.slice(startIdx);
            this.isBufferingToolBlock = true;
            cursor = '';
          } else {
            this.toolBuffer += cursor;
            cursor = '';
          }

          const stripped = this.toolBuffer.trimStart();
          if (stripped.startsWith('```')) {
            const nl = stripped.indexOf('\n');
            if (nl !== -1) {
              const langTag = stripped.slice(3, nl).trim().toLowerCase();
              if (langTag && langTag !== 'json' && langTag !== 'tool' && langTag !== 'tool_code') {
                this.flushAsText();
                return;
              }
              const restAfterLang = stripped.slice(nl + 1).trimStart();
              if (
                restAfterLang.length > 0 &&
                !restAfterLang.startsWith('{') &&
                !restAfterLang.startsWith('call:')
              ) {
                this.flushAsText();
                return;
              }
              const closeFenceIdx = stripped.indexOf('```', nl + 1);
              if (closeFenceIdx !== -1) {
                const blockEnd = closeFenceIdx + 3;
                const leadingWsLen = this.toolBuffer.length - stripped.length;
                const fullBlock = this.toolBuffer.slice(leadingWsLen, leadingWsLen + blockEnd);
                const trailing = this.toolBuffer.slice(leadingWsLen + blockEnd);
                const parsedTool = !this.disableImageNextRound
                  ? extractImageToolCallFromText(fullBlock, this.lastUserPromptText)
                  : null;
                if (parsedTool) {
                  this.syntheticImageCalls.push(parsedTool);
                  this.toolBuffer = '';
                  this.isBufferingToolBlock = false;
                  cursor = trailing;
                  continue;
                }
                this.emitAnswerText(this.toolBuffer.slice(0, leadingWsLen + blockEnd));
                this.toolBuffer = '';
                this.isBufferingToolBlock = false;
                cursor = trailing;
                continue;
              }
            }
          } else if (stripped.startsWith('{') || /^call\s*:\s*generate_image\s*\{/i.test(stripped)) {
            const closeBraceIdx = getCompleteJsonEndIndex(stripped);
            if (closeBraceIdx !== -1) {
              const leadingWsLen = this.toolBuffer.length - stripped.length;
              const fullBlock = this.toolBuffer.slice(leadingWsLen, leadingWsLen + closeBraceIdx + 1);
              const trailing = this.toolBuffer.slice(leadingWsLen + closeBraceIdx + 1);
              const parsedTool = !this.disableImageNextRound
                ? extractImageToolCallFromText(fullBlock, this.lastUserPromptText)
                : null;
              if (parsedTool) {
                this.syntheticImageCalls.push(parsedTool);
                this.toolBuffer = '';
                this.isBufferingToolBlock = false;
                cursor = trailing;
                continue;
              }
              this.emitAnswerText(this.toolBuffer.slice(0, leadingWsLen + closeBraceIdx + 1));
              this.toolBuffer = '';
              this.isBufferingToolBlock = false;
              cursor = trailing;
              continue;
            }
          } else if (stripped.length > 24 && !/^`{1,3}|^c(a(l(l)?)?)?/i.test(stripped)) {
            this.flushAsText();
            return;
          }

          if (this.toolBuffer.length > 2600) {
            this.flushAsText();
            return;
          }
          break;
        }
  }

  finalize(): void {
    if (!this.toolBuffer) return;
    const trailingParsed = !this.disableImageNextRound
      ? extractImageToolCallFromText(this.toolBuffer, this.lastUserPromptText)
      : null;
    if (trailingParsed) {
      this.syntheticImageCalls.push(trailingParsed);
      this.toolBuffer = '';
      this.isBufferingToolBlock = false;
    } else {
      this.flushAsText();
    }
  }
}
