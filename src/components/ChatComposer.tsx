import { useComposerRuntimeSync } from './chatComposer/useComposerRuntimeSync';
import { useComposerLifecycleEffects } from './chatComposer/useComposerLifecycleEffects';
import React, { useEffect, useRef, useState } from 'react';
import { ComposerAttachmentStrip } from './chatComposer/ComposerAttachmentStrip';
import { ComposerFooterBar } from './chatComposer/ComposerFooterBar';
import { ComposerSendControls } from './chatComposer/ComposerSendControls';
import { buildComposerOptions } from './chatComposer/ComposerOptionsHelper';
import { ComposerStatusBanners } from './chatComposer/ComposerStatusBanners';
import { ComposerActionToolbar } from './chatComposer/ComposerActionToolbar';
import { useComposerAttachmentsAndDrop } from './chatComposer/useComposerAttachmentsAndDrop';
import { useComposerVoiceDictation } from './chatComposer/useComposerVoiceDictation';
import { useComposerContextMenuAndSpellcheck } from './chatComposer/useComposerContextMenuAndSpellcheck';
import { useComposerSubmitHandlers } from './chatComposer/useComposerSubmitHandlers';
import { defaultModelCapabilityRegistry } from '../core/models/ModelCapabilityRegistry';
import { defaultModelCapabilityHydrator } from '../core/models/ModelCapabilityHydrator';
import { EingabeSprungLeiste } from './composer/EingabeSprungLeiste';
import {
  type SpeechRecognitionInstanceLike,
  type MicIssueKind,
  inferAudioMimeType,
  loadDraftText,
  saveDraftText,
} from './chatComposer/ChatComposerSpeechAndDraftHelper';
import { isManualHelpActive, subscribeManualHelpMode } from '../utils/systemManualMemory';
import { getImageCompressionMode, setImageCompressionMode, subscribeImageCompressionMode, type ImageCompressionMode } from '../utils/imageCompressor';
import { ComposerImageCompressionBar } from './chat/ComposerImageCompressionBar';
import { getMemoryBlocksLimit, subscribeMemoryBlocksLimit, type MemoryBlocksLimit } from '../services/memoryService';
import { loadComposerWarnerPrefs, subscribeComposerWarnerPrefs, type ComposerWarnerPrefs } from '../utils/composerWarners';
import type { Attachment } from '../types/chat';
import {
  getCloudModelCatalogItem,
} from '../services/llmClient';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { useTranslation } from '../i18n/LanguageContext';
export type { WebSearchDepth, ComposerThinkingSelection, ChatComposerProps } from './chatComposer/ChatComposerTypes';
import type { ChatComposerProps } from './chatComposer/ChatComposerTypes';

export const ChatComposer: React.FC<ChatComposerProps> = ({
  conversationId,
  activeConversation,
  onSend,
  onStop,
  isGenerating,
  activeProfile,
  activeModel,
  thinkingMode,
  onChangeThinkingMode,
  thinkingSelection,
  onChangeThinkingSelection,
  webEnabled = false,
  webSearchDepth = 'fast',
  onToggleWeb,
  onChangeWebSearch,
  allowArchiveAccess = false,
  onToggleArchive,
  autoSpeak = false,
  onToggleAutoSpeak,
  isSpeakingAny = false,
  isCompressingMemory,
  simpleMode = false,
  onOpenSettings,
  quoteInsert,
  onSendWithVisionModel,
  visionTarget,
  visionWarning,
  showWorkbenchToggle = false,
  onSendToWorkbench,
  isWorkbenchRunning = false,
  customCloudModels,
  onOpenMemoryInspector,
}) => {
  const [manualHelpOn, setManualHelpOn] = useState<boolean>(() => isManualHelpActive());
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const composerToolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const [cmpFadeState, setCmpFadeState] = useState<'none' | 'left' | 'right' | 'both'>('none');
  const updateComposerToolbarFade = React.useCallback(() => {
    const el = composerToolbarScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 3) {
      setCmpFadeState('none');
      return;
    }
    const left = el.scrollLeft > 3;
    const right = el.scrollLeft < maxScroll - 3;
    setCmpFadeState(left && right ? 'both' : left ? 'left' : right ? 'right' : 'none');
  }, []);

  useEffect(() => {
    const el = composerToolbarScrollRef.current;
    if (!el) return;
    updateComposerToolbarFade();
    const onResize = () => updateComposerToolbarFade();
    window.addEventListener('resize', onResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    const timer = window.setTimeout(onResize, 160);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
      ro?.disconnect();
    };
  }, [updateComposerToolbarFade, simpleMode, activeModel]);
  useEffect(() => subscribeManualHelpMode(setManualHelpOn), []);
  const { language, locale, t } = useTranslation();
  const {
    effectiveThinkingSelection,
    webSearchOptions,
    thinkingModeOptions,
  } = buildComposerOptions({
    language,
    t,
    thinkingMode,
    thinkingSelection,
    webSearchDepth,
  });

  const getUnifiedSwitchClass = (isActive: boolean) =>
    `mx-cmp-icon flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors text-xs font-medium ${
      isActive
        ? 'text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/8'
        : 'opacity-55 text-zinc-500 dark:text-zinc-400 hover:opacity-90 hover:bg-black/5 dark:hover:bg-white/6'
    }`;

  const [memoryBlocksLimit, setMemoryBlocksLimitState] = useState<MemoryBlocksLimit>(() => getMemoryBlocksLimit());
  const [isMemoryLimitPopoverOpen, setIsMemoryLimitPopoverOpen] = useState<boolean>(false);
  useEffect(() => {
    return subscribeMemoryBlocksLimit(() => {
      setMemoryBlocksLimitState(getMemoryBlocksLimit());
    });
  }, []);
  const [input, setInput] = useState(() => loadDraftText(conversationId));
  const lastConvIdRef = useRef<string | null>(conversationId);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [micIssue, setMicIssue] = useState<MicIssueKind | null>(null);
  const [imageMode, setImageMode] = useState(false);
  const [warnerPrefs, setWarnerPrefs] = useState<ComposerWarnerPrefs>(() => loadComposerWarnerPrefs());
  useEffect(() => subscribeComposerWarnerPrefs(setWarnerPrefs), []);
  const [hebammeActiveSpot, setHebammeActiveSpot] = useState<string | null>(null);
  useEffect(() => {
    const onSpot = (e: Event) => setHebammeActiveSpot((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [isListening, setIsListening] = useState(false);
  const [listeningMode, setListeningMode] = useState<'webspeech' | 'recorder' | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const {
    activeLocalRoute,
    workbenchContextEnabled,
    setWorkbenchContextEnabled,
    cachePrefs,
    pearlStatus,
  } = useComposerRuntimeSync(activeProfile, conversationId);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [imgCompMode, setImgCompMode] = useState<ImageCompressionMode>(() => getImageCompressionMode());
  const [lastImgStats, setLastImgStats] = useState<string | null>(null);
  useEffect(() => {
    return subscribeImageCompressionMode((m) => setImgCompMode(m));
  }, []);
  const selectionRangeRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const spellRequestIdRef = useRef(0);
  const electronSpellRef = useRef<{ word: string; suggestions: string[]; updatedAt: number } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioCaptureInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const forceRecorderRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const audioMonitorCleanupRef = useRef<(() => void) | null>(null);

  const { clearVoiceSilenceGuards, stopActiveMediaStream } = useComposerLifecycleEffects({
    conversationId,
    input,
    setInput,
    lastConvIdRef,
    textareaRef,
    electronSpellRef,
    silenceTimerRef,
    audioMonitorCleanupRef,
    mediaStreamRef,
    recognitionRef,
    mediaRecorderRef,
    isListening,
    listeningMode,
    setRecordingSeconds,
    quoteInsert,
    setFileError,
    setMicIssue,
  });

  const {
    handleFiles,
    attachLocalFilePaths,
    handlePaste,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useComposerAttachmentsAndDrop({
    conversationId,
    isGenerating,
    attachments,
    setAttachments,
    setFileError,
    setIsDraggingOver,
    setLastImgStats,
    setInput,
    isDraggingOver,
    dragCounterRef,
    textareaRef,
    t,
  });

  const {
    insertTextAtCursor,
    copyToClipboardSafely,
    handlePasteFromContextMenu,
    handleComposerContextMenu,
  } = useComposerContextMenuAndSpellcheck({
    textareaRef,
    selectionRangeRef,
    electronSpellRef,
    spellRequestIdRef,
    conversationId,
    input,
    setInput,
    setContextMenu,
    setFileError,
    handleFiles,
    attachLocalFilePaths,
    t,
    language,
  });

  const {
    transcribeAudioBlob,
    startMediaRecorderCapture,
    toggleVoice,
  } = useComposerVoiceDictation({
    textareaRef,
    audioChunksRef,
    audioMonitorCleanupRef,
    forceRecorderRef,
    mediaRecorderRef,
    mediaStreamRef,
    recognitionRef,
    silenceTimerRef,
    input,
    isListening,
    isTranscribing,
    listeningMode,
    setIsListening,
    setIsTranscribing,
    setListeningMode,
    setMicIssue,
    setFileError,
    setInput,
    clearVoiceSilenceGuards,
    stopActiveMediaStream,
      locale,
    t,
    });

  const [, setCapabilityRegistryRevision] = useState(() =>
    defaultModelCapabilityRegistry.getRevision()
  );
  useEffect(() => {
    return defaultModelCapabilityRegistry.subscribe(() => {
      setCapabilityRegistryRevision(defaultModelCapabilityRegistry.getRevision());
    });
  }, []);

  const isNoAiMode =
    activeProfile.provider === 'none' || activeProfile.id === 'none' || activeModel === 'none';

  useEffect(() => {
    if (isNoAiMode || !activeModel) return;
    void defaultModelCapabilityHydrator.ensureForModel(activeProfile, activeModel);
  }, [activeProfile.id, activeProfile.provider, activeModel, isNoAiMode]);
  const activeCloudMeta =
    !isNoAiMode && activeProfile.provider === 'gemini'
      ? getCloudModelCatalogItem(activeModel, customCloudModels)
      : null;
  const isGeminiDirectModel =
    !isNoAiMode &&
    activeProfile.provider === 'gemini' &&
    (activeCloudMeta?.provider ?? 'gemini') === 'gemini';

  useEffect(() => {
    (window as { __mxIsAiGenerating?: boolean }).__mxIsAiGenerating = Boolean(isGenerating);
    window.dispatchEvent(new Event('mx-ai-generating-change'));
  }, [isGenerating]);

  const {
    handleSubmit,
    handleVisionSubmit,
    handleWorkbenchSubmit,
    handleKeyDown,
  } = useComposerSubmitHandlers({
    conversationId,
    isGenerating,
    isNoAiMode,
    isGeminiDirectModel,
    isWorkbenchRunning,
    input,
    setInput,
    attachments,
    setAttachments,
    imageMode,
    setImageMode,
    setFileError,
    textareaRef,
    onSend,
    onStop,
    onSendWithVisionModel,
    onSendToWorkbench,
  });

  const hasImageAttachment = attachments.some((att) => (att.mimeType ?? '').startsWith('image/'));
  const showVisionButton =
    !isNoAiMode &&
    !isGenerating &&
    hasImageAttachment &&
    Boolean(visionTarget?.showButton && visionTarget.model && onSendWithVisionModel);
  const showWorkbenchSendButton =
    (hebammeActiveSpot === 'main-cmp-wb' || hebammeActiveSpot === 'main-cmp-wbsend') || (!simpleMode && !isNoAiMode && Boolean(showWorkbenchToggle && onSendToWorkbench));
  const canSendWorkbench =
    !isGenerating && !isWorkbenchRunning && input.trim().length > 0;
  const canSend = isGenerating || input.trim().length > 0 || attachments.length > 0;

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-6 pt-2 pb-safe">
      <input
        ref={audioCaptureInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.aac,.flac,.opus"
        capture
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > 18 * 1024 * 1024) {
            setMicIssue(null);
            setFileError(t('composer.errAudioTooLarge'));
            return;
          }
          setFileError(null);
          setMicIssue(null);
          void transcribeAudioBlob(file, inferAudioMimeType(file));
        }}
      />

      <ComposerStatusBanners
        fileError={fileError}
        setFileError={setFileError}
        micIssue={micIssue}
        setMicIssue={setMicIssue}
        isListening={isListening}
        isTranscribing={isTranscribing}
        listeningMode={listeningMode}
        audioCaptureInputRef={audioCaptureInputRef}
        forceRecorderRef={forceRecorderRef}
        recordingSeconds={recordingSeconds}
        startMediaRecorderCapture={startMediaRecorderCapture}
        toggleVoice={toggleVoice}
        simpleMode={simpleMode}
        isNoAiMode={isNoAiMode}
        imageMode={imageMode}
        manualHelpOn={manualHelpOn}
        warnerPrefs={warnerPrefs}
        allowArchiveAccess={allowArchiveAccess}
        onToggleArchive={onToggleArchive}
        webEnabled={webEnabled}
        webSearchDepth={webSearchDepth}
        onToggleWeb={onToggleWeb}
        onChangeWebSearch={onChangeWebSearch}
        activeProfile={activeProfile}
        activeModel={activeModel}
        activeConversation={activeConversation}
        draftLength={input.length}
        attachmentCount={attachments.length}
        activeCloudMeta={activeCloudMeta}
        effectiveThinkingSelection={effectiveThinkingSelection}
        thinkingModeOptions={thinkingModeOptions}
        onChangeThinkingMode={onChangeThinkingMode}
        onChangeThinkingSelection={onChangeThinkingSelection}
        hebammeActiveSpot={hebammeActiveSpot}
        cachePrefs={cachePrefs}
        pearlStatus={pearlStatus}
        isCompressingMemory={isCompressingMemory}
        isMemoryLimitPopoverOpen={isMemoryLimitPopoverOpen}
        setIsMemoryLimitPopoverOpen={setIsMemoryLimitPopoverOpen}
        memoryBlocksLimit={memoryBlocksLimit}
        setMemoryBlocksLimitState={setMemoryBlocksLimitState}
        onOpenMemoryInspector={onOpenMemoryInspector}
        onOpenSettings={onOpenSettings}
        t={t}
      />

      <div
        data-hebamme-spot="main-cmp-box"
        data-mx-composer="box"
        onPaste={handlePaste}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`mx-composer relative rounded-[28px] bg-[var(--lumina-surface)] border transition-colors shadow-sm ${
          isDraggingOver
            ? 'border-dashed border-[var(--lumina-accent)] ring-2 ring-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/15'
            : 'border-black/8 dark:border-white/8 focus-within:border-[var(--lumina-accent)]'
        }`}
      >
        {attachments.some((a) => (a.mimeType || '').startsWith('image/')) && (
          <ComposerImageCompressionBar
            imgCompMode={imgCompMode}
            lastImgStats={lastImgStats}
            onSelectMode={(mode) => {
              setImageCompressionMode(mode);
              setImgCompMode(mode);
            }}
          />
        )}
        <ComposerAttachmentStrip
          attachments={attachments}
          setAttachments={setAttachments}
          imgCompMode={imgCompMode}
          setImgCompMode={setImgCompMode}
          lastImgStats={lastImgStats}
          setLastImgStats={setLastImgStats}
          t={t}
        />

        <div className="relative px-4 pt-3 pb-1.5 flex items-start gap-1.5" onContextMenu={handleComposerContextMenu}>
          <textarea
            ref={textareaRef}
            data-mx-chat-composer="true"
            rows={1}
            lang={language}
            spellCheck={true}
            autoCorrect="on"
            autoCapitalize="sentences"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onContextMenu={handleComposerContextMenu}
            placeholder={
              simpleMode
                ? t('composer.placeholderSimple')
                : isNoAiMode
                ? t('composer.placeholderNoAi')
                : (imageMode ||
                    defaultModelCapabilityRegistry.isImageGenerationModel(activeModel)) &&
                  isGeminiDirectModel
                ? t('composer.placeholderImage')
                : isGeminiDirectModel
                ? t('composer.placeholderGemini')
                : activeCloudMeta
                ? t('composer.placeholderCloudModel', { model: activeCloudMeta.name })
                : t('composer.placeholderLocalModel', { model: activeModel })
            }
            aria-label={t('composer.inputAria')}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none max-h-[180px] no-scrollbar"
          />
          <EingabeSprungLeiste
            input={input}
            textareaRef={textareaRef}
            onClear={() => {
              setInput('');
              saveDraftText(conversationId, '');
    saveDraftText(null, '');
              textareaRef.current?.focus();
            }}
          />
        </div>

        <div className="relative flex items-center justify-between gap-1.5 px-2.5 pb-2.5 pt-0.5 flex-nowrap">
          <div
            ref={composerToolbarScrollRef}
            onScroll={updateComposerToolbarFade}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => {
              e.stopPropagation();
              updateComposerToolbarFade();
            }}
            className={`flex-1 min-w-0 py-0.5 ${
              attachMenuOpen || emojiPickerOpen
                ? 'overflow-visible'
                : `overflow-x-auto overscroll-x-contain no-scrollbar ${
                    cmpFadeState === 'both'
                      ? 'swipe-fade-both'
                      : cmpFadeState === 'left'
                      ? 'swipe-fade-left'
                      : cmpFadeState === 'right'
                      ? 'swipe-fade-right'
                      : ''
                  }`
            }`}
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
                updateComposerToolbarFade();
              }
            }}
          >
            <ComposerActionToolbar
              conversationId={conversationId}
              fileInputRef={fileInputRef}
              textareaRef={textareaRef}
              handleFiles={handleFiles}
              attachMenuOpen={attachMenuOpen}
              setAttachMenuOpen={setAttachMenuOpen}
              handlePasteFromContextMenu={handlePasteFromContextMenu}
              input={input}
              setInput={setInput}
              emojiPickerOpen={emojiPickerOpen}
              setEmojiPickerOpen={setEmojiPickerOpen}
              simpleMode={simpleMode}
              isNoAiMode={isNoAiMode}
              isGeminiDirectModel={isGeminiDirectModel}
              hebammeActiveSpot={hebammeActiveSpot}
              imageMode={imageMode}
              setImageMode={setImageMode}
              isListening={isListening}
              isTranscribing={isTranscribing}
              toggleVoice={toggleVoice}
              autoSpeak={autoSpeak}
              isSpeakingAny={isSpeakingAny}
              onToggleAutoSpeak={onToggleAutoSpeak}
              manualHelpOn={manualHelpOn}
              allowArchiveAccess={allowArchiveAccess}
              onToggleArchive={onToggleArchive}
              webEnabled={webEnabled}
              webSearchDepth={webSearchDepth}
              onToggleWeb={onToggleWeb}
              onChangeWebSearch={onChangeWebSearch}
              webSearchOptions={webSearchOptions}
              activeProfile={activeProfile}
              activeCloudMeta={activeCloudMeta}
              effectiveThinkingSelection={effectiveThinkingSelection}
              thinkingModeOptions={thinkingModeOptions}
              onChangeThinkingMode={onChangeThinkingMode}
              onChangeThinkingSelection={onChangeThinkingSelection}
              getUnifiedSwitchClass={getUnifiedSwitchClass}
              t={t}
            />
          </div>

          <ComposerSendControls
            showVisionButton={showVisionButton}
            visionTarget={visionTarget}
            visionWarning={visionWarning}
            hebammeActiveSpot={hebammeActiveSpot}
            handleVisionSubmit={handleVisionSubmit}
            handleSubmit={handleSubmit}
            canSend={canSend}
            isGenerating={isGenerating}
            t={t}
          />
        </div>
      </div>

      <ComposerFooterBar simpleMode={simpleMode} isNoAiMode={isNoAiMode} activeProfile={activeProfile} activeModel={activeModel} activeCloudMeta={activeCloudMeta} activeLocalRoute={activeLocalRoute} webEnabled={webEnabled} allowArchiveAccess={allowArchiveAccess} onOpenSettings={onOpenSettings} t={t} activeConversation={activeConversation} effectiveThinkingSelection={effectiveThinkingSelection} onChangeThinkingMode={onChangeThinkingMode} onChangeThinkingSelection={onChangeThinkingSelection} attachmentCount={attachments.length} />

      <ContextMenu
        menu={contextMenu}
        onClose={() => {
          spellRequestIdRef.current += 1;
          setContextMenu(null);
        }}
      />
    </div>
  );
};
