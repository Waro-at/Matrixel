import React from 'react';
import {
  AlertCircle,
  BookOpen,
  MoreVertical,
  RotateCcw,
  Loader2,
  Settings,
  Zap,
} from 'lucide-react';
import type { Attachment, ChatMessage } from '../../types/chat';
import type { LanguageCode, TranslationKey } from '../../i18n/translations';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { ChatAttachmentItem } from './ChatAttachmentItem';
import type { LightboxImageState } from './ChatMediaModals';
import { ChatAssistantActionBar } from './ChatAssistantActionBar';
import { LiveActivityTimeline, deriveGenerationState } from './LiveActivityTimeline';
import { HebammeMessageActions } from '../../modules/hebamme/HebammeMessageActions';
import { stripHebammeTags } from '../../modules/hebamme/hebammeService';





const MATRIXEL_LOGO_PATH = `${import.meta.env.BASE_URL}matrixel-logo.png`;

const stripLeadingAssistantPrefixes = (text: string): string =>
  text.replace(/^(?:\[(?:KI\s+[^\]]+|Assistent|Assistant)\]\s*:\s*)+/i, '');

const formatAssistantHeaderLabel = (msg: ChatMessage): string => {
  const sender = msg.senderName?.trim();
  const model = msg.modelLabel?.trim();
  if (sender && model && !sender.toLowerCase().includes(model.toLowerCase())) {
    return `${sender} · ${model}`;
  }
  return sender || model || 'Matrixel KI';
};

interface ChatAssistantMessageProps {
  msg: ChatMessage;
  isLast: boolean;
  isStreamingThis: boolean;
  isGenerating: boolean;
  isMenuOpenForThis: boolean;
  highlightedMsgId: string | null;
  showAvatars: boolean;
  simpleMode?: boolean;
  canSpeak?: boolean;
  speakingMessageId?: string | null;
  loadingSpeechMessageId?: string | null;
  copiedId: string | null;
  language: LanguageCode;
  locale: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  fetchingAttIds: Record<string, boolean>;
  setFetchingAttIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  missingAttUnavailable: Record<string, boolean>;
  setMissingAttUnavailable: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  isNativeCapacitorApp: () => boolean;
  longPressMessageRef: React.MutableRefObject<ChatMessage | null>;
  longPressHandlers: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
  };
  consumeLongPress: () => boolean;
  openMessageMenu: (msg: ChatMessage, x: number, y: number, mode: 'auto' | 'cursor' | 'sheet', target?: EventTarget | null) => void;
  setLightboxImage: (img: LightboxImageState | null) => void;
  setLightboxError: React.Dispatch<React.SetStateAction<boolean>>;
  handleDownloadAttachment: (att: Attachment) => Promise<void>;
  handleSendImageToWhiteboard: (srcUrl: string, name?: string) => Promise<void>;
  onFetchMissingAttachment?: (msgId: string, attId: string) => Promise<boolean>;
  onOpenEngines: () => void;
  onSwitchToFastGemini: () => void;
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
  onDeleteMessage: (messageId: string) => void;
}

export const ChatAssistantMessage: React.FC<ChatAssistantMessageProps> = ({
  msg,
  isLast,
  isStreamingThis,
  isGenerating,
  isMenuOpenForThis,
  highlightedMsgId,
  showAvatars,
  simpleMode,
  canSpeak,
  speakingMessageId,
  loadingSpeechMessageId,
  copiedId,
  language,
  locale,
  t,
  fetchingAttIds,
  setFetchingAttIds,
  missingAttUnavailable,
  setMissingAttUnavailable,
  isNativeCapacitorApp,
  longPressMessageRef,
  longPressHandlers,
  consumeLongPress,
  openMessageMenu,
  setLightboxImage,
  setLightboxError,
  handleDownloadAttachment,
  handleSendImageToWhiteboard,
  onFetchMissingAttachment,
  onOpenEngines,
  onSwitchToFastGemini,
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
  onDeleteMessage,
}) => {
          // Assistant message
          const genState = isStreamingThis ? deriveGenerationState(msg, t) : null;
          const assistantHeaderLabel = formatAssistantHeaderLabel(msg);

          return (
            <div
              key={msg.id}
              data-mx-msg-id={msg.id}
              onContextMenu={(e) => {
                e.preventDefault();
                openMessageMenu(msg, e.clientX, e.clientY, 'auto', e.target);
              }}
              onPointerDown={(e) => {
                longPressMessageRef.current = msg;
                longPressHandlers.onPointerDown(e);
              }}
              onPointerMove={longPressHandlers.onPointerMove}
              onPointerUp={longPressHandlers.onPointerUp}
              onPointerCancel={longPressHandlers.onPointerCancel}
              className={`flex items-start gap-3.5 sm:gap-4 rounded-2xl transition-colors ${
                isMenuOpenForThis
                  ? 'bg-[var(--lumina-accent-soft)]/25 ring-1 ring-[var(--lumina-accent)]/35 p-2 -m-2'
                  : highlightedMsgId === msg.id
                  ? 'ring-2 ring-amber-400 bg-amber-400/10 p-2 -m-2'
                  : ''
              }`}
            >
              {showAvatars && (
                <div
                  className={`mt-0.5 shrink-0 w-10 h-10 rounded-full overflow-hidden border-2 transition-all bg-[#0f172a] shadow-md ${
                    isStreamingThis
                      ? 'border-amber-400 ring-2 ring-amber-400/35 animate-pulse'
                      : 'border-amber-400/60'
                  }`}
                  title={genState ? genState.phaseLabel : assistantHeaderLabel}
                >
                  <img
                    src={msg.senderAvatar || MATRIXEL_LOGO_PATH}
                    alt={assistantHeaderLabel}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = MATRIXEL_LOGO_PATH;
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs sm:text-[13px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {assistantHeaderLabel}
                  </span>
                  {msg.aiRoleBadge && (
                    <span className="inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {msg.aiRoleBadge}
                    </span>
                  )}
                  {msg.isPrivateWhisper && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-200">
                      🔒 Privat · Nur auf diesem Gerät sichtbar
                    </span>
                  )}
                  {!showAvatars && isStreamingThis && (
                    <span
                      className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse"
                      title={genState ? genState.phaseLabel : t('messageList.phaseWriting')}
                    />
                  )}
                </div>
                {!msg.isError && msg.recalledRange && msg.recalledRange.count > 0 && (
                  <div
                    className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/55 px-3 py-1.5 text-xs font-medium text-[var(--lumina-accent-soft-fg)]"
                    title={
                      msg.recalledRange.reason
                        ? t('messageList.archiveTriggerReason', { reason: msg.recalledRange.reason })
                        : t('messageList.archiveLoadedTooltip')
                    }
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                    <span>
                      {(() => {
                        const rangeStr =
                          msg.recalledRange.fromMsgIndex === msg.recalledRange.toMsgIndex
                            ? String(msg.recalledRange.fromMsgIndex)
                            : `${msg.recalledRange.fromMsgIndex}–${msg.recalledRange.toMsgIndex}`;
                        return msg.recalledRange.count === 1
                          ? t('messageList.archiveBannerOne', { range: rangeStr })
                          : t('messageList.archiveBannerMany', {
                              count: msg.recalledRange.count,
                              range: rangeStr,
                            });
                      })()}
                    </span>
                  </div>
                )}
                {msg.isError ? (
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/8 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">{msg.content}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onOpenEngines}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          <span>{t('messageList.checkEngineBtn')}</span>
                        </button>
                        {isLast && (
                          <button
                            type="button"
                            onClick={onRegenerate}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('messageList.retryBtn')}</span>
                          </button>
                        )}
                        {isLast && msg.modelLabel === 'gemini-4-hydrogen' && (
                          <button
                            type="button"
                            onClick={onSwitchToFastGemini}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-3 py-1.5 text-xs font-medium text-[#0B57D0] dark:text-[#A8C7FA]"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>{t('messageList.testFlashLiteShort')}</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs text-rose-700/80 dark:text-rose-300/80 hover:bg-rose-500/12 hover:text-rose-800 dark:hover:text-rose-200 transition-colors ml-auto shrink-0"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : msg.content || (msg.attachments && msg.attachments.length > 0) ? (
                  <div className="space-y-2.5">
                    {!simpleMode && isStreamingThis && genState && (
                      <LiveActivityTimeline
                        phase={genState.phase}
                        phaseLabel={genState.phaseLabel}
                        thoughtPreview={genState.thoughtPreview}
                        statusText={msg.statusText}
                        steps={msg.activitySteps}
                        modelLabel={msg.modelLabel}
                        startedAt={msg.startedAt}
                        compact
                        onSwitchToFastGemini={onSwitchToFastGemini}
                      />
                    )}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2.5">
                        {msg.attachments.map((att) => (
                          <ChatAttachmentItem
                            key={att.id}
                            att={att}
                            role="assistant"
                            msgId={msg.id}
                            t={t}
                            language={language}
                            handleDownloadAttachment={handleDownloadAttachment}
                            setLightboxError={setLightboxError}
                            setLightboxImage={setLightboxImage}
                            handleSendImageToWhiteboard={handleSendImageToWhiteboard}
                              onFetchMissingAttachment={onFetchMissingAttachment}
                            fetchingAttIds={fetchingAttIds}
                            setFetchingAttIds={setFetchingAttIds}
                            missingAttUnavailable={missingAttUnavailable}
                            setMissingAttUnavailable={setMissingAttUnavailable}
                            consumeLongPress={consumeLongPress}
                          />
                        ))}
                      </div>
                    )}
                    {msg.content && (
                      <>
                        <MarkdownRenderer
                          content={stripHebammeTags(stripLeadingAssistantPrefixes(msg.content))}
                          isStreaming={isStreamingThis}
                          hideThinking={simpleMode}
                          modelLabel={msg.modelLabel}
                          onImageClick={(src, alt) => setLightboxImage({ src, alt })}
                        />
                        {msg.role === 'assistant' && (
                          <HebammeMessageActions
                            rawContent={msg.content}
                            isStreaming={isStreamingThis}
                          />
                        )}
                      </>
                    )}
                    {simpleMode &&
                      isStreamingThis &&
                      !msg.content
                        .replace(/<think>[\s\S]*?<\/think>/g, '')
                        .replace(/<think>[\s\S]*$/, '')
                        .trim() && (
                        <div className="inline-flex items-center gap-2 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)]" />
                          <span>{t('messageList.oneMomentPlease')}</span>
                        </div>
                      )}
                  </div>
                ) : !isStreamingThis ? (
                  <div className="rounded-2xl border border-amber-500/25 bg-amber-500/8 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-sm text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span className="leading-relaxed">
                        {t('messageList.stoppedBeforeOutput')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {isLast && (
                        <button
                          type="button"
                          onClick={onRegenerate}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('messageList.retryBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMessageMenu(msg, rect.left, rect.bottom + 4, 'auto');
                        }}
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs text-amber-800/80 dark:text-amber-300/80 hover:bg-amber-500/12 hover:text-amber-900 dark:hover:text-amber-200 transition-colors ml-auto shrink-0"
                        title={t('messageList.moreOptionsTitle')}
                        aria-label={t('messageList.moreOptionsTitle')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : simpleMode ? (
                  <div className="mx-card inline-flex items-center gap-2.5 rounded-2xl bg-[var(--lumina-surface)] border border-black/8 dark:border-white/10 px-4 py-3 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                    <span>{t('messageList.oneMomentPlease')}</span>
                  </div>
                ) : (
                  <LiveActivityTimeline
                    phase={genState?.phase ?? 'connecting'}
                    phaseLabel={genState?.phaseLabel ?? t('messageList.phaseConnecting')}
                    thoughtPreview={genState?.thoughtPreview}
                    statusText={msg.statusText}
                    steps={msg.activitySteps}
                    modelLabel={msg.modelLabel}
                    startedAt={msg.startedAt}
                    onSwitchToFastGemini={onSwitchToFastGemini}
                  />
                )}

                <ChatAssistantActionBar
                  msg={msg}
                  isLast={isLast}
                  isStreamingThis={isStreamingThis}
                  isGenerating={isGenerating}
                  simpleMode={simpleMode}
                  canSpeak={canSpeak}
                  speakingMessageId={speakingMessageId}
                  loadingSpeechMessageId={loadingSpeechMessageId}
                  copiedId={copiedId}
                  language={language}
                  locale={locale}
                  t={t}
                  extractMermaidBlocksFromText={extractMermaidBlocksFromText}
                  extractMarkdownTablesFromText={extractMarkdownTablesFromText}
                  handleSaveMermaidSvgAsPng={handleSaveMermaidSvgAsPng}
                  handleExportTableCsv={handleExportTableCsv}
                  handleCopyTableTsv={handleCopyTableTsv}
                  handleCopy={handleCopy}
                  handleExportSingleMessageMd={handleExportSingleMessageMd}
                  handleExportSingleMessagePdf={handleExportSingleMessagePdf}
                  downloadMessageMarkdown={downloadMessageMarkdown}
                  resolveQuoteSnippetForMsg={resolveQuoteSnippetForMsg}
                  onToggleSpeak={onToggleSpeak}
                  onQuoteMessage={onQuoteMessage}
                  onRegenerate={onRegenerate}
                  onEscalateThinking={onEscalateThinking}
                  openMessageMenu={openMessageMenu}
                  onDeleteMessage={onDeleteMessage}
                />
              </div>
            </div>
          );
};
