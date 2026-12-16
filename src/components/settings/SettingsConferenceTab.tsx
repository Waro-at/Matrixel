import { ConferenceAiPersonaCard } from './ConferenceAiPersonaCard';
import React, { useRef, useState } from 'react';
import { Check, Copy, KeyRound, ShieldCheck, Upload, Users } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { ct } from '../../i18n/translations';
import {
  generateRoomCode,
  getStoredP2PRoomCode,
  p2pSync,
  setStoredP2PRoomCode,
  type P2PStatusSnapshot,
} from '../../services/p2pSync';
import {
  COSMOS_AVATARS,
  DEFAULT_USER_AVATAR,
  DEFAULT_USER_NAME,
  resizeAvatarImageToDataUrl,
  sanitizeUserName,
  type LocalUserProfile,
} from '../../constants/avatars';

export interface SettingsConferenceTabProps {
  isOpen: boolean;
  p2pStatus: P2PStatusSnapshot;
  userProfile: LocalUserProfile;
  matrixelDeviceId: string;
  onUpdateUserProfile: (next: LocalUserProfile) => void;
  activeConversationId: string | null;
  activeConversationTitle?: string;
  onStartConferenceForActiveChat: (roomCode: string, asHost?: boolean) => Promise<void>;
  onStopConference: () => void;
}

export const SettingsConferenceTab: React.FC<SettingsConferenceTabProps> = ({
  isOpen,
  p2pStatus,
  userProfile,
  matrixelDeviceId,
  onUpdateUserProfile,
  activeConversationId,
  activeConversationTitle,
  onStartConferenceForActiveChat,
  onStopConference,
}) => {
  const { language, t } = useTranslation();
  void t;

  const [p2pRoomInput, setP2pRoomInput] = useState<string>(
    () => p2pSync.getStatus().roomCode || getStoredP2PRoomCode() || ''
  );
  const [p2pConnectBusy, setP2pConnectBusy] = useState(false);
  const [p2pFeedback, setP2pFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [p2pManualOfferOut, setP2pManualOfferOut] = useState('');
  const [p2pManualRemoteIn, setP2pManualRemoteIn] = useState('');
  const [p2pManualAnswerOut, setP2pManualAnswerOut] = useState('');
  const [p2pManualBusy, setP2pManualBusy] = useState(false);
  const [p2pManualCopiedKey, setP2pManualCopiedKey] = useState<string | null>(null);
  const [confNameInput, setConfNameInput] = useState<string>(() => userProfile.userName);
  const [showCosmosPicker, setShowCosmosPicker] = useState(false);
  const [deviceIdCopied, setDeviceIdCopied] = useState(false);
  const [confAvatarUploading, setConfAvatarUploading] = useState(false);
  const confAvatarFileRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setConfNameInput(userProfile.userName);
  }, [userProfile.userName, isOpen]);

  React.useEffect(() => {
    if (p2pStatus.roomCode) {
      setP2pRoomInput((prev) => (prev.trim() ? prev : p2pStatus.roomCode || ''));
    }
  }, [p2pStatus.roomCode]);

  const commitConferenceProfileName = (rawName: string) => {
    const clean = sanitizeUserName(rawName);
    setConfNameInput(clean);
    if (clean !== userProfile.userName) {
      onUpdateUserProfile({
        ...userProfile,
        userName: clean,
      });
    }
  };

  const handleSelectConferenceAvatar = (avatarPath: string) => {
    onUpdateUserProfile({
      ...userProfile,
      userName: sanitizeUserName(confNameInput),
      userAvatar: avatarPath,
    });
  };

  const handleUploadConferenceAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setConfAvatarUploading(true);
    try {
      const dataUrl = await resizeAvatarImageToDataUrl(file);
      onUpdateUserProfile({
        ...userProfile,
        userName: sanitizeUserName(confNameInput),
        userAvatar: dataUrl,
      });
      setShowCosmosPicker(false);
    } catch {
      // Ignore invalid image error
    } finally {
      setConfAvatarUploading(false);
    }
  };

  const handleCopyDeviceId = async () => {
    if (!matrixelDeviceId) return;
    try {
      await navigator.clipboard.writeText(matrixelDeviceId);
      setDeviceIdCopied(true);
      window.setTimeout(() => setDeviceIdCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleConnectP2PRoom = async (e?: React.FormEvent, asHost = true) => {
    if (e) e.preventDefault();
    commitConferenceProfileName(confNameInput);
    const targetCode = p2pRoomInput.trim() || generateRoomCode();
    setP2pRoomInput(targetCode);
    setStoredP2PRoomCode(targetCode);
    setP2pConnectBusy(true);
    setP2pFeedback(null);
    try {
      await onStartConferenceForActiveChat(targetCode, asHost);
      setP2pFeedback({
        ok: true,
        message: ct(language, 'confRoomActiveToast', { room: targetCode }),
      });
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confStartError'),
      });
    } finally {
      setP2pConnectBusy(false);
    }
  };

  const handleDisconnectP2PRoom = () => {
    onStopConference();
    setP2pFeedback(null);
  };

  const handleCreateManualP2POffer = async () => {
    setP2pManualBusy(true);
    setP2pFeedback(null);
    try {
      const code = await p2pSync.createManualOffer();
      setP2pManualOfferOut(code);
      setP2pManualAnswerOut('');
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confManualError'),
      });
    } finally {
      setP2pManualBusy(false);
    }
  };

  const handleApplyManualP2PCode = async () => {
    const raw = p2pManualRemoteIn.trim();
    if (!raw) return;
    setP2pManualBusy(true);
    setP2pFeedback(null);
    try {
      if (p2pManualOfferOut) {
        await p2pSync.completeManualHandshake(raw);
        setP2pManualRemoteIn('');
        setP2pManualOfferOut('');
        setP2pFeedback({
          ok: true,
          message: ct(language, 'confManualDoneToast'),
        });
      } else {
        const answerCode = await p2pSync.acceptManualOffer(raw);
        setP2pManualAnswerOut(answerCode);
        setP2pManualRemoteIn('');
        setP2pFeedback({
          ok: true,
          message: ct(language, 'confManualAnswerToast'),
        });
      }
    } catch (err) {
      setP2pFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : ct(language, 'confManualError'),
      });
    } finally {
      setP2pManualBusy(false);
    }
  };

  const handleCopyManualP2PCode = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setP2pManualCopiedKey(key);
      window.setTimeout(() => {
        setP2pManualCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div data-hebamme="konferenz" data-hebamme-spot="set-conf-overview" className="space-y-4 rounded-2xl p-1 -m-1">
              {/* a) Kurze Erklärung Box oben */}
              <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/30 p-4 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 mt-0.5 shrink-0 text-[var(--lumina-accent-text)]" />
                  <p className="text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {ct(language, 'confDesc')}
                  </p>
                </div>
              </div>

              {/* b) Meine Konferenz-Identität (Visitenkarte) */}
              <div data-hebamme-spot="set-conf-identity" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confIdentityTitle')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confIdentityHint')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDeviceId()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 hover:bg-[var(--lumina-accent-soft)] px-2.5 py-1 text-xs font-mono font-semibold text-[var(--lumina-accent-soft-fg)] transition-colors"
                    title={ct(language, 'confCopyIdTitle')}
                  >
                    <span>ID: {matrixelDeviceId}</span>
                    {deviceIdCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 opacity-80" />
                    )}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5 rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3">
                  <img
                    src={userProfile.userAvatar || DEFAULT_USER_AVATAR}
                    alt={confNameInput || DEFAULT_USER_NAME}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                    }}
                    className="w-14 h-14 rounded-full object-cover border-2 border-amber-400/70 shadow-sm bg-[#0f172a] shrink-0"
                  />
                  <div className="flex-1 w-full space-y-1.5">
                    <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confYourName')}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={48}
                        value={confNameInput}
                        onChange={(e) => setConfNameInput(e.target.value)}
                        onBlur={() => commitConferenceProfileName(confNameInput)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitConferenceProfileName(confNameInput);
                          }
                        }}
                        placeholder={ct(language, 'confNamePlaceholder')}
                        className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCosmosPicker((prev) => !prev)}
                        className="min-h-[38px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      >
                        <span>
                          {showCosmosPicker
                            ? ct(language, 'confHideAvatars')
                            : ct(language, 'confChangeAvatar')}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {showCosmosPicker && (
                  <div className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {ct(language, 'confChooseAvatarHint')}
                      </span>
                      <input
                        ref={confAvatarFileRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleUploadConferenceAvatar(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={confAvatarUploading}
                        onClick={() => confAvatarFileRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/12 px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                      >
                        <Upload className="w-3 h-3" />
                        <span>
                          {confAvatarUploading
                            ? ct(language, 'confLoading')
                            : ct(language, 'confCustomImage')}
                        </span>
                      </button>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {COSMOS_AVATARS.map((item) => {
                        const selected = userProfile.userAvatar === item.path;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectConferenceAvatar(item.path)}
                            className={`flex flex-col items-center gap-1 rounded-xl p-1.5 border transition-all ${
                              selected
                                ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50'
                                : 'border-black/8 dark:border-white/10 hover:bg-black/4 dark:hover:bg-white/5'
                            }`}
                          >
                            <img
                              src={item.path}
                              alt={item.label}
                              className="w-9 h-9 rounded-full object-cover bg-[#0f172a]"
                            />
                            <span className="text-[10px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-full">
                              {item.label.split('-').pop()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* c) Konferenz-Raum Steuerung (🫏 P2P Direkt-Tunnel) */}
              <div data-hebamme-spot="set-conf-room" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confRoomTitle')}
                    </div>
                    <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {activeConversationId
                        ? ct(language, 'confSharedSingleChat', {
                            title:
                              activeConversationTitle ||
                              ct(language, 'confCurrentChatFallback'),
                          })
                        : ct(language, 'confAutoOpenHint')}
                    </div>
                  </div>

                  {p2pStatus.connectedPeers.length > 0 ? (
                    <span className="inline-flex items-center rounded-lg bg-emerald-500/12 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {ct(language, 'confConnectedBadge', {
                        count: p2pStatus.connectedPeers.length + 1,
                      })}
                    </span>
                  ) : p2pStatus.connectionState === 'signaling' ||
                    p2pStatus.connectionState === 'connecting' ? (
                    <span className="inline-flex items-center rounded-lg bg-amber-500/12 border border-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                      {ct(language, 'confWaitingRoomBadge', {
                        room: p2pStatus.roomCode || '',
                      })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-lg bg-black/5 dark:bg-white/8 border border-black/10 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confInactiveBadge')}
                    </span>
                  )}
                </div>

                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3 py-2.5 flex items-start gap-2 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{ct(language, 'confE2eeInfo')}</span>
                </div>

                <form
                  onSubmit={(e) => void handleConnectP2PRoom(e)}
                  className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3.5 space-y-3"
                >
                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {ct(language, 'confRoomCodeLabel')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const code = generateRoomCode();
                          setP2pRoomInput(code);
                          setStoredP2PRoomCode(code);
                        }}
                        className="text-[11px] font-medium text-[var(--lumina-accent-text)] hover:underline"
                      >
                        {ct(language, 'confSuggestCode')}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={p2pRoomInput}
                      onChange={(e) => {
                        setP2pRoomInput(e.target.value);
                        setStoredP2PRoomCode(e.target.value);
                      }}
                      placeholder={ct(language, 'confRoomPlaceholder')}
                      autoComplete="off"
                      className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] px-3.5 py-2 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                    />
                  </label>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="submit"
                      disabled={p2pConnectBusy}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <span>
                        {p2pConnectBusy
                          ? ct(language, 'confConnectingBtn')
                          : '👑 ' + ct(language, 'confHostShareBtn')}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={p2pConnectBusy}
                      onClick={() => void handleConnectP2PRoom(undefined, false)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-600/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <span>🚪 {ct(language, 'confGuestJoinBtn')}</span>
                    </button>

                    {(p2pStatus.connectionState !== 'disconnected' || Boolean(p2pStatus.roomCode)) && (
                      <button
                        type="button"
                        onClick={handleDisconnectP2PRoom}
                        className="min-h-[42px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors"
                      >
                        <span>{ct(language, 'confStopBtn')}</span>
                      </button>
                    )}
                  </div>
                </form>

                {/* Live-Liste der aktuell anwesenden Teilnehmer im Raum */}
                <div data-hebamme-spot="set-conf-peers" className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {ct(language, 'confParticipants')}
                    </span>
                    <span className="text-[11px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                      {p2pStatus.roomCode || p2pStatus.connectedPeers.length > 0
                        ? ct(language, 'confInRoomCount', {
                            count: p2pStatus.connectedPeers.length + 1,
                          })
                        : ct(language, 'confOffline')}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {/* Eigene Karte */}
                    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-black/8 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] px-3 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={userProfile.userAvatar || DEFAULT_USER_AVATAR}
                          alt={userProfile.userName}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                          }}
                          className="w-8 h-8 rounded-full object-cover border border-amber-400/60 bg-[#0f172a] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                              {userProfile.userName || DEFAULT_USER_NAME}
                            </span>
                            <span className="text-[10px] font-medium text-[var(--lumina-accent-text)]">
                              ({ct(language, 'confYou')})
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center rounded-md border border-black/10 dark:border-white/12 bg-white/80 dark:bg-black/28 px-2 py-0.5 text-[11px] font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {matrixelDeviceId}
                      </span>
                    </div>

                    {/* Verbundene Konferenz-Teilnehmer */}
                    {p2pStatus.connectedPeers.map((peer) => {
                      const peerName =
                        peer.senderName ||
                        peer.displayName ||
                        ct(language, 'confPeerFallback');
                      const peerAvatar =
                        peer.senderAvatar || peer.avatar || DEFAULT_USER_AVATAR;
                      const peerDevId = peer.senderDeviceId || 'MX-????';
                      return (
                        <div
                          key={peer.peerId}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={peerAvatar}
                              alt={peerName}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = DEFAULT_USER_AVATAR;
                              }}
                              className="w-8 h-8 rounded-full object-cover border border-emerald-500/50 bg-[#0f172a] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                  {peerName}
                                </span>
                                <span className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6]">
                                  {peer.transport === 'webrtc' ? 'WebRTC' : 'E2EE-Relay'}
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {peerDevId}
                          </span>
                        </div>
                      );
                    })}

                    {p2pStatus.connectedPeers.length === 0 && (
                      <div className="rounded-xl border border-dashed border-black/12 dark:border-white/12 px-3 py-2.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                        {p2pStatus.roomCode
                          ? ct(language, 'confWaitingPeers', { room: p2pStatus.roomCode })
                          : ct(language, 'confNoPeersYet')}
                      </div>
                    )}
                  </div>
                </div>

                {p2pStatus.activeTransfers.length > 0 && (
                  <div className="space-y-1.5">
                    {p2pStatus.activeTransfers.map((tr) => (
                      <div
                        key={tr.transferId}
                        className="rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 px-3 py-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                            {tr.direction === 'send' ? '↑ ' : '↓ '}
                            {tr.fileName}
                          </span>
                          <span className="font-mono text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
                            {tr.progress}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                          <svg
                            className="w-full h-1.5 block text-[var(--lumina-accent)]"
                            aria-hidden="true"
                          >
                            <rect
                              x="0"
                              y="0"
                              width={`${Math.max(0, Math.min(100, tr.progress))}%`}
                              height="100%"
                              rx="3"
                              fill="currentColor"
                            />
                          </svg>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(p2pFeedback || p2pStatus.lastError) && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      p2pStatus.lastError || (p2pFeedback && !p2pFeedback.ok)
                        ? 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {p2pStatus.lastError || p2pFeedback?.message}
                  </div>
                )}

                {/* Optionaler manueller Serverless-Handshake (100% ohne Broker) */}
                <details data-hebamme-spot="set-conf-manual" className="group rounded-xl border border-black/8 dark:border-white/8 bg-white/80 dark:bg-black/28 p-3">
                  <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] select-none list-none">
                    <span className="inline-flex items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
                      <span>{ct(language, 'confManualTitle')}</span>
                    </span>
                    <span className="text-[11px] font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                      <span className="group-open:hidden">{t('common.show')}</span>
                      <span className="hidden group-open:inline">{t('common.hide')}</span>
                    </span>
                  </summary>

                  <div className="mt-3 pt-3 border-t border-black/8 dark:border-white/8 space-y-2.5">
                    <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                      {ct(language, 'confManualDesc')}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={p2pManualBusy}
                        onClick={() => void handleCreateManualP2POffer()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                      >
                        <span>{ct(language, 'confManualCreateInvite')}</span>
                      </button>

                      {p2pManualOfferOut && (
                        <button
                          type="button"
                          onClick={() => void handleCopyManualP2PCode('offer', p2pManualOfferOut)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-90"
                        >
                          {p2pManualCopiedKey === 'offer' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {p2pManualCopiedKey === 'offer'
                              ? ct(language, 'confManualCopied')
                              : ct(language, 'confManualCopyInvite')}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={p2pManualRemoteIn}
                        onChange={(e) => setP2pManualRemoteIn(e.target.value)}
                        placeholder={
                          p2pManualOfferOut
                            ? ct(language, 'confManualAnswerPlaceholder')
                            : ct(language, 'confManualOfferPlaceholder')
                        }
                        className="flex-1 min-h-[38px] rounded-xl border border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] px-3 py-1.5 text-xs font-mono text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <button
                        type="button"
                        disabled={p2pManualBusy || !p2pManualRemoteIn.trim()}
                        onClick={() => void handleApplyManualP2PCode()}
                        className="min-h-[38px] shrink-0 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
                      >
                        {p2pManualOfferOut
                          ? ct(language, 'confManualCompleteBtn')
                          : ct(language, 'confManualGenerateAnswerBtn')}
                      </button>
                    </div>

                    {p2pManualAnswerOut && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate font-mono">
                          {p2pManualAnswerOut}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyManualP2PCode('answer', p2pManualAnswerOut)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium hover:opacity-90"
                        >
                          {p2pManualCopiedKey === 'answer' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{ct(language, 'confManualCopy')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </details>
                <ConferenceAiPersonaCard p2pStatus={p2pStatus} localUserName={userProfile?.userName} />
              </div>
            </div>
  );
};
