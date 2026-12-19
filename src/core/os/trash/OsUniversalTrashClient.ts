import type { KalenderTermin } from '../../../apps/kalender/OsKalenderEngine';
import type {
  SkizzenBlatt,
  SkizzenMappe,
} from '../../../modules/skizzenatelier/SkizzenModelle';
import { mappenVerwaltung } from '../../../modules/skizzenatelier/MappenVerwaltung';
import {
  loadBoardTombstones,
  loadNotesTodoCategories,
  saveBoardTombstones,
  saveNotesTodoCategories,
  type NoteCard,
  type NotesTodoCategory,
  type TodoItem,
} from '../../../services/notesTodoStorage';
import type { Conversation } from '../../../types';
import { defaultOsBenutzerDomain } from '../OsBenutzerDomain';

export type UniversalTrashSubType =
  | 'todo'
  | 'pinNote'
  | 'todoCategory'
  | 'calendarEvent'
  | 'sketchPage'
  | 'conversation';

export interface UniversalTrashEnvelope {
  subType: UniversalTrashSubType;
  categoryId?: string;
  categoryName?: string;
  categoryIcon?: string;
  todo?: TodoItem;
  note?: NoteCard;
  todoCategory?: NotesTodoCategory;
  calendarEvent?: KalenderTermin;
  sketchPage?: SkizzenBlatt;
  sketchFolder?: SkizzenMappe;
  conversation?: Conversation;
}

/**
 * Universelle OOP-Papierkorb-Brücke für alle Matrixel-OS App-Objekte.
 * Sichert gelöschte To-Dos, Pinwand-Notizen, Kalender-Termine, Skizzenblätter
 * und ganze Chat-Verläufe als physische .mxtrash.json-Kapseln im Benutzer-Papierkorb
 * und stellt sie per 1-Klick exakt am Ursprungsort wieder her.
 */
export class OsUniversalTrashClient {
  private async sendeAnServer(
    kind: 'chat' | 'note' | 'sketch' | 'app',
    objectId: string,
    title: string,
    payload: UniversalTrashEnvelope
  ): Promise<void> {
    try {
      const resp = await fetch('/api/os/trash/put-object', {
        method: 'POST',
        headers: {
          ...defaultOsBenutzerDomain.gibAuthHeaders(true),
          'X-Requested-With': 'Matrixel',
        },
        body: JSON.stringify({ kind, objectId, title, payload }),
      });
      if (resp.ok && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('matrixel:files-changed'));
      }
    } catch {
      // Offline-Fallback: Kein harter Abbruch beim Löschen
    }
  }

  public async legeTodoInPapierkorb(
    todo: TodoItem,
    category: Pick<NotesTodoCategory, 'id' | 'name' | 'icon'>
  ): Promise<void> {
    await this.sendeAnServer('note', todo.id, `☑️ ${todo.text}`, {
      subType: 'todo',
      categoryId: category.id,
      categoryName: category.name,
      categoryIcon: category.icon,
      todo,
    });
  }

  public async legeKategorieInPapierkorb(category: NotesTodoCategory): Promise<void> {
    await this.sendeAnServer(
      'note',
      category.id,
      `📋 Liste: ${category.icon} ${category.name} (${category.todos.length} Aufgaben · ${category.notes.length} Notizen)`,
      {
        subType: 'todoCategory',
        categoryId: category.id,
        categoryName: category.name,
        categoryIcon: category.icon,
        todoCategory: category,
      }
    );
  }

  public async legePinwandNotizInPapierkorb(
    note: NoteCard,
    category: Pick<NotesTodoCategory, 'id' | 'name' | 'icon'>
  ): Promise<void> {
    const label = (note.title || note.content || 'Notiz').slice(0, 64);
    await this.sendeAnServer('note', note.id, `📌 ${label}`, {
      subType: 'pinNote',
      categoryId: category.id,
      categoryName: category.name,
      categoryIcon: category.icon,
      note,
    });
  }

  public async legeKalenderTerminInPapierkorb(event: KalenderTermin): Promise<void> {
    await this.sendeAnServer(
      'note',
      event.id,
      `📅 ${event.title} (${event.dateIso})`,
      {
        subType: 'calendarEvent',
        calendarEvent: event,
      }
    );
  }

  public async legeSkizzeInPapierkorb(
    page: SkizzenBlatt,
    folder?: SkizzenMappe
  ): Promise<void> {
    await this.sendeAnServer('sketch', page.id, `✏️ ${page.title}`, {
      subType: 'sketchPage',
      sketchPage: page,
      sketchFolder: folder,
    });
  }

  public async legeChatInPapierkorb(conversation: Conversation): Promise<void> {
    await this.sendeAnServer(
      'chat',
      conversation.id,
      `💬 ${conversation.title || 'Chat'}`,
      {
        subType: 'conversation',
        conversation,
      }
    );
  }

  public verarbeiteWiederhergestelltesObjekt(rawPayload: unknown): boolean {
    if (!rawPayload || typeof rawPayload !== 'object') return false;
    const env = rawPayload as Partial<UniversalTrashEnvelope>;

    if (env.subType === 'todoCategory' && env.todoCategory) {
      const tomb = loadBoardTombstones();
      delete tomb[`cat_id:${env.todoCategory.id}`];
      const normName = String(env.todoCategory.name || '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
      if (normName) delete tomb[`cat_name:${normName}`];
      saveBoardTombstones(tomb);

      const categories = loadNotesTodoCategories();
      const exists = categories.find((c) => c.id === env.todoCategory!.id);
      const restored = { ...env.todoCategory, updatedAt: Date.now() };
      const next = exists
        ? categories.map((c) => (c.id === restored.id ? restored : c))
        : [...categories, restored];
      saveNotesTodoCategories(next);
      return true;
    }

    if (env.subType === 'todo' && env.todo) {
      const tomb = loadBoardTombstones();
      delete tomb[env.todo.id];
      delete tomb[`todo:${env.todo.id}`];
      saveBoardTombstones(tomb);

      const categories = loadNotesTodoCategories();
      let ziel =
        categories.find((c) => c.id === env.categoryId) ||
        categories.find((c) => c.name === env.categoryName) ||
        categories[0];

      if (!ziel) {
        ziel = {
          id: env.categoryId || `cat_${Date.now()}`,
          name: env.categoryName || 'Notizen & To-Dos',
          icon: env.categoryIcon || '📌',
          aiVisible: true,
          todos: [env.todo],
          notes: [],
          updatedAt: Date.now(),
        };
        saveNotesTodoCategories([ziel]);
        return true;
      }

      const next = categories.map((c) => {
        if (c.id !== ziel!.id) return c;
        if (c.todos.some((t) => t.id === env.todo!.id)) return c;
        return {
          ...c,
          updatedAt: Date.now(),
          todos: [env.todo!, ...c.todos],
        };
      });
      saveNotesTodoCategories(next);
      return true;
    }

    if (env.subType === 'pinNote' && env.note) {
      const tomb = loadBoardTombstones();
      delete tomb[env.note.id];
      delete tomb[`note:${env.note.id}`];
      saveBoardTombstones(tomb);

      const categories = loadNotesTodoCategories();
      const ziel =
        categories.find((c) => c.id === env.categoryId) ||
        categories.find((c) => c.name === env.categoryName) ||
        categories[0];
      if (!ziel) return false;

      const next = categories.map((c) => {
        if (c.id !== ziel.id) return c;
        if (c.notes.some((n) => n.id === env.note!.id)) return c;
        return {
          ...c,
          updatedAt: Date.now(),
          notes: [env.note!, ...c.notes],
        };
      });
      saveNotesTodoCategories(next);
      return true;
    }

    if (env.subType === 'calendarEvent' && env.calendarEvent) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('matrixel:restore-trashed-calendar-event', {
            detail: { event: env.calendarEvent },
          })
        );
      }
      return true;
    }

    if (env.subType === 'sketchPage' && env.sketchPage) {
      const store = mappenVerwaltung.laden();
      const folders = [...store.folders];
      if (env.sketchFolder && !folders.some((f) => f.id === env.sketchFolder!.id)) {
        folders.push(env.sketchFolder);
      }
      const pages = store.pages.some((p) => p.id === env.sketchPage!.id)
        ? store.pages
        : [...store.pages, { ...env.sketchPage, updatedAt: Date.now() }];

      mappenVerwaltung.speichern({
        folders,
        pages,
        activeFolderId: env.sketchPage.folderId,
        activePageId: env.sketchPage.id,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('matrixel:sketch-store-restored', {
            detail: { pageId: env.sketchPage.id },
          })
        );
      }
      return true;
    }

    if (env.subType === 'conversation' && env.conversation) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('matrixel:restore-trashed-conversation', {
            detail: { conversation: env.conversation },
          })
        );
      }
      return true;
    }

    return false;
  }
}

export const defaultOsUniversalTrashClient = new OsUniversalTrashClient();
