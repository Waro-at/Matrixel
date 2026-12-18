import type { Express, Request, Response } from 'express';
import {
  osHousekeepingDaemon,
  type OsHousekeepingKonfiguration,
} from '../os/OsHousekeepingDaemon.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';

function istLokaleLanOderTailscaleIp(ipRoh: string): boolean {
  const ip = ipRoh.replace(/^::ffff:/, '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export function registriereOsHousekeepingRouten(app: Express): void {
  osHousekeepingDaemon.starteDienst();

  app.get('/api/os/housekeeping/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    res.json(osHousekeepingDaemon.gibStatus());
  });

  app.post('/api/os/housekeeping/run', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (!osSessionEngine.hatRolle(kontext, ['admin', 'mitglied'])) {
      res.status(403).json({ ok: false, fehler: 'Wartungslauf erfordert Mitglieds- oder Admin-Rechte.' });
      return;
    }
    const bericht = osHousekeepingDaemon.fuehreWartungslaufAus();
    res.json({ ok: true, bericht, status: osHousekeepingDaemon.gibStatus() });
  });

  app.post('/api/os/housekeeping/config', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!istLokaleLanOderTailscaleIp(String(req.socket.remoteAddress || ''))) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (kontext.benutzer.rolle !== 'admin') {
      res.status(403).json({
        ok: false,
        fehler: 'Nur Administratoren duerfen Selbstreinigungs-Grenzwerte aendern.',
      });
      return;
    }
    const teil = (req.body || {}) as Partial<OsHousekeepingKonfiguration>;
    const konfiguration = osHousekeepingDaemon.speichereKonfiguration(teil);
    res.json({ ok: true, konfiguration });
  });
}
