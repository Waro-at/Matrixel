import { osSessionEngine } from '../os/OsSessionEngine.ts';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import { defaultMediaAudioTranscoder } from '../files/MediaAudioTranscoder.js';
import { defaultMatrixelFileGuard } from '../core/MatrixelFileGuard.ts';

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.csv',
  '.ts',
  '.tsx',
  '.js',
  '.py',
  '.sh',
  '.html',
  '.css',
  '.yml',
  '.yaml',
  '.log',
]);

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

const STREAM_MIME: Record<string, string> = {
  ...IMAGE_MIME,
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function sanitizeFileName(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\0]/g, '-')
    .replace(/^\.+/, '');
}

export function registerFileManagerRoutes(app: Express): void {
  const reqUserId = (req: Request): string => osSessionEngine.loeseAnfrageKontextAuf(req).benutzer.id;
  const guardReq = (req: Request, res: Response): boolean => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return false;
    }
    return true;
  };

  app.get('/api/files/list', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relDir = typeof req.query.dir === 'string' ? req.query.dir : '';
      res.json(defaultMatrixelFileGuard.listDirectory(relDir, reqUserId(req)));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/toggle-lock', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const parentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const result = defaultMatrixelFileGuard.cycleAccess(relPath, reqUserId(req));
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(parentDir, reqUserId(req)),
        lockNotice: result.notice || null,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });


  app.post('/api/files/permissions', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const currentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const uid = reqUserId(req);
      const r = defaultMatrixelFileGuard.setHumanPermissions(
        relPath,
        {
          writable: typeof req.body?.writable === 'boolean' ? req.body.writable : undefined,
          executable: typeof req.body?.executable === 'boolean' ? req.body.executable : undefined,
          aiAccess: req.body?.aiAccess,
        },
        uid
      );
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir, uid),
        lockNotice: r.notice,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/rename', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const parentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const cleanNewName = sanitizeFileName(String(req.body?.newName || ''));
      if (!relPath || !cleanNewName) throw new Error('Bitte einen gültigen neuen Namen eingeben.');
      const { absPath: oldAbs, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      if (['Privat', 'Papierkorb', 'Apps', 'Gemeinsam', 'Wechselmedien'].includes(cleanRel)) {
        throw new Error('Haupt-Ordner der Matrixel-Heimat können nicht umbenannt werden.');
      }
      if (!fs.existsSync(oldAbs)) throw new Error('Eintrag wurde nicht gefunden.');
      const dirPart = cleanRel.includes('/') ? cleanRel.slice(0, cleanRel.lastIndexOf('/')) : '';
      const nextRel = dirPart ? `${dirPart}/${cleanNewName}` : cleanNewName;
      const { absPath: newAbs } = defaultMatrixelFileGuard.resolveInsideHome(nextRel, reqUserId(req));
      if (oldAbs !== newAbs && fs.existsSync(newAbs)) {
        throw new Error('Ein Eintrag mit diesem Namen existiert bereits.');
      }
      fs.renameSync(oldAbs, newAbs);
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir, reqUserId(req)));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/mkdir', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const parentDir = typeof req.body?.parentDir === 'string' ? req.body.parentDir : '';
      const cleanName = sanitizeFileName(String(req.body?.name || ''));
      if (!cleanName) throw new Error('Bitte einen gültigen Ordnernamen eingeben.');
      const targetRel = parentDir ? `${parentDir}/${cleanName}` : cleanName;
      const { absPath } = defaultMatrixelFileGuard.resolveInsideHome(targetRel, reqUserId(req));
      fs.mkdirSync(absPath, { recursive: true });
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir, reqUserId(req)));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/write-text', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      if (!relPath) throw new Error('Dateipfad fehlt.');
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content, 'utf-8');
      const parentRel = cleanRel.includes('/') ? cleanRel.slice(0, cleanRel.lastIndexOf('/')) : '';
      res.json(defaultMatrixelFileGuard.listDirectory(parentRel, reqUserId(req)));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/upload', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const parentDir = typeof req.body?.parentDir === 'string' ? req.body.parentDir : '';
      const cleanName = sanitizeFileName(String(req.body?.fileName || ''));
      const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
      if (!cleanName || !dataBase64) throw new Error('Dateiname oder Inhalt fehlt.');
      const targetRel = parentDir ? `${parentDir}/${cleanName}` : cleanName;
      const { absPath } = defaultMatrixelFileGuard.resolveInsideHome(targetRel, reqUserId(req));
      fs.writeFileSync(absPath, Buffer.from(dataBase64, 'base64'));
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir, reqUserId(req)));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/trash', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const currentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const moved = defaultMatrixelFileGuard.moveToTrash(relPath, reqUserId(req));
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir, reqUserId(req)),
        trashedItem: moved,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/restore', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const trashRelPath = typeof req.body?.trashRelPath === 'string' ? req.body.trashRelPath : '';
      const currentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const restored = defaultMatrixelFileGuard.restoreFromTrash(trashRelPath, reqUserId(req));
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir, reqUserId(req)),
        restoredRelPath: restored.restoredRelPath,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/empty-trash', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const removed = defaultMatrixelFileGuard.emptyTrash(reqUserId(req));
      res.json({
        ...defaultMatrixelFileGuard.listDirectory('Papierkorb', reqUserId(req)),
        removedCount: removed,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // HTTP-Range-Streaming für Mediaplayer & Universal-Vorschau (MP4, MP3, PDF, Bilder + AC-3/MKV Audio-Rettung)
  app.get('/api/files/stream', async (req: Request, res: Response) => {
    try {
      const relPath = typeof req.query.relPath === 'string' ? req.query.relPath : '';
      const { absPath: rawAbsPath } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      const rawStat = fs.statSync(rawAbsPath);
      if (!rawStat.isFile()) {
        res.status(404).end();
        return;
      }
      const resolved = await defaultMediaAudioTranscoder.resolveStreamableFile(rawAbsPath, rawStat);
      const absPath = resolved.filePath;
      const stat = absPath === rawAbsPath ? rawStat : fs.statSync(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const contentType = resolved.mimeOverride || STREAM_MIME[ext] || 'application/octet-stream';
      const fileSize = stat.size;
      const range = req.headers.range;

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=60');

      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match) {
          res.status(416).end();
          return;
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
        if (isNaN(start) || isNaN(end) || start > end || start >= fileSize) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(absPath, { start, end }).pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(fileSize));
      fs.createReadStream(absPath).pipe(res);
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Menschliche Vorschau (funktioniert für den Besitzer auch in 🔒 Privat!)
  app.get('/api/files/human-preview', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.query.relPath === 'string' ? req.query.relPath : '';
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      const stat = fs.statSync(absPath);
      if (!stat.isFile()) throw new Error('Keine reguläre Datei.');
      const ext = path.extname(absPath).toLowerCase();
      const access = defaultMatrixelFileGuard.getEffectiveAccess(cleanRel, reqUserId(req));

      if (IMAGE_MIME[ext] && stat.size <= 16 * 1024 * 1024) {
        const b64 = fs.readFileSync(absPath).toString('base64');
        res.json({
          ok: true,
          kind: 'image',
          name: path.basename(absPath),
          relPath: cleanRel,
          sizeBytes: stat.size,
          aiAccess: access.aiAccess,
          dataUrl: `data:${IMAGE_MIME[ext]};base64,${b64}`,
        });
        return;
      }

      if ((TEXT_EXTENSIONS.has(ext) || ext === '') && stat.size <= 2 * 1024 * 1024) {
        res.json({
          ok: true,
          kind: 'text',
          name: path.basename(absPath),
          relPath: cleanRel,
          sizeBytes: stat.size,
          aiAccess: access.aiAccess,
          textContent: fs.readFileSync(absPath, 'utf-8'),
        });
        return;
      }

      res.json({
        ok: true,
        kind: 'binary',
        name: path.basename(absPath),
        relPath: cleanRel,
        sizeBytes: stat.size,
        aiAccess: access.aiAccess,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // KI-Chat-Anhang: Hart serverseitig blockiert, sobald 🔒 aktiv ist!
  app.get('/api/files/ai-attach', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.query.relPath === 'string' ? req.query.relPath : '';
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      const access = defaultMatrixelFileGuard.getEffectiveAccess(cleanRel, reqUserId(req));
      if (access.aiAccess === 'locked') {
        res.status(403).json({
          ok: false,
          error: '🔒 KI-Schloss aktiv: Diese Datei ist für jede KI gesperrt.',
        });
        return;
      }
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size > 25 * 1024 * 1024) {
        throw new Error('Datei zu groß oder kein reguläres Dokument (max. 25 MB).');
      }
      const ext = path.extname(absPath).toLowerCase();
      const mimeType =
        IMAGE_MIME[ext] ||
        (ext === '.pdf' ? 'application/pdf' : TEXT_EXTENSIONS.has(ext) ? 'text/plain' : 'application/octet-stream');
      res.json({
        ok: true,
        fileName: path.basename(absPath),
        mimeType,
        dataBase64: fs.readFileSync(absPath).toString('base64'),
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/files/save-to-room", (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const rawRoom = typeof req.body?.room === "string" ? req.body.room.trim() : "Dokumente";
      const cleanedSegs = rawRoom
        .replace(/\\/g, "/")
        .split("/")
        .map((s: string) => s.trim())
        .filter((s: string) => s.length > 0 && s !== "." && s !== ".." && !s.startsWith(".trash"));
      const room = cleanedSegs.length > 0 ? cleanedSegs.join("/") : "Dokumente";
      const overwrite = Boolean(req.body?.overwrite);
      const cleanName = sanitizeFileName(String(req.body?.fileName || "Matrixel-Datei.txt"));
      if (!cleanName) throw new Error("Ungültiger Dateiname.");

      const { absPath: roomAbs } = defaultMatrixelFileGuard.resolveInsideHome(room, reqUserId(req));
      fs.mkdirSync(roomAbs, { recursive: true });

      const ext = path.extname(cleanName);
      const stem = cleanName.slice(0, cleanName.length - ext.length) || "Datei";
      let finalName = cleanName;
      let counter = 2;
      while (!overwrite && fs.existsSync(path.join(roomAbs, finalName))) {
        finalName = `${stem}-${counter}${ext}`;
        counter++;
      }

      const finalAbs = path.join(roomAbs, finalName);
      if (typeof req.body?.dataBase64 === "string" && req.body.dataBase64.length > 0) {
        fs.writeFileSync(finalAbs, Buffer.from(req.body.dataBase64, "base64"));
      } else {
        const text = typeof req.body?.content === "string" ? req.body.content : "";
        fs.writeFileSync(finalAbs, text, "utf-8");
      }

      const relPath = `${room}/${finalName}`;
      res.json({ ok: true, room, fileName: finalName, relPath, absPath: finalAbs });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });


  app.get("/api/files/user-open", (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.query.relPath === "string" ? req.query.relPath : "";
      const forAi = req.query.forAi === "1" || req.query.forAi === "true";
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath, reqUserId(req));
      const access = defaultMatrixelFileGuard.getEffectiveAccess(cleanRel, reqUserId(req));
      if (forAi && access.aiAccess === "locked") {
        res.status(403).json({
          ok: false,
          error: "🔒 KI-Schloss aktiv: Gesperrte Dateien werden niemals an eine KI übergeben.",
        });
        return;
      }
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size > 30 * 1024 * 1024) {
        throw new Error("Datei zu groß oder kein reguläres Dokument (max. 30 MB).");
      }
      const ext = path.extname(absPath).toLowerCase();
      const mimeType =
        IMAGE_MIME[ext] ||
        (ext === ".pdf" ? "application/pdf" : TEXT_EXTENSIONS.has(ext) ? "text/plain" : "application/octet-stream");
      res.json({
        ok: true,
        fileName: path.basename(absPath),
        relPath: cleanRel,
        aiAccess: access.aiAccess,
        mimeType,
        dataBase64: fs.readFileSync(absPath).toString("base64"),
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });


  // Kopieren & Verschieben innerhalb von Matrixel-Heimat (für Split-View, Multi-Instanz-Drag&Drop & Strg+C/X/V)
  app.post("/api/files/copy-or-move", (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const uid = reqUserId(req);
      const srcRelPath = typeof req.body?.srcRelPath === "string" ? req.body.srcRelPath : "";
      const destDir = typeof req.body?.destDir === "string" ? req.body.destDir : "";
      const mode = req.body?.mode === "move" ? "move" : "copy";
      const currentDir = typeof req.body?.currentDir === "string" ? req.body.currentDir : destDir;
      if (!srcRelPath.trim()) throw new Error("Quelldatei fehlt.");

      const src = defaultMatrixelFileGuard.resolveInsideHome(srcRelPath, uid);
      const dstFolder = defaultMatrixelFileGuard.resolveInsideHome(destDir, uid);
      if (!fs.existsSync(src.absPath)) throw new Error("Quelle existiert nicht mehr.");
      fs.mkdirSync(dstFolder.absPath, { recursive: true });

      const baseName = sanitizeFileName(path.basename(src.absPath)) || "Datei";
      const ext = path.extname(baseName);
      const stem = baseName.slice(0, baseName.length - ext.length) || "Eintrag";
      let targetAbs = path.join(dstFolder.absPath, baseName);

      if (path.resolve(src.absPath) === path.resolve(targetAbs)) {
        if (mode === "move") {
          res.json(defaultMatrixelFileGuard.listDirectory(currentDir, uid));
          return;
        }
      }

      if (src.absPath !== targetAbs && targetAbs.startsWith(src.absPath + path.sep)) {
        throw new Error("Ein Ordner kann nicht in sich selbst gelegt werden.");
      }

      let counter = 2;
      while (fs.existsSync(targetAbs)) {
        targetAbs = path.join(dstFolder.absPath, `${stem}-Kopie${counter > 2 ? "-" + counter : ""}${ext}`);
        counter++;
      }

      if (mode === "move") {
        fs.renameSync(src.absPath, targetAbs);
      } else {
        fs.cpSync(src.absPath, targetAbs, { recursive: true });
      }

      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir, uid),
        targetRelPath: path.relative(src.root, targetAbs).replace(/\\/g, "/"),
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Sichere Einbahn-Brücke zu ~/Downloads des Linux-Benutzers (damit Browser-/KDE-Connect-Downloads ohne GTK-Dialog erreichbar sind!)
  app.get("/api/files/linux-downloads", (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const osMod = require("os") as typeof import("os");
      const dlDir = path.join(osMod.homedir(), "Downloads");
      if (!fs.existsSync(dlDir)) {
        res.json({ ok: true, dir: dlDir, entries: [] });
        return;
      }
      const dirents = fs.readdirSync(dlDir, { withFileTypes: true });
      const entries = dirents
        .filter((d) => !d.name.startsWith(".") && (d.isFile() || d.isDirectory()))
        .map((d) => {
          const full = path.join(dlDir, d.name);
          let sizeBytes = 0;
          let mtimeMs = 0;
          try {
            const st = fs.statSync(full);
            sizeBytes = st.isFile() ? st.size : 0;
            mtimeMs = st.mtimeMs;
          } catch {}
          return {
            name: d.name,
            isDir: d.isDirectory(),
            sizeBytes,
            mtimeMs,
            ext: d.isDirectory() ? "" : path.extname(d.name).toLowerCase(),
          };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, 200);
      res.json({ ok: true, dir: "~/Downloads", entries });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/files/import-linux-download", (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const osMod = require("os") as typeof import("os");
      const dlDir = path.resolve(osMod.homedir(), "Downloads");
      const rawName = typeof req.body?.name === "string" ? path.basename(req.body.name) : "";
      const destDir = typeof req.body?.destDir === "string" ? req.body.destDir : "Dokumente";
      if (!rawName || rawName.startsWith(".")) throw new Error("Ungültiger Dateiname.");

      const srcAbs = path.resolve(dlDir, rawName);
      if (path.dirname(srcAbs) !== dlDir || !fs.existsSync(srcAbs)) {
        throw new Error("Datei in ~/Downloads nicht gefunden.");
      }

      const uid = reqUserId(req);
      const dstFolder = defaultMatrixelFileGuard.resolveInsideHome(destDir || "Dokumente", uid);
      fs.mkdirSync(dstFolder.absPath, { recursive: true });

      const cleanBase = sanitizeFileName(rawName) || "Download";
      const ext = path.extname(cleanBase);
      const stem = cleanBase.slice(0, cleanBase.length - ext.length) || "Download";
      let targetAbs = path.join(dstFolder.absPath, cleanBase);
      let counter = 2;
      while (fs.existsSync(targetAbs)) {
        targetAbs = path.join(dstFolder.absPath, `${stem}-${counter}${ext}`);
        counter++;
      }

      fs.cpSync(srcAbs, targetAbs, { recursive: true });
      const targetRelPath = path.relative(dstFolder.root, targetAbs).replace(/\\/g, "/");
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(destDir, uid),
        importedRelPath: targetRelPath,
        fileName: path.basename(targetAbs),
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

}
