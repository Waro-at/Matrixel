import type { Express, Request, Response } from 'express';
import { isSameOriginOrLocalKeyRequest } from '../envAndAuth.ts';
import {
  terminalBrueckeDienst,
  type TerminalAusfuehrungsAnfrage,
} from '../terminal/TerminalBrueckeDienst.ts';

function istLokalesOderHeimnetz(req: Request): boolean {
  const roleHdr = String(req.header('x-matrixel-user-role') || '').trim().toLowerCase();
  if (roleHdr === 'kind' || roleHdr === 'child' || roleHdr === 'gast' || roleHdr === 'guest') return false;
  if (process.env.MATRIXEL_ALLOW_REMOTE_TERMINAL === 'true') return true;
  const raw = (req.socket.remoteAddress || '').trim();
  const ip = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return (
    ip === '::1' ||
    ip === 'localhost' ||
    ip.startsWith('127.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    ip.startsWith('100.') ||
    ip.startsWith('fe80:') ||
    ip.startsWith('fc') ||
    ip.startsWith('fd')
  );
}

export function registriereTerminalBrueckeRouten(app: Express): void {
  app.get('/api/terminal-bridge/job', (req: Request, res: Response) => {
    if (!istLokalesOderHeimnetz(req)) {
      res.status(403).json({ ok: false });
      return;
    }
    const jobKey = String(req.query.jobKey || '');
    res.json({ ok: true, job: terminalBrueckeDienst.leseJob(jobKey) });
  });

  app.post('/api/terminal-bridge/abort', (req: Request, res: Response) => {
    if (!isSameOriginOrLocalKeyRequest(req) || !istLokalesOderHeimnetz(req)) {
      res.status(403).json({ ok: false });
      return;
    }
    const jobKey = String((req.body || {})?.jobKey || '');
    const gestoppt = terminalBrueckeDienst.brichJobAb(jobKey);
    res.json({ ok: gestoppt });
  });

  app.post('/api/terminal-bridge/exec', async (req: Request, res: Response) => {
    req.setTimeout(0);
    res.setTimeout(0);
    if (!isSameOriginOrLocalKeyRequest(req) || !istLokalesOderHeimnetz(req)) {
      res.status(403).json({
        ok: false,
        error: 'Terminal-Brücke nur lokal, im Heimnetz oder via Tailscale erlaubt.',
      });
      return;
    }
    const body = (req.body || {}) as Partial<TerminalAusfuehrungsAnfrage>;
    const ergebnis = await terminalBrueckeDienst.fuehreAus({
      command: String(body.command || ''),
      target: body.target === 'pi-ssh' ? 'pi-ssh' : 'local',
      jobKey: typeof body.jobKey === 'string' ? body.jobKey : undefined,
      cwd: typeof body.cwd === 'string' ? body.cwd : undefined,
      sshTarget: typeof body.sshTarget === 'string' ? body.sshTarget : undefined,
      timeoutMs: typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined,
    });
    res.json(ergebnis);
  });
}
