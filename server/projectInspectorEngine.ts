import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import type { FunctionDeclaration } from '@google/genai';
import { SERVER_DIR, resolveLocalVaultDir } from './envAndAuth.ts';

const INSPECTOR_ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.cjs',
  '.mjs',
  '.json',
  '.md',
  '.sh',
  '.css',
  '.html',
]);

const INSPECTOR_IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-server',
  '.git',
  'android',
  '.matrixel-local-vault',
  '.cache',
  '.vite',
  'coverage',
  'build',
]);

const INSPECTOR_IGNORED_FILES = new Set([
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'yarn.lock',
  'pnpm-lock.yaml',
]);

const MAX_SCAN_FILES = 2000;
const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024;

export const PROJECT_INSPECTOR_SERVER_HINT =
  'Projekt-Inspektor (Dirigenten-Lesezugriff auf Matrixel): Du hast schreibgeschützten Live-Zugriff auf den lokalen Projektordner über `search_project_code` (Stichwort- & Dateipfad-Suche) und `read_project_file` (zeilengenaues Lesen echter Projektdateien). WICHTIG: Nutze diese Werkzeuge IMMER zuerst, bevor du Architektur-Fragen zu Matrixel beantwortest, Fehler diagnostizierst oder Code-Änderungen planst – erfinde niemals Dateipfade, Zeilennummern oder Funktionsnamen! Rufe sie NICHT bei alltäglichen Privatgesprächen ohne Bezug zum Code auf. HINWEIS: Das komplette Live-Projekt-Inhaltsverzeichnis (`__REPO_MAP__.md`) ist bereits direkt unten im System-Prompt eingebettet – rufe `read_project_file` nur noch gezielt für konkret benötigte Codedateien auf.';

export const PROJECT_INSPECTOR_SERVER_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_project_code',
    description:
      'Durchsucht den lokalen Matrixel-Quellcode (schreibgeschützt) nach Stichworten, Funktionsnamen, CSS-Klassen oder Dateipfaden. Übergib query="*" um eine Dateiliste zu erhalten.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Suchbegriff im Code oder Dateinamen (oder "*" für Dateiliste).',
        },
        pathFilter: {
          type: Type.STRING,
          description: 'Optionaler Pfad-Filter, z. B. "src/modules/workbench" oder "server/routes".',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Maximale Anzahl der Code-Treffer (Standard: 45, Maximum: 100).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_project_file',
    description:
      'Liest echte Zeilen einer Datei im lokalen Matrixel-Projektordner (schreibgeschützt, mit Zeilennummern). Übergib filePath="__REPO_MAP__.md" für die aktuelle Projekt-Landkarte mit allen Dateipfaden, Zeilenanzahlen und Exports.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        filePath: {
          type: Type.STRING,
          description: 'Relativer Dateipfad im Projekt, z. B. "src/modules/workbench/v2/wbOrchestrator.ts" oder "__REPO_MAP__.md".',
        },
        startLine: {
          type: Type.INTEGER,
          description: 'Startzeile ab 1 (Standard: 1).',
        },
        endLine: {
          type: Type.INTEGER,
          description: 'Endzeile (maximal 1500 Zeilen pro Aufruf, Standard: startLine + 399).',
        },
      },
      required: ['filePath'],
    },
  },
];

export function isServerProjectInspectorTool(name: string | undefined): boolean {
  return name === 'search_project_code' || name === 'read_project_file';
}

function isIgnoredDir(name: string): boolean {
  const lower = name.toLowerCase();
  return INSPECTOR_IGNORED_DIRS.has(lower) || lower.startsWith('release');
}

function isEligibleFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (INSPECTOR_IGNORED_FILES.has(lower)) return false;
  if (lower.startsWith('.env') && lower !== '.env.example') return false;
  if (lower.endsWith('.enc.json') || lower.endsWith('.bak')) return false;
  if (lower.includes('serviceaccount') && lower.endsWith('.json')) return false;
  return INSPECTOR_ALLOWED_EXTENSIONS.has(path.extname(lower));
}

function resolveProjectRoot(rawProjectId?: unknown): string {
  const cleaned =
    typeof rawProjectId === 'string'
      ? rawProjectId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
      : '';
  if (!cleaned || cleaned === 'matrixel-core') {
    return path.resolve(SERVER_DIR);
  }
  const vDir = resolveLocalVaultDir();
  return path.resolve(path.dirname(vDir), 'Projekte', cleaned);
}

let cachedLiveRepoMap: { root: string; generatedAt: number; lines: string[] } | null = null;

function buildLiveRepoMapLines(rootDir: string): string[] {
  const now = Date.now();
  if (cachedLiveRepoMap && cachedLiveRepoMap.root === rootDir && now - cachedLiveRepoMap.generatedAt < 5000) {
    return cachedLiveRepoMap.lines;
  }
  const entriesOut: string[] = [
    '# MATRIXEL LIVE REPO-MAP (echtes Dateisystem)',
    '# Format: Pfad (Zeilen) [⚠️ >600 falls Monolith] — wichtigste Exports',
    '',
  ];
  let scanned = 0;
  const walk = (dir: string) => {
    if (scanned >= MAX_SCAN_FILES) return;
    let list: fs.Dirent[] = [];
    try {
      list = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of list) {
      if (scanned >= MAX_SCAN_FILES) break;
      if (ent.isSymbolicLink()) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (!isIgnoredDir(ent.name)) walk(full);
        continue;
      }
      if (!ent.isFile() || !isEligibleFile(ent.name)) continue;
      let st: fs.Stats;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.size > MAX_SINGLE_FILE_BYTES) continue;
      scanned++;
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      let raw = '';
      try {
        raw = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const lineCount = raw.split(/\r?\n/).length;
      const monolithWarn = lineCount > 600 ? ' ⚠️ >600' : '';
      const exportsFound: string[] = [];
      if (/\.(ts|tsx|js|jsx|mjs)$/.test(ent.name)) {
        const re = /export\s+(?:async\s+)?(?:function|const|class|interface|type|enum)\s+([A-Za-z0-9_]+)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(raw)) !== null && exportsFound.length < 10) {
          exportsFound.push(m[1]);
        }
      }
      const expSuffix = exportsFound.length > 0 ? ` — Exports: ${exportsFound.join(', ')}` : '';
      entriesOut.push(`- ${rel} (${lineCount} Z.${monolithWarn})${expSuffix}`);
    }
  };
  walk(rootDir);
  cachedLiveRepoMap = { root: rootDir, generatedAt: now, lines: entriesOut };
  return entriesOut;
}

export class ProjectInspectorPromptContext {
  private readonly resolvedRoot: string;

  constructor(rootDir: string) {
    this.resolvedRoot = path.resolve(rootDir);
  }

  public async buildSystemPromptBlock(): Promise<string> {
    try {
      const mapLines = await buildLiveRepoMapLines(this.resolvedRoot);
      return [
        PROJECT_INSPECTOR_SERVER_HINT,
        '',
        '=== LIVE PROJEKT-INHALTSVERZEICHNIS (__REPO_MAP__.md) ===',
        ...mapLines,
        '=== ENDE PROJEKT-INHALTSVERZEICHNIS ===',
      ].join('\n');
    } catch {
      return PROJECT_INSPECTOR_SERVER_HINT;
    }
  }
}

export async function buildProjectInspectorServerPromptBlock(rootDir: string): Promise<string> {
  return new ProjectInspectorPromptContext(rootDir).buildSystemPromptBlock();
}

export function executeServerProjectInspector(
  toolName: string,
  args: Record<string, unknown>,
  rawProjectId?: unknown
): { stepLabel: string; stepDetail?: string; ok: boolean; output: string } {
  const rootDir = resolveProjectRoot(rawProjectId);

  if (toolName === 'search_project_code') {
    const rawQuery = typeof args.query === 'string' ? args.query.trim() : '';
    if (!rawQuery) {
      return {
        stepLabel: '🔎 Projektsuche fehlgeschlagen (leerer Suchbegriff)',
        ok: false,
        output: 'Fehler: Suchbegriff (query) fehlt.',
      };
    }
    const pathFilterLower =
      typeof args.pathFilter === 'string' ? args.pathFilter.trim().toLowerCase().replace(/^\/+/, '') : '';
    const limit = Math.max(1, Math.min(100, Number(args.maxResults) || 45));
    const listOnly = rawQuery === '*';
    const queryLower = rawQuery.toLowerCase();
    const labelQuery = listOnly ? 'Dateiverzeichnis' : `„${rawQuery.slice(0, 48)}“`;

    const matchingFiles: string[] = [];
    const hits: Array<{ file: string; line: number; text: string }> = [];
    let totalScannedFiles = 0;

    const walk = (dir: string) => {
      if (totalScannedFiles >= MAX_SCAN_FILES) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (totalScannedFiles >= MAX_SCAN_FILES) break;
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!isIgnoredDir(entry.name)) walk(full);
          continue;
        }
        if (!entry.isFile() || !isEligibleFile(entry.name)) continue;
        const rel = path.relative(rootDir, full).split(path.sep).join('/');
        if (pathFilterLower && !rel.toLowerCase().includes(pathFilterLower)) continue;
        let st: fs.Stats;
        try {
          st = fs.statSync(full);
        } catch {
          continue;
        }
        if (st.size > MAX_SINGLE_FILE_BYTES) continue;
        totalScannedFiles++;

        if (listOnly) {
          if (matchingFiles.length < 350) matchingFiles.push(rel);
          continue;
        }
        if (rel.toLowerCase().includes(queryLower) && matchingFiles.length < 60) {
          matchingFiles.push(rel);
        }
        if (hits.length < limit) {
          let content = '';
          try {
            content = fs.readFileSync(full, 'utf8');
          } catch {
            continue;
          }
          if (!content.toLowerCase().includes(queryLower)) continue;
          const lines = content.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(queryLower)) {
              hits.push({ file: rel, line: i + 1, text: lines[i].trim().slice(0, 220) });
              if (hits.length >= limit) break;
            }
          }
        }
      }
    };

    walk(rootDir);
    const out: string[] = [
      `Suchergebnis für "${rawQuery}" (geprüfte Dateien: ${totalScannedFiles}):`,
    ];
    if (matchingFiles.length > 0) {
      out.push(`\nPassende Dateipfade (${matchingFiles.length}):`);
      for (const f of matchingFiles) out.push(`  - ${f}`);
    }
    if (hits.length > 0) {
      out.push(`\nCode-Zeilen (${hits.length}${hits.length >= limit ? ', gekürzt' : ''}):`);
      for (const h of hits) out.push(`  ${h.file}:${h.line}: ${h.text}`);
    }
    if (matchingFiles.length === 0 && hits.length === 0) {
      out.push('Keine Treffer gefunden.');
    }
    return {
      stepLabel: `🔎 Späher: ${hits.length} Code-Treffer, ${matchingFiles.length} Dateipfade für ${labelQuery}`,
      ...(pathFilterLower ? { stepDetail: `Filter: ${pathFilterLower}` } : {}),
      ok: true,
      output: out.join('\n'),
    };
  }

  if (toolName === 'read_project_file') {
    const rawRel = typeof args.filePath === 'string' ? args.filePath.trim().replace(/^[./\\]+/, '') : '';
    if (!rawRel) {
      return {
        stepLabel: '📖 Lesezugriff fehlgeschlagen (Dateipfad fehlt)',
        ok: false,
        output: 'Fehler: Dateipfad (filePath) fehlt.',
      };
    }

    let allLines: string[];
    let displayPath = rawRel;

    if (rawRel === '__REPO_MAP__.md') {
      allLines = buildLiveRepoMapLines(rootDir);
    } else {
      const absPath = path.resolve(rootDir, rawRel);
      if (!absPath.startsWith(rootDir + path.sep)) {
        return {
          stepLabel: `📖 Gesperrter Pfad: ${rawRel}`,
          ok: false,
          output: 'Fehler: Pfad außerhalb des Projektordners gesperrt.',
        };
      }
      const relClean = path.relative(rootDir, absPath).split(path.sep).join('/');
      displayPath = relClean;
      const parts = relClean.split('/');
      const fileName = parts[parts.length - 1] || '';
      const dirParts = parts.slice(0, -1);
      if (dirParts.some((seg) => isIgnoredDir(seg)) || !isEligibleFile(fileName)) {
        return {
          stepLabel: `📖 Geschützte Datei: ${relClean}`,
          ok: false,
          output: 'Fehler: Diese Datei ist geschützt oder kein freigegebener Quellcode.',
        };
      }
      if (!fs.existsSync(absPath)) {
        return {
          stepLabel: `📖 Nicht gefunden: ${relClean}`,
          ok: false,
          output: `Fehler: Datei nicht gefunden: ${relClean}`,
        };
      }
      const st = fs.lstatSync(absPath);
      if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_SINGLE_FILE_BYTES) {
        return {
          stepLabel: `📖 Unzulässige Datei: ${relClean}`,
          ok: false,
          output: 'Fehler: Dateityp oder Dateigröße nicht zulässig.',
        };
      }
      allLines = fs.readFileSync(absPath, 'utf8').split(/\r?\n/);
    }

    const totalLines = allLines.length;
    const sLine = Math.max(1, Math.min(Math.max(1, totalLines), Math.floor(Number(args.startLine) || 1)));
    const defaultEnd = sLine + 399;
    const requestedEnd = args.endLine !== undefined ? Math.floor(Number(args.endLine) || defaultEnd) : defaultEnd;
    const eLine = Math.min(totalLines, Math.max(sLine, Math.min(requestedEnd, sLine + 1499)));

    const numbered: string[] = [];
    for (let ln = sLine; ln <= eLine; ln++) {
      numbered.push(`${String(ln).padStart(4, ' ')} | ${allLines[ln - 1] ?? ''}`);
    }

    return {
      stepLabel: `📖 Gelesen: ${displayPath} (Zeilen ${sLine}–${eLine} von ${totalLines})`,
      ok: true,
      output: [
        `DATEI: ${displayPath} (Zeilen ${sLine}–${eLine} von insgesamt ${totalLines} Zeilen)`,
        numbered.join('\n'),
      ].join('\n'),
    };
  }

  return {
    stepLabel: `Unbekanntes Tool: ${toolName}`,
    ok: false,
    output: `Unbekanntes Inspektor-Tool: ${toolName}`,
  };
}
