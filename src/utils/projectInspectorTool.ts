import { getFirebaseAuthHeaders } from '../firebase';

export interface InspectorStepCallback {
  onStatus?: (status: string) => void;
  onStep?: (step: {
    id: string;
    label: string;
    detail?: string;
    status: 'active' | 'done' | 'error';
  }) => void;
}

export const PROJECT_INSPECTOR_SYSTEM_HINT =
  'Projekt-Inspektor (Dirigenten-Lesezugriff auf Matrixel): Du hast schreibgeschützten Live-Zugriff auf den lokalen Projektordner über `search_project_code` (Stichwort- & Dateipfad-Suche) und `read_project_file` (zeilengenaues Lesen echter Projektdateien). WICHTIG: Nutze diese Werkzeuge IMMER zuerst, bevor du Architektur-Fragen zu Matrixel beantwortest, Fehler diagnostizierst oder einen Bauplan für die Werkbank schreibst – erfinde niemals Dateipfade, Zeilennummern oder Funktionsnamen! Rufe sie NICHT bei alltäglichen Privatgesprächen ohne Bezug zum Matrixel-Code auf. TIPP: Rufe bei Architektur-/Planungsfragen zuerst read_project_file mit filePath="__REPO_MAP__.md" (startLine=1, endLine=500) auf – diese automatisch nach jedem Werkbank-Lauf aktualisierte Projekt-Landkarte zeigt dir sofort alle Dateien, Zeilenanzahlen und exportierten Funktionen/Komponenten auf einen Blick! VERBINDLICHE HAUSGESETZE FÜR JEDEN BAUPLAN: (1) Immer kleine modulare Einzeldateien planen statt Großdateien aufzublähen, (2) keine Sprach-Konstanten im Code – nur je 1 Datei src/i18n/locales/de.json & en.json, (3) bestehendes Design strikt beibehalten, sofern nicht ausdrücklich Design-Modus gewünscht ist.';

export const PROJECT_INSPECTOR_OPENAI_TOOLS: Array<Record<string, unknown>> = [
  {
    type: 'function',
    function: {
      name: 'search_project_code',
      description:
        'Durchsucht den lokalen Matrixel-Quellcode (schreibgeschützt) nach Stichworten, Funktionsnamen, CSS-Klassen oder Dateipfaden. Übergib query="*" um eine Dateiliste zu erhalten.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Suchbegriff im Code oder Dateinamen (z. B. "resolveTierModelAndProfile" oder "*" für Dateiliste).',
          },
          pathFilter: {
            type: 'string',
            description:
              'Optionaler Pfad-Filter, z. B. "src/modules/workbench" oder "Easel".',
          },
          maxResults: {
            type: 'number',
            description: 'Maximale Anzahl der Code-Treffer (Standard: 40, Maximum: 80).',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_project_file',
      description:
        'Liest echte Zeilen einer Datei im lokalen Matrixel-Projektordner (schreibgeschützt, mit Zeilennummern). Ideal zum Prüfen von Code vor einem Werkbank-Bauplan. TIPP: Rufe bei Architektur-/Planungsfragen zuerst read_project_file mit filePath="__REPO_MAP__.md" (startLine=1, endLine=500) auf – diese automatisch nach jedem Werkbank-Lauf aktualisierte Projekt-Landkarte zeigt dir sofort alle Dateien, Zeilenanzahlen und exportierten Funktionen/Komponenten auf einen Blick!',
      parameters: {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description:
              'Relativer Dateipfad im Projekt, z. B. "src/modules/workbench/v2/wbOrchestrator.ts".',
          },
          startLine: {
            type: 'number',
            description: 'Startzeile ab 1 (Standard: 1).',
          },
          endLine: {
            type: 'number',
            description: 'Endzeile (maximal 1500 Zeilen pro Aufruf, Standard: startLine + 399).',
          },
        },
        required: ['filePath'],
      },
    },
  },
];

export const PROJECT_INSPECTOR_STORAGE_KEY = 'matrixel_project_inspector_enabled';

export function isProjectInspectorEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(PROJECT_INSPECTOR_STORAGE_KEY);
    if (raw === null) return false;
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

export function setProjectInspectorEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROJECT_INSPECTOR_STORAGE_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(
      new CustomEvent('matrixel:project-inspector-changed', { detail: { enabled } })
    );
  } catch {
    // Ignore storage errors
  }
}

export const PROJECT_INSPECTOR_GEMINI_DECLARATIONS: Array<Record<string, unknown>> = [
  {
    name: 'search_project_code',
    description:
      'Durchsucht den lokalen Matrixel-Quellcode (schreibgeschützt) nach Stichworten, Funktionsnamen, CSS-Klassen oder Dateipfaden. Übergib query="*" um eine Dateiliste zu erhalten.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Suchbegriff im Code oder Dateinamen (oder "*" für Dateiliste).',
        },
        pathFilter: {
          type: 'STRING',
          description: 'Optionaler Pfad-Filter, z. B. "src/modules/workbench".',
        },
        maxResults: {
          type: 'INTEGER',
          description: 'Maximale Anzahl der Code-Treffer (Standard: 40, Maximum: 80).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_project_file',
    description:
      'Liest echte Zeilen einer Datei im lokalen Matrixel-Projektordner (schreibgeschützt, mit Zeilennummern). Übergib filePath="__REPO_MAP__.md" für die Projekt-Landkarte.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: {
          type: 'STRING',
          description: 'Relativer Dateipfad im Projekt, z. B. "src/modules/workbench/v2/wbOrchestrator.ts".',
        },
        startLine: {
          type: 'INTEGER',
          description: 'Startzeile ab 1 (Standard: 1).',
        },
        endLine: {
          type: 'INTEGER',
          description: 'Endzeile (maximal 1500 Zeilen pro Aufruf, Standard: startLine + 399).',
        },
      },
      required: ['filePath'],
    },
  },
];

export function isProjectInspectorToolName(name: string): boolean {
  return name === 'search_project_code' || name === 'read_project_file';
}

let cachedInspectorAvailable: { ok: boolean; checkedAt: number } | null = null;

import { isNativeApp } from '../services/secureKeyStore';
import { loadWorkbenchDb, MATRIXEL_CORE_WORKBENCH_ID, buildRepoMapMarkdown } from '../modules/workbench/workbenchDb';

async function loadMirrorSources() {
  const db = await loadWorkbenchDb(MATRIXEL_CORE_WORKBENCH_ID);
  return db.sources.filter((s) => s.isLatest);
}

export async function probeWorkbenchInspectorAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!isNativeApp()) return true;
  const now = Date.now();
  if (cachedInspectorAvailable && now - cachedInspectorAvailable.checkedAt < 30_000) {
    return cachedInspectorAvailable.ok;
  }
  try {
    const authHeaders = await getFirebaseAuthHeaders().catch(() => ({}));
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 1800);
    const res = await fetch('/api/workbench/inspect-ping', {
      method: 'GET',
      headers: { 'X-Requested-With': 'Matrixel', ...authHeaders },
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      if (isNativeApp()) {
        const mirror = await loadMirrorSources().catch(() => []);
        if (mirror.length > 0) {
          cachedInspectorAvailable = { ok: true, checkedAt: now };
          return true;
        }
      }
      cachedInspectorAvailable = { ok: false, checkedAt: now };
      return false;
    }
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    const ok = Boolean(data?.ok);
    cachedInspectorAvailable = { ok, checkedAt: now };
    return ok;
  } catch {
    if (isNativeApp()) {
      const mirror = await loadMirrorSources().catch(() => []);
      if (mirror.length > 0) {
        cachedInspectorAvailable = { ok: true, checkedAt: now };
        return true;
      }
    }
    cachedInspectorAvailable = { ok: false, checkedAt: now };
    return false;
  }
}

async function searchInMirror(query: string, pathFilter: string, maxResults: number) {
  const mirror = await loadMirrorSources();
  let filtered = mirror;
  if (pathFilter) {
    const pf = pathFilter.toLowerCase();
    filtered = filtered.filter(s => s.filePath.toLowerCase().includes(pf));
  }
  
  const matchingFiles: string[] = [];
  const hits: Array<{ file: string; line: number; text: string }> = [];
  const isListOnly = query === '*' || !query;
  const qLower = query.toLowerCase();
  const maxHits = Math.min(80, Math.max(1, maxResults));
  
  for (const s of filtered) {
    if (isListOnly) {
      matchingFiles.push(s.filePath);
      if (matchingFiles.length >= maxResults * 4) break;
      continue;
    }
    
    if (s.filePath.toLowerCase().includes(qLower)) {
      matchingFiles.push(s.filePath);
    }
    
    if (hits.length < maxHits) {
      const lines = s.rawCode.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(qLower)) {
          hits.push({ file: s.filePath, line: i + 1, text: lines[i].trim().slice(0, 220) });
          if (hits.length >= maxHits) break;
        }
      }
    }
  }
  
  return {
    ok: true,
    matchingFiles: matchingFiles.sort(),
    hits,
    totalScannedFiles: mirror.length,
    truncated: hits.length >= maxHits,
    isMirror: true
  };
}

async function readFromMirror(filePath: string, startLine: number, endLine?: number) {
  const mirror = await loadMirrorSources();
  const normPath = filePath.replace(/^\.?\//, '');
  let found = mirror.find(s => s.filePath === normPath);
  if (!found) {
    const suffixes = mirror.filter(s => s.filePath.endsWith(normPath));
    if (suffixes.length === 1) found = suffixes[0];
  }
  if (!found) throw new Error("File not found in mirror");
  
  const lines = found.rawCode.split(/\r?\n/);
  const totalLines = lines.length;
  const s = Math.max(1, startLine);
  const e = Math.min(totalLines, endLine ?? (s + 399));
  const maxLines = 1500;
  const actualEnd = Math.min(e, s + maxLines - 1);
  
  const content = lines.slice(s - 1, actualEnd).map((l, idx) => `${String(s + idx).padStart(4, ' ')} | ${l}`).join('\n');
  
  return {
    ok: true,
    filePath: found.filePath,
    totalLines,
    startLine: s,
    endLine: actualEnd,
    content,
    isMirror: true
  };
}

export async function executeProjectInspectorTool(
  toolName: string,
  args: Record<string, unknown>,
  callbacks?: InspectorStepCallback
): Promise<string> {
  const stepId = `inspector-${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const authHeaders = await getFirebaseAuthHeaders().catch(() => ({}));

  if (toolName === 'search_project_code') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const pathFilter = typeof args.pathFilter === 'string' ? args.pathFilter.trim() : '';
    const maxResults = typeof args.maxResults === 'number' ? args.maxResults : 40;
    const labelQuery = query === '*' ? 'Dateiverzeichnis' : `„${query.slice(0, 48)}“`;

    callbacks?.onStatus?.(`Späher durchsucht Projekt nach ${labelQuery}…`);
    callbacks?.onStep?.({
      id: stepId,
      label: `🔎 Späher sucht im Projektcode: ${labelQuery}`,
      ...(pathFilter ? { detail: `Filter: ${pathFilter}` } : {}),
      status: 'active',
    });

    try {
      const res = await fetch('/api/workbench/inspect-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel', ...authHeaders },
        body: JSON.stringify({ query, pathFilter, maxResults }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        matchingFiles?: string[];
        hits?: Array<{ file: string; line: number; text: string }>;
        totalScannedFiles?: number;
        truncated?: boolean;
      } | null;

      let finalJson = json;
      if (!res.ok || !json?.ok) {
        if (isNativeApp()) {
          const fallback = await searchInMirror(query, pathFilter, maxResults).catch(() => null);
          if (fallback) finalJson = fallback;
        }
      }

      if (!finalJson || !finalJson.ok) {
        const errMsg = finalJson?.error || `HTTP ${res.status}`;
        callbacks?.onStep?.({
          id: stepId,
          label: `🔎 Projektsuche fehlgeschlagen (${errMsg})`,
          status: 'error',
        });
        return `Fehler bei search_project_code: ${errMsg}`;
      }

      const files = finalJson.matchingFiles ?? [];
      const hits = finalJson.hits ?? [];
      callbacks?.onStep?.({
        id: stepId,
        label: `🔎 Späher: ${hits.length} Code-Treffer, ${files.length} Dateipfade für ${labelQuery}`,
        status: 'done',
      });

      const out: string[] = [
        `Suchergebnis für "${query}" (geprüfte Dateien: ${finalJson.totalScannedFiles ?? 0})${(finalJson as any).isMirror ? ` (aus synchronisiertem Projekt-Spiegel, ${(finalJson as any).totalScannedFiles} Dateien)` : ''}:`,
      ];
      if (files.length > 0) {
        out.push(`\nPassende Dateipfade (${files.length}):`);
        for (const f of files) out.push(`  - ${f}`);
      }
      if (hits.length > 0) {
        out.push(`\nCode-Zeilen (${hits.length}${finalJson.truncated ? ', gekürzt' : ''}):`);
        for (const h of hits) {
          out.push(`  ${h.file}:${h.line}: ${h.text}`);
        }
      }
      if (files.length === 0 && hits.length === 0) {
        out.push('Keine Treffer gefunden.');
      }
      return out.join('\n');
    } catch (err) {
      if (isNativeApp()) {
        try {
          const fallback = await searchInMirror(query, pathFilter, maxResults);
          if (fallback && fallback.ok) {
            const files = fallback.matchingFiles ?? [];
            const hits = fallback.hits ?? [];
            callbacks?.onStep?.({
              id: stepId,
              label: `🔎 Späher: ${hits.length} Code-Treffer, ${files.length} Dateipfade für ${labelQuery} (Offline)`,
              status: 'done',
            });
            const out: string[] = [
              `Suchergebnis für "${query}" (geprüfte Dateien: ${fallback.totalScannedFiles ?? 0}) (aus synchronisiertem Projekt-Spiegel, ${fallback.totalScannedFiles} Dateien):`,
            ];
            if (files.length > 0) {
              out.push(`\nPassende Dateipfade (${files.length}):`);
              for (const f of files) out.push(`  - ${f}`);
            }
            if (hits.length > 0) {
              out.push(`\nCode-Zeilen (${hits.length}${fallback.truncated ? ', gekürzt' : ''}):`);
              for (const h of hits) {
                out.push(`  ${h.file}:${h.line}: ${h.text}`);
              }
            }
            if (files.length === 0 && hits.length === 0) {
              out.push('Keine Treffer gefunden.');
            }
            return out.join('\n');
          }
        } catch {}
      }
      const msg = err instanceof Error ? err.message : String(err);
      callbacks?.onStep?.({
        id: stepId,
        label: `🔎 Projektsuche nicht erreichbar`,
        status: 'error',
      });
      return `Projekt-Inspektor nicht erreichbar: ${msg}`;
    }
  }

  if (toolName === 'read_project_file') {
    const filePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
    const startLine = typeof args.startLine === 'number' ? args.startLine : 1;
    const endLine = typeof args.endLine === 'number' ? args.endLine : undefined;

    callbacks?.onStatus?.(`Dirigent liest ${filePath}…`);
    callbacks?.onStep?.({
      id: stepId,
      label: `📖 Dirigent liest ${filePath}`,
      detail: endLine ? `Zeilen ${startLine}–${endLine}` : `ab Zeile ${startLine}`,
      status: 'active',
    });

    try {
      if (filePath.replace(/^\.?\//, '') === '__REPO_MAP__.md') {
        const mirror = await loadMirrorSources();
        let mapSource = mirror.find(s => s.filePath === '__REPO_MAP__.md');
        if (!mapSource) {
          const mapMd = buildRepoMapMarkdown(mirror);
          mapSource = { filePath: '__REPO_MAP__.md', rawCode: mapMd } as any;
        }
        const lines = mapSource!.rawCode.split(/\r?\n/);
        const totalLines = lines.length;
        const s = Math.max(1, startLine);
        const e = Math.min(totalLines, endLine ?? (s + 399));
        const actualEnd = Math.min(e, s + 1500 - 1);
        const content = lines.slice(s - 1, actualEnd).map((l, idx) => `${String(s + idx).padStart(4, ' ')} | ${l}`).join('\n');
        
        callbacks?.onStep?.({
          id: stepId,
          label: `📖 Gelesen: __REPO_MAP__.md (Zeilen ${s}–${actualEnd} von ${totalLines})`,
          status: 'done',
        });
        return [
          `DATEI: __REPO_MAP__.md (Zeilen ${s}–${actualEnd} von insgesamt ${totalLines} Zeilen · Projekt-Spiegel)`,
          content,
        ].join('\n');
      }

      const res = await fetch('/api/workbench/inspect-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Matrixel', ...authHeaders },
        body: JSON.stringify({ filePath, startLine, ...(endLine ? { endLine } : {}) }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        filePath?: string;
        totalLines?: number;
        startLine?: number;
        endLine?: number;
        content?: string;
      } | null;

      let finalJson = json;
      if (!res.ok || !json?.ok) {
        if (isNativeApp()) {
          const fallback = await readFromMirror(filePath, startLine, endLine).catch(() => null);
          if (fallback) finalJson = fallback;
        }
      }

      if (!finalJson || !finalJson.ok) {
        const errMsg = finalJson?.error || `HTTP ${res.status}`;
        callbacks?.onStep?.({
          id: stepId,
          label: `📖 Datei konnte nicht gelesen werden: ${filePath}`,
          detail: errMsg,
          status: 'error',
        });
        return `Fehler beim Lesen von "${filePath}": ${errMsg}`;
      }

      callbacks?.onStep?.({
        id: stepId,
        label: `📖 Gelesen: ${finalJson.filePath} (Zeilen ${finalJson.startLine}–${finalJson.endLine} von ${finalJson.totalLines})`,
        status: 'done',
      });

      return [
        `DATEI: ${finalJson.filePath} (Zeilen ${finalJson.startLine}–${finalJson.endLine} von insgesamt ${finalJson.totalLines} Zeilen${(finalJson as any).isMirror ? ' · Projekt-Spiegel' : ''})`,
        finalJson.content ?? '',
      ].join('\n');
    } catch (err) {
      if (isNativeApp()) {
        try {
          const fallback = await readFromMirror(filePath, startLine, endLine);
          if (fallback && fallback.ok) {
            callbacks?.onStep?.({
              id: stepId,
              label: `📖 Gelesen: ${fallback.filePath} (Zeilen ${fallback.startLine}–${fallback.endLine} von ${fallback.totalLines}) (Offline)`,
              status: 'done',
            });
            return [
              `DATEI: ${fallback.filePath} (Zeilen ${fallback.startLine}–${fallback.endLine} von insgesamt ${fallback.totalLines} Zeilen · Projekt-Spiegel)`,
              fallback.content ?? '',
            ].join('\n');
          }
        } catch {}
      }
      const msg = err instanceof Error ? err.message : String(err);
      callbacks?.onStep?.({
        id: stepId,
        label: `📖 Lesezugriff fehlgeschlagen: ${filePath}`,
        status: 'error',
      });
      return `Projekt-Inspektor Fehler bei "${filePath}": ${msg}`;
    }
  }

  return `Unbekanntes Inspektor-Tool: ${toolName}`;
}
