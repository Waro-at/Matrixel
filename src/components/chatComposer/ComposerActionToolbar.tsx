import { Capacitor } from '@capacitor/core';
import { defaultMxDateiDialog } from '../../modules/fileManager/MxDateiDialog';
import type { ComposerCloudMeta } from './ChatComposerTypes';
import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import {
  BookOpen,
  Brain,
  ClipboardPaste,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  Paperclip,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MxSelect } from '../../core/ui';
import { ComposerProjectAccessToggle } from '../chat/ComposerProjectAccessToggle';
import { ComposerChatTerminalLockToggle } from '../chat/ComposerChatTerminalLockToggle';
import { setManualHelpActive } from '../../utils/systemManualMemory';
import { p2pSync } from '../../services/p2pSync';
import type { ComposerThinkingSelection, WebSearchDepth } from '../ChatComposer';
import type { ThinkingMode } from '../../types/chat';

export interface ComposerActionToolbarProps {
  conversationId?: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  handleFiles: (files: FileList | File[] | null) => Promise<void>;
  attachMenuOpen: boolean;
  setAttachMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handlePasteFromContextMenu: () => Promise<void>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  emojiPickerOpen: boolean;
  setEmojiPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  simpleMode?: boolean;
  isNoAiMode: boolean;
  isGeminiDirectModel: boolean;
  hebammeActiveSpot?: string | null;
  imageMode: boolean;
  setImageMode: React.Dispatch<React.SetStateAction<boolean>>;
  isListening: boolean;
  isTranscribing: boolean;
  toggleVoice: () => void;
  autoSpeak: boolean;
  isSpeakingAny: boolean;
  onToggleAutoSpeak?: () => void;
  manualHelpOn: boolean;
  allowArchiveAccess: boolean;
  onToggleArchive?: () => void;
  webEnabled: boolean;
  webSearchDepth: WebSearchDepth;
  onToggleWeb?: () => void;
  onChangeWebSearch?: (enabled: boolean, depth: WebSearchDepth) => void;
  webSearchOptions: Array<{
    id: string;
    enabled: boolean;
    depth: WebSearchDepth;
    label: string;
    shortLabel: string;
    description: string;
  }>;
  activeProfile: { provider: string };
  activeCloudMeta: ComposerCloudMeta;
  effectiveThinkingSelection: ComposerThinkingSelection;
  thinkingModeOptions: Array<{
    id: ComposerThinkingSelection;
    label: string;
    shortLabel: string;
    description: string;
  }>;
  onChangeThinkingMode?: (mode: ThinkingMode) => void;
  onChangeThinkingSelection?: (val: ComposerThinkingSelection) => void;
  isGenerating?: boolean;
  onUnlockAndSend?: () => void;
  getUnifiedSwitchClass: (isActive: boolean) => string;
  t: ComposerTranslateFn;
}

export const ComposerActionToolbar: React.FC<ComposerActionToolbarProps> = ({
  conversationId,
  fileInputRef,
  textareaRef,
  handleFiles,
  attachMenuOpen,
  setAttachMenuOpen,
  handlePasteFromContextMenu,
  input,
  setInput,
  emojiPickerOpen,
  setEmojiPickerOpen,
  simpleMode,
  isNoAiMode,
  isGeminiDirectModel,
  hebammeActiveSpot,
  imageMode,
  setImageMode,
  isListening,
  isTranscribing,
  toggleVoice,
  autoSpeak,
  isSpeakingAny,
  onToggleAutoSpeak,
  manualHelpOn,
  allowArchiveAccess,
  onToggleArchive,
  webEnabled,
  webSearchDepth,
  onToggleWeb,
  onChangeWebSearch,
  webSearchOptions,
  activeProfile,
  activeCloudMeta,
  effectiveThinkingSelection,
  thinkingModeOptions,
  onChangeThinkingMode,
  onChangeThinkingSelection,
  isGenerating,
  onUnlockAndSend,
  getUnifiedSwitchClass,
  t,
}) => {
  return (
            <div className="flex items-center gap-0.5 sm:gap-1 min-w-full w-max flex-nowrap px-1.5">
              <div className="flex items-center gap-0.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="*/*"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="relative">
              <button data-hebamme-spot="main-cmp-attach"
                type="button"
                onClick={() => {
                  const isNativeMobile = Capacitor.isNativePlatform();
                  if (isNativeMobile) {
                    setAttachMenuOpen((prev) => !prev);
                  } else {
                    void (async () => {
                      const picked = await defaultMxDateiDialog.openFile({
                        title: 'Datei für den Chat auswählen (🔒 Privat geschützt)',
                        forAi: true,
                      });
                      if (picked?.file) {
                        await handleFiles([picked.file]);
                      }
                    })();
                  }
                }}
                className="mx-cmp-icon min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                title={t('composer.attachFileTooltip')}
                aria-label={t('composer.attachFileTooltip')}
              >
                <Paperclip className="w-5 h-5" />
              </button>
              {attachMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAttachMenuOpen(false)} />
                  <div data-mx-modal="window" className="mx-window absolute bottom-12 left-0 z-50 w-64 rounded-2xl bg-white dark:bg-[#1E1F22] border border-black/15 dark:border-white/15 shadow-2xl p-2 space-y-1 text-xs">
                    <div className="flex items-center justify-between px-2 py-1 border-b border-black/10 dark:border-white/10">
                      <span className="font-bold text-gray-700 dark:text-gray-200">📎 Anhang hinzufügen</span>
                      <button
                        type="button"
                        onClick={() => setAttachMenuOpen(false)}
                        className="px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold"
                      >
                        ✕ Zurück
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        p2pSync.enterFilePickerOrBackgroundGrace(180_000, true);
                        fileInputRef.current?.click();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 font-medium text-gray-800 dark:text-gray-100 flex items-center gap-2"
                    >
                      <span>🖼️</span>
                      <span>Bild oder Datei auswählen…</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        void handlePasteFromContextMenu();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 font-medium text-gray-800 dark:text-gray-100 flex items-center gap-2"
                    >
                      <span>📋</span>
                      <span>Aus Zwischenablage einfügen</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setEmojiPickerOpen((prev) => !prev)}
                className={
                  'mx-cmp-icon min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center transition-colors ' +
                  (emojiPickerOpen
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8')
                }
                title="Smileys & Emojis einfügen (😊)"
                aria-label="Smileys & Emojis einfügen"
              >
                <span className="text-[18px] leading-none select-none">😊</span>
              </button>
              {emojiPickerOpen && (
                <div data-mx-modal="window" className="mx-window absolute bottom-12 left-0 z-50 w-72 sm:w-80 rounded-2xl bg-white dark:bg-[#1E1F22] border border-black/15 dark:border-white/15 shadow-2xl p-2.5">
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-black/10 dark:border-white/10 px-1">
                    <span className="text-xs font-bold text-gray-700 dark:text-gray-200">😊 Smileys & Emojis</span>
                    <button
                      type="button"
                      onClick={() => setEmojiPickerOpen(false)}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Schließen"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto p-0.5">
                    {[
                      '😊','😄','😂','🤣','🥰','😍','😘','🤗',
                      '😎','🤩','🤔','😉','🥳','😇','🙃','😴',
                      '❤️','💘','💖','💕','🌸','🌺','🌷','🌹',
                      '🦉','🐕','🐾','🦋','✨','🔥','⭐','🌈',
                      '👍','👏','🙌','🙏','💪','🎉','🎨','🚀',
                      '💡','📌','✅','☕','🍀','💎','👑','🎶'
                    ].map((emo) => (
                      <button
                        key={emo}
                        type="button"
                        onClick={() => {
                          const el = textareaRef.current;
                          if (el) {
                            const start = el.selectionStart ?? input.length;
                            const end = el.selectionEnd ?? input.length;
                            const nextVal = input.slice(0, start) + emo + input.slice(end);
                            setInput(nextVal);
                            setTimeout(() => {
                              el.focus();
                              const pos = start + emo.length;
                              el.setSelectionRange(pos, pos);
                            }, 10);
                          } else {
                            setInput((prev) => prev + emo);
                          }
                        }}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-lg hover:bg-black/8 dark:hover:bg-white/10 active:scale-90 transition"
                      >
                        {emo}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {((!simpleMode && !isNoAiMode && isGeminiDirectModel) || hebammeActiveSpot === 'main-cmp-imgmode') && (
              <button data-hebamme-spot="main-cmp-imgmode"
                type="button"
                onClick={() => setImageMode((prev) => !prev)}
                className={'mx-cmp-icon min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center transition-colors ' + (imageMode ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]' : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8')}
                title={t('composer.imageModeTitle')}
                aria-label={t('composer.imageModeAria')}
                aria-pressed={imageMode}
              >
                <ImagePlus className="w-5 h-5 shrink-0" />
              </button>
            )}

            <button data-hebamme-spot="main-cmp-mic"
              type="button"
              onClick={toggleVoice}
              disabled={isTranscribing}
              className={`mx-cmp-icon min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center transition-colors ${
                isListening
                  ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400 ring-2 ring-rose-500/35'
                  : isTranscribing
                  ? 'text-[var(--lumina-accent-text)] opacity-80'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/6 dark:hover:bg-white/8'
              }`}
              title={
                isTranscribing
                  ? t('composer.voiceTranscribing')
                  : isListening
                  ? t('composer.voiceStop')
                  : t('composer.voiceStart')
              }
              aria-label={isListening ? t('composer.voiceStop') : t('composer.voiceStart')}
              aria-pressed={isListening}
            >
              {isTranscribing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isListening ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>
          </div>

              <div className="flex items-center gap-1 shrink-0 sm:ml-auto">
            {/* Schalter 0: 🔊 Antworten automatisch vorlesen (Ein-Klick-Toggle, auch in Einfach-Ansicht) */}
            {((!isNoAiMode && onToggleAutoSpeak) || hebammeActiveSpot === 'main-cmp-speak') && (
              <button
                type="button"
                data-hebamme="composer-speaker" data-hebamme-spot="main-cmp-speak"
                onClick={onToggleAutoSpeak}
                className={
                  getUnifiedSwitchClass(autoSpeak || isSpeakingAny) +
                  ' justify-center min-w-[40px]' +
                  (isSpeakingAny ? ' matrixel-conf-breathe' : '')
                }
                title={
                  autoSpeak
                    ? '🔊 Vorlesen ist EIN (Klicken zum Stummschalten)'
                    : '🔇 Antworten automatisch vorlesen einschalten'
                }
                aria-label="Antworten automatisch vorlesen umschalten"
                aria-pressed={autoSpeak}
              >
                {autoSpeak || isSpeakingAny ? (
                  <Volume2 className="w-4 h-4 shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 shrink-0 opacity-75" />
                )}
              </button>
            )}

            {!simpleMode && !isNoAiMode && (
              <button
                type="button"
                onClick={() => setManualHelpActive(!manualHelpOn)}
                className={getUnifiedSwitchClass(manualHelpOn) + ' justify-center min-w-[40px]'}
                title={
                  manualHelpOn
                    ? 'Matrixel-Handbuch im Prompt ist AKTIV (klicken zum Ausschalten)'
                    : 'Matrixel-Handbuch für gezielte App-Fragen zuschalten (?)'
                }
                aria-pressed={manualHelpOn}
              >
                <span className="text-[15px] font-bold leading-none select-none">?</span>
              </button>
            )}

            {/* Schalter 1: 📖 Archiv (Ein-Klick-Toggle) */}
            {((!simpleMode && !isNoAiMode && onToggleArchive) || hebammeActiveSpot === 'main-cmp-archive') && (
              <button data-hebamme-spot="main-cmp-archive"
                type="button"
                onClick={onToggleArchive}
                className={getUnifiedSwitchClass(allowArchiveAccess) + ' justify-center min-w-[40px]'}
                title={
                  allowArchiveAccess
                    ? t('composer.archiveOnTitle')
                    : t('composer.archiveOffTitle')
                }
                aria-label={t('composer.archiveToggleAria')}
                aria-pressed={allowArchiveAccess}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
              </button>
            )}

            {/* Schalter 2: 🌐 Web-Suche (MxSelect) */}
            {((!simpleMode &&
              !isNoAiMode &&
              !imageMode &&
              activeCloudMeta?.category !== 'image' &&
              (onChangeWebSearch || onToggleWeb)) ||
              hebammeActiveSpot === 'main-cmp-web') && (
                <div data-hebamme-spot="main-cmp-web" className="shrink-0">
                  <MxSelect
                    value={
                      (
                        webSearchOptions.find((o) =>
                          !webEnabled ? o.id === 'off' : o.enabled && o.depth === webSearchDepth
                        ) ?? webSearchOptions[0]
                      ).id
                    }
                    options={webSearchOptions.map((opt) => ({
                      value: opt.id,
                      label: opt.label,
                      shortLabel: opt.shortLabel,
                      subtitle: opt.description,
                    }))}
                    onChange={(nextId) => {
                      const opt = webSearchOptions.find((o) => o.id === nextId);
                      if (!opt) return;
                      if (onChangeWebSearch) {
                        onChangeWebSearch(opt.enabled, opt.depth);
                      } else if (onToggleWeb && opt.enabled !== webEnabled) {
                        onToggleWeb();
                      }
                    }}
                    leadingIcon={<Globe className="w-4 h-4 shrink-0" />}
                    headerLabel={t('composer.webSearchLabel')}
                    activeState={Boolean(webEnabled)}
                    align="right"
                    triggerTooltip={
                      activeCloudMeta
                        ? webEnabled
                          ? t('composer.webCloudOnTitle')
                          : t('composer.webCloudOffTitle')
                        : webEnabled
                        ? t('composer.webLocalOnTitle')
                        : t('composer.webLocalOffTitle')
                    }
                  />
                </div>
              )}

            {/* Schalter 3: 🧠 Thinking-Level (MxSelect) */}
            {((!simpleMode &&
              !isNoAiMode &&
              activeProfile.provider === 'gemini' &&
              !imageMode &&
              activeCloudMeta?.category !== 'image' &&
              activeCloudMeta?.supportsThinking) ||
              hebammeActiveSpot === 'main-cmp-thinking') && (
                <div data-hebamme-spot="main-cmp-thinking" className="shrink-0">
                  <MxSelect
                    value={effectiveThinkingSelection}
                    options={thinkingModeOptions.map((opt) => ({
                      value: opt.id,
                      label: opt.label,
                      shortLabel: opt.shortLabel,
                      subtitle: opt.description,
                    }))}
                    onChange={(nextId) => {
                      const opt = thinkingModeOptions.find((o) => o.id === nextId);
                      if (!opt) return;
                      if (onChangeThinkingSelection) {
                        onChangeThinkingSelection(opt.id);
                      } else {
                        onChangeThinkingMode?.(
                          opt.id === 'off' || opt.id === 'low' ? 'off_min' : opt.id
                        );
                      }
                    }}
                    leadingIcon={<Brain className="w-4 h-4 shrink-0" />}
                    headerLabel={t('composer.thinkingMenuHeader')}
                    activeState={effectiveThinkingSelection !== 'off'}
                    align="right"
                    triggerTooltip={
                      thinkingModeOptions.find((o) => o.id === effectiveThinkingSelection)?.label ??
                      t('composer.thinkingSelectTitle')
                    }
                  />
                </div>
              )}

            {!simpleMode && !isNoAiMode && (
              <>
                <ComposerProjectAccessToggle getSwitchClass={getUnifiedSwitchClass} />
                <ComposerChatTerminalLockToggle
                  conversationId={conversationId}
                  getSwitchClass={getUnifiedSwitchClass}
                  isGenerating={isGenerating}
                  onUnlockAndSend={onUnlockAndSend}
                />
              </>
            )}

              </div>
            </div>
  );
};
