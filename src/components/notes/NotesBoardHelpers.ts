import type { NoteCard, NotesTodoCategory } from '../../services/notesTodoStorage';
import { getNoteColorRank } from './noteColorGrammar';

export interface NotesTodoBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  embeddedStage?: boolean;
  onRequestChatSheet?: (mode: 'full' | 'mid' | 'min') => void;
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
