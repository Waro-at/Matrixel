import React from 'react';
import { NotesTodoBoardModal } from '../../components/NotesTodoBoardModal';
import {
  MatrixelDockApp,
} from '../../modules/osDock/OsDockAppRegistry';
import type { IOsFensterKiKontext } from '../../modules/osDock/OsFensterKiKontext';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';
import { loadNotesTodoCategories } from '../../services/notesTodoStorage';

/**
 * Echte zieh- & andockbare OOP-Fenster-App für Notizen & To-Do-Listen.
 * Kann als permanente rechte/linke Seitenspalte neben dem Chat stehen,
 * frei als Kachel am Schreibtisch liegen, zum Leuchtstreifen einfalten
 * oder direkt aufs 💬 Chat-Icon gezogen werden (unter Beachtung von aiVisible / 🔒 KI-Schloss!).
 */
export class NotesTodoDockApp extends MatrixelDockApp {
  public constructor() {
    super({
      id: 'notes-todo',
      title: 'Notizen & To-Do',
      icon: '📋',
      defaultZone: 'center-right',
      defaultRealm: 'right-column',
      minWidthPx: 340,
      minHeightPx: 260,
    });
  }

  public override gibKiKontext(): IOsFensterKiKontext {
    const categories = loadNotesTodoCategories();
    const visible = categories.filter((c) => c.aiVisible);
    if (categories.length > 0 && visible.length === 0) {
      return {
        appId: this.id,
        titel: this.title,
        icon: this.icon,
        kiGesperrt: true,
        sperrGrund:
          'Alle Notiz- & To-Do-Listen haben aktuell das 🔒 KI-Schloss aktiv („Für KI im Chat sichtbar“ ist ausgeschaltet).',
        zusammenfassung: '',
      };
    }

    const lines: string[] = [];
    for (const cat of visible) {
      const openTodos = cat.todos.filter((t) => !t.done);
      lines.push(`${cat.icon || '📋'} ${cat.name} (${openTodos.length} offen):`);
      for (const todo of openTodos.slice(0, 12)) {
        lines.push(`  - [ ] ${todo.important ? '⭐ ' : ''}${todo.text}`);
      }
      for (const note of cat.notes.filter((n) => !n.archived).slice(0, 4)) {
        lines.push(`  - 📌 ${note.title}: ${(note.content || '').replace(/\s+/g, ' ').slice(0, 140)}`);
      }
    }

    return {
      appId: this.id,
      titel: this.title,
      icon: this.icon,
      kiGesperrt: false,
      zusammenfassung: lines.join('\n').slice(0, 1600) || 'Notizen & To-Do-Board (keine offenen Einträge).',
    };
  }

  public override renderContent({ onCloseCompletely }: OsDockPanelRenderProps): React.ReactNode {
    return (
      <NotesTodoBoardModal
        isOpen={true}
        embeddedStage={true}
        onClose={onCloseCompletely}
        onRequestChatSheet={() => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('matrixel:request-show-chat'));
          }
        }}
      />
    );
  }
}
