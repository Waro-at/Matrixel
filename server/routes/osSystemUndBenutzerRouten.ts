import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { osBenutzerEngine, type OsBenutzerRolle } from '../os/OsBenutzerEngine.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';
import { APP_VERSION } from '../../src/version.ts';

function setzeOffeneLanCorsHeader(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, apikey, X-Matrixel-User, X-Matrixel-Session, X-Matrixel-Client'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function leseSpeicherplatzMb(pfad: string): { gesamtGb: number; freiGb: number; belegtProzent: number } {
  try {
    const out = execSync(`df -Pk ${JSON.stringify(pfad)} | tail -n 1`, {
      encoding: 'utf-8',
      timeout: 1500,
    }).trim();
    const cols = out.split(/\s+/);
    const totalKb = Number(cols[1]) || 0;
    const availKb = Number(cols[3]) || 0;
    const usedPct = Number(String(cols[4] || '0').replace('%', '')) || 0;
    return {
      gesamtGb: Math.round((totalKb / 1024 / 1024) * 10) / 10,
      freiGb: Math.round((availKb / 1024 / 1024) * 10) / 10,
      belegtProzent: usedPct,
    };
  } catch {
    return { gesamtGb: 0, freiGb: 0, belegtProzent: 0 };
  }
}

function leseLetztenGruenenSnapshot(): string | null {
  try {
    const tresor = path.join(os.homedir(), 'Matrixel-Tresor');
    if (!fs.existsSync(tresor)) return null;
    const eintraege = fs
      .readdirSync(tresor)
      .filter((n) => n.toLowerCase().includes('gruen') || n.toLowerCase().includes('sicher') || n.endsWith('.md'))
      .sort()
      .reverse();
    return eintraege[0] || 'Tresor bereit';
  } catch {
    return null;
  }
}

export function registriereOsSystemUndBenutzerRouten(app: Express): void {
  // Wichtig: LAN-, Tablet-APK- und Private-Network-CORS für Status-, Sync- & OS-Endpunkte
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (
      req.path === '/api/health' ||
      req.path === '/api/providers/status' ||
      req.path === '/api/home-sync/status' ||
      req.path.startsWith('/api/home-sync/') ||
      req.path.startsWith('/api/os/')
    ) {
      setzeOffeneLanCorsHeader(res);
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.get('/api/os/users', (req: Request, res: Response) => {
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    res.json(osBenutzerEngine.holeUebersicht(kontext.benutzer.id));
  });

  app.post('/api/os/users/switch', (req: Request, res: Response) => {
    const { userId, pin } = (req.body || {}) as { userId?: string; pin?: string };
    if (!userId) {
      res.status(400).json({ ok: false, fehler: 'userId fehlt.' });
      return;
    }
    const altToken = String(req.headers['x-matrixel-session'] || '').trim();
    const sitzungErg = osSessionEngine.erstelleSitzung(
      userId,
      pin,
      String(req.headers['user-agent'] || 'Matrixel-OS')
    );
    if (!sitzungErg.ok || !sitzungErg.sitzung) {
      res.status(403).json({ ok: false, fehler: sitzungErg.fehler || 'PIN falsch.' });
      return;
    }
    const erg = osBenutzerEngine.wechsleBenutzer(userId, pin);
    if (!erg.ok) {
      res.status(403).json(erg);
      return;
    }
    if (altToken) {
      osSessionEngine.beendeSitzung(altToken);
    }
    res.json({
      ...erg,
      sessionToken: sitzungErg.sitzung.token,
      uebersicht: osBenutzerEngine.holeUebersicht(userId),
    });
  });

  app.post('/api/os/users/upsert', (req: Request, res: Response) => {
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (kontext.benutzer.rolle !== 'admin') {
      res.status(403).json({ ok: false, fehler: 'Nur Administratoren dürfen Benutzer verwalten.' });
      return;
    }
    const body = (req.body || {}) as {
      id?: string;
      name?: string;
      emoji?: string;
      rolle?: OsBenutzerRolle;
      standardRaum?: 'mein-raum' | 'gemeinsam';
      neuePin?: string | null;
    };
    const erg = osBenutzerEngine.speichereBenutzer({
      id: body.id,
      name: String(body.name || ''),
      emoji: String(body.emoji || '👤'),
      rolle: body.rolle || 'mitglied',
      standardRaum: body.standardRaum,
      neuePin: body.neuePin,
    });
    if (!erg.ok) {
      res.status(400).json(erg);
      return;
    }
    res.json({ ...erg, uebersicht: osBenutzerEngine.holeUebersicht() });
  });

  app.delete('/api/os/users/:id', (req: Request, res: Response) => {
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (kontext.benutzer.rolle !== 'admin') {
      res.status(403).json({ ok: false, fehler: 'Nur Administratoren dürfen Benutzer löschen.' });
      return;
    }
    const erg = osBenutzerEngine.loescheBenutzer(String(req.params.id || ''));
    if (!erg.ok) {
      res.status(400).json(erg);
      return;
    }
    res.json({ ...erg, uebersicht: osBenutzerEngine.holeUebersicht() });
  });

  app.get('/api/os/system/status', (_req: Request, res: Response) => {
    const heimat = osBenutzerEngine.holeBasisHeimatPfad();
    const disk = leseSpeicherplatzMb(heimat);
    const totalMemGb = Math.round((os.totalmem() / 1024 / 1024 / 1024) * 10) / 10;
    const freeMemGb = Math.round((os.freemem() / 1024 / 1024 / 1024) * 10) / 10;
    let kioskAktiv = false;
    try {
      const st = execSync('systemctl is-active matrixel-gui.service 2>/dev/null || true', {
        encoding: 'utf-8',
        timeout: 1000,
      }).trim();
      kioskAktiv = st === 'active';
    } catch {}

    res.json({
      ok: true,
      version: APP_VERSION,
      hostname: os.hostname(),
      plattform: `${os.platform()} · ${os.arch()}`,
      laufzeitMinuten: Math.round(os.uptime() / 60),
      cpuKerne: os.cpus().length,
      cpuLast1m: Math.round((os.loadavg()[0] || 0) * 100) / 100,
      ramGesamtGb: totalMemGb,
      ramFreiGb: freeMemGb,
      ssdGesamtGb: disk.gesamtGb,
      ssdFreiGb: disk.freiGb,
      ssdBelegtProzent: disk.belegtProzent,
      kioskGuiAktiv: kioskAktiv,
      recoveryAirbag: leseLetztenGruenenSnapshot(),
    });
  });

  app.post('/api/os/system/power', (req: Request, res: Response) => {
    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    if (kontext.benutzer.rolle !== 'admin') {
      res.status(403).json({ ok: false, fehler: 'Nur Administratoren dürfen Systembefehle ausführen.' });
      return;
    }

    const { aktion } = (req.body || {}) as {
      aktion?: 'restart-service' | 'restart-gui' | 'reboot' | 'poweroff';
    };

    const befehle: Record<string, [string, string[]]> = {
      'restart-service': ['sudo', ['-n', '/usr/bin/systemctl', 'restart', 'matrixel.service']],
      'restart-gui': ['sudo', ['-n', '/usr/bin/systemctl', 'restart', 'matrixel-gui.service']],
      reboot: ['sudo', ['-n', '/usr/sbin/reboot']],
      poweroff: ['sudo', ['-n', '/usr/sbin/poweroff']],
    };

    const ziel = aktion ? befehle[aktion] : undefined;
    if (!ziel) {
      res.status(400).json({ ok: false, fehler: 'Unbekannte System-Aktion.' });
      return;
    }

    res.json({ ok: true, nachricht: `System-Aktion „${aktion}“ wird ausgeführt…` });
    setTimeout(() => {
      try {
        const child = spawn(ziel[0], ziel[1], { detached: true, stdio: 'ignore' });
        child.unref();
      } catch {}
    }, 350);
  });
}
