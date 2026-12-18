import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import { defaultSteckdosenAppEngine } from '../apps/SteckdosenAppEngine.ts';

export function registerSteckdosenAppRouten(app: Express): void {
  app.use('/api/apps', (_req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, X-Matrixel-Key');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/apps', (_req: Request, res: Response) => {
    try {
      const apps = defaultSteckdosenAppEngine.listeAlleApps();
      res.json({ ok: true, appsRoot: defaultSteckdosenAppEngine.gibAppsWurzel(), apps });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Fehler beim Auflisten der Apps',
      });
    }
  });

  app.get('/api/apps/:id/bundle.js', async (req: Request, res: Response) => {
    const appId = String(req.params.id || '').trim();
    const resBuild = await defaultSteckdosenAppEngine.uebersetzeApp(appId);
    if (!resBuild.ok) {
      res.status(400).json({ ok: false, error: resBuild.error });
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(resBuild.code);
  });

  app.post('/api/apps/:id/snapshot', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Nur lokal oder mit gültigem Schlüssel erlaubt.' });
      return;
    }
    const appId = String(req.params.id || '').trim();
    const snap = defaultSteckdosenAppEngine.erstelleSnapshot(appId);
    if (!snap.ok) {
      res.status(400).json({ ok: false, error: snap.error });
      return;
    }
    res.json({ ok: true, snapshotPfad: snap.snapshotPfad });
  });

  app.get("/api/apps/:id/snapshots", (req: Request, res: Response) => {
    const appId = String(req.params.id || "").trim();
    const snapshots = defaultSteckdosenAppEngine.listeSnapshots(appId);
    res.json({ ok: true, snapshots });
  });

  app.post("/api/apps/:id/restore", (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: "Nur lokal oder mit gültigem Schlüssel erlaubt." });
      return;
    }
    const appId = String(req.params.id || "").trim();
    const snapshotName = typeof req.body?.snapshotName === "string" ? req.body.snapshotName : undefined;
    const ergebnis = defaultSteckdosenAppEngine.stelleSnapshotWiederHer(appId, snapshotName);
    if (!ergebnis.ok) {
      res.status(400).json({ ok: false, error: ergebnis.error });
      return;
    }
    res.json({ ok: true, wiederhergestellt: ergebnis.wiederhergestellt });
  });
}
