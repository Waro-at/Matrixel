import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ChatMessage, ConversationMemory, MemorySummaryBlock } from '../types/chat';
import {
  DEFAULT_MEMORY_WINDOW,
  ensureMessageIndices,
  getUncompressedMessages,
  loadImageRetentionCount,
  recalcLastCompressedIndex,
  saveImageRetentionCount,
  UTILITY_MODEL_OPTIONS,
  type ImageRetentionSetting,
} from '../services/memoryService';
import { useTranslation } from '../i18n/LanguageContext';

interface MemoryInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  conversationId: string;
  conversationTitle: string;
  hasActiveConversation: boolean;
  activeModelLabel?: string;
  memory: ConversationMemory;
  messages: ChatMessage[];
  isCompressing: boolean;
  compressingBlockId: string | null;
  memoryError: string | null;
  utilityModel: string;
  onUpdateMemory: (next: ConversationMemory) => void;
  onCompressNow: () => void;
  onRecompressBlock: (blockId: string) => void;
  onOpenSettings: () => void;
}

const VISION_TOKENS_PER_IMAGE = 1100;
const TOKENS_PER_WORD = 1.35;
const WORDS_PER_BOOK_PAGE = 300;
const DIET_PLACEHOLDER_TOKENS = 16;

function countWords(text: string): number {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

function formatCompactTokens(tokens: number, locale: string): string {
  const safe = Math.max(0, Math.round(tokens));
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}M`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toLocaleString(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}k`;
  }
  return safe.toLocaleString(locale);
}

export const MemoryInspectorModal: React.FC<MemoryInspectorModalProps> = ({
  isOpen,
  onClose,
  conversationId,
  conversationTitle,
  hasActiveConversation,
  activeModelLabel,
  memory,
  messages,
  isCompressing,
  compressingBlockId,
  memoryError,
  utilityModel,
  onUpdateMemory,
  onCompressNow,
  onRecompressBlock,
  onOpenSettings,
}) => {
  const { t, language, locale } = useTranslation();
  const l = (de: string, en: string) => (language === 'de' ? de : en);
  const [styleDraft, setStyleDraft] = useState(memory.styleAndFacts);
  const [windowDraft, setWindowDraft] = useState(String(memory.windowSize));
  const [chunkDraft, setChunkDraft] = useState(String(memory.chunkSize));
  const [imageRetention, setImageRetention] = useState<ImageRetentionSetting>(() =>
    loadImageRetentionCount()
  );
  const [statsOpen, setStatsOpen] = useState(true);
  const [blockDrafts, setBlockDrafts] = useState<Record<string, string>>({});
  const [savedFlag, setSavedFlag] = useState<string | null>(null);
  const prevScopeRef = React.useRef<string>('');
  const prevBlockTextsRef = React.useRef<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) {
      prevScopeRef.current = '';
      prevBlockTextsRef.current = {};
      return;
    }
    setImageRetention(loadImageRetentionCount());
    const scopeKey = `${conversationId}`;
    const scopeChanged = prevScopeRef.current !== scopeKey;
    prevScopeRef.current = scopeKey;

    if (scopeChanged) {
      setStyleDraft(memory.styleAndFacts);
      setWindowDraft(String(memory.windowSize));
      setChunkDraft(String(memory.chunkSize));
      const nextDrafts: Record<string, string> = {};
      const nextPrevTexts: Record<string, string> = {};
      for (const blk of memory.summaryBlocks) {
        nextDrafts[blk.id] = blk.text;
        nextPrevTexts[blk.id] = blk.text;
      }
      prevBlockTextsRef.current = nextPrevTexts;
      setBlockDrafts(nextDrafts);
      return;
    }

    setBlockDrafts((prev) => {
      const next: Record<string, string> = {};
      const nextPrevTexts: Record<string, string> = {};
      for (const blk of memory.summaryBlocks) {
        const prevRemote = prevBlockTextsRef.current[blk.id];
        const remoteChanged = prevRemote !== blk.text;
        next[blk.id] =
          remoteChanged || prev[blk.id] === undefined ? blk.text : prev[blk.id];
        nextPrevTexts[blk.id] = blk.text;
      }
      prevBlockTextsRef.current = nextPrevTexts;
      return next;
    });
  }, [isOpen, conversationId, memory.styleAndFacts, memory.summaryBlocks, memory.windowSize, memory.chunkSize]);

  useEffect(() => {
    if (!isOpen) return;
    setStyleDraft(memory.styleAndFacts);
  }, [isOpen, memory.styleAndFacts]);

  const indexedMessages = useMemo(
    () => ensureMessageIndices(messages, { preserveBaseOffset: true }),
    [messages]
  );
  const realMessages = useMemo(
    () => indexedMessages.filter((m) => m.type !== 'system_notice' && !m.isError),
    [indexedMessages]
  );
  const totalOriginalMessagesCount = useMemo(() => {
    const highestIndex = realMessages.reduce(
      (max, m) => Math.max(max, typeof m.msgIndex === 'number' ? m.msgIndex : 0),
      0
    );
    return Math.max(realMessages.length, highestIndex, memory.lastCompressedMsgIndex || 0);
  }, [realMessages, memory.lastCompressedMsgIndex]);
  const uncompressedMessages = useMemo(
    () => getUncompressedMessages(indexedMessages, memory),
    [indexedMessages, memory]
  );

  const memoryStats = useMemo(() => {
    let totalWords = 0;
    let totalAttachments = 0;
    let totalImages = 0;

    const humanMap = new Map<string, string>();
    const aiMap = new Map<string, string>();
    let hasUnnamedUser = false;

    const ignoredBracketTags = /^(bild-diät|image diet|gedächtnis|memory|system|archiv|datei|file|info)$/i;

    for (const m of realMessages) {
      let msgWords = countWords(m.content || '');
      const atts = m.attachments ?? [];
      totalAttachments += atts.length;
      for (const att of atts) {
        if (att.mimeType?.startsWith('image/')) {
          totalImages += 1;
        }
        if (att.textContent) {
          msgWords += countWords(att.textContent);
        }
      }
      totalWords += msgWords;

      if (m.role === 'user') {
        let speakerName = m.senderName?.trim() || '';
        let deviceId = m.senderDeviceId?.trim() || '';

        if (!speakerName) {
          const bracketMatch = (m.content || '').match(/^\s*\[([^\]\r\n]{1,50})\]:\s*/);
          const candidate = bracketMatch?.[1]?.trim() || '';
          if (candidate && !ignoredBracketTags.test(candidate)) {
            const idInBracket = candidate.match(/^(.*?)\s*\((MX-[A-Z0-9]{4})\)$/i);
            if (idInBracket) {
              speakerName = idInBracket[1].trim();
              if (!deviceId) deviceId = idInBracket[2].toUpperCase();
            } else {
              speakerName = candidate;
            }
          }
        }

        if (deviceId) {
          const normId = deviceId.toUpperCase();
          const key = `dev:${normId}`;
          const label = speakerName ? `${speakerName} (${normId})` : normId;
          if (!humanMap.has(key) || speakerName) {
            humanMap.set(key, label);
          }
          if (speakerName) {
            humanMap.delete(`name:${speakerName.toLowerCase()}`);
          }
        } else if (speakerName) {
          const lower = speakerName.toLowerCase();
          const alreadyHasWithDevice = Array.from(humanMap.values()).some((v) =>
            v.toLowerCase().startsWith(`${lower} (mx-`)
          );
          if (!alreadyHasWithDevice && !humanMap.has(`name:${lower}`)) {
            humanMap.set(`name:${lower}`, speakerName);
          }
        } else {
          hasUnnamedUser = true;
        }
      } else if (m.role === 'assistant') {
        const rawId = m.modelName?.trim() || '';
        let rawLabel = m.modelLabel?.trim() || '';
        if (!rawId && !rawLabel) {
          const cleaned = (m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
          const bracketMatch = cleaned.match(/^\s*\[([^\]\r\n]{1,60})\]:\s*/);
          const candidate = bracketMatch?.[1]?.trim() || '';
          if (candidate && !ignoredBracketTags.test(candidate)) {
            rawLabel = candidate;
          }
        }
        const dedupeKey = (rawId || rawLabel || 'default-ai').toLowerCase();
        const display = rawLabel || rawId || activeModelLabel || 'KI';
        const existing = aiMap.get(dedupeKey);
        if (!existing || (rawLabel && existing === rawId)) {
          aiMap.set(dedupeKey, display);
        }
      }
    }

    if (humanMap.size === 0 && hasUnnamedUser) {
      humanMap.set('self', language === 'de' ? 'Du' : 'You');
    }

    const rawTextTokens = Math.round(totalWords * TOKENS_PER_WORD);
    const rawVisionTokens = totalImages * VISION_TOKENS_PER_IMAGE;
    const rawTokensTotal = rawTextTokens + rawVisionTokens;

    // Active memory payload sent on next call:
    const activeWindowMsgs = memory.enabled ? uncompressedMessages : realMessages;
    let activeWindowWords = 0;
    for (const m of activeWindowMsgs) {
      activeWindowWords += countWords(m.content || '');
      for (const att of m.attachments ?? []) {
        if (att.textContent) {
          activeWindowWords += countWords(att.textContent);
        }
      }
    }

    const profileWords = memory.enabled ? countWords(styleDraft || memory.styleAndFacts || '') : 0;
    const summaryWords = memory.enabled
      ? memory.summaryBlocks.reduce(
          (sum, blk) => sum + countWords(blockDrafts[blk.id] ?? blk.text ?? ''),
          0
        )
      : 0;

    // Image retention diet applies to activeWindowMsgs:
    let activeVisionImages = 0;
    let windowTotalImages = 0;
    for (const m of activeWindowMsgs) {
      for (const att of m.attachments ?? []) {
        if (att.mimeType?.startsWith('image/')) {
          windowTotalImages += 1;
        }
      }
    }

    if (imageRetention === 'all') {
      activeVisionImages = windowTotalImages;
    } else {
      const keepCount = Math.max(1, Math.floor(imageRetention));
      const keptSlice = activeWindowMsgs.slice(-keepCount);
      for (const m of keptSlice) {
        for (const att of m.attachments ?? []) {
          if (att.mimeType?.startsWith('image/')) {
            activeVisionImages += 1;
          }
        }
      }
    }

    const strippedInWindowImages = Math.max(0, windowTotalImages - activeVisionImages);
    const dietHiddenImages = Math.max(0, totalImages - activeVisionImages);

    const activeMemoryTokens = Math.round(
      (profileWords + summaryWords + activeWindowWords) * TOKENS_PER_WORD +
        activeVisionImages * VISION_TOKENS_PER_IMAGE +
        strippedInWindowImages * DIET_PLACEHOLDER_TOKENS
    );

    const savingsPercent =
      rawTokensTotal > 0 && activeMemoryTokens < rawTokensTotal
        ? Math.max(
            0,
            Math.min(99.5, ((rawTokensTotal - activeMemoryTokens) / rawTokensTotal) * 100)
          )
        : 0;

    const bookPages =
      totalWords === 0
        ? 0
        : totalWords < WORDS_PER_BOOK_PAGE
        ? Number((totalWords / WORDS_PER_BOOK_PAGE).toFixed(1))
        : Math.round(totalWords / WORDS_PER_BOOK_PAGE);

    return {
      totalWords,
      bookPages,
      rawTokensTotal,
      activeMemoryTokens,
      savingsPercent,
      totalAttachments,
      totalImages,
      otherFiles: Math.max(0, totalAttachments - totalImages),
      activeVisionImages,
      dietHiddenImages,
      humans: Array.from(humanMap.values()),
      aiModels: Array.from(aiMap.values()),
    };
  }, [
    realMessages,
    uncompressedMessages,
    memory.enabled,
    memory.styleAndFacts,
    memory.summaryBlocks,
    styleDraft,
    blockDrafts,
    imageRetention,
    activeModelLabel,
    language,
  ]);

  if (!isOpen) return null;

  const sortedBlocks = [...memory.summaryBlocks].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const utilityLabel =
    UTILITY_MODEL_OPTIONS.find((u) => u.id === utilityModel)?.name ?? utilityModel;
  const threshold = memory.windowSize + memory.chunkSize;
  const dueChunkCount =
    uncompressedMessages.length >= threshold
      ? Math.floor((uncompressedMessages.length - memory.windowSize) / memory.chunkSize)
      : 0;
  const canManualCompress =
    hasActiveConversation &&
    memory.enabled &&
    !isCompressing &&
    uncompressedMessages.length >= memory.chunkSize;
  const styleDirty = styleDraft !== memory.styleAndFacts;
  const wordCount = countWords(styleDraft);

  const flashSaved = (key: string) => {
    setSavedFlag(key);
    window.setTimeout(() => setSavedFlag((curr) => (curr === key ? null : curr)), 1600);
  };

  const handleSaveStyle = () => {
    onUpdateMemory({
      ...memory,
      styleAndFacts: styleDraft.trim(),
      updatedAt: Date.now(),
    });
    flashSaved('style');
  };

  const handleSaveBlock = (block: MemorySummaryBlock) => {
    const nextText = (blockDrafts[block.id] ?? block.text).trim();
    const updatedBlocks = memory.summaryBlocks.map((b) =>
      b.id === block.id ? { ...b, text: nextText, updatedAt: Date.now() } : b
    );
    onUpdateMemory({
      ...memory,
      summaryBlocks: updatedBlocks,
      updatedAt: Date.now(),
    });
    flashSaved(block.id);
  };

  const handleDeleteBlock = (blockId: string) => {
    const remaining = memory.summaryBlocks.filter((b) => b.id !== blockId);
    onUpdateMemory({
      ...memory,
      summaryBlocks: remaining,
      lastCompressedMsgIndex: recalcLastCompressedIndex(remaining),
      updatedAt: Date.now(),
    });
  };

  const handleWindowChange = (raw: string) => {
    setWindowDraft(raw);
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 4) return;
    onUpdateMemory({
      ...memory,
      windowSize: Math.min(200, parsed),
      updatedAt: Date.now(),
    });
  };

  const handleWindowBlur = () => {
    const parsed = Number.parseInt(windowDraft, 10);
    const clamped = Number.isNaN(parsed) ? memory.windowSize : Math.max(4, Math.min(200, parsed));
    setWindowDraft(String(clamped));
    if (clamped !== memory.windowSize) {
      onUpdateMemory({
        ...memory,
        windowSize: clamped,
        updatedAt: Date.now(),
      });
    }
  };

  const handleChunkChange = (raw: string) => {
    setChunkDraft(raw);
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 4) return;
    onUpdateMemory({
      ...memory,
      chunkSize: Math.min(100, parsed),
      updatedAt: Date.now(),
    });
  };

  const handleChunkBlur = () => {
    const parsed = Number.parseInt(chunkDraft, 10);
    const clamped = Number.isNaN(parsed) ? memory.chunkSize : Math.max(4, Math.min(100, parsed));
    setChunkDraft(String(clamped));
    if (clamped !== memory.chunkSize) {
      onUpdateMemory({
        ...memory,
        chunkSize: clamped,
        updatedAt: Date.now(),
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('memoryInspector.title')}
        className="w-full sm:max-w-3xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-black/15 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-black/8 dark:border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)] flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                {t('memoryInspector.title')}
              </h2>
              <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] truncate">
                {hasActiveConversation
                  ? conversationTitle
                  : t('modal.mem.defaultForNextChat')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
            aria-label={t('modal.mem.closeAria')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 pb-safe">
          {isCompressing && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/35 px-4 py-2.5 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
              <span>
                {t('modal.mem.compressingBg', { model: utilityLabel })}
              </span>
            </div>
          )}

          {memoryError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{memoryError}</span>
            </div>
          )}

          {/* Toggle & Parameters */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <label
                htmlFor="memory-enabled-switch"
                className="space-y-1 cursor-pointer flex-1 min-w-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('modal.mem.twoLevelActive')}
                  </span>
                  <span className="rounded-md border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/50 px-2 py-0.5 text-[11px] font-medium text-[var(--lumina-accent-text)]">
                    {hasActiveConversation
                      ? t('modal.mem.savedPerChat')
                      : t('modal.mem.templateNextChat')}
                    {activeModelLabel ? ` · ${activeModelLabel}` : ''}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.twoLevelDesc')}
                </p>
              </label>

              <div className="flex items-center gap-2 shrink-0 pt-0.5">
                <span
                  className={`text-xs font-medium tabular-nums transition-colors ${
                    memory.enabled
                      ? 'text-[var(--lumina-accent-text)]'
                      : 'text-[#5F6368] dark:text-[#9AA0A6]'
                  }`}
                >
                  {memory.enabled ? t('modal.mem.on') : t('modal.mem.off')}
                </span>
                <button
                  id="memory-enabled-switch"
                  type="button"
                  role="switch"
                  aria-checked={memory.enabled}
                  aria-label={t('modal.mem.toggleAria')}
                  onClick={() =>
                    onUpdateMemory({
                      ...memory,
                      enabled: !memory.enabled,
                      updatedAt: Date.now(),
                    })
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lumina-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8F9FA] dark:focus-visible:ring-offset-[#131314] ${
                    memory.enabled
                      ? 'bg-[var(--lumina-accent)]'
                      : 'bg-black/20 dark:bg-white/20'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${
                      memory.enabled ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/8 dark:border-white/8">
              <div className="space-y-1">
                <label
                  htmlFor="mem-window-size"
                  className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                >
                  {t('modal.mem.slidingWindowLabel')}
                </label>
                <input
                  id="mem-window-size"
                  type="number"
                  min={4}
                  max={200}
                  value={windowDraft}
                  onChange={(e) => handleWindowChange(e.target.value)}
                  onBlur={handleWindowBlur}
                  className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="mem-chunk-size"
                  className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                >
                  {t('modal.mem.chunkSizeLabel')}
                </label>
                <input
                  id="mem-chunk-size"
                  type="number"
                  min={4}
                  max={100}
                  value={chunkDraft}
                  onChange={(e) => handleChunkChange(e.target.value)}
                  onBlur={handleChunkBlur}
                  className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-3 text-sm font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                />
              </div>
            </div>

            {(() => {
              const maxRetentionWindow = Math.max(4, memory.windowSize || DEFAULT_MEMORY_WINDOW);
              const isRetentionAll =
                imageRetention === 'all' || imageRetention >= maxRetentionWindow;
              const retentionSliderValue = isRetentionAll
                ? maxRetentionWindow
                : Math.max(1, imageRetention);
              const retentionValueLabel = isRetentionAll
                ? t('settings.engines.catAll')
                : retentionSliderValue === 1
                ? t('archive.msgCountOne')
                : t('archive.msgCountMany', { count: retentionSliderValue });
              const retentionDescription = isRetentionAll
                ? t('modal.mem.retentionDescAll')
                : retentionSliderValue === 1
                ? t('modal.mem.retentionDescOne')
                : retentionSliderValue <= 4
                ? t('modal.mem.retentionDescShort', { count: retentionSliderValue })
                : t('modal.mem.retentionDescLong', { count: retentionSliderValue });

              return (
                <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <label
                        htmlFor="mem-image-retention-slider"
                        className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
                      >
                        {t('modal.mem.imageRetentionLabel')}
                      </label>
                      <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                        {t('modal.mem.imageRetentionAlwaysBadge')}
                      </span>
                    </div>
                    <span className="rounded-lg bg-[var(--lumina-accent-soft)] px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums text-[var(--lumina-accent-soft-fg)] shrink-0">
                      {retentionValueLabel}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <input
                      id="mem-image-retention-slider"
                      type="range"
                      min={1}
                      max={maxRetentionWindow}
                      step={1}
                      value={retentionSliderValue}
                      onChange={(e) => {
                        const raw = Number.parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) return;
                        const nextSetting: ImageRetentionSetting =
                          raw >= maxRetentionWindow ? 'all' : Math.max(1, raw);
                        setImageRetention(saveImageRetentionCount(nextSetting));
                      }}
                      className="w-full h-2 rounded-lg accent-[var(--lumina-accent)] cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>1</span>
                      <span>{t('modal.mem.allWithCount', { count: maxRetentionWindow })}</span>
                    </div>
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                    {retentionDescription}
                  </p>
                </div>
              );
            })()}

            {/* Quiet Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-black/8 dark:border-white/8 text-xs tabular-nums">
              <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/6 dark:border-white/6 px-3 py-2">
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.metricOrigMsgs')}
                </div>
                <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {totalOriginalMessagesCount}
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/6 dark:border-white/6 px-3 py-2">
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.metricCompressedUpTo')}
                </div>
                <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {memory.lastCompressedMsgIndex > 0
                    ? t('modal.mem.msgNumber', { index: memory.lastCompressedMsgIndex })
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/6 dark:border-white/6 px-3 py-2">
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.metricUncompressed')}
                </div>
                <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {uncompressedMessages.length} / {threshold}
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/6 dark:border-white/6 px-3 py-2">
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.metricLogbookBlocks')}
                </div>
                <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  {sortedBlocks.length}
                </div>
              </div>
            </div>

            {/* Live Memory Statistics & Efficiency Balance */}
            <div className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 p-3.5 space-y-3">
              <button
                type="button"
                onClick={() => setStatsOpen((prev) => !prev)}
                aria-expanded={statsOpen}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {l(
                      '📈 Gedächtnis-Statistik & Effizienz-Bilanz',
                      '📈 Memory Statistics & Efficiency Balance'
                    )}
                  </span>
                  {memoryStats.savingsPercent > 0 ? (
                    <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      -{memoryStats.savingsPercent.toLocaleString(locale, {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}{' '}
                      % {l('Tokens/Aufruf', 'tokens/call')}
                    </span>
                  ) : (
                    <span className="rounded-md border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-2 py-0.5 text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      {l('Live-Bilanz', 'Live metrics')}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] group-hover:text-[#1F1F1F] dark:group-hover:text-[#E3E3E3] shrink-0">
                  {!statsOpen && (
                    <span className="font-mono tabular-nums hidden sm:inline">
                      ≈ {memoryStats.bookPages.toLocaleString(locale)}{' '}
                      {l('Buchseiten', 'pages')}
                    </span>
                  )}
                  {statsOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {statsOpen && (
                <div className="space-y-2.5 pt-1 border-t border-black/6 dark:border-white/6">
                  {/* Efficiency Progress Bar Banner */}
                  <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {l(
                          '⚡ Gedächtnis-Wirkungsgrad (Token-Ersparnis pro Aufruf)',
                          '⚡ Memory Efficiency (Token Savings per Call)'
                        )}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          memoryStats.savingsPercent > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        {memoryStats.rawTokensTotal === 0
                          ? l('0 %', '0 %')
                          : memoryStats.savingsPercent > 0
                          ? `-${memoryStats.savingsPercent.toLocaleString(locale, {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })} %`
                          : l('0,0 % (noch unkomprimiert)', '0.0 % (uncompressed yet)')}
                      </span>
                    </div>

                    <div
                      className="h-2 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={Math.round(memoryStats.savingsPercent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={l('Token-Ersparnis in Prozent', 'Token savings percentage')}
                    >
                      <svg
                        viewBox="0 0 100 8"
                        preserveAspectRatio="none"
                        className="w-full h-full block"
                        aria-hidden="true"
                      >
                        <rect
                          x={0}
                          y={0}
                          width={
                            memoryStats.savingsPercent > 0
                              ? Math.max(3, memoryStats.savingsPercent)
                              : 0
                          }
                          height={8}
                          rx={4}
                          className="fill-emerald-500 transition-all duration-300"
                        />
                      </svg>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>
                        {l('Aktiv:', 'Active:')} ~
                        {formatCompactTokens(memoryStats.activeMemoryTokens, locale)}{' '}
                        {l('Tokens statt', 'tokens vs.')} ~
                        {formatCompactTokens(memoryStats.rawTokensTotal, locale)}{' '}
                        {l('Roh-Tokens', 'raw tokens')}
                        {memoryStats.savingsPercent > 0
                          ? ` · -${memoryStats.savingsPercent.toLocaleString(locale, {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })} %`
                          : ''}
                      </span>
                      {memoryStats.rawTokensTotal > memoryStats.activeMemoryTokens && (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          {l('Spart', 'Saves')} ~
                          {formatCompactTokens(
                            memoryStats.rawTokensTotal - memoryStats.activeMemoryTokens,
                            locale
                          )}{' '}
                          {l('Tokens/Frage', 'tokens/turn')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compact Stats Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums">
                    {/* 1. Chat Scope (Words & Book Pages) */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {l('📚 Chat-Umfang', '📚 Chat Volume')}
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.totalWords.toLocaleString(locale)}{' '}
                        {l('Wörter', 'words')} · ≈{' '}
                        {memoryStats.bookPages.toLocaleString(locale)}{' '}
                        {memoryStats.bookPages === 1
                          ? l('Buchseite', 'book page')
                          : l('Buchseiten', 'book pages')}
                      </div>
                      <div className="text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                        {l('Roh-Umfang:', 'Raw total:')} ~
                        {formatCompactTokens(memoryStats.rawTokensTotal, locale)} Tokens
                        {memoryStats.totalImages > 0
                          ? ` (${memoryStats.totalImages} ${
                              memoryStats.totalImages === 1
                                ? l('Bild', 'img')
                                : l('Bilder', 'imgs')
                            })`
                          : ''}
                      </div>
                    </div>

                    {/* 3. Media Archive & Image Diet */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {l('📎 Medien-Archiv & Bilder-Diät', '📎 Media Archive & Image Diet')}
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.totalAttachments}{' '}
                        {memoryStats.totalAttachments === 1
                          ? l('Anhang', 'attachment')
                          : l('Anhänge', 'attachments')}
                        {memoryStats.otherFiles > 0
                          ? ` (${memoryStats.totalImages} ${l('Bilder', 'imgs')}, ${memoryStats.otherFiles} ${l('Dok.', 'docs')})`
                          : memoryStats.totalImages > 0
                          ? ` (${memoryStats.totalImages} ${
                              memoryStats.totalImages === 1
                                ? l('Bild', 'image')
                                : l('Bilder', 'images')
                            })`
                          : ''}
                      </div>
                      <div className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                        {memoryStats.totalImages === 0
                          ? l(
                              'Keine Bilder im Verlauf vorhanden',
                              'No images in conversation yet'
                            )
                          : memoryStats.dietHiddenImages > 0
                          ? l(
                              `${memoryStats.dietHiddenImages} von ${memoryStats.totalImages} ausgeblendet & im Langzeit-Index gesichert`,
                              `${memoryStats.dietHiddenImages} of ${memoryStats.totalImages} filtered & kept in long-term index`
                            )
                          : l(
                              `Alle ${memoryStats.activeVisionImages} aktiv im Kurzzeit-Kontext`,
                              `All ${memoryStats.activeVisionImages} active in short-term context`
                            )}
                      </div>
                    </div>

                    {/* 4. Participating Voices & AI Models */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        <Users className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                        <span>{l('Beteiligte Stimmen & Modelle', 'Voices & AI Models')}</span>
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.humans.length}{' '}
                        {memoryStats.humans.length === 1
                          ? l('Mensch', 'human')
                          : l('Menschen', 'humans')}{' '}
                        · {memoryStats.aiModels.length}{' '}
                        {memoryStats.aiModels.length === 1 ? 'KI' : l('KIs', 'AIs')}
                      </div>
                      <div
                        className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] truncate"
                        title={
                          [...memoryStats.humans, ...memoryStats.aiModels].join(' · ') ||
                          undefined
                        }
                      >
                        {memoryStats.humans.length === 0 && memoryStats.aiModels.length === 0
                          ? l('Noch keine Beiträge im Chat', 'No messages in chat yet')
                          : [...memoryStats.humans, ...memoryStats.aiModels].join(' · ')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
              {dueChunkCount === 1
                ? t('modal.mem.dueOneHint', {
                    msgs: dueChunkCount * memory.chunkSize,
                    window: memory.windowSize,
                  })
                : dueChunkCount > 1
                ? t('modal.mem.dueManyHint', {
                    blocks: dueChunkCount,
                    msgs: dueChunkCount * memory.chunkSize,
                    window: memory.windowSize,
                  })
                : t('modal.mem.normalModeHint', {
                    window: memory.windowSize,
                    max: threshold - 1,
                    threshold,
                    chunk: memory.chunkSize,
                  })}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="inline-flex items-center gap-1.5 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{t('modal.mem.bgModelBtn', { model: utilityLabel })}</span>
              </button>

              {hasActiveConversation && (
                <button
                  type="button"
                  onClick={onCompressNow}
                  disabled={!canManualCompress}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
                  title={
                    uncompressedMessages.length < memory.chunkSize
                      ? t('modal.mem.compressNeedMinTitle', { count: memory.chunkSize })
                      : dueChunkCount > 1
                      ? t('modal.mem.compressDueManyTitle', {
                          blocks: dueChunkCount,
                          chunk: memory.chunkSize,
                        })
                      : t('modal.mem.compressOldestTitle', { count: memory.chunkSize })
                  }
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {dueChunkCount > 1
                      ? t('modal.mem.compressDueManyBtn', { blocks: dueChunkCount })
                      : dueChunkCount === 1
                      ? t('modal.mem.compressDueOneBtn', { chunk: memory.chunkSize })
                      : t('modal.mem.compressEarlyBtn', { chunk: memory.chunkSize })}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Style & Facts */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="mem-style-facts"
                className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                {t('modal.mem.styleSectionTitle')}
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                {t('modal.mem.wordCountTarget', { count: wordCount })}
              </span>
            </div>
            <textarea
              id="mem-style-facts"
              rows={4}
              value={styleDraft}
              onChange={(e) => setStyleDraft(e.target.value)}
              placeholder={t('modal.mem.stylePlaceholderFull')}
              className="w-full rounded-2xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 p-3 text-sm leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleSaveStyle}
                disabled={!styleDirty && savedFlag !== 'style'}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-45 transition-colors"
              >
                {savedFlag === 'style' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t('common.saved')}</span>
                  </>
                ) : (
                  <span>{t('memoryInspector.saveProfile')}</span>
                )}
              </button>
            </div>
          </div>

          {/* Summary Blocks */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('modal.mem.logbookTitle', { count: sortedBlocks.length })}
              </span>
              <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {t('modal.mem.logbookDeleteNote')}
              </span>
            </div>

            {sortedBlocks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-black/12 dark:border-white/12 px-4 py-6 text-center text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                {t('modal.mem.logbookEmpty', {
                  threshold,
                  chunk: memory.chunkSize,
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {sortedBlocks.map((block) => {
                  const draftValue = blockDrafts[block.id] ?? block.text;
                  const isDirty = draftValue !== block.text;
                  const isRecompressingThis = compressingBlockId === block.id;
                  const blockSourceMsgs = realMessages.filter(
                    (m) =>
                      (m.msgIndex ?? 0) >= block.fromMsgIndex &&
                      (m.msgIndex ?? 0) <= block.toMsgIndex
                  );

                  return (
                    <div
                      key={block.id}
                      className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-[var(--lumina-accent-text)] tabular-nums">
                          {t('modal.mem.blockHeaderRange', {
                            from: block.fromMsgIndex,
                            to: block.toMsgIndex,
                          })}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {hasActiveConversation && (
                            <button
                              type="button"
                              onClick={() => onRecompressBlock(block.id)}
                              disabled={isCompressing}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-50 transition-colors"
                              title={t('modal.mem.recompressTitle', {
                                from: block.fromMsgIndex,
                                to: block.toMsgIndex,
                              })}
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  isRecompressingThis ? 'animate-spin' : ''
                                }`}
                              />
                              <span>{t('modal.mem.recompressBtn')}</span>
                            </button>
                          )}

                          {(isDirty || savedFlag === block.id) && (
                            <button
                              type="button"
                              onClick={() => handleSaveBlock(block)}
                              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-2.5 py-1 text-[11px] font-medium"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {savedFlag === block.id ? t('common.saved') : t('common.save')}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteBlock(block.id)}
                            disabled={isCompressing}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 disabled:opacity-45 transition-colors"
                            title={t('modal.mem.deleteBlockTitle')}
                            aria-label={t('modal.mem.deleteBlockAria', {
                              from: block.fromMsgIndex,
                              to: block.toMsgIndex,
                            })}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={3}
                        value={draftValue}
                        onChange={(e) =>
                          setBlockDrafts((prev) => ({
                            ...prev,
                            [block.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl bg-white dark:bg-[#1E1F20] border border-black/10 dark:border-white/10 p-2.5 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />

                      {blockSourceMsgs.length > 0 && (
                        <details className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                          <summary className="cursor-pointer select-none hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]">
                            {t('modal.mem.includedSourceMsgs', {
                              count: blockSourceMsgs.length,
                              from: block.fromMsgIndex,
                              to: block.toMsgIndex,
                            })}
                          </summary>
                          <div className="mt-2 space-y-1 max-h-40 overflow-y-auto rounded-xl bg-white/70 dark:bg-[#1E1F20]/70 border border-black/6 dark:border-white/6 p-2">
                            {blockSourceMsgs.map((m) => (
                              <div key={m.id} className="leading-snug">
                                <span className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  #{m.msgIndex} ({m.role === 'user' ? t('common.you') : t('modal.mem.aiSpeaker')}):
                                </span>{' '}
                                <span>
                                  {m.content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)}
                                  {m.content.length > 140 ? '…' : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {uncompressedMessages.length > 0 && (
              <details className="rounded-2xl border border-black/8 dark:border-white/8 bg-[#F8F9FA]/70 dark:bg-[#131314]/70 px-3.5 py-2.5 text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                <summary className="cursor-pointer select-none font-medium hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]">
                  {t('modal.mem.uncompressedSummary', {
                    count: uncompressedMessages.length,
                    from: uncompressedMessages[0]?.msgIndex ?? 0,
                    to: uncompressedMessages[uncompressedMessages.length - 1]?.msgIndex ?? 0,
                  })}
                </summary>
                <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                  {uncompressedMessages.map((m) => (
                    <div key={m.id} className="leading-snug">
                      <span className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        #{m.msgIndex} ({m.role === 'user' ? t('common.you') : t('modal.mem.aiSpeaker')}):
                      </span>{' '}
                      <span>
                        {m.content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)}
                        {m.content.length > 140 ? '…' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
