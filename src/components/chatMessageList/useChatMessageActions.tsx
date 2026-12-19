import { skizzenUebergabePuffer } from '../../modules/skizzenatelier/SkizzenUebergabePuffer';
import React from 'react';
import {
  Copy,
  Download,
  GitBranch,
  ImageDown,
  Quote,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';
import type { ChatAttachment, ChatMessage } from '../../types/chat';
import type { ContextMenuItem, ContextMenuState } from '../ContextMenu';
import { getContextMenuLabels } from '../../constants/contextMenuLabels';
import { useTouchLongPress } from '../../hooks/useLongPress';
import { copyTextReliable } from '../../utils/clipboardBridge';
import {
  exportFileCrossPlatform,
  saveBlobToMatrixelHome,
  saveImageCrossPlatform,
} from '../../utils/exportFile';
import { renderMermaidToSvg } from '../../utils/mermaidSvgRenderer';
import { stripHebammeTags } from '../../modules/hebamme/hebammeService';
import { DEFAULT_USER_NAME } from '../../constants/avatars';
import { ct, type TranslationKey } from '../../i18n/translations';
import {
  exportSingleMessageMdHelper,
  exportSingleMessagePdfHelper,
  exportTableCsvHelper,
  extractMarkdownTablesFromText,
  extractMermaidBlocksFromText,
  formatMarkdownForPdfPrint,
  formatMessageTimestamp,
  saveMermaidSvgAsPngHelper,
} from './ChatMessageExportHelper';
import { chatAbspaltungsBus } from '../../modules/chatNavigation/ChatAbspaltungsBus';
import {
  canDownloadAttachment,
  getAttachmentImageUrl,
  isNativeCapacitorApp,
} from './ChatAttachmentMediaHelper';
import type { LightboxImageState } from './ChatMediaModals';

interface UseChatMessageActionsParams {
  messages: ChatMessage[];
  systemNoticeIds: string[];
  language: string;
  locale: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  isGenerating: boolean;
  simpleMode?: boolean;
  canSpeak?: boolean;
  speakingMessageId?: string | null;
  loadingSpeechMessageId?: string | null;
  userProfile: { userName: string };
  setCopiedId: (id: string | null) => void;
  setContextMenu: (val: { messageId: string; state: ContextMenuState } | null) => void;
  setLightboxImage: (img: LightboxImageState | null) => void;
  longPressMessageRef: React.MutableRefObject<ChatMessage | null>;
  recentSelectionRef: React.MutableRefObject<{ text: string; at: number }>;
  showGallerySavedToast: (target?: 'gallery' | 'downloads') => void;
  handleDownloadAttachment: (att: ChatAttachment) => Promise<void>;
  openSaveAttachmentModal: (att: ChatAttachment, autoStart?: boolean) => Promise<void>;
  resolveQuoteSnippetForMsg: (msg: ChatMessage, explicitSelection?: string) => string | undefined;
  formatAssistantHeaderLabel: (msg: ChatMessage) => string;
  onQuoteMessage: (msg: ChatMessage, selectedText?: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onDeleteMessages?: (messageIds: string[]) => void;
  onRegenerateFromMessage: (messageId: string) => void;
  onBranchFromMessage: (messageId: string) => void;
  onToggleSpeak: (msg: ChatMessage) => void;
}

export function useChatMessageActions({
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
}: UseChatMessageActionsParams) {
  const copyPlainText = async (text: string, markId?: string) => {
    if (!text) return;
    try {
      await copyTextReliable(text);
      if (markId) {
        setCopiedId(markId);
        window.setTimeout(() => setCopiedId(null), 1800);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveMermaidSvgAsPng = (svgMarkup: string, toWhiteboard = false) =>
    saveMermaidSvgAsPngHelper(svgMarkup, toWhiteboard);
  const handleExportTableCsv = exportTableCsvHelper;
  const handleCopyTableTsv = async (table: string[][], msgId: string) => {
    const tsv = table
      .map((row) => row.map((c) => c.replace(/\*\*/g, '').replace(/`/g, '')).join('\t'))
      .join('\n');
    await copyPlainText(tsv, msgId);
  };
  const handleSendImageToWhiteboard = async (srcUrl: string, name?: string) => {
    try {
      const resp = await fetch(srcUrl);
      const blob = await resp.blob();
      const file = new File([blob], name || `chat-bild-${Date.now()}.png`, { type: blob.type || 'image/png' });
      skizzenUebergabePuffer.uebergibBildAnsSkizzenbrett(file, true);
    } catch (err) {
      console.warn('Konnte Bild nicht ans Skizzenbrett übergeben:', err);
    }
  };
  const handleExportSingleMessageMd = exportSingleMessageMdHelper;
  const handleExportSingleMessagePdf = exportSingleMessagePdfHelper;

  const handleCopy = async (msg: ChatMessage) => {
    await copyPlainText(msg.content, msg.id);
  };

  const buildImageFallbackAttachment = (src: string, filename?: string): ChatAttachment => {
    let detectedMime = 'image/png';
    if (src.startsWith('data:image/')) {
      const semiIdx = src.indexOf(';');
      if (semiIdx > 5) {
        detectedMime = src.slice(5, semiIdx) || 'image/png';
      }
    }
    return {
      id: `img-${Date.now()}`,
      name: filename || `matrixel-bild-${Date.now()}.png`,
      mimeType: detectedMime,
      dataBase64: '',
      previewUrl: src,
    };
  };

  const downloadMessageMarkdown = (msg: ChatMessage) => {
    const content = msg.content.trim();
    if (!content) return;
    void handleDownloadAttachment({
      id: `md-${msg.id}`,
      name: `matrixel-antwort-${new Date(msg.createdAt).toISOString().slice(0, 10)}.md`,
      mimeType: 'text/markdown;charset=utf-8',
      dataBase64: '',
      textContent: content,
    });
  };

  const openSystemNoticeMenu = (
    msg: ChatMessage,
    index: number,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto'
  ) => {
    // Collect contiguous system_notice items around this index
    let start = index;
    while (start > 0 && messages[start - 1]?.type === 'system_notice') {
      start -= 1;
    }
    let end = index;
    while (end < messages.length - 1 && messages[end + 1]?.type === 'system_notice') {
      end += 1;
    }
    const adjacentIds = messages.slice(start, end + 1).map((m) => m.id);

    const items: ContextMenuItem[] = [
      {
        id: 'delete-notice',
        label: t('messageList.deleteThisNotice'),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        onSelect: () => onDeleteMessage(msg.id),
      },
    ];

    if (onDeleteMessages && adjacentIds.length > 1 && adjacentIds.length < systemNoticeIds.length) {
      items.push({
        id: 'delete-adjacent-notices',
        label: t('messageList.deleteAdjacentNotices', { count: adjacentIds.length }),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        dividerBefore: true,
        onSelect: () => onDeleteMessages(adjacentIds),
      });
    }

    if (onDeleteMessages && systemNoticeIds.length > 1) {
      items.push({
        id: 'delete-all-notices',
        label: t('messageList.deleteAllNotices', { count: systemNoticeIds.length }),
        icon: <Trash2 className="w-4 h-4" />,
        destructive: true,
        dividerBefore: adjacentIds.length <= 1 || adjacentIds.length === systemNoticeIds.length,
        onSelect: () => onDeleteMessages(systemNoticeIds),
      });
    }

    items.unshift(
      {
        id: 'split-until-here-notice',
        label: t('messageList.branchBackwardUntilHere'),
        icon: <GitBranch className="w-4 h-4" />,
        onSelect: () => chatAbspaltungsBus.verlaufBisHierherAbspalten(msg.id),
      },
      {
        id: 'split-forward-notice',
        label: t('messageList.splitForwardHere'),
        icon: <Scissors className="w-4 h-4" />,
        onSelect: () => chatAbspaltungsBus.direktAbHierImportieren(msg.id),
      }
    );

    setContextMenu({
      messageId: msg.id,
      state: {
        x,
        y,
        mode,
        title: t('messageList.noticeMenuTitle'),
        subtitle: `${formatMessageTimestamp(msg.createdAt, locale)} · ${msg.content}`,
        items,
      },
    });
  };

  const openMessageMenu = (
    msg: ChatMessage,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet' = 'auto',
    target?: EventTarget | null
  ) => {
    const liveSel =
      typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : '';
    const selectedText =
      liveSel ||
      (Date.now() - recentSelectionRef.current.at < 1800 ? recentSelectionRef.current.text : '');

    let targetedImage: {
      src: string;
      alt?: string;
      viewOnly?: boolean;
      att?: ChatAttachment;
    } | null = null;
    if (target instanceof HTMLImageElement && target.src) {
      const matchedAtt = msg.attachments?.find((att) => getAttachmentImageUrl(att) === target.src);
      targetedImage = {
        src: target.src,
        alt: target.alt || undefined,
        viewOnly: Boolean(matchedAtt?.viewOnly),
        att: matchedAtt,
      };
    } else if (msg.attachments) {
      for (const att of msg.attachments) {
        const url = getAttachmentImageUrl(att);
        if (url) {
          targetedImage = { src: url, alt: att.name, viewOnly: Boolean(att.viewOnly), att };
          break;
        }
      }
    }

    const speechAvailable = !msg.isError && canSpeak && msg.content.trim().length > 0;
    const isSpeakingThis =
      speakingMessageId === msg.id || loadingSpeechMessageId === msg.id;

    const cm = getContextMenuLabels(language);
    const items: ContextMenuItem[] = [];

    items.push({
      id: 'copy-selection',
      label: cm.copySelection,
      icon: <Copy className="w-4 h-4" />,
      disabled: !selectedText,
      onSelect: () => {
        if (selectedText) void copyPlainText(selectedText);
      },
    });

    if (msg.content.trim()) {
      items.push({
        id: 'copy-message',
        label: msg.isError ? t('messageList.copyError') : cm.copyMessage,
        icon: <Copy className="w-4 h-4" />,
        onSelect: () => void handleCopy(msg),
      });
      if (!msg.isError && !simpleMode) {
        items.push({
          id: 'quote-message',
          label: selectedText ? `${cm.quote} (Auswahl)` : cm.quote,
          icon: <Quote className="w-4 h-4" />,
          onSelect: () => {
            const snippet = resolveQuoteSnippetForMsg(msg, selectedText);
            recentSelectionRef.current = { text: '', at: 0 };
            onQuoteMessage(msg, snippet);
          },
        });
      }
    }

    if (targetedImage) {
      items.push({
        id: 'zoom-image',
        label: t('messageList.zoomImageAria'),
        icon: <ZoomIn className="w-4 h-4" />,
        dividerBefore: items.length > 0,
        onSelect: () => setLightboxImage(targetedImage!),
      });
      if (!targetedImage.viewOnly) {
        const imageTarget = targetedImage;
        items.push({
          id: 'save-image',
          label: ct(language, 'confSaveFileBtn'),
          icon: <ImageDown className="w-4 h-4" />,
          onSelect: () => {
            void handleDownloadAttachment(
              imageTarget.att ?? buildImageFallbackAttachment(imageTarget.src, imageTarget.alt)
            );
          },
        });
      }
    }

    const downloadableNonTargeted = (msg.attachments ?? []).filter(
      (att) => canDownloadAttachment(att) && (!targetedImage?.att || targetedImage.att.id !== att.id)
    );
    for (const att of downloadableNonTargeted) {
      items.push({
        id: `save-att-${att.id}`,
        label:
          downloadableNonTargeted.length === 1 && !targetedImage
            ? ct(language, 'confSaveFileBtn')
            : `${ct(language, 'confSaveFileBtn')}: ${att.name}`,
        icon: <Download className="w-4 h-4" />,
        dividerBefore: items.length > 0 && !targetedImage && att.id === downloadableNonTargeted[0]?.id,
        onSelect: () => {
          void openSaveAttachmentModal(att, true);
        },
      });
    }

    if (speechAvailable) {
      items.push({
        id: 'speak',
        label: isSpeakingThis ? t('messageList.stopSpeakMessage') : t('messageList.speakMessage'),
        icon: isSpeakingThis ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />,
        dividerBefore: items.length > 0 && !targetedImage,
        onSelect: () => onToggleSpeak(msg),
      });
    }

    if (!isGenerating) {
      items.push({
        id: 'regenerate-here',
        label: msg.isError
          ? t('messageList.retryBtn')
          : msg.role === 'user'
          ? t('messageList.askAgainMenu')
          : t('messageList.regenerateMessage'),
        icon: <RotateCcw className="w-4 h-4" />,
        dividerBefore: items.length > 0,
        onSelect: () => onRegenerateFromMessage(msg.id),
      });
    }

    // Chat-Abspaltung an JEDER Nachricht (egal wie alt, Mensch oder KI):
    items.push({
      id: 'split-until-here',
      label: t('messageList.branchBackwardUntilHere'),
      icon: <GitBranch className="w-4 h-4" />,
      dividerBefore: true,
      onSelect: () => chatAbspaltungsBus.verlaufBisHierherAbspalten(msg.id),
    });
    items.push({
      id: 'split-forward-here',
      label: t('messageList.splitForwardHere'),
      icon: <Scissors className="w-4 h-4" />,
      onSelect: () => chatAbspaltungsBus.direktAbHierImportieren(msg.id),
    });

    if (!simpleMode && msg.role === 'assistant' && !msg.isError && msg.content.trim()) {
      items.push({
        id: 'save-md',
        label: t('messageList.saveMarkdownMenu'),
        icon: <Download className="w-4 h-4" />,
        onSelect: () => downloadMessageMarkdown(msg),
      });
    }

    items.push({
      id: 'delete-message',
      label: msg.isError ? t('messageList.deleteErrorMenu') : t('messageList.deleteMessage'),
      icon: <Trash2 className="w-4 h-4" />,
      destructive: true,
      dividerBefore: items.length > 0,
      onSelect: () => onDeleteMessage(msg.id),
    });

    const timeLabel = new Date(msg.createdAt).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });

    const rawUserSender = msg.senderName?.trim() || userProfile.userName;
    const resolvedUserTitle =
      !rawUserSender || rawUserSender === DEFAULT_USER_NAME
        ? t('messageList.yourMessageTitle')
        : rawUserSender;

    setContextMenu({
      messageId: msg.id,
      state: {
        x,
        y,
        mode,
        title:
          msg.role === 'user'
            ? resolvedUserTitle
            : msg.isError
            ? t('messageList.errorTitle')
            : simpleMode
            ? formatAssistantHeaderLabel(msg)
            : msg.modelLabel || formatAssistantHeaderLabel(msg),
        subtitle: timeLabel,
        items,
      },
    });
  };

  const { handlers: longPressHandlers, consumeLongPress } = useTouchLongPress(
    (point, target) => {
      const targetMsg = longPressMessageRef.current;
      if (!targetMsg) return;
      if (targetMsg.type === 'system_notice') {
        const idx = messages.findIndex((m) => m.id === targetMsg.id);
        openSystemNoticeMenu(targetMsg, Math.max(0, idx), point.x, point.y, 'sheet');
        return;
      }
      openMessageMenu(targetMsg, point.x, point.y, 'sheet', target);
    }
  );


  return {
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
  };
}
