import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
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

function sanitizeFileName(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\0]/g, '-')
    .replace(/^\.+/, '');
}

export function registerFileManagerRoutes(app: Express): void {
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
      res.json(defaultMatrixelFileGuard.listDirectory(relDir));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/toggle-lock', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const parentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const result = defaultMatrixelFileGuard.cycleAccess(relPath);
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(parentDir),
        lockNotice: result.notice || null,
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
      const { absPath: oldAbs, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath);
      if (['Dokumente', 'Atelier', 'Privat', 'Papierkorb'].includes(cleanRel)) {
        throw new Error('Haupt-Ordner der Matrixel-Heimat können nicht umbenannt werden.');
      }
      if (!fs.existsSync(oldAbs)) throw new Error('Eintrag wurde nicht gefunden.');
      const dirPart = cleanRel.includes('/') ? cleanRel.slice(0, cleanRel.lastIndexOf('/')) : '';
      const nextRel = dirPart ? `${dirPart}/${cleanNewName}` : cleanNewName;
      const { absPath: newAbs } = defaultMatrixelFileGuard.resolveInsideHome(nextRel);
      if (oldAbs !== newAbs && fs.existsSync(newAbs)) {
        throw new Error('Ein Eintrag mit diesem Namen existiert bereits.');
      }
      fs.renameSync(oldAbs, newAbs);
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir));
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
      const { absPath } = defaultMatrixelFileGuard.resolveInsideHome(targetRel);
      fs.mkdirSync(absPath, { recursive: true });
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir));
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
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content, 'utf-8');
      const parentRel = cleanRel.includes('/') ? cleanRel.slice(0, cleanRel.lastIndexOf('/')) : '';
      res.json(defaultMatrixelFileGuard.listDirectory(parentRel));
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
      const { absPath } = defaultMatrixelFileGuard.resolveInsideHome(targetRel);
      fs.writeFileSync(absPath, Buffer.from(dataBase64, 'base64'));
      res.json(defaultMatrixelFileGuard.listDirectory(parentDir));
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/trash', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.body?.relPath === 'string' ? req.body.relPath : '';
      const currentDir = typeof req.body?.currentDir === 'string' ? req.body.currentDir : '';
      const moved = defaultMatrixelFileGuard.moveToTrash(relPath);
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir),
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
      const restored = defaultMatrixelFileGuard.restoreFromTrash(trashRelPath);
      res.json({
        ...defaultMatrixelFileGuard.listDirectory(currentDir),
        restoredRelPath: restored.restoredRelPath,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/files/empty-trash', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const removed = defaultMatrixelFileGuard.emptyTrash();
      res.json({
        ...defaultMatrixelFileGuard.listDirectory('Papierkorb'),
        removedCount: removed,
      });
    } catch (err: unknown) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Menschliche Vorschau (funktioniert für den Besitzer auch in 🔒 Privat!)
  app.get('/api/files/human-preview', (req: Request, res: Response) => {
    if (!guardReq(req, res)) return;
    try {
      const relPath = typeof req.query.relPath === 'string' ? req.query.relPath : '';
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath);
      const stat = fs.statSync(absPath);
      if (!stat.isFile()) throw new Error('Keine reguläre Datei.');
      const ext = path.extname(absPath).toLowerCase();
      const access = defaultMatrixelFileGuard.getEffectiveAccess(cleanRel);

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
      const { absPath, cleanRel } = defaultMatrixelFileGuard.resolveInsideHome(relPath);
      const access = defaultMatrixelFileGuard.getEffectiveAccess(cleanRel);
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
      const allowedRooms = new Set(["Dokumente", "Atelier", "Screenshots"]);
      const rawRoom = typeof req.body?.room === "string" ? req.body.room.trim() : "Dokumente";
      const room = allowedRooms.has(rawRoom) ? rawRoom : "Dokumente";
      const cleanName = sanitizeFileName(String(req.body?.fileName || "Matrixel-Datei.txt"));
      if (!cleanName) throw new Error("Ungültiger Dateiname.");

      const { absPath: roomAbs } = defaultMatrixelFileGuard.resolveInsideHome(room);
      fs.mkdirSync(roomAbs, { recursive: true });

      const ext = path.extname(cleanName);
      const stem = cleanName.slice(0, cleanName.length - ext.length) || "Datei";
      let finalName = cleanName;
      let counter = 2;
      while (fs.existsSync(path.join(roomAbs, finalName))) {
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

}
