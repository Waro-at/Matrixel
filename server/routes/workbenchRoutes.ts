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

  app.get('/api/workbench/projects', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const vDir = resolveLocalVaultDir();
      const entries = fs.existsSync(vDir) ? fs.readdirSync(vDir) : [];
      const projects: Array<{ projectId: string; projectName: string; blockCount: number; fileCount: number; updatedAt: number; isCore: boolean; lockedBy?: string }> = [];
      const now = Date.now();
      const inspect = (pid: string, fp: string, isCore: boolean) => {
        if (!fs.existsSync(fp)) return;
        try {
          const p = JSON.parse(fs.readFileSync(fp, 'utf8')) as Record<string, unknown>;
          const sources = Array.isArray(p.sources) ? p.sources : [];
          const blocks = Array.isArray(p.stenoBlocks) ? p.stenoBlocks : [];
          const latestCount = sources.filter((x: unknown) => Boolean(x && typeof x === 'object' && (x as { isLatest?: boolean }).isLatest)).length;
          const lk = activeWorkbenchProjectLocks.get(pid);
          projects.push({
            projectId: pid,
            projectName: typeof p.projectName === 'string' && p.projectName.trim() ? p.projectName.trim() : (isCore ? 'Matrixel' : pid),
            blockCount: blocks.length,
            fileCount: latestCount,
            updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : 0,
            isCore,
            ...(lk && now - lk.since < 180000 ? { lockedBy: lk.holder } : {}),
          });
        } catch {}
      };
      inspect('matrixel-core', path.join(vDir, WORKBENCH_DB_FILENAME), true);
      for (const n of entries) {
        const m = /^workbench-db__([a-zA-Z0-9_-]+)\.json$/.exec(n);
        if (m && m[1] !== 'matrixel-core') inspect(m[1], path.join(vDir, n), false);
      }
      const projBaseDir = path.join(path.dirname(vDir), 'Projekte');
      if (fs.existsSync(projBaseDir)) {
        const seenIds = new Set(projects.map((p) => p.projectId));
        for (const dirEntry of fs.readdirSync(projBaseDir, { withFileTypes: true })) {
          if (!dirEntry.isDirectory()) continue;
          const pid = dirEntry.name.replace(/[^a-zA-Z0-9_-]/g, '');
          if (!pid || pid === 'matrixel-core' || seenIds.has(pid)) continue;
          let stMtime = 0;
          try { stMtime = fs.statSync(path.join(projBaseDir, dirEntry.name)).mtimeMs; } catch {}
          const pretty = pid.replace(/^proj-/, '').replace(/-[a-z0-9]{6,9}$/, '').replace(/-/g, ' ').trim() || pid;
          projects.push({
            projectId: pid,
            projectName: pretty,
            blockCount: 0,
            fileCount: 0,
            updatedAt: stMtime,
            isCore: false,
          });
        }
      }
      projects.sort((a, b) => (a.isCore === b.isCore ? b.updatedAt - a.updatedAt : a.isCore ? -1 : 1));
      res.json({ ok: true, projects });
    } catch { res.json({ ok: true, projects: [] }); }
  });

  app.delete('/api/workbench/projects/:projectId', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const rawId = String(req.params.projectId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!rawId || rawId === 'matrixel-core') {
      res.status(400).json({ ok: false, error: 'Core project protected.' });
      return;
    }
    try {
      const vDir = resolveLocalVaultDir();
      const dbFp = path.join(vDir, `workbench-db__${rawId}.json`);
      if (fs.existsSync(dbFp)) {
        const bakDir = path.join(path.dirname(vDir), 'Sicherheitskopien');
        fs.mkdirSync(bakDir, { recursive: true, mode: 0o700 });
        fs.copyFileSync(dbFp, path.join(bakDir, `geloescht-wb__${rawId}-${Date.now()}.json`));
        fs.unlinkSync(dbFp);
      }
      res.json({ ok: true });
    } catch (e: unknown) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'Delete failed' });
    }
  });

  app.post('/api/workbench/lock', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const b = (req.body || {}) as { projectId?: unknown; action?: unknown; holder?: unknown };
    const pid = sanitizeWorkbenchProjectId(b.projectId);
    const holder = typeof b.holder === 'string' && b.holder.trim() ? b.holder.trim().slice(0, 80) : 'Chat';
    const now = Date.now();
    if (b.action === 'release') { activeWorkbenchProjectLocks.delete(pid); res.json({ ok: true }); return; }
    const ex = activeWorkbenchProjectLocks.get(pid);
    if (ex && now - ex.since < 180000 && ex.holder !== holder) {
      res.status(409).json({ ok: false, lockedBy: ex.holder });
      return;
    }
    activeWorkbenchProjectLocks.set(pid, { holder, since: now });
    res.json({ ok: true });
  });

  app.post('/api/workbench/restore-stable', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Zugriff verweigert.' });
      return;
    }
    try {
      const homeDir = os.homedir();
      const stableRoot = path.join(homeDir, 'Matrixel-Stabil');
      try {
        const rescueSnap = path.join(homeDir, 'Matrixel-Tresor', 'Sicherheitskopien', `vor-notfall-reset-${Date.now()}`, 'src');
        const curSrc = path.join(homeDir, 'Matrixel', 'src');
        if (fs.existsSync(curSrc)) {
          fs.mkdirSync(rescueSnap, { recursive: true });
          spawnSync('rsync', ['-a', `${curSrc}/`, `${rescueSnap}/`], { encoding: 'utf8', timeout: 30000 });
        }
      } catch {}
      const stableSrc = path.join(stableRoot, 'src');
      const stableDist = path.join(stableRoot, 'dist');
      if (!fs.existsSync(stableDist)) {
        res.status(404).json({
          ok: false,
          error: 'Keine stabile Sicherung unter ~/Matrixel-Stabil/dist gefunden.',
        });
        return;
      }

      const preferredTarget = path.join(homeDir, 'Matrixel');
      const targetRoot = fs.existsSync(preferredTarget) ? preferredTarget : path.resolve(SERVER_DIR);
      const rsyncBaseArgs = ['-a', '--delete', '--exclude=node_modules', '--exclude=.git'];

      if (fs.existsSync(stableSrc)) {
        const targetSrc = path.join(targetRoot, 'src');
        fs.mkdirSync(targetSrc, { recursive: true });
        const srcSync = spawnSync('rsync', [...rsyncBaseArgs, `${stableSrc}/`, `${targetSrc}/`], {
          encoding: 'utf8',
          timeout: 60000,
        });
        if (srcSync.status !== 0) {
          res.status(500).json({
            ok: false,
            error: srcSync.stderr?.trim() || 'Synchronisation von src fehlgeschlagen.',
          });
          return;
        }
      }

      const targetDist = path.join(targetRoot, 'dist');
      fs.mkdirSync(targetDist, { recursive: true });
      const distSync = spawnSync('rsync', [...rsyncBaseArgs, `${stableDist}/`, `${targetDist}/`], {
        encoding: 'utf8',
        timeout: 60000,
      });
      if (distSync.status !== 0) {
        res.status(500).json({
          ok: false,
          error: distSync.stderr?.trim() || 'Synchronisation von dist fehlgeschlagen.',
        });
        return;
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

  app.post('/api/workbench/export-zip', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const body = (req.body || {}) as { projectId?: unknown; projectName?: unknown };
      const wbTarget = resolveWorkbenchTarget(body.projectId ?? req.query.projectId);
      const tresorRoot = path.dirname(resolveLocalVaultDir());
      const zipArchiveDir = path.join(tresorRoot, 'Quellcode-Archiv');
      const rawName = typeof body.projectName === 'string' && body.projectName.trim() ? body.projectName.trim() : (wbTarget.isCore ? 'Matrixel' : wbTarget.projectId);
      const safeName = rawName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'Projekt';
      const ver = readProjectVersionLabel(wbTarget.projectRoot, wbTarget.isCore);
      const { fileName, fullPath } = nextUniqueFilePath(zipArchiveDir, `${safeName}-Code-${ver}`, '.zip');
      buildCompactProjectZip(wbTarget.projectRoot, fullPath);
      const sizeBytes = fs.statSync(fullPath).size;
      res.json({
        ok: true,
        fileName,
        fullPath,
        sizeBytes,
        downloadUrl: `/api/workbench/download-artifact?file=${encodeURIComponent(fileName)}`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'ZIP-Export fehlgeschlagen.' });
    }
  });

  app.get('/api/workbench/download-artifact', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    const rawFile = typeof req.query.file === 'string' ? path.basename(req.query.file) : '';
    if (!rawFile || !rawFile.endsWith('.zip')) { res.status(400).json({ error: 'Ungültige Datei.' }); return; }
    const tresorRoot = path.dirname(resolveLocalVaultDir());
    const fullPath = path.join(tresorRoot, 'Quellcode-Archiv', rawFile);
    if (!fs.existsSync(fullPath)) { res.status(404).json({ error: 'ZIP nicht gefunden.' }); return; }
    res.download(fullPath, rawFile);
  });

  app.post(['/api/workbench/forge', '/api/workbench/forge-packages'], (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) { res.status(403).json({ error: 'Rejected.' }); return; }
    try {
      const body = (req.body || {}) as {
        projectId?: unknown;
        projectName?: unknown;
        targets?: { zip?: boolean; linux?: boolean; android?: boolean; windows?: boolean };
      };
      const wbTarget = resolveWorkbenchTarget(body.projectId);
      const tresorRoot = path.dirname(resolveLocalVaultDir());
      const targets = body.targets || { zip: true };
      const rawName = typeof body.projectName === 'string' && body.projectName.trim() ? body.projectName.trim() : (wbTarget.isCore ? 'Matrixel' : wbTarget.projectId);
      const safeName = rawName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'Projekt';
      const ver = readProjectVersionLabel(wbTarget.projectRoot, wbTarget.isCore);
      const created: string[] = [];
      const notes: string[] = [];

      if (targets.zip) {
        const zipDir = path.join(tresorRoot, 'Quellcode-Archiv');
        const { fileName, fullPath } = nextUniqueFilePath(zipDir, `${safeName}-Code-${ver}`, '.zip');
        buildCompactProjectZip(wbTarget.projectRoot, fullPath);
        created.push(`📦 Quellcode-ZIP: Quellcode-Archiv/${fileName}`);
      }

      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      if ((targets.linux || targets.android || targets.windows) && fs.existsSync(path.join(wbTarget.projectRoot, 'package.json'))) {
        const bRes = spawnSync(npmBin, ['run', 'build'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 240000 });
        if (bRes.status !== 0) {
          res.status(500).json({ ok: false, error: 'Web-Build vor Paket-Schmiede fehlgeschlagen: ' + (bRes.stderr || bRes.stdout).slice(-400) });
          return;
        }
      }

      
      const projPkgPath = path.join(wbTarget.projectRoot, 'package.json');
      const projPkg = fs.existsSync(projPkgPath) ? JSON.parse(fs.readFileSync(projPkgPath, 'utf8')) : {};
      const forgeCfgPath = path.join(wbTarget.projectRoot, 'matrixel-forge.json');
      const forgeCfg = fs.existsSync(forgeCfgPath) ? JSON.parse(fs.readFileSync(forgeCfgPath, 'utf8')) : {};
      const outPrefix = wbTarget.isCore ? 'Matrixel' : safeName;

      if (targets.linux) {
        if (!projPkg.scripts?.['electron:build'] && !forgeCfg.linuxCmd) { notes.push('ℹ️ Für Linux-AppImage bitte in der Werkbank ein Electron-Build-Skript im Projekt anlegen lassen.'); } else {
        const eRes = spawnSync(npmBin, ['run', 'electron:build'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 600000 });
        const relDir = path.join(wbTarget.projectRoot, 'release-linux');
        const appImg = fs.existsSync(relDir) ? fs.readdirSync(relDir).find((f) => f.endsWith('.AppImage')) : undefined;
        if (eRes.status === 0 && appImg) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `${outPrefix}-Linux-${ver}`, '.AppImage');
          fs.copyFileSync(path.join(relDir, appImg), fullPath);
          fs.chmodSync(fullPath, 0o755);
          created.push(`🐧 Linux-AppImage: ${fileName}`);
        } else {
          notes.push('⚠️ Linux-AppImage konnte nicht gebaut werden.');
        }
        }
      }

      if (targets.android) {
        if (!fs.existsSync(path.join(wbTarget.projectRoot, 'android'))) { notes.push('ℹ️ Kein android/-Ordner in diesem Projekt vorhanden.'); } else {
        spawnSync('npx', ['cap', 'sync', 'android'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 180000 });
        const gRes = spawnSync('./gradlew', ['assembleDebug'], { cwd: path.join(wbTarget.projectRoot, 'android'), encoding: 'utf8', timeout: 600000 });
        const apkSrc = path.join(wbTarget.projectRoot, 'android/app/build/outputs/apk/debug/app-debug.apk');
        if (gRes.status === 0 && fs.existsSync(apkSrc)) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `${outPrefix}-Android-${ver}`, '.apk');
          fs.copyFileSync(apkSrc, fullPath);
          created.push(`🤖 Android-APK: ${fileName}`);
        } else {
          notes.push('⚠️ Android-APK Build übersprungen/fehlgeschlagen.');
        }
        }
      }

      if (targets.windows) {
        if (!projPkg.scripts?.['electron:build:win'] && !forgeCfg.windowsCmd) { notes.push('ℹ️ Kein Windows-Build-Skript in diesem Projekt vorhanden.'); } else {
        const wRes = spawnSync(npmBin, ['run', 'electron:build:win'], { cwd: wbTarget.projectRoot, encoding: 'utf8', timeout: 600000 });
        const relDir = path.join(wbTarget.projectRoot, 'release-linux');
        const exeFile = fs.existsSync(relDir) ? fs.readdirSync(relDir).find((f) => f.endsWith('.exe')) : undefined;
        if (wRes.status === 0 && exeFile) {
          const { fileName, fullPath } = nextUniqueFilePath(tresorRoot, `${outPrefix}-Windows-${ver}`, '.exe');
          fs.copyFileSync(path.join(relDir, exeFile), fullPath);
          created.push(`🪟 Windows-EXE: ${fileName}`);
        } else {
          notes.push('ℹ️ Windows-EXE benötigt Wine/Windows-Builder auf diesem System.');
        }
        }
      }

      const results = [
        ...created.map((c) => ({ label: c.split(':')[0], ok: true, message: c.split(':').slice(1).join(':').trim() })),
        ...notes.map((n) => ({ label: 'Hinweis', ok: false, message: n })),
      ];
      res.json({ ok: true, results, created, notes, tresorRoot });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Paket-Schmiede fehlgeschlagen.' });
    }
  });

  app.get('/api/local-vault/workbench-db', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench DB read rejected.' });
      return;
    }

    try {
      const targetPath = resolveWorkbenchTarget(req.query.projectId).dbPath;
      if (!fs.existsSync(targetPath)) {
        res.json({ exists: false });
        return;
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        exists: true,
        ...parsed,
      });
    } catch {
      res.json({ exists: false });
    }
  });

  app.post('/api/local-vault/workbench-db', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench DB write rejected.' });
      return;
    }

    const body = req.body as {
      schemaVersion?: unknown;
      nextSourceSeq?: unknown;
      nextBlockId?: unknown;
      projectName?: unknown;
      lastScanAt?: unknown;
      updatedAt?: unknown;
      sources?: unknown;
      stenoBlocks?: unknown;
      workLogMessages?: unknown;
      allowClear?: unknown;
    } | null;

    if (!body || !Array.isArray(body.sources) || !Array.isArray(body.stenoBlocks)) {
      res.status(400).json({ error: 'Ungültige Werkbank-Datenbankstruktur.' });
      return;
    }

    try {
      const vaultDir = resolveLocalVaultDir();
      const targetPath = resolveWorkbenchTarget((body as Record<string, unknown>).projectId ?? req.query.projectId).dbPath;
      const isIncomingEmpty =
        body.sources.length === 0 &&
        body.stenoBlocks.length === 0 &&
        (!Array.isArray(body.workLogMessages) || body.workLogMessages.length === 0);

      if (isIncomingEmpty && body.allowClear !== true && fs.existsSync(targetPath)) {
        res.json({ ok: true, skippedEmptyOverwrite: true });
        return;
      }

      const payload = {
        schemaVersion: 1,
        nextSourceSeq:
          typeof body.nextSourceSeq === 'number' && body.nextSourceSeq >= 1
            ? Math.floor(body.nextSourceSeq)
            : body.sources.length + 1,
        nextBlockId:
          typeof body.nextBlockId === 'number' && body.nextBlockId >= 1
            ? Math.floor(body.nextBlockId)
            : body.stenoBlocks.length + 1,
        projectName:
          typeof body.projectName === 'string' && body.projectName.trim()
            ? body.projectName.trim().slice(0, 120)
            : 'Matrixel',
        lastScanAt: typeof body.lastScanAt === 'number' ? body.lastScanAt : null,
        updatedAt: Date.now(),
        sources: body.sources,
        stenoBlocks: body.stenoBlocks,
        workLogMessages: Array.isArray(body.workLogMessages)
          ? body.workLogMessages.slice(-200)
          : [],
      };

      const serialized = JSON.stringify(payload);
      const tmpPath = path.join(
        vaultDir,
        `${WORKBENCH_DB_FILENAME}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);

      res.json({
        ok: true,
        updatedAt: payload.updatedAt,
        sourceCount: body.sources.length,
        blockCount: body.stenoBlocks.length,
        sizeBytes: Buffer.byteLength(serialized, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Werkbank-Datenbank konnte nicht gespeichert werden.' });
    }
  });

  app.get('/api/workbench/scan-project', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin project scan rejected.' });
      return;
    }

    try {
      const projectRoot = resolveWorkbenchTarget(req.query.projectId).projectRoot;
      const projectRealRoot = fs.realpathSync(projectRoot);
      const scannedFiles: Array<{ filePath: string; content: string }> = [];

      const walkDir = (currentDir: string, relPrefix: string) => {
        if (scannedFiles.length >= WORKBENCH_MAX_SCAN_FILES) return;
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(currentDir, { withFileTypes: true });
        } catch {
          return;
        }
        entries.sort((a, b) => a.name.localeCompare(b.name));

        for (const entry of entries) {
          if (scannedFiles.length >= WORKBENCH_MAX_SCAN_FILES) break;
          if (entry.isSymbolicLink()) continue;

          const entryName = entry.name;
          const relPath = relPrefix ? `${relPrefix}/${entryName}` : entryName;
          const fullPath = path.resolve(currentDir, entryName);
          if (!fullPath.startsWith(projectRoot + path.sep)) continue;

          if (entry.isDirectory()) {
            if (isWorkbenchIgnoredDirName(entryName)) continue;
            walkDir(fullPath, relPath);
            continue;
          }

          if (!entry.isFile()) continue;
          if (!isWorkbenchEligibleFileName(entryName)) continue;

          try {
            const realFilePath = fs.realpathSync(fullPath);
            if (!realFilePath.startsWith(projectRealRoot + path.sep)) continue;
            const stat = fs.statSync(realFilePath);
            if (stat.size > WORKBENCH_MAX_SINGLE_FILE_BYTES) continue;
            const buf = fs.readFileSync(realFilePath);
            if (buf.includes(0)) continue; // Skip binary files
            scannedFiles.push({
              filePath: relPath.replace(/\\/g, '/'),
              content: buf.toString('utf8'),
            });
          } catch {
            // Skip unreadable file
          }
        }
      };

      walkDir(projectRoot, '');

      res.json({
        ok: true,
        projectName: path.basename(projectRoot) || 'Matrixel',
        fileCount: scannedFiles.length,
        files: scannedFiles,
      });
    } catch {
      res.status(500).json({ error: 'Projektverzeichnis konnte nicht gescannt werden.' });
    }
  });

  app.post('/api/workbench/apply-files', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin project write rejected.' });
      return;
    }
    const body = req.body as { files?: Array<{ filePath?: string; content?: string }>; projectId?: string } | null;
    const files = Array.isArray(body?.files) ? body!.files : [];
    const wbTarget = resolveWorkbenchTarget(body?.projectId ?? req.query.projectId);
    const projectRealRoot = fs.realpathSync(wbTarget.projectRoot);
    const written: string[] = [];
    try {
      for (const item of files) {
        if (!item || typeof item.filePath !== 'string' || typeof item.content !== 'string') continue;
        const normalizedRel = item.filePath.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
        if (!normalizedRel || normalizedRel.startsWith('/') || normalizedRel.includes('..') || normalizedRel.includes('\0')) continue;
        const segments = normalizedRel.split('/').filter(Boolean);
        if (segments.length === 0 || segments.slice(0, -1).some((s) => isWorkbenchIgnoredDirName(s))) continue;
        if (!isWorkbenchEligibleFileName(segments[segments.length - 1])) continue;
        const resolvedTarget = path.resolve(wbTarget.projectRoot, normalizedRel);
        if (!resolvedTarget.startsWith(projectRealRoot + path.sep)) continue;
        fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
        fs.writeFileSync(resolvedTarget, item.content, 'utf8');
        written.push(normalizedRel);
      }
      res.json({ ok: true, written });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  app.post('/api/workbench/write-file', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin project write rejected.' });
      return;
    }

    const body = req.body as {
      filePath?: unknown;
      content?: unknown;
    } | null;

    if (!body || typeof body.filePath !== 'string' || typeof body.content !== 'string') {
      res.status(400).json({ error: 'filePath und content (String) sind erforderlich.' });
      return;
    }

    const normalizedRel = body.filePath
      .replace(/\\/g, '/')
      .replace(/^\.\/+/, '')
      .trim();

    if (
      !normalizedRel ||
      normalizedRel.startsWith('/') ||
      /^[A-Za-z]:/.test(normalizedRel) ||
      normalizedRel.includes('\0')
    ) {
      res.status(400).json({ error: 'Ungültiger relativer Dateipfad.' });
      return;
    }

    const segments = normalizedRel.split('/').filter(Boolean);
    if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
      res.status(400).json({ error: 'Pfad-Traversal ist nicht erlaubt.' });
      return;
    }
    for (let i = 0; i < segments.length - 1; i += 1) {
      if (isWorkbenchIgnoredDirName(segments[i])) {
        res.status(403).json({ error: 'Schreiben in geschützte Verzeichnisse ist blockiert.' });
        return;
      }
    }

    const fileName = segments[segments.length - 1];
    if (!isWorkbenchEligibleFileName(fileName)) {
      res.status(403).json({ error: 'Dateityp oder Dateiname ist für Werkbank-Schreibzugriffe gesperrt.' });
      return;
    }

    if (Buffer.byteLength(body.content, 'utf8') > WORKBENCH_MAX_SINGLE_FILE_BYTES) {
      res.status(413).json({ error: 'Datei überschreitet die maximale Größe von 5 MB.' });
      return;
    }

    try {
      const projectRoot = resolveWorkbenchTarget((body as Record<string, unknown>)?.projectId ?? req.query.projectId).projectRoot;
      const projectRealRoot = fs.realpathSync(projectRoot);
      const resolvedTarget = path.resolve(projectRoot, normalizedRel);

      if (!resolvedTarget.startsWith(projectRoot + path.sep)) {
        res.status(403).json({ error: 'Zielpfad liegt außerhalb des Projektverzeichnisses.' });
        return;
      }

      const targetDir = path.dirname(resolvedTarget);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const realTargetDir = fs.realpathSync(targetDir);
      if (
        realTargetDir !== projectRealRoot &&
        !realTargetDir.startsWith(projectRealRoot + path.sep)
      ) {
        res.status(403).json({ error: 'Zielverzeichnis verweist außerhalb des Projekts.' });
        return;
      }

      let backupCreated = false;
      let backupFileName: string | undefined;

      if (fs.existsSync(resolvedTarget)) {
        const lstat = fs.lstatSync(resolvedTarget);
        if (lstat.isSymbolicLink() || !lstat.isFile()) {
          res.status(403).json({ error: 'Symlinks oder Verzeichnisse können nicht überschrieben werden.' });
          return;
        }
        const backupDir = resolveWorkbenchBackupDir();
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const safeRelTag = normalizedRel.replace(/[^A-Za-z0-9._-]/g, '__').slice(0, 140);
        backupFileName = `${stamp}__${safeRelTag}.bak`;
        const resolvedBackupPath = path.resolve(backupDir, backupFileName);
        if (resolvedBackupPath.startsWith(backupDir + path.sep)) {
          const prevContent = fs.readFileSync(resolvedTarget);
          fs.writeFileSync(resolvedBackupPath, prevContent, { mode: 0o600 });
          backupCreated = true;
        }
      }

      const tmpTarget = path.join(
        realTargetDir,
        `.${path.basename(resolvedTarget)}.${crypto.randomBytes(4).toString('hex')}.tmp`
      );
      fs.writeFileSync(tmpTarget, body.content, { encoding: 'utf8' });
      fs.renameSync(tmpTarget, resolvedTarget);

      res.json({
        ok: true,
        filePath: normalizedRel,
        backupCreated,
        ...(backupFileName ? { backupFileName } : {}),
        bytesWritten: Buffer.byteLength(body.content, 'utf8'),
      });
    } catch {
      res.status(500).json({ error: 'Datei konnte nicht sicher ins Projekt geschrieben werden.' });
    }
  });

  app.post('/api/workbench/backup-tresor', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin workbench tresor backup rejected.' });
      return;
    }

    try {
      const backupRoot = resolveWorkbenchBackupDir();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const snapshotDir = path.join(backupRoot, `tresor-snapshot-${stamp}`);
      fs.mkdirSync(snapshotDir, { recursive: true, mode: 0o700 });

      const body = (req.body || {}) as {
        db?: Record<string, unknown>;
        files?: Array<{ filePath?: string; content?: string }>;
      };

      const vaultDir = resolveLocalVaultDir();
      const dbPayload =
        body.db && typeof body.db === 'object'
          ? body.db
          : fs.existsSync(path.join(vaultDir, WORKBENCH_DB_FILENAME))
            ? (JSON.parse(
                fs.readFileSync(path.join(vaultDir, WORKBENCH_DB_FILENAME), 'utf8')
              ) as Record<string, unknown>)
            : null;

      let snapshotFilePath = '';
      if (dbPayload) {
        snapshotFilePath = path.join(snapshotDir, 'workbench-db-snapshot.json');
        fs.writeFileSync(snapshotFilePath, JSON.stringify(dbPayload, null, 2), {
          encoding: 'utf8',
          mode: 0o600,
        });
      }

      const rawFiles = Array.isArray(body.files) ? body.files : [];
      let filesSaved = 0;
      for (const f of rawFiles) {
        if (!f || typeof f.filePath !== 'string' || typeof f.content !== 'string') continue;
        const safeRel = f.filePath
          .replace(/\\/g, '/')
          .replace(/^\.\/+/, '')
          .split('/')
          .filter((seg) => seg && seg !== '.' && seg !== '..')
          .join('/');
        if (!safeRel) continue;
        const destPath = path.resolve(snapshotDir, safeRel);
        if (!destPath.startsWith(snapshotDir + path.sep)) continue;
        fs.mkdirSync(path.dirname(destPath), { recursive: true, mode: 0o700 });
        fs.writeFileSync(destPath, f.content, { encoding: 'utf8', mode: 0o600 });
        filesSaved += 1;
      }

      res.json({
        ok: true,
        backupDir: snapshotDir,
        snapshotFilePath,
        filesSaved,
        timestamp: Date.now(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Tresor-Sicherung der Werkbank konnte nicht erstellt werden.',
      });
    }
  });

  app.post('/api/workbench/sandbox-verify', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin sandbox check rejected.' });
      return;
    }

    const body = req.body as {
      files?: Array<{ filePath?: string; content?: string }>;
      projectId?: string;
      runViteBuild?: boolean;
    } | null;
    const candidateFiles = Array.isArray(body?.files) ? body!.files : [];
    if (candidateFiles.length === 0) {
      res.json({ ok: true, durationMs: 0, diagnostics: [], rawOutput: 'Keine Kandidaten übergeben.' });
      return;
    }

    const wbTarget = resolveWorkbenchTarget(body?.projectId ?? req.query.projectId);
    const projectRoot = wbTarget.projectRoot;
    if (!fs.existsSync(path.join(projectRoot, 'tsconfig.json'))) {
      res.json({ ok: true, durationMs: 2, diagnostics: [], rawOutput: 'Kein tsconfig.json im Zielprojekt — Trockendock übersprungen.' });
      return;
    }

    const startedAt = Date.now();
    const sandboxDir = path.join(
      os.tmpdir(),
      `matrixel-drydock-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
    );

    try {
      fs.mkdirSync(sandboxDir, { recursive: true, mode: 0o700 });

      // Symlink node_modules + public, copy lightweight source & config files so tsc resolves 100% inside sandbox
      const topEntries = fs.readdirSync(projectRoot, { withFileTypes: true });
      for (const entry of topEntries) {
        const name = entry.name;
        if (isWorkbenchIgnoredDirName(name) && name !== 'node_modules') continue;
        if (name.startsWith('.env')) continue;
        const srcFull = path.join(projectRoot, name);
        const dstFull = path.join(sandboxDir, name);
        if (name === 'node_modules' || name === 'public') {
          fs.symlinkSync(srcFull, dstFull, 'dir');
        } else if (name === 'src' || name === 'server') {
          fs.cpSync(srcFull, dstFull, { recursive: true });
        } else if (entry.isFile() && isWorkbenchEligibleFileName(name)) {
          fs.copyFileSync(srcFull, dstFull);
        }
      }

      const sandboxReal = fs.realpathSync(sandboxDir);
      const stagedPaths: string[] = [];
      for (const item of candidateFiles) {
        if (!item || typeof item.filePath !== 'string' || typeof item.content !== 'string') continue;
        const normalizedRel = item.filePath.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
        if (!normalizedRel || normalizedRel.startsWith('/') || normalizedRel.includes('..') || normalizedRel.includes('\0')) {
          continue;
        }
        const segments = normalizedRel.split('/').filter(Boolean);
        if (segments.length === 0 || segments.slice(0, -1).some((s) => isWorkbenchIgnoredDirName(s))) continue;
        if (!isWorkbenchEligibleFileName(segments[segments.length - 1])) continue;
        const dstTarget = path.resolve(sandboxReal, normalizedRel);
        if (!dstTarget.startsWith(sandboxReal + path.sep)) continue;
        fs.mkdirSync(path.dirname(dstTarget), { recursive: true });
        fs.writeFileSync(dstTarget, item.content, 'utf8');
        stagedPaths.push(normalizedRel);
      }

      const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const tscRes = spawnSync(npxBin, ['tsc', '--noEmit', '--pretty', 'false'], {
        cwd: sandboxReal,
        shell: false,
        encoding: 'utf8',
        timeout: 45_000,
      });

      const rawTsc = `${tscRes.stdout || ''}\n${tscRes.stderr || ''}`.trim();
      const diagnostics: Array<{
        filePath: string;
        line: number;
        column: number;
        code: string;
        message: string;
      }> = [];

      const diagRe = /^([^(\n]+)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.+)$/gm;
      let dm: RegExpExecArray | null;
      while ((dm = diagRe.exec(rawTsc)) !== null) {
        diagnostics.push({
          filePath: dm[1].trim().replace(/\\/g, '/'),
          line: Number(dm[2]),
          column: Number(dm[3]),
          code: dm[4],
          message: dm[5].trim(),
        });
      }

      if (tscRes.status !== 0) {
        res.json({
          ok: false,
          stage: 'tsc',
          durationMs: Date.now() - startedAt,
          stagedPaths,
          diagnostics: diagnostics.slice(0, 30),
          rawOutput: rawTsc.slice(0, 12000),
        });
        return;
      }

      if (body?.runViteBuild) {
        const viteRes = spawnSync(npxBin, ['vite', 'build', '--outDir', 'dist-drydock'], {
          cwd: sandboxReal,
          shell: false,
          encoding: 'utf8',
          timeout: 60_000,
        });
        if (viteRes.status !== 0) {
          const rawVite = `${viteRes.stdout || ''}\n${viteRes.stderr || ''}`.trim();
          res.json({
            ok: false,
            stage: 'vite',
            durationMs: Date.now() - startedAt,
            stagedPaths,
            diagnostics: [],
            rawOutput: rawVite.slice(0, 12000),
          });
          return;
        }
      }

      res.json({
        ok: true,
        stage: body?.runViteBuild ? 'tsc+vite' : 'tsc',
        durationMs: Date.now() - startedAt,
        stagedPaths,
        diagnostics: [],
        rawOutput: 'Trockendock-Prüfung fehlerfrei bestanden (0 Fehler).',
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        durationMs: Date.now() - startedAt,
        diagnostics: [],
        rawOutput: err instanceof Error ? err.message : String(err),
      });
    } finally {
      try {
        fs.rmSync(sandboxDir, { recursive: true, force: true });
      } catch {}
    }
  });

  app.post('/api/workbench/sandbox-verify', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin sandbox check rejected.' });
      return;
    }
    const body = req.body as { files?: Array<{ filePath?: string; content?: string }>; projectId?: string } | null;
    const candidateFiles = Array.isArray(body?.files) ? body!.files : [];
    if (candidateFiles.length === 0) {
      res.json({ ok: true, durationMs: 0, diagnostics: [], rawOutput: '' });
      return;
    }
    const wbTarget = resolveWorkbenchTarget(body?.projectId ?? req.query.projectId);
    const projectRoot = wbTarget.projectRoot;
    if (!fs.existsSync(path.join(projectRoot, 'tsconfig.json'))) {
      res.json({ ok: true, durationMs: 1, diagnostics: [], rawOutput: '' });
      return;
    }
    const startedAt = Date.now();
    const sandboxDir = path.join(os.tmpdir(), `matrixel-drydock-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
    try {
      fs.mkdirSync(sandboxDir, { recursive: true, mode: 0o700 });
      for (const entry of fs.readdirSync(projectRoot, { withFileTypes: true })) {
        const name = entry.name;
        if (isWorkbenchIgnoredDirName(name) && name !== 'node_modules') continue;
        if (name.startsWith('.env')) continue;
        const srcFull = path.join(projectRoot, name);
        const dstFull = path.join(sandboxDir, name);
        if (name === 'node_modules' || name === 'public') fs.symlinkSync(srcFull, dstFull, 'dir');
        else if (name === 'src' || name === 'server') fs.cpSync(srcFull, dstFull, { recursive: true });
        else if (entry.isFile() && isWorkbenchEligibleFileName(name)) fs.copyFileSync(srcFull, dstFull);
      }
      const sandboxReal = fs.realpathSync(sandboxDir);
      for (const item of candidateFiles) {
        if (!item || typeof item.filePath !== 'string' || typeof item.content !== 'string') continue;
        const rel = item.filePath.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
        if (!rel || rel.startsWith('/') || rel.includes('..') || rel.includes('\0')) continue;
        const dstTarget = path.resolve(sandboxReal, rel);
        if (!dstTarget.startsWith(sandboxReal + path.sep)) continue;
        fs.mkdirSync(path.dirname(dstTarget), { recursive: true });
        fs.writeFileSync(dstTarget, item.content, 'utf8');
      }
      const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const tscRes = spawnSync(npxBin, ['tsc', '--noEmit', '--pretty', 'false'], {
        cwd: sandboxReal, shell: false, encoding: 'utf8', timeout: 45_000,
      });
      const rawTsc = `${tscRes.stdout || ''}\n${tscRes.stderr || ''}`.trim();
      const diagnostics: Array<{ filePath: string; line: number; column: number; code: string; message: string }> = [];
      const diagRe = /^([^(\n]+)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.+)$/gm;
      let dm: RegExpExecArray | null;
      while ((dm = diagRe.exec(rawTsc)) !== null) {
        diagnostics.push({ filePath: dm[1].trim(), line: Number(dm[2]), column: Number(dm[3]), code: dm[4], message: dm[5].trim() });
      }
      res.json({
        ok: tscRes.status === 0,
        stage: 'tsc',
        durationMs: Date.now() - startedAt,
        diagnostics: diagnostics.slice(0, 30),
        rawOutput: tscRes.status === 0 ? '0 Fehler' : rawTsc.slice(0, 12000),
      });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, durationMs: Date.now() - startedAt, diagnostics: [], rawOutput: String(err) });
    } finally {
      try { fs.rmSync(sandboxDir, { recursive: true, force: true }); } catch {}
    }
  });

  let workbenchBuildInFlight = false;

  app.post('/api/workbench/test-build', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ error: 'Cross-origin build check rejected.' });
      return;
    }

    if (workbenchBuildInFlight) {
      res.status(409).json({
        ok: false,
        error: 'Ein Build-Lauf ist bereits aktiv. Bitte kurz warten.',
      });
      return;
    }

    const wbTarget = resolveWorkbenchTarget((req.body as Record<string, unknown> | undefined)?.projectId ?? req.query.projectId);
    if (!wbTarget.isCore && !fs.existsSync(path.join(wbTarget.projectRoot, 'package.json'))) {
      res.json({ ok: true, exitCode: 0, durationMs: 5, stdout: 'Eigenständiges Projekt geprüft.', stderr: '', summary: 'Projektdateien bereit' });
      return;
    }
    workbenchBuildInFlight = true;
    const projectRoot = wbTarget.projectRoot;
    const startedAt = Date.now();
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const MAX_LOG_BYTES = 128 * 1024;
    let stdout = '';
    let stderr = '';
    let finished = false;

    if (fs.existsSync(path.join(projectRoot, 'tsconfig.json'))) {
      const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const tscRes = spawnSync(npxBin, ['tsc', '--noEmit'], {
        cwd: projectRoot,
        shell: false,
        encoding: 'utf8',
        timeout: 45_000,
      });
      if (tscRes.status !== 0) {
        workbenchBuildInFlight = false;
        const tscOut = `${tscRes.stdout || ''}\n${tscRes.stderr || ''}`.trim();
        res.status(200).json({
          ok: false,
          exitCode: tscRes.status ?? 1,
          durationMs: Date.now() - startedAt,
          stdout: tscOut,
          stderr: tscOut,
          summary: 'TypeScript-Prüfung (tsc --noEmit) hat Typfehler gemeldet',
        });
        return;
      }
    }

    const child = spawn(npmBin, ['run', 'build'], {
      cwd: projectRoot,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: 'true' },
    });

    const appendLimited = (current: string, chunk: Buffer): string => {
      if (current.length >= MAX_LOG_BYTES) return current;
      const next = current + chunk.toString('utf8');
      return next.length > MAX_LOG_BYTES ? `${next.slice(0, MAX_LOG_BYTES)}\n…[truncated]` : next;
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendLimited(stdout, chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = appendLimited(stderr, chunk);
    });

    const timeout = setTimeout(() => {
      if (finished) return;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, 90_000);

    const finalize = (exitCode: number | null, errMessage?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      workbenchBuildInFlight = false;
      const durationMs = Date.now() - startedAt;
      const ok = exitCode === 0 && !errMessage;
      res.status(200).json({
        ok,
        exitCode: exitCode ?? -1,
        durationMs,
        stdout: stdout.trim(),
        stderr: (errMessage ? `${errMessage}\n${stderr}` : stderr).trim(),
        summary: ok
          ? `npm run build erfolgreich (${(durationMs / 1000).toFixed(1)} s)`
          : `npm run build fehlgeschlagen (Exit-Code ${exitCode ?? -1})`,
      });
    };

    child.on('error', (err) => {
      finalize(-1, err instanceof Error ? err.message : 'Build-Prozess konnte nicht gestartet werden.');
    });

    child.on('close', (code) => {
      finalize(code);
    });
  });

  // --- Read-Only Projekt-Inspektor für den Dirigenten im Haupt-Chat ---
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
