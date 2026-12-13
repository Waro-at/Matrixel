export interface TodoItem {
  id: string;
  text: string;
  description?: string;
  done: boolean;
  important?: boolean;
  dueAt?: number;
  notifiedAt?: number;
  snoozedUntil?: number;
  createdAt: number;
  updatedAt?: number;
}

export type NoteCardColor = 'default' | 'rose' | 'sage' | 'lavender' | 'amber' | 'sky';

export interface NoteCard {
  id: string;
  title: string;
  content: string;
  pinned?: boolean;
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

export function createDefaultNotesTodoCategories(): NotesTodoCategory[] {
  const now = Date.now();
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
          return {
            id: typeof item.id === 'string' && item.id ? item.id : makeId('todo'),
            text,
            ...(description ? { description } : {}),
            done: Boolean(item.done),
            important: Boolean(item.important),
            ...(typeof item.dueAt === 'number' && Number.isFinite(item.dueAt) ? { dueAt: item.dueAt } : {}),
            ...(typeof item.notifiedAt === 'number' && Number.isFinite(item.notifiedAt) ? { notifiedAt: item.notifiedAt } : {}),
            ...(typeof item.snoozedUntil === 'number' && Number.isFinite(item.snoozedUntil) ? { snoozedUntil: item.snoozedUntil } : {}),
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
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
            color,
            updatedAt: typeof card.updatedAt === 'number' ? card.updatedAt : Date.now(),
          };
        })
        .filter((x): x is NoteCard => x !== null)
    : [];

  return { id, name, icon, aiVisible, todos, notes };
}

function extractBoardStateFromRaw(parsed: unknown): NotesTodoBoardState | null {
  if (!parsed) return null;
  let rawCategories: unknown[] | null = null;
  let updatedAt = 0;

  if (Array.isArray(parsed)) {
    rawCategories = parsed;
    updatedAt = 0;
  } else if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.categories)) {
      rawCategories = obj.categories;
      updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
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
      for (const t of cat.todos) {
        if (t.createdAt > maxTs) maxTs = t.createdAt;
      }
      for (const n of cat.notes) {
        if (n.updatedAt > maxTs) maxTs = n.updatedAt;
      }
    }
    updatedAt = maxTs || Date.now();
  }

  return { categories: cleaned, updatedAt };
}

export function loadNotesTodoBoardState(): NotesTodoBoardState {
  if (typeof window === 'undefined') {
    return { categories: createDefaultNotesTodoCategories(), updatedAt: Date.now() };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial: NotesTodoBoardState = {
        categories: createDefaultNotesTodoCategories(),
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    const extracted = extractBoardStateFromRaw(parsed);
    if (!extracted) {
      const initial: NotesTodoBoardState = {
        categories: createDefaultNotesTodoCategories(),
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return extracted;
  } catch {
    return { categories: createDefaultNotesTodoCategories(), updatedAt: Date.now() };
  }
}

export function saveNotesTodoBoardState(state: NotesTodoBoardState): void {
  if (typeof window === 'undefined') return;
  const nextState: NotesTodoBoardState = {
    categories: state.categories,
    updatedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: nextState.categories }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNotesTodoCategories(): NotesTodoCategory[] {
  return loadNotesTodoBoardState().categories;
}

const TOMBSTONE_STORAGE_KEY = 'matrixel_notes_todo_tombstones_v1';

function loadBoardTombstones(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TOMBSTONE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveBoardTombstones(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function saveNotesTodoCategories(categories: NotesTodoCategory[]): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const prev = loadNotesTodoBoardState();
    const tombstones: Record<string, number> = { ...loadBoardTombstones(), ...(prev.deletedKeys || {}) };

    const newTodoIds = new Set<string>();
    const newTodoTexts = new Set<string>();
    const newNoteIds = new Set<string>();
    for (const c of categories) {
      for (const t of c.todos || []) {
        newTodoIds.add(t.id);
        newTodoTexts.add(normBoardText(t.text));
      }
      for (const n of c.notes || []) {
        newNoteIds.add(n.id);
      }
    }
    const prevTodoMap = new Map<string, TodoItem>();
    for (const pc of prev.categories || []) {
      for (const pt of pc.todos || []) {
        prevTodoMap.set(pt.id, pt);
        const tKey = normBoardText(pt.text);
        if (!newTodoIds.has(pt.id) && !newTodoTexts.has(tKey)) {
          tombstones[`todo_id:${pt.id}`] = now;
          if (tKey) tombstones[`todo_txt:${tKey}`] = now;
        }
      }
      for (const pn of pc.notes || []) {
        if (!newNoteIds.has(pn.id)) {
          tombstones[`note_id:${pn.id}`] = now;
        }
      }
    }

    const stampedCategories: NotesTodoCategory[] = categories.map((c) => ({
      ...c,
      todos: (c.todos || []).map((t) => {
        const oldT = prevTodoMap.get(t.id);
        const tKey = normBoardText(t.text);
        delete tombstones[`todo_id:${t.id}`];
        if (tKey) delete tombstones[`todo_txt:${tKey}`];
        if (
          !oldT ||
          oldT.done !== t.done ||
          oldT.text !== t.text ||
          oldT.description !== t.description ||
          oldT.important !== t.important ||
          oldT.dueAt !== t.dueAt
        ) {
          return { ...t, updatedAt: now };
        }
        return { ...t, updatedAt: t.updatedAt || oldT.updatedAt || t.createdAt || now };
      }),
      notes: (c.notes || []).map((n) => {
        delete tombstones[`note_id:${n.id}`];
        return n;
      }),
    }));

    saveBoardTombstones(tombstones);

    const state: NotesTodoBoardState = {
      categories: stampedCategories,
      updatedAt: now,
      deletedKeys: tombstones,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: stampedCategories }));
  } catch {
    // ignore storage quota errors
  }
}

export function exportNotesTodoBoardSnapshot(): NotesTodoBoardState {
  const current = loadNotesTodoBoardState();
  return {
    updatedAt: current.updatedAt,
    categories: current.categories.map((cat) => ({
      ...cat,
      todos: cat.todos.map((t) => ({ ...t })),
      notes: cat.notes.map((n) => ({ ...n })),
    })),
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

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(finalState));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: finalState.categories }));
    return true;
  } catch {
    return false;
  }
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

export function buildActiveNotesTodoPromptBlock(): string {
  const categories = loadNotesTodoCategories();
  const visible = categories.filter((c) => c.aiVisible);
  if (visible.length === 0) return '';

  const sections: string[] = [];
  for (const cat of visible) {
    const openTodos = cat.todos.filter((t) => !t.done);
    const doneTodos = cat.todos.filter((t) => t.done);
    const sortedNotes = [...cat.notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    if (openTodos.length === 0 && doneTodos.length === 0 && sortedNotes.length === 0) {
      sections.push(`### ${cat.icon} ${cat.name}\n(Aktuell leer)`);
      continue;
    }

    const lines: string[] = [`### ${cat.icon} ${cat.name}`];
    if (openTodos.length > 0) {
      lines.push('Offene Aufgaben (To-Dos):');
      for (const t of openTodos) {
        const dueLabel = t.dueAt ? ` ⏰ [Termin: ${new Date(t.dueAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}]` : '';
        lines.push(`- [ ] ${t.important ? '⭐ ' : ''}${t.text}${dueLabel}${t.description ? ` — [Kurzbeschreibung: ${t.description}]` : ''}`);
      }
    }
    if (doneTodos.length > 0) {
      lines.push(`Erledigte Aufgaben (${doneTodos.length}):`);
      for (const t of doneTodos.slice(0, 15)) {
        lines.push(`- [x] ${t.text}`);
      }
      if (doneTodos.length > 15) {
        lines.push(`- ... (+${doneTodos.length - 15} weitere erledigt)`);
      }
    }
    if (sortedNotes.length > 0) {
      lines.push('Notizen auf der Pinwand:');
      for (const n of sortedNotes) {
        const cleanBody = n.content.trim().replace(/\n{3,}/g, '\n\n');
        lines.push(`- ${n.pinned ? '📌 ' : ''}**${n.title}**: ${cleanBody}`);
      }
    }
    sections.push(lines.join('\n'));
  }

  if (sections.length === 0) return '';

  return [
    '=== AKTIVES NOTIZ- & TO-DO-BOARD (LIVE-KONTEXT DES NUTZERS) ===',
    'Die folgenden Listen wurden vom Nutzer ausdrücklich mit „🧠 Für KI im Chat sichtbar“ freigegeben. Beziehe sie bei Rückfragen zu Aufgaben, Plänen, Roadmap-Punkten oder Notizen direkt mit ein:',
    '',
    sections.join('\n\n'),
    '[KI-SCHREIB-ZUGRIFF AUF FREIGEGEBENE LISTEN:]\nWenn der Nutzer dich ausdrücklich bittet, in einer der oben sichtbaren Listen Aufgaben zu ergänzen, zu ändern, zu verschieben, zu löschen oder Notizen zu speichern, gib am Ende deiner Antwort für jede Änderung genau EINEN Tag im folgenden Format aus (ACHTUNG: Gib exakt den gewünschten Listennamen in "categoryName" an! Verwechsle niemals persönliche Listen wie "Romanas Notizen & To-Dos" mit Projekt-Listen wie "Romanas Matrixel-Ideen & Funde" oder "Matrixel Master-To-Do"!):\n<board_action>{"type":"update_todo","categoryName":"Matrixel Master-To-Do","matchText":"1A:","description":"Kurzbeschreibung"}</board_action>\nUnterstützte Typen:\n- "add_todo" (categoryName, text, description?, important?, dueAt? als ISO-String)\n- "update_todo" (categoryName, matchText, text?, description?, done?, important?, dueAt?)\n- "delete_todo" (categoryName, matchText)\n- "move_todo" (fromCategoryName, toCategoryName, matchText)\n- "add_note" (categoryName, title, content, color?)\n- "delete_note" (categoryName, matchTitle)\n=== ENDE NOTIZ- & TO-DO-BOARD ===',
  ].join('\n');
}

export const buildActiveNotesTodoContext = buildActiveNotesTodoPromptBlock;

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

  const addedTodos: TodoItem[] = (detail.todos ?? [])
    .map((txt) => (typeof txt === 'string' ? txt.trim() : ''))
    .filter(Boolean)
    .map((text, i) => ({
      id: makeId('todo'),
      text,
      done: false,
      important: false,
      createdAt: now + i,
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
} {
  if (!rawText || !rawText.includes('<board_action>')) {
    return { cleanedText: rawText, appliedCount: 0 };
  }
  const regex = /^\s*<board_action>\s*(\{[^\n]*?\})\s*<\/board_action>\s*$/gim;
  const categories = loadNotesTodoCategories();
  let appliedCount = 0;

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

      const findCategorySmart = (nameOrId?: string) => {
        if (!nameOrId) return undefined;
        const q = nameOrId.toLowerCase().trim();
        const qNorm = normBoardText(q);
        // 1. Exakter Treffer
        const exact = categories.find((c) => c.aiVisible && (c.id === nameOrId || c.name.toLowerCase().trim() === q || normBoardText(c.name) === qNorm));
        if (exact) return exact;
        // 2. Spezifischer Treffer (z.B. "ideen" oder "funde" darf nicht auf "Romanas Notizen & To-Dos" matchen, nur weil beide "Romana" enthalten!)
        if (q.includes('idee') || q.includes('fund')) {
          const ideasCat = categories.find((c) => c.aiVisible && (c.name.toLowerCase().includes('idee') || c.name.toLowerCase().includes('fund')));
          if (ideasCat) return ideasCat;
        }
        if (q.includes('master')) {
          const masterCat = categories.find((c) => c.aiVisible && c.name.toLowerCase().includes('master'));
          if (masterCat) return masterCat;
        }
        return categories.find((c) => c.aiVisible && (c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())));
      };

      if (action.type === 'move_todo' && action.matchText) {
        const needle = action.matchText.toLowerCase().trim();
        const fromCat = findCategorySmart(action.fromCategoryName || action.categoryName) || categories.find((c) => c.aiVisible && c.todos.some((t) => t.text.toLowerCase().includes(needle)));
        const toCat = findCategorySmart(action.toCategoryName);
        if (fromCat && toCat && fromCat.id !== toCat.id) {
          const idx = fromCat.todos.findIndex((t) => t.text.toLowerCase().includes(needle));
          if (idx >= 0) {
            const [moved] = fromCat.todos.splice(idx, 1);
            if (!toCat.todos.some((t) => normBoardText(t.text) === normBoardText(moved.text))) {
              toCat.todos.unshift(moved);
            }
            appliedCount++;
          }
        }
        return '';
      }

      const targetCat =
        findCategorySmart(action.categoryId || action.categoryName) ||
        (action.matchText
          ? categories.find((c) => c.aiVisible && c.todos.some((t) => t.text.toLowerCase().includes(action.matchText!.toLowerCase().trim())))
          : undefined) ||
        categories.find((c) => c.aiVisible);

      if (!targetCat) return '';

      if (action.type === 'delete_todo' && action.matchText) {
        const needle = action.matchText.toLowerCase().trim();
        const beforeLen = targetCat.todos.length;
        targetCat.todos = targetCat.todos.filter((t) => !t.text.toLowerCase().includes(needle));
        if (targetCat.todos.length < beforeLen) appliedCount++;
        return '';
      }

      if (action.type === 'delete_note' && (action.matchTitle || action.matchText)) {
        const needle = (action.matchTitle || action.matchText || '').toLowerCase().trim();
        const beforeLen = targetCat.notes.length;
        targetCat.notes = targetCat.notes.filter((n) => !n.title.toLowerCase().includes(needle));
        if (targetCat.notes.length < beforeLen) appliedCount++;
        return '';
      }

      if (action.type === 'update_todo' && action.matchText) {
        const needle = action.matchText.toLowerCase().trim();
        const todo = targetCat.todos.find((t) =>
          t.text.toLowerCase().includes(needle)
        );
        if (todo) {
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
          appliedCount++;
        }
      } else if (action.type === 'add_todo' && action.text) {
        const cleanText = action.text.trim();
        const existingTodo = targetCat.todos.find((t) => normBoardText(t.text) === normBoardText(cleanText));
        if (existingTodo) {
          if (action.description?.trim()) existingTodo.description = action.description.trim();
          if (typeof action.important === 'boolean') existingTodo.important = action.important;
          appliedCount++;
          return '';
        }
        targetCat.todos.unshift({
          id: 'todo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
          text: action.text.trim(),
          description: action.description?.trim() || undefined,
          done: false,
          important: Boolean(action.important),
          ...(action.dueAt && Number.isFinite(typeof action.dueAt === 'number' ? action.dueAt : Date.parse(String(action.dueAt)))
            ? { dueAt: typeof action.dueAt === 'number' ? action.dueAt : Date.parse(String(action.dueAt)) }
            : {}),
          createdAt: Date.now(),
        });
        appliedCount++;
      } else if (action.type === 'add_note' && (action.title || action.content)) {
        const cleanTitle = (action.title || 'Notiz').trim();
        const existingNote = targetCat.notes.find((n) => normBoardText(n.title) === normBoardText(cleanTitle));
        if (existingNote) {
          if (action.content?.trim()) existingNote.content = action.content.trim();
          existingNote.updatedAt = Date.now();
          appliedCount++;
          return '';
        }
        targetCat.notes.unshift({
          id: 'note_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
          title: (action.title || 'Notiz').trim(),
          content: (action.content || '').trim(),
          pinned: false,
          color: action.color || 'default',
          updatedAt: Date.now(),
        });
        appliedCount++;
      }
    } catch (err) {
      console.warn('Failed to parse <board_action>:', err);
    }
    return '';
  }).trim();

  if (appliedCount > 0) {
    saveNotesTodoCategories(categories);
  }
  return { cleanedText, appliedCount };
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

export const NOTES_TODO_CLOUD_SYNC_ID = '__matrixel_notes_todo_board_v1__';
const REMOTE_APPLY_EVENT = 'matrixel:notes-todo-remote-applied';
const ROMANA_TABLET_SYNC_SEED_KEY = 'matrixel_romana_tablet_seed_2026_12_12_v3';
let isApplyingRemoteSync = false;
let lastAppliedCloudHash = '';

export function isNotesTodoRemoteSyncInProgress(): boolean {
  return isApplyingRemoteSync;
}

const normBoardText = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

/**
 * Stellt sicher, dass Romanas Tablet-Einträge vom 12.12.2026 (13 neue Tablet-Bugs/Wünsche,
 * Aro-Geschirr, WARO 1, GLÜCK-Notiz, Raspberry-Pi-Sync & Kategorie "Romanas Matrixel-Ideen & Funde")
 * verlustfrei im lokalen Board vorhanden sind und Duplikate bereinigt werden.
 */
export function ensureRomanaTabletItemsMerged(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(ROMANA_TABLET_SYNC_SEED_KEY) === 'done') {
      return false;
    }
    const state = loadNotesTodoBoardState();
    let changed = false;
    const now = Date.now();

    // 1. Kategorie: Romanas Notizen & To-Dos
    let romanaCat = state.categories.find(
      (c) => c.id === 'cat_romana_default' || c.name.toLowerCase().includes('romana')
    );
    if (romanaCat) {
      const romanaTodosToAdd = [
        {
          id: 'todo_romana_fressnapf_aro',
          text: 'Fressnapf',
          description: 'Aro ein leuchtendes Geschirr kaufen',
          done: false,
          important: true,
          createdAt: now - 5000,
        },
        {
          id: 'todo_romana_raspi_supabase',
          text: 'Raspberry Pi als Sync-Server für Supabase',
          description: 'Raspberry Pi als lokaler Brückenkopf/Relay nutzen, um die Synchronisation von Matrixel-Daten zwischen Tablet und Supabase-Cloud zu ermöglichen.',
          done: false,
          important: false,
          createdAt: now - 4000,
        },
        {
          id: 'todo_romana_raspi_private',
          text: 'Raspberry Pi als privater Sync-Server für unterwegs',
          description: 'Raspberry Pi als lokaler Brückenkopf/Relay nutzen, um die Synchronisation von Matrixel-Daten zwischen Tablet und einem eigenen (statt Cloud-basierten) Server zu ermöglichen.',
          done: false,
          important: false,
          createdAt: now - 3000,
        },
        {
          id: 'todo_romana_fiat500_waro1',
          text: 'Unser Fiat 500: Kennzeichen ändern auf WARO 1',
          done: true,
          important: true,
          createdAt: now - 6000,
        },
      ];

      // Duplikate in Romanas Liste bereinigen + fehlende ergänzen
      const seenTexts = new Set<string>();
      const dedupedTodos: TodoItem[] = [];
      for (const t of romanaCat.todos) {
        const key = normBoardText(t.text);
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          dedupedTodos.push(t);
        } else {
          changed = true;
        }
      }
      for (const rt of romanaTodosToAdd) {
        const key = normBoardText(rt.text);
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          dedupedTodos.unshift(rt);
          changed = true;
        }
      }
      romanaCat.todos = dedupedTodos;

      const hasGlueck = romanaCat.notes.some((n) => normBoardText(n.title) === normBoardText('GLÜCK'));
      if (!hasGlueck) {
        romanaCat.notes.unshift({
          id: 'note_romana_glueck_love',
          title: 'GLÜCK',
          content: 'Jeden Tag die Liebe mehren!\nHauptsache Luft und Liebe 💘',
          pinned: true,
          color: 'rose',
          updatedAt: now,
        });
        changed = true;
      }
    }

    // 2. Kategorie: Matrixel Master-To-Do (Romanas 13 Tablet-Funde & Wünsche)
    const masterCat = state.categories.find(
      (c) => c.id === 'cat_matrixel_master' || c.name.toLowerCase().includes('master')
    );
    if (masterCat) {
      const tabletMasterTodos: Array<{ text: string; description: string; important: boolean }> = [
        {
          text: 'Tablet-Bug: Büroklammer (Anhang) lässt sich ohne Bildauswahl nicht verlassen',
          description: 'Tippt man am Tablet auf die Büroklammer für Anhänge, gibt es keinen Weg, ohne Auswahl eines Bildes sauber zurück in den Chat zu kommen.',
          important: true,
        },
        {
          text: 'Wunsch: Reihenfolge von To-Dos & Notizen manuell ändern',
          description: 'Im To-Do- und Notiz-Board die Reihenfolge von Aufgaben und Notizen frei verschiebbar/sortierbar machen (z. B. per Touch-Drag oder Hoch/Runter-Pfeilen).',
          important: true,
        },
        {
          text: 'Wunsch: Schnell-Leeren-Button (✕) für Prompt-Eingabefelder',
          description: 'Ein 1-Tipp-Button zum schnellen Leeren des Prompt-Eingabefelds (Atelier & Chat), da Markieren und Löschen am Tablet ohne Tastatur umständlich ist.',
          important: true,
        },
        {
          text: "Tablet-Bug: Veraltetes 'Datei speichern / Teilen'-Fenster entfernen",
          description: "Beim Bildspeichern öffnet sich noch das alte 'Datei speichern / Teilen'-Modal parallel zum Direkt-Speichern (löst auch den doppelten .png.jpg-Fehler aus). Altes Fenster komplett entfernen.",
          important: true,
        },
        {
          text: 'Tablet-Bug: Text markieren/kopieren in Nachrichten nicht möglich',
          description: "Beim Gedrückthalten auf KI-Text öffnet sich sofort das Kontext-Menü ('Auswahl kopieren' ausgegraut) und blockiert die normale Android-Textauswahl im Chat.",
          important: true,
        },
        {
          text: '⭐ Tablet-Bug: Weiße Schrift auf weißem Hintergrund (Atelier & Chat umbenennen)',
          description: 'Im hellen Design sind manche Texte weiß auf weißem Hintergrund und dadurch unsichtbar – tritt sowohl im Atelier als auch im Eingabefeld beim Umbenennen eines Chats auf (globale Kontrast-/Input-Farben im Light-Mode prüfen).',
          important: true,
        },
        {
          text: '✨ Tablet/Layout: Skizzenblock parallel zum Atelier unter dem Roller-Chat erlauben',
          description: 'Wenn im Atelier die Hauptbühne ausgeblendet ist, soll man im Mittelteil unter dem Roller-Chat parallel den Skizzenblock einblenden können (aktuell geht nur entweder Atelier oder Skizzenblock).',
          important: true,
        },
        {
          text: '🐛 Tablet-Bug: Download-Button im Atelier (zwischen Auge & Mülleimer) reagiert nicht',
          description: 'In der Versionsleiste im Atelier (unter v97/v98/v99 zwischen Auge-Icon und Mülleimer-Icon) reagiert der Speichern/Download-Button auf dem Tablet nicht.',
          important: true,
        },
        {
          text: '🐛 Tablet-Bug: Roller-Chat im Atelier überlappt rechte Atelier-Seitenleiste',
          description: "Im Modus 'Chat über Atelier-Leinwand (100%)' ragt der Chat am Tablet rechts über den linken Rand der Atelier-Seitenleiste und schneidet dort Textfelder und Buttons (z. B. 1:1, 1K) ab.",
          important: true,
        },
        {
          text: '🐛 Tablet-Bug: Einfügen aus Zwischenablage ohne Tastatur nicht möglich',
          description: "Clipboard-Button zeigt am Tablet 'Zugriff auf Zwischenablage blockiert. Bitte Strg+V verwenden'. Ohne Hardware-Tastatur am Tablet unbrauchbar -> Touch-freundliches Einfügefeld / nativen Android-Clipboard-Zugriff einbauen.",
          important: true,
        },
        {
          text: '🐛 Tablet-Bug: Chat-Bild speichern zeigt 3 widersprüchliche Meldungen (.png.jpg)',
          description: "Beim Speichern eines Bildes im Chat speichert es zwar, zeigt aber gleichzeitig 'In Galerie gespeichert' und Fehler-Toast 'Failed to build unique file .../1362.png.jpg' (doppelter Aufruf / doppelte Dateiendung .png.jpg auf Android).",
          important: true,
        },
        {
          text: "🐛 Tablet-Bug: Skizzenbrett 'In den Chat' schneidet rechten Rand ab",
          description: 'Beim Export einer Zeichnung aus dem Skizzenbrett in den Chat wird auf dem Tablet rechts ein Teil der Zeichenfläche abgeschnitten (Canvas-DPI/Ausschnitt-Berechnung prüfen).',
          important: true,
        },
        {
          text: 'Serie von 10-20 Profilbildern für den Chat erstellen (Atelier-Test)',
          description: 'Serie von 10-20 Profilbildern für den Chat erstellen (Status: 19 von 20 Profilbildern konzipiert, Profilbild-Serie in Arbeit)',
          important: false,
        },
      ];

      const existingMasterTexts = new Set(masterCat.todos.map((t) => normBoardText(t.text)));
      const newMasterItems: TodoItem[] = [];
      tabletMasterTodos.forEach((item, idx) => {
        const key = normBoardText(item.text);
        if (!existingMasterTexts.has(key)) {
          existingMasterTexts.add(key);
          newMasterItems.push({
            id: `todo_romana_tab_${idx + 1}`,
            text: item.text,
            description: item.description,
            done: false,
            important: item.important,
            createdAt: now - idx * 100,
          });
          changed = true;
        }
      });
      if (newMasterItems.length > 0) {
        masterCat.todos = [...newMasterItems, ...masterCat.todos];
      }
    }

    // 3. Kategorie: Romanas Matrixel-Ideen & Funde (inkl. Romanas Einträgen vom Tablet)
    let ideasCat = state.categories.find(
      (c) => normBoardText(c.name).includes('matrixelideen') || normBoardText(c.name).includes('ideenfunde')
    );
    if (!ideasCat) {
      ideasCat = {
        id: 'cat_romana_ideas_finds',
        name: 'Romanas Matrixel-Ideen & Funde',
        icon: '💡',
        aiVisible: true,
        todos: [],
        notes: [],
      };
      state.categories.push(ideasCat);
      changed = true;
    }
    const romanaIdeasTodos: Array<{ text: string; description: string; important: boolean; done?: boolean }> = [
      {
        text: 'Board-Zugriff: Schutz gegen falsche Listen-Auswahl & Halluzinationen bei kleinen KIs',
        description: 'Exaktes Listen-Matching in applyAiBoardActionsFromResponse eingebaut (verhindert, dass kleine Modelle wie Flash Lite versehentlich in Romanas persönliche Liste schreiben, weil beide den Namen Romana enthalten).',
        important: true,
        done: true,
      },
      {
        text: 'KI-Verhalten: Ungefragte Bild- & Datei-Generierung bei kleinen Modellen verhindern',
        description: 'Kleine Modelle wie Flash Lite sollen generate_image oder create_document nur aufrufen, wenn der Nutzer ausdrücklich ein Bild oder eine Datei verlangt.',
        important: true,
        done: false,
      },
      {
        text: 'Board-Verbesserung: KI-Befehl zum Löschen/Verschieben von To-Dos & Duplikat-Schutz',
        description: 'Befehle delete_todo, delete_note und move_todo sowie automatischer Duplikat-Schutz in notesTodoStorage.ts implementiert.',
        important: true,
        done: true,
      },
      {
        text: 'Idee: Lokales KI-Upscaling für Bilder einbauen',
        description: 'Bilder im Atelier oder Chat per 1-Klick lokal auf der RX 9070 XT hochskalieren / schärfen (Upscaling).',
        important: true,
        done: false,
      },
      {
        text: 'Idee: Raspberry Pi als privater Sync-Server für unterwegs',
        description: 'Raspberry Pi als lokaler Brückenkopf/Relay nutzen, um die Synchronisation von Matrixel-Daten zwischen Tablet und einem eigenen Server zu ermöglichen.',
        important: true,
        done: false,
      },
      {
        text: 'Idee: Raspberry Pi als lokaler Sync-Brückenkopf für Supabase',
        description: 'Raspberry Pi als lokaler Brückenkopf/Relay nutzen, um die Synchronisation von Matrixel-Daten zwischen Tablet und Supabase-Cloud zu ermöglichen.',
        important: false,
        done: false,
      },
    ];
    const existingIdeaTexts = new Set(ideasCat.todos.map((t) => normBoardText(t.text)));
    romanaIdeasTodos.forEach((item, idx) => {
      const key = normBoardText(item.text);
      if (!existingIdeaTexts.has(key)) {
        existingIdeaTexts.add(key);
        ideasCat!.todos.push({
          id: `todo_romana_idea_${idx + 1}`,
          text: item.text,
          description: item.description,
          done: Boolean(item.done),
          important: item.important,
          createdAt: now - idx * 100,
        });
        changed = true;
      }
    });
    const flashNoteTitle = 'Analyse: Warum Flash Lite falsch eingetragen & Bilder generiert hat';
    if (!ideasCat.notes.some((n) => normBoardText(n.title) === normBoardText(flashNoteTitle))) {
      ideasCat.notes.unshift({
        id: 'note_romana_flash_lite_analysis',
        title: flashNoteTitle,
        content:
          "1. Falsche Liste: Flash Lite hat im <board_action>-Befehl dreimal den falschen Listennamen ('Romanas Notizen & To-Dos' statt 'Romanas Matrixel-Ideen & Funde') verwendet und beim letzten Mal den Befehl ganz vergessen.\n2. Löschen/Verschieben fehlt in Matrixel: KIs können aktuell nur hinzufügen (add_todo/add_note) und ändern (update_todo), haben aber noch keinen Befehl zum Löschen (delete_todo) oder Verschieben (move_todo).\n3. Ungefragte Bilder & Dateien: Kleinere Modelle wie Flash Lite neigen zu Werkzeug-Übereifer und rufen bei Stichworten wie 'Bild/Upscaling' oder 'Liste' ungefragt generate_image oder create_document auf.",
        pinned: true,
        color: 'amber',
        updatedAt: now,
      });
      changed = true;
    }

    window.localStorage.setItem(ROMANA_TABLET_SYNC_SEED_KEY, 'done');
    if (changed) {
      const nextState: NotesTodoBoardState = {
        categories: state.categories,
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: nextState.categories }));
    }
    return changed;
  } catch {
    return false;
  }
}

/**
 * Intelligenter 2-Wege-Smart-Merge zwischen Cloud-Snapshot (z. B. Romanas Tablet)
 * und lokalem Board (z. B. Walters PC):
 * - Keine Kategorie geht verloren (neue Listen werden immer ergänzt).
 * - Innerhalb bestehender Kategorien werden neue To-Dos & Notizen beider Geräte zusammengeführt,
 *   ohne dass ein Gerät die neuen Einträge des anderen überschreibt.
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

  const incomingDeleted: Record<string, number> =
    parsedIncoming && typeof parsedIncoming === 'object' && (parsedIncoming as any).deletedKeys
      ? (parsedIncoming as any).deletedKeys
      : {};
  const localState = loadNotesTodoBoardState();
  const localDeleted = { ...loadBoardTombstones(), ...(localState.deletedKeys || {}) };

  const mergedTombstones: Record<string, number> = { ...localDeleted };
  for (const [k, ts] of Object.entries(incomingDeleted)) {
    if (typeof ts === 'number' && (!mergedTombstones[k] || ts > mergedTombstones[k])) {
      mergedTombstones[k] = ts;
    }
  }

  const incomingHash = JSON.stringify({ c: incomingState.categories, d: mergedTombstones });
  if (incomingHash === lastAppliedCloudHash) return false;

  const localHash = JSON.stringify({ c: localState.categories, d: localDeleted });

  const incomingIsNewer = incomingState.updatedAt >= localState.updatedAt;
  const mergedCategories: NotesTodoCategory[] = [];
  const handledLocalIds = new Set<string>();

  const pickNewerTodo = (a: TodoItem, b: TodoItem): TodoItem => {
    const tsA = a.updatedAt || a.createdAt || 0;
    const tsB = b.updatedAt || b.createdAt || 0;
    if (tsA !== tsB) return tsA > tsB ? a : b;
    return incomingIsNewer ? a : b;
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
    return delById > 0 && delById >= itemTs;
  };

  for (const incCat of incomingState.categories) {
    const localCat = localState.categories.find(
      (c) => c.id === incCat.id || normBoardText(c.name) === normBoardText(incCat.name)
    );

    if (!localCat) {
      mergedCategories.push({
        ...incCat,
        todos: (incCat.todos || []).filter((t) => !isTodoDeleted(t)),
        notes: (incCat.notes || []).filter((n) => !isNoteDeleted(n)),
      });
      continue;
    }

    handledLocalIds.add(localCat.id);
    const primaryCat = incomingIsNewer ? incCat : localCat;
    const secondaryCat = incomingIsNewer ? localCat : incCat;

    const todoById = new Map<string, TodoItem>();
    const todoByText = new Map<string, TodoItem>();
    for (const t of [...primaryCat.todos, ...secondaryCat.todos]) {
      if (isTodoDeleted(t)) continue;
      const tKey = normBoardText(t.text);
      const existingById = todoById.get(t.id);
      const existingByTxt = tKey ? todoByText.get(tKey) : undefined;
      const existing = existingById || existingByTxt;
      if (!existing) {
        todoById.set(t.id, t);
        if (tKey) todoByText.set(tKey, t);
      } else {
        const winner = pickNewerTodo(existing, t);
        todoById.set(existing.id, { ...winner, id: existing.id });
        if (tKey) todoByText.set(tKey, { ...winner, id: existing.id });
      }
    }
    const combinedTodos = Array.from(todoById.values());

    const noteById = new Map<string, NoteCard>();
    const noteByTitle = new Map<string, NoteCard>();
    for (const n of [...primaryCat.notes, ...secondaryCat.notes]) {
      if (isNoteDeleted(n)) continue;
      const nKey = normBoardText(n.title);
      const existing = noteById.get(n.id) || (nKey ? noteByTitle.get(nKey) : undefined);
      if (!existing) {
        noteById.set(n.id, n);
        if (nKey) noteByTitle.set(nKey, n);
      } else {
        const winner = (n.updatedAt || 0) > (existing.updatedAt || 0) ? n : existing;
        noteById.set(existing.id, { ...winner, id: existing.id });
        if (nKey) noteByTitle.set(nKey, { ...winner, id: existing.id });
      }
    }
    const combinedNotes = Array.from(noteById.values());

    mergedCategories.push({
      ...primaryCat,
      id: localCat.id,
      aiVisible: Boolean(primaryCat.aiVisible || secondaryCat.aiVisible),
      todos: combinedTodos,
      notes: combinedNotes,
    });
  }

  for (const locCat of localState.categories) {
    if (!handledLocalIds.has(locCat.id)) {
      mergedCategories.push({
        ...locCat,
        todos: (locCat.todos || []).filter((t) => !isTodoDeleted(t)),
        notes: (locCat.notes || []).filter((n) => !isNoteDeleted(n)),
      });
    }
  }

  const mergedHash = JSON.stringify({ c: mergedCategories, d: mergedTombstones });
  lastAppliedCloudHash = mergedHash;
  if (mergedHash === localHash) {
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
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(finalState));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: finalState.categories }));
    window.dispatchEvent(new CustomEvent(REMOTE_APPLY_EVENT, { detail: finalState }));
    return true;
  } catch {
    return false;
  } finally {
    setTimeout(() => {
      isApplyingRemoteSync = false;
    }, 200);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('matrixel:notes-todo-incoming-remote', ((e: CustomEvent) => {
    if (e.detail) {
      applyCloudNotesTodoBoardSnapshot(e.detail);
    }
  }) as EventListener);
}

if (typeof window !== 'undefined') {
  setTimeout(() => {
    ensureRomanaTabletItemsMerged();
  }, 50);
}
