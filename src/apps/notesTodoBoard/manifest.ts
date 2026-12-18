import type { MatrixelAppManifest } from '../../core/apps/AppRegistry';

export const NOTES_TODO_BOARD_MANIFEST: MatrixelAppManifest = {
  id: 'notes-todo-board',
  titel: 'Notizen & To-Do',
  icon: '☑️',
  beschreibung: 'Persönliche Pinwand & Aufgaben-Listen mit E2EE-Sync und KI-Zugriff.',
  version: '1.0.0',
  erlaubteSpalten: ['spalte', 'schublade'],
  rechte: ['data', 'ai'],
  herkunft: 'kern',
};
