import { getFirebaseAuthHeaders } from '../firebase';
import { MappenVerwaltung } from '../modules/skizzenatelier/MappenVerwaltung';
import { loadNotesTodoCategories } from '../services/notesTodoStorage';
import type { InspectorStepCallback } from './projectInspectorTool';

export const LOOKUP_KNOWLEDGE_TOOL_NAME = 'lookup_knowledge';

export function isKnowledgeLookupToolName(name: string | undefined): boolean {
  return name === LOOKUP_KNOWLEDGE_TOOL_NAME;
}

const TOOL_DESCRIPTION =
  'Schlägt gezielt Volltexte im Matrixel Haus-Bibliothekar nach: Über-Gedächtnis-Wissenskarten (memory_db), Modul-READMEs (readmes), freigegebene Pinwand-Notizen (notes), freigegebene To-Do-Listen (todos), Heimat-Dateien ohne 🔒-Schloss (files), Skizzen-Gedankenbücher (sketches) oder Tresor-Chats (chats). Respektiert automatisch jedes 🔒 KI-Schloss.';

export const LOOKUP_KNOWLEDGE_OPENAI_TOOL: Record<string, unknown> = {
  type: 'function',
  function: {
    name: LOOKUP_KNOWLEDGE_TOOL_NAME,
    description: TOOL_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Suchbegriff, Listenname oder Thema (oder "*" für alle Einträge des gewählten Bereichs).',
        },
        scope: {
          type: 'string',
          enum: ['all', 'todos', 'notes', 'memory_db', 'readmes', 'files', 'sketches', 'chats'],
          description: 'Suchbereich im Haus-Bibliothekar (Standard: "all").',
        },
        limit: {
          type: 'number',
          description: 'Maximale Trefferanzahl (Standard: 10, Maximum: 25).',
        },
      },
      required: ['query'],
    },
  },
};

export const LOOKUP_KNOWLEDGE_GEMINI_DECLARATION: Record<string, unknown> = {
  name: LOOKUP_KNOWLEDGE_TOOL_NAME,
  description: TOOL_DESCRIPTION,
  parameters: {
    type: 'OBJECT',
    properties: {
      query: {
        type: 'STRING',
        description:
          'Suchbegriff, Listenname oder Thema (oder "*" für alle Einträge des gewählten Bereichs).',
      },
      scope: {
        type: 'STRING',
        description:
          'Suchbereich: "all", "todos", "notes", "memory_db", "readmes", "files", "sketches" oder "chats".',
      },
      limit: {
        type: 'INTEGER',
        description: 'Maximale Trefferanzahl (Standard: 10, Maximum: 25).',
      },
    },
    required: ['query'],
  },
};

function baueLokalenClientFallback(query: string, scope: string, limit: number): string {
  const woerter = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && w !== '*');

  const treffer: string[] = [];
  const passt = (text: string) =>
    woerter.length === 0 || woerter.some((w) => text.toLowerCase().includes(w));

  if (scope === 'all' || scope === 'todos' || scope === 'notes') {
    const freigegeben = loadNotesTodoCategories().filter((c) => c.aiVisible);
    for (const kat of freigegeben) {
      if (scope === 'all' || scope === 'todos') {
        for (const t of kat.todos) {
          const zeile =
            '[' +
            kat.icon +
            ' ' +
            kat.name +
            '] [' +
            (t.done ? 'x' : ' ') +
            '] ' +
            (t.important ? '⭐ ' : '') +
            t.text +
            (t.description ? ' — ' + t.description : '');
          if (passt(zeile)) treffer.push(zeile);
        }
      }
      if (scope === 'all' || scope === 'notes') {
        for (const n of kat.notes) {
          const zeile = '[' + kat.icon + ' ' + kat.name + ' · Notiz] ' + n.title + ': ' + n.content;
          if (passt(zeile)) treffer.push(zeile.slice(0, 1800));
        }
      }
    }
  }

  if (scope === 'all' || scope === 'sketches') {
    try {
      const mappen = new MappenVerwaltung().laden();
      for (const p of mappen.pages) {
        const zeile = ('[Skizze: ' + p.title + '] ' + (p.myThoughts || '') + ' ' + (p.aiReflection || '')).trim();
        if ((p.myThoughts || p.aiReflection) && passt(zeile)) {
          treffer.push(zeile.slice(0, 1500));
        }
      }
    } catch {}
  }

  const auswahl = treffer.slice(0, limit);
  if (auswahl.length === 0) {
    return 'Keine lokalen freigegebenen Einträge für "' + query + '" (' + scope + ') gefunden.';
  }
  return '📚 Lokaler Haus-Bibliothekar (' + auswahl.length + ' Treffer):\n\n' + auswahl.join('\n\n');
}

export async function executeKnowledgeLookupTool(
  args: Record<string, unknown>,
  callbacks?: InspectorStepCallback
): Promise<string> {
  const query = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : '*';
  const scope = typeof args.scope === 'string' && args.scope.trim() ? args.scope.trim() : 'all';
  const limit = Math.max(1, Math.min(25, typeof args.limit === 'number' ? args.limit : 10));
  const stepId = 'bibliothekar-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const kurzesLabel = query === '*' ? scope : '„' + query.slice(0, 42) + '“ (' + scope + ')';

  callbacks?.onStatus?.('Haus-Bibliothekar schlägt ' + kurzesLabel + ' nach…');
  callbacks?.onStep?.({
    id: stepId,
    label: '📚 Haus-Bibliothekar schlägt nach: ' + kurzesLabel,
    status: 'active',
  });

  try {
    const authHeaders = await getFirebaseAuthHeaders().catch(() => ({}));
    const res = await fetch('/api/memory-db/lookup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Matrixel',
        ...authHeaders,
      },
      body: JSON.stringify({ query, scope, limit }),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      trefferAnzahl?: number;
      bericht?: string;
    } | null;

    if (res.ok && json?.ok && typeof json.bericht === 'string') {
      callbacks?.onStep?.({
        id: stepId,
        label: '📚 Haus-Bibliothekar: ' + (json.trefferAnzahl ?? 0) + ' Treffer für ' + kurzesLabel,
        status: 'done',
      });
      return json.bericht;
    }
  } catch {
    // Offline/APK Fallback unten
  }

  const fallback = baueLokalenClientFallback(query, scope, limit);
  callbacks?.onStep?.({
    id: stepId,
    label: '📚 Haus-Bibliothekar (Lokal): ' + kurzesLabel,
    status: 'done',
  });
  return fallback;
}
