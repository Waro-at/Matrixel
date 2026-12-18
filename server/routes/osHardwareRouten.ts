import type { Express, Request, Response } from 'express';
import { linuxAudioController } from '../os/hardware/LinuxAudioController.ts';
import { linuxNetworkController } from '../os/hardware/LinuxNetworkController.ts';
import { linuxPowerController } from '../os/hardware/LinuxPowerController.ts';
import { linuxStorageMonitor } from '../os/hardware/LinuxStorageMonitor.ts';
import { osHousekeepingDaemon } from '../os/OsHousekeepingDaemon.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';
import { osSprachDienst } from '../os/OsSprachDienst.ts';

function istLokaleLanOderTailscaleIp(ipRoh: string): boolean {
  const ip = ipRoh.replace(/^::ffff:/, '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export function registriereOsHardwareRouten(app: Express): void {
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

  app.get('/api/os/hardware/overview', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;

    const sprache = osSprachDienst.ermittleSprache(req);
    const frisch = req.query.fresh === 'true';
    const [audio, netzwerk, laufwerke] = await Promise.all([
      linuxAudioController.leseStatus(),
      linuxNetworkController.leseStatus(frisch),
      linuxStorageMonitor.leseLaufwerke(sprache),
    ]);

    res.json({
      ok: true,
      audio,
      netzwerk,
      laufwerke,
      power: linuxPowerController.ladeKonfiguration(),
      housekeeping: osHousekeepingDaemon.gibStatus(),
    });
  });

  app.post('/api/os/hardware/audio', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;

    const body = (req.body || {}) as {
      volume?: number;
      mute?: boolean | 'toggle';
      micMute?: boolean | 'toggle';
    };

    let audio = await linuxAudioController.leseStatus();
    if (typeof body.volume === 'number' && Number.isFinite(body.volume)) {
      audio = await linuxAudioController.setzeLautstaerke(body.volume);
    }
    if (body.mute !== undefined) {
      audio = await linuxAudioController.setzeStumm(body.mute);
    }
    if (body.micMute !== undefined) {
      audio = await linuxAudioController.setzeMikroStumm(body.micMute);
    }

    res.json({ ok: true, audio });
  });

  app.post('/api/os/hardware/storage/mount', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const sprache = osSprachDienst.ermittleSprache(req);
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin', 'mitglied'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.memberOrAdminOnly',
        nachricht: osSprachDienst.t(sprache, 'os.err.memberOrAdminOnly'),
      });
      return;
    }

    const geraetPfad = String(req.body?.geraetPfad || '');
    const erg = await linuxStorageMonitor.haengeWechselmediumEin(geraetPfad, kontext.benutzer.id, sprache);
    const laufwerke = await linuxStorageMonitor.leseLaufwerke(sprache);
    res.status(erg.ok ? 200 : 400).json({ ...erg, laufwerke });
  });

  app.post('/api/os/hardware/storage/eject', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const sprache = osSprachDienst.ermittleSprache(req);
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin', 'mitglied'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.memberOrAdminOnly',
        nachricht: osSprachDienst.t(sprache, 'os.err.memberOrAdminOnly'),
      });
      return;
    }

    const geraetPfad = String(req.body?.geraetPfad || '');
    const erg = await linuxStorageMonitor.wirfWechselmediumAus(geraetPfad, sprache);
    const laufwerke = await linuxStorageMonitor.leseLaufwerke(sprache);
    res.status(erg.ok ? 200 : 400).json({ ...erg, laufwerke });
  });

  app.post('/api/os/hardware/power-config', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (lehneFremdNetzAb(req, res)) return;
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin', 'mitglied'])) {
      res.status(403).json({
        ok: false,
        code: 'os.err.memberOrAdminOnly',
        fehler: osSprachDienst.t(req, 'os.err.memberOrAdminOnly'),
      });
      return;
    }

    const body = (req.body || {}) as {
      screenOn?: boolean;
      autoLockMinuten?: number;
      bildschirmSparMinuten?: number;
    };

    let displayErg: { ok: boolean; methode: string } | undefined;
    if (typeof body.screenOn === 'boolean') {
      displayErg = await linuxPowerController.schalteBildschirm(body.screenOn);
    }

    const power = linuxPowerController.speichereKonfiguration({
      ...(typeof body.autoLockMinuten === 'number' ? { autoLockMinuten: body.autoLockMinuten } : {}),
      ...(typeof body.bildschirmSparMinuten === 'number' ? { bildschirmSparMinuten: body.bildschirmSparMinuten } : {}),
    });

    res.json({ ok: true, power, display: displayErg });
  });
}
