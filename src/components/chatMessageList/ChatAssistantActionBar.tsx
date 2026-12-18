import React from 'react';
import {
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  GitBranch,
  ImageDown,
  Loader2,
  PenTool,
  Quote,
  RotateCcw,
  Table2,
  Trash2,
  Volume2,
  Brain,
  Globe,
  MoreVertical,
  Printer,
  Table,
  VolumeX,
} from 'lucide-react';
import type { ChatMessage } from '../../types/chat';
import { ct, type LanguageCode, type TranslationKey } from '../../i18n/translations';
import { renderMermaidToSvg } from '../../utils/mermaidSvgRenderer';
import { formatMessageTimestamp } from './ChatMessageExportHelper';
import { estimateMessageCost, formatCostBadgeText } from '../../utils/costEstimator';
import { formatResolvedThinkingShort } from '../../services/memoryService';

const isImageModelId = (label?: string): boolean =>
  Boolean(label && /imagen|image|flux|dall-e|stable-diffusion|midjourney|banana/i.test(label));

interface ChatAssistantActionBarProps {
  msg: ChatMessage;
  isLast: boolean;
  isStreamingThis: boolean;
  isGenerating: boolean;
  simpleMode?: boolean;
  canSpeak?: boolean;
  speakingMessageId?: string | null;
  loadingSpeechMessageId?: string | null;
  copiedId: string | null;
  language: LanguageCode;
  locale: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  extractMermaidBlocksFromText: (text: string) => string[];
  extractMarkdownTablesFromText: (text: string) => string[][][];
  handleSaveMermaidSvgAsPng: (svgMarkup: string, toWhiteboard?: boolean) => Promise<void>;
  handleExportTableCsv: (table: string[][], msgId: string, tableIdx: number) => void;
  handleCopyTableTsv: (table: string[][], msgId: string) => Promise<void>;
  handleCopy: (msg: ChatMessage) => Promise<void>;
  handleExportSingleMessageMd: (msg: ChatMessage) => void;
  handleExportSingleMessagePdf: (msg: ChatMessage) => Promise<void>;
  downloadMessageMarkdown: (msg: ChatMessage) => void;
  resolveQuoteSnippetForMsg: (msg: ChatMessage, explicitSel?: string) => string | undefined;
  onToggleSpeak: (msg: ChatMessage) => void;
  onQuoteMessage: (msg: ChatMessage, selectedText?: string) => void;
  onRegenerate?: () => void;
  onEscalateThinking?: (messageId: string) => void;
  openMessageMenu: (msg: ChatMessage, x: number, y: number, mode: 'auto' | 'cursor' | 'sheet', target?: EventTarget | null) => void;
  onDeleteMessage: (messageId: string) => void;
}

export const ChatAssistantActionBar: React.FC<ChatAssistantActionBarProps> = ({
  msg,
  isLast,
  isStreamingThis,
  isGenerating,
  simpleMode,
  canSpeak,
  speakingMessageId,
  loadingSpeechMessageId,
  copiedId,
  language,
  locale,
  t,
  extractMermaidBlocksFromText,
  extractMarkdownTablesFromText,
  handleSaveMermaidSvgAsPng,
  handleExportTableCsv,
  handleCopyTableTsv,
  handleCopy,
  handleExportSingleMessageMd,
  handleExportSingleMessagePdf,
  downloadMessageMarkdown,
  resolveQuoteSnippetForMsg,
  onToggleSpeak,
  onQuoteMessage,
  onRegenerate,
  onEscalateThinking,
  openMessageMenu,
  onDeleteMessage,
}) => {
  return (
    <>
                {!isStreamingThis &&
                  !msg.isError &&
                  (msg.content || (msg.attachments && msg.attachments.length > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {(() => {
                      const mBlocks = extractMermaidBlocksFromText(msg.content || '');
                      if (mBlocks.length === 0) return null;
                      return (
                        <div className="mt-3 mb-2 space-y-3">
                          {mBlocks.map((mCode, mIdx) => {
                            const svgHtml = renderMermaidToSvg(mCode);
                            if (!svgHtml) return null;
                            return (
                              <div key={`merm-${mIdx}`} className="rounded-2xl border border-emerald-500/30 bg-slate-900/95 p-3 shadow-lg">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <span className="text-xs font-bold text-emerald-400">📊 Live-Flussdiagramm (Etappe 2C)</span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveMermaidSvgAsPng(svgHtml, false)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 text-xs font-semibold transition"
                                    >
                                      <Download className="w-3.5 h-3.5 text-emerald-300" />
                                      <span>Als PNG</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveMermaidSvgAsPng(svgHtml, true)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 px-2.5 py-1 text-xs font-semibold transition"
                                    >
                                      <PenTool className="w-3.5 h-3.5" />
                                      <span>Skizzenbrett</span>
                                    </button>
                                  </div>
                                </div>
                                <div className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: svgHtml }} />
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                        title={t('messageList.copyAnswerTitle')}
                        aria-label={t('messageList.copyAnswerTitle')}
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {copiedId === msg.id
                            ? t('messageList.copiedMessage')
                            : t('messageList.copyMessage')}
                        </span>
                      </button>

                      {msg.role === 'assistant' && !msg.isError && msg.content.trim().length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleExportSingleMessagePdf(msg)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                            title="Diese Antwort als PDF drucken / speichern (Etappe 2A)"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportSingleMessageMd(msg)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                            title="Diese Antwort als Markdown (.md) speichern (Etappe 2A)"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">MD</span>
                          </button>
                        </>
                      )}

                      {(() => {
                        const tables = extractMarkdownTablesFromText(msg.content || '');
                        if (tables.length === 0) return null;
                        return tables.map((tbl, tIdx) => (
                          <React.Fragment key={`tbl-exp-${tIdx}`}>
                            <button
                              type="button"
                              onClick={() => handleExportTableCsv(tbl, msg.id, tIdx)}
                              style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                              title="Tabelle als CSV für Excel / LibreOffice Calc speichern (Etappe 2B)"
                            >
                              <Table className="w-3.5 h-3.5" />
                              <span>{tables.length > 1 ? `CSV #${tIdx + 1}` : 'CSV / Excel'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyTableTsv(tbl, msg.id)}
                              style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                              className="min-h-[38px] inline-flex items-center gap-1 px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                              title="Tabelle für Excel/Calc in die Zwischenablage kopieren (Etappe 2B)"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Tabelle kopieren</span>
                            </button>
                          </React.Fragment>
                        ));
                      })()}

                      {canSpeak && msg.content.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => onToggleSpeak(msg)}
                          style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                          title={
                            loadingSpeechMessageId === msg.id
                              ? t('messageList.preparingSpeechTitle')
                              : speakingMessageId === msg.id
                              ? t('messageList.stopSpeakMessage')
                              : t('messageList.speakMessage')
                          }
                          aria-label={
                            loadingSpeechMessageId === msg.id
                              ? t('messageList.preparingSpeechTitle')
                              : speakingMessageId === msg.id
                              ? t('messageList.stopSpeakMessage')
                              : t('messageList.speakMessage')
                          }
                        >
                          {loadingSpeechMessageId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)]" />
                          ) : speakingMessageId === msg.id ? (
                            <VolumeX className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#A8C7FA]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {isLast && (
                        <button
                          type="button"
                          onClick={onRegenerate}
                          style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                          title={t('messageList.regenerateMessage')}
                          aria-label={t('messageList.regenerateMessage')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {!simpleMode &&
                        !isGenerating &&
                        onEscalateThinking &&
                        !isImageModelId(msg.modelLabel) &&
                        (msg.metrics?.resolvedThinking !== undefined ||
                          msg.modelLabel?.startsWith('gemini-')) &&
                        msg.metrics?.resolvedThinking !== 'high' && (
                          <button
                            type="button"
                            onClick={() => onEscalateThinking(msg.id)}
                            style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--lumina-accent-text)] hover:bg-[var(--lumina-accent-soft)]/50 transition-colors"
                            title={t('messageList.thinkDeeperTitle')}
                            aria-label={t('messageList.thinkDeeperBtn')}
                          >
                            <Brain className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('messageList.thinkDeeperBtn')}</span>
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        style={{ borderRadius: 'var(--mx-radius-btn, 0.75rem)' }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center px-2 py-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Unboxed quiet metadata: Timestamp (Simple) or Full Metrics (Full) */}
                    {simpleMode ? (
                      <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums">
                        {formatMessageTimestamp(msg.createdAt, locale)}
                      </div>
                    ) : (
                    <div
                      className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] tabular-nums"
                      title={
                        msg.metrics?.ttftMs !== undefined
                          ? t('messageList.ttftTooltip', { ms: msg.metrics.ttftMs })
                          : undefined
                      }
                    >
                      {(() => {
                        if (isImageModelId(msg.modelLabel)) return null;
                        const webActive =
                          msg.metrics?.groundingUsed === true ||
                          msg.metrics?.webSearchEnabled === true ||
                          (msg.metrics?.webSearchEnabled === undefined &&
                            msg.content.includes('**Quellen:**'));
                        const webDisabled =
                          !webActive && msg.metrics?.webSearchEnabled === false;
                        if (!webActive && !webDisabled) return null;

                        if (webActive) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 mr-0.5"
                              title={
                                msg.metrics?.groundingUsed
                                  ? t('messageList.onlineGroundedTooltip')
                                  : t('messageList.onlineSwitchTooltip')
                              }
                            >
                              <Globe className="w-3 h-3 shrink-0" />
                              <span>{t('messageList.knowledgeOnline')}</span>
                            </span>
                          );
                        }

                        return (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 mr-0.5"
                            title={t('messageList.offlineKnowledgeTooltip')}
                          >
                            <Brain className="w-3 h-3 shrink-0" />
                            <span>{t('messageList.knowledgeOffline')}</span>
                          </span>
                        );
                      })()}

                      <span>{formatMessageTimestamp(msg.createdAt, locale)}</span>

                      {msg.modelLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{msg.modelLabel}</span>
                        </>
                      )}

                      {(msg.metrics?.inputTokens !== undefined ||
                        msg.metrics?.outputTokens !== undefined) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            In {(msg.metrics.inputTokens ?? 0).toLocaleString(locale)} / Out{' '}
                            {(msg.metrics.outputTokens ?? 0).toLocaleString(locale)} Token
                            {(() => {
                              const resolved = msg.metrics?.resolvedThinking;
                              const routeTag =
                                msg.metrics?.thinkingRoutedBy === 'auto'
                                  ? `/${t('composer.thinkingShortAuto')}`
                                  : msg.metrics?.thinkingRoutedBy === 'escalated'
                                  ? `/${t('messageList.escalatedShort')}`
                                  : '';
                              const thinkTok = msg.metrics?.thinkingTokens;
                              if (resolved) {
                                const tierShort = formatResolvedThinkingShort(
                                  resolved,
                                  msg.modelLabel,
                                  language
                                );
                                if (thinkTok && thinkTok > 0) {
                                  return ` (+${thinkTok.toLocaleString(locale)} Think [${tierShort}${routeTag}])`;
                                }
                                return ` (Think: ${tierShort}${routeTag})`;
                              }
                              if (thinkTok) {
                                return ` (+${thinkTok.toLocaleString(locale)} Think)`;
                              }
                              return '';
                            })()}
                          </span>
                        </>
                      )}
                      {(() => {
                        const rawRec = msg as unknown as Record<string, unknown>;
                        const est = estimateMessageCost({
                          modelId: String(rawRec.model || msg.modelLabel || ''),
                          provider: String(rawRec.provider || rawRec.modelProvider || ''),
                          inputTokens: msg.metrics?.inputTokens,
                          outputTokens: msg.metrics?.outputTokens,
                          thinkingTokens: msg.metrics?.thinkingTokens,
                        });
                        const formatted = formatCostBadgeText(est, locale, {
                          localZero: t('messageList.costLocalZero'),
                          freeZero: t('messageList.costFreeZero'),
                        });
                        if (!formatted) return null;
                        return (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium text-[#444746] dark:text-[#C4C7C5]" title={t('messageList.costTooltip', { exact: formatted.exactStr })}>
                              {formatted.badge}
                            </span>
                          </>
                        );
                      })()}

                      {msg.metrics?.cachedInputTokens !== undefined && msg.metrics.cachedInputTokens > 0 && msg.metrics.inputTokens !== undefined && msg.metrics.inputTokens > 0 && (() => {
                        const pct = Math.min(100, Math.round((msg.metrics.cachedInputTokens / msg.metrics.inputTokens) * 100));
                        return pct > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium text-[var(--lumina-accent-text)]" title={t('messageList.cacheHitTooltip', { cached: msg.metrics.cachedInputTokens.toLocaleString(), total: msg.metrics.inputTokens.toLocaleString(), pct })}>
                              {t('messageList.cacheHitBadge', { pct })}
                            </span>
                          </>
                        ) : null;
                      })()}
                      {msg.metrics?.memoryBlocksUsed !== undefined &&
                        msg.metrics.memoryBlocksUsed > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {msg.metrics.memoryBlocksUsed === 1
                                ? t('messageList.memoryUsedOne')
                                : t('messageList.memoryUsedMany', {
                                    count: msg.metrics.memoryBlocksUsed,
                                  })}
                            </span>
                          </>
                        )}

                      {msg.metrics?.tokensPerSec !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.metrics.tokensPerSec.toFixed(1)} tok/s</span>
                        </>
                      )}

                      {msg.metrics?.durationMs !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t('messageList.latencyLabel')}{' '}
                            {msg.metrics.durationMs < 1000
                              ? `${msg.metrics.durationMs} ms`
                              : `${(msg.metrics.durationMs / 1000).toFixed(2)} s`}
                          </span>
                        </>
                      )}
                    </div>
                    )}
                  </div>
                )}
    </>
  );
};
