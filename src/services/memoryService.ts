import { defaultKiChatOsSchreibBruecke } from '../modules/chatNavigation/KiChatOsSchreibBruecke';
import { baueKiSchreibAnleitungFuerMemoryDb } from '../modules/ueberGedaechtnis/UeberGedaechtnisSchreibBruecke';
import { ueberGedaechtnisDbClient } from '../modules/ueberGedaechtnis/UeberGedaechtnisDbClient';
import type {
  ChatMessage,
  ConversationMemory,
  MemorySummaryBlock,
  RecalledRangeMetadata,
  ResolvedThinkingTier,
  ThinkingDepth,
  ThinkingMode,
} from '../types/chat';
import { getFirebaseAuthHeaders } from '../firebase';
import { stripLeadingAssistantPrefixes } from '../constants/avatars';
import { hasApiKey, isNativeApp } from './secureKeyStore';
import { nativeCompressMemoryChunk, nativeRouteThinking } from './nativeCloudClient';
import {
  getCurrentAppLanguage,
  translateKey,
  type LanguageCode,
} from '../i18n/translations';

export const WORKBENCH_CONTEXT_STORAGE_KEY = 'matrixel_workbench_context_enabled';
export const WORKBENCH_BRIDGE_STORAGE_KEY = 'matrixel_workbench_bridge_enabled';
export const WORKBENCH_CONTEXT_CHANGE_EVENT = 'matrixel-workbench-context-change';

export function isWorkbenchContextEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ctxVal = window.localStorage.getItem(WORKBENCH_CONTEXT_STORAGE_KEY);
    const bridgeVal = window.localStorage.getItem(WORKBENCH_BRIDGE_STORAGE_KEY);
    if (ctxVal !== null) return ctxVal === 'true';
    if (bridgeVal !== null) return bridgeVal === 'true';
    return false;
  } catch {
    return false;
  }
}

export function setWorkbenchContextEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = enabled ? 'true' : 'false';
    window.localStorage.setItem(WORKBENCH_CONTEXT_STORAGE_KEY, serialized);
    window.localStorage.setItem(WORKBENCH_BRIDGE_STORAGE_KEY, serialized);
    window.dispatchEvent(
      new CustomEvent(WORKBENCH_CONTEXT_CHANGE_EVENT, { detail: { enabled } })
    );
  } catch {
    // ignore storage errors
  }
}

export function subscribeWorkbenchContextChange(listener: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(isWorkbenchContextEnabled());
  window.addEventListener(WORKBENCH_CONTEXT_CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(WORKBENCH_CONTEXT_CHANGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export const WORKBENCH_EMERGENCY_CODE_STORAGE_KEY = 'matrixel_workbench_emergency_code_v1';

export function isWorkbenchEmergencyCodeEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(WORKBENCH_EMERGENCY_CODE_STORAGE_KEY) === 'true';
  } catch { return false; }
}

export function setWorkbenchEmergencyCodeEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(WORKBENCH_EMERGENCY_CODE_STORAGE_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(WORKBENCH_CONTEXT_CHANGE_EVENT, { detail: { enabled: isWorkbenchContextEnabled() } }));
  } catch {}
}

function buildWorkbenchLiveContextForChat(_messages: ChatMessage[]): string {
  return '';
}

export const DEFAULT_MEMORY_WINDOW = 20;
export const DEFAULT_MEMORY_CHUNK = 10;
export const MAX_ARCHIVE_RECALL_MESSAGES = 80;
export const IMAGE_RETENTION_STORAGE_KEY = 'imageRetentionCount';
export const DOCUMENT_RETENTION_STORAGE_KEY = 'documentRetentionCount';
export const DEFAULT_DOCUMENT_RETENTION_COUNT = 8;
export const DEFAULT_IMAGE_RETENTION_COUNT = 3;
export const GLOBAL_MEMORY_STORAGE_KEY = 'matrixel_global_memory_v1';

export type ImageRetentionSetting = 'auto' | number | 'all';

export interface GlobalMemoryPin {
  id: string;
  sourceChatTitle?: string;
  label: string;
  content: string;
  updatedAt: number;
}

export interface GlobalCrossChatMemory {
  enabled: boolean;
  coreEssence: string; // Destillierte Essenz über mehrere Chats hinweg (Beziehung, Architektur, Regeln)
  architectureDirective: string; // Frei anpassbare Architektur-Direktive & System-Leitplanken (Haupt-Chat & Werkbank)
  projectStenogram: string; // Kompaktes Code-/Projekt-Inhaltsverzeichnis & aktueller Fertigungsplan
  pinnedBlocks: GlobalMemoryPin[];
  updatedAt: number;
}

const GLOBAL_MEMORY_CHANGE_EVENT = 'matrixel:global-memory-changed';

const INITIAL_ARCHITECTURE_DIRECTIVE = `Architektur-Wächter & Uhrmacher-Gesetz (Matrixel OS):
Matrixel wird als modulares Open-Source-KI-Betriebssystem für Wohnzimmer-Monitore, PC, Raspberry Pi und Tablet/Handy entwickelt.
1. 100 % Modularität (wie Sprachen & Design-Pakete): Alle GUI-Elemente, Designs (src/designs/packs/), Erweiterungen (src/modules/) und Sprachen (src/i18n/locales/) müssen strikt in kleine, autarke Module ausgelagert bleiben. Keine Monolithen (> 600 Zeilen)!
2. Aktive Warnpflicht vor allem Starren: Die KI warnt Walter (🦊) sofort und ungefragt, sobald irgendwo etwas Starres, Hartcodiertes (feste Konstanten, feste Pixel-Weichen, nicht-modulare Sonderlocken) droht! Immer variable Felder/Metadaten/Adapter nutzen.
3. Freiwilliges Werkbank-Korsett: Code-Änderungen laufen über die Zwei-Kammer-Werkbank (🔧) nach Prüfung der echten Dateien (__REPO_MAP__.md / read_project_file).
4. Spalten & Andock-System statt Windows-Fenster-Chaos: Auf großen Bildschirmen nutzt Matrixel klare Spalten nebeneinander. Untersagt sind nur frei schwebende, spaltenübergreifende Überlappungs-Fenster ("Windows-Chaos"). Ausdrücklich erlaubt und erwünscht sind modulare Rahmen sowie magnetisch einrastbare/andockbare Schubladen und Leisten (Snap-Docks: halbhoch unten/oben, schmale Statusleiste oder Vollansicht) innerhalb einer Spalte!`;

function stripLegacyHardcodedOsGuard(text: string): string {
  if (!text) return '';
  return text
    .replace(
      /\n*Architektur-Wächter & Uhrmacher-Gesetz \(Matrixel OS\):[\s\S]*?statt sich überlappender Fenster\./g,
      ''
    )
    .trim();
}

export function createDefaultGlobalMemory(
  overrides?: Partial<GlobalCrossChatMemory>
): GlobalCrossChatMemory {
  return {
    enabled: overrides?.enabled ?? true,
    coreEssence: typeof overrides?.coreEssence === 'string' ? overrides.coreEssence : '',
    architectureDirective:
      overrides && 'architectureDirective' in overrides && typeof overrides.architectureDirective === 'string'
        ? overrides.architectureDirective
        : INITIAL_ARCHITECTURE_DIRECTIVE,
    projectStenogram:
      typeof overrides?.projectStenogram === 'string' ? overrides.projectStenogram : '',
    pinnedBlocks: Array.isArray(overrides?.pinnedBlocks) ? overrides.pinnedBlocks : [],
    updatedAt:
      typeof overrides?.updatedAt === 'number' && Number.isFinite(overrides.updatedAt)
        ? overrides.updatedAt
        : 0,
  };
}

function sanitizeGlobalMemoryPin(raw: unknown): GlobalMemoryPin | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const label = typeof obj.label === 'string' ? obj.label.trim() : '';
  const content = typeof obj.content === 'string' ? obj.content.trim() : '';
  if (!id || (!label && !content)) return null;
  const sourceChatTitle =
    typeof obj.sourceChatTitle === 'string' && obj.sourceChatTitle.trim()
      ? obj.sourceChatTitle.trim()
      : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : Date.now();
  return {
    id,
    ...(sourceChatTitle ? { sourceChatTitle } : {}),
    label: label || 'Pin',
    content,
    updatedAt,
  };
}

export function loadGlobalMemory(): GlobalCrossChatMemory {
  if (typeof window === 'undefined') return createDefaultGlobalMemory();
  try {
    const raw = window.localStorage.getItem(GLOBAL_MEMORY_STORAGE_KEY);
    if (!raw) return createDefaultGlobalMemory();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultGlobalMemory();
    }
    const obj = parsed as Record<string, unknown>;
    const rawPins = Array.isArray(obj.pinnedBlocks) ? obj.pinnedBlocks : [];
    const pinnedBlocks = rawPins
      .map(sanitizeGlobalMemoryPin)
      .filter((p): p is GlobalMemoryPin => p !== null);

    let loadedCore = typeof obj.coreEssence === 'string' ? obj.coreEssence : '';
    let architectureDirective: string;
    if (!('architectureDirective' in obj)) {
      loadedCore = stripLegacyHardcodedOsGuard(loadedCore);
      architectureDirective = INITIAL_ARCHITECTURE_DIRECTIVE;
      if (typeof window !== 'undefined') {
        try {
          const migratedObj = {
            ...obj,
            coreEssence: loadedCore,
            architectureDirective,
          };
          window.localStorage.setItem(GLOBAL_MEMORY_STORAGE_KEY, JSON.stringify(migratedObj));
        } catch {}
      }
    } else {
      architectureDirective =
        typeof obj.architectureDirective === 'string' ? obj.architectureDirective : '';
    }

    return {
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      coreEssence: loadedCore,
      architectureDirective,
      projectStenogram:
        typeof obj.projectStenogram === 'string' ? obj.projectStenogram : '',
      pinnedBlocks,
      updatedAt:
        typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
          ? obj.updatedAt
          : 0,
    };
  } catch {
    return createDefaultGlobalMemory();
  }
}

export function saveGlobalMemory(mem: GlobalCrossChatMemory): GlobalCrossChatMemory {
  const sanitizedPins = (Array.isArray(mem.pinnedBlocks) ? mem.pinnedBlocks : [])
    .map(sanitizeGlobalMemoryPin)
    .filter((p): p is GlobalMemoryPin => p !== null);

  const hasDirectiveKey = mem && typeof mem === 'object' && 'architectureDirective' in mem;
  const rawCore = typeof mem.coreEssence === 'string' ? mem.coreEssence : '';

  const normalized: GlobalCrossChatMemory = {
    enabled: Boolean(mem.enabled),
    coreEssence: hasDirectiveKey ? rawCore : stripLegacyHardcodedOsGuard(rawCore),
    architectureDirective: hasDirectiveKey
      ? typeof mem.architectureDirective === 'string'
        ? mem.architectureDirective
        : ''
      : INITIAL_ARCHITECTURE_DIRECTIVE,
    projectStenogram:
      typeof mem.projectStenogram === 'string' ? mem.projectStenogram : '',
    pinnedBlocks: sanitizedPins,
    updatedAt:
      typeof mem.updatedAt === 'number' && Number.isFinite(mem.updatedAt)
        ? mem.updatedAt
        : Date.now(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GLOBAL_MEMORY_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent(GLOBAL_MEMORY_CHANGE_EVENT));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export function subscribeGlobalMemoryChange(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = () => listener();
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === GLOBAL_MEMORY_STORAGE_KEY) listener();
  };
  window.addEventListener(GLOBAL_MEMORY_CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(GLOBAL_MEMORY_CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function pinBlockToGlobalMemory(pin: {
  sourceChatTitle?: string;
  label: string;
  content: string;
}): GlobalCrossChatMemory {
  const current = loadGlobalMemory();
  const trimmedLabel = pin.label.trim() || 'Pin';
  const trimmedContent = pin.content.trim();
  if (!trimmedContent) return current;

  const newPin: GlobalMemoryPin = {
    id: `gpin_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    ...(pin.sourceChatTitle?.trim()
      ? { sourceChatTitle: pin.sourceChatTitle.trim() }
      : {}),
    label: trimmedLabel,
    content: trimmedContent,
    updatedAt: Date.now(),
  };

  return saveGlobalMemory({
    ...current,
    pinnedBlocks: [newPin, ...current.pinnedBlocks],
    updatedAt: Date.now(),
  });
}

export function removeGlobalMemoryPin(id: string): GlobalCrossChatMemory {
  const current = loadGlobalMemory();
  return saveGlobalMemory({
    ...current,
    pinnedBlocks: current.pinnedBlocks.filter((p) => p.id !== id),
    updatedAt: Date.now(),
  });
}

export const loadGlobalCrossChatMemory = loadGlobalMemory;
export const saveGlobalCrossChatMemory = saveGlobalMemory;
export const addPinToGlobalMemory = pinBlockToGlobalMemory;
export const removePinFromGlobalMemory = removeGlobalMemoryPin;

export function hasGlobalMemoryContent(
  globalMem?: GlobalCrossChatMemory | null
): boolean {
  if (!globalMem || !globalMem.enabled) return false;
  if (globalMem.coreEssence.trim().length > 0) return true;
  if ((globalMem.architectureDirective || '').trim().length > 0) return true;
  if (globalMem.projectStenogram.trim().length > 0) return true;
  return globalMem.pinnedBlocks.some((p) => p.content.trim().length > 0);
}

export function buildGlobalMemoryPromptSection(
  globalMem?: GlobalCrossChatMemory | null
): string {
  if (!globalMem || !globalMem.enabled) return '';

  const core = globalMem.coreEssence.trim();
  const arch = (globalMem.architectureDirective || '').trim();
  const steno = globalMem.projectStenogram.trim();
  const pins = globalMem.pinnedBlocks.filter((p) => p.content.trim().length > 0);

  const dbIndex = ueberGedaechtnisDbClient.holePromptIndexSynchron().trim();
  if (!core && !arch && !steno && pins.length === 0 && !dbIndex) return '';

  const lines: string[] = [
    '=== EBENE 3: CHAT-ÜBERGREIFENDES ÜBER-GEDÄCHTNIS (GLOBALER WISSENS-KERN) ===',
  ];
  if (dbIndex) {
    lines.push(dbIndex);
    lines.push(baueKiSchreibAnleitungFuerMemoryDb());
  }
  lines.push(defaultKiChatOsSchreibBruecke.bauePromptAnleitung());

  if (core) {
    lines.push(`[Übergreifende Essenz & Langzeit-Kern]\n${core}`);
  }
  if (arch) {
    lines.push(`[Architektur-Direktive & System-Leitplanken]\n${arch}`);
  }
  if (steno) {
    lines.push(`[Projekt-Stenogramm & Aktueller Fertigungsplan]\n${steno}`);
  }
  if (pins.length > 0) {
    lines.push('[Angeheftete Wissens-Blöcke aus anderen Verläufen]');
    for (const pin of pins) {
      const origin = pin.sourceChatTitle ? ` · ${pin.sourceChatTitle}` : '';
      lines.push(`• [${pin.label}${origin}]: ${pin.content.trim()}`);
    }
  }

  lines.push('============================================================================');
  return lines.join('\n');
}

export interface AttachmentDietAutoContext {
  isCacheWarm?: boolean;
  isLocalEngine?: boolean;
  contextTokens?: number;
}

const IMAGE_TOPIC_KEYWORDS = ['bild', 'bilder', 'screenshot', 'screenshots', 'foto', 'fotos', 'grafik', 'abbildung', 'skizze', 'image', 'picture', 'photo', 'diagram', 'screen'];
const DOC_TOPIC_KEYWORDS = ['pdf', 'dokument', 'dokumente', 'datei', 'dateien', 'tabelle', 'seite', 'seiten', 'kapitel', 'dossier', 'bericht', 'protokoll', 'anhang', 'csv', 'markdown', 'json', 'document', 'file', 'page', 'table', 'section', 'report'];

function isAttachmentReferencedRecently(recentLowerText: string, kind: 'image' | 'doc', names: string[]): boolean {
  if (!recentLowerText) return false;
  const kwList = kind === 'image' ? IMAGE_TOPIC_KEYWORDS : DOC_TOPIC_KEYWORDS;
  if (kwList.some((kw) => recentLowerText.includes(kw))) return true;
  for (const rawName of names) {
    const base = (rawName || '').trim().toLowerCase().replace(/\.[a-z0-9]{1,6}$/i, '');
    if (base.length >= 4 && recentLowerText.includes(base)) return true;
  }
  return false;
}

function buildRecentUserQueryLower(messages: ChatMessage[]): string {
  return messages.filter((m) => m.role === 'user' && (m.content || '').trim().length > 0).slice(-2).map((m) => (m.content || '').toLowerCase()).join(' \n ');
}

export function resolveAutoAttachmentKeepCount(kind: 'image' | 'doc', ctx?: AttachmentDietAutoContext): number {
  if (ctx?.isLocalEngine) {
    return (ctx.contextTokens || 8192) <= 12_000 ? (kind === 'image' ? 2 : 4) : (kind === 'image' ? 3 : 6);
  }
  return kind === 'image' ? 4 : 8;
}

export function loadImageRetentionCount(): ImageRetentionSetting {
  if (typeof window === 'undefined') return DEFAULT_IMAGE_RETENTION_COUNT;
  try {
    const raw = window.localStorage.getItem(IMAGE_RETENTION_STORAGE_KEY)?.trim().toLowerCase();
    if (!raw) return DEFAULT_IMAGE_RETENTION_COUNT;
    if (raw === 'auto') return 'auto';
    if (raw === 'all') return 'all';
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1) return parsed;
  } catch {}
  return DEFAULT_IMAGE_RETENTION_COUNT;
}

export function saveImageRetentionCount(value: ImageRetentionSetting): ImageRetentionSetting {
  const normalized: ImageRetentionSetting = value === 'auto' ? 'auto' : value === 'all' ? 'all' : Math.max(1, Math.floor(Number(value) || 3));
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(IMAGE_RETENTION_STORAGE_KEY, typeof normalized === 'string' ? normalized : String(normalized)); } catch {}
  }
  return normalized;
}

/**
 * Strips Base64 image payloads from messages older than the newest N messages
 * (counting the latest message in the list as 1) and replaces them with a concise text hint.
 * Runs independently of whether Two-Level Memory compression is enabled.
 */
export function applyImageRetentionDiet(
  messages: ChatMessage[],
  retentionCount?: ImageRetentionSetting,
  autoCtx?: AttachmentDietAutoContext
): ChatMessage[] {
  const effectiveRetention = retentionCount ?? loadImageRetentionCount();
  if (effectiveRetention === 'all') return messages;

  const isAuto = effectiveRetention === 'auto';
  const baseKeep = isAuto ? resolveAutoAttachmentKeepCount('image', autoCtx) : Math.max(1, Math.floor(effectiveRetention));
  const warmBonus = !autoCtx?.isLocalEngine && autoCtx?.isCacheWarm ? 8 : 0;
  const keepCount = baseKeep + warmBonus;
  if (messages.length <= keepCount) return messages;

  const lastMsg = messages[messages.length - 1];
  const hasMsgIndices = Boolean(lastMsg?.msgIndex && messages[0]?.msgIndex);
  const step = baseKeep <= 2 ? 1 : 4;
  const quantizedCutoffMsgIndex = hasMsgIndices ? Math.floor(((lastMsg.msgIndex ?? messages.length) - keepCount) / step) * step : 0;
  const fallbackCutoffIndex = messages.length - keepCount;
  const recentQueryLower = isAuto ? buildRecentUserQueryLower(messages) : '';
  let anyChanged = false;

  const result = messages.map((msg, idx) => {
    const shouldStrip = hasMsgIndices && msg.msgIndex ? msg.msgIndex <= quantizedCutoffMsgIndex : idx < fallbackCutoffIndex;
    if (!shouldStrip) return msg;
    const atts = msg.attachments;
    if (!atts || atts.length === 0) return msg;
    if (isAuto && messages.length - idx <= 16) {
      const imgNames = atts.filter((a) => a.mimeType.startsWith('image/')).map((a) => a.name || '');
      if (imgNames.length > 0 && isAttachmentReferencedRecently(recentQueryLower, 'image', imgNames)) return msg;
    }

    const strippedNotices: string[] = [];
    const remainingAttachments = atts.filter((att) => {
      if (att.mimeType.startsWith('image/') && (att.dataBase64 || att.mediaId)) {
        const lang = getCurrentAppLanguage();
        const fileName = att.name?.trim() || translateKey(lang, 'memory.attachmentImage');
        const msgNum = msg.msgIndex ?? idx + 1;
        strippedNotices.push(
          translateKey(lang, 'memory.imageDietHint', { count: msgNum, name: fileName })
        );
        return false;
      }
      return true;
    });

    if (strippedNotices.length === 0) return msg;
    anyChanged = true;

    const dedupedNotices = strippedNotices.filter((n) => !(msg.content || '').includes(n));
    const trimmedContent = (msg.content || '').trimEnd();
    const nextContent =
      dedupedNotices.length === 0
        ? msg.content
        : trimmedContent
        ? `${trimmedContent}\n\n${dedupedNotices.join('\n')}`
        : dedupedNotices.join('\n');

    return {
      ...msg,
      content: nextContent,
      attachments: remainingAttachments.length > 0 ? remainingAttachments : undefined,
    };
  });

  return anyChanged ? result : messages;
}

export type DocumentRetentionSetting = ImageRetentionSetting;

export function loadDocumentRetentionCount(): DocumentRetentionSetting {
  if (typeof window === 'undefined') return DEFAULT_DOCUMENT_RETENTION_COUNT;
  try {
    const raw = window.localStorage.getItem(DOCUMENT_RETENTION_STORAGE_KEY)?.trim().toLowerCase();
    if (!raw) return DEFAULT_DOCUMENT_RETENTION_COUNT;
    if (raw === 'auto') return 'auto';
    if (raw === 'all') return 'all';
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1) return parsed;
  } catch {}
  return DEFAULT_DOCUMENT_RETENTION_COUNT;
}

export function saveDocumentRetentionCount(value: DocumentRetentionSetting): DocumentRetentionSetting {
  const normalized: DocumentRetentionSetting = value === 'auto' ? 'auto' : value === 'all' ? 'all' : Math.max(1, Math.floor(Number(value) || 8));
  if (typeof window !== 'undefined') {
    try { window.localStorage.setItem(DOCUMENT_RETENTION_STORAGE_KEY, typeof normalized === 'string' ? normalized : String(normalized)); } catch {}
  }
  return normalized;
}

export function applyDocumentRetentionDiet(
  messages: ChatMessage[],
  retentionCount?: DocumentRetentionSetting,
  autoCtx?: AttachmentDietAutoContext
): ChatMessage[] {
  const effectiveRetention = retentionCount ?? loadDocumentRetentionCount();
  if (effectiveRetention === 'all') return messages;

  const isAuto = effectiveRetention === 'auto';
  const baseKeep = isAuto ? resolveAutoAttachmentKeepCount('doc', autoCtx) : Math.max(1, Math.floor(effectiveRetention));
  const warmBonus = !autoCtx?.isLocalEngine && autoCtx?.isCacheWarm ? 8 : 0;
  const keepCount = baseKeep + warmBonus;
  if (messages.length <= keepCount) return messages;

  const lastMsg = messages[messages.length - 1];
  const hasMsgIndices = Boolean(lastMsg?.msgIndex && messages[0]?.msgIndex);
  const step = baseKeep <= 2 ? 1 : 4;
  const quantizedCutoffMsgIndex = hasMsgIndices ? Math.floor(((lastMsg.msgIndex ?? messages.length) - keepCount) / step) * step : 0;
  const fallbackCutoffIndex = messages.length - keepCount;
  const recentQueryLower = isAuto ? buildRecentUserQueryLower(messages) : '';
  let anyChanged = false;

  const result = messages.map((msg, idx) => {
    const shouldStrip = hasMsgIndices && msg.msgIndex ? msg.msgIndex <= quantizedCutoffMsgIndex : idx < fallbackCutoffIndex;
    if (!shouldStrip) return msg;
    const atts = msg.attachments;
    if (!atts || atts.length === 0) return msg;
    if (isAuto && messages.length - idx <= 20) {
      const docNames = atts.filter((a) => !a.mimeType.startsWith('image/')).map((a) => a.name || '');
      if (docNames.length > 0 && isAttachmentReferencedRecently(recentQueryLower, 'doc', docNames)) return msg;
    }

    const strippedNotices: string[] = [];
    const remainingAttachments = atts.filter((att) => {
      if (!att.mimeType.startsWith('image/')) {
        const lang = getCurrentAppLanguage();
        const fileName = att.name?.trim() || translateKey(lang, 'memory.attachmentFile');
        const msgNum = msg.msgIndex ?? idx + 1;
        strippedNotices.push(
          translateKey(lang, 'memory.docDietHint', { count: msgNum, name: fileName })
        );
        return false;
      }
      return true;
    });

    if (strippedNotices.length === 0) return msg;
    anyChanged = true;

    const dedupedNotices = strippedNotices.filter((n) => !(msg.content || '').includes(n));
    const trimmedContent = (msg.content || '').trimEnd();
    const nextContent =
      dedupedNotices.length === 0
        ? msg.content
        : trimmedContent
        ? `${trimmedContent}\n\n${dedupedNotices.join('\n')}`
        : dedupedNotices.join('\n');

    return {
      ...msg,
      content: nextContent,
      attachments: remainingAttachments.length > 0 ? remainingAttachments : undefined,
    };
  });

  return anyChanged ? result : messages;
}

export const UTILITY_MODEL_OPTIONS: Array<{
  id: string;
  name: string;
  note: string;
}> = [
  {
    id: 'auto',
    name: '✨ Automatisch (Haupt-KI übernimmt)',
    note: 'Nutzt im Spar-Modus (ohne Thinking) automatisch deine aktive KI',
  },
  {
    id: 'openrouter:google/gemini-3.1-flash-lite-preview',
    name: 'OpenRouter · Gemini 3.1 Flash Lite',
    note: 'Ultra-günstig über OpenRouter · Thinking deaktiviert',
  },
  {
    id: 'openrouter:google/gemini-2.5-flash-lite',
    name: 'OpenRouter · Gemini 2.5 Flash Lite',
    note: 'Bewährt & extrem sparsam über OpenRouter',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    note: 'Empfohlen · Ultra-günstig, Thinking deaktiviert (MINIMAL)',
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash Lite',
    note: 'Sehr günstig · thinkingBudget: 0 (mit Flash-Lite-Fallback)',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    note: 'Präzise Zusammenfassung · thinkingBudget: 0',
  },
];

export function createDefaultMemory(
  overrides?: Partial<ConversationMemory>
): ConversationMemory {
  return {
    enabled: overrides?.enabled ?? true,
    windowSize: Math.max(4, Math.min(200, overrides?.windowSize ?? DEFAULT_MEMORY_WINDOW)),
    chunkSize: Math.max(4, Math.min(100, overrides?.chunkSize ?? DEFAULT_MEMORY_CHUNK)),
    styleAndFacts: overrides?.styleAndFacts ?? '',
    styleLocked: Boolean(overrides?.styleLocked),
    summaryBlocks: Array.isArray(overrides?.summaryBlocks) ? overrides!.summaryBlocks : [],
    lastCompressedMsgIndex: overrides?.lastCompressedMsgIndex ?? 0,
    updatedAt: overrides?.updatedAt,
  };
}

/**
 * Ensures every real chat message (type !== 'system_notice') carries a sequential 1-based msgIndex.
 * Visual system_notice items never receive a msgIndex.
 * When `preserveBaseOffset` is true (partial/lazy history where older messages live in Firestore),
 * existing monotonic server msgIndex values (>= nextIdx) are preserved instead of resetting to 1.
 */
export function ensureMessageIndices(
  messages: ChatMessage[],
  options?: { preserveBaseOffset?: boolean }
): ChatMessage[] {
  const hasExistingOffset = messages.some(
    (m) =>
      m.type !== 'system_notice' &&
      typeof m.msgIndex === 'number' &&
      Number.isFinite(m.msgIndex) &&
      m.msgIndex > 1
  );
  const preserveBaseOffset =
    options?.preserveBaseOffset !== undefined
      ? options.preserveBaseOffset
      : true || hasExistingOffset;

  let nextIdx = 1;
  if (preserveBaseOffset) {
    let realSeen = 0;
    for (const m of messages) {
      if (m.type === 'system_notice') continue;
      if (
        typeof m.msgIndex === 'number' &&
        Number.isFinite(m.msgIndex) &&
        m.msgIndex >= 1
      ) {
        const anchorIndex = Math.floor(m.msgIndex);
        nextIdx = Math.max(1, anchorIndex - realSeen);
        break;
      }
      realSeen += 1;
    }
  }

  let changed = false;
  const result = messages.map((m) => {
    if (m.type === 'system_notice') {
      if (m.msgIndex !== undefined) {
        changed = true;
        const { msgIndex: _drop, ...rest } = m;
        return rest;
      }
      return m;
    }
    if (
      preserveBaseOffset &&
      typeof m.msgIndex === 'number' &&
      Number.isFinite(m.msgIndex) &&
      m.msgIndex >= nextIdx
    ) {
      const normalized = Math.floor(m.msgIndex);
      nextIdx = normalized + 1;
      if (m.msgIndex !== normalized) {
        changed = true;
        return { ...m, msgIndex: normalized };
      }
      return m;
    }
    const assigned = nextIdx++;
    if (m.msgIndex !== assigned) {
      changed = true;
      return { ...m, msgIndex: assigned };
    }
    return m;
  });
  return changed ? result : messages;
}

export function recalcLastCompressedIndex(blocks: MemorySummaryBlock[]): number {
  if (blocks.length === 0) return 0;
  return blocks.reduce((max, b) => Math.max(max, b.toMsgIndex), 0);
}

/**
 * Adjusts summaryBlock ranges and lastCompressedMsgIndex after a single message is deleted.
 * Does NOT trigger an automatic re-compression API call; affected blocks simply shrink by 1
 * (or are dropped if empty) and subsequent blocks shift down by 1.
 */
export function adjustMemoryForDeletedMessage(
  memory: ConversationMemory,
  deletedMsgIndex: number,
  deletedWasReal: boolean
): { memory: ConversationMemory; changed: boolean; affectedBlockId?: string } {
  if (!deletedWasReal || deletedMsgIndex <= 0 || memory.summaryBlocks.length === 0) {
    return { memory, changed: false };
  }

  let changed = false;
  let affectedBlockId: string | undefined;
  const nextBlocks: MemorySummaryBlock[] = [];

  // DB-Gesetz: Interne msgIndex (indexNr) verbleibender Nachrichten sind unveränderlich!
  // Nachfolgende Blöcke behalten daher exakt ihre fromMsgIndex..toMsgIndex.
  for (const block of memory.summaryBlocks) {
    if (deletedMsgIndex >= block.fromMsgIndex && deletedMsgIndex <= block.toMsgIndex) {
      if (block.fromMsgIndex === block.toMsgIndex) {
        changed = true;
        continue;
      }
      changed = true;
      affectedBlockId = block.id;
      nextBlocks.push({
        ...block,
        fromMsgIndex:
          deletedMsgIndex === block.fromMsgIndex ? block.fromMsgIndex + 1 : block.fromMsgIndex,
        toMsgIndex:
          deletedMsgIndex === block.toMsgIndex ? block.toMsgIndex - 1 : block.toMsgIndex,
      });
    } else {
      nextBlocks.push(block);
    }
  }

  const nextLast = recalcLastCompressedIndex(nextBlocks);
  if (!changed && nextLast === memory.lastCompressedMsgIndex) {
    return { memory, changed: false };
  }

  return {
    memory: {
      ...memory,
      summaryBlocks: nextBlocks,
      lastCompressedMsgIndex: nextLast,
      updatedAt: Date.now(),
    },
    changed: true,
    affectedBlockId,
  };
}

/**
 * Clamps or drops summaryBlocks when trailing messages beyond maxKeptMsgIndex are removed
 * (e.g. regenerate-from-message or branching).
 */
export function truncateMemoryAfterIndex(
  memory: ConversationMemory,
  maxKeptMsgIndex: number
): { memory: ConversationMemory; changed: boolean; clampedBlockId?: string } {
  if (memory.summaryBlocks.length === 0 && memory.lastCompressedMsgIndex <= maxKeptMsgIndex) {
    return { memory, changed: false };
  }

  let changed = false;
  let clampedBlockId: string | undefined;
  const nextBlocks: MemorySummaryBlock[] = [];

  for (const block of memory.summaryBlocks) {
    if (block.fromMsgIndex > maxKeptMsgIndex) {
      changed = true;
      continue;
    }
    if (block.toMsgIndex > maxKeptMsgIndex) {
      changed = true;
      if (maxKeptMsgIndex >= block.fromMsgIndex) {
        clampedBlockId = block.id;
        nextBlocks.push({
          ...block,
          toMsgIndex: maxKeptMsgIndex,
        });
      }
      continue;
    }
    nextBlocks.push(block);
  }

  const nextLast = recalcLastCompressedIndex(nextBlocks);
  if (!changed && nextLast === memory.lastCompressedMsgIndex) {
    return { memory, changed: false };
  }

  return {
    memory: {
      ...memory,
      summaryBlocks: nextBlocks,
      lastCompressedMsgIndex: nextLast,
      updatedAt: Date.now(),
    },
    changed: true,
    clampedBlockId,
  };
}

export interface MemoryAlignmentDiagnostics {
  memory: ConversationMemory;
  repaired: boolean;
  reason?: string;
}

/**
 * Gedächtnis-Wächter beim Chat-Eintritt, nach Abspaltung & vor Payload-Bau:
 * 1) Stellt sicher, dass immer ein aktives Memory (Sliding-Window 20 / Chunk 10) existiert.
 * 2) Erkennt Offset-Drifts (z.B. Nachrichten wurden 1..350 neu nummeriert, aber summaryBlocks
 *    stehen noch auf Mutter-Chat-Indizes 2218..2540) und verschiebt die Blöcke verlustfrei mit!
 * 3) Kappt verwaiste lastCompressedMsgIndex-Werte oberhalb des tatsächlichen Nachrichtenbestands.
 */
export function sanitizeAndAlignConversationMemory(
  messages: ChatMessage[],
  memory?: ConversationMemory
): MemoryAlignmentDiagnostics {
  const base = createDefaultMemory(memory);
  const indexed = ensureMessageIndices(messages, { preserveBaseOffset: true });
  const real = indexed.filter((m) => m.type !== 'system_notice' && !m.isError);
  if (real.length === 0) {
    if (base.lastCompressedMsgIndex > 0 && base.summaryBlocks.length === 0) {
      return {
        memory: { ...base, lastCompressedMsgIndex: 0 },
        repaired: true,
        reason: 'empty-chat-reset',
      };
    }
    return { memory: base, repaired: !memory };
  }

  const firstMsgIdx = real[0]?.msgIndex ?? 1;
  const lastMsgIdx = real[real.length - 1]?.msgIndex ?? real.length;
  let blocks = [...(base.summaryBlocks ?? [])]
    .filter((b) => typeof b.fromMsgIndex === 'number' && typeof b.toMsgIndex === 'number')
    .sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);

  let repaired = !memory;
  let reason: string | undefined = !memory ? 'initialized-default-memory' : undefined;
  let nextLastComp = Math.max(0, Math.floor(base.lastCompressedMsgIndex || 0));

  if (blocks.length > 0) {
    const firstBlkStart = blocks[0]!.fromMsgIndex;
    const lastBlkEnd = blocks[blocks.length - 1]!.toMsgIndex;

    // Fall A1: Echter hoher Mutter-Offset nach Chat-Abspaltung (z.B. Blöcke ab 2218, Nachrichten 1..350)
    const isMotherOffset = firstBlkStart > lastMsgIdx || firstBlkStart > firstMsgIdx + 25;
    if (isMotherOffset) {
      const shift = firstBlkStart - firstMsgIdx;
      const maxCover = Math.max(firstMsgIdx, lastMsgIdx - Math.max(4, base.windowSize || 20));
      const shiftedBlocks: MemorySummaryBlock[] = [];
      for (const b of blocks) {
        const nf = b.fromMsgIndex - shift;
        const nt = b.toMsgIndex - shift;
        if (nt < firstMsgIdx || nf > maxCover) continue;
        shiftedBlocks.push({ ...b, fromMsgIndex: Math.max(firstMsgIdx, nf), toMsgIndex: Math.min(maxCover, nt) });
      }
      blocks = shiftedBlocks;
      nextLastComp = recalcLastCompressedIndex(blocks);
      repaired = true;
      reason = blocks.length > 0 ? `shifted-mother-offset(-${shift})` : 'cleared-out-of-bounds-blocks';
    } else if (lastBlkEnd > lastMsgIdx) {
      // Fall A2: Kein Mutter-Offset (Blöcke starten bei ~1), aber Indizes durch ausgelagerte status_reports kürzer
      // -> Alle bestehenden Blöcke verlustfrei behalten und nur vor dem Kurzzeit-Fenster kappen!
      const safeWindow = Math.max(4, base.windowSize || 20);
      const maxCover = lastMsgIdx > safeWindow ? lastMsgIdx - safeWindow : lastMsgIdx;
      const clampedBlocks: MemorySummaryBlock[] = [];
      for (const b of blocks) {
        if (b.fromMsgIndex > maxCover) continue;
        clampedBlocks.push(b.toMsgIndex > maxCover ? { ...b, toMsgIndex: maxCover } : b);
      }
      blocks = clampedBlocks;
      nextLastComp = recalcLastCompressedIndex(blocks);
      repaired = true;
      reason = `clamped-tail-blocks-to-${maxCover}`;
    } else if (nextLastComp > lastMsgIdx || nextLastComp < lastBlkEnd) {
      // Fall B: lastCompressedMsgIndex stimmt nicht mit dem letzten gültigen Blockende überein
      const clamped = Math.min(lastMsgIdx, Math.max(nextLastComp > lastMsgIdx ? 0 : nextLastComp, lastBlkEnd));
      if (clamped !== nextLastComp) {
        nextLastComp = clamped;
        repaired = true;
        reason = 'aligned-lastCompressed-to-blocks';
      }
    }
  } else if (nextLastComp > lastMsgIdx) {
    // Keine Blöcke vorhanden, aber verwaistes hohes lastCompressedMsgIndex -> auf 0 zurücksetzen!
    nextLastComp = 0;
    repaired = true;
    reason = 'reset-orphan-lastCompressed';
  }

  if (!repaired) {
    return { memory: base, repaired: false };
  }

  return {
    memory: {
      ...base,
      summaryBlocks: blocks,
      lastCompressedMsgIndex: nextLastComp,
    },
    repaired: true,
    reason,
  };
}

export function getUncompressedMessages(
  messages: ChatMessage[],
  memory: ConversationMemory
): ChatMessage[] {
  const alignedMemory = sanitizeAndAlignConversationMemory(messages, memory).memory;
  const indexed = ensureMessageIndices(messages, { preserveBaseOffset: true });
  const blocks = [...(alignedMemory?.summaryBlocks ?? [])].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const firstBlockStart = blocks.length > 0 ? blocks[0].fromMsgIndex : 1;
  const lastCompressed = Math.max(0, alignedMemory?.lastCompressedMsgIndex ?? 0);
  return indexed.filter((m) => {
    if (m.type === 'system_notice' || m.isError) return false;
    const idx = m.msgIndex ?? 0;
    if (idx <= 0) return false;
    if (blocks.length === 0) return idx > lastCompressed;
    if (idx < firstBlockStart) return false;
    const covered = blocks.some((b) => idx >= b.fromMsgIndex && idx <= b.toMsgIndex);
    return !covered;
  });
}

export function hasMemoryBlockGaps(memory?: ConversationMemory): boolean {
  const blocks = [...(memory?.summaryBlocks ?? [])].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  for (let i = 1; i < blocks.length; i++) {
    if (blocks[i].fromMsgIndex > blocks[i - 1].toMsgIndex + 2) {
      return true;
    }
  }
  return false;
}

export function getNextChunkToCompress(
  messages: ChatMessage[],
  memory: ConversationMemory
): ChatMessage[] | null {
  if (!memory.enabled) return null;
  const uncompressed = getUncompressedMessages(messages, memory);
  if (uncompressed.length === 0) return null;

  const blocks = [...(memory.summaryBlocks ?? [])].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const chunkSize = Math.max(4, memory.chunkSize || DEFAULT_MEMORY_CHUNK);
  const windowSize = Math.max(4, memory.windowSize || DEFAULT_MEMORY_WINDOW);

  // Liegt vor einem bereits existierenden Block eine Lücke -> sofort lückenlos nachverdichten!
  const firstUncompIdx = uncompressed[0]?.msgIndex ?? 0;
  const nextBlockAfterFirst = blocks.find((b) => b.fromMsgIndex > firstUncompIdx);
  if (nextBlockAfterFirst) {
    const gapMsgs = uncompressed.filter(
      (m) => (m.msgIndex ?? 0) < nextBlockAfterFirst.fromMsgIndex
    );
    if (gapMsgs.length > 0) {
      return gapMsgs.slice(0, chunkSize);
    }
  }

  // Am regulären Ende gelten unverändert exakt 19:10 (windowSize + chunkSize)!
  if (uncompressed.length < windowSize + chunkSize) {
    return null;
  }
  return uncompressed.slice(0, chunkSize);
}

const RECALL_STOPWORDS = new Set([
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
  'und', 'oder', 'aber', 'doch', 'mit', 'von', 'vom', 'zum', 'zur', 'für', 'auf', 'aus', 'bei',
  'nach', 'über', 'unter', 'vor', 'hinter', 'zwischen', 'durch', 'gegen', 'ohne', 'seit', 'bis',
  'wie', 'was', 'wer', 'wen', 'wem', 'wo', 'wann', 'warum', 'wieso', 'weshalb', 'welche',
  'welcher', 'welches', 'welchen', 'dass', 'weil', 'wenn', 'dann', 'also', 'auch', 'noch', 'schon',
  'mehr', 'sehr', 'hier', 'dort', 'mein', 'meine', 'meinen', 'dein', 'deine', 'sein', 'seine',
  'ihr', 'ihre', 'unser', 'unsere', 'euer', 'dies', 'diese', 'dieser', 'dieses', 'haben', 'hat',
  'hatte', 'hatten', 'sind', 'ist', 'war', 'waren', 'wird', 'werden', 'wurde', 'wurden', 'kann',
  'kannst', 'könnte', 'können', 'muss', 'müssen', 'soll', 'sollte', 'will', 'wollen', 'bitte',
  'mal', 'nochmal', 'block', 'blöcke', 'erster', 'erste', 'ersten', 'erstes', 'allererste',
  'allerersten', 'allererstes', 'letzte', 'letzten', 'letzter', 'letztes', 'nachricht',
  'nachrichten', 'message', 'messages', 'msg', 'msgs', 'original', 'originalnachrichten',
  'archiv', 'gedächtnis', 'bewusstsein', 'logbuch', 'lesen', 'lies', 'lese', 'hole', 'holen',
  'lade', 'laden', 'nachladen', 'zeig', 'zeige', 'zeigen', 'such', 'suche', 'suchen', 'find',
  'finde', 'finden', 'thema', 'wortlaut', 'zitat', 'damals', 'früher', 'anfang', 'beginn',
  'zuerst', 'vorhin', 'vorkam', 'gesprochen', 'erwähnt', 'gesagt', 'geschrieben', 'gab', 'gibt',
  'all', 'alle', 'alles', 'etwas', 'nichts', 'immer', 'wieder', 'einmal', 'the', 'and', 'for',
  'with', 'from', 'that', 'this', 'what', 'when', 'where', 'which', 'read', 'last', 'first',
  'older', 'into', 'about', 'ins', 'mir', 'mich', 'uns', 'dir', 'dich', 'euch', 'sich', 'man',
]);

function extractSearchKeywords(rawText: string): string[] {
  return Array.from(
    new Set(
      rawText
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
        .split(/\s+/)
        .map((w) => w.replace(/^[._-]+|[._-]+$/g, ''))
        .filter((w) => w.length >= 3 && !RECALL_STOPWORDS.has(w) && !/^\d+$/.test(w))
    )
  );
}

function hasTemporalFirstCue(text: string): boolean {
  return /\b(erste[rnms]?|allererste[rnms]?|anfang|beginn|ursprung|zuerst|damals|früheste[rnms]?)\b/i.test(
    text
  );
}

interface ProactiveRecallResult {
  recalledMessages: ChatMessage[];
  recalledNotice?: string;
  recalledRange?: RecalledRangeMetadata;
}

function formatFramedRecallMessages(
  selected: ChatMessage[],
  archivedMessages: ChatMessage[],
  reasons: string[],
  preferEarliest: boolean
): ProactiveRecallResult {
  if (selected.length === 0) {
    return { recalledMessages: [] };
  }

  const ordered = [...selected].sort((a, b) => (a.msgIndex ?? 0) - (b.msgIndex ?? 0));
  const capped = preferEarliest
    ? ordered.slice(0, MAX_ARCHIVE_RECALL_MESSAGES)
    : ordered.slice(-MAX_ARCHIVE_RECALL_MESSAGES);

  // Ensure user-first turn alignment when budget allows
  const firstIdx = archivedMessages.findIndex((m) => m.id === capped[0].id);
  const aligned =
    capped[0].role === 'assistant' &&
    firstIdx > 0 &&
    archivedMessages[firstIdx - 1]?.role === 'user' &&
    capped.length < MAX_ARCHIVE_RECALL_MESSAGES
      ? [archivedMessages[firstIdx - 1], ...capped]
      : capped;

  let keptBinaryCount = 0;
  const framed: ChatMessage[] = aligned.map((m) => {
    const keptAttachments = m.attachments?.map((a) => {
      if ((a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') && (a.dataBase64 || a.mediaId)) {
        if (keptBinaryCount < 2) {
          keptBinaryCount += 1;
          return a;
        }
        return { ...a, dataBase64: '', mediaId: undefined };
      }
      return a;
    });
    const lang = getCurrentAppLanguage();
    const attNames = (m.attachments ?? []).map((a) => a.name).join(', ');
    const recallTag = translateKey(lang, 'memory.recallPrefix', {
      from: m.msgIndex ?? '?',
      to: m.msgIndex ?? '?',
    });
    const prefix = `${recallTag}${attNames ? ` (${attNames})` : ''}\n`;
    return {
      ...m,
      attachments: keptAttachments,
      content: m.role === 'user' ? `${prefix}${m.content}` : m.content,
    };
  });

  const indices = framed
    .map((m) => m.msgIndex)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const fromMsgIndex = indices.length > 0 ? Math.min(...indices) : 1;
  const toMsgIndex = indices.length > 0 ? Math.max(...indices) : fromMsgIndex;
  const uniqueReasons = Array.from(new Set(reasons.filter(Boolean))).slice(0, 2).join(', ');
  const lang = getCurrentAppLanguage();
  const baseRecallNotice = translateKey(lang, 'memory.recallPrefix', {
    from: fromMsgIndex,
    to: toMsgIndex,
  });

  return {
    recalledMessages: framed,
    recalledNotice: uniqueReasons ? `${baseRecallNotice} (${uniqueReasons})` : baseRecallNotice,
    recalledRange: {
      count: framed.length,
      fromMsgIndex,
      toMsgIndex,
      ...(uniqueReasons ? { reason: uniqueReasons } : {}),
    },
  };
}

function selectProactiveRecallMessages(
  archivedMessages: ChatMessage[],
  sortedBlocks: MemorySummaryBlock[],
  queryText: string
): ProactiveRecallResult {
  const cleanQuery = queryText.trim();
  if (!cleanQuery || archivedMessages.length === 0) {
    return { recalledMessages: [] };
  }

  const lowerQuery = cleanQuery.toLowerCase();
  const matchedIndices = new Set<number>();
  const matchedReasons: string[] = [];
  const wantsFirstOccurrence = hasTemporalFirstCue(cleanQuery);
  let preferEarliestSlice = wantsFirstOccurrence;

  // 1. Quantity recall via natural language: "lies die letzten 35 Nachrichten", "ersten 12 Nachrichten"
  const lastQtyMatch =
    cleanQuery.match(
      /\b(?:lies|lese|hole|lade|gib|zeig(?:e)?|nimm|pack(?:e)?|schau|prüf(?:e)?|erinnere?)?[\w\s,.:;-]{0,25}?\bletzt(?:e|en|er|es)?\s+(\d{1,3})\s*(?:älteren?\s+)?(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?|einträge|beiträge)\b/i
    ) ||
    cleanQuery.match(
      /\b(\d{1,3})\s*(?:ältesten|letzte[nrs]?)\s*(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?)\b/i
    );

  if (lastQtyMatch) {
    const requested = Math.max(
      1,
      Math.min(MAX_ARCHIVE_RECALL_MESSAGES, Number(lastQtyMatch[1]) || 1)
    );
    const slice = archivedMessages.slice(-requested);
    for (const m of slice) {
      if (m.msgIndex) matchedIndices.add(m.msgIndex);
    }
    matchedReasons.push(`Letzte ${slice.length} Originalnachrichten`);
    preferEarliestSlice = false;
  }

  const firstQtyMatch = cleanQuery.match(
    /\berst(?:e|en|er|es)\s+(\d{1,3})\s*(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?|einträge|beiträge)\b/i
  );
  if (matchedIndices.size === 0 && firstQtyMatch) {
    const requested = Math.max(
      1,
      Math.min(MAX_ARCHIVE_RECALL_MESSAGES, Number(firstQtyMatch[1]) || 1)
    );
    const slice = archivedMessages.slice(0, requested);
    for (const m of slice) {
      if (m.msgIndex) matchedIndices.add(m.msgIndex);
    }
    matchedReasons.push(`Erste ${slice.length} Originalnachrichten`);
    preferEarliestSlice = true;
  }

  // 2. Explicit message/block references: "Msg 4", "Nachricht 1-10", "Block 2", "Block 11-20"
  if (matchedIndices.size === 0) {
    const blockRegex = /\bblock\s*#?\s*(\d+)(?:\s*[-–bis]+\s*(\d+))?/gi;
    let bMatch: RegExpExecArray | null;
    while ((bMatch = blockRegex.exec(cleanQuery)) !== null) {
      const n1 = Number(bMatch[1]);
      const n2 = bMatch[2] ? Number(bMatch[2]) : undefined;
      if (!Number.isFinite(n1) || n1 < 1) continue;

      if (n2 !== undefined && Number.isFinite(n2) && n2 >= n1) {
        const exactBlock = sortedBlocks.find((b) => b.fromMsgIndex === n1 && b.toMsgIndex === n2);
        if (exactBlock) {
          for (const m of archivedMessages) {
            if (m.msgIndex && m.msgIndex >= exactBlock.fromMsgIndex && m.msgIndex <= exactBlock.toMsgIndex) {
              matchedIndices.add(m.msgIndex);
            }
          }
          matchedReasons.push(`Msg ${exactBlock.fromMsgIndex}-${exactBlock.toMsgIndex}`);
        } else if (n2 <= sortedBlocks.length && n2 - n1 <= 8) {
          const loBlock = sortedBlocks[n1 - 1];
          const hiBlock = sortedBlocks[n2 - 1];
          for (const m of archivedMessages) {
            if (m.msgIndex && m.msgIndex >= loBlock.fromMsgIndex && m.msgIndex <= hiBlock.toMsgIndex) {
              matchedIndices.add(m.msgIndex);
            }
          }
          matchedReasons.push(`Block ${n1}-${n2}`);
        } else {
          for (const m of archivedMessages) {
            if (m.msgIndex && m.msgIndex >= n1 && m.msgIndex <= n2) {
              matchedIndices.add(m.msgIndex);
            }
          }
          matchedReasons.push(`Msg ${n1}-${n2}`);
        }
      } else if (n1 <= sortedBlocks.length) {
        const blk = sortedBlocks[n1 - 1];
        for (const m of archivedMessages) {
          if (m.msgIndex && m.msgIndex >= blk.fromMsgIndex && m.msgIndex <= blk.toMsgIndex) {
            matchedIndices.add(m.msgIndex);
          }
        }
        matchedReasons.push(`Block ${n1} (Msg ${blk.fromMsgIndex}-${blk.toMsgIndex})`);
      } else {
        const containingBlock = sortedBlocks.find((b) => n1 >= b.fromMsgIndex && n1 <= b.toMsgIndex);
        if (containingBlock) {
          for (const m of archivedMessages) {
            if (
              m.msgIndex &&
              m.msgIndex >= containingBlock.fromMsgIndex &&
              m.msgIndex <= containingBlock.toMsgIndex
            ) {
              matchedIndices.add(m.msgIndex);
            }
          }
          matchedReasons.push(`Msg ${containingBlock.fromMsgIndex}-${containingBlock.toMsgIndex}`);
        }
      }
    }

    const msgRangeRegex = /\b(?:msg|nachricht(?:en)?|messages?)\s*#?\s*(\d+)(?:\s*[-–bis]+\s*(\d+))?/gi;
    let mMatch: RegExpExecArray | null;
    while ((mMatch = msgRangeRegex.exec(cleanQuery)) !== null) {
      const startIdx = Number(mMatch[1]);
      const endIdx = mMatch[2] ? Number(mMatch[2]) : startIdx;
      if (Number.isFinite(startIdx) && Number.isFinite(endIdx)) {
        const lo = Math.min(startIdx, endIdx);
        const hi = Math.max(startIdx, endIdx);
        for (const m of archivedMessages) {
          if (m.msgIndex && m.msgIndex >= lo && m.msgIndex <= hi) {
            matchedIndices.add(m.msgIndex);
          }
        }
        if (lo === hi) {
          const containingBlock = sortedBlocks.find(
            (b) => lo >= b.fromMsgIndex && lo <= b.toMsgIndex
          );
          if (containingBlock) {
            for (const m of archivedMessages) {
              if (
                m.msgIndex &&
                m.msgIndex >= containingBlock.fromMsgIndex &&
                m.msgIndex <= containingBlock.toMsgIndex
              ) {
                matchedIndices.add(m.msgIndex);
              }
            }
          }
        }
        matchedReasons.push(`Msg ${lo}${hi !== lo ? `-${hi}` : ''}`);
      }
    }
  }

  // 3. Explicit filename or attachment stem match
  if (matchedIndices.size === 0) {
    for (const m of archivedMessages) {
      for (const att of m.attachments ?? []) {
        const fullLower = att.name.toLowerCase();
        const stem = fullLower.replace(/\.[^.]+$/, '');
        if (
          (fullLower.length >= 3 && lowerQuery.includes(fullLower)) ||
          (stem.length >= 4 && lowerQuery.includes(stem))
        ) {
          if (m.msgIndex) {
            matchedIndices.add(m.msgIndex);
            matchedIndices.add(m.msgIndex + 1);
            matchedReasons.push(att.name);
          }
        }
      }
    }
  }

  // 4. Keyword + summaryBlock search (including "erster Block mit <keyword>" & full block expansion)
  const searchKeywords = extractSearchKeywords(cleanQuery);
  const hasRecallCue =
    /\b(erinner|original|vorhin|damals|früher|nochmal|genau|wortlaut|zitat|datei|dokument|pdf|bild|foto|screenshot|anhang|skript|code|tabelle|abschnitt|komprimiert|nachschau|nachseh|block|archiv|logbuch|bewusstsein|vorkam|erwähnt|gesprochen|gesagt)\w*/i.test(
      cleanQuery
    );
  const mentionsBlockKeyword = /\bblock\b/i.test(cleanQuery);
  const blockTextsLower = sortedBlocks.map((b) => ({
    block: b,
    lower: b.text.toLowerCase(),
  }));
  const hasDirectBlockKeywordHit =
    searchKeywords.length > 0 &&
    blockTextsLower.some((entry) => searchKeywords.some((kw) => entry.lower.includes(kw)));

  if (
    matchedIndices.size === 0 &&
    (hasRecallCue || wantsFirstOccurrence || mentionsBlockKeyword || hasDirectBlockKeywordHit)
  ) {
    const wantsImage = /\b(bild|foto|screenshot|grafik|scan)\w*/i.test(cleanQuery);
    const wantsFile = /\b(datei|dokument|pdf|skript|code|tabelle|csv|json|yaml|txt|anhang)\w*/i.test(
      cleanQuery
    );

    if (searchKeywords.length > 0) {
      // Score both summaryBlocks and archivedMessages
      const blockHits = blockTextsLower
        .map(({ block, lower }) => {
          let score = 0;
          for (const kw of searchKeywords) {
            if (lower.includes(kw)) score += 4;
          }
          // Also check archived messages inside this block
          const blockMsgs = archivedMessages.filter(
            (m) => m.msgIndex && m.msgIndex >= block.fromMsgIndex && m.msgIndex <= block.toMsgIndex
          );
          for (const bm of blockMsgs) {
            const hay = [
              bm.content,
              ...(bm.attachments ?? []).map((a) => `${a.name} ${(a.textContent ?? '').slice(0, 1200)}`),
            ]
              .join(' ')
              .toLowerCase();
            for (const kw of searchKeywords) {
              if (hay.includes(kw)) score += 3;
            }
          }
          return { block, score };
        })
        .filter((item) => item.score > 0);

      const msgHits = archivedMessages
        .map((m) => {
          let score = 0;
          const haystack = [
            m.content,
            ...(m.attachments ?? []).map((a) => `${a.name} ${(a.textContent ?? '').slice(0, 1500)}`),
          ]
            .join(' ')
            .toLowerCase();

          for (const kw of searchKeywords) {
            if (haystack.includes(kw)) score += 3;
          }
          if (wantsImage && m.attachments?.some((a) => a.mimeType.startsWith('image/'))) {
            score += 4;
          }
          if (wantsFile && m.attachments?.some((a) => !a.mimeType.startsWith('image/'))) {
            score += 4;
          }
          return { msg: m, score };
        })
        .filter((item) => item.score > 0);

      if (wantsFirstOccurrence && (blockHits.length > 0 || msgHits.length > 0)) {
        // Earliest block/message ascending by msgIndex!
        preferEarliestSlice = true;
        if (blockHits.length > 0) {
          blockHits.sort((a, b) => a.block.fromMsgIndex - b.block.fromMsgIndex);
          const earliestBlock = blockHits[0].block;
          for (const m of archivedMessages) {
            if (
              m.msgIndex &&
              m.msgIndex >= earliestBlock.fromMsgIndex &&
              m.msgIndex <= earliestBlock.toMsgIndex
            ) {
              matchedIndices.add(m.msgIndex);
            }
          }
          matchedReasons.push(
            `Erster Treffer · Msg ${earliestBlock.fromMsgIndex}-${earliestBlock.toMsgIndex}`
          );
        } else {
          msgHits.sort((a, b) => (a.msg.msgIndex ?? 0) - (b.msg.msgIndex ?? 0));
          const earliestMsg = msgHits[0].msg;
          const idx = earliestMsg.msgIndex ?? 1;
          const containingBlock = sortedBlocks.find(
            (b) => idx >= b.fromMsgIndex && idx <= b.toMsgIndex
          );
          if (containingBlock) {
            for (const m of archivedMessages) {
              if (
                m.msgIndex &&
                m.msgIndex >= containingBlock.fromMsgIndex &&
                m.msgIndex <= containingBlock.toMsgIndex
              ) {
                matchedIndices.add(m.msgIndex);
              }
            }
            matchedReasons.push(
              `Erster Treffer · Msg ${containingBlock.fromMsgIndex}-${containingBlock.toMsgIndex}`
            );
          } else {
            for (const m of archivedMessages) {
              if (m.msgIndex && m.msgIndex >= idx - 2 && m.msgIndex <= idx + 3) {
                matchedIndices.add(m.msgIndex);
              }
            }
            matchedReasons.push(`Erster Treffer · Msg ${idx}`);
          }
        }
      } else if (blockHits.length > 0 || msgHits.length > 0) {
        if (blockHits.length > 0) {
          blockHits.sort(
            (a, b) => b.score - a.score || b.block.fromMsgIndex - a.block.fromMsgIndex
          );
          const topBlocks = blockHits.slice(0, 2);
          for (const { block } of topBlocks) {
            for (const m of archivedMessages) {
              if (m.msgIndex && m.msgIndex >= block.fromMsgIndex && m.msgIndex <= block.toMsgIndex) {
                matchedIndices.add(m.msgIndex);
              }
            }
          }
          matchedReasons.push(
            `Block-Suche (${topBlocks.map((b) => `Msg ${b.block.fromMsgIndex}-${b.block.toMsgIndex}`).join(', ')})`
          );
        } else {
          msgHits.sort((a, b) => b.score - a.score || (b.msg.msgIndex ?? 0) - (a.msg.msgIndex ?? 0));
          for (const item of msgHits.slice(0, 4)) {
            if (item.msg.msgIndex) {
              const containingBlock = sortedBlocks.find(
                (b) => item.msg.msgIndex! >= b.fromMsgIndex && item.msg.msgIndex! <= b.toMsgIndex
              );
              if (containingBlock && matchedIndices.size < 25) {
                for (const m of archivedMessages) {
                  if (
                    m.msgIndex &&
                    m.msgIndex >= containingBlock.fromMsgIndex &&
                    m.msgIndex <= containingBlock.toMsgIndex
                  ) {
                    matchedIndices.add(m.msgIndex);
                  }
                }
              } else {
                matchedIndices.add(item.msg.msgIndex);
                matchedIndices.add(item.msg.msgIndex - 1);
                matchedIndices.add(item.msg.msgIndex + 1);
              }
            }
          }
          matchedReasons.push('Themen-/Dateisuche');
        }
      }
    }

    // Handle explicit "erster Block" / "letzter Block" without specific keywords
    if (matchedIndices.size === 0 && mentionsBlockKeyword && sortedBlocks.length > 0) {
      const targetBlock = wantsFirstOccurrence
        ? sortedBlocks[0]
        : /\bletzt(?:e|en|er|es)?\b/i.test(cleanQuery)
        ? sortedBlocks[sortedBlocks.length - 1]
        : undefined;
      if (targetBlock) {
        for (const m of archivedMessages) {
          if (
            m.msgIndex &&
            m.msgIndex >= targetBlock.fromMsgIndex &&
            m.msgIndex <= targetBlock.toMsgIndex
          ) {
            matchedIndices.add(m.msgIndex);
          }
        }
        matchedReasons.push(`Msg ${targetBlock.fromMsgIndex}-${targetBlock.toMsgIndex}`);
      }
    }

    if (matchedIndices.size === 0 && (wantsImage || wantsFile)) {
      const recentAttMsg = [...archivedMessages]
        .reverse()
        .find((m) =>
          m.attachments?.some((a) =>
            wantsImage ? a.mimeType.startsWith('image/') : !a.mimeType.startsWith('image/')
          )
        );
      if (recentAttMsg?.msgIndex) {
        matchedIndices.add(recentAttMsg.msgIndex);
        matchedIndices.add(recentAttMsg.msgIndex + 1);
        matchedReasons.push(recentAttMsg.attachments?.[0]?.name || 'Anhang');
      }
    }
  }

  if (matchedIndices.size === 0) {
    return { recalledMessages: [] };
  }

  const selected = archivedMessages.filter(
    (m) => m.msgIndex !== undefined && matchedIndices.has(m.msgIndex)
  );
  return formatFramedRecallMessages(selected, archivedMessages, matchedReasons, preferEarliestSlice);
}

export interface LocalRecallToolResolution {
  found: boolean;
  reasonLabel: string;
  transcript: string;
  recalledRange?: RecalledRangeMetadata;
}

/**
 * Local resolver for the `recall_chat_history` tool call (OpenRouter / OpenAI-compatible / client-side).
 */
export function resolveArchiveRecallRequest(
  archivedMessages: ChatMessage[],
  sortedBlocks: MemorySummaryBlock[],
  args?: Record<string, unknown>
): LocalRecallToolResolution {
  if (archivedMessages.length === 0 && sortedBlocks.length === 0) {
    return {
      found: false,
      reasonLabel: 'Keine Archivdaten',
      transcript: 'Keine älteren Originalnachrichten im Archiv vorhanden.',
    };
  }

  const rawFrom =
    typeof args?.fromMsgIndex === 'number' && Number.isFinite(args.fromMsgIndex)
      ? Math.floor(args.fromMsgIndex)
      : undefined;
  const rawTo =
    typeof args?.toMsgIndex === 'number' && Number.isFinite(args.toMsgIndex)
      ? Math.floor(args.toMsgIndex)
      : undefined;
  const rawLastCount =
    typeof args?.lastCount === 'number' && Number.isFinite(args.lastCount)
      ? Math.max(1, Math.min(MAX_ARCHIVE_RECALL_MESSAGES, Math.floor(args.lastCount)))
      : undefined;
  const rawFilename = typeof args?.filename === 'string' ? args.filename.trim() : '';
  const rawQuery = typeof args?.query === 'string' ? args.query.trim() : '';

  let selected: ChatMessage[] = [];
  let reasonLabel = '';

  if (rawFilename) {
    const needle = rawFilename.toLowerCase();
    const hitIndices = new Set<number>();
    archivedMessages.forEach((m, idx) => {
      const hasHit = (m.attachments ?? []).some((a) =>
        (a.name || '').toLowerCase().includes(needle)
      );
      if (hasHit) {
        hitIndices.add(idx);
        if (idx + 1 < archivedMessages.length) hitIndices.add(idx + 1);
      }
    });
    selected = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
    reasonLabel = `Datei „${rawFilename}“`;
  }

  if (selected.length === 0 && rawLastCount !== undefined) {
    selected = archivedMessages.slice(-rawLastCount);
    reasonLabel = `Letzte ${selected.length} Originalnachrichten`;
  }

  if (selected.length === 0 && rawFrom !== undefined && rawFrom > 0) {
    const lo = rawFrom;
    const hi =
      rawTo !== undefined && rawTo >= lo
        ? Math.min(rawTo, lo + MAX_ARCHIVE_RECALL_MESSAGES - 1)
        : lo + 19;
    selected = archivedMessages.filter(
      (m) => typeof m.msgIndex === 'number' && m.msgIndex >= lo && m.msgIndex <= hi
    );
    reasonLabel = `Msg ${lo}${hi !== lo ? `–${hi}` : ''}`;
  }

  if (selected.length === 0 && rawQuery) {
    const proactive = selectProactiveRecallMessages(archivedMessages, sortedBlocks, rawQuery);
    if (proactive.recalledMessages.length > 0) {
      selected = proactive.recalledMessages;
      reasonLabel = proactive.recalledRange?.reason || `Suche „${rawQuery.slice(0, 32)}“`;
    } else {
      const wantsFirst = hasTemporalFirstCue(rawQuery);
      const words = extractSearchKeywords(rawQuery);
      const fallbackWords =
        words.length > 0
          ? words
          : Array.from(
              new Set(
                rawQuery
                  .toLowerCase()
                  .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
                  .split(/\s+/)
                  .filter((w) => w.length >= 3)
              )
            );
      const scored = archivedMessages
        .map((m, idx) => {
          const haystack = [
            m.content || '',
            ...(m.attachments ?? []).map((a) => `${a.name || ''} ${(a.textContent ?? '').slice(0, 1000)}`),
          ]
            .join(' ')
            .toLowerCase();
          let score = 0;
          for (const w of fallbackWords) {
            if (haystack.includes(w)) score += 1;
          }
          return { idx, msgIndex: m.msgIndex ?? 0, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) =>
          wantsFirst
            ? a.msgIndex - b.msgIndex || b.score - a.score
            : b.score - a.score || b.idx - a.idx
        )
        .slice(0, 4);

      const hitIndices = new Set<number>();
      for (const item of scored) {
        const containingBlock = sortedBlocks.find(
          (b) => item.msgIndex >= b.fromMsgIndex && item.msgIndex <= b.toMsgIndex
        );
        if (containingBlock) {
          archivedMessages.forEach((m, idx) => {
            if (
              m.msgIndex &&
              m.msgIndex >= containingBlock.fromMsgIndex &&
              m.msgIndex <= containingBlock.toMsgIndex
            ) {
              hitIndices.add(idx);
            }
          });
        } else {
          if (item.idx > 0) hitIndices.add(item.idx - 1);
          hitIndices.add(item.idx);
          if (item.idx + 1 < archivedMessages.length) hitIndices.add(item.idx + 1);
        }
      }
      const matched = archivedMessages.filter((_m, idx) => hitIndices.has(idx));
      selected = wantsFirst
        ? matched.slice(0, MAX_ARCHIVE_RECALL_MESSAGES)
        : matched.slice(-MAX_ARCHIVE_RECALL_MESSAGES);
      reasonLabel = `Suche „${rawQuery.slice(0, 32)}“`;
    }
  }

  if (selected.length === 0) {
    const availableRanges = archivedMessages
      .map((m) => m.msgIndex)
      .filter((n): n is number => typeof n === 'number');
    const availableFiles = archivedMessages.flatMap((m) =>
      (m.attachments ?? []).map(
        (a) => `Msg ${m.msgIndex ?? '?'}: ${a.name || 'Datei'} (${a.mimeType})`
      )
    );
    if (sortedBlocks.length > 0) {
      let matchedBlocks = sortedBlocks;
      if (rawFrom !== undefined || rawTo !== undefined) {
        const lo = rawFrom ?? 1;
        const hi = rawTo ?? lo + 50;
        const rangeHits = sortedBlocks.filter((b) => b.toMsgIndex >= lo && b.fromMsgIndex <= hi);
        if (rangeHits.length > 0) matchedBlocks = rangeHits;
      } else if (rawQuery || rawFilename) {
        const q = (rawQuery || rawFilename).toLowerCase();
        const kw = extractSearchKeywords(q);
        const needles = kw.length > 0 ? kw : q.split(/\s+/).filter((w) => w.length >= 3);
        const hits = sortedBlocks.filter((b) => {
          const hay = (b.text || '').toLowerCase();
          return needles.some((n) => hay.includes(n));
        });
        if (hits.length > 0) matchedBlocks = hits;
      } else if (rawLastCount !== undefined) {
        matchedBlocks = sortedBlocks.slice(-Math.max(1, Math.min(10, rawLastCount)));
      }
      const bFrom = Math.min(...matchedBlocks.map((b) => b.fromMsgIndex));
      const bTo = Math.max(...matchedBlocks.map((b) => b.toMsgIndex));
      const totalMsgsInBlocks = matchedBlocks.reduce((acc, b) => acc + Math.max(1, b.toMsgIndex - b.fromMsgIndex + 1), 0);
      const bReason = reasonLabel || `Msg ${bFrom}–${bTo} (${matchedBlocks.length} Gedächtnis-Blöcke)`;
      const bTranscript = matchedBlocks
        .map((b) => `• Block Msg ${b.fromMsgIndex}–${b.toMsgIndex}: ${b.text.trim()}`)
        .join('\n\n');
      return {
        found: true,
        reasonLabel: bReason,
        transcript: bTranscript,
        recalledRange: {
          count: totalMsgsInBlocks,
          fromMsgIndex: bFrom,
          toMsgIndex: bTo,
          reason: bReason,
        },
      };
    }

    return {
      found: false,
      reasonLabel: 'Verlauf-Übersicht',
      transcript:
        availableRanges.length > 0
          ? `Kein direkter Treffer. Verfügbare Originalnachrichten: Msg ${Math.min(...availableRanges)}–${Math.max(...availableRanges)}.${
              availableFiles.length > 0 ? ` Verfügbare Dateien: ${availableFiles.join(', ')}.` : ''
            }`
          : 'Keine älteren Originalnachrichten vorhanden.',
    };
  }

  const ordered = [...selected]
    .sort((a, b) => (a.msgIndex ?? 0) - (b.msgIndex ?? 0))
    .slice(0, MAX_ARCHIVE_RECALL_MESSAGES);

  const transcriptLines = ordered.map((m) => {
    const attDesc = (m.attachments ?? []).map((a) => {
      const excerpt = a.textContent ? ` (Textauszug: ${a.textContent.slice(0, 1200)})` : '';
      return `${a.name || 'Anhang'} (${a.mimeType})${excerpt}`;
    });
    const speaker = m.role === 'user' ? m.senderName || 'Nutzer' : m.senderName || 'KI';
    const attHeader = attDesc.length > 0 ? ` · Anhänge: ${attDesc.join(', ')}` : '';
    const cleanText =
      m.role === 'assistant' ? stripLeadingAssistantPrefixes(m.content || '') : m.content || '';
    return `[Msg ${m.msgIndex ?? '?'} · ${speaker}${attHeader}]:\n${cleanText || '(kein Text)'}`;
  });

  const indices = ordered
    .map((m) => m.msgIndex)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const fromMsgIndex = indices.length > 0 ? Math.min(...indices) : 1;
  const toMsgIndex = indices.length > 0 ? Math.max(...indices) : fromMsgIndex;
  const finalReason =
    reasonLabel || `Msg ${fromMsgIndex}${toMsgIndex !== fromMsgIndex ? `–${toMsgIndex}` : ''}`;

  return {
    found: true,
    reasonLabel: finalReason,
    transcript: transcriptLines.join('\n\n'),
    recalledRange: {
      count: ordered.length,
      fromMsgIndex,
      toMsgIndex,
      reason: finalReason,
    },
  };
}

export interface ArchiveRecallDemand {
  needsRemoteLoad: boolean;
  targetFromMsgIndex?: number;
  desiredOlderCount?: number;
}

/**
 * Checks whether a user prompt (when allowArchiveAccess is ON and older messages still sit
 * unloaded in Firestore) explicitly targets messages or compressed summary blocks older than
 * what is currently cached locally.
 */
export function analyzeArchiveRecallDemand(
  queryText: string,
  loadedMessages: ChatMessage[],
  memory?: ConversationMemory
): ArchiveRecallDemand {
  const cleanQuery = queryText.trim();
  if (!cleanQuery) return { needsRemoteLoad: false };

  const realLoaded = loadedMessages.filter((m) => m.type !== 'system_notice' && !m.isError);
  const loadedIndices = realLoaded
    .map((m) => m.msgIndex)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const lowestLoadedIdx =
    loadedIndices.length > 0 ? Math.min(...loadedIndices) : Number.MAX_SAFE_INTEGER;

  if (lowestLoadedIdx <= 1) {
    return { needsRemoteLoad: false };
  }

  const sortedBlocks = [...(memory?.summaryBlocks ?? [])].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const unloadedBlocks = sortedBlocks.filter((b) => b.fromMsgIndex < lowestLoadedIdx);

  // 1. "letzte N Nachrichten" exceeding currently loaded history
  const lastQtyMatch =
    cleanQuery.match(
      /\b(?:lies|lese|hole|lade|gib|zeig(?:e)?|nimm|pack(?:e)?|schau|prüf(?:e)?|erinnere?)?[\w\s,.:;-]{0,25}?\bletzt(?:e|en|er|es)?\s+(\d{1,3})\s*(?:älteren?\s+)?(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?|einträge|beiträge)\b/i
    ) ||
    cleanQuery.match(
      /\b(\d{1,3})\s*(?:ältesten|letzte[nrs]?)\s*(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?)\b/i
    );
  if (lastQtyMatch) {
    const requested = Math.max(
      1,
      Math.min(MAX_ARCHIVE_RECALL_MESSAGES, Number(lastQtyMatch[1]) || 1)
    );
    const windowSize = Math.max(4, memory?.windowSize || DEFAULT_MEMORY_WINDOW);
    if (realLoaded.length < requested + windowSize) {
      return { needsRemoteLoad: true, desiredOlderCount: requested };
    }
  }

  // 2. "erste N Nachrichten" / temporal first cues
  const firstQtyMatch = cleanQuery.match(
    /\berst(?:e|en|er|es)\s+(\d{1,3})\s*(?:original[-\s]*)?(?:nachricht(?:en)?|messages?|msgs?|einträge|beiträge)\b/i
  );
  if (firstQtyMatch || hasTemporalFirstCue(cleanQuery)) {
    return { needsRemoteLoad: true, targetFromMsgIndex: 1 };
  }

  // 3. Explicit Block # or Msg X-Y references pointing below lowestLoadedIdx
  const blockRegex = /\bblock\s*#?\s*(\d+)(?:\s*[-–bis]+\s*(\d+))?/gi;
  let bMatch: RegExpExecArray | null;
  while ((bMatch = blockRegex.exec(cleanQuery)) !== null) {
    const n1 = Number(bMatch[1]);
    if (!Number.isFinite(n1) || n1 < 1) continue;
    if (n1 <= sortedBlocks.length) {
      const blk = sortedBlocks[n1 - 1];
      if (blk && blk.fromMsgIndex < lowestLoadedIdx) {
        return { needsRemoteLoad: true, targetFromMsgIndex: blk.fromMsgIndex };
      }
    } else if (n1 < lowestLoadedIdx) {
      return { needsRemoteLoad: true, targetFromMsgIndex: n1 };
    }
  }

  const msgRangeRegex = /\b(?:msg|nachricht(?:en)?|messages?)\s*#?\s*(\d+)(?:\s*[-–bis]+\s*(\d+))?/gi;
  let mMatch: RegExpExecArray | null;
  while ((mMatch = msgRangeRegex.exec(cleanQuery)) !== null) {
    const startIdx = Number(mMatch[1]);
    if (Number.isFinite(startIdx) && startIdx > 0 && startIdx < lowestLoadedIdx) {
      return { needsRemoteLoad: true, targetFromMsgIndex: startIdx };
    }
  }

  // 4. Keyword match in unloaded summaryBlocks or explicit archive/original cues
  const searchKeywords = extractSearchKeywords(cleanQuery);
  if (searchKeywords.length > 0 && unloadedBlocks.length > 0) {
    const matchingBlocks = unloadedBlocks.filter((b) => {
      const lower = b.text.toLowerCase();
      return searchKeywords.some((kw) => lower.includes(kw));
    });
    if (matchingBlocks.length > 0) {
      const target = hasTemporalFirstCue(cleanQuery)
        ? matchingBlocks[0]
        : matchingBlocks[matchingBlocks.length - 1];
      return { needsRemoteLoad: true, targetFromMsgIndex: target.fromMsgIndex };
    }
  }

  const hasExplicitArchiveCue =
    /\b(original(?:nachricht|verlauf|text|wortlaut)?|archiv|logbuch|komprimiert|ganz\s+oben|nachladen|recall_chat_history)\w*/i.test(
      cleanQuery
    );
  if (hasExplicitArchiveCue) {
    return {
      needsRemoteLoad: true,
      desiredOlderCount: MAX_ARCHIVE_RECALL_MESSAGES,
    };
  }

  return { needsRemoteLoad: false };
}

export function buildMemoryPayload(
  messages: ChatMessage[],
  baseSystemPrompt: string,
  memory?: ConversationMemory,
  options?: {
    allowProactiveRecall?: boolean;
    allowArchiveAccess?: boolean;
    imageRetentionCount?: ImageRetentionSetting;
    documentRetentionCount?: DocumentRetentionSetting;
    attachmentDietContext?: AttachmentDietAutoContext;
    preserveBaseOffset?: boolean;
    hasRemoteArchivedMessages?: boolean;
    globalMemory?: GlobalCrossChatMemory | null;
  }
): {
  effectiveSystemPrompt: string;
  apiMessages: ChatMessage[];
  archivedMessages: ChatMessage[];
  recalledNotice?: string;
  recalledRange?: RecalledRangeMetadata;
  memoryBlocksUsed: number;
  memoryBlocks: MemorySummaryBlock[];
  globalMemoryActive: boolean;
} {
  const indexed = ensureMessageIndices(messages, {
    preserveBaseOffset: options?.preserveBaseOffset ?? true,
  });
  const realMessages = indexed.filter((m) => m.type !== 'system_notice' && !m.isError);
  const archiveAccessAllowed = options?.allowArchiveAccess !== false;

  const activeGlobalMemory =
    options?.globalMemory !== undefined
      ? options.globalMemory
      : loadGlobalMemory();
  const hasGlobalMemory = hasGlobalMemoryContent(activeGlobalMemory);
  const globalMemorySection = buildGlobalMemoryPromptSection(activeGlobalMemory);
  const globalMemoryActive = hasGlobalMemory && globalMemorySection.length > 0;

  const workbenchLiveSection = buildWorkbenchLiveContextForChat(realMessages);
  const attachGlobalSection = (promptText: string): string => {
    let out = promptText.trim();
    if (globalMemorySection) out = out ? `${out}\n\n${globalMemorySection}` : globalMemorySection;
    if (workbenchLiveSection) out = out ? `${out}\n\n${workbenchLiveSection}` : workbenchLiveSection;
    return out;
  };

  const alignedForPayload = memory
    ? sanitizeAndAlignConversationMemory(realMessages, memory).memory
    : undefined;
  memory = alignedForPayload;

  if (!memory || !memory.enabled) {
    return {
      effectiveSystemPrompt: attachGlobalSection(baseSystemPrompt),
      apiMessages: applyDocumentRetentionDiet(
        applyImageRetentionDiet(realMessages, options?.imageRetentionCount, options?.attachmentDietContext),
        options?.documentRetentionCount,
        options?.attachmentDietContext
      ),
      archivedMessages: [],
      memoryBlocksUsed: 0,
      memoryBlocks: [],
      globalMemoryActive,
    };
  }

  const windowSize = Math.max(4, memory.windowSize || DEFAULT_MEMORY_WINDOW);
  const chunkSize = Math.max(4, memory.chunkSize || DEFAULT_MEMORY_CHUNK);
  const sortedBlocks = [...memory.summaryBlocks].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );
  const trimmedStyle = stripLegacyHardcodedOsGuard(memory.styleAndFacts.trim());

  // Include every message not covered by an existing summary block so nothing falls into a gap
  // between lastCompressedMsgIndex and windowSize.
  const lastCompressedCeiling = Math.max(0, memory.lastCompressedMsgIndex || 0);
  const isCoveredByBlock = (msgIndex?: number): boolean => {
    if (!msgIndex) return false;
    if (msgIndex <= lastCompressedCeiling) return true;
    return sortedBlocks.some((b) => msgIndex >= b.fromMsgIndex && msgIndex <= b.toMsgIndex);
  };

  let uncoveredMessages = realMessages.filter((m) => !isCoveredByBlock(m.msgIndex));

  // Ensure at least the latest `windowSize` messages remain verbatim if blocks overlap near the end
  if (uncoveredMessages.length < Math.min(windowSize, realMessages.length)) {
    const step = Math.max(4, chunkSize);
    const rawExcess = Math.max(0, realMessages.length - windowSize);
    let sliceStart = Math.floor(rawExcess / step) * step;
    if (sliceStart > 0 && realMessages[sliceStart]?.role === 'assistant') {
      sliceStart = Math.max(0, sliceStart - 1);
    }
    uncoveredMessages = realMessages.slice(sliceStart);
  } else if (
    sortedBlocks.length === 0 &&
    !trimmedStyle &&
    uncoveredMessages.length > windowSize + chunkSize * 2
  ) {
    // Stepped safety cap when compression cannot run (preserves local Ollama KV-cache across 'step' turns!)
    const step = Math.max(4, chunkSize);
    const rawExcess = Math.max(0, realMessages.length - (windowSize + step));
    let sliceStart = Math.floor(rawExcess / step) * step;
    if (sliceStart > 0 && realMessages[sliceStart]?.role === 'assistant') {
      sliceStart = Math.max(0, sliceStart - 1);
    }
    uncoveredMessages = realMessages.slice(sliceStart);
  }

  // Eiserne Token-Sicherheitsbremse gegen API-Kontext-Tod (> 1M Tokens HTTP 400):
  // Hält das unkomprimierte Fenster unter ~680.000 Zeichen (~180k Tokens), bewahrt aber immer die neuesten Züge.
  const MAX_UNCOVERED_CHARS_BUDGET = 680_000;
  if (uncoveredMessages.length > 2) {
    let charAcc = 0;
    let cutStartIdx = uncoveredMessages.length;
    for (let i = uncoveredMessages.length - 1; i >= 0; i--) {
      const m = uncoveredMessages[i];
      const attChars = (m.attachments ?? []).reduce((s, a) => s + (a.textContent?.length ?? 0), 0);
      const msgChars = (m.content?.length ?? 0) + attChars + 120;
      if (charAcc + msgChars > MAX_UNCOVERED_CHARS_BUDGET && uncoveredMessages.length - i >= 4) {
        cutStartIdx = i + 1;
        break;
      }
      charAcc += msgChars;
    }
    if (cutStartIdx < uncoveredMessages.length && cutStartIdx > 0) {
      uncoveredMessages = uncoveredMessages.slice(cutStartIdx);
    }
  }

  // Keep user-first turn alignment for Gemini contents
  if (uncoveredMessages.length > 0 && uncoveredMessages[0].role === 'assistant') {
    const firstIdxInReal = realMessages.findIndex((m) => m.id === uncoveredMessages[0].id);
    if (firstIdxInReal > 0 && realMessages[firstIdxInReal - 1]?.role === 'user') {
      uncoveredMessages = [realMessages[firstIdxInReal - 1], ...uncoveredMessages];
    }



  }

  const uncoveredIds = new Set(uncoveredMessages.map((m) => m.id));
  const rawArchivedMessages = realMessages.filter(
    (m) =>
      !uncoveredIds.has(m.id) &&
      (isCoveredByBlock(m.msgIndex) || (m.msgIndex ?? 0) <= memory.lastCompressedMsgIndex)
  );
  const exposedArchivedMessages = archiveAccessAllowed ? rawArchivedMessages : [];

  // Favorit A (Perlenkette): Begrenze die in den System-Prompt injizierten Gedächtnis-Blöcke
  const userBlockLimit = getMemoryBlocksLimit();
  const promptBlocks =
    userBlockLimit === 'all'
      ? sortedBlocks
      : userBlockLimit === 0
        ? []
        : sortedBlocks.slice(-userBlockLimit);



  if (!trimmedStyle && promptBlocks.length === 0 && !hasGlobalMemory && !workbenchLiveSection) {
    return {
      effectiveSystemPrompt: baseSystemPrompt,
      apiMessages: applyDocumentRetentionDiet(
        applyImageRetentionDiet(uncoveredMessages, options?.imageRetentionCount, options?.attachmentDietContext),
        options?.documentRetentionCount,
        options?.attachmentDietContext
      ),
      archivedMessages: exposedArchivedMessages,
      memoryBlocksUsed: 0,
      memoryBlocks: promptBlocks,
      globalMemoryActive: false,
    };
  }

  const lang = getCurrentAppLanguage();
  const archivedAttachmentLines: string[] = [];
  for (const m of rawArchivedMessages) {
    for (const att of m.attachments ?? []) {
      const kindLabel = att.mimeType.startsWith('image/')
        ? translateKey(lang, 'memory.attachmentImage')
        : att.mimeType === 'application/pdf'
        ? translateKey(lang, 'memory.attachmentPdf')
        : translateKey(lang, 'memory.attachmentFile');
      archivedAttachmentLines.push(
        `- Msg ${m.msgIndex ?? '?'}: ${kindLabel} "${att.name}" (${att.mimeType})`
      );
    }
  }

  let finalApiMessages = uncoveredMessages;
  let recalledNotice: string | undefined;
  let recalledRange: RecalledRangeMetadata | undefined;

  if (
    archiveAccessAllowed &&
    options?.allowProactiveRecall !== false &&
    rawArchivedMessages.length > 0
  ) {
    const lastUserMsg = [...uncoveredMessages].reverse().find((m) => m.role === 'user');
    const recall = selectProactiveRecallMessages(
      rawArchivedMessages,
      promptBlocks,
      lastUserMsg?.content ?? ''
    );
    if (recall.recalledMessages.length > 0 && uncoveredMessages.length > 0) {
      const archiveSnippet = recall.recalledMessages.map((rm) => `[Archiv Msg #${rm.msgIndex ?? '?'} · ${rm.role === 'user' ? 'Nutzer' : 'KI'}]: ${(rm.content || '').trim()}`).join('\n\n');
      const lastIdx = uncoveredMessages.length - 1;
      finalApiMessages = uncoveredMessages.map((m, idx) => idx === lastIdx && m.role === 'user' ? { ...m, content: `${m.content}\n\n---\n[Automatisch beigezogener Archiv-Kontext:]\n${archiveSnippet}` } : m);
      recalledNotice = recall.recalledNotice;
      recalledRange = recall.recalledRange;
    }
  }

  const sections: string[] = [];
  if (hasGlobalMemory && globalMemorySection) {
    sections.push(globalMemorySection);
  }
  if (trimmedStyle || promptBlocks.length > 0) {
    sections.push(translateKey(lang, 'memory.payloadHeader'));
    if (trimmedStyle) {
      sections.push(translateKey(lang, 'memory.profileHeader'), trimmedStyle);
    }
    if (promptBlocks.length > 0) {
      sections.push(
        translateKey(lang, 'memory.blocksHeader'),
        ...promptBlocks.map((b) =>
          translateKey(lang, 'memory.blockLine', {
            from: b.fromMsgIndex,
            to: b.toMsgIndex,
            summary: b.text.trim(),
          })
        )
      );
    }
    if (archivedAttachmentLines.length > 0) {
      sections.push(...archivedAttachmentLines);
    }
    if (!archiveAccessAllowed) {
      sections.push(translateKey(lang, 'memory.archiveLockedLine'));
    } else if (rawArchivedMessages.length > 0 || promptBlocks.length > 0 || options?.hasRemoteArchivedMessages) {
      sections.push(
        translateKey(lang, 'memory.archiveOpenLine', {
          recent: DEFAULT_MEMORY_WINDOW,
        })
      );
    }
    sections.push(translateKey(lang, 'memory.recallNotice'));
    sections.push('=========================================');
  }
  if (workbenchLiveSection) sections.push(workbenchLiveSection);

  const memoryHeader = sections.join('\n\n');
  const combinedPrompt = [baseSystemPrompt.trim(), memoryHeader]
    .filter((part) => part.length > 0)
    .join('\n\n');

  return {
    effectiveSystemPrompt: combinedPrompt,
    apiMessages: applyDocumentRetentionDiet(
      applyImageRetentionDiet(finalApiMessages, options?.imageRetentionCount, options?.attachmentDietContext),
      options?.documentRetentionCount,
      options?.attachmentDietContext
    ),
    archivedMessages: exposedArchivedMessages,
    recalledNotice,
    recalledRange,
    memoryBlocksUsed: promptBlocks.length,
    memoryBlocks: promptBlocks,
    globalMemoryActive,
  };
}

export function mapTierToThinkingDepth(
  tier: ResolvedThinkingTier,
  modelId: string,
  useXHigh = false
): ThinkingDepth {
  if (tier === 'off_min') {
    if (modelId === 'gemini-3.1-flash-lite' || modelId.startsWith('gemini-2.5')) {
      return 'MINIMAL';
    }
    return 'LOW';
  }
  if (tier === 'medium') return 'MEDIUM';
  if (useXHigh && modelId.toLowerCase().startsWith('gemini-4')) {
    return 'XHIGH';
  }
  return 'HIGH';
}

export function formatThinkingModeLabel(
  mode: ThinkingMode,
  lang: LanguageCode = getCurrentAppLanguage()
): string {
  switch (mode) {
    case 'auto':
      return translateKey(lang, 'memory.thinkingLabelAuto');
    case 'off_min':
      return translateKey(lang, 'memory.thinkingLabelOff');
    case 'medium':
      return translateKey(lang, 'memory.thinkingLabelMedium');
    case 'high':
      return translateKey(lang, 'memory.thinkingLabelHigh');
  }
}

export function formatResolvedThinkingShort(
  tier: ResolvedThinkingTier,
  _modelId?: string,
  lang: LanguageCode = getCurrentAppLanguage()
): string {
  if (tier === 'off_min') {
    return translateKey(lang, 'memory.resolvedShortOff');
  }
  if (tier === 'medium') return translateKey(lang, 'memory.resolvedShortMedium');
  return translateKey(lang, 'memory.resolvedShortHigh');
}

export async function classifyThinkingRoute(params: {
  userMessage: string;
  lastAssistantMessage?: string;
  utilityModel?: string;
  signal?: AbortSignal;
}): Promise<{ tier: ResolvedThinkingTier; modelUsed: string }> {
  try {
    const utilLower = (params.utilityModel || '').trim().toLowerCase();
    if (utilLower.startsWith('ollama::') || utilLower.startsWith('lmstudio::')) {
      const txt = (params.userMessage || '').trim();
      const isHigh = txt.length > 1100 || /\b(schritt für schritt|vollständig|beweise|sicherheitslücke|race condition|deadlock)\b/i.test(txt);
      const isDeep = txt.length > 520 || /\b(architektur|beweis|algorithmus|refactor|debug|ursache|analyse|warum|vergleich|mathemat|komplex|strategie)\b/i.test(txt);
      return { tier: isHigh ? 'high' : isDeep ? 'medium' : 'off_min', modelUsed: 'local-zero-evict' };
    }
    if (isNativeApp() && (await hasApiKey('gemini'))) {
      return await nativeRouteThinking(params);
    }

    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/gemini/route-thinking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        userMessage: params.userMessage,
        lastAssistantMessage: params.lastAssistantMessage || '',
        utilityModel: params.utilityModel,
      }),
      signal: params.signal,
    });
    if (!res.ok) {
      return { tier: 'off_min', modelUsed: 'fallback' };
    }
    const data = (await res.json()) as {
      tier?: ResolvedThinkingTier;
      modelUsed?: string;
    };
    const tier: ResolvedThinkingTier =
      data.tier === 'high' || data.tier === 'medium' ? data.tier : 'off_min';
    return { tier, modelUsed: data.modelUsed || 'router' };
  } catch {
    return { tier: 'off_min', modelUsed: 'fallback' };
  }
}

export async function compressMemoryChunk(params: {
  messages: ChatMessage[];
  currentStyleAndFacts: string;
  utilityModel?: string;
  fallbackActiveModel?: string;
  mode?: 'chunk' | 'recompress' | 'merge_blocks';
  recalledTopics?: string[];
}): Promise<{ summaryText: string; updatedStyleAndFacts: string; modelUsed?: string }> {
  const payloadMessages = params.messages.map((m, idx) => ({
    msgIndex: m.msgIndex ?? idx + 1,
    role: m.role,
    content:
      m.role === 'assistant' ? stripLeadingAssistantPrefixes(m.content || '') : m.content || '',
    attachments: (m.attachments ?? []).map((a) => ({
      name: a.name,
      mimeType: a.mimeType,
      excerpt: a.textContent ? a.textContent.slice(0, 1200) : undefined,
    })),
  }));

  const activeLanguage = getCurrentAppLanguage();

  if (isNativeApp() && (await hasApiKey('gemini'))) {
    return await nativeCompressMemoryChunk({
      messages: payloadMessages,
      currentStyleAndFacts: params.currentStyleAndFacts,
      utilityModel: params.utilityModel,
      fallbackActiveModel: params.fallbackActiveModel,
      mode: (params.mode === 'merge_blocks' ? 'recompress' : params.mode) ?? 'chunk',
      recalledTopics: params.recalledTopics,
      language: activeLanguage,
    });
  }

  const authHeaders = await getFirebaseAuthHeaders();
  const res = await fetch('/api/gemini/memory/compress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      messages: payloadMessages,
      currentStyleAndFacts: params.currentStyleAndFacts,
      utilityModel: params.utilityModel,
      fallbackActiveModel: params.fallbackActiveModel,
      mode: params.mode ?? 'chunk',
      language: activeLanguage,
      ...(params.recalledTopics && params.recalledTopics.length > 0
        ? { recalledTopics: params.recalledTopics }
        : {}),
    }),
  });

  const data = (await res.json().catch(() => null)) as {
    summaryText?: string;
    updatedStyleAndFacts?: string;
    modelUsed?: string;
    error?: string;
  } | null;

  if (!res.ok) {
    throw new Error(data?.error || translateKey(activeLanguage, 'app.errorMemoryCompress'));
  }

  return {
    summaryText: (data?.summaryText || '').trim(),
    updatedStyleAndFacts: (data?.updatedStyleAndFacts || params.currentStyleAndFacts).trim(),
    modelUsed: data?.modelUsed,
  };
}

export async function distillChatToGlobalMemory(params: {
  chatTitle: string;
  styleAndFacts: string;
  summaryBlocks: MemorySummaryBlock[];
  existingGlobal: GlobalCrossChatMemory;
  utilityModel?: string;
  fallbackActiveModel?: string;
}): Promise<GlobalCrossChatMemory> {
  const safeTitle = params.chatTitle.trim() || 'Aktueller Chat';
  const sortedBlocks = [...(params.summaryBlocks ?? [])].sort(
    (a, b) => a.fromMsgIndex - b.fromMsgIndex
  );

  // Pick up to the 24 most recent/substantive summary blocks within a safe character budget
  const recentBlocks = sortedBlocks.slice(-24);
  const blockLines: string[] = [];
  let charBudget = 14_000;
  for (let i = recentBlocks.length - 1; i >= 0; i -= 1) {
    const b = recentBlocks[i];
    const line = `[Msg #${b.fromMsgIndex}–#${b.toMsgIndex}]: ${b.text.trim()}`;
    if (line.length > charBudget && blockLines.length > 0) break;
    blockLines.unshift(line);
    charBudget -= line.length;
  }

  const trimmedStyle = params.styleAndFacts.trim();
  if (!trimmedStyle && blockLines.length === 0) {
    throw new Error(
      'Dieser Chat enthält noch kein komprimiertes Profil oder Logbuch-Blöcke zum Destillieren.'
    );
  }

  const now = Date.now();
  const syntheticMessages: ChatMessage[] = [
    {
      id: `distill_u_${now}`,
      role: 'user',
      msgIndex: 1,
      createdAt: now,
      content: [
        `AUFGABE: Destilliere aus dem Chat "${safeTitle}" NUR die zeitlose, chat-übergreifende Kern-Essenz (wichtige Langzeit-Fakten, Beziehungs-/Arbeitsstil, geltende Architektur-Entscheidungen und verbindliche Regeln) und verschmelze sie ballastfrei mit der bisherigen übergreifenden Essenz.`,
        'Lasse temporäre Tagesdetails, Einmal-Fehler und Smalltalk weg. Formuliere klar, kompakt und strukturiert.',
        trimmedStyle ? `\n[Aktuelles Chat-Profil (Ebene 1)]:\n${trimmedStyle}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  if (blockLines.length > 0) {
    syntheticMessages.push({
      id: `distill_a_${now}`,
      role: 'assistant',
      msgIndex: 2,
      createdAt: now + 1,
      content: `[Wichtigste Logbuch-Blöcke aus "${safeTitle}"]:\n${blockLines.join('\n')}`,
    });
  }

  const result = await compressMemoryChunk({
    messages: syntheticMessages,
    currentStyleAndFacts: params.existingGlobal.coreEssence || '',
    utilityModel: params.utilityModel,
    fallbackActiveModel: params.fallbackActiveModel,
    mode: 'chunk',
  });

  const nextEssence =
    result.updatedStyleAndFacts.trim() ||
    result.summaryText.trim() ||
    params.existingGlobal.coreEssence;

  return saveGlobalMemory({
    ...params.existingGlobal,
    enabled: true,
    coreEssence: nextEssence,
    updatedAt: Date.now(),
  });
}


export async function mergeMemoryBlockGroup(params: {
  blocks: MemorySummaryBlock[];
  currentStyleAndFacts: string;
  utilityModel?: string;
  fallbackActiveModel?: string;
}): Promise<MemorySummaryBlock> {
  const ordered = [...params.blocks].sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);
  if (ordered.length === 0) {
    throw new Error('Keine Blöcke zum Zusammenfassen ausgewählt.');
  }
  if (ordered.length === 1) {
    return { ...ordered[0] };
  }
  const now = Date.now();
  const syntheticMessages: ChatMessage[] = ordered.map((b, idx) => ({
    id: `merge_blk_${b.id}_${idx}`,
    role: idx === ordered.length - 1 ? 'assistant' : idx % 2 === 0 ? 'user' : 'assistant',
    msgIndex: idx === 0 ? b.fromMsgIndex : idx === ordered.length - 1 ? b.toMsgIndex : b.fromMsgIndex,
    createdAt: now + idx,
    content: `[Logbuch-Block Msg #${b.fromMsgIndex}–#${b.toMsgIndex}]: ${b.text.trim()}`,
  }));

  const res = await compressMemoryChunk({
    messages: syntheticMessages,
    currentStyleAndFacts: params.currentStyleAndFacts,
    utilityModel: params.utilityModel,
    fallbackActiveModel: params.fallbackActiveModel,
    mode: 'merge_blocks',
  });

  const mergedText = (res.summaryText || '').trim();
  if (!mergedText) {
    throw new Error('KI lieferte keinen zusammengefassten Text zurück.');
  }

  return {
    id: `blk_merged_${now}_${ordered[0].fromMsgIndex}_${ordered[ordered.length - 1].toMsgIndex}`,
    fromMsgIndex: ordered[0].fromMsgIndex,
    toMsgIndex: ordered[ordered.length - 1].toMsgIndex,
    text: mergedText,
    createdAt: now,
    updatedAt: now,
    modelUsed: res.modelUsed,
  };
}


// === GEDÄCHTNIS-BLOCK-BEGRENZUNG (FAVORIT A: Perlenkette im ChatComposer) ===
export type MemoryBlocksLimit = 'all' | 30 | 15 | 10 | 5 | 2 | 0;
const MEMORY_BLOCKS_LIMIT_KEY = 'matrixel_memory_blocks_limit';
const MEMORY_BLOCKS_LIMIT_EVENT = 'matrixel:memory-blocks-limit-changed';

export function getMemoryBlocksLimit(): MemoryBlocksLimit {
  if (typeof window === 'undefined') return 'all';
  try {
    const raw = localStorage.getItem(MEMORY_BLOCKS_LIMIT_KEY);
    if (!raw || raw === 'all') return 'all';
    const num = Number(raw);
    if ([30, 15, 10, 5, 2, 0].includes(num)) return num as MemoryBlocksLimit;
    return 'all';
  } catch {
    return 'all';
  }
}

export function setMemoryBlocksLimit(limit: MemoryBlocksLimit): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(MEMORY_BLOCKS_LIMIT_KEY, String(limit));
    window.dispatchEvent(new CustomEvent(MEMORY_BLOCKS_LIMIT_EVENT, { detail: { limit } }));
  } catch {
    // ignore storage errors
  }
}

export function subscribeMemoryBlocksLimit(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb();
  window.addEventListener(MEMORY_BLOCKS_LIMIT_EVENT, handler);
  return () => window.removeEventListener(MEMORY_BLOCKS_LIMIT_EVENT, handler);
}
