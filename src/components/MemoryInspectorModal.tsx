import { modelRegistry } from '../core/models/ModelRegistry';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ChatMessage, ConversationMemory,
  EngineProfile, MemorySummaryBlock } from '../types/chat';
import {
  DEFAULT_MEMORY_WINDOW,
  resolveAutoAttachmentKeepCount,
  distillChatToGlobalMemory,
  ensureMessageIndices,
  getUncompressedMessages,
  hasGlobalMemoryContent,
  loadGlobalMemory,
  loadImageRetentionCount,
  loadDocumentRetentionCount,
  saveDocumentRetentionCount,
  type DocumentRetentionSetting,
  mergeMemoryBlockGroup,
  pinBlockToGlobalMemory,
  recalcLastCompressedIndex,
  removeGlobalMemoryPin,
  saveGlobalMemory,
  saveImageRetentionCount,
  subscribeGlobalMemoryChange,
  type GlobalCrossChatMemory,
  type ImageRetentionSetting,
} from '../services/memoryService';
import {
  loadEnabledModules,
  subscribeModuleRegistryChange,
} from '../modules/moduleRegistry';
import {
  getWorkbenchDbStats,
  loadWorkbenchDb,
  subscribeWorkbenchDbChange,
} from '../modules/workbench/workbenchDb';
import { WorkbenchMemoryTab } from './WorkbenchMemoryTab';
import { HebammeWindowHelpButton } from '../modules/hebamme/HebammeWindowHelpButton';
import { exportFileCrossPlatform } from '../utils/exportFile';
import { useTranslation } from '../i18n/LanguageContext';
import { ResizableModalFrame } from './ui/ResizableModalFrame';
import { GlobalArchitectureDirectiveField } from './memory/GlobalArchitectureDirectiveField';
import { loadCacheCompressionPrefs, resolveAdaptiveMemorySizing, saveCacheCompressionPrefs, subscribeCacheStateChange, type CacheCompressionPrefs } from '../utils/cacheManager';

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
  onChangeUtilityModel?: (nextModel: string) => void;
  assistantModelOptions?: Array<{ value: string; label: string }>;
  onUpdateMemory: (next: ConversationMemory) => void;
  onDeleteMemoryBlocks?: (blockIds: string[]) => Promise<void> | void;
  onCompressNow: () => void;
  onRecompressBlock: (blockId: string) => void;
  onOpenSettings: () => void;
  activeProfile?: EngineProfile | null;
  initialTab?: 'conversation' | 'workbench';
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
  activeProfile,
  memory,
  messages,
  isCompressing,
  compressingBlockId,
  memoryError,
  utilityModel,
  onChangeUtilityModel,
  assistantModelOptions = [],
  onUpdateMemory,
  onDeleteMemoryBlocks,
  onCompressNow,
  onRecompressBlock,
  onOpenSettings,
  initialTab,
}) => {
  const { t, language, locale } = useTranslation();
  const fmtBlocks = (n: number) => (n === 1 ? t('memoryInspector.unitBlockOne') : t('memoryInspector.unitBlocksMany', { count: n }));
  const [styleDraft, setStyleDraft] = useState(memory.styleAndFacts);
  const [userToggledLock, setUserToggledLock] = useState(false);
  useEffect(() => {
    const onSwitchTab = (ev: Event) => {
      const targetTab = (ev as CustomEvent<'conversation' | 'workbench'>).detail;
      if (targetTab === 'conversation' || targetTab === 'workbench') {
        setInspectorTab(targetTab);
      }
    };
    const onOpenConvBlocks = () => {
      const wrap = document.querySelector('[data-hebamme-spot="mem-blocks"]');
      if (!wrap) return;
      wrap.querySelectorAll('details').forEach((d) => { d.open = true; });
      const cards = wrap.querySelectorAll('details > div > div, .space-y-2\.5 > div');
      const first = cards[0];
      if (first instanceof HTMLElement) {
        wrap.querySelectorAll('[data-hebamme-spot="mem-first-block"]').forEach((n) => n.removeAttribute('data-hebamme-spot'));
        first.setAttribute('data-hebamme-spot', 'mem-first-block');
      }
    };
    window.addEventListener('matrixel:hebamme-switch-inspector-tab', onSwitchTab);
    window.addEventListener('matrixel:hebamme-open-conv-blocks', onOpenConvBlocks);
    return () => {
      window.removeEventListener('matrixel:hebamme-switch-inspector-tab', onSwitchTab);
      window.removeEventListener('matrixel:hebamme-open-conv-blocks', onOpenConvBlocks);
    };
  }, []);
  const [cachePrefs, setCachePrefs] = useState<CacheCompressionPrefs>(() => loadCacheCompressionPrefs());
  useEffect(() => subscribeCacheStateChange(() => setCachePrefs(loadCacheCompressionPrefs())), []);
  const [windowDraft, setWindowDraft] = useState(String(memory.windowSize));
  const [chunkDraft, setChunkDraft] = useState(String(memory.chunkSize));
  const [imageRetention, setImageRetention] = useState<ImageRetentionSetting>(() =>
    loadImageRetentionCount()
  );
  const [docRetention, setDocRetention] = useState<DocumentRetentionSetting>(() =>
    loadDocumentRetentionCount()
  );
  const [statsOpen, setStatsOpen] = useState(true);
  const [blockDrafts, setBlockDrafts] = useState<Record<string, string>>({});
  const [savedFlag, setSavedFlag] = useState<string | null>(null);
  const [globalSectionOpen, setGlobalSectionOpen] = useState(true);
  const [globalMemory, setGlobalMemory] = useState<GlobalCrossChatMemory>(() =>
    loadGlobalMemory()
  );
  const [coreEssenceDraft, setCoreEssenceDraft] = useState(
    () => loadGlobalMemory().coreEssence
  );
  const [architectureDirectiveDraft, setArchitectureDirectiveDraft] = useState(
    () => loadGlobalMemory().architectureDirective
  );
  const [projectStenogramDraft, setProjectStenogramDraft] = useState(
    () => loadGlobalMemory().projectStenogram
  );
  const [isDistillingGlobal, setIsDistillingGlobal] = useState(false);
  const [distillError, setDistillError] = useState<string | null>(null);
  const [newPinLabel, setNewPinLabel] = useState('');
  const [newPinContent, setNewPinContent] = useState('');
  const [showNewPinForm, setShowNewPinForm] = useState(false);
  const [workbenchModuleEnabled, setWorkbenchModuleEnabled] = useState<boolean>(
    () => loadEnabledModules().workbench
  );
  const [inspectorTab, setInspectorTab] = useState<'conversation' | 'workbench'>(
    'conversation'
  );
  const [workbenchBlockCount, setWorkbenchBlockCount] = useState<number>(0);
  const [rangeFromDraft, setRangeFromDraft] = useState<string>('1');
  const [rangeToDraft, setRangeToDraft] = useState<string>(() =>
    String(Math.max(1, memory.summaryBlocks.length))
  );
  const [groupSizeDraft, setGroupSizeDraft] = useState<string>('3');
  const [isMergingRange, setIsMergingRange] = useState<boolean>(false);
  const [mergeProgress, setMergeProgress] = useState<{ current: number; total: number } | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [showDeleteRangeModal, setShowDeleteRangeModal] = useState<boolean>(false);
  const [deleteRangeConfirmInput, setDeleteRangeConfirmInput] = useState<string>('');
  const [deleteRangeBackupBusy, setDeleteRangeBackupBusy] = useState<boolean>(false);
  const [deleteRangeBackupFeedback, setDeleteRangeBackupFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const mergeAbortRef = React.useRef<boolean>(false);
  const prevScopeRef = React.useRef<string>('');
  const prevBlockTextsRef = React.useRef<Record<string, string>>({});

  useEffect(() => {
    const count = Math.max(1, memory.summaryBlocks.length);
    setRangeFromDraft('1');
    setRangeToDraft(String(count));
    setMergeError(null);
    setShowDeleteRangeModal(false);
    setDeleteRangeConfirmInput('');
    setDeleteRangeBackupFeedback(null);
  }, [conversationId, isOpen]);

  useEffect(() => {
    const maxCount = Math.max(1, memory.summaryBlocks.length);
    const parsedTo = Number.parseInt(rangeToDraft, 10);
    if (Number.isNaN(parsedTo) || parsedTo > maxCount) {
      setRangeToDraft(String(maxCount));
    }
    const parsedFrom = Number.parseInt(rangeFromDraft, 10);
    if (Number.isNaN(parsedFrom) || parsedFrom > maxCount) {
      setRangeFromDraft('1');
    }
  }, [memory.summaryBlocks.length]);

  useEffect(() => {
    return subscribeModuleRegistryChange((next) => {
      setWorkbenchModuleEnabled(next.workbench);
      if (!next.workbench) {
        setInspectorTab('conversation');
      }
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTab === 'workbench' && workbenchModuleEnabled) {
      setInspectorTab('workbench');
    } else if (initialTab === 'conversation') {
      setInspectorTab('conversation');
    }
  }, [isOpen, initialTab, workbenchModuleEnabled]);

  useEffect(() => {
    if (!isOpen || !workbenchModuleEnabled) return;
    let cancelled = false;
    void loadWorkbenchDb().then((db) => {
      if (!cancelled) {
        setWorkbenchBlockCount(getWorkbenchDbStats(db).blockCount);
      }
    });
    const unsub = subscribeWorkbenchDbChange((db) => {
      if (!cancelled) {
        setWorkbenchBlockCount(getWorkbenchDbStats(db).blockCount);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isOpen, workbenchModuleEnabled]);

  useEffect(() => {
    const syncGlobal = () => {
      const fresh = loadGlobalMemory();
      setGlobalMemory(fresh);
    };
    return subscribeGlobalMemoryChange(syncGlobal);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      prevScopeRef.current = '';
      prevBlockTextsRef.current = {};
      return;
    }
    const freshGlobal = loadGlobalMemory();
    setGlobalMemory(freshGlobal);
    setCoreEssenceDraft(freshGlobal.coreEssence);
    setArchitectureDirectiveDraft(freshGlobal.architectureDirective);
    setProjectStenogramDraft(freshGlobal.projectStenogram);
    setDistillError(null);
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
    setUserToggledLock(false);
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
      humanMap.set('self', t('memoryInspector.selfAuthor'));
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
      const keepCount = imageRetention === 'auto' ? resolveAutoAttachmentKeepCount('image', { isLocalEngine: activeProfile?.provider === 'ollama' || activeProfile?.provider === 'openai-compatible', contextTokens: activeProfile?.numCtx }) : Math.max(1, Math.floor(imageRetention));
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

  const globalWordCount = useMemo(() => {
    const parts = [
      globalMemory.coreEssence,
      globalMemory.architectureDirective,
      globalMemory.projectStenogram,
      ...globalMemory.pinnedBlocks.map((p) => `${p.label} ${p.content}`),
    ];
    return parts.reduce((sum, text) => sum + countWords(text), 0);
  }, [globalMemory]);

  if (!isOpen) return null;

  const sortedBlocks = [...memory.summaryBlocks].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const utilityLabel = modelRegistry.formatLabel(utilityModel, activeModelLabel || 'Auto');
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

  const handleToggleStyleLock = () => {
    setUserToggledLock(true);
    onUpdateMemory({
      ...memory,
      styleLocked: !memory.styleLocked,
      updatedAt: Date.now(),
    });
  };

  const handleSaveStyle = () => {
    const nextLocked = userToggledLock ? Boolean(memory.styleLocked) : true;
    onUpdateMemory({
      ...memory,
      styleAndFacts: styleDraft.trim(),
      styleLocked: nextLocked,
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
    const idx = sortedBlocks.findIndex((b) => b.id === blockId);
    if (idx === -1 || isCompressing || isMergingRange) return;
    const pos = String(idx + 1);
    setRangeFromDraft(pos);
    setRangeToDraft(pos);
    setDeleteRangeConfirmInput('');
    setDeleteRangeBackupFeedback(null);
    setShowDeleteRangeModal(true);
  };

  const totalBlockCount = sortedBlocks.length;
  const parsedFromRaw = Number.parseInt(rangeFromDraft, 10);
  const parsedToRaw = Number.parseInt(rangeToDraft, 10);
  const parsedGroupRaw = Number.parseInt(groupSizeDraft, 10);
  const clampedFrom =
    totalBlockCount > 0
      ? Math.max(1, Math.min(totalBlockCount, Number.isNaN(parsedFromRaw) ? 1 : parsedFromRaw))
      : 1;
  const clampedTo =
    totalBlockCount > 0
      ? Math.max(
          clampedFrom,
          Math.min(totalBlockCount, Number.isNaN(parsedToRaw) ? totalBlockCount : parsedToRaw)
        )
      : 1;
  const clampedGroupSize = Math.max(2, Math.min(25, Number.isNaN(parsedGroupRaw) ? 3 : parsedGroupRaw));
  const selectedRangeBlocks = sortedBlocks.slice(clampedFrom - 1, clampedTo);
  const expectedMergedCount =
    selectedRangeBlocks.length > 0 ? Math.ceil(selectedRangeBlocks.length / clampedGroupSize) : 0;
  const untouchedBlockCount = Math.max(0, totalBlockCount - selectedRangeBlocks.length);
  const canMergeSelectedRange =
    !isCompressing && !isMergingRange && selectedRangeBlocks.length >= 2;
  const canDeleteSelectedRange =
    !isCompressing && !isMergingRange && selectedRangeBlocks.length >= 1;

  const handleMergeBlockRange = async () => {
    if (!canMergeSelectedRange) return;
    const prefix = sortedBlocks.slice(0, clampedFrom - 1);
    const target = sortedBlocks.slice(clampedFrom - 1, clampedTo);
    const suffix = sortedBlocks.slice(clampedTo);

    const groups: MemorySummaryBlock[][] = [];
    for (let i = 0; i < target.length; i += clampedGroupSize) {
      groups.push(target.slice(i, i + clampedGroupSize));
    }
    if (groups.length === 0) return;

    mergeAbortRef.current = false;
    setIsMergingRange(true);
    setMergeError(null);
    setMergeProgress({ current: 0, total: groups.length });

    const finishedMerged: MemorySummaryBlock[] = [];
    try {
      for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
        if (mergeAbortRef.current) break;
        setMergeProgress({ current: gIdx + 1, total: groups.length });
        const group = groups[gIdx];
        const mergedBlock =
          group.length === 1
            ? { ...group[0] }
            : await mergeMemoryBlockGroup({
                blocks: group,
                currentStyleAndFacts: styleDraft.trim() || memory.styleAndFacts,
                utilityModel,
                fallbackActiveModel: activeModelLabel,
              });
        finishedMerged.push(mergedBlock);
        const remainingTarget = groups.slice(gIdx + 1).flat();
        const nextBlocks = [...prefix, ...finishedMerged, ...remainingTarget, ...suffix];
        onUpdateMemory({
          ...memory,
          summaryBlocks: nextBlocks,
          lastCompressedMsgIndex: Math.max(
            memory.lastCompressedMsgIndex,
            recalcLastCompressedIndex(nextBlocks)
          ),
          updatedAt: Date.now(),
        });
      }
      if (!mergeAbortRef.current) {
        const nextTotal = prefix.length + finishedMerged.length + suffix.length;
        setRangeFromDraft('1');
        setRangeToDraft(String(Math.max(1, nextTotal)));
      }
    } catch (err) {
      setMergeError(
        err instanceof Error
          ? err.message
          : t('memoryInspector.ui.failedToMergeSummary')
      );
    } finally {
      setIsMergingRange(false);
      setMergeProgress(null);
    }
  };

  const deleteConfirmWord = t('memoryInspector.deleteConfirmWord');
  const isDeleteRangeConfirmed =
    deleteRangeConfirmInput.trim().toUpperCase() === deleteConfirmWord;
  const deleteRangeFirstMsg = selectedRangeBlocks[0]?.fromMsgIndex ?? 1;
  const deleteRangeLastMsg =
    selectedRangeBlocks[selectedRangeBlocks.length - 1]?.toMsgIndex ?? deleteRangeFirstMsg;

  const handleDeleteBlockRange = () => {
    if (!canDeleteSelectedRange) return;
    setDeleteRangeConfirmInput('');
    setDeleteRangeBackupFeedback(null);
    setShowDeleteRangeModal(true);
  };

  const handleBackupMemoryBeforeRangeDelete = async () => {
    if (deleteRangeBackupBusy) return;
    setDeleteRangeBackupBusy(true);
    setDeleteRangeBackupFeedback(null);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `matrixel-gedaechtnis-backup-${dateStamp}.json`;
      const payload = {
        conversationTitle,
        exportedAt: new Date().toISOString(),
        memory,
        messages,
      };
      const result = await exportFileCrossPlatform(
        filename,
        JSON.stringify(payload, null, 2),
        'application/json'
      );
      if (result.cancelled) return;
      setDeleteRangeBackupFeedback({
        ok: true,
        message: t('memoryInspector.ui.backupHasBeenCreated', { v1: filename }),
      });
    } catch {
      setDeleteRangeBackupFeedback({
        ok: false,
        message: t('memoryInspector.ui.failedToExportMemory'),
      });
    } finally {
      setDeleteRangeBackupBusy(false);
    }
  };

  const handleConfirmDeleteBlockRange = () => {
    if (!canDeleteSelectedRange || !isDeleteRangeConfirmed) return;
    const remaining = [
      ...sortedBlocks.slice(0, clampedFrom - 1),
      ...sortedBlocks.slice(clampedTo),
    ];
    if (onDeleteMemoryBlocks) {
      void onDeleteMemoryBlocks(selectedRangeBlocks.map((b) => b.id));
    } else {
      onUpdateMemory({
        ...memory,
        summaryBlocks: remaining,
        lastCompressedMsgIndex: recalcLastCompressedIndex(remaining),
        updatedAt: Date.now(),
      });
    }
    setRangeFromDraft('1');
    setRangeToDraft(String(Math.max(1, remaining.length)));
    setMergeError(null);
    setShowDeleteRangeModal(false);
    setDeleteRangeConfirmInput('');
    setDeleteRangeBackupFeedback(null);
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

  const globalHasActiveContent = hasGlobalMemoryContent(globalMemory);
  const globalApproxTokens = Math.round(globalWordCount * TOKENS_PER_WORD);
  const coreEssenceDirty = coreEssenceDraft !== globalMemory.coreEssence;
  const architectureDirectiveDirty =
    architectureDirectiveDraft !== globalMemory.architectureDirective;
  const projectStenogramDirty = projectStenogramDraft !== globalMemory.projectStenogram;

  const handleToggleGlobalEnabled = () => {
    const updated = saveGlobalMemory({
      ...globalMemory,
      enabled: !globalMemory.enabled,
      updatedAt: Date.now(),
    });
    setGlobalMemory(updated);
  };

  const handleSaveGlobalCoreEssence = () => {
    const updated = saveGlobalMemory({
      ...globalMemory,
      coreEssence: coreEssenceDraft.trim(),
      updatedAt: Date.now(),
    });
    setGlobalMemory(updated);
    setCoreEssenceDraft(updated.coreEssence);
    flashSaved('global-core');
  };

  const handleSaveGlobalArchitectureDirective = () => {
    const updated = saveGlobalMemory({
      ...globalMemory,
      architectureDirective: architectureDirectiveDraft.trim(),
      updatedAt: Date.now(),
    });
    setGlobalMemory(updated);
    setArchitectureDirectiveDraft(updated.architectureDirective);
    flashSaved('global-arch');
  };

  const handleSaveGlobalStenogram = () => {
    const updated = saveGlobalMemory({
      ...globalMemory,
      projectStenogram: projectStenogramDraft.trim(),
      updatedAt: Date.now(),
    });
    setGlobalMemory(updated);
    setProjectStenogramDraft(updated.projectStenogram);
    flashSaved('global-steno');
  };

  const handleDistillChatToGlobal = async () => {
    if (isDistillingGlobal) return;
    setIsDistillingGlobal(true);
    setDistillError(null);
    try {
      const updated = await distillChatToGlobalMemory({
        chatTitle: conversationTitle,
        styleAndFacts: styleDraft.trim() || memory.styleAndFacts,
        summaryBlocks: memory.summaryBlocks,
        existingGlobal: {
          ...globalMemory,
          coreEssence: coreEssenceDraft,
          architectureDirective: architectureDirectiveDraft,
          projectStenogram: projectStenogramDraft,
        },
        utilityModel,
        fallbackActiveModel: activeModelLabel,
      });
      setGlobalMemory(updated);
      setCoreEssenceDraft(updated.coreEssence);
      setGlobalSectionOpen(true);
      flashSaved('global-distill');
    } catch (err) {
      setDistillError(
        err instanceof Error
          ? err.message
          : t('memoryInspector.ui.failedToDistillChat')
      );
    } finally {
      setIsDistillingGlobal(false);
    }
  };

  const handlePinBlockToGlobal = (block: MemorySummaryBlock) => {
    const textToPin = (blockDrafts[block.id] ?? block.text).trim();
    if (!textToPin) return;
    const updated = pinBlockToGlobalMemory({
      label: `Msg #${block.fromMsgIndex}–#${block.toMsgIndex}`,
      content: textToPin,
      sourceChatTitle: hasActiveConversation ? conversationTitle : undefined,
    });
    setGlobalMemory(updated);
    flashSaved(`pin-${block.id}`);
  };

  const handleCreateManualPin = () => {
    if (!newPinContent.trim()) return;
    const updated = pinBlockToGlobalMemory({
      label: newPinLabel.trim() || t('memoryInspector.ui.noteRule'),
      content: newPinContent.trim(),
      sourceChatTitle: hasActiveConversation ? conversationTitle : undefined,
    });
    setGlobalMemory(updated);
    setNewPinLabel('');
    setNewPinContent('');
    setShowNewPinForm(false);
    flashSaved('global-pin-added');
  };

  const handleDeleteGlobalPin = (pinId: string) => {
    const updated = removeGlobalMemoryPin(pinId);
    setGlobalMemory(updated);
  };

  const canDistillCurrentChat =
    hasActiveConversation &&
    !isDistillingGlobal &&
    !isCompressing &&
    (styleDraft.trim().length > 0 || memory.summaryBlocks.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4">
      <ResizableModalFrame
        storageKey="memory"
        defaultWidth={workbenchModuleEnabled && inspectorTab === 'workbench' ? 896 : 820}
        minWidth={560}
        maxWidth={1240}
        ariaLabel={t('memoryInspector.title')}
        className="w-full max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--lumina-surface-elevated)] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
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
                {workbenchModuleEnabled && inspectorTab === 'workbench'
                  ? t('memoryInspector.ui.isolatedWorkbenchMemoryCode')
                  : hasActiveConversation
                    ? conversationTitle
                    : t('modal.mem.defaultForNextChat')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <HebammeWindowHelpButton windowId="memory-inspector" currentTab={inspectorTab} />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5]"
              aria-label={t('modal.mem.closeAria')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Prominent Tab Switcher when Workbench Module is active */}
        {workbenchModuleEnabled && (
          <div className="px-5 pt-3 pb-2.5 border-b border-black/8 dark:border-white/8 bg-[var(--lumina-surface-elevated)]">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--lumina-surface)] border border-black/6 dark:border-white/6">
              <button
                type="button"
                onClick={() => setInspectorTab('conversation')}
                className={`min-h-[40px] flex items-center justify-center gap-2 rounded-xl px-3 text-xs sm:text-sm font-semibold transition-all ${
                  inspectorTab === 'conversation'
                    ? 'bg-white dark:bg-[#282A2C] text-[#1F1F1F] dark:text-[#E3E3E3] shadow-xs ring-1 ring-black/6 dark:ring-white/10'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <span>{t('memoryInspector.ui.conversationMemory')}</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('workbench')}
                className={`min-h-[40px] flex items-center justify-center gap-2 rounded-xl px-3 text-xs sm:text-sm font-semibold transition-all ${
                  inspectorTab === 'workbench'
                    ? 'bg-white dark:bg-[#282A2C] text-[var(--lumina-accent-text)] shadow-xs ring-1 ring-[var(--lumina-accent)]/35'
                    : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3]'
                }`}
              >
                <span>{t('memoryInspector.ui.workbenchMemory')}</span>
                {workbenchBlockCount > 0 && (
                  <span className="rounded-md bg-[var(--lumina-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--lumina-accent-text)] tabular-nums">
                    {workbenchBlockCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 pb-safe">
          {workbenchModuleEnabled && inspectorTab === 'workbench' ? (
            <div data-hebamme-spot="mem-workbench" className="rounded-2xl"><WorkbenchMemoryTab isActive={isOpen && inspectorTab === 'workbench'} /></div>
          ) : (
            <div data-hebamme-spot="mem-conv-overview" className="rounded-2xl p-1 -m-1 space-y-5">
          {/* Ebene 3: Chat-übergreifendes Über-Gedächtnis */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => setGlobalSectionOpen((prev) => !prev)}
                aria-expanded={globalSectionOpen}
                className="flex items-start gap-2.5 text-left flex-1 min-w-0 group"
              >
                <div className="w-8 h-8 rounded-xl bg-[var(--lumina-accent-soft)]/70 flex items-center justify-center shrink-0 mt-0.5">
                  <Globe className="w-4 h-4 text-[var(--lumina-accent-text)]" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('memoryInspector.ui.level3CrossChat')}
                    </span>
                    <span className="rounded-md border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/50 px-2 py-0.5 text-[11px] font-mono tabular-nums text-[var(--lumina-accent-text)]">
                      {globalWordCount > 0
                        ? `~${formatCompactTokens(globalApproxTokens, locale)} Tokens`
                        : t('memoryInspector.ui.empty')}
                    </span>
                    {globalHasActiveContent && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                        title={t('memoryInspector.ui.globalMemoryActive')}
                      />
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('memoryInspector.ui.automaticallyInjectedIntoEvery')}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0 pt-0.5">
                <span
                  className={`text-xs font-medium tabular-nums transition-colors ${
                    globalMemory.enabled
                      ? 'text-[var(--lumina-accent-text)]'
                      : 'text-[#5F6368] dark:text-[#9AA0A6]'
                  }`}
                >
                  {globalMemory.enabled ? t('modal.mem.on') : t('modal.mem.off')}
                </span>
                <button
                  id="global-memory-enabled-switch"
                  type="button"
                  role="switch"
                  aria-checked={globalMemory.enabled}
                  aria-label={t('memoryInspector.ui.toggleLevel3Global')}
                  onClick={handleToggleGlobalEnabled}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ${
                    globalMemory.enabled
                      ? 'bg-[var(--lumina-accent)]'
                      : 'bg-black/20 dark:bg-white/20'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${
                      globalMemory.enabled ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setGlobalSectionOpen((prev) => !prev)}
                  className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5"
                  aria-label={globalSectionOpen ? t('settings.data.dangerCollapse') : t('settings.data.dangerExpand')}
                >
                  {globalSectionOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {globalSectionOpen && (
              <div className="space-y-4 pt-3 border-t border-black/8 dark:border-white/8">
                {/* Distill Current Chat Button */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!canDistillCurrentChat}
                    onClick={() => {
                      void handleDistillChatToGlobal();
                    }}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-2 text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
                    title={
                      !hasActiveConversation ||
                      (styleDraft.trim().length === 0 && memory.summaryBlocks.length === 0)
                        ? t('memoryInspector.ui.requiresAChatProfile')
                        : t('memoryInspector.ui.distillsThisChatProfile')
                    }
                  >
                    {isDistillingGlobal ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>{t('memoryInspector.ui.distillingIntoGlobalMemory')}</span>
                      </>
                    ) : savedFlag === 'global-distill' ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('memoryInspector.ui.distilledIntoGlobalMemory')}</span>
                      </>
                    ) : (
                      <span>
                        {t('memoryInspector.ui.distillThisChatInto')}
                      </span>
                    )}
                  </button>
                  <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('memoryInspector.ui.model', { v1: utilityLabel })}
                  </span>
                </div>

                {distillError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{distillError}</span>
                  </div>
                )}

                {/* Core Essence */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="global-core-essence"
                      className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
                    >
                      {t('memoryInspector.ui.crossChatCoreEssence')}
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      {countWords(coreEssenceDraft)} {t('memoryInspector.ui.words')}
                    </span>
                  </div>
                  <textarea
                    id="global-core-essence"
                    rows={3}
                    value={coreEssenceDraft}
                    onChange={(e) => setCoreEssenceDraft(e.target.value)}
                    placeholder={t('memoryInspector.ui.eGWorkingStyle')}
                    className="w-full rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 p-3 text-xs sm:text-sm leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                  />
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={handleSaveGlobalCoreEssence}
                      disabled={!coreEssenceDirty && savedFlag !== 'global-core'}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-45 transition-colors"
                    >
                      {savedFlag === 'global-core' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('common.saved')}</span>
                        </>
                      ) : (
                        <span>{t('common.save')}</span>
                      )}
                    </button>
                  </div>
                </div>

                <GlobalArchitectureDirectiveField
                  value={architectureDirectiveDraft}
                  dirty={architectureDirectiveDirty}
                  saved={savedFlag === 'global-arch'}
                  wordCount={countWords(architectureDirectiveDraft)}
                  onChange={setArchitectureDirectiveDraft}
                  onSave={handleSaveGlobalArchitectureDirective}
                />

                {/* Project Stenogram */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="global-project-stenogram"
                      className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
                    >
                      {t('memoryInspector.ui.projectStenogramBuildPlan')}
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      {countWords(projectStenogramDraft)} {t('memoryInspector.ui.words')}
                    </span>
                  </div>
                  <textarea
                    id="global-project-stenogram"
                    rows={3}
                    value={projectStenogramDraft}
                    onChange={(e) => setProjectStenogramDraft(e.target.value)}
                    placeholder={t('memoryInspector.ui.compactCodeProjectIndex')}
                    className="w-full rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 p-3 text-xs sm:text-sm leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                  />
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={handleSaveGlobalStenogram}
                      disabled={!projectStenogramDirty && savedFlag !== 'global-steno'}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-3 py-1 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] disabled:opacity-45 transition-colors"
                    >
                      {savedFlag === 'global-steno' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('common.saved')}</span>
                        </>
                      ) : (
                        <span>{t('common.save')}</span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Pinned Cross-Chat Blocks */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      {t('memoryInspector.ui.pinnedKnowledgeBlocks', { v1: globalMemory.pinnedBlocks.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNewPinForm((prev) => !prev)}
                      className="min-h-[32px] inline-flex items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('memoryInspector.ui.newPin')}</span>
                    </button>
                  </div>

                  {showNewPinForm && (
                    <div className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20] p-3 space-y-2">
                      <input
                        type="text"
                        value={newPinLabel}
                        onChange={(e) => setNewPinLabel(e.target.value)}
                        placeholder={t('memoryInspector.ui.pinTitleLabel')}
                        className="w-full min-h-[36px] rounded-lg bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <textarea
                        rows={2}
                        value={newPinContent}
                        onChange={(e) => setNewPinContent(e.target.value)}
                        placeholder={t('memoryInspector.ui.importantDecisionApiContract')}
                        className="w-full rounded-lg bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 p-2.5 text-xs leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewPinForm(false);
                            setNewPinLabel('');
                            setNewPinContent('');
                          }}
                          className="min-h-[32px] rounded-lg px-2.5 py-1 text-xs text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/5"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCreateManualPin}
                          disabled={!newPinContent.trim()}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1 text-xs font-medium disabled:opacity-45"
                        >
                          <Pin className="w-3 h-3" />
                          <span>{t('contextMenu.pin')}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {globalMemory.pinnedBlocks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-black/12 dark:border-white/12 px-3.5 py-3 text-center text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('memoryInspector.ui.noPinnedBlocksYet')}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {globalMemory.pinnedBlocks.map((pin) => (
                        <div
                          key={pin.id}
                          className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Pin className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                {pin.label}
                              </span>
                              {pin.sourceChatTitle && (
                                <span className="rounded-md bg-black/5 dark:bg-white/8 px-2 py-0.5 text-[10px] text-[#5F6368] dark:text-[#9AA0A6] truncate max-w-[200px]">
                                  {pin.sourceChatTitle}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteGlobalPin(pin.id)}
                              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 transition-colors shrink-0"
                              title={t('memoryInspector.ui.removePin')}
                              aria-label={t('memoryInspector.ui.removePin')}
                            >
                              ×
                            </button>
                          </div>
                          <p className="text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5] whitespace-pre-wrap">
                            {pin.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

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
            <div data-hebamme-spot="mem-master" className="flex items-start justify-between gap-4 rounded-xl p-1 -m-1">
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

            {(() => {
              const autoSizing = resolveAdaptiveMemorySizing(memory, activeProfile, activeProfile?.selectedModel, cachePrefs);
              const lockedByAuto = Boolean(cachePrefs.autoAdaptToModel);
              const lockedCls = lockedByAuto
                ? 'opacity-55 cursor-not-allowed bg-black/[0.04] dark:bg-white/[0.04]'
                : 'bg-white dark:bg-[#1E1F20]';
              return (
                <div data-hebamme-spot="mem-window" className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/8 dark:border-white/8 rounded-xl p-1 -m-1">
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
                      disabled={lockedByAuto}
                      readOnly={lockedByAuto}
                      value={lockedByAuto ? String(autoSizing.windowSize) : windowDraft}
                      onChange={(e) => handleWindowChange(e.target.value)}
                      onBlur={handleWindowBlur}
                      className={`w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 px-3 text-sm font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] ${lockedCls}`}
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
                      disabled={lockedByAuto}
                      readOnly={lockedByAuto}
                      value={lockedByAuto ? String(autoSizing.chunkSize) : chunkDraft}
                      onChange={(e) => handleChunkChange(e.target.value)}
                      onBlur={handleChunkBlur}
                      className={`w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 px-3 text-sm font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] ${lockedCls}`}
                    />
                  </div>
                </div>
              );
            })()}

            {(() => {
              const sizing = resolveAdaptiveMemorySizing(memory, activeProfile, activeProfile?.selectedModel, cachePrefs);
              return (
                <div data-hebamme-spot="mem-cache" className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">{t('modal.mem.cacheCardTitle')}</span>
                    <span className="inline-flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => <span key={i} style={{ backgroundColor: 'var(--lumina-accent)' }} className="w-1.5 h-1.5 rounded-full opacity-90" />)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => setCachePrefs(saveCacheCompressionPrefs({ mode: 'thermal' }))} className={`rounded-xl px-3 py-2 text-xs font-medium text-left border transition-all ${cachePrefs.mode === 'thermal' ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]' : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'}`}>{t('modal.mem.cacheModeThermal')}</button>
                    <button type="button" onClick={() => setCachePrefs(saveCacheCompressionPrefs({ mode: 'immediate' }))} className={`rounded-xl px-3 py-2 text-xs font-medium text-left border transition-all ${cachePrefs.mode === 'immediate' ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]' : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'}`}>{t('modal.mem.cacheModeImmediate')}</button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">{cachePrefs.mode === 'thermal' ? t('modal.mem.cacheModeDescThermal') : t('modal.mem.cacheModeDescImmediate')}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">{t('modal.mem.cacheTtlLabel')}</span>
                    <div className="inline-flex items-center gap-1">
                      {[3, 5, 10, 15, 30].map((m) => (
                        <button key={m} type="button" onClick={() => setCachePrefs(saveCacheCompressionPrefs({ ttlMinutes: m }))} className={`rounded-lg px-2 py-1 text-[11px] font-mono font-semibold transition-colors ${cachePrefs.ttlMinutes === m ? 'bg-[var(--lumina-accent)] text-white' : 'bg-black/5 dark:bg-white/8 text-[#5F6368] dark:text-[#9AA0A6]'}`}>{m}m</button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-start justify-between gap-3 pt-1 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">{t('modal.mem.cacheAutoAdaptLabel')}</div>
                      {sizing.isAutoAdapted && <div className="text-[11px] font-mono text-[var(--lumina-accent-text)] mt-0.5">{t('modal.mem.cacheAutoAdaptActive', { win: sizing.windowSize, chunk: sizing.chunkSize })}</div>}
                    </div>
                    <input type="checkbox" checked={cachePrefs.autoAdaptToModel} onChange={(e) => setCachePrefs(saveCacheCompressionPrefs({ autoAdaptToModel: e.target.checked }))} className="mt-0.5 w-4 h-4 rounded accent-[var(--lumina-accent)] shrink-0" />
                  </label>
                  <label className="flex items-center justify-between gap-3 pt-0.5 cursor-pointer">
                    <span className="text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">{t('modal.mem.cacheShowPearlsLabel')}</span>
                    <input type="checkbox" checked={cachePrefs.showComposerPearls} onChange={(e) => setCachePrefs(saveCacheCompressionPrefs({ showComposerPearls: e.target.checked }))} className="w-4 h-4 rounded accent-[var(--lumina-accent)] shrink-0" />
                  </label>
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const fn = (window as unknown as { __matrixelFlightLog?: () => string }).__matrixelFlightLog;
                        const logTxt = fn ? fn() : '';
                        void navigator.clipboard?.writeText(logTxt || '(empty)');
                      }}
                      className="rounded-lg border border-black/10 dark:border-white/12 px-2.5 py-1 text-[11px] font-mono text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/8 transition-colors"
                    >
                      📋 {t('modal.mem.copyDiagLog')}
                    </button>
                  </div>
                </div>
              );
            })()}

            {(() => {
              const curSizing = resolveAdaptiveMemorySizing(memory, activeProfile, activeProfile?.selectedModel, cachePrefs);
              const isLocalProf = activeProfile?.provider === 'ollama' || activeProfile?.provider === 'openai-compatible';
              const autoImgBase = resolveAutoAttachmentKeepCount('image', { isLocalEngine: isLocalProf, contextTokens: activeProfile?.numCtx });
              const maxRetentionWindow = Math.max(4, curSizing.isAutoAdapted ? curSizing.windowSize : (memory.windowSize || DEFAULT_MEMORY_WINDOW));
              const isRetentionAuto = imageRetention === 'auto';
              const isRetentionAll = !isRetentionAuto && (imageRetention === 'all' || imageRetention >= maxRetentionWindow);
              const retentionSliderValue = isRetentionAuto ? autoImgBase : isRetentionAll ? maxRetentionWindow : Math.max(1, imageRetention);
              const retentionValueLabel = isRetentionAuto
                ? `✨ Auto (~${autoImgBase})`
                : isRetentionAll
                ? t('settings.engines.catAll')
                : retentionSliderValue === 1
                ? t('archive.msgCountOne')
                : t('archive.msgCountMany', { count: retentionSliderValue });
              const retentionDescription = isRetentionAuto
                ? t('modal.mem.imageRetentionDescAuto', { count: autoImgBase })
                : isRetentionAll
                ? t('modal.mem.retentionDescAll')
                : retentionSliderValue === 1
                ? t('modal.mem.retentionDescOne')
                : retentionSliderValue <= 4
                ? t('modal.mem.retentionDescShort', { count: retentionSliderValue })
                : t('modal.mem.retentionDescLong', { count: retentionSliderValue });

              return (
                <div data-hebamme-spot="mem-media" className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <label htmlFor="mem-image-retention-slider" className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('modal.mem.imageRetentionLabel')}
                      </label>
                      <span className="rounded-md border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 px-2 py-0.5 text-[10px] font-medium text-[var(--lumina-accent-soft-fg)]">
                        {t('modal.mem.docRetentionBadge')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setImageRetention(saveImageRetentionCount(isRetentionAuto ? autoImgBase : 'auto'))}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          isRetentionAuto
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] shadow-2xs'
                            : 'border-black/12 dark:border-white/15 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/8'
                        }`}
                      >
                        ✨ Auto
                      </button>
                      <span className="rounded-lg bg-[var(--lumina-accent-soft)] px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums text-[var(--lumina-accent-soft-fg)] shrink-0">
                        {retentionValueLabel}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <input
                      id="mem-image-retention-slider"
                      type="range"
                      min={1}
                      max={maxRetentionWindow}
                      step={1}
                      disabled={isRetentionAuto}
                      value={retentionSliderValue}
                      onChange={(e) => {
                        const raw = Number.parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) return;
                        setImageRetention(saveImageRetentionCount(raw >= maxRetentionWindow ? 'all' : Math.max(1, raw)));
                      }}
                      className={`w-full h-2 rounded-lg accent-[var(--lumina-accent)] ${isRetentionAuto ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>1</span>
                      <span>{t('modal.mem.allWithCount', { count: maxRetentionWindow })}</span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">{retentionDescription}</p>
                </div>
              );
            })()}

            {(() => {
              const curSizing = resolveAdaptiveMemorySizing(memory, activeProfile, activeProfile?.selectedModel, cachePrefs);
              const isLocalProf = activeProfile?.provider === 'ollama' || activeProfile?.provider === 'openai-compatible';
              const autoDocBase = resolveAutoAttachmentKeepCount('doc', { isLocalEngine: isLocalProf, contextTokens: activeProfile?.numCtx });
              const maxDocWindow = Math.max(4, curSizing.isAutoAdapted ? curSizing.windowSize : (memory.windowSize || DEFAULT_MEMORY_WINDOW));
              const isDocAuto = docRetention === 'auto';
              const isDocAll = !isDocAuto && (docRetention === 'all' || docRetention >= maxDocWindow);
              const docSliderValue = isDocAuto ? autoDocBase : isDocAll ? maxDocWindow : Math.max(1, docRetention);
              const docValueLabel = isDocAuto
                ? `✨ Auto (~${autoDocBase})`
                : isDocAll
                ? t('settings.engines.catAll')
                : docSliderValue === 1
                ? t('archive.msgCountOne')
                : t('archive.msgCountMany', { count: docSliderValue });
              const docDescription = isDocAuto
                ? t('modal.mem.docRetentionDescAuto', { count: autoDocBase })
                : isDocAll
                ? t('modal.mem.docRetentionDescAll')
                : docSliderValue === 1
                ? t('modal.mem.docRetentionDescOne')
                : docSliderValue <= 4
                ? t('modal.mem.docRetentionDescShort', { count: docSliderValue })
                : t('modal.mem.docRetentionDescLong', { count: docSliderValue });

              return (
                <div data-hebamme-spot="mem-docs" className="rounded-xl border border-[var(--lumina-accent)]/35 bg-white dark:bg-[#1E1F20] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <label htmlFor="mem-doc-retention-slider" className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {t('modal.mem.docRetentionLabel')}
                      </label>
                      <span className="rounded-md border border-[var(--lumina-accent)]/35 bg-[var(--lumina-accent-soft)]/55 px-2 py-0.5 text-[10px] font-medium text-[var(--lumina-accent-soft-fg)]">
                        {t('modal.mem.docRetentionBadge')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDocRetention(saveDocumentRetentionCount(isDocAuto ? autoDocBase : 'auto'))}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          isDocAuto
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] shadow-2xs'
                            : 'border-black/12 dark:border-white/15 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/8'
                        }`}
                      >
                        ✨ Auto
                      </button>
                      <span className="rounded-lg bg-[var(--lumina-accent-soft)] px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums text-[var(--lumina-accent-soft-fg)] shrink-0">
                        {docValueLabel}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <input
                      id="mem-doc-retention-slider"
                      type="range"
                      min={1}
                      max={maxDocWindow}
                      step={1}
                      disabled={isDocAuto}
                      value={docSliderValue}
                      onChange={(e) => {
                        const raw = Number.parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) return;
                        setDocRetention(saveDocumentRetentionCount(raw >= maxDocWindow ? 'all' : Math.max(1, raw)));
                      }}
                      className={`w-full h-2 rounded-lg accent-[var(--lumina-accent)] ${isDocAuto ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>1</span>
                      <span>{t('modal.mem.allWithCount', { count: maxDocWindow })}</span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">{docDescription}</p>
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
            <div data-hebamme-spot="mem-stats" className="rounded-xl bg-white dark:bg-[#1E1F20] border border-black/8 dark:border-white/8 p-3.5 space-y-3">
              <button
                type="button"
                onClick={() => setStatsOpen((prev) => !prev)}
                aria-expanded={statsOpen}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('memoryInspector.ui.memoryStatisticsEfficiencyBalance')}
                  </span>
                  {memoryStats.savingsPercent > 0 ? (
                    <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                      -{memoryStats.savingsPercent.toLocaleString(locale, {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}{' '}
                      % {t('memoryInspector.ui.tokensCall')}
                    </span>
                  ) : (
                    <span className="rounded-md border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] px-2 py-0.5 text-[10px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('memoryInspector.ui.liveMetrics')}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] group-hover:text-[#1F1F1F] dark:group-hover:text-[#E3E3E3] shrink-0">
                  {!statsOpen && (
                    <span className="font-mono tabular-nums hidden sm:inline">
                      ≈ {memoryStats.bookPages.toLocaleString(locale)}{' '}
                      {t('memoryInspector.ui.pages')}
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
                        {t('memoryInspector.ui.memoryEfficiencyTokenSavings')}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          memoryStats.savingsPercent > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#5F6368] dark:text-[#9AA0A6]'
                        }`}
                      >
                        {memoryStats.rawTokensTotal === 0
                          ? t('memoryInspector.ui.0')
                          : memoryStats.savingsPercent > 0
                          ? `-${memoryStats.savingsPercent.toLocaleString(locale, {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })} %`
                          : t('memoryInspector.ui.00UncompressedYet')}
                      </span>
                    </div>

                    <div
                      className="h-2 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={Math.round(memoryStats.savingsPercent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={t('memoryInspector.ui.tokenSavingsPercentage')}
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
                        {t('memoryInspector.ui.active')} ~
                        {formatCompactTokens(memoryStats.activeMemoryTokens, locale)}{' '}
                        {t('memoryInspector.ui.tokensVs')} ~
                        {formatCompactTokens(memoryStats.rawTokensTotal, locale)}{' '}
                        {t('memoryInspector.ui.rawTokens')}
                        {memoryStats.savingsPercent > 0
                          ? ` · -${memoryStats.savingsPercent.toLocaleString(locale, {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })} %`
                          : ''}
                      </span>
                      {memoryStats.rawTokensTotal > memoryStats.activeMemoryTokens && (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          {t('memoryInspector.ui.saves')} ~
                          {formatCompactTokens(
                            memoryStats.rawTokensTotal - memoryStats.activeMemoryTokens,
                            locale
                          )}{' '}
                          {t('memoryInspector.ui.tokensTurn')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compact Stats Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums">
                    {/* 1. Chat Scope (Words & Book Pages) */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('memoryInspector.ui.chatVolume')}
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.totalWords.toLocaleString(locale)}{' '}
                        {t('memoryInspector.ui.words')} · ≈{' '}
                        {memoryStats.bookPages.toLocaleString(locale)}{' '}
                        {memoryStats.bookPages === 1
                          ? t('memoryInspector.ui.bookPage')
                          : t('memoryInspector.ui.bookPages')}
                      </div>
                      <div className="text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('memoryInspector.ui.rawTotal')} ~
                        {formatCompactTokens(memoryStats.rawTokensTotal, locale)} Tokens
                        {memoryStats.totalImages > 0
                          ? ` (${memoryStats.totalImages} ${
                              memoryStats.totalImages === 1
                                ? t('memoryInspector.ui.img')
                                : t('memoryInspector.ui.imgs')
                            })`
                          : ''}
                      </div>
                    </div>

                    {/* 3. Media Archive & Image Diet */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        {t('memoryInspector.ui.mediaArchiveImageDiet')}
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.totalAttachments}{' '}
                        {memoryStats.totalAttachments === 1
                          ? t('memoryInspector.ui.attachment')
                          : t('memoryInspector.ui.attachments')}
                        {memoryStats.otherFiles > 0
                          ? ` (${memoryStats.totalImages} ${t('memoryInspector.ui.imgs')}, ${memoryStats.otherFiles} ${t('memoryInspector.ui.docs')})`
                          : memoryStats.totalImages > 0
                          ? ` (${memoryStats.totalImages} ${
                              memoryStats.totalImages === 1
                                ? t('memoryInspector.ui.image')
                                : t('memoryInspector.ui.images')
                            })`
                          : ''}
                      </div>
                      <div className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                        {memoryStats.totalImages === 0
                          ? t('memoryInspector.ui.noImagesInConversation')
                          : memoryStats.dietHiddenImages > 0
                          ? t('memoryInspector.ui.ofFilteredKeptIn', { v1: memoryStats.dietHiddenImages, v2: memoryStats.totalImages })
                          : t('memoryInspector.ui.allActiveInShort', { v1: memoryStats.activeVisionImages })}
                      </div>
                    </div>

                    {/* 4. Participating Voices & AI Models */}
                    <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/6 dark:border-white/6 px-3 py-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                        <Users className="w-3.5 h-3.5 shrink-0 text-[var(--lumina-accent-text)]" />
                        <span>{t('memoryInspector.ui.voicesAiModels')}</span>
                      </div>
                      <div className="font-mono font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug">
                        {memoryStats.humans.length}{' '}
                        {memoryStats.humans.length === 1
                          ? t('memoryInspector.ui.human')
                          : t('memoryInspector.ui.humans')}{' '}
                        · {memoryStats.aiModels.length}{' '}
                        {memoryStats.aiModels.length === 1 ? 'KI' : t('memoryInspector.ui.ais')}
                      </div>
                      <div
                        className="text-[10px] text-[#5F6368] dark:text-[#9AA0A6] truncate"
                        title={
                          [...memoryStats.humans, ...memoryStats.aiModels].join(' · ') ||
                          undefined
                        }
                      >
                        {memoryStats.humans.length === 0 && memoryStats.aiModels.length === 0
                          ? t('memoryInspector.ui.noMessagesInChat')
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
          <div data-hebamme-spot="mem-style" className="rounded-2xl p-2 -mx-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="mem-style-facts"
                className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                {t('modal.mem.styleSectionTitle')}
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleToggleStyleLock}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    memory.styleLocked
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-black/5 dark:bg-white/5 text-[#5F6368] dark:text-[#9AA0A6] border border-transparent hover:bg-black/10 dark:hover:bg-white/10'
                  }`}
                >
                  {memory.styleLocked ? '🔒 Festgeschrieben (Marmor-Schutz)' : '🔓 Automatisch mitschärfen'}
                </button>
                <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                  {t('modal.mem.wordCountTarget', { count: wordCount })}
                </span>
              </div>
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
          <div data-hebamme-spot="mem-blocks" className="rounded-2xl p-2 -mx-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                {t('modal.mem.logbookTitle', { count: sortedBlocks.length })}
              </span>
              <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                {t('modal.mem.logbookDeleteNote')}
              </span>
            </div>

            {sortedBlocks.length > 0 && (
              <div className="rounded-2xl border border-[var(--lumina-accent)]/30 bg-[#F8F9FA] dark:bg-[#131314] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('memoryInspector.ui.mergeOrDeleteBlock')}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('memoryInspector.currentlyBlocks', { blocks: fmtBlocks(totalBlockCount) })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('memoryInspector.ui.fromBlock')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={totalBlockCount}
                      disabled={isMergingRange}
                      value={rangeFromDraft}
                      onChange={(e) => setRangeFromDraft(e.target.value)}
                      onBlur={() => setRangeFromDraft(String(clampedFrom))}
                      className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('memoryInspector.ui.toBlock')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={totalBlockCount}
                      disabled={isMergingRange}
                      value={rangeToDraft}
                      onChange={(e) => setRangeToDraft(e.target.value)}
                      onBlur={() => setRangeToDraft(String(clampedTo))}
                      className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] disabled:opacity-50"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('memoryInspector.ui.everyNBlocksInto')}
                    </span>
                    <input
                      type="number"
                      min={2}
                      max={25}
                      disabled={isMergingRange}
                      value={groupSizeDraft}
                      onChange={(e) => setGroupSizeDraft(e.target.value)}
                      onBlur={() => setGroupSizeDraft(String(clampedGroupSize))}
                      className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#1E1F20] border border-black/12 dark:border-white/12 px-2.5 text-xs font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)] disabled:opacity-50"
                    />
                  </label>
                </div>

                {selectedRangeBlocks.length > 0 && (
                  <p className="text-[11px] leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('memoryInspector.rangeSelectionSummary', { selected: fmtBlocks(selectedRangeBlocks.length), from: clampedFrom, to: clampedTo, firstMsg: selectedRangeBlocks[0].fromMsgIndex, lastMsg: selectedRangeBlocks[selectedRangeBlocks.length - 1].toMsgIndex, merged: fmtBlocks(expectedMergedCount), untouched: fmtBlocks(untouchedBlockCount) })}
                  </p>
                )}

                {mergeProgress && (
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--lumina-accent)]/30 bg-[var(--lumina-accent-soft)]/35 px-3 py-2 text-xs text-[#1F1F1F] dark:text-[#E3E3E3]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--lumina-accent-text)] shrink-0" />
                    <span className="font-mono tabular-nums">
                      {t('memoryInspector.ui.batch', { v1: mergeProgress.current, v2: mergeProgress.total })}
                    </span>
                  </div>
                )}

                {mergeError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>{mergeError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleMergeBlockRange()}
                    disabled={!canMergeSelectedRange}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3 py-1.5 text-xs font-medium hover:opacity-95 disabled:opacity-45 transition-opacity"
                  >
                    <span>{t('memoryInspector.ui.mergeRange')}</span>
                  </button>

                  {isMergingRange && (
                    <button
                      type="button"
                      onClick={() => {
                        mergeAbortRef.current = true;
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                    >
                      <span>{t('memoryInspector.ui.stop')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDeleteBlockRange}
                    disabled={!canDeleteSelectedRange}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/18 disabled:opacity-45 transition-colors"
                  >
                    <span>{t('memoryInspector.ui.deleteRange')}</span>
                  </button>
                </div>
              </div>
            )}

            {sortedBlocks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-black/12 dark:border-white/12 px-4 py-6 text-center text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                {t('modal.mem.logbookEmpty', {
                  threshold,
                  chunk: memory.chunkSize,
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {sortedBlocks.map((block, idx) => {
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
                          {`#${idx + 1} · `}
                          {t('modal.mem.blockHeaderRange', {
                            from: block.fromMsgIndex,
                            to: block.toMsgIndex,
                          })}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePinBlockToGlobal(block)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1E1F20] px-2.5 py-1 text-[11px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] hover:border-[var(--lumina-accent)] transition-colors"
                            title={t('memoryInspector.ui.pinThisBlockTo')}
                          >
                            {savedFlag === `pin-${block.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                <span>{t('sidebar.pinnedSection')}</span>
                              </>
                            ) : (
                              <span>{t('memoryInspector.ui.toGlobalMemory')}</span>
                            )}
                          </button>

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
          )}
        </div>
      </ResizableModalFrame>

      {showDeleteRangeModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowDeleteRangeModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('memoryInspector.ui.permanentlyDeleteMemoryBlocks')}
            className="max-w-md w-full rounded-3xl bg-white dark:bg-[#1E1F20] p-6 shadow-2xl border border-black/10 dark:border-white/10 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] leading-snug pt-0.5">
                  {(selectedRangeBlocks.length === 1 ? t('memoryInspector.confirmDeleteRangeTitleOne') : t('memoryInspector.confirmDeleteRangeTitleMany', { count: selectedRangeBlocks.length }))}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteRangeModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-black/6 dark:hover:bg-white/8 text-[#444746] dark:text-[#C4C7C5] shrink-0"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5F6368] dark:text-[#9AA0A6]">
              {t('memoryInspector.confirmDeleteRangeBody', { from: clampedFrom, to: clampedTo, firstMsg: deleteRangeFirstMsg, lastMsg: deleteRangeLastMsg, untouched: fmtBlocks(untouchedBlockCount) })}
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="delete-range-confirm-input"
                className="block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                {t('memoryInspector.ui.pleaseTypeDeleteTo')}
              </label>
              <input
                id="delete-range-confirm-input"
                type="text"
                autoFocus
                value={deleteRangeConfirmInput}
                onChange={(e) => setDeleteRangeConfirmInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isDeleteRangeConfirmed) {
                    handleConfirmDeleteBlockRange();
                  } else if (e.key === 'Escape') {
                    setShowDeleteRangeModal(false);
                  }
                }}
                placeholder={deleteConfirmWord}
                className="w-full min-h-[42px] rounded-xl border-2 border-rose-500/45 bg-white dark:bg-[#131314] px-3 py-2 text-sm font-mono text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368]/60 dark:placeholder:text-[#9AA0A6]/60 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={deleteRangeBackupBusy}
                onClick={() => void handleBackupMemoryBeforeRangeDelete()}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#282A2C] hover:bg-black/5 dark:hover:bg-white/8 px-3.5 py-2 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors disabled:opacity-50"
              >
                {deleteRangeBackupBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {t('memoryInspector.ui.backUpMemoryAs')}
                </span>
              </button>

              {deleteRangeBackupFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                    deleteRangeBackupFeedback.ok
                      ? 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border border-rose-500/20 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {deleteRangeBackupFeedback.message}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteRangeModal(false)}
                className="min-h-[40px] rounded-xl px-4 py-2 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!isDeleteRangeConfirmed}
                onClick={handleConfirmDeleteBlockRange}
                className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-semibold transition-colors disabled:bg-rose-300 dark:disabled:bg-rose-900/50 disabled:text-white/85 disabled:cursor-not-allowed"
              >
                {(selectedRangeBlocks.length === 1 ? t('memoryInspector.confirmDeleteRangeBtnOne') : t('memoryInspector.confirmDeleteRangeBtnMany', { count: selectedRangeBlocks.length }))}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
