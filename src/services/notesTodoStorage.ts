import {
  NotesBoardActionReceiptBus,
  defaultNotesBoardActionReceiptBus,
  type BoardActionReceiptPayload,
} from './notes/NotesBoardActionReceiptBus';
import { defaultOsZustandsClient } from '../core/os/storage/OsZustandsClient';
import { defaultAndroidCoreVaultClient } from './MxAndroidCoreVaultClient';
import { baueAktivenNotesTodoPromptBlock, type NotesTodoPromptBuildOptions } from './notesTodoPromptIndex';
export type { NotesTodoPromptBuildOptions };

export interface TodoImageAttachment {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: number;
}

export interface TodoItem {
  id: string;
  text: string;
  description?: string;
  done: boolean;
  important?: boolean;
  dueAt?: number;
  notifiedAt?: number;
  snoozedUntil?: number;
  sortOrder?: number;
  aiCreated?: boolean;
  tags?: string[];
  attachments?: TodoImageAttachment[];
  createdAt: number;
  updatedAt?: number;
}

export type NoteCardColor = 'default' | 'rose' | 'sage' | 'lavender' | 'amber' | 'sky';

export interface NoteCard {
  id: string;
  title: string;
  content: string;
  pinned?: boolean;
  important?: boolean;
  archived?: boolean;
  collapsed?: boolean;
  aiCreated?: boolean;
  sortOrder?: number;
  color?: NoteCardColor;
  updatedAt: number;
}

export interface NotesTodoCategory {
  id: string;
  name: string;
  icon: string;
  aiVisible: boolean;
  todos: TodoItem[];
  notes: NoteCard[];
  updatedAt?: number;
}

export interface NotesTodoSyncStatus {
  mode: 'cloud' | 'p2p' | 'local';
  providerLabel: string;
  state: 'idle' | 'syncing' | 'synced' | 'locked' | 'error';
  lastSyncedAt?: number;
  errorMessage?: string;
}

export interface NotesTodoBoardState {
  categories: NotesTodoCategory[];
  updatedAt: number;
  deletedKeys?: Record<string, number>;
}

export interface NotesTodoQuickAddDetail {
  categoryId?: string;
  todos?: string[];
  noteTitle?: string;
  noteContent?: string;
  noteColor?: NoteCardColor;
}

const STORAGE_KEY = 'matrixel_notes_todo_board_v1';
const UPDATE_EVENT = 'matrixel:notes-todo-updated';
const QUICK_ADD_EVENTS = ['matrixel:notes-todo-quick-add', 'matrixel:notes-todo-add'];

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const MASTER_ROADMAP_TODOS: string[] = [
  '1A: Im Skizzenbrett markieren an jedem Chat-Bild',
  '1B: Aktuelle Ansicht aufnehmen im Skizzenbrett',
  '2A: Einzelne KI-Antwort als PDF/MD exportieren',
  '2B: 1-Klick Tabellen-Export (CSV/Excel)',
  '2C: Live-Mermaid-Diagramme im Chat',
  '2D: Lokaler PDF-Text-Extraktor beim Anhang',
  '3A: 1-Klick-Rollback auf der Werkbank-Karte',
  '3B: Aufklappbare Grün/Rot-Diff-Ansicht in der Werkbank',
  '3C: Atomarer Batch-Write',
  '3D: Visueller UI-Inspektor',
  '4A: Live-VRAM-Monitor + 1-Klick Entladen',
  '4B: Natives Ollama Function-Calling',
  '4C: Striktes JSON-Schema für Ollama',
  '5A: Lokale Vektor-Schatzsuche',
  '5B: Ollama Fill-in-the-Middle',
];

const SEED_BASE_TS = 1700000000000;

export function createDefaultNotesTodoCategories(): NotesTodoCategory[] {
  const now = SEED_BASE_TS;
  return [
    {
      id: 'cat_romana_default',
      name: 'Romanas Notizen & To-Dos',
      icon: '🌸',
      aiVisible: true,
      todos: [
        {
          id: 'todo_romana_1',
          text: 'Eigenes Wunsch-Design mit der KI ausprobieren ✨',
          done: false,
          important: true,
          createdAt: now - 2000,
        },
        {
          id: 'todo_romana_2',
          text: 'Wichtige Gedanken & Termine hier anpinnen',
          done: false,
          important: false,
          createdAt: now - 1000,
        },
      ],
      notes: [
        {
          id: 'note_romana_welcome',
          title: 'Willkommen auf deiner persönlichen Pinwand!',
          content:
            'Hier kannst du jederzeit Aufgaben abhaken und freie Notizen festhalten. Solange oben rechts „✨ KI hat Zugriff“ eingeschaltet ist, kennt die KI im Chat deine Liste live – nichts geht verloren!',
          pinned: true,
          color: 'rose',
          updatedAt: now,
        },
      ],
    },
    {
      id: 'cat_business_ideas',
      name: 'Beratung & Ideen',
      icon: '💼',
      aiVisible: false,
      todos: [],
      notes: [],
    },
    {
      id: 'cat_matrixel_master',
      name: 'Matrixel Master-To-Do',
      icon: '🛠️',
      aiVisible: true,
      todos: MASTER_ROADMAP_TODOS.map((text, idx) => ({
        id: `todo_master_${idx + 1}`,
        text,
        done: false,
        important: idx < 2,
        createdAt: now - (MASTER_ROADMAP_TODOS.length - idx) * 100,
      })),
      notes: [
        {
          id: 'note_master_info',
          title: 'Matrixel Ausbau-Fahrplan (Etappen 1A – 5B)',
          content:
            'Diese Liste ist für die KI im Chat sichtbar. Du kannst im Gespräch einfach sagen: „Lass uns als Nächstes Punkt 2C aus der Master-To-Do umsetzen!“',
          pinned: true,
          color: 'lavender',
          updatedAt: now,
        },
      ],
    },
  ];
}

function sanitizeCategory(raw: unknown): NotesTodoCategory | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : makeId('cat');
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Liste';
  const icon = typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim() : '📋';
  const aiVisible = Boolean(obj.aiVisible);
  const catUpdatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : undefined;

  const todos: TodoItem[] = Array.isArray(obj.todos)
    ? obj.todos
        .map((t): TodoItem | null => {
          if (!t || typeof t !== 'object') return null;
          const item = t as Record<string, unknown>;
          const text = typeof item.text === 'string' ? item.text.trim() : '';
          if (!text) return null;
          const description =
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim()
              : undefined;
          const createdAt =
            typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
              ? item.createdAt
              : SEED_BASE_TS;
          const itemUpdatedAt =
            typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
              ? item.updatedAt
              : undefined;
          return {
            id: typeof item.id === 'string' && item.id ? item.id : makeId('todo'),
            text,
            ...(description ? { description } : {}),
            done: Boolean(item.done),
            important: Boolean(item.important),
            ...(typeof item.dueAt === 'number' && Number.isFinite(item.dueAt) ? { dueAt: item.dueAt } : {}),
            ...(typeof item.notifiedAt === 'number' && Number.isFinite(item.notifiedAt) ? { notifiedAt: item.notifiedAt } : {}),
            ...(typeof item.snoozedUntil === 'number' && Number.isFinite(item.snoozedUntil) ? { snoozedUntil: item.snoozedUntil } : {}),
            ...(typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? { sortOrder: item.sortOrder } : {}),
            ...(item.aiCreated ? { aiCreated: true } : {}),
            ...(Array.isArray(item.tags)
              ? {
                  tags: item.tags
                    .filter((tg): tg is string => typeof tg === 'string' && Boolean(tg.trim()))
                    .map((tg) => tg.trim().slice(0, 32))
                    .slice(0, 6),
                }
              : {}),
            ...(Array.isArray(item.attachments)
              ? {
                  attachments: item.attachments
                    .filter(
                      (att): att is Record<string, unknown> =>
                        Boolean(att && typeof att === 'object' && typeof (att as any).dataUrl === 'string')
                    )
                    .slice(0, 6)
                    .map((att) => ({
                      id: typeof att.id === 'string' && att.id ? att.id : makeId('att'),
                      name: typeof att.name === 'string' && att.name.trim() ? att.name.trim().slice(0, 80) : 'Screenshot',
                      dataUrl: String(att.dataUrl),
                      createdAt:
                        typeof att.createdAt === 'number' && Number.isFinite(att.createdAt)
                          ? att.createdAt
                          : SEED_BASE_TS,
                    })),
                }
              : {}),
            createdAt,
            ...(itemUpdatedAt !== undefined ? { updatedAt: itemUpdatedAt } : {}),
          };
        })
        .filter((x): x is TodoItem => x !== null)
    : [];

  const validColors: NoteCardColor[] = ['default', 'rose', 'sage', 'lavender', 'amber', 'sky'];
  const notes: NoteCard[] = Array.isArray(obj.notes)
    ? obj.notes
        .map((n): NoteCard | null => {
          if (!n || typeof n !== 'object') return null;
          const card = n as Record<string, unknown>;
          const title = typeof card.title === 'string' ? card.title : '';
          const content = typeof card.content === 'string' ? card.content : '';
          if (!title.trim() && !content.trim()) return null;
          const rawColor = typeof card.color === 'string' ? (card.color as NoteCardColor) : undefined;
          const color = rawColor && validColors.includes(rawColor) ? rawColor : 'default';
          return {
            id: typeof card.id === 'string' && card.id ? card.id : makeId('note'),
            title: title.trim() || 'Notiz',
            content,
            pinned: Boolean(card.pinned),
            ...(card.important ? { important: true } : {}),
            ...(card.archived ? { archived: true } : {}),
            ...(card.collapsed ? { collapsed: true } : {}),
            ...(card.aiCreated ? { aiCreated: true } : {}),
            ...(typeof card.sortOrder === 'number' && Number.isFinite(card.sortOrder) ? { sortOrder: card.sortOrder } : {}),
            color,
            updatedAt:
              typeof card.updatedAt === 'number' && Number.isFinite(card.updatedAt)
                ? card.updatedAt
                : SEED_BASE_TS,
          };
        })
        .filter((x): x is NoteCard => x !== null)
    : [];

  return {
    id,
    name,
    icon,
    aiVisible,
    todos,
    notes,
    ...(catUpdatedAt !== undefined ? { updatedAt: catUpdatedAt } : {}),
  };
}

function extractBoardStateFromRaw(parsed: unknown): NotesTodoBoardState | null {
  if (!parsed) return null;
  let rawCategories: unknown[] | null = null;
  let updatedAt = 0;
  let deletedKeys: Record<string, number> | undefined;

  if (Array.isArray(parsed)) {
    rawCategories = parsed;
    updatedAt = 0;
  } else if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.categories)) {
      rawCategories = obj.categories;
      updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
      if (obj.deletedKeys && typeof obj.deletedKeys === 'object' && !Array.isArray(obj.deletedKeys)) {
        const cleanDel: Record<string, number> = {};
        for (const [k, v] of Object.entries(obj.deletedKeys as Record<string, unknown>)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            cleanDel[k] = v;
          }
        }
        deletedKeys = cleanDel;
      }
    }
  }

  if (!rawCategories || rawCategories.length === 0) return null;
  const cleaned = rawCategories
    .map((item) => sanitizeCategory(item))
    .filter((c): c is NotesTodoCategory => c !== null);
  if (cleaned.length === 0) return null;

  if (!updatedAt) {
    let maxTs = 0;
    for (const cat of cleaned) {
      if (cat.updatedAt && cat.updatedAt > maxTs) maxTs = cat.updatedAt;
      for (const t of cat.todos) {
        const ts = t.updatedAt || t.createdAt || 0;
        if (ts > maxTs) maxTs = ts;
      }
      for (const n of cat.notes) {
        if (n.updatedAt > maxTs) maxTs = n.updatedAt;
      }
    }
    updatedAt = maxTs || SEED_BASE_TS;
  }

  return { categories: cleaned, updatedAt, ...(deletedKeys ? { deletedKeys } : {}) };
}

const OS_BOARD_STORE_KEY = 'notes-todo-board';
const OS_TOMBSTONE_STORE_KEY = 'notes-todo-tombstones';
const BOOT_MIRROR_PREFIX = 'mx.boot.notes.v2.';
const LEGACY_MIGRATED_FLAG = 'mx.os.migrated.notes.v1';
const TOMBSTONE_STORAGE_KEY = 'matrixel_notes_todo_tombstones_v1';

let osBoardBridgeInitialized = false;

function ensureOsBoardBridge(): void {
  if (osBoardBridgeInitialized || typeof window === 'undefined') return;
  osBoardBridgeInitialized = true;

  // Einmalige verlustfreie Migration bestehender localStorage-Notizen in das aktive Benutzerkonto
  try {
    if (window.localStorage.getItem(LEGACY_MIGRATED_FLAG) !== '1') {
      const legacyRaw = window.localStorage.getItem(STORAGE_KEY);
      const legacyTombRaw = window.localStorage.getItem(TOMBSTONE_STORAGE_KEY);
      if (legacyRaw) {
        const extracted = extractBoardStateFromRaw(JSON.parse(legacyRaw));
        if (extracted) {
          defaultOsZustandsClient.schreibe(
            'user',
            OS_BOARD_STORE_KEY,
            extracted,
            extracted.updatedAt || Date.now()
          );
          schreibeSchlankenBootSpiegel(extracted);
        }
      }
      if (legacyTombRaw) {
        const tombParsed = JSON.parse(legacyTombRaw);
        if (tombParsed && typeof tombParsed === 'object') {
          defaultOsZustandsClient.schreibe('user', OS_TOMBSTONE_STORE_KEY, tombParsed, Date.now());
        }
      }
      window.localStorage.setItem(LEGACY_MIGRATED_FLAG, '1');
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(TOMBSTONE_STORAGE_KEY);
    }
  } catch {
    // Falls localStorage komplett voll war, Altlasten bereinigen und beim naechsten Schreibvorgang migrieren
    defaultOsZustandsClient.bereinigeLocalStorageAltlasten();
  }

  defaultOsZustandsClient.abonniereSchluessel('user', OS_BOARD_STORE_KEY, () => {
    const dok = defaultOsZustandsClient.leseSynchron<NotesTodoBoardState>('user', OS_BOARD_STORE_KEY);
    const extracted = dok?.data ? extractBoardStateFromRaw(dok.data) : null;
    if (extracted) {
      schreibeSchlankenBootSpiegel(extracted);
      window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: extracted.categories }));
    } else {
      window.dispatchEvent(
        new CustomEvent(UPDATE_EVENT, { detail: createDefaultNotesTodoCategories() })
      );
    }
  });
  defaultOsZustandsClient.abonniereSchluessel('user', OS_TOMBSTONE_STORE_KEY, () => {});
}

function schreibeSchlankenBootSpiegel(state: NotesTodoBoardState): void {
  if (typeof window === 'undefined') return;
  try {
    const userId = defaultOsZustandsClient.gibAktiveBenutzerId();
    const text = JSON.stringify(state);
    if (text.length <= 120_000) {
      window.localStorage.setItem(`${BOOT_MIRROR_PREFIX}${userId}`, text);
    }
  } catch {
    // Boot-Spiegel ist rein optional; primaere Wahrheit liegt auf SSD + IndexedDB!
  }
}

function persistiereBoardZustandAufOs(
  state: NotesTodoBoardState,
  sendeRemoteApplyEvent = false
): void {
  ensureOsBoardBridge();
  defaultOsZustandsClient.schreibe(
    'user',
    OS_BOARD_STORE_KEY,
    state,
    state.updatedAt || Date.now()
  );
  if (!sendeRemoteApplyEvent && defaultAndroidCoreVaultClient.istAktiv()) {
    void defaultAndroidCoreVaultClient.schreibeBoard(state);
  }
  schreibeSchlankenBootSpiegel(state);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: state.categories }));
    if (sendeRemoteApplyEvent) {
      window.dispatchEvent(new CustomEvent(REMOTE_APPLY_EVENT, { detail: state }));
    }
  }
}

export function loadNotesTodoBoardState(): NotesTodoBoardState {
  if (typeof window === 'undefined') {
    return { categories: createDefaultNotesTodoCategories(), updatedAt: Date.now() };
  }
  ensureOsBoardBridge();

  const osDok = defaultOsZustandsClient.leseSynchron<NotesTodoBoardState>('user', OS_BOARD_STORE_KEY);
  if (osDok?.data) {
    const extracted = extractBoardStateFromRaw(osDok.data);
    if (extracted) return extracted;
  }

  try {
    const userId = defaultOsZustandsClient.gibAktiveBenutzerId();
    const raw =
      window.localStorage.getItem(`${BOOT_MIRROR_PREFIX}${userId}`) ||
      (window.localStorage.getItem(LEGACY_MIGRATED_FLAG) !== '1'
        ? window.localStorage.getItem(STORAGE_KEY)
        : null);
    if (raw) {
      const extracted = extractBoardStateFromRaw(JSON.parse(raw));
      if (extracted) {
        defaultOsZustandsClient.setzeNurImRamFallsLeer(
          'user',
          OS_BOARD_STORE_KEY,
          extracted,
          extracted.updatedAt || SEED_BASE_TS
        );
        return extracted;
      }
    }
  } catch {
    // Fallback auf sauberen Initialzustand im RAM (ohne SSD vor Hydrierung zu ueberschreiben!)
  }

  return {
    categories: createDefaultNotesTodoCategories(),
    updatedAt: SEED_BASE_TS,
  };
}

export function saveNotesTodoBoardState(state: NotesTodoBoardState): void {
  if (typeof window === 'undefined') return;
  const nextState: NotesTodoBoardState = {
    categories: state.categories,
    updatedAt: Date.now(),
    ...(state.deletedKeys ? { deletedKeys: state.deletedKeys } : {}),
  };
  persistiereBoardZustandAufOs(nextState);
}

export function loadNotesTodoCategories(): NotesTodoCategory[] {
  return loadNotesTodoBoardState().categories;
}

export function loadBoardTombstones(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  ensureOsBoardBridge();
  const osDok = defaultOsZustandsClient.leseSynchron<Record<string, number>>(
    'user',
    OS_TOMBSTONE_STORE_KEY
  );
  if (osDok?.data && typeof osDok.data === 'object') {
    return osDok.data;
  }
  return {};
}

export function saveBoardTombstones(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  ensureOsBoardBridge();
  defaultOsZustandsClient.schreibe('user', OS_TOMBSTONE_STORE_KEY, map, Date.now());
}

export function saveNotesTodoCategories(categories: NotesTodoCategory[]): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const prev = loadNotesTodoBoardState();
    const tombstones: Record<string, number> = { ...loadBoardTombstones(), ...(prev.deletedKeys || {}) };

    const newCatIds = new Set<string>();
    const newCatNames = new Set<string>();
    const newTodoIds = new Set<string>();
    const newTodoTexts = new Set<string>();
    const newNoteIds = new Set<string>();

    for (const c of categories) {
      newCatIds.add(c.id);
      const cNameKey = normBoardText(c.name);
      if (cNameKey) newCatNames.add(cNameKey);
      for (const t of c.todos || []) {
        newTodoIds.add(t.id);
        const tk = normBoardText(t.text);
        if (tk) newTodoTexts.add(tk);
      }
      for (const n of c.notes || []) {
        newNoteIds.add(n.id);
      }
    }

    const prevCatMap = new Map<string, NotesTodoCategory>();
    const prevTodoCatMap = new Map<string, string>();
    const prevTodoMap = new Map<string, TodoItem>();
    const prevNoteCatMap = new Map<string, string>();

    for (const pc of prev.categories || []) {
      prevCatMap.set(pc.id, pc);
      const pcNameKey = normBoardText(pc.name);
      if (!newCatIds.has(pc.id) && (!pcNameKey || !newCatNames.has(pcNameKey))) {
        tombstones[`cat_id:${pc.id}`] = now;
        if (pcNameKey) tombstones[`cat_name:${pcNameKey}`] = now;
      }
      for (const pt of pc.todos || []) {
        prevTodoMap.set(pt.id, pt);
        prevTodoCatMap.set(pt.id, pc.id);
        const tKey = normBoardText(pt.text);
        if (!newTodoIds.has(pt.id) && (!tKey || !newTodoTexts.has(tKey))) {
          tombstones[`todo_id:${pt.id}`] = now;
          if (tKey) tombstones[`todo_txt:${tKey}`] = now;
        }
      }
      for (const pn of pc.notes || []) {
        prevNoteCatMap.set(pn.id, pc.id);
        if (!newNoteIds.has(pn.id)) {
          tombstones[`note_id:${pn.id}`] = now;
        }
      }
    }

    const stampedCategories: NotesTodoCategory[] = categories.map((c) => {
      delete tombstones[`cat_id:${c.id}`];
      const cNameKey = normBoardText(c.name);
      if (cNameKey) delete tombstones[`cat_name:${cNameKey}`];

      const oldC = prevCatMap.get(c.id);
      const oldOrder = oldC ? `${oldC.todos.map((x) => x.id).join(',')}|${oldC.notes.map((x) => x.id).join(',')}` : '';
      const newOrder = `${(c.todos || []).map((x) => x.id).join(',')}|${(c.notes || []).map((x) => x.id).join(',')}`;
      const catMetaChanged =
        !oldC ||
        oldC.name !== c.name ||
        oldC.icon !== c.icon ||
        oldC.aiVisible !== c.aiVisible ||
        oldOrder !== newOrder;

      return {
        ...c,
        updatedAt: catMetaChanged ? now : c.updatedAt || oldC?.updatedAt || SEED_BASE_TS,
        todos: (c.todos || []).map((t) => {
          const oldT = prevTodoMap.get(t.id);
          const oldCatId = prevTodoCatMap.get(t.id);
          const tKey = normBoardText(t.text);
          delete tombstones[`todo_id:${t.id}`];
          if (tKey) delete tombstones[`todo_txt:${tKey}`];
          if (
            !oldT ||
            oldCatId !== c.id ||
            oldT.done !== t.done ||
            oldT.text !== t.text ||
            oldT.description !== t.description ||
            oldT.important !== t.important ||
            oldT.dueAt !== t.dueAt ||
            oldT.sortOrder !== t.sortOrder ||
            oldT.snoozedUntil !== t.snoozedUntil
          ) {
            return { ...t, updatedAt: now };
          }
          return { ...t, updatedAt: t.updatedAt || oldT.updatedAt || t.createdAt || SEED_BASE_TS };
        }),
        notes: (c.notes || []).map((n) => {
          delete tombstones[`note_id:${n.id}`];
          const oldNoteCatId = prevNoteCatMap.get(n.id);
          if (oldNoteCatId && oldNoteCatId !== c.id) {
            return { ...n, updatedAt: now };
          }
          return n;
        }),
      };
    });

    saveBoardTombstones(tombstones);

    const state: NotesTodoBoardState = {
      categories: stampedCategories,
      updatedAt: now,
      deletedKeys: tombstones,
    };
    persistiereBoardZustandAufOs(state);
  } catch {
    // Fehlerisolierung
  }
}

export function exportNotesTodoBoardSnapshot(): NotesTodoBoardState {
  const current = loadNotesTodoBoardState();
  const deletedKeys = { ...loadBoardTombstones(), ...(current.deletedKeys || {}) };
  return {
    updatedAt: current.updatedAt,
    deletedKeys,
    categories: current.categories.map((cat) => ({
      ...cat,
      todos: cat.todos.map((t) => ({ ...t })),
      notes: cat.notes.map((n) => ({ ...n })),
    })),
  };
}

export function serializeNotesTodoBoardForSync(): {
  json: string;
  canonical: string;
  updatedAt: number;
  categoryCount: number;
} {
  const snap = exportNotesTodoBoardSnapshot();
  const deletedKeys = snap.deletedKeys || {};
  const effectiveUpdatedAt = snap.updatedAt || SEED_BASE_TS;
  const canonical = JSON.stringify({
    categories: snap.categories,
    deletedKeys,
  });
  const json = JSON.stringify({
    version: 2,
    categories: snap.categories,
    updatedAt: effectiveUpdatedAt,
    deletedKeys,
  });
  return {
    json,
    canonical,
    updatedAt: effectiveUpdatedAt,
    categoryCount: snap.categories.length,
  };
}

export function mergeOrRestoreNotesTodoBoard(incoming: unknown): boolean {
  if (typeof window === 'undefined') return false;
  let parsedIncoming = incoming;
  if (typeof incoming === 'string') {
    try {
      parsedIncoming = JSON.parse(incoming);
    } catch {
      return false;
    }
  }

  const incomingState = extractBoardStateFromRaw(parsedIncoming);
  if (!incomingState) return false;

  const localState = loadNotesTodoBoardState();
  const incomingIsNewer = incomingState.updatedAt >= localState.updatedAt;

  const localCatById = new Map<string, NotesTodoCategory>();
  for (const cat of localState.categories) {
    localCatById.set(cat.id, cat);
  }

  const mergedCategories: NotesTodoCategory[] = [];
  const seenCatIds = new Set<string>();

  const mergeTwoCategories = (
    localCat: NotesTodoCategory,
    remoteCat: NotesTodoCategory
  ): NotesTodoCategory => {
    const normKey = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

    // Merge Todos by ID ODER gleichem normalisiertem Text (verhindert Duplikate & führt PC/Tablet zusammen)
    const todoMap = new Map<string, TodoItem>();
    const textToId = new Map<string, string>();
    for (const t of localCat.todos) {
      todoMap.set(t.id, { ...t });
      const nk = normKey(t.text);
      if (nk) textToId.set(nk, t.id);
    }
    for (const rt of remoteCat.todos) {
      const nk = normKey(rt.text);
      const matchedId = todoMap.has(rt.id) ? rt.id : (nk ? textToId.get(nk) : undefined);
      const lt = matchedId ? todoMap.get(matchedId) : undefined;
      if (!lt) {
        todoMap.set(rt.id, { ...rt });
        if (nk) textToId.set(nk, rt.id);
      } else {
        const preferRemote = incomingIsNewer || rt.createdAt > lt.createdAt;
        const mergedDescription = preferRemote
          ? rt.description ?? lt.description
          : lt.description ?? rt.description;
        todoMap.set(lt.id, {
          id: lt.id,
          text: preferRemote ? rt.text : lt.text,
          ...(mergedDescription ? { description: mergedDescription } : {}),
          done: preferRemote ? rt.done : lt.done,
          important: preferRemote ? rt.important : lt.important,
          dueAt: preferRemote ? (rt.dueAt ?? lt.dueAt) : (lt.dueAt ?? rt.dueAt),
          notifiedAt: preferRemote ? (rt.notifiedAt ?? lt.notifiedAt) : (lt.notifiedAt ?? rt.notifiedAt),
          snoozedUntil: preferRemote ? (rt.snoozedUntil ?? lt.snoozedUntil) : (lt.snoozedUntil ?? rt.snoozedUntil),
          createdAt: Math.max(lt.createdAt, rt.createdAt),
        });
      }
    }
    const mergedTodos = Array.from(todoMap.values());

    // Merge Notes by ID ODER gleichem normalisiertem Titel
    const noteMap = new Map<string, NoteCard>();
    const titleToId = new Map<string, string>();
    for (const n of localCat.notes) {
      noteMap.set(n.id, { ...n });
      const nk = normKey(n.title || n.content.slice(0, 40));
      if (nk) titleToId.set(nk, n.id);
    }
    for (const rn of remoteCat.notes) {
      const nk = normKey(rn.title || rn.content.slice(0, 40));
      const matchedId = noteMap.has(rn.id) ? rn.id : (nk ? titleToId.get(nk) : undefined);
      const ln = matchedId ? noteMap.get(matchedId) : undefined;
      if (!ln) {
        noteMap.set(rn.id, { ...rn });
        if (nk) titleToId.set(nk, rn.id);
      } else if (rn.updatedAt > ln.updatedAt || (rn.updatedAt === ln.updatedAt && incomingIsNewer)) {
        noteMap.set(ln.id, { ...rn, id: ln.id });
      }
    }
    const mergedNotes = Array.from(noteMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);

    return {
      id: localCat.id,
      name: incomingIsNewer ? remoteCat.name : localCat.name,
      icon: incomingIsNewer ? remoteCat.icon : localCat.icon,
      aiVisible: incomingIsNewer ? remoteCat.aiVisible : localCat.aiVisible,
      todos: mergedTodos,
      notes: mergedNotes,
    };
  };

  const normCatName = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

  // Keep local category order first, merging matching incoming categories by ID OR normalized Name!
  for (const localCat of localState.categories) {
    const matchingRemote = incomingState.categories.find(
      (rc) => !seenCatIds.has(rc.id) && (rc.id === localCat.id || normCatName(rc.name) === normCatName(localCat.name))
    );
    seenCatIds.add(localCat.id);
    if (matchingRemote) {
      seenCatIds.add(matchingRemote.id);
      mergedCategories.push(mergeTwoCategories(localCat, matchingRemote));
    } else {
      mergedCategories.push({
        ...localCat,
        todos: localCat.todos.map((t) => ({ ...t })),
        notes: localCat.notes.map((n) => ({ ...n })),
      });
    }
  }

  // Append any new categories from incoming snapshot
  for (const remoteCat of incomingState.categories) {
    if (!seenCatIds.has(remoteCat.id) && !mergedCategories.some((mc) => normCatName(mc.name) === normCatName(remoteCat.name))) {
      seenCatIds.add(remoteCat.id);
      mergedCategories.push({
        ...remoteCat,
        todos: remoteCat.todos.map((t) => ({ ...t })),
        notes: remoteCat.notes.map((n) => ({ ...n })),
      });
    }
  }

  if (mergedCategories.length === 0) return false;

  const finalState: NotesTodoBoardState = {
    categories: mergedCategories,
    updatedAt: Math.max(Date.now(), localState.updatedAt, incomingState.updatedAt),
  };

  persistiereBoardZustandAufOs(finalState);
  return true;
}

export function subscribeNotesTodoChanges(
  listener: (categories: NotesTodoCategory[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustomUpdate = () => {
    listener(loadNotesTodoCategories());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      listener(loadNotesTodoCategories());
    }
  };
  window.addEventListener(UPDATE_EVENT, onCustomUpdate);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UPDATE_EVENT, onCustomUpdate);
    window.removeEventListener('storage', onStorage);
  };
}

export function getOpenTodoStats(categories?: NotesTodoCategory[]): {
  openTotal: number;
  openImportant: number;
  aiVisibleLists: number;
} {
  const list = categories ?? loadNotesTodoCategories();
  let openTotal = 0;
  let openImportant = 0;
  let aiVisibleLists = 0;

  for (const cat of list) {
    if (cat.aiVisible) aiVisibleLists += 1;
    for (const todo of cat.todos) {
      if (!todo.done) {
        openTotal += 1;
        if (todo.important) openImportant += 1;
      }
    }
  }
  return { openTotal, openImportant, aiVisibleLists };
}

export function buildActiveNotesTodoPromptBlock(
  options?: NotesTodoPromptBuildOptions
): string {
  return baueAktivenNotesTodoPromptBlock(loadNotesTodoCategories(), options);
}

export const buildActiveNotesTodoContext = buildActiveNotesTodoPromptBlock;


export function computeTopTodoSortOrder(todos: TodoItem[], count = 1): number {
  const minOrder = todos.reduce(
    (min, t, idx) => Math.min(min, typeof t.sortOrder === 'number' ? t.sortOrder : idx * 10),
    0
  );
  return minOrder - count * 10;
}

export function computeTopNoteSortOrder(notes: NoteCard[]): number {
  const minOrder = notes.reduce(
    (min, n, idx) => Math.min(min, typeof n.sortOrder === 'number' ? n.sortOrder : idx * 10),
    0
  );
  return minOrder - 10;
}

export function matchesBoardTextSmart(candidate: string, needleRaw: string): boolean {
  const candLow = (candidate || '').toLowerCase().trim();
  const needleLow = (needleRaw || '').toLowerCase().trim();
  if (!candLow || !needleLow) return false;
  if (candLow.includes(needleLow)) return true;
  const candNorm = normBoardText(candLow);
  const needleNorm = normBoardText(needleLow);
  if (!candNorm || !needleNorm) return false;
  return candNorm.includes(needleNorm) || (needleNorm.length >= 12 && needleNorm.includes(candNorm));
}

export function undoAiBoardActionReceipt(receiptId: string): boolean {
  const restored = defaultNotesBoardActionReceiptBus.consumeUndoCategories(receiptId);
  if (!restored) return false;
  saveNotesTodoCategories(restored);
  return true;
}

export function quickAddToNotesTodoBoard(detail: NotesTodoQuickAddDetail): void {
  if (!detail) return;
  let categories = loadNotesTodoCategories();
  if (categories.length === 0) return;

  let targetIdx = detail.categoryId
    ? categories.findIndex((c) => c.id === detail.categoryId || c.name === detail.categoryId)
    : 0;

  // Wenn keine Kategorie gefunden wurde, lege sie neu an (Anforderung 1)
  if (targetIdx === -1 && detail.categoryId && !detail.categoryId.startsWith('cat_')) {
    const newCat: NotesTodoCategory = {
      id: makeId('cat'),
      name: detail.categoryId,
      icon: '📋',
      aiVisible: true,
      todos: [],
      notes: [],
    };
    categories = [...categories, newCat];
    targetIdx = categories.length - 1;
  }

  const idx = targetIdx >= 0 ? targetIdx : 0;
  const target = categories[idx];
  const now = Date.now();

  const cleanTodoTexts = (detail.todos ?? [])
    .map((txt) => (typeof txt === 'string' ? txt.trim() : ''))
    .filter(Boolean);
  const baseTopOrder = computeTopTodoSortOrder(target.todos, Math.max(1, cleanTodoTexts.length));
  const addedTodos: TodoItem[] = cleanTodoTexts.map((text, i) => ({
    id: makeId('todo'),
    text,
    done: false,
    important: false,
    aiCreated: true,
    sortOrder: baseTopOrder + i * 10,
    createdAt: now + i,
    updatedAt: now + i,
  }));

  const hasNote =
    (typeof detail.noteTitle === 'string' && detail.noteTitle.trim().length > 0) ||
    (typeof detail.noteContent === 'string' && detail.noteContent.trim().length > 0);

  const addedNote: NoteCard | null = hasNote
    ? {
        id: makeId('note'),
        title: (detail.noteTitle || '').trim() || 'Notiz aus Chat',
        content: (detail.noteContent || '').trim(),
        pinned: false,
        aiCreated: true,
        sortOrder: computeTopNoteSortOrder(target.notes),
        color: detail.noteColor ?? 'default',
        updatedAt: now,
      }
    : null;

  if (addedTodos.length === 0 && !addedNote) return;

  const updatedCategory: NotesTodoCategory = {
    ...target,
    todos: [...addedTodos, ...target.todos],
    notes: addedNote ? [addedNote, ...target.notes] : target.notes,
  };

  const next = categories.map((c, i) => (i === idx ? updatedCategory : c));
  saveNotesTodoCategories(next);
}

let quickAddListenerInstalled = false;

export function addNoteCard(
  categoryId: string,
  title: string,
  content: string,
  color: NoteCardColor = 'default'
): NoteCard | null {
  const categories = loadNotesTodoCategories();
  const idx = categories.findIndex((c) => c.id === categoryId);
  if (idx < 0) return null;
  const created: NoteCard = {
    id: makeId('note'),
    title: title.trim() || 'Neue Notiz',
    content,
    pinned: false,
    color,
    updatedAt: Date.now(),
  };
  const next = categories.map((c, i) =>
    i === idx ? { ...c, notes: [created, ...c.notes] } : c
  );
  saveNotesTodoCategories(next);
  return created;
}

export function updateNoteCard(
  categoryId: string,
  noteId: string,
  patch: Partial<Pick<NoteCard, 'title' | 'content' | 'pinned' | 'color'>>
): NoteCard | null {
  const categories = loadNotesTodoCategories();
  const idx = categories.findIndex((c) => c.id === categoryId);
  if (idx < 0) return null;
  let updatedCard: NoteCard | null = null;
  const next = categories.map((c, i) => {
    if (i !== idx) return c;
    return {
      ...c,
      notes: c.notes.map((n) => {
        if (n.id !== noteId) return n;
        updatedCard = {
          ...n,
          ...patch,
          title: patch.title !== undefined ? patch.title.trim() || 'Notiz' : n.title,
          color: patch.color !== undefined ? patch.color : n.color ?? 'default',
          updatedAt: Date.now(),
        };
        return updatedCard;
      }),
    };
  });
  if (updatedCard) {
    saveNotesTodoCategories(next);
  }
  return updatedCard;
}

export function ensureNotesTodoQuickAddListener(): void {
  if (typeof window === 'undefined' || quickAddListenerInstalled) return;
  quickAddListenerInstalled = true;
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<NotesTodoQuickAddDetail>).detail;
    if (detail) {
      quickAddToNotesTodoBoard(detail);
    }
  };
  for (const evtName of QUICK_ADD_EVENTS) {
    window.addEventListener(evtName, handler);
  }
}

ensureNotesTodoQuickAddListener();

export function applyAiBoardActionsFromResponse(rawText: string): {
  cleanedText: string;
  appliedCount: number;
  receipt?: BoardActionReceiptPayload;
  receiptTag?: string;
} {
  if (!rawText || !rawText.includes('<board_action>')) {
    return { cleanedText: rawText, appliedCount: 0 };
  }
  const regex = /^\s*<board_action>\s*(\{[^\n]*?\})\s*<\/board_action>\s*$/gim;
  const categoriesBefore = loadNotesTodoCategories();
  const categories: NotesTodoCategory[] = JSON.parse(JSON.stringify(categoriesBefore));
  let appliedCount = 0;
  const summaries: string[] = [];
  const touchedCatNames: string[] = [];
  const trashedTodos: Array<{ todo: TodoItem; cat: NotesTodoCategory }> = [];
  const trashedNotes: Array<{ note: NoteCard; cat: NotesTodoCategory }> = [];

  const cleanedText = rawText.replace(regex, (_full, jsonStr) => {
    try {
      const action = JSON.parse(String(jsonStr).trim()) as {
        type?: 'update_todo' | 'add_todo' | 'add_note' | 'delete_todo' | 'move_todo' | 'delete_note';
        categoryId?: string;
        categoryName?: string;
        fromCategoryName?: string;
        toCategoryName?: string;
        matchText?: string;
        matchTitle?: string;
        text?: string;
        description?: string;
        done?: boolean;
        important?: boolean;
        dueAt?: string | number | null;
        title?: string;
        content?: string;
        color?: NoteCardColor;
      };

      const matchesLockedCategory = (nameOrId?: string): boolean => {
        if (!nameOrId) return false;
        const q = nameOrId.toLowerCase().trim();
        const qNorm = normBoardText(q);
        return categories.some(
          (c) =>
            !c.aiVisible &&
            (c.id === nameOrId ||
              c.name.toLowerCase().trim() === q ||
              (Boolean(qNorm) && normBoardText(c.name) === qNorm))
        );
      };

      const findCategorySmart = (nameOrId?: string): NotesTodoCategory | undefined => {
        if (!nameOrId) return undefined;
        const q = nameOrId.toLowerCase().trim();
        const qNorm = normBoardText(q);
        const exact = categories.find(
          (c) =>
            c.aiVisible &&
            (c.id === nameOrId ||
              c.name.toLowerCase().trim() === q ||
              (Boolean(qNorm) && normBoardText(c.name) === qNorm))
        );
        if (exact) return exact;
        if (q.includes('idee') || q.includes('fund')) {
          const ideasCat = categories.find(
            (c) => c.aiVisible && (c.name.toLowerCase().includes('idee') || c.name.toLowerCase().includes('fund'))
          );
          if (ideasCat) return ideasCat;
        }
        if (q.includes('master')) {
          const masterCat = categories.find((c) => c.aiVisible && c.name.toLowerCase().includes('master'));
          if (masterCat) return masterCat;
        }
        return categories.find(
          (c) =>
            c.aiVisible &&
            (c.name.toLowerCase().includes(q) ||
              q.includes(c.name.toLowerCase()) ||
              (qNorm.length >= 5 && normBoardText(c.name).includes(qNorm)))
        );
      };

      const ensureOrCreateTargetCategory = (requestedName?: string, allowCreate = false): NotesTodoCategory | undefined => {
        if (requestedName && matchesLockedCategory(requestedName)) {
          // 🔒 Gesperrte Liste NIEMALS klonen oder beschreiben!
          return undefined;
        }
        const found = findCategorySmart(requestedName);
        if (found) return found;
        const cleanReq = (requestedName || '').trim();
        if (allowCreate && cleanReq && !cleanReq.startsWith('cat_') && cleanReq.length >= 2) {
          const created: NotesTodoCategory = {
            id: makeId('cat'),
            name: cleanReq.slice(0, 64),
            icon: '📋',
            aiVisible: true,
            todos: [],
            notes: [],
            updatedAt: Date.now(),
          };
          categories.push(created);
          summaries.push(`Neue Liste „${created.name}“ angelegt`);
          return created;
        }
        return undefined;
      };

      if (action.type === 'move_todo' && action.matchText) {
        const needle = action.matchText;
        const fromCat =
          findCategorySmart(action.fromCategoryName || action.categoryName) ||
          categories.find((c) => c.aiVisible && c.todos.some((t) => matchesBoardTextSmart(t.text, needle)));
        const toCat = ensureOrCreateTargetCategory(action.toCategoryName, true);
        if (fromCat && toCat && fromCat.id !== toCat.id) {
          const idx = fromCat.todos.findIndex((t) => matchesBoardTextSmart(t.text, needle));
          if (idx >= 0) {
            const now = Date.now();
            const [moved] = fromCat.todos.splice(idx, 1);
            fromCat.updatedAt = now;
            if (!toCat.todos.some((t) => normBoardText(t.text) === normBoardText(moved.text))) {
              toCat.todos.unshift({
                ...moved,
                sortOrder: computeTopTodoSortOrder(toCat.todos),
                updatedAt: now,
              });
              toCat.updatedAt = now;
            }
            appliedCount++;
            touchedCatNames.push(toCat.name);
            summaries.push(`Verschoben nach „${toCat.name}“: ${moved.text.slice(0, 48)}`);
          }
        }
        return '';
      }

      const explicitCatRef = action.categoryId || action.categoryName;
      if (explicitCatRef && matchesLockedCategory(explicitCatRef)) {
        return '';
      }

      const allowCreateList = action.type === 'add_todo' || action.type === 'add_note';
      const targetCat =
        ensureOrCreateTargetCategory(explicitCatRef, allowCreateList) ||
        (action.matchText
          ? categories.find((c) => c.aiVisible && c.todos.some((t) => matchesBoardTextSmart(t.text, action.matchText!)))
          : undefined) ||
        (action.matchTitle
          ? categories.find((c) => c.aiVisible && c.notes.some((n) => matchesBoardTextSmart(n.title, action.matchTitle!)))
          : undefined) ||
        categories.find((c) => c.aiVisible);

      if (!targetCat) return '';

      if (action.type === 'delete_todo' && action.matchText) {
        const needle = action.matchText;
        const removed = targetCat.todos.filter((t) => matchesBoardTextSmart(t.text, needle));
        if (removed.length > 0) {
          for (const r of removed) trashedTodos.push({ todo: r, cat: targetCat });
          targetCat.todos = targetCat.todos.filter((t) => !matchesBoardTextSmart(t.text, needle));
          targetCat.updatedAt = Date.now();
          appliedCount += removed.length;
          touchedCatNames.push(targetCat.name);
          summaries.push(`In Papierkorb verschoben (${targetCat.name}): ${removed[0].text.slice(0, 44)}`);
        }
        return '';
      }

      if (action.type === 'delete_note' && (action.matchTitle || action.matchText)) {
        const needle = action.matchTitle || action.matchText || '';
        const removed = targetCat.notes.filter((n) => matchesBoardTextSmart(n.title, needle));
        if (removed.length > 0) {
          for (const r of removed) trashedNotes.push({ note: r, cat: targetCat });
          targetCat.notes = targetCat.notes.filter((n) => !matchesBoardTextSmart(n.title, needle));
          targetCat.updatedAt = Date.now();
          appliedCount += removed.length;
          touchedCatNames.push(targetCat.name);
          summaries.push(`Notiz in Papierkorb (${targetCat.name}): ${removed[0].title.slice(0, 44)}`);
        }
        return '';
      }

      if (action.type === 'update_todo' && action.matchText) {
        const todo = targetCat.todos.find((t) => matchesBoardTextSmart(t.text, action.matchText!));
        if (todo) {
          const now = Date.now();
          if (typeof action.text === 'string' && action.text.trim()) {
            todo.text = action.text.trim();
          }
          if (typeof action.description === 'string') {
            todo.description = action.description.trim() || undefined;
          }
          if (typeof action.done === 'boolean') {
            todo.done = action.done;
          }
          if (typeof action.important === 'boolean') {
            todo.important = action.important;
          }
          if (action.dueAt !== undefined) {
            if (action.dueAt === null || action.dueAt === '') {
              delete todo.dueAt;
              delete todo.notifiedAt;
              delete todo.snoozedUntil;
            } else {
              const parsedTs = typeof action.dueAt === 'number' ? action.dueAt : Date.parse(String(action.dueAt));
              if (Number.isFinite(parsedTs)) {
                todo.dueAt = parsedTs;
                delete todo.notifiedAt;
                delete todo.snoozedUntil;
              }
            }
          }
          todo.updatedAt = now;
          targetCat.updatedAt = now;
          appliedCount++;
          touchedCatNames.push(targetCat.name);
          summaries.push(
            `${action.done === true ? 'Erledigt' : 'Aktualisiert'} (${targetCat.name}): ${todo.text.slice(0, 48)}`
          );
        }
      } else if (action.type === 'add_todo' && action.text) {
        const now = Date.now();
        const cleanText = action.text.trim();
        const existingTodo = targetCat.todos.find((t) => normBoardText(t.text) === normBoardText(cleanText));
        if (existingTodo) {
          if (action.description?.trim()) existingTodo.description = action.description.trim();
          if (typeof action.important === 'boolean') existingTodo.important = action.important;
          existingTodo.updatedAt = now;
          targetCat.updatedAt = now;
          appliedCount++;
          touchedCatNames.push(targetCat.name);
          summaries.push(`Ergänzt (${targetCat.name}): ${existingTodo.text.slice(0, 48)}`);
          return '';
        }
        targetCat.todos.unshift({
          id: 'todo_' + now + '_' + Math.random().toString(36).slice(2, 7),
          text: cleanText,
          description: action.description?.trim() || undefined,
          done: false,
          important: Boolean(action.important),
          aiCreated: true,
          sortOrder: computeTopTodoSortOrder(targetCat.todos),
          ...(action.dueAt &&
          Number.isFinite(typeof action.dueAt === 'number' ? action.dueAt : Date.parse(String(action.dueAt)))
            ? { dueAt: typeof action.dueAt === 'number' ? action.dueAt : Date.parse(String(action.dueAt)) }
            : {}),
          createdAt: now,
          updatedAt: now,
        });
        targetCat.updatedAt = now;
        appliedCount++;
        touchedCatNames.push(targetCat.name);
        summaries.push(`Neu in „${targetCat.name}“: ${cleanText.slice(0, 48)}`);
      } else if (action.type === 'add_note' && (action.title || action.content)) {
        const now = Date.now();
        const cleanTitle = (action.title || 'Notiz').trim();
        const existingNote = targetCat.notes.find((n) => normBoardText(n.title) === normBoardText(cleanTitle));
        if (existingNote) {
          if (action.content?.trim()) existingNote.content = action.content.trim();
          existingNote.updatedAt = now;
          targetCat.updatedAt = now;
          appliedCount++;
          touchedCatNames.push(targetCat.name);
          summaries.push(`Notiz aktualisiert (${targetCat.name}): ${cleanTitle.slice(0, 48)}`);
          return '';
        }
        targetCat.notes.unshift({
          id: 'note_' + now + '_' + Math.random().toString(36).slice(2, 7),
          title: cleanTitle,
          content: (action.content || '').trim(),
          pinned: false,
          aiCreated: true,
          sortOrder: computeTopNoteSortOrder(targetCat.notes),
          color: action.color || 'default',
          updatedAt: now,
        });
        targetCat.updatedAt = now;
        appliedCount++;
        touchedCatNames.push(targetCat.name);
        summaries.push(`Neue Notiz in „${targetCat.name}“: ${cleanTitle.slice(0, 48)}`);
      }
    } catch (err) {
      console.warn('Failed to parse <board_action>:', err);
    }
    return '';
  }).trim();

  if (appliedCount > 0) {
    saveNotesTodoCategories(categories);
    if (trashedTodos.length > 0 || trashedNotes.length > 0) {
      void import('../core/os/trash/OsUniversalTrashClient').then(({ defaultOsUniversalTrashClient }) => {
        for (const item of trashedTodos) {
          void defaultOsUniversalTrashClient.legeTodoInPapierkorb(item.todo, item.cat);
        }
        for (const item of trashedNotes) {
          void defaultOsUniversalTrashClient.legePinwandNotizInPapierkorb(item.note, item.cat);
        }
      });
    }
    const receipt = defaultNotesBoardActionReceiptBus.registerSnapshot(
      categoriesBefore,
      appliedCount,
      summaries,
      touchedCatNames
    );
    const receiptTag = NotesBoardActionReceiptBus.serializeReceiptTag(receipt);
    return { cleanedText, appliedCount, receipt, receiptTag };
  }
  return { cleanedText, appliedCount: 0 };
}


export function formatTodoDueBadge(dueAt?: number, snoozedUntil?: number): {
  label: string;
  isOverdue: boolean;
  isToday: boolean;
  effectiveTs: number;
} | null {
  const effectiveTs = snoozedUntil && snoozedUntil > (dueAt || 0) ? snoozedUntil : dueAt;
  if (!effectiveTs || !Number.isFinite(effectiveTs)) return null;
  const now = Date.now();
  const d = new Date(effectiveTs);
  const nowDate = new Date(now);
  const isToday =
    d.getFullYear() === nowDate.getFullYear() &&
    d.getMonth() === nowDate.getMonth() &&
    d.getDate() === nowDate.getDate();

  const tomorrowDate = new Date(nowDate);
  tomorrowDate.setDate(nowDate.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrowDate.getFullYear() &&
    d.getMonth() === tomorrowDate.getMonth() &&
    d.getDate() === tomorrowDate.getDate();

  const timeStr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  let dayStr = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  if (isToday) dayStr = 'Heute';
  else if (isTomorrow) dayStr = 'Morgen';

  const isOverdue = effectiveTs <= now;
  return {
    label: `${dayStr} · ${timeStr}`,
    isOverdue,
    isToday,
    effectiveTs,
  };
}

export function playGentleReminderChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // Sanfter C-Dur-Harfen-Akkord (C5 - E5 - G5 - C6)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.14 + 1.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 1.15);
    });
  } catch {
    // AudioContext evtl. noch nicht entsperrt
  }
}

export function exportTodoToAndroidCalendar(todo: TodoItem, categoryName = 'Romanas Notizen & To-Dos'): void {
  const startTs = todo.snoozedUntil && todo.snoozedUntil > (todo.dueAt || 0) ? todo.snoozedUntil : (todo.dueAt || Date.now() + 3600_000);
  const endTs = startTs + 30 * 60_000;
  const toIcsDate = (ts: number) => new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const summary = todo.text.replace(/[\r\n]+/g, ' ').trim();
  const desc = (todo.description || `Erinnerung aus Matrixel (${categoryName})`).replace(/[\r\n]+/g, ' ').trim();

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Matrixel//Romanas Planer//DE',
    'BEGIN:VEVENT',
    `UID:${todo.id}@matrixel.local`,
    `DTSTAMP:${toIcsDate(Date.now())}`,
    `DTSTART:${toIcsDate(startTs)}`,
    `DTEND:${toIcsDate(endTs)}`,
    `SUMMARY:🌸 ${summary}`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Erinnerung: ${summary}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Jetzt fällig: ${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `erinnerung-${todo.id.slice(0, 8)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const NOTES_TODO_CLOUD_SYNC_ID = 'matrixel_notes_todo_board_v2';
export const LEGACY_NOTES_TODO_CLOUD_SYNC_ID = '__matrixel_notes_todo_board_v1__';
const REMOTE_APPLY_EVENT = 'matrixel:notes-todo-remote-applied';
const SYNC_STATUS_EVENT = 'matrixel:notes-todo-sync-status';
const SYNC_NOW_EVENT = 'matrixel:notes-todo-sync-now';
const ROMANA_TABLET_SYNC_SEED_KEY = 'matrixel_romana_tablet_seed_2026_12_12_v3';

let isApplyingRemoteSync = false;

let currentSyncStatus: NotesTodoSyncStatus = {
  mode: 'local',
  providerLabel: 'Lokal',
  state: 'idle',
};

export function getNotesTodoSyncStatus(): NotesTodoSyncStatus {
  return currentSyncStatus;
}

export function setNotesTodoSyncStatus(patch: Partial<NotesTodoSyncStatus>): void {
  currentSyncStatus = { ...currentSyncStatus, ...patch };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_STATUS_EVENT, { detail: currentSyncStatus }));
  }
}

export function subscribeNotesTodoSyncStatus(
  listener: (status: NotesTodoSyncStatus) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(currentSyncStatus);
  window.addEventListener(SYNC_STATUS_EVENT, handler);
  return () => window.removeEventListener(SYNC_STATUS_EVENT, handler);
}

export function requestImmediateNotesTodoSync(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT));
  }
}

export function isNotesTodoRemoteSyncInProgress(): boolean {
  return isApplyingRemoteSync;
}

const normBoardText = (s: string) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

export function ensureRomanaTabletItemsMerged(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(ROMANA_TABLET_SYNC_SEED_KEY) === 'done') {
      return false;
    }
    window.localStorage.setItem(ROMANA_TABLET_SYNC_SEED_KEY, 'done');
    return false;
  } catch {
    return false;
  }
}

/**
 * Verlustfreier 2-Wege-Smart-Merge zwischen Remote-Board (Supabase / Firebase / P2P)
 * und lokalem Board:
 * - Respektiert Aufgaben-, Notiz- und Listen-Tombstones (gelöschte Elemente kehren nicht zurück).
 * - Erkennt zwischen Listen verschobene Aufgaben/Notizen anhand des neuesten updatedAt-Stempels.
 * - Bewahrt das exakte updatedAt jedes Elements.
 */
export function applyCloudNotesTodoBoardSnapshot(incoming: unknown): boolean {
  if (typeof window === 'undefined' || !incoming) return false;
  let parsedIncoming = incoming;
  if (typeof incoming === 'string') {
    const trimmed = incoming.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
    try {
      parsedIncoming = JSON.parse(trimmed);
    } catch {
      return false;
    }
  }

  const incomingState = extractBoardStateFromRaw(parsedIncoming);
  if (!incomingState || incomingState.categories.length === 0) return false;

  const incomingDeleted: Record<string, number> = incomingState.deletedKeys || {};
  const localState = loadNotesTodoBoardState();
  const localDeleted: Record<string, number> = {
    ...loadBoardTombstones(),
    ...(localState.deletedKeys || {}),
  };

  const mergedTombstones: Record<string, number> = { ...localDeleted };
  for (const [k, ts] of Object.entries(incomingDeleted)) {
    if (typeof ts === 'number' && (!mergedTombstones[k] || ts > mergedTombstones[k])) {
      mergedTombstones[k] = ts;
    }
  }

  const incomingIsNewer = incomingState.updatedAt >= localState.updatedAt;

  const isCatDeleted = (cat: NotesTodoCategory): boolean => {
    const catTs = cat.updatedAt || SEED_BASE_TS;
    const delById = mergedTombstones[`cat_id:${cat.id}`] || 0;
    const cName = normBoardText(cat.name);
    const delByName = cName ? mergedTombstones[`cat_name:${cName}`] || 0 : 0;
    const delTs = Math.max(delById, delByName);
    return delTs > 0 && delTs >= catTs;
  };

  const isTodoDeleted = (t: TodoItem): boolean => {
    const itemTs = t.updatedAt || t.createdAt || 0;
    const delById = mergedTombstones[`todo_id:${t.id}`] || 0;
    const tKey = normBoardText(t.text);
    const delByTxt = tKey ? mergedTombstones[`todo_txt:${tKey}`] || 0 : 0;
    const delTs = Math.max(delById, delByTxt);
    return delTs > 0 && delTs >= itemTs;
  };

  const isNoteDeleted = (n: NoteCard): boolean => {
    const itemTs = n.updatedAt || 0;
    const delById = mergedTombstones[`note_id:${n.id}`] || 0;
    return delById > 0 && delTsCheck(delById, itemTs);
  };

  function delTsCheck(delTs: number, itemTs: number): boolean {
    return delTs > 0 && delTs >= itemTs;
  }

  // Kanonische Kategorie-Zuordnung für Listen-Umzüge:
  // Wenn ein Todo / eine Notiz in eine andere Liste verschoben wurde, gewinnt die Liste,
  // in der das Element den neuesten Zeitstempel besitzt.
  const resolveCanonicalCatKey = (cat: NotesTodoCategory): string => {
    const matchLocal = localState.categories.find(
      (c) => c.id === cat.id || normBoardText(c.name) === normBoardText(cat.name)
    );
    return matchLocal ? matchLocal.id : cat.id;
  };

  const winningCatForTodoId = new Map<string, { catKey: string; ts: number }>();
  const winningCatForNoteId = new Map<string, { catKey: string; ts: number }>();

  const registerCategoryItems = (cats: NotesTodoCategory[], preferTie: boolean) => {
    for (const c of cats) {
      if (isCatDeleted(c)) continue;
      const catKey = resolveCanonicalCatKey(c);
      for (const t of c.todos || []) {
        if (isTodoDeleted(t)) continue;
        const ts = t.updatedAt || t.createdAt || 0;
        const prev = winningCatForTodoId.get(t.id);
        if (!prev || ts > prev.ts || (ts === prev.ts && preferTie)) {
          winningCatForTodoId.set(t.id, { catKey, ts });
        }
      }
      for (const n of c.notes || []) {
        if (isNoteDeleted(n)) continue;
        const ts = n.updatedAt || 0;
        const prev = winningCatForNoteId.get(n.id);
        if (!prev || ts > prev.ts || (ts === prev.ts && preferTie)) {
          winningCatForNoteId.set(n.id, { catKey, ts });
        }
      }
    }
  };

  registerCategoryItems(localState.categories, !incomingIsNewer);
  registerCategoryItems(incomingState.categories, incomingIsNewer);

  const pickNewerTodo = (a: TodoItem, b: TodoItem): TodoItem => {
    const tsA = a.updatedAt || a.createdAt || 0;
    const tsB = b.updatedAt || b.createdAt || 0;
    if (tsA !== tsB) return tsA > tsB ? a : b;
    return incomingIsNewer ? a : b;
  };

  const mergedCategories: NotesTodoCategory[] = [];
  const handledLocalIds = new Set<string>();

  // Reihenfolge der Reiter vom neueren Board bevorzugen
  const orderedSourceCats = incomingIsNewer ? incomingState.categories : localState.categories;
  const otherSourceCats = incomingIsNewer ? localState.categories : incomingState.categories;

  for (const srcCat of orderedSourceCats) {
    if (isCatDeleted(srcCat)) continue;
    const partnerCat = otherSourceCats.find(
      (c) => c.id === srcCat.id || normBoardText(c.name) === normBoardText(srcCat.name)
    );
    if (partnerCat && isCatDeleted(partnerCat)) continue;

    const canonicalId = resolveCanonicalCatKey(srcCat);
    handledLocalIds.add(canonicalId);
    if (partnerCat) handledLocalIds.add(partnerCat.id);

    const srcTs = srcCat.updatedAt || SEED_BASE_TS;
    const partTs = partnerCat?.updatedAt || 0;
    const primaryCat = !partnerCat || srcTs >= partTs ? srcCat : partnerCat;
    const secondaryCat = primaryCat === srcCat ? partnerCat : srcCat;

    const todoById = new Map<string, TodoItem>();
    const todoByText = new Map<string, TodoItem>();
    const candidateTodos = [
      ...(primaryCat.todos || []),
      ...(secondaryCat ? secondaryCat.todos || [] : []),
    ];

    for (const t of candidateTodos) {
      if (isTodoDeleted(t)) continue;
      const winCat = winningCatForTodoId.get(t.id);
      if (winCat && winCat.catKey !== canonicalId) continue;

      const tKey = normBoardText(t.text);
      const existingById = todoById.get(t.id);
      const existingByTxt = tKey ? todoByText.get(tKey) : undefined;
      const existing = existingById || existingByTxt;
      if (!existing) {
        todoById.set(t.id, t);
        if (tKey) todoByText.set(tKey, t);
      } else {
        const winner = pickNewerTodo(existing, t);
        const mergedItem = { ...winner, id: existing.id };
        todoById.set(existing.id, mergedItem);
        if (tKey) todoByText.set(tKey, mergedItem);
      }
    }

    const noteById = new Map<string, NoteCard>();
    const noteByTitle = new Map<string, NoteCard>();
    const candidateNotes = [
      ...(primaryCat.notes || []),
      ...(secondaryCat ? secondaryCat.notes || [] : []),
    ];

    for (const n of candidateNotes) {
      if (isNoteDeleted(n)) continue;
      const winCat = winningCatForNoteId.get(n.id);
      if (winCat && winCat.catKey !== canonicalId) continue;

      const nKey = normBoardText(n.title);
      const existing = noteById.get(n.id) || (nKey ? noteByTitle.get(nKey) : undefined);
      if (!existing) {
        noteById.set(n.id, n);
        if (nKey) noteByTitle.set(nKey, n);
      } else {
        const winner = (n.updatedAt || 0) >= (existing.updatedAt || 0) ? n : existing;
        const mergedNote = { ...winner, id: existing.id };
        noteById.set(existing.id, mergedNote);
        if (nKey) noteByTitle.set(nKey, mergedNote);
      }
    }

    mergedCategories.push({
      ...primaryCat,
      id: canonicalId,
      aiVisible:
        secondaryCat && (primaryCat.updatedAt || 0) === (secondaryCat.updatedAt || 0)
          ? Boolean(primaryCat.aiVisible || secondaryCat.aiVisible)
          : primaryCat.aiVisible,
      updatedAt: Math.max(srcTs, partTs),
      todos: Array.from(todoById.values()),
      notes: Array.from(noteById.values()),
    });
  }

  for (const remCat of otherSourceCats) {
    const canonicalId = resolveCanonicalCatKey(remCat);
    if (handledLocalIds.has(remCat.id) || handledLocalIds.has(canonicalId)) continue;
    if (isCatDeleted(remCat)) continue;
    handledLocalIds.add(canonicalId);
    mergedCategories.push({
      ...remCat,
      id: canonicalId,
      todos: (remCat.todos || []).filter((t) => {
        if (isTodoDeleted(t)) return false;
        const winCat = winningCatForTodoId.get(t.id);
        return !winCat || winCat.catKey === canonicalId;
      }),
      notes: (remCat.notes || []).filter((n) => {
        if (isNoteDeleted(n)) return false;
        const winCat = winningCatForNoteId.get(n.id);
        return !winCat || winCat.catKey === canonicalId;
      }),
    });
  }

  if (mergedCategories.length === 0) return false;

  const localComparable = JSON.stringify({ c: localState.categories, d: localDeleted });
  const mergedComparable = JSON.stringify({ c: mergedCategories, d: mergedTombstones });
  if (mergedComparable === localComparable) {
    return false;
  }

  isApplyingRemoteSync = true;
  try {
    saveBoardTombstones(mergedTombstones);
    const finalState: NotesTodoBoardState = {
      categories: mergedCategories,
      updatedAt: Math.max(incomingState.updatedAt, localState.updatedAt, Date.now()),
      deletedKeys: mergedTombstones,
    };
    persistiereBoardZustandAufOs(finalState, true);
    return true;
  } catch {
    return false;
  } finally {
    isApplyingRemoteSync = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('matrixel:notes-todo-incoming-remote', ((e: CustomEvent) => {
    if (e.detail) {
      const changed = applyCloudNotesTodoBoardSnapshot(e.detail);
      setNotesTodoSyncStatus({
        state: 'synced',
        lastSyncedAt: Date.now(),
        errorMessage: undefined,
      });
      if (changed) {
        // Falls eigene Punkte dazugemerged wurden, verbundenen Peers bereitstellen
        window.dispatchEvent(new CustomEvent('matrixel:notes-todo-p2p-reconcile'));
      }
    }
  }) as EventListener);
}
