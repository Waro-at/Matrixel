import type { NotesTodoCategory } from './notesTodoStorage';

export interface NotesTodoPromptBuildOptions {
  userPrompt?: string;
  modelSupportsTools?: boolean;
  forceFullInjection?: boolean;
}

const BOARD_SIGNAL_MUSTER =
  /\b(todo|to-do|todos|to-dos|aufgabe|aufgaben|notiz|notizen|pinwand|pinnwand|liste|listen|board|roadmap|master-to-do|abhaken|erledigt)\b/i;

const SCHREIB_ANLEITUNG = [
  '[KI-SCHREIB-ZUGRIFF AUF FREIGEGEBENE LISTEN:]',
  'Wenn der Nutzer dich ausdrücklich bittet, in einer der oben sichtbaren Listen Aufgaben zu ergänzen, zu ändern, zu verschieben, zu löschen oder Notizen zu speichern, gib am Ende deiner Antwort für jede Änderung genau EINEN Tag im folgenden Format aus (ACHTUNG: Gib exakt den gewünschten Listennamen in "categoryName" an! Verwechsle niemals persönliche Listen mit Projekt-Listen!):',
  '<board_action>{"type":"add_todo","categoryName":"Exakter Listenname","text":"Aufgabe","description":"Kurzbeschreibung"}</board_action>',
  'Unterstützte Typen:',
  '- "add_todo" (categoryName, text, description?, important?, dueAt? als ISO-String)',
  '- "update_todo" (categoryName, matchText, text?, description?, done?, important?, dueAt?)',
  '- "delete_todo" (categoryName, matchText)',
  '- "move_todo" (fromCategoryName, toCategoryName, matchText)',
  '- "add_note" (categoryName, title, content, color?)',
  '- "delete_note" (categoryName, matchTitle)',
  '=== ENDE NOTIZ- & TO-DO-BOARD ===',
].join('\n');

export function enthaeltNotesTodoSignalwort(userPrompt?: string): boolean {
  if (!userPrompt) return false;
  return BOARD_SIGNAL_MUSTER.test(userPrompt);
}

function baueVolltextSektionen(visible: NotesTodoCategory[]): string {
  const sections: string[] = [];
  for (const cat of visible) {
    const openTodos = cat.todos.filter((t) => !t.done);
    const doneTodos = cat.todos.filter((t) => t.done);
    const sortedNotes = [...cat.notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    if (openTodos.length === 0 && doneTodos.length === 0 && sortedNotes.length === 0) {
      sections.push('### ' + cat.icon + ' ' + cat.name + '\n(Aktuell leer)');
      continue;
    }

    const lines: string[] = ['### ' + cat.icon + ' ' + cat.name];
    if (openTodos.length > 0) {
      lines.push('Offene Aufgaben (To-Dos):');
      for (const t of openTodos) {
        const dueLabel = t.dueAt
          ? ' ⏰ [Termin: ' +
            new Date(t.dueAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) +
            ']'
          : '';
        const descLabel = t.description ? ' — [Kurzbeschreibung: ' + t.description + ']' : '';
        lines.push('- [ ] ' + (t.important ? '⭐ ' : '') + t.text + dueLabel + descLabel);
      }
    }
    if (doneTodos.length > 0) {
      lines.push('Erledigte Aufgaben (' + doneTodos.length + '):');
      for (const t of doneTodos.slice(0, 12)) {
        lines.push('- [x] ' + t.text);
      }
      if (doneTodos.length > 12) {
        lines.push('- ... (+' + (doneTodos.length - 12) + ' weitere erledigt)');
      }
    }
    if (sortedNotes.length > 0) {
      lines.push('Notizen auf der Pinwand:');
      for (const n of sortedNotes) {
        const cleanBody = n.content.trim().replace(/\n{3,}/g, '\n\n');
        lines.push('- ' + (n.pinned ? '📌 ' : '') + '**' + n.title + '**: ' + cleanBody);
      }
    }
    sections.push(lines.join('\n'));
  }
  return sections.join('\n\n');
}

export function baueAktivenNotesTodoPromptBlock(
  categories: NotesTodoCategory[],
  options?: NotesTodoPromptBuildOptions
): string {
  const visible = categories.filter((c) => c.aiVisible);
  if (visible.length === 0) return '';

  const brauchtVolltextFallback =
    Boolean(options?.forceFullInjection) ||
    (options?.modelSupportsTools === false && enthaeltNotesTodoSignalwort(options?.userPrompt));

  if (brauchtVolltextFallback) {
    const volltext = baueVolltextSektionen(visible);
    if (!volltext) return '';
    return [
      '=== AKTIVES NOTIZ- & TO-DO-BOARD (KEYWORD-DIREKTABRUF) ===',
      'Die folgenden Listen sind vom Nutzer mit „🧠 Für KI im Chat sichtbar“ freigegeben:',
      '',
      volltext,
      SCHREIB_ANLEITUNG,
    ].join('\n');
  }

  const kurzIndex = visible
    .map((c) => {
      const offen = c.todos.filter((t) => !t.done).length;
      const wichtig = c.todos.filter((t) => !t.done && t.important).length;
      const notizen = c.notes.length;
      const wichtigInfo = wichtig > 0 ? ' (' + wichtig + ' ⭐)' : '';
      return (
        '• "' +
        c.name +
        '" (' +
        c.icon +
        '): ' +
        offen +
        ' offene To-Dos' +
        wichtigInfo +
        ', ' +
        notizen +
        ' Pinwand-Notizen'
      );
    })
    .join('\n');

  return [
    '=== FREIGEGEBENE NOTIZ- & TO-DO-LISTEN (TOKEN-SPAR-INDEX) ===',
    'Zugriff erlaubt (kein 🔒 Schloss) für folgende Listen:',
    kurzIndex,
    'On-Demand-Lesen: Um konkrete Aufgaben oder Pinwand-Notizen dieser Listen einzusehen, rufe das Tool "lookup_knowledge" mit scope="todos" oder scope="notes" (und optionalem Suchwort oder Listennamen in query, z. B. query="*") auf. Neue Aufgaben/Notizen kannst du auf Wunsch direkt per <board_action> anlegen, ohne vorher den Volltext zu laden.',
    SCHREIB_ANLEITUNG,
  ].join('\n');
}
