import type { NoteCard, NoteCardColor, NotesTodoCategory, TodoItem } from '../../services/notesTodoStorage';
import { getNoteColorRank } from './noteColorGrammar';

export interface NotesTodoBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  embeddedStage?: boolean;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
}

export type TodoTagId = 'idea' | 'bug' | 'test' | 'private';
export type TodoFilterMode = 'all' | 'important' | 'due' | 'tag:idea' | 'tag:bug' | 'tag:test' | 'tag:private';

export interface TodoTagMeta {
  id: TodoTagId;
  emoji: string;
  label: string;
  filterId: TodoFilterMode;
}

export const BOARD_TODO_TAGS: ReadonlyArray<TodoTagMeta> = [
  { id: 'idea', emoji: '💡', label: 'Ideen', filterId: 'tag:idea' },
  { id: 'bug', emoji: '🐛', label: 'Bugs', filterId: 'tag:bug' },
  { id: 'test', emoji: '🧪', label: 'Tests', filterId: 'tag:test' },
  { id: 'private', emoji: '🏡', label: 'Privat', filterId: 'tag:private' },
];

export function detectAutoTagsFromText(rawText: string, presetTags: string[] = []): string[] {
  const set = new Set<string>(presetTags);
  const t = rawText.trim();
  if (/^(💡\s*)?idee\s*:/i.test(t) || t.startsWith('💡')) set.add('idea');
  if (/^(🐛\s*)?(bug|fehler)\s*:/i.test(t)) set.add('bug');
  if (/^(🧪\s*)?test\s*:/i.test(t)) set.add('test');
  return Array.from(set);
}

export const LIST_ICON_CHOICES = ['🌸', '💼', '🛠️', '📋', '✨', '💡', '🌿', '🎯', '📚', '🏡', '🛒', '❤️'];

export const NOTE_LAYOUT_STORAGE_KEY = 'matrixel_notes_view_layout_v1';
export const NOTE_SORT_STORAGE_KEY = 'matrixel_notes_sort_mode_v1';

export type NoteViewLayout = 'cards' | 'grid' | 'compact';
export type NoteSortMode = 'manual' | 'recent' | 'alpha' | 'color';

export const CHECKBOX_LINE_RE = /^(\s*[-*•]?\s*)\[([ xX])\]\s+(.*)$/;

export function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatSyncTimeShort(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export class NotesBoardSortHelper {
  public static filterAndSortTodos(
    category: NotesTodoCategory | null | undefined,
    opts: {
      hideCompletedTodos: boolean;
      todoFilter: TodoFilterMode;
      todoSearch: string;
    }
  ): TodoItem[] {
    if (!category) return [];
    const qTodo = opts.todoSearch.trim().toLowerCase();
    return [...category.todos]
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => {
        if (opts.hideCompletedTodos && t.done) return false;
        if (opts.todoFilter === 'important' && !t.important) return false;
        if (opts.todoFilter === 'due' && !t.dueAt && !t.snoozedUntil) return false;
        if (opts.todoFilter.startsWith('tag:')) {
          const wantedTag = opts.todoFilter.slice(4);
          const itemTags = t.tags || detectAutoTagsFromText(t.text);
          if (!itemTags.includes(wantedTag)) return false;
        }
        if (qTodo) {
          const inTitle = t.text.toLowerCase().includes(qTodo);
          const inDesc = (t.description || '').toLowerCase().includes(qTodo);
          if (!inTitle && !inDesc) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.t.done !== b.t.done) return a.t.done ? 1 : -1;
        const oa = typeof a.t.sortOrder === 'number' ? a.t.sortOrder : a.idx * 10;
        const ob = typeof b.t.sortOrder === 'number' ? b.t.sortOrder : b.idx * 10;
        if (oa !== ob) return oa - ob;
        return a.idx - b.idx;
      })
      .map(({ t }) => t);
  }

  public static partitionAndSortNotes(
    category: NotesTodoCategory | null | undefined,
    opts: {
      noteSearch: string;
      noteFilterImportant: boolean;
      noteFilterColor: NoteCardColor | 'all';
      noteSortMode: NoteSortMode;
    }
  ): { importantNotes: NoteCard[]; regularNotes: NoteCard[]; archivedNotes: NoteCard[] } {
    if (!category) return { importantNotes: [], regularNotes: [], archivedNotes: [] };
    const q = opts.noteSearch.trim().toLowerCase();
    const matching = category.notes
      .map((n, idx) => ({ n, idx }))
      .filter(({ n }) => {
        if (q && !n.title.toLowerCase().includes(q) && !n.content.toLowerCase().includes(q)) return false;
        if (opts.noteFilterImportant && !(n.important || n.pinned)) return false;
        if (opts.noteFilterColor !== 'all' && (n.color ?? 'default') !== opts.noteFilterColor) return false;
        return true;
      });
    return {
      importantNotes: NotesBoardSortHelper.sortNotes(
        matching.filter(({ n }) => !n.archived && Boolean(n.important || n.pinned)),
        opts.noteSortMode
      ),
      regularNotes: NotesBoardSortHelper.sortNotes(
        matching.filter(({ n }) => !n.archived && !n.important && !n.pinned),
        opts.noteSortMode
      ),
      archivedNotes: NotesBoardSortHelper.sortNotes(
        matching.filter(({ n }) => Boolean(n.archived)),
        opts.noteSortMode
      ),
    };
  }
  public static sortNotes(
    items: Array<{ n: NoteCard; idx: number }>,
    mode: NoteSortMode,
  ): NoteCard[] {
    const copy = [...items];
    copy.sort((a, b) => {
      if (mode === 'alpha') {
        return (a.n.title || '').localeCompare(b.n.title || '', 'de', { sensitivity: 'base' });
      }
      if (mode === 'recent') {
        return (b.n.updatedAt || 0) - (a.n.updatedAt || 0);
      }
      if (mode === 'color') {
        const diff = getNoteColorRank(a.n.color) - getNoteColorRank(b.n.color);
        if (diff !== 0) return diff;
      }
      const oa = typeof a.n.sortOrder === 'number' ? a.n.sortOrder : a.idx * 10;
      const ob = typeof b.n.sortOrder === 'number' ? b.n.sortOrder : b.idx * 10;
      if (oa !== ob) return oa - ob;
      return (b.n.updatedAt || 0) - (a.n.updatedAt || 0);
    });
    return copy.map((x) => x.n);
  }
}

export class NotesBoardChatFormatter {
  public static formatCategoryForChat(category: NotesTodoCategory): string {
    const lines: string[] = [`📋 **${category.icon} ${category.name}**`];
    const openTodos = category.todos.filter((t) => !t.done);
    const doneTodos = category.todos.filter((t) => t.done);
    if (openTodos.length > 0) {
      lines.push('\n**Offene Aufgaben:**');
      openTodos.forEach((t) => lines.push(`- [ ] ${t.important ? '⭐ ' : ''}${t.text}`));
    }
    if (doneTodos.length > 0) {
      lines.push(`\n**Erledigt (${doneTodos.length}):**`);
      doneTodos.slice(0, 8).forEach((t) => lines.push(`- [x] ${t.text}`));
    }
    const activeNotes = category.notes.filter((n) => !n.archived);
    if (activeNotes.length > 0) {
      lines.push('\n**Notizen:**');
      activeNotes.forEach((n) => {
        lines.push(`- ${n.important || n.pinned ? '⭐ ' : ''}**${n.title}**: ${n.content}`);
      });
    }
    return lines.join('\n');
  }
}
