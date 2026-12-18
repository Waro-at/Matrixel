import type { Express, Request, Response } from 'express';
import { osBenutzerEngine } from '../os/OsBenutzerEngine.ts';
import { osSessionEngine } from '../os/OsSessionEngine.ts';
import { osZustandsSpeicherEngine } from '../os/OsZustandsSpeicherEngine.ts';

function istLokaleLanOderTailscaleIp(ipRoh: string): boolean {
  const ip = ipRoh.replace(/^::ffff:/, '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('100.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

function pruefeVertrauenswuerdigenOsZugriff(req: Request): boolean {
  const ip = String(req.socket.remoteAddress || '');
  if (!istLokaleLanOderTailscaleIp(ip)) return false;

  const clientHeader = String(req.headers['x-matrixel-client'] || '');
  const sessionHeader = String(req.headers['x-matrixel-session'] || '');
  if (clientHeader === 'os-v1' || sessionHeader.length >= 32) return true;

  const origin = String(req.headers.origin || '');
  if (!origin) return true;
  return (
    origin.startsWith('http://localhost') ||
    origin.startsWith('http://127.0.0.1') ||
    origin.startsWith('http://192.168.') ||
    origin.startsWith('http://10.') ||
    origin.startsWith('http://100.') ||
    origin.startsWith('capacitor://localhost')
  );
}

export function registriereOsSpeicherRouten(app: Express): void {
  app.get('/api/os/session/me', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pruefeVertrauenswuerdigenOsZugriff(req)) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }

    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    let sessionToken = kontext.sitzung?.token;

    // Stellt PIN-freien lokalen Konten automatisch ein echtes Geraete-Session-Token aus
    if (!sessionToken && !kontext.benutzer.pinHash) {
      const neu = osSessionEngine.erstelleSitzung(
        kontext.benutzer.id,
        undefined,
        String(req.headers['user-agent'] || 'Matrixel-OS')
      );
      sessionToken = neu.sitzung?.token;
    }

    res.json({
      ok: true,
      sessionToken: sessionToken || null,
      authentifiziertUeberToken: Boolean(sessionToken),
      benutzer: {
        id: kontext.benutzer.id,
        name: kontext.benutzer.name,
        emoji: kontext.benutzer.emoji,
        rolle: kontext.benutzer.rolle,
        standardRaum: kontext.benutzer.standardRaum,
        pinGesetzt: Boolean(kontext.benutzer.pinHash),
      },
      uebersicht: osBenutzerEngine.holeUebersicht(kontext.benutzer.id),
    });
  });

  app.post('/api/os/session/login', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pruefeVertrauenswuerdigenOsZugriff(req)) {
      res.status(403).json({ ok: false, fehler: 'Zugriff verweigert.' });
      return;
    }
    const { userId, pin, geraeteName } = (req.body || {}) as {
      userId?: string;
      pin?: string;
      geraeteName?: string;
    };
    if (!userId) {
      res.status(400).json({ ok: false, fehler: 'userId fehlt.' });
      return;
    }
    const erg = osSessionEngine.erstelleSitzung(userId, pin, geraeteName);
    if (!erg.ok || !erg.sitzung || !erg.benutzer) {
      res.status(403).json({ ok: false, fehler: erg.fehler || 'Anmeldung fehlgeschlagen.' });
      return;
    }
    res.json({
      ok: true,
      sessionToken: erg.sitzung.token,
      uebersicht: osBenutzerEngine.holeUebersicht(erg.benutzer.id),
    });
  });

  app.post('/api/os/session/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = String(req.headers['x-matrixel-session'] || '').trim();
    if (token) {
      osSessionEngine.beendeSitzung(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/os/store/:scope/:key', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pruefeVertrauenswuerdigenOsZugriff(req)) {
      res.status(403).json({ ok: false, fehler: 'Unautorisierter OS-Speicherzugriff.' });
      return;
    }

    const scope = String(req.params.scope || '');
    if (!osZustandsSpeicherEngine.istGueltigerBereich(scope)) {
      res.status(400).json({ ok: false, fehler: 'Ungueltiger Speicherbereich.' });
      return;
    }

    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    const erg = osZustandsSpeicherEngine.leseDokument(kontext, scope, String(req.params.key || ''));
    if (!erg.ok) {
      res.status(erg.status || 400).json(erg);
      return;
    }
    res.json(erg);
  });

  app.put('/api/os/store/:scope/:key', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pruefeVertrauenswuerdigenOsZugriff(req)) {
      res.status(403).json({ ok: false, fehler: 'Unautorisierter OS-Speicherzugriff.' });
      return;
    }

    const scope = String(req.params.scope || '');
    if (!osZustandsSpeicherEngine.istGueltigerBereich(scope)) {
      res.status(400).json({ ok: false, fehler: 'Ungueltiger Speicherbereich.' });
      return;
    }

    const body = (req.body || {}) as { data?: unknown; updatedAt?: number };
    if (!Object.prototype.hasOwnProperty.call(body, 'data')) {
      res.status(400).json({ ok: false, fehler: 'Feld data fehlt.' });
      return;
    }

    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    const erg = osZustandsSpeicherEngine.schreibeDokument(
      kontext,
      scope,
      String(req.params.key || ''),
      body.data,
      body.updatedAt
    );
    if (!erg.ok) {
      res.status(erg.status || 400).json(erg);
      return;
    }
    res.json(erg);
  });

  app.delete('/api/os/store/:scope/:key', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pruefeVertrauenswuerdigenOsZugriff(req)) {
      res.status(403).json({ ok: false, fehler: 'Unautorisierter OS-Speicherzugriff.' });
      return;
    }

    const scope = String(req.params.scope || '');
    if (!osZustandsSpeicherEngine.istGueltigerBereich(scope)) {
      res.status(400).json({ ok: false, fehler: 'Ungueltiger Speicherbereich.' });
      return;
    }

    const kontext = osSessionEngine.loeseAnfrageKontextAuf(req);
    const erg = osZustandsSpeicherEngine.loescheDokument(
      kontext,
      scope,
      String(req.params.key || '')
    );
    if (!erg.ok) {
      res.status(erg.status || 400).json(erg);
      return;
    }
    res.json(erg);
  });
}
