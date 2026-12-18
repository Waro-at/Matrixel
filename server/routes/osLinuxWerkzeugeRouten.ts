import { linuxBrowserReaderEngine } from '../os/network/LinuxBrowserReaderEngine.ts';
import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import { linuxDateiWerkzeugeEngine } from '../os/files/LinuxDateiWerkzeugeEngine.ts';
import { linuxNetzwerkMountEngine } from '../os/files/LinuxNetzwerkMountEngine.ts';
import { linuxLaufwerkeUndTreiberEngine } from '../os/hardware/LinuxLaufwerkeUndTreiberEngine.ts';
import { linuxTaskManagerEngine } from '../os/hardware/LinuxTaskManagerEngine.ts';
import { linuxSudoBroker } from '../os/security/LinuxSudoBroker.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';

export function registriereOsLinuxWerkzeugeRouten(app: Express): void {
  const guard = (req: Request, res: Response): boolean => {
    if (!isSameOriginOrLocalKeyRequest(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return false;
    }
    return true;
  };
  const uid = (req: Request): string => osSessionEngine.loeseAnfrageKontextAuf(req).benutzer.id;
  const tok = (req: Request): string => String(req.headers['x-matrixel-session'] || uid(req));

  app.get('/api/os/sudo/status', (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    const ctx = osSessionEngine.loeseAnfrageKontextAuf(req);
    res.json({ ok: true, istAdmin: ctx.benutzer.rolle === 'admin', rolle: ctx.benutzer.rolle, ...linuxSudoBroker.gibStatus(tok(req)) });
  });
  app.post('/api/os/sudo/unlock', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    const ctx = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (ctx.benutzer.rolle !== 'admin') { res.status(403).json({ ok: false, nachricht: 'Nur Admin.' }); return; }
    res.json(await linuxSudoBroker.entsperreMitPasswort(tok(req), String(req.body?.password || ''), Number(req.body?.rememberMinutes ?? 5)));
  });
  app.post('/api/os/sudo/lock', (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    linuxSudoBroker.sperreSofort(tok(req));
    res.json({ ok: true, entsperrt: false, restSekunden: 0 });
  });


  app.post('/api/os/browser/read', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    const urlOderSuche = String(req.body?.q || req.body?.url || '');
    res.json(await linuxBrowserReaderEngine.leseWebseite(urlOderSuche));
  });

  app.post('/api/os/tools/zip', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json(await linuxDateiWerkzeugeEngine.packeAlsZip(String(req.body?.relPath || ''), uid(req)));
  });

  app.post('/api/os/tools/unzip', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json(await linuxDateiWerkzeugeEngine.entpackeArchiv(String(req.body?.relPath || ''), uid(req)));
  });

  app.get('/api/os/tools/printers', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json({ ok: true, drucker: await linuxDateiWerkzeugeEngine.listeDrucker() });
  });

  app.post('/api/os/tools/print', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json(
      await linuxDateiWerkzeugeEngine.druckeDatei(
        String(req.body?.relPath || ''),
        uid(req),
        req.body?.printer ? String(req.body.printer) : undefined
      )
    );
  });

  app.post('/api/os/tools/scan', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json(
      await linuxDateiWerkzeugeEngine.scanneInOrdner(
        String(req.body?.dir || ''),
        uid(req),
        Number(req.body?.dpi) || 200
      )
    );
  });

  app.get('/api/os/tools/net-mounts', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json({ ok: true, ...(await linuxNetzwerkMountEngine.entdeckeNetzwerkServer(uid(req))) });
  });

  app.post('/api/os/tools/net-mounts', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    if (String(req.body?.action) === 'unmount') {
      res.json(await linuxNetzwerkMountEngine.trenneNetzwerkOrdner(uid(req), String(req.body?.name || '')));
      return;
    }
    res.json(
      await linuxNetzwerkMountEngine.verbindeSshfs(
        uid(req),
        String(req.body?.name || 'Server'),
        String(req.body?.source || '')
      )
    );
  });

  app.get('/api/os/tools/gallery-images', (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    res.json({ ok: true, bilder: linuxDateiWerkzeugeEngine.sammleGalerieBilder(uid(req)) });
  });

  app.get('/api/os/tools/tasks', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!guard(req, res)) return;
    res.json({ ok: true, snapshot: await linuxTaskManagerEngine.leseSnapshot() });
  });

  app.post('/api/os/tools/tasks/kill', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    const ctx = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(ctx, ['admin', 'mitglied'])) {
      res.status(403).json({ ok: false, nachricht: 'Admin/Mitglied erforderlich.' });
      return;
    }
    res.json(await linuxTaskManagerEngine.beendeProzess(Number(req.body?.pid)));
  });

  app.get('/api/os/tools/disks-drivers', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!guard(req, res)) return;
    res.json({ ok: true, ...(await linuxLaufwerkeUndTreiberEngine.leseLaufwerkeUndTreiber()) });
  });

  app.post('/api/os/tools/format-usb', async (req: Request, res: Response) => {
    if (!guard(req, res)) return;
    const ctx = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(ctx, ['admin'])) {
      res.status(403).json({ ok: false, nachricht: 'Nur Admin darf Wechselmedien formatieren.' });
      return;
    }
    const fsTyp = req.body?.fstype === 'exfat' || req.body?.fstype === 'ext4' ? req.body.fstype : 'vfat';
    res.json(
      await linuxLaufwerkeUndTreiberEngine.formatiereWechselmediumPartition(
        String(req.body?.partPath || ''),
        fsTyp,
        String(req.body?.label || 'USBSTICK'),
        tok(req)
      )
    );
  });
}
