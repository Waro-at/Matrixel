import type { ConversationMemory, EngineProfile } from '../types/chat';
import { logFlightEvent } from './flightRecorder';

export type CacheCompressionMode = 'thermal' | 'immediate';
export interface CacheCompressionPrefs {
  mode: CacheCompressionMode;
  ttlMinutes: number;
  autoAdaptToModel: boolean;
  showComposerPearls: boolean;
}
export interface ConversationWarmEntry {
  warmAtMs: number;
  inputTokens?: number;
  cachedInputTokens?: number;
  localModelSlotKey?: string;
  modelKey?: string;
  warmTurns?: number;
}
export interface PearlThermalStatus {
  litPearls: number;
  totalPearls: number;
  remainingSec: number;
  isWarm: boolean;
  isCoolingSoon: boolean;
  cachedPct?: number;
  cachedInputTokens?: number;
  inputTokens?: number;
  hasEverWarmed: boolean;
  minCacheTokens?: number;
}
export interface AdaptiveMemorySizing {
  windowSize: number;
  chunkSize: number;
  hotExtraCap: number;
  isAutoAdapted: boolean;
}
export interface ModelCacheSpec {
  minCacheTokens: number;
  missCheckTokens: number;
  reportsCacheHits: boolean;
  isLocal: boolean;
}

const PREFS_KEY = 'matrixel_cache_prefs_v1';
const WARM_MAP_KEY = 'matrixel_cache_warm_map_v1';
const CHANGE_EVENT = 'matrixel-cache-state-change';

export const DEFAULT_CACHE_PREFS: CacheCompressionPrefs = {
  mode: 'thermal',
  ttlMinutes: 5,
  autoAdaptToModel: true,
  showComposerPearls: true,
};

const HEAVY_CLOUD_TOKENS = [
  'gemini',
  'claude',
  'anthropic/',
  'gpt-4.1',
  'gpt-4o',
  'gpt-5',
  'deepseek',
  'grok',
  'openai::',
  'anthropic::',
  'deepseek::',
  'xai::',
];

const emitChange = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
};

export function makeActiveModelCacheKey(
  provider?: string | null,
  model?: string | null
): string | undefined {
  if (!provider && !model) return undefined;
  return `${(provider || 'unknown').trim().toLowerCase()}::${(model || '').trim().toLowerCase()}`;
}

export function makeLocalModelSlotKey(
  provider?: string | null,
  model?: string | null
): string | undefined {
  if (!provider || !model) return undefined;
  return provider === 'ollama' || provider === 'openai-compatible'
    ? `local:${model.trim().toLowerCase()}`
    : undefined;
}

/**
 * Automatische Erkennung der offiziellen Mindest-Token-Grundwerte pro Anbieter & Modellfamilie.
 */
export function resolveModelCacheSpec(
  provider?: string | null,
  model?: string | null
): ModelCacheSpec {
  const prov = (provider || '').trim().toLowerCase();
  const m = (model || '').trim().toLowerCase();

  // 1) Lokale Heim-GPU (Ollama / LM Studio): KV-Cache im VRAM greift sofort ab Token 1
  if (prov === 'ollama' || prov === 'openai-compatible') {
    return { minCacheTokens: 1, missCheckTokens: 1, reportsCacheHits: false, isLocal: true };
  }

  // 2) DeepSeek (direkt oder via OpenRouter): 64-Token-Blöcke
  if (prov === 'deepseek' || m.includes('deepseek')) {
    return { minCacheTokens: 64, missCheckTokens: 256, reportsCacheHits: true, isLocal: false };
  }

  // 3) Anthropic Claude (direkt oder via OpenRouter): Haiku = 2048, Sonnet/Opus = 1024
  if (prov === 'anthropic' || m.includes('claude') || m.includes('anthropic/')) {
    const isHaiku = m.includes('haiku');
    const min = isHaiku ? 2048 : 1024;
    return { minCacheTokens: min, missCheckTokens: min, reportsCacheHits: true, isLocal: false };
  }

  // 4) OpenAI (GPT-4o, GPT-4.1, GPT-5, o3, o4-mini - direkt oder via OpenRouter): 1024 Tokens
  if (
    prov === 'openai' ||
    m.includes('openai/') ||
    m.includes('gpt-4o') ||
    m.includes('gpt-4.1') ||
    m.includes('gpt-5') ||
    /\bo[134](?:-|$)/.test(m)
  ) {
    return { minCacheTokens: 1024, missCheckTokens: 1280, reportsCacheHits: true, isLocal: false };
  }

  // 5) Google Gemini (direkt oder via OpenRouter): Flash/Hydrogen = 1024, Pro/Argon/Neon/Carbon = 2048 (Implicit Miss-Check 4096)
  if (prov === 'gemini' || m.includes('gemini') || m.includes('google/')) {
    const isProTier =
      m.includes('pro') || m.includes('argon') || m.includes('neon') || m.includes('carbon');
    return {
      minCacheTokens: isProTier ? 2048 : 1024,
      missCheckTokens: isProTier ? 4096 : 2048,
      reportsCacheHits: true,
      isLocal: false,
    };
  }

  // 6) xAI Grok: berichtet cached_tokens ab ~1024
  if (m.includes('grok') || m.includes('x-ai/')) {
    return { minCacheTokens: 1024, missCheckTokens: 2048, reportsCacheHits: true, isLocal: false };
  }

  // 7) Sonstige Cloud-Modelle (z. B. Mistral, Qwen ohne garantiertes cached_tokens-Feld)
  return { minCacheTokens: 1024, missCheckTokens: 2048, reportsCacheHits: false, isLocal: false };
}

export function loadCacheCompressionPrefs(): CacheCompressionPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_CACHE_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_CACHE_PREFS };
    const p = JSON.parse(raw) as Partial<CacheCompressionPrefs>;
    const ttl =
      typeof p.ttlMinutes === 'number' && Number.isFinite(p.ttlMinutes)
        ? Math.max(1, Math.min(60, Math.round(p.ttlMinutes)))
        : 5;
    return {
      mode: p.mode === 'immediate' ? 'immediate' : 'thermal',
      ttlMinutes: ttl,
      autoAdaptToModel: typeof p.autoAdaptToModel === 'boolean' ? p.autoAdaptToModel : true,
      showComposerPearls: typeof p.showComposerPearls === 'boolean' ? p.showComposerPearls : true,
    };
  } catch {
    return { ...DEFAULT_CACHE_PREFS };
  }
}

export function saveCacheCompressionPrefs(
  patch: Partial<CacheCompressionPrefs>
): CacheCompressionPrefs {
  const next: CacheCompressionPrefs = { ...loadCacheCompressionPrefs(), ...patch };
  next.ttlMinutes = Math.max(1, Math.min(60, Math.round(next.ttlMinutes || 5)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota
    }
  }
  emitChange();
  return next;
}

function loadWarmMap(): Record<string, ConversationWarmEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WARM_MAP_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, ConversationWarmEntry>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveWarmMap(map: Record<string, ConversationWarmEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => (b[1]?.warmAtMs ?? 0) - (a[1]?.warmAtMs ?? 0))
      .slice(0, 40);
    window.localStorage.setItem(WARM_MAP_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota
  }
}

/**
 * Schaltet die Perlen für einen Chat sofort aus (z. B. nach Gedächtnis-Komprimierung / Präfix-Umbau oder echtem Cache-Bruch).
 */
export function invalidateConversationCache(conversationId: string | null | undefined): void {
  if (!conversationId) return;
  const map = loadWarmMap();
  const entry = map[conversationId];
  if (entry && entry.warmAtMs > 1) {
    map[conversationId] = { ...entry, warmAtMs: 1, cachedInputTokens: 0, warmTurns: 0 };
    saveWarmMap(map);
    logFlightEvent('CACHE', `invalidate conv=${conversationId.slice(-6)} (memory block compressed/rebuilt)`);
    emitChange();
  }
}

export function notifyLocalModelSlotClaimed(
  provider?: string | null,
  model?: string | null,
  ownerId?: string | null
): void {
  const slotKey = makeLocalModelSlotKey(provider, model);
  if (!slotKey) return;
  const map = loadWarmMap();
  let changed = false;
  for (const [cid, entry] of Object.entries(map)) {
    if (cid !== ownerId && entry?.localModelSlotKey !== slotKey && entry?.localModelSlotKey && entry.warmAtMs > 1) {
      map[cid] = { ...entry, warmAtMs: 1, warmTurns: 0 };
      changed = true;
    }
  }
  if (changed) {
    saveWarmMap(map);
    emitChange();
  }
}

export function markConversationCacheWarm(
  conversationId: string | null | undefined,
  usage?: { inputTokens?: number; cachedInputTokens?: number },
  modelContext?: { provider?: string | null; model?: string | null }
): void {
  if (!conversationId) return;
  const spec = resolveModelCacheSpec(modelContext?.provider, modelContext?.model);
  const slotKey = makeLocalModelSlotKey(modelContext?.provider, modelContext?.model);
  const modelKey = makeActiveModelCacheKey(modelContext?.provider, modelContext?.model);
  const map = loadWarmMap();

  // Lokale GPU: Wenn ein ANDERES lokales Modell geladen wurde, verlieren andere lokale Chats ihren VRAM-Slot!
  if (slotKey) {
    for (const [cid, entry] of Object.entries(map)) {
      if (cid !== conversationId && entry?.localModelSlotKey && entry.localModelSlotKey !== slotKey && entry.warmAtMs > 1) {
        map[cid] = { ...entry, warmAtMs: 1, warmTurns: 0 };
      }
    }
  }

  const prev = map[conversationId];
  const now = Date.now();
  const ttlMs = Math.max(1, loadCacheCompressionPrefs().ttlMinutes) * 60_000;
  const wasStillWarmOnSameModel =
    Boolean(prev && prev.warmAtMs > 1 && now - prev.warmAtMs < ttlMs) &&
    (!modelKey || !prev?.modelKey || prev.modelKey === modelKey);

  const inTok = usage?.inputTokens;
  const cachedTok = usage?.cachedInputTokens;

  // Fall A: Cloud-Prompt liegt noch UNTER dem offiziellen Mindest-Grundwert des Modells -> noch kein Server-Cache angelegt!
  if (!spec.isLocal && typeof inTok === 'number' && inTok > 0 && inTok < spec.minCacheTokens) {
    if (prev && prev.warmAtMs > 1) {
      map[conversationId] = { ...prev, warmAtMs: 1, inputTokens: inTok, cachedInputTokens: 0, modelKey, warmTurns: 0 };
      saveWarmMap(map);
      emitChange();
    }
    return;
  }

  // Fall B: Echter Anbieter-Lügendetektor ab der 2. warmen Runde!
  // Wenn dasselbe Modell bereits warm über der Schwelle war, der neue Prompt >= missCheckTokens groß ist,
  // und der Anbieter explizit 0 gecachte Tokens meldet -> Hintergrund-Cache-Fehler / Cache beim Anbieter verworfen -> Perlen AUS!
  if (
    !spec.isLocal &&
    spec.reportsCacheHits &&
    wasStillWarmOnSameModel &&
    typeof inTok === 'number' &&
    inTok >= spec.minCacheTokens &&
    (!cachedTok || cachedTok <= 0)
  ) {
    map[conversationId] = {
      warmAtMs: now,
      inputTokens: inTok,
      cachedInputTokens: 0,
      localModelSlotKey: slotKey,
      modelKey,
      warmTurns: 1,
    };
    saveWarmMap(map);
    logFlightEvent('CACHE', `rewarmed conv=${conversationId.slice(-6)} model=${modelKey} in=${inTok} cached=0 (fresh server cache write)`);
    emitChange();
    return;
  }

  // Fall C: Cache ist warm (entweder frisch über der Schwelle angelegt oder echter Cache-Hit bestätigt!)
  map[conversationId] = {
    warmAtMs: now,
    inputTokens: inTok ?? prev?.inputTokens,
    cachedInputTokens:
      cachedTok !== undefined ? cachedTok : inTok !== undefined ? 0 : prev?.cachedInputTokens,
    localModelSlotKey: slotKey,
    modelKey,
    warmTurns: wasStillWarmOnSameModel ? (prev?.warmTurns ?? 0) + 1 : 1,
  };
  saveWarmMap(map);
  logFlightEvent('CACHE', `warm conv=${conversationId.slice(-6)} model=${modelKey} in=${inTok ?? '?'} cached=${cachedTok ?? '?'}`);
  emitChange();
}

export function getPearlThermalStatus(
  conversationId: string | null | undefined,
  prefs?: CacheCompressionPrefs,
  nowMs = Date.now(),
  activeModel?: { provider?: string | null; model?: string | null }
): PearlThermalStatus {
  const effectivePrefs = prefs ?? loadCacheCompressionPrefs();
  const totalPearls = 10;
  const spec = activeModel ? resolveModelCacheSpec(activeModel.provider, activeModel.model) : undefined;
  if (!conversationId) {
    return {
      litPearls: 0,
      totalPearls,
      remainingSec: 0,
      isWarm: false,
      isCoolingSoon: false,
      hasEverWarmed: false,
      minCacheTokens: spec?.minCacheTokens,
    };
  }
  const entry = loadWarmMap()[conversationId];
  if (!entry || !entry.warmAtMs) {
    return {
      litPearls: 0,
      totalPearls,
      remainingSec: 0,
      isWarm: false,
      isCoolingSoon: false,
      hasEverWarmed: false,
      minCacheTokens: spec?.minCacheTokens,
    };
  }

  // Live-Modell-Prüfung: Wurde oben im Chat ein anderes Modell ausgewählt, gehört der Cache nicht diesem Modell -> 0 Perlen!
  if (activeModel && entry.modelKey) {
    const currentKey = makeActiveModelCacheKey(activeModel.provider, activeModel.model);
    if (currentKey && currentKey !== entry.modelKey) {
      return {
        litPearls: 0,
        totalPearls,
        remainingSec: 0,
        isWarm: false,
        isCoolingSoon: false,
        hasEverWarmed: false,
        minCacheTokens: spec?.minCacheTokens,
      };
    }
  }

  const ttlMs = Math.max(1, effectivePrefs.ttlMinutes) * 60_000;
  const remainingMs =
    entry.warmAtMs <= 1 ? 0 : Math.max(0, ttlMs - Math.max(0, nowMs - entry.warmAtMs));
  const litPearls =
    remainingMs <= 0
      ? 0
      : Math.max(1, Math.min(totalPearls, Math.ceil((remainingMs / ttlMs) * totalPearls)));
  const cachedPct =
    entry.cachedInputTokens && entry.inputTokens && entry.inputTokens > 0
      ? Math.min(100, Math.round((entry.cachedInputTokens / entry.inputTokens) * 100))
      : undefined;
  return {
    litPearls,
    totalPearls,
    remainingSec: Math.ceil(remainingMs / 1000),
    isWarm: litPearls > 0,
    isCoolingSoon: litPearls === 1 || litPearls === 2,
    cachedPct,
    cachedInputTokens: entry.cachedInputTokens,
    inputTokens: entry.inputTokens,
    hasEverWarmed: true,
    minCacheTokens: spec?.minCacheTokens,
  };
}

export function subscribeCacheStateChange(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function resolveAdaptiveMemorySizing(
  memory: Pick<ConversationMemory, 'windowSize' | 'chunkSize'> | null | undefined,
  profile?: Pick<EngineProfile, 'provider' | 'numCtx'> | null,
  selectedModel?: string,
  prefs?: CacheCompressionPrefs
): AdaptiveMemorySizing {
  const effectivePrefs = prefs ?? loadCacheCompressionPrefs();
  const baseWin = Math.max(4, memory?.windowSize || 20);
  const baseChunk = Math.max(4, memory?.chunkSize || 10);
  if (!effectivePrefs.autoAdaptToModel || !profile) {
    return {
      windowSize: baseWin,
      chunkSize: baseChunk,
      hotExtraCap: Math.max(12, baseChunk * 3),
      isAutoAdapted: false,
    };
  }
  const prov = profile.provider;
  const m = (selectedModel || '').toLowerCase();
  if (prov === 'ollama' || prov === 'openai-compatible') {
    const ctx = profile.numCtx || 0;
    if (ctx > 0 && ctx <= 8192) {
      return { windowSize: 12, chunkSize: 8, hotExtraCap: 8, isAutoAdapted: true };
    }
    if (ctx >= 32768) {
      return { windowSize: 20, chunkSize: 16, hotExtraCap: 24, isAutoAdapted: true };
    }
    return { windowSize: 16, chunkSize: 10, hotExtraCap: 16, isAutoAdapted: true };
  }
  const isHeavy = prov === 'gemini' || HEAVY_CLOUD_TOKENS.some((tok) => m.includes(tok));
  return isHeavy
    ? { windowSize: 24, chunkSize: 16, hotExtraCap: 44, isAutoAdapted: true }
    : { windowSize: 20, chunkSize: 12, hotExtraCap: 24, isAutoAdapted: true };
}
