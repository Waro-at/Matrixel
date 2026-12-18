import { defaultArchitectureGuard } from '../core/ArchitectureGuard.ts';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { SERVER_DIR, isSameOriginOrLocalKeyRequest, resolveLocalVaultDir } from '../envAndAuth.ts';

export function registerWorkbenchRoutes(app: Express): void {
  // --- Isolated Workbench Database & Code Scanner/Writer (Matrixel OS v2.7.0) ---
  const WORKBENCH_DB_FILENAME = 'workbench-db.json';
  const WORKBENCH_ALLOWED_EXTENSIONS = new Set([
    '.ts',
    '.tsx',
    '.cjs',
    '.mjs',
    '.json',
    '.sh',
    '.css',
    '.html',
  ]);
  const WORKBENCH_IGNORED_DIRS = new Set([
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
  const WORKBENCH_IGNORED_FILES = new Set([
    'package-lock.json',
    'bun.lock',
    'bun.lockb',
    'yarn.lock',
    'pnpm-lock.yaml',
  ]);
  const WORKBENCH_MAX_SCAN_FILES = 2000;
  const WORKBENCH_MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024;

  const isWorkbenchIgnoredDirName = (name: string): boolean => {
    const lower = name.toLowerCase();
    return WORKBENCH_IGNORED_DIRS.has(lower) || lower.startsWith('release');
  };

  const isWorkbenchEligibleFileName = (fileName: string): boolean => {
    const lower = fileName.toLowerCase();
    if (WORKBENCH_IGNORED_FILES.has(lower)) return false;
    if (lower.startsWith('.env') && lower !== '.env.example') return false;
    if (lower.endsWith('.enc.json')) return false;
    if (lower.includes('serviceaccount') && lower.endsWith('.json')) return false;
    const ext = path.extname(lower);
    return WORKBENCH_ALLOWED_EXTENSIONS.has(ext);
  };

  let cachedWorkbenchBackupDir: string | null = null;
  const resolveWorkbenchBackupDir = (): string => {
    if (cachedWorkbenchBackupDir && fs.existsSync(cachedWorkbenchBackupDir)) {
      return cachedWorkbenchBackupDir;
    }
    const homeDir = os.homedir();
    const candidates = [
      path.join(homeDir, 'Matrixel-Tresor', 'workbench-backups'),
      path.join(homeDir, '.config', 'Matrixel', 'workbench-backups'),
      path.join(SERVER_DIR, '.matrixel-local-vault', 'workbench-backups'),
    ];
    for (const dir of candidates) {
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK);
        cachedWorkbenchBackupDir = dir;
        return dir;
      } catch {
        // Try next candidate
      }
    }
    throw new Error('Kein beschreibbarer Backup-Ordner für die Werkbank gefunden.');
  };


  const activeWorkbenchProjectLocks = new Map<string, { holder: string; since: number }>();
  const sanitizeWorkbenchProjectId = (raw: unknown): string => {
    if (typeof raw !== 'string') return 'matrixel-core';
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    return cleaned || 'matrixel-core';
  };
  const resolveWorkbenchTarget = (rawProjectId: unknown) => {
    const vDir = resolveLocalVaultDir();
    const projectId = sanitizeWorkbenchProjectId(rawProjectId);
    if (projectId === 'matrixel-core') {
      return { projectId, isCore: true, dbPath: path.join(vDir, WORKBENCH_DB_FILENAME), projectRoot: path.resolve(SERVER_DIR) };
    }
    const projectRoot = path.join(path.dirname(vDir), 'Projekte', projectId);
    fs.mkdirSync(projectRoot, { recursive: true, mode: 0o700 });
    return { projectId, isCore: false, dbPath: path.join(vDir, `workbench-db__${projectId}.json`), projectRoot };
  };

  // --- Dogfooding-Airbag (Notfall-Wiederherstellung) ---
  app.post('/api/workbench/restore-stable', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Zugriff verweigert.' });
      return;
    }
    try {
      const homeDir = os.homedir();
      const stableRoot = path.join(homeDir, 'Matrixel-Stabil');
      const preferredTarget = path.join(homeDir, 'Matrixel');
      const targetRoot = fs.existsSync(preferredTarget) ? preferredTarget : path.resolve(SERVER_DIR);
      try {
        const rescueRoot = path.join(homeDir, 'Matrixel-Tresor', 'Sicherheitskopien', `vor-notfall-reset-${Date.now()}`);
        fs.mkdirSync(rescueRoot, { recursive: true });
        for (const dirName of ['src', 'server', 'scripts']) {
          const curDir = path.join(targetRoot, dirName);
          if (fs.existsSync(curDir)) {
            const dstDir = path.join(rescueRoot, dirName);
            fs.mkdirSync(dstDir, { recursive: true });
            spawnSync('rsync', ['-a', `${curDir}/`, `${dstDir}/`], { encoding: 'utf8', timeout: 30000 });
          }
        }
        for (const fileName of ['server.ts', 'package.json']) {
          const curFile = path.join(targetRoot, fileName);
          if (fs.existsSync(curFile)) {
            fs.copyFileSync(curFile, path.join(rescueRoot, fileName));
          }
        }
      } catch {}

      const stableDist = path.join(stableRoot, 'dist');
      if (!fs.existsSync(stableDist)) {
        res.status(404).json({
          ok: false,
          error: 'Keine stabile Sicherung unter ~/Matrixel-Stabil/dist gefunden.',
        });
        return;
      }

      const rsyncBaseArgs = ['-a', '--delete', '--exclude=node_modules', '--exclude=.git'];
      for (const dirName of ['src', 'server', 'dist', 'scripts']) {
        const stableDir = path.join(stableRoot, dirName);
        if (!fs.existsSync(stableDir)) continue;
        const targetDir = path.join(targetRoot, dirName);
        fs.mkdirSync(targetDir, { recursive: true });
        const syncRes = spawnSync('rsync', [...rsyncBaseArgs, `${stableDir}/`, `${targetDir}/`], {
          encoding: 'utf8',
          timeout: 60000,
        });
        if (syncRes.status !== 0) {
          res.status(500).json({
            ok: false,
            error: syncRes.stderr?.trim() || `Synchronisation von ${dirName} fehlgeschlagen.`,
          });
          return;
        }
      }
      for (const fileName of ['server.ts', 'package.json']) {
        const stableFile = path.join(stableRoot, fileName);
        if (fs.existsSync(stableFile)) {
          fs.copyFileSync(stableFile, path.join(targetRoot, fileName));
        }
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.',
      });
    }
  });


  const nextUniqueFilePath = (dir: string, baseStem: string, ext: string): { fileName: string; fullPath: string } => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    let seq = 1;
    while (seq < 99999) {
      const num = String(seq).padStart(3, '0');
      const fileName = `${baseStem}-Nr${num}${ext}`;
      const fullPath = path.join(dir, fileName);
      if (!fs.existsSync(fullPath)) return { fileName, fullPath };
      seq += 1;
    }
    const fallback = `${baseStem}-${Date.now()}${ext}`;
    return { fileName: fallback, fullPath: path.join(dir, fallback) };
  };

  const buildCompactProjectZip = (projectRoot: string, targetZipPath: string) => {
    const pyScript = [
      'import os, sys, zipfile',
      'root_dir, out_zip = sys.argv[1], sys.argv[2]',
      "skip_dirs = {'node_modules', 'dist', 'release', '.git', '.gradle', 'build', '.vite', '.cache'}",
      'with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:',
      '  for cur, dirs, files in os.walk(root_dir):',
      '    dirs[:] = [d for d in dirs if d not in skip_dirs and not d.startswith(".wb-") and not d.startswith(".workbench-")]',
      '    for f in files:',
      '      if f.endswith(".AppImage") or f.endswith(".apk") or f.endswith(".tmp") or f.endswith(".bak"): continue',
      '      fp = os.path.join(cur, f)',
      '      if os.path.islink(fp): continue',
      '      try:',
      '        if os.path.getsize(fp) > 8 * 1024 * 1024: continue',
      '        rel = os.path.relpath(fp, root_dir)',
      '        zf.write(fp, rel)',
      '      except Exception: pass',
    ].join('\n');
    const r = spawnSync('python3', ['-c', pyScript, projectRoot, targetZipPath], { encoding: 'utf8', timeout: 60000 });
    if (r.status !== 0 || !fs.existsSync(targetZipPath)) {
      throw new Error(r.stderr || 'Kompakte Quellcode-ZIP konnte nicht gepackt werden.');
    }
  };

  const readProjectVersionLabel = (projectRoot: string, isCore: boolean): string => {
    try {
      const vTs = path.join(projectRoot, 'src', 'version.ts');
      if (fs.existsSync(vTs)) {
        const m = /APP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(fs.readFileSync(vTs, 'utf8'));
        if (m) return 'v' + m[1];
      }
      const pkg = path.join(projectRoot, 'package.json');
      if (fs.existsSync(pkg)) {
        const p = JSON.parse(fs.readFileSync(pkg, 'utf8')) as { version?: string };
        if (p.version) return 'v' + p.version;
      }
    } catch {}
    return isCore ? 'v2.7' : 'v1.0';
  };

  // --- Projekt-Inspektor (Read-Only Suche & Lesen) ---
  app.get('/api/workbench/inspect-ping', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Rejected.' });
      return;
    }
    const wbTarget = resolveWorkbenchTarget(req.query.projectId);
    res.json({ ok: true, projectId: wbTarget.projectId });
  });

  app.post('/api/workbench/inspect-search', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Zugriff verweigert.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        query?: unknown;
        pathFilter?: unknown;
        maxResults?: unknown;
        projectId?: unknown;
      };
      const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
      if (!rawQuery) {
        res.status(400).json({ ok: false, error: 'Suchbegriff (query) fehlt.' });
        return;
      }
      const pathFilterLower =
        typeof body.pathFilter === 'string' ? body.pathFilter.trim().toLowerCase().replace(/^\/+/, '') : '';
      const limit = Math.max(1, Math.min(150, Number(body.maxResults) || 60));
      const wbTarget = resolveWorkbenchTarget(body.projectId);
      const rootDir = wbTarget.projectRoot;
      const listOnly = rawQuery === '*';
      const queryLower = rawQuery.toLowerCase();

      const matchingFiles: string[] = [];
      const hits: Array<{ file: string; line: number; text: string }> = [];
      let totalScannedFiles = 0;

      const walk = (dir: string) => {
        if (totalScannedFiles >= WORKBENCH_MAX_SCAN_FILES) return;
        let entries: fs.Dirent[] = [];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        entries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
          if (totalScannedFiles >= WORKBENCH_MAX_SCAN_FILES) break;
          if (entry.isSymbolicLink()) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (isWorkbenchIgnoredDirName(entry.name)) continue;
            walk(full);
            continue;
          }
          if (!entry.isFile() || !isWorkbenchEligibleFileName(entry.name)) continue;
          const rel = path.relative(rootDir, full).split(path.sep).join('/');
          if (pathFilterLower && !rel.toLowerCase().includes(pathFilterLower)) continue;
          let st: fs.Stats;
          try {
            st = fs.statSync(full);
          } catch {
            continue;
          }
          if (st.size > WORKBENCH_MAX_SINGLE_FILE_BYTES) continue;
          totalScannedFiles += 1;

          if (listOnly) {
            if (matchingFiles.length < 250) matchingFiles.push(rel);
            continue;
          }

          if (rel.toLowerCase().includes(queryLower) && matchingFiles.length < 50) {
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
                hits.push({
                  file: rel,
                  line: i + 1,
                  text: lines[i].trim().slice(0, 220),
                });
                if (hits.length >= limit) break;
              }
            }
          }
        }
      };

      walk(rootDir);
      res.json({
        ok: true,
        totalScannedFiles,
        matchingFiles,
        hits,
        truncated: hits.length >= limit,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Projektsuche fehlgeschlagen.',
      });
    }
  });

  app.post('/api/workbench/inspect-read', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Zugriff verweigert.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        filePath?: unknown;
        startLine?: unknown;
        endLine?: unknown;
        projectId?: unknown;
      };
      const rawRel = typeof body.filePath === 'string' ? body.filePath.trim().replace(/^[./\\]+/, '') : '';
      if (!rawRel) {
        res.status(400).json({ ok: false, error: 'Dateipfad (filePath) fehlt.' });
        return;
      }
      const wbTarget = resolveWorkbenchTarget(body.projectId);
      const rootDir = wbTarget.projectRoot;
      const absPath = path.resolve(rootDir, rawRel);
      if (!absPath.startsWith(rootDir + path.sep)) {
        res.status(403).json({ ok: false, error: 'Pfad außerhalb des Projektordners gesperrt.' });
        return;
      }
      const relClean = path.relative(rootDir, absPath).split(path.sep).join('/');
      const parts = relClean.split('/');
      const fileName = parts[parts.length - 1] || '';
      const dirParts = parts.slice(0, -1);
      if (
        dirParts.some((seg) => isWorkbenchIgnoredDirName(seg)) ||
        !isWorkbenchEligibleFileName(fileName)
      ) {
        res.status(403).json({
          ok: false,
          error: 'Diese Datei ist geschützt oder kein freigegebener Quellcode.',
        });
        return;
      }
      if (!fs.existsSync(absPath)) {
        res.status(404).json({ ok: false, error: `Datei nicht gefunden: ${relClean}` });
        return;
      }
      const st = fs.lstatSync(absPath);
      if (st.isSymbolicLink() || !st.isFile() || st.size > WORKBENCH_MAX_SINGLE_FILE_BYTES) {
        res.status(403).json({ ok: false, error: 'Dateityp oder Dateigröße nicht zulässig.' });
        return;
      }
      const rawContent = fs.readFileSync(absPath, 'utf8');
      const allLines = rawContent.split(/\r?\n/);
      const totalLines = allLines.length;
      const sLine = Math.max(1, Math.min(Math.max(1, totalLines), Math.floor(Number(body.startLine) || 1)));
      const defaultEnd = sLine + 399;
      const requestedEnd = body.endLine !== undefined ? Math.floor(Number(body.endLine) || defaultEnd) : defaultEnd;
      const eLine = Math.min(totalLines, Math.max(sLine, Math.min(requestedEnd, sLine + 1499)));

      const numbered: string[] = [];
      for (let ln = sLine; ln <= eLine; ln++) {
        numbered.push(`${String(ln).padStart(4, ' ')} | ${allLines[ln - 1] ?? ''}`);
      }

      res.json({
        ok: true,
        filePath: relClean,
        totalLines,
        startLine: sLine,
        endLine: eLine,
        content: numbered.join('\n'),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Datei konnte nicht gelesen werden.',
      });
    }
  });

}
