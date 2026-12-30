import React from 'react';
import {
  ArrowLeftRight,
  MoreVertical,
  RefreshCw,
  X,
} from 'lucide-react';
import type { ChatAttachment, ChatMessage } from '../../types/chat';
import { ct, type TranslationKey } from '../../i18n/translations';
import { DEFAULT_USER_AVATAR, DEFAULT_USER_NAME } from '../../constants/avatars';
import { formatMessageTimestamp } from './ChatMessageExportHelper';
import { ChatAttachmentItem } from './ChatAttachmentItem';
import type { LightboxImageState } from './ChatMediaModals';
import { ChatUserIdentityPopover } from './ChatUserIdentityPopover';

interface LongPressHandlersLike {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
}

interface ChatSystemAndUserMessageProps {
  msg: ChatMessage;
  index: number;
  simpleMode?: boolean;
  isGenerating: boolean;
  showAvatars: boolean;
  highlightedMsgId: string | null;
  language: string;
  locale: string;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  userProfile: { userName: string; userAvatar?: string };
  chatUserName?: string;
  chatUserAvatar?: string;
  onUpdateChatUserIdentity?: (name: string, avatar: string) => void;
  contextMenuMessageId: string | null;
  longPressMessageRef: React.MutableRefObject<ChatMessage | null>;
  longPressHandlers: LongPressHandlersLike;
  consumeLongPress: () => boolean;
  openSystemNoticeMenu: (
    msg: ChatMessage,
    index: number,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet',
  ) => void;
  openMessageMenu: (
    msg: ChatMessage,
    x: number,
    y: number,
    mode: 'auto' | 'cursor' | 'sheet',
    target?: EventTarget | null,
  ) => void;
  onDeleteMessage: (messageId: string) => void;
  onReconnectP2P?: () => void;
  isReconnectingP2P?: boolean;
  handleDownloadAttachment: (att: ChatAttachment) => Promise<void>;
  setLightboxError: (val: boolean) => void;
  setLightboxImage: (img: LightboxImageState | null) => void;
  handleSendImageToWhiteboard: (srcUrl: string, name?: string) => Promise<void>;
  onFetchMissingAttachment?: (msgId: string, attId: string) => Promise<boolean>;
  fetchingAttIds: Record<string, boolean>;
  setFetchingAttIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  missingAttUnavailable: Record<string, boolean>;
  setMissingAttUnavailable: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}

export const ChatSystemAndUserMessage: React.FC<ChatSystemAndUserMessageProps> = ({
  msg,
  index,
  simpleMode,
  isGenerating,
  showAvatars,
  highlightedMsgId,
  language,
  locale,
  t,
  userProfile,
  chatUserName,
  chatUserAvatar,
  onUpdateChatUserIdentity,
  contextMenuMessageId,
  longPressMessageRef,
  longPressHandlers,
  consumeLongPress,
  openSystemNoticeMenu,
  openMessageMenu,
  onDeleteMessage,
  onReconnectP2P,
  isReconnectingP2P,
  handleDownloadAttachment,
  setLightboxError,
  setLightboxImage,
  handleSendImageToWhiteboard,
  onFetchMissingAttachment,
  fetchingAttIds,
  setFetchingAttIds,
  missingAttUnavailable,
  setMissingAttUnavailable,
}) => {
          const [identityAnchor, setIdentityAnchor] = React.useState<DOMRect | null>(null);

          if (msg.type === 'system_notice') {
            const isP2PNotice =
              (msg.id ?? '').startsWith('n-p2p-') ||
              (msg.content ?? '').startsWith('🟢') ||
              (msg.content ?? '').startsWith('🔴');
            if (simpleMode && !isP2PNotice) return null;
            const isP2PDisconnectNotice =
              isP2PNotice &&
              ((msg.content ?? '').startsWith('🔴') ||
                /beendet|getrennt|unterbrochen|abgebrochen|verloren|fehler|disconnected|lost|error/i.test(
                  msg.content
                ));
            const isNoticeMenuOpen = contextMenuMessageId === msg.id;
            return (
              <div
                key={msg.id}
                data-mx-msg-id={msg.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openSystemNoticeMenu(msg, index, e.clientX, e.clientY, 'auto');
                }}
                onPointerDown={(e) => {
                  longPressMessageRef.current = msg;
                  longPressHandlers.onPointerDown(e);
                }}
                onPointerMove={longPressHandlers.onPointerMove}
                onPointerUp={longPressHandlers.onPointerUp}
                onPointerCancel={longPressHandlers.onPointerCancel}
                className="group flex items-center gap-3 py-1.5 select-none cursor-context-menu"
                role="status"
                title={t('messageList.noticeRowTitle')}
              >
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
                <div
                  className={`inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] tabular-nums shadow-xs transition-all ${
                    isNoticeMenuOpen
                      ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/80 ring-2 ring-[var(--lumina-accent)]/30'
                      : isP2PDisconnectNotice
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                      : 'border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 group-hover:border-[var(--lumina-accent)]/60'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                  <span className="text-center">
                    {formatMessageTimestamp(msg.createdAt, locale)} · {msg.content}
                  </span>
                  {isP2PDisconnectNotice && onReconnectP2P && (
                    <button
                      type="button"
                      disabled={isReconnectingP2P}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onReconnectP2P();
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold shadow-xs disabled:opacity-65 transition-colors shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 shrink-0 ${isReconnectingP2P ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isReconnectingP2P
                          ? ct(language, 'confConnectingBtn')
                          : ct(language, 'confReconnectBtn')}
                      </span>
                    </button>
                  )}
                  {!isGenerating && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteMessage(msg.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="ml-0.5 -mr-1 inline-flex items-center justify-center w-5 h-5 rounded-md text-[#5F6368] dark:text-[#9AA0A6] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 hover:text-rose-600 dark:hover:text-rose-400 transition-all"
                      title={t('messageList.deleteNoticeAria')}
                      aria-label={t('messageList.deleteNoticeAria')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="h-px flex-1 bg-[var(--lumina-accent)]/35" />
              </div>
            );
          }

          const isMenuOpenForThis = contextMenuMessageId === msg.id;

          if (msg.role === 'user') {
            const rawUserName =
              chatUserName?.trim() || msg.senderName?.trim() || userProfile.userName || DEFAULT_USER_NAME;
            const displayUserName =
              rawUserName === DEFAULT_USER_NAME ? t('profile.userFallback') : rawUserName;
            const displayUserAvatar =
              chatUserAvatar?.trim() || msg.senderAvatar?.trim() || userProfile.userAvatar || DEFAULT_USER_AVATAR;
            const hasChatIdentityOverride = Boolean(chatUserName?.trim() || chatUserAvatar?.trim());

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
                className={"group flex justify-end items-start gap-2.5 sm:gap-3 rounded-3xl transition-all duration-500 " + (highlightedMsgId === msg.id ? "ring-2 ring-amber-400 bg-amber-400/10 p-1.5 -m-1.5" : "")}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    openMessageMenu(msg, rect.left - 220, rect.bottom + 4, 'auto');
                  }}
                  className={`mt-5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/6 dark:hover:bg-white/8 transition-opacity shrink-0 ${
                    isMenuOpenForThis
                      ? 'opacity-100'
                      : 'opacity-60 lg:opacity-35 lg:group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                  title={t('messageList.messageOptionsTitle')}
                  aria-label={t('messageList.messageOptionsTitle')}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                <div
                  className={`${
                    showAvatars
                      ? 'max-w-[78%] sm:max-w-[72%]'
                      : 'max-w-[86%] sm:max-w-[80%]'
                  } min-w-0 flex flex-col items-end space-y-1.5 rounded-3xl transition-shadow ${
                    isMenuOpenForThis ? 'ring-2 ring-[var(--lumina-accent)]/45' : ''
                  }`}
                >
                  <div className="px-1.5 flex items-center justify-end gap-1.5 flex-wrap text-xs sm:text-[13px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {msg.isPrivateWhisper && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-200">
                        🔒 Nur für dich sichtbar
                      </span>
                    )}
                    <span>{displayUserName}</span>
                    {msg.senderDeviceId && (
                      <span className="inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-black/4 dark:bg-white/6 px-1.5 py-0.5 text-[10px] font-mono font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {msg.senderDeviceId}
                      </span>
                    )}
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap justify-end gap-2">
                      {msg.attachments.map((att) => (
                        <ChatAttachmentItem
                          key={att.id}
                          att={att}
                          role="user"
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
                    <div className="rounded-3xl rounded-tr-lg bg-[var(--lumina-surface)] px-5 py-3 text-[15px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] whitespace-pre-wrap max-w-full break-words [overflow-wrap:anywhere]">
                      {msg.content}
                    </div>
                  )}
                </div>

                {showAvatars && (
                  <button
                    type="button"
                    title="Anzeigename & Avatar für dieses Gespräch wählen"
                    onClick={(e) => {
                      if (!onUpdateChatUserIdentity) return;
                      e.stopPropagation();
                      setIdentityAnchor(e.currentTarget.getBoundingClientRect());
                    }}
                    onContextMenu={(e) => {
                      if (!onUpdateChatUserIdentity) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setIdentityAnchor(e.currentTarget.getBoundingClientRect());
                    }}
                    className="mt-0.5 rounded-full shrink-0 focus:outline-none hover:ring-2 hover:ring-[var(--lumina-accent)] transition-all cursor-pointer"
                  >
                    <img
                      src={displayUserAvatar}
                      alt={displayUserName}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                      }}
                      className="w-10 h-10 rounded-full object-cover border-2 border-amber-400/60 shadow-md bg-[#0f172a]"
                    />
                  </button>
                )}
                {identityAnchor && onUpdateChatUserIdentity && (
                  <ChatUserIdentityPopover
                    anchorRect={identityAnchor}
                    initialName={displayUserName}
                    initialAvatar={displayUserAvatar}
                    defaultName={userProfile.userName || DEFAULT_USER_NAME}
                    defaultAvatar={userProfile.userAvatar || DEFAULT_USER_AVATAR}
                    hasOverride={hasChatIdentityOverride}
                    t={(k) => t(k)}
                    onApply={(n, a) => onUpdateChatUserIdentity(n, a)}
                    onResetToDefault={() => onUpdateChatUserIdentity('', '')}
                    onClose={() => setIdentityAnchor(null)}
                  />
                )}
              </div>
            );
          }

  return null;
};
