import { chatSprungBus, type ChatSprungAuftrag } from '../modules/chatNavigation/ChatSprungBus';
import { EaselIcon } from './EaselIcon';
import { ChatImageCardFooter } from './chat/ChatImageCardFooter';

import { useChatScrollWindowing } from './chatMessageList/useChatScrollWindowing';
import { ChatAssistantMessage } from './chatMessageList/ChatAssistantMessage';
import { ChatAssistantActionBar } from './chatMessageList/ChatAssistantActionBar';
import { ChatSystemAndUserMessage } from './chatMessageList/ChatSystemAndUserMessage';
import { useChatMessageActions } from './chatMessageList/useChatMessageActions';
import { ChatAttachmentItem } from './chatMessageList/ChatAttachmentItem';
import { ChatMediaModals } from './chatMessageList/ChatMediaModals';
import { useAttachmentDownloadManager } from './chatMessageList/useAttachmentDownloadManager';
import {
  formatMarkdownForPdfPrint,
  formatMessageTimestamp,
  isImageModelId,
} from './chatMessageList/ChatMessageExportHelper';
import {
  DOWNLOAD_SERVER_STORAGE_KEY,
  extractAttachmentRawUrl,
  getLegacyDataUrl,
  getAttachmentImageUrl,
  getAttachmentMediaOrBlobUrl,
  canDownloadAttachment,
  decodeDataUrlOrBase64ToBlob,
  isNativeCapacitorApp,
  isMobileOrTouchDevice,
  isImageAttachmentFile,
  isPrintablePreviewFile,
  blobToBase64Payload,
  normalizeHttpBaseUrl,
  getDownloadBridgeBaseCandidates,
  triggerAnchorDownload,
  formatAttachmentBytes,
  isArchiveAttachment,
  resolveAttachmentToBlob,
  uploadToDownloadBridge,
} from './chatMessageList/ChatAttachmentMediaHelper';
import {
  type ActiveGenerationPhase,
  deriveGenerationState,
  LiveActivityTimeline,
} from './chatMessageList/LiveActivityTimeline';

import { renderMermaidToSvg } from '../utils/mermaidSvgRenderer';
import { getVaultMediaSyncUrl } from '../services/localDiskVault';
import { ensureEaselMediaBlobUrl, getCachedEaselMediaBlobUrl } from '../modules/easel/easelRuntimeClient';
import { HebammeMessageActions } from '../modules/hebamme/HebammeMessageActions';
import { stripHebammeTags } from '../modules/hebamme/hebammeService';
import { copyTextReliable } from '../utils/clipboardBridge';
import { estimateMessageCost, formatCostBadgeText } from '../utils/costEstimator';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronUp,
  Copy,
  Download,
  FileArchive,
  FileAudio,
  FileText,
  FileVideo,
  GitBranch,
  Globe,
  ImageDown,
  Loader2,
  MoreVertical,
  PenTool,
  Printer,
  Quote,
  RefreshCw,
  RotateCcw,
  Settings,
  Share2,
  Table,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
  ZoomIn,
  Pencil,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { ActivityStep, Attachment, ChatAttachment, ChatMessage } from '../types/chat';
import { getAttachmentBlob, getAttachmentObjectUrl } from '../services/p2pSync';
import { nativeFetch } from '../services/nativeHttp';
import { exportFileCrossPlatform, saveAttachmentBlobOnAndroidNative, saveBlobToMatrixelHome, saveImageCrossPlatform } from '../utils/exportFile';
import {
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  formatAssistantHeaderLabel,
  MATRIXEL_LOGO_PATH,
  stripLeadingAssistantPrefixes,
  type LocalUserProfile,
} from '../constants/avatars';
import { formatResolvedThinkingShort } from '../services/memoryService';
import { LuminaMark, type MarkAnimationState } from './LuminaMark';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ContextMenu, type ContextMenuItem, type ContextMenuState } from './ContextMenu';
import { getContextMenuLabels } from '../constants/contextMenuLabels';
import { useTouchLongPress } from '../hooks/useLongPress';
import { useTranslation } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';
import { ct } from '../i18n/translations';


interface ChatMessageListProps {
  messages: ChatMessage[];
  isGenerating: boolean;
  speakingMessageId: string | null;
  loadingSpeechMessageId?: string | null;
  canSpeak?: boolean;
  userProfile?: LocalUserProfile;
  chatUserName?: string;
  chatUserAvatar?: string;
  onUpdateChatUserIdentity?: (name: string, avatar: string) => void;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onScrollToBottom?: () => void;
  onToggleSpeak: (message: ChatMessage) => void;
  onRegenerate: () => void;
  onEscalateThinking?: (messageId: string) => void;
  onOpenEngines: () => void;
  onSwitchToFastGemini: () => void;
  onQuoteMessage: (message: ChatMessage, selectedSnippet?: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onDeleteMessages?: (messageIds: string[]) => void;
  onBranchFromMessage: (messageId: string) => void;
  onRegenerateFromMessage: (messageId: string) => void;
  simpleMode?: boolean;
  hasMoreOlderMessages?: boolean;
  isLoadingOlderMessages?: boolean;
  unloadedMessagesHintCount?: number;
  onLoadOlderMessages?: () => void;
  onLoadAllOlderMessages?: () => void;
  isCloudQuotaPaused?: boolean;
  onReconnectP2P?: () => void;
  isReconnectingP2P?: boolean;
  workbenchModuleEnabled?: boolean;
  isWorkbenchRunning?: boolean;
  onExecuteInWorkbench?: (message: ChatMessage) => void;
  onFetchMissingAttachment?: (messageId: string, attachmentId: string) => Promise<boolean>;
}


export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  isGenerating,
  speakingMessageId,
  loadingSpeechMessageId,
  canSpeak = true,
  userProfile = {
    userName: DEFAULT_USER_NAME,
    userAvatar: DEFAULT_USER_AVATAR,
    showChatAvatars: true,
  },
  chatUserName,
  chatUserAvatar,
  onUpdateChatUserIdentity,
  scrollContainerRef,
  onScrollToBottom,
  onToggleSpeak,
  onRegenerate,
  onEscalateThinking,
  onOpenEngines,
  onSwitchToFastGemini,
  onQuoteMessage,
  onDeleteMessage,
  onDeleteMessages,
  onBranchFromMessage,
  onRegenerateFromMessage,
  simpleMode = false,
  hasMoreOlderMessages = false,
  isLoadingOlderMessages = false,
  unloadedMessagesHintCount = 0,
  onLoadOlderMessages,
  onLoadAllOlderMessages,
  isCloudQuotaPaused = false,
  onReconnectP2P,
  isReconnectingP2P = false,
  workbenchModuleEnabled = false,
  isWorkbenchRunning = false,
  onExecuteInWorkbench,
  onFetchMissingAttachment,
}) => {
  const { language, locale, t } = useTranslation();
  const showAvatars = userProfile.showChatAvatars !== false;
  const systemNoticeIds = useMemo(
    () => messages.filter((m) => m.type === 'system_notice').map((m) => m.id),
    [messages]
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [, setVaultMediaTick] = useState(0);
  useEffect(() => {
    const onReady = () => setVaultMediaTick((n) => n + 1);
    window.addEventListener('matrixel:vault-media-ready', onReady);
    return () => window.removeEventListener('matrixel:vault-media-ready', onReady);
  }, []);
  const [fetchingAttIds, setFetchingAttIds] = useState<Record<string, boolean>>({});
  const [missingAttUnavailable, setMissingAttUnavailable] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt?: string;
    viewOnly?: boolean;
    att?: ChatAttachment;
  } | null>(null);
  const [lightboxError, setLightboxError] = useState(false);
  const {
    saveModal,
    setSaveModal,
    customDownloadServer,
    setCustomDownloadServer,
    showServerConfigInput,
    setShowServerConfigInput,
    isPrintingAttachment,
    galleryToast,
    closeSaveModal,
    showGallerySavedToast,
    openSaveAttachmentModal,
    handleDirectDownloadFromModal,
    handleNativeShareFromModal,
    handlePrintFromModal,
    handleDownloadAttachment,
  } = useAttachmentDownloadManager({
    language,
    t,
    onCloseLightbox: () => setLightboxImage(null),
  });
  const [contextMenu, setContextMenu] = useState<{
    messageId: string;
    state: ContextMenuState;
  } | null>(null);
  const longPressMessageRef = useRef<ChatMessage | null>(null);
  const recentSelectionRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  useEffect(() => {
    const onSelChange = () => {
      const s = window.getSelection()?.toString().trim() ?? '';
      if (s) {
        recentSelectionRef.current = { text: s, at: Date.now() };
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, []);
  const resolveQuoteSnippetForMsg = (m: ChatMessage, explicitSel?: string): string | undefined => {
    const live = (explicitSel ?? window.getSelection()?.toString() ?? '').trim();
    const candidate =
      live ||
      (Date.now() - recentSelectionRef.current.at < 1800 ? recentSelectionRef.current.text : '');
    if (!candidate) return undefined;
    // Prüfe grob, ob die Markierung zu dieser Nachricht gehört (oder aus ihr stammt):
    const plainMsg = m.content.replace(/[*_`#>~\[\]()]/g, '');
    const probe = candidate.slice(0, Math.min(28, candidate.length)).replace(/[*_`#>~\[\]()]/g, '').trim();
    if (!probe || m.content.includes(probe) || plainMsg.includes(probe) || live) {
      return candidate;
    }
    return undefined;
  };
  const {
    listRootRef,
    DOM_WINDOW_STEP,
    domVisibleCount,
    setDomVisibleCount,
    hiddenOlderDomCount,
    highlightedMsgId,
    visibleMessages,
    showScrollToBottom,
    showScrollToMessageTop,
    handleScrollToMessageTopClick,
    handleScrollToBottomClick,
  } = useChatScrollWindowing({
    messages,
    scrollContainerRef,
    onScrollToBottom,
    hasMoreOlderMessages,
    isCloudQuotaPaused,
    isLoadingOlderMessages,
    onLoadOlderMessages,
  });
  useEffect(() => {
    setLightboxError(false);
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const {
    copyPlainText,
    extractMermaidBlocksFromText,
    extractMarkdownTablesFromText,
    handleSaveMermaidSvgAsPng,
    handleExportTableCsv,
    handleCopyTableTsv,
    handleSendImageToWhiteboard,
    handleExportSingleMessageMd,
    handleExportSingleMessagePdf,
    handleCopy,
    buildImageFallbackAttachment,
    downloadMessageMarkdown,
    openSystemNoticeMenu,
    openMessageMenu,
    longPressHandlers,
    consumeLongPress,
  } = useChatMessageActions({
    messages,
    systemNoticeIds,
    language,
    locale,
    t,
    isGenerating,
    simpleMode,
    canSpeak,
    speakingMessageId,
    loadingSpeechMessageId,
    userProfile,
    setCopiedId,
    setContextMenu,
    setLightboxImage,
    longPressMessageRef,
    recentSelectionRef,
    showGallerySavedToast,
    handleDownloadAttachment,
    openSaveAttachmentModal,
    resolveQuoteSnippetForMsg,
    formatAssistantHeaderLabel,
    onQuoteMessage,
    onDeleteMessage,
    onDeleteMessages,
    onRegenerateFromMessage,
    onBranchFromMessage,
    onToggleSpeak,
  });

  return (
    <>
      <div ref={listRootRef} className="w-full max-w-3xl mx-auto px-3 sm:pl-1 sm:pr-7 lg:-translate-x-3 py-6 space-y-7">
        {(hiddenOlderDomCount > 0 || hasMoreOlderMessages) && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 py-1.5 px-3.5 mx-auto w-fit rounded-full border border-black/8 dark:border-white/10 bg-[var(--lumina-surface)]/75 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] select-none"
          >
            {isLoadingOlderMessages ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                <span>Lade ältere Nachrichten nach…</span>
              </>
            ) : (
              <span>
                📜 Noch <b className="text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums">{hiddenOlderDomCount + (unloadedMessagesHintCount > 0 ? unloadedMessagesHintCount : 0)}</b> ältere Nachrichten darüber · beim Hochscrollen werden automatisch +{Math.min(DOM_WINDOW_STEP, Math.max(1, hiddenOlderDomCount || DOM_WINDOW_STEP))} nachgeladen
              </span>
            )}
          </div>
        )}
        {visibleMessages.map((msg, visIdx) => {
          const index = hiddenOlderDomCount + visIdx;
          const isLast = index === messages.length - 1;
          const isStreamingThis = isLast && isGenerating && msg.role === 'assistant';
          if (msg.type === 'system_notice' || msg.role === 'user') {
            return (
              <ChatSystemAndUserMessage
                key={msg.id}
                msg={msg}
                index={index}
                simpleMode={simpleMode}
                isGenerating={isGenerating}
                showAvatars={showAvatars}
                highlightedMsgId={highlightedMsgId}
                language={language}
                locale={locale}
                t={t}
                userProfile={userProfile}
                chatUserName={chatUserName}
                chatUserAvatar={chatUserAvatar}
                onUpdateChatUserIdentity={onUpdateChatUserIdentity}
                contextMenuMessageId={contextMenu?.messageId ?? null}
                longPressMessageRef={longPressMessageRef}
                longPressHandlers={longPressHandlers}
                consumeLongPress={consumeLongPress}
                openSystemNoticeMenu={openSystemNoticeMenu}
                openMessageMenu={openMessageMenu}
                onDeleteMessage={onDeleteMessage}
                onReconnectP2P={onReconnectP2P}
                isReconnectingP2P={isReconnectingP2P}
                handleDownloadAttachment={handleDownloadAttachment}
                setLightboxError={setLightboxError}
                setLightboxImage={setLightboxImage}
                handleSendImageToWhiteboard={handleSendImageToWhiteboard}
                onFetchMissingAttachment={onFetchMissingAttachment}
                fetchingAttIds={fetchingAttIds}
                setFetchingAttIds={setFetchingAttIds}
                missingAttUnavailable={missingAttUnavailable}
                setMissingAttUnavailable={setMissingAttUnavailable}
              />
            );
          }

          return (
            <ChatAssistantMessage
              key={msg.id}
              msg={msg}
              isLast={isLast}
              isStreamingThis={isStreamingThis}
              isGenerating={isGenerating}
              isMenuOpenForThis={contextMenu?.messageId === msg.id}
              highlightedMsgId={highlightedMsgId}
              showAvatars={showAvatars}
              simpleMode={simpleMode}
              canSpeak={canSpeak}
              speakingMessageId={speakingMessageId}
              loadingSpeechMessageId={loadingSpeechMessageId}
              copiedId={copiedId}
              language={language}
              locale={locale}
              t={t}
              fetchingAttIds={fetchingAttIds}
              setFetchingAttIds={setFetchingAttIds}
              missingAttUnavailable={missingAttUnavailable}
              setMissingAttUnavailable={setMissingAttUnavailable}
              isNativeCapacitorApp={isNativeCapacitorApp}
              longPressMessageRef={longPressMessageRef}
              longPressHandlers={longPressHandlers}
              consumeLongPress={consumeLongPress}
              openMessageMenu={openMessageMenu}
              setLightboxImage={setLightboxImage}
              setLightboxError={setLightboxError}
              handleDownloadAttachment={handleDownloadAttachment}
              handleSendImageToWhiteboard={handleSendImageToWhiteboard}
              onFetchMissingAttachment={onFetchMissingAttachment}
              onOpenEngines={onOpenEngines}
              onSwitchToFastGemini={onSwitchToFastGemini}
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
              onDeleteMessage={onDeleteMessage}
            />
          );
        })}
      </div>

      {(showScrollToMessageTop || showScrollToBottom) && (
        <div className="sticky bottom-2 sm:bottom-3 z-20 h-0 overflow-visible max-w-3xl mx-auto pl-2 pr-11 sm:px-4 flex justify-end items-end pointer-events-none">
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 pb-1">
            {showScrollToMessageTop && (
              <button data-hebamme-spot="main-msg-scrolltop"
                type="button"
                onClick={handleScrollToMessageTopClick}
                className="mx-scroll-sphere h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-sm transition-all"
                title={t('chat.scrollToMessageTopTitle')}
                aria-label={t('chat.scrollToMessageTopAria')}
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
            {showScrollToBottom && (
              <button data-hebamme-spot="main-msg-scrollbottom"
                type="button"
                onClick={handleScrollToBottomClick}
                className="mx-scroll-sphere h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center rounded-full text-[#444746] dark:text-[#C4C7C5] hover:text-[var(--lumina-accent-text)] shadow-sm transition-all"
                title={t('messageList.scrollToBottomTitle')}
                aria-label={t('messageList.scrollToBottomTitle')}
              >
                <ArrowDown className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <ChatMediaModals
        language={language}
        t={t}
        lightboxImage={lightboxImage}
        setLightboxImage={setLightboxImage}
        lightboxError={lightboxError}
        setLightboxError={setLightboxError}
        saveModal={saveModal}
        customDownloadServer={customDownloadServer}
        setCustomDownloadServer={setCustomDownloadServer}
        showServerConfigInput={showServerConfigInput}
        setShowServerConfigInput={setShowServerConfigInput}
        isPrintingAttachment={isPrintingAttachment}
        galleryToast={galleryToast}
        closeSaveModal={closeSaveModal}
        handleDownloadAttachment={handleDownloadAttachment}
        handleDirectDownloadFromModal={handleDirectDownloadFromModal}
        handleNativeShareFromModal={handleNativeShareFromModal}
        handlePrintFromModal={handlePrintFromModal}
        buildImageFallbackAttachment={buildImageFallbackAttachment}
      />
      <ContextMenu
        menu={contextMenu?.state ?? null}
        onClose={() => setContextMenu(null)}
      />
    </>
  );
};
