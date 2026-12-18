import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { defaultMatrixelFileGuard } from '../core/MatrixelFileGuard.ts';
import { osMigrationEngine } from '../os/OsMigrationEngine.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';
import { osSprachDienst } from '../os/OsSprachDienst.ts';
import { osTrashEngine, type OsTrashObjektTyp } from '../os/OsTrashEngine.ts';

function istLokaleLanOderTailscaleIp(ipRoh: string): boolean {
  const ip = ipRoh.replace(/^::ffff:/, '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export function registriereOsTrashUndMigrationRouten(app: Express): void {
  const lehneFremdNetzAb = (req: Request, res: Response): boolean => {
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({
        ok: false,
        code: 'os.err.forbidden',
        fehler: osSprachDienst.t(req, 'os.err.forbidden'),
      });
      return true;
    }
    return false;
  };

  app.get('/api/os/trash/list', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    res.json({
      ok: true,
      userId: kontext.benutzer.id,
      ...osTrashEngine.listePapierkorb(kontext.benutzer.id),
    });
  });

  app.post('/api/os/trash/put-object', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    const allowed = new Set(['chat', 'note', 'sketch', 'app']);
    const rawKind = String(req.body?.kind || 'chat');
    const kind = (allowed.has(rawKind) ? rawKind : 'chat') as Exclude<OsTrashObjektTyp, 'file' | 'folder'>;
    const objectId = String(req.body?.objectId || Date.now());
    const title = String(req.body?.title || objectId);
    const item = osTrashEngine.legeObjektInPapierkorb(
      { kind, objectId, title, payload: req.body?.payload ?? null },
      kontext.benutzer.id
    );
    res.json({ ok: true, item, ...osTrashEngine.listePapierkorb(kontext.benutzer.id) });
  });

  app.post('/api/os/trash/restore', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    try {
      const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
      const trashName = String(req.body?.trashName || '');
      if (!trashName) {
        res.status(400).json({
          ok: false,
          code: 'os.err.trashItemMissing',
          fehler: osSprachDienst.t(req, 'os.err.trashItemMissing'),
        });
        return;
      }
      const erg = osTrashEngine.stellePfadWiederHer(
        trashName,
        (zielRel) => defaultMatrixelFileGuard.resolveInsideHome(zielRel, kontext.benutzer.id),
        kontext.benutzer.id
      );
      res.json({ ok: true, ...erg, ...osTrashEngine.listePapierkorb(kontext.benutzer.id) });
    } catch {
      res.status(400).json({
        ok: false,
        code: 'os.err.trashItemMissing',
        fehler: osSprachDienst.t(req, 'os.err.trashItemMissing'),
      });
    }
  });

  app.post('/api/os/trash/empty', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    const removedCount = osTrashEngine.leerePapierkorb(kontext.benutzer.id);
    res.json({ ok: true, removedCount, ...osTrashEngine.listePapierkorb(kontext.benutzer.id) });
  });

  app.get('/api/os/migration/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.adminOnly',
        fehler: osSprachDienst.t(req, 'os.err.adminOnly'),
      });
      return;
    }
    res.json(osMigrationEngine.gibSystemSpiegelStatus());
  });

  app.post('/api/os/migration/create-bundle', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.adminOnly',
        fehler: osSprachDienst.t(req, 'os.err.adminOnly'),
      });
      return;
    }
    try {
      const inklusiveHeimatDateien = req.body?.inklusiveHeimatDateien !== false;
      const bundle = await osMigrationEngine.erstelleUmzugsPaket({ inklusiveHeimatDateien });
      res.json({
        ok: true,
        code: 'os.migration.bundleCreated',
        nachricht: osSprachDienst.t(req, 'os.migration.bundleCreated', {
          file: bundle.fileName,
          size: bundle.sizeMb,
        }),
        bundle,
        status: osMigrationEngine.gibSystemSpiegelStatus(),
      });
    } catch (err: unknown) {
      res.status(500).json({ ok: false, fehler: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/os/migration/download/:fileName', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.adminOnly',
        fehler: osSprachDienst.t(req, 'os.err.adminOnly'),
      });
      return;
    }
    const rawName = String(req.params.fileName || '');
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName) {
      res.status(400).end();
      return;
    }
    const depot = osMigrationEngine.holeUmzugsOrdner();
    if (safeName === 'install-on-new-linux.sh') {
      const skriptPfad = path.join(depot, safeName);
      fs.writeFileSync(skriptPfad, osMigrationEngine.generiereLinuxBootstrapSkript(), {
        encoding: 'utf-8',
        mode: 0o755,
      });
      res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="install-on-new-linux.sh"');
      fs.createReadStream(skriptPfad).pipe(res);
      return;
    }
    if (!safeName.endsWith('.tar.gz') && !safeName.endsWith('.tar.gz.sha256')) {
      res.status(400).end();
      return;
    }
    const zielPfad = path.join(depot, safeName);
    if (!fs.existsSync(zielPfad)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    fs.createReadStream(zielPfad).pipe(res);
  });

}
